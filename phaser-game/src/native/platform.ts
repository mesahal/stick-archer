import { Capacitor } from '@capacitor/core';

/** Running inside the Android app (Capacitor), not a browser. */
export const isNative = () => Capacitor.isNativePlatform();

/**
 * Can two devices meet in a room? Photon (when its App ID is set) or, in development, the
 * SharedWorker hub that links browser tabs. Without either (e.g. the Android WebView in a build
 * with no Photon App ID) friendly duels are switched off.
 */
export const crossDeviceOnline = () => !!import.meta.env.VITE_PHOTON_APP_ID || typeof SharedWorker !== 'undefined';
