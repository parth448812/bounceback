import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

// Skeleton for E2E-09: the release bundle served to E2E (built without VITE_TEST_HOOKS)
// must not contain test hooks. M3 extends this to the native release builds.
test('E2E-09 release build contains no __bb / test-hook strings', () => {
  test.skip(test.info().project.name !== 'chromium', 'file check runs once');
  const dist = join(process.cwd(), 'dist');
  const offenders = files(dist)
    .filter((f) => /\.(js|html|css|map)$/.test(f))
    .filter((f) => /__bb|__testing|installTestHooks|testHooks/.test(readFileSync(f, 'utf8')));
  expect(offenders).toEqual([]);
});
