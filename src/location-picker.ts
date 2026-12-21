import {
  PRESET_PLACES,
  parseDegrees,
  geocodeChoiceLabel,
  placeFromCoordinates,
  placeFromGeocode,
  searchCities,
  type GeocodeHit,
} from './place';
import type { Place } from './ephemeris';

export function mountLocationPicker(options: {
  picker: HTMLElement;
  toggle: HTMLButtonElement;
  current: () => Place;
  onPlace: (place: Place) => void;
}): void {
  const search = options.picker.querySelector('#loc-search') as HTMLInputElement;
  const results = options.picker.querySelector('#loc-results') as HTMLElement;
  const status = options.picker.querySelector('#loc-search-status') as HTMLElement;
  const presets = options.picker.querySelector('#loc-presets') as HTMLElement;
  const latInput = options.picker.querySelector('#loc-lat') as HTMLInputElement;
  const lonInput = options.picker.querySelector('#loc-lon') as HTMLInputElement;
  const manual = options.picker.querySelector('#loc-manual') as HTMLFormElement;
  const manualError = options.picker.querySelector('#loc-manual-error') as HTMLElement;
  const closeBtn = options.picker.querySelector('#loc-close') as HTMLButtonElement;

  let active = -1;
  let generation = 0;
  let timer = 0;
  let controller: AbortController | null = null;

  for (const preset of PRESET_PLACES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = preset.label;
    button.addEventListener('click', () => choose(preset));
    presets.append(button);
  }

  function choose(place: Place): void {
    options.onPlace(place);
    close(true);
  }

  function markCurrent(): void {
    const here = options.current();
    for (const button of presets.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.textContent === here.label));
    }
  }

  function position(): void {
    const anchor = options.toggle.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(280, window.innerWidth - margin * 2);
    options.picker.style.width = `${width}px`;
    const height = options.picker.offsetHeight;
    let left = anchor.left;
    if (left + width > window.innerWidth - margin) left = anchor.right - width;
    left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
    let top = anchor.bottom + 6;
    if (top + height > window.innerHeight - margin) top = anchor.top - height - 6;
    top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));
    options.picker.style.left = `${Math.round(left)}px`;
    options.picker.style.top = `${Math.round(top)}px`;
  }

  function paintActive(): void {
    const buttons = [...results.querySelectorAll('button')];
    buttons.forEach((button, index) => {
      button.setAttribute('aria-selected', String(index === active));
    });
    if (active >= 0 && buttons[active]) search.setAttribute('aria-activedescendant', buttons[active].id);
    else search.removeAttribute('aria-activedescendant');
  }

  function showHits(next: GeocodeHit[]): void {
    active = next.length ? 0 : -1;
    results.replaceChildren();
    next.forEach((hit, index) => {
      const item = document.createElement('li');
      item.setAttribute('role', 'presentation');
      const button = document.createElement('button');
      button.type = 'button';
      button.id = `loc-hit-${index}`;
      button.setAttribute('role', 'option');
      const label = geocodeChoiceLabel(hit, next);
      button.textContent = label;
      button.title = label;
      button.addEventListener('click', () => choose(placeFromGeocode(hit, next)));
      button.addEventListener('pointerenter', () => {
        active = index;
        paintActive();
      });
      item.append(button);
      results.append(item);
    });
    results.hidden = next.length === 0;
    search.setAttribute('aria-expanded', String(next.length > 0));
    paintActive();
  }

  async function runSearch(query: string): Promise<void> {
    const token = ++generation;
    controller?.abort();
    controller = new AbortController();
    const name = query.trim();
    if (name.length < 2) {
      showHits([]);
      status.textContent = '';
      if (!options.picker.hidden) position();
      return;
    }
    status.textContent = 'Searching…';
    if (!options.picker.hidden) position();
    try {
      const found = await searchCities(name, fetch, controller.signal);
      if (token !== generation) return;
      showHits(found);
      status.textContent = found.length ? '' : 'No matches. Enter latitude and longitude.';
    } catch (err) {
      if (token !== generation) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      showHits([]);
      status.textContent = 'Search is unavailable. Enter latitude and longitude.';
    }
    if (!options.picker.hidden) position();
  }

  function open(): void {
    const here = options.current();
    latInput.value = here.latitude.toFixed(4);
    lonInput.value = here.longitude.toFixed(4);
    manualError.textContent = '';
    markCurrent();
    options.picker.hidden = false;
    options.toggle.setAttribute('aria-expanded', 'true');
    position();
    search.focus();
  }

  function close(restoreFocus: boolean): void {
    if (options.picker.hidden) return;
    options.picker.hidden = true;
    options.toggle.setAttribute('aria-expanded', 'false');
    window.clearTimeout(timer);
    controller?.abort();
    if (restoreFocus) options.toggle.focus();
  }

  options.toggle.addEventListener('click', () => {
    if (options.picker.hidden) open();
    else close(false);
  });
  closeBtn.addEventListener('click', () => close(true));

  search.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      void runSearch(search.value);
    }, 220);
  });
  search.addEventListener('keydown', (event) => {
    const buttons = [...results.querySelectorAll('button')];
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!buttons.length) return;
      active = Math.min(buttons.length - 1, active + 1);
      paintActive();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!buttons.length) return;
      active = Math.max(0, active - 1);
      paintActive();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!results.hidden && active >= 0 && buttons[active]) {
        buttons[active].click();
        return;
      }
      window.clearTimeout(timer);
      void runSearch(search.value);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    }
  });

  manual.addEventListener('submit', (event) => {
    event.preventDefault();
    const latitude = parseDegrees(latInput.value, 90);
    const longitude = parseDegrees(lonInput.value, 180);
    const place = latitude == null || longitude == null ? null : placeFromCoordinates(latitude, longitude);
    if (!place) {
      manualError.textContent = 'Enter a latitude from −90 to 90 and a longitude from −180 to 180.';
      return;
    }
    manualError.textContent = '';
    choose(place);
  });

  document.addEventListener('pointerdown', (event) => {
    if (options.picker.hidden) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (options.picker.contains(target) || options.toggle.contains(target)) return;
    close(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !options.picker.hidden) close(true);
  });
  window.addEventListener('resize', () => {
    if (!options.picker.hidden) position();
  });
  window.addEventListener('scroll', () => {
    if (!options.picker.hidden) position();
  }, true);
}
