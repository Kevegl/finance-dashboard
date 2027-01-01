#!/usr/bin/env python3
"""Kurztest des Server-Modus (wie auf Proxmox, ohne FD_LOCAL): Ersteinrichtung, Import aller Dateien aus
beispiel-csv/ und Plausibilität von Übersicht und Transaktionen. Nur Standardbibliothek.

  python3 tests/smoke_server.py
"""
import base64
import hashlib
import hmac
import http.cookiejar
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get("SMOKE_PORT", "18098"))
BASE = f"http://127.0.0.1:{PORT}"


for _s in (sys.stdout, sys.stderr):   # Windows-Konsole in GitHub Actions: cp1252 -> UTF-8
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass


def totp_at(secret, step):
    """TOTP (RFC 6238) mit der Standardbibliothek berechnen – unabhängig vom Servercode."""
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    mac = hmac.new(key, struct.pack(">Q", step), hashlib.sha1).digest()
    o = mac[-1] & 15
    return f"{(struct.unpack('>I', mac[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def undo_flow(call):
    """Unvollständige Eingaben, Verkauf über dem Bestand, Löschen und Import rückgängig machen."""
    pid = call("/api/portfolios", {"name": "Rückgängig"})["id"]
    rows = lambda: sorted((t["date"], t["type"], t["asset"], t["quantity"], t["total"], t["note"])  # noqa: E731
                          for t in call(f"/api/transactions?p={pid}"))
    tx = {"portfolio": pid, "date": "2024-01-02", "type": "buy", "asset": "undo", "quantity": 3, "price": 5}
    call("/api/transactions", dict(tx, quantity=""), expect=400)
    call("/api/transactions", dict(tx, price=""), expect=400)
    call("/api/transactions", dict(tx, date="2999-01-01"), expect=400)
    call("/api/transactions", dict(tx, note="eins"))
    call("/api/assets/UNDO", {"name": "Eigener Name", "ticker": "", "asset_class": "etf", "portfolio": pid}, method="PUT")
    sell = dict(tx, type="sell", quantity=4, date="2024-02-02")
    r = call("/api/transactions", sell, expect=409)
    assert r["held"] == 3, r
    call("/api/transactions", dict(sell, quantity=3))
    before = rows()
    assert len(before) == 2, before
    r = call("/api/transactions/delete", {"ids": [t["id"] for t in call(f"/api/transactions?p={pid}")]})
    assert r["deleted"] == 2 and not rows(), r
    call("/api/transactions", dict(tx, asset="ANDERE"))                     # inzwischen kam eine neue Buchung dazu
    assert call("/api/transactions/undo", {"undo": r["undo"]})["restored"] == 2
    assert [x for x in rows() if x[2] == "UNDO"] == before, rows()
    h = next(x for x in call(f"/api/summary?p={pid}")["holdings"] if x["symbol"] == "UNDO")
    assert h["name"] == "Eigener Name", h
    call("/api/transactions/undo", {"undo": r["undo"]}, expect=400)         # nur einmal
    call("/api/transactions", dict(sell, quantity=1, date="2024-03-03", oversell=True))
    before = rows()
    r = call("/api/import/commit", {"text": FINPENSION_CSV, "portfolio": pid})
    assert r["imported"] == len(r["ids"]) > 0, r
    call("/api/transactions/delete", {"ids": r["ids"]})
    assert rows() == before
    call("/api/portfolios/delete", {"id": pid})
    print("✓ Eingaben geprüft, Löschen und Import rückgängig")


