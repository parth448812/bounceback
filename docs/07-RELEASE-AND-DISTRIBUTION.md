# Bounceback — Release & Distribution Guide

How the game gets from the repo onto your iPhone (and later Android and Google TV), step by step, for someone who has never shipped a mobile app. There's no website; every install is a native app.

---

## 0. Routes to a device
| Route | Device | Cost | Needs a Mac? | When |
|---|---|---|---|---|
| LAN dev server in Safari | iPhone (playtesting only, not an install) | $0 | No | From M3 (works the moment there's something to render) |
| **TestFlight** | iPhone | $99/yr | No (CI macOS runners) | M3b, after the LAN playtest decision |
| APK sideload | Android phone, Google TV | $0 | No | M3 (phone), M10 (TV) |
| App Store | iPhone, public | included in $99 | No | M8 |
| Google Play (phone, TV) | Android, public | $25 once | No | M8 / M10, optional |

## 1. Before paying anything: LAN playtesting
1. `pnpm dev --host` on your laptop.
2. iPhone on the same Wi-Fi → Safari → `http://<laptop-LAN-IP>:5173` (`?debug=1` for FPS + an on-device console).
3. This is your machine serving your phone for development. Nothing is hosted and nothing is public. Real touch, real screen, $0.

## 2. Apple Developer Program + TestFlight (M3b — only after the LAN playtest says "yes")
### 2.1 Enroll
1. Turn on two-factor authentication on your Apple Account.
2. developer.apple.com/programs → Enroll → **Individual** (your legal name is shown as the seller).
3. Pay $99/year (auto-renews; set a yearly reminder to decide).
4. Wait for the approval email (usually within 48 hours).

### 2.2 One-time setup
| Step | Where | Value |
|---|---|---|
| Register the bundle ID | Certificates, Identifiers & Profiles → Identifiers | `com.parthpatel.bounceback` (explicit) |
| Create the app record | App Store Connect → Apps → + | Name (store-unique; fallbacks in PRD Q3), English (US), the bundle ID, SKU `bounceback-ios` |
| API key | App Store Connect → Users and Access → Integrations → App Store Connect API | Role **App Manager**; download the `.p8` once; note the Key ID and Issuer ID |
| Certs repo | GitHub | Private, empty `bounceback-certs` for fastlane match, plus a fine-grained PAT with Contents read/write on that repo only |
| Release environment | Repo → Settings → Environments → `release` | Required reviewer: you; deployment branches and tags: `main` and `v*` |
| Secrets | Repo → Settings → Environments → `release` → Environment secrets | See [CI/CD §4](05-CI-CD.md#4-supply-chain--secrets) |
| Internal testing group | App Store Connect → the app → TestFlight → Internal Testing | Add yourself once; later builds go to the group automatically |

### 2.3 Signing without a Mac
Run `ios-bootstrap.yml` (Actions → ios-bootstrap → Run workflow, then approve the `release` deployment) once in write mode. On the macOS runner, `fastlane match appstore` uses the API key to create your **Apple Distribution certificate** and **App Store provisioning profile**, encrypts them, and stores them in the certs repo. Every later build reads them (`readonly: true`).

### 2.4 The iOS project
- Generated once with `npx cap add ios` (at M0, on Linux; no Mac needed because Capacitor 8 uses Swift Package Manager) and committed.
- Universal (`TARGETED_DEVICE_FAMILY = "1,2"`, iPhone and iPad since 2026-12-10, GDD §10.4). The App Store listing therefore needs **13-inch iPad screenshots** (2064 × 2752 portrait or 2752 × 2064 landscape) next to the iPhone ones. App Store Connect also offers the iPad app on Apple silicon Macs and Apple Vision Pro by default (Pricing and Availability); leave them on only after a quick check there, otherwise untick them.
- Info.plist: portrait only on iPhone, all four orientations on iPad (`UISupportedInterfaceOrientations~ipad`), and no `UIRequiresFullScreen` key: it is deprecated in iPadOS 26 and ignored when building with the iOS 27 SDK (Apple TN3192), so the web view must follow any window size (it does: `layout()` reruns on every resize), `ITSAppUsesNonExemptEncryption = NO`, launch screen in the theme color (a plain Midnight navy `#0b0f1c` storyboard, no splash image; the web view and `<html>` start on the same navy, REL-06).
- UIScene life cycle (Capacitor 8.5+ template: `SceneDelegate.swift` + `UIApplicationSceneManifest`, added 2026-12-06 with `cap migrate`'s UIScene step). The iOS 27 SDK refuses to launch apps without it, so it's required on the `xcode-27` image. App-state work belongs in `SceneDelegate` or the `@capacitor/app` events, not the `AppDelegate` foreground/background methods.
- `AppDelegate`: set the audio session to `.ambient` so the silent switch mutes the game.
- Toolchain: every iOS job runs on GitHub's `xcode-27` runner image (macOS 27, Xcode 27, iOS 27 SDK; Apple silicon). Apple requires the iOS 27 SDK for uploads from April 2027 (ITMS-90725 warned on builds 1 and 2, made with the iOS 26.x SDK on `macos-26`), so we moved on 2026-12-06. Capacitor 8 needs Xcode 26+. Minimum iOS: 17. When Apple announces the next SDK deadline, move to the next `xcode-NN` label.
- App icon: one 1024×1024 RGB PNG with no transparency (`AppIcon.appiconset/AppIcon-512@2x.png`). It is exported from the master `assets/brand/app-icon.svg` ("Bank Shot" in Midnight, GDD §11) with `pnpm brand:icon`, which also writes `assets/brand/app-icon-1024.png`; REL-05 checks the two PNGs match. Concept rounds live in the project's branding folder, outside the repo.

### 2.5 Getting a build on your phone
1. Merge the release-please PR → it tags `vX.Y.Z` and calls `ios-release.yml` → approve the `release` deployment in the Actions run → it uploads to TestFlight. (Actions → ios-release → Run workflow also works, for re-uploading the current version with a new build number.)
2. App Store Connect processes the build (minutes to an hour).
3. TestFlight → Internal Testing → add yourself (internal testing has no Apple review).
4. Install the **TestFlight** app on your iPhone → accept → install Bounceback.
5. Builds expire after 90 days; just tag again.

### 2.6 Native smoke checklist (every TestFlight build)
- [ ] Launch → Home with no white flash; under 2 s
- [ ] Haptics on block destroy and Core sunk (when enabled)
- [ ] Silent switch mutes the game even with sound enabled
- [ ] Safe areas correct (Dynamic Island, home indicator)
- [ ] Background mid-turn → Pause overlay; force-quit → Resume works
- [ ] Airplane mode: full play
- [ ] Piece drag, rotate, and take-back feel precise with a thumb

## 3. Android phone (free sideload from M3)
1. After any push to main, download `bounceback-phone-debug.apk` from the `android.yml` run's artifacts.
2. On the phone: open the APK → allow "install unknown apps" for your browser/files app → install.
3. Release-signed AABs are attached to each GitHub Release for later Play uploads.

## 4. App Store submission (M8)
| Item | Provide |
|---|---|
| Screenshots | iPhone portrait in two sets of five: 6.9" 1320×2868 (`<n>_iphone_<scene>.png`) and 6.3" 1206×2622 (`<n>_iphone63_<scene>.png`, for App Store Connect's "iPhone with Dynamic Island (medium display)" slot, which accepts only 6.1"/6.3" sizes), from `pnpm store:shots` (`tools/store-shots.mjs`, STO-02): each is a real game screen from a seeded save under a short Fredoka caption, and each scene shows the game in a different theme (GDD §11.1) on a backdrop tinted from that theme's colours: in Midnight, a Mirror placed with the aim guide banking off it ("Place a piece. Bank the shot."); in Synthwave, the same shot mid-volley with breaking blocks ("Every bounce counts."); in Aurora, the level map at Steel Maze 12 ("500 levels to break."); in Supporter Gilded, the Shop's balls with Prism Opal equipped ("Make it yours." — 17 themes, 58 balls and 34 trails); in Sand (light), Home on Hard with the Game Center trophy ("Climb the leaderboards."). Written to `fastlane/screenshots/en-US/<n>_iphone_<scene>.png` and committed |
| Text | `fastlane/metadata/en-US/*.txt`: name "Bounceback Core", subtitle "Place. Bounce. Break the Core." (Parth's pick), description, keywords, promotional text, release notes (deliver skips them on the first version), support and privacy URLs; no marketing URL (there is no site). `fastlane/metadata/`: `copyright.txt`, the categories, and `review_information/notes.txt` (the review notes below; the review contact's name, phone and email are typed into App Store Connect, never committed) |
| Category | Games, subcategories Puzzle and Casual (`primary_category.txt` GAMES, `primary_first_sub_category.txt` GAMES_PUZZLE, `primary_second_sub_category.txt` GAMES_CASUAL; no secondary category) |
| Screenshots (iPad) | 13" iPad 2064×2752 (required: the app is universal since 2026-12-10): the same five scenes from `pnpm store:shots`, captured at a 1032-point-wide iPad viewport so they show the iPad layout (`<n>_ipad_<scene>.png`) |
| Product page art | App Store Connect › the app › Product Page › Creative assets: a Header asset (5244×2950) and a Search Results asset (3840×2560, 3:2: any 3:2 size from 1920×1280 to 3840×2560 is accepted, and the 21:9 3840×1646 was refused as invalid dimensions; it reuses the header layout), from `pnpm store:banner` (`tools/store-banner.mjs`, STO-04): key art on Midnight with the "Bounceback Core" wordmark and subtitle under the glowing Core, ricochet trails banking off mirrors and numbered blocks in several themes' colours. Apple crops them per device, so the wordmark and Core stay in the central 60% × 70%. Written to `assets/brand/store/` and committed; uploaded by hand (deliver does not send them) |
| App Previews | One ~25 s portrait video per device, from `pnpm store:video` (`tools/store-video.mjs`, STO-05): `assets/brand/previews/iphone-886x1920.mp4` for the 6.9" (and 6.5") iPhone slot and `ipad-1200x1600.mp4` for the 13" iPad slot, H.264 High 30 fps with a silent stereo AAC 256 kbps track, each with a poster PNG. Real in-app footage only (Apple allows short captions, no device frames or hands): Home with the Core → Midnight Endless on Hard, a Mirror dragged on and a bank shot off it ("Place a piece", "Bank the shot") → Synthwave, a Bomb Field turn that sets off nine bombs → Sand, the level map ("500 levels") and level 234's last turn sinking the Core into a 3-star Results ("Break the Core") → the Shop, Prism Opal and then the Gilded theme equipped ("Make it yours") → Home in Gilded. Committed; uploaded by hand (deliver does not send them) |
| Text limits | Name ≤ 30, subtitle ≤ 30, keywords ≤ 100 (no word from the name, which is indexed already), promo text ≤ 170, description ≤ 4,000 characters (STO-01) |
| Age rating | Apple's age-rating questionnaire (the 2025 system with 13+/16+/18+ tiers): no violence, no user content, no ads; expect 4+. In-app purchases are listed on the product page |
| Privacy policy URL | `https://github.com/parth448812/bounceback/blob/main/PRIVACY.md` (the in-app Privacy page shows the same points and links to it, UI-48) |
| Support URL | `https://github.com/parth448812/bounceback/blob/main/SUPPORT.md` (report a bug, restore purchases, move or back up a save, contact; REL-09) |
| Privacy manifest | `ios/App/App/PrivacyInfo.xcprivacy` (REL-08): no tracking, no collected data, `UserDefaults` with reason `CA92.1`. If an upload email mentions ITMS-91053 or another "Missing API declaration", add that API and reason there. Re-check when StoreKit, Game Center or any ad SDK lands |
| Licence notices | Settings › Credits › Open-source licences, from `src/ui/legal/notices.json` (`pnpm notices`, REL-10) |
| App Privacy | Data Not Collected (StoreKit purchases don't change it, ADR 0010; Game Center data goes to Apple, not to us, ADR 0012; re-read Apple's questions at submission) |
| Game Center | Four leaderboards and ten achievements (GDD §13), attached to the 1.0 version (§4.2) |
| Pricing | Free, with in-app purchases; every storefront except the 27 EU countries while the account is a DSA non-trader (Parth, 2026-12-11) |
| In-app purchases | Five products (GDD §13), each with a reference name, price, display name, description and a review screenshot; attach them to the 1.0 version so they are reviewed with it |
| Review notes | "Offline puzzle-arcade game. All content bundled; no login; no network use except Apple's in-app purchase and Game Center (optional; play never needs sign-in). Coin packs and the Supporter pack are in Shop › Coins; Restore purchases is there and in Settings." |

### 4.1 Selling in-app purchases (once, before the first product)
1. App Store Connect → Business: accept the **Paid Apps agreement**, add bank account and tax forms (approval can take a few days; nothing can be sold until it shows Active).
2. Enroll in the **App Store Small Business Program** (developer.apple.com/app-store/small-business-program): Apple's commission drops from 30% to 15% while proceeds stay under $1M a year. Enroll before the first sale.
3. App → Monetization → In-App Purchases: create the five products with the ids in GDD §13. Localization English (U.S.) only; availability matches the app (no EU storefronts while the account is a DSA non-trader, chosen 2026-12-11). The optional 1024×1024 image (shown on offer-code redemptions) comes from `assets/brand/products/<id>.png` (`pnpm brand:achievements`, drawn from `src/ui/packArt.ts` like the Shop cards: a pouch, bag, chest and vault spilling coins in bronze, silver, gold and holo rings, and a holo heart for Supporter). Don't press Add for Review: a new app's first purchases are reviewed with the 1.0 version, after a review screenshot of the Coins tab is added.
4. Testing purchases (the app's own StoreKit 2 plugin, `ios/App/App/StorePlugin.swift`, Tech Spec §7.6): purchases in **TestFlight** builds are free and use Apple's sandbox with the tester's normal Apple Account. For builds run from Xcode, create a **Sandbox Apple Account**: App Store Connect → Users and Access → **Sandbox** → Test Accounts → +, with an email address that isn't already an Apple Account. On the iPhone sign in to it under Settings › Developer › Sandbox Apple Account (or Settings › App Store › Sandbox Account on older iOS); never in the main Apple Account sign-in. The sandbox account's settings there can also clear its purchase history, test Ask to Buy (`pending`) and interrupted purchases. Check on device: Shop › Coins shows the five prices, a coin pack adds its coins once (kill the app before the toast and relaunch: it still arrives once), Supporter survives a reinstall through Restore purchases, and Redeem code opens Apple's sheet. Refunds (RULE-META-18) are easiest to try on a Mac with Xcode's StoreKit transaction manager (Debug › StoreKit › Manage Transactions › Refund) against a local StoreKit configuration.
5. Giving products away (owner gifts, giveaways, support refunds): the product's page → Offer Codes → a **Free Offer**, then one-time-use codes (500–25,000 per batch, expire within 6 months) or a custom code. Players redeem inside the game (Shop › Coins › Redeem code opens Apple's sheet in the app; the App Store also accepts them). A free Supporter code gives ad-free plus the Supporter perks. Up to 10 active offers and 1 million codes per quarter; each customer redeems one code per offer. No server needed: the redeemed product arrives as a normal verified transaction.

### 4.2 Game Center (once, before the 1.0 build; about 1–2 hours, ADR 0012)
1. developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → `com.parthpatel.bounceback`: tick **Game Center** and save (it's usually on by default for new App IDs; check it).
2. GitHub → Actions → **ios-bootstrap** → Run workflow, approve the `release` deployment: it regenerates the App Store provisioning profile so it carries the Game Center entitlement (builds signed with the old profile fail with an entitlement mismatch).
3. App Store Connect → the app → **Services → Game Center** (Features): create the four **classic** leaderboards with the ids in GDD §13, score format Integer, sort High to Low, submission type Best Score, an English display name ("Endless · Easy", …, "Level stars") and score suffixes (" turns", " stars"). A leaderboard image is optional.
4. Same page → **Achievements**: create the ten achievements with the ids, titles and points in GDD §13; each needs a pre-earned and an earned description and a 1024×1024 image (`pnpm brand:achievements` writes them to `assets/brand/achievements/<id>.png`: a medal per achievement, its ring bronze for 10–20 points, silver 30, gold 50 and holographic 100, with the Core, a star, a ricochet or a flame and the target number). Not hidden, not repeatable.
5. The 1.0 version page → **Game Center**: turn it on and add all four leaderboards and ten achievements, so they're reviewed with the build. Ids can never be reused once live; names, points and images can change later.
6. Testing: TestFlight builds use Game Center's sandbox automatically with your normal Apple Account; scores posted there never reach the live boards.

### 4.3 Uploading the listing
1. Screenshots: `pnpm store:shots` (about 2 minutes; `PW_CHROMIUM_PATH` overrides the browser, as for `pnpm brand:icon`). It builds the E2E bundle into a temp folder, serves it with `vite preview` on a free port, seeds a save per scene (`?testgc` for the trophy), captures each scene at the iPhone and iPad viewports, frames it, and writes RGB PNGs (no alpha) to `fastlane/screenshots/en-US`, replacing the old ones. `pnpm store:shots place shop` redoes only those scenes. Look at every image before committing; rerun after a visible UI change. `npx vitest run tests/release/store.test.ts` checks sizes and text limits (STO-01/02).
   Product page art: `pnpm store:banner` (seconds; no app build) draws the Header and Search Results assets into `assets/brand/store/` (STO-04); `pnpm store:banner --safe /tmp/banner` writes copies with the safe area outlined. Upload both in App Store Connect › Product Page › Creative assets.
   App Previews: `pnpm store:video` (about 10–15 minutes; `pnpm store:video iphone` does one device) records every frame on Playwright's fake clock with the CSS animations stepped in lockstep, so the 30 fps footage is smooth and the same on every run; it replays the committed level bot solutions off camera, then encodes with ffmpeg (on the PATH, or `FFMPEG`). Watch both videos before committing. Upload: App Store Connect → the version page → Previews and Screenshots → iPhone 6.9" Display → drag the iPhone MP4 into the App Previews row (it is also used for 6.5"), then iPad 13" Display → the iPad MP4; once processed, hover the preview → Edit poster frame and pick the bomb chain (the poster PNG shows the intended frame). A preview autoplays muted in search and on the product page. `npx vitest run tests/release/preview.test.ts` checks their length and sizes (STO-05).
2. Text: edit `fastlane/metadata/**` and run the same test.
3. GitHub → Actions → **ios-store** → Run workflow, approve the `release` deployment. It runs `bundle exec fastlane ios store`: deliver uploads the text and screenshots to the App Store version named by `package.json` (create that version in App Store Connect first if it doesn't exist), replacing the screenshots there. It never uploads a binary and never submits.
4. In App Store Connect: pick the TestFlight build for the version, attach the in-app purchases and Game Center items (§4.1, §4.2), fill the review contact, then "Submit for Review" (typically 1–2 days).

**Guideline 4.2 (minimum functionality)** is the main rejection risk for apps built with web tech. Mitigations: everything bundled, no remote content, native haptics, audio session, lifecycle, and a substantial original game. If rejected, reply in Resolution Center with these points. TestFlight keeps working either way.

## 5. Google Play — phone (optional, M8)
1. Play Console account (**Personal**, $25 once) and identity verification.
2. **New personal accounts must run a closed test with ≥ 12 testers opted in for 14 consecutive days** before production. Recruit 15–20 people with Android phones.
3. Upload key via `keytool` (any OS); enroll in Play App Signing.
4. Store listing: 512×512 icon (downscale of the iOS master), 1024×500 feature graphic (to be made from the "Perfect Shot" cover concept unless Parth picks another), screenshots, Data safety "No data collected", content rating, privacy policy URL.
5. Internal track (no review) → closed test (14 days) → apply for production.

## 6. Google TV (post-v1, M10)
### 6.1 Personal use (free)
1. On the TV: Settings → System → About → click **Android TV OS build** 7 times → Developer options → enable **USB/network debugging**.
2. From your laptop: `adb connect <tv-ip>` → `adb install bounceback-tv-debug.apk`.
3. The app appears in the TV's apps row (via the leanback launcher entry).

### 6.2 Google Play for TV (optional)
Google reviews TV apps against its TV quality guidelines. What the `tv` flavor must meet:
| Requirement | How we meet it |
|---|---|
| Leanback launcher entry + 320×180 banner | `tv` flavor manifest + banner asset |
| Landscape, no letterboxing/pillarboxing | TV layout (GDD §10.2) fills the screen with side panels |
| Fully D-pad navigable; gamepad optional | Intent-based input (Tech Spec §7.3); focus-navigable menus |
| No touchscreen requirement | `android.hardware.touchscreen required=false` |
| Readable from a distance | Text ≥ 24 px at 1080p, overscan-safe margins |
| Modern platform requirements (64-bit, 16 KB pages, recent target SDK) | Capacitor 8 defaults; we ship no native libraries of our own |

Upload the `tv` AAB to the same Play listing and opt in to the TV form factor. The phone requirements from §5 (account, closed testing) apply first.

## 7. Versioning
- SemVer from Conventional Commits via release-please.
- iOS `CFBundleShortVersionString` = X.Y.Z, `CFBundleVersion` = CI run number. Android `versionName` = X.Y.Z, `versionCode` = CI run number (shared by the phone and tv flavors, with a +1 offset for tv so codes stay unique).

## 8. Cost recap
| When | Spend |
|---|---|
| M0–M2 | $0 |
| After the M3a playtest (if you decide yes) | $99/yr Apple |
| Android/TV sideload | $0 |
| Google Play (optional) | $25 once |
| In-app purchase sales (from M8) | Apple keeps 15% (Small Business Program) |
