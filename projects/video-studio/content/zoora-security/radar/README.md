# Daily radar: the public copies

This folder holds only the PUBLIC copy of each radar day: `<date>.json` (schema `zoora-security/radar-public@1`),
written by `scripts/radar/radar.py collect` (see `scripts/radar/README.md`, "Public copy"). This repository is public.

What a public copy holds:
- structured fields only: ids, dates, statuses, types, lanes, tiers, scores, counts, outlet ids and the publisher
  names from `scripts/radar/sources.json`, reported amounts with the outlet that reported them, and reason codes;
- a subject or actor name only when BOTH hold (decision D6): it is an exact entry of `scripts/news/allowlist.json`
  (organisations, protocols, securityFirms, chains), spelled as the allowlist spells it, AND a structured
  organisation record backs the row: a record of a tracker on a closed list (today DefiLlama hacks only) whose own
  name is that entry and whose own category is an organisation's (DeFi Protocol, CEX, Chain, Liquidity Pool, NFTfi,
  Prediction Market, Gambling Platform, Crypto Card, Web Infrastructure, Foundation, Mining Infrastructure). Its
  `subjectBasis` is `structuredRecord`. A headline, an excerpt or any other text never names a row. A name is added
  to the allowlist only by a reviewed edit, never by a rule. Everything else is a neutral id such as
  `2026-11-21-w20261124-2`;
- so a news-only row (for example "Trezor and Exodus" on 2026-11-24), every AI-lane row and every crypto-news story
  are published by type, without a name: none of them has a structured organisation record;
- a link only as `<outlet id>@<published time>` (or `<outlet id>@<record date>$<amount>` for a tracker record).

What it never holds: headlines, excerpts, quotes, notes, reasons written from source text, links, aliases, wallet
labels, and any row about a person (those are counted in `counts.publicOmitted` only).

A name on the allowlist does not make a row public by itself: it needs the structured organisation record above.
A person or a nickname can also share a short entry, so even then, when a headline or excerpt ties a person to the
name itself ("<name>, a crypto trader", "<name> said his wallet ...", "<name>'s seed phrase", "<name> lost his
savings"), the row is about a person: it is left out and counted. Ordinary person words in a record-backed
organisation's coverage (an executive quoted, a user who lost funds on the exchange) do not do this. A row with no such
record is left out for any person word.

The FULL file (text, links, the readable `.md` brief) is written to `.cache/radar/full/<date>.json|.md` on the
machine that ran the radar. It is gitignored and never committed; the radar refuses to write it under `content/`.

- `weekly/<date>.json`: the public copy of the 7-day sweep for the weekly broadcast (full file in
  `.cache/radar/full/weekly/`). Never read as daily history.
- Every reader uses the full file when it is on the machine and the public copies as history, so a fresh clone
  still has the daily history (it says less where text is missing).
- Commit `<date>.json` every day, video or not, and nothing else from here; `node scripts/daily/run.ts check-public
  --staged` validates it before the commit (`radar.py publish --check`).
- Copies written before 2026-11-29 (2026-11-24, 2026-11-28) were re-projected from the old full files with
  `radar.py publish`, last under decision D6 (2026-11-24: "Trezor and Exodus" became a row by type; 2026-11-28: nine
  news stories lost their actor and their named id). Neutral ids those days already published kept their numbers.
  Their old full text is still in git history; history was not rewritten.
