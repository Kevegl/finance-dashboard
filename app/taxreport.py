"""Jahresabschluss für die Steuererklärung (Schweiz): Bestände und Erträge per 31.12. als Ausfüllhilfe.

Pro Portfolio (bei Säule 3a auch pro Konto) lässt sich festlegen, wem es gehört (ich, Partner:in, gemeinsam
50/50); Positionen und Spartöpfe lassen sich abwählen. Ist die Kursliste der ESTV hochgeladen, kommen
Steuerwerte und Erträge von dort, sonst aus den Kursen und Buchungen des Dashboards."""
import json
import re
from datetime import date

import config
import kursliste
from config import DATA_DIR, FLOW_TYPES
from portfolio import account_key, cash_effect
from pots import _allocations, _moves
from prices import Series
from store import current_uid, db_tx, get_setting, set_setting
from validate import import_problem, sane_price

ISIN_RX = re.compile(r"^[A-Z]{2}[A-Z0-9]{9}\d$")
OWNERS = ("me", "partner", "joint")
WHO = ("me", "partner", "both")
REASONS = ("", "statement", "not_mine", "other")


def _json(key):
    try:
        v = json.loads(get_setting(key, "") or "{}")
    except ValueError:
        v = {}
    return v if isinstance(v, dict) else {}


def load_cfg():
    c = _json("tax_cfg")
    return {k: c[k] if isinstance(c.get(k), dict) else {} for k in ("owner", "excl", "isin")}


def update_cfg(body):
    """Einzelne Zuordnungen ändern: {owner: {schlüssel: me|partner|joint}, excl: {schlüssel: grund|null},
    isin: {symbol: ISIN|""}}."""
    cfg = load_cfg()
    for field in ("owner", "excl", "isin"):
        changes = body.get(field)
        if changes is None:
            continue
        if not isinstance(changes, dict) or len(changes) > 500:
            raise ValueError("Ungültige Auswahl")
        for k, v in changes.items():
            k = str(k)[:120]
            if field == "isin":
                v = str(v or "").strip().upper()
                if v and not ISIN_RX.match(v):
                    raise ValueError("Ungültige ISIN")
                v = v or None
            elif v is not None and v not in (OWNERS if field == "owner" else REASONS):
                raise ValueError("Ungültige Auswahl")
            if v is None:
                cfg[field].pop(k, None)
            else:
                cfg[field][k] = v
    set_setting("tax_cfg", json.dumps(cfg))


def remember_isins(txs):
    """ISIN aus einem Import merken (z.B. IBKR: Symbol ist der Ticker, die ISIN steht daneben)."""
    found = {t["asset"]: str(t.get("isin") or "").strip().upper() for t in txs}
    found = {s: i for s, i in found.items() if ISIN_RX.match(i)}
    if found:
        cfg = load_cfg()
        if any(s not in cfg["isin"] for s in found):
            cfg["isin"] = {**found, **cfg["isin"]}          # von Hand Eingetragenes hat Vorrang
            set_setting("tax_cfg", json.dumps(cfg))


# --- Kursliste -------------------------------------------------------------------------------------------------
def _list_file(year):
    return DATA_DIR / "kursliste" / f"u{current_uid()}-{int(year)}.zip"


def _wanted(cfg):
    """(ISINs, Kryptokürzel) aller Titel des Benutzers."""
    with db_tx() as con:
        rows = con.execute("SELECT DISTINCT t.asset, COALESCE(a.asset_class,'etf') FROM transactions t "
                           "LEFT JOIN assets a ON a.symbol=t.asset").fetchall()
    isins, cryptos = set(), set()
    for sym, cls in rows:
        if cls == "crypto":
            cryptos.add(sym.upper())
            continue
        isin = cfg["isin"].get(sym) or sym
        if ISIN_RX.match(isin):
            isins.add(isin)
    return isins, cryptos


def _store_list(data, filename):
    isins, cryptos = _wanted(load_cfg())
    res = kursliste.parse(data, isins, cryptos)
    res.update(filename=str(filename or "")[:120], searched=sorted(isins | cryptos))
    set_setting(f"kursliste_{res['year']}", json.dumps(res))
    return res


