"""Töpfe für Sparkonto-Portfolios: Das Guthaben der Sparkonten wird virtuell auf Töpfe (z.B. Notgroschen, Ferien)
verteilt. Eine Verschiebung bewegt einen Betrag eines Kontos von «nicht zugeteilt» bzw. einem Topf in einen anderen
Topf bzw. zurück. Das Geld bleibt auf dem Konto – Kontostand, Zinsen und Wertentwicklung ändern sich dadurch nicht.

Datenmodell: pots (Topf mit optionalem Sparziel, Zieldatum für die Sparrate und Schalter, ob die Rate erscheint) und pot_moves (account, from_pot, to_pot, amount > 0; NULL = nicht
zugeteilt). Der Betrag eines Topfs pro Konto ist die Summe der Zugänge minus der Abgänge."""
import math

from validate import fnum, is_iso_date, valid_date

EPS = 0.005          # Rundungstoleranz (halber Rappen)
MAX_POTS = 50


def _allocations(moves, skip=None):
    """{(pot_id, konto): betrag} aus den Verschiebungen (optional ohne die Verschiebung mit id=skip)."""
    alloc = {}
    for m in moves:
        if m["id"] == skip:
            continue
        if m["to_pot"] is not None:
            k = (m["to_pot"], m["account"])
            alloc[k] = alloc.get(k, 0.0) + m["amount"]
        if m["from_pot"] is not None:
            k = (m["from_pot"], m["account"])
            alloc[k] = alloc.get(k, 0.0) - m["amount"]
    return alloc


def _moves(con, pid):
    return [dict(r) for r in con.execute(
        "SELECT id, date, account, from_pot, to_pot, amount, note FROM pot_moves WHERE portfolio_id=? "
        "ORDER BY date, id", (pid,)) if isinstance(r["amount"], (int, float)) and math.isfinite(r["amount"])]


def pot_state(con, pid, balances, names=None):
    """Töpfe, Konten (Saldo, zugeteilt, frei) und Verschiebungen eines Portfolios.
    balances: {konto: saldo in Basiswährung} aus den Transaktionen."""
    names = names or {}
    pots = [dict(r) for r in con.execute(
        "SELECT id, name, target, target_date, show_rate FROM pots WHERE portfolio_id=? ORDER BY sort, id", (pid,))]
    moves = _moves(con, pid)
    alloc = _allocations(moves)
    accounts = list(balances) + sorted({m["account"] for m in moves} - set(balances))
    for p in pots:
        by = {a: round(v, 2) for (pot, a), v in alloc.items() if pot == p["id"] and abs(v) >= EPS}
        p["by_account"] = by
        p["amount"] = round(sum(by.values()), 2)
        t = p["target"]
        p["target"] = t if isinstance(t, (int, float)) and math.isfinite(t) and t > 0 else None
        p["target_date"] = p["target_date"] if is_iso_date(p["target_date"]) else None
        p["show_rate"] = p["show_rate"] != 0
        p["progress"] = min(100.0, p["amount"] / p["target"] * 100) if p["target"] else None
    acc_out = []
    for a in accounts:
        bal = balances.get(a, 0.0)
        used = sum(v for (_, acc), v in alloc.items() if acc == a)
        acc_out.append(dict(symbol=a, name=names.get(a) or a, balance=round(bal, 2), allocated=round(used, 2),
                            free=round(bal - used, 2)))
    pot_names = {p["id"]: p["name"] for p in pots}
    hist = [dict(m, from_name=pot_names.get(m["from_pot"]), to_name=pot_names.get(m["to_pot"]))
            for m in reversed(moves[-200:])]
    allocated = sum(p["amount"] for p in pots)
    total = sum(balances.values())
    return dict(pots=pots, accounts=acc_out, moves=hist, allocated=round(allocated, 2),
                free=round(total - allocated, 2),
                over=[a["symbol"] for a in acc_out if a["free"] < -EPS])


