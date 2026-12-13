# Bounceback — Test Plan (TDD)

**Rule zero:** no production code is written until the tests that specify it exist and fail. This catalog is what those tests are transcribed from. Each ID becomes the start of a test name, e.g. `it('PHY-02 reflects off the right wall and keeps speed', …)`.

---

## 1. Workflow
```
for each catalog group in the milestone:
  1. RED       write the tests exactly as cataloged → run → they fail (compile errors count)
               commit  test(<scope>): <IDs> failing specs
  2. GREEN     minimum code to pass
               commit  feat(<scope>): <IDs> …
  3. REFACTOR  clean up, tests stay green
               commit  refactor(<scope>): …
```
- Conventional Commits. The `test:` commit must come before the `feat:` commit for the same IDs.
- PR template checklist: IDs covered, tests committed first, gates pass, docs updated if a rule changed.
- **`tests-first` CI check:** a PR that changes `src/**` (non-test files) must also change test files, unless labeled `no-test-needed` with a reason.
- If implementation proves a rule wrong: update GDD/Tech Spec → catalog → test → code, in that order.

## 2. Test pyramid
| Layer | Tool | Scope | Runs |
|---|---|---|---|
| Unit | Vitest | `core`, `meta`, `input`, `app` logic, `render/layout` | Every commit |
| Property-based | Vitest + fast-check | Physics invariants (incl. pieces), generator, RNG, save | Every commit (200 cases), nightly (5 000) |
| Golden replays | Vitest | Full-run determinism vs recorded hashes | Every commit |
| Component | Vitest + Testing Library + happy-dom | Preact screens, focus navigation | Every commit |
| E2E | Playwright: WebKit phone profile (440×956, DPR 3, touch), Chromium; TV profile 1920×1080 keyboard-only (M10) | Real browser flows on the same bundle the app ships | Every PR |
| Visual | Playwright screenshots | Static screens, seeded game frames | Every PR |
| Benchmarks | `vitest bench` | Tick cost, allocations | Every PR |
| Balance | Bot simulation | Difficulty bands, level validation | Nightly |
| Native smoke | iOS simulator (macOS runner), Android emulator | App launches, renders Home | Nightly |
| Mutation | Stryker (core): `pnpm mutation` (`stryker.config.json`, unit tests of `src/core` + `src/meta` via `vitest.stryker.config.ts`; goldens and level replays left out, so the score is a lower bound; about 95 min on 4 cores) | Test strength (target ≥ 80%; 81.4% on 2026-12-10) | Nightly, report only (HTML/JSON artifact `mutation-core`) |
| Manual device QA | Checklist §5 | Feel, iOS quirks | Each milestone |

**Coverage gates:** `src/core/**` ≥ 95% lines / 90% branches; `src/meta/**`, `src/input/**` ≥ 90% lines; global ≥ 85% lines.

## 3. Test utilities (built first in M1, with their own tests)
| Utility | Purpose |
|---|---|
| `scenario({ rows, balls, launchX, seed, ability, offRows, pieces })` | Build a `Run` from GDD cell codes, including pieces (`PB`, `PM/`, `PA1`…) and `K` |
| `fireAndResolve(run, dir)` | `fire`, then tick until phase ≠ RESOLVING (cap 20 000 ticks; throws if exceeded) |
| `planAndFire(run, placement, dir)` | `setPlacement` (asserting ok) + `fireAndResolve` |
| `ticksUntil(run, pred)` | Tick until a predicate holds; returns the count |
| `__testing.placeBall`, `__testing.setTurnTick` | Inject exact ball state / jump the turn clock (tree-shaken; E2E-09 verifies) |
| `events(run)` | Drain events to an array |
| `dirFromDegrees(deg)` | Test-only trig helper (allowed in tests, never in core) |
| `arb.*` | fast-check arbitraries: valid aims, boards with blocks + pieces, placements, seeds |
| `replay(file)` | Run a golden file (seed + placements + aims), collect per-turn hashes |
| `FakePlatform`, `FakeClock`, `FakeKeys`, `FakeGamepad` | Deterministic platform, time, and input devices |

Utility self-tests: **UTL-01** `scenario` puts codes at their logical rows (top row = −offRows), assigns ids row-major from 1, and rejects malformed rows · **UTL-02** `fireAndResolve`/`ticksUntil` count ticks, surface fire errors, and throw past their caps · **UTL-03** `events` returns stable copies of recycled event objects.

## 4. Test catalog
Notation: **G** given, **W** when, **T** then; "≈" = within 1e-9. Geometry: board 9 × 12 cells (900 × 1200 units); cell (row r, col c) spans x ∈ [100c, 100c+100], y ∈ [100r, 100r+100]; y grows downward; r = 12.

### 4.1 RNG (M1)
| ID | Spec |
|---|---|
| RNG-01 | Seed 42 twice → 1 000 `nextU32` identical |
| RNG-02 | Seeds 1 vs 2 → first 10 outputs differ in ≥ 9 positions |
| RNG-03 | (property) `nextFloat` ∈ [0, 1) over 100 000 draws |
| RNG-04 | `randInt(0, 6)` stays in range and hits every value within 10 000 draws |
| RNG-05 | (property) `shuffleInPlace` returns a permutation |
| RNG-06 | Serialize after 500 draws → restore → next 100 identical |
| RNG-07 | Known-answer vector for seed 42 (recorded from the reference implementation at M1) |
| RNG-08 | Drawing 1 000 values from `rngPieces` leaves `rngBoard`'s next outputs unchanged (stream independence) |

### 4.1a Events (M1)
| ID | Spec |
|---|---|
| EVT-01 | The event buffer keeps emission order, recycles event objects, drops a new cosmetic event when full, and evicts the oldest cosmetic event for a gameplay event; a gameplay event is never dropped while a cosmetic one can go |
| EVT-02 | Full of gameplay events (nobody drains): the oldest event goes and `dropped` counts it; 200,000 undrained events keep exactly the newest 4,096, in order, in well under 2 s (O(1) per write; QA-T5-05) |

### 4.2 Math, geometry, aim table (M0–M1)
| ID | Spec |
|---|---|
| VEC-01 | `normalize((3,4))` = (0.6, 0.8); `normalize((0,0))` = null |
| VEC-02 | (property) `reflect` preserves length; reflecting twice returns the original |
| GEO-01 | `closestPointOnSegment` returns endpoint A, endpoint B, or the interior projection |
| AIMT-01 | `AIM_TABLE.length` = 329; every entry has `|v|` within 1e-15 of 1 and `y < 0` |
| AIMT-02 | Entry 0 ≈ (cos 8°, −sin 8°); entry 164 = (0, −1) exactly; entry 328 ≈ (−cos 8°, −sin 8°) |
| AIMT-03 | Angles strictly increase: cross(T[i], T[i+1]) has a consistent sign for all i |
| AIMT-04 | Symmetry: T[i].x = −T[328−i].x and T[i].y = T[328−i].y exactly; every entry passes `isValidAim` |

