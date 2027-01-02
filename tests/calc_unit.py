#!/usr/bin/env python3
"""Unit-Tests für Zahlen, Daten, Berechnung und Login-Sperre (nur Standardbibliothek, ohne Internet).

Aufruf:  python3 tests/calc_unit.py
"""
import json
import os
import sys
import tempfile
import threading
import unittest
from datetime import date
import urllib.error
import urllib.request
from unittest import mock
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TMP = tempfile.mkdtemp(prefix="fd-unit-")
os.environ["FD_DATA_DIR"] = TMP
os.environ.pop("FD_LOCAL", None)
os.environ.pop("FD_DOCKER", None)
sys.path.insert(0, str(ROOT / "app"))

import config     # noqa: E402
import importers  # noqa: E402
import muni       # noqa: E402
import portfolio  # noqa: E402
import pots       # noqa: E402
import prices     # noqa: E402
import server     # noqa: E402
import store      # noqa: E402
import validate   # noqa: E402
import auth       # noqa: E402

store.init_db()


def add(pid, date, typ, asset, qty=0.0, price=0.0, total=None, ccy="CHF"):
    total = qty * price if total is None else total
    with store.db_tx() as con:
        store.ensure_asset(con, {"asset": asset, "asset_class": "etf"})
        con.execute("""INSERT INTO transactions (portfolio_id,date,type,asset,quantity,price,currency,fee,total,source,hash)
                       VALUES (?,?,?,?,?,?,?,0,?,'Test',?)""",
                    (pid, date, typ, asset, qty, price, ccy, total, f"{date}{typ}{asset}{qty}{total}"))


def new_portfolio(name):
    with store.db_tx() as con:
        return con.execute("INSERT INTO portfolios(name, sort, kind) VALUES (?, 9, 'standard')", (name,)).lastrowid


def holding(summary, sym):
    return next(h for h in summary["holdings"] if h["symbol"] == sym)


class ParseNum(unittest.TestCase):
    def test_formats(self):
        P = importers.parse_num
        self.assertEqual(P("1'234.56"), 1234.56)
        self.assertEqual(P("1.234,56"), 1234.56)
        self.assertEqual(P("1,234.56"), 1234.56)
        self.assertEqual(P("1,234"), 1234.0)
        self.assertEqual(P("12,5"), 12.5)
        self.assertEqual(P("0,125"), 0.125)
        self.assertEqual(P("(12.5)"), -12.5)
        self.assertEqual(P("CHF -50.00"), -50.0)
        self.assertIsNone(P(""))
        self.assertIsNone(P("N/A"))

    def test_several_thousands_separators(self):
        P = importers.parse_num
        self.assertEqual(P("1,234,567"), 1234567.0)
        self.assertEqual(P("1.234.567"), 1234567.0)
        self.assertEqual(P("-2.000.000"), -2000000.0)
        self.assertEqual(P("1.234.567,89"), 1234567.89)
        self.assertIsNone(P("1.2.3"))

    def test_not_finite(self):
        self.assertIsNone(importers.parse_num("1e999"))
        self.assertIsNone(importers.parse_num("-1e999"))

    def test_swiss_notation_and_trailing_minus(self):
        P = importers.parse_num
        for txt, want in (("100.-", 100.0), ("1'234.--", 1234.0), ("CHF 50.\u2013", 50.0), ("100,-", 100.0),
                          ("-20.-", -20.0), ("50.00-", -50.0), ("1'000.50-", -1000.5)):
            self.assertEqual(P(txt), want, txt)
        self.assertIsNone(P("2024-01"))
        r = importers.parse("Buchungsdatum;Buchungstext;Betrag;Saldo\n01.02.2025;Einkauf;50.00-;100\n"
                            "02.02.2025;Lohn;200.00;300\n03.02.2025;Defekt;1.2.3-4;300\n")
        self.assertEqual([(t["type"], t["total"]) for t in r["transactions"]], [("withdrawal", -50.0), ("deposit", 200.0)])
        self.assertEqual(r["skipped"], ["Zeile 4: Betrag unlesbar"])

    def test_currency_letters(self):
        P = importers.parse_num
        self.assertEqual(P("EUR 12.50"), 12.5)
        self.assertEqual(P("12.50 EUR"), 12.5)
        self.assertEqual(P("SEK 1'000"), 1000.0)
        self.assertEqual(P("Fee: 3"), 3.0)
        self.assertEqual(P("1.2e3"), 1200.0)
        self.assertEqual(P("2.5E-2"), 0.025)

    def test_unicode_minus(self):
        P = importers.parse_num
        self.assertEqual(P("\u221212.50"), -12.5)
        self.assertEqual(P("CHF \u22121\u2019234.50"), -1234.5)


class ExportRoundtrip(unittest.TestCase):
    def test_own_csv_export_imports_all_types(self):
        """Der CSV-Export des Dashboards lässt sich wieder importieren – inkl. Zinsen, Gebühren, Ein-/Auszahlungen."""
        text = ("\ufeffDatum,Typ,Asset,Menge,Kurs,Gebühr,Betrag,Währung,Quelle,Notiz\n"
                "2024-01-02,Kauf,VT,10,100,1,1001,USD,IBKR,\n"
                "2024-01-03,Einzahlung,CASH,0,0,0,500,CHF,Finpension 3a,\n"
                "2024-01-04,Zins,CASH,0,0,0,1.2,CHF,Finpension 3a,\n"
                "2024-01-05,Gebühr,CASH,0,0,0,-3,CHF,Finpension 3a,\n"
                "2024-01-06,Transfer,CASH,0,0,0,-200,CHF,VIAC 3a,\n"
                "2024-01-07,Auszahlung,CASH,0,0,0,-50,CHF,VIAC 3a,\n"
                "2024-01-08,Quellensteuer,VT,0,0,0,-2,USD,IBKR,\n"
                "2024-01-09,Dividende,VT,0,0,0,8,USD,IBKR,\n")
        r = importers.parse(text)
        self.assertEqual(r["skipped"], [])
        got = [(t["type"], t["total"]) for t in r["transactions"]]
        self.assertEqual(got, [("buy", 1001.0), ("deposit", 500.0), ("interest", 1.2), ("fee", -3.0),
                               ("transfer", -200.0), ("withdrawal", -50.0), ("tax", -2.0), ("dividend", 8.0)])


    def test_signs_and_accounts(self):
        """Storno einer Dividende und Rückbuchung einer Steuer behalten im eigenen Export das Vorzeichen."""
        rows = ("2024-01-08,Quellensteuer,VT,0,0,0,2,USD,IBKR,,\n2024-01-09,Dividende,X,0,0,0,-5,CHF,VIAC 3a,Storno,VIAC 1\n")
        r = importers.parse("Datum,Typ,Asset,Menge,Kurs,Gebühr,Betrag,Währung,Quelle,Notiz,Konto\n" + rows)
        self.assertEqual([(t["total"], t["csv_account"]) for t in r["transactions"]], [(2.0, ""), (-5.0, "VIAC 1")])


