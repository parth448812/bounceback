# Bounceback — QA report (deep QA, 2026-12-10)

A one-off QA pass beyond CI, run on `main` at `ec18ff4` (0.9.0 + sound/music) in six tracks: rules and logic (T1), chaos and state (T2), economy and cheats (T3), security, privacy and store compliance (T4), performance, memory and determinism (T5), UX, accessibility and visual (T6). Track 7 (a guided iPhone checklist) runs later. Full reports with repro steps live in the project files (`qa/findings/T1.md`..`T6.md`); probe tests are on the `qa/*` branches and `claude/project-thread-q6hpkw` (T2) and become catalog tests when their fix lands.

**Rule for fixes:** each fix follows the Test Plan workflow (catalog ID, failing test first), updates the affected docs in the same push, and updates its row here (`open` → `fixed <commit>` / `accepted` / `deferred`).

Severity: **S1** crash, lost save, store rejection or real exploit · **S2** wrong behaviour a player would notice · **S3** polish or hygiene. Equal findings from several tracks share one row.

## Clean areas
- Determinism: golden replays and 447 soak hashes are identical in Node (V8), Chromium and WebKit (JavaScriptCore).
- Memory: flat DOM nodes, listeners and canvases over 225 screen transitions and 1,000 in-app turns; heap levels off near 12 MB.
- Secrets: none in any commit on any branch. Release bundle: no source maps, test hooks or remote URLs; strict CSP; web inspector off in store builds.
- Dependencies: no advisories at any level; only esbuild runs an install script.
- Bundle: 325 KB gz JS of the 400 KB budget.

## Findings and status

Batches 1–9 were approved for fixing before the App Store release (Parth, 2026-12-10). Batch 10 was decided by Parth on 2026-12-10 (cap and payout built now; streak and refund rules are built with M8); batch 11 (accessibility, layout and polish) was started on 2026-12-10 at Parth's request and is fixed below.

