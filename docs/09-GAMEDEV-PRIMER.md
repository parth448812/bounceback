# Game-Dev & App-Store Primer (for a backend/infra engineer)

Short explanations of every concept the other docs assume, mapped to things you already know.

## Game programming
| Concept | What it is | Your analogy |
|---|---|---|
| **Game loop** | A function called every screen refresh (`requestAnimationFrame`, ~60×/s on iPhone browsers) that advances the game and redraws | An event loop / a tight batch job that runs each frame |
| **Fixed timestep** | The simulation always advances in equal slices (1/120 s here), no matter how fast frames arrive. The loop runs 0..N slices per frame using an *accumulator* | Processing a queue in fixed-size batches regardless of arrival rate |
| **Delta time** | Time since last frame. We only use it to decide *how many* fixed ticks to run, never inside physics | — |
| **Determinism** | Same inputs + same seed ⇒ bit-identical results. Enables replays, resume, golden tests, and a level-validating bot | Idempotent, pure functions; reproducible builds |
| **Seeded RNG** | A pseudo-random generator you can restart from a known state | Fixed random seed in a test suite |
| **Sub-stepping** | Splitting a tick into smaller moves so fast objects don't skip through walls ("tunneling") | Smaller polling interval to avoid missing events |
| **Collision detection / response** | Detect overlap (circle vs box/triangle), push the ball out, reflect its velocity off the surface normal | Geometry + vector math (dot products) |
| **Normal vector** | Unit vector pointing out of a surface; reflection: `v' = v − 2(v·n)n` | — |
| **Scene graph** | Tree of drawable objects (containers, sprites, text) the renderer walks each frame | DOM tree, but for a canvas |
| **Sprite / texture** | A texture is an image in GPU memory; a sprite is a positioned instance of it | Image asset vs `<img>` element |
| **Batching / particle container** | Drawing thousands of identical sprites in one GPU call | Bulk insert vs row-by-row |
| **WebGL / WebGPU** | Browser APIs to the GPU. PixiJS abstracts them; we force WebGL for maximum iOS stability | — |
| **"Juice"** | Small feedback effects (pulses, particles, shake, sounds) that make actions feel good | UX polish |
| **Object pooling** | Reusing objects instead of allocating new ones each frame, avoiding GC pauses (dropped frames) | Connection pools |
| **Bot / headless simulation** | Running the game without graphics to test balance or validate generated levels | Load-testing harness |

## Web app → mobile
| Concept | What it is |
|---|---|
| **PWA** | A website installable to the home screen. *Considered and rejected for this project (ADR 0007).* |
| **Dev server over LAN** | Vite serves the game from your laptop; your phone opens it by IP on the same Wi-Fi. Local only, for playtesting |
| **Intents** | Device-independent actions ("fire", "rotate piece"). Touch, remote, and gamepad all map to them, which is how one codebase serves phone and TV |
| **Overlay / tentative state** | The piece you're dragging isn't "real" until you fire; physics reads the board through an overlay that includes it, so the aim guide is exact |
| **Safe area** | Screen regions covered by the Dynamic Island / rounded corners / home indicator; CSS `env(safe-area-inset-*)` tells you their size |
| **WKWebView** | The iOS system web engine used inside apps. Capacitor runs our same web build inside it |
| **Capacitor** | Tool that wraps a web app in a native iOS/Android project and gives JS access to native features (haptics, storage) via plugins |

## Apple ecosystem
| Term | Meaning |
|---|---|
| **Apple Developer Program** | $99/yr membership required to distribute on TestFlight or the App Store |
| **Bundle ID** | Reverse-DNS unique app identifier, e.g. `com.parthpatel.bounceback`. Permanent once used |
| **App Store Connect** | Web console for app records, builds, TestFlight, metadata, review |
| **Certificate** | Cryptographic identity proving builds come from you |
| **Provisioning profile** | File binding certificate + bundle ID + distribution type |
| **fastlane / match** | Automation toolkit; `match` stores signing assets encrypted in a git repo so CI can sign |
| **App Store Connect API key** | `.p8` key letting CI talk to Apple without your password/2FA |
| **TestFlight** | Apple's beta distribution; internal testers need no review |
| **App Review** | Human review before App Store release; guidelines include 4.2 Minimum Functionality |
| **Xcode / SDK** | Apple's IDE/toolchain; builds must use a recent SDK (currently Xcode 26 / iOS 26 SDK). Runs only on macOS → we use GitHub's macOS runners |

## Google ecosystem
| Term | Meaning |
|---|---|
| **Play Console** | Google's equivalent of App Store Connect ($25 once) |
| **AAB** | Android App Bundle — the upload format Google Play requires |
| **Upload key / Play App Signing** | You sign uploads with your key; Google re-signs for distribution with its key |
| **Tracks** | internal → closed → open → production release channels |
| **Closed-testing requirement** | New personal accounts need 12+ testers opted in for 14 straight days before production |

## Reading order for the other docs
1. PRD (what/why) → 2. GDD (rules) → 3. Tech Spec (how) → 4. Architecture (where) → 6. Test Plan (proof) → 8. Roadmap (when) → 5. CI/CD at M0 → 7. Release at M3.

## TV (Google TV / Android TV)
| Term | Meaning |
|---|---|
| **Leanback launcher** | The TV home screen; apps must declare a `LEANBACK_LAUNCHER` entry and a 320×180 banner to appear there |
| **D-pad / 5-way remote** | Up, down, left, right, select (plus Back/Home). TV apps must be fully usable with only these |
| **Focus navigation** | On TV there is no pointer; one element is "focused" and the D-pad moves focus between elements |
| **Overscan** | Some TVs crop screen edges; keep important UI inside a ~5% safe margin |
| **Product flavor** | An Android build variant; we build `phone` (portrait) and `tv` (landscape, leanback) from the same code |
| **ADB sideload** | Installing an APK from your laptop over the network (`adb connect`, `adb install`) with Developer options on the TV |