class TaxReversal(unittest.TestCase):
    def test_ibkr_reversal_keeps_sign(self):
        text = ("Statement,Header,Field Name,Field Value\nWithholding Tax,Header,Currency,Date,Description,Amount\n"
                + "".join(f"Withholding Tax,Data,USD,2025-03-20,VT(US9220427424) Cash Dividend - US Tax,{v}\n"
                          for v in (-15, 15, -10)))
        self.assertEqual([t["total"] for t in importers.parse(text)["transactions"]], [-15.0, 15.0, -10.0])
        inc = portfolio.monthly_income([dict(type="tax", date="2025-03-20", total_base=v) for v in (-15, 15, -10)], "standard")
        self.assertEqual(inc, [["2025-03", -10.0, 0.0]])


class FinpensionInvest(unittest.TestCase):
    def test_example_file(self):
        """Finpension Invest: ISIN aus dem Fondsnamen, Devisentausch und Einzahlungen nicht als Buchung."""
        text = (ROOT / "beispiel-csv" / "finpension_invest.csv").read_text(encoding="utf-8-sig")
        r = importers.parse(text)
        self.assertEqual(r["provider"], "finpension_invest")
        got = [(t["date"], t["type"], t["asset"], t["currency"], t["quantity"], t["fee"], t["total"])
               for t in r["transactions"]]
        self.assertEqual(got[:2], [("2025-02-05", "buy", "CH0237935652", "CHF", 0.37, 0.04, 59.24),
                                   ("2025-02-05", "buy", "IE00B5BMR087", "USD", 0.08, 0.07, 44.47)])
        self.assertEqual([t["type"] for t in r["transactions"]], ["buy", "buy", "dividend", "fee", "buy", "buy"])
        self.assertEqual(r["transactions"][3]["total"], -0.4)
        self.assertEqual(r["skipped"][0][:2], "4 ")       # zwei Devisentausch-Paare
        self.assertEqual(r["skipped"][1][:2], "2 ")       # zwei Einzahlungen

    def test_unknown_fund_keeps_name(self):
        text = ('Date;Category;Quantity;Currency;Price;"Stamp Duty";"Stock Exchange Fees";"Cash Flow";Balance\n'
                '2025-01-02;"Buy: Beispiel Welt UCITS ETF (Acc)";1.0000;USD;10.0000;0.0100;0.0000;-10.01;-10.01\n')
        t = importers.parse(text)["transactions"][0]
        self.assertEqual((t["asset"], t["name"]), ("Beispiel Welt UCITS ETF (Acc)", "Beispiel Welt UCITS ETF (Acc)"))
        import prices
        self.assertTrue(prices.is_fund_name(t["asset"]))
        self.assertFalse(prices.is_fund_name("VT") or prices.is_fund_name("BTC"))


class Uploads(unittest.TestCase):
    def test_same_file_name_in_two_zips(self):
        """Zwei ZIPs mit gleich benannter CSV (zwei Konten) bleiben zwei Reports."""
        import base64
        import io
        import zipfile
        import uploads
        src = (ROOT / "beispiel-csv" / "relai_beispiel.csv").read_text(encoding="utf-8-sig")

        def zipped(text):
            b = io.BytesIO()
            with zipfile.ZipFile(b, "w") as z:
                z.writestr("export/transactions.csv", text)
            return base64.b64encode(b.getvalue()).decode()
        r = uploads.parse_uploaded_files([{"name": "a.zip", "data": zipped(src)},
                                          {"name": "b.zip", "data": zipped(src.rstrip("\n").rsplit("\n", 1)[0])}])
        self.assertEqual(r["files"], 2)
        self.assertEqual({t["acct_group"] for t in r["transactions"]}, {"transactions.csv", "transactions (2).csv"})


class Dates(unittest.TestCase):
    def test_iso_must_exist(self):
        p = importers.date_parser_for([])
        self.assertIsNone(p("2024-13-45"))
        self.assertIsNone(p("2023-02-29"))
        self.assertEqual(p("2024-02-29"), "2024-02-29")
        self.assertEqual(p("2024-02-29T10:00:00+01:00"), "2024-02-29")

    def test_slash_day_first_detection(self):
        p = importers.date_parser_for(["13/02/2024", "01/02/2024"])
        self.assertEqual(p("01/02/2024"), "2024-02-01")
        p = importers.date_parser_for(["02/13/2024", "01/02/2024"])
        self.assertEqual(p("01/02/2024"), "2024-01-02")

    def test_swiss(self):
        self.assertEqual(importers.date_parser_for([])("17.11.2026"), "2026-11-17")

    def test_server_validation(self):
        self.assertTrue(validate.is_iso_date("2026-11-17"))
        for bad in ("17.11.2026", "2024-13-45", "", None, 20261117, "2026-11-17<x>"):
            self.assertFalse(validate.is_iso_date(bad), bad)


class NormalizeTx(unittest.TestCase):
    def base(self, **kw):
        b = {"date": "2026-01-02", "type": "buy", "asset": " vwrl ", "quantity": "2", "price": "50", "fee": "1"}
        b.update(kw)
        return b

    def test_buy_total_includes_fee(self):
        t = validate.normalize_tx(self.base(), "CHF")
        self.assertEqual((t["asset"], t["total"], t["currency"]), ("VWRL", 101.0, "CHF"))

    def test_signs(self):
        self.assertEqual(validate.normalize_tx(self.base(type="fee", total="5"), "CHF")["total"], -5.0)
        self.assertEqual(validate.normalize_tx(self.base(type="deposit", total="-5"), "CHF")["total"], 5.0)

    def test_rejects(self):
        for kw in ({"date": "17.11.2026"}, {"date": "2024-13-45"}, {"date": 5}, {"price": "1e999"},
                   {"quantity": "nan"}, {"quantity": "abc"}, {"type": "gift"}, {"asset": " "}, {"currency": "EURO"},
                   {"quantity": "1e200", "price": "1e200"}):
            with self.assertRaises(ValueError, msg=kw):
                validate.normalize_tx(self.base(**kw), "CHF")

    def test_check_entry(self):
        today = date(2026, 6, 1)

        def check(**kw):
            b = self.base(**kw)
            validate.check_entry(b, validate.normalize_tx(b, "CHF"), today)
        check()
        check(price="", total="100")
        check(price="0")                                             # geschenkte Anteile: Kurs 0 ausdrücklich
        check(date="2026-06-02")                                     # Browser in einer Zeitzone, in der schon morgen ist
        check(type="dividend", quantity="", price="", total="12")
        for kw in ({"date": "2026-06-03"}, {"quantity": ""}, {"quantity": "0"}, {"price": ""},
                   {"type": "sell", "price": "", "total": ""}, {"type": "dividend", "quantity": "", "price": "", "fee": ""}):
            with self.assertRaises(ValueError, msg=kw):
                check(**kw)

    def test_import_problem(self):
        self.assertIsNone(validate.import_problem({"date": "2026-01-01", "quantity": 1, "price": 1, "fee": 0, "total": 1}))
        self.assertTrue(validate.import_problem({"date": "2026-01-01", "quantity": float("inf"), "price": 1, "fee": 0, "total": 1}))
        self.assertTrue(validate.import_problem({"date": "2024-13-45", "quantity": 1, "price": 1, "fee": 0, "total": 1}))
        self.assertTrue(validate.import_problem({"date": "2026-01-01", "quantity": 1e16, "price": 1, "fee": 0, "total": 1}))

    def test_manual_price(self):
        self.assertEqual(validate.sane_price(12.5), 12.5)
        for bad in (None, 0, -1, float("inf"), float("nan"), 1e308):
            self.assertIsNone(validate.sane_price(bad), bad)
        with self.assertRaises(ValueError):
            validate.fnum("1e308")


