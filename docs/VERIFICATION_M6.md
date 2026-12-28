# SKYLOOM · The Other Wing | Craft verification

Windows, 28 December 2026 (updating the 27 December M6 craft pass). The reference is the local M5 release `m5-skyloom-other-wing-final` at `e8ad689`. Core flight input, physics, scoring, ranking, boards and replay files (`stitch.ts`, `physics.ts`, `control.ts`, `board.ts`, `archive.ts`, `replay.ts`) remain byte-for-byte identical to M5. Visual/audio polish touches `butterfly.ts`, `wing-scene.ts`, `poster.ts`, `sound.ts` and `wing-light.ts`; the 28 December onboarding and handoff clarity update adds `wing-cue.ts` and `handoff-copy.ts` and updates `guidance.ts`, `main.ts`, `results.ts`, `wing-scene.ts`, `index.html` and `relay.css`.

## What changed on screen

- [Line up the wing tips](snapshots/M6/en-aligned.png). The blue and gold tips light the original horizontal line. The six-tick freeze still costs 50 ms of the same 36-second flight.
- [Perfect Symmetry](snapshots/M6/en-symmetry.png) adds paired moving stars and a gold dial around the paper. An ordinary join gets a single ripple. [Clutch Rescue](snapshots/M6/en-clutch.png) sweeps one gold thread around the wing and leaves ties along the repaired left edge.
- **Handoff inheritance and clear second-pilot goal**: On the handoff screen, the incoming gold wing flips across the crease into the next pilot's blue wing above a nine-stitch inheritance strip that highlights intact blue wings versus missing gold-ring gaps. Bilingual copy explicitly explains the inheritance ("Their gold wing is now your blue wing. Trace it in gold to fold a butterfly." / 「上一棒画的金翼，现在就是你的蓝翼；沿着它画出你的金翼，两翼合蝶。」) and states a concrete goal: mend the missing wing(s), or—when all nine wings are intact—beat the prior duo relay score together. Retry mode stays distinct and never counts usable gold-only wings as missing gaps.

## Same input, same window

The [comparison](evidence/M6/samples.json) rebuilt the M5 tag and the release with Vite. Installed Chrome 159.0.8154.113 drew a 1440 × 900 CSS pixel window at DPR 1. Both games received the same 18 button transitions against the demo wing. The pilot earned 8,680 Solo, 11,110 Duo and nine folds in each. The visual check compares 30 patches centered on blue stars, gold stars and two lit horizontal cues across five playing ticks. The largest channel difference was 4 of 255 and the largest patch mean was 0.007. This samples cue visibility. It does not certify every possible arc.

The left column shows M5 and the right column shows M6. From top to bottom the frames capture a lit alignment line, a perfect fold, an ordinary finale fold and the nine-butterfly flight. Both columns use the same 2 × 2 pixel average of the original screenshots at ticks 186, 342, 3338 and 4170. The generator checks all eight input hashes before composing the sheet.

![The same four moments with M5 on the left and M6 on the right](evidence/M6/paired.png)

The [paired timing check](evidence/M6/pacing.json) alternated three runs of each build in installed Chrome. The simulation advanced two 120 Hz ticks per browser callback. The browser clock measured 2,160 intervals per run. The table shows the median of the three measurements. Drawing times cover JavaScript and canvas submission. They exclude any later GPU work.

| Build | Frames/s | p95 interval, ms | p95 drawing, ms | p95 finale, ms | p95 flight through gate, ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| M5 | 139.603 | 7.3 | 1.2 | 1.4 | 1.7 |
| Current build | 139.857 | 7.3 | 1.2 | 1.5 | 1.8 |

Median p95 drawing costs rose by 0.1 ms in the finale and 0.1 ms through the gate. M5 recorded 3–4 intervals over 50 ms and the current build recorded 3 per run. A difference of less than one frame per second here is small relative to variation between runs.

On the normal game clock, the three release runs measured 138.6, 141.4, 142.8 frames/s. The corresponding p95 intervals were 7.3, 7.3, 7.3 ms. Display refresh rate, browser load and hardware can change these figures.

## Sound

Each take uses a 48 kHz render of the game's own Web Audio calls. The fixed 36-second comparison uses the same seeded paper noise and the same 60 Hz presentation schedule. The meter receives two identical channels. The game mix target for the four scripted takes was −23 ±0.5 LUFS. The video has a separate web master.

| Fixed nine-fold trial | M5 | M6 |
| --- | ---: | ---: |
| Integrated loudness, LUFS | −27.5 | −22.8 |
| True peak, dBTP | −13.8 | −9.3 |
| Clipped samples | 0 | 0 |
| Loudness range, LU | 3.4 | 3.5 |

