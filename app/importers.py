"""CSV-Importer für verschiedene Anbieter.

Jeder Importer liefert eine Liste normalisierter Transaktionen:
    {date, type, asset, asset_class, quantity, price, currency, fee, total,
     source, note, name?, listing_exchange?}

type:  buy | sell | dividend | tax | interest | fee | deposit | withdrawal | transfer
       (interest/fee: Kontozinsen bzw. Kontogebühren; deposit/withdrawal: eigene Ein-/Auszahlungen;
        transfer: Übertrag zwischen Stiftungen/Depots, Betrag mit Vorzeichen (+ ein, − aus); alle mit Asset "CASH")
quantity: immer positiv
total: Betrag in `currency` (bei buy inkl. Gebühren, bei sell netto erhalten)
"""
import csv
import io
import math
import re
from datetime import datetime

from validate import SPLIT_NOTE, csv_untext


class ImportErrorDetail(Exception):
    pass


# --------------------------------------------------------------------------
# Hilfsfunktionen
# --------------------------------------------------------------------------

def read_rows(text):
    text = text.lstrip("﻿")
    sample = text[:5000]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        delim = dialect.delimiter
    except csv.Error:
        delim = ";" if sample.count(";") > sample.count(",") else ","
    return [r for r in csv.reader(io.StringIO(text), delimiter=delim) if any(c.strip() for c in r)]


def parse_num(v):
    """Robuste Zahl: 1'234.56 | 1,234.56 | 1.234,56 | -12 | CHF 50.00 | (12.5)"""
    if v is None:
        return None
    s = str(v).strip()
    if not s or s in {"-", "--", "N/A", "n/a"}:
        return None
    s = s.replace("\u2212", "-")           # typografisches Minus (z.B. aus PDF-Belegen) – sonst ginge das Vorzeichen verloren
    neg = s.startswith("(") and s.endswith(")")
    s = s.replace("'", "").replace("’", "")
    # e/E nur bei wissenschaftlicher Schreibweise behalten – sonst würde z.B. «EUR 12.50» zu «E12.50»
    s = s.replace(" ", "") if re.fullmatch(r"[-+]?\d+(?:\.\d+)?[eE][-+]?\d+", s.replace(" ", "")) \
        else re.sub(r"[^\d,.\-]", "", s)
    s = re.sub(r"(?<=\d)[.,]-+$", "", s)       # Schweizer Schreibweise ohne Rappen: 100.- | 1'234.--
    if re.fullmatch(r"[\d.,]*\d-", s):         # nachgestelltes Minus: 50.00-
        s = "-" + s[:-1]
    if not s or s in {"-", "."}:
        return None
    if re.fullmatch(r"-?\d{1,3}(?:([.,])\d{3})(?:\1\d{3})+", s):
        s = s.replace(",", "").replace(".", "")   # mehrere Tausendertrennzeichen ohne Dezimalstellen: 1.234.567
    elif "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        parts = s.split(",")
        # 1,234 (Tausender) vs 12,5 (Dezimal)
        if len(parts) == 2 and len(parts[1]) == 3 and len(parts[0].lstrip("-")) <= 3 and parts[0].lstrip("-") != "0":
            s = s.replace(",", "")
        else:
            s = s.replace(",", ".")
    try:
        n = float(s)
    except ValueError:
        return None
    if not math.isfinite(n):        # z.B. "1e999" -> unendlich, in JSON für den Browser unlesbar
        return None
    return -abs(n) if neg else n


_DATE_FORMATS = [
    "%Y-%m-%d", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M:%S",
    "%Y-%m-%dT%H:%M:%S.%f", "%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%M:%S.%fZ",
    "%Y%m%d", "%Y%m%d;%H%M%S", "%Y%m%d %H%M%S",
    "%d.%m.%Y", "%d.%m.%Y %H:%M:%S", "%d.%m.%Y %H:%M", "%d.%m.%y",
    "%Y/%m/%d", "%Y/%m/%d %H:%M:%S",
]


def _clean_date(s):
    s = str(s).strip().replace(", ", " ").replace(",", " ")
    s = re.sub(r"([+-]\d{2}:?\d{2}|\s?UTC|\s?CET|\s?CEST|\s?EST|\s?EDT)$", "", s).strip()
    return s


def date_parser_for(values):
    """Ermittelt anhand aller Werte einer Spalte, ob Slash-Daten d/m oder m/d sind."""
    day_first = False
    for v in values:
        m = re.match(r"^\s*(\d{1,2})/(\d{1,2})/(\d{2,4})", str(v))
        if m and int(m.group(1)) > 12:
            day_first = True
            break

    def parse(v):
        s = _clean_date(v)
        if not s:
            return None
        for f in _DATE_FORMATS:
            try:
                return datetime.strptime(s, f).strftime("%Y-%m-%d")
            except ValueError:
                pass
        m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{2,4})", s)
        if m:
            a, b, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
            if y < 100:
                y += 2000
            d, mo = (a, b) if day_first else (b, a)
            try:
                return datetime(y, mo, d).strftime("%Y-%m-%d")
            except ValueError:
                return None
        m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
        if m:
            try:      # nur existierende Daten (2024-13-45 würde später die Auswertung abbrechen)
                return datetime(int(m.group(1)), int(m.group(2)), int(m.group(3))).strftime("%Y-%m-%d")
            except ValueError:
                return None
        return None

    return parse


def norm(h):
    return re.sub(r"[^a-z0-9]", "", str(h).lower())


def find_col(headers, *candidates, exclude=()):
    """Findet die erste Spalte, deren normalisierter Name einen Kandidaten enthält."""
    nh = [norm(h) for h in headers]
    for c in candidates:
        c = norm(c)
        for i, h in enumerate(nh):
            if h == c:
                return i
    for c in candidates:
        c = norm(c)
        for i, h in enumerate(nh):
            if c in h and not any(norm(x) in h for x in exclude):
                return i
    return None


def cell(row, i):
    if i is None or i >= len(row):
        return ""
    return row[i].strip()


FIAT = {"CHF", "EUR", "USD", "GBP", "JPY", "CAD", "AUD", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "HKD", "SGD"}


# --------------------------------------------------------------------------
# Relai
# --------------------------------------------------------------------------

def is_relai(rows):
    head = " ".join(rows[0]).lower() if rows else ""
    if "btc amount" in head or "btc price" in head or "relai" in head:
        return True
    if any(k in norm(head) for k in ("btcbetrag", "btckurs", "btcmenge")):
        return True
    # CoinTracking-Format (Relai-Export ist dafür optimiert)
    nh = [norm(h) for h in rows[0]] if rows else []
    return any("buyamount" in h for h in nh) and any("sellamount" in h for h in nh)


