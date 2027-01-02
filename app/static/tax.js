"use strict";
/* Jahresabschluss für die Steuererklärung (#/steuern): Bestände und Erträge per 31.12. als Ausfüllhilfe.
   Daten und Berechnung kommen von /api/tax (app/taxreport.py); hier nur Anzeige, Auswahl, CSV und Druck. */

const tax = { data: null, year: null, who: "me", seq: 0, busy: false };
try { const w = localStorage.getItem("fd-tax-who"); if (["me", "partner", "both"].includes(w)) tax.who = w; } catch {}

const TAX_LIST_URL = "https://www.ictax.admin.ch/extern/en.html#/xml";
const TAX_WHO = () => ({ me: L("Ich", "Me"), partner: L("Partner:in", "Partner"), both: L("Beide zusammen", "Both together") });
const TAX_OWNER = () => ({ me: L("Ich", "Me"), partner: L("Partner:in", "Partner"), joint: L("Gemeinsam 50/50", "Joint 50/50") });
const TAX_REASON = () => ({ "": L("ohne Grund", "no reason"), statement: L("im Steuerauszug der Bank", "on the bank's tax statement"),
  not_mine: L("gehört nicht mir", "not my money"), other: L("anderer Grund", "other reason") });
const TAX_SOURCE = () => ({ estv: L("Kursliste ESTV", "FTA price list"), market: L("Marktkurs", "market price"),
  manual: L("manueller Kurs", "manual price"), last_trade: L("letzter Kauf/Verkauf", "last trade"),
  account: L("Kontostand", "account balance"), sold: L("verkauft", "sold"), none: L("kein Kurs", "no price") });
const TAX_FLAG = () => ({ price: L("Kein Kurs: Wert fehlt im Total", "No price: value missing from the total"),
  fx: L("Kein Devisenkurs: Wert fehlt im Total", "No exchange rate: value missing from the total"),
  fx_income: L("Kein Devisenkurs: Ertrag 1:1 in CHF gerechnet", "No exchange rate: income counted 1:1 as CHF"),
  open: L("Steuerbarer Ertrag laut ESTV noch nicht festgelegt", "Taxable income not yet set by the FTA"),
  choice: L("Wahldividende: Ertrag prüfen", "Optional dividend: check the income"),
  percent: L("In Prozent notiert: Wert prüfen", "Quoted in percent: check the value"),
  not_listed: L("Nicht in der Kursliste", "Not in the price list"),
  no_isin: L("ISIN fehlt: nicht mit der Kursliste abgeglichen", "No ISIN: not matched with the price list") });

const taxMoney = (v) => (v == null ? "–" : state.hide ? HIDDEN
  : new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v));
const taxCell = (v) => (v == null || Math.abs(v) < 0.005 ? "–" : taxMoney(v));

async function loadTax() {
  const seq = ++tax.seq;
  if (!tax.data) $("#taxView").innerHTML = `<p class="hint">${L("Wird berechnet…", "Calculating…")}</p>`;
  try {
    const q = new URLSearchParams({ who: tax.who });
    if (tax.year) q.set("year", tax.year);
    const data = await api("/api/tax?" + q);
    if (seq !== tax.seq) return;
    tax.data = data; tax.year = data.year;
    renderTaxReport();
  } catch (e) { toast(e.message, 6000); }
}

async function taxSave(body) {
  try { await api("/api/tax/config", { method: "POST", body }); } catch (e) { toast(e.message, 6000); }
  await loadTax();
}

function taxSelect(cls, value, options, attrs, label) {
  return `<select class="${cls}" ${attrs} aria-label="${esc(label)}">${Object.entries(options).map(([k, v]) =>
    `<option value="${esc(k)}"${k === value ? " selected" : ""}>${esc(v)}</option>`).join("")}</select>`;
}

