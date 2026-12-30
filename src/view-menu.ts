import {
  flipRollDeg,
  formatRollDeg,
  isViewPreset,
  resetViewAdjust,
  viewAdjustLabel,
  viewFromPreset,
  viewPill,
  wrapRollDeg,
  type ViewAdjust,
  type ViewPreset,
} from './view';

export function mountViewMenu(options: {
  button: HTMLButtonElement;
  menu: HTMLElement;
  current: () => ViewAdjust;
  onChange: (view: ViewAdjust) => void;
}): { sync: () => void } {
  function apply(next: ViewAdjust, closeMenu: boolean): void {
    options.onChange({
      preset: next.preset,
      rollDeg: wrapRollDeg(next.rollDeg),
      mirror: next.mirror,
    });
    sync();
    if (closeMenu) close(true);
  }

  function sync(): void {
    const view = options.current();
    const description = viewAdjustLabel(view);
    options.button.textContent = viewPill();
    options.button.setAttribute('aria-label', description);
    options.button.setAttribute('title', description);
    for (const item of options.menu.querySelectorAll<HTMLButtonElement>('[data-view]')) {
      item.setAttribute('aria-checked', String(item.dataset.view === view.preset));
    }
    const roll = wrapRollDeg(view.rollDeg);
    const slider = options.menu.querySelector<HTMLInputElement>('#view-roll');
    if (slider && slider.value !== String(roll)) slider.value = String(roll);
    slider?.setAttribute('aria-valuenow', String(roll));
    const readout = options.menu.querySelector<HTMLElement>('#view-roll-readout');
    if (readout) readout.textContent = formatRollDeg(roll);
    const reset = options.menu.querySelector<HTMLButtonElement>('#view-roll-reset');
    if (reset) reset.disabled = roll === 0 && !view.mirror;
    options.menu.querySelector<HTMLButtonElement>('#view-mirror')?.setAttribute('aria-pressed', String(view.mirror));
  }

  function open(): void {
    sync();
    options.menu.hidden = false;
    options.button.setAttribute('aria-expanded', 'true');
    const selected = options.menu.querySelector<HTMLButtonElement>('[aria-checked="true"]');
    (selected ?? options.menu.querySelector('button'))?.focus();
  }

  function close(restoreFocus: boolean): void {
    if (options.menu.hidden) return;
    options.menu.hidden = true;
    options.button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) options.button.focus();
  }

  options.button.addEventListener('click', () => {
    if (options.menu.hidden) open();
    else close(false);
  });
  options.menu.addEventListener('click', (event) => {
    const item = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-view]');
    if (!item?.dataset.view || !isViewPreset(item.dataset.view)) return;
    apply(viewFromPreset(item.dataset.view as ViewPreset), true);
  });
  options.menu.querySelector('#view-roll')?.addEventListener('input', (event) => {
    const slider = event.target as HTMLInputElement;
    apply({ ...options.current(), rollDeg: Number(slider.value) }, false);
  });
  options.menu.querySelector('#view-roll-reset')?.addEventListener('click', (event) => {
    event.stopPropagation();
    apply(resetViewAdjust(options.current()), false);
  });
  options.menu.querySelector('#view-roll-flip')?.addEventListener('click', (event) => {
    event.stopPropagation();
    apply({ ...options.current(), rollDeg: flipRollDeg(options.current().rollDeg) }, false);
  });
  options.menu.querySelector('#view-mirror')?.addEventListener('click', (event) => {
    event.stopPropagation();
    apply({ ...options.current(), mirror: !options.current().mirror }, false);
  });
  options.menu.addEventListener('keydown', (event) => {
    const items = [...options.menu.querySelectorAll<HTMLButtonElement>('[data-view]')];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[Math.min(items.length - 1, Math.max(0, index) + 1)]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[Math.max(0, (index < 0 ? 0 : index) - 1)]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (options.menu.hidden) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (options.menu.contains(target) || options.button.contains(target)) return;
    close(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !options.menu.hidden) close(true);
  });

  sync();
  return { sync };
}