### 4.3 Contacts (M1 squares; M2 pieces; M4 triangles)
Block at (0,1) ⇒ box (104,4)–(196,96).
| ID | Spec |
|---|---|
| CON-01 | Ball (300,300) → null |
| CON-02 | Ball (94,50) → n = (−1,0), depth = 2 |
| CON-03 | Ball (96,104), corner distance √128 → n ≈ (−0.70710678, 0.70710678), depth ≈ 0.68629 |
| CON-04 | Ball inside at (110,50) → n = (−1,0), depth = 18 |
| CON-05 | `triSW` (hypotenuse x − y = 100); ball (160,50) → n ≈ (0.70710678, −0.70710678), depth ≈ 4.92893 |
| CON-06 | `triSW`; ball (94,60) → n = (−1,0) |
| CON-07 | `triSW`; ball (180,20) (empty half, far from hypotenuse) → null |
| CON-08 | Degenerate exact-vertex case → unit, non-NaN normal |
| CON-09 | All four triangle orientations' vertex lists (table-driven) |
| CON-10 | Bumper in (0,1) (center (150,50), R 30): ball (150,90) → n = (0,1), depth = 2; ball (150,93) → null |
| CON-11 | Mirror `/` in (0,1) (segment (110,90)–(190,10), line x + y = 200): ball (160,50) on the lower-right side → n ≈ (0.70710678, 0.70710678), depth ≈ 4.92893; ball (140,50) on the upper-left side → n ≈ (−0.70710678, −0.70710678) (two-sided) |
| CON-12 | Mirror endpoint cap: ball at (102,96) beyond endpoint (110,90) → n = (−0.8, 0.6), depth = 2 |
| CON-13 | Mirror `\` vertices are (110,10)–(190,90) |

### 4.4 Launch & aim (M1; M2 for pieces)
| ID | Spec |
|---|---|
| LCH-01 | 5 balls → `ballLaunched` on ticks 1, 7, 13, 19, 25 |
| LCH-02 | All balls launch with normalized aim × 12 |
| LCH-03 | Spawn at (launchX, 1188) |
| AIM-01 | `isValidAim` false for (1,0), (0,1), (−1,0.2) |
| AIM-02 | 8° and 172° valid; 7.99° and 172.01° invalid |
| AIM-03 | Invalid `fire` → `INVALID_AIM`, hash unchanged |
| AIM-04 | `fire` while RESOLVING → `WRONG_PHASE` |
| AIM-05 | `aimPreview` changes no state and emits no events, also on a path through every trigger type (coin, ring, the three lasers, Golden Core, Splitter, Booster, level Core) |
| AIM-06 | (property, boards incl. bumpers/mirrors and a tentative piece) preview's first contact ≈ the first ball's first `ballBounced` position |
| AIM-07 | Short stub length = 120; Long = second contact |
| AIM-08 | Invalid aim → null |
| AIM-09 | Pickups, boosters, splitters, the Core, and off-board rows never stop the guide |
| AIM-10 | A path through a portal entry continues from the exit; `portalJumps` marks the jump index |
| AIM-11 | Setting, moving, or clearing a tentative placement changes the preview accordingly, with no state change besides `tentative` |
| AIM-12 | The guide follows the once-per-flight portal rule: with an exit straight below its entry it jumps once and then reaches the ceiling above the exit (no loop; QA-T5-04) |
| AIM-13 | With Pierce armed the guide passes through a non-Steel block (first contact the ceiling) and still stops at Steel; unarmed it stops at the block |

### 4.5 Physics (M1; pieces M2)
| ID | Spec |
|---|---|
| PHY-01 | Empty board, straight up from 350 → bounces off the ceiling, lands at exactly 350 |
| PHY-02 | `placeBall` (880,500) v = (7.2,−9.6) → after tick 1 x = 887.2 and no bounce yet; after tick 2 x ≤ 888, vx < 0, `|v|` ≈ 12, exactly one wall bounce |
| PHY-03 | (property) `|v|` ≈ 12 for every alive ball, every substep (boards with blocks + pieces) |
| PHY-04 | (property) alive balls stay within x ∈ [12, 888], y ∈ [12, 1200] |
| PHY-05 | (property, non-pierce) no ball center strictly inside any block shape or bumper circle after a substep |
| PHY-06 | Anti-loop: a bounce leaving `|vy|` below the minimum → `|vy|` = 12·`MIN_VY_SIN`, `|v|` ≈ 12 |
| PHY-07 | Seam smoothing: `S5` at (2,1) and (2,2), ball at x = 200 straight up → after the bounce v = (0, 12); one bounce (entity 1) and **both** blocks hit to hp 4, in row-major order (RULE-FLIGHT-05, 2026-12-09) |
| PHY-08 | Tie rule (no smoothing: triangle beside square) → the col 1 collider resolves first |
| PHY-09 | `S1` destroyed on hit; the ball still reflects |
| PHY-10 | Two identical balls move identically (no ball–ball collision) |
| PHY-11 | The first regular ball to land sets `nextLaunchX`; clamp 5 → 12, 899 → 888 |
| PHY-12 | A bonus ball landing first never sets `nextLaunchX` |
| PHY-13 | (property) no NaN/Infinity in ball state |
| PHY-14 | Exposed corner (lone block) → diagonal normal (reflected vx ≠ 0) |
| PHY-15 | Bumper: ball heading at its center reverses direction exactly; no damage events |
| PHY-16 | Mirror `/`: a ball moving straight up into its lower-right face exits moving right (vx > 0, vy pushed to the anti-loop minimum, downward) |
| PHY-17 | Pierce passes through blocks but reflects off bumpers and mirrors |
| PHY-18 | A ball touching two blocks at once damages both, from any angle: a diagonal shot into the seam under (2,1)/(2,2), and a sideways shot into the seam between (1,4)/(2,4), each hit both once; 25 units off the seam (x = 175) only one block is hit |

### 4.6 Turn engine (M1; M2 pieces; M5 Core)
| ID | Spec |
|---|---|
| TRN-01 | AIMING → RESOLVING → AIMING; turn 1 → 2; one `turnEnded` |
| TRN-02 | Used laser in row 3 removed; unused laser in row 10 discarded on advance into row 11; unused laser in row 5 → row 6 |
| TRN-03 | Every entity moves down one row; Endless fills row 1 and leaves row 0 empty (also at run start), Levels don't spawn; row 11 is empty after every END_TURN |
| TRN-04 | `S5` in row 10 survives the turn → advances into row 11 → LOST, `lost{reason:'crushed'}` (and one already in row 11 too) |
| TRN-05 | Steel advancing into row 11 → removed, no loss |
| TRN-06 | Ring advancing into row 11 auto-collected (+1 ball next turn); coin auto-collected |
| TRN-07 | A ring collected mid-turn doesn't change balls fired this turn |
| TRN-08 | `launchX` = `nextLaunchX`; unchanged after a full recall with no landing |
| TRN-09 | Turbo resets after END_TURN |
| TRN-10 | `snapshot()` while RESOLVING throws `SnapshotError('WRONG_PHASE')` |
| TRN-11 | Clearing every block in a level does **not** win (RULE-TURN-06) |
| TRN-12 | Pieces advancing into row 11 are removed silently |
| TRN-13 | Portal entry advancing into row 11 → its exit (row 5) is removed too; vice versa |
| TRN-14 | A crushed loss and a Core loss in the same advance → reason `crushed` |
| TRN-15 | `revive()` after an Endless loss: `revived{turn}`, rows 9–11 emptied (blocks emit `blockDestroyed{cause: revive}`), the turn finishes (turn 2, new row at row 1, rows above unchanged), `revives` = 1 (snapshot round trip); not lost → `WRONG_PHASE`; a level → `NOT_ENDLESS` |
| END-01 | Easy (or no difficulty) is the classic start: turn 1, 1 ball, the turn-1 row at row 1, same hash as before |
| END-02 | `ENDLESS_DIFFICULTY` = easy 1/1/1, medium 10/10/4, hard 25/25/6 (turn/balls/rows); Medium and Hard start on that turn with that many balls, row 0 empty, rows 1…rows filled with the newest (strongest) row on top |
| END-03 | The difficulty is in the snapshot config (`{mode: endless, difficulty}`; Easy omits it) and survives `restoreRun` with the same hash |
| END-04 | App: Endless starts at `settings.difficulty`; Home shows that difficulty's best and runs; a Hard loss records `bestHard` and `runsHard` only |
| DNG-01 | `dangerColumns(state, out)` lists the columns of row 10 holding a non-steel block or a non-golden Core (the cells the next advance loses on), in column order; steel, pieces, pickups and a Golden Core don't count; empty board → 0 |

### 4.7 Speed controls (M1; turbo M4)
| ID | Spec |
|---|---|
| SPD-01 | Multiplier 1 at tick 359, 2 at 360 and 959, 3 at 960 |
| SPD-02 | Turbo → 4; off → back to auto |
| SPD-03 | Same inputs at 1× vs forced 4× through the real loop → identical per-turn hashes |
| SPD-04 | `recall` at 239 → `NOT_AVAILABLE`; at 240 → ok, `turnEnded{recalled:true}` |
| SPD-05 | Rings collected before recall still count |
| SPD-06 | `setTurnTick(10_799)` → next tick auto-recalls |

### 4.8 Pieces — Build & Break (M2; Booster/Portal/Splitter M4)
| ID | Spec |
|---|---|
| PCE-01 | Endless start: `pieceQueue()` has 3 entries, only Bumper/Mirror (locked types absent) |
| PCE-02 | `setPlacement` with a type ≠ `queue[0]` → `TYPE_MISMATCH`; row 11 (and row 0 in Endless) → `OUT_OF_RANGE`; occupied cell → `CELL_OCCUPIED`; portal entry = exit → `SAME_CELL`; in RESOLVING → `WRONG_PHASE`; empty queue → `NO_PIECE` |
| PCE-03 | A tentative placement is not in `grid`; `clearPlacement` removes it; a second `setPlacement` replaces the first |
| PCE-04 | `fire` with a tentative placement → written into `grid`, `pieceCommitted` emitted, queue advances by one, `piecesPlaced` +1 |
| PCE-05 | `fire` without a placement → queue unchanged (active piece carries over) |
| PCE-06 | Committed pieces advance with the board and take no damage from balls, bombs, Shockwave, or lasers |
| PCE-07 | Moving blocks treat pieces as occupied (BLK-07 variant) |
| PCE-08 | Booster: +1 bonus on entry, capped at +2 across three boosters; a block hit then takes `1 + bonus` |
| PCE-09 | Portal: a ball entering the entry appears at the exit center with unchanged velocity; `portalTravel` emitted; it does not re-trigger at the exit; entering an exit directly does nothing |
| PCE-10 | Splitter: a regular ball becomes three: it continues, two bonus balls leave at its velocity turned −30° then +30° (straight up → (∓6, −10.392…), speed 12); re-entering the same splitter in the same flight spawns nothing; a bonus ball passing it spawns nothing |
| PCE-14 | After `fire()`, pool capacity ≥ `ballCount × (1 + 2 × splitters) + 2 × clusters`; a turn that hits that worst case allocates nothing inside `tick()` (30 balls, 2 splitters, 2 clusters → 124 bonus balls) |
| PCE-16 | A ball uses a portal pair at most once per flight: an exit straight below its entry gives one `portalTravel` and the turn ends normally (no hard-cap loop); a laser on that line fires at most 3 times (QA-T1-01/02) |
| PCE-15 | A Splitter adds +1 ball (`splitGain`) the first time a regular ball goes through it each turn, again next turn; two splitters in the path → +2 |
| PCE-11 | Bag (endless): (property) every 6 consecutive draws after a refill contain each unlocked type with the correct multiplicity; Booster absent before turn 8, Portal before 15, Splitter before 25 |
| PCE-12 | Level queue: pieces come out in the listed order; after exhaustion `pieceQueue()` is empty and `setPlacement` → `NO_PIECE` |
| PCE-13 | Placing pieces never changes the rows that spawn (same seed, with vs without placements → identical spawned rows) |

### 4.9 Blocks (M1 square; M4 rest)
| ID | Spec |
|---|---|
| BLK-01 | `S5` hit → hp 4, `blockHit{hpAfter:4}` |
| BLK-02 | Each triangle orientation deflects per its hypotenuse (table-driven; e.g. `triNE` from straight below exits with vx < 0) |
| BLK-03 | Bomb destroys the 8 neighbors (incl. Steel); the ring, piece, and Core there remain |
| BLK-04 | Bomb chain at (3,3),(3,4): `bombExploded` order and destroyed-event order match BFS/row-major |
| BLK-05 | Steel: ball bounces, lasers don't affect it, Shockwave destroys it |
| BLK-06 | Cluster at (2,3) → bonus balls at (350,250) with (−7.2,−9.6) and (7.2,−9.6) |
| BLK-07 | Moving: free → moves; blocked → reverses and moves; both blocked → stays with direction reversed |
| BLK-08 | `M> M> . . . . .` → `. M> M> . . . .` |
| BLK-09 | Meter charges from ball damage only (incl. booster bonus), not laser/bomb/shockwave/golden core |

### 4.10 Pickups (M1 ring; M4 rest)
| ID | Spec |
|---|---|
| PU-01 | Ring triggers once and is removed; a second ball passes freely |
| PU-02 | Coin → `coinsThisRun` +1 |
| PU-03 | `LH` at (4,2) with `S5` at (4,0),(4,6) and Steel at (4,3): one entry → both S at hp 4, Steel untouched; a later re-entry fires again |
| PU-04 | `LV` hits its column; `LX` hits row + column |
| PU-05 | Laser damage = shot damage + triggering ball's booster bonus |
| PU-06 | Off-board pickups never trigger |
| PU-07 | Distance exactly 40 → no trigger; 39.999 → trigger |
| PU-08 | Fired lasers removed at END_TURN; unfired ones persist |

### 4.11 Core — Target Core (M5; Golden Core M4)
| ID | Spec |
|---|---|
| COR-01 | Ball entering the Core trigger → `coreSunk`, all balls removed, phase WON, `won{turnsUsed: turn}`; the tick returns immediately (no END_TURN, no advance) |
| COR-02 | Remaining unlaunched balls never launch after the sink |
| COR-03 | A bonus ball (cluster/splitter) can sink the Core |
| COR-04 | Core advancing into row 11 at END_TURN → LOST `coreLost` |
| COR-05 | Balls pass over the Core (no collision) when they don't enter it from outside (e.g. a ball spawned inside: no trigger until it leaves and re-enters) |
| COR-06 | Bomb blast, Shockwave, and lasers leave the Core intact |
| COR-07 | A Core in an off-board row is inert; it becomes sinkable once on-board |
| COR-08 | Golden Core: destroys the lowest block row (Steel included, Bombs explode), +3 coins, removed, turn continues |
| COR-09 | Golden Core leaving the bottom → removed silently, no loss |
| COR-10 | Level guard rejects a level with zero or two `K` cells |

### 4.12 Abilities (M4)
| ID | Spec |
|---|---|
| ABL-01 | Cap = 10 × ballCount; charge never exceeds it; `meterFull` once per fill |
| ABL-02 | Not charged → `NOT_CHARGED`; RESOLVING → `WRONG_PHASE` |
| ABL-03 | Power Shot: next shot triple damage per hit (S20 → 17); the following shot back to normal |
| ABL-04 | Shockwave destroys the two lowest block rows incl. Steel; Bombs explode after; pickups/pieces/Core untouched; charge = 0; the row above survives |
| ABL-05 | Pierce: passes through three `S5` damaging each once per entry for 2 (S5 → 1 after up and down); reflects off Steel, walls, bumpers, mirrors |
| ABL-06 | Activating while armed → `ALREADY_ARMED` |
| ABL-09 | Shockwave while aiming: a Bomb it destroys explodes at once (its neighbour above the two rows is destroyed by `bomb` before any shot); a Cluster it destroys releases no balls |
| ABL-10 | `MAX_ABILITY_BUYS` = 5: the sixth `activateAbility({ bought: true })` in a run → `BUY_LIMIT` with nothing armed and `abilityBuys` still 5; a full meter still activates for free |
| ABL-08 | `activateAbility({ bought: true })` works with the meter not full, leaves the charge as it was, `abilityBuys` +1 (kept by snapshots); `ALREADY_ARMED` and `WRONG_PHASE` still apply |

### 4.13 Row generator (M1 basic; M4 specials)
| ID | Spec |
|---|---|
| GEN-01 | Golden: rows for seeds 1–5 at turns 1, 10, 50, 120 match `tests/golden/spawn.json` |
| GEN-02 | (property) block count ∈ [2,6] within the clamp formula; exactly one ring; ≤ 9 entities |
| GEN-03 | (property) HP ∈ {turn, 2·turn}; bomb HP = ceil(1.5·HP) |
| GEN-04 | (property) no Triangle < 5, Laser < 10, Bomb < 15, Cluster < 20, Steel < 25, Moving < 35 |
| GEN-05 | (property) ≤ 1 Steel per row |
| GEN-06 | Statistical (20 000 rows at turn 101, not a Golden Core turn, so a coin and a laser always find a free column): heavy 0.35 ± 0.02, coin 0.25 ± 0.02, laser 0.15 ± 0.02 |
| GEN-07 | Golden Core present iff turn % 10 = 0 (when an empty column exists) |

### 4.14 Levels (M5)
| ID | Spec |
|---|---|
| LVL-01 | 8 rows with startRow 4 → rows at board rows −3..4; `offRows` = 3 |
| LVL-02 | Off-board rows are inert for balls and triggers |
| LVL-09 | A save whose newest unlocked level is cleared (it was the last level when cleared) opens the next level on boot once an update ships more levels; nothing unlocks past the last level |
| LVL-08 | Off-board rows ignore Bomb blasts (bomb in row 0 leaves row −1 intact), Shockwave, and lasers; an off-board Moving block doesn't move until it is on-board |
| LVL-03 | Stars: turns = par3 → 3; par3+1 … par2 → 2; > par2 → 1 |
| LVL-04 | Cell parser round-trips every code (incl. `K`, `PM\`, `PA3`/`PZ3`); rejects `S0`, `Q3`, `TXX5`, unpaired `PA4`, `S5#3`, with row/col in the error |
| LVL-07 | Piece queue codes: `["PB","PM","PD","PA","PS"]` → bumper, mirror, booster, portal, splitter; rejects `PM/`, `PA1`, `PZ`, `PX` |
| LVL-05 | Every shipped level passes the guard; ids 1..500 contiguous; rows of 9; par3 ≤ par2; pre-placed portals paired |
| LVL-06 | Pre-placed pieces work like committed pieces from turn 1 |
| LVL-10 | Titles: 25–200 "Level n"; 201 "Steel Maze 1", 225 "Steel Maze 25", 226 "Bomb Field 1", 330 "Swarm 5", 351 "Iron Vault 1", 500 "Hive 25"; 12 distinct chapter names; `chapterOf(476)` = {chapter 11, Hive, 1} (RULE-LVL-10) |

### 4.15 Snapshots & hashing (M1; pieces M2)
| ID | Spec |
|---|---|
| SNP-01 | `restoreRun(snapshot())` → identical hash; every entity keeps its id and `nextEntityId` is unchanged |
| SNP-02 | Snapshot at turn 5 → restore → same inputs → identical per-turn hashes to the uninterrupted run (incl. piece queue/bag continuity) |
| SNP-03 | Tampered snapshot → `HASH_MISMATCH` |
| SNP-04 | Unknown `v` → `VERSION`; a grid of the wrong length (older board size) → `VERSION`; a level snapshot whose level id isn't known → `UNKNOWN_LEVEL`; `snapshot()` outside AIMING → `WRONG_PHASE` |
| SNP-06 | `restoreRun` of a hash-valid snapshot with an out-of-range field → `RANGE`: ball count 2,000,000 / 0 / 1.5, launchX −5000 or NaN, turn 0, meter < 0 or over the cap, an armed ability not the run's, an unknown piece, bagPos past the bag, a reused portal pair or entity id, negative coins / buys / revives / stats, a short or non-u32 RNG state |
| SNP-05 | A tentative placement is not in the snapshot; after restore `tentative` = null |
| HSH-01 | Canonical serialization is insertion-order independent |

### 4.16 Golden replays (from M1)
| ID | Replay |
|---|---|
| GLD-01 | Endless seed 1, 50 scripted aims, no pieces |
| GLD-02 | Endless seed 7, specials-heavy (bot, 80 turns) |
| GLD-03 | Levels 1, 5, 10, 16, 24 (bot solutions) → `won` at the recorded turns |
| GLD-04 | Abilities used ≥ 2× each (seed 7, 40 bot turns; seed 5 until the portal rule of 2026-12-10, after which it used Shockwave only once) |
| GLD-05 | Endless seed 3 with a placement every turn (all piece types), 60 turns |

Regenerate only with `pnpm golden:update` and a `test(golden): regenerate — <reason>` commit. Expected regenerations: M2 (the piece bag draws from `rngPieces` at run start and enters the hash), M3 (Endless spawns at row 1, RULE-END-02) and M4 (the generator gains the RULE-GEN-05..08 draws, which changes every spawned row).

