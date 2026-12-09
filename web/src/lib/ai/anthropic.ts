/**
 * Cixy's brain. Text calls walk the free-provider chain in cixy-llm.ts and
 * use Anthropic last. Web search stays on the Anthropic SDK, because that
 * call needs Anthropic tool use. A missing provider is skipped. Nothing is
 * ever faked: if every provider fails, callers answer 503.
 */
import Anthropic from "@anthropic-ai/sdk";
import { CixyLlmError, cixyComplete, cixyLlmConfigured } from "./cixy-llm";

let client: Anthropic | null = null;

/** True when any text provider, including Anthropic, has its env vars. */
export function aiConfigured(): boolean {
  return cixyLlmConfigured();
}

/** True only when the Anthropic key is set. Research with web search needs this. */
export function anthropicConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

export function anthropic(): Anthropic {
  if (!anthropicConfigured()) throw new AiUnavailable("ai_not_configured");
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 120_000 });
  return client;
}

export const FAST_MODEL = process.env.ANTHROPIC_FAST_MODEL || "claude-haiku-4-5";
export const SMART_MODEL = process.env.ANTHROPIC_SMART_MODEL || "claude-opus-5-5";

export class AiUnavailable extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}

/** Text of a response (all text blocks joined). */
export function textOf(message: Anthropic.Message): string {
  return message.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
}

/** Drop one wrapping code fence. Inner fences are left for parseJson. */
export function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const wrapped = trimmed.match(/^```(?:json|text|markdown|md)?\s*([\s\S]*?)```$/i);
  return (wrapped ? wrapped[1] : trimmed).trim();
}

/** Pull the first JSON object/array out of model text, tolerating code fences and prose around it. */
export function parseJson<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = stripCodeFences(fenced ? fenced[1] : text);
  try { return JSON.parse(candidate) as T; } catch { /* fall through */ }
  const start = candidate.search(/[[{]/);
  if (start >= 0) {
    const open = candidate[start], close = open === "{" ? "}" : "]";
    const end = candidate.lastIndexOf(close);
    if (end > start) return JSON.parse(candidate.slice(start, end + 1)) as T;
  }
  throw new Error("No JSON in model output");
}

/** One fast JSON call (classification, moderation, support). Free providers first. */
export async function fastJson<T>(system: string, user: string, maxTokens = 1200): Promise<T> {
  const text = await textOnChain(system, user, maxTokens, FAST_MODEL);
  return parseJson<T>(text);
}

/**
 * Text without tools walks the provider chain. Web search stays on Anthropic:
 * the free models do not offer that tool, and the citations come from the
 * Anthropic message.
 */
export async function smartText(system: string, user: string, opts: { webSearch?: boolean; maxTokens?: number; effort?: "low" | "medium" | "high" } = {}): Promise<{ text: string; message: Anthropic.Message }> {
  if (!opts.webSearch) {
    const text = await textOnChain(system, user, opts.maxTokens ?? 3000, SMART_MODEL);
    return { text, message: { content: [{ type: "text", text }] } as Anthropic.Message };
  }
  const stream = anthropic().messages.stream({
    model: SMART_MODEL,
    max_tokens: opts.maxTokens ?? 8000,
    system,
    messages: [{ role: "user", content: user }],
    // Typed loosely so an SDK whose types lag the API still compiles; the API validates the shape.
    tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 6 }] as unknown as Anthropic.Tool[],
    ...(opts.effort ? { output_config: { effort: opts.effort } } : {}),
  } as Anthropic.MessageStreamParams);
  const message = await stream.finalMessage();
  if (message.stop_reason === "refusal") throw new AiUnavailable("refused");
  return { text: textOf(message), message };
}

/** Citations the web_search tool returned (url + title), for the sources list. */
export function citationsOf(message: Anthropic.Message): Array<{ url: string; title: string }> {
  const out = new Map<string, string>();
  for (const block of message.content as unknown as Array<Record<string, unknown>>) {
    if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
      for (const r of block.content as Array<Record<string, unknown>>) {
        if (r.type === "web_search_result" && typeof r.url === "string") out.set(r.url, typeof r.title === "string" ? r.title : r.url);
      }
    }
    if (block.type === "text" && Array.isArray(block.citations)) {
      for (const c of block.citations as Array<Record<string, unknown>>) {
        if (typeof c.url === "string") out.set(c.url, typeof c.title === "string" ? c.title : c.url);
      }
    }
  }
  return [...out].map(([url, title]) => ({ url, title }));
}

/** Text-only completion. Wallet, bank, card, and trading text stays on Anthropic. */
async function textOnChain(system: string, user: string, maxTokens: number, anthropicModel: string): Promise<string> {
  try {
    const result = await cixyComplete({
      system,
      messages: [{ role: "user", content: user }],
      maxTokens,
      anthropicModel,
    });
    return stripCodeFences(result.text);
  } catch (error) {
    if (error instanceof CixyLlmError) throw new AiUnavailable(error.billing ? "billing" : "ai_unavailable");
    throw error;
  }
}