function taxRow(r) {
  const flags = r.flags.map((f) => `<span class="tax-flag">${esc(TAX_FLAG()[f] || f)}</span>`).join("");
  const pots = (r.pots || []).map((p) => `<label class="tax-pot"><input type="checkbox" data-pot="${esc(p.key)}"${p.excluded ? "" : " checked"}>
    ${esc(p.name)} <span>${taxMoney(p.amount)}</span></label>`).join("");
  const isin = r.needs_isin
    ? `<input class="tax-isin" data-isin="${esc(r.symbol)}" maxlength="12" placeholder="ISIN" aria-label="ISIN ${esc(r.title)}" spellcheck="false">`
    : r.isin ? `<span>${esc(r.isin)}</span>` : "";
  const price = r.price == null ? "–" : `${esc(r.currency)} ${state.hide ? HIDDEN : num(r.price, r.price < 10 ? 4 : 2)}`;
  return `<tr>
    <td class="tax-name"><label><input type="checkbox" data-excl="${esc(r.key)}" checked aria-label="${esc(L("Einbeziehen: ", "Include: ") + r.title)}">
      <b>${esc(r.title)}</b></label>
      <small>${esc(r.portfolio)}${isin ? " · " : ""}${isin} · ${esc(TAX_SOURCE()[r.source] || r.source)}</small>${flags}
      ${pots ? `<div class="tax-pots"><small>${L("Töpfe", "Pots")}:</small>${pots}</div>` : ""}</td>
    <td class="num" data-l="${L("Anzahl", "Quantity")}">${r.quantity == null ? "–" : state.hide ? HIDDEN : qty(r.quantity)}</td>
    <td class="num" data-l="${L("Kurs", "Price")}">${price}</td>
    <td class="num" data-l="${L("Devisenkurs", "FX rate")}">${r.fx == null ? "–" : num(r.fx, 5)}</td>
    <td class="num" data-l="${L("Anteil", "Share")}">${Math.round(r.share * 100)} %</td>
    <td class="num" data-l="${L("Steuerwert", "Tax value")}"><b>${taxMoney(r.value)}</b></td>
    <td class="num" data-l="${L("Ertrag A", "Income A")}">${taxCell(r.inc_a)}</td>
    <td class="num" data-l="${L("Ertrag B", "Income B")}">${taxCell(r.inc_b)}</td>
    <td class="num" data-l="${L("Quellensteuer", "Withholding tax")}">${taxCell(r.wht)}</td></tr>`;
}

function taxListCard(d) {
  const l = d.list;
  const status = l
    ? L(`Kursliste ${l.year} vom ${dateCH(l.created)} eingelesen: ${l.found} deiner Titel gefunden.`,
      `Price list ${l.year} of ${dateCH(l.created)} loaded: ${l.found} of your securities found.`)
    : L(`Ohne Kursliste ${d.year}: Werte und Erträge stammen aus den Kursen und Buchungen des Dashboards.`,
      `No price list for ${d.year}: values and income come from the dashboard's prices and bookings.`);
  return `<article class="card tax-list">
    <div><h3>${L("Kursliste der ESTV", "FTA price list")}</h3><p class="hint">${esc(status)}</p>
      <p class="hint">${L(`Zuerst bei ICTax die vollständige Liste (Initial) für ${d.year} als XML-ZIP herunterladen, dann hier hochladen. Es ist die grosse Datei (2025: rund 40 MB), nicht die kleine Änderungsliste (Delta).`,
        `First download the full list (Initial) for ${d.year} as an XML ZIP from ICTax, then upload it here. It is the large file (2025: about 40 MB), not the small change list (Delta).`)}
      ${L("Sie wird im Folgejahr noch aktualisiert und lässt sich jederzeit neu einlesen.", "It is still updated in the following year and can be loaded again at any time.")}</p></div>
    <div class="form-actions left">
      <a class="btn ghost" href="${TAX_LIST_URL}" target="_blank" rel="noopener noreferrer">${L("Bei ICTax herunterladen", "Download from ICTax")} ↗</a>
      <label class="btn${l ? " ghost" : " primary"}">${tax.busy ? L("Wird gelesen…", "Reading…") : l ? L("Neu einlesen", "Load again") : L("Kursliste hochladen", "Upload price list")}
        <input type="file" id="taxFile" accept=".zip,.xml" hidden${tax.busy ? " disabled" : ""}></label>
      ${l ? `<button class="btn ghost danger" id="taxListDel">${L("Entfernen", "Remove")}</button>` : ""}
    </div></article>`;
}

