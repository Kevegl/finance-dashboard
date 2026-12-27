"""Kursliste der ESTV (ICTax, XML Schema 2.x, meist als ZIP) lesen – streamend, nur die eigenen Titel.

Die vollständige Liste ist rund 400 MB gross; gemerkt werden nur die Einträge zu den gesuchten ISIN bzw.
Kryptowährungen und die Devisenkurse per Jahresende."""
import io
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

MAX_XML = 2 * 1024 * 1024 * 1024          # Schutz vor ZIP-Bomben
TAX_FREE_SIGNS = {"(KG)", "(G)", "KEP", "(KR)"}      # Kapitalgewinn bzw. -rückzahlung: kein steuerbarer Ertrag
ERR_FILE = "Das ist keine Kursliste der ESTV (erwartet wird die ZIP- bzw. XML-Datei von ictax.admin.ch)."
ERR_DELTA = ("Das ist nur eine Änderungsliste (Delta). Bitte die vollständige Kursliste (Initial) "
             "von ictax.admin.ch herunterladen.")


def _xml_stream(data):
    if data[:2] != b"PK":
        return io.BytesIO(data), None
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
        info = next((i for i in z.infolist() if i.filename.lower().endswith(".xml")), None)
    except zipfile.BadZipFile:
        raise ValueError(ERR_FILE)
    if info is None:
        raise ValueError(ERR_FILE)
    if info.file_size > MAX_XML:
        raise ValueError("Datei zu gross")
    return z.open(info), z


def _num(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if 0 <= x < 1e12 else None


def _payment(p):
    sign = p.get("sign") or ""
    if p.get("deleted") or p.get("capitalGain") == "1" or sign in TAX_FREE_SIGNS:
        return None
    day = p.get("paymentDate") or ""
    if not day:
        return None
    return {"date": day, "ex": p.get("exDate") or "", "chf": _num(p.get("paymentValueCHF")) or 0.0,
            "vst": p.get("withHoldingTax") == "1", "thes": p.get("paymentType") == "5",
            "open": sign == "(I)", "variant": p.get("variant") or ""}


def _entry(el, ns):
    ye = el.find(ns + "yearend")
    value = _num(ye.get("taxValueCHF")) if ye is not None and ye.get("undefined") != "1" else None
    pays = [x for x in (_payment(p) for p in el.findall(ns + "payment")) if x]
    # Wahldividenden: nur eine Variante zählen (und zum Prüfen kennzeichnen)
    choice = {}
    for x in pays:
        if x["variant"]:
            choice[x["ex"] or x["date"]] = min(x["variant"], choice.get(x["ex"] or x["date"], x["variant"]))
    pays = [x for x in pays if not x["variant"] or choice[x["ex"] or x["date"]] == x["variant"]]
    return {"value": value, "percent": ye is not None and ye.get("quotationType") == "PERCENT",
            "accumulating": "ACCUMULATION" in (el.get("securityType") or ""),
            "payments": [{k: v for k, v in x.items() if k != "variant"} | {"choice": bool(x["variant"])}
                         for x in pays]}


def parse(data, isins, cryptos):
    """data: Bytes der ZIP- oder XML-Datei. Rückgabe: dict(year, created, titles={ISIN bzw. Kürzel: Eintrag}, fx={})."""
    stream, archive = _xml_stream(data)
    try:
        return _parse(stream, set(isins), set(cryptos))
    except (ET.ParseError, zipfile.BadZipFile, LookupError, EOFError):
        raise ValueError(ERR_FILE)
    finally:
        if archive:
            archive.close()


def _parse(stream, isins, cryptos):
    root, ns, depth = None, "", 0
    out = {"titles": {}, "fx": {}}
    for ev, el in ET.iterparse(stream, events=("start", "end")):
        if ev == "start":
            if root is None:
                root = el
                ns = el.tag[:el.tag.index("}") + 1] if "}" in el.tag else ""
                if el.tag != ns + "kursliste" or "ictax" not in ns or not (el.get("year") or "").isdigit():
                    raise ValueError(ERR_FILE)
                if el.get("referingToDate"):
                    raise ValueError(ERR_DELTA)
                out.update(year=int(el.get("year")), created=(el.get("creationDate") or "")[:10])
            depth += 1
            continue
        depth -= 1
        if depth != 1:
            continue
        tag = el.tag[len(ns):]
        if tag in ("fund", "share", "bond") and el.get("isin") in isins:
            out["titles"][el.get("isin")] = _entry(el, ns)
        elif tag == "currencyNote" and el.get("securityAppendix") in cryptos:
            out["titles"][el.get("securityAppendix")] = _entry(el, ns)
        elif tag == "exchangeRateYearEnd":
            v = _num(el.get("value"))
            if v and el.get("currency"):
                out["fx"][el.get("currency")] = v / (_num(el.get("denomination")) or 1)
        root.clear()                       # Speicher klein halten
    if root is None:
        raise ValueError(ERR_FILE)
    out["uploaded"] = datetime.now(timezone.utc).date().isoformat()
    return out