A plucked note and an answering bell outline D add9, B minor 7, G 6/9 and A sus2. A pulse starts at stitch three. On stitches seven to nine the answering line lifts by a fifth. The game clock and the streak drive these voices. Short dips leave room for the original five-note scale and paper strikes.

The [isolated audio check](evidence/M6/audio.json) renders a torn wing, a clutch save, a perfect run and a wide Solo run. Their integrated levels span −23.4 to −22.6 LUFS, with zero clipped samples and a highest true peak of −9.3 dBTP. A separate tap measures the accompaniment. In the perfect run its level relative to the mix rises from −16.9 dB in the opening to −14.1 dB in the middle and −13.6 dB at the end. Both paper strikes occurred at the scheduled offsets on every successful join. Four mute windows with eight switches produced 179,520 exact zeros after a 15 ms settling allowance. Each unmute restored sound. In the first 160 sample intervals after each switch, the largest adjacent sample change was 0.01133 of full scale. A hard cut from the loudest of those eight pre-switch samples would jump by 0.04235. This check can distinguish a sudden cut from a short gain ramp on this input. On the actual release page in a 390 × 844 Chrome viewport, three clicks exercised the speaker button. The test found 47,280 silent samples, measured a signal again on unmute and preserved the last mute setting on reload. These are digital checks on the tested takes. Speaker behavior in a noisy venue remains untested.

## The preserved controls

TypeScript checking and the production build passed. All 93 tests in 11 suites passed, including all 88 existing tests plus five new bilingual handoff tests covering zero-gap, one-gap, multi-gap, retry and usable gold-only wing states against real `loom()` and `saveFlight()` outputs.

- [Fixed inputs](evidence/M6/fairness.json) vary only the incoming tape over nine margins and five delays. Neither held nor idle partners won or tied in 45 comparisons each. None of the 435 original and 375 additional mechanical patterns entered either board. The eight gaps remain 50, 47, 51, 49, 46, 48, 42 and 41 ticks. At 120 Hz the sum of 374 rounds to 3.12 seconds.
- [Recovery](evidence/M6/recovery.json) observed tension rising from 253 to 433 Hz, the first two gold notes at 880 and 987.77 Hz, two paper bursts and the six frozen ticks. The same check covers interrupted handoffs, damaged storage, unavailable audio and spectator recovery.
- [Offline booth](evidence/M6/booth.json) ran 100 accelerated flights with two local Chrome tabs. There were 900 stitch notifications, 200 guidance checks, 10 zero runs excluded, 32 replays retained, zero spectator writes and zero browser errors. The [real-time flights](evidence/M6/wing.json) are a separate run.
- [Layout](evidence/M6/layout.json) covers English and Simplified Chinese at 320 × 640, 390 × 844, 1280 × 720 and 1440 × 900. All 200 screens, 20,144 canvas label checks and 16 QR decodes passed. See the [spectator view](snapshots/M6/en-live.png).
- [Windows launcher](evidence/M6/launcher.json) ran the real command file from an isolated source copy with dependencies already installed. The test matched the new Chrome app title, two controls and the loopback build fingerprint. [Deployment](evidence/M6/deployment.json) exercised the single file, a static root and a nested path after network cutoff.

## Film and gallery

[Capture](evidence/M6/capture.json) records four sequential input tapes, 19 cuts, a live second tab, a downloaded 3600 × 2280 print and the SHA-256 digest of the lossless frame list. The first and last pilots take different risks. Pilot 002 saves pilot 001's tear on stitch three. Pilot 003 mirrors 002 for 17,280 Duo and 25,960 total. The production game ran offline in Chrome with a controlled capture clock. The composited frames were captured at 1280 × 720 CSS pixels and a 1.5 device scale. The edit uses native-speed footage, synthesized game sound, an original instrumental backing and 26 English captions shared with the SRT. There is no spoken narration.

The [two 1080p60 encodes](evidence/M6/video.json) decode to 5,550 frames each. Both have continuous audio and video timestamps, zero detected black frames, zero clipped samples and two readable QR codes. The checks compare every decoded picture against the corresponding lossless frame. Sound is measured with the EBU R128 filter. The audio timing check aligns seven fold attacks per format to the reference PCM at the scheduled picture times. One sample at 48 kHz lasts 0.0208 ms. A second check measures the change in first-difference energy across consecutive 15 ms windows of decoded audio. Each visible join produces a rise above 6 dB. Shifting the test by one frame in either direction misses that threshold. The second paper strike adds energy 47 ms after the first.

| Format | LUFS | dBTP | Mean SSIM, M5 → Current | Current minimum SSIM | Max absolute offset, samples | 1× seconds | Dropped frames |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| H.264 + AAC | -16 | -3.2 | 0.995047 → 0.994800 | 0.985098 | 0 | 92.541 | 0 |
| VP9 + Opus | -16 | -3.2 | 0.993988 → 0.993726 | 0.982609 | 0 | 92.561 | 0 |

