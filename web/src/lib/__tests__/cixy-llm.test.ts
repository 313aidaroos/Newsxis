import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fastJson, parseJson, smartText, stripCodeFences, FAST_MODEL, SMART_MODEL } from "../ai/anthropic";
import { CIXY_NEWS_SYSTEM } from "../ai/cixy-role";
import {
  CIXY_FREE_PROMPT_MAX,
  CIXY_LLM_BENCH_MS,
  CIXY_LLM_DEFAULT_MODELS,
  CIXY_LLM_ENV_KEYS,
  CIXY_LLM_ORDER,
  CIXY_LLM_ROUTE_MAX_SECONDS,
  CIXY_LLM_TIMEOUT_MS,
  CIXY_NEWS_FREE_SYSTEM,
  CixyLlmError,
  cixyComplete,
  cixyTranscriptIsSensitive,
  resetCixyLlmBench,
  type CixyLlmProvider,
} from "../ai/cixy-llm";

const originalFetch = globalThis.fetch;
const originalNow = Date.now;
const originalInfo = console.info;
const USER_TEXT = "USER_MESSAGE_SHOULD_NOT_BE_LOGGED";
const SECRET_KEY = "test-provider-key";

function clearLlmEnv(): void {
  for (const key of CIXY_LLM_ENV_KEYS) delete process.env[key];
  resetCixyLlmBench();
}

function enable(ids: readonly CixyLlmProvider[]): void {
  if (ids.includes("gemini")) process.env.GEMINI_API_KEY = SECRET_KEY;
  if (ids.includes("groq")) process.env.GROQ_API_KEY = SECRET_KEY;
  if (ids.includes("openrouter")) process.env.OPENROUTER_API_KEY = SECRET_KEY;
  if (ids.includes("cloudflare")) {
    process.env.CLOUDFLARE_AI_ACCOUNT_ID = "a".repeat(32);
    process.env.CLOUDFLARE_AI_API_TOKEN = SECRET_KEY;
  }
  if (ids.includes("anthropic")) process.env.ANTHROPIC_API_KEY = SECRET_KEY;
}

function providerOf(url: string): CixyLlmProvider | "unknown" {
  if (url.includes("generativelanguage.googleapis.com")) return "gemini";
  if (url.includes("api.groq.com")) return "groq";
  if (url.includes("openrouter.ai")) return "openrouter";
  if (url.includes("api.cloudflare.com")) return "cloudflare";
  if (url.includes("api.anthropic.com")) return "anthropic";
  return "unknown";
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function okFor(id: CixyLlmProvider, text: string): Response {
  if (id === "gemini") {
    return jsonResponse(200, {
      candidates: [{ content: { parts: [{ thought: true, text: "hidden" }, { text }] } }],
    });
  }
  if (id === "anthropic") {
    return jsonResponse(200, { content: [{ type: "text", text }] });
  }
  if (id === "cloudflare") {
    return jsonResponse(200, { success: true, result: { response: text } });
  }
  return jsonResponse(200, { choices: [{ message: { content: text } }] });
}

type Step = { status: number; body?: unknown } | { text: string } | "throw" | "timeout";

function scriptedFetch(steps: Partial<Record<CixyLlmProvider, Step[]>>): { urls: string[]; inits: RequestInit[] } {
  const urls: string[] = [];
  const inits: RequestInit[] = [];
  const cursor = new Map<string, number>();
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    inits.push(init ?? {});
    const id = providerOf(url);
    if (id === "unknown") throw new Error("unexpected url");
    const list = steps[id] ?? [];
    const index = cursor.get(id) ?? 0;
    cursor.set(id, index + 1);
    const step = list[index] ?? list[list.length - 1];
    if (!step) throw new Error(`unscripted ${id}`);
    if (step === "throw") throw new TypeError("network down");
    if (step === "timeout") {
      const error = new Error("timed out");
      error.name = "TimeoutError";
      throw error;
    }
    if ("text" in step) return okFor(id, step.text);
    return jsonResponse(step.status, step.body ?? { error: "no" });
  }) as typeof fetch;
  return { urls, inits };
}

const ask = {
  system: "You are Cixy.",
  messages: [{ role: "user" as const, content: USER_TEXT }],
  maxTokens: 256,
};

const logs: string[] = [];

beforeEach(() => {
  clearLlmEnv();
  logs.length = 0;
  console.info = (...args: unknown[]) => {
    logs.push(args.map(String).join(" "));
  };
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  Date.now = originalNow;
  console.info = originalInfo;
  clearLlmEnv();
});

