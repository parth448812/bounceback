// Test Plan §4.23a: static checks on the iOS release pipeline (M3b). The real proof is the
// first signed TestFlight upload from CI (ADR 0005); these keep the config from drifting.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const BUNDLE_ID = 'com.parthpatel.bounceback';

function read(rel: string): string {
  const path = join(ROOT, rel);
  if (!existsSync(path)) throw new Error(`missing ${rel}`);
  return readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
}

/** Splits a workflow into its top-level jobs (two-space-indented keys under `jobs:`). */
function jobs(workflow: string): Map<string, string> {
  const out = new Map<string, string>();
  const start = workflow.search(/^jobs:\s*$/m);
  if (start < 0) return out;
  const lines = workflow.slice(start).split('\n').slice(1);
  let name: string | null = null;
  let body: string[] = [];
  for (const line of lines) {
    const m = /^ {2}([\w-]+):\s*$/.exec(line);
    if (m?.[1] !== undefined) {
      if (name !== null) out.set(name, body.join('\n'));
      name = m[1];
      body = [];
    } else if (/^\S/.test(line)) {
      break;
    } else {
      body.push(line);
    }
  }
  if (name !== null) out.set(name, body.join('\n'));
  return out;
}

/** The `on:` block of a workflow. */
function triggers(workflow: string): string {
  const m = /^on:\s*\n((?:[ \t]+.*\n|\s*\n)*)/m.exec(workflow);
  return m?.[1] ?? '';
}

/** Ruby source with `#` comments stripped (good enough for our Fastfile). */
function rubyCode(src: string): string {
  return src
    .split('\n')
    .map((l) => l.replace(/(^|\s)#.*$/, ''))
    .join('\n');
}

/** The body of `lane :name do ... end` (lanes are not nested; next lane or EOF ends it). */
function lane(fastfile: string, name: string): string {
  const code = rubyCode(fastfile);
  const start = code.search(new RegExp(`lane\\s+:${name}\\s+do`));
  if (start < 0) return '';
  const rest = code.slice(start + 1);
  const next = rest.search(/\n\s*(private_)?lane\s+:/);
  return next < 0 ? rest : rest.slice(0, next);
}

describe('REL-01 bundle ID', () => {
  it('REL-01 is the same in Capacitor, Xcode, Appfile, and Matchfile', () => {
    expect(read('capacitor.config.ts')).toContain(`appId: '${BUNDLE_ID}'`);

    const ids = [
      ...read('ios/App/App.xcodeproj/project.pbxproj').matchAll(
        /PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g,
      ),
    ].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids)).toEqual(new Set([BUNDLE_ID]));

    expect(rubyCode(read('fastlane/Appfile'))).toMatch(
      new RegExp(`app_identifier\\(\\s*"${BUNDLE_ID}"\\s*\\)`),
    );
    expect(rubyCode(read('fastlane/Matchfile'))).toMatch(
      new RegExp(`app_identifier\\(\\s*\\[\\s*"${BUNDLE_ID}"\\s*\\]\\s*\\)`),
    );
  });
});

