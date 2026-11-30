import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

// Same rules as every Ixis site (docs/I18N.md in Socixis.dev): 12 languages, keyed by English text,
// brand and plan names never translated.
const LOCALES = ["en", "es", "ar", "fr", "pt", "de", "zh", "hi", "tr", "ru", "ja", "ko"];
const BRANDS = ["Socixis", "Cixy", "Ixis", "Apixis", "Contraxis", "Pinixis", "Newsxis"];
const root = new URL("../../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const dict = (locale: string): Record<string, string> => JSON.parse(read(`public/ixl/${locale}.json`));

test("ships a dictionary for all 12 languages, covering every English string", () => {
  const english = Object.keys(dict("en"));
  assert.ok(english.length > 20);
  for (const locale of LOCALES) {
    assert.ok(existsSync(new URL(`public/ixl/${locale}.json`, root)), locale);
    const d = dict(locale);
    for (const key of english) assert.ok(typeof d[key] === "string" && d[key].trim(), `${locale}: ${key}`);
  }
});

test("brand and plan names stay in English in every language", () => {
  for (const locale of LOCALES) {
    for (const [english, text] of Object.entries(dict(locale))) {
      for (const brand of BRANDS) {
        if (new RegExp(`\\b${brand}\\b`).test(english)) assert.ok(text.includes(brand), `${locale}: ${brand} in "${text}"`);
      }
    }
  }
});

test("detection order is saved pick, then country, then browser, then English", () => {
  const src = read("public/ixl/i18n.js");
  const saved = src.indexOf("var saved = readCookie()");
  const country = src.indexOf('fetch("/api/locale"');
  // A saved pick returns before the country lookup starts; the country answer beats the browser.
  assert.ok(saved > 0 && country > saved);
  assert.ok(src.includes('fromCountry || fromBrowser() || "en"'));
  assert.match(src, /RTL = \["ar"\]/);
  assert.match(read("public/ixl/language-picker.js"), /SHARED_COOKIE_DOMAINS = \["apixis\.dev"\]/);
});

test("the root layout loads the translator before hydration and marks hydration", () => {
  const layout = read("src/app/layout.tsx");
  assert.match(layout, /src="\/ixl\/i18n\.js" strategy="beforeInteractive"/);
  assert.match(layout, /<IxlHydrated \/>/);
  assert.match(layout, /suppressHydrationWarning/);
});

test("/api/locale maps the Vercel country header to a language", async () => {
  const { GET } = await import("../../app/api/locale/route");
  const body = async (country: string | null) =>
    (await GET(new Request("https://newsxis.apixis.dev/api/locale", { headers: country ? { "x-vercel-ip-country": country } : {} }))).json();
  assert.deepEqual(await body("sa"), { country: "SA", countryLocale: "ar" });
  assert.deepEqual(await body("US"), { country: "US", countryLocale: null });
  assert.deepEqual(await body(null), { country: null, countryLocale: null });
});

test("translations and the picker skip the middleware", () => {
  assert.match(read("src/middleware.ts"), /brand\/\|ixl\//);
});
