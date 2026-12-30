export interface SearchItem {
  name: string;
  type: string;
  lat: number;
  lon: number;
  diameterKm: number | null;
  landing: boolean;
}

const TYPE_OF_HEAD: Record<string, string> = {
  mare: 'mare',
  oceanus: 'ocean',
  sinus: 'bay',
  lacus: 'lake',
  palus: 'marsh',
  planitia: 'plain',
  mons: 'mountain',
  montes: 'mountain',
  rima: 'rille',
  rimae: 'rille',
  vallis: 'valley',
  rupes: 'scarp',
  dorsum: 'ridge',
  dorsa: 'ridge',
  catena: 'crater chain',
  promontorium: 'cape',
};

export function featureType(
  name: string,
  kind: 'crater' | 'region' | 'landing' | 'mountain' | 'rille' | 'albedo' | 'basin',
): string {
  if (kind === 'crater') return 'crater';
  if (kind === 'landing') return 'landing';
  if (kind === 'mountain') return 'mountain';
  if (kind === 'rille') return 'rille';
  if (kind === 'albedo') return 'albedo';
  if (kind === 'basin') return 'basin';
  const head = name.split(/\s+/)[0]?.toLowerCase() ?? '';
  return TYPE_OF_HEAD[head] ?? 'region';
}

export function foldName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function levenshtein(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const next = row[j];
      row[j] = a[i - 1] === b[j - 1] ? prev : Math.min(prev, row[j], row[j - 1]) + 1;
      prev = next;
    }
  }
  return row[b.length];
}

/** Lower scores are better. Null means the name does not match. */
export function matchScore(name: string, query: string): number | null {
  const n = foldName(name);
  const q = foldName(query).trim();
  if (!q) return null;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  const words = n.split(/\s+/);
  if (words.some((word) => word.startsWith(q))) return 2;
  if (n.includes(q)) return 3;
  if (q.length >= 4) {
    const first = words[0] ?? n;
    if (levenshtein(q, first) <= 1 || levenshtein(q, n) <= 1) return 4;
  }
  return null;
}

export function searchFeatures(items: SearchItem[], query: string, limit = 8): SearchItem[] {
  const ranked: { item: SearchItem; score: number }[] = [];
  for (const item of items) {
    const score = matchScore(item.name, query);
    if (score === null) continue;
    ranked.push({ item, score });
  }
  ranked.sort((a, b) => a.score - b.score || a.item.name.length - b.item.name.length || a.item.name.localeCompare(b.item.name));
  return ranked.slice(0, limit).map((row) => row.item);
}

/** Altitude that frames the feature. Landings and tiny craters stay close, but not under the minimum. */
export function altitudeForDiameterKm(diameterKm: number | null): number {
  if (diameterKm == null || diameterKm <= 0) return 90;
  const span = diameterKm / 0.55;
  const alt = span / (2 * Math.tan((45 * Math.PI) / 180 / 2));
  return Math.min(1600, Math.max(40, alt));
}

export function mountSearch(opts: { getItems: () => SearchItem[]; onPick: (item: SearchItem) => void }): void {
  const form = document.querySelector('#search');
  const input = document.querySelector('#search-input') as HTMLInputElement | null;
  const list = document.querySelector('#search-list') as HTMLElement | null;
  if (!form || !input || !list) return;

  let shown: SearchItem[] = [];
  let active = 0;

  function closeList(): void {
    list!.hidden = true;
    input!.setAttribute('aria-expanded', 'false');
    input!.removeAttribute('aria-activedescendant');
    shown = [];
  }

  function render(): void {
    const query = input!.value;
    shown = searchFeatures(opts.getItems(), query);
    list!.replaceChildren();
    if (!query.trim() || shown.length === 0) {
      closeList();
      if (query.trim() && shown.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'search-empty';
        empty.textContent = 'No matching name';
        list!.append(empty);
        list!.hidden = false;
      }
      return;
    }
    active = Math.max(0, Math.min(active, shown.length - 1));
    shown.forEach((item, index) => {
      const option = document.createElement('li');
      option.id = `search-opt-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(index === active));
      const name = document.createElement('span');
      name.textContent = item.name;
      const type = document.createElement('span');
      type.className = 'search-type';
      type.textContent = item.type;
      option.append(name, type);
      option.addEventListener('mousedown', (event) => {
        event.preventDefault();
        choose(index);
      });
      list!.append(option);
    });
    list!.hidden = false;
    input!.setAttribute('aria-expanded', 'true');
    input!.setAttribute('aria-activedescendant', `search-opt-${active}`);
  }

  function choose(index: number): void {
    const item = shown[index];
    if (!item) return;
    input!.value = item.name;
    closeList();
    opts.onPick(item);
  }

  input.addEventListener('input', () => {
    active = 0;
    render();
  });
  input.addEventListener('focus', () => {
    if (input.value.trim()) render();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (shown.length === 0) render();
    choose(active);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (list.hidden) {
        active = 0;
        render();
        return;
      }
      if (shown.length === 0) return;
      active = event.key === 'ArrowDown' ? (active + 1) % shown.length : (active - 1 + shown.length) % shown.length;
      render();
      return;
    }
    if (event.key === 'Escape') {
      closeList();
      event.stopPropagation();
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (event.target instanceof Node && form.contains(event.target)) return;
    closeList();
  });
}
