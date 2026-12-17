export type PageId = 'phase' | 'home' | 'soil';

export interface Program {
  id: 'phase' | 'soil';
  page: PageId;
  /** Short label in the menu. */
  menu: string;
  title: string;
  kicker: string;
  summary: string;
}

/**
 * One entry per Moon program. The home hub and the menu both read this list,
 * so a new program is a new object here plus its page.
 */
export const PROGRAMS: Program[] = [
  {
    id: 'phase',
    page: 'phase',
    menu: 'Phase',
    title: 'MoonWatch',
    kicker: 'Live phase',
    summary: 'The Moon right now: phase, libration, distance, and where to look.',
  },
  {
    id: 'soil',
    page: 'soil',
    menu: 'Soil Explorer',
    title: 'Lunar Soil Explorer',
    kicker: 'The ground',
    summary: 'Spin a Moon globe, zoom until the ground flattens, and click for the rock under that spot.',
  },
];

/** `root` is `./` on the phase page and `../` on pages that live in a folder. */
export function pageHref(root: string, page: PageId): string {
  if (page === 'phase') return root;
  return `${root}${page}/`;
}
