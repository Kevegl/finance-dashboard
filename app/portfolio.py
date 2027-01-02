"""Portfolio-Berechnung: Bestände, Kostenbasis (Durchschnittskosten), Erträge, Kontoguthaben, Historie."""
import bisect
import math
from datetime import date, datetime, timedelta

import config
from config import FLOW_TYPES
from validate import BENCH_RX, import_problem, sane_price, keeps_cost
from store import db_tx, get_setting
from prices import Series
import pots as pots_mod


def cash_effect(t, amount):
    """Wirkung einer Transaktion auf das Kontoguthaben (amount = Betrag in Basiswährung)."""
    if t["type"] == "buy":
        return -abs(amount)
    if t["type"] == "sell":
        return abs(amount)
    if t["type"] == "withdrawal":
        return -abs(amount)
    return amount            # deposit (+), transfer (±), dividend, interest (+), tax, fee (−)


def change_24h(s, today=None):
    """Kursveränderung in % gegenüber dem letzten Kurs vor dem Tag des aktuellen Kurses (Vortagesschluss).

    Bei Börsen vor Handelsbeginn und am Wochenende ist das die Veränderung des letzten Handelstags.
    Liefert None ohne Vergleichskurs oder wenn der letzte Kurs veraltet ist (älter als 5 Tage, z.B. Feiertage)."""
    r = day_prices(s, today)
    return (r[1] - r[0]) / r[0] * 100 if r else None


def day_prices(s, today=None):
    """(Vortageskurs, aktueller Kurs) wie bei change_24h, sonst None."""
    if not s or len(s.d) < 2:
        return None
    today = today or date.today()
    try:
        last_day = datetime.strptime(s.d[-1], "%Y-%m-%d").date()
    except ValueError:
        return None
    if last_day < today - timedelta(days=5):
        return None
    ref_day = (last_day - timedelta(days=1)).isoformat()
    k = bisect.bisect_right(s.d, ref_day) - 1
    if k < 0:
        return None
    ref, cur = s.v[k], s.v[-1]
    if not ref or cur is None:
        return None
    return ref, cur


def ext_flow(t, has_flows):
    """Geld, das mit einer Transaktion von aussen ins Portfolio fliesst (positiv) bzw. hinausgeht (negativ).

    Mit Ein-/Auszahlungen (Säule 3a, Sparkonten) sind das Einzahlungen, Bezüge und Transfers; Käufe, Zinsen und
    Dividenden bleiben im Portfolio. Ohne Kontoguthaben (normales Portfolio) ist jeder Kauf eine Einlage und jeder
    Verkauf, jede Dividende und jeder Zins eine Entnahme; Gebühren zahlt man von aussen."""
    amt = t["total_base"]
    if has_flows:
        if t["type"] == "deposit":
            return abs(amt)
        if t["type"] == "withdrawal":
            return -abs(amt)
        return amt if t["type"] == "transfer" else 0.0
    if t["type"] == "buy":
        return abs(amt)
    if t["type"] in ("sell",):
        return -abs(amt)
    if t["type"] in ("dividend", "interest", "tax"):
        return -amt
    if t["type"] == "fee":
        return abs(amt)
    return 0.0


def monthly_income(txs, kind):
    """Erträge pro Monat: [[«JJJJ-MM», Dividenden, Zinsen], …] in Basiswährung, jeweils nach Quellen- bzw.
    Verrechnungssteuer (bei Sparkonten gehört die Steuer zu den Zinsen, sonst zu den Dividenden)."""
    by = {}
    for t in txs:
        if t["type"] not in ("dividend", "interest", "tax"):
            continue
        m = by.setdefault(t["date"][:7], [0.0, 0.0])
        if t["type"] == "interest" or (t["type"] == "tax" and kind == "savings"):
            m[1] += t["total_base"]
        else:                          # Steuer: negativ, eine Rückbuchung (Korrektur) positiv
            m[0] += t["total_base"]
    return [[k, round(v[0], 2), round(v[1], 2)] for k, v in sorted(by.items()) if abs(v[0]) >= 0.005 or abs(v[1]) >= 0.005]


def account_key(t):
    """Konto einer Transaktion in einem 3a-Portfolio: eingetragener Kontoname, sonst die Quelle (z.B. «VIAC 3a»)."""
    return (t.get("account") or "").strip() or t["source"]


