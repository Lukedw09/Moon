import { mountNav } from '../nav';
import { PROGRAMS, pageHref } from '../programs';
import './style.css';

mountNav({ page: 'home', root: '../' });

const tiles = document.querySelector('#tiles') as HTMLElement;
for (const program of PROGRAMS) {
  const link = document.createElement('a');
  link.className = 'tile';
  link.href = pageHref('../', program.page);
  const kicker = document.createElement('p');
  kicker.className = 'kicker';
  kicker.textContent = program.kicker;
  const title = document.createElement('h2');
  title.textContent = program.title;
  const summary = document.createElement('p');
  summary.textContent = program.summary;
  link.append(kicker, title, summary);
  tiles.append(link);
}
