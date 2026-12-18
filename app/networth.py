"""Nettovermögen: Vermögenswerte und Schulden ausserhalb der Portfolios (Pensionskasse, Immobilie, Hypothek …).

Jeder Posten hat eine Kategorie und eine Reihe von Ständen (Datum, Betrag in Basiswährung). Der neueste Stand zählt;
die Reihe zeigt, wie sich der Posten entwickelt hat. Schulden werden als positive Beträge erfasst und abgezogen."""
import math

from validate import is_iso_date

ASSET_CATS = ("pension", "property", "cash", "vehicle", "other")
DEBT_CATS = ("mortgage", "loan", "debt")
CATEGORIES = ASSET_CATS + DEBT_CATS
MAX_VALUE = 1e12


def is_debt(cat):
    return cat in DEBT_CATS


def _amount(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not 0 <= v <= MAX_VALUE:
        raise ValueError("Ungültiger Betrag")
    return round(float(v), 2)


def _date(v):
    if not is_iso_date(v):
        raise ValueError("Ungültiges Datum")
    return v


def _name(v):
    name = str(v or "").strip()[:60]
    if not name:
        raise ValueError("Name fehlt")
    return name


def _cat(v):
    if v not in CATEGORIES:
        raise ValueError("Ungültige Kategorie")
    return v


def _item(con, iid):
    try:
        iid = int(iid)
    except (TypeError, ValueError):
        raise ValueError("Posten nicht gefunden") from None
    if not con.execute("SELECT 1 FROM networth_items WHERE id=?", (iid,)).fetchone():
        raise ValueError("Posten nicht gefunden")
    return iid


def state(con):
    """Alle Posten mit Ständen (älteste zuerst), aktuellem Betrag und Summen."""
    items = []
    for r in con.execute("SELECT id, name, category, sort FROM networth_items ORDER BY sort, id"):
        vals = [dict(id=v[0], date=v[1], value=v[2]) for v in con.execute(
            "SELECT id, date, value FROM networth_values WHERE item_id=? ORDER BY date, id", (r[0],))]
        last = vals[-1] if vals else None
        prev = vals[-2] if len(vals) > 1 else None
        items.append(dict(id=r[0], name=r[1], category=r[2], debt=is_debt(r[2]), values=vals,
                          value=last["value"] if last else 0.0, date=last["date"] if last else None,
                          prev=prev["value"] if prev else None, prev_date=prev["date"] if prev else None))
    assets = sum(i["value"] for i in items if not i["debt"])
    debts = sum(i["value"] for i in items if i["debt"])
    return dict(items=items, assets=round(assets, 2), debts=round(debts, 2), categories=list(CATEGORIES))


def create(con, b):
    name, cat = _name(b.get("name")), _cat(b.get("category"))
    value, day = _amount(b.get("value")), _date(b.get("date"))
    sort = con.execute("SELECT COALESCE(MAX(sort),0)+1 FROM networth_items").fetchone()[0]
    iid = con.execute("INSERT INTO networth_items(name, category, sort) VALUES (?,?,?)", (name, cat, sort)).lastrowid
    con.execute("INSERT INTO networth_values(item_id, date, value) VALUES (?,?,?)", (iid, day, value))
    return iid


def update(con, b):
    iid = _item(con, b.get("id"))
    con.execute("UPDATE networth_items SET name=?, category=? WHERE id=?", (_name(b.get("name")), _cat(b.get("category")), iid))


def delete(con, b):
    iid = _item(con, b.get("id"))
    con.execute("DELETE FROM networth_values WHERE item_id=?", (iid,))
    con.execute("DELETE FROM networth_items WHERE id=?", (iid,))


def add_value(con, b):
    """Neuer Stand eines Postens. Ein Stand am selben Tag ersetzt den bisherigen."""
    iid = _item(con, b.get("id"))
    value, day = _amount(b.get("value")), _date(b.get("date"))
    con.execute("DELETE FROM networth_values WHERE item_id=? AND date=?", (iid, day))
    con.execute("INSERT INTO networth_values(item_id, date, value) VALUES (?,?,?)", (iid, day, value))


def delete_value(con, b):
    try:
        vid = int(b.get("value_id"))
    except (TypeError, ValueError):
        raise ValueError("Stand nicht gefunden") from None
    row = con.execute("SELECT item_id FROM networth_values WHERE id=?", (vid,)).fetchone()
    if not row:
        raise ValueError("Stand nicht gefunden")
    if con.execute("SELECT COUNT(*) FROM networth_values WHERE item_id=?", (row[0],)).fetchone()[0] <= 1:
        raise ValueError("Der letzte Stand kann nicht gelöscht werden – lösche stattdessen den Posten.")
    con.execute("DELETE FROM networth_values WHERE id=?", (vid,))
