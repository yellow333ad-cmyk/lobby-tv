#!/usr/bin/env node
// Таблица с наградите за месеца (топ 10 Rate and Win) → CSV (отваря се в Excel) за този, който пуска наградите.
// Работи на Mac и Windows, само с Node (без Python и без пакети).
//   node scripts/make-prize-table.mjs          # приключилия месец (ключ lastMonth)
//   node scripts/make-prize-table.mjs --live   # текущия месец досега (само за преглед)
// Пише posts/nagradi-<YYYY-MM>.csv и отпечатва Markdown таблица. Награди: до 11.2026 топ 3, от 12.2026 топ 10.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Награди по място (пълният текст). До ноември 2026: само топ 3; от декември 2026: топ 10.
const PRIZES_OLD = ['Супер поръчка + 10 пъти първи в зоната', 'Супер поръчка + 5 пъти първи в зоната', 'Супер поръчка'];
const PRIZES_DEC26 = ['Супер поръчка + 15 пъти първи в зоната', 'Супер поръчка + 10 пъти първи в зоната', 'Супер поръчка + 5 пъти първи в зоната',
  'Супер поръчка', 'Супер поръчка', '5 пъти първи в зоната', '5 пъти първи в зоната', '5 пъти първи в зоната', '5 пъти първи в зоната', '5 пъти първи в зоната'];
const MONTHS = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'site/data/leaderboard.json'), 'utf8'));
const live = process.argv.includes('--live');
const m = data[live ? 'monthLive' : 'lastMonth'];
const [year, mon] = m.month.split('-').map(Number);
const PRIZES = m.month >= '2026-12' ? PRIZES_DEC26 : PRIZES_OLD;
const title = `Rate and Win — награди за ${MONTHS[mon - 1]} ${year}` + (live ? ' (ПРЕДВАРИТЕЛНО, месецът не е приключил)' : '');
const updated = new Date(data.updatedAt).toLocaleString('bg-BG', { timeZone: 'Europe/Sofia', dateStyle: 'short', timeStyle: 'short' });

const rows = m.top.slice(0, 10).map((p, i) => ({ place: i + 1, car: p.car, reviews: p.reviews, prize: PRIZES[i] || '—' }));
// Равен брой отзиви, но различна награда (напр. 3-то и 4-то място) — трябва решение от човек.
const ties = rows.slice(1).filter((r, i) => r.reviews === rows[i].reviews && r.prize !== rows[i].prize).map((r, i) => `${rows[r.place - 2].car} (${r.place - 1}.) и ${r.car} (${r.place}.)`);
if (PRIZES.length >= 10 && rows.length === 10) ties.push(`провери и 11-то място: ако има ${rows[9].reviews} ${rows[9].reviews === 1 ? 'отзив' : 'отзива'} като ${rows[9].car}, и то е наравно за наградата`);
const csvRows = [
  [title], [`Данни от Ratestar (отзиви в Google), към ${updated}. Общо отзиви за месеца: ${m.total}.`], [],
  ['Място', 'Кола №', 'Отзиви', 'Награда'],
  ...rows.map(r => [r.place, r.car, r.reviews, r.prize]),
  ...ties.map(t => [`Внимание: равен брой отзиви, различна награда — ${t}. Решете кой какво получава.`]),
];
const esc = v => (/[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const out = join(root, 'posts', `nagradi-${m.month}${live ? '-predvaritelno' : ''}.csv`);
mkdirSync(dirname(out), { recursive: true });
// BOM + „;“ — така българският Excel отваря кирилицата и колоните правилно.
writeFileSync(out, '﻿' + csvRows.map(r => r.map(esc).join(';')).join('\r\n') + '\r\n');

console.log(title);
console.log('| Място | Кола № | Отзиви | Награда |\n|---|---|---|---|');
for (const r of rows) console.log(`| ${r.place} | ${r.car} | ${r.reviews} | ${r.prize} |`);
for (const t of ties) console.log('ВНИМАНИЕ равенство:', t);
console.log('CSV:', out);
