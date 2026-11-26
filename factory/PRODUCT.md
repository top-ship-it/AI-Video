# Reel Factory as a product (plan, started 2026-11-25)

**What we sell:** the Reel Factory installed for each client, on the client's own PC or their own VPS.
- The client logs in to Claude Code with **their own Claude subscription**. No Anthropic API key, and never the seller's login.
- The client adds **their own ElevenLabs API key** in the dashboard. A paid plan is needed for commercial use, and it makes the voice automatic.
- The client's Claude account needs a **paid plan (Pro, Max or higher)**. The free plan cannot log in to Claude Code
  ("Claude Max, Ultra, or Pro is required"). Put this in the sales requirements.
- One install per client. There is **no** shared server holding many clients' Claude logins, because Anthropic does not allow
  products to run on other people's subscription logins.

**What the dashboard must do on its own (no Claude desktop app, no terminal for daily use):**
| Capability | Status |
|---|---|
| Show whether Claude Code is installed and logged in (plan, login method), with login help | Phase A (building now) |
| "Run now" button: starts Claude Code in the background (`claude -p`, the client's login) with the factory prompt | Phase A |
| Live activity feed of what Claude is doing, a Stop button and a history of runs with their logs | Phase A |
| Built-in scheduler, so no Claude app or cron is needed: the dashboard starts the run at the set time | Phase A |
| Brand setup wizard: company, logo, colours, contact, website, facts, photos, topics, language (removes Top Grills hard-coding from run.mjs, tg-kit, tg-outro and the skill) | Phase B |
| Automatic ElevenLabs API voice (client's key and voice), with a credit check | Phase C |
| Dashboard login (password), HTTPS and a VPS installer (Ubuntu: Bun, ffmpeg, Chrome, Claude Code, systemd service) | Phase D |
| Licence and updates: version check, backup and restore of the brand folder | Phase E |

**Licences to keep in order:** pdoom-video (MIT, keep the notice). Google Fonts are OFL. Music in `music/library.json` must allow client
use, or each client uploads their own. Remotion is not used by the factory.

**Rendering on a VPS:** there is no GPU, so WebGL falls back to the CPU. Measure on a 4–8 core VPS with Top Grills as the test client
before setting prices.
