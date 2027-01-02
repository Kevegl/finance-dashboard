#!/usr/bin/env python3
"""Finanz-Dashboard – schlanker Server ohne externe Abhängigkeiten (nur Python 3.10+ stdlib).

Umgebungsvariablen:
  FD_HOST        (Standard 0.0.0.0)
  FD_PORT        (Standard 8080)
  FD_DATA_DIR    (Standard ./data)      – hier liegt die SQLite-Datenbank
  FD_BASE_CCY    (Standard CHF)         – Basiswährung des Dashboards
  Anmeldung: wird beim ersten Aufruf im Browser festgelegt (Passwort-Hash in der Datenbank). Dieser erste Benutzer
  ist Administrator; weitere Benutzer registrieren sich auf der Anmeldeseite und haben je eine eigene Datenbank.
  Passwort vergessen:  python3 server.py --reset-password   (setzt die Anmeldung des Administrators zurück)
  FD_CERT/FD_KEY                        – Pfad zu TLS-Zertifikat/Schlüssel -> HTTPS
  FD_PRICE_TTL   (Standard 14400 s)     – wie oft Kurse automatisch aktualisiert werden (Standard, solange unter
                                         Einstellungen → Allgemein kein Intervall gewählt ist)
  FD_REPO_DIR                           – Git-Repository der Installation (setzt install.sh) -> Updates im Dashboard
  FD_DOCKER=1                           – Docker-Image: meldet neue Releases, aktualisiert wird per docker pull
  FD_LOCAL=1                            – lokaler Betrieb über app/launcher.py (nur 127.0.0.1, ohne TLS,
                                          Updates über GitHub Releases, «Dashboard beenden»)
"""
import csv
import io
import base64
import binascii
import json
import os
import re
import secrets
import socketserver
import ssl
import sys
import threading
import time
import urllib.parse
from datetime import date
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import config
import importers
import local_update
from config import (APP_VERSION, COOKIE, CURRENCIES, DATA_DIR, DOCKER, LANGS, LOCAL, MAX_BODY, PF_KINDS, PRICE_TTL,
    SESSION_DAYS, STATIC, TLS_CERT, TLS_KEY)
from validate import BENCH_RX, check_entry, csv_text, fnum, import_problem, normalize_tx
from store import (current_db, current_uid, db_tx, ensure_asset, get_lang, get_setting, init_db, list_portfolios, make_backup,
    restore_backup, set_setting, spawn, tx_hash, use_user, user_context, with_hashes)
from muni import MUNI_SOURCES, muni_state, refresh_muni_rates, save_muni_rates
from auth import (SETUP_CODE_FILE, ServerBusy, TOTP_LOCK, _th, auth_configured, auth_log_summary,
    check_new_password, check_username, count_sessions, create_session, create_user, delete_user, find_user, hash_pw,
    list_users, log_auth, recovery_check, recovery_new, registration_open, rename_user, revoke_sessions,
    create_widget_token, list_widget_tokens, revoke_widget_tokens, widget_lookup, widget_revoke_token,
    widget_days, set_widget_days, WIDGET_FOREVER,
    session_lookup, setup_code, setup_code_clear, setup_code_ok, setup_code_pending, setup_code_required, totp_active,
    totp_match, totp_new_secret, totp_off, totp_uri, totp_verify_login, user_ids, verify_dummy, verify_pw)
from prices import PRICE_INTERVALS, price_ttl, refresh_prices, is_fund_name
from news import portfolio_news
from portfolio import benchmark_series, benchmark_state, compute_summary
from widget import overview, set_hidden_portfolios, set_hidden_pots, widget_summary
import backups
import networth
import taxreport
import pots
from uploads import parse_uploaded_files
from updates import HTTPD, local_update_checker, request_exit, request_update, update_status


def local_starter():
    """Womit der Benutzer das Dashboard wieder öffnet (Text nach «Dashboard beenden»)."""
    win, mac = sys.platform.startswith("win"), sys.platform == "darwin"
    if getattr(sys, "frozen", False):          # .exe/App: der Server läuft im selben Programm
        return "FinanzDashboard.exe" if win else "FinanzDashboard.app" if mac else "FinanzDashboard"
    return "start.bat" if win else "start.command" if mac else "start.sh"


def _no_nan(name):
    raise ValueError("Ungültige Anfrage")


FAILED = {}            # IP -> [Zeitpunkte fehlgeschlagener Anmeldungen]
FAILED_LOCK = threading.Lock()
BLOCK_LOGGED = {}      # IP -> Zeitpunkt des letzten Protokolleintrags «login_blocked»
SETUP_LOCK = threading.Lock()   # Ersteinrichtung: nur eine gleichzeitig
MAX_FAILS, FAIL_WINDOW = 5, 900   # 5 Fehlversuche in 15 Min. -> 15 Min. gesperrt
REGISTERED = {}        # IP -> [Zeitpunkte von Registrierungen]
MAX_REG, REG_WINDOW = 3, 3600     # höchstens 3 neue Konten pro Stunde und IP
_TRASH = {}            # Kennung -> zuletzt gelöschte Transaktionen für «Rückgängig» (nur im Arbeitsspeicher)
_TRASH_LOCK = threading.Lock()
TRASH_TTL = 600        # Sekunden


LOOP_SLEEP = 120                  # Hintergrund-Thread: alle 2 Min. prüfen, was fällig ist (Sicherung, Kurse, Steuerfüsse)


def background_refresher():
    while True:
        try:
            uids = user_ids()
        except Exception as e:  # noqa: BLE001
            print("Benutzerliste nicht lesbar:", e)
            uids = [0]
        for uid in uids:              # jeder Benutzer hat seine eigene Datenbank (Kurse, Steuerfüsse)
            with user_context(uid):
                try:
                    refresh_prices()
                except Exception as e:  # noqa: BLE001
                    print("Kurs-Aktualisierung fehlgeschlagen:", e)
                try:
                    backups.auto_backup()      # automatische Sicherung, wenn eine fällig ist
                except Exception as e:  # noqa: BLE001
                    print("Automatische Sicherung fehlgeschlagen:", e)
                for canton in MUNI_SOURCES:   # Steuerfüsse höchstens einmal täglich prüfen
                    try:
                        refresh_muni_rates(canton)
                    except Exception as e:  # noqa: BLE001
                        print("Steuerfüsse laden fehlgeschlagen:", e)
        time.sleep(LOOP_SLEEP)          # fällig ist ein Kurs erst nach seinem Intervall (prices.is_due)


MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
        ".ico": "image/x-icon", ".json": "application/json", ".webmanifest": "application/manifest+json"}