def accounts_3a(txs, holdings, has_flows):
    """Säule 3a mit mehreren Konten: Wert, eigene Einzahlungen und Gewinn je Konto.

    Bestände je Konto wie bei den Positionen (Verkauf mindert anteilig), bewertet mit dem aktuellen Stückpreis der
    Position. Mit erfassten Ein-/Auszahlungen zählt das Kontoguthaben dazu und «Eingezahlt» ist das netto eingezahlte
    Geld (Einzahlungen, Transfers, Bezüge), sonst der Einstand der Bestände."""
    unit = {h["symbol"]: h["value"] / h["quantity"] for h in holdings
            if not h.get("is_cash") and h.get("quantity") and h["quantity"] > 0}
    no_live = {h["symbol"] for h in holdings if h.get("price_source") in ("letzter Kauf", "—")}
    year = str(date.today().year)
    acc = {}
    for t in txs:
        k = account_key(t)
        a = acc.setdefault(k, dict(name=k, named=bool((t.get("account") or "").strip()), qty={}, cost={}, cash=0.0,
                                   net=0.0, dep_year=0.0, t_in=0.0, t_out=0.0, sources=set(), first=t["date"],
                                   last=t["date"], count=0))
        a["sources"].add(t["source"])
        a["count"] += 1
        a["last"] = max(a["last"], t["date"])
        if t["type"] == "transfer":
            a["t_in" if t["total_base"] > 0 else "t_out"] += abs(t["total_base"])
        elif t["type"] == "withdrawal":
            a["t_out"] += abs(t["total_base"])
        s, q = t["asset"], a["qty"].get(t["asset"], 0.0)
        if t["type"] == "buy":
            a["qty"][s] = q + t["quantity"]
            a["cost"][s] = a["cost"].get(s, 0.0) + t["total_base"]
        elif t["type"] == "sell":
            if q > 0:
                a["cost"][s] = a["cost"].get(s, 0.0) * (1 - min(1.0, t["quantity"] / q))
            rest = q - t["quantity"]
            a["qty"][s] = rest if rest > max(1e-8, q * 1e-3) else 0.0
        if has_flows:
            a["cash"] += cash_effect(t, t["total_base"])
            if t["type"] in FLOW_TYPES:
                a["net"] += t["total_base"] if t["type"] != "withdrawal" else -abs(t["total_base"])
        if t["type"] == "deposit" and t["date"].startswith(year):
            a["dep_year"] += abs(t["total_base"])
    out = []
    for a in acc.values():
        pos = sum(q * unit.get(s, 0.0) for s, q in a["qty"].items() if q > 0)
        cash = a["cash"] if not -1.0 < a["cash"] < 0 else 0.0
        value = pos + cash
        net = a["net"] if has_flows else sum(c for s, c in a["cost"].items() if a["qty"].get(s, 0) > 0)
        # Saldiert: nichts mehr auf dem Konto, Guthaben übertragen oder bezogen (z.B. VIAC -> Finpension)
        closed = abs(value) < 1.0 and a["t_out"] > 0 and not any(q > 0 for q in a["qty"].values())
        out.append(dict(name=a["name"], named=a["named"], sources=sorted(a["sources"]), value=round(value, 2),
                        closed=closed, last=a["last"],
                        no_live=sorted(s for s, q in a["qty"].items() if q > 0 and s in no_live), transfer_in=round(a["t_in"], 2),
                        transfer_out=round(a["t_out"], 2),
                        cash=round(cash, 2), net=round(net, 2), gain=round(value - net, 2),
                        gain_pct=(value - net) / net * 100 if net > 0 else None,
                        dep_year=round(a["dep_year"], 2), first=a["first"], count=a["count"]))
    out.sort(key=lambda x: (x["first"], x["name"]))
    return out


