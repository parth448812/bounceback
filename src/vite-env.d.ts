/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FORM_FACTOR?: 'phone' | 'tv';
  readonly VITE_TEST_HOOKS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