def parse_relai(rows):
    headers = rows[0]
    nh = [norm(h) for h in headers]
    out, skipped = [], []

    # Variante A: CoinTracking-Format
    if any("buyamount" in h for h in nh) and any("sellamount" in h for h in nh):
        i_type = find_col(headers, "type")
        i_ba = find_col(headers, "buy amount")
        i_bc = find_col(headers, "buy currency", "buy cur", exclude=("amount",))
        i_sa = find_col(headers, "sell amount")
        i_sc = find_col(headers, "sell currency", "sell cur", exclude=("amount",))
        i_fee = find_col(headers, "fee", exclude=("cur", "currency"))
        i_fc = find_col(headers, "fee currency", "fee cur")
        i_date = find_col(headers, "date")
        i_cm = find_col(headers, "comment")
        pdate = date_parser_for([cell(r, i_date) for r in rows[1:]])
        for n, r in enumerate(rows[1:], start=2):
            bc, sc = cell(r, i_bc).upper(), cell(r, i_sc).upper()
            ba, sa = parse_num(cell(r, i_ba)), parse_num(cell(r, i_sa))
            fee = parse_num(cell(r, i_fee)) or 0.0
            fcur = cell(r, i_fc).upper()
            d = pdate(cell(r, i_date))
            if not d:
                skipped.append(f"Zeile {n}: Datum unlesbar")
                continue
            if bc == "BTC" and sc in FIAT and ba and sa:
                fee_fiat = fee if fcur == sc else 0.0
                total = abs(sa) + fee_fiat
                out.append(dict(date=d, type="buy", asset="BTC", asset_class="crypto", quantity=abs(ba),
                                price=abs(sa) / abs(ba), currency=sc, fee=fee_fiat, total=total,
                                source="Relai", note=cell(r, i_cm), name="Bitcoin"))
            elif sc == "BTC" and bc in FIAT and ba and sa:
                fee_fiat = fee if fcur == bc else 0.0
                out.append(dict(date=d, type="sell", asset="BTC", asset_class="crypto", quantity=abs(sa),
                                price=abs(ba) / abs(sa), currency=bc, fee=fee_fiat, total=abs(ba) - fee_fiat,
                                source="Relai", note=cell(r, i_cm), name="Bitcoin"))
            else:
                skipped.append(f"Zeile {n}: {cell(r, i_type) or 'Typ ?'} übersprungen (kein Kauf/Verkauf)")
        return out, skipped

    # Variante B: Relai-eigenes Format (Date, Transaction Type, BTC Amount, BTC Price, Fiat Amount, Fee …)
    i_date = find_col(headers, "date", "datum")
    i_type = find_col(headers, "transaction type", "transaktionstyp", "type", "typ")
    i_btc = find_col(headers, "btc amount", "btc-betrag", "btc-menge", "amount btc", "bitcoin amount", "btc")
    i_price = find_col(headers, "btc price", "btc-kurs", "price", "kurs")
    i_fiat = find_col(headers, "fiat amount", "fiat-betrag", "amount chf", "amount eur", "fiat")
    i_cur = find_col(headers, "fiat currency", "fiat-währung", "currency pair", "währungspaar", "currency", "währung")
    i_fee = find_col(headers, "fee", "gebühr", exclude=("currency", "cur", "währung"))
    i_id = find_col(headers, "operation id", "order id", "id")
    if i_date is None or i_btc is None:
        raise ImportErrorDetail("Relai-Format nicht erkannt (Spalten 'Date' und 'BTC Amount' fehlen).")
    pdate = date_parser_for([cell(r, i_date) for r in rows[1:]])
    for n, r in enumerate(rows[1:], start=2):
        t = cell(r, i_type).lower()
        qty = parse_num(cell(r, i_btc))
        d = pdate(cell(r, i_date))
        if not d or not qty:
            skipped.append(f"Zeile {n}: unvollständig")
            continue
        if any(k in t for k in ("withdraw", "send", "transfer", "auszahlung", "abheb", "überweis", "deposit", "receive", "einzahl", "empfang")) and "buy" not in t and "kauf" not in t:
            skipped.append(f"Zeile {n}: '{cell(r, i_type)}' (Wallet-Bewegung) übersprungen")
            continue
        is_sell = "sell" in t or "verkauf" in t or (not t and qty < 0)
        cur_raw = cell(r, i_cur).upper()
        cur = next((c for c in FIAT if c in cur_raw), "CHF")
        price = parse_num(cell(r, i_price))
        fiat = parse_num(cell(r, i_fiat))
        fee = abs(parse_num(cell(r, i_fee)) or 0.0)
        qty = abs(qty)
        if fiat is None and price:
            fiat = qty * price
        fiat = abs(fiat or 0.0)
        if not price and fiat:
            price = fiat / qty
        out.append(dict(date=d, type="sell" if is_sell else "buy", asset="BTC", asset_class="crypto",
                        quantity=qty, price=price or 0.0, currency=cur, fee=fee,
                        total=(fiat - fee) if is_sell else (fiat + fee),
                        source="Relai", note=cell(r, i_id), name="Bitcoin"))
    return out, skipped


# --------------------------------------------------------------------------
# Interactive Brokers
# --------------------------------------------------------------------------

def is_ibkr_statement(rows):
    return any(len(r) > 2 and r[0] in ("Trades", "Transaktionen") and r[1] == "Header" for r in rows[:2000]) or \
        bool(rows and rows[0][:2] == ["Statement", "Header"])


def is_ibkr_flex(rows):
    for r in rows[:5]:
        nh = {norm(c) for c in r}
        if "tradeprice" in nh or ("ibcommission" in nh) or ("currencyprimary" in nh and "quantity" in nh):
            return True
    return False


ASSET_CLASS_MAP = {"stocks": "etf", "stk": "etf", "etf": "etf", "funds": "etf", "fund": "etf",
                   "bonds": "bond", "bond": "bond", "crypto": "crypto", "cryptocurrency": "crypto",
                   "forex": "cash", "cash": "cash"}


# Bereichsnamen des Kontoauszugs (englisch + deutsch)
IB_SECTIONS = {
    "Trades": "trades", "Transaktionen": "trades",
    "Dividends": "div", "Dividenden": "div",
    "Payment In Lieu Of Dividends": "div", "Zahlung anstelle von Dividenden": "div",
    "Withholding Tax": "wht", "Quellensteuer": "wht",
    "Financial Instrument Information": "fii", "Informationen zum Finanzinstrument": "fii",
    "Grant Activity": "grant", "Stock Grant Activity": "grant", "Gewährung von Bezugsrechten": "grant",
    "Corporate Actions": "ca", "Kapitalmaßnahmen": "ca",
}


def _g(rec, *names, default=""):
    for n in names:
        v = rec.get(n)
        if v not in (None, ""):
            return v
    return default


