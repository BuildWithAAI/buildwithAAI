# The Zoo & Badger Show (Remotion format, channel 2 `zoora-security`)

A flat 2D talk-show / podcast set for Zoodger News (crypto + AI security): Zoo hosts at the desk with a podcast mic,
Badger (nonverbal) sits beside him on his own chair, and his reactions land after Zoo's lines as the punchlines.
Binding rules: `docs/PROJECT_INSTRUCTIONS.md`, `docs/ART_GUIDE.md`, CLAUDE.md "Channel 2". Built 2026-11-24.

Entry point: `src/show/index.ts` (not `src/Root.tsx`, not `src/episode/Root.tsx`). Compositions:

| Id | Size | What |
| --- | --- | --- |
| `ShowEpisode` | 1920x1080 | the weekly round-up (every scene of the storyboard) |
| `ShowShort` | 1080x1920 | a daily Short (the scenes in `storyboard.shorts[shortId]`, 45-60 s), burned-in captions |

## Commands (run from `projects/video-studio/`)

| What | Command |
| --- | --- |
| Voice (Zoo = im_nicola, binding) | `python3 scripts/voice/build.py content/zoora-security/<slug> --lang en --voice im_nicola` |
| Short | `npx remotion render src/show/index.ts ShowShort out/show/<slug>/en/short1.mp4 --props='{"channel":"zoora-security","slug":"<slug>","lang":"en","shortId":"short1"}'` |
| Episode | `npx remotion render src/show/index.ts ShowEpisode out/show/<slug>/en/episode.mp4 --props='{"channel":"zoora-security","slug":"<slug>","lang":"en"}'` |
| One frame | `npx remotion still src/show/index.ts ShowShort out/x.png --frame=300 --props=...` |
| Tests | `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/tests/run.ts` |
| Frames worth inspecting | `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/sampleFrames.ts <storyboard.json> landscape\|vertical` |
| Contact sheet | `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/contactSheet.ts --format vertical [--slug <slug> --channel zoora-security] [--out <dir>]` |
| Set probe (every camera, neutral cast) | `npx remotion still src/show/dev/probeIndex.ts ShowProbe out/p.png --props='{"format":"landscape","shot":"wide"}'` |

The defaults render the dev fixture `src/show/dev/fixtures/zoo-badger-demo` (channel `_dev`, fictional example
outlets, badged **DEV FIXTURE · not real news**). To voice it, the voice step needs the `<channel>/<slug>` folder
layout: copy `storyboard.json` to `<dir>/_dev/zoo-badger-demo/` and run `python3 scripts/voice/build.py
<dir>/_dev/zoo-badger-demo --lang en --voice im_nicola`; renders then use that timeline and its audio. Only `_dev` may fall back to the mock timeline (silent, badged
**SILENT PREVIEW**, never called lip-synced). A real channel render without `timeline.json` stops with the voice
command to run.

## Props

`{channel, slug, lang, shortId?, captions?, channelName?, timelineOverride?}`

- `channel`: `zoora-security` (or `_dev`). Other channels are refused: this format is for the security channel.
- `captions`: burned-in captions; default on for `ShowShort`, off for `ShowEpisode` (YouTube carries subtitles).
- `channelName`: the channel's name, "Zoodger News", on one line under the show logo (Montserrat 800, slate, 36 x logo
  scale). If omitted, zoora-security gets the channel's name; `null` hides it (the _dev default). It is a proper name
  and never translated.

## Storyboard contract (a news storyboard plus optional show fields)

A show storyboard is the episode `Storyboard` (`src/episode/types.ts`) that the voice step, the claim gate
(`scripts/news`), dubbing and the publish kit already read. The show adds only OPTIONAL fields (typed in `types.ts`):