def compute_summary(pid):
    with db_tx() as con:
        txs = [dict(r) for r in con.execute("SELECT * FROM transactions WHERE portfolio_id=? ORDER BY date, id",
                                            (pid,))]
        # Ältere Einträge mit unlesbarem Datum oder unendlichen Werten würden die ganze Berechnung abbrechen:
        # überspringen und als Hinweis melden (in der Transaktionsliste bleiben sie sicht- und korrigierbar).
        invalid_tx = {t["id"] for t in txs if import_problem(t)}
        if invalid_tx:
            txs = [t for t in txs if t["id"] not in invalid_tx]
        row = con.execute("SELECT COALESCE(kind,'standard') FROM portfolios WHERE id=?", (pid,)).fetchone()
        kind = row[0] if row else "standard"
        assets = {r["symbol"]: dict(r) for r in con.execute("SELECT * FROM assets")}
        for a in assets.values():       # früher gespeicherte unbrauchbare Kurse (z.B. unendlich) ignorieren
            a["manual_price"] = sane_price(a.get("manual_price"))
        meta = {r["ticker"]: dict(r) for r in con.execute("SELECT * FROM price_meta")}
        targets = {r[0]: r[1] for r in con.execute("SELECT symbol, quantity FROM targets WHERE portfolio_id=?", (pid,))
                   if isinstance(r[1], (int, float)) and math.isfinite(r[1]) and r[1] > 0}

        def series(t):
            return Series([(r[0], r[1]) for r in con.execute(
                "SELECT date, close FROM prices WHERE ticker=? ORDER BY date", (t,))])

        price_series = {}
        price_ccy = {}
        for sym, a in assets.items():
            t = a["ticker"]
            if t and meta.get(t, {}).get("currency"):
                s = series(t)
                if s.v:
                    price_series[sym] = s
                    price_ccy[sym] = meta[t]["currency"]
        all_ccy = {t["currency"] for t in txs} | set(price_ccy.values())
        fx = {c: series(f"{c}{config.BASE}=X") for c in all_ccy if c != config.BASE}

    def fx_rate(cur, day=None):
        if cur == config.BASE:
            return 1.0
        s = fx.get(cur)
        if not s or not s.v:
            return None
        return s.lookup(day) if day else s.last()

    fx_missing = sorted(c for c in all_ccy if c != config.BASE and not (fx.get(c) and fx[c].v))

    # --- Bestände und Kostenbasis je Asset (Durchschnittskostenmethode, in Basiswährung)
    pos = {}
    events_by_day = {}
    for t in txs:
        rate = fx_rate(t["currency"], t["date"])
        if rate is None:
            rate = 1.0
        t["total_base"] = t["total"] * rate
        t["fee_base"] = (t["fee"] or 0) * rate
        events_by_day.setdefault(t["date"], []).append(t)

    def blank(sym):
        return dict(symbol=sym, qty=0.0, cost=0.0, cost_ccy=0.0, realized=0.0, dividends=0.0, taxes=0.0,
                    interest=0.0, acct_fees=0.0, basis_missing=False,
                    last_tx_price=None, last_tx_ccy=None, sources=set())

    for t in txs:
        p = pos.setdefault(t["asset"], blank(t["asset"]))
        p["sources"].add(t["source"])
        if t["type"] == "buy":
            p["qty"] += t["quantity"]
            p["cost"] += t["total_base"]
            p["cost_ccy"] += t["total"]
            if t["price"]:
                p["last_tx_price"], p["last_tx_ccy"] = t["price"], t["currency"]
        elif t["type"] == "sell":
            if keeps_cost(t):
                pass                       # nur weniger Stücke, Einstandswert und realisierter Gewinn bleiben
            elif p["qty"] > 0:
                share = min(1.0, t["quantity"] / p["qty"])
                removed = p["cost"] * share
                p["cost_ccy"] -= p["cost_ccy"] * share
                p["cost"] -= removed
                p["realized"] += t["total_base"] - removed
            else:
                # Kauf nicht erfasst (z.B. IBKR-Auszug ab einem späteren Datum): Erlös nicht verschlucken,
                # sondern ohne Kostenbasis als realisiert zählen und in der Übersicht darauf hinweisen.
                p["realized"] += t["total_base"]
                p["basis_missing"] = True
            rest = p["qty"] - t["quantity"]
            # Rundungsreste (Anbieter runden Anteile auf 2–3 Stellen) gelten als geschlossen
            p["qty"] = rest if rest > max(1e-8, p["qty"] * 1e-3) else 0.0
            if not p["qty"]:
                p["cost"] = p["cost_ccy"] = 0.0
            if t["price"]:
                p["last_tx_price"], p["last_tx_ccy"] = t["price"], t["currency"]
        elif t["type"] == "dividend":
            p["dividends"] += t["total_base"]
        elif t["type"] == "tax":
            p["taxes"] += t["total_base"]
        elif t["type"] == "interest":
            p["interest"] += t["total_base"]
        elif t["type"] == "fee":
            p["acct_fees"] += abs(t["total_base"])

    holdings = []
    # Tagesveränderung des Gesamtwerts: letzter Kurs gegen den Kurs des vorherigen Handelstags (wie die 24h-Spalte).
    # Ein Vergleich «heute gegen gestern» im Kalender ergäbe 0, wenn der neueste Kurs älter als heute ist (z.B.
    # Fonds der Säule 3a mit verzögert veröffentlichtem Kurs, Wochenende, vor Handelsbeginn).
    day_delta, day_known = 0.0, False
    for sym, p in pos.items():
        a = assets.get(sym, {})
        price, ccy, price_src, chg = None, None, "—", None
        if a.get("manual_price"):
            price, ccy, price_src = a["manual_price"], p["last_tx_ccy"] or config.BASE, "manuell"
        elif sym in price_series:
            price, ccy, price_src = price_series[sym].last(), price_ccy[sym], "live"
            chg = change_24h(price_series[sym])
        elif p["last_tx_price"]:
            price, ccy, price_src = p["last_tx_price"], p["last_tx_ccy"], "letzter Kauf"
        rate = fx_rate(ccy) if ccy else None
        value = p["qty"] * price * (rate if rate is not None else 1.0) if price else 0.0
        if price_src == "live" and p["qty"] > 0:
            dp = day_prices(price_series[sym])
            if dp:
                day_delta += p["qty"] * (dp[1] - dp[0]) * (rate if rate is not None else 1.0)
                day_known = True
        elif price_src == "manuell" and p["qty"] > 0:
            day_known = True       # fester Kurs: keine Tagesveränderung (sonst stünde der ganze Gewinn als «heute» da)
        # Wunschanzahl: fehlende Menge und deren Kosten zum aktuellen Kurs (ohne Gebühren)
        tq = targets.get(sym)
        unit_base = price * (rate if rate is not None else 1.0) if price else None
        missing = max(0.0, tq - p["qty"]) if tq else None
        holdings.append(dict(
            target_qty=tq, target_missing=missing, unit_base=unit_base,
            target_cost=missing * unit_base if missing is not None and unit_base is not None else None,
            target_cost_ccy=missing * price if missing is not None and price else None,
            symbol=sym, name=a.get("name") or sym, asset_class=a.get("asset_class", "etf"),
            ticker=a.get("ticker", ""), manual_price=a.get("manual_price"), color_slot=a.get("color_slot", 0),
            news_query=a.get("news_query") or "",
            quantity=p["qty"], cost=p["cost"], avg_price=(p["cost_ccy"] / p["qty"]) if p["qty"] else None,
            avg_ccy=p["last_tx_ccy"], price=price, price_ccy=ccy, price_source=price_src,
            change_24h=chg if p["qty"] else None,
            price_error=meta.get(a.get("ticker", ""), {}).get("error"),
            value=value, gain=value - p["cost"] if p["qty"] else 0.0,
            gain_pct=((value - p["cost"]) / p["cost"] * 100) if p["cost"] > 0 and p["qty"] else None,
            realized=p["realized"], dividends=p["dividends"], taxes=p["taxes"], sources=sorted(p["sources"]),
            interest=p["interest"], acct_fees=p["acct_fees"], basis_missing=p["basis_missing"],
        ))
    # Portfolios mit erfassten Ein-/Auszahlungen (z.B. Säule 3a): Kontoguthaben und eigene Einlagen
    flow_txs = any(t["type"] in FLOW_TYPES for t in txs)
    # 3a- und Sparkonto-Portfolios rechnen mit Einzahlungen und Kontoguthaben
    has_flows = (kind == "3a" and flow_txs) or (kind == "savings" and bool(txs))
    flows = None
    accounts = {}
    if kind == "savings":
        # Sparkonten: jedes Konto (Asset) ist eine Position mit Saldo; Gewinn = Zinsen minus Gebühren
        for t in txs:
            a = accounts.setdefault(t["asset"], dict(balance=0.0, net=0.0, interest=0.0, fees=0.0, taxes=0.0,
                                                     sources=set()))
            eff = cash_effect(t, t["total_base"])
            a["balance"] += eff
            a["sources"].add(t["source"])
            if t["type"] in FLOW_TYPES:
                a["net"] += eff
            elif t["type"] == "interest":
                a["interest"] += t["total_base"]
            elif t["type"] == "fee":
                a["fees"] += abs(t["total_base"])
            elif t["type"] == "tax":           # Verrechnungssteuer auf Zinsen
                a["taxes"] += t["total_base"]
        holdings = []
        for sym, a in accounts.items():
            meta_a = assets.get(sym, {})
            bal = a["balance"] if abs(a["balance"]) >= 0.005 else 0.0
            gain = a["interest"] - a["fees"] + a["taxes"]
            holdings.append(dict(
                symbol=sym, name=meta_a.get("name") or sym, asset_class="cash", ticker="", manual_price=None,
                color_slot=meta_a.get("color_slot", 0), news_query="", quantity=bal, cost=a["net"],
                avg_price=None, avg_ccy=config.BASE, price=1.0, price_ccy=config.BASE, price_source="Konto",
                change_24h=None, price_error=None, value=bal, gain=gain,
                gain_pct=gain / a["net"] * 100 if a["net"] > 0 else None,
                realized=0.0, dividends=0.0, taxes=a["taxes"], interest=a["interest"], acct_fees=a["fees"],
                sources=sorted(a["sources"]), basis_missing=False, is_cash=True, is_account=True,
                target_qty=None, target_missing=None, unit_base=None, target_cost=None, target_cost_ccy=None))
    if has_flows:
        cash = sum(cash_effect(t, t["total_base"]) for t in txs)
        if -1.0 < cash < 0:     # Rundungsreste aus Belegen (z.B. −0.11 nach Saldierung) – kein echtes Minus
            cash = 0.0
        dep = sum(t["total_base"] for t in txs if t["type"] == "deposit")
        wd = sum(abs(t["total_base"]) for t in txs if t["type"] == "withdrawal")
        t_in = sum(t["total_base"] for t in txs if t["type"] == "transfer" and t["total_base"] > 0)
        t_out = -sum(t["total_base"] for t in txs if t["type"] == "transfer" and t["total_base"] < 0)
        net = dep - wd + t_in - t_out
        flows = dict(cash=cash, deposits=dep, withdrawals=wd, transfer_in=t_in, transfer_out=t_out,
                     own=dep - wd, net=net)
        h = next((x for x in holdings if x["symbol"] == "CASH"), None)
        if kind == "savings":
            pass                       # Kontoguthaben steht bereits je Konto in den Positionen
        elif h is None:
            a = assets.get("CASH", {})
            h = dict(symbol="CASH", name=a.get("name") or "Konto", asset_class="cash", ticker="", manual_price=None,
                     color_slot=a.get("color_slot", 7), news_query="", cost=0.0, avg_price=None, avg_ccy=config.BASE,
                     price_error=None, realized=0.0, dividends=0.0, taxes=0.0, interest=0.0, acct_fees=0.0,
                     sources=[])
            holdings.append(h)
        if kind != "savings":
            h.update(name="Kontoguthaben", asset_class="cash", quantity=cash if abs(cash) >= 0.005 else 0.0,
                     price=1.0, price_ccy=config.BASE, price_source="Konto", change_24h=None, value=cash, cost=cash,
                     gain=0.0, gain_pct=None, avg_price=1.0, avg_ccy=config.BASE, is_cash=True,
                     target_qty=None, target_missing=None, unit_base=None, target_cost=None, target_cost_ccy=None)
    holdings.sort(key=lambda h: -h["value"])
    total_value = sum(h["value"] for h in holdings)
    total_cost = sum(h["cost"] for h in holdings if h["quantity"] > 0 and not h.get("is_cash"))
    for h in holdings:
        h["weight"] = (h["value"] / total_value * 100) if total_value and h["value"] > 0 else 0

    # --- Tägliche Historie: Wert vs. investiertes Kapital
    history = []
    if txs:
        start = datetime.strptime(txs[0]["date"], "%Y-%m-%d").date()
        today = date.today()
        qty = {}
        cost = {}
        cost_ccy = {}
        last_px = {}
        fx_seq = {c: Series(list(zip(s.d, s.v))) for c, s in fx.items()}
        px_seq = {k: Series(list(zip(s.d, s.v))) for k, s in price_series.items()}
        manual = {s: a["manual_price"] for s, a in assets.items() if a.get("manual_price")}
        d = start
        cash_h = net_h = 0.0
        while d <= today:
            ds = d.isoformat()
            fx_today = {c: s.at(ds) for c, s in fx_seq.items()}
            flow = 0.0
            for t in events_by_day.get(ds, []):
                s = t["asset"]
                flow += ext_flow(t, has_flows)
                if has_flows:
                    cash_h += cash_effect(t, t["total_base"])
                    if t["type"] in FLOW_TYPES:
                        net_h += t["total_base"] if t["type"] != "withdrawal" else -abs(t["total_base"])
                if t["type"] == "buy":
                    qty[s] = qty.get(s, 0) + t["quantity"]
                    cost[s] = cost.get(s, 0) + t["total_base"]
                    if t["price"]:
                        last_px[s] = (t["price"], t["currency"])
                elif t["type"] == "sell":
                    q = qty.get(s, 0)
                    if q > 0:
                        cost[s] = cost.get(s, 0) * (1 if keeps_cost(t) else 1 - min(1.0, t["quantity"] / q))
                    rest = q - t["quantity"]
                    qty[s] = rest if rest > max(1e-8, q * 1e-3) else 0.0
                    if t["price"]:
                        last_px[s] = (t["price"], t["currency"])
            value = 0.0
            for s, q in qty.items():
                if q <= 0:
                    continue
                if s in px_seq and (ds >= px_seq[s].d[0] or s not in last_px):
                    px, c = px_seq[s].at(ds), price_ccy[s]
                elif d == today and s in manual:
                    px, c = manual[s], last_px.get(s, (0, config.BASE))[1]
                else:
                    px, c = last_px.get(s, (0, config.BASE))
                r = 1.0 if c == config.BASE else (fx_today.get(c) or 1.0)
                value += q * (px or 0) * r
            # [Datum, Wert, investiert bzw. eingezahlt, Geldfluss des Tages] – der Geldfluss (von aussen hinein positiv)
            # ist die Grundlage für Rendite (zeitgewichtet, XIRR) und den Indexvergleich im Browser
            if has_flows:   # Wert inkl. Konto, Linie "Investiert" = eingezahltes Geld (netto)
                history.append([ds, round(value + (0.0 if -1.0 < cash_h < 0 else cash_h), 2), round(net_h, 2),
                                round(flow, 2)])
            else:
                history.append([ds, round(value, 2), round(sum(cost.values()), 2), round(flow, 2)])
            d += timedelta(days=1)
        if history and holdings:  # letzter Punkt = aktuelle Bewertung
            history[-1][1] = round(total_value, 2)

    pot_info = None
    if kind == "savings":
        with db_tx() as con:
            pot_info = pots_mod.pot_state(con, pid, {s: round(a["balance"], 2) for s, a in accounts.items()},
                                          {h["symbol"]: h["name"] for h in holdings})
    pos_value = total_value - (flows["cash"] if flows else 0.0)
    bench_t = benchmark_ticker()
    stale = [m["ticker"] for m in meta.values() if m.get("error") and m["ticker"] != bench_t]
    last_ok = max([m["fetched_at"] for m in meta.values() if m.get("fetched_at") and not m.get("error")] or [0])
    # Performance je Kauf seit dem Kaufdatum (in % und als Betrag): heutiger Wert der gekauften Menge gegen den
    # bezahlten Betrag inkl. Gebühren, beides in Basiswährung (wie «Gewinn» bei den Positionen). Ohne aktuellen Kurs
    # (nur «letzter Kauf» bekannt) wäre die Zahl bedeutungslos und bleibt leer.
    unit_now = {h["symbol"]: h["unit_base"] for h in holdings
                if h.get("unit_base") and h.get("price_source") not in ("letzter Kauf", "Konto")}
    tx_perf = {}
    for t in txs:
        u = unit_now.get(t["asset"])
        if t["type"] == "buy" and u and t["quantity"] > 0 and t["total_base"] > 0:
            now = t["quantity"] * u
            tx_perf[t["id"]] = dict(pct=(now / t["total_base"] - 1) * 100, gain=now - t["total_base"])

    return dict(
        accounts3a=accounts_3a(txs, holdings, has_flows) if kind == "3a" else None,
        base=config.BASE,
        title=get_setting("title", "Portfolio"),
        kind=kind, flow_txs=flow_txs,
        kpis=dict(value=total_value, cost=total_cost, gain=pos_value - total_cost,
                  gain_pct=((pos_value - total_cost) / total_cost * 100) if total_cost else None,
                  cash=flows["cash"] if flows else None,
                  flows=flows,
                  gain_total=(total_value - flows["net"]) if flows else None,
                  gain_total_pct=((total_value - flows["net"]) / flows["net"] * 100) if flows and flows["net"] > 0 else None,
                  realized=sum(h["realized"] for h in holdings),
                  dividends=sum(h["dividends"] for h in holdings), taxes=sum(h["taxes"] for h in holdings),
                  count=len(txs),
                  target_cost=sum(h["target_cost"] or 0.0 for h in holdings if not h.get("is_cash")),
                  target_count=sum(1 for h in holdings if h.get("target_qty") and not h.get("is_cash")),
                  day_change=day_delta if day_known else None,
                  day_change_pct=(day_delta / (total_value - day_delta) * 100)
                  if day_known and total_value - day_delta > 0 else None,
                  interest=sum(h["interest"] for h in holdings),
                  account_fees=sum(h["acct_fees"] for h in holdings),
                  trade_fees=sum(t["fee_base"] for t in txs if t["type"] in ("buy", "sell")),
                  fees=sum(t["fee_base"] for t in txs if t["type"] in ("buy", "sell"))
                  + sum(h["acct_fees"] for h in holdings)),
        holdings=holdings, history=history, tx_perf=tx_perf, income=monthly_income(txs, kind),
        sources=sorted({t["source"] for t in txs}),
        price_errors=stale, fx_missing=fx_missing, invalid_tx=len(invalid_tx),
        basis_missing=sorted(h["symbol"] for h in holdings if h.get("basis_missing")),
        last_refresh=last_ok or None,
        pots=pot_info,
    )


