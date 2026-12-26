#!/usr/bin/env python3
"""Rendite-Grundlagen, Vergleichsindex, Erträge, Nettovermögen und automatische Sicherungen über die Schnittstelle,
dazu die Fälligkeit automatischer Sicherungen direkt im Modul. Nur Standardbibliothek, ohne Internet: Kurse werden
erfunden und direkt in die Datenbank geschrieben.

  python3 tests/networth_backup.py
"""
import gzip
import http.cookiejar
import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get("NW_PORT", "18094"))
BASE = f"http://127.0.0.1:{PORT}"

for _s in (sys.stdout, sys.stderr):   # Windows-Konsole in GitHub Actions: cp1252 -> UTF-8
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def call(path, body=None, expect=200, raw=False):
    req = urllib.request.Request(BASE + path, method="POST" if body is not None else "GET",
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", "Origin": BASE})
    try:
        with opener.open(req, timeout=30) as r:
            code, data, headers = r.status, r.read(), r.headers
    except urllib.error.HTTPError as e:
        code, data, headers = e.code, e.read(), e.headers
    assert code == expect, f"{path}: HTTP {code} statt {expect}: {data[:300]!r}"
    if raw:
        return data, headers
    return json.loads(data.decode() or "null")


def fake_prices(db, ticker, ccy, start, base=100.0, growth=0.0003):
    """Erfundene Tageskurse ab «start» bis heute, als wären sie eben geladen worden (keine Abfrage im Test)."""
    con = sqlite3.connect(db)
    d, rows, k = start, [], 0
    while d <= date.today():
        rows.append((ticker, d.isoformat(), base * (1 + growth) ** k))
        d += timedelta(days=1)
        k += 1
    con.executemany("INSERT OR REPLACE INTO prices(ticker, date, close) VALUES (?,?,?)", rows)
    con.execute("INSERT OR REPLACE INTO price_meta(ticker, currency, fetched_at, error) VALUES (?,?,?,NULL)",
                (ticker, ccy, time.time()))
    con.commit()
    con.close()


def unit_due(data):
    """backups.due()/auto_backup() im selben Prozess: täglich, wöchentlich, aus, keine Sicherung ohne Daten."""
    os.environ["FD_DATA_DIR"] = data
    sys.path.insert(0, str(ROOT / "app"))
    import backups
    import store
    store.init_db()
    store.use_user(0)
    for f in backups.backup_dir().glob("*.json.gz"):
        f.unlink()
    store.set_setting("backup_auto", "daily")
    with store.db_tx() as con:
        con.execute("DELETE FROM transactions")
        con.execute("DELETE FROM networth_items")
    assert backups.auto_backup() is None, "ohne Daten keine Sicherung"
    with store.db_tx() as con:
        con.execute("INSERT INTO networth_items(name, category) VALUES ('PK', 'pension')")
    name = backups.auto_backup()
    assert name and name.endswith("_auto.json.gz"), name
    assert backups.auto_backup() is None, "am selben Tag nur eine automatische Sicherung"
    tomorrow = date.today() + timedelta(days=1)
    assert backups.due(tomorrow), "täglich: morgen wieder fällig"
    store.set_setting("backup_auto", "weekly")
    assert not backups.due(tomorrow) and backups.due(date.today() + timedelta(days=7)), "wöchentlich"
    store.set_setting("backup_auto", "off")
    assert not backups.due(date.today() + timedelta(days=30)), "aus"
    # Aufräumen: nur die neuesten «keep» automatischen Sicherungen bleiben, manuelle zählen separat
    store.set_setting("backup_keep", "2")
    d = backups.backup_dir()
    for i in range(4):
        (d / f"finanz-dashboard-sicherung_2020-01-0{i + 1}_120000_auto.json.gz").write_bytes(gzip.compress(b"{}"))
    (d / "finanz-dashboard-sicherung_2019-01-01_120000_manuell.json.gz").write_bytes(gzip.compress(b"{}"))
    backups.prune()
    names = sorted(b["name"] for b in backups.list_backups())
    assert names == ["finanz-dashboard-sicherung_2019-01-01_120000_manuell.json.gz",
                     "finanz-dashboard-sicherung_2020-01-04_120000_auto.json.gz", name], names
    print("  Fälligkeit und Aufräumen der automatischen Sicherungen: OK")


def main():
    data = tempfile.mkdtemp(prefix="fd-nw-")
    env = {k: v for k, v in os.environ.items() if k not in ("FD_LOCAL", "FD_DOCKER", "FD_REPO_DIR")}
    env.update(FD_DATA_DIR=data, FD_PORT=str(PORT), FD_HOST="127.0.0.1")
    proc = subprocess.Popen([sys.executable, "server.py"], cwd=str(ROOT / "app"), env=env)
    try:
        for _ in range(60):
            try:
                call("/api/health")
                break
            except (OSError, AssertionError):
                time.sleep(0.5)
        else:
            raise SystemExit("FEHLER: Server startet nicht")
        code = Path(data, "setup-code.txt").read_text(encoding="ascii").strip()
        call("/api/setup", {"username": "test", "password": "testtest123", "setup_code": code})
        db = Path(data, "finance.db")

        # --- Normales Portfolio: Relai-Käufe (BTC) mit erfundenen Kursen
        r = call("/api/import/commit", {"text": (ROOT / "beispiel-csv" / "relai_beispiel.csv").read_text(encoding="utf-8-sig")})
        assert r["imported"] > 0, r
        txs = call("/api/transactions")
        first = min(t["date"] for t in txs)
        fake_prices(db, "BTC-CHF", "CHF", date.fromisoformat(first) - timedelta(days=7), 40000)
        s = call("/api/summary")
        h = s["history"]
        assert h and all(len(p) == 4 for p in h), h[:2]
        buys = {}
        for t in txs:
            if t["type"] == "buy":
                buys[t["date"]] = buys.get(t["date"], 0) + abs(t["total"])
        for p in h:
            assert abs(p[3] - round(buys.get(p[0], 0), 2)) < 0.02, (p, buys.get(p[0]))
        assert s["benchmark"] is None and s["income"] == [], (s["benchmark"], s["income"])

        # --- Vergleichsindex: Ticker prüfen, Kurse in USD mit Wechselkurs in CHF umrechnen
        call("/api/settings", {"benchmark": "a b"}, expect=400)
        call("/api/settings", {"benchmark": "x" * 30}, expect=400)
        assert call("/api/settings", {"benchmark": "VT"})["benchmark"] == "VT"
        assert call("/api/settings")["benchmark"] == "VT"
        start = date.fromisoformat(first) - timedelta(days=7)
        fake_prices(db, "VT", "USD", start, 100)
        assert call("/api/settings")["benchmark_state"] == "ok"
        fake_prices(db, "USDCHF=X", "CHF", start, 0.9, 0.0)
        s = call("/api/summary")
        b = s["benchmark"]
        assert b["ticker"] == "VT" and b["currency"] == "USD" and b["start"] == h[0][0], b
        assert len(b["values"]) == len(s["history"]), (len(b["values"]), len(s["history"]))
        con = sqlite3.connect(db)
        px = con.execute("SELECT close FROM prices WHERE ticker='VT' AND date=?", (h[0][0],)).fetchone()[0]
        con.close()
        assert abs(b["values"][0] - px * 0.9) < 1e-6, (b["values"][0], px)
        assert "VT" not in s["price_errors"]
        # Titel allein speichern lässt den Index stehen, leer schaltet ihn aus
        call("/api/settings", {"title": "Test"})
        assert call("/api/settings")["benchmark"] == "VT"

        # --- Sparkonto: Zinsen als Erträge pro Monat, Einzahlungen als Geldfluss
        pid = call("/api/portfolios", {"name": "Sparen", "kind": "savings"})["id"]
        call("/api/import/commit", {"text": (ROOT / "beispiel-csv" / "sparkonto_willbe.csv").read_text(encoding="utf-8-sig"),
                                    "portfolio": pid, "account": "Sparkonto"})
        s2 = call(f"/api/summary?p={pid}")
        assert s2["income"] and all(re.fullmatch(r"\d{4}-\d{2}", m[0]) and m[1] == 0 for m in s2["income"]), s2["income"]
        assert sum(m[2] for m in s2["income"]) > 0, s2["income"]
        deps = sum(p[3] for p in s2["history"])
        assert abs(deps - s2["kpis"]["flows"]["net"]) < 0.05, (deps, s2["kpis"]["flows"])

        # --- Gesamtübersicht: Geldflüsse je Portfolio, Index und Nettovermögen
        o = call("/api/overview")
        assert all(len(p["hist_flow"]) == len(p["hist_value"]) for p in o["portfolios"]), "hist_flow"
        assert o["benchmark"]["ticker"] == "VT" and len(o["benchmark"]["values"]) == len(o["portfolios"][0]["hist_value"])
        assert o["networth"] == {"items": [], "assets": 0, "debts": 0, "categories": o["networth"]["categories"]}, o["networth"]

        # --- Nettovermögen: Posten, Stände, Prüfungen
        today = date.today().isoformat()
        call("/api/networth", {"name": "PK", "category": "pension", "value": 50000, "date": "2026-01-01"})
        call("/api/networth", {"name": "", "category": "pension", "value": 1, "date": today}, expect=400)
        call("/api/networth", {"name": "X", "category": "auto", "value": 1, "date": today}, expect=400)
        call("/api/networth", {"name": "X", "category": "loan", "value": -5, "date": today}, expect=400)
        call("/api/networth", {"name": "X", "category": "loan", "value": 5, "date": "2026-13-01"}, expect=400)
        call("/api/networth", {"name": "X", "category": "loan", "value": True, "date": today}, expect=400)
        r = call("/api/networth", {"name": "Hypothek", "category": "mortgage", "value": 300000, "date": today})
        hyp = r["id"]
        nw = r["networth"]
        assert nw["assets"] == 50000 and nw["debts"] == 300000, nw
        pk = next(i for i in nw["items"] if i["name"] == "PK")
        assert pk["debt"] is False and next(i for i in nw["items"] if i["id"] == hyp)["debt"] is True
        nw = call("/api/networth/value", {"id": pk["id"], "value": 52000, "date": "2026-06-30"})["networth"]
        pk = next(i for i in nw["items"] if i["id"] == pk["id"])
        assert pk["value"] == 52000 and pk["prev"] == 50000 and pk["prev_date"] == "2026-01-01", pk
        # gleicher Tag ersetzt den Stand
        nw = call("/api/networth/value", {"id": pk["id"], "value": 52500, "date": "2026-06-30"})["networth"]
        pk = next(i for i in nw["items"] if i["id"] == pk["id"])
        assert len(pk["values"]) == 2 and pk["value"] == 52500, pk
        call("/api/networth/value", {"id": 9999, "value": 1, "date": today}, expect=400)
        call("/api/networth/update", {"id": hyp, "name": "Hypothek Wohnung", "category": "mortgage"})
        # letzter Stand eines Postens lässt sich nicht löschen
        hv = next(i for i in call("/api/networth")["items"] if i["id"] == hyp)["values"][0]["id"]
        call("/api/networth/value/delete", {"value_id": hv}, expect=400)
        call("/api/networth/value/delete", {"value_id": pk["values"][0]["id"]})
        nw = call("/api/networth")
        assert next(i for i in nw["items"] if i["id"] == pk["id"])["values"][0]["value"] == 52500
        assert call("/api/overview")["networth"]["debts"] == 300000

        # --- Sicherungen: Standard täglich/14, jetzt sichern, Liste, Download, Prüfungen
        bk = call("/api/backups")
        assert bk["mode"] == "daily" and bk["keep"] == 14, bk
        call("/api/backups/settings", {"mode": "stündlich", "keep": 5}, expect=400)
        call("/api/backups/settings", {"mode": "weekly", "keep": 0}, expect=400)
        call("/api/backups/settings", {"mode": "weekly", "keep": 400}, expect=400)
        bk = call("/api/backups/settings", {"mode": "weekly", "keep": 5})
        assert bk["mode"] == "weekly" and bk["keep"] == 5, bk
        name = call("/api/backups/run", {})["name"]
        assert re.fullmatch(r"finanz-dashboard-sicherung_\d{4}-\d{2}-\d{2}_\d{6}_manuell\.json\.gz", name), name
        f = Path(data, "backups", name)
        assert f.is_file(), f
        if os.name == "posix":
            assert f.stat().st_mode & 0o077 == 0, oct(f.stat().st_mode)
        body, headers = call("/api/backups/download?name=" + name, raw=True)
        dump = json.loads(body)
        assert dump["app"] == "finance-dashboard" and len(dump["networth_items"]) == 2, dump.keys()
        assert name[:-3] in headers.get("Content-Disposition", ""), headers.get("Content-Disposition")
        for bad in ("../finance.db", "finanz-dashboard-sicherung_2026-01-01_120000_auto.json.gz", "x.json.gz"):
            call("/api/backups/download?name=" + urllib.request.quote(bad), expect=400)
            call("/api/backups/restore", {"name": bad}, expect=400)
        # Wiederherstellen: Nettovermögen ändern, alte Sicherung zurückholen; vorher wird der Stand gesichert
        call("/api/networth/delete", {"id": hyp})
        assert len(call("/api/networth")["items"]) == 1
        r = call("/api/backups/restore", {"name": name})
        assert r["counts"]["networth_items"] == 2 and len(call("/api/networth")["items"]) == 2, r["counts"]
        reasons = [b["reason"] for b in r["backups"]]
        assert "vor-wiederherstellung" in reasons and "manuell" in reasons, reasons
        assert call("/api/settings")["benchmark"] == "VT"
        # Hochgeladene Sicherung (Datei) legt ebenfalls vorher eine Sicherung an
        n_before = len(call("/api/backups")["backups"])
        call("/api/restore", {"backup": dump})
        assert len(call("/api/backups")["backups"]) == n_before + 1
        # Sicherung mit unbrauchbarem Stand: wird beim Wiederherstellen weggelassen
        broken = dict(dump, networth_values=dump["networth_values"] + [[99, dump["networth_items"][0][0], "kein Datum", 5]])
        call("/api/restore", {"backup": broken})
        assert all(re.fullmatch(r"\d{4}-\d{2}-\d{2}", v["date"]) for i in call("/api/networth")["items"] for v in i["values"])
        # Löschen
        bk = call("/api/backups/delete", {"name": name})
        assert name not in [b["name"] for b in bk["backups"]]
        call("/api/backups/delete", {"name": name}, expect=400)
        print("  Rendite-Grundlagen, Index, Erträge, Nettovermögen und Sicherungen über die Schnittstelle: OK")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
    unit_due(tempfile.mkdtemp(prefix="fd-nw-unit-"))
    print("networth_backup: alles OK")


if __name__ == "__main__":
    main()
