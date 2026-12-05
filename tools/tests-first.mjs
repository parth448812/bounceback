// tests-first gate (Test Plan §1, CI/CD §3): if non-test files under src/ change, test files
// must change too, unless the PR has the `no-test-needed` label.
// Usage: node tools/tests-first.mjs <base-sha> [head-sha]   (LABELS env: comma-separated)
import { execFileSync } from 'node:child_process';

const [base, head = 'HEAD'] = process.argv.slice(2);
const labels = (process.env.LABELS ?? '').split(',').map((s) => s.trim());

if (!base || /^0+$/.test(base)) {
  console.log('tests-first: no base commit; skipping.');
  process.exit(0);
}
if (labels.includes('no-test-needed')) {
  console.log('tests-first: labeled no-test-needed; skipping.');
  process.exit(0);
}

const changed = execFileSync('git', ['diff', '--name-only', `${base}...${head}`], {
  encoding: 'utf8',
})
  .split('\n')
  .map((s) => s.trim())
  .filter(Boolean);

const isTest = (f) =>
  /\.(test|spec|bench)\.tsx?$/.test(f) || /^(e2e|tests)\//.test(f) || /^src\/.*__tests__\//.test(f);
const isGenerated = (f) => /\.generated\.ts$/.test(f);
const src = changed.filter((f) => f.startsWith('src/') && !isTest(f) && !isGenerated(f));
const tests = changed.filter(isTest);

if (src.length > 0 && tests.length === 0) {
  console.error('tests-first: src/ changed without test changes:');
  for (const f of src) console.error(`  ${f}`);
  console.error('Add tests, or label the PR `no-test-needed` and explain why.');
  process.exit(1);
}
console.log(`tests-first: ok (${src.length} source, ${tests.length} test files changed).`);
