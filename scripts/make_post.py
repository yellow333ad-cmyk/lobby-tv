#!/usr/bin/env python3
"""Месечният пост за шофьорите (всеки понеделник) на всяка система: Mac, Windows, Linux.
Пресни данни → posts/<дата>/post.png и post.pdf. Прави същото като make-post.sh + render-post.sh.
Употреба: python scripts/make_post.py   (Chrome по избор: променлива CHROME=<път>)
Нужни: git, gh (вписан), Google Chrome, Python 3.9+ с Pillow.
"""
import functools
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = "yellow333ad-cmyk/lobby-tv"
PORT = 8765
DATA = ROOT / "site" / "data" / "leaderboard.json"


def sofia_now():
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo("Europe/Sofia"))
    except Exception:  # Windows без пакета tzdata: компютърът е в софийско време
        return datetime.now().astimezone()


def to_sofia(dt):
    try:
        from zoneinfo import ZoneInfo
        return dt.astimezone(ZoneInfo("Europe/Sofia"))
    except Exception:
        return dt.astimezone()


def run(*cmd, **kw):
    return subprocess.run(cmd, cwd=ROOT, check=True, **kw)


def git_pull():
    run("git", "pull", "-q", "--rebase", "--autostash")


def fresh(today):
    try:
        d = json.loads(DATA.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    u = to_sofia(datetime.fromisoformat(d["updatedAt"].replace("Z", "+00:00")))
    return "monthPost" in d and u.strftime("%Y-%m-%d") >= today


def find_chrome():
    if os.environ.get("CHROME"):
        return os.environ["CHROME"]
    cands = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
    for var in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
        base = os.environ.get(var)
        if base:
            cands.append(os.path.join(base, "Google", "Chrome", "Application", "chrome.exe"))
    for c in cands:
        if os.path.isfile(c):
            return c
    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"):
        p = shutil.which(name)
        if p:
            return p
    sys.exit("Не намирам Google Chrome (задай CHROME=<път>)")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve_site():
    handler = functools.partial(QuietHandler, directory=str(ROOT / "site"))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def render(chrome, out, profile):
    """Снимка на поста 1080×1350; PDF-ът е от същата снимка (при печат Chrome не рисува стъклото)."""
    from PIL import Image
    url = f"http://localhost:{PORT}/post.html?"
    base = [chrome, "--headless=new", "--disable-gpu", f"--user-data-dir={profile}",
            "--no-first-run", "--virtual-time-budget=8000"]
    dom = subprocess.run(base + ["--dump-dom", url], capture_output=True, text=True,
                         encoding="utf-8", errors="replace").stdout
    if 'data-ready="1"' not in dom:
        sys.exit(f"Постът не е готов (липсват данни или шрифтове, или текст излиза от рамката): {url}")
    shot = Path(profile) / "shot.png"
    # По-висок прозорец и рязане до 1350: при точен размер Chrome понякога не дорисува последните ~40px
    subprocess.run(base + ["--hide-scrollbars", "--window-size=1080,1600", f"--screenshot={shot}", url],
                   capture_output=True)
    if not shot.is_file():
        sys.exit(f"Chrome не направи снимка за {out}")
    im = Image.open(shot).crop((0, 0, 1080, 1350))
    if out.suffix == ".pdf":
        im.convert("RGB").save(out, resolution=72.0, quality=95)
    else:
        im.save(out)
    shot.unlink()


def main():
    try:
        import PIL  # noqa: F401
    except ImportError:
        sys.exit("Липсва Pillow: python -m pip install pillow")
    git_pull()
    today = sofia_now().strftime("%Y-%m-%d")
    if not fresh(today):
        print("Данните са стари, пускам робота…", file=sys.stderr)
        run("gh", "workflow", "run", "update.yml", "-R", REPO)
        time.sleep(8)
        rid = subprocess.run(["gh", "run", "list", "-R", REPO, "-L", "1", "--event", "workflow_dispatch",
                              "--json", "databaseId", "-q", ".[0].databaseId"],
                             cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()
        run("gh", "run", "watch", rid, "-R", REPO, "--exit-status", stdout=subprocess.DEVNULL)
        time.sleep(5)
        git_pull()
        if not fresh(today):
            sys.exit("Роботът не даде пресни данни")

    out = ROOT / "posts" / today
    out.mkdir(parents=True, exist_ok=True)
    chrome = find_chrome()
    srv = serve_site()
    try:
        with tempfile.TemporaryDirectory(prefix="post-chrome-") as profile:
            time.sleep(1)
            render(chrome, out / "post.png", profile)
            render(chrome, out / "post.pdf", profile)
    finally:
        srv.shutdown()

    m = json.loads(DATA.read_text(encoding="utf-8"))["monthPost"]
    tail = "| финал" if m["final"] else "| остават %d дни" % m["daysLeft"]
    print("Месец:", m["month"], "| период:", m["from"], "–", m["to"], tail,
          "| отзиви:", m["total"], "| +за седмицата:", m["weekGain"], "| шофьори:", m["drivers"])
    print("Топ 3:", ", ".join("%s (%d)" % (p["car"], p["reviews"]) for p in m["top"][:3]))
    print("PNG:", out / "post.png")
    print("PDF:", out / "post.pdf")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    main()
