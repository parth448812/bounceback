// Test Plan §4.23a: static checks on the local Swift plugins (Store, GameCenter) and their
// project wiring. Swift can't be compiled here; the CI iOS build and a TestFlight build are the
// real proof (Release §4.1–4.2 sandbox testing).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const APP = 'ios/App/App';

function read(rel: string): string {
  const path = join(ROOT, rel);
  if (!existsSync(path)) throw new Error(`missing ${rel}`);
  return readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
}

/** Swift source without its line and block comments. */
function swiftCode(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

const pbx = () => read('ios/App/App.xcodeproj/project.pbxproj');

/** The file names in the App target's Sources build phase. */
function sources(p: string): string[] {
  const phase = /isa = PBXSourcesBuildPhase;[\s\S]*?files = \(([\s\S]*?)\);/.exec(p)?.[1] ?? '';
  return [...phase.matchAll(/\/\* (\S+) in Sources \*\//g)].map((m) => m[1] ?? '');
}

const HEX24 = '[0-9A-F]' + '{24}';
const esc = (s: string): string => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

/** Checks a Swift file is referenced, in the App group, and compiled by the App target. */
function expectCompiled(p: string, file: string): void {
  const f = esc(file);
  const ref = new RegExp(
    '(' + HEX24 + ') /\\* ' + f + ' \\*/ = \\{isa = PBXFileReference;[^}]*path = ' + f + ';',
  ).exec(p);
  expect(ref, `${file} file reference`).not.toBeNull();
  const refId = ref?.[1] ?? '';
  const build = new RegExp(
    HEX24 + ' /\\* ' + f + ' in Sources \\*/ = \\{isa = PBXBuildFile; fileRef = ' + refId + ' ',
  ).exec(p);
  expect(build, `${file} build file`).not.toBeNull();
  const group =
    /504EC3061FED79650016851F \/\* App \*\/ = \{\s*isa = PBXGroup;\s*children = \(([\s\S]*?)\);/.exec(
      p,
    )?.[1] ?? '';
  expect(group).toContain(`${refId} /* ${file} */`);
  expect(sources(p)).toContain(file);
}

describe('Test Plan §4.23a native plugins (REL-07, REL-11)', () => {
  it('REL-07 every object id in the Xcode project is unique', () => {
    const ids = [...pbx().matchAll(/^\t\t([0-9A-F]{24}) (?:\/\*.*?\*\/ )?= \{/gm)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(20);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('REL-07 the App target signs with App.entitlements, which turns Game Center on', () => {
    const ent = read(`${APP}/App.entitlements`);
    expect(ent).toMatch(/<key>com\.apple\.developer\.game-center<\/key>\s*<true\/>/);
    const p = pbx();
    // Both App target configurations (Debug, Release) and no other value anywhere.
    for (const id of ['504EC3171FED79650016851F', '504EC3181FED79650016851F']) {
      const start = p.indexOf(`${id} /* `);
      const cfg = p.slice(start, p.indexOf('name = ', start));
      expect(cfg, id).toContain('CODE_SIGN_ENTITLEMENTS = App/App.entitlements;');
    }
    const all = [...p.matchAll(/CODE_SIGN_ENTITLEMENTS = ([^;]+);/g)].map((m) => m[1]);
    expect(all).toEqual(['App/App.entitlements', 'App/App.entitlements']);
    expect(p).toMatch(
      /\/\* App\.entitlements \*\/ = \{isa = PBXFileReference;[^}]*path = App\.entitlements;/,
    );
  });

  it('REL-07 GameCenterPlugin.swift is compiled into the App target and registered by MainViewController', () => {
    expectCompiled(pbx(), 'GameCenterPlugin.swift');
    const gc = swiftCode(read(`${APP}/GameCenterPlugin.swift`));
    expect(gc).toMatch(/import GameKit/);
    expect(gc).toMatch(
      /class GameCenterPlugin: CAPPlugin, CAPBridgedPlugin, GKGameCenterControllerDelegate/,
    );
    expect(gc).toMatch(/jsName = "GameCenter"/);
    for (const m of ['signIn', 'submit', 'report', 'show'])
      expect(gc).toContain(`CAPPluginMethod(name: "${m}", returnType: CAPPluginReturnPromise)`);
    expect(gc).toContain('GKLocalPlayer.local.authenticateHandler');
    expect(gc).toContain('GKLeaderboard.submitScore(');
    expect(gc).toContain('GKAchievement.report(');
    expect(gc).toContain('showsCompletionBanner = true');
    expect(gc).toContain('GKGameCenterViewController(state:');
    expect(gc).toContain('notifyListeners("player"');
    expect(swiftCode(read(`${APP}/AppDelegate.swift`))).toMatch(
      /registerPluginInstance\(GameCenterPlugin\(\)\)/,
    );
  });

  it('REL-11 StorePlugin.swift is compiled into the App target and registered by MainViewController', () => {
    expectCompiled(pbx(), 'StorePlugin.swift');
    expect(swiftCode(read(`${APP}/AppDelegate.swift`))).toMatch(
      /registerPluginInstance\(StorePlugin\(\)\)/,
    );
    const s = swiftCode(read(`${APP}/StorePlugin.swift`));
    expect(s).toMatch(/import StoreKit/);
    expect(s).toMatch(/class StorePlugin: CAPPlugin, CAPBridgedPlugin/);
    expect(s).toMatch(/jsName = "Store"/);
    for (const m of ['start', 'products', 'buy', 'finish', 'entitlements', 'restore', 'redeemCode'])
      expect(s).toContain(`CAPPluginMethod(name: "${m}", returnType: CAPPluginReturnPromise)`);
  });

  it('REL-11 the Store plugin uses StoreKit 2 only: verified transactions, updates, unfinished, revocations', () => {
    const s = swiftCode(read(`${APP}/StorePlugin.swift`));
    // StoreKit 1 (the original API) must not creep back in.
    for (const old of ['SKPaymentQueue', 'SKProductsRequest', 'SKPayment', 'appStoreReceiptURL'])
      expect(s).not.toContain(old);
    for (const api of [
      'Product.products(for:',
      '.purchase(',
      'Transaction.updates',
      'Transaction.unfinished',
      'Transaction.currentEntitlements',
      'revocationDate',
      'AppStore.sync()',
      'AppStore.presentOfferCodeRedeemSheet(in:',
      '.finish()',
      'notifyListeners("purchase"',
      'notifyListeners("revoke"',
    ])
      expect(s, api).toContain(api);
    // Only StoreKit-verified transactions are reported (ADR 0010).
    expect(s).toMatch(/case \.verified\(let/);
  });
});
