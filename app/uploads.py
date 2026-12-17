"""PDF-/ZIP-/CSV-Upload (z.B. VIAC-Belege): Text via pdftotext (Paket poppler-utils)."""
import base64
import hashlib
import io
import os
import subprocess
import zipfile

import importers


# --------------------------------------------------------------------------
# PDF-/ZIP-Import (z.B. VIAC-Belege): Text via pdftotext (Paket poppler-utils)
# --------------------------------------------------------------------------
MAX_DOCS = 3000
MAX_TOTAL = 500 * 1024 * 1024     # entpackt insgesamt (Schutz vor ZIP-Bomben)


def pdf_text(data):
    try:
        r = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", "-", "-"], input=data,
                           capture_output=True, timeout=30)
    except FileNotFoundError:
        raise ValueError("PDF-Import nicht verfügbar: pdftotext fehlt (install.sh erneut ausführen)")
    except subprocess.TimeoutExpired:
        return ""
    return r.stdout.decode("utf-8", "replace")


def parse_uploaded_files(files, account=None):
    """files: [{name, data(base64)}] mit PDFs, ZIPs (mit PDFs/CSVs) oder CSVs."""
    pdfs, csvs, seen = [], [], set()
    total = [0]

    origin = {}                     # Datei -> ZIP, aus dem sie stammt (ein Report = ein Konto)

    names = set()

    def unique(name):
        """Gleich benannte Dateien (z.B. «transactions.csv» in zwei ZIPs zweier Konten) eindeutig machen – der Name
        ist der Schlüssel des Reports, sonst landeten beide Konten im selben."""
        stem, ext = os.path.splitext(name)
        k, out = 2, name
        while out.lower() in names:
            out, k = f"{stem} ({k}){ext}", k + 1
        names.add(out.lower())
        return out

    def add(name, raw, zip_name=None):
        digest = hashlib.sha1(raw).hexdigest()
        if digest in seen:          # gleiche Datei doppelt ausgewählt
            return False
        seen.add(digest)
        name = unique(name)
        if zip_name:
            origin[name] = zip_name
        low = name.lower()
        if raw[:5] == b"%PDF-" or low.endswith(".pdf"):
            pdfs.append((name, raw))
        elif low.endswith((".csv", ".txt")):
            csvs.append((name, raw))
        return True

    for f in files:
        name = os.path.basename(str(f.get("name") or "datei"))
        try:
            raw = base64.b64decode(f.get("data") or "", validate=False)
        except ValueError:
            raise ValueError(f"{name}: Datei unlesbar")
        if raw[:4] == b"PK\x03\x04" or name.lower().endswith(".zip"):
            try:
                with zipfile.ZipFile(io.BytesIO(raw)) as z:
                    for info in z.infolist():
                        if info.is_dir() or info.file_size > 20_000_000 or "__MACOSX" in info.filename:
                            continue
                        if info.filename.lower().endswith((".pdf", ".csv", ".txt")):
                            # entpackte Grösse (zipfile liest nie mehr als file_size); Duplikate zählen nicht mit
                            if add(os.path.basename(info.filename), z.read(info), name):
                                total[0] += info.file_size
                                if total[0] > MAX_TOTAL:
                                    raise ValueError("Die Dateien sind entpackt zu gross (max. 500 MB).")
            except zipfile.BadZipFile:
                raise ValueError(f"{name}: ZIP-Datei beschädigt")
        else:
            add(name, raw)
        if len(pdfs) + len(csvs) > MAX_DOCS:
            raise ValueError(f"Zu viele Dateien (max. {MAX_DOCS})")
    if not pdfs and not csvs:
        raise ValueError("Keine PDF- oder CSV-Dateien gefunden")

    txs, skipped, providers, banks = [], [], [], set()
    if pdfs:
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max_workers=max(2, min(8, os.cpu_count() or 2))) as ex:
            texts = list(ex.map(lambda p: pdf_text(p[1]), pdfs))
        docs = [(n, txt) for (n, _), txt in zip(pdfs, texts)]
        empty = [n for n, t in docs if not t.strip()]
        skipped += [f"{n}: kein Text im PDF (gescannt?)" for n in empty]
        t2, s2, prov = importers.parse_documents([d for d in docs if d[0] not in empty])
        for t in t2:        # Belege eines ZIP bzw. alle einzeln gewählten PDFs zusammen = ein Konto
            t["acct_group"] = origin.get(t.pop("doc", ""), "PDF-Belege")
        txs += t2; skipped += s2; providers.append(prov)
    for n, raw in csvs:
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:       # z.B. Excel-Export unter Windows
            text = raw.decode("cp1252", "replace")
        r = importers.parse(text, account=account)
        if r["needs_mapping"]:
            skipped.append(f"{n}: Format nicht erkannt – CSV einzeln importieren und Spalten zuordnen")
            continue
        for t in r["transactions"]:     # jede CSV-Datei ist ein Report = ein Konto
            t["acct_group"] = n
        txs += r["transactions"]; skipped += r["skipped"]; providers.append(r["provider"])
        if r.get("bank"):
            banks.add(r["bank"])
    txs.sort(key=lambda t: t["date"])
    prov = providers[0] if len(set(providers)) == 1 else "mixed"
    return dict(provider=prov, needs_mapping=False, transactions=txs, skipped=skipped, headers=[], sample=[],
                files=len(pdfs) + len(csvs), bank=banks.pop() if len(banks) == 1 else None)