describe('REL-02 iOS project', () => {
  const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
  const plist = read('ios/App/App/Info.plist');
  const key = (k: string): string => {
    const m = new RegExp(
      `<key>${k}</key>\\s*(<array>[\\s\\S]*?</array>|<dict>[\\s\\S]*?</dict>\\s*</dict>|<[^>]+>(?:[^<]*</[^>]+>)?)`,
    ).exec(plist);
    return m?.[1] ?? '';
  };

  it('REL-02 uses the UIScene life cycle (required by the iOS 27 SDK)', () => {
    const manifest = key('UIApplicationSceneManifest');
    expect(manifest).toContain('<string>$(PRODUCT_MODULE_NAME).SceneDelegate</string>');
    expect(manifest).toMatch(/UIApplicationSupportsMultipleScenes<\/key>\s*<false\/>/);
    // The scene delegate builds its window in code; a scene storyboard would add an unused bridge.
    expect(manifest).not.toContain('UISceneStoryboardFile');
    expect(read('ios/App/App/SceneDelegate.swift')).toMatch(
      /class SceneDelegate[^{]*UIWindowSceneDelegate/,
    );
    // The window's root is the app's bridge subclass, which registers the local plugins
    // (AudioSession, MUS-04); a plain CAPBridgeViewController would leave them unregistered.
    expect(read('ios/App/App/SceneDelegate.swift')).toMatch(
      /rootViewController = MainViewController\(\)/,
    );
    expect(pbx).toMatch(/\/\* SceneDelegate\.swift in Sources \*\/,/);
    expect(pbx).not.toMatch(/= undefined;/);
    expect(read('ios/App/App/AppDelegate.swift')).toMatch(/configurationForConnecting/);
  });

  it('REL-02 is universal (iPhone and iPad) with minimum iOS 17', () => {
    const families = [...pbx.matchAll(/TARGETED_DEVICE_FAMILY = ([^;]+);/g)].map((m) => m[1]);
    expect(families.length).toBeGreaterThan(0);
    expect(new Set(families)).toEqual(new Set(['"1,2"']));
    const targets = [...pbx.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([^;]+);/g)].map((m) => m[1]);
    expect(new Set(targets)).toEqual(new Set(['17.0']));
  });

  it('REL-02 Info.plist: iPhone portrait, iPad every orientation, resizable, no non-exempt encryption, versions from build settings', () => {
    expect(key('UISupportedInterfaceOrientations')).toMatch(
      /^<array>\s*<string>UIInterfaceOrientationPortrait<\/string>\s*<\/array>$/,
    );
    const ipad = [
      ...key('UISupportedInterfaceOrientations~ipad').matchAll(/<string>(\w+)<\/string>/g),
    ]
      .map((m) => m[1])
      .sort();
    expect(ipad).toEqual([
      'UIInterfaceOrientationLandscapeLeft',
      'UIInterfaceOrientationLandscapeRight',
      'UIInterfaceOrientationPortrait',
      'UIInterfaceOrientationPortraitUpsideDown',
    ]);
    // Deprecated in iPadOS 26 and ignored with the iOS 27 SDK (Apple TN3192): windows resize.
    expect(plist).not.toContain('UIRequiresFullScreen');
    expect(pbx).not.toContain('INFOPLIST_KEY_UIRequiresFullScreen');
    expect(key('ITSAppUsesNonExemptEncryption')).toBe('<false/>');
    expect(key('CFBundleShortVersionString')).toBe('<string>$(MARKETING_VERSION)</string>');
    expect(key('CFBundleVersion')).toBe('<string>$(CURRENT_PROJECT_VERSION)</string>');
  });

  it('REL-02 requires arm64, not the 32-bit armv7 of the Capacitor template (QA-T4-10)', () => {
    expect(key('UIRequiredDeviceCapabilities')).toMatch(
      /^<array>\s*<string>arm64<\/string>\s*<\/array>$/,
    );
    expect(plist).not.toContain('armv7');
  });
});

