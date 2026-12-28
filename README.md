# SKYLOOM · The Other Wing

**You draw the gold wing. The person ahead of you drew the blue one.**

Hold to arc out around the blue star. When the ring turns gold, release. Wait for **Hold again** before starting the next wing. Two paths fold into a paper butterfly. In 36 seconds you get nine chances. The next person in line inherits your gold path in blue.

![Match the wingtips, release on gold and fold a perfect paper butterfly](deliverables/Gallery/01-symmetry-loop.gif)

## Try it at a booth

1. Start with **Hold to Draw Your Wing**. Hold Space or ↑, or press and hold on the sky with a mouse or a finger. Let go to turn back. A demo pilot supplies the very first blue wing.
2. Take the long way out to catch gold stars for **Solo Stars**. For **Duo Relay**, catch blue, land in the return window and match the other curve. A gold line and **Aligned · Release!** predict a perfect fold. The final three stitches pay double.
3. If a wing is torn, stretch for the stray blue star. A rescue protects your streak. With at least two consecutive joins and at most two tears in the incoming wing, you can earn **Clutch Rescue!**
4. Save the **3600 × 2280** poster, open **Daily board** or choose **Next pilot**. Try a second turn yourself to see what you left behind. **R** retries the same wing during play or at the result.

| Catch the stray star and save the streak | Fly through the gate and keep the print |
| --- | --- |
| ![A gold thread mends the broken blue wing](deliverables/Gallery/02-clutch-rescue.gif) | ![Nine paper butterflies take flight and form a sky poster](deliverables/Gallery/03-finale-poster.gif) |

Listen for the soft plucks between stars. A pulse joins on stitch three. Keep the streak alive and the harmony rises for the final three folds. The speaker button mutes both music and cues.

English is the first-run language. Use the top language button for 简体中文. No account, server-side score service or GRID feed is required.

## Run from source

Use Node.js 24, npm and a recent Chrome browser. On Windows, run **Play-SKYLOOM.cmd** in the unpacked source folder. The first install needs network access. The launcher builds, serves on loopback and opens a separate local Chrome profile when Chrome is available. Otherwise, open the printed address. Close the server with Ctrl+C. `Play-SKYLOOM.cmd --check` tests startup without opening a window.

~~~sh
npm ci
npm run dev
~~~

To host, run `npm run build` followed by `npm run pack:web`. Upload the **contents** of `deliverables/SKYLOOM_Web.zip` with `index.html` at the site root or a project subpath. It is a static site with relative asset paths. Cloudflare Pages, Netlify or GitHub Pages can serve it. No build service or API is required at runtime.

For a booth without internet, double-click `SKYLOOM_Offline.html` from the release kit. This self-contained game needs no install. The first QR is a **plain-text scorecard**. On a reachable web origin the second shares the **same incoming wing** in a URL fragment. File and loopback launches hide that link. A visitor needs access to the hosted site to play a challenge. The clip shows a local demonstration address.

## Run the crowd display

- Use **Ctrl+Alt+O → Open spectator display** on the same machine. On a touch station, hold the language and sound buttons together for two seconds. Alternatively, open the same site with `?board=live` in another window of the same browser profile. Allow the popup, then move it to the audience screen.
- The display listens locally. It shows the current pair, fold progress and standings. It has no remote broadcast service. Clearing the daily boards takes a two-second hold and preserves replays and the handoff.
- **Ctrl+Alt+D** opens the replay and physics inspector, including **Local playtests**. Select a recording, step one tick at a time, adjust the physics and compare the same input. The earlier gate experiment is a historical control.
- Scores, input recordings and aggregate playtest counts stay in the browser. The archive keeps the latest 32 runs. A blocked store falls back to tab memory. Practice can pass a wing without earning a place. Daily boards are local to the station.

![A complete pair of paper wings](docs/snapshots/M6/en-symmetry.png)

## Test the claim

