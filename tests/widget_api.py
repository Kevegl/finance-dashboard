#!/usr/bin/env python3
"""Widget-Schnittstelle (iPhone-Widget mit Scriptable): Anmeldung mit eigenem Lese-Token, Kennzahlen über
/api/widget/summary, getrennte Benutzer, Widerruf, Ablauf bei Passwortwechsel. Nur Standardbibliothek.

  python3 tests/widget_api.py
"""
import http.cookiejar
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get("WIDGET_PORT", "18096"))
BASE = f"http://127.0.0.1:{PORT}"

for _s in (sys.stdout, sys.stderr):   # Windows-Konsole in GitHub Actions: cp1252 -> UTF-8
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass


def client():
    """Browser mit Cookie-Speicher."""
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def call(path, body=None, expect=200):
        req = urllib.request.Request(BASE + path, method="POST" if body is not None else "GET",
                                     data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Content-Type": "application/json", "Origin": BASE})
        try:
            with opener.open(req, timeout=30) as r:
                code, raw = r.status, r.read()
        except urllib.error.HTTPError as e:
            code, raw = e.code, e.read()
        assert code == expect, f"{path}: HTTP {code} statt {expect}: {raw[:300]!r}"
        return json.loads(raw.decode() or "null")
    return call


def widget(path, token=None, body=None, expect=200, cookie=None):
    """Wie Scriptable: ohne Origin und ohne Cookie, Token im Authorization-Header."""
    headers = {"Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = "Bearer " + token
    if cookie:
        headers["Cookie"] = cookie
    req = urllib.request.Request(BASE + path, method="POST" if body is not None else "GET",
                                 data=json.dumps(body).encode() if body is not None else None, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            code, raw = r.status, r.read()
    except urllib.error.HTTPError as e:
        code, raw = e.code, e.read()
    assert code == expect, f"{path}: HTTP {code} statt {expect}: {raw[:300]!r}"
    return json.loads(raw.decode() or "null")


def main():
    data = tempfile.mkdtemp(prefix="fd-widget-")
    env = {k: v for k, v in os.environ.items() if k not in ("FD_LOCAL", "FD_DOCKER", "FD_REPO_DIR")}
    env.update(FD_DATA_DIR=data, FD_PORT=str(PORT), FD_HOST="127.0.0.1", FD_PRICE_TTL="999999999")
    admin, anna = client(), client()
    proc = subprocess.Popen([sys.executable, "server.py"], cwd=str(ROOT / "app"), env=env)
    try:
        for _ in range(60):
            try:
                admin("/api/health")
                break
            except (OSError, AssertionError):
                time.sleep(0.5)
        else:
            raise SystemExit("FEHLER: Server startet nicht")
        # vor der Einrichtung: kein Widget-Zugang
        widget("/api/widget/login", body={"username": "admin", "password": "x"}, expect=401)
        code = Path(data, "setup-code.txt").read_text(encoding="ascii").strip()
        admin("/api/setup", {"username": "Admin", "password": "adminadmin1", "setup_code": code})
        for name in ("relai_beispiel.csv", "ibkr_flex_query.csv"):
            f = ROOT / "beispiel-csv" / name
            if f.exists():
                admin("/api/import/commit", {"text": f.read_text(encoding="utf-8-sig")})
        pid = admin("/api/portfolios", {"name": "Vorsorge", "kind": "3a"})["id"]
        admin("/api/transactions", {"portfolio": pid, "date": "2025-01-10", "type": "deposit", "asset": "CASH",
                                    "quantity": 0, "price": 0, "currency": "CHF", "total": 5000})

        # Anmeldung: falsches Passwort, dann richtig; Token beginnt mit fdw_, kein Cookie
        widget("/api/widget/login", body={"username": "admin", "password": "falsch"}, expect=401)
        widget("/api/widget/summary", expect=401)
        widget("/api/widget/summary", token="fdw_unsinn", expect=401)
        widget("/api/widget/summary", body={}, expect=405)
        r = widget("/api/widget/login", body={"username": "admin", "password": "adminadmin1", "name": "Test-iPhone"})
        tok = r["token"]
        assert tok.startswith("fdw_") and r["expires"] > time.time() + 29 * 86400, r

        # Kennzahlen
        s = widget("/api/widget/summary", token=tok)
        assert s["base"] == "CHF" and s["total"]["value"] > 0, s["total"]
        assert len(s["portfolios"]) >= 2, s["portfolios"]
        tot = sum(p["value"] for p in s["portfolios"])
        assert abs(tot - s["total"]["value"]) < 0.05, (tot, s["total"])
        assert abs(s["total"]["value"] - s["total"]["cost"] - s["total"]["gain"]) < 0.05, s["total"]
        v3a = next(p for p in s["portfolios"] if p["kind"] == "3a")
        assert v3a["cost"] == 5000 and v3a["value"] == 5000, v3a
        assert s["history"] and all(len(h) == 3 for h in s["history"]), s["history"][:3]
        assert s["history"][-1][0] == time.strftime("%Y-%m-%d"), s["history"][-1]
        blob = json.dumps(s)
        assert "transactions" not in s and "holdings" not in s and "token" not in blob

        # Gesamtübersicht: Portfolios ausblenden – Auswahl bleibt gespeichert und gilt auch fürs Widget
        o = admin("/api/overview")
        assert len(o["portfolios"]) == len(s["portfolios"]) and not any(p["hidden"] for p in o["portfolios"]), o
        n_days = len(o["portfolios"][0]["hist_value"])
        assert n_days and all(len(p["hist_value"]) == n_days == len(p["hist_cost"]) for p in o["portfolios"])
        assert all(abs(p["hist_value"][-1] - p["value"]) < 0.05 for p in o["portfolios"]), o
        admin("/api/overview/hidden", {"hidden": "x"}, expect=400)
        r = admin("/api/overview/hidden", {"hidden": [pid, 99999, True]})
        assert r["hidden"] == [pid], r
        assert next(p for p in admin("/api/overview")["portfolios"] if p["id"] == pid)["hidden"]
        s2 = widget("/api/widget/summary", token=tok)
        assert all(p["id"] != pid for p in s2["portfolios"]), s2["portfolios"]
        # Kurse können sich zwischen zwei Abfragen ändern (in GitHub Actions werden echte Kurse geladen):
        # deshalb jede Antwort nur in sich prüfen, nicht gegen eine frühere
        assert len(s2["portfolios"]) == len(s["portfolios"]) - 1, s2["portfolios"]
        assert abs(sum(p["value"] for p in s2["portfolios"]) - s2["total"]["value"]) < 0.05, s2
        assert abs(sum(p["cost"] for p in s2["portfolios"]) - s2["total"]["cost"]) < 0.05, s2
        assert admin("/api/overview/hidden", {"hidden": []})["hidden"] == []
        s3 = widget("/api/widget/summary", token=tok)
        assert {p["id"] for p in s3["portfolios"]} == {p["id"] for p in s["portfolios"]}, s3["portfolios"]
        assert abs(s3["total"]["cost"] - s["total"]["cost"]) < 0.05, (s3["total"], s["total"])
        widget("/api/overview", token=tok, expect=401)

        # Töpfe eines Sparkontos (z.B. geparktes Geld der Eltern) separat ausblenden: Wert und eingezahltes Geld
        # sinken um den Topf, der Gewinn bleibt; gilt auch fürs Widget
        sp = admin("/api/portfolios", {"name": "Sparen", "kind": "savings"})["id"]
        admin("/api/transactions", {"portfolio": sp, "date": "2025-02-01", "type": "deposit", "asset": "Sparkonto",
                                    "quantity": 0, "price": 0, "currency": "CHF", "total": 10000})
        pot = admin("/api/pots", {"portfolio": sp, "name": "Eltern"})["id"]
        admin("/api/pots/move", {"portfolio": sp, "account": "Sparkonto", "to": pot, "amount": 4000,
                                 "date": "2025-03-01"})
        o = admin("/api/overview")
        spo = next(p for p in o["portfolios"] if p["id"] == sp)
        assert [(t["id"], t["amount"], t["hidden"]) for t in spo["pots"]] == [(pot, 4000, False)], spo["pots"]
        ph = spo["pots"][0]["hist"]
        assert len(ph) == len(spo["hist_value"]) and ph[-1] == 4000 and ph[0] == 0, ph[:3]
        assert all(not p["pots"] for p in o["portfolios"] if p["id"] != sp)
        admin("/api/overview/hidden", {"hidden": [], "pots": "x"}, expect=400)
        assert admin("/api/overview/hidden", {"hidden": [], "pots": [pot, 424242]})["pots"] == [pot]
        assert next(p for p in admin("/api/overview")["portfolios"] if p["id"] == sp)["pots"][0]["hidden"]
        s4 = widget("/api/widget/summary", token=tok)
        w = next(p for p in s4["portfolios"] if p["id"] == sp)
        assert w["value"] == 6000 and w["cost"] == 6000 and w["gain"] == 0, w
        assert abs(sum(p["value"] for p in s4["portfolios"]) - s4["total"]["value"]) < 0.05, s4
        # Portfolios ohne «pots» im Body: Topf-Auswahl bleibt
        admin("/api/overview/hidden", {"hidden": []})
        assert next(p for p in admin("/api/overview")["portfolios"] if p["id"] == sp)["pots"][0]["hidden"]
        assert admin("/api/overview/hidden", {"hidden": [], "pots": []})["pots"] == []
        w = next(p for p in widget("/api/widget/summary", token=tok)["portfolios"] if p["id"] == sp)
        assert w["value"] == 10000, w

        # Das Widget-Token öffnet keine andere Schnittstelle, auch nicht als Cookie
        widget("/api/summary", token=tok, expect=401)
        widget("/api/transactions", cookie="fd_session=" + tok, expect=401)
        # Die Browser-Sitzung allein reicht für die Widget-Kennzahlen nicht
        admin("/api/widget/summary", expect=401)

        # Liste und Widerruf in den Einstellungen
        lst = admin("/api/widget/tokens")["tokens"]
        assert len(lst) == 1 and lst[0]["name"] == "Test-iPhone" and lst[0]["last_used"], lst
        assert "token_hash" not in lst[0]

        # Zweiter Benutzer sieht nur seine Daten und Zugänge
        admin("/api/users/registration", {"enabled": True})
        anna("/api/register", {"username": "anna", "password": "annaanna1"})
        t2 = widget("/api/widget/login", body={"username": "anna", "password": "annaanna1"})["token"]
        assert widget("/api/widget/summary", token=t2)["portfolios"] == []
        assert len(anna("/api/widget/tokens")["tokens"]) == 1
        anna("/api/widget/tokens/delete", {"id": lst[0]["id"]})          # fremder Zugang: bleibt
        widget("/api/widget/summary", token=tok)
        anna("/api/widget/tokens/delete", {"id": "all"})
        widget("/api/widget/summary", token=t2, expect=401)

        admin("/api/widget/tokens/delete", {"id": lst[0]["id"]})
        widget("/api/widget/summary", token=tok, expect=401)
        assert admin("/api/widget/tokens")["tokens"] == []

        # Abmelden im Widget-Skript widerruft genau dieses Token
        t3 = widget("/api/widget/login", body={"username": "admin", "password": "adminadmin1"})["token"]
        t4 = widget("/api/widget/login", body={"username": "admin", "password": "adminadmin1"})["token"]
        widget("/api/widget/logout", token=t3, body={})
        widget("/api/widget/summary", token=t3, expect=401)
        widget("/api/widget/summary", token=t4)
        widget("/api/widget/logout", token="fdw_unsinn", body={})          # unbekannt: keine Auskunft
        widget("/api/widget/logout", token=t4, body={})
        assert admin("/api/widget/tokens")["tokens"] == []
        # Gültigkeit selbst wählen: Standard 30 Tage, beliebige Tage oder unbegrenzt (auch für bestehende Zugänge)
        assert admin("/api/widget/tokens")["days"] == 30
        t5 = widget("/api/widget/login", body={"username": "admin", "password": "adminadmin1"})["token"]
        r = admin("/api/widget/days", {"days": 0})
        assert r["days"] == 0 and r["tokens"][0]["expires"] is None, r
        assert widget("/api/widget/summary", token=t5)["valid_until"] is None
        r = widget("/api/widget/login", body={"username": "admin", "password": "adminadmin1"})
        assert r["expires"] is None, r
        t6 = r["token"]
        r = admin("/api/widget/days", {"days": 7})
        assert r["days"] == 7 and all(time.time() + 6 * 86400 < t["expires"] < time.time() + 8 * 86400
                                      for t in r["tokens"]), r
        assert widget("/api/widget/summary", token=t6)["valid_until"] < time.time() + 8 * 86400
        assert anna("/api/widget/tokens")["days"] == 30                    # Einstellung pro Benutzer
        for bad in (-1, 3651, "x", None, True, [3], 1.5e9):
            admin("/api/widget/days", {"days": bad}, expect=400)
        admin("/api/widget/days", {"days": 0})
        admin("/api/widget/tokens/delete", {"id": "all"})
        admin("/api/widget/days", {"days": 30})

        # Ungültiger JSON-Inhalt (Liste statt Objekt): 400 statt Serverfehler
        widget("/api/widget/login", body=["admin"], expect=400)
        admin("/api/settings", ["x"], expect=400)

        # Passwortwechsel meldet auch Widgets ab
        tok = widget("/api/widget/login", body={"username": "admin", "password": "adminadmin1"})["token"]
        widget("/api/widget/summary", token=tok)
        admin("/api/widget/days", {"days": 0})                             # auch unbegrenzte Zugänge
        assert admin("/api/widget/tokens")["tokens"][0]["expires"] is None
        admin("/api/account/password", {"current": "adminadmin1", "new": "adminadmin2"})
        widget("/api/widget/summary", token=tok, expect=401)
        events = {e["event"] for e in admin("/api/auth/log")["entries"]}
        assert {"widget_login", "widget_revoked"} <= events, events
        print("✓ Widget: Anmeldung, Kennzahlen, ausgeblendete Portfolios, Trennung der Benutzer, Widerruf, Abmelden")
    finally:
        proc.terminate()
        proc.wait(10)
    print("WIDGET-TEST OK")


if __name__ == "__main__":
    main()