def parse_ibkr_statement(rows):
    headers = {}
    info = {}
    out, skipped = [], []
    recs = {"trades": [], "div": [], "wht": [], "grant": [], "ca": []}
    for r in rows:
        if len(r) < 3:
            continue
        sec, kind = IB_SECTIONS.get(r[0]), r[1]
        if not sec:
            continue
        if kind == "Header":
            headers[sec] = r[2:]   # Header kann innerhalb eines Bereichs wechseln (z.B. Aktien vs. Devisen)
            continue
        if kind != "Data" or sec not in headers:
            continue
        rec = dict(zip(headers[sec], r[2:]))
        if sec == "fii":
            for sym in [x.strip() for x in _g(rec, "Symbol").split(",") if x.strip()]:
                info[sym] = rec
        else:
            recs[sec].append(rec)

    if not any(recs.values()):
        raise ImportErrorDetail("Keine Transaktionen im IBKR-Kontoauszug gefunden.")

    all_dates = [_g(t, "Date/Time", "Datum/Zeit") for t in recs["trades"]] + \
                [_g(d, "Date", "Datum") for d in recs["div"] + recs["wht"]]
    pdate = date_parser_for(all_dates)

    def asset_class(sym, cat=""):
        typ = _g(info.get(sym, {}), "Type", "Typ").upper()
        if typ == "ETF":
            return "etf"
        if typ in ("COMMON", "ADR", "REIT", "PREFERRED"):
            return "stock"
        return ASSET_CLASS_MAP.get(cat.lower(), "etf")

    for t in recs["trades"]:
        disc = _g(t, "DataDiscriminator", default="Order")
        if disc not in ("Order", "Trade"):
            continue
        cat = _g(t, "Asset Category", "Vermögenswertkategorie")
        if cat.lower().startswith(("forex", "devisen")):
            skipped.append(f"Devisentausch {_g(t, 'Symbol')} übersprungen")
            continue
        sym = _g(t, "Symbol").strip()
        qty = parse_num(_g(t, "Quantity", "Menge"))
        price = parse_num(_g(t, "T. Price", "T.-Kurs", "TradePrice"))
        d = pdate(_g(t, "Date/Time", "Datum/Zeit"))
        if not sym or not qty or not d:
            continue
        comm = abs(parse_num(_g(t, "Comm/Fee", "Prov./Gebühr", "Comm in CHF", "Provisionseink. CHF", default="0")) or 0.0)
        proceeds = parse_num(_g(t, "Proceeds", "Erlös"))
        gross = abs(proceeds) if proceeds is not None else abs(qty) * (price or 0)
        is_sell = qty < 0
        inf = info.get(sym, {})
        out.append(dict(date=d, type="sell" if is_sell else "buy", asset=sym, asset_class=asset_class(sym, cat),
                        quantity=abs(qty), price=price or (gross / abs(qty)),
                        currency=_g(t, "Currency", "Währung", default="USD"),
                        fee=comm, total=(gross - comm) if is_sell else (gross + comm), source="IBKR",
                        note="", name=_g(inf, "Description", "Beschreibung"), isin=_g(inf, "Security ID", "Wertpapier-ID"),
                        listing_exchange=_g(inf, "Listing Exch", "Börse")))

    # Dividenden (positiv) und Quellensteuer (negativ) – zusammen = Netto-Dividende
    for kind, lst in (("div", recs["div"]), ("wht", recs["wht"])):
        for dv in lst:
            cur = _g(dv, "Currency", "Währung")
            if cur.lower().startswith(("total", "gesamt")) or len(cur) != 3:
                continue
            desc = _g(dv, "Description", "Beschreibung")
            amt = parse_num(_g(dv, "Amount", "Betrag"))
            d = pdate(_g(dv, "Date", "Datum"))
            m = re.match(r"^\s*([A-Z0-9.\-]+)\s*\(", desc)
            if not (m and amt and d):
                continue
            out.append(dict(date=d, type="tax" if kind == "wht" else "dividend", asset=m.group(1),
                            asset_class=asset_class(m.group(1)), quantity=0.0, price=0.0, currency=cur, fee=0.0,
                            total=amt, source="IBKR", note=desc[:120],
                            isin=_g(info.get(m.group(1), {}), "Security ID", "Wertpapier-ID")))   # Rückbuchungen behalten ihr Vorzeichen

    # Gratis-Aktien von IBKR für Bareinzahlungen (Stock Grants), Kostenbasis 0.
    # Jede Zuteilung erscheint ein Jahr später nochmals als "Vesting" – das sind dieselben Aktien.
    # Gezählt wird nur die Zuteilung (Berichtsdatum = Zuteilungsdatum).
    for g in recs["grant"]:
        sym = _g(g, "Symbol").strip()
        if not sym or sym.lower().startswith(("total", "gesamt")):
            continue
        rep = _g(g, "Report Date", "Berichtsdatum")
        award = _g(g, "Award Date", "Zuteilungsdatum")
        if award and rep and award != rep:
            skipped.append(f"Vesting {sym} {rep} (bereits bei Zuteilung gezählt)")
            continue
        qty = parse_num(_g(g, "Quantity", "Menge"))
        d = pdate(award or rep)
        if not qty or not d:
            continue
        inf = info.get(sym, {})
        out.append(dict(date=d, type="buy", asset=sym, asset_class=asset_class(sym), quantity=abs(qty), price=0.0,
                        currency=_g(inf, "Currency", "Währung", default="USD"), fee=0.0, total=0.0, source="IBKR",
                        note="Gratis-Aktien (Stock Grant)", name=_g(inf, "Description", "Beschreibung"),
                        listing_exchange=_g(inf, "Listing Exch", "Börse")))

    # Kapitalmassnahmen (z.B. Aktiensplit): zusätzliche Stücke ohne Kosten bzw. Abgänge
    groups = {}          # Abgang alter und Zugang neuer Stücke (Reverse Split, neue ISIN) gehören zusammen
    for c in recs["ca"]:
        cat = _g(c, "Asset Category", "Vermögenswertkategorie")
        if cat.lower().startswith(("total", "gesamt")):
            continue
        desc = _g(c, "Description", "Beschreibung")
        m = re.match(r"^\s*([A-Z0-9.\-]+)\s*\(", desc)
        qty = parse_num(_g(c, "Quantity", "Menge"))
        d = pdate(_g(c, "Date/Time", "Datum/Zeit", "Report Date", "Berichtsdatum"))
        if not (m and qty and d):
            continue
        sym = m.group(1)
        proceeds = abs(parse_num(_g(c, "Proceeds", "Erlös")) or 0.0)
        inf = info.get(sym, {})
        # «SYM(ISIN) Split 1 for 10 (EIGENES_SYMBOL, Name, ISIN)»: gleicher Anfang = gleiche Massnahme
        cut = desc.find(" (", desc.find(")") + 1)
        head = desc[:cut] if cut > 0 else desc
        own = desc[cut + 2:].split(",")[0].strip() if cut > 0 else sym
        groups.setdefault((d, sym, head), []).append((qty, own, dict(
            date=d, type="buy" if qty > 0 else "sell", asset=sym, asset_class=asset_class(sym, cat),
            quantity=abs(qty), price=(proceeds / abs(qty)) if proceeds else 0.0,
            currency=_g(c, "Currency", "Währung", default="USD"), fee=0.0, total=proceeds,
            source="IBKR", note=desc[:120], name=_g(inf, "Description", "Beschreibung"),
            listing_exchange=_g(inf, "Listing Exch", "Börse"))))
    for (d, sym, head), legs in groups.items():
        rows_ = [t for _, _, t in legs]
        if not (any(q > 0 for q, _, _ in legs) and any(q < 0 for q, _, _ in legs)) or any(t["total"] for t in rows_):
            out.extend(rows_)            # einzelne Zeile (Split, Spin-off, Abgang) oder Barabfindung: unverändert
            continue
        # Nur die Stückzahl ändert sich, der Einstandswert bleibt: eine Buchung über die Differenz
        net = round(sum(q for q, _, _ in legs), 8)
        merged = dict(rows_[0], type="buy" if net >= 0 else "sell", quantity=abs(net), price=0.0, total=0.0,
                      note=(SPLIT_NOTE + head)[:120], legs=rows_, drop_only=not net)
        out.append(merged)
        for q, own, _ in legs:
            new = re.sub(r"^\d+|\.OLD$", "", own)
            if q > 0 and new and new != sym:
                skipped.append(f"Symbolwechsel {sym} → {new}: Der Bestand bleibt unter {sym}, bitte prüfen")
    return out, skipped


def parse_ibkr_flex(rows):
    # Header-/Trailer-Records (HEADER/DATA/BOS/EOS…) entfernen
    if rows and rows[0] and rows[0][0] in ("BOF", "BOA", "BOS", "HEADER", "DATA", "EOS", "EOA", "EOF"):
        hdr = next((r[2:] for r in rows if r[0] == "HEADER"), None)
        rows = [hdr] + [r[2:] for r in rows if r[0] == "DATA"]
    headers = rows[0]
    i_sym = find_col(headers, "Symbol", exclude=("underlying",))
    i_date = find_col(headers, "TradeDate", "DateTime", "Date/Time", "Date")
    i_qty = find_col(headers, "Quantity")
    i_price = find_col(headers, "TradePrice", "Price")
    i_cur = find_col(headers, "CurrencyPrimary", "Currency")
    i_comm = find_col(headers, "IBCommission", "Commission")
    i_bs = find_col(headers, "Buy/Sell")
    i_cls = find_col(headers, "AssetClass")
    i_desc = find_col(headers, "Description")
    i_exch = find_col(headers, "ListingExchange")
    i_proc = find_col(headers, "Proceeds")
    i_id = find_col(headers, "TradeID", "TransactionID")
    i_isin = find_col(headers, "ISIN")
    if None in (i_sym, i_date, i_qty, i_price):
        raise ImportErrorDetail("IBKR Flex-Query: Spalten Symbol, TradeDate, Quantity, TradePrice werden benötigt.")
    pdate = date_parser_for([cell(r, i_date) for r in rows[1:]])
    out, skipped = [], []
    for n, r in enumerate(rows[1:], start=2):
        if r == headers:
            continue
        cls = cell(r, i_cls).upper()
        if cls == "CASH":
            skipped.append(f"Zeile {n}: Devisentausch übersprungen")
            continue
        qty, price = parse_num(cell(r, i_qty)), parse_num(cell(r, i_price))
        d = pdate(cell(r, i_date))
        sym = cell(r, i_sym)
        if not (qty and d and sym):
            skipped.append(f"Zeile {n}: unvollständig")
            continue
        is_sell = cell(r, i_bs).upper().startswith("SELL") or qty < 0
        comm = abs(parse_num(cell(r, i_comm)) or 0.0)
        proc = parse_num(cell(r, i_proc))
        gross = abs(proc) if proc else abs(qty) * (price or 0)
        out.append(dict(date=d, type="sell" if is_sell else "buy", asset=sym,
                        asset_class=ASSET_CLASS_MAP.get(cls.lower(), "etf"), quantity=abs(qty),
                        price=price or 0.0, currency=cell(r, i_cur) or "USD", fee=comm,
                        total=(gross - comm) if is_sell else (gross + comm), source="IBKR",
                        note=cell(r, i_id), name=cell(r, i_desc), listing_exchange=cell(r, i_exch),
                        isin=cell(r, i_isin)))
    return out, skipped


