import Phaser from 'phaser';
import { makeButton, makeModal } from './widgets';
import { bodyText, CSS } from './theme';

/**
 * A small in-game popup with a real text box (an HTML <input> over the canvas, so phones bring up
 * their keyboard). Replaces window.prompt, which some browsers and WebViews don't support — there
 * it threw and ADD BY CODE did nothing (QA B17). Resolves the text, or null when cancelled.
 */
export function askText(
  scene: Phaser.Scene,
  opts: { title: string; hint: string; placeholder?: string; maxLength?: number; ok?: string },
): Promise<string | null> {
  return new Promise((resolve) => {
    let answer: string | null = null;
    const input = document.createElement('input');
    const m = makeModal(scene, 900, 470, opts.title, () => {
      input.remove();
      resolve(answer);
    }, 160);
    m.content.add(scene.add.text(0, m.headerY + 90, opts.hint, bodyText(26, CSS.secondary, 800)).setOrigin(0.5));

    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = opts.placeholder ?? '';
    if (opts.maxLength) input.maxLength = opts.maxLength;
    Object.assign(input.style, {
      position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: '10',
      width: 'min(56vw, 420px)', padding: '10px 14px', fontSize: '24px', fontWeight: '700', textAlign: 'center',
      letterSpacing: '2px', textTransform: 'uppercase', borderRadius: '12px', border: '3px solid #ffd933',
      background: '#0f2350', color: '#fff', outline: 'none',
    } satisfies Partial<CSSStyleDeclaration>);
    document.body.appendChild(input);
    setTimeout(() => input.focus(), 50);

    const submit = () => {
      answer = input.value.trim() || null;
      m.close();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') m.close();
      e.stopPropagation(); // typing must not reach the game's keyboard shortcuts
    });
    m.content.add(makeButton(scene, 0, 150, 320, 84, opts.ok ?? 'OK', submit, { skin: 'lime', size: 30 }));
    // Leaving the screen with the popup open (e.g. a challenge arriving) must not strand the input.
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => input.remove());
  });
}
