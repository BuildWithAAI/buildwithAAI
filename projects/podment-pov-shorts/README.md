# Podment POV Shorts

An offline, two-source editor for stream breaks and post-stream clips. No publishing, wallet, cloud services, or hidden capture. The source files stay on your computer.

1. Capture a short intro or reaction with the Ray-Ban capture control, then import it using the [Meta AI app](https://www.meta.com/ai-glasses/camera-capture-photo-video/). Keep the recording indicator visible and get permission where required.
2. Record the Clash Royale play using [iPhone Screen Recording](https://support.apple.com/en-us/102653) outside the live session, or take a clip from a recording you own. First check video and audio playback. Do not start iOS screen recording while a mobile screen broadcast is active; use your stream recorder/replay instead. Mark the time of one decision and one clutch while live. Never capture account notifications, messages, or bystanders without permission.
3. Save or copy both files to your computer. Install Python 3.8+ and FFmpeg 7.1+ with ffprobe and libx264.
4. From this folder run:

```sh
python3 cut.py --pov "rayban.mp4" --gameplay "arena.mov" --game-start 38 --game-length 16 --output "tombstone-draft.mp4"
```

Windows: replace python3 with py -3. Start and length are seconds. The POV defaults to the first two seconds. Both shots are fit, not cropped, into 1080×1920 at 30fps. Audio is preserved from each input, or filled with silence where a file lacks audio. MP4 uses H.264/AAC. Sidecar SRT is a user-provided hook, **not** a transcript and **not** burned into the picture; import it in your editor or add the hook as in-app text. Default outputs never overwrite an existing draft. Review in portrait, check the cut, tower/deck/elixir visibility, audio and captions, then upload manually to PodmentYT.

## Between lives

Before live: record one two-second POV hook. During live: mark a decision (e.g. Tombstone now or wait?) and a separate comeback. After live: export each as a different Short from the replay or local recording. Start the gameplay cut right before the move, show the result, and explain the play in one sentence by voice if you have it. Link to a public replay when useful. For discovery, compare Stayed to watch and average percentage viewed at the same age. YouTube Studio's Vertical live feed breakdown after 24 hours measures live feed discovery separately.

This is a desktop CLI, not an iPhone app. Built-in recording and manual transfer are the first-mile path; no direct glasses SDK or simultaneous iOS capture has been verified. Keep your own clips out of GitHub. A future native companion can import with the Photos picker first, then verify your exact Ray-Ban model against [Meta's toolkit](https://developers.meta.com/wearables/faq/) before adding direct capture.

## Verified prototype

A generated landscape clip with sound and a portrait clip without sound produced a fully decodable 3-second 1080×1920/30 H.264/AAC draft and SRT. A trim past the end and an attempted overwrite were rejected. No real Ray-Ban or Clash Royale footage has been tested yet.