# --------------------------------------------------------------------------
# Generisch (mit Spalten-Zuordnung aus der UI)
# --------------------------------------------------------------------------

# Typen, die der CSV-Export des Dashboards schreibt (deutsch) bzw. die interne Bezeichnung: exakt erkennen, damit
# ein Export wieder importiert werden kann – sonst fielen Zinsen, Gebühren sowie Ein- und Auszahlungen weg
FLOW_NAMES = {"zins": "interest", "interest": "interest", "gebühr": "fee", "fee": "fee",
              "einzahlung": "deposit", "deposit": "deposit", "auszahlung": "withdrawal", "withdrawal": "withdrawal",
              "transfer": "transfer"}
EXPORT_HEAD = ["Datum", "Typ", "Asset", "Menge", "Kurs", "Gebühr", "Betrag", "Währung", "Quelle", "Notiz"]
EXPORT_ACCOUNT = "Konto"        # 11. Spalte seit 1.13.1: 3a-Konto
CRYPTO = {"BTC", "ETH", "SOL", "ADA", "XRP", "DOT", "LTC", "DOGE", "LINK", "XBT"}
GENERIC_FIELDS = ["date", "type", "asset", "quantity", "price", "total", "fee", "currency"]


def guess_mapping(headers):
    g = {
        "date": find_col(headers, "date", "datum", "tradedate", "zeit"),
        "type": find_col(headers, "type", "typ", "art", "side", "buy/sell", "action", "transaktion", "transaction",
                         "buchungsart", exclude=("kosten", "cost", "fee", "gebühr", "id", "nr")),
        "asset": find_col(headers, "symbol", "ticker", "asset", "isin", "wertpapier", "titel", "produkt", "product"),
        "quantity": find_col(headers, "quantity", "menge", "anzahl", "stück", "shares", "units", "amount"),
        "price": find_col(headers, "price", "kurs", "preis"),
        "total": find_col(headers, "total", "betrag", "gesamt", "value", "wert", "netamount", "proceeds"),
        "fee": find_col(headers, "fee", "gebühr", "commission", "courtage", "kosten", "costs"),
        "currency": find_col(headers, "currency", "währung", "ccy", exclude=("wert", "value", "kurs", "rate")),
        "source": find_col(headers, "quelle", "source", "anbieter", "broker", "exchange"),
    }
    return {k: (headers[v] if v is not None else "") for k, v in g.items()}


def parse_generic(rows, mapping, defaults):
    headers = rows[0]
    idx = {k: (headers.index(v) if v in headers else None) for k, v in (mapping or {}).items()}
    if idx.get("date") is None or (idx.get("quantity") is None and idx.get("total") is None):
        raise ImportErrorDetail("Bitte mindestens Datum und Menge (oder Betrag) zuordnen.")
    if idx.get("asset") is None and not defaults.get("asset"):
        raise ImportErrorDetail("Bitte eine Asset-Spalte zuordnen oder ein festes Asset angeben.")
    pdate = date_parser_for([cell(r, idx["date"]) for r in rows[1:]])
    src = defaults.get("source") or "Import"
    # Eigener CSV-Export: Vorzeichen sind schon richtig (Storno einer Dividende, Rückbuchung einer Steuer), und die
    # Spalte «Konto» ordnet die Buchungen den 3a-Konten zu (leer = Konto nach Quelle)
    own = headers[:len(EXPORT_HEAD)] == EXPORT_HEAD
    i_acc = headers.index(EXPORT_ACCOUNT) if own and EXPORT_ACCOUNT in headers else None
    has_acc = i_acc is not None and any(cell(r, i_acc) for r in rows[1:])
    out, skipped = [], []
    for n, r in enumerate(rows[1:], start=2):
        d = pdate(cell(r, idx["date"]))
        qty = parse_num(cell(r, idx.get("quantity")))
        price = parse_num(cell(r, idx.get("price")))
        total = parse_num(cell(r, idx.get("total")))
        fee = abs(parse_num(cell(r, idx.get("fee"))) or 0.0)
        t = cell(r, idx.get("type")).lower()
        if not d:
            skipped.append(f"Zeile {n}: Datum unlesbar")
            continue
        if t in FLOW_NAMES:          # Typen aus dem eigenen CSV-Export (Zins, Gebühr, Einzahlung …)
            typ = FLOW_NAMES[t]
        elif any(k in t for k in ("quellensteuer", "steuer", "withholding", "tax")):
            typ = "tax"
        elif "div" in t or "ausschüttung" in t:
            typ = "dividend"
        elif any(k in t for k in ("sell", "verkauf", "sld", "sale")) or (not t and qty is not None and qty < 0):
            typ = "sell"
        elif not t or any(k in t for k in ("buy", "kauf", "bot", "purchase", "sparplan", "trade")):
            typ = "buy"
        else:
            skipped.append(f"Zeile {n}: Typ '{t}' übersprungen")
            continue
        qty = abs(qty) if qty is not None else None
        if qty is None and price and total:
            qty = abs(total) / price
        if price is None and qty and total:
            price = abs(total) / qty
        if total is None and qty and price:
            total = qty * price + (fee if typ == "buy" else -fee)
        if typ in ("buy", "sell") and not qty:
            skipped.append(f"Zeile {n}: Menge fehlt")
            continue
        if typ not in ("buy", "sell") and not total:
            skipped.append(f"Zeile {n}: Betrag fehlt")
            continue
        if own and typ in ("tax", "dividend"):
            pass
        elif typ in ("tax", "fee", "withdrawal"):
            total = -abs(total or 0.0)
        elif typ != "transfer":          # Transfer behält das Vorzeichen (+ ein, − aus)
            total = abs(total or 0.0)
        asset = csv_untext(cell(r, idx.get("asset"))) or defaults.get("asset", "")
        if not own:                 # eigener Export: Schreibweise behalten («Will Be», Fondsnamen)
            asset = asset.upper()
        out.append(dict(date=d, type=typ, asset=asset,
                        asset_class="crypto" if asset in CRYPTO else "cash" if asset == "CASH"
                        else (defaults.get("asset_class") or "etf"), quantity=qty or 0.0, price=price or 0.0,
                        currency=(cell(r, idx.get("currency")) or defaults.get("currency") or "CHF").upper()[:3],
                        fee=fee, total=total, source=csv_untext(cell(r, idx.get("source"))) or src,
                        note=csv_untext(cell(r, EXPORT_HEAD.index("Notiz"))) if own else ""))
        if own:
            out[-1]["own_export"] = True
        if has_acc:
            out[-1]["csv_account"] = csv_untext(cell(r, i_acc))
    return out, skipped



# --------------------------------------------------------------------------
# Säule 3a: Finpension (CSV) und VIAC (PDF-Belege)
# --------------------------------------------------------------------------
CASH = dict(asset="CASH", name="Konto (Zinsen & Gebühren)", asset_class="cash")


