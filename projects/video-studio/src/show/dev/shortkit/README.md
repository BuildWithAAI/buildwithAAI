# Shortkit (dev tool)

Turns clips made by an outside video service into our finished vertical Short.

You give it: our script (`script.json`), one picture-only clip per camera shot (`sh1.mp4`, `sh2.mp4` ...) and one
narration file per shot (`sh1.wav` ...). You get one 1080x1920, 30 fps mp4: the clips cut together, OUR exact
graphics drawn on top with the engine's own components, word-timed captions, a sources card at the end, and the
project's music bed and effects mixed under the narration to the loudness target, checked by the Episode's audio gate.

Built 2026-11-29/30. No engine code was changed: everything is new files in this folder. Caption timing was
re-made on 2026-12-03 (section 3: anchored at the voice's pauses).

## Command (run from `projects/video-studio/`)

```
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/shortkit/makeShort.ts \
  --script <script.json> --clips <dir with sh1.mp4 ...> --narration <dir with sh1.wav ...> \
  --out <short.mp4> --sheet <sheet.png> --concurrency 2 \
  --python <path to .venv-audio/bin/python>
```

| Option | Meaning |
| --- | --- |
| `--script` | the writer's script.json (shape below) |
| `--clips` | folder with `<shot id>.mp4` for every shot (9:16; another shape is cropped to fill, with a warning) |
| `--narration` | folder with `<shot id>.wav` (or .flac/.mp3/.m4a) for every shot |
| `--out` | the mp4 to write; reports are written next to it (below) |
| `--music on\|off` | the bed and effects (default on). Off: narration only, and the audio gate cannot run |
| `--mood neutral\|tension\|light` | which show bed (its underscore version); default neutral |
| `--concurrency 1\|2` | Remotion tabs (the machine is shared: 2 at most) |
| `--sheet <png>` | also write a contact sheet, one frame per second |
| `--badge <text>` | a review badge on every frame (the test uses "STAND-IN · not real news"); none on a real Short |
| `--faces 0.35,0.52` | the band of the frame height where the faces are; the layout refuses to draw there |
| `--channel-name` | the channel mark's text (default "Zoodger News") |
| `--python` | a Python with the audio engine's packages (`.venv-audio`); default `<project>/.venv-audio/bin/python` or `$SHORTKIT_PYTHON` |
| `--keep`, `--work <dir>` | keep the temporary folder / put it somewhere else (default: next to `--out`) |

Exit 0: delivered and the audio gate passed. 1: delivered, but the master or the gate failed (read the reports).
2: bad input (script errors, a missing file) or a step failed. Nothing is uploaded or posted, and no network is used.

Files written next to `<out>.mp4`: `<out>.shortkit.json` (shot times, notes), `<out>.audio-plan.json` (the sound
plan), `<out>.master.json` (loudness before and after the master), `<out>.audio.json` (the gate's checks).

## script.json

```
{ "title": "...", "totalEstSeconds": 0,
  "shots": [ { "id": "sh1", "framing": "two-shot" | "host", "text": "written form, as on captions",
               "spoken": "spoken form: numbers and symbols written out", "words": 0, "estSeconds": 0.0,
               "onScreen": { "tag": "INCIDENT", "developing": false, "asOf": null, "headline": "...", "source": "Source: ...",
                             "detail": "optional: e.g. Outlet adds: <its caveat>" },
               "facts": ["FACTS.md ids"] } ],
  "sources": [ { "id": "...", "label": "...", "publishedAt": "..." } ] }
```

Refused (`script.ts`): neighbouring shots with the same framing, text that does not end a sentence, digits or symbols
left in `spoken`, a DEVELOPING shot without `asOf`, a headline that cannot fit the plate in two lines, a source line
that is not "Source: ..." or names an outlet missing from `sources[]` (the last card must list every outlet shown),
an `onScreen.detail` that cannot fit two lines at the 24 px floor.
Warned: estSeconds outside 4-9 s. This tool does NOT check facts: the script must pass the news gate before it gets here.

## What it does

1. **Narration** (`prep_narration.py`): each file to mono 48 kHz, a 20 Hz high-pass, then -14 LUFS through the
   master step's own gain search and true-peak limiter (-1.5 dBTP), so every shot sits at the voice step's level.
   It measures where each file is voiced (the audio engine's voice-activity rule).
2. **Timeline**: each shot lasts its narration file + 0.25 s, hard cuts. The clip plays from its first frame and is
   trimmed to the shot; a shorter clip holds its last frame. Then a 2.5 s sources card over the last picture, held.
3. **Captions** (`words.ts`): the project's aligner (`scripts/voice/voicelib/align.py`) only maps Kokoro's own
   phoneme stream back to words; it cannot time a voice made elsewhere, and there is no acoustic aligner in the
   project. So the words are **spread over the measured speech** of each file, **anchored at its pauses**:
   - the speech runs of step 1 are separated by the voice's pauses of 0.15 s or more;
   - the spoken words are dealt to the runs in order (`tokensPerRun`). A voice pauses at a full stop or a comma far
     more often than inside a clause, so a pause goes to a full stop first, then to a comma, and to a word boundary
     inside a clause only when the run lengths rule the others out (and then not, if it can be helped, after "the").
     The period of letters written with periods ("U.S.", "e.g.") and of the abbreviations listed in `words.ts`
     (titles, company forms and "vs.": "Mr.", "Inc.", spelled exactly so) is not a full stop; any other
     abbreviation with a period ("Jan.", "No.", "Ph.D.") still is;
   - inside a run each word takes a share of the run by its letters (`paceWeight`: more for the last word of a
     clause, for a written digit and for an abbreviation read letter by letter), so no word sits in a pause;
   - a written figure ("$4.2M") takes the time of the spoken words it stands for ("four point two million dollars").

   Pages come from the episode's pager, drawn by the show's `ShowCaptions` in the news Short lane. A page due less
   than one frame into its shot comes up on the shot's first frame (`pagesInShot`): without that, such a cut shows
   one frame with no caption. No page outlives its shot.

   The report (`<out>.shortkit.json`, `captions.pauses`) counts the pauses placed after a full stop (or "?", "!",
   "…") and after a comma (or ":", ";", a dash), and lists the ones placed inside a clause with the words around
   them. Those are also printed as a note, because they rest on run lengths alone: look at the captions there
   first. (`pauseCuts` in `words.ts` returns every pause between two runs that each hold a word; a pause next to a
   run left without a word is neither listed nor counted.)

   Measured 2026-12-03. Nobody has listened: every number comes from files. The measuring scripts and the voice
   timelines they read are kept outside the repository, so these numbers cannot be re-run from it.

   | What | Before (words shared the whole file by syllables) | Now |
   | --- | --- | --- |
   | Local voice (Kokoro im_nicola), lines the rule was NOT tuned on (949 words in 56 lines), against the voice step's true word times: error of each word's start | median 137 ms, 90% under 503 ms, worst 1580 ms | median 55 ms, 90% under 147 ms, worst 390 ms |
   | The same lines: error of each caption page's start | median 122 ms, 90% under 545 ms, worst 1580 ms; 117 of 326 pages more than 0.2 s off | median 40 ms, 90% under 130 ms, worst 319 ms; 11 of 324 pages more than 0.2 s off |
   | The same lines: pauses given to the right word boundary | not applicable | 97 of 97 |
   | The same lines: error of the start of the word right after a pause (97 pauses) | median 172 ms, 90% under 698 ms, worst 1160 ms | median 25 ms, 90% under 90 ms, worst 140 ms |
   | Local voice, the 34 lines the rule's numbers were chosen on (653 words): error of each word's start | median 147 ms, 90% under 524 ms, worst 1076 ms | median 60 ms, 90% under 169 ms, worst 372 ms |
   | Outside voice (two Shorts, 15 lines, 26 pauses): pauses that agree with a hand check made on the rule's own principle, and with the hiss of an "s" before the pause. Agreement, not accuracy | not applicable | 26 of 26 |

   How to read it:
   - The lines not tuned on are five older scripts of this project (103 lines). 47 of them hold a written figure or
     symbol ("$1.17", "413"). The tool times a figure by its spoken form, which a voice-step timeline does not
     carry, so those lines are left out of the rows above. With them, each figure weighed by its digits: median 57 ms, 90%
     under 181 ms, worst 912 ms over 1836 words, and 203 of 206 pauses on the right boundary.
   - The local voice pauses almost only at full stops (189 of those 206 pauses), so its rows mostly measure the
     spread inside a phrase. Of its other pauses, 12 of 13 after a comma and 2 of 4 inside a clause went to the
     right boundary. What the rule does at a comma and inside a clause is fixed by the unit tests; how often that
     is right on an outside voice cannot be measured here.
   - An outside voice has no true word times, so no row above measures it. Its 26 pauses were checked two ways. By
     hand: 24 sit at the full stop or comma the run lengths point to, which is the rule's own principle, so that row
     shows agreement and not accuracy. By sound: a word that ends on an "s" sound ends in a hiss, and the speech
     before a pause ends in one (5-11 kHz at least 10 dB over 0.2-3 kHz) at exactly the 9 pauses the rule put after
     such a word ("reports", "dollars,", "coins?", "fix:") and at none of the other 17 (1.4 dB over at most). Of
     the 2 pauses placed inside a clause, that confirms one (placed after "reports": a strong hiss). For the other
     (placed right before "reports": no hiss) it shows only that the pause does not come after "reports"; that it
     comes right before that word, and not a word earlier or after a later word, rests on the run lengths alone.
     The check cannot tell two neighbouring words that end alike.
   - A caption is not exact even at a pause: it is set to the measured start of the sound. On the local voice's
     lines not tuned on, where every pause went to the right boundary, that was 25 ms from the word's true start
     at the median and 140 ms at worst (97 pauses). On the 34 tuning lines 45 of 46 pauses went to the right
     boundary; the other fell inside a word ("U.S." said with a gap), which has no right boundary, and that
     word's caption came up 310 ms late. Inside a phrase it is an estimate. With the pauses hidden, the word
     lengths alone missed the outside voice's 26 pause boundaries by a median of 98 ms (90% under 312 ms, worst
     329 ms; by syllables 116, 341 and 444 ms); the pace weights were chosen on those same 26 pauses, so that
     figure flatters them. Look at the result.
4. **Graphics** (`Short.tsx`, `layout.ts`): the engine's `TagRow` (topic tag, DEVELOPING with its as-of line) at
   y 204, `LowerThird` (headline plate and source line, on the first frame of every shot) at y 300-506, an optional
   detail tier (`onScreen.detail`: the source tier's colours, up to two lines, shown with the plate) right under
   the source tier, worst case y 506-596, all above the faces; `ChannelBug` (the channel mark) at y 1337-1381, right edge x 950; captions at y 1397-1536 (inside the
   Shorts safe area, left of the buttons column); the sources card (`PanelCard`) sized to its rows. `layoutIssues`
   checks every box against the safe area, the faces band and the buttons column before anything renders.
5. **Sound** (`audioPlan.ts`): one show bed (underscore) under the whole Short, faded in over the first sentence and
   out over the last 12 frames, ducked 2/12/4 dB by the measured speech; hard cuts stay dry; one soft pop when the
   sources card lands. The plan is in the Episode's plan format: the render plays it with `EpisodeAudio`, and
   `src/episode/tools/audio_check.py` measures the result against it (null test, voice on top, duck coverage,
   loudness -14 LUFS +-0.5, true peak <= -1 dBTP, platform re-encodes). The master is `src/audio/tools/master_mix.py`.

## Tests

```
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test "src/show/dev/shortkit/tests/*.test.ts"   # 22 tests
```

End-to-end test (2026-11-30): four stand-in shots about a made-up "Example Exchange", clips made with ffmpeg from the
start still, narration from the voice step (Kokoro im_nicola). Result in `launch/short-hf/assembler-test.mp4`.

## Known limits

- Captions are spread, not aligned (above): within about a tenth of a second where the voice starts again after a
  pause (when the pause went to the right word), an estimate inside a phrase. A long phrase spoken at an uneven pace
  drifts the most (a few tenths of a second at worst on the local voice; not measurable on another voice).
- A pause is given to a word boundary by rule; the report counts the choices and lists the ones inside a clause. What
  the rule cannot see: a breath or a noise the voice-activity rule takes for speech gets a word; a pause inside a word
  (a voice that says "U.S." with a gap) has no boundary; a pause inside a clause, in a line with a comma close by, may
  be given to the comma.
- Letters written with periods ("U.S.", "e.g.") and the abbreviations listed in `words.ts` ("Mr.", "Inc.", "vs.",
  spelled exactly so) are never taken as the end of a sentence. When a sentence does end on one, its pause is charged
  like a pause inside a clause and may go to a full stop or a comma close by: write "US" in `spoken`, or end the
  sentence on another word. Any other abbreviation with a period ("Jan.", "No.", "Ph.D.") still counts as a full stop
  and can draw a pause to itself: write it out in `spoken` ("January", "number").
- An abbreviation read letter by letter is guessed from its spelling (two capitals, no vowel, or three consonants in a
  row: "US", "NFT", "USDC"). One the guess misses ("SEC", "CEO", "FBI") is timed as one short word: write it as
  separate letters in `spoken` ("S E C").
- The faces band is a fixed fraction of the frame (default 35-52%). A real clip framed tighter, with the face lower,
  needs `--faces` and a look at the frames.
- The narration files are each brought to -14 LUFS; a service file with music or room noise in it would be raised too.
- Captions are English only (the script has no language field).
