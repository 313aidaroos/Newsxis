# Grok notes

## 2026-12-09 — Free providers before Anthropic

Branch `cursor/cixy-free-providers-241f`. Do not merge from this note. No Vercel env or settings were changed. No secret is written here.

Text calls now try Cloudflare Workers AI, then Gemini, then OpenRouter, then Groq, then Anthropic. A missing key skips that provider. A 429 or a billing error benches that provider for 60 seconds. A timeout does not. If every configured provider is benched, the call tries them anyway. The live Cixy prompt is short, so free models get the full persona. A system prompt longer than 4,000 characters is replaced, for free models only, with the short newsroom persona in `CIXY_NEWS_FREE_SYSTEM`. Anthropic still gets the full prompt. JSON answers have wrapping code fences removed and are parsed before use.

On the chain: story classification (`web/src/lib/ai/classify.ts`, cron `/api/cron/process`), post and comment moderation, the support draft, briefings (hourly, regional, breaking, and the daily report), and Ask Cixy (`/api/timeline`). Routes that make those calls allow at least 60 seconds.

Stays on Anthropic: story research (`web/src/lib/ai/research.ts`, cron `/api/cron/research`) because it uses the Anthropic web search tool. There is no vision call in this app. A user message that contains a wallet balance, a bank or card number, or a trading or account number is sent only to Anthropic, even when the feature normally uses the chain.

Where: `web/src/lib/ai/cixy-llm.ts`, `web/src/lib/ai/anthropic.ts`, `web/src/lib/ai/briefing.ts`, `web/src/lib/ingest/pipeline.ts`, the route `maxDuration` lines named above, `web/.env.example`, and `web/src/lib/__tests__/cixy-llm.test.ts`.

Undo: revert commit `f04d14d` on branch `cursor/cixy-free-providers-241f`. Text calls go back to the Anthropic SDK. Leave any Cloudflare, Gemini, OpenRouter, or Groq variables in Vercel if they were set by hand; this change did not set them.

## 2026-10-17 — Paper newsroom redesign

Branch `cursor/transparent-png-logo-2ef4`. Do not merge from this note.

The site theme is the approved paper newsroom. Logo files in `web/public/brand/` are unchanged. `APIXIS_CLIENT_ID` empty means the header omits sign-in and `/auth/apixis/start` redirects back to `/login?error=signin_not_connected`. Live is three hours (`LIVE_WINDOW_MS`). Globe focus is `focusForStory`. Cixy's offline line is `cixyReadout`. Shares use `/brand/og-image.png`. Health `facebookPage` follows `facebookPageUrl()`, so the default Page counts as linked.

Undo: revert commit `7a39c39` on branch `cursor/transparent-png-logo-2ef4`.

## 2026-10-17 — Official red/blue globe logo

Branch `cursor/transparent-png-logo-2ef4`. Do not merge from this note.

Awad's official `logo-full.png` (1224×1157) and `mark.png` (1224×881) replace the cyan raster. Both files are byte copies of the supplied cutouts. `banner.png` (3072×1170), `facebook-cover.png` (1640×624), and `facebook-profile.png` (720×720) are the supplied files and have no alpha channel. `logo-full-white.png` and `mark-white.png` are derived white silhouettes that keep the original alpha, pending official white art. Square icons pad the mark. `og-image.png` is the lockup on a light red/blue ground. `brand.json` primary is `#0259d9` and accent is `#eb0308`. The newsroom background stays `#05070f`.

Undo: revert commit `d5c5c1a` on branch `cursor/transparent-png-logo-2ef4`.

## 2026-10-17 — Transparent PNG brand kit

Branch `cursor/transparent-png-logo-2ef4`. Do not merge from this note.

There was no raster logo and no central kit under `/workspace/brand-kits`. The SVG globe was the only source. `web/public/brand/` is the raster of that drawing without the rounded `#05070f` plate. Corners of every logo and icon PNG are transparent. `og-image.png` is 1200×630 with the same mark on the Newsxis background, so that card is filled on purpose.