class Summary(unittest.TestCase):
    def test_average_cost_and_partial_sell(self):
        pid = new_portfolio("Durchschnitt")
        add(pid, "2024-01-02", "buy", "AAA", 10, 100)    # 1000
        add(pid, "2024-02-02", "buy", "AAA", 10, 200)    # 2000 -> Ø 150
        add(pid, "2024-03-02", "sell", "AAA", 5, 300)    # Erlös 1500, Kosten 750
        s = portfolio.compute_summary(pid)
        h = holding(s, "AAA")
        self.assertAlmostEqual(h["quantity"], 15)
        self.assertAlmostEqual(h["cost"], 2250)
        self.assertAlmostEqual(h["avg_price"], 150)
        self.assertAlmostEqual(h["realized"], 750)
        self.assertFalse(h["basis_missing"])
        self.assertEqual(s["basis_missing"], [])

    def test_tx_perf_since_buy(self):
        pid = new_portfolio("Seit Kauf")
        add(pid, "2024-01-02", "buy", "PPP", 10, 100, total=1010)   # inkl. 10 Gebühr
        add(pid, "2024-02-02", "buy", "PPP", 5, 300)                # 1500
        add(pid, "2024-03-02", "sell", "PPP", 2, 250)
        s = portfolio.compute_summary(pid)
        self.assertEqual(s["tx_perf"], {})                          # ohne aktuellen Kurs keine Angabe
        with store.db_tx() as con:
            con.execute("UPDATE assets SET manual_price=200 WHERE symbol='PPP'")
        try:
            perf = portfolio.compute_summary(pid)["tx_perf"]
        finally:
            with store.db_tx() as con:
                con.execute("UPDATE assets SET manual_price=NULL WHERE symbol='PPP'")
        self.assertEqual(len(perf), 2)                              # nur Käufe
        buys = sorted(perf.values(), key=lambda v: v["pct"])
        self.assertAlmostEqual(buys[0]["pct"], (1000 / 1500 - 1) * 100)
        self.assertAlmostEqual(buys[0]["gain"], -500)
        self.assertAlmostEqual(buys[1]["pct"], (2000 / 1010 - 1) * 100)
        self.assertAlmostEqual(buys[1]["gain"], 990)

    def test_rounding_rest_closes_position(self):
        pid = new_portfolio("Rundung")
        add(pid, "2024-01-02", "buy", "BBB", 3.0004, 10)
        add(pid, "2024-02-02", "sell", "BBB", 3.0, 12)
        h = holding(portfolio.compute_summary(pid), "BBB")
        self.assertEqual(h["quantity"], 0.0)
        self.assertEqual(h["cost"], 0.0)

    def test_sell_without_purchase_keeps_proceeds(self):
        pid = new_portfolio("Ohne Kauf")
        add(pid, "2024-03-02", "sell", "CCC", 5, 40)
        s = portfolio.compute_summary(pid)
        self.assertAlmostEqual(holding(s, "CCC")["realized"], 200)
        self.assertAlmostEqual(s["kpis"]["realized"], 200)
        self.assertEqual(s["basis_missing"], ["CCC"])

    def test_invalid_rows_do_not_break_summary(self):
        pid = new_portfolio("Altbestand")
        add(pid, "2024-01-02", "buy", "DDD", 1, 10)
        add(pid, "17.11.2026", "buy", "DDD", 1, 10)       # wie früher über die API ungeprüft gespeichert
        add(pid, "2024-01-03", "buy", "DDD", 1, float("inf"))
        s = portfolio.compute_summary(pid)
        self.assertEqual(s["invalid_tx"], 2)
        self.assertAlmostEqual(holding(s, "DDD")["quantity"], 1)
        json.dumps(s, allow_nan=False, default=list)       # gültiges JSON für den Browser
        with store.db_tx() as con:
            prices.needed_tickers(con)                       # darf nicht mehr abbrechen