### 4.17 Meta (M3 save basics; M6 rest)
| ID | Spec |
|---|---|
| SAV-01 | Empty storage → defaults |
| SAV-02 | Save/load round-trip |
| SAV-03 | Corrupt primary → backup, `recoveredFrom:'backup'` |
| SAV-04 | Both corrupt → defaults, no throw |
| SAV-05 | Every fixture `src/meta/fixtures/save.vN.json` migrates to `save.vN.expected.json` (v2 → v3: adds `onboarding` with both tours unseen; v1 → v2: `ball.default` → `ball.classic`, `theme.default` and `equipped.theme` dropped); a save with a version above `SAVE_VERSION` is not loaded as primary (backup/defaults are used) |
| SAV-06 | Previous primary copied to `.bak` before writing (only when it parses, SAV-22) |
| SAV-07 | Export/import round-trip (`activeRun` left out of the code; whitespace in a pasted code ignored); bad CRC, prefix, future version, invalid schema each rejected distinctly (`CRC`, `PREFIX`, `VERSION`, `SCHEMA`) with no change; a successful import keeps the old primary as `.bak` and the current `activeRun` and coins (SAV-19) |
| SAV-08 | 10 changes in 100 ms → 1 write (500 ms debounce); background → immediate flush |
| SAV-09 | A stored `activeRun` with an unsupported snapshot `v` is dropped; the rest of the save loads |
| SAV-10 | Default `settings.theme` is `'midnight'`; a stored unknown theme (`'system'`, `'dark'`, `'bogus'`) loads as `'midnight'` and the rest of the save is unchanged |
| SAV-11 | Cosmetics on load: an unknown or unowned equipped ball/trail loads as Classic/None; unknown ids in `owned` are dropped; `ball.classic`/`trail.none` are always owned; a shop theme in `settings.theme` that isn't owned loads as Midnight; Supporter items are dropped from `owned` and load equipped (Prism Opal, Gilded) only while `purchases.supporter` is true, else Classic/Midnight |
| SAV-13 | Export-code fuzzing and limits (fast-check): `decodeSave` never throws and only answers `ok` or one of the four errors for arbitrary text, arbitrary payload bytes with a valid CRC, arbitrary JSON in a valid code, and a valid save with one field replaced by arbitrary JSON; arbitrary JSON never imports; any one-character change to a code is rejected or decodes to the same save; 200k-deep nesting is `SCHEMA`; a code over `MAX_CODE_LENGTH` (whitespace not counted) and a deflate bomb (or a save padded past `MAX_INFLATED_BYTES`) are `SCHEMA` without inflating it all; negative, fractional or too-large coins/Endless stats, `highestUnlocked` outside 1…999, non-canonical level ids (`0`, `01`, `1000`, `x`), `bestTurns` < 1 or fractional, over-long timestamps, and any field of the wrong type are `SCHEMA` (import does not salvage); `__proto__`/`constructor` keys are rejected and never reach `Object.prototype` |
| SAV-12 | `resetProgress` (RULE-META-04): coins, levels, Endless stats, unlocks, cosmetics and `activeRun` back to defaults, `createdAt` renewed, Settings kept; a shop theme falls back to Midnight |
| SAV-14 | `onboarding`: a fresh save has `{ home: false, game: false }`; `resetProgress` keeps it; importing a code keeps the device's `onboarding` (and `activeRun`); on a device load a flag that isn't a boolean loads as `true` (seen) and the rest of the save is kept (SAV-21) |
| SAV-15 | Difficulty (save v4 on): defaults Easy; an unknown difficulty loads as Easy; a device save missing `bestHard` loads it as 0 (SAV-21; the v3 → v4 migration adds them, SAV-05) |
| SAV-17 | Audio settings: a fresh save has `sound` and `music` off with volumes 8 and 6; a save without `music`/`sfxVolume`/`musicVolume` loads with `music` = `sound` and the default volumes; non-number volumes load as the defaults and the rest round and clamp to 0…10; the version stays 5 |
| SAV-18 | `settings.menuTrack`: a fresh save has `'orbit'`; missing or unknown loads as `'orbit'`; the version stays 5 |
| SAV-16 | Save v5: `endless` = `{best, runs, bestMedium, runsMedium, bestHard, runsHard}` in a fresh save; a device save missing `runsHard` loads it as 0 (SAV-21; the v4 → v5 migration adds `runsMedium`/`runsHard` = 0 and keeps the old count as Easy's, SAV-05); export-code limits cover both counts (SAV-13) |
| SAV-19 | Import policy (QA-T3-01/04/06, RULE-META-17): `importMerge` keeps the device's `DEVICE_FIELDS` (`coins`, `activeRun`, `activeMove`, `activeRecorded`, `onboarding`) and takes levels, Endless stats, cosmetics and settings from the code; the app import keeps the device coins; a code with levels 1…999 at 3★ and `highestUnlocked` 999 imports with only levels 1…`LEVEL_COUNT` (3 × `LEVEL_COUNT` stars) and `highestUnlocked` = `LEVEL_COUNT` |
| SAV-20 | Range clamps and abilities (QA-T3-13/14): a device save with coins −500 / 12.5 / 1e300, `highestUnlocked` 0 / 1e9 / 7.9, bad level keys and out-of-range stars/`bestTurns`, or out-of-range Endless stats loads clamped (0, 12, `MAX_SAVE_COUNT`; 1, `LEVEL_COUNT`, 7; bad entries dropped) instead of being dropped; `abilitiesUnlocked` is deduped into game order on load and import (unknown ids dropped, `['powerShot']` if empty), so a duplicate never shows a turn-1 swap chip |
| SAV-21 | Per-field salvage (QA-T2-12): one damaged non-progress field (onboarding, any setting, timestamps, a null in `cosmetics.owned`, `cosmetics`, `endless` or one stat, `abilitiesUnlocked`, one level entry) loads with that field defaulted and the coins kept; only unreadable `version`, `coins`, `levels` or `highestUnlocked` drop the save; every v1…v4 fixture with any one top-level non-progress field deleted, null or a string still loads its coins |
| SAV-22 | Quarantine (QA-T2-04/05): a torn primary is copied to `bb.save.unreadable`, never to `.bak`, so a failed primary write after a backup load still leaves the good backup; a save from a newer build is quarantined, survives three writes and a later torn primary, and is loaded back (`recoveredFrom: 'quarantine'`) when this build can read it and the primary has a lower version; with a same-version primary the quarantine is ignored |
| SAV-23 | Failed reads (QA-T2-10): a read that fails twice gives `readFailed: true`; a store opened with `persist: false` never writes (flush resolves `false`) and the real save loads intact later; one failed read is retried and loads normally |
| SAV-24 | Write failures (QA-T2-13, QA-T3-05): `flush()` resolves `false` while storage rejects and `true` once the save is written (and when nothing is dirty); `onPersistFailure` fires once after two failures in a row and again only after a success and new failures |
| SAV-25 | Wall clock (QA-T2-03): `updatedAt`, a fresh save's `createdAt` and Reset's `createdAt` come from `Clock.wallNow()`, not the monotonic `Clock.now()` |
| SAV-26 | `activeMove` and `activeRecorded` (no version bump): missing loads as null; a malformed one (non-finite aim, non-object placement, negative recall tick or score) is dropped and the rest loads; both are dropped when there is no `activeRun`; the export code leaves both out and an import keeps the device's |
| SAV-27 | `settings.textSize` (no version bump, QA-T6-08): a fresh save is `standard`; missing or unknown loads as `standard`; `large` / `larger` load as saved; version stays 5 |
| ECO-01 | 1★ (+5) then 3★ (+15) = 20 total; repeating 3★ gives 0 |
| ECO-02 | Best stars/turns never decrease |
| ECO-03 | Clearing n unlocks n+1; failing doesn't |
| ECO-04 | Shockwave unlocks at first clear of 10, Pierce at 30 |
| ECO-05 | Purchase errors `INSUFFICIENT_COINS`, `ALREADY_OWNED` (built-in themes and defaults count as owned), `UNKNOWN_ITEM`; success deducts, owns and equips (a theme sets `settings.theme`) |
| ECO-06 | Equip unowned → `NOT_OWNED`; equipping an owned ball/trail/theme sets it; `itemState` reports `equipped` / `owned` / `buy` with the shortfall |
| ECO-07 | Endless (`recordEndless`): best only increases and runs +1, both per difficulty (`best`/`runs` = Easy, `bestMedium`/`runsMedium`, `bestHard`/`runsHard`); coins = floor(score/5) + 2 × collected (incl. Golden Core coins; QA-T3-16) |
| ECO-08 | Prices: `abilityPrice(buys)` = 15 + 10·buys for buys 0–4 (15…55); `continuePrice(revives)` = 50, 100, 200, then null; `AD_REWARD_COINS` = 25; `spend` refuses `INSUFFICIENT_COINS` without changing coins |
| ECO-09 | A continued run records again with `prior`: no second run, coins = this run's total − what the first recording paid |
| ECO-11 | A new save (`defaultSave`) starts with `STARTING_COINS` = 100 coins; Reset progress gives the same 100 (RULE-META-11) |
| ECO-13 | `abilityPrice(buys)` is null from buys = 5 (`MAX_ABILITY_BUYS`); App: after five bought uses in a run `abilityPrice()` is null and `buyAbility()` spends nothing (RULE-ABL-05, QA-T3-08) |
| ECO-12 | App: while the meter is full `abilityPrice()` is null and `buyAbility()` spends nothing and arms nothing (RULE-ABL-05; QA-T1-11) |
| ECO-10 | App: buying an uncharged ability spends 15 and arms it; `abilityPrice()` is null while armed, 25 next turn; short of coins → no buy |

### 4.18 Input: devices, intents, controllers (M3)
| ID | Spec |
|---|---|
| INT-01 | Pointer drag on the board → `AimSet(dir)` with dir = finger − launch point in world units |
| INT-02 | Pointer drag starting on the tray's active piece → `PlaceMode(on)` + `CursorTo(hovered cell)`; drop → `Place`; drop outside the board → `PlaceMode(off)`, no placement |
| INT-03 | Tap on a placed mirror → `Rotate`; drag a placed piece onto the tray → `TakeBack` |
| INT-04 | ArrowLeft/Right → `AimStep(+1/−1)`; held: first repeat at 400 ms, then every 60 ms, step size 6 once held > 400 ms (FakeClock) |
| INT-05 | Enter in aim mode → `Fire`; in place mode → `Place`; ArrowUp → `PlaceMode(on)`; Escape → `Back` |
| INT-06 | During RESOLVING: Enter → `Turbo` toggle; ArrowDown held 500 ms → `Recall` (released earlier → nothing) |
| INT-07 | Gamepad (standard mapping): A = Fire/Place, X = PlaceMode, Y = Rotate (place mode) / Ability (aim mode), left stick → `AimSet` snapped to the nearest `AIM_TABLE` entry |
| INT-08 | Pointer on the fine-aim bar (aim mode): nothing until 4 pt of travel; then moves emit `AimNudge(dx × gain)` with gain 0.15°/pt for a slow drag (≤ 0.1 pt/ms), 1.2°/pt for a fast one (≥ 1.0 pt/ms), linear between (timestamps, dt clamped 4–100 ms); release emits nothing (no Fire); ignored while resolving |
| INT-09 | A tap on the fine-aim bar (under 4 pt of travel) → one `AimNudge(−0.1°)` on its left half, `AimNudge(+0.1°)` on its right half; no other intent |
| INP-01 | Aim controller: `aimIndex` defaults to 164 and clamps to [0, 328]; step input fires exactly `AIM_TABLE[aimIndex]` |
| INP-02 | Aim controller: the last device type wins (pointer after keys uses the free vector and vice versa) |
| INP-03 | Invalid pointer aim or dragging below the launch line → no `fire` |
| INP-04 | pointercancel → IDLE, no fire; a second simultaneous pointer is ignored |
| INP-05 | Any intent during RESOLVING other than Turbo/Recall/Pause is ignored |
| INP-06 | Placement controller: the cursor clamps to rows 0–10 (Endless: 1–10), cols 0–8; `Place` on an invalid cell is refused (no core call succeeds) |
| INP-07 | Portal flow: PLACING_ENTRY → PLACING_EXIT → `setPlacement({type:'portal', entry, exit})` |
| INP-08 | A `pointerdown` whose target is inside a `[data-pointer-ignore]` element (the coach card) starts no gesture and isn't `preventDefault`ed, so its buttons click normally; elsewhere input is unchanged |
| INP-09 | `onFirstGesture(doc, cb)`: listens for `pointerdown`, `touchend` and `keydown` (passive), calls back once on the first, reads nothing from the event, and removes all three listeners |
| INP-11 | `attachSegmentedDrag(el)`: a press on a `[data-segmented]` group that moves under 6 px clicks nothing extra; a drag sets `data-dragging` and `--seg-drag` (rubber-banded past the last option, never more than `SEGMENT_RUBBER_PX` over), clicks the option under the thumb whenever it changes, clears both on release and swallows the browser's click after the drag; presses outside a group are ignored; detach removes the listeners |
| INP-13 | Segmented drag feel: a thumb grabbed off-centre moves by the finger's travel (no jump to the finger); fast travel sets `--seg-stretch` above 1 and at most 1 + `SEGMENT_MAX_STRETCH`, cleared on release; a quick flick released over one option lands on the next; the same drag released after a pause picks nothing new |
| INP-14 | Fire guard (QA-T6-03): `guardBoard(FIRE_GUARD_MS)` (300 ms, called by bootstrap whenever the screen becomes GAME) makes board presses that start before it ends do nothing, even when released after it (no AimSet, no Fire), judged by the press event's own time so a press handled late still counts as inside; it also holds until `frameShown()` (bootstrap, after each game frame) has run twice since the guard started, so a press queued behind a slow first frame and stamped late (WebKit) stays ignored; tray and aim-bar presses stay live; `reset()` doesn't restart it; after it a press aims and fires as usual |
| INP-18 | `onGesture` calls back on every `pointerdown`, `touchend` and `keydown`, reading nothing from the event (ADR 0008), passive listeners |
| INP-19 | Home orbits (`input/devices/orbitTouch.ts`): `orbitAt(dx, dy, size)` gives o1/o2/o3 within `ORBIT_HIT` of 0.46/0.36/0.26 × size and null elsewhere (the Core, between bands, outside); a drag along an orbit dispatches one `orbitflick` on the stage with that orbit and its angular speed in turns/s (sign = direction); a slow drag (under `FLICK_MIN`) dispatches nothing; a quick tap next to a `[data-orbit-ball]` dispatches `orbittap` with its orbit and ball and no flick; presses on a button or floater, or under Reduced motion, dispatch nothing |
| INP-15 | Text fields (QA-T6-04): `keys.attach` ignores keydowns whose target is an `input`, `textarea`, `select` or `[contenteditable]` (Backspace, Space, Enter, arrows aren't prevented and emit nothing); Escape there still emits Back; outside a field the same keys are ours again |
| INP-16 | VoiceOver fine aim (QA-T6-06): `attachAimSlider` turns an `input` event on `[data-aim-slider]` into `AimNudge` of `data-aim − value` degrees (90.0 → 90.1 = −0.1, i.e. left) and updates `data-aim`; no change or another range input emits nothing; detach stops it. Arrow keys on a range, checkbox or other non-typing input are ours (Nav in menus, AimStep in game); a text input keeps them |
| INP-17 | `attachTiltDrag(el)`: a press on a `[data-tilt]` element that moves under 6 px sets nothing and leaves its click alone; a drag sets `data-tilting` and `--tilt-x`/`--tilt-y` from `tiltFor(dx, dy)` (−dy/6, dx/5, clamped to ±18°), clears them on release and swallows the browser's click after the drag; presses outside `[data-tilt]`, and every press under Reduced motion, are ignored; detach removes the listeners |
| INP-12 | `AimController.degrees()`: 90 for straight up, below 90 when aimed right, above 90 when aimed left, null with no valid aim |
| INP-10 | `AimNudge(deg)` turns the current aim (step or pointer) by deg, positive = right; clamps to `AIM_TABLE[0]` / `AIM_TABLE[328]`; the result fires as is |

### 4.19 Layout (M3 phone; iPad 2026-12-10; M10 tv)
| ID | Spec |
|---|---|
| LAY-01 | Phone 440×956, insets 62/34 → board, tray, and HUD don't overlap; board aspect 0.75; centered |
| LAY-02 | Phone 375×667 → fits; scale > 0.33 (the board is 900 × 1200 units); at least 6 pt between the board and the tray |
| LAY-03 | (property) `screenToWorld(worldToScreen(p))` ≈ p |
| LAY-04 | TV 1920×1080 → board inside the 5% overscan margin, full height of the safe area; panels fill the remaining width (no uncovered region) |
| LAY-05 | `uiScale`: 440×956 and 375×667 → 1; 320×1133 (narrow split view) → 1; 820×1180 → 1.3 (capped); 1180×776 → 1.14; 744×1089 → 1.24; always in [1, 1.3] |
| LAY-06 | iPad portrait 820×1180, insets 24/20 → `stack`; HUD/tray/bar heights 64/84/96 × uiScale; no overlaps; all inside the safe area; HUD, tray and bar share one column centered on the board, at least as wide as the board and 440 × uiScale; at least 14 × uiScale between the HUD and the board and between the board and the tray; scale > 0.6 |
| LAY-07 | iPad landscape 1180×820, insets 24/20 → `side`; board height = safe height − 32; one column right of the board (left with `handed = 'left'`), 360–440 × uiScale wide, HUD top level with the board top, bar bottom level with the board bottom, tray right above the bar; board + column centered; scale ≥ 1.05 × the stack scale |
| LAY-08 | (property) any viewport 320–1400 × 560–1400, insets 0–60 / 0–40, either hand: board, HUD, tray and bar inside the safe area with no overlaps, board aspect 0.75, `side` only when the window is wider than tall; 440×956 phone rects are unchanged from LAY-01 |

### 4.19a Motion helpers (`src/render/motion.ts`, GDD §11)
| ID | Spec |
|---|---|
| FX-01 | `easeOutCubic` and `easeInOutCubic`: 0 → 0, 1 → 1, monotone, clamped outside [0, 1]; easeInOut(0.5) = 0.5 |
| FX-02 | Recall: each ball glides from where it was to the launch point; at 0 ms it is at its start, at 420 ms (+ its stagger) it is at the launch point and gone; the midpoint follows easeInOut; stagger ≤ 120 ms in total; alpha 1 until 80% then fades to 0 |
| FX-03 | Landing: a landed ball slides along the floor from its landing x to the next launch x in 200 ms |
| FX-04 | Rows advance: the slide offset is −100 at the start, 0 at 240 ms and after, eased out; a second advance restarts it |
| FX-05 | Reduced motion: no glides are kept, the slide offset is always 0, and the guide phase stays 0 |
| FX-07 | `BallTrail`: a ball drawn at alpha 0 is at its previous-tick position, at alpha 1 at its current one, halfway at 0.5; a ball that wasn't alive at the previous tick, or moved > 30 units in one tick (portal), is drawn at its current position |
| FX-08 | `Sparks.burst(x, y, n, …)`: n live sparks that start at the origin, spread evenly (their mean stays near the origin), stay within speed × life of it, and are all gone after their life; past 256 the oldest are reused |
| FX-09 | `Shake`: offset 0 with no kicks; right after a kick its size is ≤ the kick, 0 after 220 ms; kicks add up to at most 18; Reduced motion → always 0 |
| FX-10 | `FloatTexts`: a "+1" rises 60 units and fades to 0 over 600 ms; at most 8 alive (oldest reused) |
| FX-11 | `breathe(now, id)` stays in [0.92, 1.08] and differs by id; `hitPulse(now, start)` is 1 before the hit and after 80 ms, peaks at 1.06 at 40 ms; Reduced motion → 1 |
| HAP-02 | `feedbackFor`: ring and coin → light + their SFX, laser and bomb → medium + laser/boom, ability → medium, booster → light; blockHit → no haptic; a `ballBounced` on a bumper → `boing` (no haptic), other bounces → nothing; `HapticGate.play('medium')` throttled to one per 90 ms independently of light |
| DNG-02 | `dangerPulse(now, reduced)`: stays in [0.35, 1], repeats every 800 ms, peaks at 0 ms; with Reduced motion it is always 1 |
| FX-12 | `TrailBuffer`: a position is kept only after the ball moved ≥ 14 units since the last kept one, and when it moved further in one frame the gap is filled with positions every 14 units along the segment; a move longer than `TRAIL_JUMP` (300, a portal) restarts the trail at the new position; at most `length` (≤ 10) newest are kept, newest first; `clear(slot)` empties a slot; slots are independent; `trailDot(k, n)` alpha and scale fall with k and stay in (0, 1]; no allocation after construction |
| FX-13 | `trailStyle`: alpha and scale match `trailDot` for a plain trail; `grow` makes older dots bigger; `size` scales them; `zigzag` alternates the sideways offset sign; `drift` stays within ±drift; `spin` turns the rotation with time; `flicker` keeps alpha in (0, base]; under Reduced motion rotation from spin and flicker are off; palette index cycles with k |
| FX-14 | `squash(now, start, reduced)`: 1×1 before the hit and from 60 ms on; at 30 ms (1.15, 0.85); Reduced motion → 1×1 |
| FX-15 | `implode`: at 0 ms core 1, ring 0, alpha 1; over 500 ms the core scale never grows and the ring never shrinks; at 500 ms core 0 and alpha 0; Reduced motion → core 0 at once. `desaturation`: 0 before the loss, between 0.5 and 1 at 200 ms, 1 from 400 ms; Reduced motion → 1 |
| FX-17 | `lossGrey(now, lostAt, phase, reduced)`: the loss desaturation while the run is LOST, 0 in any other phase (after a Continue) and before a loss; the renderer drops the board filter at 0 |
| FX-16 | `PerfMonitor`: 16.7 ms frames never turn performance mode on; a 2 s gap is ignored; 25 ms frames turn it on after 3–3.1 s and it stays on when frames speed up; a 150 ms hitch every 60 fast frames doesn't; forced on for TV. `sparkCount(n, perf)` = n, or round(0.3n) ≥ 1 in performance mode |
| FX-06 | Guide dots: spaced 26 units along the path (across bounces), none on a portal jump; the phase shifts every dot forward; radius and alpha never increase along the path; a bounce ring at each interior point that isn't a portal jump; the end marker is the last point |

### 4.20 App shell (M3)
| ID | Spec |
|---|---|
| FSM-01 | Table-driven legal transitions; illegal ones throw (dev) / are ignored (prod) |
| FSM-02 | Background during GAME → PAUSED + save flushed |
| FSM-03 | Foreground stays PAUSED |
| FSM-04 | Levels flow: Home → map → level (locked levels refuse); a level run never touches the Endless `activeRun`; a win records stars/coins, unlocks the next level and shows level results (Next plays it); a loss shows the reason and changes no progress; Retry and Pause › Restart replay the level; Map returns; clearing 10 unlocks Shockwave and the next level starts straight away with it; Back to menu from a level → Home |
| LOOP-01 | 16.667 ms frames at 1× → 2 ticks/frame |
| LOOP-02 | Multiplier 3 → 6 ticks/frame |
| LOOP-03 | 5 s gap → ≤ 16 ticks, accumulator reset |
| LOOP-04 | Paused/menus → no rAF scheduled |
| LOOP-06 | A frame whose `step` or `afterFrame` throws is passed to `onError` and the next frame is still scheduled; an `onError` that stops the loop leaves nothing scheduled (QA-T2-08) |
| LOOP-05 | `alpha()` is the leftover accumulator over one tick, in [0, 1): 0 right after start, 0.5 after a 12.5 ms frame at 1× (1 tick run, 4.17 ms left) |
| HAP-01 | `HapticGate`: block-destroyed impacts are throttled to one per 90 ms; nothing plays with the Haptics setting off |
| DNG-03 | `HapticGate.turnStart(danger)`: a warning haptic once per turn when that turn starts in danger, none when not in danger or haptics are off |
| FSM-05 | Run finale: winning a level saves progress at once but stays on GAME with `finale: 'won'` for `FINALE_MS.won`, then RESULTS; Pause and background don't pause it meanwhile; with Reduced motion a run goes to RESULTS at once (losses use `FINALE_MS.lost`) |
| FSM-07 | A fired shot is committed (RULE-TURN-07): Fire writes the pre-fire snapshot and the move (placement, aim, later the recall tick) at once; Back to menu or an app kill mid-shot, then Resume, finishes that turn exactly as fired (same hash as playing it straight, recall at the same tick, an armed ability included) and play goes on from the next turn; a losing shot is recorded as lost on Resume (QA-T3-02) |
| FSM-08 | Continue › Back to menu (or app kill) › Resume › lose again: still one run and only the coins earned since the first loss; the recorded loss is saved with the run as `activeRecorded` (QA-T1-04, QA-T2-01, QA-T3-03) |
| FSM-09 | A bought ability is written with its coins in one flushed update (the AIMING snapshot with it armed, or Shockwave's blast done); Back to menu and Resume keep it (QA-T1-05, QA-T2-02, QA-T3-12) |
| FSM-10 | `continueRun()` revives first, then writes the spend and the new turn's snapshot in one flushed update, so a crash right after a Continue loses neither (QA-T2-11) |
| FSM-06 | Continue: after an Endless loss `view().continueOffer` = `{price: 50, adAvailable}`; `continueRun()` spends it, revives, saves the new turn as `activeRun`, RESULTS → GAME; a second loss counts no new run and offers 100; short of coins → refused; level runs never offer it |
| FSM-11 | Reset progress or Import from Settings opened in Pause ends the run (no session) and closes to Home; from Home, Settings stays open (QA-T2-06) |
| FSM-12 | Pause › Restart of an Endless run keeps the run's difficulty and ability even after the Home switch and last ability changed (QA-T2-07) |
| IAP-01 | `meta/purchases.ts` with `FakeStore`: a verified `coins.1500` adds 1,500 coins, flushes the save, then finishes the transaction (in that order); the same transaction id again is finished without coins (RULE-META-07) |
| IAP-02 | Cancelled, pending and failed purchases change nothing; a store that isn't available hides the Coins tab's Buy buttons and shows "Store unavailable" |
| IAP-03 | Supporter: an entitlement at launch grants 1,000 coins once (not again after relaunch or Restore), unlocks the Supporter ball and theme, survives Reset progress (RULE-META-08); the Supporter ball and theme are owned only by the flag (a stray id in `owned` doesn't count), `purchase` says `UNKNOWN_ITEM` with any coins, `itemState` is `supporter` without it and owned/equipped with it, equipping works, owning equips nothing, `ownedIds` lists them while owned; an export code names Classic/Midnight in their place and imports that way |
| IAP-05 | Refunds (`FakeStore` revocations, RULE-META-18): a revoked granted `coins.1500` removes 1,500 coins, never below 0; the same revocation again changes nothing; a revoked Supporter removes its 1,000 coins (floor 0), its ball, theme, bonus and ad-free, with an equipped Supporter ball/theme falling back to Classic/Midnight; a revocation of an id never granted changes nothing |
| IAP-04 | Supporter bonus: shown where Watch an ad would be, with the same limits; claiming adds 25 coins; never shown without the entitlement. Restore says "Purchases restored" or "Nothing to restore" (RULE-META-09); Redeem code opens the store's sheet and a redeemed product is granted like a purchase |
| IAP-06 | Native adapter `createNativeStore(plugin)` (`platform/nativeStore.ts`) with a fake `Store` plugin: `available()` true; `products()` lists only `STORE_PRODUCTS` ids with their display prices and is `[]` on a plugin error; `buy` maps the four results and reads anything else or an error as `failed`; a `purchase` event becomes a `StorePurchase` whose `finish()` calls `finish({transactionId})`; `revoke` events reach `onRevoke`; events, entitlements and restores for unknown product ids are dropped (errors → `[]`); `redeemCode` never rejects; the plugin's `start()` is called once, after the purchase and revoke listeners are attached |
| DLY-01 | `meta/daily.ts` `dailyState(save, today)`: first ever → day 1 claimable; claimed today → not claimable; claimed yesterday → next day (7 → 1); last claim 2+ days ago → one day back, never below 1; today before the last claim (clock moved back) → not claimable |
| DLY-02 | `claimDaily`: grants 10/15/20/25/30/40 coins for days 1–6 and 100 coins + one free power-up on day 7, records the date, flushes; a second claim the same day is refused |
| DLY-04 | Free power-ups: `freeAbilities` never exceeds 3 (a day-7 claim at 3 still pays 100 coins); using one counts toward the run's 5 buys at price 0 and doesn't raise the next coin price; claims after moving the date forward are allowed (RULE-META-10, QA-T3-09) |
| DLY-03 | App: a stored free power-up makes the Buy ability chip read "Use free power-up", costs 0 and decrements the count; Home shows the Daily reward card once per new day and not again after Claim; the card takes focus on Claim and, once gone, hands focus to Home's first control (UI-08) |
| GC-01 | `meta/gameCenter.ts` `gcSync(save)`: the three Endless boards take `save.gameCenter` (played bests), never `endless.best*`; `bb.levels.stars` is the sum of all level stars; a fresh save gives zeros and 0% everywhere (GDD §13) |
| GC-02 | Played bests (save v6): `recordEndless` raises `gameCenter[difficulty]` only above its value (a continued run counts once with its final turn); the export code leaves `gameCenter` out; import keeps the device's `gameCenter` even when the code's `endless.best*` are higher; Reset progress clears it |
| GC-03 | Achievements: each of the ten ids in GDD §13 reports `floor(100 × value / target)` capped at 100 (levels cleared, total stars, best played turn on any difficulty, Hard played best); 23 levels cleared → `bb.ach.levels.24` at 95; the list of ids and points matches the GDD table (total 510) |
| GC-04 | App wiring with `FakeGameCenter` (`app/gameCenterSync.test.ts`): `signIn()` runs once, from `startGameCenter()` after Home first renders, never before or during BOOT; a signed-in player triggers one `submit` + `report` with `gcSync(save)` (signIn's answer and the `player` event together still sync once), pays the first-time bonus with the toast "Game Center connected · +50 coins" and writes it, and syncs again after an Endless run is recorded and after a level win; an already-paid bonus shows no toast; nothing is sent while signed out (declined, or signed out later; a later sign-in syncs then) or when `available()` is false; `showGameCenter` opens Apple's view only while signed in; a rejected call never reaches the UI |
| GC-05 | UI (`ui/gameCenter.test.tsx`): Home shows the trophy button ("Game Center leaderboards", first in the top bar, left of Settings) and Settings the Game Center group's "Signed in as *nickname*" row only while a player is signed in (tapping either calls `show('leaderboards')`), plus an Achievements row (`show('achievements')`); signed out, Settings reads "Not signed in, use the Settings app" with no buttons; without Game Center (`available()` false) neither appears; with Game Center the Reset progress second confirmation adds "Game Center scores and achievements stay." |
| GC-06 | Achievement coins (RULE-META-15): `payAchievements` pays each achievement's points once when it reaches 100%, whether or not Game Center is available, records it in `achievementsPaid`, and pays nothing twice (relaunch, re-sync); a save that already meets several on its first v6 launch is paid for all of them at once; Reset progress clears `achievementsPaid` |
| GC-07 | Sign-in bonus (RULE-META-16): the first sign-in adds 50 coins and sets `gameCenter.signInBonus`; signing out and in, Reset progress and an import never pay it again; `GC_SIGNIN_BONUS = 0` pays nothing and shows no toast |
| GC-09 | Web `?testgc` (`platform/web.test.ts`): `createTestGameCenter()` is available, `signIn()` resolves `{alias: 'Tester'}` at once and emits it to `onPlayer`, and `submit`, `report`, `show` and sign-ins are recorded in its log; `gameCenterFor` returns it only for `?testgc` in a dev/E2E build (else `noGameCenter`); `?testgc=out` is available with no player |
| GC-08 | Native adapter `createNativeGameCenter(plugin)` (`platform/nativeGameCenter.ts`) with a fake `GameCenter` plugin: `available()` true; `signIn()` resolves `{alias}`, or null for a null or empty alias or a plugin error; `player` events reach `onPlayer` (null when signed out); `submit`, `report` and `show` pass through, empty lists send nothing, and failures resolve quietly |
| ADS-01 | `watchAd()`: no provider → false, no offer; closed early → no coins; watched → +25 coins (opt-in only, ADR 0009) |
| ADS-02 | Ad limits (RULE-META-06, QA-T2-09/T3-07): a second `watchAd()` while one is showing returns false and shows no ad (`adAvailable` false meanwhile); offered only on an Endless Run over, once per Run over (gone after a reward, back on the next Run over, still there after an ad closed early); at most `AD_DAILY_CAP` = 5 rewards per local day, counted in storage key `bb.ads` (`{day, count}`) across launches; a new day starts over |
| SFX-01 | Sound packs (`renderPack`): each of the 4 packs renders all 10 voices, each 30–2000 ms with a peak in (0.05, 1], first and last samples near 0 (no click), finite, the same samples every time; one pack ≤ 256 KB as 16-bit samples (`packBytes`) |
| SFX-02 | `SfxGate`: a sound replays only after its minimum gap; at most 8 voices at once; nothing with Sound off; `play` returns whether it played and passes the semitones on |
| SFX-03 | `WebAudioEngine` (fake `AudioContext`): nothing plays before `unlock`, while disabled, at SFX volume 0, or while suspended; `unlock` creates and resumes one context renders the pack once (the music bank on the first music tick); `play(cue, semis)` starts one source per cue note at `currentTime + at`, with `playbackRate` 2^(semis/12) from the nearest root; `setPack` re-renders only on a change; no Web Audio → silent, no throw |
| SFX-04 | Cues (`CUES`): every `SfxId` plus `startup` has at least one note; every voice named is rendered by every pack; every pitched note (note, high note, pop, sub) is in D major; `core` is Bounce-back (six bounces with shrinking gaps that climb, then a chord) and `startup` climbs the Dmaj9 arpeggio |
| SFX-05 | `HitChain` (chain B): semitones 0, 4, 7, 11, 14, 12, 16, 19, 23, 26, then 12, 16, 19, 23, 26 cycling; `reset` starts at 0 again; bootstrap advances it only for played hits and resets it on `turnEnded`; `packForTheme` maps every `ThemeId` (glass/wood/paper/retro, GDD §14) |
| MUS-01 | Tracks (`music.ts`): `eventsBetween` is pure and deterministic, returns events in beat order inside the window, wraps at the loop end (the window across the loop point equals the two halves), and every pitched note of Orbit and calm Pulse is in D major; danger Pulse adds kick, bass and hats; the music bank renders every instrument ≤ 640 KB as 16-bit samples |
| MUS-02 | `WebAudioEngine` music (fake context and clock): no music before unlock, with Music off or at volume 0; `setMusic` schedules only the notes inside the lookahead window at exact context times; a track change fades the old track out and starts the new one at beat 0; `duck` lowers the track gain; `suspend` stops the scheduler until `resume` |
| MUS-04 | Other apps' audio: `setOtherAudio(true)` makes the director ask for no track whatever the screen, sound effects still play; `setOtherAudio(false)` brings back the screen's track; the web/fake `AudioFocus` reports false |
| MUS-05 | Menu tracks: Glow Up, Lava Lamp, Bayou Bounce, Corner Store Club, Summer Static, Neon Diary, Sunset Funk, Island Hours and Rooftop Bounce meet MUS-01's rules (pure, ordered, loop wrap, pitched notes in D major) and use only instruments in their `TRACK_INSTRUMENTS` set; each track's set renders ≤ 640 KB and all instruments ≤ 1.5 MB as 16-bit samples; `musicFor` plays the picked track on menu screens and in game |
| MUS-03 | `musicFor`: the picked track (Orbit by default) on HOME, LEVEL_MAP, SHOP, SETTINGS, RESULTS and GAME (intensity 1 while in danger), ducked in PAUSED; nothing in BOOT; bootstrap applies music, pack and volumes when the screen, danger, theme or audio settings change, and plays `startup` once when audio unlocks on Home |
| MUS-06 | One track everywhere (2026-12-11): Pulse is a pick (`isMenuTrack('pulse')`, after Orbit, with its own sleeve art); the director asks for the same picked track on Home and in GAME, so moving Home → GAME → PAUSED → Home never changes the track (only intensity and duck); Pulse still gets intensity 1 in danger |
| MUS-07 | Interrupted audio comes back (2026-12-11): after unlock, a context that went `interrupted` or `suspended` (iOS interruption) is resumed by the next `unlock()`; a refused resume doesn't throw and is retried by the next call; `unlock()` never resumes while the app is backgrounded (`suspend()`), and `resume()` from foreground does |
| MUS-08 | Start at launch (2026-12-11): `autoStartAudio(isNative, settings)` is true only in the native app with Sound effects or Music on; once audio is live, the director plays `startup` the first time the screen is HOME with Sound on, whether audio went live before Home appeared (launch) or on Home (a tap), and never twice |
| MUS-09 | `WebAudioEngine.beatClock()`: null before the context exists or with no track; with a track playing it gives the track's bpm and `origin = performanceTime + (trackStart − contextTime) × 1000` from `getOutputTimestamp()`; `FakeAudio.beatClock()` returns what the test set |
| ERR-01 | Injected invariant violation (prod) → last snapshot restored, toast emitted |
| ERR-02 | Global handlers: an uncaught `error` is logged to the ring buffer and shows the error banner ("Something went wrong", Reload / Dismiss, one at a time); an `unhandledrejection` is logged only; Chrome's benign ResizeObserver notice is logged only (QA-T2-08) |
| ERR-03 | A failed boot (e.g. no WebGL) removes the boot intro and shows the "couldn't start" screen, naming WebGL when it is unavailable, with Try again (reload) (QA-T2-08) |
| ERR-04 | `AppController.frameError(e)`: prod logs it, restores the last turn snapshot with "Turn reset" and keeps going; the third error within 5 s gives up (false: the loop stops and the banner shows); dev gives up at once |

### 4.20a Rewind a turn (2026-12-13, GDD RULE-TURN-08)
| ID | Spec |
|---|---|
| RWD-01 | `rewindPrice(used)` = 20 + 10·used for used 0–4 (20…60), then null; `MAX_REWINDS` = 5 |
| RWD-02 | `rewindOffer()` is null on the run's first turn, while RESOLVING, with an ability armed, right after a rewind or a Continue (until the next Fire), and after 5 rewinds; after a shot, while AIMING, it is `{price, turn}` with `turn` = the turn it goes back to; `rewind()` with too few coins returns false and changes nothing |
| RWD-03 | `rewind()` after a shot: spends the price, the run's hash equals the pre-Fire snapshot's, the turn, balls, meter and `coinsThisRun` are back, the fired placement is the tentative piece again, the aim is the fired direction and `session.lastShot` is it; the next offer is null until a Fire, then 30 |
| RWD-04 | Same future: after a rewind, firing the same move again ends in the same state hash as the first time (the seeded row and pieces come again) |
| RWD-05 | From a loss: an Endless Run over offers `rewindOffer` next to Continue; `rewind()` goes RESULTS → GAME on the lost turn, AIMING; losing again counts no second run and pays only the coins earned since (`activeRecorded` kept). A level loss offers it too and goes back to the lost turn |
| RWD-06 | Save: Fire writes `activeRewind.point` with `activeMove`; a rewind writes the spend, `activeRun` and `activeRewind {used+1, point: null}` in one flushed update; Back to menu or an app kill, then Resume, keeps `used` and the offer; export leaves `activeRewind` out and import keeps the device's; a malformed `activeRewind` (or one without `activeRun`) loads as null, a malformed `point` as null with `used` kept |
| RWD-07 | Game HUD (`ui/rewind.test.tsx`): while aiming with an offer the bar shows a "⟲ 20" chip ("Rewind to turn n for 20 coins"); none while resolving or without an offer; tapping it opens the confirm card ("Rewind to turn n?", Cancel, "Rewind · 20"); Cancel closes it without a rewind; Rewind calls `onRewind` once; with too few coins the card's button is disabled and reads "Need n more". Run over and level lose show "Rewind last turn · 20" with an offer and call `rewindRun` |
| RWD-08 | Last-shot ghost: after a rewind `session.lastShot` is the fired direction and `AppController.lastShotPreview()` its path on the restored board (bootstrap passes it to the stage as `Overlay.lastShot`; the HUD's `lastShotDeg` labels the Fine aim bar "Last n°"); a Fire clears both |

### 4.21 UI components (M3–M6)
| ID | Spec |
|---|---|
| UI-01 | Home shows "Resume run" iff `activeRun` |
| UI-02 | Settings toggles persist |
| UI-03 | "New best!" only when score > best |
| UI-04 | Shop Buy disabled with shortfall label ("Need n more") when coins are insufficient; enabled with the price otherwise and calls `onBuy(id)` |
| UI-05 | Level map: locked nodes not focusable; scrolls to the highest unlocked |
| UI-06 | Reset requires two confirmations: Reset progress → "Yes, reset" → "Erase everything" calls `onReset` once; Cancel at either step calls nothing and returns to the list; the second confirmation names the coins ("Your 1,234 coins go too, bought coins included. They can't be restored.") and the Import page says "Your coins stay on this device." (QA-T3-11) |
| UI-07 | Accessible names on all controls of every screen (unit: every button has a non-empty name); tap targets ≥ 44×44 (E2E on Home, Shop, Settings) |
| UI-08 | Every screen is fully operable by keyboard arrows + Enter + Escape (focus order snapshot per screen) |
| UI-09 | Piece tray shows the active piece + next 2 with distinct shapes and accessible names |
| UI-10 | Level loss screen shows the reason ("Crushed" or "Core lost") with Retry / Map |
| UI-17 | Home has a **Levels** button; the HUD title reads "Level n · Turn t" in a level ("Endless · Turn t" otherwise); the level win screen shows the stars (`aria-label` "n stars"), turns, coins won, any unlock message, and Next (only if another level exists) / Retry / Map |
| UI-12 | Home: the Core is a button named "Endless" that starts a run; the stats strip shows best turn and runs (coins are on the Shop tile, UI-39); Reduced motion adds a `still` class that stops the orbit and pulse |
| UI-15 | Screen changes crossfade without the View Transitions API: `crossfade` clones the outgoing UI into the fade layer (inert, aria-hidden, no `data-testid` / `data-screen` / `id`), sets `<html data-transitioning>` until the fade ends and then removes the clone; a second crossfade cancels the first; Reduced motion and GAME → PAUSED make no clone |
| UI-19 | Menu motion survives remounts: `phaseVar` gives the negative seconds since the epoch; Home and the level map set `--phase` once on mount; `firstVisit` is true only on a screen's first mount per session, and only then do Home and the map carry the `intro` class |
| UI-18 | Level map art: the header shows the star total ("n / max", `aria-label` "n of max stars"); the newest unlocked node is the current one (`aria-current="step"`) and shows its title and "Tap to play"; nodes carry ramp tone 1–4 cycling by level; 3-star nodes are marked perfect; `mapTrail` builds a path through every node centre, split at the current node (cleared part empty when level 1 is current); Reduced motion adds `still` |
| UI-16 | Home floating blocks: tapping one lowers its number by 1 and marks it hit; at 0 it pops and returns with a new number from 1 to 20; Pause's last button reads "Back to menu" |
| UI-13 | Game bottom bar: the ability button is named after the equipped ability with its charge ("Power Shot, 40% charged" / "Power Shot ready" / "Power Shot armed"), shows a meter ring, and is enabled only when full and aiming; the top HUD shows the run's coins |
| UI-14 | No pre-run sheet (RULE-ABL-01): the Core and a map node start at once with the last ability used (Power Shot at first); clearing level 10 makes Shockwave the one used. `swapAbility()` on the run's first turn (turn 1; Endless Medium 10, Hard 25) before the first shot cycles through unlocked abilities, keeping the seed, board and placed piece and saving the choice; refused after the first shot, with an ability armed or bought, or with one ability |
| DNG-04 | Game screen: with `hud.danger` true the `.game` root has the `danger` class and a status banner reads "Danger"; it is gone when false |
| UI-11 | Settings lists the owned themes (the four built-ins plus bought shop themes) by name with the current one checked; choosing one calls `onChange({ theme })` and persists |
| UI-22 | Shop: Back and the coin balance in the header; tabs Balls / Trails / Themes / Coins (`role=tab`, `aria-selected`) switch the item list; each item shows its name, a preview and Buy (price) / Equip / Equipped (`aria-pressed`); Equip calls `onEquip(id)`; art skins and shaped trails preview as inline SVG; Balls lists Classic, the Supporter ball and 56 skins (58 cards, 37 art previews), Themes 17 cards; Home has a **Shop** button; Reduced motion adds `still` |
| UI-23 | Settings save group: Export shows the code from `exportCode()` in a read-only box with Copy; Import passes the pasted text to `onImport` and shows its error message (one per error code) or "Save imported"; Privacy and Credits open pages with a Back button that returns to the settings list |
| UI-24 | Endless results show the coins earned ("+n coins") |
| UI-25 | Button press feedback: `button:active` scales to 0.94 through the `scale` property (so a tilted button keeps its `transform`) and springs back; with `.reduce-motion` it doesn't scale. Settings rows (`.set-row`) don't scale; their press is a rounded highlight inset 4 px in the row (`.set-row::before`, radius 14 px) that fades in. `enableActiveStates(doc)` adds exactly one passive `touchstart` listener and reads nothing (E2E-17 checks the computed style on a real press) |
| UI-26 | Piece tray: the active card is labelled with the piece's name and a "Drag to board" cue (`data-testid="tray-cue"`, inside the `tray-active` drag handle), the next cards sit under a "Next" label; accessible names stay "Active piece: Mirror", "Next: …", "Then: …"; while resolving the dock is dimmed and the cue is hidden |
| UI-27 | Home navigation: big **Levels** tile (named "Levels") showing "Level n" for the newest unlocked level and the star total "s/max", **Shop** tile (named "Shop") showing the coin balance, **Settings** gear button (named "Settings") in the top bar; each calls its action |
| UI-28 | Settings restyle: Sound, Haptics, Reduced motion and Left-handed HUD are `role=switch` with `aria-checked`; the whole Aim guide row is one button named "Aim guide: Short" / "Aim guide: Long" that flips the setting when tapped anywhere on it (label, icon or pill), its Short / Long pill showing the current choice (0.7.0 feedback: only the pill segments reacted); **Replay tour** calls `onReplayTour`; a round **Back** button sits in the header |
| TOUR-01 | App: `view().tour` is `'home'` on Home for a fresh save, `'game'` once a run starts, null after `finishTour('home'/'game')`; finishing flushes the save at once; `replayTour()` clears both and returns Home from Settings |
| TOUR-02 | `gameTourStep(step, hud)`: 0 stays 0 until `hud.placed` or `hud.resolving`, then 1; 1 → 2 once `hud.resolving`; 2 stays 2 |
| TOUR-03 | `Coach`: renders the step's title and text, step dots ("Step k of n"), **Next** (or the last step's label) and **Skip tour**; Next advances, the last step and Skip call `onDone` once; the primary button takes focus when modal; a missing target still shows the card centred; under Reduced motion no ghost finger is rendered |
| TOUR-04 | Home tour: four steps over the Core, Levels, Shop and Settings in that order, last button "Let's play"; the game coach has three steps (tray card, board, ability button), lets touches through (`pointer-events: none` on the backdrop) and has no Next on the first two steps (they move on by themselves) |
| THM-01 | Built-in themes are exactly Midnight, Sage, Sand, Origami Dusk (free); the shop themes are Deep Sea, Lagoon, Ember, Peach, Nebula, Lilac, Synthwave, Cotton Candy, Aurora, Arctic, Evergreen, Citrus (300 each, six light/dark pairs; Synthwave gives each of the five pieces its own color); the Supporter theme Gilded (`supporter-gilded`, dark, bronze-to-gold ramp, holo-cyan accent) comes last in `THEME_IDS` (17 in all); default Midnight; every theme defines every Pixi and CSS token, a 6-color block ramp, and valid colors |
| THM-02 | In every theme, the HP text color drawn on each ramp step has contrast ≥ 3:1 |
| COS-01 | Cosmetics catalog: 56 coin ball skins priced 50–750 (the Supporter ball aside, COS-04) and 34 trails priced 100–500 (plus the free Classic and None), unique `ball.*`/`trail.*` ids and names, valid colors, patterns in the allowed set, trail lengths 1–10; `cosmeticKind(id)` and `isCosmeticId` recognize balls, trails and shop themes only |
| COS-02 | Art: every art skin has SVG markup made only of `circle`, `path`, `polygon` and `rect` elements with numeric coordinates inside the −32…32 box and either a `spin` ≥ 0 or `face`, and no two art skins share markup (37 art skins with Prism Opal; Compass and Ladybug face their direction; Star Blade and Chakram spin faster than 1 turn/s; Black Hole costs 750); every trail shape in `TRAIL_SHAPES` (including petal, leaf, note, diamond, coin, paw, feather, chevron, clover, hex, crescent) has distinct markup, filled white; Paw Prints and Warp face their direction; every shaped trail names a known shape and its palette colors are valid |
| COS-04 | Supporter items (RULE-META-08): `SUPPORTER_ITEMS` = `ball.supporter-prism` (Prism Opal, art, `supporter: true`, spin 0.35, the only Supporter ball) and `theme.supporter-gilded` (Gilded, dark; not a shop theme); both are cosmetic ids with no coin price (`priceOf` null) and `isSupporterItem`; Prism Opal reads in play: a 3.2-wide violet `#5b3fc4` keyline, cyan/pink/gold/violet fire, lavender main colour `#b59cff` |
| COS-03 | Ball and trail names use no reserved trademark or franchise name (list in the test: Smiley, Pac-Man, Pokémon, Mario, Nerf, Frisbee, LEGO, …); `ball.smiley` keeps its id and is named "Sunny Face" (M8 IP check) |
| COS-05 | Every ball skin's launch marker (`drawBallSkin` in `render/stage.ts`) stays inside its own circle when drawn far from the origin: the `half` skins (Beach Ball, Ocean, Sunset, Pine) once drew their second-colour half from (0, 0), a long line to the board's top-left while aiming (`src/render/ballSkin.test.ts`) |
| THM-03 | `applyTheme(root, id)` sets every CSS token as a custom property and `data-theme`; switching replaces all values |
| THM-04 | Text contrast (QA-T6-01/02): in all 17 themes (Gilded included) `--fg`, `--muted`, `--accent-ink` and `--danger-ink` reach 4.5:1 on every `--bg` stop; `--on-panel`, `--muted-on-panel`, `--accent-ink-on-panel` and `--danger-ink-on-panel` on `--panel`; `--on-accent` on `--accent`; white on `--danger-fill`; `--ramp-ink-3` on `--tile`, `--ramp-ink-4` on `--seg-easy`. Colours that already read are kept: Midnight's accent, muted, fg and danger are unchanged; Origami Dusk's card text is dark and its sky text light |

### 4.22 End-to-end (M3 onward)
| ID | Spec |
|---|---|
| E2E-01 | Cold load → Home; zero console errors; zero CSP violations |
| E2E-02 | Endless with real touch: drag a Bumper from the tray onto the board, drag-aim, release → turn 2; the Bumper is on the board one row lower |
| E2E-03 | Recall appears after ~2 s of resolving and ends the turn |
| E2E-04 | Mid-run reload → Resume → `__bb.state()` hash equals the pre-reload snapshot hash |
| E2E-05 | Level 1 via test hook: sink the Core → results with stars → level 2 unlocked |
| E2E-06 | A full session (menu → endless 3 turns → level 1 → shop → settings) makes zero network requests after initial load |
| E2E-07 | Visual snapshots (light = Sand, dark = Midnight, Reduced motion on): Home, Settings (version masked), Shop, Game with a tentative Bumper + guide (seed 5), Map, level 1 Results; max 1% differing pixels. Baselines in `e2e/visual.spec.ts-snapshots/`, made on the Ubuntu CI runner for both projects |
| E2E-08 | Emulated safe-area insets don't overlap any HUD/tray element |
| E2E-09 | Release build contains no `__bb`/test-hook strings |
| E2E-10 | Placement take-back: drag a placed piece back to the tray → it's back in the queue; the guide updates |
| E2E-11 | Keyboard-only: start Endless, place a Mirror, aim with arrows, fire, pause via Escape, resume (TV readiness) |
| E2E-12 | Fresh load uses Midnight; choosing Sage in Settings changes `data-theme` and the page background; it survives a reload |
| E2E-14 | Shop: with coins granted through the test hook (on top of the starting 100 and the day-1 Daily reward that `open()` claims), buy a ball skin and a shop theme in the Shop; the coin balance drops by the prices, the theme applies (`data-theme`), and both stay equipped after a reload |
| E2E-15 | Settings › Export save (after buying Cherry) produces a `BB1.` code; after Reset progress (two confirmations) coins are the starting 100 and no Daily reward card shows (the streak survives a reset, RULE-META-04); importing the code brings Cherry back (equipped) and keeps the device's 100 coins (RULE-META-17) |
| E2E-16 | First-time tours: a fresh load (no `?tour=off`) shows the Home tour over the Core; Next × 3 then "Let's play" closes it and only then the Daily reward card (day 1) shows, and Claim closes it; after a reload neither shows; starting Endless shows the game coach on the piece card; dragging the piece onto the board moves it to the aim step; Skip tour closes it and it stays closed after a reload |
| E2E-17 | Button press: holding the mouse down on Home's Settings button gives a computed `scale` below 1; after release it returns to 1 |
| E2E-18 | Home's Settings button never overlaps the title: on 375×667, 390×844 and 440×956 its box ends above the title's box (0.6.0 iPhone feedback) |
| E2E-20 | Boot intro: a fresh load without `?intro=off` shows `#boot-intro` over Home, then within 2.5 s it is gone, `<html data-intro>` is `done`, and the Endless Core is tappable; Home's Core and title are visible. UI-63: once Home's loops have started, every Home orbit, ring and Core pulse has start time + delay within 2 ms of the intro ring's start (one clock, so the handoff doesn't jump), and after Shop → Back the new Home's loops are on that same clock |
| E2E-21 | With no usable graphics (the page's `getContext` returns null for WebGL, WebGL2 and 2D, and `navigator.gpu` is gone), the boot intro gives way to the "couldn't start" screen naming WebGL, and Try again reloads (QA-T2-08) |
| E2E-22 | Misfires (QA batch 6): a double tap (120 ms apart) on the Home Core or on Run over's Play again opens the game on turn 1, still AIMING; one Enter on Run over plays again with the wallet unchanged; typing, Backspace and arrows in Import save edit the field and stay on the page |
| E2E-23 | Idle menus (QA-T5-01, NFR-06): with `requestAnimationFrame` counted from an init script, Home and Pause each ask for at most 2 frames in a second (was 60: Pixi's system ticker) |
| E2E-24 | `?board=prf04` (QA-T5-03) puts the PRF-04 board in the save: Resume run opens a game with 300 balls. Then `__bb.perfTickMs()` times the PRF-01 fixture in the page's JS engine (WebKit project = JavaScriptCore, QA-T5-06), logs it (test annotation and console) and asserts > 0 and ≤ 2.4 ms (4× PRF-01; CI's WebKitGTK isn't iOS) |
| E2E-25 | Wide and short windows (QA-T6-13/14): iPad landscape 1180×820 Settings puts Theme beside Game feel and the Shop grid has ≥ 4 items in its first row; iPhone SE 375×667 Home: the Core hint starts below the Core stage, the stats strip ends ≥ 16 pt above the bottom and the Shop tile subtitle is one line |
| E2E-27 | `?testgc` (`e2e/gamecenter.spec.ts`): after Home shows, the trophy button appears with the toast "Game Center connected · +50 coins"; `window.__bb.gc` records one sign-in, one submit and one report; the trophy and Settings › Game Center › Achievements and the nickname row call `show` with leaderboards, achievements, leaderboards; without `?testgc` neither the trophy nor the Settings group exists |
| E2E-28 | Home orbits (`e2e/orbits.spec.ts`): a fast drag along the outer orbit leaves its kick layer rotated past where it started; a tap on an orbiting ball shows an `.orbit-spark`; buying and equipping Cherry puts it in the orbit balls on Home, and equipping Classic again brings the plain balls back |
| E2E-26 | Home spacing with a run to resume (Parth's 0.10 feedback, 2026-12-11): at 393×852, 375×667 and 440×956 with the Pro Max safe areas (62/34 pt) added to Home's padding, with `?board=prf04` and after the tiles' rise-in, the Resume run pill sits at least 14 px below the difficulty switch and at least 14 px above the Levels/Shop tiles, and the two gaps differ by at most 4 px |
| E2E-19 | iPad: at 820×1180 Home's Core, difficulty switch and Levels/Shop tiles are inside the viewport and scaled up (`--ui-scale` 1.3); the game's active piece card ends at least 12 pt below the board; at 1180×820 Home is two columns (the Core left of the Levels tile) with at least 12 pt between the difficulty switch, the tiles and the stats; in Endless the board, HUD, tray and bottom bar are inside the viewport without overlaps; rotating to 1180×820 mid-run re-lays out to the side column (HUD and bar right of the board) with the same turn, and dragging the piece from the tray onto a cell still places it |
| UI-29 | VoiceOver (NFR-08): no unnamed control on the Game HUD (danger, resolving, ability ready), level win/loss, both tour cards, Home, Shop, Settings, Results, Pause or the map; no `aria-label` on a role-less `div`/`span`/`p` (VoiceOver ignores it); the HUD coins and balls read "+2 coins this run", "5 balls" (symbols `aria-hidden`; UI-54/55 since QA batch 11); the turn line is `aria-live="polite"` |
| UI-30 | D-pad focus order on the menus UI-08 doesn't cover: Shop starts on Back then the Balls / Trails / Themes tabs; the level loss screen is Retry, Map |
| UI-31 | Game: while aiming the bottom bar shows the "Fine aim" strip and a **Fire** button (calls `fire`); both hidden while resolving |
| UI-32 | Game: an uncharged ability shows a "Buy <ability> for n coins" chip (disabled when coins are short); none when charged, armed, or no price |
| UI-33 | Endless results: **Continue for n coins** (disabled with "Need m more" when short), the "Clears the bottom rows" line, **Watch an ad for 25 coins** only when an ad is available; no Continue when the price is null |
| UI-35 | Retired 2026-12-10 with the pre-run sheet (RULE-ABL-01) |
| UI-36 | Level map: when every unlocked level is cleared (the last level), the newest node shows its stars and no Core/callout |
| UI-34 | Home: an Easy / Medium / Hard radio group (Difficulty) checks the current one and reports a pick; the stats strip reads "Best turn · <difficulty>" |
| UI-37 | Game HUD coins show the coin icon (`.coin-dot`) and the count, never a "$"; VoiceOver still reads "n coins" |
| UI-38 | Endless "Run over": a hero card with the score and a "New best!" ribbon only on a new best, chips for the best turn and "+n coins"; with a continue offer a "Keep going?" card shows the wallet balance as "You have n"; Play again and Home share one action row, Play again primary only without a continue |
| UI-39 | Home stats strip: exactly two chips, "Best turn · <difficulty>" and "Runs · <difficulty>", each number beside its label; no Coins chip (the Shop tile shows coins) |
| UI-40 | Home difficulty switch: a `[data-segmented]` group with a thumb, `--seg-i` = the checked index, and 1 / 2 / 3 pips for Easy / Medium / Hard; the fine-aim bar shows the aim angle to 0.1° ("72.4°") and "–" with no aim |
| UI-41 | Font: `styles.css` declares `@font-face` Fredoka 500/600/700 from bundled `src/ui/fonts/*.woff2` (files exist, OFL license beside them) and the body font starts with Fredoka; the Sans theme display token and the board's `GAME_FONT` start with Fredoka; Credits name Fredoka; boot loads every declared weight (`BUNDLED_FONTS` in `src/app/fonts.ts`, at most 1.5 s, never blocking), so no font file is fetched later (E2E-06) |
| UI-42 | Ability callouts (RULE-ABL-01/06): "⇄ <Name> / tap to swap" chip (in place of the buy chip, `data-pointer-ignore`) when `canSwapAbility`; full meter while aiming → "<Name> ready · tap: <effect>"; armed → "<Name> on · <effect>"; none while charging or resolving; ability blurbs match GDD §8 (×3, 2 rows, pierce) |
| UI-45 | Boot intro (GDD §10.1a): `index.html` has `#boot-intro` (aria-hidden) whose six floaters match Home's `FLOATERS` (a hit floater's `bi-now` is Home's HP and its `bi-was` one more) and whose title reads Bounceback, `<html data-intro="play">`; `introDelay` is `INTRO_LAND_MS − elapsed`, never negative, 0 under Reduced motion; `flip` maps a rect's centre and width onto another; `finishIntro` sets `out`, moves the scene and title onto Home's `.core-stage`/`.home-title`, then `done` and removes the intro; Reduced motion goes straight to `done`; with no Home it just fades; with no intro it resolves at once; `phaseVar` defaults to the time origin until bootstrap sets the intro's epoch (UI-63) |
| UI-44 | Settings › Game feel: "Sound effects" and "Music" switches, each followed by a volume slider (`input[type=range]` 0–10, labelled "Sound effects volume" / "Music volume") that sends the new value via `onChange`; a slider is disabled while its switch is off |
| UI-46 | Settings › Game feel has a **Music track** row showing the current pick; it opens the Music page: a Now playing card with the pick's name ("Music is off" and a **Turn music on** button that sends `{ music: true }` while off), and a group labelled "Tracks" with eleven sleeve buttons (Orbit, Pulse, Glow Up, Lava Lamp, Bayou Bounce, Corner Store Club, Summer Static, Neon Diary, Sunset Funk, Island Hours, Rooftop Bounce), the current one `aria-pressed="true"`; tapping one sends `{ menuTrack, music: true }`; Back returns to Settings |
| UI-47 | Settings › Credits has an **Open-source licences** button; the Licences page (`long`, scrolls from the top) shows every entry of `src/ui/legal/notices.json` (`data-testid="notice-<name>"` with its name, licence id and copyright lines) grouped under its licence text, one `pre.licence-text` per distinct text; Back returns to Credits (QA-T4-08) |
| UI-48 | Settings › Privacy shows `PRIVACY_SUMMARY` and every `PRIVACY_POINTS` title and text from `src/ui/legal/privacy.ts` (Game Center named, no "no sign-in" line) and a **Full privacy policy** link to `PRIVACY_URL` with `target="_blank"` and `rel="noopener noreferrer"`; `PRIVACY.md` contains the summary and each point as `- **<title>.** <text>` (checked in `tests/release/release-config.test.ts`) (QA-T4-05, QA-T6-11) |
| UI-49 | Run over focus (QA-T6-05): `focusFirst` prefers a `[data-autofocus]` control; on Run over that is **Play again**, so one Select/Enter never buys a Continue; Continue is reached by Nav up; screens without one focus their first control |
| UI-50 | A volume slider whose sound is off (`.set-volume.off`) draws its track fill and knob in a grey (`--vol-fill` = a mix of `--on-panel`), not the accent; on, both use the accent (QA-T6-15) |
| UI-51 | VoiceOver fine aim (QA-T6-06, RULE-AIM-07): while aiming the Game has a visually hidden native range "Aim" (8–172, step 0.1, value = the aim in degrees to 0.1, `data-aim` the same) with `aria-valuetext` "80.0 degrees, 10.0 right of straight up" / "90.0 degrees, straight up" / "101.3 degrees, 11.3 left of straight up"; none while balls fly |
| UI-52 | D-pad reach (QA-T6-07): `focusables` includes enabled inputs, textareas, selects and links; in Settings with Sound on, Down from Sound effects focuses its volume slider, Right/Left step it (onChange 6, then 5) and keep focus, Down moves on to Music; a disabled slider is skipped; the Import field is reachable |
| UI-53 | Text size (QA-T6-08): Settings › Text size cycles Standard → Large → Larger → Standard (`Text size: <name>`); `textScale` is the setting's 1 / 1.15 / 1.3 or the iOS body size ÷ 17 when bigger, at most 1.3, rounded to 0.01 (NaN or null = no system size); styles.css defines `--menu-scale` = ui scale × text scale and zooms `.screen, .overlay` by it |
| UI-54 | Names carry what's shown (QA-T6-09/10): Home tiles read "Levels, level 3, 7 of 1500 stars" and "Shop, 100 coins"; the HUD coins show "+3" and read "+3 coins this run"; the tray area is a region named "Pieces" |
| UI-55 | Singulars (QA-T6-10): HUD "+1 coin this run" and "1 ball", Run over "+1 coin", level win "+1 coin", Home "Shop, 1 coin" |
| UI-56 | Settings sub-pages (QA-T6-12): Export save, Import save, Privacy, Credits (and Licences) use the Settings header (chevron Back + title, DOM-last), content in `.group-card`s, no text Back button; D-pad focus starts on the page content (Save code, Paste a save code, Full privacy policy, the creator card) and ends on Back; Back returns to Settings |
| UI-57 | Copy (QA-T6-16): a refused import (SCHEMA) says "That code didn't work. Check you copied all of it."; the Home Shop tile says "New looks"; the ability tour card says "…or buy a charge with coins."; a saved run that can't be restored shows "Your saved run couldn't be loaded. Tap the Core for a new run." and is cleared |
| UI-58 | Settings › Credits creator card (GDD §10.1): one button named "Creator card, Parth Patel. Flip for credits" with `[data-tilt]`; the front shows Legendary, 1 / 1, PARTH PATEL and six stat tiles whose totals come from the catalogs (`LEVEL_COUNT`, shop balls, shop trails, `THEME_IDS`, `MENU_MUSIC`, 1 developer; each tile's `aria-label` names its total); the back lists the six roles credited to Parth and the PixiJS/Preact/Capacitor/fflate/Fredoka credit; Open-source licences stays reachable under the card and D-pad focus starts on the card |
| UI-59 | Creator card motion: clicking the card flips it (`data-flipped`, `aria-pressed`) and back again; `countUp(total, ms)` eases 0 → total over 900 ms and never passes it; with Reduced motion the stats render their totals at once and the card has the `still` class |
| UI-61 | Shop › Coins (`?teststore`/`FakeStore` view): four pack cards (Pouch, Bag, Chest, Vault of Coins) with their coin amounts and the store's prices on Buy buttons, "Best value" on the Vault, the Supporter card with its three perks and "Support · price", Restore purchases, Redeem code and the device note; tapping a Buy calls `buyProduct(id)`; an owned Supporter shows "Thank you!" without a Buy; an unavailable store shows "Store unavailable" and no Buy buttons |
| UI-62 | Shop › Supporter items (GDD §13): Prism Opal right after Classic, Gilded right after the four built-ins; both cards have the holo edge and a "Supporter" badge; without Supporter (or with no store) the card is `locked` with a lock on the preview and an "Unlock *name* with the Supporter Pack" button (no Buy, no Equip) that opens the Coins tab with the Supporter card `spotlight`ed; with Supporter they show Equip (calls `onEquip(id)`) / Equipped and no lock |
| UI-63 | Home orbits stay smooth (Parth, 2026-12-11: the orbits glitched and reset): `introEpoch` is the boot intro ring spin's start time (waiting for it if it hasn't started, at most 200 ms), 0 with no intro or no Web Animations; `setEpoch` makes `phaseVar` measure from it; `pinLoops` sets every pending infinite animation under a screen to its mount time and leaves entrances and running loops alone; `styles.css` spins Home's orbits and rings with `orbit-spin` (`transform: rotate()` from 0deg to 360deg) and `will-change: transform` |
| UI-64 | Orbit motion (`ui/orbitMotion.ts`): `kickTurns` = (speed − base speed) × `FLICK_TAU` with the flick's sign, 0 for a flick no faster than the orbit, clamped to ±`KICK_MAX`; against the spin it is negative and bigger than the base; `kickOrbit` animates the kick layer from its current `rotate` to current + turns and leaves that as its resting angle; `trailDots` gives at most 8 dots, evenly spaced behind the ball (negative angles), fading and shrinking, coloured from the trail (accent / ball / list); `pinBeat` sets `startTime` of only the `beat-*` animations to the origin |
| UI-65 | Home orbits render: every orbit holds an `.orbit-kick` with its balls (`data-orbit-ball`); with the Classic ball there is no `data-look` and the balls are plain (an equipped trail too); any other ball sets `data-look="ball"`, renders the equipped skin in each ball and the trail's dots behind it; with a beat clock Home has the `beat` class and `--beat` = 60/bpm s, without one neither; an `orbitflick` on the stage calls `onOrbitTouch` and starts a kick animation, an `orbittap` adds an `.orbit-spark` to that ball; Reduced motion ignores both; a changed skin since the last Home pops the balls |
| UI-60 | Home with a run to resume gets `has-run` (CSS gives the Resume run pill its own row with an even gap and a smaller orbit on phones); without one it doesn't. The Music page lists 11 sleeves with Pulse second, and the Settings row reads "Music track" |
| UI-43 | Pause card: kicker "Paused", the run line from `subtitle` ("Endless · Turn 34"), Resume (primary) first, Restart and Settings in one `.pause-tiles` row, Back to menu last; the restart confirm shows "This run's progress is lost." with Restart and Cancel in one row |
| E2E-13 | Safe-area insets that change after load with no `resize` event (the native WKWebView reports them late; seen on TestFlight build 1) re-lay out the game: the HUD, Pause, and tray move clear of the new insets |

### 4.23 Native smoke (nightly from M0)
| ID | Spec |
|---|---|
| NAT-01 | iOS simulator (macOS runner): app installs, launches, Home is visible (screenshot artifact) |
| NAT-02 | Android emulator: phone debug APK installs, launches, Home visible |
| NAT-03 | (M10) Android TV emulator: tv debug APK appears in the leanback launcher and launches |

### 4.23a Release config (M3b)
Static checks on the native project, fastlane, and workflows (`tests/release/release-config.test.ts`). The real proof is the first signed TestFlight upload (ADR 0005 exit criterion).
| ID | Spec |
|---|---|
| REL-01 | The bundle ID `com.parthpatel.bounceback` is identical in `capacitor.config.ts`, every `PRODUCT_BUNDLE_IDENTIFIER` in the Xcode project, `fastlane/Appfile`, and `fastlane/Matchfile` |
| REL-02 | The iOS app is universal (`TARGETED_DEVICE_FAMILY = "1,2"`), minimum iOS 17, portrait only on iPhone, all four orientations on iPad (`UISupportedInterfaceOrientations~ipad`), no `UIRequiresFullScreen` key (deprecated in iPadOS 26 and ignored with the iOS 27 SDK, TN3192; iPad windows resize), `UIRequiredDeviceCapabilities` = `arm64` only (no template `armv7`, QA-T4-10), `ITSAppUsesNonExemptEncryption = NO`, version/build come from `$(MARKETING_VERSION)` / `$(CURRENT_PROJECT_VERSION)`, and the app uses the UIScene life cycle (`UIApplicationSceneManifest` → `SceneDelegate`, compiled into the App target, whose window root is `MainViewController` so the local plugins register; apps built with the iOS 27 SDK without it crash on launch, seen on TestFlight 0.1.1 build 2) |
| REL-03 | Fastlane: the `beta` lane runs `match` readonly (`appstore`), authenticates only with the `ASC_*` API key, and uploads to TestFlight; only the `bootstrap` lane runs `match` in write mode. The Gemfile pins fastlane exactly and `Gemfile.lock` covers macOS platforms |
| REL-04 | Workflows: every job that reads a secret other than `GITHUB_TOKEN` declares `environment: release`; `ios-release.yml` runs on tag `v*`, manual dispatch, and `workflow_call`; every iOS job runs on the `xcode-27` image (iOS 27 SDK, required for uploads from April 2027); `release-please.yml` calls it with `secrets: inherit` when a release is created (tags pushed with `GITHUB_TOKEN` trigger no workflows, and without `inherit` the called job sees the `release` environment's secrets as empty); `ios-bootstrap.yml` is manual only |
| REL-05 | App icon: `AppIcon.appiconset/Contents.json` lists exactly one universal iOS 1024×1024 image; that PNG is 1024×1024, 8-bit RGB with no alpha (IHDR colour type 2), and byte-identical to `assets/brand/app-icon-1024.png` (exported from `assets/brand/app-icon.svg`) |
| REL-06 | Launch screen: `LaunchScreen.storyboard` has no image view and no system background, only a view in sRGB Midnight navy `#0b0f1c`; `Splash.imageset` is gone; Info.plist names `LaunchScreen`; `capacitor.config.ts` `backgroundColor` and `index.html`'s `<html style>` use the same navy |
| REL-07 | Game Center: `ios/App/App/App.entitlements` has `com.apple.developer.game-center` = true, every App target configuration's `CODE_SIGN_ENTITLEMENTS` points at it (and nothing else does), and `GameCenterPlugin.swift` is compiled into the App target (file reference, App group, Sources build phase) and registered by `MainViewController`; it uses `authenticateHandler`, `GKLeaderboard.submitScore`, `GKAchievement.report` with completion banners, `GKGameCenterViewController(state:)` and emits `player`; every object id in the pbxproj is unique (ADR 0012; `tests/release/native-plugins.test.ts`) |
| REL-08 | Privacy manifest: `ios/App/App/PrivacyInfo.xcprivacy` declares `NSPrivacyTracking` false, empty `NSPrivacyTrackingDomains` and `NSPrivacyCollectedDataTypes`, and exactly one accessed API, `NSPrivacyAccessedAPICategoryUserDefaults` with reason `CA92.1`; the pbxproj has its file reference and a build file in the App target's Resources phase (ITMS-91053, QA-T4-01) |
| REL-09 | `SUPPORT.md` (the App Store support URL) has the sections Report a bug, Restore purchases, Move or back up your save, and Contact, links the issues page and `PRIVACY.md`; CI/CD §5 and the Release doc §4 give its URL (QA-T4-04) |
| REL-10 | `node tools/notices.mjs --check` passes (`src/ui/legal/notices.json` matches the runtime dependency closure, `@capacitor/ios` and Fredoka); it lists pixi.js, preact, fflate, @capacitor/core, @capacitor/ios, earcut, tiny-lru and Fredoka, no type-only package, and every entry has a copyright line and a licence text (QA-T4-08) |
| REL-11 | In-app purchases: `StorePlugin.swift` (jsName `Store`, methods start, products, buy, finish, entitlements, restore, redeemCode) is compiled into the App target and registered by `MainViewController`; it uses StoreKit 2 only (`Product.products(for:)`, `purchase()`, `Transaction.updates`, `Transaction.unfinished`, `Transaction.currentEntitlements`, `revocationDate`, `AppStore.sync()`, `AppStore.presentOfferCodeRedeemSheet(in:)`, `finish()`), reports only `.verified` transactions as `purchase` / `revoke` events, and never StoreKit 1 (`SKPaymentQueue`, `SKProductsRequest`, the receipt URL) (ADR 0010; `tests/release/native-plugins.test.ts`) |

### 4.23c Store listing (M8)
| ID | Spec |
|---|---|
| STO-01 | `fastlane/metadata/en-US`: name ≤ 30, subtitle ≤ 30, keywords ≤ 100 (comma-separated, no spaces after commas, no word from the name), promo text ≤ 170, description ≤ 4,000 characters; support and privacy URLs point into the public repo and those files exist, and there is no marketing URL; category Games › Puzzle and Casual, copyright, and review notes with no contact details committed; the `ios store` lane uploads text and screenshots only (`skip_binary_upload`, no submission) (`tests/release/store.test.ts`) |
| STO-03 | README: every `docs/media/*` it references exists, no file in `docs/media/` is unreferenced, and the version in its Status section equals `package.json` (release-please rewrites the line marked `x-release-please-version` in each release PR, via `extra-files` in `release-please-config.json`) |
| STO-02 | Every store screenshot in `fastlane/screenshots/en-US` (from `pnpm store:shots`) is an 8-bit RGB PNG with no alpha at an accepted App Store size (iPhone 1320×2868 or 1206×2622; iPad 2064×2752), 1–10 per device, file names numbered in listing order |
| STO-04 | The App Store product page art from `pnpm store:banner` exists as 8-bit RGB PNGs with no alpha at its exact sizes: `assets/brand/store/header-5244x2950.png` (Header asset) and `assets/brand/store/search-3840x2560.png` (Search Results asset, 3:2; App Store Connect refuses 21:9 there) (`tests/release/store.test.ts`) |
| STO-05 | The App Store App Preview videos from `pnpm store:video` (MP4 boxes read in Node): `assets/brand/previews/iphone-886x1920.mp4` and `ipad-1200x1600.mp4` each last 15–30 s (`mvhd` duration / timescale), have exactly one video track at that exact size (`tkhd` width × height) and one audio track, are under 25 MB, and each has a poster PNG of the same size next to it (`tests/release/preview.test.ts`) |

### 4.23b Supply chain and workflow security
Static checks on `.github/` (`tests/release/release-config.test.ts`), with the live gates in CI/CD §3–4.
| ID | Spec |
|---|---|
| SEC-01 | Every third-party `uses:` in every workflow is pinned to a 40-hex commit SHA with a `# vX.Y.Z` comment; every workflow has top-level `permissions: contents: read`; no workflow triggers on `pull_request_target` or `workflow_run`; every `actions/checkout` sets `persist-credentials: false`; `${{ github.event.* }}` / `github.head_ref` appear only as whole `key: ${{ … }}` values (env/with), never inside a script; `visual-baselines.yml` is `workflow_dispatch` only and pushes only to `refs/heads/visual-baselines`, never main |
| SEC-02 | `ci.yml` has an `audit` job that installs from the frozen lockfile and runs `pnpm audit --audit-level high` |
| SEC-03 | `codeql.yml` runs on PRs, pushes to `main`, and a weekly schedule; one job with `security-events: write` analysing `javascript-typescript` and `actions` with `github/codeql-action` `init` + `analyze` |
| SEC-04 | `.github/dependabot.yml` covers `npm`, `github-actions`, `gradle`, and `bundler`; `SECURITY.md` points reporters to private vulnerability reporting |

### 4.24 TV (M10)
| ID | Spec |
|---|---|
| TV-01 | `tv` manifest: `LEANBACK_LAUNCHER` category, leanback/touchscreen/gamepad `required=false`, landscape, banner present (manifest-parsing test on the built AAB) |
| TV-02 | TV layout renders with no bars: the theme background covers the full 1920×1080 frame (pixel test on the edges) |
| TV-03 | All text ≥ 24 px at 1080p (computed styles in the TV E2E profile) |
| TV-04 | E2E TV profile, keyboard only: complete level 1 (place piece, aim, fire, sink Core) |
| TV-05 | Focus ring visible on every focused control (visual snapshot) |
| TV-06 | Back from the Game screen opens Pause; Back from Home exits (Capacitor App plugin `exitApp` called) |
| TV-07 | Performance mode enabled automatically on the `tv` build |
| TV-08 | (manual, device/emulator) ≥ 50 fps average in a 150-ball turn; logged in perf-log |

### 4.25 Performance (M1; device M7)
| ID | Spec |
|---|---|
| PRF-01 | `tick()` 300 balls / 70 blocks / 9 pieces: median ≤ 0.6 ms; ≤ 20% regression vs baseline (the 9×12 board holds the full field in rows 0–8: 70 blocks + 9 bumpers/mirrors, balls in rows 10–11; on the old 7×10 board M1 used 56 blocks and M2 47 blocks + 9 pieces) |
| PRF-02 | `aimPreview` ≤ 0.2 ms median |
| PRF-03 | Heap growth < 1 MB over 10 000 ticks after warm-up |

PRF-01..03 are measured by `tools/perf.ts` in a plain Node child process with `--expose-gc` (Vitest's module runner adds call overhead the bundled app doesn't have); `tests/bench/perf.test.ts` runs it and asserts the budgets, and `pnpm perf` prints the numbers. Baselines are logged in `docs/perf-log.md`; the 20% regression check is a manual comparison against that log until CI runners give stable numbers.
| PRF-04 | (manual) iPhone 16 Pro Max ≥ 58 fps average in a 300-ball turn. Same board every run: open a dev build (`pnpm dev --host`) with `?board=prf04&debug=1`, tap Resume run, fire straight up and read the debug overlay (QA-T5-03); repeat on an iPhone 12-class phone (NFR-01) and log both in `docs/perf-log.md` |
| PRF-05 | The PRF-04 board (QA-T5-03): `perfBoardSnapshot()` restores as an Endless run, AIMING, 300 balls, 70 blocks, 9 pieces, the same hash every call; `perfTickRun()` (the PRF-01 fixture, shared by tools/perf.ts and E2E-24) has 300 balls alive over 70 blocks and 9 pieces |

### 4.26 Balance & content (nightly)
| ID | Spec |
|---|---|
| BAL-01 | Bot v1 (with placements and abilities) over the nightly seed set (`pnpm balance --seeds 24 --cap 400`; a late-game turn with 200+ balls takes seconds to simulate per candidate, so 1 000 seeds don't fit a night): median survival 60–140; p05 ≥ 15 |
| BAL-02 | Every shipped level is bot-winnable within par2 (CI replays `tools/levelgen/solutions.json` for levels 1–200 and every 10th level of 201–500 on each commit, since the full replay under coverage takes 20+ minutes; nightly replays all 500 with `BAL_FULL=1`; generated levels win exactly at par3, frozen levels 25–200 within par3); rolling 10-level mean of par3 never drops by more than 1; `target(i)` and pars per Tech Spec §9 |
| BAL-03 | levelgen twice → byte-identical output: CI builds level 25 twice in-process and compares with the committed files; nightly `pnpm levelgen --check` re-solves all levels |
| BAL-04 | Every tutorial level (1–24) is solvable by the bot within par2 using only its listed pieces (the bot runs on all 24 in CI) |
| BAL-05 | Chapters (Tech Spec §9): 12 named chapters of 25 from L201, themes null at 200 and 501; rows 14/14/15/16/16 at 201/299/300/400/500, balls 28/29/40 at 201/225/500, HP 123/124/183 at 201/205/500; chapter pieces M B M D A S twice; over 40 candidates each, Bomb Field, Prism, Laser Grid and Swarm have > 2× the L200 bombs / triangles / lasers / clusters and Steel Maze > 1.4× its Steel; Lockdown candidates with a full ring have exactly 7 walls; every shipped level 201–500 holds its chapter piece with the curve's rows and balls; sha256 of `levelsText(25–200)` with pars and `FROZEN_REBUILT` (167) left out equals the 2026-12-09 layouts (levels 1–200 frozen; `levelgen` re-solves them with `resolveFrozen`, which may only raise pars); `levelgen` keeps committed levels outside `--from..--to` |

## 5. Manual device QA (each milestone from M3)
The deep QA pass of 2026-12-10 (findings beyond CI and their fix status) is in [10-QA-REPORT.md](10-QA-REPORT.md).

- [ ] TestFlight install launches straight to Home; portrait; no white flash
- [ ] No rubber-banding, text selection, zoom, or long-press callouts
- [ ] HUD and tray clear of the Dynamic Island and home indicator
- [ ] Silent by default; the silent switch mutes even with sound on
- [ ] Background mid-turn → Pause; force-quit → Resume
- [ ] Airplane mode: everything works
- [ ] Dragging a piece is precise with a thumb; the ghost is visible above the finger
- [ ] 300-ball turn smooth (debug overlay)
- [ ] Every control reachable one-handed (and mirrored in left-handed mode)
- [ ] Battery: % drop over 15 minutes logged
- [ ] (M8) Game Center: the sign-in banner shows once after Home; an Endless run posts to its difficulty board and an achievement banner appears; signed out in iOS Settings, the trophy button and Settings row go away and play is unchanged; Airplane mode with Game Center signed in: still no errors

## 6. Milestone ↔ test mapping
| Milestone | Tests written first |
|---|---|
| M0 | AIMT-01..04, AIM-01/02 (pulled forward: AIMT-04 needs `isValidAim`), a smoke unit test, NAT-01/02, E2E-01 (hello screen), E2E-09 skeleton |
| M1 | UTL, EVT-01, RNG, VEC/GEO, CON-01..04/08, LCH, AIM-03..09, PHY-01..07/09..14, TRN-01/03/04/06 (ring only)/07/08/09/10, SPD-01..06, BLK-01, PU-01/06/07, GEN-01..03 (square-only), SNP-01..04, HSH-01, GLD-01, PRF-01..03 (no pieces) |
| M2 | CON-10..13, AIM-06 (pieces)/11, PHY-15..16, PCE-01..05/11 (Bumper/Mirror only: every 3-draw refill holds 1 Bumper + 2 Mirrors)/13, TRN-12, SNP-02 (pieces)/05, PRF-01 (with 9 pieces) |
| M3 | INT, INP, LAY-01..03, FX-01..06, FSM, LOOP, ERR, SAV-01..04/06/08/09/10, UI-01..03/08/09/11/12/15/16, THM-01..03, E2E-01..04/06/08/10/11/12 |
| M3b | REL-01..04, E2E-13, then a signed TestFlight upload from CI (ADR 0005) and the native smoke checklist (Release doc §2.6) |
| M4 | UI-13/14, DNG-01..04, LOOP-05, FX-07..11, HAP-01/02, CON-05..07/09, AIM-10, PHY-08/17, TRN-02/05/06 (coin)/13, BLK-02..09, PU-02..05/08, PCE-06..11/14 (PCE-11 with turn unlocks), COR-08/09, ABL, GEN-04..07, GLD-02/04/05, BAL-01 |
| M5 | COR-01..07/10, TRN-11/14, LVL, PCE-12, SNP-04 (level snapshots), GLD-03, BAL-02..04, ECO-01..04 (level progression, pulled forward from M6), FSM-04, E2E-05, UI-05/10/17/18/19 |
| M6 | SAV-05/07/11/12, ECO-05..07, COS-01/02, THM-01/02 (shop themes), FX-12/13, UI-04/06/07/11/22/23/24, E2E-14/15 |
| Security hardening (2026-12-06, before main protection) | SAV-13, SEC-01..04 |
| 0.5.0 feedback | SAV-05 (v2 → v3)/14, INP-08, UI-25..28, TOUR-01..04, E2E-16..18 (onboarding and button feel) |
| M7 | FX-14..16, FSM-05, SFX-01..03, HAP-02 (bumper boing), INP-09, UI-29/30, REL-06, E2E-07, PRF-04 (manual), device checklist (§5) |
| Playtest fixes 2026-12-10 | UI-43 (Pause restyle), FX-17, UI-14 (no pre-run sheet), UI-30, UI-35 retired, UI-38, UI-42, FSM-01/04 |
| Fine aim and screen polish (2026-12-10) | INT-08 (speed-scaled), INT-09, INP-11/12, ECO-11, UI-31/34/37..41, E2E-07 baselines regenerated |
| Playtest fixes before M8 (2026-12-09) | PHY-07/18, PCE-10/14/15, ABL-01..05/08, TRN-15, END-01..04, SAV-05 (v3 → v4)/13/15, ECO-07..10, FSM-06, ADS-01, INT-08, INP-10, UI-08/31..36, LVL-05/09, BAL-02/03 (levels 101–200), GLD-01..05 regenerated |
| iPad layout (2026-12-10) | LAY-05..08, E2E-19, REL-02 (universal app) |
| Per-difficulty runs and drag feel (2026-12-10) | SAV-05 (v4 → v5), SAV-13, SAV-16, ECO-07, END-04, INP-11, INP-13, UI-39 |
| Levels to 500 (2026-12-10) | LVL-05 (1..500), LVL-10, BAL-02 (500 levels, replay in 20 blocks of 25), BAL-03 (candidates at 201/300/500), BAL-05 |
| M8 | COS-03, COS-04, UI-62 (Supporter ball and theme), IAP-01..06, DLY-01..04, GC-01..09, REL-07, REL-11, SAV-05 (v5 → v6, with `gameCenter` played bests), STO-01..05, UI and E2E entries for the Coins tab and a `?testgc` Game Center E2E (E2E-27; other IDs picked from main when built), then StoreKit and Game Center sandbox runs on TestFlight |
| Orbit fix (2026-12-11) | UI-63, E2E-20 (one clock from the intro on) |
| Rewind a turn (2026-12-13) | RWD-01..08 (Parth's pick: concept A, the undo chip, with the default rules) |
| Orbits play along (2026-12-11) | INP-19, MUS-09, UI-64, UI-65, E2E-28 (Parth's pick of concepts C + D) |
| Boot intro (2026-12-10) | UI-45, E2E-20, UI-19 (epoch at the time origin; since 2026-12-11 the intro's own loop start, UI-63) |
| QA fix, portal pairs once per flight (2026-12-10, batch 8) | PCE-16, AIM-12; GLD-02/04/05 regenerated; levels 25–200 re-solved (pars raised where needed), 201–500 regenerated; BAL-05 hashes frozen layouts without pars |
| QA fixes, rules (2026-12-10, batches 8–9) | AIM-05 (every trigger), AIM-13, ABL-09, SNP-06, EVT-01/02, ECO-12, FSM-11, FSM-12; nightly Stryker job |
| Sound and music (2026-12-10) | SFX-01..05, MUS-01..05, SAV-18, UI-46, SAV-17, UI-44 (Parth picked chain B, Core C Bounce-back and Orbit from the auditions) |
| Home spacing and music playback (2026-12-11) | MUS-06..08, INP-18, UI-60, E2E-26 (Parth's 0.10 playtest feedback) |
| QA batch 1, store blockers (2026-12-10) | REL-02 (arm64), REL-08..10, UI-23, UI-47, UI-48 |
| QA fixes: save import and robustness (2026-12-10, batches 3–4) | SAV-19..25, SAV-06/07/13/14/15/16 (amended), UI-06 (coin wording) |
| QA fixes: run state and crash resilience (2026-12-10) | FSM-07..10, SAV-26, LOOP-06, ERR-02..04, E2E-21 (QA batches 2 and 5, docs/10-QA-REPORT.md) |
| QA batch 10: economy decisions (2026-12-10) | ABL-10, ECO-07/08/09 and FSM-08 (amended), ECO-13; for M8: DLY-04, IAP-05 |
| QA batches 6–7: misfires and theme readability (2026-12-10) | INP-14, INP-15, UI-49, UI-50, ADS-01 (Endless Run over only), ADS-02, THM-04, E2E-22 |
| Credits creator card (2026-12-11) | INP-17, UI-58, UI-59, UI-23/UI-56 (amended) |
| M10 | LAY-04, TV-01..08, NAT-03 |