An earlier wing prototype paid more for a broken partner in **43 of 45** fixed comparisons. Today matching wins all 45 against both held and idle partners. **0 of 810** mechanical inputs reached either board. These are deterministic checks on a specified grid. [Read the workflow story](docs/AI_SHOWCASE.md), [see the verification record](docs/VERIFICATION_M6.md) or [inspect the PyCharm findings](docs/jetbrains-inspection/M6/REPORT.md).

~~~sh
npm run typecheck
npm test
npm run build
npm run verify:fairness
npm run verify:recovery
npm run verify:wing
npm run verify:booth
npm run verify:layout
npm run pack:web
npm run verify:deployment
~~~

Browser tests launch an installed Chrome. Set `CHROME_PATH` if the default Windows location does not apply. The layout check covers both languages at 1440×900, 1280×720, 390×844 and 320×640. The source ZIP includes the fixed comparison inputs for M4 and original C. A full local clone uses the original Git objects. `npm run verify:booth:m4` runs the earlier booth control. The separate historical M2 versus M3 rendering benchmark requires the original local Git tags.

The release workspace can also run `npm run record:setup`, `npm run record:demo`, `npm run record:loops`, `npm run verify:audio` and `npm run verify:demo` with the media dependencies installed. After packaging, `npm run verify:screening` follows the two local film links and plays both formats offline at 1× speed. The comparison commands `npm run compare:craft` and `npm run benchmark:craft` also need the original local M5 tag. Recording renders thousands of lossless frames and requires substantial free disk space. `npm run pack:submission` produces the release kit when the private field guide, verified media and complete evidence are present. From the public source ZIP it produces the web, offline and source artifacts only.

## Inside the flight

- `src/stitch.ts` models a 120 Hz input tape, mirrored trajectories, scoring and rescue.
- `src/wing-scene.ts`, `src/butterfly.ts` and `src/wing-light.ts` fold the recorded curves and fly them through the gate. `src/sound.ts` schedules the cues and accompaniment.
- `src/guidance.ts`, `src/wing-cue.ts`, `src/handoff-copy.ts`, `src/trials.ts` and `src/inspector.ts` provide prompts, release cues, handoff inheritance copy, local counters and replay.
- `src/archive.ts`, `src/board.ts` and `src/booth.ts` keep the handoff, two boards and spectator updates together.
- `src/poster.ts` and `src/ticket.ts` export the woven print, scorecard and challenge.

The code is MIT licensed. The source includes `LICENSE` and the QR encoder notice in `public/qr-license.txt`. The art and audio are generated from project code. The demo uses scripted inputs in real Chrome and an original synthesized backing track. There is no live AI service in the game.

## Competition context

[Track 3 · Event Mini Game](https://cloud9.devpost.com/details/submission-specifics) has a **$6,000** first prize plus a **GDC** pass and travel for one person, and a **$2,000** runner-up prize. A category prize can be combined with the **$1,000 Best AI-Powered Workflow Story** bonus. See the [official rules and prize conditions](https://cloud9.devpost.com/rules).

Keep the public game free and accessible through **2027-02-04 07:00 Beijing time (UTC+8)**, equivalent to February 3 at 15:00 PST. The submission needs real public links to the game, the licensed source repository, an English YouTube demo and the separate workflow story for the bonus. This kit contains local files. Publication is a separate step.

## 中文速玩

首屏点语言键切换中文。按住空格、鼠标或触屏画金翼，兜住蓝星，翼尖亮金时松手。想冲个人榜就多兜金星，想冲双人榜就照着前一棒的蓝翼画。前人断针时，拉远救回孤星可保连击。九针结束后保存海报，点「交给下一棒」。展台用 Ctrl+Alt+O 打开副屏，同一浏览器配置下联动。Ctrl+Alt+D 查看回放与本机统计。离线单文件可直接玩，联网托管后才便于把同翼挑战交给别人的设备。