function taxOwners(d) {
  if (!d.portfolios.length) return "";
  const O = TAX_OWNER(), two = { me: O.me, partner: O.partner };
  const rows = d.portfolios.flatMap((p) => p.kind === "3a"
    ? p.accounts.map((a) => ({ key: `${p.id}:${a.name}`, name: `${p.name} · ${a.name}`, owner: a.owner, opts: two }))
    : [{ key: String(p.id), name: p.name, owner: p.owner, opts: O }]);
  return `<details class="card tax-owners"${d.portfolios.some((p) => p.owner !== "me" || p.accounts.some((a) => a.owner !== "me")) ? "" : " open"}>
    <summary><h3>${L("Wem gehört was?", "Who owns what?")}</h3></summary>
    ${rows.map((r) => `<div class="tax-owner"><span>${esc(r.name)}</span>${taxSelect("inline", r.owner, r.opts, `data-owner="${esc(r.key)}"`, r.name)}</div>`).join("")}
  </details>`;
}

function renderTaxReport() {
  const d = tax.data, root = $("#taxView");
  if (!d) return;
  const open = root.querySelector(".tax-owners");
  const wasOpen = open ? open.open : null;
  const who = TAX_WHO();
  const head = `<div class="settings-head">
    <button class="btn ghost tax-noprint" id="taxBack">← ${L("Zurück zum Dashboard", "Back to dashboard")}</button>
    <div><h2>${L("Jahresabschluss", "Year-end statement")} ${d.year}${d.who === "both" ? "" : " · " + esc(who[d.who])}</h2>
      <p class="hint">${L("Hilfe zum Ausfüllen des Wertschriftenverzeichnisses, Stand", "Help for filling in the securities schedule, as of")}
      ${dateCH(d.end)} · CHF${d.final ? "" : ` · <b class="tax-prov">${L("vorläufig", "provisional")}</b>`}</p></div></div>`;
  if (!d.supported) {
    root.innerHTML = head + `<article class="card"><p>${L("Der Jahresabschluss braucht die Basiswährung CHF (Einstellungen → Allgemein).",
      "The year-end statement needs CHF as base currency (Settings → General).")}</p></article>`;
    $("#taxBack").onclick = () => { location.hash = ""; };
    return;
  }
  const t = d.totals;
  const bar = `<div class="tax-bar tax-noprint">
    <label class="field">${L("Jahr", "Year")}<select id="taxYear">${d.years.map((y) => `<option${y === d.year ? " selected" : ""}>${y}</option>`).join("")}</select></label>
    <div class="seg" role="group" aria-label="${L("Erklärung für", "Return for")}">${Object.entries(who).map(([k, v]) =>
      `<button type="button" data-who="${k}" class="${k === d.who ? "on" : ""}" aria-pressed="${k === d.who}">${esc(v)}</button>`).join("")}</div>
    <span class="tax-actions"><button class="btn ghost" id="taxCsv">CSV</button><button class="btn ghost" id="taxPrint">${L("Drucken", "Print")}</button></span></div>`;
  const kpi = (label, v) => `<article class="kpi"><span class="label">${label}</span><span class="value">CHF ${taxMoney(v)}</span></article>`;
  const kpis = `<section class="kpis tax-kpis">${kpi(L("Steuerwert Vermögen", "Taxable assets"), t.value)}
    ${kpi(L("Bruttoertrag", "Gross income"), t.inc_a + t.inc_b)}${kpi(L("Verrechnungssteuer zurück", "Withholding tax to reclaim"), t.vst)}
    ${kpi(L("Ausländische Quellensteuer", "Foreign withholding tax"), t.wht)}</section>`;
  const th = (a, b) => `<th class="num">${a}${b ? `<small>${b}</small>` : ""}</th>`;
  const table = `<article class="card"><div class="table-wrap"><table class="tax-table"><thead><tr><th>${L("Titel", "Security")}</th>
      ${th(L("Anzahl", "Quantity"))}${th(L("Kurs 31.12.", "Price 31 Dec"))}${th(L("Devisen", "FX"))}${th(L("Anteil", "Share"))}
      ${th(L("Steuerwert", "Tax value"))}${th(L("Ertrag A", "Income A"), L("mit VSt", "with WHT"))}${th(L("Ertrag B", "Income B"), L("ohne VSt", "without"))}
      ${th(L("Quellen&shy;steuer", "Foreign tax"))}</tr></thead>
    <tbody>${d.rows.map(taxRow).join("") || `<tr><td colspan="9" class="hint">${L("Keine Positionen für diese Auswahl.", "No holdings for this selection.")}</td></tr>`}</tbody>
    <tfoot><tr><td>Total</td><td></td><td></td><td></td><td></td><td class="num">${taxMoney(t.value)}</td><td class="num">${taxMoney(t.inc_a)}</td>
      <td class="num">${taxMoney(t.inc_b)}</td><td class="num">${taxMoney(t.wht)}</td></tr></tfoot></table></div></article>`;
  const excluded = !d.excluded.length ? "" : `<article class="card"><h3>${L("Nicht enthalten", "Not included")}</h3>
    <p class="hint">${L("Von dir abgewählt, zählt in keinem Total. Eigenes Vermögen gehört grundsätzlich in die Steuererklärung.",
      "Deselected by you and not part of any total. In principle all your own assets belong in the tax return.")}</p>
    ${d.excluded.map((x) => `<div class="tax-excl"><label><input type="checkbox" data-incl="${esc(x.key)}">
      <span><b>${esc(x.title)}</b><small>${esc(x.portfolio)}</small></span></label>
      ${taxSelect("inline", x.reason, TAX_REASON(), `data-reason="${esc(x.key)}"`, L("Grund", "Reason"))}
      <span class="num">${taxMoney(x.value)}</span></div>`).join("")}</article>`;
  const a3 = !d.portfolios.some((p) => p.kind === "3a") ? "" : `<article class="card"><h3>${L("Säule 3a (nicht ins Wertschriftenverzeichnis)", "Pillar 3a (not part of the securities schedule)")}</h3>
    <p>${L("Einzahlungen", "Contributions")} ${d.year}: <b>CHF ${taxMoney(d.a3.total)}</b></p>
    ${d.a3.accounts.map((a) => `<p class="hint">${esc(a.portfolio)} · ${esc(a.account)}: CHF ${taxMoney(a.amount)}${a.fx_missing ? ` <span class="tax-flag">${esc(L("Kein Devisenkurs: 1:1 in CHF gerechnet", "No exchange rate: counted 1:1 as CHF"))}</span>` : ""}</p>`).join("")}
    <p class="hint">${L("Massgebend ist die Bescheinigung des Anbieters.", "The provider's certificate is authoritative.")}</p></article>`;
  const checks = [
    d.list ? L("Positionen ohne «Kursliste ESTV» selbst nachschlagen.", "Look up holdings not marked “FTA price list” yourself.")
      : L("Steuerwerte mit der Kursliste der ESTV abgleichen. Thesaurierende Fonds haben steuerbare Erträge, die ohne Liste fehlen.",
        "Compare tax values with the FTA price list. Accumulating funds have taxable income that is missing without the list."),
    L("Bargeld auf dem Konto eines Brokers (z.B. IBKR) erfasst das Dashboard bei normalen Portfolios nicht.",
      "Cash held at a broker (e.g. IBKR) is not tracked in standard portfolios."),
    L("Das ist eine Ausfüllhilfe, kein amtlicher Steuerauszug.", "This is a filling aid, not an official tax statement."),
  ];
  root.innerHTML = head + bar + taxOwners(d) + taxListCard(d) + kpis + table + excluded + a3 +
    `<article class="card"><h3>${L("Vor dem Abschreiben prüfen", "Check before you copy")}</h3><ul class="tax-checks">${checks.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></article>`;
  if (wasOpen != null && root.querySelector(".tax-owners")) root.querySelector(".tax-owners").open = wasOpen;

  $("#taxBack").onclick = () => { location.hash = ""; };
  $("#taxYear").onchange = (e) => { tax.year = +e.target.value; loadTax(); };
  for (const b of root.querySelectorAll("[data-who]")) b.onclick = () => {
    tax.who = b.dataset.who;
    try { localStorage.setItem("fd-tax-who", tax.who); } catch {}
    loadTax();
  };
  for (const el of root.querySelectorAll("[data-owner]")) el.onchange = () => taxSave({ owner: { [el.dataset.owner]: el.value } });
  for (const el of root.querySelectorAll("[data-excl]")) el.onchange = () => taxSave({ excl: { [el.dataset.excl]: "" } });
  for (const el of root.querySelectorAll("[data-pot]")) el.onchange = () => taxSave({ excl: { [el.dataset.pot]: el.checked ? null : "" } });
  for (const el of root.querySelectorAll("[data-incl]")) el.onchange = () => taxSave({ excl: { [el.dataset.incl]: null } });
  for (const el of root.querySelectorAll("[data-reason]")) el.onchange = () => taxSave({ excl: { [el.dataset.reason]: el.value } });
  for (const el of root.querySelectorAll("[data-isin]")) el.onchange = () => taxSave({ isin: { [el.dataset.isin]: el.value.trim() } });
  $("#taxCsv").onclick = taxCsv;
  $("#taxPrint").onclick = () => {
    const el = document.documentElement, theme = el.dataset.theme;
    el.dataset.theme = "light";                       // auf Papier immer hell
    window.print();
    el.dataset.theme = theme;
  };
  $("#taxFile").onchange = (e) => taxUpload(e.target.files[0]);
  const del = $("#taxListDel");
  if (del) del.onclick = async () => {
    try { await api("/api/tax/kursliste/delete", { method: "POST", body: { year: d.year } }); } catch (e) { toast(e.message, 6000); }
    loadTax();
  };
}

