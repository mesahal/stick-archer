/** Android back button routing (docs/superpowers/specs/2026-11-28-android-packaging-design.md). Pure. */
export type BackAction = 'close' | 'pause' | 'home' | 'cancel' | 'minimize' | 'none';

/** What the Android back button does on a screen (spec: Back button). Pure. */
export function backAction(sceneKey: string | null, modalOpen: boolean): BackAction {
  if (modalOpen) return 'close';
  switch (sceneKey) {
    case null:
    case 'Boot':
      return 'none';
    case 'Game':
      return 'pause';
    case 'Matchmaking':
      return 'cancel';
    case 'Menu':
    case 'Kicked':
      return 'minimize';
    default:
      return 'home';
  }
}