class Change24h(unittest.TestCase):
    def test_change(self):
        from datetime import date
        S = prices.Series
        today = date(2026, 11, 20)
        s = S([("2026-11-18", 100.0), ("2026-11-19", 110.0), ("2026-11-20", 99.0)])
        self.assertAlmostEqual(portfolio.change_24h(s, today), -10.0)
        # Wochenende: Vergleich mit dem letzten Kurs vor dem Tag des aktuellen Kurses
        s = S([("2026-11-13", 100.0), ("2026-11-16", 105.0)])
        self.assertAlmostEqual(portfolio.change_24h(s, date(2026, 11, 16)), 5.0)
        self.assertIsNone(portfolio.change_24h(S([("2026-11-20", 99.0)]), today))
        self.assertIsNone(portfolio.change_24h(S([("2026-11-01", 1.0), ("2026-11-02", 2.0)]), today))
        self.assertIsNone(portfolio.change_24h(S([("2026-11-19", 0.0), ("2026-11-20", 2.0)]), today))
        # Montag vor Handelsbeginn nach einem Feiertag (Freitag): letzter Kurs vom Donnerstag gilt noch
        s = S([("2026-11-18", 100.0), ("2026-11-19", 102.0)])
        self.assertAlmostEqual(portfolio.change_24h(s, date(2026, 11, 23)), 2.0)

    def test_day_prices(self):
        from datetime import date
        S = prices.Series
        # Fonds: neuester Kurs von gestern (verzögert veröffentlicht) – Vergleich mit dem Kurs davor, nicht 0
        s = S([("2026-11-17", 100.0), ("2026-11-18", 102.0)])
        self.assertEqual(portfolio.day_prices(s, date(2026, 11, 20)), (100.0, 102.0))
        self.assertIsNone(portfolio.day_prices(S([("2026-11-18", 1.0)]), date(2026, 11, 20)))

    def test_manual_price_has_no_day_change(self):
        """Fester manueller Kurs: der Gewinn seit Kauf darf nicht als Tagesveränderung erscheinen."""
        pid = new_portfolio("Manuell")
        add(pid, "2025-01-02", "buy", "MANU", qty=10, price=100.0)
        with store.db_tx() as con:
            con.execute("UPDATE assets SET manual_price=130 WHERE symbol='MANU'")
        k = portfolio.compute_summary(pid)["kpis"]
        self.assertEqual((k["value"], k["day_change"], k["day_change_pct"]), (1300.0, 0.0, 0.0))

    def test_year_typo(self):
        """Jahr 0025 statt 2025: abgelehnt; ein Altbestand wird übersprungen und blockiert die Kurse nicht."""
        self.assertFalse(validate.is_iso_date("0025-01-02"))
        self.assertTrue(validate.is_iso_date("1950-01-01"))
        pid = new_portfolio("Tippfehler")
        add(pid, "0025-01-02", "buy", "TYPO", qty=1, price=1.0)
        add(pid, "2025-01-02", "buy", "TYPO", qty=1, price=1.0)
        s = portfolio.compute_summary(pid)
        self.assertEqual((s["invalid_tx"], s["history"][0][0]), (1, "2025-01-02"))
        with store.db_tx() as con:
            con.execute("UPDATE assets SET ticker='TYPO.SW' WHERE symbol='TYPO'")
            self.assertIn("TYPO.SW", prices.needed_tickers(con))
            con.execute("DELETE FROM transactions WHERE portfolio_id=?", (pid,))

    def test_summary_day_change_3a(self):
        """Säule 3a: Fondskurs nur bis vorgestern bekannt – «zum Vortag» darf nicht 0 sein."""
        from datetime import date, timedelta
        d = lambda n: (date.today() - timedelta(days=n)).isoformat()
        pid = new_portfolio("3a-Tag")
        with store.db_tx() as con:
            con.execute("UPDATE portfolios SET kind='3a' WHERE id=?", (pid,))
        add(pid, d(30), "deposit", "CASH", total=1000.0)
        add(pid, d(30), "buy", "CH0000000003", qty=10, price=90.0)
        with store.db_tx() as con:
            con.execute("UPDATE assets SET ticker='FUND3A.SW' WHERE symbol='CH0000000003'")
            con.execute("INSERT OR REPLACE INTO price_meta(ticker,currency,fetched_at) VALUES ('FUND3A.SW','CHF',1)")
            con.executemany("INSERT OR REPLACE INTO prices(ticker,date,close) VALUES ('FUND3A.SW',?,?)",
                            [(d(3), 100.0), (d(2), 101.0)])
        k = portfolio.compute_summary(pid)["kpis"]
        self.assertAlmostEqual(k["day_change"], 10.0)
        self.assertGreater(k["day_change_pct"], 0)

    def test_market_day(self):
        from datetime import date, datetime, timezone
        # Dienstag 10:46 in der Schweiz, US-Börse noch zu: Live-Kurs gehört zum Montag (Schluss 16:00 New York)
        mon_close = int(datetime(2026, 11, 23, 21, 0, tzinfo=timezone.utc).timestamp())
        day = prices.market_day({"regularMarketTime": mon_close, "gmtoffset": -18000})
        self.assertEqual(day, "2026-11-23" if date.today() >= date(2026, 11, 23) else date.today().isoformat())
        self.assertEqual(prices.market_day({}), date.today().isoformat())


class PriceSchedule(unittest.TestCase):
    """Automatische Kursaktualisierung: Intervall, Börsenzeiten, Fonds seltener, Pause nach Yahoo-429."""

    @staticmethod
    def ts(day, hh, mm=0):     # Ortszeit Zürich (Winter, UTC+1) -> UTC-Sekunden
        from datetime import datetime, timedelta, timezone
        return int(datetime(2026, 12, day, hh, mm, tzinfo=timezone(timedelta(hours=1))).timestamp())

    def setUp(self):
        prices.MARKET.clear()
        # SIX: Montag 14.12.2026, 09:00–17:30 Ortszeit
        prices.remember_market("NESN.SW", {"instrumentType": "EQUITY", "gmtoffset": 3600, "currentTradingPeriod":
                               {"regular": {"start": self.ts(14, 9), "end": self.ts(14, 17, 30), "gmtoffset": 3600}}})
        prices.remember_market("0P0001.SW", {"instrumentType": "MUTUALFUND", "currentTradingPeriod":
                               {"regular": {"start": self.ts(14, 9), "end": self.ts(14, 17, 30), "gmtoffset": 3600}}})
        prices.remember_market("BTC-CHF", {"instrumentType": "CRYPTOCURRENCY", "currentTradingPeriod":
                               {"regular": {"start": self.ts(14, 0), "end": self.ts(15, 0) - 60, "gmtoffset": 0}}})

    def tearDown(self):
        prices.MARKET.clear()
        prices.YAHOO_BACKOFF.update(until=0.0, delay=0)
        store.set_setting("price_interval", "")

    def test_interval_setting(self):
        store.set_setting("price_interval", "")
        self.assertEqual(prices.price_ttl(), config.PRICE_TTL)
        store.set_setting("price_interval", "15")
        self.assertEqual(prices.price_ttl(), 900)
        store.set_setting("price_interval", "7")        # nicht wählbar -> Standard
        self.assertEqual(prices.price_ttl(), config.PRICE_TTL)

    def test_market_hours(self):
        due, ttl = prices.is_due, 900
        # während der Handelszeit: im Intervall
        self.assertTrue(due("NESN.SW", self.ts(16, 10), self.ts(16, 10, 20), ttl))
        self.assertFalse(due("NESN.SW", self.ts(16, 10), self.ts(16, 10, 10), ttl))
        # nach Schluss: genau eine Abfrage nach 18:00 (Schlusskurs), dann Ruhe bis zur Eröffnung
        self.assertTrue(due("NESN.SW", self.ts(16, 17, 50), self.ts(16, 20), ttl))
        self.assertFalse(due("NESN.SW", self.ts(16, 18, 5), self.ts(16, 23), ttl))
        self.assertFalse(due("NESN.SW", self.ts(16, 18, 5), self.ts(17, 8, 55), ttl))
        self.assertTrue(due("NESN.SW", self.ts(16, 18, 5), self.ts(17, 9, 15), ttl))
        # Wochenende (Sa 19./So 20.12.): nichts, ausser der Freitagsschluss fehlt noch
        self.assertFalse(due("NESN.SW", self.ts(18, 18, 10), self.ts(20, 12), ttl))
        self.assertTrue(due("NESN.SW", self.ts(18, 16), self.ts(19, 12), ttl))
        # Krypto, Devisen und Unbekanntes: immer im Intervall
        self.assertTrue(due("BTC-CHF", self.ts(19, 12), self.ts(19, 12, 20), ttl))
        self.assertTrue(due("USDCHF=X", self.ts(19, 12), self.ts(19, 12, 20), ttl))
        # Fonds: höchstens zweimal täglich
        self.assertFalse(due("0P0001.SW", self.ts(16, 9), self.ts(16, 16), ttl))
        self.assertTrue(due("0P0001.SW", self.ts(16, 9), self.ts(16, 21, 5), ttl))
        # fehlgeschlagene Abfrage: auch ausserhalb der Börsenzeit im Intervall erneut versuchen
        self.assertTrue(due("NESN.SW", self.ts(16, 22), self.ts(16, 22, 20), ttl, "Yahoo: timeout"))
        self.assertTrue(due("NESN.SW", None, self.ts(19, 12), ttl))

    def test_backoff_on_429(self):
        def limited(url, timeout=15):
            raise urllib.error.HTTPError(url, 429, "Too Many Requests", {}, None)
        orig = prices.http_json
        prices.http_json = limited
        try:
            with self.assertRaises(RuntimeError):
                prices.fetch_yahoo("NESN.SW")
            self.assertTrue(prices.yahoo_paused())
            self.assertEqual(prices.YAHOO_BACKOFF["delay"], prices.BACKOFF_FIRST)
            with self.assertRaises(RuntimeError):
                prices.fetch_yahoo("NESN.SW")
            self.assertEqual(prices.YAHOO_BACKOFF["delay"], 2 * prices.BACKOFF_FIRST)
            self.assertEqual(prices.refresh_prices()["status"], "pausiert")   # automatisch: nichts abfragen
        finally:
            prices.http_json = orig