describe('Test Plan §4.23a store compliance (REL-08..10)', () => {
  const MANIFEST = 'ios/App/App/PrivacyInfo.xcprivacy';

  it('REL-08 the App target ships a privacy manifest declaring UserDefaults (CA92.1), no tracking, no collected data', () => {
    const m = read(MANIFEST);
    expect(m).toMatch(/<key>NSPrivacyTracking<\/key>\s*<false\/>/);
    expect(m).toMatch(/<key>NSPrivacyTrackingDomains<\/key>\s*<array\/>/);
    expect(m).toMatch(/<key>NSPrivacyCollectedDataTypes<\/key>\s*<array\/>/);
    // @capacitor/preferences stores the save in UserDefaults, a required-reason API (ITMS-91053).
    const apis =
      /<key>NSPrivacyAccessedAPITypes<\/key>\s*<array>([\s\S]*)<\/array>\s*<\/dict>\s*<\/plist>/.exec(
        m,
      )?.[1] ?? '';
    const entries = [...apis.matchAll(/<dict>([\s\S]*?)<\/dict>/g)].map((e) => e[1] ?? '');
    const types = entries.map(
      (e) => /<key>NSPrivacyAccessedAPIType<\/key>\s*<string>(\w+)<\/string>/.exec(e)?.[1],
    );
    expect(types).toEqual(['NSPrivacyAccessedAPICategoryUserDefaults']);
    expect(entries[0]).toMatch(
      /<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>\s*<string>CA92\.1<\/string>\s*<\/array>/,
    );
    // Copied into the app bundle: a file reference plus a Resources build file.
    const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
    expect(pbx).toMatch(
      /\/\* PrivacyInfo\.xcprivacy \*\/ = \{isa = PBXFileReference;[^}]*path = PrivacyInfo\.xcprivacy;/,
    );
    expect(pbx).toMatch(/\/\* PrivacyInfo\.xcprivacy in Resources \*\/ = \{isa = PBXBuildFile;/);
    const resources =
      /isa = PBXResourcesBuildPhase;[\s\S]*?files = \(([\s\S]*?)\);/.exec(pbx)?.[1] ?? '';
    expect(resources).toContain('PrivacyInfo.xcprivacy in Resources');
  });

  it('REL-09 SUPPORT.md is the support URL: bugs, purchases, saves, contact', () => {
    const s = read('SUPPORT.md');
    for (const h of [
      /^## Report a bug/m,
      /^## Restore purchases/m,
      /^## Move or back up your save/m,
      /^## Contact/m,
    ])
      expect(s).toMatch(h);
    expect(s).toContain('https://github.com/parth448812/bounceback/issues');
    expect(s).toMatch(/PRIVACY\.md/);
    const url = 'https://github.com/parth448812/bounceback/blob/main/SUPPORT.md';
    expect(read('docs/05-CI-CD.md')).toContain(`| Support URL | \`${url}\` |`);
    expect(read('docs/07-RELEASE-AND-DISTRIBUTION.md')).toContain(url);
  });

  it('REL-10 the bundled licence notices match the shipped dependencies (pnpm notices --check)', () => {
    const r = spawnSync(process.execPath, [join(ROOT, 'tools/notices.mjs'), '--check'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    expect(r.stderr + r.stdout).toContain('notices up to date');
    expect(r.status).toBe(0);
    const n = JSON.parse(read('src/ui/legal/notices.json')) as {
      packages: { name: string; license: string; copyright: string[]; text: number }[];
      texts: string[];
    };
    const names = n.packages.map((p) => p.name);
    // Runtime JS in the bundle, the native Capacitor runtime, and the bundled font.
    for (const want of [
      'pixi.js',
      'preact',
      'fflate',
      '@capacitor/core',
      '@capacitor/ios',
      'earcut',
      'tiny-lru',
      'Fredoka',
    ])
      expect(names).toContain(want);
    // Type-only packages ship no code.
    expect(names.filter((x) => x.startsWith('@types/') || x === '@webgpu/types')).toEqual([]);
    for (const p of n.packages) {
      expect(p.copyright.length, p.name).toBeGreaterThan(0);
      expect(n.texts[p.text], p.name).toBeTruthy();
    }
  });
});

describe('REL-03 fastlane', () => {
  it('REL-03 beta lane: readonly appstore match, API key only, TestFlight upload', () => {
    const beta = lane(read('fastlane/Fastfile'), 'beta');
    expect(beta).not.toBe('');
    expect(beta).toMatch(/setup_ci/);
    expect(beta).toMatch(/match\([^)]*type:\s*"appstore"/);
    expect(beta).toMatch(/match\([^)]*readonly:\s*true/);
    expect(beta).toMatch(/build_app\(/);
    expect(beta).toMatch(/upload_to_testflight\(/);
  });

  it('REL-03 only the bootstrap lane writes to match; auth is the ASC API key', () => {
    const fastfile = rubyCode(read('fastlane/Fastfile'));
    const boot = lane(read('fastlane/Fastfile'), 'bootstrap');
    expect(boot).toMatch(/match\([^)]*readonly:\s*false/);
    const writes = [...fastfile.matchAll(/readonly:\s*false/g)];
    expect(writes).toHaveLength(1);
    for (const env of ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_P8'])
      expect(fastfile).toContain(`"${env}"`);
    expect(fastfile).toMatch(/app_store_connect_api_key\(/);
    expect(fastfile).not.toMatch(/FASTLANE_PASSWORD|FASTLANE_SESSION|apple_id/);
  });

  it('REL-03 Gemfile pins fastlane exactly and the lockfile covers macOS', () => {
    expect(rubyCode(read('Gemfile'))).toMatch(/gem\s+"fastlane",\s*"\d+\.\d+\.\d+"/);
    const lock = read('Gemfile.lock');
    expect(lock).toMatch(/^ {4}fastlane \(\d+\.\d+\.\d+\)$/m);
    const platforms = /^PLATFORMS\n((?: {2}.+\n)+)/m.exec(lock)?.[1] ?? '';
    expect(platforms).toMatch(/darwin/);
  });
});

describe('REL-04 workflows', () => {
  const dir = join(ROOT, '.github', 'workflows');

  it('REL-04 every job that reads a secret runs in the release environment', () => {
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.yml'))) {
      for (const [name, body] of jobs(read(`.github/workflows/${file}`))) {
        const secrets = [...body.matchAll(/secrets\.(\w+)/g)]
          .map((m) => m[1])
          .filter((s) => s !== 'GITHUB_TOKEN');
        if (secrets.length === 0) continue;
        expect(body, `${file} job ${name} reads ${secrets.join(', ')}`).toMatch(
          /^ {4}environment:\s*release\s*$/m,
        );
      }
    }
  });

  it('REL-04 ios-release runs on v* tags, manual dispatch, and workflow_call, in the release environment', () => {
    const wf = read('.github/workflows/ios-release.yml');
    const on = triggers(wf);
    expect(on).toMatch(/tags:\s*\[\s*'v\*'\s*\]|tags:\s*\n\s*-\s*'v\*'/);
    expect(on).toMatch(/workflow_dispatch/);
    expect(on).toMatch(/workflow_call/);
    const all = [...jobs(wf).values()];
    expect(all.some((b) => /runs-on:\s*xcode-27/.test(b) && /environment:\s*release/.test(b))).toBe(
      true,
    );
    expect(wf).toMatch(/bundle exec fastlane ios beta/);
  });

  it('REL-04 every iOS job builds on the xcode-27 image (iOS 27 SDK)', () => {
    for (const file of [
      'ios.yml',
      'ios-release.yml',
      'ios-bootstrap.yml',
      'nightly.yml',
      'ios-store.yml',
    ]) {
      for (const [name, body] of jobs(read(`.github/workflows/${file}`))) {
        if (!/runs-on:\s*(macos|xcode)/.test(body)) continue;
        expect(body, `${file} job ${name}`).toMatch(/runs-on:\s*xcode-27\s*$/m);
      }
    }
  });

  it('REL-04 release-please calls ios-release when a release is created', () => {
    const rp = jobs(read('.github/workflows/release-please.yml'));
    const caller = [...rp.values()].find((b) =>
      /uses:\s*\.\/\.github\/workflows\/ios-release\.yml/.test(b),
    );
    expect(caller).toBeDefined();
    expect(caller).toMatch(/if:.*release_created/);
    // Without it the called job's environment secrets arrive empty (seen on the first v0.1.0 run).
    expect(caller).toMatch(/^ {4}secrets:\s*inherit\s*$/m);
  });

  it('REL-04 ios-bootstrap is manual only and runs the bootstrap lane', () => {
    const wf = read('.github/workflows/ios-bootstrap.yml');
    expect(triggers(wf).trim()).toBe('workflow_dispatch:');
    expect(wf).toMatch(/bundle exec fastlane ios bootstrap/);
    expect([...jobs(wf).values()].every((b) => /environment:\s*release/.test(b))).toBe(true);
  });
});

describe('Test Plan §4.23a app icon (REL-05)', () => {
  const SET = 'ios/App/App/Assets.xcassets/AppIcon.appiconset';

  /** Width, height, bit depth and colour type from a PNG's IHDR chunk. */
  function ihdr(buf: Buffer): { w: number; h: number; depth: number; colorType: number } {
    expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');
    return {
      w: buf.readUInt32BE(16),
      h: buf.readUInt32BE(20),
      depth: buf.readUInt8(24),
      colorType: buf.readUInt8(25),
    };
  }

  it('REL-05 the icon set lists exactly one universal iOS 1024x1024 image', () => {
    const contents: unknown = JSON.parse(read(`${SET}/Contents.json`));
    const images = (contents as { images?: unknown }).images;
    expect(Array.isArray(images)).toBe(true);
    expect(images).toEqual([
      { filename: 'AppIcon-512@2x.png', idiom: 'universal', platform: 'ios', size: '1024x1024' },
    ]);
  });

  it('REL-05 the icon PNG is 1024x1024 8-bit RGB with no alpha', () => {
    const png = readFileSync(join(ROOT, SET, 'AppIcon-512@2x.png'));
    expect(ihdr(png)).toEqual({ w: 1024, h: 1024, depth: 8, colorType: 2 });
  });

  it('REL-05 the icon is the export of the brand master (assets/brand)', () => {
    expect(existsSync(join(ROOT, 'assets/brand/app-icon.svg'))).toBe(true);
    const master = join(ROOT, 'assets/brand/app-icon-1024.png');
    expect(existsSync(master)).toBe(true);
    const icon = readFileSync(join(ROOT, SET, 'AppIcon-512@2x.png'));
    expect(icon.equals(readFileSync(master))).toBe(true);
  });
});

describe('Test Plan §4.23b supply chain (SEC)', () => {
  const dir = join(ROOT, '.github', 'workflows');
  const files = readdirSync(dir).filter((f) => f.endsWith('.yml'));
  const workflow = (f: string) => read(`.github/workflows/${f}`);

  it('SEC-01 every third-party action is pinned to a full commit SHA with its version noted', () => {
    for (const file of files) {
      for (const m of workflow(file).matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)(.*)$/gm)) {
        const ref = m[1] ?? '';
        if (ref.startsWith('./')) continue;
        expect(ref, `${file}: ${ref}`).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
        expect(m[2], `${file}: ${ref} needs a # vX.Y.Z comment`).toMatch(/#\s*v\d+(\.\d+)*/);
      }
    }
  });

  it('SEC-01 every workflow defaults to read-only permissions and never runs fork code with secrets', () => {
    for (const file of files) {
      const wf = workflow(file);
      expect(wf, file).toMatch(/^permissions:\s*\n\s+contents:\s*read\s*$/m);
      expect(triggers(wf), file).not.toMatch(/pull_request_target|workflow_run/);
      // Checkouts don't leave the token in .git/config for later steps.
      const checkouts = wf.split(/\n(?=\s*- )/).filter((s) => /uses:\s*actions\/checkout@/.test(s));
      for (const c of checkouts) expect(c, file).toMatch(/persist-credentials:\s*false/);
    }
  });

  it('SEC-01 untrusted event text reaches run steps only through env', () => {
    const untrusted = /\$\{\{\s*github\.(event\.|head_ref)/;
    for (const file of files) {
      for (const line of workflow(file).split('\n')) {
        if (!untrusted.test(line)) continue;
        // Allowed: `NAME: ${{ github.event... }}` (an env or with value), never inline in a script.
        expect(line, `${file}: ${line.trim()}`).toMatch(/^\s+[\w-]+:\s*\$\{\{[^}]*\}\}\s*$/);
      }
    }
  });

  it('SEC-01 visual-baselines is manual only and pushes only to its own branch, never main', () => {
    const wf = workflow('visual-baselines.yml');
    expect(triggers(wf).trim()).toBe('workflow_dispatch:');
    expect(wf).toMatch(/HEAD:refs\/heads\/visual-baselines\s*$/m);
    expect(wf).not.toMatch(/refs\/heads\/main|HEAD:main/);
  });

  it('SEC-02 CI audits dependencies and fails on high or critical advisories', () => {
    const ci = jobs(workflow('ci.yml'));
    const audit = ci.get('audit');
    expect(audit).toBeDefined();
    expect(audit).toMatch(/pnpm install --frozen-lockfile/);
    expect(audit).toMatch(/pnpm audit --audit-level[ =]high/);
  });

  it('SEC-03 CodeQL scans the TypeScript and the workflows on PRs, main, and weekly', () => {
    const wf = workflow('codeql.yml');
    const on = triggers(wf);
    expect(on).toMatch(/pull_request/);
    expect(on).toMatch(/push:\s*\n\s+branches:\s*\[\s*main\s*\]/);
    expect(on).toMatch(/schedule:/);
    const all = [...jobs(wf).values()];
    expect(all).toHaveLength(1);
    const job = all[0] ?? '';
    expect(job).toMatch(/security-events:\s*write/);
    expect(job).toMatch(/javascript-typescript/);
    expect(job).toMatch(/\bactions\b/);
    expect(job).toMatch(/github\/codeql-action\/init@/);
    expect(job).toMatch(/github\/codeql-action\/analyze@/);
  });

  it('SEC-04 Dependabot watches npm, GitHub Actions, Gradle, and Bundler; a security policy exists', () => {
    const dep = read('.github/dependabot.yml');
    for (const eco of ['npm', 'github-actions', 'gradle', 'bundler'])
      expect(dep).toMatch(new RegExp(`package-ecosystem:\\s*${eco}\\b`));
    expect(read('SECURITY.md')).toMatch(/Report a vulnerability|private vulnerability reporting/i);
  });
});

describe('Test Plan §4.23a launch screen (REL-06)', () => {
  // Midnight's darkest background stop (src/content/themes.ts), so launch → Home has no flash.
  const NAVY = '#0b0f1c';

  it('REL-06 the launch screen is a plain Midnight navy view: no image, no white system background', () => {
    const sb = read('ios/App/App/Base.lproj/LaunchScreen.storyboard');
    expect(sb).not.toMatch(/<imageView|image="Splash"|systemBackgroundColor/);
    const m =
      /<color key="backgroundColor" red="([\d.]+)" green="([\d.]+)" blue="([\d.]+)" alpha="1" colorSpace="custom" customColorSpace="sRGB"\/>/.exec(
        sb,
      );
    expect(m).not.toBeNull();
    const hex = (v: string | undefined) =>
      Math.round(Number(v) * 255)
        .toString(16)
        .padStart(2, '0');
    expect(`#${hex(m?.[1])}${hex(m?.[2])}${hex(m?.[3])}`).toBe(NAVY);
    expect(existsSync(join(ROOT, 'ios/App/App/Assets.xcassets/Splash.imageset'))).toBe(false);
    expect(read('ios/App/App/Info.plist')).toMatch(
      /<key>UILaunchStoryboardName<\/key>\s*<string>LaunchScreen<\/string>/,
    );
  });

  it('REL-06 the web view and the page start navy too (Capacitor backgroundColor, <html> style)', () => {
    expect(read('capacitor.config.ts')).toMatch(new RegExp(`backgroundColor: '${NAVY}'`));
    expect(read('index.html')).toMatch(new RegExp(`<html[^>]*style="background:\\s*${NAVY}"`));
  });
});

describe('Test Plan §4.23a privacy text (UI-48)', () => {
  it('UI-48 PRIVACY.md carries every in-app privacy point word for word', async () => {
    const { PRIVACY_POINTS, PRIVACY_SUMMARY, PRIVACY_URL } =
      await import('../../src/ui/legal/privacy');
    const md = read('PRIVACY.md');
    expect(md).toContain(PRIVACY_SUMMARY);
    for (const pt of PRIVACY_POINTS) expect(md).toContain(`- **${pt.title}.** ${pt.text}`);
    expect(PRIVACY_URL).toBe('https://github.com/parth448812/bounceback/blob/main/PRIVACY.md');
  });
});