| Field | Meaning |
| --- | --- |
| `scene.segment` | which segment renders the scene. Default from `type`: hook -> `coldOpen`, endscreen -> `outroEndScreen`, others -> `desk`. `chart` is refused (no price talk). |
| `scene.rekt` | `{usd, source, alt?: {usd, source}}`: the reported loss and the source id that reports it |
| `scene.diagram` | `{nodes: DiagramKind[]}`: the icon of each HowItWorked node |
| `scene.badgerBeats` | `[{reaction, after?, hold?}]`: Badger's reactions after Zoo's lines |
| `source.publisher`, `source.publishedAt` | outlet name and date for the Sources card (else the gate's host table / `accessed`) |
| `news.developing` | the claim gate's `DevelopingLabel`: draws the persistent **DEVELOPING** badge (with "as of") on every frame |
| `showUi` | localized show labels; English defaults in `ui.ts`; any other language must carry every label it shows |

All on-screen copy is in `onScreen` (so the claim gate checks it against the stored excerpts):

| Segment | Required | Optional | Screen |
| --- | --- | --- | --- |
| `coldOpen` | | `kicker` | wide two-shot, ON AIR lights; Zoo's dry one-liner; Badger's slow blink after it. In a Short the kicker slate sits above the ON AIR sign and the wall logo, all three clear of each other at rest and pushed in (`layout/checks.ts`) |
| `headline` | `title` | `developing`, `loss` (+ `rekt`), `lossAlt` (+ `rekt.alt`) | incident card + **Rekt Meter**: log dial $100K-$10B, the figure as reported, "reported by <outlet>"; a different second report is shown beside it, never averaged. With no reported loss (no `rekt`, most AI-security stories) the card is the title alone, with no meter and no "Rekt Meter" tag: never $0 or a guess |
| `howItWorked` | `nodes[]` (+ `diagram.nodes`) | `links[]`, `cues[]`, `title` | concept diagram (wallet, contract, bridge, mixer, key, site, message, approval, agent, plugin, phone, exchange, funds, attacker = an unknown address, never a person); nodes land on the words that name them; Zoo points at it (landscape) |
| `badgerRedFlag` | `flag` | `title` | Badger's close-up; he judges as the card lands |
| `zooOneFix` | `fix` | `detail`, `title` | one actionable tip; Zoo gestures to it |
| `scamOfTheWeek` | `title` | `how`, `tell`, `fix` | the week's scam pattern as a case file |
| `correction` | `correct`, `date` | `wrong`, `ref` | the pinned correction card: what we said (struck through) and what is correct |
| `sources` | | `title` | every cited outlet with its date and title (paged if long) |
| `outroEndScreen` | `explainer` | `title` | landscape: end-screen guide zones (explainer slot, latest slot, subscribe circle); Short: "Explainer: ... Linked below". The card is at its final layout from the cut (no slide-in across the header row). Must be the last scene; hold it 5-20 s (`minDurationSec`) for YouTube's end screen |
| `beat` | | | the punchline's reaction shot (see below) |
| `desk` | | `title`, `bullets[]`, `steps[]`, `quote`, `attribution` | plain desk talk; any news storyboard renders |

### Comic timing (Badger's beats)

- The show never inserts time: every scene is exactly its timeline window, so chapters, subtitles and multi-track
  dubs stay in sync with the publish kit and the voice step.
- **Punchlines** are authored as a silent `beat` scene: `{"segment": "beat", "narration": "", "minDurationSec": 1.2-1.5,
  "badgerBeats": [{"reaction": "judge"}]}`. The voice step makes it real, silent timeline time; the show hard-cuts to
  Badger's close-up and he reacts 6 frames after the cut.
- **In-scene reactions** (`badgerBeats` with `after`: `'end'`, a line index, or a cue word) start 8 frames after
  Zoo's line ends, in whatever shot holds Badger. `badger.reaction` maps the episode enum (worried -> earsBack,
  neutral -> slowBlink). `badger.present: false` switches Badger's reactions off for a scene.
- Reactions: `judge`, `lookUp` (3/4 head to Zoo), `earsBack`, `slowBlink`, `happy`, `shocked`. Restrained, adult,
  dry: one action, a hold, a release. Expression and head swaps land on a fully closed blink (ART_GUIDE CH5). Two
  beats closer than 40 frames keep the authored one.
- A default or `badger.reaction` beat that would be on screen for less than 20 frames (0.7 s) before a cut to a shot
  without Badger cannot be seen, so it is dropped. Scene tails are short (the voice step pads 350 ms): a reaction to a
  scene's last line belongs in a `beat` scene.

