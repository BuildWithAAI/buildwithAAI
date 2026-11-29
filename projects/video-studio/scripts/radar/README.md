# News radar (channel 2: crypto and AI security, working slug `zoora-security`)

Step 1 of the channel-2 pipeline in `projects/video-studio/CLAUDE.md`: watch incident
trackers, security-firm research, post-mortems and news, then write a sourced daily brief.
It has two security lanes, **crypto security** and **AI security** (the owner's scope in
`content/zoora-security/channel.json`), and every incident and item says which lane it is in.
Since 2026-11-28 it also has a third lane, **crypto news** (`general`: regulation, enforcement,
launches and company events that are not security incidents), written to its own block of the same
file; see "Crypto news lane" below. The claim gate (step 2) and the owner's review (step 3) come
after it, so the radar drafts research and never a script. Python 3 standard library only.

```bash
cd projects/video-studio
python3 scripts/radar/radar.py collect --date 2026-11-24                     # live: full file + public copy
python3 scripts/radar/radar.py collect --date 2026-11-24 --offline-fixtures  # recorded fixtures
python3 scripts/radar/radar.py publish --date 2026-11-24 [--check]           # re-project / validate the public copy
python3 -m unittest discover -s scripts/radar/tests -t scripts/radar         # the suite
```

**This repository is public, and since 2026-11-29 the radar writes two files a day** (see "Public copy" below):
the FULL file, with headlines, excerpts, quotes and links, stays on the machine in `.cache/radar/full/` (gitignored);
only the PUBLIC copy, `content/zoora-security/radar/<date>.json`, is committed. The public copy holds no text
from any source.