def auth_flow(call, rc):
    """Anmeldeprotokoll, Zwei-Faktor und Wiederherstellungscode (insgesamt < 5 Fehlversuche pro IP)."""
    pw = "testtest123"
    base = int(time.time() // 30)
    call("/api/login", {"username": "test", "password": "falsch"}, expect=401)            # Fehlversuch 1
    st = call("/api/settings")
    assert st["totp"] is False and st["recovery"] is True, st
    call("/api/account/totp/start", {"password": "falsch"}, expect=403)                   # Fehlversuch 2 (Passwort)
    start = call("/api/account/totp/start", {"password": pw})
    secret = start["secret"]
    assert re.fullmatch(r"[A-Z2-7]{32}", secret), secret
    assert start["uri"].startswith("otpauth://totp/Finanz-Dashboard:test?secret=" + secret), start
    c0 = totp_at(secret, base)
    call("/api/account/totp/confirm", {"code": c0})
    assert call("/api/settings")["totp"] is True
    call("/api/logout", {})
    r = call("/api/login", {"username": "test", "password": pw}, expect=401)              # kein Fehlversuch
    assert r["error"] == "totp_required", r
    c1 = totp_at(secret, base + 1)                                                         # Fenster ±1
    call("/api/login", {"username": "test", "password": pw, "code": c1})
    call("/api/logout", {})
    call("/api/login", {"username": "test", "password": pw, "code": c1}, expect=401)      # Fehlversuch 3: gleicher Code erneut
    call("/api/recovery", {"code": "AAAAA-AAAAA-AAAAA-AAAAA-AAAAA", "password": "neuespass99"}, expect=401)   # Fehlversuch 4
    r = call("/api/recovery", {"code": rc.lower().replace("-", " "), "password": "neuespass99"})
    rc2 = r["recovery_code"]
    assert rc2 != rc and call("/api/settings")["totp"] is False
    call("/api/logout", {})
    call("/api/login", {"username": "test", "password": "neuespass99"})
    rc3 = call("/api/account/recovery/new", {"password": "neuespass99"})["recovery_code"]
    assert rc3 not in (rc, rc2)
    call("/api/account/password", {"current": "neuespass99", "new": pw})
    log = call("/api/auth/log")
    events = {e["event"] for e in log["entries"]}
    need = {"setup", "login_ok", "login_fail", "password_fail", "totp_fail", "recovery_fail", "totp_on", "recovery_used",
            "recovery_new", "password_changed"}
    assert need <= events, need - events
    assert log["fails_30d"] == 4 and log["last_login"], log
    blob = json.dumps(log)
    assert pw not in blob and secret not in blob and rc not in blob and c1 not in blob
    backup = json.dumps(call("/api/backup"))
    assert '"auth_' not in backup and secret not in backup and "pbkdf2" not in backup
    call("/api/recovery", {"code": rc2, "password": "wieder12345"}, expect=401)   # alter Code ungültig (Fehlversuch 5, zuletzt)
    call("/api/login", {"username": "test", "password": pw}, expect=429)          # Sperre nach 5 Fehlversuchen greift
    call("/api/account/recovery/new", {"password": pw}, expect=429)               # auch für Passwortabfragen in den Einstellungen
    print("✓ Anmeldeprotokoll, Zwei-Faktor, Wiederherstellungscode, Sperre, Sicherung ohne auth_*")


def ibkr_tax(*amounts):
    return ("Statement,Header,Field Name,Field Value\nWithholding Tax,Header,Currency,Date,Description,Amount\n"
            + "".join(f"Withholding Tax,Data,USD,2025-03-20,VT(US9220427424) Cash Dividend - US Tax,{v}\n" for v in amounts))


def tax_flow(call):
    """Rückbuchung einer IBKR-Quellensteuer; falsch gespeicherte Buchungen aus Version ≤ 1.13.0 berichtigen."""
    pid = call("/api/portfolios", {"name": "Steuer"})["id"]
    txs = lambda: call(f"/api/transactions?p={pid}")  # noqa: E731
    totals = lambda: sorted(t["total"] for t in txs())  # noqa: E731
    # Stand wie von 1.13.0 importiert: −15, −15 (eigentlich +15), −10
    assert call("/api/import/commit", {"text": ibkr_tax(-15, -15, -10), "portfolio": pid})["imported"] == 3
    body = {"text": ibkr_tax(-15, 15, -10), "portfolio": pid}
    p = call("/api/import/preview", body)
    assert (p["count_new"], p["count_dup"], p["fixed"]) == (0, 2, 1), p
    r = call("/api/import/commit", body)
    assert (r["imported"], r["fixed"], r["duplicates"]) == (0, 1, 2) and totals() == [-15, -10, 15], (r, totals())
    r = call("/api/import/commit", body)
    assert (r["imported"], r["fixed"], r["duplicates"]) == (0, 0, 3), r
    # Rückbuchung bleibt beim Bearbeiten positiv
    t = next(x for x in txs() if x["total"] > 0)
    call(f"/api/transactions/{t['id']}", dict(t, note="ok"), method="PUT")
    assert totals() == [-15, -10, 15], totals()
    # Korrektur in einem späteren Auszug: ursprüngliche Steuer bleibt, Hinweis statt stiller Änderung
    call("/api/transactions/delete", {"ids": [x["id"] for x in txs()]})
    call("/api/import/commit", {"text": ibkr_tax(-15), "portfolio": pid})
    body = {"text": ibkr_tax(15, -10), "portfolio": pid}
    p = call("/api/import/preview", body)
    assert p["count_new"] == 2 and len(p["tax_check"]) == 1 and "fixed" not in p, p
    call("/api/import/commit", body)
    assert totals() == [-15, -10, 15], totals()
    call("/api/portfolios/delete", {"id": pid})


def export_accounts_flow(call, opener):
    """Der CSV-Export enthält das 3a-Konto; der Re-Import ordnet wieder zu und erkennt vorhandene Buchungen."""
    a, b = (call("/api/portfolios", {"name": n, "kind": "3a"})["id"] for n in ("3a A", "3a B"))
    for acc, v in (("Konto 1", 100), ("Konto 2", 200), ("", 300)):
        call("/api/transactions", {"date": "2025-01-02", "type": "deposit", "asset": "CASH", "total": v,
                                   "account": acc, "portfolio": a, "source": "VIAC 3a"})
    with opener.open(f"{BASE}/api/export.csv?p={a}", timeout=20) as r:
        text = r.read().decode("utf-8-sig")
    assert text.splitlines()[0].endswith(",Konto"), text
    files = [{"name": "export.csv", "data": base64.b64encode(text.encode()).decode()}]
    for src in ({"text": text}, {"files": files}):
        assert call("/api/import/commit", dict(src, portfolio=b))["imported"] == (3 if "text" in src else 0)
    got = {t["account"]: t["total"] for t in call(f"/api/transactions?p={b}")}
    assert got == {"Konto 1": 100, "Konto 2": 200, "": 300}, got
    for p in (a, b):
        call("/api/portfolios/delete", {"id": p})


def savings_flow(call):
    """Sparkonto-Portfolio mit Kontoauszug (erfundene Beispieldatei) und Töpfen über die API."""
    pid = call("/api/portfolios", {"name": "Sparen", "kind": "savings"})["id"]
    text = (ROOT / "beispiel-csv" / "sparkonto_willbe.csv").read_text(encoding="utf-8-sig")
    prev = call("/api/import/preview", {"text": text, "portfolio": pid, "account": "Sparkonto"})
    assert prev["provider"] == "bank" and prev["count_new"] == 15, prev
    r = call("/api/import/commit", {"text": text, "portfolio": pid, "account": "Sparkonto"})
    assert r["imported"] == 15, r
    s = call(f"/api/summary?p={pid}")
    assert s["kind"] == "savings" and abs(s["kpis"]["value"] - 7644.10) < 0.005, s["kpis"]
    pot = call("/api/pots", {"portfolio": pid, "name": "Ferien", "target": 2000})["id"]
    call("/api/pots/move", {"portfolio": pid, "account": "Sparkonto", "to": pot, "amount": 800})
    call("/api/pots/move", {"portfolio": pid, "account": "Sparkonto", "to": pot, "amount": 99999}, expect=400)
    call("/api/pots/update", {"portfolio": pid, "id": pot, "name": "Reisen", "target": 1600})
    st = call(f"/api/summary?p={pid}")["pots"]
    assert st["pots"][0]["name"] == "Reisen" and st["pots"][0]["amount"] == 800 and st["pots"][0]["progress"] == 50, st
    # Sparrate: Zieldatum und Schalter; fehlen die Felder beim Ändern, bleiben sie
    assert st["pots"][0]["target_date"] is None and st["pots"][0]["show_rate"] is True, st
    upd = {"portfolio": pid, "id": pot, "name": "Reisen", "target": 1600}
    call("/api/pots/update", {**upd, "target_date": "2031-06-30", "show_rate": False})
    call("/api/pots/update", upd)
    p0 = call(f"/api/summary?p={pid}")["pots"]["pots"][0]
    assert p0["target_date"] == "2031-06-30" and p0["show_rate"] is False, p0
    call("/api/pots/update", {**upd, "target_date": "2031-13-01"}, expect=400)
    call("/api/pots/move/delete", {"portfolio": pid, "id": st["moves"][0]["id"]})
    call("/api/pots/delete", {"portfolio": pid, "id": pot})
    st = call(f"/api/summary?p={pid}")["pots"]
    assert st["pots"] == [] and st["moves"] == [] and abs(st["free"] - 7644.10) < 0.005, st
    # weitere Banken: jede Datei wird ein eigenes Konto (Name der Bank)
    n = 0
    for f in sorted((ROOT / "beispiel-csv").glob("sparkonto_*.csv")):
        if f.name != "sparkonto_willbe.csv":
            n += call("/api/import/commit", {"text": f.read_text(encoding="utf-8-sig"), "portfolio": pid})["imported"]
    s = call(f"/api/summary?p={pid}")
    names = {h["symbol"] for h in s["holdings"]}
    assert {"Sparkonto", "ZKB", "UBS", "PostFinance", "Raiffeisen", "BCV"} <= names, names
    assert abs(s["kpis"]["value"] - (7644.10 + 9314.35 + 6038.15 + 3506.15 + 2601.10 + 2205.40 + 1804.55 + 750
                                      + 1050 + 1253.25 + 1102.80 + 1501.90)) < 0.01, s["kpis"]["value"]
    # Derselbe Auszug unter anderem Namen: Hinweis statt stiller Verdopplung
    prev = call("/api/import/preview", {"text": text, "portfolio": pid, "account": "Will Be Neu"})
    assert prev["same_account"]["existing"] == "Sparkonto" and prev["same_account"]["matches"] == 15, prev.get("same_account")
    # Töpfe nur in einem bestehenden Sparkonto-Portfolio
    call("/api/pots", {"portfolio": 999999, "name": "X"}, expect=400)
    # Konto umbenennen (alle Buchungen bearbeiten): Topf-Zuteilung wandert mit
    pot = call("/api/pots", {"portfolio": pid, "name": "Auto"})["id"]
    call("/api/pots/move", {"portfolio": pid, "account": "ZKB", "to": pot, "amount": 100})
    for t in call(f"/api/transactions?p={pid}"):
        if t["asset"] == "ZKB":
            call(f"/api/transactions/{t['id']}", dict(t, asset="Zürcher KB", portfolio=pid), method="PUT")
    st = call(f"/api/summary?p={pid}")["pots"]
    assert st["pots"][0]["by_account"] == {"Zürcher KB": 100.0} and st["over"] == [], st
    # Aktie «UBS» in einem anderen Portfolio: das Sparkonto wird zu «UBS (Konto)», die Aktie bleibt eine Aktie
    other = call("/api/portfolios", {"name": "Depot"})["id"]
    call("/api/transactions", {"portfolio": other, "date": "2025-01-10", "type": "buy", "asset": "UBS",
                               "asset_class": "stock", "quantity": 10, "price": 25, "total": 250, "currency": "CHF"})
    s = call(f"/api/summary?p={pid}")
    names = {h["symbol"] for h in s["holdings"]}
    assert "UBS (Konto)" in names and "UBS" not in names, names
    ubs = next(h for h in call(f"/api/summary?p={other}")["holdings"] if h["symbol"] == "UBS")
    assert ubs["asset_class"] == "stock", ubs
    r = call("/api/import/commit", {"text": (ROOT / "beispiel-csv" / "sparkonto_ubs.csv").read_text(encoding="utf-8-sig"),
                                    "portfolio": pid})
    assert r["imported"] == 0 and r["duplicates"] == 5, r          # erneuter Import: keine Verdopplung
    call("/api/portfolios/delete", {"id": other})
    backup = call("/api/backup")
    assert "pots" in backup and "pot_moves" in backup
    call("/api/portfolios/delete", {"id": pid})
    print("  Sparkonto mit Töpfen: OK")


FINPENSION_CSV = """Date;Category;Asset Name;ISIN;Number of Shares;Asset Currency;Currency Rate;Asset Price in CHF;Cash Flow;Balance
2025-01-06;Deposit;;;;;;;1000.00;1000.00
2025-01-08;Buy;Beispiel Aktien Welt;CH0000000001;5.000;CHF;1;190.00;-950.00;50.00
2025-06-30;Interest;;;;;;;0.40;50.40
2025-12-15;Deposit;;;;;;;500.00;550.40
2025-12-17;Buy;Beispiel Aktien Welt;CH0000000001;2.500;CHF;1;200.00;-500.00;50.40
"""


def pillar3a_flow(call):
    """Säule 3a mit mehreren Konten: Kontoname beim Import, Zuordnung bestehender Buchungen, «Konto zuweisen»."""
    pid = call("/api/portfolios", {"name": "Vorsorge", "kind": "3a"})["id"]
    # Finpension-Datei = ein ganzes Konto: ohne Namen schlägt der Import ein neues Konto vor
    prev = call("/api/import/preview", {"text": FINPENSION_CSV, "portfolio": pid})
    assert prev["auto_accounts"] == [dict(file="datei", account="Finpension 1", count=5, known=False, chain=True,
                                          first="2025-01-06")], prev["auto_accounts"]
    r = call("/api/import/commit", {"text": FINPENSION_CSV, "portfolio": pid, "accounts": {"datei": "Mein 3a"}})
    assert r["imported"] == 5, r
    acc = call(f"/api/summary?p={pid}")["accounts3a"]
    assert [a["name"] for a in acc] == ["Mein 3a"] and acc[0]["named"], acc
    prev = call("/api/import/preview", {"text": FINPENSION_CSV, "portfolio": pid})
    assert prev["auto_accounts"][0]["known"] and prev["auto_accounts"][0]["account"] == "Mein 3a", prev["auto_accounts"]
    assert prev["count_new"] == 0 and prev["count_dup"] == 5, prev
    # Stand vor dem Update (Buchungen ohne Konto) herstellen
    ids = [t["id"] for t in call(f"/api/transactions?p={pid}")]
    call("/api/transactions/account", {"portfolio": pid, "ids": ids, "account": ""})
    acc = call(f"/api/summary?p={pid}")["accounts3a"]
    assert [a["name"] for a in acc] == ["Finpension 3a"] and not acc[0]["named"], acc
    # Dieselbe Datei mit Kontonamen: nichts doppelt, die Buchungen werden dem Konto zugeordnet
    prev = call("/api/import/preview", {"text": FINPENSION_CSV, "portfolio": pid, "account": "Finpension 1"})
    assert prev["count_new"] == 0 and prev["assign"] == 5 and prev["count_dup"] == 0, prev
    r = call("/api/import/commit", {"text": FINPENSION_CSV, "portfolio": pid, "account": "Finpension 1"})
    assert r["imported"] == 0 and r["assigned"] == 5, r
    r = call("/api/import/commit", {"text": FINPENSION_CSV, "portfolio": pid, "account": "Finpension 1"})
    assert r["imported"] == 0 and r["duplicates"] == 5 and r["assigned"] == 0, r
    # Zweites Konto mit identischen Buchungen: kein Duplikat, eigenes Konto
    r = call("/api/import/commit", {"text": FINPENSION_CSV, "portfolio": pid, "account": "Finpension 2"})
    assert r["imported"] == 5, r
    s = call(f"/api/summary?p={pid}")
    acc = {a["name"]: a for a in s["accounts3a"]}
    assert set(acc) == {"Finpension 1", "Finpension 2"}, acc
    one = acc["Finpension 1"]
    assert one["net"] == 1500 and one["cash"] == 50.4 and abs(one["value"] - (7.5 * 200 + 50.4)) < 0.01, one
    assert abs(sum(a["value"] for a in acc.values()) - s["kpis"]["value"]) < 0.01, (acc, s["kpis"])
    # Konto zuweisen (Mehrfachauswahl) und beim Bearbeiten ändern
    txs = call(f"/api/transactions?p={pid}")
    two = [t["id"] for t in txs if t["account"] == "Finpension 2"]
    r = call("/api/transactions/account", {"portfolio": pid, "ids": two, "account": "  VIAC   1 "})
    assert r["updated"] == 5, r
    assert {a["name"] for a in call(f"/api/summary?p={pid}")["accounts3a"]} == {"Finpension 1", "VIAC 1"}
    t = next(t for t in call(f"/api/transactions?p={pid}") if t["id"] == two[0])
    call(f"/api/transactions/{t['id']}", dict(t, account="", portfolio=pid), method="PUT")
    names = {a["name"] for a in call(f"/api/summary?p={pid}")["accounts3a"]}
    assert names == {"Finpension 1", "VIAC 1", "Finpension 3a"}, names
    r = call("/api/import/commit", {"text": FINPENSION_CSV, "portfolio": pid, "account": "VIAC 1"})
    assert r["imported"] == 0 and r["duplicates"] == 4 and r["assigned"] == 1, r   # zurückgesetzte Buchung
    assert {a["name"] for a in call(f"/api/summary?p={pid}")["accounts3a"]} == {"Finpension 1", "VIAC 1"}
    # Saldiertes Konto (Guthaben an eine andere Stiftung übertragen) zählt nicht mehr als Konto
    for d, typ, tot in (("2024-01-10", "deposit", 1000), ("2024-06-30", "interest", 20), ("2024-07-25", "transfer", -1020)):
        call("/api/transactions", {"portfolio": pid, "date": d, "type": typ, "asset": "CASH", "asset_class": "cash",
                                   "total": tot, "currency": "CHF", "source": "Alt 3a"})
    old = next(a for a in call(f"/api/summary?p={pid}")["accounts3a"] if a["name"] == "Alt 3a")
    assert old["closed"] and old["transfer_out"] == 1020 and old["gain"] == 20, old
    backup = call("/api/backup")
    assert "account" in backup["transactions_columns"], backup["transactions_columns"]
    call("/api/portfolios/delete", {"id": pid})
    # Neuer Report, dessen Buchungen nach dem einzigen Konto desselben Anbieters beginnen: dieses Konto vorschlagen
    pid = call("/api/portfolios", {"name": "Vorsorge 2", "kind": "3a"})["id"]
    call("/api/import/commit", {"text": FINPENSION_CSV, "portfolio": pid, "accounts": {"datei": "A"}})
    later = FINPENSION_CSV.split("\n")[0] + "\n2026-02-02;Deposit;;;;;;;700.00;750.40\n"
    f = call("/api/import/preview", {"text": later, "portfolio": pid})["auto_accounts"][0]
    assert f["account"] == "A" and not f["known"], f
    call("/api/portfolios/delete", {"id": pid})
    print("  Säule 3a mit mehreren Konten: OK")


def main():
    data = tempfile.mkdtemp(prefix="fd-server-")
    env = {k: v for k, v in os.environ.items() if k not in ("FD_LOCAL", "FD_DOCKER", "FD_REPO_DIR")}
    env.update(FD_DATA_DIR=data, FD_PORT=str(PORT), FD_HOST="127.0.0.1")
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

    def call(path, body=None, expect=200, method=None):
        req = urllib.request.Request(BASE + path, method=method or ("POST" if body is not None else "GET"),
                                     data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Content-Type": "application/json", "Origin": BASE})
        try:
            with opener.open(req, timeout=20) as r:
                code, raw = r.status, r.read()
        except urllib.error.HTTPError as e:
            code, raw = e.code, e.read()
        assert code == expect, f"{path}: HTTP {code} statt {expect}: {raw[:300]!r}"
        return json.loads(raw.decode() or "null")

    proc = subprocess.Popen([sys.executable, "server.py"], cwd=str(ROOT / "app"), env=env)
    try:
        for _ in range(60):
            try:
                h = call("/api/health")
                break
            except (OSError, AssertionError):
                time.sleep(0.5)
        else:
            raise SystemExit("FEHLER: Server startet nicht")
        assert h == {"ok": True, "app": "finance-dashboard", "local": False}, h
        # Ersteinrichtung nur mit Einrichtungscode (steht in setup-code.txt im Datenordner)
        st = call("/api/auth/status")
        assert st["setup_required"] and st["setup_code"], st
        code_file = Path(env["FD_DATA_DIR"], "setup-code.txt")
        setup_code = code_file.read_text(encoding="ascii").strip()
        assert re.fullmatch(r"[A-Z2-9]{4}-[A-Z2-9]{4}", setup_code), setup_code
        # (falsche Codes prüft tests/calc_unit.py – hier würden sie die Zählung der Fehlversuche unten verschieben)
        setup = call("/api/setup", {"username": "test", "password": "testtest123", "setup_code": setup_code.lower()})
        assert not code_file.exists(), "setup-code.txt muss nach der Einrichtung gelöscht sein"
        call("/api/setup", {"username": "x", "password": "testtest123", "setup_code": setup_code}, expect=409)
        rc = setup["recovery_code"]
        assert re.fullmatch(r"([A-Z2-9]{5}-){4}[A-Z2-9]{5}", rc) and not set("01OIL") & set(rc), rc
        assert call("/api/settings")["local"] is None
        assert call("/api/update/status") == {"available": False}
        call("/api/local/quit", {}, expect=404)       # im Server-Modus darf sich nichts beenden lassen
        # NaN/Infinity ist kein gültiges JSON und darf nicht gespeichert werden (sonst scheitert GET /api/plan)
        call("/api/plan", {"income": float("nan")}, expect=400)
        assert call("/api/plan") == {}
        # unbekanntes Portfolio löschen: Fehler statt eines zweiten leeren Hauptportfolios
        call("/api/portfolios/delete", {"id": 99999}, expect=400)
        assert len(call("/api/portfolios")) == 1
        # Benutzername mit Umlauten (Anmeldung, Gross-/Kleinschreibung egal), danach zurück auf «test»
        call("/api/account/password", {"current": "testtest123", "username": "Jürg Müller"})
        call("/api/logout", {})
        call("/api/login", {"username": "jürg müller", "password": "testtest123"})
        call("/api/account/password", {"current": "testtest123", "username": "test"})

        total = 0
        for f in sorted((ROOT / "beispiel-csv").glob("*.csv")):
            if f.name.startswith("sparkonto"):        # Sparkonto: unten in einem eigenen Portfolio
                continue
            body = {"text": f.read_text(encoding="utf-8-sig")}
            prev = call("/api/import/preview", body)
            if prev.get("needs_mapping"):
                body.update(provider="generic", mapping=prev.get("mapping") or prev.get("suggested_mapping"))
            r = call("/api/import/commit", body)
            print(f"  {f.name}: {r}")
            total += r["imported"]
        txs = call("/api/transactions")
        assert total > 0 and len(txs) == total, (total, len(txs))
        s = call("/api/summary")
        assert s.get("holdings"), "Übersicht ohne Positionen"
        # Wunschanzahl: fehlende Menge und Kosten zum aktuellen Kurs, gilt nur im gewählten Portfolio
        h = next(x for x in s["holdings"] if not x.get("is_cash") and x["quantity"] > 0 and x["unit_base"])
        path = "/api/assets/" + urllib.parse.quote(h["symbol"], safe="")
        keep = {k: h[k] or "" for k in ("name", "ticker", "asset_class", "news_query")}
        call(path, dict(keep, target_qty=h["quantity"] + 2), method="PUT")
        t = next(x for x in call("/api/summary")["holdings"] if x["symbol"] == h["symbol"])
        assert abs(t["target_missing"] - 2) < 1e-9 and abs(t["target_cost"] - 2 * t["unit_base"]) < 1e-6, t
        call(path, dict(keep, target_qty=-1), expect=400, method="PUT")
        call(path, dict(keep, target_qty=h["quantity"] / 2), method="PUT")
        t2 = call("/api/summary")
        t = next(x for x in t2["holdings"] if x["symbol"] == h["symbol"])
        assert t["target_missing"] == 0 and t["target_cost"] == 0 and t2["kpis"]["target_count"] == 1, t
        call(path, dict(keep, target_qty=""), method="PUT")
        assert call("/api/summary")["kpis"]["target_count"] == 0
        # POST ausserhalb von /api/ braucht keine Anmeldung und darf deshalb nichts einlesen
        call("/nicht-api", {}, expect=404)
        # Schreiben in ein gelöschtes Portfolio: Fehler statt still ins erste
        n = len(call("/api/transactions"))
        tx = {"date": "2024-01-02", "type": "buy", "asset": "abc", "quantity": 1, "price": 5}
        call("/api/transactions", dict(tx, portfolio=99999), expect=400)
        call("/api/import/commit", {"text": FINPENSION_CSV, "portfolio": 99999}, expect=400)
        assert len(call("/api/transactions")) == n
        # CSV-Export: keine Formeln für Excel, der Re-Import erhält den ursprünglichen Text
        pid = call("/api/portfolios", {"name": "Export"})["id"]
        call("/api/transactions", dict(tx, portfolio=pid, source="=Quelle", note="+Notiz"))
        with opener.open(f"{BASE}/api/export.csv?p={pid}", timeout=20) as r:
            text = r.read().decode("utf-8-sig")
        assert "'=Quelle" in text and "'+Notiz" in text, text
        assert call("/api/import/preview", {"text": text, "portfolio": pid})["transactions"][0]["source"] == "=Quelle"
        call("/api/portfolios/delete", {"id": pid})
        undo_flow(call)
        tax_flow(call)
        export_accounts_flow(call, opener)
        savings_flow(call)
        pillar3a_flow(call)
        auth_flow(call, rc)
        print(f"✓ Server-Modus: {total} Transaktionen importiert, {len(s['holdings'])} Positionen")
    finally:
        proc.terminate()
        proc.wait(10)
    print("SERVER-TEST OK")


if __name__ == "__main__":
    main()
