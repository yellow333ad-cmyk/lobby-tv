#!/usr/bin/env node
// Месечният пост за шофьорите (всеки понеделник) на всяка система: Mac, Windows (PC-то на Камен), Linux.
// Пресни данни → posts/<дата>/post.png и post.pdf. Прави същото като make-post.sh + render-post.sh,
// но без Python: само Node 22+ (вграден WebSocket), git, gh и Google Chrome (по избор CHROME=<път>).
// Употреба: node scripts/make-post.mjs
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'yellow333ad-cmyk/lobby-tv';
const DATA = path.join(ROOT, 'site', 'data', 'leaderboard.json');
const W = 1080, H = 1350;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const die = (msg) => { console.error(msg); process.exit(1); };
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', ...opts });
const sofiaDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sofia' }).format(d);

function fresh(today) {
  try {
    const d = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    return 'monthPost' in d && sofiaDay(new Date(d.updatedAt)) >= today;
  } catch { return false; }
}

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const c = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  for (const v of ['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA']) {
    if (process.env[v]) c.push(path.join(process.env[v], 'Google', 'Chrome', 'Application', 'chrome.exe'));
  }
  c.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  return c.find((p) => fs.existsSync(p)) || die('Не намирам Google Chrome (задай CHROME=<път>)');
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff' };

function serveSite() {
  const base = path.join(ROOT, 'site');
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.normalize(path.join(base, rel.endsWith('/') ? rel + 'index.html' : rel));
    if (!file.startsWith(base) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve(srv)));
}

// Минимален клиент за Chrome DevTools Protocol (един раздел, команди с отговор).
async function openChrome(chrome, profile) {
  const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--no-default-browser-check', `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('Chrome не тръгна за 20 с')), 20000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(t); resolve(m[1]); }
    });
    proc.on('exit', (c) => reject(new Error(`Chrome спря (код ${c})`)));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('Няма връзка с Chrome')); });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) {
      const { resolve, reject } = waiting.get(m.id); waiting.delete(m.id);
      m.error ? reject(new Error(m.error.message)) : resolve(m.result);
    }
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const msg = { id: ++id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    waiting.set(msg.id, { resolve, reject });
    ws.send(JSON.stringify(msg));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  await page('Page.enable');
  await page('Emulation.setDeviceMetricsOverride', { width: W, height: 1600, deviceScaleFactor: 1, mobile: false });
  const close = async () => { try { await send('Browser.close'); } catch { /* вече е спрял */ } ws.close(); proc.kill(); };
  return { page, close };
}

const evaluate = async (page, expr) => (await page('Runtime.evaluate', { expression: expr, returnByValue: true })).result.value;

async function render(page, url, outDir) {
  await page('Page.navigate', { url });
  // Проверка, че страницата се рисува с правилните шрифтове (иначе спираме: по-добре без пост, отколкото грозен)
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    await sleep(250);
    ready = await evaluate(page, `!!document.querySelector('[data-ready="1"]')`);
  }
  if (!ready) die(`Постът не е готов (липсват данни или шрифтове, или текст излиза от рамката): ${url}`);
  await sleep(500);
  // Прозорецът е по-висок (1600) и снимаме само горните 1350: при точен размер Chrome понякога не дорисува дъното
  const { data } = await page('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 } });
  const png = Buffer.from(data, 'base64');
  fs.writeFileSync(path.join(outDir, 'post.png'), png);
  // PDF-ът е от същата снимка: при печат Chrome не рисува стъклото (backdrop-filter) правилно
  const html = `<!doctype html><style>@page{size:${W}px ${H}px;margin:0}html,body{margin:0}img{display:block;width:${W}px;height:${H}px}</style>`
    + `<img src="data:image/png;base64,${data}">`;
  await page('Page.navigate', { url: 'data:text/html;base64,' + Buffer.from(html).toString('base64') });
  for (let i = 0; i < 40; i++) {
    await sleep(100);
    if (await evaluate(page, `document.images.length===1 && document.images[0].complete`)) break;
  }
  const pdf = await page('Page.printToPDF', { printBackground: true, preferCSSPageSize: true,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  fs.writeFileSync(path.join(outDir, 'post.pdf'), Buffer.from(pdf.data, 'base64'));
}

async function main() {
  run('git', ['pull', '-q', '--rebase', '--autostash'], { stdio: 'inherit' });
  const today = sofiaDay(new Date());
  if (!fresh(today)) {
    console.error('Данните са стари, пускам робота…');
    run('gh', ['workflow', 'run', 'update.yml', '-R', REPO], { stdio: 'inherit' });
    await sleep(8000);
    const rid = run('gh', ['run', 'list', '-R', REPO, '-L', '1', '--event', 'workflow_dispatch',
      '--json', 'databaseId', '-q', '.[0].databaseId']).trim();
    run('gh', ['run', 'watch', rid, '-R', REPO, '--exit-status'], { stdio: ['ignore', 'ignore', 'inherit'] });
    await sleep(5000);
    run('git', ['pull', '-q', '--rebase', '--autostash'], { stdio: 'inherit' });
    if (!fresh(today)) die('Роботът не даде пресни данни');
  }

  const outDir = path.join(ROOT, 'posts', today);
  fs.mkdirSync(outDir, { recursive: true });
  const srv = await serveSite();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'post-chrome-'));
  const { page, close } = await openChrome(findChrome(), profile);
  try {
    await render(page, `http://127.0.0.1:${srv.address().port}/post.html`, outDir);
  } finally {
    await close();
    srv.close();
    await sleep(500);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }

  const m = JSON.parse(fs.readFileSync(DATA, 'utf8')).monthPost;
  console.log(`Месец: ${m.month} | период: ${m.from} – ${m.to} | ${m.final ? 'финал' : `остават ${m.daysLeft} дни`}`
    + ` | отзиви: ${m.total} | +за седмицата: ${m.weekGain} | шофьори: ${m.drivers}`);
  console.log('Топ 3: ' + m.top.slice(0, 3).map((p) => `${p.car} (${p.reviews})`).join(', '));
  console.log('PNG: ' + path.join(outDir, 'post.png'));
  console.log('PDF: ' + path.join(outDir, 'post.pdf'));
  process.exit(0);
}

main().catch((e) => die(e.message || String(e)));