# --- Vergleichsindex (z.B. ein Welt-ETF): Tageskurse in Basiswährung für den Vergleich im Verlauf
def benchmark_ticker():
    t = (get_setting("benchmark", "") or "").strip()
    return t if BENCH_RX.match(t) else ""


def benchmark_state(con, ticker):
    """Stand der Kurse des Vergleichsindex für die Einstellungen: "" (keiner), "ok", "error" oder "loading"."""
    if not ticker:
        return ""
    if con.execute("SELECT 1 FROM prices WHERE ticker=? LIMIT 1", (ticker,)).fetchone():
        return "ok"
    m = con.execute("SELECT error FROM price_meta WHERE ticker=?", (ticker,)).fetchone()
    return "error" if m and m[0] else "loading"


def benchmark_series(start):
    """Vergleichsindex ab «start» (ISO-Datum) Tag für Tag in Basiswährung: dict(ticker, currency, error, start,
    values=[…]) – ein Wert pro Kalendertag bis heute (Lücken mit dem letzten Kurs). None ohne gewählten Index."""
    t = benchmark_ticker()
    if not t:
        return None
    with db_tx() as con:
        m = con.execute("SELECT currency, error FROM price_meta WHERE ticker=?", (t,)).fetchone()
        rows = [(r[0], r[1]) for r in con.execute("SELECT date, close FROM prices WHERE ticker=? ORDER BY date", (t,))]
        ccy = m[0] if m else None
        fx = None
        if ccy and ccy != config.BASE:
            fx = Series([(r[0], r[1]) for r in con.execute("SELECT date, close FROM prices WHERE ticker=? ORDER BY date",
                                                             (f"{ccy}{config.BASE}=X",))])
    out = dict(ticker=t, currency=ccy, error=(m[1] if m else None), start=start, values=[])
    rows = [(d, c) for d, c in rows if isinstance(c, (int, float)) and math.isfinite(c) and c > 0]
    if not rows or not start or (fx is not None and not fx.v):
        return out
    px = Series(rows)
    d, today = date.fromisoformat(start), date.today()
    vals = []
    while d <= today:
        ds = d.isoformat()
        p = px.at(ds) if ds >= rows[0][0] else None
        r = 1.0 if fx is None else fx.lookup(ds)
        vals.append(round(p * r, 6) if p and r else None)
        d += timedelta(days=1)
    out["values"] = vals
    return out
