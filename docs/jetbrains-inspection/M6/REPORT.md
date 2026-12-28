# SKYLOOM · PyCharm inspection of the visual and audio update

On 28 December 2026 (updating the 27 December M6 pass) the installed PyCharm 2026.2.3 inspector, build PY-262.10968.92, reported **zero problems across all 30 TypeScript files in src/** in the final isolated copy. The broader snapshot still contains 775 raw problem entries.

| Input manifest | Inputs | App TS files | XML files | Seconds | All problems | App TS problems |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [In progress](before/run.json) | 116 | 28 | 17 | 163.924 | 612 | 2 |
| [Release](after/run.json) | 128 | 30 | 16 | 33.114 | 775 | 0 |

Each pass called `D:\Applications\PyCharm\bin\inspect.bat` with the existing SKYLOOM profile. Only spell checking is disabled in that profile. The command exited with code 0 in both runs. The check looked for every application TypeScript path in the console and counted individual XML problem entries by file. The XML count includes the rule catalog. No diagnostic was suppressed for this work.

## Changes prompted by the inspector

1. The [coordinate warning](before/reports/JSSuspiciousNameCombination.xml) referred to the new bevel gradient at line 37 in `src/butterfly.ts`. The call originally spread the two coordinates of the fold base before passing the tip. Both coordinates were present at runtime. Naming them explicitly as `base[0]` and `base[1]` makes the argument positions unambiguous.
2. The [unnecessary local](before/reports/UnnecessaryLocalVariableJS.xml) at line 124 of `src/wing-light.ts` held a single-use sky gradient. The renderer now assigns it directly to the canvas fill style.

## Scope and reproduction

The two snapshots used separate project, temporary, profile storage, log and cache directories beneath `.tmp/pycharm6`. Application files, tests, tools, shared IDE configuration, build settings and top-level documentation are copied and hashed. Downloaded dependencies, generated deliveries, nested evidence and archive folders stay out of the snapshots. The in-progress and release inputs differ. The total message counts are not a matched measure of game quality.

The remaining release findings group by path as follows.

| File group | Entries |
| --- | ---: |
| Markdown | 334 |
| tests | 222 |
| tools | 172 |
| application CSS | 34 |
| other | 13 |

Use `node tools/inspect-pycharm.mjs mycheck` with an unused directory label and then `node tools/inspection-evidence.mjs mycheck`. The full handoff includes console logs, rule catalogs and SHA-256 lists. The public source archive includes the input manifests and issue XML. The [release checks](../../VERIFICATION_M6.md) cover TypeScript compilation and runtime behavior separately.

## Earlier work kept for comparison

The M5 [initial](../M5/before/run.json), [review](../M5/review/run.json) and [release](../M5/after/run.json) runs used the same inspection profile. That work made `Controls.launchPulse` read-only, simplified the wing renderer, retired `drawFlight` and removed unused imports. The earlier application count went from four findings in 28 TypeScript files to zero in 27. This release adds `wing-light.ts`.

These were Windows command-line runs. No GUI breakpoint session, Junie session or Air session is claimed.
