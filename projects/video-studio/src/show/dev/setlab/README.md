# Set lab (round D, dev tool)

The set lab lets a designer draw a newsroom and see it with the real characters before anything changes in
`src/show/studios`. It was built on 2026-11-29 for the owner's new direction: colour, a TV news set, one anchor desk
with a broadcasting background, and Badger seated right next to Zoo.

## Who owns what

| File | Owner |
| --- | --- |
| `designs/a.tsx`, `designs/b.tsx`, `designs/c.tsx` | one designer each. Edit only your own file. |
| everything else here | the lab (engineer). Ask before changing it. |

Each design file exports `design: SetDesign` (`types.ts`). The three hold the round D design entries; design A ("classic
anchor desk") won the judging and was built into `src/show/studios/newsroom`. The lab does not draw the engine's newsroom.

## Commands (run from `projects/video-studio/`)

| What | Command |
| --- | --- |
| Every camera of a design, measures and a contact sheet | `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/setlab/render.ts --design a --all --out <dir>` |
| Same, plus the 4-second push-in clip of one camera | add `--clip wide` (any camera id; `--push 1.06` sets the end of the push-in) |
| One camera only | `--camera vTwo` instead of `--all` |
| Skip the measures (faster) | add `--no-measure` |
| Reuse a bundle between runs | `--bundle <dir>` (delete the folder after you edit code: a bundle is not rebuilt if it exists) |
| One still by hand | `npx remotion still src/show/dev/setlab/index.ts SetLab out.png --props='{"design":"a","camera":"wide"}'` |
| Measures on any PNG | `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/setlab/measure.ts colours <png>` (also `cast` and `text`, see the file header) |

Default output folder: `out/setlab/<design>` (gitignored). Round D designers use
`scratchpad/studios/roundD/<label>/`. Render one thing at a time; the clip renders at concurrency 2.

Composition props (`SetLabProps` in `types.ts`): `design`, `camera`, and switches `story`, `lowerThird`, `tags`,
`channelMark`, `onAir` (all on by default), `card` (on for `cardWide`), `cast` and `furniture` (for the measures),
`clip` and `pushTo`.

## The contract in short

1. A design has `Back` (everything behind the characters) and `Front` (the anchor desk and anything in front).
2. Both draw in **stage units**: Zoo's ground point is (0, 0), y down, Zoo is 900 tall. The production desk top is
   y -545.
3. `seats[format].badger` is Badger's ground point. Zoo is always at (0, 0). One scale for both (the approved size).
4. Badger must sit right next to Zoo: eye lines within 121 units, heads not overlapping, gap under 237 units.
5. `cameras` has all seven: `wide`, `zoo`, `badger`, `cardWide` (landscape) and `vTwo`, `vZoo`, `vBadger` (vertical).
6. A camera is `S` (0.86-1.71, so outlines stay 3-6 px) and "put stage point `look` at screen point `at`".
7. Each camera names its `storyBox` (stage units), its `onAir` sign position, its `channelMark` chip (screen px) and,
   if it wants, its own `lowerThird` and `tagRow` slots and the `card` box (screen px).
8. `Back` receives the story picture as `f.story` and places it in its own layering (behind a bezel, for example).
9. `f.frame`, `f.fps` and `f.push` drive slow motion (light sweeps, window twinkle, parallax in the clip).
10. `tokens` (with `ground`) and `furnitureTone` (`onLight` slate plates, or `onDark` off-white plates) set the colours.

## Where the seat and scale values go

- Badger's seat: `seats.landscape.badger` and `seats.vertical.badger` in your design file.
- The scale: `cameras.<id>.S` in your design file (one value per camera, shared by both characters).
- When the winning design moves into production, these become the studio's `badgerGround` and its camera table
  (`STUDIO_SPECS.<studio>.badgerGround` and `camera()`; today the newsroom's are in `studios/newsroom/studio.ts`).

## What the measures say (`<design>-measures.json`)

- `colours`: `top3Share` = share of the frame in its three most common colours (a high value reads as flat and bland);
  `colourShare` = share of pixels with visible colour (C* >= 15).
- `cast.<who>.head|shoulders`: mean L* of the character's fill against a 14 px ring of set right behind him, the
  difference (`deltaL`), the WCAG ratio, and the ring's p10-p90 L* (a wide spread means a busy backdrop behind a face).
  ART_GUIDE CV4 asks for clear value separation: Zoo's dark jacket needs a light ground, Badger's white head a darker one.
- `text`: the lower third (or the tag row, where the camera has none): its three most common colours with their WCAG
  ratios, and the plate against the set right behind it (`plateVsSet`).

## Rules that still bind

Flat opaque fills, near-black outlines, hard edges. No gradients, patterns, blur, glow, filters, opacity tints,
texture, noise or 3D (docs/ART_GUIDE.md; the static scan in its section 10 must stay at 0 hits). Light is drawn as flat
hard-edged bands. Original designs only: no real network's set, logo or graphics; no real logos, seals, flags,
buildings or people; nothing that looks like a price chart, candles, a ticker or a rocket. Every frame carries the
DEV FIXTURE badge; all copy is made up.

## Known limits

- The story picture is the production HACK picture at its round-C look; it only marks where the picture goes.
- A head or shoulder box that overlaps the other character counts his pixels too.
- The lab does not run the production layout checks (`studios/*/checks.ts`): those come with the winning design.
