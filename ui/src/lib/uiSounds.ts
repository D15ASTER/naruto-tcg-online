// Delegated UI sounds: one capture-phase click listener classifies the clicked control, so menus, sheets,
// and dialogs get Tap / Confirm / Back / Toggle sounds without per-button wiring.
import { playTap, playUiBack, playUiConfirm, playUiToggle } from './sfx';
import { t } from '../i18n';

const CONTROL = 'button, a[href], summary, input[type="checkbox"], input[type="radio"], [role="button"], [role="switch"], [role="tab"], [role="menuitem"], [role="option"], [role="radio"]';
const BACK_CLASS = /(^|\s)(db-back|gal-back|adm-back|nh-close|sheet-x)(\s|$)/;
const CONFIRM_CLASS = /(^|\s)(primary|hm-start|hm-cta|ps-cta|cta)(\s|$)/;

function onClick(e: MouseEvent) {
  const target = e.target instanceof Element ? e.target : null;
  if (!target) return;
  // Audio Studio pads and mixer play their own cues.
  if (target.closest('.aud-root, [data-sfx="none"]')) return;
  // Tapping a modal backdrop dismisses it.
  if (target.matches('.scrim, .as-modal-back, [class*="backdrop"]')) { playUiBack(); return; }

  const el = target.closest<HTMLElement>(CONTROL);
  if (!el || el.matches(':disabled, [aria-disabled="true"]') || el.closest('[data-sfx="none"]')) return;
  // Cards keep their own duel / deck sounds.
  if (el.classList.contains('card')) return;

  const role = el.getAttribute('role');
  if (role === 'switch' || (el instanceof HTMLInputElement && el.type === 'checkbox')) {
    // Checkboxes flip before click fires; aria-checked still holds the old value.
    playUiToggle(el instanceof HTMLInputElement ? el.checked : el.getAttribute('aria-checked') !== 'true');
    return;
  }
  const pressed = el.getAttribute('aria-pressed');
  if (pressed !== null) { playUiToggle(pressed !== 'true'); return; }
  if (role === 'tab' || role === 'radio') {
    const on = el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-checked') === 'true';
    if (on) playTap(); else playUiToggle(true);
    return;
  }

  const label = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
  const cls = typeof el.className === 'string' ? el.className : '';
  if (BACK_CLASS.test(cls) || label === t('common.close') || label === t('common.back') || label === t('common.cancel')) { playUiBack(); return; }
  if ((el instanceof HTMLButtonElement && el.type === 'submit') || CONFIRM_CLASS.test(cls)) { playUiConfirm(); return; }
  playTap();
}

export function installUiSounds() {
  document.addEventListener('click', onClick, true);
}
