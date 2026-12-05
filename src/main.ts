import { renderHello, type FormFactor } from './app/hello';

const formFactor: FormFactor = import.meta.env.VITE_FORM_FACTOR === 'tv' ? 'tv' : 'phone';
const root = document.getElementById('app');
if (root) renderHello(root, formFactor);

if (import.meta.env.VITE_TEST_HOOKS === '1') {
  void import('./app/testHooks').then((m) => {
    m.installTestHooks();
  });
}
