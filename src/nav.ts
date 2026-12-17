import './nav.css';
import { PROGRAMS, pageHref, type PageId } from './programs';

export function mountNav(opts: { page: PageId; root: string }): void {
  document.body.dataset.page = opts.page;
  const nav = document.createElement('nav');
  nav.className = 'mw-nav';
  nav.setAttribute('aria-label', 'Moon programs');

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mw-nav-btn';
  button.textContent = 'Menu';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'mw-nav-menu');

  const menu = document.createElement('div');
  menu.id = 'mw-nav-menu';
  menu.className = 'mw-nav-menu';
  menu.hidden = true;

  const items: { page: PageId; label: string }[] = [
    { page: 'home', label: 'Home' },
    ...PROGRAMS.map((program) => ({ page: program.page, label: program.menu })),
  ];
  for (const item of items) {
    const link = document.createElement('a');
    link.href = pageHref(opts.root, item.page);
    link.textContent = item.label;
    if (item.page === opts.page) link.setAttribute('aria-current', 'page');
    menu.append(link);
  }

  function close(): void {
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  }

  button.addEventListener('click', () => {
    const open = menu.hidden;
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!nav.contains(event.target as Node)) close();
  });

  nav.append(button, menu);
  document.body.append(nav);
}
