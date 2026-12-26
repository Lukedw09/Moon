import { VIEW_PRESETS, viewPresetInfo, type ViewPreset } from './view';

export function mountViewMenu(options: {
  button: HTMLButtonElement;
  value: HTMLElement;
  menu: HTMLElement;
  current: () => ViewPreset;
  onPick: (preset: ViewPreset) => void;
}): { sync: () => void } {
  for (const preset of VIEW_PRESETS) {
    const item = document.createElement('button');
    item.type = 'button';
    item.setAttribute('role', 'option');
    item.dataset.view = preset.id;
    item.textContent = preset.label;
    item.addEventListener('click', () => {
      options.onPick(preset.id);
      sync();
      close(true);
    });
    options.menu.append(item);
  }

  function sync(): void {
    const info = viewPresetInfo(options.current());
    options.value.textContent = info.pill;
    options.button.setAttribute('aria-label', `View: ${info.label}`);
    for (const item of options.menu.querySelectorAll<HTMLButtonElement>('[data-view]')) {
      item.setAttribute('aria-selected', String(item.dataset.view === info.id));
    }
  }

  function position(): void {
    const anchor = options.button.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(220, window.innerWidth - margin * 2);
    options.menu.style.width = `${width}px`;
    const height = options.menu.offsetHeight;
    let left = anchor.right - width;
    left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
    let top = anchor.top - height - 6;
    if (top < margin) top = anchor.bottom + 6;
    top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));
    options.menu.style.left = `${Math.round(left)}px`;
    options.menu.style.top = `${Math.round(top)}px`;
  }

  function open(): void {
    sync();
    options.menu.hidden = false;
    options.button.setAttribute('aria-expanded', 'true');
    position();
    const selected = options.menu.querySelector<HTMLButtonElement>('[aria-selected="true"]');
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
  window.addEventListener('resize', () => {
    if (!options.menu.hidden) position();
  });
  window.addEventListener(
    'scroll',
    () => {
      if (!options.menu.hidden) position();
    },
    true,
  );

  sync();
  return { sync };
}
