import early from './early.js';
import modern from './modern.js';
import future from './future.js';

const historyEntries = [...early, ...modern].sort((a, b) => a.year - b.year);
const entries = [...historyEntries, future];
const periods = [
  { id: 'all', label: 'Все даты', matches: () => true },
  { id: 'early', label: 'До 1000 года', matches: (entry) => entry.year < 1000 },
  { id: 'middle', label: '1000–1799', matches: (entry) => entry.year >= 1000 && entry.year < 1800 },
  { id: 'industrial', label: '1800–1999', matches: (entry) => entry.year >= 1800 && entry.year < 2000 },
  { id: 'modern', label: 'С 2000 года', matches: (entry) => entry.year >= 2000 && entry !== future },
  { id: 'future', label: 'Будущее', matches: (entry) => entry === future },
];

const list = document.getElementById('timeline-list');
const filter = document.getElementById('period-filter');
const announcement = document.getElementById('announcement');
let openRow = null;

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatYear(year) {
  return year < 0 ? `${Math.abs(year)} до н. э.` : String(year);
}

const currentYear = String(new Date().getFullYear());
document.getElementById('total-count').textContent = historyEntries.length;
const todayYear = document.getElementById('today-year');
if (todayYear) todayYear.textContent = currentYear;

const today = element('li', 'timeline-now');
today.append(
  element('span', 'entry-year', currentYear),
  element('span', 'timeline-now-label', 'Сегодня'),
);

function createRow(entry) {
  const row = element('li', 'timeline-entry');
  row.id = entry.id;
  const details = element('details', 'entry-details');
  const summary = element('summary', 'entry-summary');
  const title = element('span', 'entry-title', entry.title);
  const indicator = element('span', 'entry-toggle');
  indicator.setAttribute('aria-hidden', 'true');
  if (entry === future) {
    row.classList.add('timeline-future');
    title.append(' ', element('span', 'entry-status', 'Прогноз'));
  }
  summary.append(element('span', 'entry-year', formatYear(entry.year)), title, indicator);

  const content = element('div', 'entry-content');
  const source = element('a', 'entry-source', `Источник · ${entry.sourceLabel}`);
  source.href = entry.source;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  content.append(
    element('p', 'entry-meta', `${entry.date} · ${entry.place}`),
    element('p', 'entry-description', entry.description),
    source,
  );
  details.append(summary, content);
  row.append(details);

  const record = { entry, row, details };
  summary.addEventListener('click', (event) => {
    event.preventDefault();
    if (details.open) {
      openEntry(null);
      if (location.hash === `#${entry.id}`) history.replaceState(null, '', location.pathname + location.search);
    } else {
      openEntry(record);
      history.replaceState(null, '', `#${entry.id}`);
    }
  });
  return record;
}

const rows = new Map(entries.map((entry) => [entry.id, createRow(entry)]));

function openEntry(record) {
  if (openRow && openRow !== record) openRow.details.open = false;
  openRow = record;
  if (openRow) openRow.details.open = true;
}

function renderPeriod({ announce = false } = {}) {
  const period = periods.find(({ id }) => id === filter.value);
  const visible = entries.filter(period.matches);
  if (openRow && !visible.includes(openRow.entry)) {
    const activeId = openRow.entry.id;
    openEntry(null);
    if (location.hash === `#${activeId}`) history.replaceState(null, '', location.pathname + location.search);
  }
  const children = [];
  for (const entry of visible) {
    if (entry === future) children.push(today);
    children.push(rows.get(entry.id).row);
  }
  list.replaceChildren(...children);
  if (announce) announcement.textContent = `Событий в разделе «${period.label}» — ${visible.length}.`;
}

function openLinkedEntry() {
  const record = rows.get(location.hash.slice(1));
  if (!record) return;
  if (!list.contains(record.row)) {
    filter.value = 'all';
    renderPeriod();
  }
  openEntry(record);
  requestAnimationFrame(() => {
    if (openRow === record) record.row.scrollIntoView({ block: 'start' });
  });
}

filter.replaceChildren(...periods.map(({ id, label }) => {
  const option = element('option', '', label);
  option.value = id;
  return option;
}));
filter.value = 'all';
filter.addEventListener('change', () => renderPeriod({ announce: true }));
window.addEventListener('hashchange', openLinkedEntry);
renderPeriod();
openLinkedEntry();
