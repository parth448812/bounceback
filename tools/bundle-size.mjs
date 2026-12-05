// Bundle-size gate (CI/CD §3): JS ≤ 400 KB gz, total ≤ 1.5 MB gz.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const JS_LIMIT = 400 * 1024;
const TOTAL_LIMIT = 1.5 * 1024 * 1024;
const dir = process.argv[2] ?? 'dist';

function walk(d) {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

let js = 0;
let total = 0;
for (const f of walk(dir)) {
  if (f.endsWith('.map')) continue;
  const gz = gzipSync(readFileSync(f), { level: 9 }).length;
  total += gz;
  if (f.endsWith('.js')) js += gz;
  console.log(`${(gz / 1024).toFixed(1).padStart(8)} KB gz  ${relative(dir, f)}`);
}
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(`JS ${kb(js)} / ${kb(JS_LIMIT)} · total ${kb(total)} / ${kb(TOTAL_LIMIT)}`);
if (js > JS_LIMIT || total > TOTAL_LIMIT) {
  console.error('Bundle size budget exceeded.');
  process.exit(1);
}