describe("cixy text provider chain", () => {
  it("tries Cloudflare first, then Gemini, and stops at the first success", async () => {
    assert.deepEqual(CIXY_LLM_ORDER, ["cloudflare", "gemini", "openrouter", "groq", "anthropic"]);
    assert.equal(CIXY_LLM_TIMEOUT_MS.cloudflare, 15_000);
    assert.equal(CIXY_LLM_TIMEOUT_MS.gemini, 15_000);
    assert.equal(CIXY_LLM_DEFAULT_MODELS.gemini, "gemini-2.5-flash-lite");
    assert.equal(CIXY_LLM_BENCH_MS, 60_000);
    const budget = CIXY_LLM_ORDER.reduce((sum, id) => sum + CIXY_LLM_TIMEOUT_MS[id], 0);
    assert.ok(budget <= CIXY_LLM_ROUTE_MAX_SECONDS * 1000);
    enable(CIXY_LLM_ORDER);
    const seen = scriptedFetch({
      cloudflare: [{ text: "from cloudflare" }],
      gemini: [{ text: "from gemini" }],
      openrouter: [{ text: "from openrouter" }],
      groq: [{ text: "from groq" }],
      anthropic: [{ text: "from anthropic" }],
    });

    const result = await cixyComplete(ask);
    assert.deepEqual(result, {
      text: "from cloudflare",
      provider: "cloudflare",
      model: CIXY_LLM_DEFAULT_MODELS.cloudflare,
    });
    assert.deepEqual(seen.urls.map(providerOf), ["cloudflare"]);
    assert.equal(seen.urls[0]?.includes(SECRET_KEY), false);
    const headers = new Headers(seen.inits[0]?.headers);
    assert.equal(headers.get("authorization"), `Bearer ${SECRET_KEY}`);
    assert.ok(seen.inits[0]?.signal instanceof AbortSignal);
    const body = JSON.parse(String(seen.inits[0]?.body)) as {
      max_tokens: number;
      messages: Array<{ content: string }>;
    };
    assert.equal(body.messages[0]?.content, "You are Cixy.");
    assert.equal(body.max_tokens, 256);
  });

  it("skips providers whose env vars are missing, including Groq", async () => {
    process.env.GEMINI_API_KEY = "   ";
    process.env.GROQ_API_KEY = "";
    enable(["openrouter", "anthropic"]);
    const seen = scriptedFetch({
      openrouter: [{ status: 500 }],
      anthropic: [{ text: "from anthropic" }],
    });

    const result = await cixyComplete(ask);
    assert.equal(result.provider, "anthropic");
    assert.equal(result.model, CIXY_LLM_DEFAULT_MODELS.anthropic);
    assert.equal(result.text, "from anthropic");
    assert.deepEqual(seen.urls.map(providerOf), ["openrouter", "anthropic"]);
  });

  it("falls through a low credit balance and a 429, and benches both for 60 seconds", async () => {
    enable(["cloudflare", "gemini", "openrouter"]);
    let now = 1_000_000;
    Date.now = () => now;
    const seen = scriptedFetch({
      cloudflare: [{ status: 429, body: { error: "rate limit" } }, { text: "from cloudflare" }],
      gemini: [{ status: 400, body: { error: { message: "Your credit balance is too low to access the Anthropic API." } } }],
      openrouter: [{ text: "from openrouter" }],
    });

    const first = await cixyComplete(ask);
    assert.equal(first.provider, "openrouter");
    assert.equal(first.model, CIXY_LLM_DEFAULT_MODELS.openrouter);
    assert.deepEqual(seen.urls.map(providerOf), ["cloudflare", "gemini", "openrouter"]);

    seen.urls.length = 0;
    now = 1_000_000 + 30_000;
    const second = await cixyComplete(ask);
    assert.equal(second.provider, "openrouter");
    assert.deepEqual(seen.urls.map(providerOf), ["openrouter"]);

    seen.urls.length = 0;
    now = 1_000_000 + CIXY_LLM_BENCH_MS + 1;
    const third = await cixyComplete(ask);
    assert.equal(third.provider, "cloudflare");
    assert.equal(seen.urls.map(providerOf)[0], "cloudflare");
  });

  it("does not bench a timeout, and still tries when every provider is benched", async () => {
    enable(["cloudflare", "gemini"]);
    let now = 5_000;
    Date.now = () => now;
    const seen = scriptedFetch({
      cloudflare: ["timeout", { text: "from cloudflare" }],
      gemini: [{ text: "from gemini" }],
    });

    const first = await cixyComplete(ask);
    assert.equal(first.provider, "gemini");
    assert.equal(first.text, "from gemini");
    assert.deepEqual(seen.urls.map(providerOf), ["cloudflare", "gemini"]);

    seen.urls.length = 0;
    now = 5_000 + 1_000;
    const during = await cixyComplete(ask);
    assert.equal(during.provider, "cloudflare");
    assert.deepEqual(seen.urls.map(providerOf), ["cloudflare"]);

    enable(["cloudflare", "gemini", "anthropic"]);
    now = 9_000;
    const blocked = scriptedFetch({
      cloudflare: [
        { status: 429, body: { error: "rate limit" } },
        { text: "from cloudflare" },
      ],
      gemini: [{ status: 429, body: { error: "too many requests" } }],
      anthropic: [{ status: 400, body: { error: { message: "Your credit balance is too low" } } }],
    });
    await assert.rejects(cixyComplete(ask), (error: unknown) => error instanceof CixyLlmError);
    blocked.urls.length = 0;
    now = 9_000 + 1_000;
    const forced = await cixyComplete(ask);
    assert.equal(forced.provider, "cloudflare");
    assert.equal(blocked.urls.map(providerOf)[0], "cloudflare");
  });

  it("sends wallet, card, and trading details only to Anthropic", async () => {
    enable(["cloudflare", "gemini", "openrouter", "anthropic"]);
    const seen = scriptedFetch({
      cloudflare: [{ text: "should not be used" }],
      gemini: [{ text: "should not be used" }],
      anthropic: [{ text: "from anthropic" }],
    });
    const samples = [
      "My wallet balance is 400 Ixis.",
      "My card number is 4242424242424242",
      "My brokerage account is 8839201",
    ];
    for (const content of samples) {
      seen.urls.length = 0;
      assert.equal(cixyTranscriptIsSensitive([{ content }]), true);
      const result = await cixyComplete({
        ...ask,
        messages: [{ role: "user", content }],
        anthropicModel: "claude-haiku-4-5-20251001",
      });
      assert.equal(result.provider, "anthropic");
      assert.equal(result.model, "claude-haiku-4-5-20251001");
      assert.deepEqual(seen.urls.map(providerOf), ["anthropic"]);
    }
    assert.equal(cixyTranscriptIsSensitive([{ content: "What does the reporter seat cost?" }]), false);
    assert.equal(cixyTranscriptIsSensitive([{ content: CIXY_NEWS_SYSTEM }]), false);
  });

  it("does not fall through to a free provider when a sensitive Anthropic call fails", async () => {
    enable(["gemini", "anthropic"]);
    const seen = scriptedFetch({
      gemini: [{ text: "from gemini" }],
      anthropic: [{ status: 400, body: { error: { message: "Your credit balance is too low" } } }],
    });
    await assert.rejects(
      cixyComplete({ ...ask, messages: [{ role: "user", content: "Routing number 021000021 and account number 123456789" }], sensitive: true }),
      (error: unknown) => {
        assert.ok(error instanceof CixyLlmError);
        assert.equal(error.billing, true);
        assert.match(error.message, /credit balance/);
        return true;
      },
    );
    assert.deepEqual(seen.urls.map(providerOf), ["anthropic"]);
  });

  it("keeps a short persona and trims a very long one for free providers only", async () => {
    assert.ok(CIXY_NEWS_SYSTEM.length <= CIXY_FREE_PROMPT_MAX);
    assert.match(CIXY_NEWS_SYSTEM, /Cixy/);
    assert.match(CIXY_NEWS_SYSTEM, /newsroom/i);
    enable(["cloudflare", "anthropic"]);
    const live = scriptedFetch({
      cloudflare: [{ text: "from cloudflare" }],
      anthropic: [{ text: "from anthropic" }],
    });
    await cixyComplete({ ...ask, system: CIXY_NEWS_SYSTEM });
    const liveBody = JSON.parse(String(live.inits[0]?.body)) as { messages: Array<{ content: string }> };
    assert.equal(liveBody.messages[0]?.content, CIXY_NEWS_SYSTEM);

    const full = `FULL_PROMPT_MARKER ${"word ".repeat(900)}`.trim();
    assert.ok(full.length > CIXY_FREE_PROMPT_MAX);
    const seen = scriptedFetch({
      cloudflare: [{ status: 429, body: { error: "rate limit" } }],
      anthropic: [{ text: "from anthropic" }],
    });
    const result = await cixyComplete({ ...ask, system: full, anthropicModel: SMART_MODEL });
    assert.equal(result.provider, "anthropic");
    const freeBody = JSON.parse(String(seen.inits[0]?.body)) as { messages: Array<{ content: string }> };
    assert.equal(freeBody.messages[0]?.content, CIXY_NEWS_FREE_SYSTEM);
    assert.equal(freeBody.messages[0]?.content.includes("FULL_PROMPT_MARKER"), false);
    assert.match(CIXY_NEWS_FREE_SYSTEM, /newsroom/i);
    const anthropicBody = JSON.parse(String(seen.inits[1]?.body)) as { system: string; model: string };
    assert.equal(anthropicBody.system, full);
    assert.equal(anthropicBody.model, SMART_MODEL);
  });

  it("logs the provider and omits keys and message text", async () => {
    enable(["cloudflare", "gemini"]);
    scriptedFetch({
      cloudflare: [{ status: 429, body: { error: USER_TEXT } }],
      gemini: [{ text: "from gemini" }],
    });
    await cixyComplete(ask);
    const joined = logs.join("\n");
    assert.match(joined, /cixy_llm_answered/);
    assert.match(joined, /"provider":"gemini"/);
    assert.match(joined, /"provider":"cloudflare"/);
    assert.equal(joined.includes(SECRET_KEY), false);
    assert.equal(joined.includes(USER_TEXT), false);
    assert.equal(joined.includes("x-goog-api-key"), false);
  });
});