def is_finpension(rows):
    h = {norm(c) for c in rows[0]}
    return {"category", "assetname", "isin", "numberofshares", "cashflow"} <= h


def parse_finpension(rows):
    head = rows[0]
    ix = {k: find_col(head, *c) for k, c in {
        "date": ("date",), "cat": ("category",), "name": ("asset name",), "isin": ("isin",),
        "qty": ("number of shares",), "ccy": ("asset currency",), "price": ("asset price in chf",),
        "flow": ("cash flow",)}.items()}
    out, skipped = [], []
    for n, r in enumerate(rows[1:], start=2):
        cat = cell(r, ix["cat"]).strip()
        c = cat.lower()
        raw = cell(r, ix["date"]).strip()
        d = raw[:10] if re.match(r"\d{4}-\d{2}-\d{2}", raw) else _de_date(raw[:10])
        flow = parse_num(cell(r, ix["flow"])) or 0.0
        if not d:
            skipped.append(f"Zeile {n}: Datum unlesbar")
            continue
        base = dict(date=d, currency="CHF", fee=0.0, source="Finpension 3a", note="")
        isin = cell(r, ix["isin"]).strip().upper()
        name = cell(r, ix["name"]).strip()
        if c in ("buy", "sell"):
            qty = abs(parse_num(cell(r, ix["qty"])) or 0)
            if not qty or not isin:
                skipped.append(f"Zeile {n}: unvollständig")
                continue
            price = parse_num(cell(r, ix["price"])) or (abs(flow) / qty)
            out.append(dict(base, type=c, asset=isin, name=name, asset_class="etf", quantity=qty,
                            price=price, total=abs(flow)))
        elif c in ("dividend", "dividends", "distribution"):
            out.append(dict(base, type="dividend", asset=isin or CASH["asset"], name=name, asset_class="etf",
                            quantity=0.0, price=0.0, total=abs(flow)))
        elif c.startswith("interest"):
            out.append(dict(base, **CASH, type="interest", quantity=0.0, price=0.0, total=abs(flow), note=cat))
        elif "fee" in c:
            out.append(dict(base, **CASH, type="fee", quantity=0.0, price=0.0, total=-abs(flow), note=cat))
        elif "tax" in c:
            out.append(dict(base, type="tax", asset=isin or CASH["asset"], name=name, asset_class="etf",
                            quantity=0.0, price=0.0, total=-abs(flow), note=cat))
        elif c.startswith("deposit"):
            out.append(dict(base, **CASH, type="deposit", quantity=0.0, price=0.0, total=abs(flow), note=cat))
        elif c.startswith("transfer"):
            out.append(dict(base, **CASH, type="transfer", quantity=0.0, price=0.0, total=flow, note=cat))
        elif c.startswith(("withdrawal", "payout", "payment")):
            out.append(dict(base, **CASH, type="withdrawal", quantity=0.0, price=0.0, total=-abs(flow), note=cat))
        else:
            skipped.append(f"Zeile {n}: Typ '{cat}' übersprungen")
    return out, skipped


def finpension_single_account(rows):
    """True, wenn die Saldo-Spalte eine durchgehende Kette bildet (Saldo = vorheriger Saldo + Cash Flow).

    Finpension exportiert pro 3a-Konto (Portfolio) eine eigene Datei ohne Konto-Nummer; die Kette zeigt, dass alle
    Zeilen zum selben Konto gehören. Dann kann der Import die Datei einem Konto zuordnen."""
    head = rows[0]
    i_flow, i_bal = find_col(head, "cash flow"), find_col(head, "balance")
    if i_flow is None or i_bal is None or len(rows) < 2:
        return False
    prev = None
    for r in rows[1:]:
        if not any(str(c).strip() for c in r):
            continue
        flow, bal = parse_num(cell(r, i_flow)), parse_num(cell(r, i_bal))
        if flow is None or bal is None:
            return False
        if prev is not None and abs(prev + flow - bal) > 0.02:
            return False
        prev = bal
    return prev is not None


# Finpension Invest (freies Vermögen, kein 3a): Export «transaktions_report.csv» ohne ISIN, Asset im Feld Category
# («Buy: iShares Core S&P 500 UCITS ETF»), dazu Devisentausch-Paare («Buy: USD» / «Sell: CHF»), Stempel- und
# Börsengebühren je Kauf. ISIN bekannter Fonds aus dem Angebot von Finpension, damit Kurse automatisch gefunden werden;
# unbekannte Fonds behalten ihren Namen als Symbol (Kurs per Namenssuche mit Kursvergleich, siehe prices.py).
FINPENSION_INVEST_ISIN = {norm(k): v for k, v in {
    "iShares Core S&P 500 UCITS ETF": "IE00B5BMR087",
    "iShares Core MSCI EM IMI UCITS ETF USD (Acc)": "IE00BKM4GZ66",
    "iShares Core SPI ETF (CH) CHF (Dist)": "CH0237935652",
    "Vanguard FTSE 100 UCITS ETF": "IE00B810Q511",
    "Xtrackers MSCI Japan UCITS ETF 1C": "LU0274209740",
    "HSBC EURO STOXX 50 UCITS ETF EUR": "IE00B4K6B022",
    "HSBC MSCI PACIFIC ex JAPAN UCITS ETF": "IE00B5SG8Z57",
}.items()}
FP_INVEST_SRC = "Finpension Invest"


def is_finpension_invest(rows):
    h = {norm(c) for c in rows[0]}
    return {"category", "quantity", "currency", "price", "cashflow", "balance"} <= h and "isin" not in h \
        and ("stampduty" in h or "stockexchangefees" in h)


def _fp_asset(name):
    """(Symbol, Anzeigename) eines Finpension-Fonds: ISIN, falls bekannt, sonst der Name selbst."""
    name = re.sub(r"\s+", " ", name.replace("®", "").replace("™", "")).strip()
    return FINPENSION_INVEST_ISIN.get(norm(name)) or name[:80], name


def parse_finpension_invest(rows):
    head = rows[0]
    ix = {k: find_col(head, *c) for k, c in {
        "date": ("date",), "cat": ("category",), "qty": ("quantity",), "ccy": ("currency",), "price": ("price",),
        "stamp": ("stamp duty",), "exch": ("stock exchange fees",), "flow": ("cash flow",)}.items()}
    out, skipped = [], []
    fx = deposits = 0
    body = list(enumerate(rows[1:], start=2))
    body.reverse()                      # Export ist absteigend sortiert: älteste Buchung zuerst übernehmen
    for n, r in body:
        cat = cell(r, ix["cat"])
        kind, _, what = cat.partition(":")
        kind, what = kind.strip().lower(), what.strip()
        raw = cell(r, ix["date"])
        d = raw[:10] if re.match(r"\d{4}-\d{2}-\d{2}$", raw[:10]) else _de_date(raw[:10])
        if not d:
            skipped.append(f"Zeile {n}: Datum unlesbar")
            continue
        ccy = (cell(r, ix["ccy"]) or "CHF").upper()[:3]
        flow = parse_num(cell(r, ix["flow"])) or 0.0
        fee = abs(parse_num(cell(r, ix["stamp"])) or 0.0) + abs(parse_num(cell(r, ix["exch"])) or 0.0)
        base = dict(date=d, currency=ccy, fee=0.0, source=FP_INVEST_SRC, note="")
        if kind in ("buy", "sell") and re.fullmatch(r"[A-Z]{3}", what):
            fx += 1                     # Devisentausch: steckt bereits im Kurs der Käufe/Verkäufe in Fremdwährung
            continue
        if kind in ("buy", "sell"):
            qty = abs(parse_num(cell(r, ix["qty"])) or 0.0)
            if not qty or not what:
                skipped.append(f"Zeile {n}: unvollständig")
                continue
            sym, name = _fp_asset(what)
            price = abs(parse_num(cell(r, ix["price"])) or 0.0) or abs(flow) / qty
            out.append(dict(base, type=kind, asset=sym, name=name, asset_class="etf", quantity=qty, price=price,
                            fee=fee, total=abs(flow) or qty * price + (fee if kind == "buy" else -fee)))
        elif kind.startswith(("dividend", "distribution")) and what:
            sym, name = _fp_asset(what)
            out.append(dict(base, type="dividend", asset=sym, name=name, asset_class="etf", quantity=0.0,
                            price=0.0, total=abs(flow)))
        elif "tax" in kind:
            sym, name = _fp_asset(what) if what else (CASH["asset"], CASH["name"])
            out.append(dict(base, type="tax", asset=sym, name=name, asset_class="cash" if not what else "etf",
                            quantity=0.0, price=0.0, total=-abs(flow), note=cat))
        elif "fee" in kind:
            out.append(dict(base, **CASH, type="fee", quantity=0.0, price=0.0, total=-abs(flow), note=cat))
        elif kind.startswith("interest"):
            out.append(dict(base, **CASH, type="interest", quantity=0.0, price=0.0, total=abs(flow), note=cat))
        elif kind.startswith(("deposit", "withdrawal", "payout", "transfer")):
            deposits += 1               # normales Depot: investiert wird, was gekauft wurde (wie bei IBKR)
        else:
            skipped.append(f"Zeile {n}: Typ '{cat}' übersprungen")
    if fx:
        skipped.append(f"{fx} Devisentausch-Buchungen übersprungen (im Kaufkurs enthalten)")
    if deposits:
        skipped.append(f"{deposits} Ein-/Auszahlungen übersprungen (das Depot rechnet mit Käufen und Verkäufen)")
    return out, skipped


