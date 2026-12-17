import './nav.css';
import { PROGRAMS, pageHref, type PageId } from './programs';

export function mountNav(opts: { page: PageId; root: string }): void {
  document.body.dataset.page = opts.page;

  const nav = document.createElement('nav');
  nav.className = 'mw-nav';
  nav.setAttribute('aria-label', 'MoonWatch');

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mw-nav-btn';
  button.textContent = 'Menu';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'mw-drawer');

  const drawer = document.createElement('div');
  drawer.id = 'mw-drawer';
  drawer.className = 'mw-drawer';
  drawer.hidden = true;

  const backdrop = document.createElement('button');
  backdrop.type = 'button';
  backdrop.className = 'mw-backdrop';
  backdrop.setAttribute('aria-label', 'Close menu');

  const panel = document.createElement('div');
  panel.className = 'mw-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', 'MoonWatch');

  const head = document.createElement('div');
  head.className = 'mw-panel-head';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mw-close';
  closeBtn.textContent = 'Close';
  head.append(closeBtn);

  const list = document.createElement('ul');
  list.className = 'mw-programs';
  for (const program of PROGRAMS) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = pageHref(opts.root, program.page);
    if (program.page === opts.page) link.setAttribute('aria-current', 'page');
    const name = document.createElement('span');
    name.className = 'mw-program-name';
    name.textContent = program.title;
    const summary = document.createElement('span');
    summary.className = 'mw-program-summary';
    summary.textContent = program.summary;
    link.append(name, summary);
    item.append(link);
    list.append(item);
  }

  panel.append(head, list);
  drawer.append(backdrop, panel);

  function setOpen(open: boolean): void {
    drawer.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('mw-drawer-open', open);
    if (open) closeBtn.focus();
  }

  button.addEventListener('click', () => setOpen(drawer.hidden));
  backdrop.addEventListener('click', () => setOpen(false));
  closeBtn.addEventListener('click', () => {
    setOpen(false);
    button.focus();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !drawer.hidden) {
      setOpen(false);
      button.focus();
    }
  });

  nav.append(button);
  document.body.append(nav, drawer);
}
