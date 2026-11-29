# Daily security radar briefs

Written by `scripts/radar/radar.py collect --date <YYYY-MM-DD>` (see `scripts/radar/README.md`).

- `<date>.md`: the human brief. It lists the top 5 incidents with status (confirmed or
  developing), sources by tier, the score and its reasons, and what each source says.
  Below them come "also seen", unclustered security items and source health.
- `<date>.json`: the same as machine data for the claim gate, the script draft, the announcer
  and the Threat Brief email (`schema: zoora-security/radar@1`).

These are research drafts, not scripts:
- Every figure is "reported by" a named source and is never averaged.
- Developing stories must stay labelled "developing".
- Names of individuals are redacted.
- Mechanisms stay at concept level.

Live briefs also serve as history: the next 14 days of runs use them for novelty and for
correction candidates.

## The crypto-news lane and the weekly sweep (2026-11-29)

- A daily file written since 2026-11-28 also has a `general` block (schema `zoora-security/radar-general@1`): crypto news that is not a security incident, with a category, a stage and a status per story. Held stories are listed by category, stage, outlet and reason only; their headlines and links are in the gitignored cache of the machine that ran the radar.
- `weekly/<date>.json` is the 7-day sweep that `node scripts/daily/run.ts weekly prepare` runs for the weekly broadcast. Files in that subfolder are never read as daily history.
- Commit the daily files every day, video or not: the weekly broadcast reads the week's files from the checkout.