The header and the sign-in card use `/brand/mark.png`. Root metadata, the manifest, and `/favicon.ico` (a rewrite) use the kit. The story image route reads `public/brand/mark.png` and the colors in `brand.json`. The mobile app points at `web/public/brand/mark.png` instead of keeping a second file. `banner.png`, `facebook-cover.png`, and `facebook-profile.png` are pending in `brand.json` and the kit README.

Undo: revert commit `dc09260` on branch `cursor/transparent-png-logo-2ef4`.

The story card route also needed one string per line. Satori 500'd on the summary and the Cixy line because each was two child nodes. That fix is commit `f2774dc`.

## 2026-10-14 — Socixis flag, daily report, social gate

Branch `cursor/feed-report-social-2a3f`, stacked on `cursor/billing-receipts-sponsor-2a3f`. Do not merge from this note. Do not apply `006_daily_report.sql` to project `olwnstniusyyaswxboux` from here.

`socixisFeedEnabled` is off when `SOCIXIS_FEED=off`, on when `SOCIXIS_FEED=on`, and otherwise follows whether `APIXIS_WORLD_KEY` is set. The tab is still on `/feed`. The copied `feed-client` files are untouched.

The daily report cron is `5 * * * *` because Vercel cron is UTC. `isEightPmCentral` uses `America/Chicago`, so 8:00 PM is 01:00 UTC in daylight time and 02:00 UTC in standard time. Opt-in defaults off. The checkbox save returns `daily_report_not_ready` until 006 is applied, and the page says so.

`runSocialQueue` counts `skipped` and does not set `social_posts.status` to failed when the reason is `*_not_configured`, `*_not_connected`, or `credentials_unreadable`. X media goes to `https://api.x.com/2/media/upload`. A bad upload returns null and the tweet is text only.

Undo: revert commit `87fc6a5` on `cursor/feed-report-social-2a3f`.

## 2026-10-14 — Receipts and the sponsor item

Branch `cursor/billing-receipts-sponsor-2a3f`, stacked on `cursor/launch-legal-seo-2a3f`. Do not merge from this note. Do not apply `005_receipts.sql` to project `olwnstniusyyaswxboux` from here.

Redeem used to reject `newsxis.sponsor.briefing` with `not_available_yet`. It now redeems that SKU through the Wallet like the other one-time Ixis products, and writes `revenue_events` with `Paid with Ixis.` Card sponsor calls `POST /api/v1/checkout` with lookup key `newsxis_sponsor_briefing_onetime`. A missing route stays a 501 and writes no receipt.

`/billing` is readable signed out so the prices are public. History and the buy buttons still require Apixis ID. Local receipts use rows this site inserted after `redeem()` or checkout returned `receiptId`. They are not samples.

Undo: revert commit `4703a3a` on `cursor/billing-receipts-sponsor-2a3f`.

## 2026-10-14 — Default Facebook Page URL