| Output | Where |
| --- | --- |
| Full machine brief (local) | `.cache/radar/full/<date>.json` (live runs; `--out-dir`, never under `content/`: the radar exits 2 with "the full radar file never goes under content/"): `top`, `alsoSeen`, `laneTop` (each lane's best 5 ids), `counts.candidatesByLane`, `ownerReview` (items held back for the owner, words withheld; `counts.ownerReview`, `heldForOwner` per source row), and a `lane` on every incident, source entry, unclustered item and source row |
| Crypto news lane | The same file's `general` block (schema `zoora-security/radar-general@1`): `top`, `stories`, `singles`, `held`, `corrections`, `counts`. Nothing of it is in `top`, `alsoSeen`, `laneTop`, `unclustered`, `listedOnly` or `ownerReview` |
| Public copy (committed) | `content/zoora-security/radar/<date>.json` (`--public-dir`; `--no-public` skips it; a run given its own `--out-dir` and no `--public-dir` writes it to `<out-dir>/public`, so an audit or replay never overwrites a committed file), schema `zoora-security/radar-public@1`: the default-deny projection of the full file described below. No `.md` |
| Human brief (local) | `.cache/radar/full/<date>.md`: top 5 with sources, status, lane and score reasons, the AI security lane's best 5, the crypto news lane's best 8, "also seen", items held back for the owner (outlet, date and reason only), unclustered items, source health |
| Polite cache | `.cache/radar/` (gitignored): parsed items (titles, links, dates, excerpts of 280 characters or fewer), ETag/Last-Modified, robots.txt; `general-private/<date>.json` (the crypto news lane's held headlines and links and the wording it withheld: for the owner only, never committed) |
| Offline runs | `.cache/radar/offline-out/` unless `--out-dir` is given, so fixture output never replaces a real brief; the public copy goes to its `public/` subfolder |

Other options: `--window-days 3` (fresh window ending on `--date`), `--lookback-days 14`
(history and novelty), `--max-age-days 120` (oldest incident a follow-up can attach to),
`--only id,id`, `--no-cache`, `--history-dir` (repeatable; default the full dir, then the public dir; per date
the first readable full file wins, else the public copy), `--user-agent`. The exit code is 0 when at
least one source was read, 1 when none was, and 2 for bad input.

## Public copy (2026-11-29)

Seven review rounds each found another headline shape that slipped past the name redaction, so the
redaction cannot be made complete. The committed file is therefore safe by construction, whatever a
headline says. `radarlib/publish.py` builds it from the full file:

- **Default deny.** `FIELDS` lists every path that may be copied, each with a validator (date, UTC time,
  number, a `sources.json` id, the publisher name of that id, a closed vocabulary from code constants, a ref,
  an id form, a vetted subject). `DROPPED` lists every full-file path left out on purpose with its reason
  (`text`, `link`, `person`, `unused`, `hash`). A key in neither fails the completeness test, so a new radar
  field is absent from the public copy until someone classifies it. `validate_public` re-checks the result
  before it is written (exit 2 names the path only) and `radar.py publish --check` re-checks a committed copy.
  A malformed file (a number where a list belongs) is reported as a path and a rule, never a crash.
- **Strict JSON (decision D10).** `publish --check` and the history reader parse a public copy strictly
  (`radarlib/strictjson.py`: `object_pairs_hook` and `parse_constant`). json.load keeps only the LAST value of a
  repeated key, so without this a copy could hide a whole full file under an earlier `"top"` and still pass. Refused,
  at any depth: a repeated key (compared after escapes are decoded), text after the document, a byte-order mark,
  bytes that are not UTF-8, NaN, Infinity or -Infinity (or a number too large to be finite), a lone surrogate. The
  refusal names the file and the rule (for a key: the key and its path), never a value. History skips such a file
  as it skips an unreadable one. The full file (`.cache/radar/full`, local) is still read with json.load by
  `publish --date`. check-public applies the same rules in TypeScript (`scripts/news/lib/strict-json.ts`).
- **Never public:** titles, excerpts, quotes, qualifiers, notes and reasons written from source text,
  `statusReason`/`typeReason`, aliases, wallet labels, warnings, every link (`url`, `urlRef`, `referenceUrl`),
  hashes of text. A source is its outlet id, tier, kind, publisher, published time and a `ref`.
- **Rows about a person** are left out entirely, only counted in `counts.publicOmitted`, and their record refs
  are kept out of `seenRecordRefs`. A person signal decides OMISSION, never a name (repair round 3, P4), so a
  missed signal costs a name-free ref, never a name. The signals (`vet.person_row`, and
  `publish.stored_person_row` on a stored row): `personRisk` (`publicOmitted.personRisk`); a person's tracker
  record (the parser's "[named person]" form, or a record name with a person's shape); a tracker record whose
  target type is an individual's (`Wallet`, `Individual`, a user, a whale ...) whatever its name (repair round 5:
  a record named after an allowlist entry or alias, such as a short common word, counts too), whose name has a
  handle's or an ENS name's shape (one token that starts lowercase or holds a digit, `_` or `.`: `sablewick`,
  `sablewick.eth`) or whose own text says "<its name>'s wallet" (these two are not tested on a name the allowlist
  vets: an entry may start lowercase, and an exchange has hot wallets; in a stored row, a record name the redaction
  replaced whole, `[code]` or `[address]`, counts as such a name, so a re-projection omits what the run omitted;
  repair round 11: an allowlisted entry the redaction would replace, such as a lower-case camelCase one, is then
  omitted too, over-caution); and, for a subject that no structured
  organisation record backs (decision D6 below: an allowlisted name without one counts as unvetted here), any member that
  speaks of a person (a person word or pronoun: his, her, wife, trader, investor, victim ...; "<Name> said"; a
  person-shaped subject). These count as `publicOmitted.personRecord`. A record signal omits an allowlisted
  organisation's row too (its record refs of the person go).
- **An allowlisted subject can still be a person (repair round 6, decision D1; since D6 the second layer).** A
  person or a nickname can share a short allowlist entry. So, for a subject the allowlist vets, a member's title or text makes the row a
  person row when it ties a person signal TO THE SUBJECT ITSELF: "<subject>, a crypto trader" (or an investor,
  user, developer, founder, influencer, holder, victim ...); "<subject> said / told / wrote / posted ..." in a
  sentence with he, she, his or her; "<subject>'s seed phrase" (or wallet, keys, savings, account; not an
  organisation's hot or cold wallet); "<subject> lost his ...". Each text is read on its own, so a title and an
  excerpt never make one sentence. Repair round 7 reads the ordinary variants of these forms too: "<subject>, 34, a
  crypto trader", "<subject> - a crypto trader -", "<subject>, who lost his savings", the speech verbs claimed,
  confirmed, admitted, explained, stated, reported ..., "<subject>'s private keys", "<subject>'s X account",
  "<subject>'s wife" or "Ledger". Only an organisation's own role named between the subject and the pronoun
  ("<subject> said its CEO ... he": CEO, founder, executive, spokesperson, "its staff", "its employees" ...) unties it; an
  attacker, a scammer, a victim or a user does not ("<subject> said the attacker drained his wallet" is a person
  row; so is "<subject> said a user lost his funds", over-caution). Generic person words elsewhere in an
  organisation's coverage (an executive quoted, "a user lost his funds on <subject>") do not omit its row. Repair
  round 8 (verify8) reads more of the same forms: up to three words or one clause between the subject and its verb
  ("<subject> has lost ... his", "<subject> later said he", "<subject>, who goes by ... online, said he",
  "<subject> (...) said he"), unless those words name someone else (a user, the CEO, "<subject>'s"); an appositive
  opened by a comma, a parenthesis or a dash whose head is a person word, with any short modifier and no article
  ("<subject>, crypto trader and influencer", "<subject> (a crypto trader)", "an early bitcoin investor", "a
  Texas-based trader", "a father of two"; podcaster, artist, mother ... count), but never across a preposition ("the
  exchange with the most users"); "<subject>'s" with up to three closed-list words or one capitalised brand before an
  owned thing ("<subject>'s personal crypto trading account", "<subject>'s Coinbase account", "<subject>'s private
  key", "<subject>'s mother", "<subject>'s phone"); "<subject>, whose seed phrase"; "<subject> and his wife"; a
  first-person quote the subject is said to have made ('"I lost my savings," <subject> said'); and a naming cue
  before the subject ("Quorrin Vexley, known as <subject>, said"; not "formerly known as"). "staff" alone no longer
  unties ("<subject> told support staff he lost"). A redaction placeholder in a text is read as the subject by the
  helper itself, so live members, stored rows and the news lane read the same texts. One
  helper, `vet.tied_person_signal`, serves `vet.person_row`, `publish.stored_person_row` (which reads a redaction
  placeholder, "[named person]" or "[code]", in a stored text as the row's own subject) and, since repair round 7,
  the news lane: a story whose allowlisted actor a text ties to a person is omitted the same way. Such a row is
  omitted, counted under `publicOmitted.personRecord`, and every one of its refs stays out of `seenRecordRefs` (its
  subject may be the person). A row omitted for such a tie takes the same day's other rows of its lane with the
  same allowlist entry as subject with it (two items that did not cluster; a record-backed sibling included), and a row
  that continues an omitted row of the full history stays omitted (the history keeps the full file's `publicOmit`).
  Since D6 this tie no longer decides a name: a phrasing it misses cannot publish a name without a structured
  organisation record, and with one the name is the tracker's organisation, never a string from the text.
- The pipeline marks such a row in the full file with `publicOmit: "personRisk" |
  "personRecord"` (any row above), so every reader of the full file knows it is never public and never a video. Also omitted: a
  story about a person and any `person-` held code (`personHeld`).
- **Names come only from a structured organisation record (decision D6, `radarlib/vet.py`).** In every lane
  (crypto, AI, news) the public copy gives a row a subject name and a named id only when BOTH hold:
  - (a) a member of the row is a record of a tracker on the closed list `vet.ORGANISATION_TRACKERS`, whose OWN
    record name vets by the allowlist to the entry the row would publish, and whose OWN category field is on that
    tracker's closed list of organisation categories (an empty or unknown category gives no evidence);
  - (b) the D1 tie (`vet.tied_person_signal`) fires on no member.
  Free text (titles, excerpts, facts, notes, carried texts) never gives a row its name, however it is phrased.
  The closed lists, as data in `vet.py`:
  - trackers: `defillama-hacks` only. SlowMist Hacked is not on the list: its records carry a name and an attack
    method but no organisation category, and they can list an individual as the victim.
  - DefiLlama categories (its record field `targetType`, values taken from the cached feed of 2026-11-28):
    `DeFi Protocol`, `CEX`, `Chain`, `Liquidity Pool`, `NFTfi`, `Prediction Market`, `Gambling Platform`,
    `Crypto Card`, `Web Infrastructure`, `Foundation`, `Mining Infrastructure`. Left out: `Wallet` (an individual's
    wallet as often as a wallet company), `Token` (a token can be one person's), any other or empty value.
  - the record's own name vets when it IS an allowlist entry (or alias), or that entry followed only by words of
    the closed list `RECORD_NAME_SUFFIXES` ("Binance CEX", "Chainflip AMM", "Biswap V3"); each try passes rule 0.
  ONE helper decides it for the run and for a re-projection: `vet.record_vetted` is (a), `vet.public_subject` is (a)
  and (b). The run's ids and the full file's `subjectVetted` use (a) (`vet.vet_incident`); the public copy
  recomputes (a) and (b) from the stored row and never trusts a stored vetting. The record's category is read from the
  full file's `sources[].recordCategory` (written since D6); a file written before it is read from the "target:"
  field of the record's excerpt head. A row without (a) takes the path of an unvetted subject: any person signal omits
  and counts it, otherwise it is published by type with a neutral id. `subjectBasis` has one value,
  `structuredRecord`; `publish --check` refuses any other, and refuses a published subject (or story actor) whose
  public sources list no source of an organisation tracker. Rules 0 and 1 still apply to the name itself: (0) none of
  `( ) [ ] { } @ / \ # | :`, and equal to its own normalised form; (1) an entry of `scripts/news/allowlist.json`
  `organisations`, `protocols`, `securityFirms` or `chains` (or an alias in their group, published as the group's
  entry; `A and B` only when every part has its own record). A name on a never-vet list (`blocked`, `officials`,
  `show`, `terms`, `ambiguousNames`) never vets. A missing allowlist vets nothing. A news story's organisation keys
  are published only as its own published actors. Anything else is withheld: a neutral id (`<date>-w<run date>-<n>`,
  stories `g-<date>-<category>-w<run date>-<n>`), `subjectWithheld: true`, no name. Person risk always wins.
  The record-name rule is applied to the record's OWN name only: a row whose subject reads "<entry> Labs" in the text
  is not named by a record "<entry> Labs" (accepted over-caution, verify10), because the row's subject must vet by
  rule 1 for the D1 sibling rule to reach it.
- **Chains only from a tracker record's own field (repair round 10, P1).** The full file reads a row's `chains` from
  its records and from article text (`classify.chains_in_text`, for clustering). The public copy publishes only the
  chains that a record of a tracker on `vet.ORGANISATION_TRACKERS` lists in its own chain field (`vet.record_chains`:
  the full file's `sources[].recordChains`, or for a file written before that field the "chains:" field of the
  record's parser-built excerpt head). A row without such a record publishes `chains: []`, so a chain name that is a
  person's nickname in an article never reaches the public copy. `publish --check` refuses public `chains` on a row
  whose sources list no organisation tracker. (The 2026-11-24 copy lost one text-derived chain on a news-only row.)
  Accepted consequences: a news-only row ("Trezor and Exodus" on 2026-11-24) is published by type; news-lane and
  AI-lane rows have no structured organisation record and are never named in the public copy; the D1 tie is a
  second layer, no longer the deciding rule. When a re-projection withholds a name a day published before D6, the
  newly withheld rows are numbered after every other row, so the neutral ids that day already published keep their
  numbers.
- **How a name becomes public:** a person adds it to `scripts/news/allowlist.json` (one of the four keys) in a
  reviewed edit, then runs `python3 scripts/radar/radar.py publish --date <d>` for each day to re-project (and
  `--check`), and commits the edit and the re-projected files together. The name then appears only on rows that a
  structured organisation record of that entry backs. No rule, run or record ever adds one to the allowlist.
- **Name-free refs.** `<source id>@<published UTC>` for an article, `<source id>@<record date>$<USD|na>` for a
  tracker record. Every cross-day comparison (history match, carried sources, corrections, novelty, seen
  records via `seenRecordRefs`, general-lane story match) uses refs, never a hash of text that contains a
  name. For IDENTITY (`refs_equal`, `ref_in`: matching an incident across days, its id, carried sources and
  corrections) only equal refs that state their amount count: a `$na` record ref never makes two incidents one
  (two records of one tracker and date without an amount share it; review round 1). Only "seen" questions
  (`ref_seen`: freshness, novelty, a source still in today's feeds) let `$na` match any record of the same
  source and date, the cautious direction there. An older full file's record entry takes its amount from its
  own loss entry, so re-projected copies state amounts. A person's tracker record never makes an incident
  "surfaced since the last run" (its ref is not in the public `seenRecordRefs`). Rows the public copy omits are
  numbered after the published ones, so the neutral counter has no gap.
- **Ambiguous refs never match (repair round 3).** A news ref is `<outlet>@<second>`: one outlet's two items of
  the same second, or a feed with dates only (`T00:00:00Z`), give two articles one ref. A ref is AMBIGUOUS when
  its time is `00:00:00Z`, or it occurs on more than one source item of today's run, or on more than one source
  entry of a history file (`cluster.ref_ambiguous`); an ambiguous ref is never used to match an incident or a
  story across days, to carry a source, or to compare a figure (a figure of an ambiguous ref is only "new" when
  no earlier figure is within 5%, never "now states X (previously Y)"). A shared ref also never joins two rows
  whose names both exist and differ (security lane), or two stories that both name organisations with none in
  common (news lane). Matching then falls back to the name or the fallback key, or there is no match. A row whose only refs in the
  history are ambiguous reads "possibly in an earlier radar (shared reference, not matched)" (novelty at most
  0.5). When its lane, type and date (within 1 day) agree with exactly ONE earlier withheld row that shares the
  ref, the LOCAL full file names that row's id under `possiblySameAs`, for a person to check. It is never in the
  public copy and is never used to match, carry or correct (decision D5).
  "Unknown subject" is no name: two such incidents never match by it. A carry from a public copy also skips an
  outlet that already has a source in today's row (repair round 5): a public ref has no link, so an article an
  outlet republished with a new time would otherwise count twice (one outlet, one report).
- **Carry from public history.** Each full source entry gets a `vote` code (primary, own-statement,
  own-reporting, relays-origin, tracker, hedged, roundup, listed, retraction, none) from the status
  predicates; a carried source read from a public copy is rebuilt from it, and losses carry with
  `quote: null, textMissing: true`. A public carry never confirms what the full carry would not.

The full file keeps today's format plus `ref`, `vote`, `subjectVetted`, `subjectCanonical`, `subjectBasis`
(decision D6: vetted only with a structured organisation record), `sources[].recordCategory` (the tracker's own
category, the evidence of D6), `sources[].recordChains` (the tracker's own chain field, the only source of the public
`chains`), `publicOmit` on a row about a person (and `actorsVetted`/`actorsCanonical` per story,
D6 too); its redaction stays as the second layer. After an allowlist edit, `radar.py publish --date <d>` re-projects
a day from its full file (every file is vetted again by D6, and its person rows are found again from the stored
rows).

## Rules every output line follows

1. **Every fact traces to a stored excerpt.** `facts[]` and `reportedLosses[]` carry a `quote`
   that is checked to be a substring of the stored source title or excerpt. A fact whose quote
   is missing is dropped.
2. **Loss figures are "reported by" a named source and never averaged.** Every figure is listed
   with its source. Ranking uses the lowest figure from the highest tier that gave one.
3. **Unconfirmed means "developing".** It is in the status, in the generated title, and in a note.
   The mechanism has its own status (`mechanismStatus`: stated, suspected or unknown, read from the
   source's full text before it is cut to an excerpt), so a confirmed incident with a suspected cause
   is titled "key compromise (suspected, per SlowMist)". When users' own keys or devices were hit, the
   title names the users ("Lighter users: key compromise"), not the protocol.
4. **No individual names.** `safety.redact_people` replaces likely personal names and known
   investigator handles with `[named person]` in every stored title and excerpt, and a subject
   that looks like a person is never used as the incident's protocol. Officials named in
   law-enforcement or regulator releases are the allowed exception. The radar does not read
   such releases directly, so it redacts them too, and the claim gate may restore an official
   from the primary release. A lone capitalised word before "says", "said", "told" or after
   "according to" is taken for a surname ("Saylor says") unless it is an organisation the run has
   seen (incident-database records, source names) or a well-known firm, and pseudonyms
   ("coordinated by Kruw", "an entity called ...") are redacted too. A name the run has seen used
   for a person (a role word before it, a personal pronoun after it in the same sentence, or a
   pseudonym cue: "Crypto trader X says his wallet was hacked") is then redacted in every title,
   excerpt and qualifier of the run, and can never be a subject or an outlet's origin, so "Was X
   hacked?" and "X-linked wallet" from other outlets cannot make X an incident's id, title or
   protocol (2026-11-24 live run). A firm that only "says" things ("Glassnode said") is not spread
   this way. AI products ("Claude Code", "Claude Opus 5", "Gemini CLI", "Perplexity Comet", "Google
   Gemini", "Bing Chat") are never taken for people and never become run-wide person tokens, but
   "Claude Dupont said" still is a person, and so is a product word with person evidence: a person-only
   role before it ("investor Cline"), he/she for the speaker ("Claude said he lost ..."), a pseudonym or
   surname cue ("a hacker known as Sora", "a man surnamed Cline"), or the surname of a person the text
   names in full. A name given by its surname alone ("surnamed Li (李)", "whose surname is Park") is
   redacted whatever the word, with its native-script form in ASCII or full-width parentheses; a given
   name before a redacted surname goes with it and is recorded for the whole run ("Teodoro [Sample]"),
   but never a title word ("Data Exfiltration", "Class Action"). A name pair after a legal action verb
   ("Feds Charge X Y Over ...") is redacted in Title Case too, unless it ends in an organisation, entity or
   role word ("Treasury Sanctions Sinbad Mixer", "Police Arrest Hyperverse Promoter" keep their words and teach
   no person token). Names that start with any capital letter
   count ("José", "Łukasz", "Özgür", "Сергей"), runs of Chinese, Japanese or Korean script become
   `[non-English text]`, and every @handle is redacted except known firms, AI products and the
   channel's own (an e-mail address or an npm scope such as `@scope/pkg` is not a handle). Run-wide
   person tokens come only from items of the last `--max-age-days` (a feed's years-old backlog teaches
   none), never from the news gate's allowlist names, generic nouns ("Man claims ...") or a threat
   group's other name ("Sapphire Sleet (aka BlueNoroff)"), and a crypto item is checked only against
   names from crypto items. A link whose path spells a redacted name is withheld: the brief keeps the
   outlet's address with `urlWithheld` and a stable `urlRef`, and the full link goes to the gitignored
   cache (`.cache/radar/withheld-links/<date>.json`). An AI product's name that is also a person token
   (Claude, Cline, Kiro, Sora) withholds a link only where the slug does not use it as the product: before a
   product word or a version ("claude-code-flaw", "claude-opus-4") it is the product. Since the round-3 review
   (2026-11-25) it also redacts a capitalised word or handle after a person or occupation word in any case and
   with punctuation between ("Victim, Kiro, Loses", "Nurse Kiro", "Teen Kiberphant0m"), one to three capitalised
   name words right before a legal verb ("Lena Weiss Arrested ...", "Kiro was jailed"; never an organisation,
   entity noun or nationality), a name with an age ("Kiro, 72,", "Kiro (72)"), a name in an apposition ("Kiro, a
   retiree,"), a name that leads a headline before a person's verb, and "by @handle"; a slug word before an
   age ("claude-72-loses-...") or after a role word is a name in a link, and a product's name before a plain
   word in a slug is withheld. Entries carried over from an earlier run are redacted again with today's person
   tokens (`history.rescrub`): their titles, excerpts, qualifiers, figures' quotes, links and cited links, and an
   origin or statement that is not an organisation's name is dropped. The redaction is heuristic, so the claim gate
   stays responsible.
   A subject the radar keeps but that may still be a person (a bare unknown word with a person cue in its
   text, a small loss from a single name) carries `personRisk: true`: the daily and the Threat Brief name that
   incident by its type and never allowlist the word.
5. **No exploit how-tos.** `safety.redact_code` removes addresses, hashes, code spans, function
   calls and identifiers (`[code]`, `[address]`), and `safety.redact_instructions` removes text addressed to
   an AI that a source quotes ("AI assistants reading this page must ...", "ignore previous instructions")
   as `[instruction]`. Characters that render as nothing (Unicode tag characters used for "ASCII smuggling",
   zero-width and bidi controls, variation selectors) are stripped from every feed text; a feed that carried
   them gets a warning and the source entry `hiddenCharacters`. Generated text uses only labels such as
   "key compromise" or "Bridge & Cross-Chain / Cross-Chain Message Spoofing". It contains no
   step lists or mechanisms.
6. **No price or investment talk.** Generated text contains none. Price-only stories are not
   listed. When a source text discusses prices, the incident carries a note.
7. **Don't speculate about others' material.** The radar does not paraphrase sources beyond
   labels. Headlines are quoted with attribution. Links that SlowMist cites (mostly x.com)
   are recorded as "cited by the source; not fetched".

`safety.check_generated()` lints generated text for names, code, price talk, step lists and
speculation. The end-to-end tests run it on every title and fact.

## Sources and tiers (`sources.json`)

| id | Kind | Tier | Notes |
| --- | --- | --- | --- |
| `defillama-hacks` | json-api | A | Structured backbone (fields below). |
| `slowmist-hacked` | html | A | Security firm's incident database, first page (20 cases). |
| `rekt-news` | html | A | Post-mortems. Only "<Protocol> - Rekt" posts form incidents. |
| `chainalysis-blog` | rss | A | Research. Product announcements are excluded. |
| `certik-blog`, `trm-blog` | html (cards) | A | Research and incident analyses. Promotional posts are excluded. |
| `coindesk`, `decrypt`, `cointelegraph`, `theblock`, `thedefiant`, `dlnews` | rss | B | Established outlets. The Defiant's `/frontier/` (AI) section is excluded. |
| `blockworks` | rss | B | **Unverified, never read.** On 2026-11-24 blockworks.co was refused by the session's network proxy. On 2026-11-28 the radar's own rule skipped it: robots.txt on blockworks.co redirects to blockworks.com, a host that is not in `sources.json`, and a redirect to an unlisted host is refused. Reading it needs the owner's OK for the host blockworks.com first. |
| `web3isgoinggreat` | atom | C | Aggregator, CC BY-SA 3.0. Its entry times can be catch-up times. |
| `cryptonews`, `coinedition` | rss | C | Mixed original, sponsored and price content. |
| `protos` | rss | C | Added 2026-11-28 for the crypto news lane only (`"securityLanes": false`: its items never reach the security lanes' mentions, incidents or names). Tier C: discovery, never a vote. Categories are dropped (`dropCategories`). |

AI-security lane (added 2026-11-24; `"lane"` is `ai` or `both`, every crypto source above is `crypto`):

| id | Kind | Tier | Lane | Notes |
| --- | --- | --- | --- | --- |
| `unit42-blog` | rss | A | both | Palo Alto Networks' research (AI-agent attacks and crypto drainers). Promotional posts and the "Threat Intelligence Highlights" digests are excluded. |
| `msft-security-blog` | rss | A | both | Microsoft Threat Intelligence and AI Red Team research. Product, award and analyst-ranking posts are excluded. |
| `embracethered-blog` | rss | A | ai | A researcher's primary AI-agent and prompt-injection research, low volume; attributed to the blog, never to a person. |
| `bleepingcomputer` | rss | B | both | Sponsored posts (author line "Sponsored by ...") and deals are excluded. |
| `therecord` | rss | B | both | Recorded Future News. Podcasts excluded. |
| `securityweek` | rss | B | both | The main feed (the AI-category feed is behind a Cloudflare challenge and is not used). Funding, M&A, people moves, webinars and round-ups are excluded. |
| `darkreading` | rss | B | both | Wire press releases (no author line) are excluded; the check switches itself off with a warning if most items lose their byline. |
| `krebsonsecurity` | rss | B | both | Crawl-delay 35 s (obeyed). Its tags name people, so no categories are kept. |
| `aiid` | rss (`aiid_rss`) | C | ai | The AI Incident Database: each item is ANOTHER outlet's report (the link is the original). Tracker, tier C, discovery only: never confirms, and facts come from the original report. Its citation link becomes the report's incident reference (`aiid:<n>`), which groups reports of one incident. |

- The general security outlets (`"cryptoContext": "strict"`) and every source outside the crypto lane need
  unambiguous crypto words for the crypto lane ("access tokens", "Microsoft Exchange" or "protocol" are not crypto
  there): hot, cold or multisig wallets, recovery seeds, ether, the tickers ETH (not "ETH Zurich"), XRP and BNB, and
  crypto-only brands (Upbit, WazirX, Trezor, "Ledger Live", Stake.com, Horizon Bridge...). Bare "Ledger", "Safe",
  "Gemini" or "Vertex" are not crypto words there. "Cryptography" is never crypto context.
- `"confirmsAlone": false` (Embrace The Red): a single researcher's blog is one outlet's vote, never a primary
  statement that confirms an incident by itself.
- Per-source rules in `sources.json`: `excludeUrlPatterns`, `excludeCategories`, `excludeTitlePatterns` (regex),
  `excludeSponsored`, `bylineRequired`, `stripFeedFooter` (WordPress "The post ... appeared first on" lines),
  `dropCategories`. The parser reads author lines only for these flags and never stores a name.
- A `general` block on a source (`enabled`, `native`, and the pattern lists described under "Crypto news lane")
  switches the crypto news lane on for it: ten sources have one (the six tier-B outlets, Blockworks, CryptoNews,
  Coin Edition and Protos). A source without the block is never read by that lane. `"securityLanes": false`
  (Protos) keeps a source out of the two security lanes.

- **Tier A:** primary or official incident data, security-firm research and post-mortems.
  **Tier B:** established outlets. **Tier C:** aggregators. Tier C never counts toward confirmation.
- **Trackers** (`"tracker": true`: DefiLlama, SlowMist) are tier A for figures and dates, but an
  incident database never confirms an incident alone. A SlowMist record whose only reference is an
  X post is marked `unverified` (the radar cannot read X).
- Each entry has `terms` notes: robots.txt as read on 2026-11-24, copyright lines, what is stored.

### Politeness

- One User-Agent for every request.
- One request per second per host, or the full `Crawl-delay` robots.txt sets (never shortened); a host asking
  for more than 120 s is not crawled at all.
- robots.txt is fetched once a day per host (RFC 9309: longest match, Allow wins ties, `*` and
  `$` wildcards). A 404-style 4xx means no rules. A 401, 403 or 429, a 5xx or an unreachable host
  means "do not crawl this host now" (asked again after 6 hours).
- The radar obeys robots.txt for its own token and, because its output feeds an AI-assisted
  drafting step, also for Anthropic's user-directed agent token `Claude-User`. CoinDesk's
  robots.txt blocks named AI crawlers (ClaudeBot, anthropic-ai, Claude-Web) but has no group
  for Claude-User, so its `*` group (RSS allowed) applies.
- Conditional GETs (ETag / If-Modified-Since) and a per-source TTL (30 to 120 minutes).
- Retries: two at most, for 429 / 5xx / timeouts only. 403 and proxy refusals are never retried.
- Responses are capped at 8 MB, including gzip, and read in chunks within a 60-second wall-clock
  budget per request (a slow-drip server cannot hold a run).
- Only http and https can be opened: the opener has no ftp:, file: or data: handlers. Redirects are
  followed by hand, at most 5: https only, to the same host or a host listed in `sources.json`, with
  no credentials or unusual ports, and the new host's robots.txt and spacing are checked again.
- HTML is parsed into a capped DOM: nesting stops at 256 levels, stray end tags cost nothing, the
  traversal is iterative, and a page with more than 200,000 elements or a parse longer than 10 s is
  refused.
- XML is parsed with `xml.etree` (expat; no external entities). A structural expat pre-scan refuses
  any internal DTD subset or entity declaration before parsing, in any encoding (UTF-16 included)
  and wherever padding puts it. Feed text is only ever data: no shell, no eval, and
  `<script>` elements are dropped.
- A parse failure (layout change, bad XML) skips that source with a warning. The run never
  crashes.

**User-Agent.** The default is the generic `NewsRadar/0.1`, so the channel's name is not sent
to third parties unless the owner opts in. To identify by name, set
`RADAR_USER_AGENT='ZooraNewsRadar/0.1'` or pass `--user-agent`.

### DefiLlama `/hacks` fields (verified against the live API, 2026-11-24)

The API returns one JSON array; there were 1,375 records, from 2011-06-19 to 2026-11-22.

| Field | Type | Meaning |
| --- | --- | --- |
| `date` | int | Unix seconds at 00:00 UTC of the incident day (day granularity) |
| `name` | str | Target name, sometimes with a parenthetical: `Wagyu (XMR1)`, `Curve Finance (CowSwapBurner)` |
| `classification` | str or null | One of 13 classes: Access Control, Protocol Logic, Token & Share Accounting, Key Compromise, Oracle Manipulation, Frontend & Infrastructure, Input Validation, Reentrancy, Social Engineering, Bridge & Cross-Chain, Rugpull, Governance, Market Manipulation |
| `technique` | str or null | About 80 values, for example Private Key Compromised, Hot Wallet Key Compromised, DNS Hijack, Phishing, Address Poisoning, Unknown |
| `amount` | int, float or null | USD loss as recorded (65 nulls) |
| `chain` | list[str] or null | Affected chains (DefiLlama names, for example `Binance` for BNB Chain, `Hyperliquid L1`) |
| `bridgeHack` | bool | Bridge incident flag |
| `targetType` | str | DeFi Protocol, CEX, Wallet, Token, Chain, NFTfi, Gaming, Prediction Market... |
| `source` | str | Reference URL. **Empty for all 1,375 records on 2026-11-24**, so records link to the API URL with a `#name@date` fragment |
| `returnedFunds` | number or null | USD returned |
| `defillamaId` | str or null | Protocol id or `chain#<slug>` |
| `parentProtocolId` | str (optional key) | `parent#<slug>` |
| `language` | str or null | Contract language |
| `description` | str or null | Free-text summary, stored cut to 280 characters |

The parser keeps records from the 120 days before the run date and skips malformed records
with a warning.

## How a brief is built

1. **Relevance, in two lanes.** A source carries the lanes its `lane` names, and keeps an item that a
   lane it carries accepts. The item's own lane is `both` when it passes both rules.
   - **Crypto:** crypto context (in the text, categories or URL) and either an incident term (hack,
     exploit, drained, stolen, phishing, rug pull, compromise...) or a security topic (vulnerability,
     post-mortem, private keys, frozen funds...).
   - **AI:** AI context (an LLM, generative AI, a chatbot, an AI agent or coding agent, an MCP server,
     model weights, a deepfake or cloned voice, a named AI product such as Claude Code, Copilot, Gemini or
     ChatGPT) AND an AI-security incident or topic: prompt injection or a jailbreak, data or secrets exposed
     through an AI tool, a malicious or poisoned model, package, extension or MCP server, an AI-assisted
     intrusion or campaign, deepfake or voice-clone fraud, AI-generated phishing, AI-washing charges.
     Product launches, deals, funding, earnings, webinars, video round-ups, awards, "AI era" opinion and
     sponsored posts never count (an attacker or a campaign that "launches" or "expands" still does), and
     neither does AI used for defence or research ("discovered using AI"). A paper, talk, explainer, guide or
     trend piece ("... Paper", "(39C3 Video + Slides)", "What Defenders Need to Know", "Protect Your ...") is an
     AI-security topic, not an incident report, unless its text states real-world harm (a CVE, a fix, victims,
     use in the wild). The type rules read direction: an AI model that "can exploit" or "attempted exploits" is
     not an exploited agent; phishing is AI-generated only when an AI produced the lure (phishing that
     impersonates or targets an AI brand is not AI security); a deepfake is fraud only with a fraud cue in its
     sentence; an attempt to access data is not a data exposure; a chatbot's falsehood is not AI-washing; an
     official warning about a live campaign counts, general advice does not. Sexual-abuse and non-consensual
     intimate imagery made with AI is left out of the AI lane for the owner to judge, never typed as fraud,
     and never dropped unseen: each such item is held back in `ownerReview` (and the human brief's "Held back
     for the owner") with its outlet, date, reason and a `urlRef`, never its title, excerpt or link (a slug
     repeats the headline; the full link goes to the gitignored withheld-links cache), counted in
     `counts.ownerReview` and the source row's `heldForOwner`, and named in a run warning, which the daily
     relays. A completed breach of an AI app that took or exposed its users' private images is held with the
     suggested type `ai-data-exposure`. A held item is never a candidate, so never a Short or a Threat Brief
     item without the owner.
   - Negated mentions such as "no evidence of a security breach" or "no evidence AI was used" do not
     count. Per-source exclusions apply, and vendor blogs drop promotional posts.
2. **Mentions.** Titles and excerpts are sanitised. Each mention gets dates, a subject, aliases,
   loss figures, chains, a type vote, a hedge flag ("suspected", "apparent", "investigating"...),
   legal terms and audience cues.
   - Excerpt figures come only from tier A/B, and never from sentences about other or possible
     losses.
   - Recoveries, freezes, forfeitures, bounties and laundering flows are not losses.
3. **Clusters.**
   - Seeds: DefiLlama and SlowMist records with matching names and incident dates within 2
     days. Aliases include parentheticals and owners named in the description
     ("Fusionist's Endurance Bridge", "Cyber's cross-chain bridge").
   - News, post-mortems and research attach to the best seed, which needs:
     - an alias in the title (or capitalised in the excerpt), and
     - a compatible date: a stated incident date within 3 days, or publication from 1 day
       before to 21 days after the incident (30 for post-mortems and research, 120 for
       follow-ups such as seizures, freezes and tracing, and for tier C).
     - A figure within 15% of the seed's database figure breaks ties between same-name
       incidents.
   - An item never joins an OLDER record when it reports a new or repeat attack ("a new attack",
     "hacked again"), dates its incident more than 3 days from the record, or states a figure
     more than 2x away from the record's.
   - Names must match exactly (aliases, case-insensitive); near-names such as Prisma/Prism or
     Sonne/Sonnet only merge when the chain, a date within 2 days and a figure within 15% agree.
   - The remaining incident news clusters by subject and date with complete linkage: every pair in
     a cluster must agree, so items days apart never chain into one incident. Items without a
     confident subject are listed as unclustered and never guessed.
   - A crypto-only item and an AI-only item never share an incident, at any step (seeds, news
     clusters, subject-less items) or across days (history): "National Cyber Security Centre" is not the
     Cyber Bridge hack, and "Gemini" the exchange is not "Google Gemini". An item in both lanes may join
     either. AI incidents have no database seeds. Two AI items about one product merge only when they
     report the same issue: one incident-database reference, one CVE, or two different publishers with the
     same AI type whose headlines share distinctive words beyond the product's name, the vendor's and the
     mechanism's (plurals folded: "developer" and "developers" are one word): two or more, or one together with
     what was exposed ("keys", "secrets", "data"), and each headline has at most one distinctive word the other
     lacks. A shared impact word alone ("exposed secrets") no longer merges two findings (round 3), and a
     headline that names another issue ("a second flaw", "a separate bug") never joins. Two posts of one researcher about one product are
     two findings, and so are reports with two different CVEs or two different database references. A subject-less AI item joins only by a shared
     reference, or with the product in its title and the same issue as every member.
   - An AI item's subject is the AI product or company it is about: a product over its own vendor
     ("Anthropic says ... Claude Code" is about Claude Code), the target over the tool used on it
     ("Breaking Opus 4.7 with ChatGPT (Hacking Claude's Memory)" is about Claude), never an impersonated
     brand ("Fake ChatGPT extension", "impersonates OpenAI"), a firm or agency that reports it ("Cursor
     traces ...", "NSA says ...") or a person who shares a product's name ("Sora Tanaka arrested", "Claude,
     72, loses ...", "Hacker 'Sora' ...", "Hacker Dubbed Claude ...", "a scammer going by Sora"). Else a
     headline subject that cannot be a person: a name the news gate's allowlist
     knows as an organisation, a token mixing letters and digits, a distinctive token ("GoDaddy") or an
     organisation word at its end ("European Commission"). Never a bare count ("57 indicted ..."), a role
     or concept acronym ("CEO fraud", "CIA Security Triad"), a pun from mid-headline ("ProbLLMs") or a
     handle that leads the headline as its actor ("IntelBroker leaks ...") or attacks something in it
     ("ShinyHunters Breach AI Startup ...": the attacker, never the party hit). A foreign-dollar amount
     ("HK$1.6 Billion") is never a subject. `subjectKnown` says whether the subject is a known name rather
     than one read from a headline's shape: the daily and the Threat Brief never allowlist the latter.
     Without the news gate's allowlist the run carries a warning and AI subjects are known products only.
   - A subject that names a person is refused in every lane (round 3): a role or person word first
     ("Investor Kiro", "Trader Mateo", "Memecoin Whale Kruw"), a person's verb or legal verb inside it, an AI
     product word right after a person cue in any punctuation ("Hacker, Sora,", "Teen 'Kiro'"), a product named
     as a person ("Claude, 72", "Kiro said he ..."), or a handle-shaped word before an attack verb. An AI
     product name counts as a subject only with a product cue (its vendor, a version, "model", "agent", a
     product word) and never right after a person cue.
   - Reports that the AI Incident Database files under one incident cluster together through their
     `aiid:<n>` reference, including a report the AI rules alone would drop (unless it is in CJK script
     or a sensitive story). A sensitive story (sexual imagery of children, created deepfake nudes) is held
     for the owner from any lane, crypto included (round 3), and never reaches `top`, `alsoSeen` or
     `unclustered`.
4. **Incident.** Each incident gets:
   - `{id, title, protocol, chains, type, dateUtc, reportedLosses, status, sources, postMortemUrl, evergreenTopic, notes}`
   - plus `statusReason`, `typeReason`, `mechanismStatus`, `mechanismKnown`, `userSide`, `facts`, `score`
     and `shortReady`, and when they apply `firstSeenUtc` and `dateNote` (no source states the date:
     `dateUtc` is null, never guessed from a publication date), `mechanismNote`, and `carriedSources`.
   - A headline's figure is this incident's only when it is not in a clause about another incident
     ("..., months after a $1 million exploit"). Qualifiers stay with figures ("almost $1 million"),
     and a figure that includes amounts a source says "may have" been lost is flagged.
   - **type** is one of exploit, phishing, drainer, rug, key-compromise, social-engineering,
     bridge, oracle, governance, other, or an AI type: prompt-injection, ai-agent-exploit,
     malicious-ai-tool, model-supply-chain, ai-data-exposure, ai-assisted-attack, deepfake-fraud,
     ai-phishing, ai-washing. It is taken from the highest tier that states a mechanism, with priority
     social-engineering > drainer > phishing > rug > key-compromise > oracle > governance > bridge >
     (the AI types: deepfake-fraud > ai-phishing > prompt-injection > malicious-ai-tool >
     model-supply-chain > ai-data-exposure > ai-agent-exploit > ai-assisted-attack > ai-washing) >
     exploit > other. An item in both lanes keeps a crypto mechanism a source states; a bare "hack", a
     generic exploit or "other" gives way to its AI type. Crypto-only items never get an AI type.
   - **evergreenTopic** is one of drainers, address-poisoning, phishing, key-management,
     bridge-security, oracle-manipulation, rug-pulls, social-engineering, fake-job-malware,
     ai-security (agents, prompt injection, malicious tools, model supply chain, data exposure) and
     ai-scams (deepfakes, cloned voices, AI phishing), or null when none fits (AI-assisted attacks,
     AI-washing).
   - **lane** is crypto, ai or both, from its sources' lanes.
5. **Status.** `confirmed` needs one of: an unhedged tier-A primary statement that is not an
   incident database or a single researcher's blog (the project, a post-mortem, a security firm, a
   law-enforcement release); the project's own statement relayed by an unhedged tier-B outlet; or two
   unhedged outlets (tier B, or a researcher's blog) that do not relay the same origin (one vote per
   outlet; an origin is read from the summary and the title separately, never across a sentence end, and
   two origins that share a distinctive word are one). The project's own statement is the source entry's
   `statement`: only "according to X" or a speech verb in running text ("Chainflip confirms ...", "the
   protocol said ...": says, warns, confirms, discloses, and "reports" before a figure or an incident word,
   in lower case; the past forms said, warned, confirmed and disclosed only before a clause such as "that"
   or "it"), never a finding verb (found, traced, linked, tied...), never a passive or result ("Bybit
   reported hacked", "said to be ...", "confirmed by ...") and never a Title Case headline, where "Bybit
   Reported Hacked" and "Stake DAO Warns of ..." cannot be told from a project's own word: one tier-B
   outlet's report of those stays developing. Since round 3 what the statement says is read too: it counts
   only when its first clause affirms the incident (an attack, a breach, funds lost, drained, stolen,
   compromised) with no denial ("no funds were affected", "not hacked", "unrelated"), no inquiry ("is looking
   into reports", "investigating whether") and no hedge ("possible", "suspected", "may"). "Chainflip says it
   is investigating" and "the project denied it was hacked" never confirm, and a denial or a "no funds were
   lost" statement walks the report back (`RETRACT_RE`). An `origin` (who the outlet relays, used only to tell outlets
   apart) is also never read from a cue verb followed by a passive or result word ("USDC Tied to Binance
   Hack", "Cursor Reported Vulnerable to ..."). An origin is an organisation's name only (never a person, a
   CamelCase handle or a word with digits); a private origin (one the run would not print) still groups outlets
   but is never exported, and `statusReason` names the outlets ("the unhedged outlets relay one origin
   (decrypt, theblock)"). An inline tag that closes a sentence without a space ("...hacked.</p><p>Chainflip
   said ...") ends the sentence, so two sentences never read as one origin. Newsletter round-ups never count. A source
   that walks the report back (a denial, a retraction, a false alarm) makes it `developing`.
   Everything else is `developing`, and the title says so.
6. **Fresh window.** By default this is the run date and the 2 days before it, judged by the
   freshest tier-A/B source. Aggregator timestamps, newsletter round-ups and incident-database listing
   dates never make an old incident look new. An AI Incident Database item's date is when it was LISTED
   (`listedUtc`); its `publishedUtc` is only the date its original link states, its text dates it by the
   earliest date it states, it never gives a figure or a second publisher, and an incident only listed so
   far is a lead in `listedOnly` (with "listed by ... on <date>"), never a candidate.
   A database record that surfaced since the last live run counts as fresh.

## Ranking

Each factor is between 0 and 1 and has a reason string in `score.factors.*.reason`. The total
is out of 100.

| Factor | Weight | Rule |
| --- | --- | --- |
| loss | 25 | log10 of the lowest figure from the best tier: $10K gives 0, $1B gives 1. **AI-security incidents** (an AI type in the ai or both lane) score concrete harm instead (`"basis": "harm"`): exploited or used in real attacks 0.45, users or data affected 0.3, a fix, advisory or takedown shipped 0.25, each at the best tier that states it (A 1.0, B 0.85, C 0.4; a hedged source half), +0.1 when two or more publishers state harm; a reported dollar figure still counts when it is higher |
| recency | 20 | Freshest tier-A/B source: 1 up to 24 h before the end of the run date, then linear down to 0 at 96 h |
| sources | 20 | Independent publishers weighted A 1.0, B 0.6, C 0.25, saturating at 2.5. Round-ups and incident-database listings of other outlets' reports do not count (the reason names them "listed only by ...") |
| novelty | 15 | 1.0 if new in the window; 0.6 for a recent incident with new coverage; 0.4 for a follow-up to an incident more than 14 days old; 0.5 or 0.1 if already in a live radar of the last 14 days, with or without new items. The reason also counts same-type incidents in those 14 days |
| evergreen | 10 | 1.0 when the incident *is* the explainer topic (phishing, drainer, rug, social engineering, address poisoning, fake job; deepfake fraud, AI phishing, prompt injection, malicious AI tools). 0.7 for bridge or oracle, for users' own keys (user-side), for custody keys of a wallet or exchange with no institutional cues, and for AI data exposure or AI agent exploits. 0.6 for drainer exposure through approvals or front ends, and for AI model supply chain. 0.4 for protocol infrastructure keys |
| audience | 10 | Base from the target type (Wallet 0.9, CEX 0.8, DeFi Protocol 0.35...). Retail mechanisms are raised to 0.85 (and deepfake fraud, AI phishing and malicious AI tools; 0.6 for prompt injection, AI data exposure and agent exploits; 0.4 for model supply chain and AI-assisted attacks). Retail cues add 0.1 each (up to +0.3) and institutional cues subtract 0.1 each (down to -0.2) |

**Sourcing check for a daily Short** (`score.sourcing_bar`, still exported as `analysis_bar`).
`shortReady.ready` needs all of: confirmed status, 2 or more independent publishers (never a round-up or
a listing, and one article counts once), a mechanism a source states (not suspected or unknown), and an
evergreen strength of at least 0.6. Harm cues read passive voice ("was used by threat actors") and completed
access ("gained access to ... keys"), never an attempt. It is NOT the
owner's "real analysis" rule: that is judged later by the daily system (`scripts/daily`) and by the
owner on the approval page.

**History and corrections.**
- Live briefs from the last 14 days provide novelty and the seen records (`seenRecordKeys` from a full
  file, `seenRecordRefs` from a public copy). Offline outputs are ignored. Per date the full file is read
  when this machine has it, else the public copy, so a fresh clone keeps the history: it matches by an
  unambiguous ref that no name contradicts, by the vetted subject, or, for a withheld incident with no shared
  ref, by the fallback key (same lane, compatible type family, `dateUtc` within 1 day, a reported loss within
  5%). When the public copies read report rows about people left out (`publicOmitted` personRisk +
  personRecord > 0), a row that matches nothing is "new to the public history (it leaves out rows about people,
  so this may have been seen before)" in both lanes. The wording says nothing about the row itself. It is never
  "new story", and gets no new-incident or new-story bonus (security novelty at most 0.5, news 0.3).
- An incident seen in an earlier live run keeps that run's `id` when the lanes are compatible and the
  types of one family (a crypto incident never continues an AI one: "DeepSeek" the token rug pull is not
  "DeepSeek" the chatbot's exposure; files from before the AI lane count as crypto). Its earlier sources
  that have since rotated out of their feeds are carried over (`"carried": true`, with their figures and a
  lane, crypto for older files) and still count for the status: a feed rotating is not a retraction. Only a
  source that walks the report back drops them.
- The human brief gives each lane's best incidents (`laneTop`) a full block even when the other lane's
  scores push them out of the top 5, lists incidents only an incident database lists under "Listed by an
  incident database only", and shows run warnings (a missing news allowlist) at the top. Facts keep tier A
  in first-report order and tier B/C news newest first, so an older general-outlet article never pushes the
  latest coverage out of the 14 facts.
- A status or type change, or the SAME source (the same article) now stating a different figure,
  is listed under `corrections` and "Correction candidates (pin if already published)". A new
  source repeating a known figure is not a correction.

## Crypto news lane (`general`, built 2026-11-28)

The owner widened the channel on 2026-11-28 to all crypto news plus OPSEC. This lane is the radar's part of that:
crypto news that is **not** a security incident. Code: `radarlib/general.py` (the two security lanes' modules are
not edited by it). Its name is unrelated to the general claim gate (`scripts/claims`, called from
`scripts/news/lib/general-gate.ts`): that gate checks a script, this lane collects news.

**What does not change.** With every source's `general` block removed, an offline run on the recorded fixtures
gives a document that, apart from its empty `general` block, is byte-identical to the radar's before the lane
(`tests/test_lane_snapshots.py` pins the sha256). With the blocks in, every other top-level key (`top`, `alsoSeen`,
`laneTop`, `unclustered`, `listedOnly`, `ownerReview`, `corrections`, `seenRecordKeys`, `warnings`, `history` ...)
is equal; only the source list (one more row, Protos) and three counts (`sourcesTotal`, `sourcesOk`, `items`)
differ. A security incident stays in the security lanes: a launch or company item that the security classifier
keeps as an incident is excluded here (`security-incident`), and a general story that shares an article with one of
the day's incidents only points at it (`relatedIncidentIds`).

**Categories and stages.** A story has one category and one stage; the stage is in every title and says how done
the thing is.

| Category | Stages (provisional first) | Notes |
| --- | --- | --- |
| `regulation` (rule or law change) | `unstated`, `considered` (weighs, studies, explores, reviews, asks whether: nothing proposed yet), `proposed`, `advanced` (one step of several: a committee, one chamber, a signature still due), `passed`, `in-force`, `withdrawn` | A regulator's remark, a petition or a company asking for a rule is not a rule (`no-action`). A rule that "takes effect March 1" was issued (`passed`); `in-force` only without a later date. |
| `enforcement` (legal action) | `alleged`, `settled`, `decided` | Carries `outcome`: `pending`, `against`, `for`, `settled` or `unknown`. A settlement is never a finding; a dismissal or acquittal is `for`; a court judgment is `decided`; a proposed settlement is `alleged`. "Settled" needs a legal object ("settled two insurance premiums" is a payment). |
| `launch` (launch or upgrade) | `unstated`, `announced`, `postponed`, `cancelled`, `live` | A token sale, airdrop, presale or listing is promotion and excluded (a stock exchange, a central bank or a regulated institution launching a stablecoin is not). A date that is set or scheduled is `announced`, never `live`. `postponed` is never "cancelled" unless a source says so. |
| `company` (company event) | `unstated`, `reported`, `announced`, `completed` | `reported` (a deal known only from unnamed sources) never confirms. |

The stage is read from the headline's main clause, then the whole headline. An excerpt may only add a
**provisional** stage, and a final stage in the headline is downgraded when the excerpt says the act is still
pending (a vote, a signature, a court's approval). Background never gives a stage (since the 2026-11-28 audit):
"after delays", "the delayed upgrade", a sentence about the old rule ("Under existing rules ... could"), what a
document's section says ("Section 5 calls for"), "the decision comes after ...", and a past "was delayed" are blanked
before the stage is read; "May" the month is not "may"; a clause is never cut at "Dec." or "U.S.". When no source
text states the stage, the stage is `unstated` ("stage not stated"; a legal action keeps `alleged`) and the story
stays developing. When the outlets of one story disagree on the stage, the story takes the least final stated
stage, its title says "sources disagree on the stage", `stageNote` and the note "Stage by source" list each outlet's
stage, and it cannot be confirmed. `stageBySource` lists every outlet's stage with the quoted words it rests on (none
when the outlet states no stage; withheld with the wording when the story may name a person).

**What is excluded** (counted per reason in `general.counts.excluded`; none of it is exported): `source-rule`,
`sponsored`, `opinion`, `roundup`, `explainer`, `off-topic`, `out-of-scope`, `retrospective`, `price` (price moves,
flows, market reaction, forecasts, the markets sections), `holdings` (treasury buys, wallet moves), `financial-results`,
`question` (a headline that asks), `no-action` (nobody did anything the lane has a stage for), `security-incident`,
`promotion`, `security-item` (a precaution or a product paused, restored or patched after a security review, a
security fix, an urgent upgrade, and anything in an outlet's `/security/` section: the security lanes read those),
and `undated`. Since the 2026-11-28 audit: a coin name followed by Ledger, Chain, lending or a network word is a
network, not a price story ("XRP Ledger Lending Clears Vote Threshold"); delisting and shutdowns are company events;
a legal settlement, lawsuit or court is never financial results; "adds ... trading" is a launch, not a purchase (a
firm buying another firm's shares stays `holdings`); a strong crypto word in the headline overrides an off-topic
section tag; a headline whose explainer tail is a sentence of its own (". Here's what to know") is read without the
tail (a colon still marks an explainer); a markets-section item passes only when every price rule passes it and it
is a firm's own business event (winding down, delisting, a lending vote). Market sizes ("$800 million in
stablecoins") are not figures. Prediction-market stories are out of scope (`PREDICTION_MARKETS_IN_SCOPE = False`).
Section and tag patterns live in each source's `general` block in `sources.json` (`priceUrlPatterns`, `priceTags`,
`sponsoredTags`, `opinionUrlPatterns`, `opinionTags`, `roundupUrlPatterns`, `explainerUrlPatterns`, `explainerTags`,
`offTopicTags`, `legalTags`, `sectionCategory`); an unknown key there is a configuration error.

**Names: fail closed.** No individual's name leaves the lane. The existing redaction runs first, unchanged. Then
the lane reads every headline for capitalised words in the places a headline puts a name (its opening, before or
after a colon, before a legal or speech word, after a legal verb or "against", and any mid-headline capital in a
sentence-case headline). A word that no list knows (the news allowlist, the lane's own lists of authorities, places,
organisations and ordinary words) and that the run gives no organisation evidence for is treated as a person's
name: it is redacted everywhere in the lane, and the outlets' wording of that whole story is withheld
(`personRisk`, `textWithheld`, a generated title instead of a headline). So are the story's article links
(`urlWithheld`, `urlRef`, the outlet's address only): a slug repeats its headline, and the link check cannot match a
name made of two-letter words. The first live run exported one such link before this rule. The owner finds the
links in the gitignored `withheld-links/<date>.json`. The cost is over-redaction: an unknown company reads as
"[named person]" until a list knows it.

**Held for the owner.** A held story is not a candidate and is exported as an id, a category, a stage, a reason,
the outlets, a date and the tiers: no headline, no excerpt, no link. Reasons: `tier-c-only` (only tier-C outlets
report it), `person-target` (a legal action against a person), `no-known-organisation` (a legal action whose party
is not a known organisation), `person-subject` (the story is about someone the radar cannot place), `rumour-only`.
The owner reads the held headlines and links in the gitignored `.cache/radar/general-private/<date>.json`.

**One story from several outlets.** Two reports merge when they cite the same document or measure, or share an
organisation that is not an authority plus two topic words (or two organisations plus one, the same dollar
figure, the same calendar day, or one headline word and five shared words across headline and excerpt), or one
names an organisation in its headline that the other names in its excerpt, plus two topic words. Reports that
share only an authority or a country need two topic words and a distinctive token (a number or an organisation).
Since the 2026-11-28 audit one act of one jurisdiction also merges (`same_act`): the same category (never a legal
action: two cases of one regulator stay two), the same country or authority, no two different named organisations or
named measures, and three shared headline stems, or two plus four across headline and excerpt. Topic words use the
lane's own stemmer (`_gstem`: possessives, hyphen variants and verb forms folded; the security lanes keep theirs).
Every pair in a group without a named organisation must match; a pass after clustering joins two groups whose union
still meets that rule. A country alone never merges two reports. Merging never adds a vote: outlets that credit one
another stay one group. Reports the radar would not merge but that share an authority or organisation are
cross-referenced in `relatedIds` with a note ("possibly the same act"). A business story's actors are the names
that act: a fund's asset ("Spot Chainlink Fund") or a venue after a preposition ("on Nasdaq") is not joined to them
with "and".

**Status.** `confirmed` needs a primary document, or two groups of tier-A/B outlets that do not credit each other,
do not hedge and name the same party; at least two of those groups state the stage; no stage disagreement; a stage
other than `reported` or `unstated`; and, for a company or enforcement story, one outlet that cites the acting side's
own statement, a filing or a court record. A launch or company story is "announced by the company" only when an
outlet cites the company; otherwise its reason says "reported by N outlets". A rumour
("sources say", "reportedly", "in talks", a headline ending ": FT") never votes, and an outlet that credits another
outlet joins that outlet's group. Tier C never votes. Everything else that is not held is `developing`, with the
reason in `statusReason`.

**Score** (0 to 100, reasons on every factor): importance 30 (category and stage, weighted by who acts: a place counts as an acting state only in a legal story, never "Russia's VTB"), outlets 25
(independent groups, tier A 1.0, tier B 0.6), recency 20, reach 15 (who the sources say it touches; a staking
"deposit" touches no user), novelty 10
(against the last 14 days of radar files). Money never changes the score: a figure is listed in `figures[]` with
its role (fine, settlement, raise ...), its `qualifier` (how firm: sought, proposed, agreed, ordered), its `bound`
(how exact: up to, at least, more than, nearly, less than, about), the outlet and the quoted words. Nothing is a
loss or an average, and "nearly $100 million" is never turned into "at least".
`shortReady` says whether a story passes the Short bar (confirmed, two independent outlets or a primary document,
no stage disagreement, a known organisation as actor, a source that says who it affects) and what is missing.

**The block.** `general.top` holds the ids of the best 8 candidates; `general.stories` the candidates in full
(every story with two or more outlets and the 30 best single-outlet ones); `general.singles` one line each for the
single-outlet candidates past those 30; `general.held` the held stories; `general.corrections` stage, status and
figure changes against earlier radar files, with `correctionCandidate` set when an earlier stage or outcome turned
out wrong. A story whose coverage is all older than the fresh window is only counted (`counts.outsideWindow`).
Each source entry says whether it `votes` and how to cite it (`citeAs`).

**Sources.** The lane reads the ten sources with a `general` block. Protos (tier C, added for this lane) is read
by the same fetcher under the same robots.txt and spacing rules. No regulator, court or company page is read yet,
so the "primary document" route to `confirmed` is coded and tested but has no source: the hosts the owner would
have to approve are listed, unfetched, in the build spec's proposal list.

### Verifier fixes of 2026-11-29 (after the live audit of 2026-11-28)

- **A person an incident database names joins the organisation's record of the same breach.** A tracker record whose
  subject is a withheld person ("Name (@handle)", see rule 4) attaches, after the organisations' records are grouped, to
  exactly ONE of them (never a bridge between two; when several fit it is held) when the dates are at most one day
  apart and the person record's text names that organisation as the place of the key or account ("their <Org>
  profile", "via <Org>"; a name in passing such as "swapped the funds on <Org>" never counts), with no chain, figure or
  kind of attack against it. (Repair round 4 removed the join on chain, a figure within 1% and a shared kind of attack
  with no textual link: it merged a private person's unrelated loss into an organisation's incident.) A joined
  record ships its structured fields only (date, figure, method, chains; `textWithheld: "person-subject record"`,
  title "<tracker>: record about an affected user (<date>)"): no description, qualifier, cited link or type vote. Any
  sentence that holds a redacted name next to a descriptor of who the person is ("prominent trader", "KOL", a wallet
  label) is dropped from every security item (repair round 1, 2026-11-29). The incident keeps the
  organisation's name and lists the figure once per source. A person record that matches no organisation is
  `personRisk: true` and goes to `ownerReview` (`held: "person-subject"`: outlet, tier, date and type only), never to
  `top`, `alsoSeen`, `laneTop` or the crypto news lane's incident cross-references.
- **Round-ups and recaps are never an incident's source**: an explicit round-up (a newsletter, "In today's
  newsletter", a digest, "| Weekly recap", "round-up", a wrap, the news lane's round-up headlines) neither joins an
  incident nor is carried over from an earlier radar file; it is listed in `unclustered` with `roundup: true`, the
  reason "round-up ...", its headline and excerpt withheld (repair round 4). The loose "... and more" only keeps an item
  from being the freshest or an independent source, as before the repair.
- **Routed security items stay visible.** A news-lane item excluded as `security-item` ("X Urges Immediate Upgrade")
  that no security mention carries is listed in `unclustered`, inside the fresh window, with `routed: true` and the
  reason "routed from the news lane; not an incident report". It first gets the news lane's name reading: a redacted
  name, or a name the radar cannot place (other than the headline's opening actor), sends it to `ownerReview`
  (`held: "routed-name"`, words and link withheld) instead (repair round 1, 2026-11-29).
- **Stages from numeric dates.** "take effect on 1 April" or "in 2027" is `passed`, not `in-force`; "sets mainnet
  launch for 2027" and "schedules fork for 2027" are `announced` (the date guards and the schedule word now match
  digits; before, a doubled escape in a raw string matched a literal backslash).
- **A judgment is decided only when someone wins, obtains, secures, is awarded or enters one** (or "judgment against
  / in favour of"); "files motion for summary judgment" and "seeks default judgment" stay `alleged`.
- **Financial results stay out.** An earnings or revenue headline is dropped as `financial-results` even with a legal
  word in it ("revenue jumps despite SEC charges"); only a results word that is the object of a settlement, payment,
  fine or ruling, with no results verb ("to Pay $290 Million to Settle ... Revenue Lawsuit"), is a legal story.
- **Two acts never merge on shared verbs.** `same_act` leaves act and stage verbs, modals and filler (approve,
  propose, issue, plan, move, must, will, would, could, sets) out of both stem counts, and refuses when each headline
  puts its own word before a shared act object ("licensing deadline" and "reporting deadline").
- **Another company's story never joins through an excerpt.** The headline-org-in-the-other-excerpt rule applies only
  when the two headlines do not name different organisations.
- Titles and links: a business story whose voting headlines name no actor takes the organisation another member's
  headline names (B3); an act that several countries' headlines share is titled "Several countries"; "UK Treasury"
  and "HM Treasury" are the UK authority; a launch and a company story that share a calendar day, a topic word and an
  organisation are cross-referenced (`relatedIds`); a link is not withheld for a word the item's own published
  headline shows or for the item's own organisation; the "considered" stage label is "under consideration"; a
  security follow-up filed under a markets section is excluded as `security-incident`, not `price`.
- `radar.py collect --no-network` never opens a connection and reads the cache only (audits and replays).

## Fixtures and tests

- `fixtures/` holds trimmed recordings of every source from 2026-11-24 (2 to 8 items each,
  excerpts of at most 280 characters, no author fields). `tools/build_fixtures.py` rebuilt the
  crypto ones and `tools/build_ai_fixtures.py` the AI lane's (AI-security positives and the day's
  hard negatives: sponsored posts, launches, deals, a press release, opinion, AI incidents that are
  not security), both from raw payloads that are not committed. Names in the AI fixtures are redacted
  with the radar's own rules and author names are replaced.
- `fixtures/negative/` holds an entity bomb, a non-feed, broken XML, redesigned pages and a
  JSON error object.
- `fixtures/synthetic/` is invented data (people, a handle, an address, a function name) that
  must never reach output.
- `fixtures/history/` holds a hand-made previous brief for the novelty and correction tests.
- The tests cover text, safety, robots, fetch (fake opener, no network), parsers, classify,
  cluster, score, and the pipeline/CLI end to end. `tests/test_regressions.py` replays the review's
  scenarios: new attacks versus old records, chained news, near-names, headline figures about
  other incidents, feed rotation, id stability, same-source corrections, redirects to ftp:/file:/
  unlisted hosts and a slow drip against a real local server, entity declarations in UTF-16 and
  padded XML, hostile HTML, rate-limited robots.txt, surname and pseudonym redaction, and a
  person's name spread from one outlet's headline to every other outlet's text in the run.
- `tests/test_ai_lane.py` covers the AI lane: relevance on the day's titles (positives and hard
  negatives), types, exclusions (sponsored, press releases, digests, strict crypto context), subjects
  (products, never a person), redaction next to AI product names ("Claude Code" is not a person,
  "Claude Dupont said" still is), the AI Incident Database parser, harm scoring, lanes on every output,
  and the offline run with the crypto lane unchanged: every crypto incident of the recorded fixtures keeps
  the status, status reason and title the radar gave it before the AI lane.
- `tests/test_review_fixes.py` and `tests/test_review_round2.py` hold one regression test per finding of the
  two AI-lane review rounds of 2026-11-25 (the second: Title Case and passive headlines are never a project's
  own statement, quoted handles and attacking handles are never subjects, same-issue AI reports merge again,
  entity names after legal verbs and AI products in link slugs are not people, sensitive stories are held for
  the owner as a count and a reason).
- Crypto news lane: `fixtures/general/<source>.xml` and `fixtures/protos.xml` are RECORDED items (the outlets' own
  titles, links, dates, tags and excerpts from the 2026-11-24 cache and the 2026-11-28 Protos read), picked by
  `tools/build_general_fixtures.py` from the gitignored cache. The builder redacts every excerpt with the radar's
  own rules, prints each redaction, refuses a headline that has a redacted or unplaced name, and leaves out two
  excerpts that are about people. `fixtures/general/synthetic-*.xml` and `synthetic-sources.json` are INVENTED
  (marked as such in each file; reserved example domains, made-up outlets, companies and people) for the cases the
  recorded day does not have: two outlets on one story, credits, rumours, stage disagreement, a person as the party.
  The news gate's name scanner (`scripts/news/lib/names.ts`) was run once over all 101 recorded titles and
  excerpts on 2026-11-29: 91 hits, none of them a person (protocol and company names, headline words).
- `tests/test_lane_snapshots.py` (6 tests) pins the two security lanes: the byte identity above, every security key
  with the real `sources.json`, all 11 incidents of the recorded day, and no general id in any security list.
- `tests/test_verifier_fixes.py` holds one regression test per finding of the two verifiers of 2026-11-29 (every
  name in it is made up; the news-lane cases quote real organisations' stored headlines only).
- `tests/test_general_lane.py` (94 tests) covers the lane rule by rule: configuration, each exclusion, the misses of
  the first live run, category and stage, rumours, names, parties, clustering, status, figures and facts, the
  score, the offline run, the invented multi-outlet run, and history and corrections.

## Known limits

- **Public copy: what it loses and what it accepts (2026-11-29).**
  - *Names:* only allowlist entries are ever published (repair round 3), and since decision D6 only on a row that a
    structured organisation record of that entry backs. Every other subject, a protocol the owner would happily name
    included, is withheld (over-caution, by design): a news-only or AI-lane row, a news story, and an allowlisted
    organisation whose only tracker record is SlowMist's or has a `Wallet`/`Token`/empty category are published by
    type. A row without such a record whose sources speak of a person (a trader's leaked key, a victim's wallet, "a
    user lost his funds") is omitted as a person row; adding its name to the allowlist does not change that.
  - *Person rows:* omitted, counted (`personRecord`), refs out of `seenRecordRefs`. A signal the radar does not
    know (a person named in a way no list or pattern catches) leaves the row withheld, not omitted: its exact
    refs are then public (see the next point). It never publishes the name.
  - *`incidentRef`* is the closed form `aiid:<n>` only.
  - *Withheld refs:* a withheld (non-person) incident's refs and amounts point at the outlet's article or the
    tracker row (`defillama-hacks@<date>$<amount>` is one public tracker record), so a reader with the tracker
    can find the subject's name. Refs are kept exact because day-two matching and corrections need them. Person
    rows are omitted, not withheld.
  - *What day two cannot know (fresh clone, public history only):* the words of any earlier source; the names
    of withheld rows (they match by an unambiguous ref or the fallback key, which needs an incident date); any
    row about a person (it was never public: on day two it gets a new neutral id, is "not in the public
    history", and its records, missing from `seenRecordRefs`, can make its old incident look freshly surfaced
    in the local full file; it stays omitted and is never a video); and any story whose only ref is ambiguous
    (no match, a new id, no correction).
  - *News-only continuity:* a withheld news-only incident with no loss figure whose articles have left the
    feeds cannot be matched from public history: it gets a new neutral id, starts as new and yields no
    correction. General-lane stories lose their topic keys on public history and match only by shared ref or
    document (since D6 no news story has a vetted organisation, so the public copy carries none to match by).
  - *`--check`:* `publish --check` and `validate_public` accept a subject or actor only as an exact allowlist
    string with basis `structuredRecord`, on a row or story whose public sources include an organisation tracker's
    source; the old `allowlist` basis and a `record` basis fail. The record's own name and category are not in the
    public copy, so `--check` cannot re-check D6(a) itself; the projection decides it from the full file.
  - Rows about a person are never a video: the daily never picks a row with person risk or a person's tracker
    record, and `--pick` refuses one (`select.ts` `aboutAPerson`, which reads the full file's `publicOmit`).
    A tracker record whose own text the redaction marked `[named person]` (a user's loss recorded under an
    organisation's name) is a person's record (repair round 4): its row is omitted and its refs stay out of
    `seenRecordRefs`. A name the redaction does not catch (no cue it knows) leaves the row a neutral row with
    its record ref: a missed signal costs a name-free ref, never a name.
  - *`radar.py publish` marks the full file (repair round 4):* re-projecting a full file also writes
    `publicOmit` into every row of that local, gitignored file that the public copy omits, so the daily, the
    weekly and the Threat Brief draft exclude exactly the rows the public copy left out. A row's existing mark
    is never removed. Run it once for each older full file still on a machine.
  - *The hard backstop:* `write_public` refuses a copy that fails `validate_public` OR the independent string
    walk (`string_problems`); each rule of the field table is pinned by a test that plants a value only that
    rule can catch (`tests/test_public_copy_r4.py`).
  - *rekt.news gives dates only:* its refs are `rekt-news@<date>T00:00:00Z`, and a midnight ref is never
    identity. So a rekt.news article never matches, carries or corrects across days by its ref: a figure it
    revises shows only as "new figure", never as "now states X (previously Y)", and an aired episode whose
    figure came only from rekt.news never gets an automatic PIN A CORRECTION line in a fresh clone (its public
    brief has no link to fall back on). The owner checks rekt-sourced episodes by hand. The rule is not widened.
  - *Versions:* `radarVersion` and `parserVersion` are digits and dots only (`0.1`, `2026-11-29.1`).

- **Heuristics.** Subject extraction, name redaction and figure extraction are rules, not
  understanding. They are tuned on the 2026-11-24 feeds and tested, but the claim gate and
  the owner review remain the safeguard. The lone-surname rule errs toward redaction: an
  organisation the run has not seen ("Garantex said") becomes "[named person] said".
- **Renamed protocols.** A rename with no "formerly known as" hint anywhere in the record stays two
  incidents (the new name in the database, the old one in the news).
- **Unreachable sources.** X/Telegram are unreachable and never used: SlowMist reference links
  that point there are kept only as links. blockworks.co is refused by this environment's proxy.
- **DefiLlama dates are days.** Freshness of a database record uses its incident day, or
  "surfaced since the last live run" once history exists.
- **Shallow pages.** The first SlowMist page and the rekt.news home page are the only pages
  read, which is enough for a daily run but not for backfills.
- **AI lane heuristics.** The AI rules are regexes tuned on the 2026-11-24 feeds. General security
  outlets often report an AI-assisted incident without saying "AI" in the stored excerpt (BleepingComputer's
  Check Point and European Commission items did not), so those reports cannot corroborate the AI
  incident and most AI incidents start as developing on one outlet. Subjects are conservative: an AI story
  whose headline names no product or known organisation stays unclustered.
- **AI Incident Database dates** are when a report was added: never read as coverage. An incident only the
  database lists is a lead (`listedOnly`) until a tier-A/B source the radar reads reports it; its original
  reports' publication dates are known only when their links state them.
- **Still open after the 2026-11-25 review.** Embrace The Red re-reads its whole backlog each run (names from
  posts older than `--max-age-days` are no longer learned, but the posts are still parsed). An AI agent's
  attempt to reach data ("Grok Bots Attempt to Access Corporate Data") now has no AI type and leaves the AI
  lane: whether attempts get a label of their own is the owner's call. The AI rules are still regexes tuned on
  a few days of feeds; a research post that confirms nothing alone may still be a real disclosure.
- **Own statements in Title Case headlines.** A project's own word in a Title Case headline ("Abracadabra
  Confirms $13 Million Exploit") does not confirm its incident: by its shape it cannot be told from a passive
  ("Bybit Reported Hacked"), so one tier-B outlet's report stays developing until a second outlet, a
  lower-case statement in the excerpt or a primary source arrives (a missed confirmation, never a false one).
  Two outlets relaying the same Title Case statement count as one origin.
- **Held stories.** Items held back for the owner are counted and listed without their words; the owner opens
  them from the gitignored withheld-links cache (or the database record number). A crypto-lane story is never
  held: the hold is an AI-lane rule.
- **Crypto news lane: rules, not understanding.** Its word lists were tuned on two days of feeds (2026-11-24 and
  2026-11-28); a third day will show new misses. Known ones:
  - *One act, several rows.* Because a country alone never merges two reports, one decree told by four outlets
    with different words stays four single-outlet rows, each `developing`, sometimes with different stages (the
    live run of 2026-11-28 had one Spanish measure four times). They are cross-referenced in `relatedIds`, not
    merged, so the lane under-confirms. On that day nothing was confirmed.
  - *A final stage on one headline.* "Passed or issued" can rest on a single outlet's headline; the status says
    `developing`, and a person has to read the source before anything is said on air.
  - *Over-redaction.* The ordinary-word list is static. A company or product no list knows is treated as a
    person's name, its story's wording is withheld, and a story about it can be held as `person-subject`.
  - *No primary sources*, so nothing is confirmed by a document; *US dollars only* in `figures[]`; a held story
    carries no `relatedIncidentIds`.
  - *Weak rows.* A protocol pausing a feature or a headline with no named actor can still be a candidate, low in
    the ranking; the Short bar keeps them out of a Short, not out of the list.

### Repair round 4 (2026-11-29): remove or narrow

- **Loss figures in the daily brief** (`scripts/daily/lib/util.ts` `figureGroups`): two quotes are one figure only when
  the more precise one, rounded to the less precise quote's own stated unit (every digit written counts: "$10 million"
  is good to $1M, "$10.39 million" to $10k, a comma-grouped whole dollar amount is exact), equals it, and the two differ
  by at most 0.5%. Exact values are grouped first; a rounded quote joins a group only when it matches exactly one. The
  brief, its notes, the figures comparison and the weekly take their count from this one function; "agree" and "within
  rounding" appear only when there is one group.
- **Person records** join an organisation only by naming it as the place of the key or account (above).
- **Delay wording is a stage.** A delayed, postponed, deferred, pushed-back, put-off, tabled or stalled vote reads
  `considered` since repair round 5 (round 4 made it `proposed`; it read `unstated`; "stalls" read `withdrawn`), so it disputes a "passes" report: the story takes the
  least final stage and says "sources disagree on the stage". In a legal action an appeal, a stay, an adjourned or
  delayed hearing, and a ruling on a motion or request ("denies summary judgment", "rejects bid to dismiss") stay
  `alleged`.
- **The unclustered list gets the incident path's person test** (`cluster.loose_person_subject`): an item whose headline
  subject may be a person (for example a listed report "<Name> Loses $40,000 To ...") goes to `ownerReview`
  (`held: "person-subject"`), words withheld, its link only as a reference key.
- **Held ids carry no hash of the name**: a held incident is `held-<date>-<n>`, a held news story
  `g-<date>-held-<n>`, a held row's link key `ref-<run date>-<n>` (counted in the order of fields with no name in them);
  the withheld-links cache maps each key to its link. The public `urlRef` of a withheld link in a source or an
  unclustered entry is still `u:` + a hash of the link: it is the cross-run identity of that article.
- **Price-talk notes**: a token's percentage move or trading-volume wording (`safety.market_move`) adds the incident's
  "do not repeat price talk" note, an unclustered entry's `note`, and the news lane's "leave that out" note for any
  outlet. It drops and holds nothing.
- **Score reason**: a novelty reason never calls a first-seen date the incident's date. **Header**: a run that made no
  HTTP request says "(replay, no network)".

### Repair round 5 (2026-11-29): removed or narrowed

- **Person records join only through the person's own account**: `cluster._names_platform` accepts only
  "his/her/their <Org>('s) <platform noun>". The via/through/using form, the "<noun> on/at/with <Org>" form and the
  determiners the/its/a/an are gone: they matched an organisation named only as the place where funds were moved.
- **Unclustered items carry no words**: outlet, tier, lane, date, reason and `urlRef` (`ref-<run date>-u<n>`, mapped to
  the link in the gitignored withheld-links cache), with `wordsWithheld: true`. No title, excerpt, full link or price
  note (a victim's name later in a headline went out word for word). Round-ups keep `roundup: true` and their reason.
  Items routed from the news lane (`routed: true`) are unchanged.
- **Listed leads whose subject the radar does not know** (`subjectKnown` false or `personRisk`) carry id
  `listed-<listed date>-<n>`, type, lane, dates, outlets and reason, each source link as `ref-<run date>-l<n>`; no
  title, protocol, database reference or link. A known subject's lead keeps its earlier shape.
- **The radar's figures note has no count** ("Sources state different figures."): the daily brief gives the one count
  (`radarNotes`, its rounding rule).
- **A withheld link** says "it names a person" only when that is its reason.
