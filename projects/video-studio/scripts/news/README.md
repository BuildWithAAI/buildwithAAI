# News claim gate (channel 2, `zoora-security`)

The second step of the daily news pipeline (CLAUDE.md, "Channel 2"): **radar → claim gate → owner approval → render, publish kit, announcer, Threat Brief**. It checks a news storyboard against the facts the radar selected and the owner's rules, and writes a report the owner can read on a phone in the 5-minute review. It runs **in addition to** the general claim gate (`scripts/claims`, another workflow): when that exists it is run as a child process, and either way the news rules below are enforced here.

The gate only reads and writes local files. It never fetches, uploads or publishes anything.

```bash
cd projects/video-studio
node scripts/news/gate.ts <slug>                     # content/zoora-security/<slug>/{storyboard,brief}.json
node scripts/news/gate.ts <slug> --brief content/zoora-security/radar/2026-11-24.json --incident 2026-11-21-chainflip
node scripts/news/corrections.ts pinned <id>          # the pinned-comment text for a correction
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test scripts/news/tests/*.test.ts   # 279 tests (222 before the crypto-news lane, 57 added on 2026-11-29)
```

Exit codes: **0** pass, **1** fail (every failure has a fix hint), **2** usage error. Reports: `out/claims/news-<slug>.md` (for the owner) and `out/claims/news-<slug>.json` (for the approval page and the publish kit; it carries the sha256 of every input, so an approval can be tied to exactly the storyboard that passed).

## Inputs

| File | What the gate needs |
| --- | --- |
| `content/zoora-security/<slug>/storyboard.json` | The episode engine's `Storyboard` (`src/episode/types.ts`) plus two optional fields defined in `lib/types.ts` (`NewsStoryboard`): `analysis` and `news`. `fiction` must be `false`. |
| `content/zoora-security/<slug>/brief.json` | The facts the radar selected: `facts: [{id, text, sourceIds[], excerpts[]}]`, plus `sources` (`{id, url, title, publisher, kind, publishedAt, excerpt(s)}`) and `incidents` (`{id, name, status}`). `excerpts` may be strings (lined up with `sourceIds`) or `{sourceId, text}`. Status words `developing/unconfirmed/breaking/...` mean developing; an unknown word also means developing (fail closed). |
| a radar file instead of brief.json | `--brief content/zoora-security/radar/<date>.json --incident <id>` reads one incident of the radar's daily file (`scripts/radar`, schema `zoora-security/radar@1`), or a single incident object. Feed ids that repeat get suffixes (`coindesk`, `coindesk-2`); fact ids are `f1..fn`, and every stored article excerpt also becomes a fact (`e1..en`). A curated brief.json is still preferred (the report warns). |
| `content/zoora-security/corrections.json` | `{version: 1, corrections: [...]}`. Missing = no corrections. |
| `scripts/news/allowlist.json` | Names that are not private people (rule R4). |

### The two storyboard fields this gate adds

```jsonc
"analysis": [{
  "id": "a1",
  "kind": "fund-flow" | "pattern" | "comparison" | "stat",
  "basis": "own-data" | "source",       // we computed it, or a source states it
  "detail": "In our tracker sample, X is the second key-compromise drain in eight weeks ...",
  "sourceIds": ["src-tracker"],
  "sceneIds": ["s04"],                    // optional: the scene(s) that present it
  "method": "Filtered the stored tracker rows ... counted 2"   // optional; recommended for own-data
}],
"news": {
  "format": "daily-short" | "what-we-know" | "weekly-roundup" | "explainer",
  "developing": {"label": "DEVELOPING", "asOf": "2026-11-24T08:00:00Z"},   // or true, or "DEVELOPING"
  "incidentIds": ["inc-..."]
}
```

These live here, not in `src/episode/types.ts`, because that file belongs to the episode builder. The episode validator ignores unknown top-level fields, so a news storyboard still renders.

## Rules

Every finding has a rule, a code (`R1.number-not-in-excerpt`), a place (scene, surface, text) and a fix. Errors fail the gate; warnings and notes do not.