def _de_date(s):
    try:
        return datetime.strptime(s, "%d.%m.%Y").strftime("%Y-%m-%d")
    except (TypeError, ValueError):
        return None


def _amount_line(text, *labels):
    """Datum (Valuta) und CHF-Betrag aus Zeilen wie 'Verrechneter Betrag:  Valuta 27.07.2023  CHF  55.85'."""
    for lab in labels:
        for m in re.finditer(rf"^\s*{lab}\b.*$", text, re.M):
            line = m.group(0)
            amt = re.findall(r"CHF\s+(-?[\d'’.,]+)", line)
            dt = re.search(r"(\d{2}\.\d{2}\.\d{4})", line)
            if amt:
                return (_de_date(dt.group(1)) if dt else None), parse_num(amt[-1])
    return None, None


def is_viac(text):
    return "viac.ch" in text.lower() or "Terzo Vorsorgestiftung" in text


def parse_viac(text, fname=""):
    """Ein VIAC-Beleg (PDF-Text) -> (transaktion | None, grund_zum_überspringen | None)."""
    t = text.replace("\f", "\n")
    letter = re.search(r"Basel,\s*(\d{2}\.\d{2}\.\d{4})", t)
    letter_d = _de_date(letter.group(1)) if letter else None
    on = re.search(r"Am (\d{2}\.\d{2}\.\d{4})", t)
    on_d = _de_date(on.group(1)) if on else None
    pos = re.search(r"^\s*([\d'’.,]+)\s+Ant(?:eile?|\.)?\s+(.+?)\s*$", t, re.M)
    isin = re.search(r"ISIN:?\s+([A-Z]{2}[A-Z0-9]{9}\d)", t)
    base = dict(currency="CHF", fee=0.0, source="VIAC 3a", note="")
    label = fname or "Beleg"

    if re.search(r"Börsenabrechnung|^\s*Order:", t, re.M):
        kind = re.search(r"Order:\s+(Kauf|Verkauf)", t) or re.search(r"Börsenabrechnung\s*-\s*(Kauf|Verkauf)", t)
        if not (kind and pos and isin):
            return None, f"{label}: Börsenabrechnung nicht lesbar"
        d, total = _amount_line(t, "Verrechneter Betrag", "Gutgeschriebener Betrag")
        kurs = re.search(r"Kurs:\s+([A-Z]{3})\s+([\d'’.,]+)", t)
        # VIAC rundet die Anteile auf 2–3 Stellen; genauer ist Betrag / Kurs (in der Kurswährung)
        qty = parse_num(pos.group(1)) or 0.0
        betrag = re.search(r"^\s*Betrag\s+([A-Z]{3})\s+(-?[\d'’.,]+)", t, re.M)
        if kurs and betrag and betrag.group(1) == kurs.group(1):
            px, amt_ccy = parse_num(kurs.group(2)), parse_num(betrag.group(2))
            if px and amt_ccy:
                qty = round(abs(amt_ccy) / px, 6)
        if total == 0:
            return None, f"{label}: Börsenabrechnung über CHF 0.00 übersprungen"
        if not total or not qty:
            return None, f"{label}: Börsenabrechnung ohne Betrag"
        fees = sum(abs(parse_num(x) or 0) for x in re.findall(
            r"^\s*(?:Courtage|Kommission|Gebühr(?:en)?|Eidg\. Umsatzabgabe|Stempel\w*)\b.*?CHF\s+(-?[\d'’.,]+)", t, re.M))
        return dict(base, date=d or letter_d, type="buy" if kind.group(1) == "Kauf" else "sell",
                    asset=isin.group(1), name=pos.group(2), asset_class="etf", quantity=abs(qty),
                    price=abs(total) / abs(qty), total=abs(total), fee=fees,
                    note=f"Kurs {kurs.group(1)} {kurs.group(2)}" if kurs else ""), None

    if re.search(r"Dividendenaussch[üu]ttung|Aussch[üu]ttung", t):
        d, total = _amount_line(t, "Gutgeschriebener Betrag", "Verrechneter Betrag", "Belasteter Betrag")
        if total is not None and re.search(r"storniert|Belasteter Betrag", t):
            total = -abs(total)          # Korrektur / Storno einer früheren Ausschüttung
        if total is None or not isin:
            return None, f"{label}: Ausschüttung nicht lesbar"
        art = re.search(r"Dividendenart:\s+(.+)", t)
        note = art.group(1).strip() if art else ""
        if total < 0:
            note = ("Storno " + note).strip()
        return dict(base, date=d or letter_d, type="dividend", asset=isin.group(1),
                    name=pos.group(2) if pos else "", asset_class="etf", quantity=0.0, price=0.0,
                    total=total, note=note), None

    if re.search(r"^\s*Zins\s*$|Zinsgutschrift", t, re.M):
        d, total = _amount_line(t, "Verrechneter Betrag", "Zinsgutschrift")
        if total is None:
            return None, f"{label}: Zinsbeleg nicht lesbar"
        rate = re.search(r"Zinssatz:\s+([\d.,]+\s*%)", t)
        return dict(base, **CASH, date=on_d or d or letter_d, type="interest", quantity=0.0, price=0.0,
                    total=abs(total), note=f"Zins {rate.group(1)}" if rate else "Zins"), None

    # Kontosaldierung (beim Wechsel der Stiftung): Schlusszins als Zins buchen, der Saldo selbst ist ein Transfer
    if "Kontosaldierung" in t:
        zins = re.search(r"^\s*Zins:\s+CHF\s+(-?[\d'’.,]+)", t, re.M)
        geb = re.search(r"^\s*Gebühr:\s+CHF\s+(-?[\d'’.,]+)", t, re.M)
        d, _ = _amount_line(t, "Zu vergütender Betrag", "Abrechnung")
        z, g = (parse_num(zins.group(1)) if zins else 0) or 0, (parse_num(geb.group(1)) if geb else 0) or 0
        if g:
            # selten: Schlussgebühr – als eigene Zeile zusätzlich zum Zins nicht abbildbar, daher netto
            z -= abs(g)
        if not z:
            return None, f"{label}: Kontosaldierung ohne Zins/Gebühr übersprungen"
        return dict(base, **CASH, date=d or letter_d, type="interest" if z > 0 else "fee", quantity=0.0, price=0.0,
                    total=z, note="Schlusszins Kontosaldierung" if z > 0 else "Kontosaldierung"), None

    # Eingang: eigene Einzahlung oder Übertrag von einer anderen Stiftung
    if re.search(r"Einzahlung|Gutschrift vom|Zahlungseingang", t):
        d, total = _amount_line(t, "Gutschrift", "Zahlungseingang", "Verrechneter Betrag")
        if total is None:
            return None, f"{label}: Einzahlung ohne Betrag"
        typ = re.search(r"Zahlungstyp:\s+(.+)", t)
        incoming = re.search(r"Übertrag|Freizügigkeit|Vorsorgestiftung", typ.group(1)) if typ else None
        return dict(base, **CASH, date=d or letter_d, type="transfer" if incoming else "deposit",
                    quantity=0.0, price=0.0, total=abs(total),
                    note=typ.group(1).strip() if typ else "Einzahlung"), None

    # Ausgang: Übertrag an eine andere Stiftung (Transfer) oder Auszahlung (Bezug)
    if re.search(r"Vergütung|Begünstigte|Auszahlung|Übertrag|Freizügigkeit", t):
        d, total = _amount_line(t, "Belastung", "Vergütungsauftrag", "Verrechneter Betrag", "Auszahlung")
        to = re.search(r"Begünstigter:\s+(.+)", t)
        if total is None:
            return None, f"{label}: Auszahlung ohne Betrag"
        is_transfer = bool(to and re.search(r"Stiftung|Vorsorge|3a|Freizügigkeit", to.group(1), re.I))
        return dict(base, **CASH, date=d or letter_d, type="transfer" if is_transfer else "withdrawal",
                    quantity=0.0, price=0.0, total=-abs(total),
                    note=f"an {to.group(1).strip()}" if to else "Auszahlung"), None

    if re.search(r"Verwaltungsgeb[üu]hr", t):
        d, total = _amount_line(t, "Verrechneter Betrag", "Belastung")
        if total is None:
            return None, f"{label}: Gebührenbeleg nicht lesbar"
        return dict(base, **CASH, date=d or on_d or letter_d, type="fee", quantity=0.0, price=0.0,
                    total=-abs(total), note="Verwaltungsgebühr"), None

    return None, f"{label}: Belegart nicht erkannt"