| Batch | Finding(s) | Sev | Summary | Status |
|---|---|---|---|---|
| 1 Store | QA-T4-01 | S1 | No `PrivacyInfo.xcprivacy` though Preferences uses UserDefaults (ITMS-91053) | fixed dd11bba |
| 1 Store | QA-T4-04 | S2 | No support URL page for App Store Connect | fixed dd11bba |
| 1 Store | QA-T4-08 | S3 | Third-party licence notices incomplete | fixed dd11bba |
| 1 Store | QA-T4-10 | S3 | Info.plist still lists `armv7` | fixed dd11bba |
| 1 Store | QA-T4-05, QA-T6-11 | S3 | In-app Privacy page and PRIVACY.md disagree; neither covers M8 | fixed dd11bba |
| 2 Run state | QA-T3-02 | S1 | Quit mid-shot then Resume undoes the shot (free undo, dodges losses) | fixed 6349446 |
| 2 Run state | QA-T1-04, QA-T2-01, QA-T3-03 | S2 | Continue, quit, Resume pays coins again and counts a second run | fixed 6349446 |
| 2 Run state | QA-T1-05, QA-T2-02, QA-T3-12 | S2 | Bought ability lost (coins kept by the store) after quit and Resume | fixed 6349446 |
| 2 Run state | QA-T2-11 | S3 | Paid Continue can be lost to a crash within 500 ms | fixed 6349446 |
| 3 Import | QA-T3-01, QA-T4-03 | S1 | Unsigned save codes import any coins, cosmetics, levels, achievements | fixed 978ae82 |
| 3 Import | QA-T3-04 | S2 | Import accepts levels 501–999 (stars board) | fixed 978ae82 |
| 3 Import | QA-T3-06 | S2 | Save v6 (M8) fields have no import rules | fixed 978ae82 |
| 3 Import | QA-T3-11 | S3 | Reset and Import silently wipe bought coins | fixed 978ae82 |
| 3 Import | QA-T3-13 | S3 | On-device save loads without range checks | fixed 978ae82 |
| 3 Import | QA-T3-14 | S3 | Duplicate ability ids show a dead swap chip | fixed 978ae82 |
| 4 Save | QA-T2-04 | S2 | Unreadable primary save copied over the good backup | fixed 978ae82 |
| 4 Save | QA-T2-05 | S2 | Save the build can't read is destroyed after two writes | fixed 978ae82 |
| 4 Save | QA-T2-10 | S2 | Failed storage read at launch silently wipes progress | fixed 978ae82 |
| 4 Save | QA-T2-12 | S2 | One bad field throws away the whole save | fixed 978ae82 |
| 4 Save | QA-T2-13, QA-T3-05 | S2 | Write failures are silent; `flush()` can't report them | fixed 978ae82 |
| 4 Save | QA-T2-03 | S3 | Save timestamps are 1970 dates | fixed 978ae82 |
| 5 Crash | QA-T2-08 | S2 | One thrown error freezes the loop; no global error/rejection handling; boot failure hangs | fixed 6349446 |
| 6 Misfires | QA-T6-03 | S2 | Double tap on Play again/Retry/Next fires the first shot | fixed 1a4bccb |
| 6 Misfires | QA-T6-05 | S2 | One Select press after Run over spends 50 coins on Continue | fixed 1a4bccb |
| 6 Misfires | QA-T2-09 | S3 | Two quick taps on "Watch an ad" pay twice | fixed 1a4bccb |
| 6 Misfires | QA-T6-04 | S2 | Keyboard shortcuts hijack the Import text field | fixed 1a4bccb |
| 6 Misfires | QA-T3-07 | S2 | Rewarded ads have no cap (one per Results, Endless only, 5 a day) | fixed 1a4bccb |
| 7 Themes | QA-T6-01 | S2 | Origami Dusk text unreadable on its cream cards | fixed 1a4bccb |
| 7 Themes | QA-T6-02 | S2 | Light themes miss text contrast | fixed 1a4bccb |
| 7 Themes | QA-T6-15 | S3 | Volume sliders look active while their sound is off | fixed 1a4bccb |
| 8 Portals | QA-T1-01, QA-T1-02, QA-T5-04 | S2 | Portal loop traps balls to the hard cap; lasers fire every lap; Long guide follows the loop | fixed bfc0acc (levels re-solved 25191c6) |
| 9 Rules | QA-T1-03 | S2 | Aim guide ignores an armed Pierce | fixed df60501 |
| 9 Rules | QA-T1-11 | S3 | Ability can be bought with a full meter | fixed fa5afd2 |
| 9 Rules | QA-T2-06 | S3 | Reset/Import from Pause leaves the run live | fixed fa5afd2 |
| 9 Rules | QA-T2-07 | S3 | Restart uses the Home difficulty, not the run's | fixed fa5afd2 |
| 9 Rules | QA-T1-06 | S3 | `restoreRun` trusts every field of a hash-valid snapshot | fixed df60501 |
| 9 Rules | QA-T1-10, QA-T3-15 | S3 | Rules the GDD doesn't state | fixed 28ce781 |
| 9 Rules | QA-T1-12 | S3 | Three core rules with no test (Stryker survivors) | fixed 488deea |
| 9 Rules | QA-T1-08 | S3 | Nightly Stryker job documented but missing | fixed 28ce781 |
| 9 Rules | QA-T1-09 | S3 | Allocations in `tick()` at END_TURN | fixed df60501 |
| 9 Rules | QA-T5-02 | S3 | NFR-03 (Home in 2 s) conflicts with the boot intro | fixed 28ce781 (restated) |
| 9 Rules | QA-T5-05 | S3 | Event buffer grows without limit when undrained | fixed df60501 |
| 10 Economy | QA-T3-08 | S2 | No per-run cap on bought ability uses | fixed (5 per run, RULE-ABL-05) |
| 10 Economy | QA-T3-09 | S3 | Daily streak farmable by changing the date | decided: accepted, 3 stored free power-ups max (RULE-META-10, built in M8) |
| 10 Economy | QA-T3-10 | S3 | Refund handling unspecified | decided: a refund takes back what it gave (RULE-META-18, built in M8) |
| 10 Economy | QA-T3-16 | S3 | Game pays far less than the Shop costs | fixed (Endless pays floor(score/5) + 2 × pickups, RULE-META-03) |
| 11 Polish | QA-T6-06..10, QA-T6-12..14, QA-T6-16 | S3 | VoiceOver aim bar and board, slider keys, text size, labels, coin counters, old page layouts, iPad space, iPhone SE Home, copy | fixed 5dc9e0c (VoiceOver "Aim" slider; the optional board summary was left out; pinch zoom stays off, Text size replaces it) |
| 11 Polish | QA-T5-01 | S3 | Pixi event ticker keeps rAF at 60/s on menus | fixed 5dc9e0c (E2E-23) |
| 11 Polish | QA-T5-03, QA-T5-06 | S3 | Repeatable PRF-04 board; JSC timing not measured | fixed 5dc9e0c (`?board=prf04`, E2E-24 times PRF-01 in WebKit); the iPhone PRF-04 runs are still Parth's |
| Later | QA-T4-06, QA-T4-07 | S3 | Android backup wording, template leftovers (M10) | deferred |
| Later | QA-T4-09 | S3 | Personal email in public git history | deferred |
| Later | QA-T4-11 | S3 | Ads privacy/age-rating checklist for when ads ship | deferred |
| Later | QA-T1-07 | S3 | Some tutorial levels winnable without the taught piece (levels frozen) | deferred |
| – | QA-T4-02 | S2 | AudioSession plugin never registered | fixed 6285d09 |