def upload_list(data, filename):
    res = _store_list(data, filename)
    # Datei behalten: später dazugekommene Titel lassen sich so ohne erneutes Hochladen nachlesen
    try:
        path = _list_file(res["year"])
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    except OSError as e:
        print("Kursliste nicht gespeichert:", e)
    return {"year": res["year"], "found": len(res["titles"]), "wanted": len(res["searched"])}


def delete_list(year):
    set_setting(f"kursliste_{int(year)}", None)
    _list_file(year).unlink(missing_ok=True)


def _list_for(year, cfg):
    res = _json(f"kursliste_{year}")
    if not res:
        return None
    isins, cryptos = _wanted(cfg)
    path = _list_file(year)
    if (isins | cryptos) - set(res.get("searched") or []) and path.is_file():
        try:
            res = _store_list(path.read_bytes(), res.get("filename"))
        except (OSError, ValueError) as e:
            print("Kursliste nicht lesbar:", e)
    return res


# --- Bericht ---------------------------------------------------------------------------------------------------
def share_of(owner, who):
    if who == "both":
        return 1.0
    if owner == "joint":
        return 0.5
    return 1.0 if owner == who else 0.0


def _qty_until(txs, day, strict=False):
    """Bestand am Ende von «day» (strict: vor diesem Tag)."""
    q = 0.0
    for t in txs:
        if t["date"] > day or (strict and t["date"] == day):
            break
        if t["type"] == "buy":
            q += t["quantity"]
        elif t["type"] == "sell":
            rest = q - t["quantity"]
            q = rest if rest > max(1e-8, q * 1e-3) else 0.0
    return q