Each picture sequence runs 92.500 seconds at 60 frames/s. The MP4 container reports 92.500 seconds. Decoding its last AAC block yields 64 samples beyond the program. As in the M5 export, the WebM container reports 92.508 seconds. The Opus track has 312 samples of preroll and decodes to exactly 4,440,000 samples per channel after trimming. The first video timestamp is 7 ms. The estimated start difference after Opus preroll is 7.5 ms, less than half a frame. The attack offsets in the table compare the decoded samples with the PCM master separately from container timestamps.

Playback used the same local headless Chrome settings as M5 with frame limiting and GPU vsync disabled. Each media element ran at 1× speed, muted, with no mid-playback waits. The time and drop counts come from separate full runs. The audio checks decode both tracks independently. These figures apply to this test configuration.

## From the offline guide

In the [final file-based check](evidence/M6/screening.json) Chrome was offline. The test followed the main link in the header and the WebM link in the gallery. The player kept the English captions visible above its controls. Both media elements had sound enabled. Each played all 5,550 frames at 1× with zero dropped presentations and zero mid-playback waits in 92.562 and 92.570 seconds, respectively. There were no network requests. The check uses the same compositor settings as the M5 release check. It measures the media elements, without checking physical speaker output.

The [earlier trials](evidence/M6/playback-attempts.json) explain the change. Opening the local files in Chrome’s separate media views initially reported 312 and 11 missed presentations for MP4 and WebM. Moving playback onto the page, placing the controls below the picture and giving the decoder 125 ms after readiness before starting the media clock brought both counts to zero on the same files. Elapsed playback time excludes this preparation.

A separate stress check kept the default headless compositor cap on a loopback video element. MP4 dropped 12 frames in the first run. Subsequent MP4/WebM pairs dropped 12/9 and 8/6 frames with no buffering. CPU load varied. Those results do not isolate a single cause or imply a guarantee on other machines. `npm run verify:demo -- --default-playback` runs that additional test and returns a failure if either count is nonzero.

The [English loops](evidence/M6/loops.json) use the same take files and 50 ms frame delays. A moving dissolve brings each edit back to the opening action. The last frame and first frame are adjacent motion samples. The seam check compares mean absolute changes in 8-bit luma at 320 × 180 with each loop’s own 95th percentile. All three include an infinite repeat instruction.

| GIF | Pixels | Frames at 20 fps | Seconds | Bytes | Seam / p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 01-symmetry-loop.gif | 672 × 378 | 62 | 3.1 | 2,949,278 | 0.841 / 5.651 |
| 02-clutch-rescue.gif | 640 × 360 | 119 | 5.95 | 4,610,540 | 0.702 / 6.711 |
| 03-finale-poster.gif | 640 × 360 | 89 | 4.45 | 4,919,614 | 6.235 / 10.911 |

## Recorded creator playtest feedback and limits

- **Creator playtest (27 December 2026, M6 build, desktop keyboard)**: After one round, the creator understood the butterfly fold timing and reported no obvious misinputs or frame stutter (no real first-fold timer was recorded). However, the creator did not understand what the second pilot inherited from the first, and lacked motivation to replay.
- **28 December 2026 polish scope**: The release keeps the 36-second clock, physics, difficulty, scoring and replay format unchanged while unifying release cues (`wing-cue.ts`) and making handoff inheritance plus concrete second-pilot goals explicit (`handoff-copy.ts` and the nine-stitch handoff visual in `wing-scene.ts`).
- **Unverified human claims**: Automated two-pilot Chrome runs and 200-screen layout checks verify the implementation, not human comprehension or replay motivation. The updated 28 December build has **not yet been re-played by the creator**, and **no unfamiliar/stranger playtest has been conducted**.

## Reproduction and scope

Use Node 24, an installed Chrome and the project dependencies. Run the commands in the README, including `npm run verify:layout -- --capture` for the release stills. The separate media tooling installs with `npm run record:setup`. Run `npm run verify:audio` and, in the original clone, `npm run compare:craft` and `npm run benchmark:craft`. The film workflow runs `npm run record:demo`, `npm run record:loops` and `npm run verify:demo`. In the full release workspace, build the guide with `node tools/submission-page.mjs`, run `npm run verify:screening` and record its verified `.tmp/m6-screening/report.json` as `docs/evidence/M6/screening.json`. Run `npm run pack:submission` and `npm run verify:package` with the retained evidence. Public sources include just the public report materials, the three loops and the fixed original controls.

The [inspection notes](jetbrains-inspection/M6/REPORT.md) cover the actual PyCharm command-line inspections and their scope. No PyCharm GUI debugging, Junie or Air session, physical phone, dual physical displays or live crowd study was performed for this pass. The game, media and handoff checks were local. No remote repository, publication or contest submission is part of this verification.
