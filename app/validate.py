"""Prüfung von Transaktionen (Datum, Zahlen, Typ) vor dem Speichern."""
import math
import re
from datetime import date, timedelta

from config import TX_TYPES


DATE_GLOB = "[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]"
# Yahoo-Ticker eines Vergleichsindex, z.B. VT, CHSPI.SW, ^SSMI, BTC-USD
BENCH_RX = re.compile(r"^[A-Za-z0-9^][A-Za-z0-9.^=\-]{0,23}$")
MIN_DATE = "1950-01-01"       # früher = Tippfehler (z.B. Jahr 0025): der Verlauf hätte sonst Hunderttausende Tage
ISO_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")


# Zellen, die mit diesen Zeichen beginnen, führt Excel/LibreOffice als Formel aus (z.B. Buchungstext aus einem
# Kontoauszug). Der Export stellt ihnen ein Hochkomma voran, der Import entfernt es wieder.
CSV_FORMULA = ("=", "+", "-", "@", "\t", "\r")


def csv_text(v):
    v = str(v or "")
    return "'" + v if v.startswith(CSV_FORMULA) else v


def csv_untext(v):
    return v[1:] if v.startswith("'") and v[1:].startswith(CSV_FORMULA) else v


def is_iso_date(s):
    """True für ein existierendes Datum JJJJ-MM-TT ab 1950 (nicht nur das Format: 2024-13-45 ist ungültig)."""
    if not isinstance(s, str) or not ISO_DATE.fullmatch(s) or s < MIN_DATE:
        return False
    try:
        date.fromisoformat(s)
    except ValueError:
        return False
    return True


def valid_date(s):
    if not is_iso_date(s):
        raise ValueError("Ungültiges Datum")
    return s


# Reverse Split bzw. Umbuchung aus einem IBKR-Auszug: Abgang ohne Erlös, der Einstandswert bleibt erhalten
SPLIT_NOTE = "Split/Umbuchung: "


def keeps_cost(t):
    return t["type"] == "sell" and not t["total"] and not t["price"] and str(t["note"] or "").startswith(SPLIT_NOTE)


MAX_ABS = 1e15     # grösster erlaubter Betrag (Menge, Kurs, Summe): Produkte und Summen bleiben endlich


def fnum(v, default=0.0):
    """Zahl aus einer Eingabe; leer -> default. Unendlich/NaN und riesige Werte (deren Produkt unendlich würde)
    wären in JSON für den Browser unlesbar und legten die ganze Übersicht lahm."""
    if v is None or v == "":
        return default
    try:
        x = float(v)
    except (TypeError, ValueError):
        raise ValueError("Ungültige Zahl") from None
    if not math.isfinite(x) or abs(x) > MAX_ABS:
        raise ValueError("Ungültige Zahl")
    return x


def sane_price(v):
    """Gespeicherter manueller Kurs, falls brauchbar (endlich, > 0, im erlaubten Bereich), sonst None."""
    return v if isinstance(v, (int, float)) and math.isfinite(v) and 0 < v <= MAX_ABS else None


def normalize_tx(b, base):
    """Prüft eine manuell erfasste oder bearbeitete Transaktion und vereinheitlicht Vorzeichen und Betrag."""
    if not isinstance(b, dict):
        raise ValueError("Ungültige Daten")
    typ = b.get("type", "buy")
    if typ not in TX_TYPES:
        raise ValueError("Ungültiger Typ")
    asset = str(b.get("asset") or "").strip().upper()
    if not asset:
        raise ValueError("Asset fehlt")
    qty, price, fee = fnum(b.get("quantity")), fnum(b.get("price")), fnum(b.get("fee"))
    total = fnum(b.get("total"), qty * price + (fee if typ == "buy" else -fee))
    if not math.isfinite(total):          # z.B. Menge × Kurs ausserhalb des Zahlenbereichs
        raise ValueError("Ungültige Zahl")
    if typ in ("tax", "fee", "withdrawal"):
        total = -abs(total)
    elif typ in ("interest", "deposit"):
        total = abs(total)
    ccy = str(b.get("currency") or base).strip().upper()
    if not re.fullmatch(r"[A-Z]{3}", ccy):
        raise ValueError("Unbekannte Währung")
    return dict(date=valid_date(b.get("date")), type=typ, asset=asset, quantity=qty, price=price,
                currency=ccy, fee=fee, total=total, note=str(b.get("note") or ""))


def check_entry(b, tx, today=None):
    """Von Hand erfasste Buchung auf Vollständigkeit prüfen. Importe prüft import_problem(), dort sind z.B. Käufe
    ohne Preis (Kapitalmassnahmen) erlaubt. Ein ausdrücklich eingegebener Betrag 0 (z.B. geschenkte Anteile) gilt."""
    # ein Tag Reserve: der Browser kann in einer Zeitzone sein, in der schon morgen ist
    if tx["date"] > ((today or date.today()) + timedelta(days=1)).isoformat():
        raise ValueError("Das Datum liegt in der Zukunft")
    empty = lambda k: b.get(k) in (None, "")  # noqa: E731
    if tx["type"] in ("buy", "sell"):
        if tx["quantity"] <= 0:
            raise ValueError("Bitte die Menge eingeben")
        if empty("price") and empty("total"):
            raise ValueError("Bitte Kurs oder Betrag eingeben")
    elif not tx["total"] and not tx["quantity"]:
        raise ValueError("Bitte den Betrag eingeben")


def import_problem(t):
    """Grund, warum eine importierte Transaktion nicht gespeichert werden kann (sonst None)."""
    if not is_iso_date(t.get("date")):
        return "Datum unlesbar"
    for k in ("quantity", "price", "fee", "total"):
        v = t.get(k)
        if not isinstance(v, (int, float)) or not math.isfinite(v) or abs(v) > MAX_ABS:
            return "ungültige Zahl"
    return None