### Performance

- Zoo's mouth is the timeline's per-frame mouth track (the voice step's visemes; 1-frame lead, LP3), through the
  episode engine's scheduler (`src/episode/perf/zoo.ts`): seeded blinks, head accents on stressed words, 2-frame eye
  darts to graphics and to Badger, point gestures toward a right-hand graphic. No Zoo blink inside a Badger beat (MO17).
  His expression changes only on cuts.
- One performance plan per render (`perf/plan.ts`), in composition frames, so blinks and reactions run on through cuts.

## The set and cameras

`layout/stage.ts` (stage units = the characters' world units; Zoo and Badger always share one scale, so their
relative size is the approved size panel's) and `layout/shots.ts` (cameras; outline 3-6 px including push-ins):

- Landscape: `wide`, `zooR` (graphics left), `zooL` (graphics right; Zoo points at them), `badgerR`, `badgerC`
  (beats), `wideL` (outro), `none` (full-frame graphic).
- Vertical: `two`, `zoo`, `badger`, `none`. Graphics above the heads, captions over the desk, nothing but the desk in
  the Shorts UI (bottom 20%), faces left of the action buttons.
- Set dressing: silver chair for Zoo (light behind his dark clothes, CV4b), Badger's taller grey chair (the darker
  shape behind his white head, CV4a), slate desk with the branding kit's show logo (`src/branding/marks/Lockups.tsx`
  via `set/LogoPlate.tsx`), name plates (landscape), podcast mics, ON AIR sign (teal lamp), flat acoustic panels.
- Header row (segment tag + DEVELOPING badge) sits on the graphics side, one head width clear of Zoo's face (CV4c).
  `layout/checks.ts` encodes these rules; the tests run them over every shot and segment.

## What the renderer refuses (`validate.ts`; the claim gate remains the full fact check)

Fiction; unknown or unverified cited sources; a Rekt Meter figure that disagrees with its display text (5%) or has
no source; a second report from the same outlet; diagrams outside 2-5 nodes or with code, addresses, links or
numbered steps (also any other on-screen code or address); missing segment copy; the outro anywhere but last; a
silent beat shorter than 0.8 s; a dubbed storyboard missing a UI label it shows; a timeline that does not match the
storyboard, is mock outside `_dev`, or is not voiced with im_nicola.

## Proof renders (2026-11-24, dev fixture voiced with Kokoro im_nicola)

- `ShowShort` (short1): 51.3 s, H.264 High, yuv420p, BT.709 tv range, 1080x1920, 30 fps, AAC 48 kHz stereo,
  -14.3 LUFS integrated, -4.2 dBFS peak; rendered in 1 min 45 s. Frames checked from the encoded file.
- Contact sheets of every segment in both formats: `src/show/dev/contactSheet.ts`.

## Decisions and known gaps

- **Red flag in near-black, not red:** ART_GUIDE CV5 reserves red/green for price direction. One line in
  `graphics/glyphs.tsx` switches the flag to the chart red if the owner wants it.
- **"ON AIR"** is set dressing and stays English in dubs; everything else on screen is localized.
- **Contract additions** live in `src/show/types.ts` (the episode types belong to another workflow). The claim gate's
  R2 warning "news.developing is not drawn" does not apply to show renders: outside news mode the show draws it on
  every frame; in news mode it is a label on each developing story's own scenes (L1, studio/resolve.ts).
- **Badger's real dog sounds** (owner request): not wired yet. They need the owner's clips and a mouth-open control in
  the rig (`src/characters`, another workflow). The beat engine already places reactions where a clip would go.
- **Mid-scene reaction inserts** are deliberately not supported (a cut away from a graphic mid-sentence flickers);
  use a `beat` scene after the line.
- Landscape `none` shots (Scam of the Week, Sources) show no characters by design; vertical HowItWorked is full-frame.
- The diagram footnote says "Simplified concept"; the meter notes "each step = x10" (log scale).

## Weekly broadcast and crypto-news stories (2026-11-29)

