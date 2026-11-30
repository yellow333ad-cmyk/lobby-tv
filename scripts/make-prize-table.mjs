#!/usr/bin/env node
// Таблица с наградите за месеца (топ 10 Rate and Win) → CSV (отваря се в Excel) за този, който пуска наградите.
// Работи на Mac и Windows, само с Node (без Python и без пакети).
//   node scripts/make-prize-table.mjs          # приключилия месец (ключ lastMonth)
//   node scripts/make-prize-table.mjs --live   # текущия месец досега (само за преглед)
// Пише posts/nagradi-<YYYY-MM>.csv и отпечатва Markdown таблица. Награди: само топ 3 (потвърдено 30.11.2026).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PRIZES = {
  1: 'Супер поръчка + 10 пъти първи в зоната',
  2: 'Супер поръчка + 5 пъти първи в зоната',
  3: 'Супер поръчка',
};
const MONTHS = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'site/data/leaderboard.json'), 'utf8'));
const live = process.argv.includes('--live');
const m = data[live ? 'monthLive' : 'lastMonth'];
const [year, mon] = m.month.split('-').map(Number);
const title = `Rate and Win — награди за ${MONTHS[mon - 1]} ${year}` + (live ? ' (ПРЕДВАРИТЕЛНО, месецът не е приключил)' : '');
const updated = new Date(data.updatedAt).toLocaleString('bg-BG', { timeZone: 'Europe/Sofia', dateStyle: 'short', timeStyle: 'short' });

const rows = m.top.slice(0, 10).map((p, i) => ({ place: i + 1, car: p.car, reviews: p.reviews, prize: PRIZES[i + 1] || '—' }));
const last = Math.max(...Object.keys(PRIZES).map(Number));
const ties = rows.length >= last ? rows.filter(r => r.place > last && r.reviews === rows[last - 1].reviews) : [];

const csvRows = [
  [title], [`Данни от Ratestar (отзиви в Google), към ${updated}. Общо отзиви за месеца: ${m.total}.`], [],
  ['Място', 'Кола №', 'Отзиви', 'Награда'],
  ...rows.map(r => [r.place, r.car, r.reviews, r.prize]),
  ...(ties.length ? [[], [`Внимание: равен брой отзиви с ${last}-то място — ${ties.map(t => t.car).join(', ')}. Решете кой печели.`]] : []),
];
const esc = v => (/[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const out = join(root, 'posts', `nagradi-${m.month}${live ? '-predvaritelno' : ''}.csv`);
mkdirSync(dirname(out), { recursive: true });
// BOM + „;“ — така българският Excel отваря кирилицата и колоните правилно.
writeFileSync(out, '﻿' + csvRows.map(r => r.map(esc).join(';')).join('\r\n') + '\r\n');

console.log(title);
console.log('| Място | Кола № | Отзиви | Награда |\n|---|---|---|---|');
for (const r of rows) console.log(`| ${r.place} | ${r.car} | ${r.reviews} | ${r.prize} |`);
if (ties.length) console.log('ВНИМАНИЕ равенство с 3-то място:', ties.map(t => t.car).join(', '));
console.log('CSV:', out);
