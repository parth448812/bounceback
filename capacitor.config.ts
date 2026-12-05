import type { CapacitorConfig } from '@capacitor/cli';

// Tech Spec §8: everything is bundled; no server.url, nothing loads remotely.
const config: CapacitorConfig = {
  appId: 'com.parthpatel.bounceback',
  appName: 'Bounceback',
  webDir: 'dist',
};

export default config;