The weekly broadcast is a `ShowEpisode` storyboard with the existing segments and no `shorts` key (`news.format: weekly-roundup`, `news.stories` for the claim gate; outside news mode the validator ignores both). A crypto-news story uses a `headline` scene without `loss` or `rekt` (no Rekt Meter, no tag) and `desk` scenes; there is no diagram icon for regulators, courts or companies yet. Outside news mode (no `news.categories`) `news.developing` still draws one badge on every frame: a developing story in a broadcast keeps "developing" in the title and every thumbnail. One test pins this (`tests/validate.test.ts`, the weekly broadcast), and outside news mode no set or layout code changed. In news mode (next section) stories are validated (`stories.scene`, `stories.overlap`) and DEVELOPING is per story (D18).

## News studios (wired 2026-11-29)

A storyboard with `news.categories` (an object, even `{}`) renders in the three news studios: the newsroom, the
virtual set and the security operations desk (`src/show/studios/`). Without it nothing changes: every scene stages on
the podcast set, the plan equals the pre-studio snapshots and the 173-frame pixel baseline is identical.

- **Staging** (`studio/resolve.ts`, `stageShow`): each scene's studio, backdrop, topic tag and DEVELOPING from its
  story's category and stage; forced hard cuts at studio changes and backdrop wipes. `Show.tsx` renders its spans.
- **Registry** (`studio/registry.ts` pure, `studio/layers.tsx` React): every studio's spec and layers. The plan and
  the scenes read cameras, boxes, slots and caption lanes only through it.
- **Plan** (`perf/plan.ts`): each scene gets `cam`, `staging`, `slots`, `cardEnterAt` and `heroHidden`. Gestures,
  glances, push-ins and Badger's visibility follow the camera's flags (`point`, `graphic`, `cast`, `full`, `push`).
  In news mode a headline has a card only with `rekt`. On held scenes (§4.3 step 9) the card enters at
  `cardEnterAt` (36 frames, 48 after a wipe), so the story picture shows first. `plan.issues` carries
  `staging.heroShort` (`studio/heroTime.ts`) when a story's picture never shows for 30 frames in a row.
- **Furniture** (`furniture/`): the topic tag, the one DEVELOPING and the headline lower third with its source are
  drawn once per frame by `FurnitureLayer` in `ShowBody`, outside every scene transition. In news mode `HeaderRow`
  draws only the segment tag, at the camera's slot.
- **Headline** (D9): in news mode no title card and no pill. Landscape with `rekt` shows the Rekt Meter alone; vertical
  with `rekt` keeps the full card; without `rekt` there is no card.
- **Captions** sit in each camera's caption lane (`ShowCaptions` `lanes`).
- Tests: `tests/studio-*.test.ts` and `tests/furniture.test.ts`, all in `tests/run.ts`; `dev/planSnapshot.ts --check`
  compares podcast plans with the T0 snapshots.
- The pipeline does not write `news.categories` yet, so generated storyboards still render on the podcast set.
- Repair round 1 (after the art, standards and engineering reviews of the demo):
  - The review badges (DEV FIXTURE, SILENT PREVIEW, MACHINE TRANSLATION) sit in one row under the safe area in news
    mode (`layout/boxes.ts` `REVIEW_NEWS`), so they never cover "as of" or a source line (`tests/studio-review.test.ts`).
  - The story picture stays up until a card has landed over it, then goes; the cold-open kicker never hides it. A
    studio change that would jump Zoo across the frame opens on the new studio's two-shot while the picture holds
    (`perf/plan.ts` `heroCoveredFrom`, `openingCam`). The plain wall is not held before a card.
  - One tag place per studio on the desk band (newsroom and virtual set bottom left, the kicker moved right; ops desk
    bottom right except Badger's close-up). A desk scene with only `onScreen.button` (the writer's cta) draws a
    button chip in news mode. Name plates drop when a furniture row would cover them (`StudioSpec.signBoxes`).
  - Staging: a Short's unlisted head or tail scene has no topic tag (only a beat borrows the lead story's); an
    all-full-frame story keeps the studio but takes its own backdrop; a correction is never part of a story (CORRECTION,
    never DEVELOPING); a `hack` story at stage `alleged` gets the plain wall. An arrest or charge after a hack is a
    separate `enforcement` incident (stage `alleged` until decided, so the plain wall), filed by the writer; the renderer sees only categories and stages.
  - The explainer's label follows the story: "How it worked" for incidents, "How it will work" for a launch that is
    not live, else "How it works" (showUi `howItWillWork`, `howItWorks`); segment names over 24 characters are refused
    in news mode (`segment.long`, the T5b probe measures every segment slot in en and es).
