import type { CapacitorConfig } from '@capacitor/cli';

// Tech Spec §8: everything is bundled; no server.url, nothing loads remotely.
const config: CapacitorConfig = {
  appId: 'com.parthpatel.bounceback',
  appName: 'Bounceback',
  webDir: 'dist',
  // Midnight navy behind the web view until the page paints (no white flash, REL-06).
  backgroundColor: '#0b0f1c',
};

export default config;