def _balances(con, pid):
    """Kontostände je Konto in Basiswährung, gerundet wie in der Übersicht (Einzahlungen, Zinsen + / Auszahlungen,
    Gebühren −; Fremdwährungen zum Kurs am Buchungstag wie in compute_summary)."""
    import config
    from portfolio import cash_effect          # spät importieren: portfolio importiert dieses Modul
    from prices import Series
    fx, bal = {}, {}
    for r in con.execute("SELECT date, type, asset, total, currency FROM transactions WHERE portfolio_id=?", (pid,)):
        if not (isinstance(r["total"], (int, float)) and math.isfinite(r["total"]) and is_iso_date(r["date"])):
            continue
        rate, ccy = 1.0, r["currency"]
        if ccy and ccy != config.BASE:
            if ccy not in fx:
                fx[ccy] = Series([(x[0], x[1]) for x in con.execute(
                    "SELECT date, close FROM prices WHERE ticker=? ORDER BY date", (f"{ccy}{config.BASE}=X",))])
            s = fx[ccy]
            rate = (s.lookup(r["date"]) if s.v else None) or 1.0
        bal[r["asset"]] = bal.get(r["asset"], 0.0) + cash_effect(r, r["total"] * rate)
    return {a: round(v, 2) for a, v in bal.items()}


def _free(balances, alloc, account):
    return balances.get(account, 0.0) - sum(v for (_, a), v in alloc.items() if a == account)


def _name(v):
    name = str(v or "").strip()[:40]
    if not name:
        raise ValueError("Name fehlt")
    return name


def _target(v):
    t = fnum(v, None)
    if t is not None and t < 0:
        raise ValueError("Ungültige Zahl")
    return t or None


def _target_date(v):
    return valid_date(str(v)) if v else None


def _pot(con, pid, pot_id):
    if pot_id in (None, "", "free"):
        return None
    try:
        pot_id = int(pot_id)
    except (TypeError, ValueError):
        raise ValueError("Topf nicht gefunden")
    if not con.execute("SELECT 1 FROM pots WHERE id=? AND portfolio_id=?", (pot_id, pid)).fetchone():
        raise ValueError("Topf nicht gefunden")
    return pot_id


def create_pot(con, pid, body):
    if con.execute("SELECT COUNT(*) FROM pots WHERE portfolio_id=?", (pid,)).fetchone()[0] >= MAX_POTS:
        raise ValueError("Zu viele Töpfe")
    sort = con.execute("SELECT COALESCE(MAX(sort),0)+1 FROM pots WHERE portfolio_id=?", (pid,)).fetchone()[0]
    cur = con.execute("INSERT INTO pots(portfolio_id, name, target, sort, target_date, show_rate) VALUES (?,?,?,?,?,?)",
                      (pid, _name(body.get("name")), _target(body.get("target")), sort,
                       _target_date(body.get("target_date")), int(body.get("show_rate") is not False)))
    return cur.lastrowid


def update_pot(con, pid, body):
    pot_id = _pot(con, pid, body.get("id"))
    if pot_id is None:
        raise ValueError("Topf nicht gefunden")
    con.execute("UPDATE pots SET name=?, target=? WHERE id=?",
                (_name(body.get("name")), _target(body.get("target")), pot_id))
    # nur ändern, wenn mitgeschickt: eine noch offene Seite der Vorversion löscht so nichts
    if "target_date" in body:
        con.execute("UPDATE pots SET target_date=? WHERE id=?", (_target_date(body["target_date"]), pot_id))
    if "show_rate" in body:
        con.execute("UPDATE pots SET show_rate=? WHERE id=?", (int(body["show_rate"] is not False), pot_id))


def order_pots(con, pid, order):
    """Neue Reihenfolge der Töpfe (Liste der Topf-IDs, z.B. nach Ziehen mit der Maus). Töpfe, die in der Liste fehlen
    (z.B. gerade in einem anderen Fenster angelegt), kommen in bisheriger Reihenfolge ans Ende."""
    if not isinstance(order, list) or len(order) > MAX_POTS:
        raise ValueError("Ungültige Reihenfolge")
    ids = [r[0] for r in con.execute("SELECT id FROM pots WHERE portfolio_id=? ORDER BY sort, id", (pid,))]
    seen = []
    for x in order:
        if _pot(con, pid, x) is None or int(x) in seen:
            raise ValueError("Ungültige Reihenfolge")
        seen.append(int(x))
    for i, pot_id in enumerate(seen + [x for x in ids if x not in seen], 1):
        con.execute("UPDATE pots SET sort=? WHERE id=?", (i, pot_id))