- Repair round 2 (`tests/studio-repair2.test.ts`):
  - No news card lands empty: its first node, bullet or row comes with it (`plan.ts` `firstItemWithCard`); a
    full-frame news card is there from the scene's first frame (`staticCard`). A card's source line rides in on the
    card's slide; a Rekt Meter under a lower third with the same source draws no second source line.
  - Short cards slide in from the right at their resting height (`cardEntrySide`), never through the header row. A
    render's first headline plate is up at frame 0.
  - A backdrop change inside one studio swaps the whole picture behind a slate bar that crosses the frame in
    `WIPE_BAR_FRAMES` (`studio/wipe.ts`); round 3 moved the swap to the scene's first frame (see below).
    `WIPE_FRAMES` stays the hold allowance.
  - The courthouse only for an `enforcement` story at `decided`; `regulation` and a settlement get the plain wall.
  - A desk card under the same title and sources as the desk scene before it keeps that scene's bullets
    (`carriedBullets`). A correction shows "Correct" within 30 frames of its card.
  - Validation: `neededLabels` covers every Short's staging; `button.long` (BUTTON_MAX_CHARS, probed in T5b).
- Repair round 3 (lead decisions L1-L5; `tests/studio-repair3.test.ts`):
  - L3: a picture change inside one studio shows the new scene's own picture and tag from its first frame; the bar
    crosses over it as the reveal (`stageBackdrop`, `tagKeyAt`); since C4 the change lands on a camera cut instead
    wherever the camera would hold (`pictureCut`), and the bar crosses only a held shot. News mode only.
  - L2: a Short keeps the lead story's studio, but each scene shows the picture the backdrop rule gives it
    (`resolveBackdrop`: the tip its own, the sign-off the plain wall, a beat the picture before it); a picture change
    behind the camera the scene before ended on lands on a cut to the other hosts camera (C5, `studio/opening.ts`).
  - L1: DEVELOPING is a label on a story: only a developing story's own scenes (and its beats and middles) carry it;
    the cold open, rundown, room explanation, sources and sign-off do not, unless listed in that story. The rundown
    card marks each developing story's line (`rundownMarks`, showUi `developingMark`; `rundown.lines` warns when the
    rundown's lines do not match `news.stories`). The cold open never shows DEVELOPING without its tag.
  - L4: one landscape tag-row home per studio, on every studio camera, captions on or off (newsroom and virtual set
    `{96, 784}` left, ops desk `{1824, 784}` right); the lower thirds hang from it (`edge: 'top'`, `align`), and the
    cards that reached it end above it or 12 px short of it. Full-frame cards keep their top-right row.
  - Pure rules (formerly only in .tsx): `sourceLinePlan`/`sourceLineUp`, `meterSourceShown`, `deskSignsShown`,
    `stageBackdrop`.
  - `headline.overflow` (error): a headline that cannot fit two plate lines at the floor in the narrowest lower third
    (`furniture/headlineFit.ts`, glyph widths measured by the T5b probe into `furniture/plateGlyphs.ts`).
  - The correction's "We said" and "Correct" come in on one frame; one source chip in every studio
    (`sourceChipFrame`); the virtual set draws the channel mark at the right end of its lower band (L5, a desk sign).
- Dev tools: the demo fixture `dev/fixtures/news-studios-demo/` (made-up stories, `_dev` channel);
  `dev/newsChecks.ts` (T9 DOM check of every news rule on rendered frames, plan warnings, review-badge overlap, a
  card's source line only with its card's content; writes to `<tmpdir>/news-checks/<slug>` unless `--out`;
  `--selftest` proves each rule with a planted defect); `dev/furnitureProbe.ts` (T5b widths); `ShowStudioProbe`
  stills (`dev/Probe.tsx`); `dev/contactSheet.ts --by-studio` and `--probes`.

