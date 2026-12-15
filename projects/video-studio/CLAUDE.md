# Video Studio — 2D animated YouTube pipeline

> **Binding:** read `docs/PROJECT_INSTRUCTIONS.md` first. It holds the owner's permanent project instructions (Prompt 1, adopted 2026-11-24) and overrides anything below that conflicts with it.
> - Characters: **Zoo** and his dog **Badger**. Approved sheets are in `reference/model-sheets/`. The reusable assets live in `src/characters/` and are never redesigned per scene.
> - Per-episode prompt: `docs/prompts/03-episode.md`. Drift repair: `docs/prompts/04-fix-drift.md`. Character build spec: `docs/prompts/02-build-characters.md`.
> - Style: flat vector, near-black outlines, at most one flat shadow tone per colour, default background `#E6E8EB`, teal `#29B8AD` accent. No gradients, glow, texture or halftone.

Code-driven pipeline: topic → research → script → storyboard JSON → voice → Remotion render (long-form + Shorts) → thumbnails → `publish.md` → QA. All art is React/SVG drawn in code. No stock footage, no copyrighted assets.

## Status

| Phase | Scope | State |
| --- | --- | --- |
| 0 | Environment, Remotion + skills, 3 s test render, this file | **Done 2026-11-23** |
| 1 | `brand.json`, host character, 7 scene templates, transitions, lower third | Not started |
| 2 | Pilot: 60–90 s video, 1 Short, 3 thumbnails, `publish.md` | Inputs partly in (see Owner decisions) |
| 3 | One-command hardening, `channels.md` (10 niches), 4-week calendar | Not started |

Stop for owner review at the end of every phase.

## Owner decisions (2026-11-24)

- **Channel:** Zoora AI, @ZooraTechnologies. Profile in `content/zoora-ai/CHANNEL.md`.
- **Format:** second-person life-story videos, modelled on a reference the owner supplied (`content/zoora-ai/REFERENCE.md`). Genre only: we never copy that creator's character, art or scripts.
- **Voice:** Kokoro (free, local, via kokoro-onnx).
- **Owner time zone:** Oklahoma, US Central Time (`America/Chicago`), set 2026-11-24. Every schedule (daily Threat Brief, weekly batch, publishAt slots) uses it. The proposed daily run starts at about 04:43 CT so the approval draft is ready by about 06:00 CT; it is created only after the daily system passes its proof run, pending the owner's OK on the time.
- **Daily Threat Brief scheduled task:** `trig_01LJTL8SCY8N8mvLpvnCHUeX`, daily at 04:43 America/Chicago (first run 2026-11-25). Each run starts a fresh cloud session that follows docs/DAILY_BRIEF.md and sends the approval packet to the owner's phone. It has no MCP connectors (none are needed). It never uploads or posts without the owner's explicit APPROVE.
- **Dubbing launch languages (owner, 2026-11-24): Spanish and Brazilian Portuguese first** (largest reachable YouTube regions). Other supported languages: Hindi, Italian, Chinese (experimental). Japanese is blocked until a real G2P works. French is excluded: Kokoro has no male voice.
- **Zoo voice — DECIDED (owner, 2026-11-24): Kokoro `im_nicola` for EVERY language** (en, es, pt-br, hi, it, zh). The owner accepted the Italian accent in other languages. This is binding: the voice step and every episode use `--voice im_nicola` (the map lives in `content/zoora-ai/channel.json`). Do not use am_michael, em_alex or pm_alex for Zoo.
- **Host: Zoo + Badger (superseded by docs/PROJECT_INSTRUCTIONS.md and the approved sheets).** Earlier note: An original adult human guy, deadpan with dry humour, appearing in every video. The owner rejected the 3 concepts in `src/styleframes/` (keep them only as references). The drawing style is not chosen yet; the owner will follow up. His deadpan comes from timing and a flat mouth, **not** half-lidded eyes: that is the reference creator's protagonist trait.
- **Pilot story:** "POV: You become a top caller on Pump.fun". Cautionary, grounded in real on-chain investigations, fictional composite characters, no real names unless sources support it. Next video: "You created an autonomous AI trading agent hedge fund".
- **Pilot CTA:** subscribe only, no product pitch.

## Channel 2: Zoodger News, crypto news and OPSEC (code id `zoora-security`) — owner rules, 2026-11-24 and 2026-11-28 (binding)

- **Format:** "The Zoo & Badger Show", a talk-show / podcast set. Zoo hosts and talks. Badger is the nonverbal co-host (PROJECT_INSTRUCTIONS): his reactions carry the jokes. Recurring segments: Rekt Meter, Badger's Red Flag, Zoo's One Fix, Scam of the Week.
- **Scope (owner, 2026-11-24; widened on 2026-11-28, see the block below): crypto security AND AI security.** That includes AI-agent exploits and prompt injection incidents, malicious AI tools, plugins and skills, deepfake and voice-clone scams, AI-powered phishing, and AI-washing frauds. The same rules apply. The radar gets AI-security sources added after its first build lands.
- **AI-security lane (built 2026-11-24):** the radar reads 9 more sources (the AI Incident Database only as tier-C discovery) and tags every incident `lane` crypto, ai or both; AI stories are scored on concrete harm instead of dollars and pass the same gates. Details: `scripts/radar/README.md`, `docs/DAILY_BRIEF.md`.
- **Owner decisions, 2026-11-28 (binding; where a line below disagrees, this block wins and that line is marked):**
  1. The news channel is now the focus. The owner's words: "A crypto and OPSEC news YouTube."
  2. Coverage widens from security only to **all crypto news plus OPSEC**. New: general crypto news (regulation and policy, enforcement and court actions, launches and protocol upgrades, company and industry events). Kept: the crypto-security lane and the AI-security lane. OPSEC means practical personal security for people who hold crypto (wallets, devices, accounts, phishing, SIM swaps, privacy).
  3. Format: **one weekly broadcast of 5 to 8 minutes** with several stories (`ShowEpisode`), plus a 45 to 60 second Short **only on days when a story is worth it**.
  4. Unchanged and still binding: no price, market or investment talk (price moves, trading, predictions and token promotion stay out, in every lane, the new one included); the four rules below (label developing stories and pin corrections; attribute every fact; no daily video without real analysis; accuracy first); no names of private individuals or suspects; no exploit how-tos; no income claims.
  - Never weaken a gate, a redaction rule or a test to make something pass. New coverage gets new rules on top of the existing ones.
  - **Dropped:** the Zoora AI story video was dropped by the owner on 2026-11-28 and gets no further work.