def delete_pot(con, pid, pot_id):
    """Löscht einen Topf; sein Geld wird wieder «nicht zugeteilt». Was aus dem Topf in andere Töpfe verschoben wurde,
    bleibt dort (diese Verschiebungen gelten danach als aus «nicht zugeteilt»)."""
    pot_id = _pot(con, pid, pot_id)
    if pot_id is None:
        raise ValueError("Topf nicht gefunden")
    con.execute("DELETE FROM pot_moves WHERE portfolio_id=? AND to_pot=? AND from_pot IS NULL", (pid, pot_id))
    con.execute("UPDATE pot_moves SET to_pot=NULL WHERE portfolio_id=? AND to_pot=?", (pid, pot_id))
    con.execute("UPDATE pot_moves SET from_pot=NULL WHERE portfolio_id=? AND from_pot=?", (pid, pot_id))
    con.execute("DELETE FROM pot_moves WHERE portfolio_id=? AND from_pot IS NULL AND to_pot IS NULL", (pid,))
    con.execute("DELETE FROM pots WHERE id=?", (pot_id,))


def add_move(con, pid, body):
    """Verschiebt einen Betrag eines Kontos zwischen «nicht zugeteilt» und Töpfen bzw. zwischen zwei Töpfen."""
    src, dst = _pot(con, pid, body.get("from")), _pot(con, pid, body.get("to"))
    if src == dst:
        raise ValueError("Quelle und Ziel sind gleich")
    amount = fnum(body.get("amount"), None)
    if amount is None or amount <= 0:
        raise ValueError("Ungültiger Betrag")
    amount = round(amount, 2)
    account = str(body.get("account") or "").strip()
    balances = _balances(con, pid)
    alloc = _allocations(_moves(con, pid))
    # Aus einem Topf darf auch von einem Konto ohne Transaktionen mehr entnommen werden (z.B. nach dem Löschen
    # aller Buchungen) – sonst liesse sich ein solcher Topf nie mehr leeren.
    if account not in balances and (src is None or not any(a == account for (_, a) in alloc)):
        raise ValueError("Konto nicht gefunden")
    if src is None:
        avail = _free(balances, alloc, account)
    else:
        avail = alloc.get((src, account), 0.0)
    if amount > avail + EPS:
        raise ValueError("Nicht genug Guthaben in der Quelle")
    d = valid_date(str(body.get("date") or "")) if body.get("date") else _today()
    con.execute("INSERT INTO pot_moves(portfolio_id, date, account, from_pot, to_pot, amount, note) "
                "VALUES (?,?,?,?,?,?,?)", (pid, d, account, src, dst, amount, str(body.get("note") or "")[:120]))


def delete_move(con, pid, move_id):
    """Macht eine Verschiebung rückgängig – nur wenn danach kein Topf ins Minus fällt und auf dem Konto nicht mehr
    in Töpfen liegt als vorher bzw. als das Guthaben."""
    try:
        move_id = int(move_id)
    except (TypeError, ValueError):
        raise ValueError("Verschiebung nicht gefunden")
    moves = _moves(con, pid)
    if not any(m["id"] == move_id for m in moves):
        raise ValueError("Verschiebung nicht gefunden")
    after = _allocations(moves, skip=move_id)
    if any(v < -EPS for v in after.values()):
        raise ValueError("Rückgängig nicht möglich: Das Geld wurde bereits weiter verschoben.")
    acc = next(m["account"] for m in moves if m["id"] == move_id)
    balances = _balances(con, pid)
    free_after = _free(balances, after, acc)
    if free_after < -EPS and free_after < _free(balances, _allocations(moves), acc) - EPS:
        raise ValueError("Rückgängig nicht möglich: Auf dem Konto liegt nicht mehr genug Guthaben.")
    con.execute("DELETE FROM pot_moves WHERE id=? AND portfolio_id=?", (move_id, pid))


def rename_account(con, pid, old, new):
    """Überträgt die Topf-Zuteilungen eines Kontos auf einen neuen Namen, sobald unter dem alten Namen keine
    Transaktion mehr liegt (Konto umbenannt). Sonst bleiben sie beim alten Konto."""
    if old == new or con.execute("SELECT 1 FROM transactions WHERE portfolio_id=? AND asset=? LIMIT 1",
                                 (pid, old)).fetchone():
        return
    con.execute("UPDATE pot_moves SET account=? WHERE portfolio_id=? AND account=?", (new, pid, old))


def savings_pid(con, body):
    """Portfolio-ID aus dem Body; muss ein bestehendes Sparkonto-Portfolio sein (kein stiller Rückfall)."""
    try:
        pid = int(body.get("portfolio"))
    except (TypeError, ValueError):
        raise ValueError("Kein Sparkonto-Portfolio")
    row = con.execute("SELECT COALESCE(kind,'standard') FROM portfolios WHERE id=?", (pid,)).fetchone()
    if not row or row[0] != "savings":
        raise ValueError("Kein Sparkonto-Portfolio")
    return pid


def _today():
    from datetime import date
    return date.today().isoformat()
