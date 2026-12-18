"""Automatische Sicherungen: legt regelmässig eine Sicherung (wie «Sicherung herunterladen») im Datenordner ab.

Jeder Benutzer hat einen eigenen Ordner: der Administrator <Datenordner>/backups, weitere Benutzer
<Datenordner>/users/u<id>-backups (wird mit dem Benutzer bzw. beim lokalen «Neu beginnen» gelöscht).
Die Dateien sind gzip-komprimiertes JSON und lassen sich im Dashboard herunterladen oder direkt wiederherstellen."""
import gzip
import json
import os
import re
import time
from datetime import date, datetime

import config
from store import current_uid, db_tx, get_setting, make_backup, set_setting

MODES = ("off", "daily", "weekly")
DEFAULT_MODE, DEFAULT_KEEP = "daily", 14
MAX_KEEP = 365
PREFIX = "finanz-dashboard-sicherung_"
NAME_RX = re.compile(r"^finanz-dashboard-sicherung_(\d{4}-\d{2}-\d{2})_(\d{6})_(auto|manuell|vor-wiederherstellung)\.json\.gz$")
REASONS = ("auto", "manuell", "vor-wiederherstellung")


def backup_dir(uid=None):
    uid = current_uid() if uid is None else int(uid)
    return config.DATA_DIR / "backups" if uid == 0 else config.USERS_DIR / f"u{uid}-backups"


def get_config():
    mode = get_setting("backup_auto", DEFAULT_MODE)
    try:
        keep = int(get_setting("backup_keep", str(DEFAULT_KEEP)))
    except ValueError:
        keep = DEFAULT_KEEP
    return {"mode": mode if mode in MODES else DEFAULT_MODE, "keep": min(MAX_KEEP, max(1, keep))}


def set_config(mode, keep):
    if mode not in MODES:
        raise ValueError("Ungültiger Rhythmus für Sicherungen")
    if isinstance(keep, bool) or not isinstance(keep, (int, float)) or not 1 <= keep <= MAX_KEEP:
        raise ValueError("Anzahl Sicherungen: 1 bis 365")
    set_setting("backup_auto", mode)
    set_setting("backup_keep", str(int(keep)))
    prune()
    return get_config()


def list_backups():
    d = backup_dir()
    out = []
    if d.is_dir():
        for f in d.iterdir():
            m = NAME_RX.match(f.name)
            if not m or not f.is_file():
                continue
            st = f.stat()
            out.append({"name": f.name, "date": m.group(1), "reason": m.group(3), "size": st.st_size,
                        "created": int(st.st_mtime)})
    out.sort(key=lambda b: b["name"][len(PREFIX):len(PREFIX) + 17], reverse=True)
    return out


def _has_data():
    with db_tx() as con:
        return bool(con.execute("SELECT 1 FROM transactions LIMIT 1").fetchone()
                    or con.execute("SELECT 1 FROM networth_items LIMIT 1").fetchone())


def write_backup(reason="manuell"):
    """Schreibt eine Sicherung des aktuellen Benutzers und gibt den Dateinamen zurück."""
    if reason not in REASONS:
        raise ValueError("Ungültiger Anlass")
    d = backup_dir()
    d.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(d, 0o700)
    except OSError:
        pass
    now = datetime.now()
    name = f"{PREFIX}{now:%Y-%m-%d}_{now:%H%M%S}_{reason}.json.gz"
    path = d / name
    if path.exists():                       # zwei Sicherungen in derselben Sekunde
        time.sleep(1)
        return write_backup(reason)
    tmp = d / (name + ".tmp")
    data = json.dumps(make_backup(), ensure_ascii=False, separators=(",", ":")).encode()
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as gz:
        gz.write(data)
    os.replace(tmp, path)
    prune()
    return name


def prune():
    """Behält die neuesten automatischen Sicherungen (Anzahl laut Einstellung). Manuelle Sicherungen und die vor einer
    Wiederherstellung zählen nicht mit; von ihnen bleiben jeweils die neuesten 10."""
    keep = get_config()["keep"]
    by_reason = {}
    for b in list_backups():                     # neueste zuerst
        by_reason.setdefault(b["reason"], []).append(b)
    for reason, items in by_reason.items():
        limit = keep if reason == "auto" else 10
        for b in items[limit:]:
            try:
                (backup_dir() / b["name"]).unlink()
            except OSError:
                pass


def due(today=None):
    cfg = get_config()
    if cfg["mode"] == "off":
        return False
    today = today or date.today()
    autos = [b for b in list_backups() if b["reason"] == "auto"]
    if not autos:
        return True
    last = date.fromisoformat(autos[0]["date"])
    return (today - last).days >= (1 if cfg["mode"] == "daily" else 7)


def auto_backup():
    """Vom Hintergrund-Thread aufgerufen: legt eine Sicherung an, wenn eine fällig ist und es Daten gibt."""
    if due() and _has_data():
        return write_backup("auto")
    return None


def _path(name):
    if not isinstance(name, str) or not NAME_RX.match(name):
        raise ValueError("Sicherung nicht gefunden")
    p = backup_dir() / name
    if not p.is_file():
        raise ValueError("Sicherung nicht gefunden")
    return p


def read_backup(name):
    with gzip.open(_path(name), "rb") as f:
        return json.loads(f.read().decode("utf-8"))


def delete_backup(name):
    _path(name).unlink()
