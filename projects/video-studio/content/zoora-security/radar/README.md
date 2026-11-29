# Daily radar: the public copies

This folder holds only the PUBLIC copy of each radar day: `<date>.json` (schema `zoora-security/radar-public@1`),
written by `scripts/radar/radar.py collect` (see `scripts/radar/README.md`, "Public copy"). This repository is public.

What a public copy holds:
- structured fields only: ids, dates, statuses, types, lanes, tiers, scores, counts, outlet ids and the publisher
  names from `scripts/radar/sources.json`, reported amounts with the outlet that reported them, and reason codes;
- a subject, actor or chain name only when it is an exact entry of `scripts/news/allowlist.json` (organisations,
  protocols, securityFirms, chains), spelled as the allowlist spells it. A name is added there only by a reviewed edit,
  never by a rule. Everything else is a neutral id such as `2026-11-21-w20261124-2`;
- a link only as `<outlet id>@<published time>` (or `<outlet id>@<record date>$<amount>` for a tracker record).

What it never holds: headlines, excerpts, quotes, notes, reasons written from source text, links, aliases, wallet
labels, and any row about a person (those are counted in `counts.publicOmitted` only).

A name on the allowlist does not make a row public by itself. A person or a nickname can share a short entry. When a
headline or excerpt ties a person to the name itself ("<name>, a crypto trader", "<name> said his wallet ...",
"<name>'s seed phrase", "<name> lost his savings"), the row is about a person: it is left out and counted. Ordinary
person words in an organisation's coverage (an executive quoted, a user who lost funds on the exchange) do not do this.

The FULL file (text, links, the readable `.md` brief) is written to `.cache/radar/full/<date>.json|.md` on the
machine that ran the radar. It is gitignored and never committed; the radar refuses to write it under `content/`.

- `weekly/<date>.json`: the public copy of the 7-day sweep for the weekly broadcast (full file in
  `.cache/radar/full/weekly/`). Never read as daily history.
- Every reader uses the full file when it is on the machine and the public copies as history, so a fresh clone
  still has the daily history (it says less where text is missing).
- Commit `<date>.json` every day, video or not, and nothing else from here; `node scripts/daily/run.ts check-public
  --staged` validates it before the commit (`radar.py publish --check`).
- Copies written before 2026-11-29 (2026-11-24, 2026-11-28) were re-projected from the old full files with
  `radar.py publish` (allowlist vetting only). Their old full text is still in git history; history was not rewritten.
