import { Capacitor } from '@capacitor/core';

/** Running inside the Android app (Capacitor), not a browser. */
export const isNative = () => Capacitor.isNativePlatform();

/**
 * Can two devices meet in a room? Photon (not built yet) or, in development, the SharedWorker hub
 * that links browser tabs. The Android WebView has neither, so friendly duels can't happen there yet.
 */
export const crossDeviceOnline = () => !!import.meta.env.VITE_PHOTON_APP_ID || typeof SharedWorker !== 'undefined';