## Round C2: the Shorts cameras (vertical, news studios only)

- One vertical grid for the three news studios (`studio/vertical.ts`): the header strip (tag + DEVELOPING) at y 204,
  the headline plate under it (y 300-494), the desk top at y ~1296 (desk front from y 1346, 70% of the height),
  the caption lane under the desk band (from y 1362 in the newsroom, 1397 at the ops desk and the virtual set, to 1536).
  Round D changed the newsroom's numbers and the header row (see "Round D" below).
- Cameras per studio: `short` (both hosts, S 1.47 since C2 repair 2, picture top right), `shortZoo` (Zoo's single, S 1.55: every
  headline without a card, its plate on top and the picture beside him), `board` (no hosts: every card scene and the
  full-frame intent; one full card {54, 300, 972, 820} with its source at y 1132), and the newsroom's `shortBadger`.
- A Short's card that cuts to the board from a hosts camera holds the story picture large first (plan.ts holdKept);
  a board card that is not held is there at once, as on a full frame. Every changed value is in each studio's
  SLOT_CHANGES.

## Round C3: pacing, the hosted Scam of the Week, entrances that never clip

- Scam of the Week (news, landscape) is a hosted beat: staged in the scam category's studio (the ops desk) on Zoo's
  single (`HOSTED_SCAM_INTENT`), its card beside him with the segment name as its header strip, the scam's name and
  three rows (how it works, the tell, the fix), each with a flat glyph, rising in on its cue word (`onScreen.cues`).
  A studio change onto it opens on the studio's establishing camera. A Short keeps C2's full card; podcast mode its
  full-frame slide.
- Pacing (`studio/pacing.ts`): sentences come from the timeline words; a landscape news scene that holds one camera
  over 8 s with nothing changing gets cutaways at sentence boundaries (Badger's close-up when one of his reactions
  falls there, at least 2 s; else the other hosts camera), never inside a sentence that names the card, never at a
  card or plate entrance. The runs live on the plan (`ScenePlan.runs`); the stage, the card layer, the segment tag
  and the furniture follow them, and a headline keeps its plate through every run. `pacing.hold` (plan issue, T9)
  warns when a run still holds over 8.5 s; `beat.short` (validation) when a Badger beat scene is under 2 s.
- No wipe bar after a camera cut: the cut changes the picture (`wipeBarShown`).
- News entrances never clip a glyph (`graphics/reveal.ts`): cards glide 28 px from inside the frame, lines, nodes and
  rows rise 14 px whole, the headline plate and its source rise together. Podcast mode keeps its slides and wipes.