class SetupCode(unittest.TestCase):
    """Ersteinrichtung nur mit Einrichtungscode, und nur einmal – auch bei gleichzeitigen Anfragen."""

    def setUp(self):
        store.set_setting("auth_hash", None)
        store.set_setting("auth_user", None)
        auth.setup_code_clear()
        server.FAILED.clear()
        self.httpd = server.Server(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.httpd.server_address[1]}"

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        server.FAILED.clear()

    def call(self, path, body=None):
        req = urllib.request.Request(self.url + path, data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())
        except OSError:
            return None, None

    def test_code_required_and_single_use(self):
        st = self.call("/api/auth/status")[1]
        self.assertTrue(st["setup_required"] and st["setup_code"])
        code = auth.SETUP_CODE_FILE.read_text(encoding="ascii").strip()
        self.assertRegex(code, r"^[A-Z2-9]{4}-[A-Z2-9]{4}$")
        pw = {"username": "neu", "password": "langespasswort"}
        self.assertEqual(self.call("/api/setup", pw)[0], 403)
        self.assertEqual(self.call("/api/setup", dict(pw, setup_code="AAAA-AAAA"))[0], 403)
        self.assertEqual(self.call("/api/setup", dict(pw, password="kurz", setup_code=code))[0], 400)
        codes = []
        threads = [threading.Thread(target=lambda: codes.append(self.call("/api/setup", dict(pw, setup_code=code.lower()))[0]))
                   for _ in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(codes.count(200), 1, codes)
        self.assertTrue(all(c in (200, 409, None) for c in codes), codes)
        self.assertFalse(auth.SETUP_CODE_FILE.exists())
        self.assertFalse(self.call("/api/auth/status")[1]["setup_code"])

    def test_wrong_codes_lock_out(self):
        auth.setup_code()
        for _ in range(server.MAX_FAILS):
            self.assertEqual(self.call("/api/setup", {"password": "langespasswort", "setup_code": "AAAA-AAAA"})[0], 403)
        right = auth.SETUP_CODE_FILE.read_text(encoding="ascii").strip()
        self.assertEqual(self.call("/api/setup", {"password": "langespasswort", "setup_code": right})[0], 429)

    def test_local_mode_needs_no_code(self):
        old = auth.LOCAL
        try:
            auth.LOCAL = True
            self.assertFalse(auth.setup_code_required())
        finally:
            auth.LOCAL = old


class Restore(unittest.TestCase):
    def test_base_currency_applied_immediately(self):
        old = config.BASE
        try:
            bk = store.make_backup()
            bk["settings"]["base_ccy"] = "EUR"
            bk["transactions"].append(["kaputt"])            # falsche Zeilenlänge wird übersprungen
            bk["prices"] = [["X.SW", "2024-01-02", 10.5], ["X.SW", "2024-01-03", "kaputt"],
                            ["X.SW", "2024-13-45", 11.0], ["X.SW", "2024-01-04", 1e308 * 10]]
            store.restore_backup(bk)
            self.assertEqual(config.BASE, "EUR")
            with store.db_tx() as con:
                self.assertEqual([tuple(r) for r in con.execute("SELECT ticker, date, close FROM prices")],
                                 [("X.SW", "2024-01-02", 10.5)])
            with self.assertRaises(ValueError):
                store.restore_backup(dict(bk, portfolios_columns="id,name"))
        finally:
            store.set_setting("base_ccy", old)
            config.BASE = old


class LoginLock(unittest.TestCase):
    """Parallele Fehlversuche dürfen die Grenze von 5 Versuchen nicht überschreiten."""

    @classmethod
    def setUpClass(cls):
        store.set_setting("auth_user", "test")
        store.set_setting("auth_hash", auth.hash_pw("richtig123", iterations=20_000))
        cls.httpd = server.Server(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.httpd.server_address[1]}"

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def setUp(self):
        server.FAILED.clear()

    def login(self, pw, path="/api/login"):
        body = json.dumps({"username": "test", "password": pw, "code": "AAAAA-AAAAA-AAAAA-AAAAA-AAAAA"}).encode()
        req = urllib.request.Request(self.url + path, data=body, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status
        except urllib.error.HTTPError as e:
            return e.code
        except OSError:            # Verbindung abgewiesen (Warteschlange des Testservers voll)
            return None

    def test_parallel_failures_are_capped(self):
        codes = []
        threads = [threading.Thread(target=lambda: codes.append(self.login("falsch999"))) for _ in range(25)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(codes.count(401), server.MAX_FAILS, codes)
        self.assertTrue(all(c in (401, 429, None) for c in codes), codes)
        self.assertGreater(codes.count(429), 0, codes)
        self.assertEqual(self.login("richtig123"), 429)       # Sperre gilt auch für das richtige Passwort

    def test_success_does_not_count(self):
        for _ in range(server.MAX_FAILS + 2):
            self.assertEqual(self.login("richtig123"), 200)

    def test_recovery_parallel_capped(self):
        codes = []
        threads = [threading.Thread(target=lambda: codes.append(self.login("x", "/api/recovery"))) for _ in range(12)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(codes.count(401), server.MAX_FAILS, codes)


class SavingsPots(unittest.TestCase):
    """Sparkonto-Portfolio: Kontoauszug-Import (erfundene Beispieldatei), Saldo/Zinsen und Töpfe."""

    def setUp(self):
        with store.db_tx() as con:
            self.pid = con.execute("INSERT INTO portfolios(name, sort, kind) VALUES ('Sparen', 9, 'savings')").lastrowid

    def import_sample(self, account):
        text = (ROOT / "beispiel-csv" / "sparkonto_willbe.csv").read_text(encoding="utf-8-sig")
        r = importers.parse(text, account=account)
        self.assertEqual(r["provider"], "bank")
        self.assertEqual(r["skipped"], [])
        txs = store.with_hashes(r["transactions"])
        with store.db_tx() as con:
            for t in txs:
                store.ensure_asset(con, t)
                con.execute("""INSERT INTO transactions (portfolio_id,date,type,asset,quantity,price,currency,fee,total,
                               source,note,hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
                            (self.pid, t["date"], t["type"], t["asset"], 0, 0, t["currency"], 0, t["total"],
                             t["source"], t["note"], t["hash"]))
        return txs

    def test_import_types_and_notes(self):
        txs = self.import_sample("Konto A")
        types = [t["type"] for t in txs]
        self.assertEqual((types.count("deposit"), types.count("withdrawal"), types.count("interest")), (9, 2, 4))
        self.assertTrue(all(t["asset"] == "Konto A" and t["asset_class"] == "cash" for t in txs))
        notes = {t["note"] for t in txs}
        self.assertIn("Gutschrift – Ferien", notes)              # Zahlungszweck bleibt, Adresse nicht
        self.assertIn("Abschluss – Periode 31.12.2024-31.03.2025", notes)
        self.assertFalse(any("Muster" in n or "8000" in n for n in notes), notes)
        self.assertAlmostEqual(sum(t["total"] for t in txs), 7644.10, places=2)   # = Saldo der letzten Zeile

    def test_summary_and_pots(self):
        self.import_sample("Konto A")
        s = portfolio.compute_summary(self.pid)
        self.assertEqual(s["kind"], "savings")
        self.assertAlmostEqual(s["kpis"]["value"], 7644.10, places=2)
        self.assertAlmostEqual(s["kpis"]["interest"], 44.10, places=2)
        self.assertAlmostEqual(s["kpis"]["gain_total"], 44.10, places=2)   # Gewinn = Zinsen
        self.assertAlmostEqual(s["kpis"]["flows"]["net"], 7600.0, places=2)
        acc = holding(s, "Konto A")
        self.assertTrue(acc["is_account"])
        self.assertAlmostEqual(acc["value"], 7644.10, places=2)
        self.assertAlmostEqual(s["history"][-1][1], 7644.10, places=2)
        self.assertAlmostEqual(s["pots"]["free"], 7644.10, places=2)
        with store.db_tx() as con:
            a = pots.create_pot(con, self.pid, {"name": "Ferien", "target": "3000"})
            b = pots.create_pot(con, self.pid, {"name": "Notgroschen"})
            pots.add_move(con, self.pid, {"account": "Konto A", "to": a, "amount": 2000})
            with self.assertRaises(ValueError):          # mehr als frei
                pots.add_move(con, self.pid, {"account": "Konto A", "to": b, "amount": 6000})
            with self.assertRaises(ValueError):          # unbekanntes Konto
                pots.add_move(con, self.pid, {"account": "X", "to": b, "amount": 1})
            pots.add_move(con, self.pid, {"account": "Konto A", "from": a, "to": b, "amount": 500})
            with self.assertRaises(ValueError):          # Topf hat nur noch 1500
                pots.add_move(con, self.pid, {"account": "Konto A", "from": a, "to": b, "amount": 1600})
        st = portfolio.compute_summary(self.pid)["pots"]
        by = {p["name"]: p for p in st["pots"]}
        self.assertEqual((by["Ferien"]["amount"], by["Notgroschen"]["amount"]), (1500.0, 500.0))
        self.assertEqual(by["Ferien"]["progress"], 50.0)
        self.assertAlmostEqual(st["free"], 7644.10 - 2000, places=2)
        first = st["moves"][-1]["id"]            # neueste zuerst -> letzte = erste Verschiebung
        with store.db_tx() as con:
            with self.assertRaises(ValueError):      # 500 davon liegen schon im Notgroschen
                pots.delete_move(con, self.pid, first)
            pots.delete_pot(con, self.pid, a)        # Ferien weg: Notgroschen behält seine 500
        st = portfolio.compute_summary(self.pid)["pots"]
        self.assertEqual([(p["name"], p["amount"]) for p in st["pots"]], [("Notgroschen", 500.0)])
        self.assertAlmostEqual(st["free"], 7644.10 - 500, places=2)
        self.assertEqual(st["over"], [])

    def test_pot_order(self):
        self.import_sample("Konto A")
        with store.db_tx() as con:
            a, b, c = (pots.create_pot(con, self.pid, {"name": n}) for n in ("A", "B", "C"))
            pots.order_pots(con, self.pid, [c, a, b])
        names = lambda: [p["name"] for p in portfolio.compute_summary(self.pid)["pots"]["pots"]]   # noqa: E731
        self.assertEqual(names(), ["C", "A", "B"])
        with store.db_tx() as con:
            pots.order_pots(con, self.pid, [b])                  # fehlende Töpfe bleiben in alter Reihenfolge
        self.assertEqual(names(), ["B", "C", "A"])
        with store.db_tx() as con:
            for bad in ([a, a], [999999], ["x"], "1,2", None):
                with self.assertRaises(ValueError):
                    pots.order_pots(con, self.pid, bad)
        self.assertEqual(names(), ["B", "C", "A"])

    def test_swiss_bank_formats(self):
        """Erfundene Kontoauszüge im Format verschiedener Schweizer Banken: Bank erkannt, Summe = Schlusssaldo."""
        expect = {"zkb": ("ZKB", 9314.35, 4), "ubs": ("UBS", 6038.15, 5), "ubs_en": ("UBS", 3506.15, 3),
                  "postfinance": ("PostFinance", 2601.10, 4), "raiffeisen": ("Raiffeisen", 2205.40, 3),
                  "migrosbank": ("Migros Bank / Valiant", 1804.55, 3), "neon": ("Neon", 750.0, 2),
                  "yuh": ("Yuh", 1050.0, 2), "bcv": ("BCV", 1253.25, 3), "bekb": ("BEKB", 1102.80, 3),
                  "bancastato": ("BancaStato", 1501.90, 3), "willbe": ("Will Be", 7644.10, 15)}
        for key, (bank, total, n) in expect.items():
            with self.subTest(bank=key):
                text = (ROOT / "beispiel-csv" / f"sparkonto_{key}.csv").read_text(encoding="utf-8-sig")
                r = importers.parse(text)
                self.assertEqual((r["provider"], r["bank"], r["skipped"]), ("bank", bank, []))
                self.assertEqual(len(r["transactions"]), n)
                self.assertAlmostEqual(sum(t["total"] for t in r["transactions"]), total, places=2)
                self.assertTrue(all(t["asset"] == bank for t in r["transactions"]))   # Standardname = Bank
                if key not in ("neon", "yuh"):          # diese Beispiele enthalten keinen Zins
                    self.assertIn("interest", {t["type"] for t in r["transactions"]})
        ubs = importers.parse((ROOT / "beispiel-csv" / "sparkonto_ubs.csv").read_text(encoding="utf-8-sig"))
        self.assertEqual([t["type"] for t in ubs["transactions"]][-1], "tax")       # Verrechnungssteuer
        # Wertpapier-Dateien bleiben bei ihrem Importer
        gen = importers.parse((ROOT / "beispiel-csv" / "generisch_beispiel.csv").read_text(encoding="utf-8-sig"))
        self.assertNotEqual(gen["provider"], "bank")

    def test_two_accounts(self):
        self.import_sample("Konto A")
        self.import_sample("Konto B")
        s = portfolio.compute_summary(self.pid)
        self.assertEqual(sorted(h["symbol"] for h in s["holdings"]), ["Konto A", "Konto B"])
        self.assertAlmostEqual(s["kpis"]["value"], 2 * 7644.10, places=2)
        with store.db_tx() as con:
            p = pots.create_pot(con, self.pid, {"name": "Auto"})
            pots.add_move(con, self.pid, {"account": "Konto A", "to": p, "amount": 1000})
            pots.add_move(con, self.pid, {"account": "Konto B", "to": p, "amount": 250.5})
        st = portfolio.compute_summary(self.pid)["pots"]
        self.assertEqual(st["pots"][0]["amount"], 1250.5)
        self.assertEqual(st["pots"][0]["by_account"], {"Konto A": 1000.0, "Konto B": 250.5})
        free = {a["symbol"]: a["free"] for a in st["accounts"]}
        self.assertAlmostEqual(free["Konto B"], 7644.10 - 250.5, places=2)


    def test_bank_detection_and_types(self):
        """Eigene Transaktionslisten sind kein Kontoauszug; «Mietzins» ist keine Gebühr, Zins inkl. VST kein Steuerabzug."""
        r = importers.parse("Date,Type,Asset,Amount,Description\n2024-01-02,dividend,NESN,12.5,Dividende\n")
        self.assertNotEqual(r["provider"], "bank")
        bt = importers._bank_type
        self.assertEqual([bt("Mietzins Wohnung", -1500), bt("Hypothekarzins", -800), bt("Zinsabschluss", 3),
                          bt("Habenzins", 2), bt("Zinsabschluss inkl. Verrechnungssteuer", 12.3),
                          bt("Verrechnungssteuer", -1.2), bt("Interessi creditori", 1), bt("Kontoführung", -5)],
                         ["withdrawal", "withdrawal", "interest", "interest", "interest", "tax", "interest", "fee"])

    def test_foreign_currency_pots(self):
        """Töpfe rechnen in Basiswährung – gleich wie die Anzeige (Kurs am Buchungstag)."""
        with store.db_tx() as con:
            con.execute("DELETE FROM prices WHERE ticker='EURCHF=X'")
            con.execute("INSERT INTO prices(ticker, date, close) VALUES ('EURCHF=X', '2025-01-01', 0.9)")
            store.ensure_asset(con, dict(asset="Euro-Konto", asset_class="cash", name=""))
            con.execute("INSERT INTO transactions (portfolio_id,date,type,asset,quantity,price,currency,fee,total,source,"
                        "note,hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                        (self.pid, "2025-01-02", "deposit", "Euro-Konto", 0, 0, "EUR", 0, 1000, "x", "", "fx-1"))
        st = portfolio.compute_summary(self.pid)["pots"]
        self.assertAlmostEqual(st["accounts"][0]["free"], 900.0, places=2)
        with store.db_tx() as con:
            p = pots.create_pot(con, self.pid, {"name": "Ferien"})
            with self.assertRaises(ValueError):          # 950 CHF > 900 CHF frei (früher: < 1000 EUR erlaubt)
                pots.add_move(con, self.pid, {"account": "Euro-Konto", "to": p, "amount": 950})
            pots.add_move(con, self.pid, {"account": "Euro-Konto", "to": p, "amount": 900})

    def test_undo_and_rename(self):
        self.import_sample("Konto A")
        with store.db_tx() as con:
            p = pots.create_pot(con, self.pid, {"name": "Ferien"})
            pots.add_move(con, self.pid, {"account": "Konto A", "to": p, "amount": 7000})
            pots.add_move(con, self.pid, {"account": "Konto A", "from": p, "amount": 7000})
            back = con.execute("SELECT MAX(id) FROM pot_moves").fetchone()[0]
            con.execute("INSERT INTO transactions (portfolio_id,date,type,asset,quantity,price,currency,fee,total,"
                        "source,note,hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                        (self.pid, "2025-12-31", "withdrawal", "Konto A", 0, 0, "CHF", 0, -7000, "x", "", "wd-1"))
            with self.assertRaises(ValueError):          # Rückgängig würde 7000 zuteilen, es sind nur 644.10 da
                pots.delete_move(con, self.pid, back)
            pots.add_move(con, self.pid, {"account": "Konto A", "to": p, "amount": 600})
            # Konto umbenannt: Zuteilungen wandern mit
            con.execute("UPDATE transactions SET asset='Konto Neu' WHERE portfolio_id=? AND asset='Konto A'", (self.pid,))
            pots.rename_account(con, self.pid, "Konto A", "Konto Neu")
        st = portfolio.compute_summary(self.pid)["pots"]
        self.assertEqual(st["pots"][0]["by_account"], {"Konto Neu": 600.0})
        self.assertEqual(st["over"], [])
        with store.db_tx() as con:          # Konto ohne Buchungen: Geld lässt sich noch aus dem Topf nehmen
            con.execute("DELETE FROM transactions WHERE portfolio_id=?", (self.pid,))
            pots.add_move(con, self.pid, {"account": "Konto Neu", "from": p, "amount": 600})
            with self.assertRaises(ValueError):
                pots.add_move(con, self.pid, {"account": "Konto Neu", "to": p, "amount": 1})
            with self.assertRaises(ValueError):          # Töpfe nur in Sparkonto-Portfolios
                pots.savings_pid(con, {"portfolio": 1})
            self.assertEqual(pots.savings_pid(con, {"portfolio": self.pid}), self.pid)


class MuniCsv(unittest.TestCase):
    HEAD = '"STATYEAR","COMMUNITY","STF_O_KIRCHE1","STF_REF1"\n'

    def csv(self, head, decided):
        return head + "".join(f'2027,"G{i}",{"100" if i < decided else ""},\n' for i in range(60))

    def test_new_and_old_year_column(self):
        for head in (self.HEAD, self.HEAD.replace("STATYEAR", "YEAR")):
            data, _ = muni.parse_zh_muni_csv(self.csv(head, 3))     # erst wenige Gemeinden beschlossen
            self.assertEqual(len(data["2027"]), 3)

    def test_wrong_format(self):
        with self.assertRaises(ValueError):
            muni.parse_zh_muni_csv('"A","B"\n1,2\n')

    def test_partial_year_loads_previous_from_history(self):
        hist = '"YEAR","GDE_NAME","STF_O_KIRCHE1"\n' + "".join(f'2026,"G{i}",90\n' for i in range(60))
        files = {muni.MUNI_SOURCES["ZH"]: self.csv(self.HEAD, 3), muni.MUNI_HISTORY["ZH"]: hist}
        with mock.patch.object(muni, "_fetch_csv", files.__getitem__):
            muni.refresh_muni_rates("ZH", force=True)
        rates = muni.muni_state()["rates"]["ZH"]
        self.assertEqual((len(rates["2027"]), len(rates["2026"])), (3, 60))


class IbkrCorporateActions(unittest.TestCase):
    STMT = ("Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,Proceeds,Comm/Fee\n"
            'Trades,Data,Order,Stocks,CHF,{s},"2025-01-10, 10:00:00",100,10,-1000,0\n'
            "Corporate Actions,Header,Asset Category,Currency,Report Date,Date/Time,Description,Quantity,Proceeds,Value\n")
    LEG = 'Corporate Actions,Data,Stocks,CHF,2025-06-02,"2025-06-02, 20:25:00","{s}(US1) Split 1 for 10 ({own}, CORP, US2)",{q},0,0\n'

    def run_import(self, sym, legs, legacy=False):
        pid = new_portfolio("CA " + sym)
        text = self.STMT.format(s=sym) + "".join(self.LEG.format(s=sym, own=o, q=q) for o, q in legs)

        class H(server.Handler):
            def __init__(h):
                h.path, h.out = "/", None

            def _send(h, code, body, *a, **k):
                h.out = body

        def imp():
            with mock.patch.object(server, "spawn", lambda *a: None):
                h = H()
                h._import({"text": text, "portfolio": pid}, True)
            return h.out

        if legacy:          # Stand vor der Korrektur: Kauf und Verkauf zum Preis 0
            old = [dict(date="2025-06-02", type="buy" if q > 0 else "sell", asset=sym, quantity=float(abs(q)),
                        price=0.0, total=0.0, source="IBKR") for _, q in legs]
            with store.db_tx() as con:
                for t in store.with_hashes(old):
                    con.execute("""INSERT INTO transactions (portfolio_id,date,type,asset,quantity,price,currency,fee,
                                   total,source,hash) VALUES (?,?,?,?,?,0,'CHF',0,0,'IBKR',?)""",
                                (pid, t["date"], t["type"], sym, t["quantity"], t["hash"]))
        res = imp()
        h = portfolio.compute_summary(pid)["holdings"][0]
        self.assertEqual(imp()["imported"], 0)                 # nochmals importieren ändert nichts
        return res, (h["quantity"], round(h["cost"], 2), round(h["realized"], 2))

    def test_reverse_split_keeps_cost_in_any_order(self):
        for sym, legs in (("AAA", [("AAA", 10), ("AAA.OLD", -100)]), ("BBB", [("BBB.OLD", -100), ("BBB", 10)])):
            self.assertEqual(self.run_import(sym, legs)[1], (10, 1000, 0))

    def test_new_isin_changes_nothing(self):
        self.assertEqual(self.run_import("CCC", [("CCC", 100), ("CCC.OLD", -100)])[1], (100, 1000, 0))

    def test_old_broken_rows_are_replaced(self):
        for sym, legs in (("DDD", [("DDD", 10), ("DDD.OLD", -100)]), ("EEE", [("EEE", 100), ("EEE.OLD", -100)])):
            res, state = self.run_import(sym, legs, legacy=True)
            self.assertEqual((res["fixed"], state), (1, (10 if sym == "DDD" else 100, 1000, 0)))


class OwnExportAndNames(unittest.TestCase):
    def handler(self):
        class H(server.Handler):
            def __init__(h):
                h.path, h.out = "/", None

            def _send(h, code, body, *a, **k):
                h.out = body
        return H()

    def new_again(self, pid):
        h = self.handler()
        h._export_csv(pid)
        h2 = self.handler()
        h2._import({"text": h.out.lstrip("\ufeff"), "portfolio": pid}, False)
        return h2.out["count_new"]

    def test_manual_edit_and_reimport(self):
        pid = new_portfolio("Namen")
        name = "Some World Index Fund"
        base = dict(portfolio=pid, type="buy", asset=name, quantity=1.5, price=12345.123456, date="2025-01-02",
                    currency="CHF")
        with mock.patch.object(server, "spawn", lambda *a: None):
            for _ in range(2):                          # zwei gleiche Buchungen von Hand
                self.handler()._add_manual(dict(base))
            with store.db_tx() as con:
                tx = dict(con.execute("SELECT * FROM transactions WHERE portfolio_id=?", (pid,)).fetchone())
            self.assertEqual(tx["asset"], name)
            self.assertEqual(self.new_again(pid), 0)
            self.handler()._edit_tx(tx["id"], dict(tx, note="nur Notiz", quantity=2, total=""))
            self.handler()._add_manual(dict(base, asset=name.lower()))
        with store.db_tx() as con:
            assets = {r[0] for r in con.execute("SELECT asset FROM transactions WHERE portfolio_id=?", (pid,))}
        self.assertEqual(assets, {name})
        self.assertEqual(self.new_again(pid), 0)

    def test_savings_account_name_survives_reimport(self):
        pid = new_portfolio("Spar")
        with store.db_tx() as con:
            con.execute("UPDATE portfolios SET kind='savings' WHERE id=?", (pid,))
        with mock.patch.object(server, "spawn", lambda *a: None):
            self.handler()._add_manual(dict(portfolio=pid, type="deposit", asset="Will Be", total=500,
                                            date="2025-02-01", currency="CHF"))
        self.assertEqual(self.new_again(pid), 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
