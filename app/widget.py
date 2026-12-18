"""Kennzahlen für Home-Screen-Widgets (z.B. Scriptable auf dem iPhone): Gesamtwert, investiertes Geld, Gewinn,
Tagesänderung, Verlauf und die Werte je Portfolio – kompakt und ohne einzelne Buchungen oder Positionen."""
import json
import math
import time
from datetime import date, timedelta

import config
import networth
import pots as pots_mod
from portfolio import benchmark_series, compute_summary
from store import db_tx, get_setting, json_setting, list_portfolios, set_setting

HISTORY_DAYS = 365          # Verlauf: letzte 12 Monate …
HISTORY_STEP = 7            # … ein Punkt pro Woche (plus heute)


def _num(v):
    return round(v, 2) if isinstance(v, (int, float)) and math.isfinite(v) else None


def _pct(part, whole):
    return _num(part / whole * 100) if whole and whole > 0 and part is not None else None


def _figures(s):
    """Wert, investiertes Geld und Gewinn eines Portfolios wie in der Übersicht des Dashboards: mit Ein- und
    Auszahlungen (3a, Sparkonto) zählt das netto eingezahlte Geld, sonst der Einkaufsbetrag der Positionen."""
    k = s["kpis"]
    value = k["value"] or 0.0
    flows = k.get("flows")
    if flows:
        cost = flows["net"]
        gain = value - cost
    else:
        cost = k["cost"] or 0.0
        gain = k["gain"] or 0.0
    return value, cost, gain, k.get("day_change")


HIDDEN_KEY = "overview_hidden"


def hidden_portfolios():
    """In der Gesamtübersicht (und im Widget) ausgeblendete Portfolios – gespeichert als Liste von IDs."""
    return {i for i in json_setting(HIDDEN_KEY, []) if isinstance(i, int) and not isinstance(i, bool)}


def set_hidden_portfolios(ids):
    known = {p["id"] for p in list_portfolios()}
    clean = sorted({i for i in ids if isinstance(i, int) and not isinstance(i, bool) and i in known})
    set_setting(HIDDEN_KEY, json.dumps(clean) if clean else None)
    return clean


POTS_KEY = "overview_hidden_pots"


def hidden_pots():
    """Töpfe von Sparkonten, deren Geld nicht zur Gesamtzahl zählt (z.B. Geld, das jemand anderem gehört)."""
    return {i for i in json_setting(POTS_KEY, []) if isinstance(i, int) and not isinstance(i, bool)}


def set_hidden_pots(ids):
    with db_tx() as con:
        known = {r[0] for r in con.execute("SELECT id FROM pots")}
    clean = sorted({i for i in ids if isinstance(i, int) and not isinstance(i, bool) and i in known})
    set_setting(POTS_KEY, json.dumps(clean) if clean else None)
    return clean


def _pot_steps(s, pid):
    """Töpfe eines Sparkonto-Portfolios mit aktuellem Betrag und Verlauf [[datum, betrag], …] (nach jeder
    Verschiebung). Andere Portfolios haben keine Töpfe."""
    info = s.get("pots") if s.get("kind") == "savings" else None
    if not info or not info.get("pots"):
        return []
    with db_tx() as con:
        moves = pots_mod._moves(con, pid)
    steps, cur = {}, {}
    for m in moves:
        for pot, sign in ((m["to_pot"], 1), (m["from_pot"], -1)):
            if pot is not None:
                cur[pot] = cur.get(pot, 0.0) + sign * m["amount"]
                st = steps.setdefault(pot, [])
                if st and st[-1][0] == m["date"]:
                    st[-1][1] = cur[pot]
                else:
                    st.append([m["date"], cur[pot]])
    return [dict(id=p["id"], name=p["name"], amount=_num(p["amount"]), steps=steps.get(p["id"], []))
            for p in info["pots"]]


def _step_daily(steps, first, today):
    """Betrag eines Topfs Tag für Tag ab «first» (vor der ersten Verschiebung 0)."""
    out, i, cur = [], 0, 0.0
    d = first
    while d <= today:
        ds = d.isoformat()
        while i < len(steps) and steps[i][0] <= ds:
            cur = steps[i][1]
            i += 1
        out.append(_num(cur) if abs(cur) >= 0.005 else 0.0)
        d += timedelta(days=1)
    return out


def _daily(rows, first, today):
    """Verlauf eines Portfolios Tag für Tag ab «first»: vor dem ersten Eintrag 0, Lücken mit dem letzten Stand.
    Geldflüsse (4. Spalte) zählen nur an ihrem Tag."""
    vals, costs, flows = [], [], []
    by_day = {r[0]: r for r in rows}
    last = None
    d = first
    while d <= today:
        row = by_day.get(d.isoformat())
        last = row or last
        vals.append(_num(last[1] or 0.0) if last else 0.0)
        costs.append(_num(last[2] or 0.0) if last else 0.0)
        flows.append(_num(row[3] or 0.0) if row and len(row) > 3 else 0.0)
        d += timedelta(days=1)
    return vals, costs, flows