describe("text calls and JSON", () => {
  it("strips code fences and validates JSON after a billing fallthrough", async () => {
    enable(["cloudflare", "gemini"]);
    const seen = scriptedFetch({
      cloudflare: [{ status: 400, body: { error: { message: "Your credit balance is too low" } } }],
      gemini: [{ text: "```json\n{\"is_news\":false}\n```" }],
    });
    const parsed = await fastJson<{ is_news: boolean }>("You are Cixy.", "Classify this.", 400);
    assert.deepEqual(parsed, { is_news: false });
    assert.deepEqual(seen.urls.map(providerOf), ["cloudflare", "gemini"]);
    assert.equal(stripCodeFences("```json\n{\"a\":1}\n```"), "{\"a\":1}");
    assert.deepEqual(parseJson<{ a: number }>("Sure:\n```json\n{\"a\":1}\n```"), { a: 1 });
  });

  it("sends a card number in fastJson only to Anthropic", async () => {
    enable(["cloudflare", "anthropic"]);
    const seen = scriptedFetch({
      cloudflare: [{ text: "{\"decision\":\"live\"}" }],
      anthropic: [{ text: "{\"decision\":\"held\"}" }],
    });
    const out = await fastJson<{ decision: string }>("You are Cixy.", "My card number is 4242424242424242");
    assert.equal(out.decision, "held");
    assert.deepEqual(seen.urls.map(providerOf), ["anthropic"]);
    const body = JSON.parse(String(seen.inits[0]?.body)) as { model: string };
    assert.equal(body.model, FAST_MODEL);
  });

  it("uses the chain for briefings and keeps web search on Anthropic", async () => {
    enable(["cloudflare"]);
    const seen = scriptedFetch({
      cloudflare: [{ text: "```\nThis is Cixy with Newsxis.\n```" }],
    });
    const written = await smartText("You are Cixy.", "Read the briefing.", { maxTokens: 200, effort: "low" });
    assert.equal(written.text, "This is Cixy with Newsxis.");
    assert.deepEqual(seen.urls.map(providerOf), ["cloudflare"]);

    const research = readFileSync(new URL("../ai/research.ts", import.meta.url), "utf8");
    const anthropic = readFileSync(new URL("../ai/anthropic.ts", import.meta.url), "utf8");
    const pipeline = readFileSync(new URL("../ingest/pipeline.ts", import.meta.url), "utf8");
    assert.match(research, /webSearch:\s*true/);
    assert.equal(research.includes("cixyComplete"), false);
    assert.match(anthropic, /web_search_20260209/);
    assert.match(pipeline, /anthropicConfigured\(\)/);
  });

  it("gives the text routes enough function time", () => {
    const routes = [
      "../../app/api/posts/route.ts",
      "../../app/api/comments/route.ts",
      "../../app/api/support/route.ts",
      "../../app/api/timeline/route.ts",
      "../../app/api/cron/process/route.ts",
      "../../app/api/cron/briefing/route.ts",
      "../../app/api/cron/daily-report/route.ts",
    ];
    for (const route of routes) {
      const source = readFileSync(new URL(route, import.meta.url), "utf8");
      const match = source.match(/export const maxDuration = (\d+)/);
      assert.ok(match, route);
      assert.ok(Number(match[1]) >= CIXY_LLM_ROUTE_MAX_SECONDS, route);
    }
  });
});
