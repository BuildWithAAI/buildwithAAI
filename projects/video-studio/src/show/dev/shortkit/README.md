# Shortkit (dev tool)

Turns clips made by an outside video service into our finished vertical Short.

You give it: our script (`script.json`), one picture-only clip per camera shot (`sh1.mp4`, `sh2.mp4` ...) and one
narration file per shot (`sh1.wav` ...). You get one 1080x1920, 30 fps mp4: the clips cut together, OUR exact
graphics drawn on top with the engine's own components, word-timed captions, a sources card at the end, and the
project's music bed and effects mixed under the narration to the loudness target, checked by the Episode's audio gate.

Built 2026-11-29/30. No engine code was changed: everything is new files in this folder.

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
   project. So the words are **spread over the measured speech** of each file, by estimated syllables, never into a
   pause; a written figure ("$4.2M") takes the time of the spoken words it stands for ("four point two million
   dollars"). Pages come from the episode's pager, drawn by the show's `ShowCaptions` in the news Short lane.
   Measured on Kokoro stand-in audio against Kokoro's true word times: start error median 137 ms, 90% under 345 ms,
   worst 805 ms (75 words). Expect the same order of error on another voice; look at the result.
4. **Graphics** (`Short.tsx`, `layout.ts`): the engine's `TagRow` (topic tag, DEVELOPING with its as-of line) at
   y 204, `LowerThird` (headline plate and source line; glides in when the headline changes) at y 300-506, an optional
   detail tier (`onScreen.detail`: the source tier's colours, up to two lines, gliding in with the plate) right under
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
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test "src/show/dev/shortkit/tests/*.test.ts"   # 10 tests
```

End-to-end test (2026-11-30): four stand-in shots about a made-up "Example Exchange", clips made with ffmpeg from the
start still, narration from the voice step (Kokoro im_nicola). Result in `launch/short-hf/assembler-test.mp4`.

## Known limits

- Captions are spread, not aligned (above). A voice that speeds up or pauses mid-sentence will drift by a few tenths.
- The faces band is a fixed fraction of the frame (default 35-52%). A real clip framed tighter, with the face lower,
  needs `--faces` and a look at the frames.
- The narration files are each brought to -14 LUFS; a service file with music or room noise in it would be raised too.
- Captions are English only (the script has no language field).
