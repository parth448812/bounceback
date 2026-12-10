// Third-party licence notices (REL-10, QA-T4-08): writes src/ui/legal/notices.json, shown in
// Settings › Credits › Open-source licences. It lists every package the shipped app contains:
// the runtime `dependencies` and everything they pull in (type-only packages skipped), the
// native Capacitor iOS runtime compiled into the app, and the bundled Fredoka font.
// Each entry keeps its copyright lines; identical licence texts are stored once.
// Usage: pnpm notices          (rewrite the file)
//        pnpm notices --check  (exit 1 if the file is out of date; run by REL-10)
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/ui/legal/notices.json');
/** Compiled into the iOS app but not a JS runtime dependency. */
const NATIVE = ['@capacitor/ios'];

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

/** Node's lookup: `<dir>/node_modules/<name>`, walking up from the requiring package. */
function findPackage(name, fromDir) {
  for (let d = fromDir; ; d = dirname(d)) {
    const p = join(d, 'node_modules', name);
    if (existsSync(join(p, 'package.json'))) return realpathSync(p);
    if (dirname(d) === d) throw new Error(`notices: cannot find ${name} from ${fromDir}`);
  }
}

const typeOnly = (pkg) =>
  pkg.name.startsWith('@types/') ||
  (Boolean(pkg.types ?? pkg.typings) && !pkg.main && !pkg.module && !pkg.exports);

/** Paragraphs joined into single lines, so re-wrapped copies of one licence compare equal. */
const normalize = (text) =>
  text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((para) =>
      para
        .split('\n')
        .map((l) => l.trim())
        .join(' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n\n');

const isCopyright = (line) =>
  /^\s*(Copyright\b|COPYRIGHT\b|\(c\)|©)/.test(line) &&
  !/copyright (notice|holders?|statement)/i.test(line);

function licenceOf(dir, pkg) {
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  if (!file) throw new Error(`notices: ${pkg.name} has no LICENSE file`);
  const lines = readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n').split('\n');
  const copyright = lines.filter(isCopyright).map((l) => l.trim());
  const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
  if (copyright.length === 0 && author) copyright.push(`Copyright (c) ${author}`);
  return { copyright, text: normalize(lines.filter((l) => !isCopyright(l)).join('\n')) };
}

export function buildNotices() {
  const root = readJson(join(ROOT, 'package.json'));
  const seen = new Map();
  const queue = [...Object.keys(root.dependencies ?? {}), ...NATIVE].map((n) => [n, ROOT]);
  while (queue.length > 0) {
    const [name, from] = queue.shift();
    const dir = findPackage(name, from);
    if (seen.has(dir)) continue;
    const pkg = readJson(join(dir, 'package.json'));
    seen.set(dir, pkg);
    for (const dep of Object.keys(pkg.dependencies ?? {})) queue.push([dep, dir]);
    for (const dep of Object.keys(pkg.optionalDependencies ?? {}))
      if (existsSync(join(dir, '..', dep))) queue.push([dep, dir]);
  }

  const entries = [];
  for (const [dir, pkg] of seen) {
    if (typeOnly(pkg)) continue;
    const { copyright, text } = licenceOf(dir, pkg);
    entries.push({ name: pkg.name, license: pkg.license ?? 'SEE LICENSE', copyright, text });
  }
  // The font is bundled from src/ui/fonts (UI-41), not from a package.
  const ofl = readFileSync(join(ROOT, 'src/ui/fonts/OFL.txt'), 'utf8').split('\n');
  entries.push({
    name: 'Fredoka',
    license: 'OFL-1.1',
    copyright: ofl.filter(isCopyright).map((l) => l.trim()),
    text: normalize(ofl.filter((l) => !isCopyright(l)).join('\n')),
  });

  // One entry per package name (two versions of a package share a notice).
  const byName = new Map();
  for (const e of entries) {
    const prev = byName.get(e.name);
    if (!prev) byName.set(e.name, e);
    else prev.copyright = [...new Set([...prev.copyright, ...e.copyright])];
  }
  const list = [...byName.values()].sort((a, b) =>
    a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1,
  );
  const texts = [];
  const packages = list.map((e) => {
    let i = texts.indexOf(e.text);
    if (i < 0) i = texts.push(e.text) - 1;
    return { name: e.name, license: e.license, copyright: e.copyright, text: i };
  });
  return { packages, texts };
}

const isMain = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const json = `${JSON.stringify(buildNotices(), null, 2)}\n`;
  if (process.argv.includes('--check')) {
    const current = existsSync(OUT) ? readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
    if (current !== json) {
      console.error('notices out of date: run `pnpm notices` and commit src/ui/legal/notices.json');
      process.exit(1);
    }
    console.log('notices up to date');
  } else {
    writeFileSync(OUT, json);
    console.log(`notices: wrote ${OUT}`);
  }
}