def overview():
    """Gesamtübersicht für das Dashboard: Kennzahlen und täglicher Verlauf je Portfolio (auch der ausgeblendeten),
    damit der Browser die Summe beim Ein- und Ausblenden sofort neu rechnen kann."""
    hidden, hidden_p = hidden_portfolios(), hidden_pots()
    items, last_refresh = [], 0
    for p in list_portfolios():
        if not p["count"]:
            continue
        s = compute_summary(p["id"])
        k = s["kpis"]
        value, cost, gain, day = _figures(s)
        last_refresh = max(last_refresh, s.get("last_refresh") or 0)
        items.append(dict(id=p["id"], name=p["name"], kind=p["kind"], hidden=p["id"] in hidden,
                          value=_num(value), cost=_num(cost), gain=_num(gain), day=_num(day),
                          fees=_num(k.get("fees")), account_fees=_num(k.get("account_fees")),
                          dividends=_num(k.get("dividends")), interest=_num(k.get("interest")),
                          taxes=_num(k.get("taxes")), realized=_num(k.get("realized")), count=k.get("count") or 0,
                          pots=[dict(t, hidden=t["id"] in hidden_p) for t in _pot_steps(s, p["id"])],
                          income=s.get("income") or [], rows=s.get("history") or []))
    starts = [date.fromisoformat(i["rows"][0][0]) for i in items if i["rows"]]
    first, today = (min(starts) if starts else date.today()), date.today()
    for i in items:
        i["hist_value"], i["hist_cost"], i["hist_flow"] = _daily(i.pop("rows"), first, today)
        for t in i["pots"]:
            t["hist"] = _step_daily(t.pop("steps"), first, today)
    with db_tx() as con:
        nw = networth.state(con)
    return dict(base=config.BASE, title=get_setting("title", "Portfolio"), prices_at=int(last_refresh) or None,
                start=first.isoformat(), portfolios=items, networth=nw,
                benchmark=benchmark_series(first.isoformat()) if items else None)


def widget_summary():
    """Zusammenfassung über die Portfolios des angemeldeten Benutzers, ohne die in der Gesamtübersicht
    ausgeblendeten."""
    pfs, hist, last_refresh = [], {}, 0
    tot_value = tot_cost = tot_gain = tot_day = 0.0
    day_known = False
    hidden, hidden_p = hidden_portfolios(), hidden_pots()
    for p in list_portfolios():
        if not p["count"] or p["id"] in hidden:
            continue
        s = compute_summary(p["id"])
        value, cost, gain, day = _figures(s)
        # Ausgeblendete Töpfe: ihr Geld zählt weder zum Wert noch zum eingezahlten Geld, der Gewinn bleibt
        off = [t for t in _pot_steps(s, p["id"]) if t["id"] in hidden_p]
        cut = sum(t["amount"] or 0.0 for t in off)
        value, cost = value - cut, cost - cut
        tot_value, tot_cost, tot_gain = tot_value + value, tot_cost + cost, tot_gain + gain
        if day is not None:
            tot_day, day_known = tot_day + day, True
        last_refresh = max(last_refresh, s.get("last_refresh") or 0)
        pfs.append(dict(id=p["id"], name=p["name"], kind=p["kind"], value=_num(value), cost=_num(cost),
                        gain=_num(gain), gain_pct=_pct(gain, cost), day=_num(day),
                        day_pct=_pct(day, value - day) if day is not None else None))
        # Verlauf: Werte pro Tag summieren; vor dem ersten Eintrag eines Portfolios zählt es mit 0,
        # Lücken (sollte es keine geben) mit dem letzten bekannten Stand
        rows = s.get("history") or []
        if rows:
            first = date.fromisoformat(rows[0][0])
            by_day = {r[0]: r for r in rows}
            last = rows[0]
            d, today = first, date.today()
            pot_days = [_step_daily(t["steps"], first, today) for t in off]
            k = 0
            while d <= today:
                ds = d.isoformat()
                last = by_day.get(ds, last)
                acc = hist.setdefault(ds, [0.0, 0.0])
                c = sum(x[k] for x in pot_days)
                acc[0] += (last[1] or 0.0) - c
                acc[1] += (last[2] or 0.0) - c
                d += timedelta(days=1)
                k += 1
    pfs.sort(key=lambda x: -(x["value"] or 0))
    days = sorted(hist)
    start = (date.today() - timedelta(days=HISTORY_DAYS)).isoformat()
    days = [d for d in days if d >= start]
    picked = days[::-1][::HISTORY_STEP][::-1]       # von heute rückwärts jede Woche, damit heute dabei ist
    history = [[d, _num(hist[d][0]), _num(hist[d][1])] for d in picked]
    return dict(
        app="finance-dashboard", version=config.APP_VERSION, base=config.BASE,
        generated=int(time.time()), prices_at=int(last_refresh) or None,
        total=dict(value=_num(tot_value), cost=_num(tot_cost), gain=_num(tot_gain), gain_pct=_pct(tot_gain, tot_cost),
                   day=_num(tot_day) if day_known else None,
                   day_pct=_pct(tot_day, tot_value - tot_day) if day_known else None),
        portfolios=pfs, history=history,
    )