async function taxUpload(file) {
  if (!file) return;
  // Base64 braucht ein Drittel mehr Platz; der Server nimmt 100 MB an
  if (file.size > 70 * 1024 * 1024) return toast(L("Datei zu gross. Bitte die ZIP-Datei hochladen.", "File too large. Please upload the ZIP file."), 7000);
  tax.busy = true; renderTaxReport();
  try {
    const r = await api("/api/tax/kursliste", { method: "POST", body: { name: file.name, data: await toBase64(file) } });
    toast(L(`Kursliste ${r.year} eingelesen: ${r.found} von ${r.wanted} Titeln gefunden`, `Price list ${r.year} loaded: ${r.found} of ${r.wanted} securities found`), 6000);
    tax.year = r.year;
  } catch (e) { toast(e.message, 8000); }
  tax.busy = false;
  await loadTax();
  renderTaxReport();
}

function taxCsv() {
  const d = tax.data;
  const cell = (v) => {
    let s = v == null ? "" : String(v);
    if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;          // keine Formeln in Excel
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [[L("Titel", "Security"), "ISIN", "Portfolio", L("Anzahl", "Quantity"), L("Kurs", "Price"), L("Währung", "Currency"),
    L("Devisenkurs", "FX rate"), L("Anteil %", "Share %"), L("Steuerwert CHF", "Tax value CHF"), L("Ertrag A CHF", "Income A CHF"),
    L("Ertrag B CHF", "Income B CHF"), L("Quellensteuer CHF", "Withholding tax CHF"), L("Quelle", "Source")]];
  for (const r of d.rows) rows.push([r.title, r.isin, r.portfolio, r.quantity, r.price, r.currency, r.fx, Math.round(r.share * 100),
    r.value, r.inc_a, r.inc_b, r.wht, [TAX_SOURCE()[r.source], ...r.flags.map((f) => TAX_FLAG()[f])].join(", ")]);
  for (const x of d.excluded) rows.push([x.title, "", x.portfolio, "", "", "", "", "", x.value, "", "", "",
    `${L("Nicht enthalten", "Not included")}: ${TAX_REASON()[x.reason]}`]);
  for (const a of d.a3.accounts) rows.push([`3a ${L("Einzahlung", "contribution")} ${a.account}`, "", a.portfolio, "", "", "", "", "", a.amount]);
  const blob = new Blob(["﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${L("jahresabschluss", "year-end")}-${d.year}-${d.who}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$("#btnTax").onclick = () => { location.hash = location.hash === "#/steuern" ? "" : "#/steuern"; };