- **Crypto-news lane (built 2026-11-29; the radar's lane id is `general`, which is not the general claim gate in `scripts/claims`):** the radar writes these stories to the `general` block of its daily file, never to `top` or `alsoSeen`. Each has a category (regulation, enforcement, launch, company), a stage (proposed, alleged, announced ...), a status (confirmed needs a primary document or two outlets that do not credit each other) and figures with a role, never a loss. Stories about a person, from one aggregator or from a rumour are held for the owner and never offered. On the first live days nothing in the lane was confirmed. Details: `scripts/radar/README.md`, `docs/DAILY_BRIEF.md`.
- **Weekly broadcast (preparation built 2026-11-29):** `node scripts/daily/run.ts weekly prepare --week <ISO week>` writes `content/zoora-security/<Sunday>-weekly/brief.json` and `WRITER.md`; `weekly check <Sunday>-weekly` runs the pre-checks and both gates. The weekly voice, render, approval packet and approve steps are **not built**: no weekly broadcast is published before they exist. As the rules stand the news gate requires a fund-flow analysis in a weekly round-up (R7); only the owner can change that. The weekly needs the daily radar files committed every day (a week with fewer than 5 is "thin" and is not prepared without `--allow-thin`).
- **News gate 1.2.0 (2026-11-29):** new codes on top of the old rules for stages, legal status, figures by role, market and promotion talk, a company's own claims, time words, source titles and the weekly round-up. List and examples: `scripts/news/README.md`.
- **Not planned:** a games channel (owner, 2026-11-24). **Proposed, pending the owner's go-ahead:** a Markets (stocks) channel: news and analysis only, no recommendations, SEC-filings data, and dubbing limited until each region's adviser rules are checked.
- **Name:** the host is **"Zoo"** (title case; owner, 2026-11-24). On-screen text, the show logo ("The Zoo & Badger Show") and docs use "Zoo". A full sweep of code comments and labels is pending until the running workflows finish.
- **Badger vocalizations (owner request, 2026-11-24):** Badger may make REAL dog sounds recorded from the owner's actual dog (Snapchat clips the owner will supply), such as huffs, grumbles, whines and "talking". He stays nonverbal: no words, no synthesized dog voice. Clips must contain no background music, no Snapchat sounds, lenses or voice filters, and no other people's voices. Use them sparingly (1-3 per Short), as punchlines AFTER Zoo's lines, never over his speech. Badger's mouth and ears are animated from the clip's amplitude (a small rig extension: a mouth-open control, with no redesign). Joke captions such as "[Badger: absolutely not]" are optional and need the owner's OK.
- **Cadence (superseded 2026-11-28, see the block above: one weekly broadcast of 5 to 8 minutes, and a Short only on days when a story is worth it):** a daily Short (one incident, how it worked, one fix), "what we know" Shorts for major incidents, a weekly long-form round-up with fund-flow analysis, and evergreen explainers that every news video links to. Still holding: "what we know" Shorts on the owner's call, the fund-flow requirement of the round-up (news gate R7), and the evergreen explainers.
- **Pipeline:**
  1. The news radar drafts with sources.
  2. The claim gate runs: confirmed facts only, attributed, no naming of suspects, no exploit how-tos.
  3. The owner approves on his phone (about 5 minutes per video).
  4. Render, publish kit, auto-announcer and the daily "Threat Brief" email.
- **Rules:**
  - Label developing stories "developing" and pin corrections.
  - Don't redraw or speculate about others' material; attribute every fact.
  - Don't publish daily unless each video adds real analysis.
  - A strike on either channel endangers both, so accuracy comes first.
- **Plain words (owner, 2026-12-01, binding).** The owner's words: "explanations of the video of what's going on need to be simple and enough people can understand ... you gotta give them ways to understand it." Every script, daily or weekly, is written for an adult who has never used crypto and hears each line once:
  1. Say what happened in everyday words. A technical word appears only if the viewer needs it, and is explained where the viewer first hears it (the same sentence or the next), as briefly as stays true (aim for eight words: "USDC, a company's dollar coin").
  2. Give ways to understand: at most one everyday comparison per hard idea, worded as a comparison ("like", "think of it as"). A comparison never adds a fact and never changes what a source said.
  3. One idea per sentence, 18 words at most.
  4. Say once why it matters to an ordinary person.
  5. Fewer facts, explained, beat more facts, unexplained: when time is short, cut a fact, never the explanation.
  6. Nothing here loosens another rule: attribution, stage words, DEVELOPING, exact figures, no price talk, no names and no how-tos all stay.
  The writer's check is `node scripts/plain/check.ts <content folder | script.json>`; its reviewed word list is `scripts/plain/glossary.json` (see `scripts/plain/README.md`). It is a writer's check, not a build gate yet.
- **Zoora AI channel cadence (written 2026-11-24; see the 2026-11-28 block above: the news channel is the focus and the story video was dropped):** 2 long story episodes a week plus daily Shorts cut from them. The best security stories later become Zoora AI "POV" episodes, so the two channels feed each other.

## Art quality rules (owner, 2026-11-24) — binding

- **Charts must be accurate.** Green candles go **up** (close > open); red candles go **down** (close < open). Wicks run to high/low. Every OHLC series must pass validation (high ≥ max(open, close), low ≤ min(open, close), positive prices). No amber, cyan or red-going-up candles. All 3 current style frames break this rule.
- **Smooth and professional, nothing blotchy.** No halftone dot patterns, no heavy SVG glow/blur filters, no muddy dark gradients that band after compression.
- The full guide is `docs/ART_GUIDE.md` and the chart spec is `docs/CHART_SPEC.md` (being written by the art-quality study).
- **Real market data:** this session blocks GeckoTerminal, DEX Screener, CoinGecko, Binance and the Crypto.com API. The Crypto.com connector is installed but not connected. Fictional stories use validated synthetic OHLC data.

## Commands (exist now)

Run from `projects/video-studio/`.

| Command | What it does |
| --- | --- |
| `npm ci` | Install pinned dependencies |
| `npm run studio` | Remotion Studio preview (needs a forwarded port; not useful in a headless cloud session) |
| `npm run test-render` | Render `TestCard` → `out/test.mp4` (3 s, 1920×1080, 30 fps) |
| `npm run test-still` | Render frame 45 of `TestCard` → `out/test.png` |
| `npm run typecheck` | `tsc --noEmit` |
| `npx remotion compositions` | List composition IDs |
| `npx remotion render <id> out/x.mp4 --props=path.json` | Render any composition with storyboard props |
| `npx remotion still <id> out/x.png --frame=N` | Render one frame (thumbnails) |

Always pass the composition ID; without it Remotion opens an interactive picker.

### Planned (not built yet — do not document as working)

- `npm run make -- <channel>/<slug>` — full pipeline, one command (Phase 3).
- `npm run voice -- <slug>`, `npm run qa -- <slug>`, `npm run shorts -- <slug>` (Phase 2–3).

## Environment facts (verified in this cloud session, 2026-11-23)

| Item | Value |
| --- | --- |
| Node / npm | v22.23.5 / 10.9.9 |
| ffmpeg / ffprobe | 6.1.1 (`/usr/bin`) |
| CPU / RAM | 4 cores / 15 GB |
| Remotion | 4.0.541 (pinned; all `@remotion/*` must share one exact version) |
| React / TypeScript | 19.2.0 / 5.9.3 |
| Browser | `/opt/pw-browsers/chromium_headless_shell-<N>/chrome-headless-shell-linux64/chrome-headless-shell` — auto-detected in `remotion.config.ts` (highest `<N>` wins); override with `REMOTION_BROWSER_EXECUTABLE` |
| Test render | 90 frames in ~18 s wall clock at concurrency 3; H.264 High, yuv420p, BT.709, 3.000 s |

### Network (probed with curl through the session proxy)

| Host | Reachable | Needed for |
| --- | --- | --- |
| registry.npmjs.org, pypi.org | Yes | Packages, `@fontsource/*` fonts |
| raw.githubusercontent.com | Yes | Reading Remotion docs source when remotion.dev is blocked |
| remotion.media | **No (403)** | Remotion's own browser download → we use the preinstalled one |
| www.remotion.dev | **No** | Docs → read `.claude/skills/*` or raw.githubusercontent.com instead |
| api.elevenlabs.io | **No** | ElevenLabs voice (needs allowlist + key) |
| huggingface.co | **No** | Piper voices, `kokoro` (PyTorch) package. Not needed: use kokoro-onnx below |
| github.com `/<owner>/<repo>/releases/download/...` | **Yes** (302 → release-assets.githubusercontent.com) | Kokoro ONNX model + voices |
| github.com web pages / api.github.com for repos outside this org | **No (403)** | Nothing required |
| support.google.com, developers.google.com, www.youtube.com, blog.youtube | **Yes** (allowed after this probe; the live list is the environment's allowed hosts) | YouTube policy re-checks: read the page itself |
| www.sec.gov, www.law.cornell.edu | **Yes** (allowed 2026-12-15) | SEC releases and website terms; US statutes, rules and court opinions: read the page itself |
| www.tradingview.com, twelvedata.com, support.twelvedata.com, www.tiingo.com | **Yes** (allowed 2026-12-15) | Chart and market-data licence terms (Tiingo's documentation and pricing pages load their text by script from another host, so they cannot be read here) |
| elevenlabs.io, data.sec.gov, ftc.gov | **No** | Policy re-checks: do them in a browser (see `docs/research/`) |
| fonts.googleapis.com | Yes, but don't rely on it | Use `@fontsource/*` from npm so renders never fetch fonts |

Never widen network access silently: propose the exact host through the environment tools and let the owner approve. Never put API keys in files, env vars committed to git, or chat — use the secure credential form.

## Remotion rules for this repo

- `remotion.config.ts` sets: preinstalled browser, JPEG frames, `yuv420p`, BT.709, overwrite, concurrency 3 (`REMOTION_CONCURRENCY` overrides).
- The installed `remotion-render` skill says to use Remotion's bundled browser. That is impossible here (remotion.media blocked); the owner explicitly asked for the preinstalled browser, so keep `setBrowserExecutable`. On a machine with open network, unset it by removing `/opt/pw-browsers`-detection or setting `REMOTION_BROWSER_EXECUTABLE`.
- Every composition is driven by props (storyboard JSON). No hard-coded copy in templates.
- Durations come from voice audio (`calculateMetadata`), never guessed.
- Agent skills live in `.claude/skills/`: the 13 skills from `remotion-dev/skills` at commit `89c8afa`, recorded in `skills-lock.json`. They were installed with `npx skills@1.9.0 add remotion-dev/skills --skill '*' --agent claude-code --copy -y`. Remotion's docs prefer `npx remotion skills add` inside a Remotion project; it installs the same skills via `skills@1.7.0`. Update with `npx skills update -p`. Read `remotion-best-practices` before writing compositions.
- Upgrades: keep every `remotion` / `@remotion/*` package on one exact version, and use the `remotion-upgrade` skill. We pinned 4.0.541 (2026-11-05), not the same-day 4.0.546. Remotion 5 is not released yet.

## Repository layout

```
projects/video-studio/
  CLAUDE.md               this file
  remotion.config.ts      render config (browser, pixel format, colour space)
  src/index.ts            registerRoot
  src/Root.tsx            composition registry
  src/compositions/       compositions (TestCard now; templates in Phase 1)
  .claude/skills/         Remotion agent skills (copied, locked)
  out/                    renders — gitignored, never commit
  content/<channel>/<slug>/   research.md, script.md, storyboard.json, publish.md (Phase 2)
```

Commit sources, templates, scripts, and content text. Never commit renders (`out/`), generated audio (`public/generated/`), or secrets.

## Voice (TTS)

| Option | State | Facts |
| --- | --- | --- |
| **Kokoro via `kokoro-onnx`** (free, local) | **Works here, tested 2026-11-23** | `pip install kokoro-onnx==0.6.1 soundfile` (PyPI). Model files: `https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/kokoro-v1.0.int8.onnx` (114,119,327 B, sha256 `ae315a79…ee9c`) and `voices-v1.0.bin` (28,214,398 B, sha256 `bca610b8…f7d`). `Kokoro.create_timed(text, voice, speed, lang='en-us')` → `(audio, 24000, [Timing(phoneme,start,end)])`: **phoneme-level** timings, so word boundaries come from space phonemes. Speed test: 5.47 s of audio in 4.69 s on 4 CPUs (int8). Weights are Apache-2.0; kokoro-onnx is MIT; its `phonemizer` dependency is GPL-3.0 (a tool dependency, not a licence on the audio it produces). |
| **ElevenLabs** (paid, best quality) | Blocked until the owner approves host `api.elevenlabs.io` and adds a key through the credential form | `POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps`, header `xi-api-key`. Response: `audio_base64` plus `alignment`/`normalized_alignment` {`characters`, `character_start_times_seconds`, `character_end_times_seconds`}, i.e. **character-level**, not word-level. Recommended model `eleven_v4` (stability + similarity_boost only, no SSML); not yet tested whether it returns non-null alignment. Free plan: non-commercial, attribution required (unverified). Cheapest commercial plan: Starter, ~$6/mo, 30k credits (conflicting sources). |
| Piper | Not used | Voices are on huggingface.co (blocked). Engine is now GPL-3.0 (`OHF-Voice/piper1-gpl`). Phoneme alignment is experimental only. |

Never clone or imitate a real person's voice.

## Platform rules the pipeline must follow

Full evidence, sources and dates: `docs/research/platform-facts-2026-11-23.md`. ✅ = primary source read. ⚠️ = official page blocked here; fact taken from search-index extracts or secondary sources. Re-check ⚠️ items in a browser before relying on them.

**Remotion licence ✅.** Free for individuals and for-profit organisations with ≤3 employees. Remotion 5 (not yet released) will count **all people** sharing the codebase, contractors included. If more than 3 people work on this studio, a licence is needed: "Creators" $25/seat/month, or "Automators" $0.01/render with a $100/month minimum. Remotion 5 will also need Node 22 and `licenseKey` (`free-license` for free users).

**Fonts ✅.** Use `@fontsource/*` npm packages (OFL-1.1, files bundled) loaded with `@remotion/fonts` + `staticFile`, or the package CSS. Do **not** use `@remotion/google-fonts`: it fetches from fonts.gstatic.com at render time. Candidates: Anton (thumbnail headlines), Montserrat, Inter (captions). All three are OFL with no Reserved Font Name.

**Monetisation ✅** (YouTube Help, read 2026-12-15: "YouTube Partner Program overview & eligibility", answer 72851, and "Changes to the YouTube Partner Program", answer 12843009).
- Ads today: 1,000 subscribers + 4,000 qualified watch hours in the last 12 months, or 1,000 subscribers + 10M qualified Shorts views in the last 90 days. Watch hours from the Shorts feed do not count towards the 4,000.
- From **2027-02-01**, entry for new creators: 1,000 subscribers + 8,000 qualified watch hours in the last 365 days, or 20M qualified Shorts views in the last 90 days. "If you are already in YPP, your status is not impacted by this update."
- From 2027-02-01, earning each month from the Shorts pool needs 10M qualified Shorts views over the last 90 days. Missing it does not remove a channel from the programme and does not touch long-form earnings.
- Fan funding and Shopping, unchanged: 500 subscribers and either 3,000 qualified watch hours in the last year or 3M qualified Shorts views in the last 90 days. ⚠️ The older "3 uploads in 90 days" condition was not on the pages read.

**Inauthentic content ✅** ("YouTube channel monetization policies", answer 1311392, read 2026-12-15; renamed from "repetitious" on 2025-07-15). These cannot be monetised: content that "looks like it’s made with a template" or feels repetitive across a channel's videos; "Image slideshows, templated storylines, or scrolling text with minimal or no narrative, commentary, or educational value"; and "AI-generated content made with generic or unoriginal templates giving the impression of mass production without adding the creator’s original, authentic insights or perspective". The same intro and outro are fine when "the bulk of your content is different". Every video needs its own structure, real commentary, and owner review.

**AI personas on sensitive topics ✅** (same page, read 2026-12-15). The section in full: "This policy refers to channels that use AI-generated personas to deliver information on sensitive topics. This includes any content that presents itself as a human expert providing advice to viewers on topics such as health, legal issues, finances, or politics. To protect viewers who may be confused or otherwise negatively impacted by this content, channels uploading this content will not be allowed to monetize." A listed example: "AI-generated podcast hosts offering financial guidance, investment tips, or wealth management advice". The page does not define "AI-generated persona", and no official definition was found. A violation of these policies "may result in monetization being suspended or permanently disabled on all or any of your accounts". Open question, put to the owner on 2026-12-15: whether an animated host with a synthetic voice counts, for crypto news and for the proposed markets channel.

**Automatic dubbing ✅** (answer 15569972, read 2026-12-15). It is "enabled by default for eligible creators", covers 20 languages from English, and YouTube "may also generate dubs for previously published videos". The channel setting turns it off or sets "Publish manually". A YouTube machine dub is not one of our reviewed dubs: choose the setting for each channel with the owner.

**Format specs ⚠️.**
- Shorts: ≤3 min, vertical or square.
- End screens: last 5–20 s of a video ≥25 s long. Not available on made-for-kids videos.
- Chapters: start at `00:00`, ≥3 timestamps, each chapter ≥10 s.
- Thumbnails: the current Help page says up to 3840×2160 (minimum width 640), 2 MB on mobile and 50 MB on desktop. The API takes JPEG/PNG up to 50 MiB since July 2026. **We render 1280×720 PNG and keep files under 2 MB.**
- Loudness: YouTube publishes no official target. Normalise to −14 LUFS integrated with a −1 dBTP true-peak ceiling (community consensus).

**AI label ✅.** Not required for clearly animated content narrated by a generic TTS voice. Required if a real person appears to say or do something they did not, or if a real person's voice is synthesised.

**Disclosures ✅ (FTC 16 CFR 255, revised 2023-07-26).**
- Material connections (ownership, payment, free product, affiliate links) must be disclosed in the video, both spoken **and** on screen, and in the description near the links.
- Own product: say "I built this" / "This is my project" unless that is already obvious.
- Fake or AI-generated testimonials are banned (16 CFR 465), with civil penalties.
- YouTube paid-promotion box: tick it whenever a third party gives value. Default to ticking it for own-product promotion too, because YouTube's page counts own-brand endorsements when the relationship isn't clear ⚠️.

**Made for kids ✅.** The audience must be set on every video. Animated characters are a child-directed factor. The FTC penalty is up to $53,088 per violation (2025 level, not adjusted in 2026). Default for this studio is **"No, not made for kids"** (tech and crypto content for adults). Avoid kid-appeal styling: nursery palettes, toys, simple songs.

**Crypto ✅/⚠️.** YouTube bans cryptophishing (requests for wallet details), scams, and links to uncertified gambling, which since 2025-11-17 includes NFTs/items with monetary value ⚠️. SEC §17(b) requires disclosing compensation when touting a security. SEC/CFTC Release 33-11412 (2026-03-17) treats meme coins as "digital collectibles" ⚠️ (text not read). The FTC Act §5 bars deceptive claims. The UK FCA promotions regime applies to UK viewers wherever the creator is (criminal offence). **Script rules:**
- No price predictions, return or income claims, or "buy" calls.
- Disclose holdings.
- No giveaways or airdrops tied to buying.
- No third-party logos (Solana, Telegram, Pump.fun) without checking their brand rules.
- Synthetic demo data only: no real users' handles, wallets or messages.
- Any video that promotes the AAI coin itself needs legal review first.

**Music ⚠️.** YouTube Audio Library terms could not be verified here. Until the owner checks them: use only tracks marked "Attribution not required", or CC BY tracks with exact credit in the description. Don't reuse them off YouTube. Or use no music.

**Upload automation ⚠️ — manual upload for now.**
- Quota: 10,000 units/day plus a separate videos.insert bucket. The insert reference says 1 unit per call, 100 calls/day; the quota calculator still says 1,600 (conflict).
- Other costs: thumbnails.set 50, videos.update 50, captions.insert 400.
- Since 2026-11-02 ✅, uploads from unverified projects are no longer forced private, and **omitted `privacyStatus` defaults to public**. Always send `privacyStatus: private`.
- API-settable fields ✅: `status.selfDeclaredMadeForKids`, `status.containsSyntheticMedia`. `paidProductPlacementDetails` exists, but whether it can be written is unconfirmed. Keep that Studio step manual.
- OAuth refresh tokens expire after 7 days while the consent screen is in "Testing".

## Creator business tools

The business side lives in `projects/creator-hub` (see its `README.md`):

- the tracked link hub, `https://go.zoora.ai/go/<offer>?v=<video>&s=<source>`, with automatic disclosures and region rules;
- the `/studio` order page and the `/subscribe` email signup;
- the comment scam guard, the revenue dashboard and newsletter drafts.

The publish kit connects each episode to them. Run it from `projects/video-studio/`:

| Command | What it does |
| --- | --- |
| `node scripts/publish-kit/cli.ts <channel>/<slug>` | Reads `content/<channel>/<slug>/episode.json` and writes `out/publish/<channel>/<slug>/`: the YouTube description and pinned comment; Shorts, TikTok, Reels, X and Instagram text with hub links and disclosures; captions; `render-plan.sh`; `checklist.md`; and `kit.json`. Exit 0: every check passes. 1: written, but checks fail. 2: bad input |
| `node --test "scripts/publish-kit/*.test.ts"` | Its tests. Use the glob: Node 22 fails on a bare directory |

- Offer links go only through the hub. Offers come from `../creator-hub/config/offers.json` (gitignored), else `offers.example.json`, where every offer is inactive.
- Every scene that promotes an offer says the disclosure out loud and shows it on screen. Region-restricted offers are never named in titles, posts or narration.
- Details: `scripts/publish-kit/README.md`. CI: `.github/workflows/creator-hub.yml`.

## Media multipliers

One episode becomes the video in three languages, its Shorts and thumbnails, the platform texts and six more assets (article, podcast, X thread, Telegram, LinkedIn, newsletter), and its retention data feeds back into the templates. The end-to-end map, with every command, the steps that need the owner and the owner-inputs checklist, is `docs/MEDIA_PIPELINE.md`.

| Tool | What it does | Doc |
| --- | --- | --- |
| `node scripts/facts/cli.ts` | Fact bank: verify a fact once, cite it in every episode and language | `docs/FACT_BANK.md` |
| `node scripts/batch/cli.ts` | Weekly batch: plan, writer packets, farm drafts, one review page, the uploader's approval records | `docs/WEEKLY_BATCH.md` |
| `render-requests/<id>.json` + `node scripts/farm/farm.ts validate` | Render farm on GitHub Actions: every language and format in parallel, outputs encrypted to the owner's key | `docs/RENDER_FARM.md` |
| `creator-hub/tools/uploader` | Upload by API after the owner's approval: always private, scheduled for the approved slot | its `README.md` |
| `node scripts/assets/make.ts <channel>/<slug>` | 6+ assets per episode, drafts only | `docs/ASSETS.md` |
| `creator-hub/tools/retention` | Scene-level retention; proposals for template rules | its `README.md` |

- Agents prepare; the owner approves and publishes. A session relays an approval only as the owner's own reply, verbatim (`batch approve --reply`, `daily/run.ts approve --reply`). Agents never run `uploader approve --confirm`, `upload --apply` or `announcer post --apply` for him; the daily posts announcements only if the owner himself puts `--apply` in `DAILY_ANNOUNCER_CMD`.
- "Manual upload for now" (Platform rules above) now means: manual unless the owner asks for API uploads. The uploader always sends `private`, never schedules a video with paid promotion, and settles the quota conflict: `videos.insert` costs 1 call of a separate 100-a-day bucket (its README, verified facts read 2026-11-24).
- A pushed storyboard is public for good: run the claim gate (`farm.ts validate`) before pushing a render request, or render locally. YouTube sign-ins stay on the owner's computer, never in repository secrets. The farm reads only `RENDER_HANDOFF_KEY` from the `render-farm` environment; `RENDER_ARTIFACT_KEY` is retired.
- Gate receipts (2026-11-24, fixes the old "plan refuses every real episode" blocker): `farm.ts validate render-requests/<id>.json`, run where the gitignored `data/private/names.txt` exists, runs the claim gate with the list and writes `render-requests/receipts/<id>.json` (sha256 of the request and of every file in each `content/<channel>/<slug>/`; no names or list data). Validate last, then commit the request, its receipt and the script folders together. On GitHub the `plan` job runs the gate with `--no-names` and refuses a request whose receipt is missing, stale or edited. A receipt alone never starts a render. Details: `docs/RENDER_FARM.md`, "Gate receipts".

## Daily Threat Brief (channel 2)

The Short, the weekly broadcast's preparation and the Threat Brief email for `zoora-security` follow **`docs/DAILY_BRIEF.md`**, the morning runbook a scheduled session uses (proposed for 04:43 America/Chicago; the scheduled task is created only after the owner OKs the time). Run it from `projects/video-studio`:

| Step | Command | Result |
| --- | --- | --- |
| Radar, story pick, brief | `node scripts/daily/run.ts prepare [--date] [--radar live\|reuse] [--pick <incident id>]` | The full radar file in `.cache/radar/full/` (local) and its public copy `content/zoora-security/radar/<date>.json`; `content/zoora-security/<date-slug>/brief.json`, `WRITER.md`, `research.md` (local, gitignored) and `brief.public.json`. Exit 3 means no video today |
| Storyboard | The writer follows that `WRITER.md` | `storyboard.json` in the show's format (`src/show`) |
| Both claim gates, voice (`im_nicola`), ShowShort render, thumbnails, publish kit, approval packet | `node scripts/daily/run.ts build <date-slug>` | `out/approval/<date-slug>/approval.html` and `short.mp4`. Exit 0 means ready to approve |
| The owner's approval, then the announcer and Threat Brief drafts | `node scripts/daily/run.ts approve <date-slug> --reply "<his exact reply>"` | `approval.json` (local) and `approval.public.json`, and the drafts. Nothing posts unless he opts in to `--apply` himself |
| Before every commit | `node scripts/daily/run.ts check-public --staged` | Read-only check of the STAGED BLOBS (what the commit carries, never the files on disk); refuses any path but the public ones. Exit 0 only if all pass. It refuses to run unless the gate's own code and data (`scripts/news`, `scripts/daily`, `scripts/radar` and the files they import or read, `GATE_INPUTS` in `scripts/daily/lib/check-public.ts`), hashed on disk by the check itself, equal HEAD and the upstream (`--all` only warns). An upstream that is a local branch is refused; with no upstream it prints one warning line and compares with HEAD only |
| The weekly broadcast: rundown, brief, both gates (no voice, render or approval yet) | `node scripts/daily/run.ts weekly prepare --week <ISO week>`, then `weekly check <Sunday>-weekly` | `content/zoora-security/<Sunday>-weekly/brief.json` and `WRITER.md`, `out/daily/<week>/rundown.md`. Exit 3 means no broadcast this week |

- **Public copy (2026-11-29, binding): nothing derived from a source's text is committed.** This repository is public and no one reads the daily files before they are pushed, while name redaction is heuristic. So the automated path commits only: every day `content/zoora-security/radar/<date>.json` (the radar's PUBLIC copy: structured fields, a name only when it is an exact entry of `scripts/news/allowlist.json` AND a structured organisation record backs it (decision D6: a tracker on a closed list, today DefiLlama hacks, whose own record name is that entry and whose own category is an organisation category; the basis is `structuredRecord`; free text never names a subject, and a crypto-news story is never named; a name becomes public only by a reviewed allowlist edit), links as `<outlet>@<time>`, no rows about a person), and after the owner's APPROVE the episode's `storyboard.json`, `episode.json`, `brief.public.json` and `approval.public.json`, staged path by path and validated by `check-public --staged`. The full radar file (`.cache/radar/full/`), `brief.json`, `WRITER.md`, `research.md` and `approval.json` stay local and are gitignored. Readers use the full file when it is on the machine and public copies as history (a figure carried from a public copy is never cited; a `$na` tracker ref, a midnight news ref or a ref two items share never makes two incidents one, and a shared ref never joins two different names; a row about a person is never a video, daily or weekly, whatever `--pick`, `--include` or `--lead` say). The committed storyboard is checked key by key and leaf by leaf (R4b), and public refs must name a `sources.json` outlet. Daily Shorts render locally: the GitHub render farm cannot run the claim gate without `research.md`. Details: `docs/DAILY_BRIEF.md` step 8, `scripts/radar/README.md` "Public copy". The 2026-11-24 and 2026-11-28 radar files and the binance folder were migrated to public form; earlier text stays in git history (not rewritten, owner's choice).
- **Repair round 7 (2026-11-29):**
  - Only the owner adds names to `scripts/news/allowlist.json`, in a reviewed edit. No gate message tells anyone else to add one.
  - `check-public --staged` (decision D7) validates the STAGED BLOB of every staged path (`git cat-file`), never the working-tree file, and refuses a disk copy that differs from it. It refuses to run (exit 1) when the gate's own code and data on disk (`scripts/news`, `scripts/daily`, `scripts/radar`, `src/episode/markup.ts` and `types.ts`, `scripts/batch/lib/week.ts`, `scripts/publish-kit/limits.ts`, `content/zoora-security/channel.json` and `corrections.json`), hashed by the check itself, differ from HEAD (a changed, missing or extra file; only `words.txt` and `__pycache__/*.pyc` may be extra), when HEAD's copy differs from the upstream's (a local, unpushed commit), when the upstream is a local branch rather than a remote-tracking one, and when `--root` is not the checkout its code runs from. Git runs by its absolute path (`/usr/bin/git`, `/usr/local/bin/git`, `/opt/homebrew/bin/git`), without `GIT_*` variables and with `--no-replace-objects`. A local `approval.json` must agree with `approval.public.json`, which comes only from the approve command. With no upstream (a new branch, a detached HEAD) it prints one warning line and goes on. `--all` and the build's public check only warn.
  - Public mode never splits a word with a capital inside it (decision D8): "SilverFox" or "#CryptoKid" passes only spelled exactly as an allowlist entry or a term of the reviewed `scripts/news/mixed-case.json`.
  - What the check does NOT cover (threat model limits): (L1) a session that edits `.git/config`, `.git/info`, hooks, PATH, the environment or the git and node binaries, or skips the check (the owner reviews every pushed commit); (L2) the allowlist and a tracker's own record fields are trusted; (L3) words that are both ordinary words and names, and lower-case hyphenated compounds; (L4) a phrasing the radar's person tie misses can only name a tracker-backed organisation; (L5) a hand-written `approval.public.json` with no local `approval.json`; (L6, decision D9) a session that moves or rewrites its own remote-tracking ref so that an unpushed allowlist commit looks pushed. Details: `scripts/news/README.md`, `docs/DAILY_BRIEF.md` step 8.
  - L6 in short: It is tampering with git's own bookkeeping, like L1. No check is added for it. Examples are a push into the local repository, `git update-ref`, `git fetch .` into `refs/remotes`, and a `git clone` of this checkout. The Save step forbids editing the allowlist, a gate or a public file. The only git commands it allows to write under `refs/remotes` are fetch, pull and push with origin, on the branch the task names or the fallback branch it allows. An allowlist change counts only once it is pushed. The owner reviews every pushed commit.
  - Strict JSON (decision D10, round 13): every public file is parsed STRICTLY wherever it is checked. JSON parsers keep only the LAST value of a repeated key, so a check would validate that value while the committed bytes still carry an earlier one. Strict means, at any depth: no repeated key in one object (compared after escapes are decoded), nothing but white space after the document, no byte-order mark, valid UTF-8 only, no NaN, Infinity or -Infinity, and no lone surrogate. A refusal names the file and the rule in one line (for a repeated key: the key and its path), never the hidden value. check-public (the four episode files and the radar copy, `--staged` and `--all`), the news gate, `radar.py publish --check`, the radar's history reader and the daily's and weekly's readers all parse this way, through one helper per language: `scripts/news/lib/strict-json.ts` and `scripts/radar/radarlib/strictjson.py`. An approval staged with a deletion of its script is refused "without its approved script".
  - `approval.public.json` holds the sha256 of the approved `storyboard.json` and `episode.json`. A script edited after APPROVE is refused.
  - The public vocabulary `scripts/news/words.txt` is not committed. It is built by `.venv-voice/bin/python scripts/news/build-words.py` (after `scripts/voice/setup.sh`, which installs misaki from `scripts/voice/requirements.txt`); the committed `scripts/news/words.sha256` pins its bytes, and the public check fails closed without them. It leaves out the gate's given names and a reviewed `NAME_ONLY` list (about 216 names the gate would otherwise admit, as a lexicon word or through its stemmer). A `#` or `$` tag is checked like any word. Known limit: a word that is also a name (smith, baker, rose) stays; the owner watches the video before anything is committed.
- A Short is made only on days when a story is worth it; `prepare` exit 3 is the normal outcome. All three lanes (crypto security, AI security, crypto news) compete on score, with ties to the security lanes.
- "No video today" is the normal outcome when no confirmed story has real analysis. The DefiLlama 30-day comparison only supports one; the radar's own pattern needs 7 or more daily radar files. Developing stories go out only on the owner's call, labelled DEVELOPING.
- Nothing is uploaded, posted or emailed before his `APPROVE <date-slug>`, and uploads stay manual in YouTube Studio.
- Proof runs 2026-11-29 (after the lane): `prepare --date 2026-11-28` decided "no video today" over 33 candidates (12 security, 21 crypto news, none of the news stories confirmed); `weekly prepare --week 2026-W48` reported a thin week (1 of 7 daily files with the lane) and exit 3, and with `--allow-thin` planned 4 security stories and no crypto-news story. No weekly storyboard was written.
- Proof run 2026-11-24: prepare decided "no video today" (no real analysis). The proof Short `2026-11-24-binance` was picked by hand to exercise the build: both gates passed, and it is not approved.

## Episode engine (Zoora AI)

How to make, dub and check an episode, with the owner's review steps: **`docs/EPISODE_ENGINE.md`**. Episodes render from their own entry point, `src/episode/index.ts` (never `src/Root.tsx`); contracts are in `src/episode/types.ts`. Run from `projects/video-studio/`, in this order:

| Step | Command |
| --- | --- |
| Claim gate (per language) | `node scripts/claims/check.ts content/zoora-ai/<slug> [--lang es]` (needs `data/private/names.txt`; `--no-names` only where the list cannot exist) |
| Dub | `node scripts/dub/cli.ts prepare\|import\|validate content/zoora-ai/<slug> --lang es` |
| Voice (Zoo = `im_nicola`) | `.venv-voice/bin/python scripts/voice/build.py content/zoora-ai/<slug> --lang <lang>`; add `--fit-to en` for an audio track on the English video |
| Render (bundle after the voice step) | `npx remotion bundle src/episode/index.ts --out-dir=<b>`, then `npx remotion render <b> Episode\|EpisodeShort <out.mp4> --props='{"channel":"zoora-ai","slug":"<slug>","lang":"<lang>"[,"shortId":"short1"]}'` |
| Thumbnails | `node scripts/thumbnails.ts zoora-ai/<slug> --lang en,es,pt-br` (refuses a language without a current, passing claim report) |
| Visual QA (every language, before review) | `node scripts/qa/check.ts --entry src/episode/index.ts --comp Episode\|EpisodeShort --props '<same props>'` (on the demo it caught 3 engine bugs that the frame review missed) |

- Languages: en (master), es and pt-br (launch), hi and it (supported), zh (experimental), ja (blocked: no verified G2P), fr (excluded: no male Kokoro voice).
- A dub is a machine translation until a native speaker reviews it and the owner records `translation: {status: "native-reviewed", reviewed: true, reviewer, date}`; never publish a render that still shows the MACHINE TRANSLATION badge. Audio tracks (`--fit-to`) need translations written to length and are refused for videos with offers or a fiction card unless the dub says them.
- Verified end to end on 2026-11-24 from a clean `public/generated/` with `content/zoora-ai/_engine-demo` in en, es and pt-br (6 MP4s, 9 thumbnails, every suite and the typecheck): results and known limits in `docs/EPISODE_ENGINE.md` §9 and §11. Final visual QA: the Shorts pass; each episode keeps one known error (Badger's face 14 px inside the bottom margin while he looks up, §11).

## Wave 3: sound, brand and growth tools (integrated 2026-11-25)

Full record, checks, owner inputs and open gaps: **`docs/WAVE3.md`**. Its section 1 lists the files to listen to and look at first. **Nobody has heard the audio yet** (this environment has no audio output): treat every audio claim as measured, not heard, until the owner signs it off.

| Piece | Where | Doc |
| --- | --- | --- |
| Audio engine: synthesis and sampling, mastering, `metrics.py`, the band-split `duck.py` | `scripts/audio/` | `docs/AUDIO.md` |
| Music: theme (68 s, 15 s, 5 s), 2 intro stings, 6 bumpers, end-screen bed and music, 7 moods of 64 s loop beds (each with an underscore) | `scripts/audio/music/` → `public/audio/music/` | `scripts/audio/music/README.md`, `DIRECTION.md` |
| SFX: 119 frame-locked effects | `scripts/audio/sfx/` → `public/audio/sfx/` | `scripts/audio/sfx/README.md` |
| Audio in Remotion: `MusicBed`, `Sfx`, `Stinger`, the master step, the AudioDemo | `src/audio/` | `src/audio/README.md` |
| Branding kit: marks, banners, avatars, watermarks, end screens, badges, stings | `src/branding/` → `public/brand/` | `docs/BRANDING.md` |
| Visual QA, back-translation check, topic finder | `scripts/qa/`, `scripts/backtranslate/`, `scripts/topics/` | each README |
| The Crypto Security Checklist, sponsor kit | `content/products/`, `scripts/product/` | `scripts/product/README.md`, `docs/SPONSORS.md` |

- **Licences:** audio only from the sources in `docs/AUDIO_LICENSES.md` (CC0, MIT, public domain or our own synthesis; add a source there with its evidence before first use). Fonts: `docs/FONT_LICENSES.md` (OFL 1.1, from npm, never fetched at render time). No AI music services, no loops of unknown origin, no synthesized dog voice: Badger's sounds come only from the owner's recordings.
- **Placement:** delivered audio lives in `public/audio/` (no file over 10 MB; 24-bit WAV, or 16-bit FLAC where 24-bit would exceed that); masters, stems, review reels and renders stay in `out/`.
- **Mixing:** beds go under narration only through `MusicBed` (the per-sample band-split duck) or a bed pre-ducked by `duck.py`, never raw. Finish every delivery with `src/audio/tools/master_mix.py` (-14 LUFS-I, at most -1.5 dBTP).
- **Stings with their jingles:** `npx remotion render src/branding/index.ts ShowSting <out.mp4> --props='{"jingle":"audio/music/intro-sting-show.wav"}'` (ZooraSting: `audio/music/intro-sting-zoora.wav`). Every measured hit lands within half a frame of its visual beat (`docs/WAVE3.md` §3.2).
- **Not done yet:** the Episode and Show templates do not play music or SFX (their owners add the calls documented in `src/audio/README.md`); the end screens and the default sting renders are silent; the topic finder stays blocked until YouTube approves derived metrics and a key exists; the security avatar has a neck-outline defect to fix after the Badger rig round.
