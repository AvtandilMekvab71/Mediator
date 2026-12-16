# Mediator showcase video

The finished export is `output/Mediator_Showcase_1080p.mp4` with a companion `output/Mediator_Showcase.srt` subtitle file. The original supplied voiceover is 80.16 seconds; the film adds a two-second closing hold. Captions are also drawn into the video.

The video combines the supplied logo, motion graphics, and real captures of the working Mediator interface. Captures come from a disposable Hardhat chain using the unchanged frontend helpers: create and fund, deliver, confirm, release after time travel, dispute, and arbiter refund. Balance callouts use the captured chain snapshots. The application source, contract, and tests are unchanged by this video work.

No new application dependencies were installed. Rendering uses Node.js, the project's existing Vite dependency, and the installed Google Chrome browser's native Canvas, Web Audio, and MediaRecorder APIs. The preferred export is H.264/AAC MP4; a WebM fallback is supported if the browser lacks the MP4 encoder.

## Rebuild

Run from the repository root. Stop any existing demo chain and Vite server first. These tools refuse to reset an existing chain. All local servers bind to 127.0.0.1.

```powershell
New-Item -ItemType Directory -Path showcase/work.local -Force
Copy-Item -LiteralPath 'C:/Users/Avtan/Downloads/Mediator_Showcase.mp3' -Destination showcase/work.local/voiceover.mp3
node showcase/capture.mjs
node showcase/render.mjs --preview
node showcase/render.mjs
node showcase/verify.mjs
```

The scripts expect Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe` and the logo at `frontend/public/mediator-logo.jpeg`. Existing frontend and contract dependencies and compiled contract artifacts must be present. The capture script restores any previous frontend `.env.local` when it finishes and stops its own processes.

`story.js` contains scene composition, animation, and sentence subtitle timing. `renderer.js` records the canvas and original voiceover together, then checks dimensions, duration, and decoding. It also compares the original and exported audio energy envelopes. `verify.mjs` performs frame-accurate playback checks at seven timestamps. `capture.mjs` drives the actual interface through browser DOM commands without eval or injected code.

`work.local/` contains private input copies, local browser profiles, interface captures, and preview images. `output/` contains the final video, subtitles, poster, and verification metadata. Both are ignored by Git. Preview frames extracted from the encoded video are stored in `work.local/previews/`.

This film showcases a local prototype only. Sepolia and wallet connection are explicitly shown as planned future work. All accounts and ETH shown belong to the local Hardhat simulation.
