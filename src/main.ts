import { bootstrap } from './app/bootstrap';
import type { FormFactor } from './platform/types';

const formFactor: FormFactor = import.meta.env.VITE_FORM_FACTOR === 'tv' ? 'tv' : 'phone';
const root = document.getElementById('app');

if (root) {
  void bootstrap(root, formFactor).then((booted) => {
    if (import.meta.env.VITE_TEST_HOOKS === '1') {
      void import('./app/testHooks').then((m) => {
        m.installTestHooks(booted, () => booted.app.savedRunHash());
      });
    }
    if (import.meta.env.DEV && new URLSearchParams(location.search).get('debug') === '1') {
      void import('./app/debugOverlay').then((m) => {
        m.installDebugOverlay(booted);
      });
    }
  });
}
