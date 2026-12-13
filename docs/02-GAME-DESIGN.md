# Bounceback — Game Design Document (GDD)

This is the **single source of truth for rules and numbers**. Every constant in §12 maps 1:1 to `src/core/balance.ts`. Tests in the [Test Plan](06-TEST-PLAN.md) reference rule IDs (e.g., `RULE-TURN-03`).

**The hook:** every turn you **build** first, then **break**. Before you shoot, you place one piece (a bumper, mirror, portal, booster, or splitter) on the board to shape where the balls go. In Levels you aren't clearing the board: you're threading a ball into a hidden **Core** before the board crushes you. It's a ricochet game that plays like a puzzle.

---

## 1. Pillars
1. **Design the shot, then take it.** Two decisions per turn: where to place your piece, then which angle to fire. Both are visible and previewable before you commit.
2. **Light pressure, never rushed.** Blocks advance every turn, but no clock forces your hand.
3. **Interruptible.** Every turn is a checkpoint.
4. **Clean and readable.** Flat shapes, big numbers, calm colors.
5. **Fair and deterministic.** No hidden randomness during a shot. The same placement and angle from the same state always give the same result.

## 2. Core loop
```
        ┌──────────── PLAN (AIMING phase) ────────────┐
        │  place / move / rotate this turn's piece     │
        │  drag to aim (guide shows the real path)     │
        └───────────────────┬─────────────────────────┘
                            │ release = fire (placement commits)
                            ▼
                 RESOLVE (balls bounce, break blocks, use pieces,
                          collect pickups, maybe sink the Core)
                            │
                            ▼
                 END TURN (advance rows, spawn, win/lose) ──▶ next PLAN
```

## 3. The board
| Property | Value | Rule ID |
|---|---|---|
| Columns | 9 | RULE-BOARD-01 |
| Rows (visible, playable) | 12, indexed 0 (top) … 11 (bottom). Row 11 is the **kill row**: it is empty at the start of every turn, and a lethal block that reaches it ends the run. Row 10 is the **danger row** | RULE-BOARD-02 |
| World units | 1 cell = 100 units; board = 900 × 1200 units; y increases downward | RULE-BOARD-03 |
| Block collision shape | Cell inset by 4 units per side (92 × 92 square, or right triangle within that square) | RULE-BOARD-04 |
| Walls | Left (x = 0), right (x = 900), ceiling (y = 0) reflect balls | RULE-BOARD-05 |
| Floor / launch line | y = 1200. A ball moving downward whose bottom reaches the floor **lands** | RULE-BOARD-06 |
| Off-board rows | Level mode may hold rows at negative indices (above the ceiling). They are hidden and fully inert until they enter the board as rows advance: no collisions or triggers, Bomb blasts, Shockwave, and lasers never reach them, and Moving blocks there don't move | RULE-BOARD-07 |
| One entity per cell | Every cell holds at most one entity: block, pickup, piece, or Core | RULE-BOARD-08 |

## 4. Balls and shooting
### 4.1 Aiming
- **Touch:** touch down anywhere in the board region (outside the piece tray) starts aiming. The aim vector is `finger − launchPoint`. (RULE-AIM-01)
- The aim is **valid** only if it points upward at ≥ 8° above horizontal (`−dy/|d| ≥ sin 8°`). Invalid aims show no guide, and releasing cancels. (RULE-AIM-02)
- Dragging back below the launch line cancels: the guide hides and releasing does nothing. (RULE-AIM-03)
- **Aim guide:** a dotted line from the launch point to the first contact with a wall, ceiling, block, bumper, or mirror, plus a reflected stub of 120 units ("Short") or a full second segment to the next contact ("Long"). Portals are followed: the guide continues from the exit portal, under the same once-per-flight rule as a ball (RULE-PC-13). With **Pierce** armed the guide passes through non-Steel blocks, as the shot will. Pickups, boosters, splitters, and the Core do not stop the guide. The guide uses the simulation's own collision code, so it never lies. (RULE-AIM-04)
- Releasing with a valid aim fires. (RULE-AIM-05)
- **Fire guard:** for 300 ms after the game screen opens (a new run, Play again, Retry, Next, Resume, Continue), and until the board has drawn at least two frames, a touch that starts on the board does nothing, even when lifted later, so the second tap of a double tap on the button that opened the game never fires turn 1. The tray and the Fine aim bar respond at once. (RULE-AIM-08)
- **Fine aim bar:** while aiming, the bottom bar holds a **Fine aim** scrubber and a **Fire** button. The scrubber is a dark box with a ruler of ticks that slides with the aim, a centre needle, the current angle in degrees (90.0° = straight up) and ‹ › at its ends. Dragging sideways on it turns the current aim (right = clockwise) with speed-scaled gain, like a trackpad: a slow drag turns 0.15° per point for precision, a quick swipe up to 1.2° per point (linear between 0.1 and 1.0 points per millisecond), so a big correction is one short flick. A drag only starts turning after 4 points of travel; a tap (less travel) on the left or right half turns the aim exactly 0.1° that way, for the last notch. It never fires and stops at the 8° limits. Fire shoots the current aim. Dragging on the board still aims and fires on release, so the bar is only for the shots that need precision. VoiceOver users get the same control as an adjustable "Aim" slider: it reads the angle and its side ("80.0 degrees, 10.0 right of straight up"), and each swipe up or down turns the aim 0.1° (up = left, toward a higher angle). (RULE-AIM-07)
- **Remote/controller (TV):** the aim is chosen from a fixed table of 329 directions, 8.0° to 172.0° in 0.5° steps (see §10.3). (RULE-AIM-06)

### 4.2 Launch
- All `ballCount` balls launch from `launchX` on the floor, one every **6 ticks** (20 balls/s at 1×), all in the same direction. (RULE-LAUNCH-01)
- Speed is constant: **1440 units/s**. (RULE-LAUNCH-02)
- Each ball starts at `(launchX, 1200 − r)` with r = 12. (RULE-LAUNCH-03)

### 4.3 Flight
- Balls bounce perfectly (angle in = angle out) off walls, the ceiling, blocks, bumpers, and mirrors. Speed never changes. (RULE-FLIGHT-01)
- **Anti-loop:** after any bounce, if `|vy| < speed × sin 3°`, vy is pushed to exactly that minimum, keeping its sign (or downward if it was 0, within the 1e-9 epsilon of DET-06), and the velocity is renormalized. (RULE-FLIGHT-02)
- Balls do **not** collide with each other. (RULE-FLIGHT-03)
- A ball hitting a block deals its **damage** (base 1; +1 with Power Shot; + its booster bonus) and reflects, even if the hit destroys the block. (RULE-FLIGHT-04)
- Adjacent square-shaped blocks behave like one flat surface: a ball hitting the seam between them bounces as if off a wall. If a ball touches two (or more) blocks at once, from any angle, **every block it touches takes the hit**, in row-major order, but it bounces only once, off the deeper contact (tie → the smaller row index, i.e. the upper block on screen, then the smaller column index, the left one). The ball's 12-unit radius spans the 8-unit gap, so this is a 16-unit window centred on the seam. A ball damages a given block at most once per substep. (RULE-FLIGHT-05)

### 4.4 Landing and the next launch point
- The first **regular** ball to land sets `nextLaunchX` to its x, clamped to [12, 888]. (RULE-LAND-01)
- Landed balls leave play (the renderer slides them to `nextLaunchX`). (RULE-LAND-02)
- Bonus balls (from Cluster blocks and Splitters) never set `nextLaunchX`. (RULE-LAND-03)
- If no regular ball landed this turn (all recalled), `launchX` stays the same. (RULE-LAND-04)