def parse_documents(docs):
    """docs: Liste (dateiname, text) aus PDF-Belegen -> (transaktionen, übersprungen, anbieter)."""
    out, skipped = [], []
    providers = set()
    for fname, text in docs:
        if is_viac(text):
            providers.add("viac")
            tx, why = parse_viac(text, fname)
        else:
            tx, why = None, f"{fname}: Anbieter nicht erkannt (unterstützt: VIAC)"
        if tx:
            if not tx.get("date"):
                skipped.append(f"{fname}: Datum nicht gefunden")
                continue
            tx["doc"] = fname
            out.append(tx)
        if why:
            skipped.append(why)
    out.sort(key=lambda x: x["date"])
    return out, skipped, ("viac" if providers == {"viac"} else "pdf")

# --------------------------------------------------------------------------
# Sparkonto: Kontoauszug einer Bank als CSV (z.B. Will Be: Buchungsdatum, Buchungstext, Betrag, Saldo in CHF)
# --------------------------------------------------------------------------
SAVINGS_DEFAULT_ACCOUNT = "Sparkonto"

# Spaltennamen der Schweizer Banken (DE/FR/IT/EN), normalisiert mit norm(). Reihenfolge = Priorität.
# Quellen der Formate: Will Be (echter Export), Open-Source-Parser kokonut-ch/SwissBankCsvParser und bank2ynab.
BANK_COLS = {
    "date": ["buchungsdatum", "bookingdate", "booked at", "datum", "date", "dataregistrazione",
             "datadiregistrazione", "data", "abschlussdatum", "tradedate", "dataoperazione",
             "datadelloperazione", "executiondate", "datedecomptabilisation", "datedcriture"],
    "valuta": ["valutadatum", "valuta", "valuedate", "valutadate", "datadivaluta", "datavaluta", "datevaleur"],
    "text": ["buchungstext", "avisierungstext", "notificationtext", "textedenotification", "testodiavviso",
             "beschreibung1", "description1", "descrizione1", "text", "testodicontabilizzazione",
             "transactions", "activityname", "description", "beschreibung", "libell", "libelle"],
    "extra": ["zahlungszweck", "mitteilungreferenz", "details", "beschreibung2", "description2", "descrizione2",
              "subject", "zusatzinfosbuchung"],
    "amount": ["betrag", "amount", "creditdebitamount", "importodellatransazione", "montant", "importo"],
    "debit": ["belastung", "belastungchf", "lastschriftinchf", "lastschrift", "debitinchf", "debit", "dbitenchf",
              "debitenchf", "addebiti", "addebito", "addebitoinchf", "soll"],
    "credit": ["gutschrift", "gutschriftchf", "gutschriftinchf", "creditinchf", "credit", "crditenchf",
               "creditenchf", "accrediti", "accredito", "accreditoinchf", "haben"],
    "single": ["einzelbetrag", "individualamount", "importosingolo", "montantindividuel"],
    "currency": ["whrung", "whg", "ccy", "currency", "moneta", "devise", "debitcurrency"],
    "planned": ["geplanteumstze"],
}
BANK_COLS = {k: [norm(c) for c in v] for k, v in BANK_COLS.items()}
# Spalten von Wertpapier- oder Krypto-Exporten: solche Dateien sind kein Kontoauszug
_SECURITIES = {"menge", "anzahl", "quantity", "kurs", "price", "symbol", "ticker", "isin", "wertpapier", "btcamount",
               "buyamount", "shares", "stck"}
# Spalten eigener Transaktionslisten (Typ, Asset, Quelle): ohne erkannte Bank kein Kontoauszug, sondern Spalten zuordnen
_GENERIC = {"asset", "type", "typ", "transactiontype", "art", "source", "quelle", "anbieter"}
# Erkennung der Bank (für die Anzeige und als Standardname des Kontos): (Name, nötige Spalten, Vorspann-Text)
BANKS = [
    ("Will Be", {"geplanteumstze", "buchungstext"}, None),
    ("ZKB", {"zkbreferenz"}, None),
    ("ZKB", {"belastungchf", "gutschriftchf"}, None),
    ("UBS", {"einzelbetrag"}, None), ("UBS", {"individualamount"}, None), ("UBS", {"transaktionsnr"}, None),
    ("UBS", {"ntransazione"}, None), ("UBS", {"ndetransaction"}, None), ("UBS", {"bankingrelationship"}, None),
    ("PostFinance", {"avisierungstext"}, None), ("PostFinance", {"notificationtext"}, None),
    ("PostFinance", {"textedenotification"}, None), ("PostFinance", {"lastschriftinchf"}, None),
    ("PostFinance", {"testodiavviso"}, None),
    ("Raiffeisen", {"bookedat", "creditdebitamount"}, None),
    ("Neon", {"originalamount", "spaces"}, None),
    ("Yuh", {"activitytype", "debitcurrency"}, None),
    ("BCV", {"executiondate", "transactions"}, None),
    ("BEKB", {"gutschriftbelastung"}, None),
    ("BancaStato", {"addebiti", "accrediti"}, None),
    ("Migros Bank / Valiant", {"datum", "buchungstext", "betrag", "valuta"}, "kontonummer"),
]


def _bank_header(rows, limit=40):
    """Sucht die Kopfzeile eines Kontoauszugs (auch nach Vorspann-Zeilen wie «Konto:;CH…»).
    Liefert (zeilennummer, {rolle: spalte}, bankname) oder None."""
    for i, r in enumerate(rows[:limit]):
        h = [norm(c) for c in r]
        hs = set(h)
        if len([c for c in h if c]) < 3:
            continue

        def col(role):
            for cand in BANK_COLS[role]:
                if cand in h:
                    return h.index(cand)
            return None
        ix = {k: col(k) for k in BANK_COLS}
        has_amount = ix["amount"] is not None or ix["debit"] is not None or ix["credit"] is not None
        if ix["date"] is None or not has_amount:
            continue
        pre = " ".join(" ".join(x) for x in rows[:i]).lower()
        bank = next((name for name, need, pre_kw in BANKS if need <= hs and (not pre_kw or pre_kw in norm(pre))), None)
        if not bank and (ix["text"] is None or hs & (_SECURITIES | _GENERIC)):
            continue
        return i, ix, bank or "Bankkonto"
    return None