- Desk bullet cards (news, landscape) are sized to their lines and stand on the desk line (`deskCardRows`).
- The virtual set's towers start 28 px inside the frame edge (none cut) and every cluster holds at least 3 towers.
- T9 (`dev/newsChecks.ts`) also checks L1 (DEVELOPING only on a developing story's scenes, from the storyboard), L2
  (a Short's picture is the backdrop rule's) and L3 (no outgoing picture, tag or source over a new scene); the
  self-test plants each.

## Round C4: picture changes on a cut, cards that come in clean

- A picture change inside one studio (landscape) opens the new scene on the studio's other hosts camera and cuts back
  at a sentence end (`pictureCut`, `studio/pacing.ts`); no bar crosses a held shot.
- The story picture goes on the card's first frame (`heroCoveredFrom`), so nothing peeks out around a sliding card.
- Desk cards are sized for the last card of their carry chain from their first frame (`deskCardRows`).
- Shorts: the cards named after a host (red flag, One Fix) go over the hosts' camera (`V_HOST_CARD`); cutaways and
  returns land on sentence or clause boundaries and last at least 2 s (`V_MIN_SHOT`); the tip's picture holds
  `TIP_HERO_HOLD` frames before its card.

## Round C5 (`tests/studio-c5.test.ts`)

- News entrances are drawn from their entrance frame itself (`enterShown`) and glide over the whole ENTER_FRAMES
  (`newsGlide`, quad-out), so the frame the picture goes always shows the card, and the card visibly slides.
  Podcast mode keeps `enter` (nothing at p = 0) and its pixels.
- Shorts: an unlisted beat takes the episode's whole staging for it (picture, tag, category, DEVELOPING); an outro
  end screen listed in a story is never that story's scene; a picture change behind the camera the scene before
  ended on opens on the other hosts camera (`studio/opening.ts`).
- L5: the newsroom (bottom right) and the ops desk (bottom left) draw a channel chip in the landscape bottom strap
  (`spec.channelBug`, `CHANNEL_BUG`, `furniture/ChannelBug.tsx`) wherever no card, source line, furniture row, chip
  or caption lane covers it (`markShown`).
- A landscape headline keeps the narrowest lower-third slot of its camera runs (`scenePlate`): no re-wrap on a cut.
- `stories.fullFrame` (warning): a full-frame scene listed in a story would move the story's tag corner (L4).
- The sign-off chip is sized to its text.

## Round D: the coloured newsroom (owner decision 2026-11-29)

The owner, after the round C demo: "So the background is very bland." Then: "I want color, I want a newscaster room like
how News stations have. I want a desk with a broadcasting background. I want badger sitting right next to me. And we
need to launch a pilot episode." The decision is recorded in `docs/PROJECT_INSTRUCTIONS.md` (it overrides the plain
grey background and the "teal used sparingly" line for the news studios only) and in `docs/ART_GUIDE.md` CV2b and CV2c.

Three code designs were drawn in the set lab (`dev/setlab`) and judged by three judges; design A, the "classic anchor
desk", won 3 of 3. The newsroom (`studios/newsroom`) is now that design, with the judges' fixes:

- **The room** (`set.tsx`, `skyline.ts`, `tokens.ts` D, colours from `graphics/newsPalette.ts`): a navy room; a video
  wall with an invented city at dusk in flat bands (indigo, violet, a thin lilac band, a peach glow behind the heads);
  a far row and a near row of generic blocks with amber windows, falling to a "valley" behind the pair so no outlined
  edge stands near a face; a lighting truss with amber lamp lenses; the ON AIR sign centred above the pair (two-shots
  only). Quiet motion: each lit window that switches does so every 3 to 5 s at its own phase (so a change happens
  somewhere in the frame about every second), timed on the episode's own frame and fps, so nothing jumps at a cut.
- **The story screens**: two framed screens on rods, one each side of the pair (landscape), one per Short camera. They
  show the story picture (`backdrops/Backdrop.tsx`: an ice sky, a lilac ground, the hero). Round D repair: in the
  two-shot the right screen shows the channel ident (a navy slate with the emblem, `spec.ts` IDENT_SCREEN), so the wide
  shot never shows one picture twice; while a single's card is up, the screen behind it shows the same slate
  (`spec.ts` cardScreens). The truss lamps are drawn after the screens, so a rod never crosses a lamp. The old grey far layer
  is gone; the skyline is the far layer now. A picture change on a held shot sweeps each screen (`wipe.ts`).
- **The seats and the desk**: Zoo's chair (cobalt shell, ice cushion behind his dark jacket) and Badger's taller seat
  (cobalt shell, plum cushion behind his white head) side by side at one curved desk (indigo top, amber lip, a backlit
  strip, a cobalt front; in a Short the desk front under the caption lane carries a second strip, an invented emblem
  and a plum kick band, so the lower quarter of the phone frame is desk, not empty wall). Badger's ground point is
  (345, -340) in both formats (was 1225 in landscape). No desk signs. Round D repair: the landscape desk front has a
  recessed inset in each panel, the emblem on the centre panel, a plum kick band, and seams that meet the strip; the
  channel name is the desk plate (`studio.ts` DESK_PLATE: emblem and name, bottom right, above the review badge) on
  every desk camera, and the bottom-strap chip only on a full-frame card (one name a frame). In a Short it is the desk
  mark; the desk top's shine ends higher there, so 4 px of indigo stand between it and the mark's cap line.