Branch `cursor/launch-legal-seo-2a3f` (PR #2). Do not merge from this note.

`NEXT_PUBLIC_FACEBOOK_PAGE_URL` still wins when it is set. Unset or blank uses `https://www.facebook.com/profile.php?id=61595105653913`. `facebookPageUrl` accepts that `profile.php?id=` form. `facebookPageEmbeds` is false for `/profile.php`, so About renders the link and not the page plugin. There is no `sameAs` list and no social-link array in the layout, so the URL was not added to one.

Undo: revert commit `2505c99` on `cursor/launch-legal-seo-2a3f`.

## 2026-10-14 — Legal pages, SEO, Facebook slot, 13+ doors

Branch `cursor/launch-legal-seo-2a3f`. Base `master` (PR #1 is merged). Do not merge from this note.

`NOTES/LAUNCH_READINESS.md` is the launch list. This commit is the public-site slice: terms, privacy, Open Graph, robots, sitemap, the Facebook config slot, and sign-in doors that all stop at `/login` for the 13+ question.

`facebookPageUrl` rejects anything that is not https on facebook.com, m.facebook.com, or fb.com with a path. The Page address is not in the repo, so the slot stays empty until Awad sets `NEXT_PUBLIC_FACEBOOK_PAGE_URL`.

Undo: revert commit `90278a3` on `cursor/launch-legal-seo-2a3f`.

## 2026-10-06 — Advisor migration 004

Branch `cursor/security-billing-safety-c08c`. Pull request: https://github.com/313aidaroos/Newsxis/pull/1. Do not merge from this note. 001, 002 and 003 were not edited.

### Why the public profile view works this way
`profiles_public` had `security_invoker = false`, so it ran as the owner and skipped row security. It is now `security_invoker = true`.

Postgres policies are row policies. They cannot reveal `username` on someone else's row and hide `home_lat` on that same row. The signed-in site reads the caller's full profile (`select *`, age flags, home coordinates) with the user JWT, under "profiles self read". A second policy that lets authenticated read every profile would expose those private columns.

So the directory does not select from `profiles` as the caller. The view calls `private.profile_directory()`. That function is security definer, lives outside the exposed `public` schema, and returns only id, username, display name, avatar, bio, verified reporter, reporter points and created at, and only when `banned` and `age_blocked` are false. Anon and authenticated may select the view. Anon still has no SELECT policy on `profiles`. Authenticated still reads only their own row, unless `is_owner()` is true.

### Other advisor items
Every function in `public` gets `search_path = public, extensions`, including `set_updated_at`, `stories_near` and `is_owner`. `pg_trgm` is moved into `extensions`. The headline trigram index stays valid (`extensions.gin_trgm_ops`). API roles, and `authenticator` when that role exists, use that search path so `%` and `similarity()` still resolve.

`handle_new_user()` and `sync_owner_flags()` are revoked from public, anon and authenticated. Execute remains for `supabase_auth_admin` (signup trigger) and `service_role`. `take_request_allowance` stays service-role only, which is how the server calls it. `set_updated_at` and `protect_profile_privileges` stay executable by authenticated, because a signed-in person updates their own profile and those triggers fire.

The 13 named policies were dropped and recreated with `(select auth.uid())` and the same conditions. "reactions self" is insert, update and delete, so it no longer overlaps the public read. `alert_deliveries`, `master_admins` and `request_allowances` have an explicit deny for anon and authenticated. The service role still bypasses RLS. The foreign keys named in the advisor note each got an index. Unused indexes were left alone.

The old message policies said `m.conversation_id = conversation_id`. Inside that subquery Postgres binds the bare name to `m.conversation_id`, so the check was true for any conversation the person belongs to. 004 uses `messages.conversation_id`.

### Infra notes (nothing in this repo changed them)
(a) Supabase project `newsxis` (ref olwnstniusyyaswxboux, us-east-1, org aqrfqmskbwxyfdzaibue, $10/mo) was created 2026-10-06 ~9:33 PM CT after Awad approved. Undo: pause or delete it in the Supabase dashboard.

(b) Migrations 001–003 were applied ~9:35 PM CT. 004 is applied by the owner after this pull request, not from here. Undo: there is no automatic down migration. Restore the database or drop the objects.

(c) Vercel env vars `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` were set for Preview only on project newsxis. `SUPABASE_SERVICE_ROLE_KEY` is pending. Undo: remove them in Vercel Settings, Environment Variables, or with `vercel env rm <NAME> preview`. No secret values are written down.

(d) Still to do in the Supabase dashboard: enable leaked-password protection (Auth settings), and consider changing the Auth database connection cap from a fixed 10 to a percentage.

Undo the file: revert commit `f636594` on branch `cursor/security-billing-safety-c08c`, or close https://github.com/313aidaroos/Newsxis/pull/1 without merging.

## 2026-10-06 — Home fetch loop, missing page, favicon

Branch `cursor/security-billing-safety-c08c`. Pull request: https://github.com/313aidaroos/Newsxis/pull/1. Same pull request as the security work. Do not merge from this note.

The preview was calling `/api/stories` and `/api/posts` about 17 times a second. Cause: `Globe` idle spin uses `map.setCenter` every animation frame while zoom is under 2.2. MapLibre fires `moveend` for that jump. Home stored the new camera and rebuilt `load`, and `load` depended on `view` even in World mode, where the bbox is not sent. The spin now tags that jump (`newsxisIdleSpin`) and the listener drops it. Home refetches on hours, severity, or the World / This view switch immediately; a pan refetches only in This view, after 400ms of quiet; a 45s timer refreshes either mode. `web/src/lib/home-feed.ts` holds that rule so a test can check it without a map.

Unknown URLs, including `/story/<missing>`, render `web/src/app/not-found.tsx`. `/favicon.ico` and `/favicon.png` are the same mark as `web/src/app/icon.svg`.

Undo: revert commit `f89ea14` on branch `cursor/security-billing-safety-c08c`, or close https://github.com/313aidaroos/Newsxis/pull/1 without merging.

## 2026-10-06 ~9:20 PM CT — Vercel project protection (no code)

A Vercel project `newsxis` (prj_c5I3vU7jDzVlqqcsHsULBmAmzzoR, team 313aidaroos-projects) was created and linked to this repo, with root `web`. The first CLI deploy unintentionally went to production at newsxis.vercel.app. Vercel Authentication (SSO protection) is now ON for ALL deployments, production included, so every URL needs a Vercel login. Crons are left as-is; they return 401 because CRON_SECRET is set for Preview only.

Undo: Vercel project settings, Deployment Protection, set Vercel Authentication back to 'Standard Protection' (previews only), or via API PATCH /v9/projects/newsxis with ssoProtection.deploymentType='preview'. This note does not change those settings.

## 2026-10-06 — Security, billing, age, graphic media

Branch `cursor/security-billing-safety-c08c`. Pull request: https://github.com/313aidaroos/Newsxis/pull/1. Undo by reverting commit `6c18420`, or by closing that pull request without merging. Do not merge from this note.

### Why migration 003 is new
`001_newsxis.sql` and `002_seed_sources.sql` are the scripts `docs/SETUP.md` tells the owner to paste. They may already be applied. Editing them would not change a database that has already run them. `003_security.sql` applies the locks either way. Run it after 001 and 002.

### Master admins
`public.master_admins` is the list. Seeded with alaidaroosawad@gmail.com and awad@apixis.dev. The support mailbox newsxis@apixis.dev is rejected. Policies do not contain email addresses. `profiles.is_owner` is set from that table at signup.

### Wallet gaps (nothing faked)
The copied Wallet SDK (v3.1) does not have these routes yet. Newsxis calls them and shows a coming-soon or empty state when they 404:

1. `POST /api/v1/checkout` — card checkout for the reporter seat (`lookup_keys`, `method: "card"`, `apixis_product: "newsxis"`).
2. `POST /api/v1/subscribe` — Ixis plan that auto-renews (`method: "ixis"`).
3. `GET /api/v1/billing/payments?product=newsxis` — history with date, amount, description, and card or Ixis.
4. `GET /api/v1/billing/subscriptions?product=newsxis` — next renewal and cancel-at-period-end.
5. `POST /api/v1/billing/subscriptions/cancel` — cancel at the end of the paid period.

Catalog keys the Wallet still needs: `newsxis_reporter_activation`, `newsxis_reporter_monthly`, `newsxis_boost_story_onetime`, `newsxis_sponsor_briefing_onetime` (aliases of the dotted SKUs). Sponsorship checkout is not sold yet (`not_available_yet`).

What already exists and is used: Ixis `redeem()` (one charge, not auto-renew), `entitlements()` (`renews_at` when the Wallet sends it), and `walletBalance()` history for Ixis lines only. A billing page visit copies a real active entitlement’s `renews_at` onto the profile. It does not invent a date.

Newsxis has no Stripe keys and no Stripe SDK.

## 2026-12-09 — Bosco: free-AI env added in Vercel, PR merged
- Added env names only (no values here): GEMINI_API_KEY, OPENROUTER_API_KEY, CLOUDFLARE_AI_API_TOKEN, CLOUDFLARE_AI_ACCOUNT_ID, on Vercel project newsxis, Production and Preview, as sensitive. The Cixy free-AI PR was then squash-merged on Awad's go (2026-12-09).
- Undo: revert the merge commit and delete those 4 env vars from the Vercel project.
