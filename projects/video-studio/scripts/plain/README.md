# Plain-words check (channel 2, owner rule 2026-12-01)

A writer's check for Zoodger News scripts. It reads what the viewer hears and sees and lists the places where a
newcomer would get lost. It is **not a build gate yet**: `scripts/daily` does not run it or import it. WRITER.md
tells the writer to run it before the gates.

## The rule it serves

The owner, 2026-12-01: "I personally think explanations of the video of what's going on need to be simple and enough
people can understand I know you and I understand you could not understand it so you gotta give them ways to
understand it."

Binding text: `CLAUDE.md`, "Channel 2", **Plain words**. In short: write for an adult who has never used crypto and
hears each line once; explain every technical word where the viewer first hears it, as briefly as stays true (aim
for eight words); at most one everyday
comparison per hard idea, and it never adds a fact; one idea per sentence, 18 words at most; say once why it matters
to an ordinary person; cut a fact before an explanation. Nothing here loosens another rule (attribution, stage words,
DEVELOPING, exact figures, no price talk, no names, no how-tos).

## Run it

From `projects/video-studio/`:

```
node scripts/plain/check.ts content/zoora-security/<date-slug>          # a show storyboard (daily or <Sunday>-weekly)
node scripts/plain/check.ts path/to/script.json                         # a Short script in the shortkit shape
node scripts/plain/check.ts <path> --out-dir out/plain/<slug>           # also writes plain-report.json and plain-report.md
node scripts/plain/check.ts <path> --json                               # the JSON report on stdout
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test "scripts/plain/tests/*.test.ts"   # its tests
```

Exit 0: no errors (warnings allowed). 1: errors. 2: bad input (missing path, a folder without `storyboard.json`, not
strict JSON (a repeated key counts, as in every other reader of a public file: `scripts/news/lib/strict-json.ts`),
neither `scenes` nor `shots`, bad narration markup, nothing to check (no spoken words at all, e.g. an unfilled
skeleton), or an invalid glossary). The report quotes only sentences
from the given file and wordings from `glossary.json`.

## What it reads

Every scene or shot has two sides: what the captions show (figures in digits) and what the viewer hears. Unexplained
words (P1) are looked for on **both** sides, so a word that is only spoken is still caught. Sentence length, figures
and reading level (P2 to P4) are counted on the caption side, where "$6.36 billion" is two words.

- **Show storyboard** (`storyboard.json` in the content folder): each scene's `narration`, read twice through
  `src/episode/markup.ts`: as the captions show it (`{display|spoken}` becomes `display`) and as it is spoken
  (`{display|spoken}` becomes `spoken`); `[src:id]` is removed from both. Also every string under the scene's
  `onScreen`. Outlet names come from `sources[].publisher` and the outlet part of each source `title`
  ("Example Wire article, 2026-11-20" -> "Example Wire").
- **Short script** (`script.json`, `src/show/dev/shortkit/script.ts`): each shot's `text` (the caption line; `spoken`
  when there is no `text`) and its `spoken` line (`text` when there is no `spoken`), and `onScreen.headline` and
  `onScreen.detail`. Outlet names come from `sources[].label`; an outlet with a dot ("examplewire.news") is also
  matched as it is spoken ("examplewire news").

Sentences end at `.`, `!`, `?` or `…` followed by a space; "$6.36", "examplewire.news" and "U.S." never split one.

## How findings are decided

| Code | Name | Level | When |
| --- | --- | --- | --- |
| P1 | unexplained-term | error | A word from the list (or another spelling of it) is heard or shown and none of its `explainers` (or its `plain` or `short` wording) appears in the same sentence, the next sentence, or the on-screen text of the same scene or shot, and it was not explained earlier in the script. Whole words, any case, plurals ("mixers"), and spaces or hyphens alike ("on chain", "on-chain"). The longest spelling wins ("hot wallet" is not also "wallet"). A term inside an outlet's name ("Exchange Ledger Weekly reports") is not a finding, and neither is an everyday phrase listed under the term's `skip` ("in exchange for", "in custody"). Reported once per term per scene or shot. The message suggests the `short` wording to say and gives the `plain` meaning. |
| P2 | long-sentence | warning above 18 words, error above 26 | Words are counted at spaces, so "$6.36 billion" counts as two. |
| P3 | dense-figures | warning | More than two figures in one sentence. An amount with its scale word is one figure; a bare year, an ISO date and the day after a month name are not counted; spelled-out amounts with a scale word ("two hundred forty-seven million") count. |
| P4 | reading-level | warning | Reading level: a school-grade score of the whole narration (the Flesch-Kincaid grade); above grade 8 is a warning. **The syllable count is a rough guess** (by vowel groups, a silent final "e", short all-capital words letter by letter, a figure as two syllables), so the grade is a guide, not a measurement. |
| P5 | no-reason-to-care | warning | No sentence speaks to the viewer ("you", "your", "you're" ...). A "you" inside double quotation marks is someone else's words and does not count. |

## Limits

- It cannot judge whether an explanation is good, true or fair, or whether a comparison adds a fact. It only sees that
  an accepted explaining phrase is near the word. A human (the writer, then the owner) still reads every line.
- A word missing from the list is not caught. The list grows by review, never automatically.
- An explainer phrase that happens to appear nearby for another reason counts as an explanation.
- It does not check facts, attribution, names or stage words: the general claim gate and the news gate do.
- P5 only sees that some sentence says "you". It cannot tell a safety habit from advice: "why it matters" must never
  tell the viewer to buy, sell, move money, report or register, and never judge a company (WRITER.md, Plain words).
- Some everyday uses of a listed word are skipped (`skip`), and some are not: a word used in another sense can be a
  false alarm (reword it), and a skipped phrase can hide a real use. The `note` of a term says how not to misuse it.

## The word list: `glossary.json`

Each entry:

```json
{"term": "mixer", "aliases": ["mixing service", "tumbler"], "plain": "a service that pools crypto so it is harder to trace", "short": "a service that makes crypto harder to trace", "explainers": ["hide where", "harder to trace"], "note": "optional", "skip": ["optional everyday phrases that are never findings"]}
```

- `term` is the word; `aliases` are other spellings of it (plurals are matched on their own).
- `plain` is what the word means, in the house wording: correct and neutral, longer when a short wording would be
  wrong. No price or market words, no hype, no advice to buy, sign up or connect anything.
- `short` is what Zoo can say in the sentence, eight words or fewer. It is required whenever `plain` is longer than
  eight words (a test checks it).
- `explainers` are phrases of two words or more that count as an explanation near the term. They must not contain a
  listed word, and they must not be a comparison that adds a fact (no "like a bank").
- No spelling may belong to two terms (the loader refuses it).

### Adding a term

1. Add the entry in a reviewed edit (a pull request the owner or the lead reads). Keep `plain` correct and neutral; say
   it longer rather than wrong.
2. Add a test in `tests/plain.test.ts` when the term needs a `skip` phrase or could collide with an everyday word.
3. Run the tests; the glossary test refuses price, market, promotion and advice words in `plain` and `explainers`.