## 5. Turn flow and speed controls
| Rule ID | Rule |
|---|---|
| RULE-TURN-01 | Phases: `AIMING → RESOLVING → END_TURN → (AIMING \| WON \| LOST)`. Piece placement happens inside AIMING. Launching overlaps with resolving |
| RULE-TURN-02 | RESOLVING ends when every launched ball has landed or been recalled and none remain to launch |
| RULE-TURN-03 | END_TURN order: (1) remove used lasers, (2) move Moving blocks sideways, (3) advance everything one row; resolve entities that reach row 11 (§5.1), so row 11 is empty again, (4) lose check, (5) spawn a new row (Endless only), (6) `ballCount += ballsGainedThisTurn`, (7) `launchX = nextLaunchX` (if set), (8) `turn++`, (9) snapshot for resume |
| RULE-TURN-04 | **Lose:** a lethal block (any block except Steel) advances into row 11 (the bottom row), **or** the Core does |
| RULE-TURN-05 | **Win (Levels):** a ball sinks the Core (§6.3). This ends the turn immediately; there is no END_TURN |
| RULE-TURN-06 | Clearing every block does **not** win a level. Only the Core does |
| RULE-TURN-07 | **A fired shot is final.** Firing commits the turn's move (the placed piece, the aim, an armed or bought ability, and a recall if the player recalls). Leaving the run mid-shot (Pause › Back to menu, or the app being closed or killed) and resuming it later finishes that turn exactly as it was fired before play goes on, so leaving never undoes a shot or dodges a loss. Only a paid Rewind (RULE-TURN-08) takes a shot back. Coins spent on a Continue, an ability or a Rewind are saved together with the run they paid for |
| RULE-TURN-08 | **Rewind a turn (paid, Parth's pick 2026-12-12: concept A, the undo chip).** From the run's second turn on, while aiming, a **⟲ chip with its price** sits in the bottom bar after the ability button (in the buy chip's row). Tapping it opens a confirm card over the tray: "Rewind to turn *n*?", "Board, balls and your piece go back to before your last shot.", **Cancel** and **⟲ Rewind · *price*** (disabled with "Need *n* more" when coins are short), so one stray tap never spends. Paying puts the run back exactly as it was just before the last shot was fired: the board, balls, launch point, turn, ability meter, the coins picked up by that shot, the piece queue, and an ability that was armed or bought for it (armed again, not paid again); the placed piece is back where it was and the aim is the one fired. **The future is the same:** the run is seeded, so the same new row and the same pieces come again. Until the next shot the last shot shows as a faint red ghost path on the board and the Fine aim label reads "Last *n*°" in red, so the player can nudge the aim instead of starting over, and a "⟲ Turn *n*" stamp pops over the board and fades (Reduced motion: no stamp). **Price:** 20, 30, 40, 50, 60 coins in the same run, at most **5 per run** (`MAX_REWINDS`); a rewind is never refunded. **One turn back only:** after a rewind the chip is gone until the next shot. Not offered on the run's first turn (turn 1, or 10 / 25 for Endless Medium / Hard), while balls fly, while an ability is armed this turn (so a use bought this turn is never thrown away), or after a Continue until the next shot. **After a loss** the Run over and level lose screens offer **⟲ Rewind last turn · *price*** (the same ladder and cap) which goes back to before the losing shot; an Endless loss that was already recorded stays recorded, as with a Continue (RULE-END-06): a later loss counts no second run and pays only the coins earned since. Endless and Levels both (a level's turn count goes back too, so stars count the turns that stand). Game Center counts a rewound run like any other; the 5-per-run cap is the fairness rule. In Endless the rewind's state is saved with the run (save `activeRewind`), so leaving or closing the app neither refunds nor repeats a rewind |

### 5.1 Entities reaching the bottom row (END_TURN step 3)
An entity that advances into row 11 is resolved at once, so row 11 never holds anything when a turn starts. (A hand-built state with something already in row 11 resolves it the same way as it leaves.)

| Entity | Result |
|---|---|
| Lethal block | Lose |
| Core | Lose ("Core lost") |
| Steel, any piece, Golden Core, unused laser | Removed silently |
| +1 ring, coin | Auto-collected |
| One portal of a pair | Both portals of that pair are removed |

### 5.2 Speed controls
These change how many simulation ticks run per real second. The simulation itself is unchanged, so outcomes are identical at any speed.

| Rule ID | Control | Behavior |
|---|---|---|
| RULE-SPEED-01 | Auto speed-up | Turn tick counter `t`: 1× for t < 360 (3 s), 2× for 360 ≤ t < 960, 3× for t ≥ 960 |
| RULE-SPEED-02 | Fast-forward button | Visible while resolving. Tapping toggles Turbo for the rest of the turn. Effective speed = max(auto, Turbo ? 4 : 1) |
| RULE-SPEED-03 | Recall button | Appears once t ≥ 240 (2 s). Tapping removes all in-flight balls, skips unlaunched balls, and goes straight to END_TURN. Pickups already collected stay collected |
| RULE-SPEED-04 | Hard cap | At t = 10 800 (90 s of simulated time), recall happens automatically |

## 6. Board entities
**Blocks** collide and take damage. **Pickups** trigger when a ball overlaps them and never collide. The **Core** is a special trigger. **Pieces** are covered in §7.

Trigger test (pickups, Core, trigger pieces): a trigger fires when a ball's center **enters** the trigger circle, i.e. it was outside on the previous substep. Ball/trigger overlap means distance(ball center, cell center) < trigger radius + 12.

### 6.1 Blocks
| Type | Code | Shape | HP | Lethal | Behavior | Rule ID |
|---|---|---|---|---|---|---|
| Square | `S` | 92×92 square | n | Yes | Standard | RULE-BLK-01 |
| Triangle | `T` + `NE/NW/SE/SW` | Right triangle; the named corner is the right angle | n | Yes | The hypotenuse deflects at 45° | RULE-BLK-02 |
| Bomb | `B` | Square + icon | n | Yes | When destroyed, destroys all blocks in the 8 surrounding cells (Steel included; pickups, pieces, and the Core untouched). Neighbor Bombs chain, processed breadth-first, row-major within each wave | RULE-BLK-03 |
| Steel | `X` | Square, metallic | ∞ | **No** | Balls bounce off it. Lasers don't affect it. Only Bomb blasts and Shockwave destroy it. Removed when it reaches the bottom row | RULE-BLK-04 |
| Cluster | `C` | Square + dots | n | Yes | When destroyed while balls are in flight, releases 2 **bonus balls** from its center, moving (−0.6, −0.8) and (0.6, −0.8). A Cluster destroyed by Shockwave during AIMING releases nothing | RULE-BLK-05 |
| Moving | `M<` / `M>` | Square + arrows | n | Yes | At END_TURN step 2, shifts one column in its direction if that cell is empty; otherwise reverses direction and tries once more; otherwise stays (direction stays reversed). Pieces and the Core count as occupied | RULE-BLK-06 |

HP is always shown as an integer. A block at HP ≤ 0 is destroyed immediately.

### 6.2 Pickups (trigger radius 28)
| Type | Code | Effect | Lifetime | Rule ID |
|---|---|---|---|---|
| +1 ring | `+` | `ballsGainedThisTurn += 1` | Removed when triggered | RULE-PU-01 |
| Coin | `$` | `coinsThisRun += 1` | Removed when triggered | RULE-PU-02 |
| Laser H | `LH` | Deals the triggering ball's damage to every non-Steel block in its row (on-board only) | Fires on every entry this turn; removed at END_TURN if it fired | RULE-PU-03 |
| Laser V | `LV` | Same for its column | Same | RULE-PU-04 |
| Laser X | `LX` | Row and column | Same | RULE-PU-05 |

### 6.3 The Core (trigger radius 30)
| Rule ID | Rule |
|---|---|
| RULE-CORE-01 | The **Core** (`K`) exists only in Levels, exactly one per level. It doesn't collide, so balls pass over it. It is usually walled in by blocks and Steel |
| RULE-CORE-02 | When any ball (regular or bonus) enters the Core's trigger, the Core is **sunk**: every in-flight ball is removed, no more balls launch, and the level is **won** right then. Turns used = the current turn number |
| RULE-CORE-03 | The Core advances with the board. If it reaches the bottom row (row 11), the level is lost |
| RULE-CORE-04 | Nothing destroys the Core. Bombs, Shockwave, and lasers ignore it |
| RULE-CORE-05 | The Core inside an off-board row is inert until it scrolls onto the board |

**Golden Core (Endless only, P1).** `G`, trigger radius 30. When the spawned row's turn is a multiple of 10, a Golden Core is placed in a random empty column of that row (after the ring). When a ball sinks it, it destroys every block in the lowest row that contains a block (Steel included; Bombs explode), grants 3 coins, and disappears. The turn continues. It is non-lethal and leaves the bottom silently. (RULE-CORE-10)

## 7. Pieces — Build & Break
### 7.1 Placement rules
| Rule ID | Rule |
|---|---|
| RULE-PC-01 | A **piece queue** is visible during AIMING: the **active** piece plus the next 2 |
| RULE-PC-02 | The active piece can be placed on any **empty, on-board** cell in rows 0–10 (not the kill row); in Endless rows 1–10, because row 0 stays empty (RULE-END-02). A portal needs two distinct empty cells: entry first, then exit |
| RULE-PC-03 | Placement is **tentative** until you fire: you can move it, rotate it (mirrors), or take it back as often as you want. The aim guide updates live |
| RULE-PC-04 | Firing commits the placement and the queue advances. If you fire without placing, the active piece stays active for the next turn. Placing is never forced |
| RULE-PC-05 | Committed pieces stay where they are and advance with the board. Balls can't damage them, and Bombs, Shockwave, and lasers don't affect them. They are non-lethal and leave the bottom silently |
| RULE-PC-06 | Pieces count as occupied cells for Moving blocks, spawning, and further placement |

### 7.2 Piece types
| Piece | Code | Kind | Shape / trigger | Effect | Rule ID |
|---|---|---|---|---|---|
| Bumper | `PB` | Collider | Circle, radius 30, at the cell center | Balls reflect off it like a round wall. No damage | RULE-PC-10 |
| Mirror | `PM/` or `PM\` | Collider | Two-sided segment across the cell diagonal, inset 10 from the corners. `/` runs bottom-left to top-right | Balls reflect off either side. Tap to rotate between `/` and `\` before firing | RULE-PC-11 |
| Booster | `PD` | Trigger r = 28 | Cell center | The ball gains +1 damage for the rest of its flight (max +2 per ball from boosters) | RULE-PC-12 |
| Portal pair | `PA<n>` (entry) + `PZ<n>` (exit) | Trigger r = 28 | Two cells | A ball entering the **entry** jumps to the exit center keeping its velocity. Exits are one-way (entering an exit does nothing). A ball arriving at an exit can't trigger anything at that cell until it leaves the trigger. A ball uses a given pair **at most once per flight**: after its jump that entry does nothing for it, so an exit placed on the line before its entry can't trap balls in a loop (a Splitter's bonus balls start their own flight) | RULE-PC-13 |
| Splitter | `PS` | Trigger r = 28 | Cell center | A **regular** ball entering it **splits into three**: it carries on, and two bonus balls leave its center at its velocity turned −30° and +30°, at most once per Splitter per flight. The first time a regular ball goes through a Splitter in a turn, the Splitter also adds **+1 ball** for next turn (like a ring). Bonus balls never trigger Splitters. Bonus balls carry the splitting ball's booster bonus | RULE-PC-14 |

### 7.3 Where pieces come from
- **Endless:** a seeded "bag": shuffle the multiset `[Bumper, Mirror, Mirror, Booster, Portal, Splitter]`, deal it in order, reshuffle when empty. Locked types are left out of the bag. Unlocks by turn: Bumper and Mirror from turn 1, Booster from turn 8, Portal from 15, Splitter from 25. (RULE-PC-20)
- **Levels:** each level lists its exact queue using queue codes `PB` (Bumper), `PM` (Mirror), `PD` (Booster), `PA` (a whole Portal pair), `PS` (Splitter), e.g. `["PB", "PM", "PA"]`. Queue codes carry no direction or digit: mirrors are dealt as `/` (RULE-PC-22) and portal pair digits are assigned at placement. When the list runs out, there are no more pieces. Levels may also start with pre-placed pieces in their layout. Designing levels around a fixed piece list is what makes them puzzles. (RULE-PC-21)
- Mirrors are dealt as `/`. The player rotates them. (RULE-PC-22)

## 8. Abilities
- One ability is **equipped per run**. There is no picker before a run: the Core, a level node, Next and Retry go straight in with the last ability used (Power Shot at first; a newly unlocked ability becomes the one used, so the player sees it straight away). **Swap in game:** on the run's first turn (turn 1, or 10 / 25 for Endless Medium / Hard), before the first shot, while aiming with no ability armed or bought, a dashed "⇄ <Name> / tap to swap" chip sits beside the ability button (in the buy chip's place) when more than one ability is unlocked; each tap moves to the next unlocked ability (Power Shot → Shockwave → Pierce → Power Shot), restarting the same run (same seed, so the same board; a placed piece stays) with it and remembering it for the next run. (RULE-ABL-01)
- **The ability explains itself in game:** when the meter is full, a callout over the ability button (it lets touches through to the piece card under it) reads "<Name> ready · tap: <effect>" (Power Shot: "×3 damage next shot", Shockwave: "clears the 2 lowest rows", Pierce: "next shot pierces blocks"); while armed it reads "<Name> on · <effect>". Neither shows while balls fly. (RULE-ABL-06)
- The **meter** fills by 1 per point of damage balls deal directly to blocks, overkill included (a 1-HP block hit for 3 adds 3). Laser, bomb, ability, and Golden Core damage don't count. (RULE-ABL-02)
- The meter is full at `charge ≥ 10 × ballCount` and caps there. It's shown as a progress ring around the ability button. (RULE-ABL-03)
- Activation is allowed only in AIMING with a full meter, and resets the charge to 0. (RULE-ABL-04)
- **Buying an ability:** while the meter isn't full, a coin chip next to the ability button buys one use right now for **15 coins, +10 for each earlier buy in the same run** (15, 25, 35, 45, 55), **at most 5 per run** (`MAX_ABILITY_BUYS`; a sixth buy is refused with `BUY_LIMIT` and the chip goes away for the rest of the run, so coin packs can't buy unlimited help on the Game Center boards, QA-T3-08). Stored free power-ups (RULE-META-10) are spent through the same chip and count toward the 5. A bought use leaves the meter as it is. While the meter is full nothing can be bought (a free use is waiting). Same rules otherwise (AIMING only, not while one is armed). Works in Endless and Levels. (RULE-ABL-05)

| Ability | Unlock | Effect | Rule ID |
|---|---|---|---|
| Power Shot | Start | Next shot: **triple damage** (3 per hit instead of 1, plus booster bonus), also for lasers those balls trigger | RULE-ABL-10 |
| Shockwave | Clear level 10 | Immediately destroys every block (Steel included) in the **two lowest rows** that contain a block. Bombs explode. Pickups, pieces, and the Core are untouched | RULE-ABL-11 |
| Pierce | Clear level 30 | Next shot: balls pass through non-Steel blocks without bouncing, damaging each block once per entry **for 2 damage** (plus booster bonus); lasers those balls trigger deal the same. They still bounce off walls, the ceiling, Steel, bumpers, and mirrors | RULE-ABL-12 |

## 9. Modes
### 9.1 Endless — survive
- Start (Easy): turn 1, 1 ball, `launchX = 450`, meter 0, one generated row placed at row 1, and a fresh piece bag. (RULE-END-01)
- **Difficulty** (picked on Home, remembered): **Easy** is the start above. **Medium** starts on turn 10 with 10 balls and 4 rows already on the board; **Hard** starts on turn 25 with 25 balls and 6 rows. The pre-filled rows are the generator's rows for the turns before the start (oldest and weakest lowest, the start turn's row at row 1), drawn in turn order, so they look like a run in progress. From there everything follows the normal rules, so it keeps getting harder. Each difficulty keeps its own best and its own count of runs played (Home shows the chosen difficulty's). (RULE-END-05)
- **Continue:** when an Endless run is lost, the results screen offers **Continue** for 50 coins, then 100, then 200 in the same run (three at most). Continuing removes everything in rows 9–11 (the two bottom rows and the kill row; no bomb blasts or bonus balls), then the lost turn finishes as if it had survived (new row, +balls, next turn) and play goes on. A continued run is still one run: its later loss counts no second run and only adds the coins earned since. Levels have no continue (Retry is free). (RULE-END-06)
- Each END_TURN spawns a new row at row 1 for turn `turn + 1`. **Row 0 stays empty in Endless**, so balls can always get over the top of the stack and work along the ceiling. (RULE-END-02)
- **Score = the turn number on which you lost.** The personal best is saved, per difficulty. (RULE-END-03)
- End-of-run coins = `floor(score / 5)` + 2 × coins collected (Golden Cores included); the HUD counts Endless pickups double as they land. (RULE-END-04)

**Row generator** (`spawnRow(turn, rng)`). All randomness comes from the run's seeded RNG, drawn in exactly this order:

| Rule ID | Rule |
|---|---|
| RULE-GEN-01 | Block count k = clamp(randInt(2, 4) + floor(turn / 20), 2, 6) |
| RULE-GEN-02 | Choose k distinct columns (Fisher–Yates over [0..8], all 9 columns, take the first k) |
| RULE-GEN-03 | Base HP = turn. Each block independently has probability p = min(0.10 + turn/400, 0.35) of being "heavy" (HP = 2 × turn) |
| RULE-GEN-04 | Exactly one +1 ring in a random empty column |
| RULE-GEN-05 | If the turn is a multiple of 10: a Golden Core in a random empty column (if any) |
| RULE-GEN-06 | With probability 0.25, a coin in a random empty column (if any) |
| RULE-GEN-07 | From turn 10, with probability 0.15, a laser (H/V/X equally likely) in a random empty column (if any) |
| RULE-GEN-08 | Per-block type roll, blocks in the order their columns were chosen, first match wins: Steel 4% if turn ≥ 25 and no Steel in this row yet; Bomb 6% if turn ≥ 15; Cluster 5% if turn ≥ 20; Moving 5% if turn ≥ 35 (direction 50/50); Triangle 15% if turn ≥ 5 (orientation uniform); otherwise Square. Each eligible type is one independent `chance(p)` draw, in that order |
| RULE-GEN-09 | "HP" means the value rolled in RULE-GEN-03. Bomb HP = `ceil(1.5 × HP)`. Triangle, Cluster, and Moving use HP unchanged |

Difficulty targets (checked by the bot nightly): median bot survival 60–140 turns; under 5% of runs end before turn 15.

### 9.2 Levels — Target Core
- Each level is data: starting ball count, rows (top to bottom), `startRow` (the board row where the **bottom** level row starts; default 4), the piece queue, and star thresholds. (RULE-LVL-01)
- Start: turn 1, the level's ball count, `launchX = 450`, meter 0, the level's piece queue. Rows that don't fit above row 0 start hidden (off-board). (RULE-LVL-01)
- No new rows spawn. All rows advance each turn, so hidden rows scroll in. (RULE-LVL-02)
- You win by sinking the Core (RULE-CORE-02) and lose by RULE-TURN-04. (RULE-LVL-03)
- **Stars** by turns used: ≤ `par3` ⇒ ★★★, ≤ `par2` ⇒ ★★, otherwise ★. (RULE-LVL-04)
- Best stars and best turns only ever improve. (RULE-LVL-05)
- Level n+1 unlocks when level n is cleared. A save whose newest level was cleared while it was the last level opens the next one as soon as an update ships more. (RULE-LVL-06)
- First-time coins per star tier: 1★ = 5, 2★ = +5, 3★ = +10 (max 20 per level), plus coins collected, which are paid on every win, replays included. (RULE-LVL-07)
- Failing costs nothing, and Retry is one tap. (RULE-LVL-08)
- Only Endless runs are resumable. A level run is never saved as the active run (so it can't replace an Endless run in progress); leaving a level with Back to menu drops it. (RULE-LVL-09)
- The HUD title reads "Level n · Turn t". Each tutorial level has a short title naming what it teaches, shown on its node and on the results screen. Chapter levels (201–500) are titled by chapter and place in it, e.g. "Steel Maze 3"; 25–200 read "Level n".

**Cell codes** (one string per cell, 9 per row):

| Code | Meaning |
|---|---|
| `.` | Empty |
| `S12`, `TNE12`/`TNW12`/`TSE12`/`TSW12`, `B12`, `X`, `C12`, `M>12`/`M<12` | Blocks (number = HP) |
| `+`, `$`, `LH`, `LV`, `LX` | Pickups |
| `K` | Core |
| `G` | Golden Core (Endless only; never in level files) |
| `PB`, `PM/`, `PM\`, `PD`, `PS`, `PA1`…`PA9`, `PZ1`…`PZ9` | Pre-placed pieces (portal pairs share a digit) |

**Tutorial path (hand-authored, levels 1–24):** L1 open shot at the Core · L2 bank shot past Steel · L3 Bumper · L5 rings · L6 Mirror · L8 Triangles · L10 Shockwave unlock · L12 Booster + lasers · L15 Bombs · L16 Portals · L18 Steel maze · L20 Cluster · L24 Splitter. The rest of 1–24 mix those ideas (break through, hidden rows, lanes, laser cross, ring run, chain reaction, pre-placed help, deep Core, two locks, everything at once). Levels 25+ are generated by `tools/levelgen` (Tech Spec §9); v1 ships **500**. 25–200 use the original curves (more rows, balls and HP; bot target capped at 10 turns; 101–200 added after the 0.7 playtest). **201–500 come in 12 chapters of 25**, each with a twist on the mix and one piece it always deals: Steel Maze (more Steel, Mirror), Bomb Field (Bombs, Bumper), Prism (Triangles, Mirror), Laser Grid (laser pickups, Booster), Lockdown (one lane into the Core, Portal), Swarm (Clusters, Splitter), then the same six again as Iron Vault, Powder Keg, Glass Angles, Crossfire, Deep Lock and Hive. Their size grows slowly (14 → 16 rows, 28 → 40 balls, HP 123 → 183), so the challenge comes from the twists rather than bigger numbers. Levels 1–200 never change when levels are added, so progress and stars stay valid. (RULE-LVL-10)

## 10. Screens, UX, and TV
### 10.1 Phone (portrait)
Designed at **440 × 956 pt** (iPhone 16 Pro Max), scaling down to 375 × 667 (iPhone SE). iPad and other window sizes follow §10.4.

| Screen | Contents |
|---|---|
| Boot | **Ricochet Wordmark intro** (§10.1a): from the very first frame, in Midnight colors, the title and the floating blocks pop in, a ball launches from below and ricochets off a block, the "o", another block and the "c"; every hit lands with a hit-stop, sparks, a shake and damage (blocks dent and count down, letters dent and the word ripples) while the ball and the Core charge up; then it sinks into the Core, which ignites with shockwaves while its rings and orbits burst out, and the whole scene glides onto Home's own Core and title. About 1.45 s, then 0.5 s of handoff; if the game is still loading it keeps pulsing until it's ready |
| Home | **The Core** hero: the title, then a large pulsing Core in the theme accent inside slowly counter-rotating dashed rings, with glowing balls visibly orbiting it (each with a short comet trail) and six tilted blocks floating around it whose numbers pulse bigger and smaller. Tapping a floating block knocks 1 off its number with a punch; at 0 it pops and comes back with a new number. **The orbits play along** (Parth's pick 2026-12-11, concepts C + D): flick along an orbit and it whips round faster in that direction, then eases back to its own speed over about 2 s; flick against it and it spins backwards for a moment before springing back. Tap an orbiting ball and it pops with a spark ring and nudges its orbit forward, with a light haptic tick (a flick ticks too). While menu music plays, the dashed rings flash and the Core kicks on every beat of the playing track, in time with it, and a soft shockwave rolls out from the Core on the first beat of each bar; with music off they keep their slow spin and 2.4 s pulse. How the orbiting balls look follows the equipped ball, with no setting (Parth's pick, 2026-12-11): with the **Classic** ball they are the small glowing balls with comet trails in the theme's ball colour; with any other ball skin they wear that skin and the equipped trail, the leading ball bigger so the skin reads, and after equipping a different ball or trail each orbiting ball pops into the new look with a spark the next time Home shows. Both looks get all the touch and beat effects. Stats pop in one after another. Tapping the Core starts **Endless** ("Tap the Core to play"), at the difficulty chosen in the **Easy / Medium / Hard** switch right under that line (RULE-END-05): a segmented track whose glowing thumb slides to the pick, tinted per difficulty (Easy in the theme's light block shade, Medium in the accent, Hard in the danger red), with one, two or three pips under each name. Tap a name, or drag the thumb along the track: it keeps the point where the finger grabbed it (no jump), stretches a little with speed and glows while held, rubber-bands a few points past either end, recolours and ticks (light haptic) as it passes each name, and on release springs onto the pick; a quick flick carries it on to the next name. Under Reduced motion it moves without the stretch or spring. "Resume run" pill when a snapshot exists, on its own row with the same clear gap (about 18 pt) above and below it, so it never touches the tiles; on a phone the orbit gives up a little height while the pill shows to pay for that row. Under the Core, two big labelled tiles side by side: **Levels** (map icon, the next level to play as "Level n" and the star total) opens the level map, and **Shop** (bag icon, "New looks" on one line, the coin balance) opens the Shop; VoiceOver reads each tile with what it shows ("Levels, level 3, 7 of 1500 stars", "Shop, 100 coins"); Levels is tinted in the theme's block colours and Shop is an accent card (accent fill, the accent's label colour, its icon and coin badge inverted), both with an accent glow and a light sheen that sweeps across them every few seconds. **Settings** is a labelled gear button in its own top bar above the title, at the right, so it never overlaps the title on any phone size or notch. When the player is signed in to Game Center (iPhone/iPad, §13 RULE-META-12), a round trophy button sits left of it and opens the Game Center leaderboards: an accent coin (accent gradient, the accent's label colour for the trophy, an accent glow) that pops in when the player signs in and catches a light glint every few seconds (no pop or glint under Reduced motion); VoiceOver reads it as "Game Center leaderboards". A slim stats strip sits a clear gap below the tiles: two chips side by side, each an icon badge with the number and its small label on one line: the best turn for the chosen difficulty (trophy, "Best turn · Medium") and runs played at that difficulty (loop arrow, "Runs · Medium"). Coins are not repeated there (the Shop tile shows them). All of this motion stops under Reduced motion. Everything follows the selected theme (§11.1) |
| Level Map | Vertical winding path climbing from level 1 at the bottom, in the same style as the Core home. A glowing trail links the nodes: solid in the theme accent up to the newest unlocked level, dashed and marching beyond it. Each level is a tilted block in the theme's block colors (cycling through the four ramp shades) with its number; cleared levels show gold stars under the block, and 3-star levels shine. The newest unlocked level, while not yet cleared, is a mini Core (pulsing ring, orbiting ball) with a callout showing its title and "Tap to play" (once the last level is cleared it shows its stars like the rest); the map scrolls to and focuses it. Locked levels are dim dashed outlines with a lock and can't be focused or tapped. A sticky header shows the star total ("n / max") with a progress bar, and faint particles drift behind the path. Nodes rise in one after another on entry. All of this motion stops under Reduced motion. A level runs straight away (RULE-ABL-01) |
| Game | **Top HUD:** pause, mode + turn/level, coins earned this run as "+n" with the coin icon (VoiceOver: "+3 coins this run"; the wallet is on Home and in the Shop; never a "$"), balls ("1 ball", "5 balls"). **Board.** **Piece tray** (above the bottom bar, a VoiceOver region named "Pieces"): a raised dock holding the active piece card and the next 2. The active card is large, outlined and glowing in the accent, gently breathing, with the piece's name ("Mirror") and an up-arrow "Drag to board" cue beside it whose arrow nudges toward the board; the whole chip (card, name and cue) is the drag handle; the next 2 are smaller cards under a "Next" label. While balls fly the dock dims and the cue hides. Drag the active piece onto the board; tap a placed mirror to rotate it; drag a placed piece back to the tray to take it back. **Bottom bar:** ball count at the launch point, ability button with meter ring (left) and, while it isn't charged, a coin chip that buys a use (RULE-ABL-05; disabled when coins are short); while aiming, the **Fine aim** scrubber in the middle (ruler, needle, angle readout) and a **Fire** button (right) (RULE-AIM-07); fast-forward + recall (right, while resolving). From the second turn on, while aiming, a **⟲ Rewind chip** with its price sits after the ability's chips and opens the Rewind confirm card (RULE-TURN-08); after a rewind the last shot shows as a faint red ghost path and the Fine aim label reads "Last n°". Left-handed setting mirrors the bars |
| Pause | A card in the Run over style over the dimmed board: a "Paused" kicker, a glowing accent ring holding the pause bars, the run under it ("Endless · Turn 34" or "Level 12 · Turn 3"), then a big **Resume**, two icon tiles side by side (**Restart** with a confirm card: the same mode, difficulty and ability as this run; **Settings**) and a full-width **Back to menu** row with a home icon (returns Home; Endless keeps its snapshot). The confirm card has a warning ring, "Restart this run?", "This run's progress is lost." and Restart / Cancel side by side. The card rises in (no motion under Reduced motion) |
| Results | Win ("Core sunk!"): level and title, stars, turns, coins won, any unlock ("Shockwave unlocked!"), Next / Retry / Map. Lose (Level): reason ("Crushed" or "Core lost"), Retry / Map, and above them, while one is on offer, **⟲ Rewind last turn · *price*** (RULE-TURN-08; disabled with "Need n more" when short). Lose (Endless), "Run over": a hero card with the turn reached as a big number inside a glowing ring, a "New best!" ribbon when it is one, and two chips under it (best turn, "+n coins" earned, RULE-END-04). Below it, when a continue is on offer, a separate **Keep going?** card outlined in the accent: the player's coin balance at its top right ("You have" and the coin count, so the choice is informed), "Clears the bottom rows and keeps your run going.", a big **Continue · 50** button (disabled with "Need n more" when short; gone after three continues, RULE-END-06) and, when an ad provider is available, **Watch an ad · +25** under it (RULE-META-06). While a Rewind is on offer (RULE-TURN-08) the card also has **⟲ Rewind last turn · *price*** ("Go back to before your losing shot."), and the card shows for it alone once the continues are used up. Last, **Play again** and **Home** side by side (Play again is the main button when there is no continue). Keyboard, remote and VoiceOver focus starts on **Play again**, never on the paid Continue (one step up), so a Fire/Select press held over from the run can't spend coins. The cards rise in one after another and the number pops in (no motion under Reduced motion) |
| Shop | Header with Back and the coin balance (a coin chip in the accent). Tabs: **Balls**, **Trails**, **Themes**, **Coins** (real-money packs, the Supporter pack and Restore purchases, §13). Each item is a card in the Core-home style: a live preview (the ball skin, a short streak in the trail's colors behind a ball, or a mini board swatch of the theme's background, ramp and accent), its name, and its state: price on a **Buy** button, **Equip** once owned, **Equipped** (checked) when in use. When the balance is short, Buy is disabled and reads "Need n more". Buying spends the coins and equips the item at once. Cards rise in one after another on entry and the equipped preview gently bobs; all of this stops under Reduced motion. Everything follows the selected theme (§11.1) |
| Settings | A header with a round Back button and the title, then grouped cards in the Core-home style, each row with a small coloured icon tile in the theme's block colours. **Game feel:** Sound effects and Music (both default **off**, each with a 0–10 volume slider row under it, §14; while its sound is off a slider is disabled and drawn grey, track fill and knob, instead of in the accent), Haptics (default on), Reduced motion and Left-handed HUD as sliding switches (the knob glides and the track fills with the accent), Aim guide as a Short / Long pill; like the switches, tapping anywhere on the row flips it. **Text size** (A / A+ / A++ = Standard, Large, Larger; tapping the row steps through them) enlarges every menu by 1, 1.15 or 1.3× on top of the UI scale (§10.4); on iPhone and iPad the system Text Size (Dynamic Type) applies instead when it asks for more, up to 1.3×. Home takes at most the Large step (its text is already big and it must fit an iPhone SE), and in game only the smallest labels grow (Fine aim, Next, Drag to board) so the strips keep their size. Pinch zoom stays off: the board is all gestures. **Theme:** each theme as a mini board preview card (its background, four ramp blocks and the accent ball), the current one ringed in the accent with a check. Contents in full: Sound effects (+ volume), Music (+ volume, Music track picker), Haptics, Aim guide (Short/Long), Reduced motion, Left-handed HUD, Text size, Theme (the four built-in themes plus any bought in the Shop; default **Midnight**, see §11.1), Left-handed HUD, then a **Save** group: **Export save** (shows the save code in a read-only box with **Copy**), **Import save** (paste a code, **Import**; the page says "It replaces your levels, stats and items. Your coins stay on this device." because a code never moves coins (RULE-META-17); a bad code says why and changes nothing: "That code is damaged", "That isn't a Bounceback save code", "That code is from a newer version of the game", "That code didn't work. Check you copied all of it."), **Reset progress** (two confirmations, RULE-META-04; the second says "This can't be undone. Your *n* coins go too, bought coins included. They can't be restored. Settings are kept."). Reset or Import from Settings opened in Pause ends the run in progress and closes to Home (the run belonged to the old save; an Endless run stays resumable if the save kept it). A **Help** group has **Replay tour**, which shows both first-time tours again (Home's at once, the game's on the next run). A **Game Center** group after Help (iPhone/iPad only, §13 RULE-META-12; hidden where Game Center doesn't exist): signed in, a row with "Signed in as" over the nickname, its trophy tile in the accent like Home's button, and "Leaderboards" before the chevron opens the leaderboards, and an **Achievements** row opens the achievements; signed out, one muted row reads "Not signed in, use the Settings app" (not a button: GameKit offers its sign-in only once per launch, so the Settings app is the way back in, and the game picks the player up when they return). Export save, Import save, **Privacy**, **Credits** and Licences open as pages inside Settings with the same header as Settings (round Back chevron and the title) and their content in the same rounded cards; each card pops in (not under Reduced motion). Privacy shows a summary card, then the policy's points as one list card with a shield icon per row (the same text as `PRIVACY.md`: no accounts with us and Game Center optional, no internet use by the game, purchases through Apple, no analytics, tracking or ads, data on the device and its backups, Export save) and a **Full privacy policy** link that opens the public policy in Safari. Credits is a **creator card** (UI-58, UI-59, Parth's pick of four concepts on 2026-12-11): a holographic "1 of 1" collectible card of the game's maker, one button, with "Drag to tilt · Tap to flip" under it. The front has a **Legendary** pill and "1 / 1", an art window (the theme sky, the Core with three orbiting balls, tilted blocks in the ramp colours), **PARTH PATEL** in the display font, "Creator · One-person studio", six stat tiles that count up with an accent bar over 0.9 s when the page opens (Levels, Balls, Trails, Themes and Songs, counted from the content catalogs so they stay true as content grows, then "1 Developer") and an ability line, "Solo Run. Designs, codes, tests and scores every level. Never splits the credit." A foil sheen sweeps across it as it tilts. Tap or Select flips it (0.6 s turn) to the back: the Core mark, Bounceback Core, "Card #001 of 001", each role (Game design, Code and physics, Levels, Art, balls and trails, Sound and music, Testing) credited to Parth, then the tools and font credit and a thank-you to the playtesters. The card drops in with one spin when the page opens and sways gently while idle; dragging it tilts it up to 18° each way and it springs back on release. Under Reduced motion it doesn't drop, spin, sway or tilt, the stats show their totals at once and the flip is a quick crossfade. Under the card Credits has an **Open-source licences** row that opens a Licences page: every bundled package and the Fredoka font with its licence and copyright, and each licence text once (Back returns to Credits). Version at the bottom under a small Core mark |

### 10.1a Boot intro ("Ricochet Wordmark")
Picked by Parth 2026-12-10 over Core Ignition (the Core builds Home in place) and Bank Shot (the icon comes alive); mockups in the project files, `loading-screen/`. The native launch screen stays plain Midnight navy (REL-06); the intro is drawn by the page itself, so it starts the moment the web view paints, before the game's code has loaded, and hides that loading time. It is laid out in Home's own Core stage, so it fits every phone and iPad size.
- **0–0.3 s:** "Bounceback" bounces in letter by letter above where the Core will be, the six floating blocks pop in around it, and a dashed halo marks the Core's spot.
- **0.06–1.05 s:** a ball (with a short trail) launches in from the lower right and ricochets: off block 6 (0.31 s), up into the "o" (0.54 s), across to block 15 (0.74 s), up into the "c" (0.89 s) and down into the Core (1.05 s), speeding up as it goes. Every hit lands (Parth: make each hit felt, not just the Core):
  - **Hit-stop:** the ball pauses 40 ms on each contact and squashes flat against it, then stretches away.
  - **Impact:** a ring and eight streak sparks burst off the surface (white off blocks, amber off letters) and the whole scene gives a small shake toward the hit.
  - **Blocks take damage:** the block is dented away from the ball (squashed, pushed and tilted), flashes white, and its number ticks down with a pop (7 → 6, 16 → 15, so it ends on Home's numbers).
  - **Letters take damage:** the letter is punched up and squashed, flashes amber, and a ripple runs through the rest of the word, fading with distance.
  - **Charging:** each hit charges the ball (it grows and gains an amber glow) and the Core's spot (its glow steps brighter and pulses), so the hits build toward the final dive.
- **1.05–1.5 s:** the Core ignites: a white spark, the disc, ring and plate pop out with an overshoot, two shockwaves ripple out (with a bigger shake), the three dashed rings spring out and the orbit balls whip in from a fast spin to their normal orbit.
- **Handoff (from 1.45 s, once Home is ready):** the scene and title glide and scale onto Home's own Core and title (any screen size or orientation) while the navy backdrop fades and Home's tiles and stats rise in; then the intro fades away in 0.16 s. In Midnight the switch is invisible; in other themes it is a short color crossfade. The orbits, floating blocks and the Core's pulse run on the same clock as Home's (the clock starts when the intro's loops start), so they don't jump.
- If loading takes longer, the finished scene keeps pulsing until Home is ready. If loading fails, the intro still fades away by itself after 8 s.
- Taps during the intro do nothing until the handoff starts; from then on Home takes them.
- **Reduced motion** (iOS setting): the intro shows the finished scene without motion (no ball) and fades into Home. With only the in-app setting on, the intro fades away as soon as the game has loaded (the page can't read the save before then).
- Sound: in the iPhone/iPad app, audio starts by itself at launch when Sound effects or Music is on, and the startup chime plays as Home appears (§14). The web build can only start audio after the first tap.

Placement feedback: valid cells highlight while dragging; invalid drops snap back. The aim guide always reflects the tentative placement.

**Screen transitions:** every screen change is a quick 200 ms crossfade instead of a cut: the new screen is ready underneath at once and the old one fades away on top of it, with no zoom, bounce or delay before you can tap. Opening Pause slides its panel up from the bottom over a fading backdrop. Screens never replay their entrance animations after the first visit in a session (the title drop, stat pops and level nodes rising in play once), and their looping motion (orbits, rings, pulses, the map trail) keeps its phase when you leave and come back, exactly to the frame, so returning to Home never restarts or nudges the orbits; however long Home stays open, the orbits keep one continuous, even spin. Reduced motion turns the crossfade and all of this motion off.

**Button feel:** every button reacts to the finger. Pressed, it sinks to 94% and brightens a little; released, it springs back with a small overshoot (about 200 ms), so a tap that opens a screen still shows it was pressed. Tilted buttons (map nodes) keep their tilt. Settings rows are the exception: a full-width row doesn't shrink inside its card; instead a rounded highlight in the accent fills the row, its icon tile dips and springs back, the chevron nudges right and a switch's knob stretches as it slides. Reduced motion keeps only the brightness change.

**First-time tours:** the first time the app opens, Home runs a short tour. A spotlight dims everything else and rings one thing at a time with a tip card underneath (step dots, **Next**, **Skip tour**): 1) the Core: "Tap the Core to play Endless. Break blocks before they reach the bottom."; 2) Levels: "200 puzzle levels. Sink the ball into the hidden Core."; 3) Shop: "Spend coins on balls, trails and themes."; 4) Settings: "Sound, haptics, themes and your save live here." (the last button reads **Let's play**). The first time a game starts (Endless or a level), a coach teaches the controls without blocking the board: 1) a ring around the piece card and a ghost finger that drags it up onto the board: "Drag your piece onto the board. It changes how the balls bounce."; this step moves on by itself once a piece is placed; 2) a ghost finger dragging up from the launch point: "Drag on the board to aim, then let go to fire."; moves on once the balls are fired; 3) a ring around the ability button: "Hits charge your ability. Tap it when the ring is full, or buy a charge with coins." (**Got it**). **Skip tour** ends either tour. Each tour shows once (it's saved); Settings › Replay tour shows them again. Reduced motion: no ghost finger or pulsing ring; the spotlight and cards still show.

**Interruptions:** backgrounding pauses and saves. Returning shows the Pause overlay; it never auto-resumes into a moving turn. A shot that was in flight when the run was left is finished on Resume (RULE-TURN-07). If something goes wrong while playing, the turn is reset with a "Turn reset" toast; if it keeps going wrong, a small "Something went wrong" banner offers Reload, and if the game can't start at all (for example no WebGL), a "couldn't start" screen says why and offers Try again.

### 10.2 TV layout (Google TV, landscape — post-v1, designed now)
- 1920×1080 reference. The board is centered and fills the height inside a 5% overscan-safe margin. The **left panel** shows mode, turn, balls, coins, and the ability meter. The **right panel** shows the piece queue and a controls legend. The theme background fills the whole screen, with no black bars.
- Text at least 24 px at 1080p. Every focusable control has a visible focus ring.

### 10.3 Remote and controller input (TV; also works on phones with a controller)
| Context | D-pad remote | Game controller |
|---|---|---|
| Aim (default focus during AIMING) | ◀ ▶ rotate aim 0.5° per press; hold = repeats, accelerating to 3° steps after 400 ms | Left stick sets the aim directly (snapped to the table); bumpers fine-tune |
| Fire | Select (OK) | A |
| Place a piece | ▲ enters **place mode**: a cursor appears on the board; D-pad moves it, Select places, Select on a placed mirror rotates it, Back leaves place mode | X enters place mode; left stick/D-pad moves; A places; Y rotates |
| While resolving | Select toggles fast-forward; ▼ (held 0.5 s) recalls | RT = fast-forward, B (held) = recall |
| Ability | ▲ ▲ (double press) on the ability button, or focus it from the left panel | Y |
| Pause / back | Back | Start / B |
| Menus | Standard focus navigation; every control is reachable by D-pad, volume sliders, text fields and links included; ◀ ▶ on a focused slider move it one step | Same |

Keys typed into a text field (the Import save box) belong to the field: Backspace, Space, Enter and the arrows edit the text and never act as Back, Select or Nav. Escape still goes Back.

### 10.4 iPad and other window sizes (all four orientations)
The iOS app is universal: iPad is a first-class target next to iPhone. iPhone stays portrait. iPad turns to all four orientations and also runs in Split View, Slide Over and Stage Manager windows of any size, so the layout is a pure function of the window (and its safe area) and re-lays out live on every rotation or resize, mid-run included; the run itself never changes.
- **UI scale.** Bigger windows get bigger controls: `uiScale = clamp(min(w / 600, h / 680), 1, 1.3)` (w × h = the safe area, rounded to 0.01). Phones and narrow iPad windows stay at 1. Menus (Home, Level Map, Shop, Settings, Results, Pause) are drawn at that scale, and the game's HUD, piece tray and bottom bar grow with it (64 / 84 / 96 pt × scale).
- **Tall windows (portrait iPad, narrow split views, every phone): the stack.** The phone layout (§10.1): HUD on top, board, piece tray, bottom bar. On a scaled window the HUD, tray and bar form one centered column the width of the board (at least 440 pt × scale), so the controls stay under the board instead of stretching to the screen edges.
- **Wide windows (landscape iPad, desktop browser): the side column.** The board fills the height (16 pt margins) and one control column stands beside it with the same pieces as the phone: the HUD at its top, the piece tray and bottom bar (ability, fine aim, Fire) at its bottom, level with the board's bottom edge. The column sits on the right, or on the left with Left-handed HUD, and is 360–440 pt × scale wide; board and column are centered as a group. It is used whenever it gives a board at least 5% bigger than the stack.
- **Breathing room.** On scaled windows the board keeps a gap of at least 14 pt × scale to the HUD above and to the piece tray below (in the stack), so the tray's glowing card and the ball count at the launch point never touch. Phones split whatever spare height they have the same way, up to 12 pt, and always keep at least 6 pt above the tray (iPhone SE).
- **Wide menus.** Menus use the extra width: when the Settings list has at least 860 pt (× scale) of room, as on a landscape iPad, its groups sit in two columns (Game feel beside Theme, and so on) with the version mark across the bottom; the Shop grid widens to 760 pt and so fits 4–6 cards per row.
- **Tray beside the board.** In the side column the piece tray's dock sits at the column's inner edge, next to the board, so dragging a piece onto the board is a short drag.
- **Short phones (iPhone SE).** On windows under 700 pt tall Home's Core and orbit shrink (to a third of the height) and the title a little, so "Tap the Core to play" clears the orbit and the stats strip keeps at least 16 pt above the bottom edge.
- **Landscape Home.** In a wide window Home is two halves: the Core, its orbits and "Tap the Core to play" on the left (bigger than in portrait), and the title, difficulty switch, Resume, the Levels / Shop tiles and the stats chips stacked on the right with even 20 pt gaps; Settings stays top right.
- Board, pieces and balls keep their exact world size (9 × 12 cells); only the drawing scale changes, so a run plays the same on every screen.

## 11. Feel ("juice") — reduced or disabled by Reduced motion
With Reduced motion on: recall, landing and row slides are instant, the guide dots stand still, pickups don't breathe, bumpers don't squash, and there is no screen shake or particles (flashes and beams still show briefly); the Core vanishes at once, a lost board turns grey at once, and the results show without the finale hold. Satisfying feedback is a core goal: every trigger gets a visible burst, and the strong ones a shake and a haptic.
| Event | Feedback |
|---|---|
| Ball hits block | Block scale pulse 1.0→1.06→1.0 (80 ms), tick SFX |
| Block destroyed | 8 square shards in the block's color fly out and fade (360 ms), pop SFX, light haptic (at most one every 90 ms) |
| Pickups on the board | Each pickup breathes (scale ±8%, about 1.4 s, phase offset per pickup) over a soft glow in its color. Ring: thick ring with a "+" inside. Coin: big gold disc with a shine. Laser: bright diamond with arms, plus faint dashed guides across its whole row/column so its reach is visible before it fires |
| Ring collected | Expanding ring burst + 10 sparks, a floating "+1" (600 ms), ring SFX, light haptic |
| Coin collected | Gold sparkle burst + floating "+1" in coin color, coin SFX, light haptic |
| Laser fires | Full-length beam with a white-hot core and wide glow (320 ms), sparks along the beam, small screen shake, laser SFX, medium haptic |
| Bomb explodes | White flash on the 3×3 area, expanding blast ring, 16 shards, strong screen shake, boom SFX, medium haptic |
| Splitter / Cluster bonus ball | Spark burst where the new ball appears, split SFX |
| Bumper hit | Bumper squash: wider and shorter for 60 ms (up to 15%), boing SFX |
| Portal travel | Quick fade-out at the entry, fade-in at the exit, with a short trail |
| Booster | Ball tints brighter and grows slightly per bonus level; a ring burst and sparks at the ball, boost SFX, light haptic |
| Ability activated | Full-board flash in the accent color, screen shake, ability SFX, medium haptic |
| **Core sunk** | The board flashes in the Core's color, the Core shrinks to nothing (500 ms) while a ring flash grows out of it with 16 sparks, triumphant SFX, medium haptic. The finished board holds for 700 ms before the results (the balls stop with the run) |
| Danger row | Nothing extra while safe (no permanent line). While a lethal block or the Core sits in row 10 (the next advance puts it in the kill row): its cell glows red with a red outline, a red band and a dotted red line cover the bottom two rows, the screen edges get a red vignette, a "Danger" banner shows above the board, and a warning haptic plays once at the start of that turn. Everything pulses about once a second; Reduced motion keeps it steady |
| Lose | The board drains to grey over 400 ms and holds for 650 ms before the results. Nothing can pause the run during this finale. A Continue (RULE-END-06) brings the colour back at once |
| Ball flight | Balls are drawn between simulation ticks (interpolated), so flight looks smooth on 60 Hz and 120 Hz screens |
| Recall | Every in-flight ball glides back to the launch point along a straight path, eased in and out (420 ms, up to 120 ms stagger between balls), fading in the last fifth. The board doesn't jump: the row advance plays as the slide below |
| Ball lands | The landed ball slides along the floor to the next launch point (200 ms, ease-out) (RULE-LAND-02) |
| Rows advance | Blocks, pickups and pieces slide down one row (240 ms, ease-out) instead of jumping |
| Aim guide | Dots march slowly along the path (60 units/s) and shrink and fade with distance; a faint line under the dots; a ring in the theme accent at each bounce point; a hollow ghost ball at the end of the path. Theme colors only (guide = piece color, rings = accent) |

**Visual style:** clean and readable, with big numbers. Every color comes from the selected theme (§11.1). Block color comes from the theme's 6-step ramp by HP on a log scale (1, 2–3, 4–7, 8–15, 16–31, 32+), so a block's color never changes while its HP stays the same, and the HP number is always shown. Pieces have distinct shapes, so color is never the only signal. Each theme keeps one accent color for what matters most: the Core, the active piece, the combo badge, and the danger row. **Font: Fredoka** (rounded, SIL Open Font License), bundled with the app in weights 500, 600 and 700 (no network), for all UI text and the board's numbers (block HP, ball count, floating "+1"s); the Origami Dusk theme keeps its serif titles. Its license ships with the app and Settings › Credits names it.

**App icon ("Bank Shot"):** one icon for every theme, in Midnight colors: on a navy background, the dotted aim guide rises to the left wall, bounces, and the ball streaks into the big glowing amber Core, past a Steel block. It says "bank the shot into the Core" at a glance and stays readable at 29 pt. Master: `assets/brand/app-icon.svg` (Release §2.4, REL-05). Picked by Parth 2026-12-06 over The Core, Block B, Breach, Paper Core and Ricochet.

### 11.1 Themes
Four built-in themes, all free and selectable in Settings. Switching updates the board and the DOM UI live, mid-run included. Themes are cosmetic only.

| Theme | Look | Accent |
|---|---|---|
| **Midnight** (default) | Mono: dark navy board, blocks from deep to bright blue as HP rises, soft top highlight and drop shadow, rounded tiles | Amber |
| Sage | Mono, light: pale green board, blocks from light to deep green | Coral |
| Sand | Mono, light: warm cream board, blocks from sand to deep clay | Teal |
| Origami Dusk | Folded-paper pyramids (four lit facets per block) on a dusk gradient, warm multi-color ramp | Gold |

Twelve more themes are sold in the Shop (§13, 300 coins each) and join the same catalog, as six light/dark pairs. All are mono-style like Midnight; Synthwave also gives each piece its own neon color (Bumper pink, Mirror cyan, Booster yellow, Portal violet, Splitter mint) instead of one piece color:

| Shop theme | Look | Accent |
|---|---|---|
| Deep Sea | Dark: inky teal board, blocks from deep to bright aqua | Coral |
| Lagoon | Light: pale aqua board, blocks from light to deep teal | Orange |
| Ember | Dark: charcoal board, blocks from smoky red to bright orange | Gold |
| Peach | Light: soft peach board, blocks from blush to deep rose | Plum |
| Nebula | Dark: deep violet board, blocks from plum to lilac | Mint |
| Lilac | Light: pale lavender board, blocks from lilac to deep purple | Teal |
| Synthwave | Dark: night-purple board on a purple-to-sunset gradient, blocks from violet through magenta to sunset orange, neon pieces | Cyan |
| Cotton Candy | Light: pale pink-to-blue background, blocks from baby blue through lilac to berry pink | Blue |
| Aurora | Dark: midnight-teal board under a northern-lights gradient, blocks from deep teal to pale mint | Violet |
| Arctic | Light: icy white board, blocks from frost to deep glacier blue | Red |
| Evergreen | Dark: forest-night board, blocks from pine to fern | Gold |
| Citrus | Light: lemon-cream board, blocks from lemon through orange to blood orange | Green |

One more theme comes only with the **Supporter pack** (§13, RULE-META-08) and is never sold for coins: **Gilded** (`supporter-gilded`, dark), black and gold under a sunrise glow (a radial bronze-to-black sky), a near-black board with a dark-gold frame, blocks warming from bronze through amber to bright gold (`#3d2c22` → `#ffe9a6`), holo-cyan (`#9ff3ff`) pieces and accent, cream text and gold coins. It is listed in Settings once owned and joins the same contrast rules below. Its sound pack is Glass (§14).

Every theme's HP text keeps at least 3:1 contrast against each ramp color (WCAG large text). UI text keeps at least **4.5:1** (WCAG AA) everywhere in every theme: on the background (every gradient stop), on the cards (`--panel`), on accent buttons and on the red Danger fills. Each theme has text inks for that: `--fg` / `--muted` / `--accent-ink` / `--danger-ink` on the background, `--on-panel` / `--muted-on-panel` / `--accent-ink-on-panel` / `--danger-ink-on-panel` on cards, `--on-accent` on accent fills, and white on `--danger-fill`. Where a theme's own muted, accent or danger colour is too light (or too dark) for text, its ink is the same hue deepened (light themes) or lifted (dark themes) just enough; colours that already read are kept, so Midnight looks as before. Accent buttons keep the accent and pick a dark label where white is too faint (Sage, Lagoon) or deepen the fill slightly (Sand, Lilac, Cotton Candy, Arctic, Citrus). The vivid `--accent` and `--danger` stay for fills, rings, glows and the danger vignette. Origami Dusk's cream cards use dark plum, amber-brown and wine inks, and its dusk sky now ends in a deep sunset rose instead of peach so the cream text reads to the bottom (QA 2026-12-10).

## 12. Balance constants (`src/core/balance.ts`)
| Constant | Value |
|---|---|
| `COLS` / `ROWS` | 9 / 12 |
| `CELL` / `BLOCK_INSET` | 100 / 4 |
| `BALL_RADIUS` / `BALL_SPEED` | 12 / 1440 units/s |
| `TICK_HZ` / `SUBSTEPS` | 120 / 2 |
| `LAUNCH_INTERVAL_TICKS` | 6 |
| `MIN_LAUNCH_SIN` | 0.13917310096006544 (sin 8°) |
| `MIN_VY_SIN` | 0.052335956242943835 (sin 3°) |
| `PICKUP_RADIUS` | 28 (pickups, booster, portal, splitter) |
| `CORE_RADIUS` | 30 (Core and Golden Core) |
| `BUMPER_RADIUS` | 30 |
| `MIRROR_INSET` | 10 |
| `BOOSTER_MAX_BONUS` | 2 |
| `PIECE_QUEUE_VISIBLE` | 3 |
| `PIECE_UNLOCK_TURN` | Bumper 1, Mirror 1, Booster 8, Portal 15, Splitter 25 |
| `GOLDEN_CORE_EVERY` / `GOLDEN_CORE_COINS` | 10 / 3 |
| `AUTO_SPEED_2X_TICK` / `AUTO_SPEED_3X_TICK` | 360 / 960 |
| `TURBO_SPEED` | 4 |
| `RECALL_AVAILABLE_TICK` / `TURN_HARD_CAP_TICK` | 240 / 10 800 |
| `MAX_STEPS_PER_FRAME` | 16 |
| `ABILITY_CHARGE_PER_BALL` | 10 |
| `POWER_SHOT_DAMAGE` / `PIERCE_DAMAGE` | 3 / 2 |
| `SHOCKWAVE_ROWS` | 2 (Golden Core: 1) |
| `SPLIT_COS` / `SPLIT_SIN` | cos 30° / sin 30° as literals |
| `REVIVE_FIRST_ROW` | 9 (continue wipes rows 9–11) |
| `ENDLESS_DIFFICULTY` | easy {turn 1, balls 1, rows 1} · medium {10, 10, 4} · hard {25, 25, 6} |
| `ENDLESS_START_LAUNCH_X` | 450 |
| `ENDLESS_SPAWN_ROW` | 1 (row 0 stays empty) |
| `LEVEL_DEFAULT_START_ROW` | 4 |
| `CLUSTER_DIRS` | (−0.6, −0.8), (0.6, −0.8) |
| `AIM_GUIDE_STUB` | 120 |
| `AIM_TABLE` | 329 unit vectors, 8.0°…172.0° step 0.5°, precomputed literals |

## 13. Economy and cosmetics
| Source | Coins |
|---|---|
| Coin pickup | 1 (2 in Endless) |
| Golden Core | 3 (6 in Endless) |
| Level stars (first time per tier) | 5 / +5 / +10 |
| Endless | floor(score / 5) at run end, plus pickups paid double |
| Rewarded ad (opt-in, when an ad provider is set up) | 25 |
| Supporter bonus (Supporter pack owners, where "Watch an ad" would appear) | 25 |
| Coin packs (real money, below) | 500 – 8,000 |
| Daily streak (RULE-META-10) | 10 / 15 / 20 / 25 / 30 / 40 / 100 + a free power-up |
| Achievements (RULE-META-15, once each, with or without Game Center) | 10 – 100 (the achievement's points; 510 in all) |
| First Game Center sign-in (RULE-META-16, once per device) | 50 |

| Coin sink in play | Price |
|---|---|
| Buy an ability use (RULE-ABL-05) | 15, +10 per earlier buy in the run; at most 5 per run |
| Continue an Endless run (RULE-END-06) | 50, 100, 200 (three per run) |
| Rewind a turn (RULE-TURN-08) | 20, 30, 40, 50, 60 (five per run, Endless and Levels) |

| Shop item | Count at launch | Price range |
|---|---|---|
| Ball skins | 56 (20 color skins + 36 art skins) | 50–750 |
| Trails | 34 (10 dot trails + 24 shaped trails) | 100–500 |
| Themes (light + dark variants) | 12 | 300 each |
| Supporter ball and theme (Prism Opal, Gilded) | 2 | Supporter pack only (RULE-META-08) |

Cosmetics only, and nothing affects gameplay. Defaults: "Classic" ball, no trail, "Midnight" theme. The four built-in themes (§11.1) are free; shop themes are extra. The free Classic ball and "None" trail are owned from the start and are not counted above.

**Ball skins** (the Classic ball is a plain disc in the theme's ball color; skins have their own colors in every theme). Pattern: solid disc, ring (inner disc in the second color), dot (small center dot), half (lower half in the second color), halo (outer ring in the second color).

| Price | Skins (pattern) |
|---|---|
| 50 | Cherry, Lime, Sky, Tangerine (solid) |
| 100 | Bubblegum, Mint Drop (ring); Lemon, Grape (dot) |
| 150 | Beach Ball, Ocean, Sunset, Pine (half) |
| 250 | Eclipse, Frostbite, Magma, Toxic (halo) |
| 400 | Pearl (ring), Obsidian (ring) |
| 500 | Gold (halo), Galaxy (dot) |

**Art skins** are small drawings (the same vector art in the game and the Shop). Most spin as the ball flies (turns per second in brackets); the Eyeball and Ladybug look where they're going and the Compass needle points that way. Under Reduced motion nothing spins.

| Price | Art skins |
|---|---|
| 150 | Tennis (0.6) |
| 200 | Sunny Face, Bullseye, Cookie (0.3), Volleyball (0.6) |
| 250 | 8-Ball (0.5), Basketball (0.6), Watermelon (0.5), Pizza (0.4), Orange (0.5), Kiwi (0.5) |
| 300 | Yin Yang (0.5), Soccer (0.6), Donut (0.4), Moon (0.2), Flower (0.5), Peppermint (1.2), Ladybug (faces its direction) |
| 350 | Eyeball (faces its direction), Sun (0.3), Earth (0.2), Pinwheel (2) |
| 400 | Shuriken (2.5), Planet (ringed), Gem (0.6), Compass (needle faces its direction), Cog (1), Disco Ball (0.6) |
| 450 | Fireball (1), Atom (0.8) |
| 500 | Saw Blade (3), Hypno (1.5), Star Blade (3, an 8-point throwing star) |
| 600 | Vortex (1.2), Chakram (2.5, a hollow ring blade) |
| 750 | Black Hole (1, a glowing accretion disc) |

**Supporter ball: Prism Opal** (`ball.supporter-prism`, Supporter pack only, never sold for coins; Parth's pick, set B of three concepts, 2026-12-11): a lavender opal with cyan, pink, gold, violet and mint fire under a cut hexagonal prism face, two white sparkles, a white inner rim and a thick violet keyline. It spins 0.35 turns per second as it flies (none under Reduced motion). Its main colour (launch marker, Echo trail) is lavender `#b59cff`. The concept's pearl-white version read as a pale dot at in-play size (about 10 pt), so the shipped art has a lavender base, near-opaque fire and a thicker keyline to hold its colours and silhouette on light and dark boards.

**Supporter items in the Shop (UI-62).** Prism Opal comes right after Classic on the Balls tab and Gilded right after the four built-ins on the Themes tab. Their cards have a drifting holo edge (cyan, lilac, pink, gold), a shimmer that sweeps across every few seconds and a **♥ Supporter** badge on top. Without the Supporter pack the card shows a small lock on the preview and an **Unlock** button (holo fill, heart) instead of a price: it opens the Coins tab, scrolls to the Supporter card and pulses its edge twice. With the pack they work like any owned item (Equip / Equipped) and keep the badge. Owning the pack equips nothing by itself. Under Reduced motion the edge, shimmer, badge sheen and pulse stand still (the spotlighted Supporter card gets a steady glow instead).

**Trails**: a fading tail of soft dots behind every flying ball, sampled by distance (one dot every 14 units along the ball's path, so frame rate doesn't change its look; a portal jump restarts it), newest largest. Not drawn in performance mode.

| Price | Trails (color, length in dots) |
|---|---|
| 100 | Ember (orange, 6), Frost (ice blue, 6), Mint (mint, 6) |
| 150 | Rose (pink, 7), Violet (violet, 7) |
| 200 | Glow (theme accent, 7), Echo (the equipped ball's color, 7) |
| 300 | Comet (white, 10), Gilded (gold, 9) |
| 400 | Rainbow (hue cycles along the tail, 10) |

**Shaped trails** leave shapes instead of dots, with their own effects: *grow* (older shapes get bigger as they fade, like smoke or bubbles), *spin*, *drift* (shapes scatter a little to the sides), *zigzag* (alternate sides, like a bolt), *flicker* (twinkle), and *face* (line up with the path, like flames, paw prints or Warp's chevrons). Spin and flicker stop under Reduced motion.

| Price | Shaped trails (shape, effects) |
|---|---|
| 250 | Sparkle (4-point sparks, white and gold; drift, flicker), Bubbles (hollow rings; grow, drift), Smoke (soft puffs, greys; grow), Petals (cherry-blossom petals, pinks; spin, drift), Autumn (leaves, orange/red/gold; spin, drift) |
| 300 | Pixel (squares, greens), Hearts (pinks; drift), Paw Prints (paws, white; face, zigzag like steps), Feathers (white/lavender; face, drift), Honeycomb (hexagon cells, honey; grow) |
| 350 | Confetti (rainbow bits; spin, drift), Stardust (5-point stars, gold/violet/cyan; spin), Snowfall (snowflakes; spin, drift), Melody (music notes, pastels; drift, flicker), Lucky Clover (four-leaf clovers, greens; spin, drift), Moonbeam (crescent moons, pale gold/blue; spin, flicker) |
| 400 | Inferno (flames from yellow to red; face, flicker), Crystals (diamonds, ice/violet; spin, flicker, drift) |
| 450 | Lightning (electric sparks; zigzag, flicker), Shuriken (spinning ninja stars), Warp (chevrons in the theme accent pointing the way; face) |
| 500 | Neon (soft glow in the theme accent, long), Jackpot (spinning gold coins; drift, flicker), Wisp (soft northern-lights glow, green/teal/violet; drift, long) |

**Rewarded ads (RULE-META-06, ADR 0009, proposed):** an ad only ever plays when the player taps **Watch an ad** (on the Endless results screen, beside Continue); watched to the end it grants 25 coins, closed early it grants nothing. Limits: only on an Endless Run over, **one reward per Run over** (the button goes away once it pays; closed early, it stays), at most **5 rewards a day** (the player's local day, counted on the device across launches), and a second tap while an ad is showing does nothing. The M8 Supporter bonus (IAP-04) shares these limits. No banners, no interstitials, nothing forced. The shipping app has no ad network yet, so the button is hidden; dev/E2E web builds show a 3-second test ad with `?testads`.

**Real-money products (ADR 0010, M8).** Sold only through Apple's in-app purchase, in a **Coins** tab in the Shop. Prices are Apple price points (USD shown; other storefronts get Apple's local equivalent).

| Product id | Type | Gives | Price |
|---|---|---|---|
| `coins.500` | Consumable | 500 coins | $0.99 |
| `coins.1500` | Consumable | 1,500 coins | $2.99 |
| `coins.3500` | Consumable | 3,500 coins | $4.99 |
| `coins.8000` | Consumable | 8,000 coins | $9.99 |
| `supporter` | Non-consumable | 1,000 coins once, the Supporter ball and the Supporter theme (not sold for coins), and a **Supporter bonus · +25 coins** button wherever **Watch an ad** would appear, with the same limits and no ad | $2.99 |

The Coins tab shows each pack as a card in a two-column grid (Pouch, Bag, Chest and Vault of Coins, each drawn as that container spilling coins with gently twinkling sparkles (`ui/packArt.ts`, the same art as the product images), the amount and a Buy button with its price from the store; the Vault wears a "Best value" tag), the Supporter card with a holo edge, the Supporter card (or "Thank you" once owned), a **Restore purchases** link, a **Redeem code** button (redemption happens entirely inside the app: Apple's offer-code sheet opens over the Shop, the player types the code, and the product is granted without leaving the game; Parth creates free codes for any product, including the Supporter pack, in App Store Connect), and one line: "Bought coins live on this device. Use Export save to keep them." When the store can't be reached the tab says "Store unavailable" and sells nothing. Bought coins are ordinary coins; there's one balance.

RULE-META-07: a verified coin-pack transaction adds its coins and flushes the save before the transaction is finished (only a flush that reports success counts; if the save can't be written, the transaction is left open and granted again on the next launch); a transaction id is granted at most once (the save keeps the last 50 granted ids). A cancelled, pending or failed purchase changes nothing. The Supporter pack is also the game's **ad-free** pass: its owners never see an ad of any kind, now or if more ad formats are ever added (ADR 0009), so a free Supporter code is how Parth gives someone ad-free. RULE-META-08: Supporter is an entitlement read from the store at launch and on Restore; owning it grants its 1,000 coins once (remembered in the save), unlocks its ball and theme (Prism Opal and Gilded, owned only while Supporter is: they are never stored in the owned list, never equipped automatically, and an export code carries Classic and Midnight in their place), and shows the Supporter bonus. Reset progress keeps it. RULE-META-09: Restore purchases re-reads entitlements (Supporter only; coin packs can't be restored) and says "Purchases restored" or "Nothing to restore". RULE-META-18 (refunds, QA-T3-10): a refund takes back what the purchase gave. When StoreKit reports a granted transaction as revoked (a refund, or Family Sharing removed), a coin pack removes its coins and a Supporter pack removes its 1,000 coins, never taking the balance below 0 (coins already spent stay spent); a revoked Supporter also loses its ball, theme, Supporter bonus and ad-free status (an equipped Supporter ball or theme falls back to Classic and Midnight). Each revoked transaction id is taken back at most once (remembered in the save like granted ids), the save is flushed, and a toast says "A refunded purchase was removed". Nothing else changes; the player keeps everything else they bought or earned.

**Daily streak (RULE-META-10, M8).** The first time the app reaches Home on a new local calendar day, a **Daily reward** card pops over Home showing a 7-day strip: days 1–6 give 10, 15, 20, 25, 30 and 40 coins, day 7 gives 100 coins plus one **free power-up** (a stored ability charge, spent through the "Buy ability" chip at price 0 on any later run; it counts toward that run's 5 bought uses, RULE-ABL-05). At most **3** free power-ups are stored (`MAX_FREE_ABILITIES`); a day-7 claim while 3 are stored still pays its 100 coins but adds no power-up. The card (built 2026-12-11) has a "Daily reward" kicker, "Day n" in the display font, days 1–6 as two rows of three tiles (coin and amount) and day 7 as a wide gold-edged tile that shimmers ("100 + power-up"), "Come back tomorrow for day n+1", and a full-width **Claim** button with the amount; it shows only on Home, never over the first-time Home tour, and takes focus so a keyboard or remote claims at once. Claimed days are checked, today glows and pulses, and tapping **Claim** plays the coin burst (coins fly out of the button, the card lifts away) and adds the reward. On a run, a stored free power-up turns the buy chip into an accent **Free** chip ("Use free power-up: *ability*"); a free use counts toward the 5 buys but the next coin price stays where it was. After day 7 the strip starts again at day 1. If the player skips one or more days, the streak steps back **one** day (never below day 1) instead of resetting. The day comes from the device's local date; if the date moves backwards (clock changed), nothing can be claimed until it passes the last claimed date again. Moving the date **forward** is accepted (Parth, 2026-12-10, QA-T3-09): any clock check can be beaten offline, the coins it farms only buy cosmetics, and the power-ups it farms are capped at 3 stored and 5 uses per run. Under Reduced motion the card appears without the pop and burst. VoiceOver reads "Daily reward, day n of 7, x coins".
**Game Center (RULE-META-12..16, ADR 0012, M8).** iPhone and iPad only; the game never asks for any account of its own. RULE-META-12: at launch, after Home first shows, the game asks Game Center to sign the player in (Apple shows its own banner or sheet; declining or being offline changes nothing in play). RULE-META-13: on sign-in and after each recorded Endless run (RULE-META-03) or level win, the game submits its bests and reports achievement progress below; sending the same values again is harmless (Game Center keeps the best and never lowers an achievement). Endless boards take only the **played bests**: the best turn per difficulty from runs that ended on this device (save v6 `gameCenter`), which export codes leave out and import never overwrites; a continued run counts. The stars board and the achievements use the save as it is. RULE-META-15: each achievement also pays its points in coins (10–100, 510 in all) the first time its condition holds, **whether or not the player uses Game Center**; the save remembers which were paid (save v6 `achievementsPaid`), a toast says "*Title* · +n coins" with the coin burst, and achievements already met when the update installs pay out on the first launch. RULE-META-16: the first time a player signs in to Game Center on this device, they get a one-time **50-coin** welcome bonus ("Game Center connected · +50 coins"); it is remembered per device (save v6 `gameCenter.signInBonus`), so signing out and in, Reset progress or an import never pays it again. It is never required: nothing else depends on signing in. If App Review objects to it (Guideline 3.2.2, rewards for actions), it is turned off with `GC_SIGNIN_BONUS = 0` and nothing else changes. RULE-META-14: Reset progress doesn't remove anything from Game Center; its second confirmation adds "Game Center scores and achievements stay". Once signed in, Home's top bar shows a trophy button beside Settings that opens Game Center's leaderboards; Settings gets a **Game Center** group ("Signed in as *nickname*" opens the same view and **Achievements** the achievements; "Not signed in, use the Settings app" otherwise, §10.1). The first sign-in's toast is "Game Center connected · +50 coins"; it queues behind any achievement toasts. The Run over "New best!" ribbon is unchanged.

| Leaderboard (all-time, higher is better) | Id | Value |
|---|---|---|
| Endless · Easy | `bb.endless.easy` | Best turn (played best, Easy) |
| Endless · Medium | `bb.endless.medium` | Best turn (played best, Medium) |
| Endless · Hard | `bb.endless.hard` | Best turn (played best, Hard) |
| Level stars | `bb.levels.stars` | Total stars across all levels (max 1,500) |

| Achievement | Id | Earned when | Points |
|---|---|---|---|
| First Core | `bb.ach.levels.1` | Level 1 cleared | 10 |
| Learned the Bounce | `bb.ach.levels.24` | 24 levels cleared (the tutorial) | 20 |
| Core Breaker | `bb.ach.levels.100` | 100 levels cleared | 30 |
| Deep Diver | `bb.ach.levels.250` | 250 levels cleared | 50 |
| Bounceback Master | `bb.ach.levels.500` | All 500 levels cleared | 100 |
| Star Collector | `bb.ach.stars.300` | 300 stars | 30 |
| Perfectionist | `bb.ach.stars.1500` | Every star (1,500) | 100 |
| Holding On | `bb.ach.endless.50` | Played best of turn 50 on any difficulty | 20 |
| Century | `bb.ach.endless.100` | Played best of turn 100 on any difficulty | 50 |
| Iron Nerves | `bb.ach.hard.150` | Played best of turn 150 on Hard | 100 |

Progress is reported as a percentage (`floor(100 × value / target)`, at most 100) so the Games app shows partial progress. Total points 510 of Apple's 1,000 cap, leaving room for later achievements. Ids are permanent once live; titles and points can still change before launch.

**Rules.** RULE-META-05: spending coins in play (abilities, continues, rewinds) needs coins ≥ price (`INSUFFICIENT_COINS`) and subtracts the price at once. RULE-META-01: buying needs coins ≥ price and an item not yet owned (`INSUFFICIENT_COINS`, `ALREADY_OWNED`); success subtracts the price, owns the item and equips it. RULE-META-02: only owned items can be equipped (`NOT_OWNED`); equipping a theme sets the Settings theme. RULE-META-03: Endless end: coins += floor(score / 5) + 2 × coins collected in the run (Golden Cores included; `ENDLESS_TURNS_PER_COIN` = 5, `ENDLESS_PICKUP_MULTIPLIER` = 2, doubled from floor(score / 10) + collected on 2026-12-10 for QA-T3-16: a 100-turn run pays about 130 instead of 65, so a free player who plays daily can own the whole 30,800-coin Shop in about 2–3 months; Shop prices unchanged); best and runs of the run's difficulty: best only increases; runs += 1. After a continue the same run ends again: no second run, and only the coins earned since the first recording. RULE-META-11: a new save starts with **100 coins** (`STARTING_COINS`), enough for a first ball skin, a Continue or a few ability buys, so new players can try the Shop straight away; existing saves are not topped up. RULE-META-04: Reset progress (after two confirmations) restores a fresh save, coins, levels, Endless stats, unlocks, cosmetics, stored free power-ups, paid achievements, Game Center played bests and the saved run included, but keeps Settings, the Supporter pack (its coins are not paid again), the daily streak and the Game Center sign-in bonus flag; a theme that is no longer owned falls back to Midnight. RULE-META-17: an imported save code moves progress (levels, Endless stats, abilities), earned cosmetics and Settings, but never coins or anything tied to money or rewards on this device: coins, and from M8 purchases, Supporter, the daily streak, stored free power-ups, paid achievements and Game Center played bests, stay as they are on the device (a code is plain text anyone can make). Levels past the last shipped level are ignored.

## 14. Audio
Everything is synthesized in code when audio starts (no audio files ship), and everything is in **D major**, so the ball hits always sit in key over the music. Picked by Parth from the 2026-12-10 auditions.

**Musical hits.** Each block hit in a shot plays the next note of a dreamy climbing arpeggio (D F♯ A C♯ E, the Dmaj9 chord): two octaves up, then it keeps cycling the top octave. The chain starts again every turn. A destroyed block plays a fuller "pop" an octave under the current note, so a ricochet chain turns into a melody. Hits that the minimum gap drops don't advance the chain.

**Sound packs** follow the theme (§11.1): **Glass** (FM glass bells, roomy echo) for Midnight, Deep Sea, Ember, Nebula, Aurora, Arctic and Gilded; **Wood** (marimba, warm small room) for Sage, Sand, Lagoon, Peach, Evergreen and Citrus; **Paper** (soft paper plucks, crinkly pops) for Origami Dusk, Lilac and Candy; **Retro** (analog-style synth stabs, ping-pong delay) for Synthwave. Each pack renders 10 voices (note, high note, pop, sub, boing, laser, boom, boost, whoosh, ability); every cue is played from them:

| Cue | Sound |
|---|---|
| hit | the next chain note |
| pop | block destroyed: the pop voice an octave under the chain note |
| boing | bumper: a springy pitch bend |
| ring / splitGain | three quick rising notes |
| coin | two-note chime |
| split | three high notes (one per ball) |
| portal | a whoosh with a high note |
| laser, boom, boost, ability | their own voices (falling zap, low thump, rising sweep, rising whoosh with a high note) |
| core | **Bounce-back**, the sonic logo: a ball settling (six bounces that get closer and climb), landing on a D chord over a low D |
| startup | the dreamy arpeggio rising once with a soft low D; plays when audio starts on Home |

Each cue has a minimum gap between plays and at most 8 play at once, so a 300-ball turn stays musical and doesn't turn into noise. A pack is at most 256 KB as 16-bit samples; only the current theme's pack is rendered (again when the theme changes).

**Music** is sequenced live from a small instrument bank (electric piano, glass bell, sub bass, pad, kick, brush, hat), at most 640 KB as 16-bit samples:
- **Orbit** (the default pick): a calm lofi loop at 78 bpm, 16 bars: electric-piano chords (Gmaj9, F♯m7, Em9, A13sus), soft sub bass, brushed drums with a swung hat from bar 3, and a sparse glass melody in bars 5–8 and 13–16.
- **Pulse** (the game's original track, now one of the picks): a quiet pad, a soft eighth-note bell pulse and a low drone at 92 bpm (Dmaj9, Bm9, Gmaj7, Asus). While a block is in the danger zone (the HUD danger cue, §10) it builds: a heartbeat kick, bass eighths, sixteenth-note pulse and hi-hats over tense chords (B♭, C, B♭, A). It settles back once the danger has passed. It is the one track that reacts to danger.
- **Music picker**: a **Music** page opened from the **Music track** row under the Music slider in Settings › Game feel (the row shows the current pick). Same header and sky as Settings. On top, a **Now playing** card: a vinyl record in the theme's colours (grooves, the Core as its label) that spins while music plays, the track name, its vibe line and bpm, and an equalizer whose bars bounce to the track's tempo; with Music off it reads "Music is off" and offers **Turn music on**. Below, the eleven tracks as record-sleeve cards in a two-column grid, each with its own animated sleeve art in the theme's ramp and accent (Orbit: rings with an orbiting ball; Pulse: a heartbeat line tracing across with a beating dot; Glow Up: guitar strings, one shimmering; Lava Lamp: rising blobs; Bayou Bounce: rolling waves; Corner Store Club: piano keys pressing in the riff's rhythm; Summer Static: a sun with spinning rays; Neon Diary: a retro sun over a scrolling neon grid; Sunset Funk: a spinning mirror ball with sparkles; Island Hours: a swaying palm over the sea; Rooftop Bounce: a city skyline bouncing to the beat with flickering windows), its name and vibe; the picked card is ringed in the accent with a check and a mini equalizer. Cards rise in one after another; tapping one presses in, picks it (its art bounces, an accent ring bursts out, its record slides out of the sleeve, a firm haptic tick, and a fresh record drops onto the Now playing platter), turns Music on and switches the music at once (a preview). Animated glows are drawn as soft halo shapes, not filters, so the page stays smooth on older iPhones. A footnote says it plays everywhere and that Pulse builds in danger. Reduced motion stops all of this motion. Choices: **Orbit** (default), **Pulse**, or one of nine original beats, free: **Glow Up** (picked guitar loop, half-time trap drums, round 808; 140 bpm, B minor), **Lava Lamp** (spacey warbly synths over pads, deep 808, sparse hats; 150 bpm half-time, E minor), **Bayou Bounce** (brassy synth stabs, piano hits, punchy 808, claps, hat rolls; 76 bpm, B minor) **Corner Store Club** (minor piano riff, string stabs, bouncy kick and 808, hard claps; 92 bpm, B minor), **Summer Static** (pop-punk: overdriven guitar riff, driving bass 8ths, crashes and fills; 150 bpm, D major), **Neon Diary** (80s synth-pop: pumping chords, 16th arp, call-and-response lead, gated claps; 116 bpm, D major), **Sunset Funk** (jazz-funk: slap bass with octave pops, horn hook, wah clav, ghost notes; 100 bpm, B minor), **Island Hours** (dancehall-pop: dembow drums, rimshots, shaker, marimba hook, offbeat chords, vocal-chop answers; 104 bpm, B minor) and **Rooftop Bounce** (club bounce: galloping kick, chopped "hey" stabs, glossy chord stabs, bell hook; 140 bpm, D major). **The pick plays everywhere** (Parth, 2026-12-11): on every menu screen (Home, Level Map, Shop, Settings, Results) and in runs, and it keeps playing without restarting when you move between them; paused, it ducks to a third. Picking one in Settings switches to it at once, so it doubles as a preview. The beats borrow only a production feel (tempo, instruments); they use no melody, lyric, vocal or sample of any real song, and the app never names an artist. All stay in the D major / B minor family so the hits fit.
- Changing the pick crossfades the tracks (about a second); changing screens never restarts the track.

**Settings › Game feel** has **Sound effects** and **Music**, each a switch with a 0–10 volume slider under it (defaults: both **off**, effects 8, music 6, PRD §4 "in a meeting"). Turning one off or to 0 silences only that one. A save from before Music existed gets Music on only if Sound was on. On iOS the audio session is *ambient*: the silent switch mutes the game, and audio from other apps (Spotify, Apple Music, podcasts, a YouTube mini player, Netflix picture in picture) keeps playing and is never paused. **While another app is playing audio, our music stays silent** and only the sound effects play; when that audio stops or is paused, our music comes back on its own (Parth, 2026-12-10). The app checks for other audio about once a second while it is open, on every tap and on every return to the app, so a pause in Control Center or the other app is noticed within about a second (2026-12-11). If iOS interrupted our audio meanwhile, it is restarted then too, so changing the pick always plays.

**Start at launch** (2026-12-11): in the iPhone/iPad app, a player who has Sound effects or Music on hears the game from launch, with no tap needed: the music starts and the startup chime plays as Home appears. A new player hears nothing until they turn sound on (both stay off by default).

## 15. Design changelog
| Date | Change |
|---|---|
| 2026-12-13 | **Rewind a turn** (Parth's idea and pick, 2026-12-12/13): a paid ⟲ chip in the bottom bar takes back the last shot from turn 2 on, with a confirm card; 20, 30, 40, 50, 60 coins, five per run, one turn back, same future (seeded); the last shot stays as a ghost path; also offered on the Run over and level lose screens (RULE-TURN-08) |
| 2026-12-11 | **Playtest fixes, Home and music** (Parth's 0.10 feedback): the Resume run pill gets an even gap above and below (it touched the Levels/Shop tiles); the picked track now plays everywhere, runs included, without restarting between screens, and Pulse joins the picks (11 tracks; the Settings row is now "Music track"); our music comes back after another app's audio is paused (checked every second, on taps and on return) and restarts if iOS interrupted it; audio starts at launch when Sound or Music is on (§14) |
| 2026-12-11 | **Supporter ball and theme** (Parth picked set B of three concepts): Prism Opal (a lavender opal, tuned brighter than the concept so it reads at 10 pt, 0.35 turns/s) and Gilded (black and gold, holo-cyan accent), Supporter pack only; holo Shop cards with a Supporter badge, and an Unlock button that leads to the Supporter card (§11.1, §13, UI-62) |
| 2026-12-11 | **Credits redo:** Settings › Credits is a holographic "1 of 1" creator card of Parth (drag to tilt, tap to flip, stats counted from the catalogs, roles on the back); the licences row stays under it (§10.1) |
| 2026-12-11 | The fire guard also lasts until the board has drawn two frames, so a double tap that opens the game while it is still loading never fires (RULE-AIM-08) |
| 2026-12-10 | **QA fixes, misfires and readability:** a 300 ms fire guard after the game opens (RULE-AIM-08); Run over focuses Play again, not Continue; text fields keep their keys; rewarded ads once per Run over and 5 a day (RULE-META-06); every theme's text reaches 4.5:1 with per-theme text inks (§11.1, Origami Dusk cards get dark text); disabled volume sliders turn grey |
| 2026-12-10 | **Economy decisions for M8** (QA batch 10, Parth's picks): Endless pays about twice as much, floor(score / 5) + double pickups (RULE-META-03); at most 5 bought ability uses per run, free power-ups included (RULE-ABL-05); daily streak date hops accepted, at most 3 free power-ups stored (RULE-META-10); a refund takes back what it gave, never below 0 coins (RULE-META-18) |
| 2026-12-10 | **Save codes keep coins on the device** (QA batch 3, RULE-META-17): import moves progress and earned items, never coins or paid/reward state; levels past the last are ignored; Reset names the coins it erases (Parth approved the QA fixes) |
| 2026-12-10 | **Five more menu beats** (§14): Summer Static, Neon Diary and Sunset Funk (reworked auditions) plus Island Hours and Rooftop Bounce (new takes), picked by Parth; ten tracks in the picker |
| 2026-12-10 | **Menu music picker** (§14): Orbit plus four original beats (Glow Up, Lava Lamp, Bayou Bounce, Corner Store Club), picked by Parth from the style auditions; vibe names only, no artist names in the app |
| 2026-12-10 | **Boot intro hits** (§10.1a): every ricochet lands with hit-stop, sparks, shake and damage (blocks dent and count down, letters dent, the word ripples), and the ball and Core charge up hit by hit (Parth: the hits before the Core felt disconnected) |
| 2026-12-10 | **Portal pairs once per flight** (QA batch 8): a ball uses a given portal pair at most once per flight, so an exit placed before its entry no longer traps balls in a loop or fires a laser on every lap (RULE-PC-13); the aim guide follows the same rule (RULE-AIM-04). Levels 25–200 keep their layouts (except level 167, which could only be won through a portal loop and was rebuilt); their bot solutions were re-solved and pars rose where the bot needs more turns. Levels 201–500 were regenerated under the rule |
| 2026-12-10 | **QA fixes (rules):** the aim guide shows an armed Pierce (RULE-AIM-04); no ability buy while the meter is full (RULE-ABL-05); Restart keeps the run's difficulty and ability; Reset or Import from Pause ends the run; rules the code already followed written down (RULE-FLIGHT-05 tie-break, RULE-PC-14 booster bonus, RULE-ABL-02 overkill, RULE-ABL-12 Pierce lasers, RULE-LVL-07 replay coins) |
| 2026-12-10 | **Boot intro** (§10.1a): Ricochet Wordmark plays from the first frame while the game loads (the ball ricochets off the title and blocks into the Core) and glides onto Home (Parth asked for a loading screen that fits the vibe and pops, and picked it from three mockups) |
| 2026-12-10 | **Game Center coins** (RULE-META-15/16): every achievement pays its points in coins once (510 in all, with or without Game Center) and the first Game Center sign-in pays a one-time 50-coin bonus (Parth picked both) |
| 2026-12-10 | **Game Center at launch** (§13, RULE-META-12..14, ADR 0012): four all-time leaderboards (Endless best per difficulty from runs played on the device, total stars) and ten achievements; sign-in is Apple's and optional, no accounts of our own; Home trophy button and a Settings row when signed in (Parth: Game Center on iOS is a must for 1.0) |
| 2026-12-10 | **Sound and music** (§14): musical hits (a dreamy climbing arpeggio per shot), four theme sound packs, the Bounce-back Core logo, a startup chime, Orbit menu music and in-game Pulse music that builds with danger; Settings gets Sound effects and Music switches with volume sliders (still off by default; our music skips itself while another app plays audio; Parth picked chain B, Core C and Orbit from the auditions) |
| 2026-12-10 | **Store compliance (QA batch 1):** Settings › Privacy uses the same text as `PRIVACY.md` (now covering Game Center and purchases) and links to it; Credits gets an Open-source licences page |
| 2026-12-10 | **Levels 201–500** in 12 themed chapters of 25 (§9.2, RULE-LVL-10): each chapter twists the block or pickup mix (or locks the Core to one lane) and always deals one piece; slower size curves; levels 1–200 unchanged (Parth: take the levels up to 500) |
| 2026-12-10 | **iPad layout** (§10.4): the app is universal; iPad turns to all four orientations and resizes with multitasking; bigger windows scale the UI up to 1.3×; portrait keeps the phone stack in a centered column, landscape puts one control column beside a full-height board (Parth: a good part of the audience plays on iPad) |
| 2026-12-10 | **Pause restyle:** the Pause screen gets the Run over card look (ring, run line, Resume, icon tiles, Back to menu row) |
| 2026-12-10 | **Playtest fixes:** no pre-run ability picker; a run starts with the last ability used and turn 1 can swap it in game (RULE-ABL-01) and the ability button explains itself with ready/armed callouts (RULE-ABL-06); the grey loss fade clears after a Continue; the Keep going card says "You have n" |
| 2026-12-10 | **Font:** Parth picked Fredoka over the system font (and Baloo 2 / Rubik) to give the app its own look (§11) |
| 2026-12-10 | **Fine aim and screen polish:** the fine-aim bar becomes a scrubber with speed-scaled gain (0.15–1.2° per point), a 4-point drag threshold, 0.1° taps and an angle readout (RULE-AIM-07); a new save starts with 100 coins (RULE-META-11); redesigned Endless "Run over" screen, Home difficulty switch (draggable thumb) and stats strip; the HUD shows coins with the coin icon |
| 2026-12-10 | **QA batch 11, accessibility and polish** (docs/10-QA-REPORT.md): VoiceOver "Aim" slider for fine aim (RULE-AIM-07); D-pad reaches sliders, text fields and links; Settings › Text size (and the iPhone's Text Size); tile and HUD names say what they show, HUD coins read as this run's "+n", singular "1 coin"; Export, Import, Privacy and Credits get the Settings header and cards; wide iPad menus (two-column Settings, 4–6 Shop columns, tray beside the board); roomier iPhone SE Home; clearer import, resume and ability-tip copy |
| 2026-12-09 | **Playtest fixes before M8:** a ball in the seam between two blocks hits both (RULE-FLIGHT-05); the Splitter splits into three and adds +1 ball per turn (RULE-PC-14); abilities are stronger (meter 10 × balls, Power Shot ×3, Shockwave 2 rows, Pierce 2 damage) and can be bought with coins (RULE-ABL-05); Endless Easy / Medium / Hard (RULE-END-05); Continue for coins after an Endless loss (RULE-END-06); opt-in rewarded-ad hooks (RULE-META-06, ADR 0009 proposed); a fine-aim bar with a Fire button (RULE-AIM-07); levels 101–200 |
| 2026-12-10 | **In-app purchases at launch (ADR 0010):** four coin packs and a Supporter pack in a new Shop Coins tab (RULE-META-07..09); bought coins are ordinary coins, in-run help stays capped; Parth picked a 7-day daily streak reward (RULE-META-10) |
| 2026-12-10 | Endless runs are counted per difficulty like the best (RULE-END-05, save v5); the difficulty switch drag keeps its grab point, stretches with speed, rubber-bands at the ends, ticks per option and springs or flicks onto the pick |
| 2026-12-05 | v1: ricochet breaker, levels won by clearing blocks |
| 2026-12-05 | v2: **Build & Break** pieces (§7) and **Target Core** levels (§6.3, §9.2) to differentiate from Bricks N Balls. Golden Core added to Endless. TV input and layout designed (§10.2–10.3) |
| 2026-12-06 | Endless spawns at row 1 and row 0 stays empty (no pieces either), so there is always a lane over the top (LAN playtest feedback) |
| 2026-12-06 | Smoother feel: eased recall glide, landed-ball slide, row-advance slide, richer aim guide (§11) (LAN playtest feedback) |
| 2026-12-06 | M7 polish: synthesized SFX (§14), bumper squash, Core implode and lose desaturate with a short finale before the results (§11), Midnight launch screen |
| 2026-12-06 | **Kill row:** a lethal block that reaches row 11 ends the run (it used to have to pass row 11), so the bottom row is never occupied; the danger pulse moves to row 10 (LAN playtest feedback) |
| 2026-12-06 | Board grows from 7×10 to **9×12** (900 × 1200 units; danger row 11) so blocks are smaller and the board looks less toy-like. Row generation rules unchanged (LAN playtest feedback) |
| 2026-12-06 | M4: the row generator chooses block columns from all 9 columns (it still used the old board's 7, so columns 7–8 never got blocks); a Cluster destroyed by Shockwave while aiming releases no balls |
| 2026-12-06 | M6 playtest: 20 art ball skins (spinning yin yang, shuriken, eyeball and more) and 12 shaped trails with effects |
| 2026-12-06 | M6 Meta & shop: Shop screen and item lists (20 balls, 10 trails, 6 themes), ball skin patterns and trails, purchase/equip/Endless coin rules (RULE-META-01..04), Settings save group (export/import messages, reset), Privacy and Credits pages, Endless results show coins |
| 2026-12-06 | M5 Levels: level start state (RULE-LVL-01), level runs aren't resumable (RULE-LVL-09), Home gets a Levels button, map and level results detailed; star coins and ability unlocks (ECO-01..04) land with levels instead of M6 |
| 2026-12-06 | **Danger warning** is much stronger (red cell glow, bottom band, screen vignette, banner, warning haptic) and ball flight is interpolated between ticks (M4 TestFlight playtest feedback) |
| 2026-12-06 | The whole Settings › Aim guide row flips Short / Long, not just the pill (0.7.0 feedback) |
| 2026-12-06 | Home's Settings button moves into a top bar above the title (on iPhone it overlapped "Bounceback"), and Settings rows get a rounded press highlight instead of a square one (0.6.0 feedback) |
| 2026-12-06 | **Onboarding and button feel** (0.5.0 playtest feedback: the piece tray was hard to understand, Levels/Shop were hidden, Settings looked basic, buttons gave no press feedback): first-time Home tour and in-game coach, Levels/Shop tiles under the Core with Settings top-right, a louder piece tray with names and a drag cue, restyled Settings with switches and a Replay tour, and a press-and-spring on every button (§10.1) |
| 2026-12-06 | **Juice pass:** pickups breathe and glow, lasers show their reach; ring, coin, laser, bomb, booster, splitter and ability triggers get bursts, floating +1s, screen shake, haptics and SFX hooks; the red bottom line shows only in danger (0.4.0 playtest feedback) |
