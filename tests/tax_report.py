#!/usr/bin/env python3
"""Jahresabschluss Steuern: Kursliste (erfundene Mini-Liste im ESTV-Format) lesen, Zuordnung, Abwählen, Töpfe,
Säule 3a. Nur Standardbibliothek.

  python3 tests/tax_report.py
"""
import io
import os
import sys
import tempfile
import zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TMP = tempfile.mkdtemp(prefix="fd-tax-")
os.environ["FD_DATA_DIR"] = TMP
sys.path.insert(0, str(ROOT / "app"))

import kursliste  # noqa: E402
import taxreport  # noqa: E402
from store import db_tx, init_db, make_backup, restore_backup  # noqa: E402

NS = "http://xmlns.estv.admin.ch/ictax/2.2.0/kursliste"
TODAY = date(2026, 3, 1)


def xml(extra=""):
    return f"""<?xml version="1.0" encoding="ISO-8859-1"?>
<kursliste xmlns="{NS}" version="2.2.0.0" creationDate="2026-02-01T10:00:00" year="2025"{extra}>
<share isin="US0000000001" securityType="SHARE.COMMON"><yearend quotationType="PIECE" taxValueCHF="200"/>
  <payment paymentDate="2025-05-15" exDate="2025-05-12" paymentValueCHF="1.5"/>
  <payment deleted="1" paymentDate="2025-05-15" paymentValueCHF="99"/>
  <payment paymentDate="2024-05-15" paymentValueCHF="99"/></share>
<fund isin="CH0000000002" securityType="FUND.DISTRIBUTION"><yearend quotationType="PIECE" taxValueCHF="150"/>
  <payment paymentDate="2025-03-13" exDate="2025-03-11" paymentValueCHF="2" withHoldingTax="1"/>
  <payment paymentDate="2025-03-13" paymentValueCHF="50" capitalGain="1" sign="(KG)"/></fund>
<fund isin="IE0000000003" securityType="FUND.ACCUMULATION"><yearend quotationType="PIECE" taxValueCHF="100"/>
  <payment paymentDate="2025-06-30" paymentValueCHF="1.25" paymentType="5" taxEvent="1"/></fund>
<fund isin="IE0000000099" securityType="FUND.ACCUMULATION"><yearend quotationType="PIECE" taxValueCHF="1"/></fund>
<currencyNote securityAppendix="BTC" denomination="1"><yearend quotationType="PIECE" taxValueCHF="70000"/></currencyNote>
<exchangeRateYearEnd currency="USD" year="2025" value="0.8"/>
<exchangeRateYearEnd currency="JPY" year="2025" denomination="100" value="0.5"/>
</kursliste>""".encode("iso-8859-1")


def zipped(data):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("kursliste_2025.xml", data)
        z.writestr("kursliste-2.2.0.xsd", "<x/>")
    return buf.getvalue()


def add_tx(pid, day, typ, asset, qty=0.0, price=0.0, total=0.0, ccy="CHF", account=""):
    with db_tx() as con:
        con.execute("INSERT INTO transactions(portfolio_id,date,type,asset,quantity,price,currency,fee,total,source,"
                    "account,hash) VALUES (?,?,?,?,?,?,?,0,?,?,?,hex(randomblob(16)))",
                    (pid, day, typ, asset, qty, price, ccy, total, "Test", account))


def row(rep, symbol):
    return next(r for r in rep["rows"] if r["symbol"] == symbol)