def build(year=None, who="me", today=None):
    today = today or date.today()
    who = who if who in WHO else "me"
    cfg = load_cfg()
    with db_tx() as con:
        pfs = [dict(r) for r in con.execute(
            "SELECT id, name, COALESCE(kind,'standard') AS kind FROM portfolios ORDER BY sort, id")]
        txs = [dict(r) for r in con.execute("SELECT * FROM transactions ORDER BY date, id")]
        txs = [t for t in txs if not import_problem(t)]
        assets = {r["symbol"]: dict(r) for r in con.execute("SELECT * FROM assets")}
        ccy_of = {r[0]: r[1] for r in con.execute("SELECT ticker, currency FROM price_meta")}
    first = int(txs[0]["date"][:4]) if txs else today.year
    years = list(range(today.year, min(first, today.year) - 1, -1))
    try:
        year = int(year)
    except (TypeError, ValueError):
        year = today.year if today.month >= 11 else today.year - 1
    year = year if year in years else years[0]
    end = min(date(year, 12, 31), today).isoformat()
    start = f"{year}-01-01"
    klist = _list_for(year, cfg)
    titles, list_fx = (klist or {}).get("titles", {}), (klist or {}).get("fx", {})

    cache = {}

    def series(ticker):
        if ticker not in cache:
            with db_tx() as con:
                cache[ticker] = Series([(r[0], r[1]) for r in con.execute(
                    "SELECT date, close FROM prices WHERE ticker=? ORDER BY date", (ticker,))])
        return cache[ticker]

    def rate(cur, day=end):
        """CHF je 1 Einheit am Tag; am Jahresende vorzugsweise der Kurs der ESTV."""
        if cur == "CHF":
            return 1.0
        if day == f"{year}-12-31" and cur in list_fx:
            return list_fx[cur]
        s = series(f"{cur}CHF=X")
        return s.lookup(day) if s.v else None

    def owner(*keys):
        for k in keys:
            if k in cfg["owner"]:
                return cfg["owner"][k]
        return "me"

    rows, excluded, a3, portfolios = [], [], [], []

    def add(row, share):
        if share <= 0:
            return
        for k in ("value", "inc_a", "inc_b", "wht"):
            if row[k] is not None:
                row[k] = round(row[k] * share + 1e-9, 2)
        row["share"] = share
        if row["key"] in cfg["excl"]:
            excluded.append(dict(key=row["key"], title=row["title"], portfolio=row["portfolio"],
                                 value=row["value"], reason=cfg["excl"][row["key"]]))
        else:
            rows.append(row)

    for pf in pfs:
        pid, kind = pf["id"], pf["kind"]
        ptx = [t for t in txs if t["portfolio_id"] == pid and t["date"] <= end]
        info = dict(id=pid, name=pf["name"], kind=kind, owner=owner(str(pid)), accounts=[])
        portfolios.append(info)
        if kind == "3a":
            accounts, no_fx = {}, set()
            for t in ptx:
                accounts.setdefault(account_key(t), 0.0)
                if t["type"] == "deposit" and t["date"] >= start:
                    r = rate(t["currency"], t["date"])
                    accounts[account_key(t)] += abs(t["total"]) * (r or 1.0)
                    if r is None:
                        no_fx.add(account_key(t))
            for name, paid in sorted(accounts.items()):
                o = owner(f"{pid}:{name}", str(pid))
                o = "me" if o == "joint" else o          # ein 3a-Konto gehört immer genau einer Person
                info["accounts"].append(dict(name=name, owner=o))
                if paid and share_of(o, who):
                    a3.append(dict(portfolio=pf["name"], account=name, amount=round(paid, 2), fx_missing=name in no_fx))
            continue

        by_asset = {}
        for t in ptx:
            by_asset.setdefault(t["asset"], []).append(t)
        share = share_of(info["owner"], who)

        if kind == "savings":
            with db_tx() as con:
                moves = [m for m in _moves(con, pid) if m["date"] <= end]
                pots = {r["id"]: r["name"] for r in con.execute("SELECT id, name FROM pots WHERE portfolio_id=?", (pid,))}
            alloc = _allocations(moves)
            for sym, at in sorted(by_asset.items()):
                bal, inc, tax, missing, no_rate = {}, 0.0, 0.0, False, False
                for t in at:
                    bal[t["currency"]] = bal.get(t["currency"], 0.0) + cash_effect(t, t["total"])
                    if t["date"] >= start and t["type"] in ("interest", "tax"):
                        r = rate(t["currency"], t["date"])
                        if r is None:
                            r, no_rate = 1.0, True
                        if t["type"] == "interest":
                            inc += t["total"] * r
                        else:
                            tax -= t["total"] * r
                value = 0.0
                for cur, amount in bal.items():
                    r = rate(cur)
                    missing = missing or r is None
                    value += amount * (r or 0.0)
                key, title = f"{pid}:{sym}", (assets.get(sym) or {}).get("name") or sym
                chips = []
                for (pot, acc), amount in sorted(alloc.items()):
                    if acc != sym or pot not in pots or amount < 0.005:
                        continue
                    pkey = f"pot:{pot}:{sym}"
                    off = pkey in cfg["excl"]
                    chips.append(dict(key=pkey, name=pots[pot], amount=round(amount * share, 2), excluded=off))
                    if off and share:
                        value -= amount                    # Topfbeträge stehen in Basiswährung (CHF)
                        excluded.append(dict(key=pkey, title=pots[pot], portfolio=pf["name"],
                                             value=round(amount * share, 2), reason=cfg["excl"][pkey]))
                if abs(value) < 0.005 and abs(inc) < 0.005 and not chips:
                    continue
                vst = tax > 0.005
                add(dict(key=key, title=title, isin="", portfolio=pf["name"], symbol=sym, quantity=None, price=None,
                         currency="CHF", fx=None, value=value, inc_a=inc if vst else 0.0,
                         inc_b=0.0 if vst else inc, wht=0.0, source="account", flags=(["fx"] if missing else []) + (["fx_income"] if no_rate else []),
                         pots=chips, needs_isin=False), share)
            continue

        for sym, at in sorted(by_asset.items()):
            a = assets.get(sym) or {}
            if a.get("asset_class") == "cash" or sym == "CASH":
                continue
            qty = _qty_until(at, end)
            year_tx = [t for t in at if t["date"] >= start]
            booked = [t for t in year_tx if t["type"] in ("dividend", "interest", "tax")]
            isin = cfg["isin"].get(sym) or (sym if ISIN_RX.match(sym) else "")
            crypto = a.get("asset_class") == "crypto"
            entry = titles.get(sym.upper() if crypto else isin)
            if qty <= 0 and not booked and not any(t["type"] == "sell" for t in year_tx):
                continue
            flags = []

            def booked_chf(types):
                return sum(t["total"] * (rate(t["currency"], t["date"]) or 1.0) for t in booked if t["type"] in types)

            price = ccy = fx = value = None
            source = "none"
            if qty <= 0:
                value, source = 0.0, "sold"
            elif entry and entry["value"] is not None and not entry["percent"]:
                price, ccy, value, source = entry["value"], "CHF", qty * entry["value"], "estv"
            else:
                s = series(a["ticker"]) if a.get("ticker") else None
                last = next((t for t in reversed(at) if t["type"] in ("buy", "sell") and t["price"]), None)
                manual = sane_price(a.get("manual_price")) if year == today.year else None
                if manual:
                    price, ccy, source = manual, (last or {}).get("currency") or "CHF", "manual"
                elif s and s.v and ccy_of.get(a["ticker"]) and s.d[0] <= end:
                    price, ccy, source = s.lookup(end), ccy_of[a["ticker"]], "market"
                elif last:
                    price, ccy, source = last["price"], last["currency"], "last_trade"
                r = rate(ccy) if ccy else None
                if price is None:
                    flags.append("price")
                elif r is None:
                    flags.append("fx")
                else:
                    fx, value = (r if ccy != "CHF" else None), qty * price * r

            wht = -booked_chf(("tax",))
            if not entry and any(rate(t["currency"], t["date"]) is None for t in booked):
                flags.append("fx_income")
            if entry:
                inc_a = inc_b = 0.0
                for p in entry["payments"]:
                    if not start <= p["date"] <= end:
                        continue
                    units = _qty_until(at, p["ex"], strict=True) if p["ex"] else _qty_until(at, p["date"])
                    if units <= 0:
                        continue
                    if p["vst"]:
                        inc_a += units * p["chf"]
                    else:
                        inc_b += units * p["chf"]
                    for flag, on in (("open", p["open"]), ("choice", p.get("choice"))):
                        if on and flag not in flags:
                            flags.append(flag)
                if entry["percent"]:
                    flags.append("percent")
            else:
                gross = booked_chf(("dividend", "interest"))
                swiss = isin.startswith("CH")
                inc_a, inc_b = (gross, 0.0) if swiss else (0.0, gross)
                if klist and qty > 0:
                    flags.append("not_listed" if isin or crypto else "no_isin")
            if inc_a:
                wht = 0.0              # Verrechnungssteuer wird über Spalte A zurückgefordert
            add(dict(key=f"{pid}:{sym}", title=a.get("name") or sym, isin=isin, portfolio=pf["name"], symbol=sym,
                     quantity=qty, price=price, currency=ccy, fx=fx, value=value, inc_a=inc_a, inc_b=inc_b,
                     wht=wht, source=source, flags=flags, pots=[], needs_isin=not isin and not crypto), share)

    total = {k: round(sum(r[k] or 0.0 for r in rows), 2) for k in ("value", "inc_a", "inc_b", "wht")}
    total["vst"] = round(total["inc_a"] * 0.35, 2)
    lst = None
    if klist:
        lst = dict(year=klist["year"], created=klist.get("created"), filename=klist.get("filename"),
                   uploaded=klist.get("uploaded"), found=len(klist.get("titles", {})))
    return dict(year=year, years=years, who=who, end=end, final=today > date(year, 12, 31),
                supported=config.BASE == "CHF", rows=rows, excluded=excluded, totals=total,
                a3=dict(total=round(sum(x["amount"] for x in a3), 2), accounts=a3),
                portfolios=portfolios, list=lst)
