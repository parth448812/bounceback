# Getting Started — from planning docs to the first commit

Your setup: Windows PC (main dev machine) · iPhone 16 Pro Max · Google TV · Claude Code for implementation · Apple enrollment after LAN playtesting.

## Step 1 — Claude Project (for planning chats, questions, design changes)
1. claude.ai → **Projects** → **New project** → name it `Bounceback` (codename; final name decided at M8).
2. **Project knowledge:** upload every `.md` file from `docs/`, `docs/adr/`, plus `README.md`, `CLAUDE.md`, `PRIVACY.md`.
3. **Set project instructions** (paste):
   > This project is the game "Bounceback" (codename). The uploaded docs are the source of truth: GDD for rules and numbers, Tech Spec for APIs, Test Plan for test IDs, Roadmap for order of work. Follow strict TDD (tests before code). When I propose a rule or design change, tell me which docs and test IDs it affects before giving code. Be concise and direct.
4. Use it for design discussion. Use Claude Code (step 4) for writing code. Whenever a doc changes in the repo, re-upload it here.

## Step 2 — Windows dev environment (native Windows, no WSL needed)
Install, in order:
| Tool | Why | Notes |
|---|---|---|
| Git for Windows | Version control; also gives Claude Code a Bash shell | Default options; "Checkout as-is, commit Unix-style line endings" |
| Node.js 22 LTS | Required by Capacitor 8 and the toolchain | Use the official installer or `winget install OpenJS.NodeJS.LTS`, then `node -v` |
| pnpm | Package manager | `corepack enable` (in an admin terminal once) |
| VS Code | Editor | + extensions: ESLint, Prettier, Playwright, Claude Code |
| GitHub CLI | Repo + PRs from the terminal | `winget install GitHub.cli`, then `gh auth login` |
| Claude Code | AI pair programmer in the repo | See step 4 |
| Android Studio (later, M0/M3) | `adb`, Android emulator, Google TV emulator image | Only needed when Android builds start |

Windows notes:
- The repo's `.gitattributes` forces LF line endings so hashes and snapshots match CI (Ubuntu).
- LAN playtesting: the first time you run `pnpm dev --host`, allow Node through **Windows Firewall on Private networks** (your home Wi-Fi must be set to Private).

## Step 3 — GitHub repo
1. Unzip the planning folder to e.g. `C:\dev\bounceback`.
2. Create the repo (public, so macOS CI minutes are free):
   ```powershell
   cd C:\dev\bounceback
   git init -b main
   git add .
   git commit -m "docs: initial planning set (PRD, GDD, tech spec, test plan, ADRs)"
   gh repo create bounceback --public --source . --push
   ```
3. ~~Replace `<you>` / `<your-username>` placeholders in `PRIVACY.md` and `docs/05-CI-CD.md` with your GitHub username.~~ Done: the repo is `parth448812/bounceback`.
4. After CI exists (end of M0): Settings → Branches → protect `main` (require PR + passing `ci` checks; no force pushes).

## Step 4 — Claude Code
1. Install (PowerShell): `irm https://claude.ai/install.ps1 | iex`, open a new terminal, check `claude --version`.
2. `cd C:\dev\bounceback` → `claude` → log in on first run.
3. Claude Code reads `CLAUDE.md` automatically every session.
4. First session prompt (paste):
   > Read CLAUDE.md, docs/08-ROADMAP.md (M0) and docs/06-TEST-PLAN.md §6. Plan M0 as a list of small PRs, one task each, and show me the plan before changing anything. Start with M0 task 1–3 (scaffold + tooling) on a branch. Follow the tests-first rule: for anything with catalog IDs (AIMT-01..04), commit failing tests before implementation.
5. Working rhythm, every session: **one roadmap task → branch → tests committed (red) → implementation (green) → refactor → PR → CI green → merge.** Ask Claude to update `CLAUDE.md`'s "Current milestone" line when a milestone completes.

## Step 5 — Milestone checkpoints that need you (not Claude)
| When | You do |
|---|---|
| M0 | Approve the M0 plan; check the hello screen on your iPhone over Wi-Fi (`pnpm dev --host`, open `http://<PC-IP>:5173` in Safari) |
| M0 (optional) | Enable Developer options + network debugging on your Google TV; `adb connect <tv-ip>`; install the debug APK as an early Android smoke test (it'll show the portrait layout until M10) |
| M3 | Playtest Endless over LAN for about a week (`pnpm dev --host`, open `http://<PC-IP>:5173` in Safari; add `?debug=1` for an FPS readout); write notes in `docs/playtest-notes.md` |
| After that playtest | **Decide on the $99 Apple Developer Program.** If yes: enroll (Individual), then do Release guide §2.2–2.5 with Claude Code's help to get TestFlight working |
| M5 | Play the 24 tutorial levels on your iPhone (Home › Levels) and note any that feel confusing, too easy or too hard in `docs/playtest-notes.md` |
| M8 | Pick the final name; submit to the App Store |
| M10 | TV: test on your Google TV via `adb` sideload |

## Step 6 — Keep the plan honest
- A rule change goes into the GDD/Tech Spec and test catalog **before** code (the PR template checks this).
- Log real-device numbers in `docs/perf-log.md` and feel issues in `docs/playtest-notes.md`.
- If something in these docs turns out wrong, fix the doc in the same PR as the code.
