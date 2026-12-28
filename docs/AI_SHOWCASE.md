# Best AI-Powered Workflow Story

## SKYLOOM · How a bad partner won 43 times

**The first pilot could score zero and still be the best partner in the room.** We discovered that by giving the next pilot exactly the same fingers 45 times.

### What the creator could see

From M1 through M4 we flew a paper plane through nine gates. We added a ghost, two daily boards, a spectator display and clearer guidance. The creator's verdict after playing, translated from Chinese, was blunt. “The art stands out, but I barely feel like I’m working with the last paper plane. It gets boring.”

That comment changed the brief. Two concepts were developed independently and their ideas were combined. We kept the one-button rhythm, the sky and the short queue time. We replaced the plane run with a shape that needs two people to finish. One person leaves the blue half. You draw the gold half. When the tips meet, the curves fold into a butterfly. The creator and AGY played and approved the revised design, C2, called *The Other Wing*.

### What a second look at the code exposed

An independent code review questioned a small act of generosity. In prototype C, a missing wing put its star closer to the player. Rescuing it paid 260 points against 220 for an ordinary join. Rescues also built a streak. We had made the consolation prize easier to reach and more valuable.

OpenAI Codex helped turn that suspicion into a repeatable experiment. With the current pilot's press and release times fixed, we changed only the incoming recording. One partner matched that pilot. One held the button from the start. One never pressed. We crossed nine release margins with five delays and kept every row, including the two cases that did not reverse.

Against a held key, cooperation lost **43/45** times in C, by **1,440 to 6,940 Duo points**. Against a silent partner, it lost **45/45**. We also measured **984 ticks**, or **8.20 seconds**, between the ends of the nine drawing windows and the starts of the next ones, summed over the eight gaps. This explained a second problem the scoreboard could never show.

### Three decisions we could test

1. **Let Solo belong to the player.** Gold stars depend on the current arc and a successful return. Changing the previous recording must leave that arc and Solo score intact.
2. **Pay for the shape the pair made.** We reflected the two paths and compared 31 slices on a shared clock. The error combines contour RMS (60%), peak difference (25%) and landing-time difference (15%). An error at or below 0.046 gives a 260-point symmetry bonus on top of the 220-point join, before multipliers. The gold preview calls the same function as settlement, forecasting only the unfinished return.
3. **Make rescue matter later.** A stray star is farther away at the same instant. Saving it protects a streak without increasing it. Nine rescues together pay at most 210, below a single ordinary join. On one fixed run a save earned just 80 immediately but preserved 3,520 more points on later folds. Taking the risk keeps the pair in contention.

The same experiment now produces **0/45 reversals and zero ties** against each weak partner. Matched pairs lead by 17,070–17,280. We cut the eight fixed gaps to 374 ticks, **3.12 seconds**, a **62% reduction** inside the same 36-second flight. Of **810** mechanical inputs, 278 still scored. **Zero** entered either board. The test checks this input set only.

### Where PyCharm changed the build

We used the installed **JetBrains PyCharm 2026.2.3** code inspector through `inspect.bat` on Windows. Codex helped prepare isolated copies of the project, hash the inputs and group the XML findings by rule and file. We could follow a warning to its exact source line before deciding whether it justified a change.

For example, PyCharm found an exported `drawFlight` with no callers. We checked the active renderer, removed the obsolete plane renderer and kept M4 available as an independent test fixture. We made the `launchPulse` input option read-only, removed an unnecessary temporary in `drawLoom` and removed unused verification imports. We kept CSS states that the running game actually switches on. Then we ran the same inspection profile again and checked gameplay in Chrome.

The inspector found cleanup work. The paired-input experiment found the incentive error. The creator decided which experience was worth saving. That separation let us reject an attractive design that rewarded a bad partner, then preserve the feeling of rescuing a good one.

### Follow the evidence

- [The 45 rows, timing, mechanical inputs and rescue counterfactual](evidence/M6/fairness.json) come from `npm run verify:fairness`. The source kit includes fixed M4 and C inputs. Prototype C is `bf1442c`. The comparison is against C, with M4 retained as the earlier gate control.
- [PyCharm before and after](jetbrains-inspection/M6/REPORT.md) identifies the actual inspection profile, findings and input fingerprints. This is command-line IDE inspection. We make no claim of a GUI debugging session or use of Junie or Air.
- [Browser checks and scope](VERIFICATION_M6.md) include the 100-flight local stress run. Automated inputs and phone-sized Chrome viewports are distinct from feedback by the creator and AGY. There was no physical-phone study, two-monitor certification or crowd survey.