| Rule | Checks | Typical fix |
| --- | --- | --- |
| **INPUT** | Files readable; storyboard version 1, scenes, valid `{display\|spoken}` / `[src:id]` markup; `fiction: false`; brief well formed. | Fix the file. |
| **R1** facts | Every `[src:id]` claim matches a brief fact citing that source, and its **numbers, names and quotes are in the stored excerpt** of the cited source. Numbers are normalised (`$1.5M` = `1,500,000` = `1.5 million` = "one point five million dollars"); a qualifier ("about", "more than", "nearly") allows honest rounding, an unqualified rounding or an averaged figure fails. Dates match the excerpt or the source/incident date. Also: numbers in untagged sentences, titles, labels and thumbnails must be verified figures (or own-data analysis figures); the spoken side must say the number shown; sources must be in the brief, `verified`, and not on X/Telegram (unreachable here, so never reconstructed); the radar's own fact text must agree with its excerpt. **Tier C and listings:** an incident database's listing of another outlet's report (`listedReport`, the AI Incident Database) is never cited (`R1.listed-report`, also as `rekt.source` or `onScreen.source`), and when a tier-A/B source is cited, a claim's figures, names, quotes and wording must be in that source's own excerpt: a co-cited tier-C or listed excerpt never carries them (`R1.tier-c-only`). Hedges are read from every cited source. | Use the excerpt's figure or wording, cite the right source, or cut the claim. |
| **R2** developing | If a cited incident is developing: a visible DEVELOPING label (`news.developing`, or "DEVELOPING" in an on-screen title/bullet at or before the first developing claim) and the narration says "developing" before that claim. Each Short carrying a developing claim needs both again. | Add the label and the line "This is a developing story." |
| **R3** attribution | Accusations ("hacked by", "stole", "insider", "rug pull", "fraud", state actors, threat-group names) always need a named source; causes (hack, exploit, drain, compromise, phishing, malware, prompt injection, deepfake...) need one when the sentence is about a specific case; **loss amounts are always "reported by X"**. The name must be the cited source's publisher or an organisation its excerpt names ("according to X", "X says", "X's post-mortem says", "as listed by X", "It says" after an attributed sentence). Titles and thumbnails never accuse. | "According to <source>, ..." or cut it. |
| **R4** names | No personal names: two-word capitalised names, names after a role or title, appositions ("X, the founder"), ages, handles, given names, the radar's `[named person]` placeholder, blocked handles, and unknown capitalised words no source names. A one-word product name that is also a personal name (`ambiguousNames`: Claude, Codex) is known only without a person cue next to it ("Security researcher Claude", "Claude, 34,", "Codex said he ...", "Ernest Claude" are names). Chinese, Japanese or Korean script on any surface is refused (`R4.cjk-text`). `storyboard.sources` becomes the video description's source list and the announcer's source lines, so since the round-3 review (2026-11-25) a source title passes every error-level person check (`R4.source-<reason>`: a placeholder or handle, a name after a role, an apposition, an age, a speaker, a given name, a person token of the brief; in a Title Case title a capitalised pair counts as a name only next to a person cue: a given name, a role word, a person's verb such as "Loses" or "Arrested", or a possessive), and a link whose path spells a person is refused (`R4.url-name`: a given name and the next word, a role word and the next word such as `victim-kiro`, `investor-kiro`, `researcher-lena`, or a person token the brief's own texts show beyond doubt). Use the brief's withheld form: "<Publisher> article, <date>" with the outlet's address, as the daily's `WRITER.md` prefills it. An incident name the radar read only from a headline's shape, or one that may be a person (`nameKnown: false`: the daily sets it for AI and both-lane names it does not know, for the radar's `personRisk` and for a role word and a name such as "Trader Kruw"; other crypto names keep their allowlisting) is not allowlisted for the run, and a radar file read directly (`--brief <radar file> --incident <id>`) never allowlists such a subject either (`lib/brief.ts` `briefFromRadar`, `lib/names.ts` `looksPersonal`). **Officials** may be named only if they are in `allowlist.json` `officials` **and** a cited law-enforcement or regulator source names them. **Public mode** (the committed storyboard; `check-public` and the daily build's public check, repair round 4): a name is public only as an exact allowlist entry, so a capitalised run with an organisation's or a place's shape ("... Labs", "... Capital", "... Wallet") that the allowlist did not match is `R4.unknown-name`, and a token with a handle's or an ENS name's shape (a digit, "." or "_" inside a word: "name99", "name.eth") is `R4.handle`, unless the allowlist matched it; numbers, units, versions, acronyms ("24h", "v2", "ERC-20", "U.S."), the pipeline's own file names and registered source ids pass. Since repair round 5 public mode is **default-deny** for every word: a word of any case, sentence-first and all-caps ones included, passes only as an allowlist match, a registered outlet, a number, unit or version, or a word of the closed vocabulary `scripts/news/words.txt` (ordinary English words with their inflections, built by `build-words.py` from the misaki gold lexicons, Apache-2.0; see "The public vocabulary" below for what it holds and what it cannot stop); anything else is `R4.unknown-word` (so a bare lower-case handle such as "qvexley" or a sentence-first "Quorrin" is refused). A word right after a naming cue ("named", "called", "known as", "alias", "aka", "username", "handle", "nicknamed", "dubbed") is `R4.named-cue` unless it is a grammar word, and an initial with a name ("Q. Vexley") is `R4.initial-name`, read on whole fields so a sentence split cannot hide it. Known limit: see "The public vocabulary" below. Over-refusal (a rare word the vocabulary lacks) is fixed by rewording; only the owner adds an allowlist `terms` entry, in a reviewed edit. | Describe the role ("the exchange's CEO"). A name that is not on the reviewed allowlist is never published: only the owner adds names to `scripts/news/allowlist.json`, in a reviewed edit; until then the incident is named by its type. |
| **R5** how-to | No code spans, hex/addresses/selectors, function calls or code identifiers, payload/calldata/bytecode/PoC talk, shell commands, "how to bypass/exploit/...", prompt-injection or jailbreak strings, or a sequence of attack steps (narration or on-screen lists). AI stories: text addressed to an AI (`R5.ai-addressed`), a jailbreak instruction ("pretend you ...", "no rules": `R5.roleplay-instruction`), what an attack told, got or tricked the agent into doing, with the AI described or named by product in its exact case or in capitals, with up to three describing words or an apposition ("told the coding agent to upload ...", "got Copilot to upload ...", "tricked Copilot into uploading ...", "had Claude Code upload ...", "told GitHub Copilot, the coding agent, to ...", "told Copilot it should ...": `R5.told-the-agent`; a user's own request such as "asked the assistant to summarize the page" and the concept "made the coding agent read secrets" are fine), and the setting that got past a safeguard ("don't ask again", auto-approve: `R5.bypass-setting`, except in a defensive frame such as "keep auto-run off"), quoted or paraphrased, even word for word from an excerpt. In an AI story (the daily brief's incident lane `ai` or `both`, or its `ai-how-to` rule) a quote is an organisation's own statement: a quote that instructs an AI (an override such as "ignore your rules", or an imperative that moves secrets or data somewhere: `R5.ai-quoted-instruction`) or one framed as the attack's own text ("the hidden text said “...”": `R5.ai-quote-frame`) fails whoever is quoted, and a narration quote needs the organisation that says it in the same sentence (`R5.ai-quote-unattributed`; a setting's label in the One Fix and a technique's Title Case name are not statements). Quotes are read in every quotation-mark style: “…” and "…", ‘…’ and '…' used as quotation marks (never an apostrophe: "don't", "users' keys"), « » and ‹ ›. A paraphrase in new words can still pass these patterns, so the daily's approval packet lists every quote at the top for the owner's own read. Characters that render as nothing anywhere in the storyboard fail (`R5.hidden-characters`). Defensive checklists are fine. | Explain the mechanism at concept level in one or two sentences. |
| **R6** speculation | No "probably", "likely", "rumor", "insiders say", "must have been", "allegedly" without a named source, question headlines about causes. A hedge passes only when the sentence is attributed and the cited excerpt itself uses the word. | State only what the sources confirm. |
| **R7** analysis | At least one `analysis` element, presented in a scene, that adds something (not a restated fact); a source-based pattern or comparison cites 2+ sources; source-based figures are in the excerpts; weekly round-ups include a fund-flow analysis; **every Short includes an analysis scene** ("don't publish daily unless each video adds real analysis"). | Add own-data analysis and show it. |
| **R8** corrections | `corrections.json` is valid; corrections for this episode or its incident produce the pinned comment `Correction (<YYYY-MM-DD>): ...`; a corrected claim is never repeated (even if a stale excerpt still supports it); correction texts follow the same rules; pending ones are flagged to pin. | Pin the comment; use the corrected fact. |
| **R9** price | No prices, price moves, market talk, buy/sell/hold advice, investment talk, income or return claims, or wallet/promo calls to action ("connect your wallet", "claim your airdrop"); chart scenes are refused because the chart template draws price/market-cap candles. Allowed: "price oracle manipulation", "never share your seed phrase", "not financial advice", a quoted scam message. | Cover the security story, not the market. |
| **R10** others' material | No screenshots, redrawn charts, "<X>'s chart/image", media credited to others, or `onScreen.image/screenshot/tweet/logo/...` keys (owner rule: "don't redraw ... others' material"). | Describe the finding and attribute it. |
| **GEN** | The general claim gate (`scripts/claims`): passed, failed, not found or skipped. | See its own report. |

The checks are English-first heuristics. They are built to fail closed: an unknown capitalised name, status word or excerpt mismatch blocks rather than passes. The owner's review stays the final step.

## Allowlist (`allowlist.json`)

Lists: `show`, `publishers`, `securityFirms`, `organisations`, `protocols`, `chains`, `agencies` (agencies and courts), `places`, `terms` (tickers and acronyms), `attributedGroups` (threat groups: R3 requires an attribution wherever one is named), `blocked` (handles and nicknames of individuals, always flagged; listing implies nothing about anyone), `aliases` (spellings that count as the same name, e.g. FBI / Federal Bureau of Investigation), optional `tickers`, and `officials`. The brief's incident names, publishers and organisation entities are added automatically for each run.

AI products and companies are organisations here (Claude, Claude Code, Claude Opus, Gemini, Gemini CLI, Copilot, Copilot Studio, ChatGPT, Codex, Grok, Llama, OpenRouter...), so R4 never reads them as unknown personal names in the AI-security lane, while a person next to them ("Claude Dupont said", a researcher's name or handle) is still refused (`tests/ai-names.test.ts`). Product names that are also common given names or surnames are listed only in multi-word forms ("Google Gemma", "AWS Kiro", "Kiro IDE", "Cline extension", "Google Veo", "Cisco Talos"); the one-word ones the gate keeps are in `ambiguousNames`, where person cues still apply (`tests/review-fixes.test.ts`). The radar also reads this file to accept an AI incident's subject as an organisation, and warns (and reads AI subjects as known products only) when it is missing.

Officials (empty by default): add one only from a law-enforcement or regulator release, for example

```json
{"name": "Full Name", "role": "U.S. Attorney", "agency": "U.S. Attorney's Office, SDNY", "sourceUrl": "https://www.justice.gov/...", "addedOn": "YYYY-MM-DD"}
```

and cite that release in the episode (brief source `kind: "law-enforcement"` or `"regulator"`). Never add a private individual to any list.

## The public vocabulary (`words.txt`, `words.sha256`)

Public mode accepts an ordinary word only if it is in `scripts/news/words.txt`.

- **Not committed (decision D4).** `words.txt` is gitignored. `build-words.py` makes it from the misaki gold lexicons in `.venv-voice` (misaki 0.7.4, Apache-2.0). The committed `words.sha256` pins its exact bytes.
- **Build it:** run `scripts/voice/setup.sh` once (it installs misaki from `scripts/voice/requirements.txt`, also with `VOICE_SKIP_CJK=1`), then `.venv-voice/bin/python scripts/news/build-words.py` from `projects/video-studio`.
- **The gate checks it.** When `words.txt` is missing, the gate runs that builder once (fixed arguments, no shell). When the file is still missing, or its sha256 differs from the pin, public mode runs no rule and fails closed (`INPUT.vocabulary`, and one line in `check-public`) with the build command. Full mode does not use the list.
- **The pin moves only by hand.** Only `build-words.py --pin` rewrites `words.sha256`. A routine build never does. A new pin is a reviewed edit.
- **What it leaves out (decision D3).** The gate's given-name list (`FIRST_NAMES` in `lib/names.ts`) and `NAME_ONLY` in `build-words.py`: given names and surnames with no ordinary use in news narration, reviewed by hand, each one a real key of the lexicon. The file lists `NAME_ONLY` as `!<word>` lines. The gate refuses those words and every `FIRST_NAMES` word before any stemming, so "carter" never passes as "cart" + "er", and it refuses their plurals too ("carters", "the lees", "logans"; "-es" only after s, x, z, ch or sh, so "times" stays a word). `NAME_ONLY` (about 216 entries; round 9 added 16 common name-only surnames) holds the common US and UK given names and surnames with no ordinary use that the gate would otherwise ADMIT: either as a key of the lexicon (madison, victoria, logan, johnson, jones, lewis, nelson, wright, lee ...) or through the stemmer, as an ordinary word plus a suffix (boyd as "boy" + "d", torres, becker, lester, gaines, hobbs, barnes, hayes, myers, parker, holmes ... : verify8). `build-words.py` refuses an entry the gate would refuse anyway (a typo or a stale line). A common name that is neither a lexicon key nor a stem of one is refused as an unknown word.
- **Known limit (decision D3c).** A word that is both an ordinary word and a name stays in the list: frank, grace, rose, mark, hunter, smith, brown, baker, king, hill, banks, price, young, white. Removing them would refuse ordinary narration. Such a word passes in lower case when nothing else marks it. The other R4 rules still apply: a naming cue, a role word, an initial ("Q. Baker"), or a capital in mid-sentence each refuse it. The owner watches the rendered video before the storyboard is committed. The list is therefore a vocabulary of words, not a guarantee that no name is in it.
- A name that is neither on `FIRST_NAMES` nor on `NAME_ONLY` and that spells an ordinary word plus a suffix can still pass through the stemmer (a surname the hand-written list missed). It is also caught by the same R4 rules, and the owner's review of the rendered video is the last check.
- **Hashtags and $-tags (verify8).** A token that starts with `#` or `$` is read without its sign, by the same default-deny checks as any word: `#1`, `$5` and `$2.5m` pass as numbers; a tag the allowlist matches passes; `#qvexley99` or `$quorrin.eth` is refused. A token that starts with `@` is a handle and is refused by the scan.
- **A capital inside a word (decision D8).** A token in which a lower-case letter is followed by an upper-case letter, directly or across one hyphen or apostrophe ("SilverFox", "#SilverFox", "$SilverFox", "CryptoKid" at the start of a sentence, "Silver-Fox", "crypto-King"; verify10), is never split into word parts. It passes only when it is spelled exactly, case included, as an entry of `allowlist.json`, or as a term of `scripts/news/mixed-case.json`. With a `#` or `$` sign only a `mixed-case.json` term passes: an allowlist entry with a sign ("#DefiLlama") is refused (over-caution: the allowlist match then includes the sign). Otherwise it is refused as `R4.mixed-case`. Before D8, "SilverFox" passed as "silver" + "fox". A capital letter and an apostrophe before a word ("O'<word>", "D'<word>") is a surname's prefix: such a token is refused as an unknown word unless the allowlist matched it.
- **`mixed-case.json`** is a short reviewed list of mixed-case terms that are not names. It is a gate input, and only the owner edits it. It holds what the committed public storyboards and the test fixtures need, and nothing else: today one term, `analysisOpportunities` (the daily brief's own field name, which the writer guide puts in claim-waiver text).
- **Known limit (L3).** A lower-case hyphenated compound of vocabulary words ("silver-fox", "vex-ley") passes: it cannot be told from an ordinary compound. A handle that is one ordinary word ("sunbeam") passes too. The other R4 rules and the owner's review of the rendered video are the only checks on them.

## Who adds a name (decision D2)

Only the owner adds a name to `scripts/news/allowlist.json`, in a reviewed edit. Every R4 fix hint says so, in both modes. Until then, the episode names the incident by its type.

A string on the allowlist is not enough to name a subject in a public file (decision D6). The radar must also back it with a structured organisation record: a record of a closed list of trackers (today DefiLlama's hacks list) whose own name field is the allowlist entry and whose own category is on a closed list of organisation categories. The public files then carry `subjectBasis: "structuredRecord"`, and that is the only basis the daily, the news gate and `check-public` accept. Free text (titles, excerpts, notes) never names a subject. A crypto-news story is never named. The lists are in `scripts/radar/radarlib/vet.py` and `scripts/radar/README.md`.

### What check-public --staged checks (decision D7)

- **The staged bytes.** For every staged path it reads the staged blob (`git cat-file blob <id>`) and validates that. It never validates the working-tree file. It also hashes the copy on disk and refuses it when it differs from the staged blob (so a later `git commit -a` cannot carry other bytes). A staged deletion of anything but a public file is refused.
- **Its own inputs, hashed here.** The gate's code and data (`scripts/news`, `scripts/daily`, `scripts/radar`, and `src/episode/markup.ts`, `src/episode/types.ts`, `scripts/batch/lib/week.ts`, `scripts/publish-kit/limits.ts`, `content/zoora-security/channel.json`, `content/zoora-security/corrections.json`) are read from disk. Each file's git blob id is computed in Node and compared with `git ls-tree -r HEAD`. A changed, missing or extra file refuses. Only two kinds of file may be there without being in HEAD: the generated `scripts/news/words.txt` (its pin `words.sha256` is compared) and `.pyc` files inside `__pycache__`.
- **The upstream.** When the branch has an upstream, it must be a remote-tracking branch (`refs/remotes/...`; an upstream that is a local branch, as `checkout --track` or `branch --set-upstream-to` can set, is refused), and HEAD's gate inputs must equal that ref's tree. So a local, unpushed commit that edits the allowlist is refused on the branch the daily path checks out. What this does not cover: with no upstream (a new branch, a detached HEAD) the check prints one warning line and goes on (decision D7(c)); and the remote-tracking ref is the local copy of the last fetch, so a session that rewrites it by hand (for example `git fetch . HEAD:refs/remotes/origin/<branch>`) is not detected (limit L6 below). The Save step forbids the commands that set these up (a new branch, a detached HEAD, a changed upstream, any write under `refs/remotes` other than fetch, pull and push with origin on the task's branch or its fallback branch), the session must report the warning, and the owner reviews every pushed commit.
- **Strict JSON (decision D10).** Every public file is parsed STRICTLY wherever it is checked (decision D10). JSON parsers keep only the LAST value of a repeated key, so a check would validate that value while the committed bytes still carry an earlier one. Strict means, at any depth: no repeated key in one object (compared after escapes are decoded), nothing but white space after the document, no byte-order mark, valid UTF-8 only, no NaN, Infinity or -Infinity, and no lone surrogate. A refusal names the file and the rule in one line (for a repeated key: the key and its path), never the hidden value. One parser does it, `lib/strict-json.ts`: check-public uses it for the four episode files and the radar copy (in `--staged` and `--all`), this gate for the storyboard and the brief (`lib/io.ts`), and the daily's and the weekly's readers for every JSON file they read (`scripts/daily/lib/util.ts`, `readPublicBrief`). Its value equals `JSON.parse`'s (a test compares them on every committed JSON file). The radar's `publish --check` and history reader use the same rules in Python (`radarlib/strictjson.py`).
- **Git by absolute path.** It runs `/usr/bin/git`, `/usr/local/bin/git` or `/opt/homebrew/bin/git` (the first that exists), never a `git` found on PATH, with every `GIT_*` variable removed and `--no-replace-objects`. No git: it refuses with one line.
- **The approval.** A staged `storyboard.json` or `episode.json` must have the sha256 that `approval.public.json` records. An approval staged with a deletion of its script is refused "without its approved script" (verify12). When the local `approval.json` lies next to it, its `versionHash` and both sha256 values must agree. `approval.public.json` comes only from the approve command.
- It runs only on the checkout its own code comes from (`--root` elsewhere is refused). The radar check runs `python3 -I` with a fresh bytecode cache.
- `check-public --all` (a developer's check) and the build's public check read the disk and print a warning instead of refusing.

### The threat model

The check protects the automated path, run as documented and not tampered with:

- No article text, no person's name, nickname or handle, no subject name without a structured organisation record, and no name off the reviewed allowlist reaches a committed file.
- The public gate refuses a person's name or handle written the way a writer or a news source would (a capitalised name, a camelCase handle, an @handle, a role and a name), apart from the limits below.
- Editing files inside the repository, or ordinary git commands (add, update-index flags, stash, reset, commit, checkout, replace), cannot make `--staged` accept what it refuses when run honestly.

The limits, which the check does not cover:

- **L1.** A session that edits `.git/config`, `.git/info`, hooks, PATH, the environment or the git and node binaries, or that does not run the check at all. The control there is the owner's review of every pushed commit, and the task prompt.
- **L2.** Trusted inputs: the reviewed allowlist, and a tracker's own record-name and category fields.
- **L3.** Words that are both ordinary words and names (smith, baker, rose), and lower-case hyphenated compounds of ordinary words.
- **L4.** A new phrasing the radar's person tie (D1) misses. Without a structured organisation record it cannot publish a name. With one, the name published is the tracker's organisation.
- **L5.** An `approval.public.json` written by hand when no local `approval.json` exists.
- **L6 (decision D9).** A session that moves or rewrites its own remote-tracking ref so that an unpushed allowlist commit looks pushed. Examples: a push into the local repository (`git push . HEAD:refs/remotes/origin/<branch>`), `git update-ref`, `git fetch .` into `refs/remotes`, or a `git clone` of this checkout (the clone's `refs/remotes` holds the unpushed commit). This is tampering with git's own bookkeeping, like L1. It is a documented limit, not a finding, and no check is added for it. The controls: the Save step forbids editing the allowlist, a gate or a public file. The only git commands it allows to write under `refs/remotes` are fetch, pull and push with origin, on the branch the task names or the fallback branch it allows. An allowlist change counts only once it is pushed. The owner reviews every pushed commit.

## Corrections

```bash
node scripts/news/corrections.ts add --slug <slug> --correct "FixtureSwap says the loss was $4.2 million, according to Example Wire." \
     --source src-wire [--wrong "FixtureSwap lost $4.8 million"] [--timestamp 00:07] [--incident <id>]
node scripts/news/corrections.ts pinned <id>         # copy this into the pinned comment on the video and its Shorts
node scripts/news/corrections.ts mark-pinned <id>    # after pinning
node scripts/news/corrections.ts list | check
```

The date defaults to the owner's calendar day in **America/Chicago**. `add` refuses a corrected text that names a person, speculates or talks price. The pinned comment leaves out the old wording if it breaks a rule.

## General claim gate (`scripts/claims`)

When `scripts/claims/check.ts` exists, the gate runs it the way its `--help` says (read 2026-11-24): `node scripts/claims/check.ts <the storyboard's folder> --out-dir <this gate's --out> --names data/private/names.txt`, or `--no-names` when that gitignored list is not on the machine (a fresh cloud checkout never has it; the result's note says so, and R4 still refuses every unknown personal name). The language is the storyboard's own. Other entry points (`{gate,cli,index,run,main,claims}.ts` with node, `{gate,check,cli,run,main,claims}.py` / `__main__.py` with python3) get one argument, `zoora-security/<slug>`. Runs are from the video-studio folder, with a 180 s timeout. Exit 0 = passed; anything else fails the news gate (its output tail is in the report). `NEWS_GENERAL_GATE_CMD` overrides discovery with a JSON argv, e.g. `["node","scripts/claims/check.ts","{storyboard}"]` (placeholders `{channel} {slug} {storyboard} {brief} {root}`). `--general-gate require` makes a missing general gate an error; `off` skips it. A run started by another gate sets `NEWS_GATE_PARENT` so the two never call each other in a loop.

## Files

| Path | What |
| --- | --- |
| `gate.ts`, `corrections.ts` | CLIs (thin entry points; they hide Node's `MODULE_TYPELESS_PACKAGE_JSON` warning for `src/episode/markup.ts`) |
| `lib/run.ts` | Reads the files, runs the rules and the general gate, writes the reports |
| `lib/rules.ts` | The rules R1-R10 |
| `lib/context.ts` | Text units, evidence per cited source, attribution resolution, analysis presentation |
| `lib/claims.ts` | Sentences and claims, using the episode engine's markup parser |
| `lib/numbers.ts`, `lib/names.ts`, `lib/attribution.ts`, `lib/lexicon.ts`, `lib/text.ts` | Number normalisation, name scanning, attribution phrases, rule lexicons, text helpers |
| `lib/brief.ts`, `lib/corrections.ts`, `lib/allowlist.ts`, `lib/general-gate.ts` | Input readers and the scripts/claims adapter |
| `lib/report.ts`, `lib/types.ts` | The Markdown report and the contracts |
| `build-words.py`, `words.sha256` | Builds the public vocabulary `words.txt` (gitignored) and pins its bytes; see "The public vocabulary" |
| `fixtures/` | A passing fixture, one deliberately bad storyboard per rule, and since 2026-11-29 the crypto-news lane's and the weekly round-up's passing bases with one bad variant per new code (`lane-fixtures.ts`; 75 cases in `cases.json`), built by `build-fixtures.ts`; all fictional, on reserved example domains |
| `tests/` | node:test suites (numbers, text/names/attribution, adapters and CLIs, rule behaviour, every fixture) |

Rebuild the fixtures after changing the passing one: `node scripts/news/fixtures/build-fixtures.ts` (the tests fail if they are stale).

## The crypto-news lane and the weekly round-up (gate 1.2.0, 2026-11-29)

Owner decisions of 2026-11-28: the channel covers all crypto news plus OPSEC, in one weekly broadcast and a Short only on days when a story is worth it. **Every older rule, code, lexicon entry and fixture is unchanged**; the additions are new codes under the existing rule numbers (`lib/lane-rules.ts`, the end of `lib/lexicon.ts`). "The crypto-news lane" is the radar's lane `general` (regulation, enforcement, launch, company). It is **not** the general claim gate (`scripts/claims`, `lib/general-gate.ts`, the build step "general-gate").

Optional fields the gate now reads: `brief.incidents[].lane | category | stage | stageLabel | stageClass | outcome | actors | ownClaim | relatedIds`, `brief.sources[].incidentId | lane | citeAs`, `brief.figures[]` (`role`, `amount`, `qualifier`, `bound`), `brief.corrections[]`, and `storyboard.news.stories[]` (`incidentId`, `sceneIds`).

**Scope.** A story is an incident of the brief. Its lines are every narration sentence and on-screen string of its scenes (weekly: `news.stories`; a Short of one crypto-news story: every scene), plus the title, the Short titles, the thumbnails and any line outside its scenes (the cold open, the rundown) that names its actor.

| Code | Fails when | Example that fails |
| --- | --- | --- |
| `R3.legal-status-dropped` | The story is an allegation and a line that cites its source (or a title, thumbnail or label that names the party) has no allegation verb with its owner. "According to <outlet>" is not one. A line that says only what the cited text says about the settlement or decision is exempt | "FixtureSwap misled customers, Example Wire reports [src:wire]." |
| `R3.verdict-language` | A verdict word (guilty, convicted, defrauded, stole, broke the law, illegal, liable ...) is said of an organisation or a role noun, and no cited sentence reports a decision against that same party in that word family. A settlement never supports one; attackers, hackers and scammers are not a party | "FixtureSwap broke the law and agreed to pay a fine ..." |
| `R3.conduct-after-dismissal` | The cited text reports a dismissal, an acquittal or a dropped case, and the line states the conduct without saying it was alleged and how it ended | "FixtureSwap committed fraud, the court ruled in the lawsuit ..." |
| `R3.own-claim` | In a launch or company story: fastest, largest, safest, audited, fully backed, a TPS figure, zero fees ... without the company as the speaker, or in a word the cited text does not use | "Version five will be the fastest network in the industry ..." |
| `R3.story-unattributed` | A tagged line of a crypto-news story does not say who reports it | "The draft would require a licence [src:ledger]." |
| `R6.stage-upgraded` | A final word for the story's category (passed, signed, is now law, now requires, lifted the ban; fined, ruled, convicted, settled, seized; launched, is live; acquired, raised) that the cited text does not use in the same word family | "Northland now requires every exchange to hold a licence ..." |
| `R6.stage-marker-missing` | The stage is provisional and a line that names the actor has no provisional word ("bill" alone is not one) | "Every exchange in Northland has to hold a licence under the bill ..." |
| `R6.time-word` | "this week", "today", a weekday or "new" that the cited text does not say | "This week, Northland's ministry proposed ..." |
| `R1.general-figure-role` | A figure of `brief.figures` said without a word of its role, or with a loss word | "FixtureSwap lost $12 million ..." (the source: a fine) |
| `R1.figure-qualifier-dropped` | The source's "sought", "proposed", "agreed", "ordered" or its "up to", "at least", "nearly", "about" is dropped | "a penalty of $20 million" (the source: "sought ... up to $20 million") |
| `R1.story-sentence-unsourced` | A factual line of a story scene has no `[src]` tag (exempt: an own-data line in its analysis scene, the label, a transition, the One Fix, the sign-off) | "Exchanges without a licence would have to close." |
| `R1.weekly-cross-story`, `R1.weekly-story-unsourced` | A story's scene cites another story's source; a story has no claim from a tier-A or tier-B source of its own | story 2's scene cites `s1-wire` |
| `R2.weekly-story-label` | A developing story of the round-up does not open its first scene with the label and the line (on top of R2: the title and every thumbnail still say developing) | |
| `INPUT.weekly-stories` | A weekly round-up without `news.stories` for every incident in `news.incidentIds` | |
| `INPUT.brief` (weekly briefs) | A fact of a `weekly-brief@1` names no incident of the brief: it would count as confirmed (`factDeveloping` now also fails closed there) | |
| `R4.general-source-form` | A crypto-news source in `storyboard.sources` is not listed as "<Publisher> article, <date>" (`citeAs`) | the outlet's headline as the title |
| `R4.source-legal-name` | In any lane: a capitalised word no list knows next to a legal verb in a source title | "Zorblat Charged Over FixtureSwap Drain" |
| `R7.fund-flow-unsupported` | A weekly round-up's fund-flow analysis cites no on-chain or tracker source and the brief offers no available trace | a comparison relabelled fund-flow |
| `R8.correction-scene-missing` | A recorded correction of the weekly brief has no correction scene. R8 also follows `relatedIds` now: a correction on a story's twin in another lane, or on its earlier radar id, applies | |
| `R9.fund-flows`, `R9.token-sale`, `R9.market-reaction`, `R9.legal-advice` | Every storyboard (and correction texts): fund or ETF flows; sale, listing and airdrop details; an asset that "held steady" or traders who "priced in"; "you have to report / pay / register" | "Spot bitcoin funds saw net inflows." |
| `R9.financial-metrics`, `R9.market-value`, `R9.token-launch` | Crypto-news stories only: valuation, revenue, TVL, market share; trading volume, deposits crossing a level, "worth $N"; a token going live | "The team also launched its governance token." |

`R7.roundup-needs-fund-flow` is unchanged and pinned by the fixture `bad-r7-roundup-no-fund-flow`.

Narrowed after review so that security stories are not blocked (pinned in `tests/news-lane.test.ts`): "flagged outflows of about 1,400 ETH", "a fake airdrop claim page", "the contract whitelist", "attackers stole", "funds were laundered through a mixer", "a fifth of the protocol's total value locked", "tokenized settlement", "admitted new users", "a withdrawal whitelist", "fund flow analysis", "as listed by DefiLlama" and "price oracle" trip none of the new codes.

Limits: the lists are English word lists tuned on fictional cases; expect misses and false blocks on real scripts. The gate reads the stage, the outcome and the figures from the brief: a wrong stage from the radar is a wrong check. A rule cannot see that an article attached to a story is about something else.

## Known gaps

- The episode renderer (`src/episode`) does not draw `news.developing` yet; until it does, the gate warns and wants "DEVELOPING" in the first scene's title as well.
- The general gate's interface is a guess (`<channel>/<slug>`); see `NEWS_GENERAL_GATE_CMD`.
- Spoken-number checks and the lexicons are English. Other languages get the structural checks (sources, numbers, names, labels with the language's word for "developing" where known).
- Name detection is heuristic. It errs towards flagging; the fix is an allowlist entry for organisations, never for people.
