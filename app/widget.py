"""Kennzahlen für Home-Screen-Widgets (z.B. Scriptable auf dem iPhone): Gesamtwert, investiertes Geld, Gewinn,
Tagesänderung, Verlauf und die Werte je Portfolio – kompakt und ohne einzelne Buchungen oder Positionen."""
import json
import math
import time
from datetime import date, timedelta

import config
from portfolio import compute_summary
from store import get_setting, json_setting, list_portfolios, set_setting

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


def _daily(rows, first, today):
    """Verlauf eines Portfolios Tag für Tag ab «first»: vor dem ersten Eintrag 0, Lücken mit dem letzten Stand."""
    vals, costs = [], []
    by_day = {r[0]: r for r in rows}
    last = None
    d = first
    while d <= today:
        last = by_day.get(d.isoformat(), last)
        vals.append(_num(last[1] or 0.0) if last else 0.0)
        costs.append(_num(last[2] or 0.0) if last else 0.0)
        d += timedelta(days=1)
    return vals, costs


def overview():
    """Gesamtübersicht für das Dashboard: Kennzahlen und täglicher Verlauf je Portfolio (auch der ausgeblendeten),
    damit der Browser die Summe beim Ein- und Ausblenden sofort neu rechnen kann."""
    hidden = hidden_portfolios()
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
                          rows=s.get("history") or []))
    starts = [date.fromisoformat(i["rows"][0][0]) for i in items if i["rows"]]
    first, today = (min(starts) if starts else date.today()), date.today()
    for i in items:
        i["hist_value"], i["hist_cost"] = _daily(i.pop("rows"), first, today)
    return dict(base=config.BASE, title=get_setting("title", "Portfolio"), prices_at=int(last_refresh) or None,
                start=first.isoformat(), portfolios=items)


def widget_summary():
    """Zusammenfassung über die Portfolios des angemeldeten Benutzers, ohne die in der Gesamtübersicht
    ausgeblendeten."""
    pfs, hist, last_refresh = [], {}, 0
    tot_value = tot_cost = tot_gain = tot_day = 0.0
    day_known = False
    hidden = hidden_portfolios()
    for p in list_portfolios():
        if not p["count"] or p["id"] in hidden:
            continue
        s = compute_summary(p["id"])
        value, cost, gain, day = _figures(s)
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
            while d <= today:
                ds = d.isoformat()
                last = by_day.get(ds, last)
                acc = hist.setdefault(ds, [0.0, 0.0])
                acc[0] += last[1] or 0.0
                acc[1] += last[2] or 0.0
                d += timedelta(days=1)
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
