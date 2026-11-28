import { Browser } from '@capacitor/browser';
import { isNative } from './platform';

/** The game's public site on Firebase Hosting (repo `site/`): legal pages and support. */
export const SITE_URL = 'https://stick-archer-ea654.web.app';
export const LINKS = {
  privacy: `${SITE_URL}/privacy`,
  terms: `${SITE_URL}/terms`,
  support: SITE_URL,
  deleteAccount: `${SITE_URL}/delete-account`,
} as const;

/** Opens a web page outside the game: an in-app browser tab on Android, a new tab on the web. */
export function openExternal(url: string) {
  if (isNative()) void Browser.open({ url });
  else window.open(url, '_blank', 'noopener');
}
