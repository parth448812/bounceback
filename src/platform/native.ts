// Native adapters (shipping app, Capacitor 8): Preferences, Haptics, App lifecycle.
import { App } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import type { FormFactor, Platform } from './types';
import { browserClock, randomSeed } from './web';
import { WebAudioEngine, browserAudioContext } from './webAudio';

export function createNativePlatform(formFactor: FormFactor): Platform {
  // Web Audio inside WKWebView, under the `.ambient` session AppDelegate sets (GDD §14).
  const audio = new WebAudioEngine(browserAudioContext, browserClock);
  void App.addListener('pause', () => void audio.suspend());
  void App.addListener('resume', () => void audio.resume());
  return {
    // No ad network yet: the "Watch an ad" buttons stay hidden (ADR 0009).
    ads: { available: () => false, showRewarded: () => Promise.resolve(false) },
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
    audio,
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
