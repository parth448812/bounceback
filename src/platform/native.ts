// Native adapters (shipping app, Capacitor 8): Preferences, Haptics, App lifecycle, and the
// local iOS plugins AudioSession, Store and GameCenter.
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { createNativeGameCenter, type NativeGameCenterPlugin } from './nativeGameCenter';
import { createNativeStore, type NativeStorePlugin } from './nativeStore';
import type { AudioFocus, FormFactor, GameCenter, Platform, Store } from './types';
import { browserClock, noGameCenter, noStore, randomSeed } from './web';
import { WebAudioEngine, browserAudioContext } from './webAudio';

/** Local iOS plugin in AppDelegate.swift (Tech Spec §7.6): another app's audio, from AVAudioSession. */
interface AudioSessionPlugin {
  otherAudioPlaying(): Promise<{ playing: boolean }>;
  addListener(event: 'otherAudio', cb: (e: { playing: boolean }) => void): Promise<unknown>;
}

function nativeAudioFocus(): AudioFocus {
  if (Capacitor.getPlatform() !== 'ios')
    return { otherAudioPlaying: () => Promise.resolve(false), onChange: () => undefined };
  const plugin = registerPlugin<AudioSessionPlugin>('AudioSession');
  return {
    otherAudioPlaying: () =>
      plugin.otherAudioPlaying().then(
        (r) => r.playing,
        () => false,
      ),
    onChange: (cb) => {
      void plugin
        .addListener('otherAudio', (e) => {
          cb(e.playing);
        })
        .catch(() => undefined);
    },
  };
}

/** StoreKit 2 and GameKit through the local Swift plugins (Tech Spec §7.6); iOS only. */
function nativeStore(): Store {
  if (Capacitor.getPlatform() !== 'ios') return noStore;
  return createNativeStore(registerPlugin<NativeStorePlugin>('Store'));
}

function nativeGameCenter(): GameCenter {
  if (Capacitor.getPlatform() !== 'ios') return noGameCenter;
  return createNativeGameCenter(registerPlugin<NativeGameCenterPlugin>('GameCenter'));
}

export function createNativePlatform(formFactor: FormFactor): Platform {
  // Web Audio inside WKWebView, under the `.ambient` session AppDelegate sets (GDD §14).
  const audio = new WebAudioEngine(browserAudioContext, browserClock);
  void App.addListener('pause', () => void audio.suspend());
  void App.addListener('resume', () => void audio.resume());
  return {
    // No ad network yet: the "Watch an ad" buttons stay hidden (ADR 0009).
    ads: { available: () => false, showRewarded: () => Promise.resolve(false) },
    // Local Swift plugins StorePlugin.swift and GameCenterPlugin.swift (ADR 0010, ADR 0012);
    // Android and TV sell nothing and show no Game Center.
    store: nativeStore(),
    gameCenter: nativeGameCenter(),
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
    audioFocus: nativeAudioFocus(),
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