- **Cameras** (`studio.ts` SHOTS, `spec.ts`; every change in SLOT_CHANGES): landscape `two` (S 1.0, the pair centred),
  `zoo` (Zoo on the right, the dog just out of frame, cards and a story screen on his left; zooR, and lent for zooL:
  the point camera is gone, since the dog sits where Zoo would point), `badger` (Badger on the left, Zoo just out of
  frame, the card on his right). Vertical `short` (S 1.45, both hosts), `shortZoo` (S 1.43, Zoo on the right, his One
  Fix card on his left, `V_ZOO_HOST_CARD`), `shortBadger` (S 1.5), `board`. A single never shows a sliver of the other
  host (`checks.ts` seat rule). ZOO_SINGLE_SIDE.newsroom is right now, so the newsroom-to-virtual-set cut is the one
  that flips Zoo's side (staging.sideFlip).
- **The vertical frame**: every Short camera ends the desk top by y 1381 (`V_DESK_LINE`, was 1346) with the caption
  lane 16 px under it (`{130, 1397, 820, 139}`, the same lane as the ops desk and the virtual set). In every news
  studio the category tag and DEVELOPING now sit side by side in one header row (`V_TAG_ROW` maxW 972; no
  `developingRight` slot), round C's open L4 finding.
- **Furniture**: the newsroom uses the off-white "onDark" kit; the tag row and lower thirds sit on the cobalt desk front,
  never on the light strip (contrast floors in `tests/studio-d.test.ts`).
- **Desk cards on the Zoo single**: the card box ends on the desk top (578 px tall, from y 138). A sized desk card
  stands on the desk line and is sized to its lines (round D repair: the round D build stretched a one-line card to
  575 px to cover the screen behind it; now that screen shows the standby slate instead). When its rows do not fit at
  `DESK_ROW_H`, they share the card's height (`perf/plan.ts` deskCardLayout) instead of running out onto the desk;
  under `DESK_ROW_FLOOR` (54 px, 7 rows or more) validation warns `desk.rows`, since a wrapping bullet would fail at
  render time. In a Short, a news desk card's bullets keep a 104 px pitch right under the title.

Round C's open items fixed in round D:

- **Card holds**: a host with the card up never holds one shot longer than `HOLD_MAX` (8 s), even while bullets keep
  arriving, counting a shot that runs on over a scene cut (`studio/pacing.ts` capCardRuns, `carry`); where no sentence
  boundary allows a cutaway, `pacing.cardHold` warns.
- **No card pop after a cut**: a landscape card that would enter under `CUT_GAP` frames after a cut onto a new camera is
  there on the cut frame instead (it glides in from frame 0; `perf/plan.ts`). Round D repair: a scene that opens on the
  same camera while the scene before still had its card up (a card swap, the demo's s18 to s19) counts as a cut too
  (`endsOnCard`). `cardHoldIssues` counts a shot carried over a scene cut, so a carried hold warns too.
- **The channel chip** stays up until a card actually starts to enter (`furniture/rules.ts` cardBlocksChipAt).
- **The plate-width test** pins literal widths per demo headline and plants a case (`tests/studio-c5.test.ts`).

**The ops desk and the virtual set are not restyled.** They keep their round C look: grey sets, the ops desk's Badger at
x 440 and the virtual set's Badger in his booth. Round D repair: default staging lands only in a restyled studio
(`studio/types.ts` RESTYLED_STUDIOS, today the newsroom alone): every category's story, every segment and the explainer
format play in the newsroom. The ops desk and the virtual set are reached only by an explicit `news.staging` override,
which raises the warning `staging.notRestyled`. One known exception: the landscape end screen (`outroEndScreen`) still
goes to the virtual set (R5, `OUTRO_STUDIO`), since the newsroom has no end-screen camera yet; it raises
`staging.notRestyled` too. Their own rules still hold there, so the tests that prove them stage with round C's routing
(`tests/helpers.ts` roundC); `tests/studio-d.test.ts` runs the seating check over every studio default staging can
reach.
