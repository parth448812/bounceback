// Native adapters (shipping app, Capacitor 8): Preferences, Haptics, App lifecycle.
import { App } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import type { FormFactor, Platform } from './types';
import { browserClock, randomSeed } from './web';

export function createNativePlatform(formFactor: FormFactor): Platform {
  return {
    storage: {
      get: async (key) => (await Preferences.get({ key })).value,
      set: (key, value) => Preferences.set({ key, value }),
      remove: (key) => Preferences.remove({ key }),
    },
    haptics: {
      impact: (style) => {
        void Haptics.impact({ style: style === 'light' ? ImpactStyle.Light : ImpactStyle.Medium });
      },
      warning: () => {
        void Haptics.notification({ type: NotificationType.Warning });
      },
    },
    audio: {
      unlock: () => Promise.resolve(),
      play: () => undefined,
      // Sound effects arrive in M7.
      setEnabled: () => undefined,
    },
    lifecycle: {
      onBackground: (cb) => {
        void App.addListener('pause', cb);
      },
      onForeground: (cb) => {
        void App.addListener('resume', cb);
      },
    },
    clock: browserClock,
    isNative: true,
    formFactor,
    randomSeed,
  };
}
