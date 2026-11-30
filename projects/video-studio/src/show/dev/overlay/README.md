# Show overlay (dev tool)

Puts our show's own on-screen graphics on top of a video clip that was made somewhere else.

You give it one or two background clips (16:9, for example two 15-second clips of the hosts at the desk with no text),
an episode slug and a time range. You get a 1920x1080 mp4: the clips play full frame, the show's graphics for that
time range sit on top at exactly the frames the real episode shows them, and the sound is the episode's own narration
for that range (Kokoro im_nicola, from the voice step).

Built 2026-11-29. No engine code was changed: it is a wrapper that mounts the engine's own components.

## Command (run from `projects/video-studio/`)

```
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/overlay/render.ts \
  --slug 2026-11-29-weekly --from 0 --to 30 \
  --bg /path/clip1.mp4@0 --bg /path/clip2.mp4@15.1 \
  --out /path/overlay.mp4 --concurrency 1
```

| Option | Meaning |
| --- | --- |
| `--slug` | the episode (its storyboard in `content/zoora-security/<slug>/`, its voice in `public/generated/...`) |
| `--from`, `--to` | the time range in seconds of the episode. The output is that long. |
| `--bg <file>@<sec>` | a clip, and the episode second its first frame plays at. One or two. Without `@`, the first clip starts at `--from` and the second right after the first one ends. A clip shorter than its slot freezes on its last frame. A clip that is not 16:9 is cropped to fill (a warning says so). |
| `--out` | the mp4 to write |
| `--captions` | also burn in captions (off by default, as in the episode) |
| `--concurrency` | 1 or 2 (the machine is shared) |
| `--channel`, `--lang` | default `zoora-security`, `en` |

It makes a small temporary folder next to `--out` (the clips, this slug's timeline and narration, the bundle) and
deletes it at the end. It uses no network and no webpack cache (node_modules is shared with the main checkout).

## What it draws

The same staging and the same performance plan as the episode render (`stageShow` + `planShow`, same seed), then:

- `furniture/Layer.tsx` FurnitureLayer: headline lower third with its source line, topic tag, DEVELOPING label.
- `studios/newsroom/set.tsx` DeskPlate: the "Zoodger News" name plate. In the newsroom the channel name is part of
  the drawn desk on every desk camera, at a fixed spot (x 1476, y 790, 348 x 72 px). The outside clip replaces our
  desk, so the tool draws the plate itself, under the same rule.
- `furniture/ChannelBug.tsx`: the channel chip on full-frame cameras, with the same show/hide rule as the scenes.
- `captions/ShowCaptions.tsx` with `--captions`, and the review badges (none on a reviewed, voiced, real episode).

It does NOT draw what a scene draws inside its own picture: the cards (the rundown list, the Rekt Meter, diagrams),
the cold-open kicker line, the story screens and the ON AIR sign. Those belong to the scene drawing in the engine and
are not separable without an engine change.

## Known limits

- The plate positions are the pilot's camera positions. An outside clip framed very differently (a tight close-up
  with faces low in the frame) could put a face under the lower third: look at the frames.
- In-set channel names of the other studios (virtual set, ops desk, podcast set) are not drawn yet; only the
  newsroom's desk plate is.
- A transition between two scenes shows the outgoing scene's chip only up to the cut (the pilot hides it under the
  incoming picture).

## Test (2026-11-29)

Stand-in: a 30 s still clip of `start-wide.png`, range 0-30 s of `2026-11-29-weekly`. The lower third appears on frame
458 and stays to the end, in both the overlay and the pilot render (counted frame by frame). The sound matches
`narration.wav` 0-30 s with no offset. A second run, 14-20 s with two clips, checked the start offset, the clip switch
at 15.1 s and the hold on a short clip.