class Handler(BaseHTTPRequestHandler):
    server_version = "FinanceDashboard/1.0"
    timeout = 30

    def log_message(self, fmt, *args):
        if os.environ.get("FD_DEBUG"):
            super().log_message(fmt, *args)

    # --- Helfer
    def _pid(self, body=None):
        """Portfolio-ID aus Body (?) oder Query-String ?p=…; Fallback: erstes Portfolio. Beim Schreiben (body) gibt es
        keinen Fallback, wenn ein Portfolio genannt ist, das es nicht (mehr) gibt: sonst landen Daten im falschen."""
        raw = (body or {}).get("portfolio")
        named = raw not in (None, "")
        if not named:
            raw = (urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("p") or [None])[0]
        with db_tx() as con:
            if raw not in (None, ""):
                try:
                    r = con.execute("SELECT id FROM portfolios WHERE id=?", (int(raw),)).fetchone()
                    if r:
                        return r[0]
                except (ValueError, TypeError):
                    pass
            if named:
                raise ValueError("Portfolio nicht gefunden")
            return con.execute("SELECT id FROM portfolios ORDER BY sort, id LIMIT 1").fetchone()[0]

    def _token(self):
        c = SimpleCookie()
        try:
            c.load(self.headers.get("Cookie", ""))
        except Exception:  # noqa: BLE001
            return None
        return c[COOKIE].value if COOKIE in c else None

    def _cookie(self, token, max_age):
        secure = "; Secure" if TLS_CERT and TLS_KEY else ""
        return f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={max_age}{secure}"

    def _reserve_attempt(self):
        """Prüft die Sperre und zählt den Versuch im selben Schritt vorab als Fehlversuch (atomar, damit parallele
        Anfragen die Grenze von 5 Versuchen nicht umgehen). Gibt eine Marke zurück oder None, wenn gesperrt.
        Bei Erfolg gibt _release_attempt(marke) den Versuch wieder frei."""
        ip, now = self.client_address[0], time.time()
        with FAILED_LOCK:
            for k in [k for k, v in FAILED.items() if not v or now - v[-1] >= FAIL_WINDOW]:
                del FAILED[k]                      # abgelaufene Einträge anderer IPs aufräumen
            hits = [t for t in FAILED.get(ip, []) if now - t < FAIL_WINDOW]
            if len(hits) >= MAX_FAILS:
                FAILED[ip] = hits
                return None
            hits.append(now)
            FAILED[ip] = hits
            return now

    def _release_attempt(self, stamp):
        if stamp is None:
            return
        with FAILED_LOCK:
            hits = FAILED.get(self.client_address[0], [])
            if stamp in hits:
                hits.remove(stamp)

    def _register_fail(self):
        with FAILED_LOCK:
            FAILED.setdefault(self.client_address[0], []).append(time.time())

    def _blocked_reply(self):
        self._log("login_blocked")
        return self._send(429, {"error": "Zu viele Fehlversuche – bitte 15 Minuten warten."})

    def _send(self, code, body, ctype="application/json; charset=utf-8", extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False, default=list, allow_nan=False).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'")
        self.send_header("Cache-Control", "no-store" if ctype.startswith("application/json") else "no-cache")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, limit=MAX_BODY):
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = -1
        if n < 0:
            raise ValueError("Ungültige Anfrage")
        if n > limit:
            raise ValueError("Datei zu gross (max. 100 MB)" if limit == MAX_BODY else "Anfrage zu gross")
        raw = self.rfile.read(n) if n else b"{}"
        # NaN/Infinity sind kein gültiges JSON: gespeichert liessen sie spätere Antworten scheitern (allow_nan=False)
        body = json.loads(raw.decode("utf-8") or "{}", parse_constant=_no_nan)
        if not isinstance(body, dict):          # z.B. JSON-Liste: sonst AttributeError bei body.get() -> 500
            raise ValueError("Ungültige Anfrage")
        return body

    PUBLIC = {"/api/auth/status", "/api/login", "/api/setup", "/api/health", "/api/recovery", "/api/register",
              "/api/widget/login", "/api/widget/summary", "/api/widget/logout"}

    def _log(self, event):
        if event == "login_blocked":     # während einer Sperre nur ein Eintrag pro Sperrfenster (kein Verdrängen)
            ip, now = self.client_address[0], time.time()
            with FAILED_LOCK:
                if now - BLOCK_LOGGED.get(ip, 0) < FAIL_WINDOW:
                    return
                BLOCK_LOGGED[ip] = now
        log_auth(event, self.client_address[0], self.headers.get("User-Agent", ""))

    def _fail(self, status, msg, event=None, counted=False):
        """Fehlversuch: zählt zur Sperre (5 in 15 Min.), optional ins Protokoll, kurze Verzögerung.
        counted=True: der Versuch wurde schon per _reserve_attempt gezählt."""
        if not counted:
            self._register_fail()
        if event:
            self._log(event)
        time.sleep(1)
        return self._send(status, {"error": msg})

    def _reserve_registration(self):
        ip, now = self.client_address[0], time.time()
        with FAILED_LOCK:
            for k in [k for k, v in REGISTERED.items() if not v or now - v[-1] >= REG_WINDOW]:
                del REGISTERED[k]
            hits = [t for t in REGISTERED.get(ip, []) if now - t < REG_WINDOW]
            if len(hits) >= MAX_REG:
                return False
            REGISTERED[ip] = hits + [now]
            return True

    def _admin_only(self):
        """Nur der Administrator (erster Benutzer) darf Updates, Benutzerverwaltung und «Dashboard beenden»."""
        if current_uid() != 0:
            self._send(403, {"error": "Das darf nur der Administrator."})
            return False
        return True

    def _local_host_ok(self):
        """Lokaler Betrieb: nur Aufrufe über 127.0.0.1/localhost annehmen. Schützt vor DNS-Rebinding (eine fremde
        Webseite lässt ihren Namen auf 127.0.0.1 zeigen und spricht so das Dashboard an, z.B. vor der Ersteinrichtung,
        die lokal keinen Einrichtungscode braucht)."""
        port = self.server.server_address[1]
        host = (self.headers.get("Host") or "").strip().lower()
        return host in {f"127.0.0.1:{port}", f"localhost:{port}", f"[::1]:{port}"}

    def _guard(self, path):
        if LOCAL and not self._local_host_ok():
            self._send(421, {"error": "Unbekannter Hostname – bitte über http://127.0.0.1 öffnen."})
            return False
        if self.command in ("POST", "PUT", "DELETE"):
            # Schutz vor Cross-Site-Requests: nur JSON von der eigenen Seite akzeptieren
            if not (self.headers.get("Content-Type") or "").startswith("application/json") and self.command != "DELETE":
                self._send(415, {"error": "Nur JSON erlaubt"})
                return False
            origin = self.headers.get("Origin")
            if origin and urllib.parse.urlparse(origin).netloc != self.headers.get("Host"):
                self._send(403, {"error": "Fremde Herkunft"})
                return False
        self.user, self.session = None, None
        use_user(0)              # Standard: Hauptdatenbank; nach der Anmeldung die Datenbank des Benutzers
        if not path.startswith("/api/") or path in self.PUBLIC:
            return True
        if not auth_configured():
            self._send(401, {"error": "setup_required", "setup_code": setup_code_pending()})
            return False
        self.session = session_lookup(self._token())
        if not self.session:
            self._send(401, {"error": "login_required"})
            return False
        self.user = self.session[1]
        use_user(self.session[0])
        return True

    def _auth_api(self, path, body):
        """Öffentliche Endpunkte für Ersteinrichtung und Anmeldung."""
        if path == "/api/setup":
            with SETUP_LOCK:          # zwei gleichzeitige Einrichtungen: nur die erste gewinnt
                if auth_configured():
                    return self._send(409, {"error": "Das Dashboard ist bereits eingerichtet."})
                user = check_username(str(body.get("username") or "").strip()[:40] or "admin")
                check_new_password(body.get("password"))
                if find_user(user) is not None:
                    return self._send(409, {"error": "Dieser Benutzername ist bereits vergeben."})
                stamp = None
                if setup_code_required():
                    stamp = self._reserve_attempt()
                    if stamp is None:
                        return self._blocked_reply()
                    if not setup_code_ok(body.get("setup_code")):
                        return self._fail(403, "Der Einrichtungscode ist falsch.", "setup_fail", counted=True)
                set_setting("auth_user", user)
                set_setting("auth_hash", hash_pw(body["password"]))
                self._release_attempt(stamp)
                setup_code_clear()
                code = recovery_new()
                if body.get("lang") in LANGS:
                    set_setting("lang", body["lang"])
                token = create_session(user)
            self._log("setup")
            return self._send(200, {"ok": True, "user": user, "recovery_code": code},
                              extra={"Set-Cookie": self._cookie(token, SESSION_DAYS * 86400)})
        if path in ("/api/login", "/api/widget/login"):
            stamp = self._reserve_attempt()
            if stamp is None:
                return self._blocked_reply()
            uid = find_user(body.get("username")) if auth_configured() else None
            if uid is not None:
                use_user(uid)                                   # Prüfung und Protokoll in der Datenbank des Benutzers
            ok = (verify_pw(body.get("password") or "", get_setting("auth_hash") or "") if uid is not None
                  else verify_dummy(body.get("password") or ""))
            if not ok:
                return self._fail(401, "Benutzername oder Passwort falsch.", "login_fail", counted=True)
            if totp_active():
                if not str(body.get("code") or "").strip():
                    self._release_attempt(stamp)                        # zählt nicht als Fehlversuch
                    return self._send(401, {"error": "totp_required"})
                if not totp_verify_login(body.get("code")):
                    return self._fail(401, "Der Code aus der Authenticator-App ist falsch.", "totp_fail", counted=True)
            self._release_attempt(stamp)
            if path == "/api/widget/login":
                # Widget-Zugang: Token nur zum Lesen der Kennzahlen, kein Cookie, keine Sitzung
                token, expires = create_widget_token(body.get("name"))
                self._log("widget_login")
                return self._send(200, {"ok": True, "token": token,              # expires null = unbegrenzt
                                        "expires": None if expires is None else int(expires),
                                        "user": get_setting("auth_user")})
            token = create_session(get_setting("auth_user"))
            self._log("login_ok")
            return self._send(200, {"ok": True, "lang": get_lang(), "news": get_setting("news", "1") == "1"},
                              extra={"Set-Cookie": self._cookie(token, SESSION_DAYS * 86400)})
        if path == "/api/register":
            if not auth_configured():
                return self._send(409, {"error": "Das Dashboard ist noch nicht eingerichtet."})
            if not registration_open():
                return self._send(403, {"error": "Die Registrierung ist ausgeschaltet."})
            check_username(body.get("username"))
            check_new_password(body.get("password"))
            if find_user(body.get("username")) is not None:
                raise ValueError("Dieser Benutzername ist bereits vergeben.")
            if not self._reserve_registration():
                return self._send(429, {"error": "Zu viele neue Konten – bitte später erneut versuchen."})
            lang = body.get("lang") if body.get("lang") in LANGS else None
            uid, code = create_user(body.get("username"), body["password"], lang)
            use_user(uid)
            self._log("register")
            token = create_session(get_setting("auth_user"))
            return self._send(200, {"ok": True, "user": get_setting("auth_user"), "recovery_code": code},
                              extra={"Set-Cookie": self._cookie(token, SESSION_DAYS * 86400)})
        if path == "/api/recovery":
            stamp = self._reserve_attempt()
            if stamp is None:
                return self._blocked_reply()
            name = str(body.get("username") or "").strip()
            uid = (find_user(name) if name else 0) if auth_configured() else None
            if uid is not None:
                use_user(uid)
            if uid is None:
                verify_dummy(str(body.get("code") or ""))
            if uid is None or not recovery_check(body.get("code")):
                return self._fail(401, "Benutzername oder Wiederherstellungscode falsch." if name
                                  else "Der Wiederherstellungscode ist falsch.", "recovery_fail", counted=True)
            self._release_attempt(stamp)
            check_new_password(body.get("password"))
            set_setting("auth_hash", hash_pw(body["password"]))
            revoke_sessions()
            totp_off()
            code = recovery_new()
            token = create_session(get_setting("auth_user"))
            self._log("recovery_used")
            return self._send(200, {"ok": True, "recovery_code": code},
                              extra={"Set-Cookie": self._cookie(token, SESSION_DAYS * 86400)})
        if path == "/api/widget/summary":
            return self._send(405, {"error": "Nur GET erlaubt"})
        if path == "/api/widget/logout":
            # Abmelden im Widget-Skript: das eigene Token sofort ungültig machen (nicht erst nach 30 Tagen)
            auth = self.headers.get("Authorization") or ""
            revoked = widget_revoke_token(auth[7:].strip()) if auth.startswith("Bearer ") else None
            if revoked is not None:
                use_user(revoked)
                self._log("widget_revoked")
            return self._send(200, {"ok": True})
        return None

    # --- Routing
    GET_ROUTES = {
        "/api/summary": "_get_summary",
        "/api/transactions": "_get_transactions",
        "/api/health": "_get_health",
        "/api/auth/status": "_get_auth_status",
        "/api/settings": "_get_settings",
        "/api/auth/log": "_get_auth_log",
        "/api/news": "_get_news",
        "/api/update/status": "_get_update_status",
        "/api/export.csv": "_get_export_csv",
        "/api/plan": "_get_plan",
        "/api/muni-rates": "_get_muni_rates",
        "/api/portfolios": "_get_portfolios",
        "/api/backup": "_get_backup",
        "/api/users": "_get_users",
        "/api/widget/summary": "_get_widget_summary",
        "/api/widget/tokens": "_get_widget_tokens",
        "/api/overview": "_get_overview",
        "/api/tax": "_get_tax",
        "/api/networth": "_get_networth",
        "/api/backups": "_get_backups",
        "/api/backups/download": "_get_backups_download",
    }

    POST_ROUTES = {
        "/api/logout": "_post_logout",
        "/api/import/preview": "_post_import",
        "/api/import/commit": "_post_import",
        "/api/transactions": "_post_transactions",
        "/api/transactions/delete": "_post_transactions_delete",
        "/api/transactions/undo": "_post_transactions_undo",
        "/api/transactions/account": "_post_transactions_account",
        "/api/plan": "_post_plan",
        "/api/muni-rates": "_post_muni_rates",
        "/api/muni-rates/refresh": "_post_muni_rates_refresh",
        "/api/muni-rates/auto": "_post_muni_rates_auto",
        "/api/settings": "_post_settings",
        "/api/portfolios": "_post_portfolios",
        "/api/portfolios/kind": "_post_portfolios_kind",
        "/api/portfolios/rename": "_post_portfolios_rename",
        "/api/portfolios/delete": "_post_portfolios_delete",
        "/api/restore": "_post_restore",
        "/api/transactions/delete-source": "_post_transactions_delete_source",
        "/api/refresh": "_post_refresh",
        "/api/update/request": "_post_update_request",
        "/api/local/quit": "_post_local_quit",
        "/api/account/password": "_post_account",
        "/api/account/totp/start": "_post_account",
        "/api/account/totp/confirm": "_post_account",
        "/api/account/totp/disable": "_post_account",
        "/api/account/recovery/new": "_post_account",
        "/api/account/logout-others": "_post_account",
        "/api/users/delete": "_post_users_delete",
        "/api/users/registration": "_post_users_registration",
        "/api/widget/tokens/delete": "_post_widget_tokens_delete",
        "/api/widget/days": "_post_widget_days",
        "/api/overview/hidden": "_post_overview_hidden",
        "/api/tax/config": "_post_tax",
        "/api/tax/kursliste": "_post_tax",
        "/api/tax/kursliste/delete": "_post_tax",
        "/api/pots": "_post_pots",
        "/api/pots/update": "_post_pots",
        "/api/pots/delete": "_post_pots",
        "/api/pots/order": "_post_pots",
        "/api/pots/move": "_post_pots",
        "/api/pots/move/delete": "_post_pots",
        "/api/networth": "_post_networth",
        "/api/networth/update": "_post_networth",
        "/api/networth/delete": "_post_networth",
        "/api/networth/value": "_post_networth",
        "/api/networth/value/delete": "_post_networth",
        "/api/backups/settings": "_post_backups",
        "/api/backups/run": "_post_backups",
        "/api/backups/restore": "_post_backups",
        "/api/backups/delete": "_post_backups",
    }

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if not self._guard(path):
            return
        try:
            fn = self.GET_ROUTES.get(path)
            if fn:
                return getattr(self, fn)(path)
            return self._static(path)
        except Exception as e:  # noqa: BLE001
            return self._send(500, {"error": str(e)})

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if not self._guard(path):
            return
        # Ausserhalb von /api/ prüft _guard keine Anmeldung – dort gibt es kein POST, also nichts einlesen
        if not path.startswith("/api/"):
            return self._send(404, {"error": "nicht gefunden"})
        try:
            # ohne Anmeldung (Login, Einrichtung) nur kleine Anfragen annehmen
            body = self._json(64 * 1024 if path in self.PUBLIC else MAX_BODY)
            res = self._auth_api(path, body)
            if res is not None or path in self.PUBLIC:
                return res
            fn = self.POST_ROUTES.get(path)
            if fn:
                return getattr(self, fn)(path, body)
            return self._send(404, {"error": "nicht gefunden"})
        except ServerBusy:
            return self._send(503, {"error": "Zu viele gleichzeitige Anmeldeversuche – bitte kurz warten."})
        except importers.ImportErrorDetail as e:
            return self._send(422, {"error": str(e)})
        except (ValueError, KeyError) as e:
            return self._send(400, {"error": str(e)})
        except Exception as e:  # noqa: BLE001
            return self._send(500, {"error": str(e)})

    def do_PUT(self):
        path = urllib.parse.urlparse(self.path).path
        if not self._guard(path):
            return
        mt = re.match(r"^/api/transactions/(\d+)$", path)
        if mt:
            try:
                return self._edit_tx(int(mt.group(1)), self._json())
            except (ValueError, KeyError) as e:
                return self._send(400, {"error": str(e)})
            except Exception as e:  # noqa: BLE001
                return self._send(500, {"error": str(e)})
        m = re.match(r"^/api/assets/(.+)$", path)
        if not m:
            return self._send(404, {"error": "nicht gefunden"})
        try:
            sym = urllib.parse.unquote(m.group(1))
            b = self._json()
            mp = fnum(b.get("manual_price"), None)
            if mp is not None and mp < 0:
                raise ValueError("Ungültige Zahl")
            # Wunschanzahl (Ziel) gilt pro Portfolio; leer oder 0 = kein Ziel
            has_target = "target_qty" in b
            tq = fnum(b.get("target_qty"), None) if has_target else None
            if tq is not None and tq < 0:
                raise ValueError("Ungültige Zahl")
            pid = self._pid(b) if has_target else None
            with db_tx() as con:
                con.execute("UPDATE assets SET name=?, ticker=?, manual_price=?, asset_class=?, news_query=? WHERE symbol=?",
                            (b.get("name", ""), (b.get("ticker") or "").strip(), mp,
                             b.get("asset_class", "etf"), (b.get("news_query") or "").strip()[:80], sym))
                if has_target:
                    if tq:
                        con.execute("INSERT OR REPLACE INTO targets(portfolio_id, symbol, quantity) VALUES (?,?,?)",
                                    (pid, sym, tq))
                    else:
                        con.execute("DELETE FROM targets WHERE portfolio_id=? AND symbol=?", (pid, sym))
            spawn(refresh_prices)
            return self._send(200, {"ok": True})
        except Exception as e:  # noqa: BLE001
            return self._send(400, {"error": str(e)})

    def do_DELETE(self):
        path = urllib.parse.urlparse(self.path).path
        if not self._guard(path):
            return
        m = re.match(r"^/api/transactions/(\d+)$", path)
        if not m:
            return self._send(404, {"error": "nicht gefunden"})
        try:
            with db_tx() as con:
                n, undo = self._delete_txs(con, "id=?", [int(m.group(1))])
        except Exception as e:  # noqa: BLE001
            return self._send(500, {"error": str(e)})
        return self._send(200, {"ok": True, "deleted": n, "undo": undo})

    # --- GET-/POST-Endpunkte (über GET_ROUTES/POST_ROUTES aufgerufen)
    def _get_summary(self, path):
        s = compute_summary(self._pid())
        s["benchmark"] = benchmark_series(s["history"][0][0]) if s["history"] else None
        return self._send(200, s)

    def _get_networth(self, path):
        with db_tx() as con:
            return self._send(200, networth.state(con))

    def _post_networth(self, path, body):
        """Nettovermögen: Posten ausserhalb der Portfolios anlegen, ändern, löschen und neue Stände erfassen."""
        res = {"ok": True}
        with db_tx() as con:
            if path == "/api/networth":
                res["id"] = networth.create(con, body)
            elif path == "/api/networth/update":
                networth.update(con, body)
            elif path == "/api/networth/delete":
                networth.delete(con, body)
            elif path == "/api/networth/value":
                networth.add_value(con, body)
            else:
                networth.delete_value(con, body)
            res["networth"] = networth.state(con)
        return self._send(200, res)

    def _get_backups(self, path):
        return self._send(200, dict(backups.get_config(), backups=backups.list_backups(),
                                    folder=str(backups.backup_dir())))

    def _get_backups_download(self, path):
        name = (urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("name") or [""])[0]
        try:
            data = json.dumps(backups.read_backup(name), ensure_ascii=False, separators=(",", ":"))
        except ValueError as e:
            return self._send(400, {"error": str(e)})
        fname = name[:-3]                                          # ohne .gz: direkt wiederherstellbar
        return self._send(200, data, "application/json; charset=utf-8",
                          extra={"Content-Disposition": f'attachment; filename="{fname}"'})

    def _post_backups(self, path, body):
        """Automatische Sicherungen: Rhythmus und Anzahl, jetzt sichern, wiederherstellen, löschen."""
        res = {}
        if path == "/api/backups/settings":
            backups.set_config(body.get("mode"), body.get("keep"))
        elif path == "/api/backups/run":
            res["name"] = backups.write_backup("manuell")
        elif path == "/api/backups/restore":
            data = backups.read_backup(body.get("name"))
            backups.write_backup("vor-wiederherstellung")
            res["counts"] = restore_backup(data)
            spawn(refresh_prices)
        else:
            backups.delete_backup(body.get("name"))
        return self._send(200, dict(res, **backups.get_config(), backups=backups.list_backups(),
                                    folder=str(backups.backup_dir())))

    def _get_transactions(self, path):
        with db_tx() as con:
            rows = [dict(r) for r in con.execute(
                "SELECT id,date,type,asset,quantity,price,currency,fee,total,source,note,COALESCE(account,'') AS account "
                "FROM transactions WHERE portfolio_id=? ORDER BY date DESC, id DESC", (self._pid(),))]
        return self._send(200, rows)

    def _get_health(self, path):
        return self._send(200, {"ok": True, "app": "finance-dashboard", "local": LOCAL})

    def _get_auth_status(self, path):
        sess = session_lookup(self._token()) if auth_configured() else None
        if sess:
            use_user(sess[0])                     # Sprache/News des angemeldeten Benutzers
        return self._send(200, {"setup_required": not auth_configured(), "setup_code": setup_code_pending(),
                                "authenticated": bool(sess), "user": sess[1] if sess else None, "lang": get_lang(),
                                "news": get_setting("news", "1") == "1",
                                "registration": auth_configured() and registration_open()})

    def _get_settings(self, path):
        with db_tx() as con:
            n_tx = con.execute("SELECT COUNT(*) FROM transactions").fetchone()[0]
            bench = get_setting("benchmark", "") or ""
            bench_state = benchmark_state(con, bench)
        admin = current_uid() == 0
        return self._send(200, {"title": get_setting("title", "Portfolio"), "user": self.user, "base": config.BASE,
                                "admin": admin, "registration": registration_open() if admin else None,
                                "currencies": CURRENCIES, "sessions": count_sessions(), "transactions": n_tx,
                                "totp": totp_active(),
                                "totp_pending": bool(get_setting("auth_totp_pending")),
                                "recovery": bool(get_setting("auth_recovery_hash")), "https": bool(TLS_CERT and TLS_KEY),
                                "price_ttl_h": round(price_ttl() / 3600, 1),
                                "price_interval": round(price_ttl() / 60), "price_intervals": PRICE_INTERVALS,
                                "price_default": round(PRICE_TTL / 60),
                                "lang": get_lang(), "news": get_setting("news", "1") == "1",
                                "benchmark": bench, "benchmark_state": bench_state,
                                "local": {"data_dir": str(DATA_DIR), "version": APP_VERSION,
                                          "starter": local_starter()} if LOCAL and admin else None})

    def _get_auth_log(self, path):
        return self._send(200, auth_log_summary(self.session[2] if self.session else None))

    def _get_widget_summary(self, path):
        """Kennzahlen für das Widget. Nur mit Widget-Token im Header «Authorization: Bearer …» (ohne Cookie):
        ein gestohlenes Widget-Token öffnet sonst nichts, und eine fremde Webseite kommt mangels Cookie nicht dran."""
        auth = self.headers.get("Authorization") or ""
        found = widget_lookup(auth[7:].strip()) if auth.startswith("Bearer ") and auth_configured() else None
        if found is None:
            time.sleep(0.2)
            return self._send(401, {"error": "widget_login_required"})
        use_user(found[0])
        out = widget_summary()
        out["valid_until"] = None if found[1] is None else int(found[1])   # Gültigkeit kann sich ändern
        return self._send(200, out)

    def _get_overview(self, path):
        return self._send(200, overview())

    def _post_overview_hidden(self, path, body):
        ids = body.get("hidden")
        pots = body.get("pots")
        if not isinstance(ids, list) or not isinstance(pots, (list, type(None))):
            raise ValueError("Ungültige Auswahl")
        out = {"hidden": set_hidden_portfolios(ids)}
        if pots is not None:
            out["pots"] = set_hidden_pots(pots)
        return self._send(200, out)

    def _get_tax(self, path):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        return self._send(200, taxreport.build((q.get("year") or [None])[0], (q.get("who") or ["me"])[0]))

    def _post_tax(self, path, body):
        if path == "/api/tax/config":
            taxreport.update_cfg(body)
            return self._send(200, {"ok": True})
        if path == "/api/tax/kursliste/delete":
            taxreport.delete_list(int(body.get("year") or 0))
            return self._send(200, {"ok": True})
        try:
            data = base64.b64decode(body.pop("data", "") or "", validate=True)
        except (binascii.Error, TypeError):
            raise ValueError("Ungültige Datei")
        return self._send(200, taxreport.upload_list(data, body.get("name")))

    def _widget_tokens(self):
        tokens = list_widget_tokens()
        for t in tokens:
            if t["expires"] >= WIDGET_FOREVER:
                t["expires"] = None                     # unbegrenzt gültig
        return tokens

    def _get_widget_tokens(self, path):
        return self._send(200, {"tokens": self._widget_tokens(), "days": widget_days()})

    def _post_widget_days(self, path, body):
        days = set_widget_days(body.get("days"))
        return self._send(200, {"ok": True, "days": days, "tokens": self._widget_tokens()})

    def _post_widget_tokens_delete(self, path, body):
        tid = body.get("id")
        revoke_widget_tokens(None if tid in (None, "", "all") else int(tid))
        self._log("widget_revoked")
        return self._send(200, {"ok": True, "tokens": self._widget_tokens()})

    def _get_users(self, path):
        if not self._admin_only():
            return None
        return self._send(200, {"users": list_users(), "registration": registration_open()})

    def _post_users_delete(self, path, body):
        if not self._admin_only():
            return None
        delete_user(int(body.get("id") or 0))
        self._log("user_deleted")
        return self._send(200, {"ok": True})

    def _post_users_registration(self, path, body):
        if not self._admin_only():
            return None
        set_setting("registration", "1" if body.get("enabled") else "0", main=True)
        return self._send(200, {"ok": True, "registration": registration_open()})

    def _get_news(self, path):
        if get_setting("news", "1") != "1":
            return self._send(200, {"items": [], "enabled": False})
        force = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("force") == ["1"]
        return self._send(200, {"items": portfolio_news(self._pid(), get_lang(), force), "enabled": True})

    def _get_update_status(self, path):
        if not self._admin_only():
            return None
        st = update_status()
        if urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("log") != ["1"]:
            st.pop("log", None)
        return self._send(200, st)

    def _get_export_csv(self, path):
        return self._export_csv(self._pid())

    def _get_plan(self, path):
        # Profil der Ansicht «Spartipps & Vorsorge»
        try:
            plan = json.loads(get_setting("plan", "{}"))
        except ValueError:
            plan = {}
        return self._send(200, plan if isinstance(plan, dict) else {})

    def _get_muni_rates(self, path):
        # Gemeindesteuerfüsse {Kanton: {Jahr: {Gemeinde: [...]}}} + Herkunft
        return self._send(200, muni_state())

    def _get_portfolios(self, path):
        return self._send(200, list_portfolios())

    def _get_backup(self, path):
        data = json.dumps(make_backup(), ensure_ascii=False, separators=(",", ":"))
        fname = f"finanz-dashboard-sicherung_{date.today().isoformat()}.json"
        return self._send(200, data, "application/json; charset=utf-8",
                          extra={"Content-Disposition": f'attachment; filename="{fname}"'})

    def _post_account(self, path, body):
        """Konto: Passwort, Zwei-Faktor, Wiederherstellungscode, andere Sitzungen abmelden."""
        stamp = None
        if path in ("/api/account/password", "/api/account/totp/start", "/api/account/totp/confirm",
                    "/api/account/totp/disable", "/api/account/recovery/new"):
            stamp = self._reserve_attempt()
            if stamp is None:
                return self._send(429, {"error": "Zu viele Fehlversuche – bitte 15 Minuten warten."})
        if path in ("/api/account/password", "/api/account/totp/start", "/api/account/totp/disable", "/api/account/recovery/new"):
            pw = body.get("current") if path == "/api/account/password" else body.get("password")
            if not verify_pw(pw or "", get_setting("auth_hash")):
                return self._fail(403, "Das aktuelle Passwort ist falsch.", "password_fail", counted=True)
            self._release_attempt(stamp)
            stamp = None
        if path == "/api/account/totp/start":
            if totp_active():
                return self._send(409, {"error": "Die Zwei-Faktor-Anmeldung ist bereits eingeschaltet."})
            secret = totp_new_secret()
            set_setting("auth_totp_pending", secret)
            return self._send(200, {"secret": secret, "uri": totp_uri(get_setting("auth_user"), secret)})
        if path == "/api/account/totp/confirm":
            pending = get_setting("auth_totp_pending")
            with TOTP_LOCK:
                step = totp_match(pending, body.get("code"))
                if not pending or step is None:
                    return self._fail(400, "Der Code aus der Authenticator-App ist falsch.", counted=True)
                self._release_attempt(stamp)
                set_setting("auth_totp_secret", pending)
                set_setting("auth_totp_last", str(step))
                set_setting("auth_totp_pending", None)
            self._log("totp_on")
            return self._send(200, {"ok": True})
        if path == "/api/account/totp/disable":
            if not totp_active() or not totp_verify_login(body.get("code")):
                return self._fail(403, "Der Code aus der Authenticator-App ist falsch.", "totp_fail")
            totp_off()
            self._log("totp_off")
            return self._send(200, {"ok": True})
        if path == "/api/account/recovery/new":
            code = recovery_new()
            self._log("recovery_new")
            return self._send(200, {"recovery_code": code})
        if path == "/api/account/password":
            if body.get("new"):
                check_new_password(body["new"])
            user = (body.get("username") or "").strip()[:40]
            if user and user != get_setting("auth_user"):
                rename_user(current_uid(), user)
            if body.get("new"):
                set_setting("auth_hash", hash_pw(body["new"]))
                revoke_sessions(keep_token=self._token())
                self._log("password_changed")
            return self._send(200, {"ok": True, "user": get_setting("auth_user")})
        if path == "/api/account/logout-others":
            revoke_sessions(keep_token=self._token())
            self._log("logout_others")
            return self._send(200, {"ok": True})
        return self._send(404, {"error": "nicht gefunden"})

    def _post_logout(self, path, body):
        tok = self._token()
        if tok:
            with db_tx(main=True) as con:
                con.execute("DELETE FROM sessions WHERE token_hash=?", (_th(tok),))
                con.execute("DELETE FROM user_sessions WHERE token_hash=?", (_th(tok),))
        return self._send(200, {"ok": True}, extra={"Set-Cookie": self._cookie("", 0)})

    def _post_import(self, path, body):
        return self._import(body, commit=path.endswith("commit"))

    def _post_transactions(self, path, body):
        return self._add_manual(body)

    def _post_transactions_delete(self, path, body):
        ids = [int(i) for i in body.get("ids", [])]
        if not ids:
            raise ValueError("Keine Transaktionen ausgewählt")
        with db_tx() as con:
            n, undo = self._delete_txs(con, "id IN (SELECT value FROM json_each(?))", [json.dumps(ids)])
        return self._send(200, {"deleted": n, "undo": undo})

    def _post_transactions_undo(self, path, body):
        """Zuletzt gelöschte Transaktionen wiederherstellen (kurz nach dem Löschen, siehe _delete_txs)."""
        token = str(body.get("undo") or "")
        with _TRASH_LOCK:
            item = _TRASH.get(token)
            if not item or item["db"] != str(current_db()) or time.time() - item["at"] > TRASH_TTL:
                raise ValueError("Rückgängig machen ist nicht mehr möglich")
            del _TRASH[token]
        n = 0
        with db_tx() as con:
            have = {r[0] for r in con.execute("SELECT id FROM portfolios")}
            for table in ("assets", "transactions", "targets"):
                for r in item[table]:
                    if table != "assets" and r["portfolio_id"] not in have:
                        continue                 # Portfolio inzwischen gelöscht
                    cur = con.execute(f"INSERT OR IGNORE INTO {table} ({','.join(r)}) VALUES ({','.join('?' * len(r))})",
                                      list(r.values()))
                    n += cur.rowcount if table == "transactions" else 0
            self._cleanup_assets(con)
        spawn(refresh_prices)
        return self._send(200, {"restored": n})

    def _post_transactions_account(self, path, body):
        """Ausgewählte Transaktionen eines 3a-Portfolios einem Konto zuordnen (leer = Konto nach Quelle)."""
        ids = [int(i) for i in body.get("ids", [])]
        if not ids:
            raise ValueError("Keine Transaktionen ausgewählt")
        account = self._clean_account(body.get("account"))
        pid = self._pid(body)
        with db_tx() as con:
            n = 0
            for i in ids:
                n += self._set_account(con, pid, i, account)
        return self._send(200, {"updated": n})

    @staticmethod
    def _auto_accounts(con, pid, groups):
        """Säule 3a: jeder Report (CSV-Datei, ZIP bzw. Auswahl von PDF-Belegen) enthält genau ein Konto.

        Stehen seine Buchungen schon bei einem benannten Konto (z.B. neuerer Export desselben Kontos), gilt dieses
        Konto (erkannt). Sonst fragt der Import-Dialog nach; Vorschlag ist das einzige Konto desselben Anbieters, das
        vor dem Report endet (neue Belege), oder ein neues Konto «<Anbieter> 1», «<Anbieter> 2» … (älteste zuerst). Früher ohne Konto importierte Buchungen der Datei ordnet der Import
        danach dem gewählten Konto zu. Rückgabe: ({Datei: Konto}, {erkannte Dateien})."""
        have, count = {}, {}
        for h, a in con.execute("SELECT hash, COALESCE(account,'') FROM transactions WHERE portfolio_id=?", (pid,)):
            have[h] = a
            if a:
                count[a] = count.get(a, 0) + 1
        used, out, known = set(count), {}, set()
        span = {}                # Konto -> (Quellen, letztes Datum) für den Vorschlag bei neuen Belegen
        for a, src, last in con.execute("SELECT account, source, MAX(date) FROM transactions WHERE portfolio_id=? "
                                        "AND COALESCE(account,'')<>'' GROUP BY account, source", (pid,)):
            s, d = span.get(a, (set(), ""))
            span[a] = (s | {src}, max(d, last))
        for g, txs in sorted(groups.items(), key=lambda kv: min(t["date"] for t in kv[1])):
            best, best_n = None, 0
            for a in sorted(count):
                n = sum(1 for h in with_hashes([dict(t, account=a) for t in txs]) if have.get(h["hash"]) == a)
                if n > best_n and (2 * n >= len(txs) or n >= 0.9 * count[a]):
                    best, best_n = a, n
            first = min(t["date"] for t in txs)
            # nichts bekannt, aber genau ein Konto desselben Anbieters endet vorher: wohl neue Belege dieses Kontos
            cont = [a for a, (s, last) in span.items() if txs[0]["source"] in s and last < first]
            if best:
                known.add(g)
            elif len(cont) == 1 and cont[0] not in out.values():
                best = cont[0]
            else:
                base = re.sub(r"\s*3a\s*$", "", txs[0]["source"]).strip() or "3a"
                k = 1
                while f"{base} {k}" in used:
                    k += 1
                best = f"{base} {k}"
            used.add(best)
            out[g] = best
        return out, known

    @staticmethod
    def _clean_account(v):
        return re.sub(r"\s+", " ", str(v or "")).strip()[:40]

    @staticmethod
    def _set_account(con, pid, tx_id, account):
        """Konto einer Transaktion ändern. Der Import-Hash wird mit dem Konto neu berechnet, damit ein späterer
        Import derselben Datei mit diesem Kontonamen die Buchung als vorhanden erkennt."""
        row = con.execute("SELECT * FROM transactions WHERE id=? AND portfolio_id=?", (tx_id, pid)).fetchone()
        if not row:
            return 0
        t = dict(row)
        if (t.get("account") or "") == account:
            return 0
        t["account"] = account
        taken = {r[0] for r in con.execute("SELECT hash FROM transactions WHERE portfolio_id=? AND id<>?",
                                           (pid, tx_id))}
        n = 0
        while tx_hash(t, n) in taken:
            n += 1
        con.execute("UPDATE transactions SET account=?, hash=? WHERE id=?", (account, tx_hash(t, n), tx_id))
        return 1

    def _post_plan(self, path, body):
        if not isinstance(body, dict):
            raise ValueError("Ungültige Daten")
        data = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
        if len(data) > 20000:
            raise ValueError("Daten zu gross")
        set_setting("plan", data)
        return self._send(200, {"ok": True})

    def _post_muni_rates(self, path, body):
        save_muni_rates(body)
        return self._send(200, muni_state())

    def _post_muni_rates_refresh(self, path, body):
        # jetzt beim Kanton prüfen
        refresh_muni_rates(str(body.get("canton") or "ZH"), force=bool(body.get("force")))
        return self._send(200, muni_state())

    def _post_muni_rates_auto(self, path, body):
        set_setting("muni_auto", "1" if body.get("enabled") else "0")
        return self._send(200, muni_state())

    def _post_settings(self, path, body):
        title = (body.get("title") or "").strip()[:60] or "Portfolio"
        base = (body.get("base") or config.BASE).upper()
        if base not in CURRENCIES:
            raise ValueError("Unbekannte Währung")
        changed = base != config.BASE
        lang = body.get("lang") if body.get("lang") in LANGS else get_lang()
        news = "1" if body.get("news", get_setting("news", "1") == "1") else "0"
        old_bench = bench = get_setting("benchmark", "") or ""
        if "benchmark" in body:                  # Vergleichsindex (Yahoo-Ticker), leer = keiner
            bench = str(body.get("benchmark") or "").strip()
            if bench and not BENCH_RX.match(bench):
                raise ValueError("Ungültiger Ticker für den Vergleichsindex")
        interval = get_setting("price_interval", "") or ""
        if "price_interval" in body:             # Kursaktualisierung in Minuten (15/30/60/240)
            try:
                minutes = int(body.get("price_interval") or 0)
            except (TypeError, ValueError):
                minutes = -1
            if minutes not in PRICE_INTERVALS and minutes != round(PRICE_TTL / 60):
                raise ValueError("Ungültiges Intervall für die Kursaktualisierung")
            interval = str(minutes) if minutes in PRICE_INTERVALS else ""
        with db_tx() as con:
            con.execute("INSERT OR REPLACE INTO settings(key,value) VALUES ('price_interval',?)", (interval,))
            con.execute("INSERT OR REPLACE INTO settings(key,value) VALUES ('title',?)", (title,))
            con.execute("INSERT OR REPLACE INTO settings(key,value) VALUES ('base_ccy',?)", (base,))
            con.execute("INSERT OR REPLACE INTO settings(key,value) VALUES ('lang',?)", (lang,))
            con.execute("INSERT OR REPLACE INTO settings(key,value) VALUES ('news',?)", (news,))
            con.execute("INSERT OR REPLACE INTO settings(key,value) VALUES ('benchmark',?)", (bench,))
        config.BASE = base
        if changed or (bench and bench != old_bench):   # Wechselkurse bzw. Kurse des Vergleichsindex laden
            spawn(refresh_prices)
        return self._send(200, {"title": title, "base": base, "base_changed": changed,
                                "lang": lang, "news": news == "1", "benchmark": bench,
                                "price_interval": round(price_ttl() / 60)})

    def _post_portfolios(self, path, body):
        name = (body.get("name") or "").strip()[:40] or "Neues Portfolio"
        kind = body.get("kind") if body.get("kind") in PF_KINDS else "standard"
        with db_tx() as con:
            sort = con.execute("SELECT COALESCE(MAX(sort),0)+1 FROM portfolios").fetchone()[0]
            cur = con.execute("INSERT INTO portfolios(name, sort, kind) VALUES (?,?,?)", (name, sort, kind))
        return self._send(200, {"id": cur.lastrowid, "name": name, "kind": kind})

    def _post_portfolios_kind(self, path, body):
        kind = body.get("kind")
        if kind not in PF_KINDS:
            raise ValueError("Ungültiger Portfolio-Typ")
        with db_tx() as con:
            con.execute("UPDATE portfolios SET kind=? WHERE id=?", (kind, int(body["id"])))
        return self._send(200, {"ok": True, "kind": kind})

    def _post_pots(self, path, body):
        """Töpfe eines Sparkonto-Portfolios anlegen, ändern, löschen und Geld zwischen ihnen verschieben."""
        res = {"ok": True}
        with db_tx() as con:
            pid = pots.savings_pid(con, body)
            if path == "/api/pots":
                res["id"] = pots.create_pot(con, pid, body)
            elif path == "/api/pots/update":
                pots.update_pot(con, pid, body)
            elif path == "/api/pots/delete":
                pots.delete_pot(con, pid, body.get("id"))
            elif path == "/api/pots/order":
                pots.order_pots(con, pid, body.get("order"))
            elif path == "/api/pots/move":
                pots.add_move(con, pid, body)
            else:
                pots.delete_move(con, pid, body.get("id"))
        return self._send(200, res)

    def _post_portfolios_rename(self, path, body):
        name = (body.get("name") or "").strip()[:40]
        if not name:
            raise ValueError("Name fehlt")
        with db_tx() as con:
            con.execute("UPDATE portfolios SET name=? WHERE id=?", (name, int(body["id"])))
        return self._send(200, {"ok": True})

    def _post_portfolios_delete(self, path, body):
        pid = int(body["id"])
        with db_tx() as con:
            if not con.execute("SELECT 1 FROM portfolios WHERE id=?", (pid,)).fetchone():
                raise ValueError("Portfolio nicht gefunden")
            last = con.execute("SELECT COUNT(*) FROM portfolios").fetchone()[0] <= 1
            con.execute("DELETE FROM transactions WHERE portfolio_id=?", (pid,))
            con.execute("DELETE FROM pot_moves WHERE portfolio_id=?", (pid,))
            con.execute("DELETE FROM pots WHERE portfolio_id=?", (pid,))
            con.execute("DELETE FROM portfolios WHERE id=?", (pid,))
            if last:   # Es braucht immer ein Portfolio -> leeres Hauptportfolio neu anlegen
                con.execute("INSERT INTO portfolios(name, sort) VALUES ('Hauptportfolio', 0)")
            self._cleanup_assets(con)
        return self._send(200, {"ok": True, "reset": last})

    def _post_restore(self, path, body):
        data = body.get("backup")
        if isinstance(data, dict) and data.get("app") == "finance-dashboard" and data.get("portfolios"):
            backups.write_backup("vor-wiederherstellung")    # bisherigen Stand aufbewahren
        counts = restore_backup(data)
        spawn(refresh_prices)
        return self._send(200, counts)

    def _post_transactions_delete_source(self, path, body):
        pid = self._pid(body)
        with db_tx() as con:
            n, undo = self._delete_txs(con, "source=? AND portfolio_id=?", [body.get("source"), pid])
        return self._send(200, {"deleted": n, "undo": undo})

    def _post_refresh(self, path, body):
        return self._send(200, refresh_prices(force=True))

    def _post_update_request(self, path, body):
        if not self._admin_only():
            return None
        return self._send(200, {"ok": True, "request_id": request_update(body.get("action"))})

    def _post_local_quit(self, path, body):
        if not LOCAL:
            return self._send(404, {"error": "nicht gefunden"})
        if not self._admin_only():
            return None
        request_exit(0)
        return self._send(200, {"ok": True})

    # --- Aktionen
    @staticmethod
    def _cleanup_assets(con):
        con.execute("DELETE FROM assets WHERE symbol NOT IN (SELECT DISTINCT asset FROM transactions)")
        con.execute("DELETE FROM targets WHERE symbol NOT IN (SELECT symbol FROM assets) "
                    "OR portfolio_id NOT IN (SELECT id FROM portfolios)")

    def _delete_txs(self, con, where, args):
        """Transaktionen löschen und für «Rückgängig» kurz im Arbeitsspeicher behalten (samt den Angaben zur
        Position, die _cleanup_assets mit der letzten Buchung entfernt). Rückgabe: (Anzahl, Kennung oder None)."""
        rows = [dict(r) for r in con.execute(f"SELECT * FROM transactions WHERE {where}", args)]
        if not rows:
            return 0, None
        syms = json.dumps(sorted({r["asset"] for r in rows}))
        by_sym = lambda t: [dict(r) for r in con.execute(  # noqa: E731
            f"SELECT * FROM {t} WHERE symbol IN (SELECT value FROM json_each(?))", (syms,))]
        item = dict(db=str(current_db()), at=time.time(), transactions=rows, assets=by_sym("assets"),
                    targets=by_sym("targets"))
        n = con.execute(f"DELETE FROM transactions WHERE {where}", args).rowcount
        self._cleanup_assets(con)
        token = secrets.token_urlsafe(16)
        with _TRASH_LOCK:
            for k in [k for k, v in _TRASH.items() if time.time() - v["at"] > TRASH_TTL]:
                del _TRASH[k]
            while len(_TRASH) >= 20:             # älteste zuerst
                del _TRASH[next(iter(_TRASH))]
            _TRASH[token] = item
        return n, token

    def _import(self, body, commit):
        account = str(body.get("account") or "").strip()[:40] or None    # Name des Sparkontos (Kontoauszug)
        if body.get("files"):
            res = parse_uploaded_files(body["files"], account)
        else:
            text = body.get("text") or ""
            if not text.strip():
                raise ValueError("Leere Datei")
            res = importers.parse(text, body.get("provider") or "auto", body.get("mapping"), body.get("defaults"),
                                  account)
        valid = []
        for t in res["transactions"]:
            why = import_problem(t)
            if why:
                res["skipped"].append(f"{t.get('date') or '?'} {t.get('asset') or ''}: {why}".strip())
            else:
                valid.append(t)
        taxreport.remember_isins(valid)
        pid = self._pid(body)
        with db_tx() as con:
            kind = self._kind(con, pid)
        acc3a = self._clean_account(account) if kind == "3a" else ""
        for t in valid:          # Säule 3a: Name des Kontos (z.B. «Finpension 2»), leer = Konto nach Quelle
            own_acc = t.pop("csv_account", None)      # eigener CSV-Export: Konto steht in jeder Zeile
            t["account"] = acc3a
            if kind == "3a" and not acc3a and own_acc is not None:
                t["account"], t["acct_group"] = self._clean_account(own_acc), ""
        groups = {}              # Säule 3a: jeder Report (Datei, ZIP mit Belegen) enthält genau ein Konto
        if kind == "3a":
            for t in valid:
                t.setdefault("acct_group", "datei")
                if t.get("acct_group"):
                    groups.setdefault(t["acct_group"], []).append(t)
            if not acc3a and groups:
                with db_tx() as con:
                    auto, known = self._auto_accounts(con, pid, groups)
                    names = sorted({a for (a,) in con.execute(
                        "SELECT DISTINCT account FROM transactions WHERE portfolio_id=? AND COALESCE(account,'')<>''",
                        (pid,))})
                chosen = body.get("accounts") if isinstance(body.get("accounts"), dict) else {}
                for g in auto:      # Auswahl im Import-Dialog, wenn das Konto nicht erkannt wurde
                    c = self._clean_account(chosen.get(g))
                    if c:
                        auto[g] = c
                    for t in groups[g]:
                        t["account"] = auto[g]
                res["auto_accounts"] = [dict(file=g, account=auto[g], count=len(groups[g]), known=g in known,
                                             chain=all(t.get("acct_chain", True) for t in groups[g]),
                                             first=min(t["date"] for t in groups[g])) for g in auto]
                res["account_names"] = names
        txs = with_hashes(valid)     # Hash mit dem eingelesenen Kontonamen (auch wenn er unten angepasst wird)
        legacy = {}              # derselbe Hash ohne Konto: früher ohne Kontonamen importierte Buchung
        parts = list(groups.values()) + [[t for t in txs if not t.get("acct_group")]] if groups else [txs]
        for part in parts:
            if any(t["account"] for t in part):
                for t, h in zip(part, with_hashes([dict(t, account="") for t in part])):
                    if t["account"]:
                        legacy[t["hash"]] = h["hash"]
        with db_tx() as con:
            savings = kind == "savings"
            for t in txs:
                self._separate_account(con, t, savings or bool(t.get("statement")), commit)
            rows = con.execute("SELECT id, hash, COALESCE(account,'') FROM transactions WHERE portfolio_id=?", (pid,))
            existing, unassigned, ids_by_hash = set(), {}, {}
            for i, h, a in rows:
                existing.add(h)
                ids_by_hash[h] = i
                if not a:
                    unassigned[h] = i
            if any(t.get("own_export") for t in txs):
                existing |= self._content_hashes(con, pid)
            assign = []          # bereits ohne Konto importiert -> nur dem Konto zuordnen, nicht doppelt anlegen
            for t in txs:
                t["duplicate"] = t["hash"] in existing
                old = unassigned.pop(legacy.get(t["hash"]), None) if not t["duplicate"] and legacy else None
                if old is not None:
                    t["duplicate"] = t["assign"] = True
                    assign.append((old, t["account"]))
            if assign:
                res["assign"] = len(assign)
            replaced = self._split_legs(txs, ids_by_hash)
            txs = [t for t in txs if not (t.get("drop_only") and not t.get("replaces"))]
            fixes, unclear = self._tax_reversals(con, pid, txs, existing)
            for _, t in fixes:
                t["duplicate"] = True
            if fixes or replaced:
                res["fixed"] = len(fixes) + replaced
            if unclear:
                res["tax_check"] = unclear
            same = self._same_account(con, pid, [t for t in txs if t.get("statement") and not t["duplicate"]])
            if same:
                res["same_account"] = same
            if commit:
                new, ids = [t for t in txs if not t["duplicate"]], []
                for t in txs:
                    for i in t.get("replaces", ()):
                        con.execute("DELETE FROM transactions WHERE id=?", (i,))
                    if t.get("replaces") and not t.get("drop_only"):
                        new_row = dict(t, duplicate=False)
                        con.execute("""INSERT OR IGNORE INTO transactions
                            (portfolio_id,date,type,asset,quantity,price,currency,fee,total,source,note,hash,account)
                            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                                    tuple([pid] + [new_row[k] for k in ("date", "type", "asset", "quantity", "price",
                                          "currency", "fee", "total", "source", "note", "hash", "account")]))
                for t in new:
                    ensure_asset(con, t)
                    cur = con.execute("""INSERT OR IGNORE INTO transactions
                        (portfolio_id,date,type,asset,quantity,price,currency,fee,total,source,note,hash,account)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                                (pid, t["date"], t["type"], t["asset"], t["quantity"], t["price"], t["currency"],
                                 t["fee"], t["total"], t["source"], t.get("note", ""), t["hash"], t["account"]))
                    if cur.rowcount > 0:
                        ids.append(cur.lastrowid)
                for i, a in assign:
                    self._set_account(con, pid, i, a)
                for i, t in fixes:
                    con.execute("UPDATE transactions SET total=?, hash=? WHERE id=?", (t["total"], t["hash"], i))
                # Assets für Dividenden ohne Kauf nicht anlegen; neue Kurse laden
                spawn(refresh_prices)
                return self._send(200, {"imported": len(new), "ids": ids,
                                        "duplicates": len(txs) - len(new) - len(assign) - len(fixes) - replaced,
                                        "assigned": len(assign), "fixed": len(fixes) + replaced,
                                        "skipped": len(res["skipped"]), "provider": res["provider"]})
        res["transactions"] = txs
        res["count_new"] = sum(1 for t in txs if not t["duplicate"])
        res["count_dup"] = len(txs) - res["count_new"] - len(assign) - len(fixes) - replaced
        return self._send(200, res)

    @staticmethod
    def _content_hashes(con, pid):
        """Hashes aus dem heutigen Inhalt der Buchungen, gerundet wie im eigenen CSV-Export. Von Hand erfasste oder
        bearbeitete Buchungen haben einen anderen gespeicherten Hash und erschienen beim Wiedereinlesen als neu."""
        num = lambda v: float(f"{v:.10g}") if isinstance(v, (int, float)) else 0.0  # noqa: E731
        rows = [dict(r, quantity=num(r["quantity"]), price=num(r["price"]), total=num(r["total"])) for r in con.execute(
            "SELECT date, type, asset, quantity, price, total, source, COALESCE(account,'') AS account "
            "FROM transactions WHERE portfolio_id=? ORDER BY date, id", (pid,))]
        return {t["hash"] for t in with_hashes(rows)}

    @staticmethod
    def _asset_case(con, b, tx):
        """Schreibweise eines bestehenden Wertpapiers bzw. eines Fondsnamens behalten, sonst würde aus «Some World
        Index Fund» beim Speichern eine zweite Position in Grossbuchstaben. Ticker bleiben gross."""
        raw = str(b.get("asset") or "").strip()
        known = con.execute("SELECT symbol, asset_class FROM assets").fetchall()
        if any(r[0] == raw for r in known):
            tx["asset"] = raw
            return
        same = next((r[0] for r in known if r[1] != "cash" and r[0].upper() == raw.upper()), None)
        if same or is_fund_name(raw):
            tx["asset"] = same or raw

    @staticmethod
    def _split_legs(txs, ids_by_hash):
        """Bis 1.13.0 wurden Reverse Split und neue ISIN als Kauf plus Verkauf zum Preis 0 gespeichert. Stehen diese
        Buchungen noch da, ersetzt die zusammengefasste Buchung sie. Rückgabe: Anzahl berichtigter Massnahmen."""
        n = 0
        for t in txs:
            legs = t.pop("legs", None)
            if not legs:
                continue
            old = [ids_by_hash[x["hash"]] for x in with_hashes([dict(x) for x in legs]) if x["hash"] in ids_by_hash]
            if old and not (t["duplicate"] and not t.get("drop_only")):
                t.update(replaces=old, duplicate=True)
                n += 1
            elif t.get("drop_only"):
                t["duplicate"] = True
        return n

    @staticmethod
    def _tax_reversals(con, pid, txs, existing):
        """Bis 1.13.0 wurde die Rückbuchung einer IBKR-Quellensteuer (positiv) als weitere Belastung gespeichert.
        Rückgabe: ([(id der alten Buchung, richtige Buchung)], [unklare Fälle für einen Hinweis]).

        Gleich hohe Belastungen desselben Tages hatten die Hashes 0, 1, …; stehen n echte Belastungen in der Datei,
        stammen die Nummern ab n von Rückbuchungen. Ohne echte Belastung in der Datei (n = 0) kann die gespeicherte
        Buchung auch die ursprüngliche Steuer aus einem früheren Auszug sein – dann nichts ändern, nur hinweisen."""
        negs, seen, fix, unclear = {}, {}, [], []
        key = lambda t: tx_hash(dict(t, total=-abs(t["total"])), 0)  # noqa: E731
        taxes = [t for t in txs if t["type"] == "tax" and t["source"] == "IBKR"]
        for t in taxes:
            if t["total"] < 0:
                negs[key(t)] = negs.get(key(t), 0) + 1
        for t in taxes:
            if t["total"] <= 0:
                continue
            k = key(t)
            i, n = seen.get(k, 0), negs.get(k, 0)
            seen[k] = i + 1
            if t["hash"] in existing:
                continue
            old = con.execute("SELECT id FROM transactions WHERE portfolio_id=? AND hash=? AND type='tax' AND total<0",
                              (pid, tx_hash(dict(t, total=-t["total"]), n + i))).fetchone()
            if old and n:
                fix.append((old[0], t))
            elif old:
                unclear.append(dict(date=t["date"], asset=t["asset"], total=t["total"], currency=t["currency"]))
        return fix, unclear

    @staticmethod
    def _kind(con, pid):
        row = con.execute("SELECT COALESCE(kind,'standard') FROM portfolios WHERE id=?", (pid,)).fetchone()
        return row[0] if row else "standard"

    @staticmethod
    def _separate_account(con, tx, is_account, write=True):
        """Konten und Wertpapiere teilen sich die (portfolioübergreifende) Asset-Tabelle. Heisst ein Sparkonto wie ein
        Wertpapier (Konto «UBS» und UBS-Aktie), bekommt das Konto das Symbol «UBS (Konto)» – sonst übernähme das eine
        Ticker, Anlageklasse und Namen des anderen. Kommt das Wertpapier später dazu, wird das Konto umbenannt
        (nur mit write=True, also nicht in der Vorschau)."""
        sym = tx["asset"]
        row = con.execute("SELECT asset_class, ticker FROM assets WHERE symbol=?", (sym,)).fetchone()
        if not row:
            return
        acct = f"{sym[:32]} (Konto)"
        if is_account:
            if row["ticker"] or row["asset_class"] != "cash":
                tx.update(asset=acct, name=acct if tx.get("name") in (None, "", sym) else tx["name"])
            return
        if not write or tx.get("asset_class") == "cash" or row["asset_class"] != "cash" or row["ticker"]:
            return
        sav = "SELECT id FROM portfolios WHERE kind='savings'"
        if not con.execute(f"SELECT 1 FROM transactions WHERE asset=? AND portfolio_id IN ({sav}) LIMIT 1",
                           (sym,)).fetchone():
            return
        con.execute("INSERT OR IGNORE INTO assets(symbol, name, asset_class, ticker, color_slot) "
                    "SELECT ?, CASE WHEN COALESCE(name,'') IN ('', ?) THEN ? ELSE name END, 'cash', '', color_slot "
                    "FROM assets WHERE symbol=?", (acct, sym, acct, sym))
        con.execute(f"UPDATE transactions SET asset=? WHERE asset=? AND portfolio_id IN ({sav})", (acct, sym))
        con.execute(f"UPDATE pot_moves SET account=? WHERE account=? AND portfolio_id IN ({sav})", (acct, sym))
        if con.execute("SELECT 1 FROM transactions WHERE asset=? LIMIT 1", (sym,)).fetchone():
            con.execute("UPDATE assets SET asset_class=? WHERE symbol=?", (tx.get("asset_class") or "etf", sym))
        else:
            con.execute("DELETE FROM assets WHERE symbol=?", (sym,))

    @staticmethod
    def _same_account(con, pid, txs):
        """Kontoauszug unter einem neuen Kontonamen, dessen Buchungen schon bei einem anderen Konto des Portfolios
        stehen (z.B. erneuter Import mit anderem Namen): {account, existing, matches} für einen Hinweis, sonst None."""
        key = lambda d, ty, tot, note: (d, ty, round(tot or 0, 2), (note or "").strip())  # noqa: E731
        by_acc = {}
        for t in txs:
            by_acc.setdefault(t["asset"], []).append(t)
        for acc, rows in by_acc.items():
            if con.execute("SELECT 1 FROM transactions WHERE portfolio_id=? AND asset=? LIMIT 1",
                           (pid, acc)).fetchone():
                continue
            have = {}
            for r in con.execute("SELECT asset, date, type, total, note FROM transactions WHERE portfolio_id=? "
                                 "AND asset<>?", (pid, acc)):
                have.setdefault(key(r["date"], r["type"], r["total"], r["note"]), set()).add(r["asset"])
            hits = {}
            for t in rows:
                for a in have.get(key(t["date"], t["type"], t["total"], t.get("note")), ()):
                    hits[a] = hits.get(a, 0) + 1
            if hits:
                best = max(hits, key=hits.get)
                if hits[best] * 2 >= len(rows):
                    return dict(account=acc, existing=best, matches=hits[best], total=len(rows))
        return None

    @staticmethod
    def _account_name(con, pid, b, tx):
        """Sparkonto-Portfolios: Kontoname wie eingegeben (nicht in Grossbuchstaben) bzw. wie das bestehende Konto
        gleichen Namens geschrieben – sonst würde aus «Will Be» beim Erfassen ein zweites Konto «WILL BE»."""
        row = con.execute("SELECT COALESCE(kind,'standard') FROM portfolios WHERE id=?", (pid,)).fetchone()
        if not row or row[0] != "savings":
            return
        raw = str(b.get("asset") or "").strip()[:40] or tx["asset"]
        for (a,) in con.execute("SELECT DISTINCT asset FROM transactions WHERE portfolio_id=?", (pid,)):
            if a.upper() == raw.upper():
                raw = a
                break
        tx.update(asset=raw, asset_class="cash")

    @staticmethod
    def _oversold(con, pid, tx, skip=0):
        """Bestand vor einem Verkauf, der ihn übersteigt (sonst None)."""
        if tx["type"] != "sell":
            return None
        held = con.execute("SELECT COALESCE(SUM(CASE type WHEN 'buy' THEN quantity WHEN 'sell' THEN -quantity END), 0) "
                           "FROM transactions WHERE portfolio_id=? AND UPPER(asset)=UPPER(?) AND date<=? AND id<>?",
                           (pid, tx["asset"], tx["date"], skip)).fetchone()[0]
        return max(0.0, round(held, 8)) if tx["quantity"] > held * (1 + 1e-6) + 1e-8 else None

    def _add_manual(self, b):
        tx = normalize_tx(b, config.BASE)
        check_entry(b, tx)
        tx.update(source=str(b.get("source") or "Manuell"), asset_class=b.get("asset_class", "etf"),
                  name=b.get("name", ""))
        pid = self._pid(b)
        with db_tx() as con:
            self._asset_case(con, b, tx)
            held = None if b.get("oversell") else self._oversold(con, pid, tx)
            if held is not None:
                return self._send(409, {"error": "Mehr verkauft als vorhanden", "held": held})
            self._account_name(con, pid, b, tx)
            self._separate_account(con, tx, self._kind(con, pid) == "savings")
            tx["account"] = self._clean_account(b.get("account")) if self._kind(con, pid) == "3a" else ""
            with_hashes([tx])
            tx["hash"] += f"-{time.time()}"
            ensure_asset(con, tx)
            con.execute("""INSERT INTO transactions
                           (portfolio_id,date,type,asset,quantity,price,currency,fee,total,source,note,hash,account)
                           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                        (pid, tx["date"], tx["type"], tx["asset"], tx["quantity"], tx["price"],
                         tx["currency"], tx["fee"], tx["total"], tx["source"], tx["note"], tx["hash"], tx["account"]))
        spawn(refresh_prices)
        return self._send(200, {"ok": True})

    def _edit_tx(self, tx_id, b):
        tx = normalize_tx(b, config.BASE)
        check_entry(b, tx)
        with db_tx() as con:
            row = con.execute("SELECT portfolio_id, asset, type, total, quantity, date FROM transactions WHERE id=?", (tx_id,)).fetchone()
            if not row:
                return self._send(404, {"error": "Transaktion nicht gefunden"})
            if tx["type"] == row["type"] == "tax" and row["total"] > 0 and fnum(b.get("total")) > 0:
                tx["total"] = abs(tx["total"])      # Rückbuchung einer Steuer bleibt positiv
            pid, old_asset = row[0], row[1]
            self._asset_case(con, b, tx)
            # Nur nachfragen, wenn sich am Verkauf etwas ändert (Notiz oder Gebühr bearbeiten geht ohne)
            if not b.get("oversell") and any(tx[k] != row[k] for k in ("asset", "type", "quantity", "date")):
                held = self._oversold(con, pid, tx, tx_id)
                if held is not None:
                    return self._send(409, {"error": "Mehr verkauft als vorhanden", "held": held})
            savings = self._kind(con, pid) == "savings"
            tx["asset_class"] = b.get("asset_class", "etf")
            self._account_name(con, pid, b, tx)
            self._separate_account(con, tx, savings)
            ensure_asset(con, dict(asset=tx["asset"], asset_class=tx["asset_class"], name=""))
            con.execute("""UPDATE transactions SET date=?, type=?, asset=?, quantity=?, price=?, currency=?,
                           fee=?, total=?, source=?, note=? WHERE id=?""",
                        (tx["date"], tx["type"], tx["asset"], tx["quantity"], tx["price"], tx["currency"], tx["fee"],
                         tx["total"], str(b.get("source") or "Manuell").strip(), tx["note"], tx_id))
            if "account" in b and self._kind(con, pid) == "3a":
                self._set_account(con, pid, tx_id, self._clean_account(b.get("account")))
            if savings:     # Konto umbenannt: Topf-Zuteilungen mitnehmen
                pots.rename_account(con, pid, old_asset, tx["asset"])
            self._cleanup_assets(con)
        spawn(refresh_prices)
        return self._send(200, {"ok": True})

    def _export_csv(self, pid):
        names = {"buy": "Kauf", "sell": "Verkauf", "dividend": "Dividende", "tax": "Quellensteuer",
                 "interest": "Zins", "fee": "Gebühr", "deposit": "Einzahlung", "withdrawal": "Auszahlung",
                 "transfer": "Transfer"}
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow([*importers.EXPORT_HEAD, importers.EXPORT_ACCOUNT])
        with db_tx() as con:
            for r in con.execute("SELECT * FROM transactions WHERE portfolio_id=? ORDER BY date, id", (pid,)):
                w.writerow([r["date"], names.get(r["type"], r["type"]), csv_text(r["asset"]), f'{r["quantity"]:.10g}',
                            f'{r["price"]:.10g}', f'{r["fee"]:.10g}', f'{r["total"]:.10g}', r["currency"],
                            csv_text(r["source"]), csv_text(r["note"]), csv_text(r["account"])])
            pname = (con.execute("SELECT name FROM portfolios WHERE id=?", (pid,)).fetchone() or ["portfolio"])[0]
        safe = re.sub(r"[^A-Za-z0-9_-]+", "-", pname).strip("-") or "portfolio"
        fname = f"transaktionen_{safe}_{date.today().isoformat()}.csv"
        return self._send(200, "\ufeff" + buf.getvalue(), "text/csv; charset=utf-8",
                          extra={"Content-Disposition": f'attachment; filename="{fname}"'})

    def _static(self, path):
        if path in ("", "/"):
            path = "/index.html"
        f = (STATIC / path.lstrip("/")).resolve()
        if not f.is_relative_to(STATIC.resolve()) or not f.is_file():
            f = STATIC / "index.html"
        return self._send(200, f.read_bytes(), MIME.get(f.suffix, "application/octet-stream"))


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def server_bind(self):
        # wie HTTPServer.server_bind, aber ohne socket.getfqdn(): Die Namensauflösung dauert z.B. auf macOS bis zu 30 s
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = str(self.server_address[0]), self.server_address[1]

    def handle_error(self, request, client_address):
        err = sys.exc_info()[1]
        if isinstance(err, (ssl.SSLError, ConnectionError, TimeoutError)):
            return  # z.B. Aufruf per http:// auf dem HTTPS-Port oder abgebrochene Verbindung
        super().handle_error(request, client_address)


def main():
    init_db()
    for uid in user_ids()[1:]:          # Datenbanken weiterer Benutzer ebenfalls migrieren
        with user_context(uid):
            init_db()
    if "--reset-password" in sys.argv:
        set_setting("auth_hash", None)
        set_setting("auth_user", None)
        totp_off()
        revoke_sessions()
        setup_code_clear()        # beim nächsten Start gibt es einen neuen Einrichtungscode
        log_auth("reset_cli", "lokal", "")
        print("Anmeldung zurückgesetzt. Beim nächsten Aufruf kann ein neues Passwort festgelegt werden.")
        if not LOCAL:
            print("Dafür braucht es den Einrichtungscode: Er erscheint im Protokoll des Dashboards und in "
                  f"{SETUP_CODE_FILE}, sobald das Dashboard läuft.")
        return
    threading.Thread(target=background_refresher, daemon=True).start()
    if LOCAL or DOCKER:
        threading.Thread(target=local_update_checker, daemon=True).start()
    host = os.environ.get("FD_HOST", "127.0.0.1" if LOCAL else "0.0.0.0")
    port = int(os.environ.get("FD_PORT", str(local_update.DEFAULT_PORT) if LOCAL else "8080"))
    httpd = Server((host, port), Handler)
    HTTPD["server"] = httpd
    scheme = "http"
    if TLS_CERT and TLS_KEY:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(TLS_CERT, TLS_KEY)
        # Handshake erst im Handler-Thread, damit ein langsamer Client den Server nicht blockiert
        httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True, do_handshake_on_connect=False)
        scheme = "https"
    if not auth_configured():
        print("Ersteinrichtung: Dashboard im Browser öffnen und Benutzer + Passwort festlegen.")
        if setup_code_required():
            setup_code(announce=True)   # zeigt den Einrichtungscode im Protokoll an (legt ihn bei Bedarf an)
    ver = f"Version {APP_VERSION}, " if APP_VERSION else ""
    print(f"Finanz-Dashboard läuft auf {scheme}://{host}:{port}  ({ver}Basiswährung {config.BASE}, Daten in {DATA_DIR})")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    sys.exit(HTTPD["exit"])


if __name__ == "__main__":
    main()