def main():
    # Parser
    res = kursliste.parse(zipped(xml()), ["US0000000001", "CH0000000002"], ["BTC"])
    assert set(res["titles"]) == {"US0000000001", "CH0000000002", "BTC"}, res["titles"].keys()
    assert res["year"] == 2025 and res["fx"] == {"USD": 0.8, "JPY": 0.005}, res
    assert len(res["titles"]["US0000000001"]["payments"]) == 2          # gelöschte Zahlung fehlt
    assert [p["chf"] for p in res["titles"]["CH0000000002"]["payments"]] == [2.0]     # Kapitalgewinn zählt nicht
    for bad, word in ((zipped(xml(' referingToDate="2025-11-01"')), "Delta"), (b"kein xml", "keine Kursliste"),
                      (b"<a/>", "keine Kursliste")):
        try:
            kursliste.parse(bad, [], [])
            raise AssertionError("erwartet: Fehler " + word)
        except ValueError as e:
            assert word in str(e), e

    init_db()
    with db_tx() as con:
        con.execute("DELETE FROM portfolios")
        for pid, name, kind in ((1, "IBKR", "standard"), (2, "Krypto", "standard"), (3, "Sparen", "savings"),
                                (4, "3a", "3a")):
            con.execute("INSERT INTO portfolios(id,name,sort,kind) VALUES (?,?,?,?)", (pid, name, pid, kind))
        for sym, cls in (("AAA", "stock"), ("CH0000000002", "etf"), ("IE0000000003", "etf"), ("BTC", "crypto")):
            con.execute("INSERT INTO assets(symbol,name,asset_class) VALUES (?,?,?)", (sym, sym, cls))
    add_tx(1, "2025-01-10", "buy", "AAA", 10, 100, 1000, "USD")
    add_tx(1, "2025-05-20", "sell", "AAA", 4, 100, 400, "USD")        # nach dem Ex-Tag: Dividende auf 10 Stück
    add_tx(1, "2025-05-15", "tax", "AAA", total=-2.0, ccy="CHF")
    add_tx(1, "2025-01-10", "buy", "CH0000000002", 8, 140, 1120)
    add_tx(1, "2025-04-01", "buy", "CH0000000002", 2, 140, 280)        # nach dem Ex-Tag: keine Dividende darauf
    add_tx(1, "2025-02-01", "buy", "IE0000000003", 20, 90, 1800)
    add_tx(2, "2025-02-01", "buy", "BTC", 0.1, 60000, 6000)
    add_tx(3, "2025-01-01", "deposit", "Bank", total=5000)
    add_tx(3, "2025-12-31", "interest", "Bank", total=100)
    add_tx(3, "2025-12-31", "tax", "Bank", total=-35)
    add_tx(4, "2025-01-05", "deposit", "CASH", total=7000, account="Mein 3a")
    add_tx(4, "2025-01-05", "deposit", "CASH", total=5000, account="Partner 3a")
    with db_tx() as con:
        con.execute("INSERT INTO pots(id,portfolio_id,name,sort) VALUES (1,3,'Fremd',1)")
        con.execute("INSERT INTO pot_moves(portfolio_id,date,account,to_pot,amount) VALUES (3,'2025-02-01','Bank',1,1200)")

    rep = taxreport.build(2025, "me", TODAY)
    assert rep["year"] == 2025 and rep["final"] and rep["list"] is None
    assert row(rep, "AAA")["needs_isin"] is True
    taxreport.remember_isins([{"asset": "AAA", "isin": "US0000000001"}])
    taxreport.upload_list(zipped(xml()), "kursliste_2025.zip")
    taxreport.update_cfg({"owner": {"1": "joint", "4:Partner 3a": "partner"}})

    rep = taxreport.build(2025, "me", TODAY)
    a = row(rep, "AAA")
    assert (a["quantity"], a["value"], a["inc_b"], a["inc_a"], a["wht"], a["source"]) == (6, 600, 7.5, 0, 1, "estv"), a
    s = row(rep, "CH0000000002")
    assert (s["value"], s["inc_a"], s["inc_b"]) == (750, 8, 0), s
    f = row(rep, "IE0000000003")
    assert (f["value"], f["inc_b"]) == (1000, 12.5), f                 # thesaurierter Ertrag, halber Anteil
    assert row(rep, "BTC")["value"] == 7000
    b = row(rep, "Bank")
    assert (b["value"], b["inc_a"], b["inc_b"]) == (5065, 100, 0), b
    assert rep["a3"]["total"] == 7000, rep["a3"]
    assert rep["totals"]["vst"] == round((8 + 100) * 0.35, 2)

    assert taxreport.build(2025, "partner", TODAY)["a3"]["total"] == 5000
    partner = taxreport.build(2025, "partner", TODAY)
    assert {r["symbol"] for r in partner["rows"]} == {"AAA", "CH0000000002", "IE0000000003"}
    both = taxreport.build(2025, "both", TODAY)
    assert row(both, "AAA")["value"] == 1200 and both["a3"]["total"] == 12000

    taxreport.update_cfg({"excl": {"2:BTC": "other", "pot:1:Bank": "not_mine"}})
    rep = taxreport.build(2025, "me", TODAY)
    assert row(rep, "Bank")["value"] == 3865 and not any(r["symbol"] == "BTC" for r in rep["rows"])
    assert sorted(x["value"] for x in rep["excluded"]) == [1200, 7000], rep["excluded"]
    taxreport.update_cfg({"excl": {"2:BTC": None}})
    assert row(taxreport.build(2025, "me", TODAY), "BTC")["value"] == 7000

    # Titel, der erst nach dem Hochladen dazukommt: wird aus der gespeicherten Datei nachgelesen
    with db_tx() as con:
        con.execute("INSERT INTO assets(symbol,name,asset_class) VALUES ('IE0000000099','Neu','etf')")
    add_tx(2, "2025-03-01", "buy", "IE0000000099", 5, 2, 10)
    assert row(taxreport.build(2025, "me", TODAY), "IE0000000099")["value"] == 5

    for body in ({"owner": {"1": "x"}}, {"isin": {"AAA": "123"}}, {"excl": {"a": "<b>"}}):
        try:
            taxreport.update_cfg(body)
            raise AssertionError(f"erwartet: Fehler bei {body}")
        except ValueError:
            pass

    # Zuordnung und eingelesene Liste sind in der Sicherung
    backup = make_backup()
    taxreport.delete_list(2025)
    assert taxreport.build(2025, "me", TODAY)["list"] is None
    restore_backup(backup)
    assert taxreport.build(2025, "me", TODAY)["list"]["year"] == 2025
    print("Jahresabschluss: OK")


if __name__ == "__main__":
    main()
