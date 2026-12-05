/** Module boundaries from Architecture §2. */
const CORE_INTERNALS = '^src/core/(?!index\\.ts$)';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'core-is-pure',
      comment: 'core/ imports core/ only: no npm packages, no other src modules.',
      severity: 'error',
      from: { path: '^src/core/', pathNot: '\\.(test|bench)\\.ts$' },
      to: { pathNot: '^src/core/' },
    },
    {
      name: 'content-imports-core-only',
      severity: 'error',
      from: { path: '^src/content/' },
      to: { path: '^src/', pathNot: '^src/(core|content)/' },
    },
    {
      name: 'meta-boundaries',
      severity: 'error',
      from: { path: '^src/meta/' },
      to: { path: ['^src/(render|ui|app|input)/', 'pixi\\.js'] },
    },
    {
      name: 'platform-boundaries',
      severity: 'error',
      from: { path: '^src/platform/' },
      to: { path: [CORE_INTERNALS, '^src/(render|ui|app|meta|input)/'] },
    },
    {
      name: 'input-boundaries',
      severity: 'error',
      from: { path: '^src/input/' },
      to: { path: ['^src/(ui|app|meta|platform)/', 'pixi\\.js', 'preact'] },
    },
    {
      name: 'render-boundaries',
      severity: 'error',
      from: { path: '^src/render/' },
      to: { path: ['^src/(meta|ui|platform|app|input)/', 'preact'] },
    },
    {
      name: 'ui-boundaries',
      severity: 'error',
      from: { path: '^src/ui/' },
      to: { path: [CORE_INTERNALS, 'pixi\\.js', '^src/(render|platform|input)/'] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '\\.d\\.ts$' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.app.json' },
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'default'] },
  },
};