def is_bank_statement(rows):
    return _bank_header(rows) is not None


_ADDR_ZIP = re.compile(r"\b\d{4,5}\s+\S")
_COUNTRY = re.compile(r"^(switzerland|schweiz|suisse|svizzera|ch|liechtenstein|li|deutschland|de)$", re.I)


def _bank_note(text):
    """Kurze Notiz aus dem (evtl. mehrzeiligen) Buchungstext: Art der Buchung (1. Zeile) und ein allfälliger
    Zahlungszweck. Name und Adresse (Zeilen bis zur PLZ bzw. zum Land) und die Auftragsnummer werden weggelassen."""
    lines = [x.strip() for x in str(text or "").splitlines() if x.strip()]
    if not lines:
        return ""
    head, rest = lines[0], [x for x in lines[1:] if not re.match(r"auftragsnummer\b", x, re.I)]
    cut = 0
    for i, x in enumerate(rest):
        if _ADDR_ZIP.search(x) or _COUNTRY.match(x):
            cut = i + 1
    extra = [x for x in rest[cut:] if not _COUNTRY.match(x)]
    return " – ".join([head] + extra)[:120]


# «Zins» nur als eigenes Wort bzw. Haben-/Soll-/Sparzins – nicht «Mietzins» oder «Hypothekarzins» (Auszahlungen)
_INTEREST = re.compile(r"^(konto)?abschluss|\b(haben|soll|spar|kredit|guthaben)?zins|\binterest|"
                       r"\bint[ée]r[êe]ts?\b|\binteress[ie]", re.I)
_TAX = re.compile(r"verrechnungssteuer|withholding|imp[ôo]t anticip|imposta preventiva", re.I)
_FEE = re.compile(r"geb[üu]hr|spesen|preis f[üu]r|kontof[üu]hrung|frais|\bfees?\b|commission|spese|kosten", re.I)


def _bank_type(text, amt):
    t = str(text or "").strip()
    if _TAX.search(t) and amt < 0:      # positiver Zinsabschluss «inkl. Verrechnungssteuer» ist ein Zins
        return "tax"
    if _INTEREST.search(t):
        return "interest" if amt > 0 else "fee"
    if _FEE.search(t) and amt < 0:
        return "fee"
    return "deposit" if amt > 0 else "withdrawal"


def parse_bank_statement(rows, account=None):
    """Kontoauszug einer Schweizer Bank (Will Be, ZKB, UBS, PostFinance, Raiffeisen, Migros Bank, Valiant, Neon,
    Yuh, BCV, BEKB, BancaStato u.a.) -> Ein-/Auszahlungen, Zinsen und Gebühren eines Kontos."""
    found = _bank_header(rows)
    if not found:
        raise ImportErrorDetail("Kontoauszug nicht erkannt (Spalten 'Buchungsdatum', 'Buchungstext' und 'Betrag' fehlen).")
    hi, ix, bank = found
    head = rows[hi]
    acc = (account or "").strip()[:40] or (bank if bank != "Bankkonto" else SAVINGS_DEFAULT_ACCOUNT)
    data = rows[hi + 1:]
    pdate = date_parser_for([cell(r, ix["date"]) for r in data])
    hdr_ccy = next((m.group(1) for c in head for m in [re.search(r"\b([A-Z]{3})\b", c)] if m and m.group(1) in FIAT), None)
    out, skipped = [], []
    for n, r in enumerate(data, start=hi + 2):
        if ix["planned"] is not None and cell(r, ix["planned"]).strip():
            skipped.append(f"Zeile {n}: geplante Buchung übersprungen")
            continue
        raw_amt = cell(r, ix["amount"]) if ix["amount"] is not None else ""
        deb = parse_num(cell(r, ix["debit"])) if ix["debit"] is not None else None
        cre = parse_num(cell(r, ix["credit"])) if ix["credit"] is not None else None
        if deb or cre:
            amt = (abs(cre) if cre else 0.0) - (abs(deb) if deb else 0.0)
        else:
            amt = parse_num(raw_amt)
        d = pdate(cell(r, ix["date"])) or (pdate(cell(r, ix["valuta"])) if ix["valuta"] is not None else None)
        if not amt:
            if amt is None and any(re.search(r"\d", x) for x in (
                    raw_amt, *(cell(r, ix[k]) if ix[k] is not None else "" for k in ("debit", "credit")))):
                skipped.append(f"Zeile {n}: Betrag unlesbar")
            continue            # Fortsetzungs-, Detail- (Einzelbetrag), Summen-, Leer- und Fusszeilen
        if not d:
            skipped.append(f"Zeile {n}: Datum unlesbar")
            continue
        ccy = cell(r, ix["currency"]).upper() if ix["currency"] is not None else ""
        if ccy not in FIAT:
            m = re.search(r"\b([A-Z]{3})\b", raw_amt)
            ccy = m.group(1) if m and m.group(1) in FIAT else (hdr_ccy or "CHF")
        text = cell(r, ix["text"]) if ix["text"] is not None else ""
        note = _bank_note(text)
        extra = cell(r, ix["extra"]).strip() if ix["extra"] is not None else ""
        if extra and extra not in note:
            note = (note + " – " + extra.splitlines()[0].strip() if note else extra)[:120]
        out.append(dict(date=d, type=_bank_type(text.strip().splitlines()[0] if text.strip() else extra, amt),
                        asset=acc, name=acc, asset_class="cash", quantity=0.0, price=0.0,
                        currency=ccy, fee=0.0, total=amt, source=acc, note=note, statement=True))
    out.sort(key=lambda x: x["date"])
    return out, skipped, bank


# --------------------------------------------------------------------------
# Einstiegspunkt
# --------------------------------------------------------------------------

def detect(rows):
    if is_finpension(rows):
        return "finpension"
    if is_finpension_invest(rows):
        return "finpension_invest"
    if is_ibkr_statement(rows):
        return "ibkr"
    if is_ibkr_flex(rows):
        return "ibkr"
    if is_relai(rows):
        return "relai"
    if is_bank_statement(rows):
        return "bank"
    return "generic"


def parse(text, provider="auto", mapping=None, defaults=None, account=None):
    rows = read_rows(text)
    if len(rows) < 2:
        raise ImportErrorDetail("Die Datei enthält keine Daten.")
    detected = detect(rows) if provider in (None, "", "auto") else provider
    bank = None
    if detected == "ibkr":
        txs, skipped = parse_ibkr_statement(rows) if is_ibkr_statement(rows) else parse_ibkr_flex(rows)
    elif detected == "relai":
        txs, skipped = parse_relai(rows)
    elif detected == "finpension":
        txs, skipped = parse_finpension(rows)
        chain = finpension_single_account(rows)   # durchgehender Saldo = sicher ein einziges Konto
        for t in txs:
            t["acct_chain"] = chain
    elif detected == "finpension_invest":
        txs, skipped = parse_finpension_invest(rows)
    elif detected == "bank":
        txs, skipped, bank = parse_bank_statement(rows, account)
    else:
        auto = guess_mapping(rows[0])
        if not mapping and all(auto.get(k) for k in ("date", "asset", "quantity", "total", "source")):
            mapping = auto
            detected = "standard"
        if not mapping:
            return dict(provider="generic", needs_mapping=True, headers=rows[0],
                        sample=rows[1:6], mapping=guess_mapping(rows[0]), transactions=[], skipped=[])
        txs, skipped = parse_generic(rows, mapping, defaults or {})
    return dict(provider=detected, needs_mapping=False, transactions=txs, skipped=skipped,
                headers=rows[0], sample=[], bank=bank)
