"use strict";

const $ = (s, el = document) => el.querySelector(s);
const TX_PAGE = matchMedia("(max-width: 560px)").matches ? 20 : 50;   // Transaktionen auf einmal; am Handy kürzer
const state = { newsOn: true, pid: null, portfolios: [], sel: new Set(), summary: null, txs: [], range: "MAX", txLimit: TX_PAGE, importText: null, importRes: null, editSymbol: null };

/* ---------- Formatierung ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function money(v, ccy, opts = {}) {
  if (v == null || isNaN(v)) return "–";
  if (v < 0) return "−" + money(-v, ccy, opts);
  try {
    return new Intl.NumberFormat(LOCALE, { style: "currency", currency: ccy || state.summary?.base || "CHF",
      maximumFractionDigits: opts.dec ?? 2, minimumFractionDigits: opts.dec ?? 2 }).format(v);
  } catch { return num(v, 2) + " " + esc(ccy || ""); }
}
// Überall dasselbe Minuszeichen wie bei den Beträgen (− statt -) und nie «−0»
const minus = (s) => (/[1-9]/.test(s) ? s.replace(/^-/, "−") : s.replace(/^-/, ""));
function num(v, dec = 2) {
  if (v == null || isNaN(v)) return "–";
  return minus(new Intl.NumberFormat(LOCALE, { maximumFractionDigits: dec, minimumFractionDigits: 0 }).format(v));
}
function qty(v) { return num(v, Math.abs(v) < 1 ? 8 : 4); }
const HIDDEN = "•••••";
const amt = (v, ccy, opts) => (state.hide ? `${esc(ccy || state.summary?.base || "CHF")} ${HIDDEN}` : money(v, ccy, opts));
const qtyS = (v) => (state.hide ? HIDDEN : qty(v));
function pct(v) { return v == null || isNaN(v) ? "–" : (v > 0 ? "+" : "") + num(v, 2) + " %"; }
function signed(v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + (state.hide ? HIDDEN : money(Math.abs(v))); }
/* ---------- Animation ---------- */
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Zahl hochzählen (easeOutQuint = cubic-bezier(0.23, 1, 0.32, 1)); ein neuer Aufruf bricht den laufenden ab
function countUp(el, to, paint, animate, dur = 700) {
  const token = (el._cu = {});
  if (!animate || state.hide || reduceMotion() || !isFinite(to)) return paint(to);
  const t0 = performance.now();
  const step = (now) => {
    if (el._cu !== token) return;
    const t = Math.min(1, (now - t0) / dur);
    paint(t < 1 ? to * (1 - Math.pow(1 - t, 5)) : to);
    if (t < 1) requestAnimationFrame(step);
  };
  paint(0); requestAnimationFrame(step);
}
function dateCH(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return esc(d);   // ungültiger Altbestand: unverändert, aber escapt
  const [y, m, dd] = d.split("-"); return LANG === "en" ? `${dd}/${m}/${y}` : `${dd}.${m}.${y}`;
}
function compact(v) {
  return minus(new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 }).format(v));
}
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const slotColor = (slot) => (slot != null && slot < 8 ? cssVar(`--s${slot + 1}`) : cssVar("--muted"));

/* Schrift auf farbigem Grund: Schwarz oder Weiss, je nachdem was besser lesbar ist (immer mindestens 4,5 : 1) */
function inkOn(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return "#fff";
  const [r, g, b] = m.slice(1).map((x) => { const c = parseInt(x, 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? "#fff" : "#000";
}
const badgeStyle = (h) => { const c = colorOf(h); return `background:${c};color:${inkOn(c)}`; };

/* Positionen mit ISIN als Symbol (Fonds, 3a): verständliches Kürzel und Name statt "CH0…" */
const isIsin = (s) => /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s || "");
const FUND_TAGS = [
  [/emerging|schwellen/i, "EM"], [/small|mid ?cap|klein/i, "SC"], [/real estate|immobil|reit/i, "RE"],
  [/bond|oblig|anleihe|fixed income/i, "BD"], [/\bgold\b/i, "AU"], [/japan/i, "JP"], [/pacific|asia/i, "AP"],
  [/canada|kanada/i, "CA"], [/\busa?\b|america|s&p ?500/i, "US"], [/europ/i, "EU"], [/\buk\b|united kingdom|britain/i, "UK"],
  [/world|welt|global|all country|acwi/i, "WLD"], [/switzerland|schweiz|\bswiss\b|\bspi\b|\bsmi\b|\bslp?i\b/i, "CH"],
];
function badgeText(h) {
  if (!isIsin(h.symbol)) return h.symbol.slice(0, 3);
  const name = h.name || "";
  for (const [rx, tag] of FUND_TAGS) if (rx.test(name)) return tag;
  const words = name.replace(/\(.*?\)/g, " ").split(/\s+/).filter((w) => /^[A-Za-z]/.test(w) && w.length > 2);
  return (words.slice(-3).map((w) => w[0]).join("") || h.symbol.slice(0, 2)).toUpperCase();
}
// "Swisscanto (CH) IPF I Index Equity Fund World ex CH NT CHF" -> "Swisscanto World ex CH"
function shortName(n) {
  const s = (n || "")
    .replace(/\((CH|LU|IE)\)|\b(Institutional )?Pension Fund( I+)?\b|\bIPF ?I*\b|\bIndex( Fund)?( [IVX]+| \d)?\b|\b(Equity|Equities|Bond) Fund\b/gi, " ")
    .replace(/\bEquities\b|\bEF\b|\bSWC\b/g, " ")
    .replace(/\b(NT|NMT|NSL|NA|ST|DA|I-[A-Z]-acc|I-[A-Z]|Multi Investor|acc|dis|CHF|USD|EUR)\b/gi, " ")
    .replace(/\s+-\s+|\s+-$|\(\s*\)/g, " ").replace(/\s{2,}/g, " ").trim();
  return s.length >= 4 ? s : n;
}
const titleOf = (h) => (isIsin(h.symbol) && h.name ? shortName(h.name) : h.symbol);
const subOf = (h) => (isIsin(h.symbol) ? h.symbol : h.name !== h.symbol ? h.name : (h.sources || []).join(", "));

/* Farben: offene Positionen bekommen (nach Wert) möglichst je eine eigene Farbe, auch bei vielen Fonds */
let COLOR = {};
function assignColors(holdings) {
  COLOR = {};
  const used = new Set();
  const open = holdings.filter((h) => h.quantity > 0 && h.value > 0).sort((a, b) => b.value - a.value);
  const rest = [];
  for (const h of open) {
    if (h.color_slot != null && h.color_slot < 8 && !used.has(h.color_slot)) { COLOR[h.symbol] = h.color_slot; used.add(h.color_slot); }
    else rest.push(h);
  }
  for (const h of rest) {
    const free = [0, 1, 2, 3, 4, 5, 6, 7].find((i) => !used.has(i));
    COLOR[h.symbol] = free ?? 8;
    if (free != null) used.add(free);
  }
  for (const h of holdings) if (!(h.symbol in COLOR)) COLOR[h.symbol] = h.color_slot;
}
const colorOf = (h) => slotColor(COLOR[h.symbol] ?? h.color_slot);
const typeName = (t) => ({ buy: L("Kauf", "Buy"), sell: L("Verkauf", "Sell"), dividend: L("Dividende", "Dividend"),
  tax: state.summary?.kind === "savings" ? L("Verrechnungssteuer", "Withholding tax") : L("Quellensteuer", "Withholding tax"), interest: L("Zins", "Interest"), fee: L("Gebühr", "Fee"),
  deposit: L("Einzahlung", "Deposit"), withdrawal: L("Auszahlung", "Withdrawal"), transfer: "Transfer" }[t] || t);
const className = (c) => ({ etf: L("ETF / Fonds", "ETF / Funds"), stock: L("Aktien", "Stocks"), crypto: L("Krypto", "Crypto"),
  bond: L("Anleihen", "Bonds"), cash: "Cash", other: L("Andere", "Other") }[c] || c);
const priceSource = (s) => ({ manuell: L("manuell", "manual"), "letzter Kauf": L("letzter Kauf", "last buy"), Konto: L("Konto", "account") }[s] || s);

/* ---------- API ---------- */
async function api(path, opts = {}) {
  let r;
  try {
    r = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined });
  } catch { throw new Error(L("Der Server ist nicht erreichbar.", "The server cannot be reached.")); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && ["setup_required", "login_required"].includes(data.error)) {
    if (data.error === "setup_required") authSetupCode = !!data.setup_code;
    showAuth(data.error === "setup_required" ? "setup" : "login");
    throw new Error(L("Bitte anmelden", "Please sign in"));
  }
  if (!r.ok) throw Object.assign(new Error(trErr(data.error || `Fehler ${r.status}`)), { status: r.status, data });
  return data;
}
function toast(msg, ms = 2800, action = null) {
  // Das Element bleibt immer im DOM (leer = unsichtbar): Nur so lesen Screenreader die Meldung zuverlässig vor
  const t = $("#toast"); t.textContent = msg;
  const start = () => { clearTimeout(toast._t); toast._t = setTimeout(() => (t.textContent = ""), ms); };
  t.onpointerenter = t.onfocusin = t.onpointerleave = t.onfocusout = null;
  if (action) {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: action.label });
    b.onclick = () => { clearTimeout(toast._t); t.textContent = ""; action.run(); };
    t.append(b);
    t.onpointerenter = () => clearTimeout(toast._t);      // nicht verschwinden, während man auf den Knopf zielt
    t.onpointerleave = start;
    b.onfocus = () => clearTimeout(toast._t);
    b.onblur = start;
  }
  start();
}
const UNDO_MS = 10000;
/* Meldung nach dem Löschen mit «Rückgängig» (der Server hält das Gelöschte 10 Minuten bereit) */
function undoToast(msg, token) {
  if (!token) return toast(msg);
  toast(msg, UNDO_MS, { label: L("Rückgängig", "Undo"), run: async () => {
    try {
      const r = await api("/api/transactions/undo", { method: "POST", body: { undo: token } });
      toast(L(`${r.restored} ${r.restored === 1 ? "Transaktion" : "Transaktionen"} wiederhergestellt`, `${r.restored} ${r.restored === 1 ? "transaction" : "transactions"} restored`));
      await load();
    } catch (e) { toast(e.message, 6000); }
  } });
}

/* ---------- Laden ---------- */
let lastLoad = 0, loadSeq = 0;
/* Welche Zahlen gerade im Dashboard stehen ("total" oder die Portfolio-ID). Weicht das von der Auswahl ab, dürfen sie
   nicht stehen bleiben: Während des Ladens erscheint ein Platzhalter, bei einem Fehler eine Meldung mit Wiederholung. */
let shownKey = null, waitTimer = null;
const viewKey = () => (state.total ? "total" : String(state.pid));
function loadBox(mode, msg = "") {
  clearTimeout(waitTimer);
  const box = $("#loadBox"), dash = $("#dashView");
  dash.setAttribute("aria-busy", mode === "wait");
  box.hidden = !mode; dash.classList.toggle("pending", !!mode);
  if (!mode) { box.innerHTML = ""; return; }
  if (mode === "wait") {
    box.innerHTML = `<p class="sr-only" role="status">${L("Wird geladen…", "Loading…")}</p><div class="skel" aria-hidden="true">
      <div class="kpis"><i></i><i></i><i></i><i></i></div><div class="grid"><i class="tall"></i><i class="tall"></i></div><i class="tall"></i></div>`;
    return;
  }
  const p = state.portfolios.find((x) => x.id === state.pid);
  const name = state.total ? L("Die Gesamtansicht", "The total view") : p ? L(`„${esc(p.name)}“`, `“${esc(p.name)}”`) : L("Das Dashboard", "The dashboard");
  box.innerHTML = `<div class="card load-err" role="alert"><h2>${name} ${L("konnte nicht geladen werden", "could not be loaded")}</h2>
    <p>${esc(msg)} ${L("Deine Daten sind davon nicht betroffen.", "Your data is not affected.")}</p>
    <button class="btn primary" type="button" id="loadRetry">${L("Erneut versuchen", "Try again")}</button></div>`;
  $("#loadRetry").onclick = () => { loadBox("wait"); load().catch(() => {}); };
}
async function load() {
  // Beim schnellen Wechsel kann die Antwort eines früheren Aufrufs später eintreffen: nur der neueste zählt
  const seq = ++loadSeq;
  lastLoad = Date.now();
  // Erstes Laden: sofort Platzhalter statt leerer Karten; beim Wechsel erst, wenn es spürbar dauert
  if (shownKey == null) { if ($("#loadBox").hidden) loadBox("wait"); }
  else if (shownKey !== viewKey()) { clearTimeout(waitTimer); waitTimer = setTimeout(() => loadBox("wait"), 200); }
  try {
    await loadData(seq);
    if (seq === loadSeq) { shownKey = viewKey(); loadBox(null); }
  } catch (e) {
    if (seq === loadSeq && (shownKey == null || shownKey !== viewKey())) { shownKey = shownKey && "?"; loadBox("error", e.message); }
    throw e;
  }
}
async function loadData(seq) {
  await loadPortfolios();
  if (seq !== loadSeq) return;
  if (state.total) {
    const overview = await api("/api/overview");
    if (seq !== loadSeq) return;
    state.overview = overview;
    state.summary = totalSummary();
    loadBox(null);                       // vor dem Zeichnen einblenden: das Diagramm misst seine Breite
    render();
    $("#news").hidden = true;
    return;
  }
  const q = `?p=${state.pid}`;
  const [summary, txs] = await Promise.all([api("/api/summary" + q), api("/api/transactions" + q)]);
  if (seq !== loadSeq) return;
  state.summary = summary; state.txs = txs;
  loadBox(null);
  render();
  loadNews();
}

/* Neue Kurse holt der Server im Hintergrund – die Anzeige alle 5 Min. nachladen, solange die Seite sichtbar ist
   und gerade nichts bearbeitet wird (offener Dialog, Einstellungen, Eingabefeld mit Fokus). */
const AUTO_RELOAD_MS = 5 * 60 * 1000;
function autoReload() {
  if (!state.summary || document.hidden || Date.now() - lastLoad < AUTO_RELOAD_MS) return;
  if (location.hash || document.querySelector("dialog[open]")) return;
  if (document.activeElement && document.activeElement.matches("input, select, textarea")) return;
  load().catch(() => {});
}
setInterval(autoReload, 60 * 1000);
document.addEventListener("visibilitychange", autoReload);

/* ---------- News-Ticker ---------- */
const news = { key: "", at: 0, items: [] };
function ago(ts) {
  const s = Math.max(0, Date.now() / 1000 - ts);
  const rtf = new Intl.RelativeTimeFormat(LANG, { numeric: "auto", style: "short" });
  if (s < 3600) return rtf.format(-Math.max(1, Math.round(s / 60)), "minute");
  if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  return rtf.format(-Math.round(s / 86400), "day");
}
async function loadNews(force = false) {
  if (state.newsOn === false || !state.pid) { $("#news").hidden = true; return; }
  const key = `${state.pid}|${LANG}`;
  if (!force && news.key === key && Date.now() - news.at < 10 * 60e3) return renderNews();
  try {
    const r = await api(`/api/news?p=${state.pid}${force ? "&force=1" : ""}`);
    if (!r.enabled) { state.newsOn = false; $("#news").hidden = true; return; }
    if (key !== `${state.pid}|${LANG}`) return;
    news.key = key; news.at = Date.now(); news.items = r.items;
    renderNews();
  } catch { $("#news").hidden = true; }
}
function renderNews() {
  const box = $("#news"), track = $("#newsTrack");
  const items = news.items;
  if (!items.length || !(state.summary && state.summary.kpis.count)) { box.hidden = true; return; }
  const one = items.map((n) => `<a class="news-item" href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">`
    + `<span class="news-sym">${esc(n.asset)}</span><span class="news-title">${esc(n.title)}</span>`
    + `<span class="news-meta">${esc(n.source)}${n.published ? " · " + esc(ago(n.published)) : ""}</span></a>`).join("");
  // Inhalt doppelt, damit die Laufschrift nahtlos weiterläuft
  track.innerHTML = `<div class="news-set">${one}</div><div class="news-set" aria-hidden="true">${one.replace(/<a /g, '<a tabindex="-1" ')}</div>`;
  box.hidden = false;
  box.setAttribute("aria-label", L("Neueste Nachrichten zu deinen Positionen", "Latest news on your holdings"));
  newsRO.disconnect();
  newsRO.observe(track.firstElementChild);
}
// Tempo immer aus der tatsächlichen Textbreite (ca. 45 px/s). Der ResizeObserver misst neu, sobald der
// Ticker sichtbar wird – bei verstecktem Dashboard (z.B. in den Einstellungen) wäre die Breite sonst 0.
const newsRO = new ResizeObserver((entries) => {
  const w = entries[0].contentRect.width;
  if (w > 0) $("#newsTrack").style.setProperty("--news-dur", `${Math.max(30, Math.round(w / 45))}s`);
});

/* ---------- Sprache ---------- */
function applyLanguage(lang) {
  setLang(lang);
  applyHide();
  if (!$("#authView").hidden) showAuth(authMode);
  if (state.portfolios.length) renderTabs();
  if (state.summary) render();
  renderNews();
  if (!$("#settingsView").hidden) loadSettings();
  if (!$("#planView").hidden && typeof renderPlan === "function") renderPlan();
  if (!$("#taxView").hidden && typeof renderTaxReport === "function") renderTaxReport();
}

function render() {
  const s = state.summary;
  const total = s.kind === "total", savings = s.kind === "savings";
  const hasData = total || s.kpis.count > 0;
  $("#dashView").dataset.kind = s.kind || "standard";      // blendet bei Sparkonten Börsen-Spalten aus (style.css)
  $("#empty").hidden = hasData;
  for (const el of document.querySelectorAll("#dashView > .kpis, #dashView > .grid, #dashView > .card"))
    el.hidden = !hasData || (total ? el.matches(".card:not(.in-total)") : el.matches(".total-only"));
  $("#btnAdd").hidden = total;
  $("#allocTitle").textContent = total ? L("Portfolios", "Portfolios") : L("Aufteilung", "Allocation");
  $("#allocHint").hidden = !total;
  const at = s.last_refresh ? new Date(s.last_refresh * 1000) : null;
  const short = at && at.toLocaleString(LOCALE, at.toDateString() === new Date().toDateString() ? { timeStyle: "short" } : { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  $("#lastUpdate").innerHTML = at    // am Handy kurz, sonst wird die Uhrzeit abgeschnitten
    ? `<span class="desk-only">${L("Kurse aktualisiert ", "Prices updated ")}${at.toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" })}</span><span class="phone-only">${L("Stand", "As of")} ${short}</span>`
    : L("Kurse noch nicht geladen", "Prices not loaded yet");
  renderBanner(s);
  $("#title").textContent = document.title = s.title || "Portfolio";
  if (!hasData) return renderEmpty(s);
  $("#chartTitle").textContent = total && netWorth() ? L("Wertentwicklung der Portfolios", "Performance of the portfolios") : L("Wertentwicklung", "Performance");
  $("#perfTitle").textContent = savings ? L("Zinsen", "Interest") : L("Rendite & Erträge", "Return & income");
  $("#holdTitle").textContent = savings ? L("Konten", "Accounts") : L("Positionen", "Holdings");
  $("#thAsset").textContent = $("#thTxAsset").textContent = savings ? L("Konto", "Account") : "Asset";
  $("#thCost").textContent = savings ? L("Einbezahlt", "Paid in") : L("Investiert", "Invested");
  $("#thGain").textContent = savings ? L("Zinsen netto", "Net interest") : L("G/V", "P/L");
  // Einblend-Animation nur beim Öffnen des Dashboards bzw. Portfolio-Wechsel, nicht bei jedem Neuzeichnen
  const intro = state.intro && !$("#dashView").hidden;
  if (intro) state.intro = false;
  state.perf = perfOf(s.history, savings ? null : s.benchmark);        // Sparkonten nicht am Börsenindex messen
  const bl = state.perf && state.perf.line;              // Indexlinie als 5. Spalte für das Diagramm
  s.history.forEach((p, i) => { p[4] = bl ? bl[i] : null; });
  renderKpis(s, intro);
  renderChart(intro);
  renderPerf(s);
  if (total) { renderNet(); return renderTotalList(); }
  renderAlloc(s);
  renderPots(s);
  if (typeof render3aAccounts === "function") render3aAccounts(s);
  renderHoldings(s, intro);
  renderSources(s);
  renderTxs();
}

/* Leeres Portfolio: zuerst die Art wählen, danach passen Import, Felder und Kennzahlen dazu */
function renderEmpty(s) {
  const kind = s.kind || "standard";
  for (const b of $("#emptyKind").children) { b.classList.toggle("on", b.dataset.kind === kind); b.setAttribute("aria-pressed", b.dataset.kind === kind); }
  $("#emptyHint").textContent = kind === "3a" ? L("Importiere den CSV-Export von Finpension oder die PDF-Belege von VIAC, auch mehrere auf einmal oder als ZIP.",
    "Import the CSV export from Finpension or the PDF statements from VIAC, several at once or as a ZIP.")
    : kind === "savings" ? L("Importiere den Kontoauszug deiner Bank als CSV oder erfasse Einzahlungen und Zinsen von Hand. Das Guthaben lässt sich danach auf Töpfe verteilen.",
      "Import your bank statement as CSV or add deposits and interest by hand. You can then divide the balance into pots.")
    : L("Importiere den Export von Interactive Brokers, Relai, Finpension oder einem anderen Anbieter. Unbekannte CSV-Dateien ordnest du beim Import selbst zu.",
      "Import the export from Interactive Brokers, Relai, Finpension or another provider. You map unknown CSV files yourself during import.");
}

function renderBanner(s) {
  const b = $("#banner");
  const msgs = [];
  const noTicker = s.holdings.filter((h) => h.quantity > 0 && h.price_source === "letzter Kauf");
  const syms = `<b>${noTicker.map((h) => esc(h.symbol)).join(", ")}</b>`;
  const set = `<a href="#/einstellungen/allgemein">${L("Einstellungen → Portfolios", "Settings → Portfolios")}</a>`;
  if (s.kind === "3a" && !s.flow_txs && s.kpis.count)
    msgs.push(L(`Für „Selbst einbezahlt“ und „Gewinn seit Beginn“ fehlen noch die Einzahlungen – Finpension-CSV bzw. VIAC-Belege importieren oder Einzahlungen erfassen.`,
      `“Paid in” and “gain since start” need the deposits – import the Finpension CSV / VIAC statements or add deposits.`));
  if (s.kind === "standard" && s.flow_txs)
    msgs.push(L(`Dieses Portfolio enthält Einzahlungen bzw. Transfers. Ist es eine Säule 3a oder ein Sparkonto? Dann unter ${set} als „Säule 3a“ bzw. „Sparkonten“ markieren.`,
      `This portfolio contains deposits or transfers. Is it a pillar 3a or savings account? Then mark it as “Pillar 3a” or “Savings” under ${set}.`));
  // 3a-Fonds haben meist keinen Börsenkurs – Bewertung zum letzten Kauf ist dort normal, kein Hinweis nötig
  if (noTicker.length && s.kind === "standard") msgs.push(L(`Für ${syms} gibt es keinen Live-Kurs – bewertet wird mit dem letzten Kaufkurs. Klicke auf die Position, um einen Ticker zu setzen.`,
    `No live price for ${syms} – valued at the last purchase price. Click the holding to set a ticker.`));
  const fx = `<b>${s.fx_missing.map(esc).join(", ")}</b> → ${esc(s.base)}`;
  if (s.fx_missing.length) msgs.push(L(`Wechselkurse für ${fx} fehlen noch (Kurs-Aktualisierung abwarten oder Internetzugang des Servers prüfen).`,
    `Exchange rates for ${fx} are still missing (wait for the price update or check the server's internet access).`));
  const noBasis = s.basis_missing || [];
  const nb = `<b>${noBasis.map(esc).join(", ")}</b>`;
  if (noBasis.length) msgs.push(L(`Für ${nb} gibt es Verkäufe ohne erfassten Kauf – der Erlös zählt ganz als realisierter Gewinn. Fehlende Käufe nachimportieren (z.B. älteren Kontoauszug).`,
    `${nb} has sales without a recorded purchase – the proceeds count fully as realised gain. Import the missing purchases (e.g. an older statement).`));
  if (s.invalid_tx) msgs.push(L(`${s.invalid_tx} Transaktion${s.invalid_tx === 1 ? "" : "en"} mit ungültigem Datum oder Betrag ${s.invalid_tx === 1 ? "wird" : "werden"} nicht berücksichtigt – bitte unter „Transaktionen“ korrigieren oder löschen.`,
    `${s.invalid_tx} transaction${s.invalid_tx === 1 ? "" : "s"} with an invalid date or amount ${s.invalid_tx === 1 ? "is" : "are"} ignored – please correct or delete ${s.invalid_tx === 1 ? "it" : "them"} under “Transactions”.`));
  b.innerHTML = msgs.join("<br>");
  b.hidden = !msgs.length;
}

function setDelta(el, v, text, intro) {
  el.className = "delta " + (v > 0 ? "up" : v < 0 ? "down" : "") + (intro && v ? " ret-in" : "");
  el.innerHTML = `${v > 0 ? "▲" : v < 0 ? "▼" : ""} ${text}`;
}

function renderKpis(s, intro) {
  const k = s.kpis;
  const f = k.flows;
  document.querySelector("#kCost").previousElementSibling.textContent = f ? L("Selbst einbezahlt", "Paid in") : L("Investiert", "Invested");
  $("#legCost").textContent = f ? L("Einbezahlt", "Paid in") : L("Investiert", "Invested");
  document.querySelector("#kGain").previousElementSibling.textContent = f ? L("Gewinn seit Beginn", "Gain since start") : L("Gewinn / Verlust", "Profit / loss");
  const nw = s.kind === "total" ? netWorth() : null;      // in «Gesamt» zählen weitere Posten und Schulden zur Hauptzahl
  $("#kValueLbl").textContent = nw ? L("Nettovermögen", "Net worth") : s.kind === "savings" ? L("Guthaben", "Balance") : L("Gesamtwert", "Total value");
  $("#kValue").textContent = nw ? amt(nw.total, null, { dec: 0 }) : amt(k.value);
  $("#kCost").textContent = amt(k.cost);
  const feePct = k.cost ? ` (${num((k.fees / k.cost) * 100, 2)} %)` : "";
  const acct = k.account_fees || 0;
  const trade = k.fees - acct;
  $("#kCount").textContent = acct && trade > 0.005
    ? L(`Gebühren ${amt(k.fees)}${feePct}, davon Konto ${amt(acct)} · ${k.count} Transaktionen`, `Fees ${amt(k.fees)}${feePct}, account ${amt(acct)} · ${k.count} transactions`)
    : acct ? L(`Kontogebühren ${amt(acct)}${feePct} · ${k.count} Transaktionen`, `Account fees ${amt(acct)}${feePct} · ${k.count} transactions`)
    : L(`davon Gebühren ${amt(k.fees)}${feePct} · ${k.count} Transaktionen`, `incl. fees ${amt(k.fees)}${feePct} · ${k.count} transactions`);
  if (s.kind === "total") {
    const all = state.overview.portfolios.length, n = all - state.overview.portfolios.filter((p) => p.hidden).length;
    const cut = state.overview.portfolios.filter((p) => !p.hidden).reduce((a, p) => a + potCut(p), 0);
    $("#kCount").textContent = L(`${n} von ${all} Portfolios · ${k.count} Transaktionen`, `${n} of ${all} portfolios · ${k.count} transactions`)
      + (cut ? L(` · ohne Töpfe ${amt(cut)}`, ` · excl. pots ${amt(cut)}`) : "");
  }
  if (f) {
    // Säule 3a & Co.: alles gegen das selbst eingezahlte Geld gerechnet – Umschichtungen und Transfers sind neutral
    $("#kCost").textContent = amt(f.own);
    const tr = [];
    if (f.transfer_in) tr.push(L("Transfer ein ", "transfer in ") + amt(f.transfer_in));
    if (f.transfer_out) tr.push(L("Transfer aus ", "transfer out ") + amt(f.transfer_out));
    if (f.withdrawals) tr.push(L("Auszahlungen ", "withdrawals ") + amt(f.withdrawals));
    if (acct || trade > 0.005) tr.push(L("Gebühren ", "fees ") + amt(k.fees));
    $("#kCount").textContent = tr.join(" · ");
  }
  const gain = f ? k.gain_total : k.gain, gainPct = f ? k.gain_total_pct : k.gain_pct;
  countUp($("#kGain"), gain, (v) => { $("#kGain").textContent = signed(v); }, intro);
  countUp($("#kGainPct"), gainPct, (v) => setDelta($("#kGainPct"), gain, pct(v), intro), intro && gainPct != null);
  // Höchster Gewinn (Wert − investiertes Kapital) im gesamten Verlauf
  let peak = null;
  for (const p of s.history) if (!peak || p[1] - p[2] > peak[1] - peak[2]) peak = p;
  $("#kGainPeak").textContent = peak && peak[1] - peak[2] > 0
    ? L(`Höchster Gewinn ${signed(peak[1] - peak[2])} am ${dateCH(peak[0])}`, `Highest gain ${signed(peak[1] - peak[2])} on ${dateCH(peak[0])}`) : "";
  const interest = k.interest || 0;
  $("#kIncome").textContent = amt(k.dividends + interest + k.taxes - acct);
  const savings = s.kind === "savings";
  const parts = savings ? [] : [L("Dividenden ", "Dividends ") + amt(k.dividends)];
  if (interest) parts.push(L("Zinsen ", "Interest ") + amt(interest));
  if (k.taxes) parts.push((savings ? L("Verrechnungssteuer ", "Withholding tax ") : L("Quellensteuer ", "Withholding tax ")) + signed(k.taxes));
  if (acct) parts.push(L("Kontogebühren ", "Account fees ") + signed(-acct));
  if (!savings && Math.abs(k.realized) >= 0.005) parts.push(L("dazu realisierte Kursgewinne ", "plus realised price gains ") + signed(k.realized));
  $("#kIncomeHint").textContent = parts.join(" · ");
  // Sparkonten: Gewinn und Erträge sind dasselbe (Zinsen), darum nur eine Kachel
  $("#kIncomeTile").hidden = savings;
  if (savings) {
    document.querySelector("#kGain").previousElementSibling.textContent = L("Zinsen netto", "Net interest");
    $("#kGainPeak").textContent = interest ? parts.join(" · ") : L("Noch keine Zinsen", "No interest yet");
  }
  // Veränderung seit Vortag
  const h = s.history;
  let top = null;
  for (const p of h) if (!top || p[1] > top[1]) top = p;
  $("#kValuePeak").textContent = (f && !savings && Math.abs(f.cash) >= 0.005 ? L("inkl. Konto ", "incl. cash ") + amt(f.cash) + " · " : "")
    + (top && top[1] > 0 ? L(`Höchster Wert ${amt(top[1])} am ${dateCH(top[0])}`, `Peak value ${amt(top[1])} on ${dateCH(top[0])}`) : "");
  if (nw) $("#kValuePeak").textContent = [`${L("Portfolios", "Portfolios")} ${amt(k.value, null, { dec: 0 })}`,
    nw.assets ? `+ ${L("weitere Posten", "other items")} ${amt(nw.assets, null, { dec: 0 })}` : "", nw.debts ? `− ${L("Schulden", "debts")} ${amt(nw.debts, null, { dec: 0 })}` : ""].filter(Boolean).join(" ");
  const dv = $("#kValueDelta"), who = nw ? "Portfolios " : "";
  if (k.day_change != null) {
    // letzter Kurs gegen den Kurs des vorherigen Handelstags (vom Server, wie die 24h-Spalte)
    setDelta(dv, k.day_change, `${who}${signed(k.day_change)} (${pct(k.day_change_pct)}) ${L("zum Vortag", "vs. previous day")}`, intro);
  } else if (h.length > 1) {
    const prev = h[h.length - 2], cur = h[h.length - 1];
    const flow = cur[2] - prev[2];
    const d = cur[1] - prev[1] - flow;
    const p = prev[1] ? (d / prev[1]) * 100 : 0;
    if (savings && Math.abs(d) < 0.005) dv.textContent = "";      // Zinsen kommen selten: kein tägliches «0.00 heute»
    else setDelta(dv, d, `${who}${signed(d)} (${pct(p)}) ${L("heute", "today")}`, intro);
  } else dv.textContent = "";
}

/* ---------- Linienchart ---------- */
function rangeData() {
  const h = state.summary.history;
  if (!h.length) return [];
  const last = new Date(h[h.length - 1][0]);
  let from = null;
  const r = state.range;
  const d = new Date(last);
  if (r === "1M") d.setMonth(d.getMonth() - 1), (from = d);
  if (r === "3M") d.setMonth(d.getMonth() - 3), (from = d);
  if (r === "6M") d.setMonth(d.getMonth() - 6), (from = d);
  if (r === "1Y") d.setFullYear(d.getFullYear() - 1), (from = d);
  if (r === "YTD") from = new Date(last.getFullYear(), 0, 1);
  const iso = from ? from.toISOString().slice(0, 10) : "";
  let data = from ? h.filter((p) => p[0] >= iso) : h;
  if (data.length < 2) data = h.slice(-2);
  // Ausdünnen für Performance (max. ~600 Punkte), letzter Punkt bleibt
  if (data.length > 600) {
    const step = Math.ceil(data.length / 600);
    data = data.filter((_, i) => i % step === 0 || i === data.length - 1);
  }
  return data;
}

function niceTicks(min, max, n = 4) {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || mag * 10;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const t = [];
  for (let v = lo; v <= hi + step / 2; v += step) t.push(v);
  return t;
}

function renderChart(intro = false) {
  const el = $("#chart");
  const data = rangeData();
  const hasB = data.some((p) => p[4] != null);
  $("#legBench").hidden = !hasB;
  $("#legBenchName").textContent = L("Index ", "Index ") + benchName();
  const rr = data.length > 1 ? rangeReturn(data[0][0], data[data.length - 1][0]) : null;
  $("#rangeRet").innerHTML = rr ? `${state.summary.kind === "savings" ? L("Zins im Zeitraum", "Interest in period") : L("Rendite der Anlagen im Zeitraum", "Investment return in period")} <b class="${rr.twr >= 0 ? "up" : "down"}">${pct(rr.twr * 100)}</b>`
    + (hasB && rr.bench != null ? ` · ${esc(benchName())} <b class="${rr.bench >= 0 ? "up" : "down"}">${pct(rr.bench * 100)}</b>` : "") : "";
  const W = el.clientWidth || 700, H = el.clientHeight || 300;
  const m = { t: 10, r: 12, b: 26, l: 56 };
  if (data.length < 2) {
    if (ttStop) ttStop();
    $("#chartRead").textContent = "";
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><text class="empty-msg" x="${W / 2}" y="${H / 2}" text-anchor="middle">${L("Zu wenig Daten für einen Verlauf", "Not enough data for a chart")}</text></svg>`;
    return;
  }
  const vals = data.flatMap((p) => (p[4] != null ? [p[1], p[2], p[4]] : [p[1], p[2]]));
  let min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.08 || max * 0.1 || 1;
  min = Math.max(0, min - pad); max += pad;
  const ticks = niceTicks(min, max, 4);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const t0 = +new Date(data[0][0]), t1 = +new Date(data[data.length - 1][0]);
  const X = (d) => m.l + ((+new Date(d) - t0) / (t1 - t0 || 1)) * (W - m.l - m.r);
  const Y = (v) => m.t + (1 - (v - y0) / (y1 - y0 || 1)) * (H - m.t - m.b);
  const path = (i) => data.map((p, k) => `${k ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[i]).toFixed(1)}`).join("");
  const bPath = hasB ? data.map((p) => (p[4] == null ? "" : `${X(p[0]).toFixed(1)},${Y(p[4]).toFixed(1)}`))
    .reduce((a, pt, k, arr) => (pt ? a + (k && arr[k - 1] ? "L" : "M") + pt : a), "") : "";
  const area = path(1) + `L${X(data[data.length - 1][0]).toFixed(1)},${Y(y0)}L${X(data[0][0]).toFixed(1)},${Y(y0)}Z`;

  // X-Achse: ~5 Datumslabels
  const spanDays = (t1 - t0) / 864e5;
  const fmt = spanDays > 400 ? { month: "short", year: "2-digit" } : spanDays > 60 ? { month: "short" } : { day: "numeric", month: "short" };
  const xl = [];
  const nX = Math.max(2, Math.min(6, Math.floor((W - m.l) / 110)));
  for (let i = 0; i < nX; i++) {
    const t = t0 + ((t1 - t0) * i) / (nX - 1);
    const anchor = i === 0 ? "start" : i === nX - 1 ? "end" : "middle";
    xl.push(`<text class="axis-label" x="${X(new Date(t)).toFixed(1)}" y="${H - 6}" text-anchor="${anchor}">${new Date(t).toLocaleDateString(LOCALE, fmt)}</text>`);
  }
  const s1 = cssVar("--s1");
  const gap = path(1) + [...data].reverse().map((p) => `L${X(p[0]).toFixed(1)},${Y(p[2]).toFixed(1)}`).join("") + "Z";   // zwischen Wert und Investiert
  const pill = `<g class="pill"><rect y="${H - m.b + 3}" height="21" rx="10.5"/><text y="${H - m.b + 17.5}" text-anchor="middle"></text></g>`;
  el.innerHTML = `<svg class="tt-svg" viewBox="0 0 ${W} ${H}" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="${data.length - 1}" aria-valuenow="${data.length - 1}"
    aria-label="${L("Wertentwicklung des Portfolios: Pfeiltasten wählen den Tag, mit Umschalttaste einen Zeitraum", "Portfolio performance: arrow keys select the day, with Shift a period")}">
    <defs><linearGradient id="gradValue" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="${s1}" stop-opacity=".16"/><stop offset="1" stop-color="${s1}" stop-opacity="0"/>
    </linearGradient>
      <clipPath id="ttClip"><rect id="ttRect" x="${m.l}" y="0" width="0" height="${H - m.b}"/></clipPath>
      <clipPath id="ttAbove"><path d="${path(2)}L${W - m.r},0L${m.l},0Z"/></clipPath>
      <clipPath id="ttBelow"><path d="${path(2)}L${W - m.r},${H}L${m.l},${H}Z"/></clipPath></defs>
    ${ticks.map((t) => `<line class="gridline" x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}"/>
      <text class="axis-label" x="${m.l - 10}" y="${Y(t) + 4}" text-anchor="end">${state.hide ? "" : compact(t)}</text>`).join("")}
    ${xl.join("")}
    <g class="plot${intro ? " intro" : ""}">
      <path class="area" d="${area}"/>
      <g class="tt-fill" clip-path="url(#ttClip)">
        <g class="tt-gap"><path class="gain" clip-path="url(#ttAbove)" d="${gap}"/><path class="lossy" clip-path="url(#ttBelow)" d="${gap}"/></g>
        <path class="tt-span" d="${area}"/>
      </g>
      <path class="l-cost" d="${path(2)}"/>
      ${bPath ? `<path class="l-bench" d="${bPath}"/>` : ""}
      <path class="l-value" d="${path(1)}"/>
    </g>
    <rect class="fog" id="fogL" y="${m.t - 6}" height="${H - m.t - m.b + 6}" x="${m.l}" width="0"/>
    <rect class="fog" id="fogR" y="${m.t - 6}" height="${H - m.t - m.b + 6}" x="${W - m.r}" width="0"/>
    <g class="tt">
      <g class="tt-a"><line class="xhair" y1="${m.t}" y2="${H - m.b}"/><circle class="dot" r="4.5" fill="${s1}"/>${pill}</g>
      <g class="tt-b"><line class="xhair" y1="${m.t}" y2="${H - m.b}"/>
        <circle class="dot dot-c" r="4" fill="${cssVar("--ink-2")}"/>${hasB ? `<circle class="dot dot-i" r="4" fill="${cssVar("--s7")}"/>` : ""}
        <circle class="halo" r="12" fill="${s1}"/><circle class="dot dot-v" r="5.5" fill="${s1}"/>${pill}</g>
    </g>
    <rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent" id="hit"/>
  </svg>`;
  timeTravel(el, { data, W, H, m, X, Y });
}

/* ---------- Zeitreise im Verlauf ----------
   Der Punkt gleitet federnd der Kurve entlang, alles danach (bzw. ausserhalb der Messung) verblasst. Die Zahlen stehen
   an einem festen Platz im Kartenkopf und gehören immer zu einem echten Tag, nur die Bewegung wird interpoliert.
   Maus: überfahren, ziehen = messen. Touch: ein Finger = Tag, zwei Finger = messen. Tastatur: Pfeile, mit Umschalt messen. */
let ttStop = null;
/* Betrag mit rollenden Ziffern: Stellen von rechts zugeordnet, damit Einer Einer bleiben */
function rollTo(el, text) {
  if (el._txt === text) return;
  el._txt = text;
  const chars = [...text], shape = chars.map((c) => (/\d/.test(c) ? "0" : c)).join("");
  if (el._shape !== shape) {
    const old = [...el.querySelectorAll(".reel")].map((r) => r._d).reverse();
    el.textContent = "";
    const reels = [];
    for (const c of chars) {
      if (!/\d/.test(c)) { el.append(c); continue; }
      const r = document.createElement("span"), i = document.createElement("i");
      const z = document.createElement("u");
      r.className = "reel"; z.textContent = "0"; i.textContent = "0\n1\n2\n3\n4\n5\n6\n7\n8\n9";
      r.append(z, i); el.append(r);   // die unsichtbare 0 gibt Breite und Grundlinie vor
      reels.push(r);
    }
    reels.reverse().forEach((r, k) => { r._d = old[k] ?? 0; r.lastChild.style.transform = `translateY(${-10 * r._d}%)`; });
    void el.offsetWidth;   // Ausgangslage übernehmen, damit neue Stellen mitrollen
    el._shape = shape;
  }
  const d = chars.filter((c) => /\d/.test(c));
  el.querySelectorAll(".reel").forEach((r, k) => { r._d = +d[k]; r.lastChild.style.transform = `translateY(${-10 * r._d}%)`; });
}
function timeTravel(el, { data, W, H, m, X, Y }) {
  if (ttStop) ttStop();
  const svg = $("svg", el), hit = $("#hit", el), head = $("#chartHead"), read = $("#chartRead");
  const xs = data.map((p) => X(p[0])), last = xs.length - 1, right = W - m.r;
  const ga = $(".tt-a", el), gb = $(".tt-b", el), clip = $("#ttRect", el), fogL = $("#fogL", el), fogR = $("#fogR", el);
  const hasB = data.some((p) => p[4] != null), flows = !!state.summary.kpis.flows;
  const sum = (v) => amt(v).replace(/&nbsp;/g, "\u00a0");

  /* Anzeige im Kartenkopf */
  read.innerHTML = `<div class="rd-main"><b class="rd-val"></b> <span class="rd-gain"></span></div>
    <div class="rd-sub"><span class="rd-date"></span><span><i class="sw sw-cost"></i><span class="rd-l"></span> <b class="rd-cost"></b></span>${
      hasB ? `<span><i class="sw sw-bench"></i>${esc(benchName())} <b class="rd-bench"></b></span>` : ""}<span class="rd-tip"></span></div>`;
  const R = (c) => $(".rd-" + c, read);
  const costLabel = flows ? L("Einbezahlt", "Paid in") : L("Investiert", "Invested");
  const cls = (n, v) => { n.classList.toggle("up", v >= 0); n.classList.toggle("down", v < 0); };
  let tip = "";
  try { if (!localStorage.getItem("fd-measured")) tip = matchMedia("(hover: hover)").matches ? L("Ziehen misst einen Zeitraum", "Drag to measure a period") : L("Zwei Finger messen einen Zeitraum", "Two fingers measure a period"); } catch {}
  function showDay(i) {
    const p = data[i], gain = p[1] - p[2];
    rollTo(R("val"), sum(p[1])); R("val").className = "rd-val";
    rollTo(R("gain"), signed(gain).replace(/^([+−]?)[^\d•]+/, "$1") + (p[2] > 0 ? ` (${pct((gain / p[2]) * 100)})` : "")); cls(R("gain"), gain);
    R("date").textContent = dateCH(p[0]); R("l").textContent = costLabel; rollTo(R("cost"), sum(p[2]));
    read.classList.remove("measure");
    if (hasB) rollTo(R("bench"), p[4] == null ? "–" : sum(p[4]));
    R("tip").textContent = tip;
    return `${dateCH(p[0])}: ${L("Wert", "Value")} ${sum(p[1])}, ${costLabel} ${sum(p[2])}, ${L("G/V", "P/L")} ${signed(gain)}`;
  }
  function showSpan(i, j) {
    const a = data[i][0], b = data[j][0], gain = rangeGain(state.summary.history, a, b), rr = rangeReturn(a, b), days = dayNum(b) - dayNum(a);
    rollTo(R("val"), signed(gain)); R("val").className = "rd-val"; cls(R("val"), gain);
    rollTo(R("gain"), rr ? pct(rr.twr * 100) : ""); if (rr) cls(R("gain"), rr.twr);
    R("date").textContent = `${dateCH(a)} – ${dateCH(b)} · ${days} ${days === 1 ? L("Tag", "day") : L("Tage", "days")}`;
    read.classList.add("measure");
    if (hasB) rollTo(R("bench"), rr && rr.bench != null ? pct(rr.bench * 100) : "–");
    R("tip").textContent = L("ohne Ein- und Auszahlungen", "excluding deposits and withdrawals");
    svg.classList.toggle("loss", gain < 0);
    return `${R("date").textContent}: ${L("Gewinn", "Gain")} ${signed(gain)}${rr ? `, ${L("Rendite", "Return")} ${pct(rr.twr * 100)}` : ""}`;
  }

  /* Federn: b = gelesener Tag, a = Anfang der Messung */
  const spring = (x) => ({ x, v: 0, to: x });
  const A = spring(m.l), B = spring(right);
  let raf = 0, t0 = 0, on = false, i0 = null, i1 = last, dead = false;
  const step = (s, dt) => { s.v += (300 * (s.to - s.x) - 28 * s.v) * dt; s.x += s.v * dt; return Math.abs(s.to - s.x) < 0.05 && Math.abs(s.v) < 2; };
  const seg = (x) => { let lo = 0, hi = last; while (hi - lo > 1) { const k = (lo + hi) >> 1; xs[k] <= x ? (lo = k) : (hi = k); } return lo; };
  const yAt = (x, c) => {
    const k = seg(x), p = data[k][c], q = data[k + 1][c];
    if (p == null || q == null) return p ?? q;
    return p + (q - p) * Math.min(1, Math.max(0, (x - xs[k]) / (xs[k + 1] - xs[k] || 1)));
  };
  const place = (c, y) => { c.style.visibility = y == null ? "hidden" : ""; if (y != null) c.setAttribute("cy", Y(y).toFixed(2)); };
  const pillAt = (g, x) => {   // Datum an der Achse, innerhalb des Diagramms gehalten
    const n = $(".pill", g), w = n._w || 74;
    n.setAttribute("transform", `translate(${(Math.min(W - w / 2, Math.max(w / 2, x)) - x).toFixed(1)},0)`);
  };
  const setPill = (g, i) => {
    const n = $(".pill", g), t = $("text", n);
    t.textContent = dateCH(data[i][0]);
    n._w = Math.ceil(t.getComputedTextLength()) + 16;
    const r = $("rect", n); r.setAttribute("width", n._w); r.setAttribute("x", -n._w / 2);
  };
  function draw() {
    const clamp = (x) => Math.min(xs[last], Math.max(xs[0], x)), a = clamp(A.x), b = clamp(B.x), two = i0 != null;
    const l = two ? Math.min(a, b) : xs[0], r = two ? Math.max(a, b) : b;
    clip.setAttribute("x", (l - (two ? 0 : 2)).toFixed(2)); clip.setAttribute("width", Math.max(0, r - l + (two ? 0 : 2)).toFixed(2));
    fogL.setAttribute("width", Math.max(0, l - m.l).toFixed(2));
    fogR.setAttribute("x", r.toFixed(2)); fogR.setAttribute("width", Math.max(0, right + 8 - r).toFixed(2));
    gb.setAttribute("transform", `translate(${b.toFixed(2)},0)`); pillAt(gb, b);
    place($(".dot-v", gb), yAt(b, 1)); place($(".halo", gb), yAt(b, 1)); place($(".dot-c", gb), yAt(b, 2));
    if (hasB) place($(".dot-i", gb), yAt(b, 4));
    if (two) { ga.setAttribute("transform", `translate(${a.toFixed(2)},0)`); pillAt(ga, a); place($(".dot", ga), yAt(a, 1)); }
  }
  function frame(now) {
    raf = 0;
    if (dead) return;
    let dt = Math.min(0.05, Math.max(0.004, (now - t0) / 1000)), rest = true;   // der erste Zeitstempel kann vor t0 liegen
    t0 = now;
    while (dt > 0) { const h = Math.min(dt, 0.004); rest = step(A, h) & step(B, h); dt -= h; }
    if (rest) { A.x = A.to; B.x = B.to; A.v = B.v = 0; }
    draw();
    if (!rest) raf = requestAnimationFrame(frame);
  }
  const run = () => {
    if (reduceMotion()) { A.x = A.to; B.x = B.to; return draw(); }
    if (!raf) { t0 = performance.now(); raf = requestAnimationFrame(frame); }
  };
  let shown = "";
  function update(jump) {
    B.to = xs[i1]; if (i0 != null) A.to = xs[i0];
    if (jump) { B.x = B.to; B.v = 0; }
    if (!on) { on = true; svg.classList.add("on"); head.classList.add("reading"); }
    const two = i0 != null && i0 !== i1, key = (two ? i0 : "") + "/" + i1;
    svg.classList.toggle("two", two);
    if (shown !== key) {
      shown = key;
      setPill(gb, i1); if (two) setPill(ga, i0);
      svg.setAttribute("aria-valuenow", i1);
      svg.setAttribute("aria-valuetext", two ? showSpan(Math.min(i0, i1), Math.max(i0, i1)) : showDay(i1));
      if (two && tip) { tip = ""; try { localStorage.setItem("fd-measured", "1"); } catch {} }
    }
    run();
  }
  function start(i) { i0 = i; A.to = A.x = xs[i]; A.v = 0; }
  function leave() {
    if (!on) return;
    on = false; i0 = null; shown = "";
    svg.classList.remove("on", "two", "loss"); head.classList.remove("reading");
    B.to = right; run();   // zurück in die Gegenwart, während alles ausblendet
  }
  ttStop = () => { dead = true; cancelAnimationFrame(raf); head.classList.remove("reading"); };

  /* Zeiger */
  const fingers = new Map();
  let drag = null, held = false;
  const near = (ev) => {
    const rect = svg.getBoundingClientRect(), px = ((ev.clientX - rect.left) / rect.width) * W, k = seg(px);
    return Math.abs(xs[k] - px) <= Math.abs(xs[k + 1] - px) ? k : k + 1;
  };
  hit.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse" && ev.button) return;
    const i = near(ev), jump = !on && !raf;
    fingers.set(ev.pointerId, i); held = false;
    if (ev.pointerType === "touch") {
      const f = [...fingers.values()];
      if (f.length === 2) start(f[0]); else if (f.length === 1) i0 = null;
    } else { hit.setPointerCapture(ev.pointerId); i0 = null; drag = { i, x: ev.clientX }; }
    i1 = i; update(jump);
  });
  hit.addEventListener("pointermove", (ev) => {
    const i = near(ev), jump = !on && !raf;
    if (ev.pointerType === "touch") {
      if (!fingers.has(ev.pointerId)) return;
      fingers.set(ev.pointerId, i);
      const f = [...fingers.values()];
      if (f.length >= 2) { i0 = f[0]; i1 = f[1]; } else i1 = i;
    } else {
      if (held) return;   // Messung bleibt stehen, bis die Maus das Diagramm verlässt oder klickt
      if (drag && i0 == null && Math.abs(ev.clientX - drag.x) > 4) start(drag.i);
      i1 = i;
    }
    update(jump);
  });
  const up = (ev) => {
    fingers.delete(ev.pointerId);
    if (ev.pointerType === "touch") { if (!fingers.size) leave(); else { i0 = null; i1 = [...fingers.values()][0]; update(); } return; }
    held = !!drag && i0 != null && i0 !== i1; if (!held) i0 = null;
    drag = null;
    if (ev.type === "pointercancel") leave();
  };
  hit.addEventListener("pointerup", up);
  hit.addEventListener("pointercancel", up);
  hit.addEventListener("pointerleave", (ev) => { if (ev.pointerType !== "touch" && !drag) { held = false; leave(); } });

  /* Tastatur */
  svg.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && on) { held = false; drag = null; leave(); return; }
    const big = Math.max(1, Math.round(last / 12));
    const to = { ArrowLeft: i1 - 1, ArrowRight: i1 + 1, ArrowDown: i1 - 1, ArrowUp: i1 + 1, PageDown: i1 - big, PageUp: i1 + big, Home: 0, End: last }[ev.key];
    if (to == null || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    ev.preventDefault();
    const jump = !on && !raf;
    if (ev.shiftKey) { if (i0 == null) start(i1); } else i0 = null;
    held = false; i1 = Math.max(0, Math.min(last, to)); update(jump);
  });
  svg.addEventListener("blur", () => { if (!drag && !hit.matches(":hover")) leave(); });
  svg.setAttribute("aria-valuetext", showDay(last));   // füllt die Anzeige, damit ihr Platz reserviert ist
}

/* ---------- Gesamtübersicht über alle Portfolios ---------- */
/* Summe der eingeblendeten Portfolios im Format von /api/summary, damit Kennzahlen und Verlauf dieselben
   Darstellungen nutzen. Der Server liefert den Verlauf je Portfolio, so rechnet der Browser beim Umschalten sofort. */
/* Ausgeblendete Töpfe (Sparkonten): ihr Geld zählt weder zum Wert noch zum eingezahlten Geld, der Gewinn bleibt. */
const potsOff = (p) => (p.pots || []).filter((t) => t.hidden);
const potCut = (p) => potsOff(p).reduce((a, t) => a + (t.amount || 0), 0);
function totalSummary() {
  const o = state.overview, vis = o.portfolios.filter((p) => !p.hidden);
  const sum = (f) => vis.reduce((a, p) => a + (p[f] || 0), 0);
  const cut = vis.reduce((a, p) => a + potCut(p), 0);
  const value = sum("value") - cut, cost = sum("cost") - cut, gain = sum("gain");
  const days = vis.filter((p) => p.day != null);
  const day = days.length ? days.reduce((a, p) => a + p.day, 0) : null;
  const history = [];
  const n = o.portfolios[0]?.hist_value.length || 0;
  const t0 = Date.parse(o.start + "T00:00:00Z");
  for (let i = 0; i < n; i++) {
    let v = 0, c = 0, f = 0;
    for (const p of vis) {
      const off = potsOff(p).reduce((a, t) => a + (t.hist[i] || 0), 0);
      const offPrev = i ? potsOff(p).reduce((a, t) => a + (t.hist[i - 1] || 0), 0) : 0;
      v += (p.hist_value[i] || 0) - off; c += (p.hist_cost[i] || 0) - off;
      // Geld, das in einen ausgeblendeten Topf wandert, verlässt die Gesamtzahl wie eine Auszahlung
      f += ((p.hist_flow || [])[i] || 0) - (off - offPrev);
    }
    if (!history.length && !v && !c) continue;          // vor dem ersten eingeblendeten Portfolio
    history.push([new Date(t0 + i * 864e5).toISOString().slice(0, 10), Math.round(v * 100) / 100, Math.round(c * 100) / 100,
      Math.round(f * 100) / 100]);
  }
  if (history.length) history[history.length - 1][1] = Math.round(value * 100) / 100;
  return {
    kind: "total", title: o.title, base: o.base, last_refresh: o.prices_at, history, benchmark: o.benchmark,
    holdings: [], fx_missing: [], basis_missing: [], invalid_tx: 0, sources: [], pots: null, accounts3a: null,
    kpis: {
      value, cost, gain, gain_pct: cost > 0 ? (gain / cost) * 100 : null, flows: null,
      fees: sum("fees"), account_fees: sum("account_fees"), dividends: sum("dividends"), interest: sum("interest"),
      taxes: sum("taxes"), realized: sum("realized"), count: sum("count"),
      day_change: day, day_change_pct: day != null && value - day > 0 ? (day / (value - day)) * 100 : null,
    },
  };
}
function renderTotalList() {
  const o = state.overview, value = state.summary.kpis.value;
  const net = (p) => (p.value || 0) - potCut(p);
  const kindChip = (p) => (p.kind === "3a" ? '<span class="pf-kind">3a</span>' : p.kind === "savings" ? `<span class="pf-kind">${L("Spar", "Save")}</span>` : "");
  const list = [...o.portfolios].sort((a, b) => net(b) - net(a));
  const color = (p) => slotColor(o.portfolios.indexOf(p) % 8);
  const vis = list.filter((p) => !p.hidden && net(p) > 0);
  const stack = vis.map((p) => `<div style="flex:${net(p)};background:${color(p)}" title="${esc(p.name)} ${num((net(p) / value) * 100, 1)} %"></div>`).join("");
  const potRows = (p) => (p.pots || []).map((t) => `<div class="alloc-row tot-row tot-pot${t.hidden || p.hidden ? " off" : ""}">
      <label class="switch small" title="${t.hidden ? L("Topf in der Gesamtzahl einblenden", "Include pot in the total") : L("Topf aus der Gesamtzahl ausblenden", "Exclude pot from the total")}">
        <input type="checkbox" data-pot="${t.id}" ${t.hidden ? "" : "checked"} ${p.hidden ? "disabled" : ""} aria-label="${esc(t.name)}: ${L("in der Gesamtzahl", "in the total")}"><span></span></label>
      <i></i>
      <span class="nm">${esc(t.name)}<small>${L("Topf", "Pot")}</small></span>
      <span class="pc"><small>${amt(t.amount, null, { dec: 0 })}</small></span>
    </div>`).join("");
  const rows = list.map((p) => `<div class="alloc-row tot-row${p.hidden ? " off" : ""}">
      <label class="switch" title="${p.hidden ? L("In der Gesamtzahl einblenden", "Include in the total") : L("Aus der Gesamtzahl ausblenden", "Exclude from the total")}">
        <input type="checkbox" data-tot="${p.id}" ${p.hidden ? "" : "checked"} aria-label="${esc(p.name)}: ${L("in der Gesamtzahl", "in the total")}"><span></span></label>
      <i style="background:${color(p)}"></i>
      <button class="nm link" data-open="${p.id}" title="${L("Portfolio öffnen", "Open portfolio")}">${esc(p.name)}${kindChip(p)}<small class="${p.gain >= 0 ? "up" : "down"}">${signed(p.gain || 0)}${p.cost > 0 ? ` (${pct((p.gain / p.cost) * 100)})` : ""}</small></button>
      <span class="pc">${p.hidden || !value ? "–" : num((net(p) / value) * 100, 1) + " %"}<small>${amt(net(p), null, { dec: 0 })}</small></span>
    </div>` + potRows(p)).join("");
  $("#alloc").innerHTML = (vis.length ? `<div class="stack" role="img" aria-label="${L("Aufteilung nach Portfolio", "Allocation by portfolio")}">${stack}</div>` : "")
    + `<div class="alloc-list">${rows}</div>`;
  for (const cb of $("#alloc").querySelectorAll("[data-tot]")) cb.onchange = () => toggleTotal(Number(cb.dataset.tot), cb.checked);
  for (const cb of $("#alloc").querySelectorAll("[data-pot]")) cb.onchange = () => togglePot(Number(cb.dataset.pot), cb.checked);
  for (const b of $("#alloc").querySelectorAll("[data-open]")) b.onclick = () => switchPortfolio(Number(b.dataset.open));
}
async function saveTotal() {
  const pf = state.overview.portfolios;
  state.summary = totalSummary();
  render();
  try {
    await api("/api/overview/hidden", { method: "POST", body: { hidden: pf.filter((x) => x.hidden).map((x) => x.id),
      pots: pf.flatMap((x) => potsOff(x).map((t) => t.id)) } });
  } catch (e) { toast(e.message); }
}
function toggleTotal(id, on) {
  const p = state.overview.portfolios.find((x) => x.id === id);
  if (p) { p.hidden = !on; saveTotal(); }
}
function togglePot(id, on) {
  const t = state.overview.portfolios.flatMap((x) => x.pots || []).find((x) => x.id === id);
  if (t) { t.hidden = !on; saveTotal(); }
}

/* ---------- Rendite (zeitgewichtet und geldgewichtet/XIRR), Vergleichsindex, Erträge ---------- */
/* Berechnungen in perf.js (perfOf, incomeBuckets) */
/* Rendite eines Zeitraums des Verlaufs (für die Auswahl 1M … Max über dem Diagramm) */
function rangeReturn(from, to) {
  const s = state.summary, pf = state.perf;
  if (!pf) return null;
  const b = pf.P ? pf.P(from) : null, e = pf.P ? pf.P(to) : null;
  return { twr: rangeTwr(s.history, pf.daily, from, to), bench: b && e ? e / b - 1 : null };
}
function benchName() {
  const b = state.summary.kind === "savings" ? null : state.summary.benchmark;
  return b && b.ticker ? b.ticker : "";
}
/* Erklärung, warum sich die Prozentzahlen auf der Seite unterscheiden – mit den Zahlen des Portfolios */
function perfWhy(s, pf, pa) {
  const k = s.kpis, f = k.flows, gp = f ? k.gain_total_pct : k.gain_pct;
  const row = (name, v, text) => (v == null || !isFinite(v) ? "" : `<div><dt>${name} <b class="${v >= 0 ? "up" : "down"}">${pct(v)}</b></dt><dd>${text}</dd></div>`);
  const mwr = pa ? pf.mwr : pf.mwrTot, twr = pa ? pf.twrPa : pf.twr;
  return `<dl>${row(f ? L("Gewinn seit Beginn", "Gain since start") : L("Gewinn / Verlust", "Profit / loss"), gp,
      f ? L("Gewinn im Verhältnis zum selbst einbezahlten Geld, über die ganze Zeit und nicht pro Jahr.", "Gain relative to the money you paid in, over the whole time and not per year.")
        : L("Gewinn der offenen Positionen im Verhältnis zum investierten Geld, über die ganze Zeit und nicht pro Jahr.", "Gain of the open holdings relative to the money invested, over the whole time and not per year."))}
    ${row(pa ? L("Deine Rendite pro Jahr", "Your return per year") : L("Deine Rendite seit Beginn", "Your return since start"), mwr == null ? null : mwr * 100,
      L("Zu welchem Zinssatz hätte dein Geld arbeiten müssen, damit bei denselben Ein- und Auszahlungen der heutige Wert entsteht? Grosse Beträge und lange Zeiträume zählen mehr.",
        "The interest rate your money would have needed to reach today's value with the same payments. Large amounts and long periods count more."))}
    ${row(pa ? L("Rendite der Anlagen pro Jahr", "Investment return per year") : L("Rendite der Anlagen seit Beginn", "Investment return since start"), twr * 100,
      L("Jeder Tag zählt gleich viel, egal wie viel Geld gerade investiert war. So rechnen Fonds und Indizes. Über dem Verlauf steht dieselbe Rendite für den gewählten Zeitraum, dort nicht pro Jahr.",
        "Every day counts the same, no matter how much money was invested. Funds and indices are measured this way. Above the chart you see the same return for the selected period, not per year."))}
      <div><dt>${L("Tabelle «Pro Jahr»", "“Per year” table")}</dt><dd>${L("«Gewinn» ist die Wertveränderung im Jahr ohne Ein- und Auszahlungen, «Rendite» die Rendite der Anlagen in diesem Jahr.",
        "“Gain” is the change in value during the year without deposits and withdrawals, “Return” is the investment return in that year.")}</dd></div></dl>
    <p>${L("Die Zahlen können verschiedene Vorzeichen haben: Fallen die Kurse am Anfang, als erst wenig investiert war, drückt das die Rendite der Anlagen stark. Dein Gewinn hängt vor allem davon ab, wie sich die später investierten, grösseren Beträge entwickelt haben.",
      "The figures may have different signs: if prices fall early on, when little was invested, that weighs heavily on the investment return. Your gain mostly depends on how the larger amounts invested later performed.")}</p>`;
}
function renderPerf(s) {
  if (s.kind === "savings") { $("#perfWhy").hidden = true; $("#perfStats").innerHTML = ""; renderIncome(); $("#perfCard").hidden = false; return; }
  const pf = state.perf;
  const card = $("#perfCard");
  const tiles = [];
  const pa = pf && pf.days >= 365;
  const since = pf ? L(`seit ${dateCH(pf.first)}`, `since ${dateCH(pf.first)}`) : "";
  const tile = (label, v, hint, cls = "") => `<div class="perf-tile ${cls}"><span class="label">${label}</span>
    <b class="${v == null ? "" : v >= 0 ? "up" : "down"}">${v == null ? "–" : pct(v * 100)}</b><small>${hint}</small></div>`;
  if (pf) {
    // Hauptzahl ist die persönliche Rendite: Sie passt zum Gewinn in Franken. Die übrigen erklärt «Warum …?» darunter.
    tiles.push(tile(pa ? L("Deine Rendite pro Jahr", "Your return per year") : L("Deine Rendite seit Beginn", "Your return since start"),
      pa ? pf.mwr : pf.mwrTot, L(`${since}, berücksichtigt, wann du wie viel investiert hast (XIRR)`, `${since}, accounts for when and how much you invested (XIRR)`), "main"));
    tiles.push(tile(pa ? L("Rendite der Anlagen pro Jahr", "Investment return per year") : L("Rendite der Anlagen seit Beginn", "Investment return since start"),
      pa ? pf.twrPa : pf.twr, L("ohne Einfluss von Ein- und Auszahlungen, vergleichbar mit Fonds und Index", "without the effect of deposits and withdrawals, comparable with funds and indices")
        + (pa ? ` · ${L("gesamt", "total")} ${pct(pf.twr * 100)}` : "")));
    const bn = benchName();
    if (pf.line) {
      const v = s.history[s.history.length - 1][1], bv = pf.line[pf.line.length - 1], diff = v - bv;
      const bpa = pf.bDays >= 365;
      const cmp = pf.bMwr != null && pf.ownMwr != null && bpa
        && (pf.bMwr > pf.mwr) === (diff < 0)     // nur eine Zahl als «deine» Rendite: der Vergleich gilt der Kachel links
        ? L(` Im Index wären es ${pct(pf.bMwr * 100)} pro Jahr statt deiner ${pct(pf.mwr * 100)}.`,
          ` In the index it would be ${pct(pf.bMwr * 100)} per year instead of your ${pct(pf.mwr * 100)}.`) : "";
      const savings = (s.kind === "total" && state.overview.portfolios.some((p) => !p.hidden && p.kind === "savings"));
      tiles.push(tile(`${L("Index", "Index")} ${esc(bn)}${bpa ? L(" pro Jahr", " per year") : ""}`, bpa && pf.bPa != null ? pf.bPa : pf.bTot,
        L(`Dieselben Ein- und Auszahlungen an denselben Tagen im Index ergäben heute ${amt(bv, null, { dec: 0 })} statt ${amt(v, null, { dec: 0 })} – du liegst ${diff >= 0 ? "vorne" : "zurück"} (${signed(diff)}).`,
          `The same payments on the same days in the index would be worth ${amt(bv, null, { dec: 0 })} today instead of ${amt(v, null, { dec: 0 })} – you are ${diff >= 0 ? "ahead" : "behind"} (${signed(diff)}).`)
        + cmp + (savings ? L(" Sparkonten zählen mit, als läge ihr Geld im Index – im Reiter «Gesamt» ausblenden, um nur Anlagen zu vergleichen.",
          " Savings accounts are included as if their money were in the index – hide them in the “Total” tab to compare investments only.") : ""),
        "bench"));
    } else if (bn) {
      const err = s.benchmark && s.benchmark.error;
      tiles.push(`<div class="perf-tile bench"><span class="label">${L("Index", "Index")} ${esc(bn)}</span><b>–</b><small>${err
        ? esc(L("Kurse nicht gefunden – Ticker in den Einstellungen prüfen.", "Prices not found – check the ticker in the settings."))
        : esc(L("Kurse werden geladen …", "Loading prices …"))}</small></div>`);
    } else {
      tiles.push(`<div class="perf-tile bench muted"><span class="label">${L("Vergleichsindex", "Benchmark")}</span><b>–</b><small><a href="#/einstellungen/allgemein">${L("In den Einstellungen wählen", "Choose in the settings")}</a>, ${L("z.B. einen Welt-ETF", "e.g. a world ETF")}</small></div>`);
    }
  }
  $("#perfStats").innerHTML = tiles.join("") || `<p class="hint">${L("Zu wenig Daten für eine Rendite.", "Not enough data for a return.")}</p>`;
  $("#perfWhy").hidden = !pf;
  if (pf) $("#perfWhyBody").innerHTML = perfWhy(s, pf, pa);
  const yrs = pf ? [...pf.years].reverse() : [];
  $("#thBench").hidden = !(pf && pf.line);
  $("#thBench").textContent = benchName() || L("Index", "Index");
  $("#perfYears tbody").innerHTML = yrs.map((y) => {
    const note = y.partialStart ? L(`ab ${dateCH(y.from)}`, `from ${dateCH(y.from)}`) : y.partialEnd ? L(`bis ${dateCH(y.to)}`, `to ${dateCH(y.to)}`) : "";
    return `<tr><td>${y.y}${note ? `<small class="sub">${note}</small>` : ""}</td>
      <td class="num ${y.gain >= 0 ? "up" : "down"}">${signed(y.gain)}</td>
      <td class="num ${y.twr >= 0 ? "up" : "down"}">${pct(y.twr * 100)}</td>
      ${pf.line ? `<td class="num muted">${y.bench == null ? "–" : pct(y.bench * 100)}</td>` : ""}</tr>`;
  }).join("") || `<tr><td colspan="4" class="hint">–</td></tr>`;
  renderIncome();
  card.hidden = false;
}

/* Erträge (Dividenden, Zinsen) pro Monat bzw. Jahr als Säulen */
function incomeData() {
  const s = state.summary;
  if (s.kind !== "total") return s.income || [];
  const m = new Map();
  for (const p of state.overview.portfolios) if (!p.hidden) for (const [k, d, i] of p.income || []) {
    const e = m.get(k) || [0, 0]; e[0] += d; e[1] += i; m.set(k, e);
  }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => [k, v[0], v[1]]);
}
function renderIncome() {
  const el = $("#incChart");
  const inc = incomeData();
  let g = state.incGran || "M";
  let data = incomeBuckets(inc, g);
  // Monate zeigen die letzten 24 Monate – liegen alle Erträge weiter zurück, gleich die Jahre zeigen
  if (!state.incGran && !data.some((r) => r[1] || r[2])) { g = "Y"; data = incomeBuckets(inc, g); }
  for (const b of document.querySelectorAll("#incSeg button")) { b.classList.toggle("on", b.dataset.g === g); b.setAttribute("aria-pressed", b.dataset.g === g); }
  const sum = (rows) => rows.reduce((a, r) => a + r[1] + r[2], 0);
  if (!data.length || !data.some((r) => r[1] || r[2])) {
    el.innerHTML = `<p class="hint inc-empty">${L("Noch keine Dividenden oder Zinsen.", "No dividends or interest yet.")}</p>`;
    $("#incHint").textContent = "";
    return;
  }
  const W = el.clientWidth || 400, H = el.clientHeight || 200;
  const m = { t: 8, r: 6, b: 24, l: 48 };
  const pos = data.map((r) => Math.max(0, r[1]) + Math.max(0, r[2])), neg = data.map((r) => Math.min(0, r[1]) + Math.min(0, r[2]));
  const ticks = niceTicks(Math.min(0, ...neg), Math.max(1, ...pos), 3);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const Y = (v) => m.t + (1 - (v - y0) / (y1 - y0 || 1)) * (H - m.t - m.b);
  const bw = (W - m.l - m.r) / data.length, w = Math.max(2, Math.min(28, bw * 0.68));
  const X = (k) => m.l + bw * k + (bw - w) / 2;
  const cD = slotColor(2), cI = slotColor(3);
  const bars = data.map((r, k) => {
    let up = 0, dn = 0, out = "";
    for (const [v, c] of [[r[1], cD], [r[2], cI]]) {
      if (v > 0) { out += `<rect x="${X(k).toFixed(1)}" y="${Y(up + v).toFixed(1)}" width="${w.toFixed(1)}" height="${(Y(up) - Y(up + v)).toFixed(1)}" rx="2" fill="${c}"/>`; up += v; }
      else if (v < 0) { out += `<rect x="${X(k).toFixed(1)}" y="${Y(dn).toFixed(1)}" width="${w.toFixed(1)}" height="${(Y(dn + v) - Y(dn)).toFixed(1)}" rx="2" fill="${c}" opacity=".55"/>`; dn += v; }
    }
    return out;
  }).join("");
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor((W - m.l) / 54))));
  const lab = (key) => (g === "Y" ? key : new Date(key + "-01T00:00:00").toLocaleDateString(LOCALE, { month: "short", year: "2-digit" }));
  const xl = data.map((r, k) => (data.length - 1 - k) % every === 0
    ? `<text class="axis-label" x="${(X(k) + w / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${lab(r[0])}</text>` : "").join("");
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Erträge pro Zeitraum", "Income per period")}">
    ${ticks.map((t) => `<line class="gridline${t === 0 ? " zero" : ""}" x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}"/>
      <text class="axis-label" x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end">${state.hide ? "" : compact(t)}</text>`).join("")}
    ${bars}${xl}
    <rect class="inc-hover" id="incHover" y="${m.t}" height="${H - m.t - m.b}" width="${bw.toFixed(1)}" style="display:none"/>
    <rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent" id="incHit"/>
  </svg>`;
  const hit = $("#incHit", el), tip = $("#tip"), hov = $("#incHover", el);
  const move = (ev) => {
    const rect = el.getBoundingClientRect();
    const px = ((ev.clientX - rect.left) / rect.width) * W;
    const k = Math.max(0, Math.min(data.length - 1, Math.floor((px - m.l) / bw)));
    const r = data[k];
    hov.style.display = ""; hov.setAttribute("x", (m.l + bw * k).toFixed(1));
    tip.innerHTML = `<div class="d">${g === "Y" ? r[0] : new Date(r[0] + "-01T00:00:00").toLocaleDateString(LOCALE, { month: "long", year: "numeric" })}</div>
      <div class="r"><span><i class="sq sq-div"></i>${L("Dividenden", "Dividends")}</span><b>${amt(r[1])}</b></div>
      <div class="r"><span><i class="sq sq-int"></i>${L("Zinsen", "Interest")}</span><b>${amt(r[2])}</b></div>`;
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = (ev.clientX + 16 + tw > window.innerWidth ? ev.clientX - tw - 16 : ev.clientX + 16) + "px";
    tip.style.top = Math.max(8, ev.clientY - 40) + "px";
  };
  hit.addEventListener("pointermove", move);
  hit.addEventListener("pointerdown", move);
  hit.addEventListener("pointerleave", () => { hov.style.display = "none"; tip.hidden = true; });
  // Zusammenfassung: letzte 12 Monate und gesamt
  const now = new Date(), from = `${now.getFullYear() - 1}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const last12 = sum(inc.filter((r) => r[0] > from)), total = sum(inc);
  $("#incHint").textContent = L(`Letzte 12 Monate ${amt(last12)} (Ø ${amt(last12 / 12)} pro Monat) · seit Beginn ${amt(total)} · nach Quellen- bzw. Verrechnungssteuer`,
    `Last 12 months ${amt(last12)} (avg. ${amt(last12 / 12)} per month) · since start ${amt(total)} · after withholding tax`);
}
$("#incSeg").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  state.incGran = b.dataset.g;
  renderIncome();
};

/* ---------- Nettovermögen (nur im Reiter «Gesamt») ---------- */
const NET_CATS = () => ({ pension: L("Pensionskasse", "Pension fund"), property: L("Immobilie", "Property"), cash: L("Bargeld / Konto", "Cash / account"),
  vehicle: L("Fahrzeug", "Vehicle"), other: L("Sonstiges", "Other"), mortgage: L("Hypothek", "Mortgage"), loan: L("Kredit", "Loan"), debt: L("Schulden", "Debt") });
/* Nettovermögen, sobald weitere Posten erfasst sind (sonst null: dann ist es der Gesamtwert der Portfolios) */
function netWorth() {
  const nw = state.overview?.networth;
  if (!nw || !nw.items.length) return null;
  return { assets: nw.assets, debts: nw.debts, total: (state.summary.kpis.value || 0) + nw.assets - nw.debts };
}
function renderNet() {
  const nw = state.overview.networth || { items: [], assets: 0, debts: 0 };
  const cats = NET_CATS();
  const row = (it) => {
    const ch = it.prev != null ? it.value - it.prev : null;
    const chg = ch ? `<small class="${(it.debt ? -ch : ch) >= 0 ? "up" : "down"}">${(it.debt ? -ch : ch) >= 0 ? "+" : "−"}${amt(Math.abs(ch), null, { dec: 0 })} ${L("seit", "since")} ${dateCH(it.prev_date)}</small>` : "";
    return `<button class="net-row${it.debt ? " debt" : ""}" data-net="${it.id}" title="${L("Bearbeiten oder neuen Stand erfassen", "Edit or record a new balance")}">
      <span class="nm">${esc(it.name)}<small>${esc(cats[it.category] || it.category)} · ${L("Stand", "as of")} ${it.date ? dateCH(it.date) : "–"}</small></span>
      <span class="pc">${it.debt ? "−" : ""}${amt(it.value, null, { dec: 0 })}${chg}</span></button>`;
  };
  const assets = nw.items.filter((i) => !i.debt), debts = nw.items.filter((i) => i.debt);
  $("#netBody").innerHTML = (nw.items.length ? `<div class="net-list">${assets.map(row).join("")}${debts.map(row).join("")}</div>`
      : `<p class="hint">${L("Noch keine Posten. Erfasse z.B. dein Pensionskassen-Guthaben (steht auf dem Vorsorgeausweis), eine Immobilie oder deine Hypothek.",
        "No items yet. Add e.g. your pension fund balance (see your pension statement), a property or your mortgage.")}</p>`);
  for (const b of $("#netBody").querySelectorAll("[data-net]")) b.onclick = () => openNet(Number(b.dataset.net));
}
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
let netEdit = null;
function netHint() {
  const debt = ["mortgage", "loan", "debt"].includes($("#netCat").value);
  $("#netValueHint").textContent = debt ? L("Schuld als positiven Betrag eintragen – sie wird abgezogen.", "Enter the debt as a positive amount – it is subtracted.")
    : L("Aktueller Wert, z.B. Guthaben laut Vorsorgeausweis oder Schätzwert.", "Current value, e.g. balance on your pension statement or an estimate.");
}
function openNet(id = null) {
  const it = id ? (state.overview?.networth?.items || state.netItems || []).find((x) => x.id === id) : null;
  netEdit = it;
  $("#netTitle").textContent = it ? it.name : L("Neuer Posten", "New item");
  $("#netName").value = it ? it.name : "";
  $("#netCat").value = it ? it.category : "pension";
  $("#netValue").value = it ? it.value : "";
  $("#netDate").value = todayIso();
  $("#netDate").dataset.init = todayIso();
  $("#netDelete").hidden = !it;
  $("#netErr").hidden = true;
  const hist = $("#netHist");
  hist.hidden = !it;
  if (it) {
    hist.innerHTML = `<span class="label">${L("Bisherige Stände", "Previous balances")}</span>` + [...it.values].reverse().map((v) => `<div class="net-hrow">
      <span>${dateCH(v.date)}</span><b>${amt(v.value)}</b>${it.values.length > 1 ? `<button class="btn icon small" data-vdel="${v.id}" title="${L("Stand löschen", "Delete balance")}" aria-label="${L("Stand löschen", "Delete balance")}">✕</button>` : "<span></span>"}</div>`).join("")
      + `<p class="hint">${L("Ein neuer Betrag wird als Stand am gewählten Datum gespeichert, die bisherigen bleiben erhalten.", "A new amount is saved as a balance on the chosen date; previous ones are kept.")}</p>`;
    for (const b of hist.querySelectorAll("[data-vdel]")) b.onclick = () => netCall("/api/networth/value/delete", { value_id: Number(b.dataset.vdel) }, "reopen");
  }
  netHint();
  $("#dlgNet").showModal();
}
async function netCall(path, body, keepOpen = false) {
  try {
    const r = await api(path, { method: "POST", body });
    if (state.overview) state.overview.networth = r.networth;
    state.netItems = r.networth.items;
    if (!keepOpen) $("#dlgNet").close();
    else if (keepOpen === "reopen" && netEdit) { const it = r.networth.items.find((x) => x.id === netEdit.id); if (it) { $("#dlgNet").close(); openNet(it.id); } }
    if (!state.total && r.networth.items.length) { state.total = true; try { localStorage.setItem("fd-total", "1"); } catch {} location.hash = ""; await load(); }
    else if (state.total && state.summary) { if (!r.networth.items.length && state.portfolios.length < 2) { state.total = false; await load(); } else render(); }
    return r;
  } catch (e) { $("#netErr").textContent = e.message; $("#netErr").hidden = false; }
}
$("#netCat").onchange = netHint;
$("#btnNetNew").onclick = () => openNet();
$("#netSave").onclick = async () => {
  const name = $("#netName").value.trim(), category = $("#netCat").value, value = Number($("#netValue").value), date = $("#netDate").value;
  const fail = (m) => { $("#netErr").textContent = m; $("#netErr").hidden = false; };
  if (!name) return fail(L("Bitte einen Namen eingeben.", "Please enter a name."));
  if ($("#netValue").value === "" || !(value >= 0)) return fail(L("Bitte einen Betrag (0 oder mehr) eingeben.", "Please enter an amount (0 or more)."));
  if (!date) return fail(L("Bitte ein Datum wählen.", "Please choose a date."));
  if (!netEdit) return netCall("/api/networth", { name, category, value, date });
  const it = netEdit;
  if (name !== it.name || category !== it.category) {
    const r = await netCall("/api/networth/update", { id: it.id, name, category }, true);
    if (!r) return;
  }
  if (value !== it.value || date !== $("#netDate").dataset.init) await netCall("/api/networth/value", { id: it.id, value, date });
  else $("#dlgNet").close();
};
$("#netDelete").onclick = async () => {
  if (!netEdit) return;
  if (!(await confirmDialog(L(`«${netEdit.name}» löschen?`, `Delete “${netEdit.name}”?`), L("Der Posten und alle seine Stände werden gelöscht.", "The item and all its balances will be deleted.")))) return;
  netCall("/api/networth/delete", { id: netEdit.id });
};

/* ---------- Aufteilung ---------- */
function renderAlloc(s) {
  assignColors(s.holdings);
  const hs = s.holdings.filter((h) => h.quantity > 0 && h.value > 0);
  if (!hs.length) { $("#alloc").innerHTML = `<p class="hint">${L("Keine offenen Positionen.", "No open positions.")}</p>`; return; }
  const stack = hs.map((h) => `<div style="flex:${h.weight};background:${colorOf(h)}" title="${esc(h.is_account ? h.name : h.is_cash ? L("Kontoguthaben", "Cash balance") : titleOf(h))} ${num(h.weight, 1)} %"></div>`).join("");
  const rows = hs.map((h) => `<div class="alloc-row">
      <i style="background:${colorOf(h)}"></i>
      <span class="nm" title="${esc(h.name || h.symbol)}">${h.is_account ? esc(h.name) : h.is_cash ? esc(L("Kontoguthaben", "Cash balance"))
        : isIsin(h.symbol) ? esc(titleOf(h)) : `${esc(h.symbol)}<small>${esc(h.name !== h.symbol ? h.name : "")}</small>`}</span>
      <span class="pc">${num(h.weight, 1)} %<small>${amt(h.value, null, { dec: 0 })}</small></span>
    </div>`).join("");
  const byClass = {};
  hs.forEach((h) => (byClass[h.asset_class] = (byClass[h.asset_class] || 0) + h.weight));
  const chips = Object.entries(byClass).sort((a, b) => b[1] - a[1])
    .map(([c, w]) => `<span class="chip">${esc(className(c))} <b>${num(w, 1)} %</b></span>`).join("");
  $("#alloc").innerHTML = `<div class="stack" role="img" aria-label="${L("Aufteilung nach Position", "Allocation by holding")}">${stack}</div>
    <div class="alloc-list">${rows}</div>${s.kind === "savings" ? "" : `<div class="class-split">${chips}</div>`}`;
}

/* ---------- Positionen ---------- */
function targetCell(h) {
  if (!h.target_qty) return `<td class="num" title="${esc(L("Kein Ziel – Position anklicken, um eine Wunschanzahl festzulegen", "No target – click the holding to set a target quantity"))}">–</td>`;
  const have = Math.max(0, h.quantity);
  if (!(h.target_missing > 0)) return `<td class="num c-target up">✓ ${L("erreicht", "reached")}<div class="src-tag">${L("Ziel", "Target")} ${qtyS(h.target_qty)}</div></td>`;
  const prog = Math.min(100, have / h.target_qty * 100);
  const foreign = h.price_ccy && h.price_ccy !== (state.summary?.base || "CHF") && h.target_cost_ccy != null ? ` = ${amt(h.target_cost_ccy, h.price_ccy)}` : "";
  const tip = L(`Ziel ${qty(h.target_qty)}, vorhanden ${qty(have)}, fehlen ${qty(h.target_missing)}. Kosten zum aktuellen Kurs ohne Gebühren${foreign}.`,
    `Target ${qty(h.target_qty)}, held ${qty(have)}, missing ${qty(h.target_missing)}. Cost at the current price, excluding fees${foreign}.`);
  return `<td class="num c-target" title="${esc(state.hide ? "" : tip)}"><b>${h.target_cost == null ? "–" : amt(h.target_cost)}</b>
    <div class="src-tag">${L("noch", "need")} ${qtyS(h.target_missing)} · ${num(prog, 0)} %</div>
    <div class="tbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(prog)}" aria-label="${esc(L("Fortschritt zum Ziel", "Progress to target"))}"><i style="width:${prog.toFixed(1)}%"></i></div></td>`;
}
function renderHoldings(s, intro) {
  let n = 0;
  const showTarget = s.holdings.some((h) => h.target_qty && !h.is_cash);
  // Rendite-Zelle: Gewinne steigen von unten, Verluste fallen von oben ein (gestaffelt, max. 300 ms Verzögerung)
  const ret = (cls, html, tag = "span") => intro && cls
    ? `<${tag} class="ret ret-in ${cls}" style="--d:${Math.min(300, 120 + 30 * n++)}ms">${html}</${tag}>` : html;
  // Echter Knopf im Namen, damit sich eine Position auch per Tastatur öffnen lässt; der Klick gilt für die ganze Zeile
  const openBtn = (name) => `<button type="button" class="row-open" aria-haspopup="dialog">${esc(name)}</button>`;
  const rows = s.holdings.map((h) => {
    const closed = h.quantity <= 0;
    if (h.is_account) return `<tr data-sym="${esc(h.symbol)}" class="${closed ? "closed" : ""}">
      <td class="c-name"><div class="asset"><span class="badge" style="${badgeStyle(h)}">${esc(h.price_ccy || "CHF")}</span>
        <span class="t" title="${esc(h.name)}">${openBtn(h.name)}<small>${L("Sparkonto", "Savings account")}${h.name !== h.symbol ? " · " + esc(h.symbol) : ""}</small></span></div></td>
      <td class="num">–</td><td class="num">–</td><td class="num">–</td><td class="num">–</td>
      <td class="num" title="${esc(L("Einzahlungen minus Auszahlungen", "Deposits minus withdrawals"))}">${closed ? "–" : amt(h.cost)}</td>
      <td class="num c-value"><b>${amt(h.value)}</b></td>
      <td class="num c-gain ${h.gain > 0 ? "up" : h.gain < 0 ? "down" : ""}" title="${esc(L("Zinsen minus Gebühren, in % der Einzahlungen", "Interest minus fees, in % of deposits"))}">${signed(h.gain)}<div class="src-tag">${L("Zins", "Interest")} ${h.gain_pct == null ? "" : pct(h.gain_pct)}</div></td>
      <td class="num">${h.value > 0 ? num(h.weight, 1) + " %" : "–"}</td>${showTarget ? `<td class="num">–</td>` : ""}</tr>`;
    if (h.is_cash) return `<tr data-sym="CASH" class="${closed ? "closed" : ""}">
      <td class="c-name"><div class="asset"><span class="badge" style="${badgeStyle(h)}">CHF</span>
        <span class="t">${openBtn(L("Kontoguthaben", "Cash balance"))}<small>${L("Liquidität auf dem Konto", "Cash on the account")}</small></span></div></td>
      <td class="num">–</td><td class="num">–</td><td class="num">–</td><td class="num">–</td><td class="num">–</td>
      <td class="num c-value"><b>${amt(h.value)}</b></td><td class="num">–</td>
      <td class="num">${h.value > 0 ? num(h.weight, 1) + " %" : "–"}</td>${showTarget ? `<td class="num">–</td>` : ""}</tr>`;
    const gcls = h.gain > 0 ? "up" : h.gain < 0 ? "down" : "";
    const c24 = closed || h.change_24h == null ? null : Math.round(h.change_24h * 100) / 100 || 0;   // kein «−0 %»
    const c24cls = c24 > 0 ? "up" : c24 < 0 ? "down" : "";
    const c24tip = L("Kursveränderung gegenüber dem vorherigen Schlusskurs (in Kurswährung). Vor Handelsbeginn und am Wochenende: Veränderung des letzten Handelstags.",
      "Price change vs. the previous close (in quote currency). Before the market opens and at weekends: change on the last trading day.");
    const src = h.price_source === "live" ? "" : `<div class="src-tag ${h.price_source === "letzter Kauf" ? "warn" : ""}">${esc(priceSource(h.price_source))}</div>`;
    return `<tr data-sym="${esc(h.symbol)}" class="${closed ? "closed" : ""}">
      <td class="c-name"><div class="asset"><span class="badge" style="${badgeStyle(h)}" title="${esc(titleOf(h))}">${esc(badgeText(h))}</span>
        <span class="t" title="${esc(h.name || h.symbol)}">${openBtn(titleOf(h))}<small>${esc(subOf(h))}</small></span></div></td>
      <td class="num">${closed ? L("geschlossen", "closed") : qtyS(h.quantity)}</td>
      <td class="num">${h.avg_price ? money(h.avg_price, h.avg_ccy) : "–"}</td>
      <td class="num">${h.price ? money(h.price, h.price_ccy) : "–"}${src}</td>
      <td class="num ${c24cls}" title="${esc(c24tip)}">${c24 == null ? "–" : ret(c24cls, (c24 > 0 ? "▲ " : c24 < 0 ? "▼ " : "") + pct(c24))}</td>
      <td class="num">${closed ? "–" : amt(h.cost)}</td>
      <td class="num c-value"><b>${amt(h.value)}</b></td>
      <td class="num c-gain ${gcls}">${closed ? "–<div class=\"src-tag\"></div>" : ret(gcls, `${signed(h.gain)}<div class="src-tag">${pct(h.gain_pct)}</div>`, "div")}</td>
      <td class="num">${closed ? "–" : num(h.weight, 1) + " %"}</td>${showTarget ? targetCell(h) : ""}
    </tr>`;
  }).join("");
  $("#holdings tbody").innerHTML = rows;
  $("#thTarget").hidden = !showTarget;
  const ts = $("#targetSum"), k = s.kpis;
  ts.hidden = !showTarget;
  if (showTarget) ts.innerHTML = k.target_cost > 0
    ? `${L("Kosten bis zu allen Zielen", "Cost to reach all targets")}: <b>${amt(k.target_cost)}</b> <span class="hint">${L("zum aktuellen Kurs, ohne Gebühren", "at current prices, excluding fees")}</span>`
    : `<span class="up">✓ ${L("Alle Ziele erreicht", "All targets reached")}</span>`;
  for (const tr of document.querySelectorAll("#holdings tbody tr")) tr.onclick = () => openAsset(tr.dataset.sym);
}

/* ---------- Transaktionen ---------- */
function renderSources(s) {
  const sel = $("#txSource"), cur = sel.value;
  sel.innerHTML = `<option value="">${L("Alle Quellen", "All sources")}</option>` + s.sources.map((x) => `<option>${esc(x)}</option>`).join("");
  sel.value = s.sources.includes(cur) ? cur : "";
  $("#btnDelSource").hidden = !sel.value;
}

// Performance eines Kaufs seit dem Kaufdatum (vom Server berechnet, in Basiswährung inkl. Gebühren):
// Prozent gross, Betrag klein darunter (wie Gewinn/Prozent bei den Positionen, nur umgekehrt gewichtet)
function perfCell(t) {
  const v = t.type === "buy" ? (state.summary?.tx_perf || {})[t.id] : null;
  if (!v) return `<td class="num c-gain">–</td>`;
  const cls = v.gain > 0 ? "up" : v.gain < 0 ? "down" : "";
  return `<td class="num c-gain ${cls}">${pct(v.pct)}<div class="src-tag">${signed(v.gain)}</div></td>`;
}

/* Name statt ISIN bei Fonds; null, wenn das Symbol selbst verständlich ist */
function txNames() {
  const m = new Map();
  for (const h of state.summary?.holdings || []) if (isIsin(h.symbol) && h.name && h.name !== h.symbol) m.set(h.symbol, h);
  return m;
}
function renderTxs() {
  const names = txNames();
  const q = $("#txSearch").value.trim().toLowerCase();
  const src = $("#txSource").value;
  const off = state.txs.filter(totalOff).length, hint = $("#txOff");
  if (!off) state.txOnlyOff = false;
  hint.hidden = !off;
  if (off) {
    hint.innerHTML = `⚠ ${L(`Bei ${off} ${off === 1 ? "Kauf/Verkauf passt" : "Käufen/Verkäufen passt"} der Betrag nicht zu Menge × Kurs – bitte prüfen.`,
      `${off} ${off === 1 ? "buy/sell has" : "buys/sells have"} an amount that does not match quantity × price – please check.`)}
      <button type="button" class="btn small ghost" id="txOffBtn">${state.txOnlyOff ? L("Alle anzeigen", "Show all") : L("Nur diese anzeigen", "Show only these")}</button>`;
    $("#txOffBtn").onclick = () => { state.txOnlyOff = !state.txOnlyOff; state.txLimit = TX_PAGE; renderTxs(); };
  }
  const list = state.txs.filter((t) => (!src || t.source === src) && (!state.txOnlyOff || totalOff(t)) &&
    (!q || `${t.asset} ${names.get(t.asset)?.name || ""} ${names.has(t.asset) ? titleOf(names.get(t.asset)) : ""} ${t.source} ${t.account || ""} ${t.note} ${typeName(t.type)} ${t.date}`.toLowerCase().includes(q)));
  state.filtered = list;
  $("#txTable tbody").innerHTML = list.slice(0, state.txLimit).map((t) => `<tr class="${state.sel.has(t.id) ? "selected" : ""}">
      <td class="chk"><input type="checkbox" data-sel="${t.id}" ${state.sel.has(t.id) ? "checked" : ""} aria-label="${L("Auswählen", "Select")}"></td>
      <td class="c-date">${dateCH(t.date)}</td>
      <td class="c-type"><span class="pill ${esc(t.type)}">${esc(typeName(t.type))}</span></td>
      <td class="c-name">${names.has(t.asset) ? `<b title="${esc(names.get(t.asset).name)}">${esc(titleOf(names.get(t.asset)))}</b><div class="src-tag">${esc(t.asset)}</div>` : `<b>${esc(t.asset)}</b>`}</td>
      <td class="num c-qty">${["buy", "sell"].includes(t.type) ? qtyS(t.quantity) : "–"}</td>
      <td class="num c-price">${t.price ? money(t.price, t.currency) : "–"}</td>
      <td class="num">${t.fee ? amt(t.fee, t.currency) : "–"}</td>
      <td class="num c-value">${totalOff(t) ? `<span class="warn" title="${esc(L("Betrag passt nicht zu Menge × Kurs", "Amount does not match quantity × price"))}">⚠</span> ` : ""}${amt(t.total, t.currency)}</td>
      ${perfCell(t)}
      <td class="c-src"><span class="src-tag">${esc(t.source)}</span>${t.account ? `<div class="src-tag" title="${L("3a-Konto", "3a account")}"><b>${esc(t.account)}</b></div>` : ""}</td>
      <td class="num nowrap c-act"><button class="del edit" data-edit="${t.id}" title="${L("Bearbeiten", "Edit")}" aria-label="${L("Transaktion bearbeiten", "Edit transaction")}">✎</button><button class="del" data-id="${t.id}" title="${L("Löschen", "Delete")}" aria-label="${L("Transaktion löschen", "Delete transaction")}">✕</button></td>
    </tr>`).join("") || `<tr><td colspan="11" class="hint">${L("Keine Treffer", "No results")}</td></tr>`;
  $("#txMore").hidden = list.length <= state.txLimit;
  for (const c of document.querySelectorAll("#txTable [data-sel]")) {
    c.onchange = () => {
      const id = Number(c.dataset.sel);
      c.checked ? state.sel.add(id) : state.sel.delete(id);
      c.closest("tr").classList.toggle("selected", c.checked);
      updateBulk();
    };
  }
  // Am Handy zählt die ganze Zelle als Tippfläche, nicht nur das Kästchen
  for (const td of document.querySelectorAll("#txTable tbody td.chk")) td.onclick = (e) => { if (e.target === td) td.firstElementChild.click(); };
  updateBulk();
  for (const b of document.querySelectorAll("#txTable [data-edit]")) {
    b.onclick = () => openTxEdit(state.txs.find((x) => String(x.id) === b.dataset.edit));
  }
  for (const b of document.querySelectorAll("#txTable [data-id]")) {
    b.onclick = async () => {
      const t = state.txs.find((x) => String(x.id) === b.dataset.id);
      if (!t) return;
      const n = names.has(t.asset) ? titleOf(names.get(t.asset)) : t.asset;
      if (!(await confirmDialog(L("Transaktion löschen?", "Delete transaction?"),
        `${typeName(t.type)} ${n}, ${dateCH(t.date)}, ${amt(t.total, t.currency)}.`))) return;
      try {
        const r = await api(`/api/transactions/${t.id}`, { method: "DELETE" });
        undoToast(L("Transaktion gelöscht", "Transaction deleted"), r.undo); await load();
      } catch (e) { toast(e.message, 6000); }
    };
  }
}

function updateBulk() {
  const ids = new Set(state.txs.map((t) => t.id));
  for (const id of [...state.sel]) if (!ids.has(id)) state.sel.delete(id);
  const n = state.sel.size;
  const b = $("#btnBulkDel");
  b.hidden = !n;
  b.textContent = L(`${n} ${n === 1 ? "Transaktion" : "Transaktionen"} löschen`, `Delete ${n} ${n === 1 ? "transaction" : "transactions"}`);
  $("#btnBulkAcc").hidden = !n || curKind() !== "3a";
  const vis = state.filtered || [];
  const selVis = vis.filter((t) => state.sel.has(t.id)).length;
  const all = $("#txAll");
  all.checked = vis.length > 0 && selVis === vis.length;
  all.indeterminate = selVis > 0 && selVis < vis.length;
}

/* ---------- Titel ---------- */
/* ---------- Import ---------- */
/* Der Import nennt sein Ziel: vorgewählt ist das geöffnete Portfolio, im Dialog umstellbar */
const importKind = () => state.portfolios.find((p) => p.id === state.importPid)?.kind || "standard";
function resetImportButton() { $("#impCommit").disabled = true; $("#impCommit").textContent = L("Importieren", "Import"); }
function clearMapping() { $("#impMapping").hidden = true; $("#impMapping").innerHTML = ""; }
function setImportTarget(pid) {
  state.importPid = pid;
  const p = state.portfolios.find((x) => x.id === pid);
  $("#impPortfolio").innerHTML = state.portfolios.map((x) => `<option value="${x.id}"${x.id === pid ? " selected" : ""}>${esc(x.name)}</option>`).join("");
  $("#impTitle").textContent = p ? L(`In „${p.name}“ importieren`, `Import into “${p.name}”`) : L("Transaktionen importieren", "Import transactions");
  showAccountField();
}
function openImport() {
  state.importText = null; state.importFiles = null; state.importRes = null; state.importAccounts = {};
  $("#impFile").value = ""; $("#dropText").textContent = L("CSV-, PDF- oder ZIP-Dateien hierher ziehen oder klicken", "Drop CSV, PDF or ZIP files here or click");
  $("#impResult").innerHTML = ""; clearMapping(); resetImportButton();
  $("#impAccount").placeholder = L("leer = Name der Bank", "empty = name of the bank");
  setImportTarget(state.pid);
  $("#dlgImport").showModal();
}
window.openImport = openImport;

async function readFile(file) {
  const buf = await file.arrayBuffer();
  let text = new TextDecoder("utf-8").decode(buf);
  if (text.includes("�")) text = new TextDecoder("windows-1252").decode(buf);
  return text;
}

async function toBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
async function handleFiles(list) {
  const files = [...(list || [])];
  if (!files.length) return;
  state.importAccounts = {}; clearMapping(); resetImportButton();   // nichts von der vorherigen Datei übernehmen
  const binary = files.length > 1 || files.some((f) => /\.(pdf|zip)$/i.test(f.name) || /pdf|zip/.test(f.type));
  $("#dropText").textContent = files.length === 1 ? files[0].name
    : L(`${files.length} Dateien ausgewählt`, `${files.length} files selected`);
  if (binary) {
    $("#impResult").innerHTML = `<p class="hint">${L("Dateien werden gelesen…", "Reading files…")}</p>`;
    state.importText = null;
    state.importFiles = await Promise.all(files.map(async (f) => ({ name: f.name, data: await toBase64(f) })));
  } else {
    state.importFiles = null;
    state.importText = await readFile(files[0]);
  }
  preview();
}
function importBody(extra) {
  const account = $("#impAccount").value.trim(), accounts = state.importAccounts || {};
  return state.importFiles ? { files: state.importFiles, portfolio: state.importPid, account, accounts }
    : Object.assign({ text: state.importText, portfolio: state.importPid, account, accounts }, extra);
}
const curKind = () => state.portfolios.find((p) => p.id === state.pid)?.kind || "standard";
function showAccountField(provider) {
  const a3 = importKind() === "3a";
  $("#impAccountField").hidden = !(a3 || importKind() === "savings" || $("#impProvider").value === "bank" || provider === "bank");
  $("#impAccountLbl").textContent = a3 ? L("3a-Konto (optional)", "3a account (optional)") : L("Name des Sparkontos", "Savings account name");
  if (a3) { $("#impAccount").placeholder = L("leer = automatisch", "empty = automatic"); a3AccountList(); }
}

function mappingPayload() {
  if ($("#impMapping").hidden) return {};
  const mapping = {}, defaults = {};
  document.querySelectorAll("#impMapping [data-map]").forEach((s) => (mapping[s.dataset.map] = s.value));
  document.querySelectorAll("#impMapping [data-def]").forEach((s) => (defaults[s.dataset.def] = s.value.trim()));
  return { mapping, defaults };
}

let previewSeq = 0;
async function preview() {
  if (!state.importText && !state.importFiles) return;
  const res = $("#impResult"), seq = ++previewSeq;
  resetImportButton();
  if (!$("#impMapping").hidden && !mappingReady()) {
    res.innerHTML = `<p class="hint">${L("Bitte mindestens Datum und Menge oder Betrag zuordnen.", "Please map at least the date and quantity or amount.")}</p>`;
    return;
  }
  res.innerHTML = `<p class="hint">${L("Datei wird analysiert…", "Analysing file…")}</p>`;
  try {
    const provider = $("#impProvider").value;
    const { mapping, defaults } = mappingPayload();
    const r = await api("/api/import/preview", { method: "POST",
      body: importBody({ provider: mapping ? "generic" : provider, mapping, defaults }) });
    if (seq !== previewSeq || !$("#dlgImport").open) return;      // inzwischen andere Datei oder Zuordnung
    state.importRes = r;
    if (r.needs_mapping) { renderMapping(r); return preview(); }   // erkannte Spalten gleich als Vorschau zeigen
    if (mapping) rememberMapping(mapping, defaults);
    renderPreview(r);
  } catch (e) {
    if (seq !== previewSeq) return;
    res.innerHTML = `<p class="err">${esc(e.message)}</p>`;
  }
}

/* Spaltenzuordnung je Dateiaufbau merken (nur Spaltennamen, im Browser): Der nächste Export passt dann auf Anhieb */
const MAP_KEY = "fd-import-maps";
const loadMaps = () => { try { return JSON.parse(localStorage.getItem(MAP_KEY)) || []; } catch { return []; } };
function rememberMapping(mapping, defaults) {
  const head = $("#impMapping").dataset.head;
  if (!head) return;
  try { localStorage.setItem(MAP_KEY, JSON.stringify([{ head, mapping, defaults }, ...loadMaps().filter((m) => m.head !== head)].slice(0, 12))); } catch {}
}
const mappingReady = () => { const v = (k) => $(`#impMapping [data-map="${k}"]`).value; return !!(v("date") && (v("quantity") || v("total"))); };
function renderMapping(r) {
  const box = $("#impMapping"), head = JSON.stringify(r.headers), known = loadMaps().find((m) => m.head === head);
  const map = known ? known.mapping : r.mapping;
  box.dataset.head = head;
  const opts = (sel) => `<option value="">—</option>` + r.headers.map((h) => `<option ${h === sel ? "selected" : ""}>${esc(h)}</option>`).join("");
  const F = { date: L("Datum *", "Date *"), type: L("Typ (Kauf/Verkauf)", "Type (buy/sell)"), asset: "Asset / Symbol",
    quantity: L("Menge *", "Quantity *"), price: L("Kurs", "Price"), total: L("Betrag", "Amount"), fee: L("Gebühr", "Fee"), currency: L("Währung", "Currency") };
  box.innerHTML = `<p class="hint map-intro">${known ? L("Spalten wie beim letzten Import dieser Art zugeordnet.", "Columns mapped as in your last import of this kind.")
      : L("Format nicht automatisch erkannt. Bitte prüfe, ob die Spalten richtig zugeordnet sind; die Vorschau darunter passt sich an.", "Format not detected automatically. Please check that the columns are mapped correctly; the preview below updates as you go.")}</p>
    <div class="map-grid">
      ${Object.entries(F).map(([k, l]) => `<label class="field">${l}<select data-map="${k}">${opts(map[k])}</select></label>`).join("")}
      <label class="field">${L("Quelle / Anbieter", "Source / provider")}<input data-def="source" placeholder="${L("z.B. Swissquote", "e.g. Swissquote")}"></label>
      <label class="field">${L("Festes Asset (falls keine Spalte)", "Fixed asset (if no column)")}<input data-def="asset" placeholder="${L("z.B. VWRL", "e.g. VWRL")}"></label>
      <label class="field">${L("Standard-Währung", "Default currency")}<input data-def="currency" placeholder="CHF" maxlength="3"></label>
      <label class="field">${L("Kategorie", "Category")}<select data-def="asset_class"><option value="etf">${L("ETF / Fonds", "ETF / Fund")}</option><option value="stock">${L("Aktie", "Stock")}</option><option value="crypto">${L("Krypto", "Crypto")}</option><option value="bond">${L("Anleihe", "Bond")}</option><option value="other">${L("Andere", "Other")}</option></select></label>
    </div>
    <div class="preview" style="margin-top:12px"><table class="table"><thead><tr>${r.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${r.sample.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
`;
  box.hidden = false;
  if (known) for (const el of box.querySelectorAll("[data-def]")) if (known.defaults[el.dataset.def]) el.value = known.defaults[el.dataset.def];
  for (const el of box.querySelectorAll("select, input")) el.onchange = preview;
}

function renderPreview(r) {
  const tx = r.transactions;
  showAccountField(r.provider);
  if (r.provider === "bank" && r.bank && importKind() !== "3a") $("#impAccount").placeholder = r.bank === "Bankkonto" ? L("Sparkonto", "Savings account") : r.bank;
  const pname = { bank: L(`Kontoauszug ${r.bank && r.bank !== "Bankkonto" ? r.bank : "(Bank)"}`, `Bank statement ${r.bank && r.bank !== "Bankkonto" ? r.bank : "(bank)"}`), relai: "Relai", ibkr: "Interactive Brokers", finpension: "Finpension 3a", finpension_invest: "Finpension Invest", viac: L("VIAC 3a (PDF-Belege)", "VIAC pillar 3a (PDF statements)"),
    pdf: L("PDF-Belege", "PDF statements"), mixed: L("Mehrere Formate", "Several formats"), generic: L("Eigenes Format", "Custom format"), standard: L("Standard-Format", "Standard format") }[r.provider] || r.provider;
  const rows = tx.slice(0, 200).map((t) => `<tr class="${t.duplicate ? "dup" : ""}">
      <td>${dateCH(t.date)}</td><td>${esc(typeName(t.type))}</td><td title="${esc(t.name || "")}">${esc(t.asset)}${t.name && t.name !== t.asset ? `<div class="hint">${esc(t.name)}</div>` : ""}</td>
      <td class="num">${["buy", "sell"].includes(t.type) ? qty(t.quantity) : "–"}</td>
      <td class="num">${t.price ? money(t.price, t.currency) : "–"}</td>
      <td class="num">${money(t.fee, t.currency)}</td>
      <td class="num">${money(t.total, t.currency)}</td></tr>`).join("");
  if (!tx.length) {
    // Nichts lesbar: den Grund offen nennen, statt «Erkannt … 0 neu» zu melden
    $("#impResult").innerHTML = `<div class="imp-none" role="alert"><p class="err"><b>${L("In dieser Auswahl wurden keine Buchungen gefunden.", "No bookings were found in this selection.")}</b></p>
      ${r.skipped.length ? `<ul>${r.skipped.slice(0, 50).map((x) => `<li>${esc(trErr(x))}</li>`).join("")}</ul>` : ""}
      <p class="hint">${L("Lade am besten die Originaldatei nochmals beim Anbieter herunter: CSV-Export oder PDF-Beleg, kein Scan und kein Foto.",
        "Please download the original file from your provider again: CSV export or PDF statement, not a scan or photo.")}</p></div>`;
    return;
  }
  // Datei passt nicht zum Zielportfolio: das passende anbieten (Kontoauszug -> Sparkonten, Käufe/Verkäufe -> Depot)
  const bank = r.provider === "bank", trades = tx.some((t) => t.type === "buy" || t.type === "sell");
  const better = bank && importKind() !== "savings" ? state.portfolios.find((p) => p.kind === "savings")
    : !bank && trades && importKind() === "savings" ? state.portfolios.find((p) => p.kind === "standard") : null;
  $("#impResult").innerHTML = `
    <div class="summary">
      <span class="chip">${L("Erkannt", "Detected")}: <b>${esc(pname)}</b></span>
      <span class="chip"><b>${r.count_new}</b> ${L("neu", "new")}</span>
      ${r.count_dup ? `<span class="chip"><b>${r.count_dup}</b> ${L("bereits vorhanden", "already present")}</span>` : ""}
      ${r.assign ? `<span class="chip"><b>${r.assign}</b> ${L(`bereits vorhanden, werden dem Konto „${esc($("#impAccount").value.trim())}“ zugeordnet`, `already present, will be assigned to the account “${esc($("#impAccount").value.trim())}”`)}</span>` : ""}
      ${r.fixed ? `<span class="chip"><b>${r.fixed}</b> ${L(r.fixed === 1 ? "Steuerkorrektur berichtigt" : "Steuerkorrekturen berichtigt", r.fixed === 1 ? "tax correction repaired" : "tax corrections repaired")}</span>` : ""}
      ${r.skipped.length ? `<span class="chip"><b>${r.skipped.length}</b> ${L("übersprungen", "skipped")}</span>` : ""}
    </div>
    ${better ? `<p class="hint">${bank ? L("Das ist ein Kontoauszug. Er passt besser zu deinen Sparkonten.", "This is a bank statement. It fits better with your savings accounts.")
        : L("Die Datei enthält Käufe oder Verkäufe. Sie passt nicht zu deinen Sparkonten.", "The file contains buys or sells. It does not fit with your savings accounts.")}
      <button class="btn small ghost" id="impBetter">${L(`Ziel auf „${esc(better.name)}“ ändern`, `Change target to “${esc(better.name)}”`)}</button></p>`
      : r.provider === "bank" && importKind() !== "savings" ? `<p class="hint">${L("Tipp: Für Sparkonten ein Portfolio der Art „Sparkonten mit Töpfen“ verwenden – dann zählen Einzahlungen und Zinsen richtig und du kannst Töpfe anlegen.",
      "Tip: use a portfolio of type “Savings accounts with pots” for savings accounts – deposits and interest are then counted correctly and you can create pots.")}</p>` : ""}
    ${r.tax_check ? `<p class="err">${L("Rückerstattete Quellensteuer: Unter demselben Datum und Betrag steht schon eine Belastung. Stammt sie aus einem Import vor Version 1.13.1 und gehört nicht zu einer echten Steuer, lösche sie nach dem Import: ",
      "Refunded withholding tax: a charge with the same date and amount already exists. If it comes from an import before version 1.13.1 and is not a real tax, delete it after importing: ")}${r.tax_check.map((t) => `${dateCH(t.date)} ${esc(t.asset)} ${money(-t.total, t.currency)}`).join(", ")}</p>` : ""}
    ${a3FilesBlock(r)}
    ${r.same_account ? `<p class="err">${L(`${r.same_account.matches} von ${r.same_account.total} Buchungen stehen schon beim Konto „${esc(r.same_account.existing)}“. Ist es dasselbe Konto? Sonst würden sie doppelt gezählt.`,
      `${r.same_account.matches} of ${r.same_account.total} bookings already exist on the account “${esc(r.same_account.existing)}”. Is it the same account? Otherwise they would be counted twice.`)}
      <button class="btn small ghost" id="impSameAcc">${L(`Als „${esc(r.same_account.existing)}“ importieren`, `Import as “${esc(r.same_account.existing)}”`)}</button></p>` : ""}
    <div class="preview"><table class="table"><thead><tr><th>${L("Datum", "Date")}</th><th>${L("Typ", "Type")}</th><th>Asset</th>
      <th class="num">${L("Menge", "Quantity")}</th><th class="num">${L("Kurs", "Price")}</th><th class="num">${L("Gebühr", "Fee")}</th><th class="num">${L("Betrag", "Amount")}</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    ${r.skipped.length ? `<details><summary>${L("Übersprungene Zeilen anzeigen", "Show skipped rows")}</summary><ul>${r.skipped.slice(0, 200).map((x) => `<li>${esc(trErr(x))}</li>`).join("")}</ul></details>` : ""}`;
  for (const el of document.querySelectorAll("#impResult [data-acc-file]")) {
    el.onchange = () => { state.importAccounts = { ...(state.importAccounts || {}), [el.dataset.accFile]: el.value.trim() }; preview(); };
  }
  if (better) $("#impBetter").onclick = () => { setImportTarget(better.id); preview(); };
  const same = $("#impSameAcc");
  if (same) same.onclick = () => { $("#impAccount").value = r.same_account.existing; $("#impAccountField").hidden = false; preview(); };
  $("#impCommit").disabled = !r.count_new && !r.assign && !r.fixed;
  $("#impCommit").textContent = r.count_new ? L(`${r.count_new} Transaktionen importieren`, `Import ${r.count_new} transactions`)
    : r.assign ? L("Konto zuordnen", "Assign account") : r.fixed ? L("Berichtigen", "Repair") : L("Importieren", "Import");
}

/* Säule 3a: jede Finpension-Datei ist ein ganzes Konto – erkanntes Konto anzeigen, sonst nachfragen */
function a3FilesBlock(r) {
  const list = r.auto_accounts || [];
  if (!list.length) return "";
  const names = r.account_names || [];
  const opts = `<datalist id="impAccNames">${names.map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist>`;
  const label = (f, up) => (f.file === "datei" ? (up ? L("Diese Datei", "This file") : L("diese Datei", "this file")) : L(`„${esc(f.file)}“`, `“${esc(f.file)}”`));
  return `<div class="imp-acc">${opts}${list.map((f) => f.known
    ? `<p class="hint">✓ ${L(`${label(f, true)} gehört zum Konto <b>${esc(f.account)}</b> (erkannt, ${f.count} Buchungen).`, `${label(f, true)} belongs to the account <b>${esc(f.account)}</b> (recognised, ${f.count} bookings).`)}</p>`
    : `<label class="field">${L(`Zu welchem 3a-Konto gehört ${label(f)}? (${f.count} Buchungen ab ${dateCH(f.first)})`, `Which 3a account does ${label(f)} belong to? (${f.count} bookings from ${dateCH(f.first)})`)}
        <input data-acc-file="${esc(f.file)}" list="impAccNames" maxlength="40" value="${esc(f.account)}">
        <span class="hint">${names.length ? L(`Bestehendes Konto wählen oder neuen Namen eingeben. Vorschlag: neues Konto „${esc(f.account)}“.`, `Choose an existing account or enter a new name. Suggestion: new account “${esc(f.account)}”.`)
          : L(`Vorschlag: „${esc(f.account)}“ – Name nach Wunsch ändern.`, `Suggestion: “${esc(f.account)}” – change the name if you like.`)}</span></label>`)
    .join("")}${list.some((f) => !f.chain) ? `<p class="err">${L("Achtung: Der Saldo in einer Datei ist nicht durchgehend – enthält sie mehrere Konten?", "Note: the balance in a file is not continuous – does it contain several accounts?")}</p>` : ""}</div>`;
}
async function commitImport() {
  const btn = $("#impCommit"); btn.disabled = true;
  try {
    const { mapping, defaults } = mappingPayload();
    const r = await api("/api/import/commit", { method: "POST",
      body: importBody({ provider: mapping ? "generic" : $("#impProvider").value, mapping, defaults }) });
    $("#dlgImport").close();
    if (state.total || state.importPid !== state.pid) selectPortfolio(state.importPid);   // dorthin, wo die Buchungen sind
    // Rückgängig nur, wenn ausschliesslich Neues dazukam – zugeordnete und berichtigte Buchungen gab es schon vorher
    const undo = r.ids?.length && !r.assigned && !r.fixed ? { label: L("Rückgängig", "Undo"), run: async () => {
      try {
        const d = await api("/api/transactions/delete", { method: "POST", body: { ids: r.ids } });
        toast(L(`Import rückgängig gemacht, ${d.deleted} Transaktionen entfernt`, `Import undone, ${d.deleted} transactions removed`), 4000); await load();
      } catch (e) { toast(e.message, 6000); }
    } } : null;
    toast(L(`${r.imported} Transaktionen importiert${r.assigned ? ` · ${r.assigned} dem Konto zugeordnet` : ""}${r.fixed ? ` · ${r.fixed} Steuerkorrekturen berichtigt` : ""}${r.duplicates ? ` · ${r.duplicates} Duplikate ignoriert` : ""}`,
      `${r.imported} transactions imported${r.assigned ? ` · ${r.assigned} assigned to the account` : ""}${r.fixed ? ` · ${r.fixed} tax corrections repaired` : ""}${r.duplicates ? ` · ${r.duplicates} duplicates ignored` : ""}`), undo ? UNDO_MS : 5000, undo);
    load().catch(() => {});
    setTimeout(() => load().catch(() => {}), 6000); // Kurse werden im Hintergrund geladen
  } catch (e) {
    $("#impResult").insertAdjacentHTML("afterbegin", `<p class="err">${esc(e.message)}</p>`);
    btn.disabled = false;
  }
}

/* ---------- Asset bearbeiten ---------- */
/* Kennzahlen, die in der Handy-Ansicht der Positionen keinen Platz haben (am Desktop stehen sie in der Tabelle) */
function assetFacts(h) {
  const closed = h.quantity <= 0, rows = [];
  const add = (k, v) => rows.push(`<div><dt>${k}</dt><dd>${v}</dd></div>`);
  if (!h.is_account && !h.is_cash) {
    add(L("Menge", "Quantity"), closed ? L("geschlossen", "closed") : qtyS(h.quantity));
    add(L("Ø Kaufkurs", "Avg. price"), h.avg_price ? money(h.avg_price, h.avg_ccy) : "–");
    add(L("Kurs", "Price"), h.price ? money(h.price, h.price_ccy) : "–");
    add(L("24h", "24h"), closed || h.change_24h == null ? "–" : pct(Math.round(h.change_24h * 100) / 100 || 0));
  }
  if (!h.is_cash) add(L("Investiert", "Invested"), closed ? "–" : amt(h.cost));
  add(L("Anteil", "Weight"), h.value > 0 ? num(h.weight, 1) + " %" : "–");
  return rows.join("");
}
function openAsset(sym) {
  const h = state.summary.holdings.find((x) => x.symbol === sym);
  if (!h) return;
  state.editSymbol = sym;
  $("#assetTitle").textContent = sym;
  $("#aName").value = h.name === sym ? "" : h.name;
  $("#aTicker").value = h.ticker || "";
  $("#aManual").value = h.manual_price ?? "";
  $("#aClass").value = h.asset_class || "etf";
  $("#aNews").value = h.news_query || "";
  $("#aTarget").value = h.target_qty ?? "";
  $("#aTargetField").hidden = !!h.is_cash;
  for (const id of ["#aTicker", "#aManual", "#aNews"]) $(id).closest("label").hidden = !!h.is_account;
  targetHint();
  $("#aFacts").innerHTML = assetFacts(h);
  $("#aErr").hidden = !h.price_error;
  $("#aErr").textContent = h.price_error ? L("Kursabruf fehlgeschlagen: ", "Price lookup failed: ") + h.price_error : "";
  $("#dlgAsset").showModal();
}
function targetHint() {
  const h = state.summary?.holdings.find((x) => x.symbol === state.editSymbol);
  const el = $("#aTargetHint"), v = Number($("#aTarget").value);
  if (!h || !$("#aTarget").value || !(v > 0)) {
    el.textContent = L("Wie viele Einheiten du gerne hättest – angezeigt wird, was dir zum aktuellen Kurs noch fehlt. Leer = kein Ziel.",
      "How many units you would like to hold – shows what the rest costs at the current price. Empty = no target.");
    return;
  }
  const miss = v - Math.max(0, h.quantity);
  if (miss <= 0) el.textContent = L(`Ziel erreicht – du hast bereits ${qtyS(h.quantity)}.`, `Target reached – you already hold ${qtyS(h.quantity)}.`);
  else if (h.unit_base == null) el.textContent = L(`Es fehlen ${qtyS(miss)}. Ohne Kurs lassen sich die Kosten nicht berechnen.`,
    `${qtyS(miss)} missing. Without a price the cost cannot be calculated.`);
  else el.textContent = L(`Es fehlen ${qtyS(miss)} – kostet ca. ${amt(miss * h.unit_base)} zum aktuellen Kurs (ohne Gebühren).`,
    `${qtyS(miss)} missing – costs about ${amt(miss * h.unit_base)} at the current price (excluding fees).`);
}
async function saveAsset() {
  const body = { name: $("#aName").value.trim(), ticker: $("#aTicker").value.trim(),
    manual_price: $("#aManual").value, asset_class: $("#aClass").value, news_query: $("#aNews").value.trim() };
  if (!$("#aTargetField").hidden) Object.assign(body, { target_qty: $("#aTarget").value, portfolio: state.pid });
  await api(`/api/assets/${encodeURIComponent(state.editSymbol)}`, { method: "PUT", body });
  $("#dlgAsset").close();
  toast(L("Gespeichert – Kurse werden geladen…", "Saved – loading prices…"));
  loadNews(true);
  await load(); setTimeout(load, 4000);
}

/* ---------- Manuelle Transaktion ---------- */
function openTxNew() {
  const f = $("#txForm"); f.reset();
  f.elements.id.value = "";
  f.elements.date.value = todayIso();
  txAccountField();
  $("#txTitle").textContent = L("Transaktion erfassen", "Add transaction");
  showTx();
}
/* Felder je nach Typ: Menge und Kurs braucht es nur bei Kauf und Verkauf (oder wenn dort schon etwas steht) */
const txTrade = () => ["buy", "sell"].includes($("#txForm").elements.type.value);
function txFields() {
  const f = $("#txForm").elements, trade = txTrade();
  $("#txQtyField").hidden = !trade && !Number(f.quantity.value);
  $("#txPriceField").hidden = !trade && !Number(f.price.value);
  $("#txTotalLbl").textContent = trade ? L("Betrag total (leer = Menge × Kurs)", "Total amount (empty = quantity × price)") : L("Betrag", "Amount");
}
const txSnapshot = () => JSON.stringify([...new FormData($("#txForm"))]);
let txInitial = "";
/* Betrag mitrechnen, wenn Menge, Kurs oder Gebühr geändert werden – sonst bliebe beim Bearbeiten der alte stehen.
   Nicht, sobald der Betrag selbst eingetippt wurde; ein leeres Feld rechnet der Server. */
let txTotalTyped = false;
function txRecalc() {
  const f = $("#txForm").elements, q = Number(f.quantity.value), p = Number(f.price.value);
  if (!txTrade() || txTotalTyped || f.total.value === "" || !(q > 0 && p > 0)) return;
  const fee = Number(f.fee.value) || 0;
  f.total.value = +(q * p + (f.type.value === "sell" ? -fee : fee)).toFixed(8);
}
/* Kauf/Verkauf, dessen Betrag nicht zu Menge × Kurs (± Gebühr) passt. Faktor 100 ist normal (Obligationen, Optionen). */
function totalOff(t) {
  if (!["buy", "sell"].includes(t.type) || !(t.price > 0) || !(t.quantity > 0)) return false;
  const gross = t.quantity * t.price, net = gross + (t.type === "sell" ? -1 : 1) * (t.fee || 0);
  if (Math.min(Math.abs(t.total - net), Math.abs(t.total - gross)) <= Math.max(1, gross * 0.02)) return false;
  const f = t.total / gross;
  return !(Math.abs(f - 100) < 5 || Math.abs(f - 0.01) < 0.0005);
}
function showTx() {
  txTotalTyped = false;
  $("#txForm").elements.date.max = todayIso();
  formErr("#txErr"); txFields();
  txInitial = txSnapshot();
  $("#dlgTx").showModal();
}
/* Schliessen mit Esc, ✕ oder Abbrechen: angefangene Eingaben nicht stumm verwerfen */
async function closeTx() {
  if (txSnapshot() !== txInitial && !(await confirmDialog(L("Eingaben verwerfen?", "Discard your entries?"),
    L("Die Transaktion ist noch nicht gespeichert.", "The transaction has not been saved yet."), L("Verwerfen", "Discard")))) return;
  $("#dlgTx").close();
}
function openTxEdit(t) {
  if (!t) return;
  const f = $("#txForm"); f.reset();
  const h = state.summary.holdings.find((x) => x.symbol === t.asset);
  for (const k of ["id", "date", "type", "asset", "quantity", "price", "fee", "total", "currency", "source", "note"]) {
    if (f.elements[k]) f.elements[k].value = t[k] ?? "";
  }
  f.elements.asset_class.value = h?.asset_class || "etf";
  txAccountField(t.account);
  $("#txTitle").textContent = L("Transaktion bearbeiten", "Edit transaction");
  showTx();
}
/* Säule 3a: Konto der Transaktion (leer = Konto nach Quelle) und Vorschläge aus den vorhandenen Kontonamen */
function a3AccountList() {
  const here = !$("#dlgImport").open || state.importPid === state.pid;     // Kontonamen eines anderen Portfolios sind hier unbekannt
  const names = here ? [...new Set((state.txs || []).map((t) => t.account).filter(Boolean))].sort() : [];
  $("#a3AccList").innerHTML = names.map((n) => `<option value="${esc(n)}"></option>`).join("");
}
function txAccountField(v = "") {
  const on = curKind() === "3a";
  $("#txAccountField").hidden = !on;
  $("#txForm").elements.account.value = on ? v || "" : "";
  if (on) a3AccountList();
}
async function saveTx() {
  const f = $("#txForm"), el = f.elements;
  const fail = (m, field) => { formErr("#txErr", m, field); if (field) field.focus(); };
  formErr("#txErr");
  if (!el.date.value) return fail(L("Bitte ein gültiges Datum wählen.", "Please choose a valid date."), el.date);
  if (el.date.value > todayIso()) return fail(L("Das Datum liegt in der Zukunft.", "The date is in the future."), el.date);
  if (!el.asset.value.trim()) return fail(L("Bitte ein Asset oder Symbol eingeben, z.B. VWRA.", "Please enter an asset or symbol, e.g. VWRA."), el.asset);
  for (const k of ["quantity", "price", "fee", "total"]) if (el[k].validity.badInput) return fail(L("Bitte eine gültige Zahl eingeben.", "Please enter a valid number."), el[k]);
  if (txTrade()) {
    if (!(Number(el.quantity.value) > 0)) return fail(L("Bitte die Menge eingeben.", "Please enter the quantity."), el.quantity);
    if (el.price.value === "" && el.total.value === "") return fail(L("Bitte den Kurs oder den Betrag eingeben.", "Please enter the price or the amount."), el.price);
  } else if (!Number(el.total.value) && !Number(el.quantity.value) && !Number(el.fee.value)) return fail(L("Bitte den Betrag eingeben.", "Please enter the amount."), el.total);
  const body = Object.fromEntries(new FormData(f));
  body.portfolio = state.pid;
  const id = body.id; delete body.id;
  const send = () => api(id ? `/api/transactions/${id}` : "/api/transactions", { method: id ? "PUT" : "POST", body });
  const btn = $("#txSave"); btn.disabled = true;
  try {
    try { await send(); } catch (e) {
      if (e.status !== 409 || e.data?.held == null) throw e;
      const sym = el.asset.value.trim().toUpperCase(), d = dateCH(el.date.value);
      if (!(await confirmDialog(L("Mehr verkaufen als vorhanden?", "Sell more than you hold?"),
        L(`Am ${d} hältst du ${qtyS(e.data.held)} ${sym}, verkauft werden sollen ${qtyS(Number(el.quantity.value))}. Der Überschuss zählt ganz als realisierter Gewinn. Fehlt ein Kauf, erfasse ihn zuerst.`,
          `On ${d} you hold ${qtyS(e.data.held)} ${sym}, but want to sell ${qtyS(Number(el.quantity.value))}. The excess counts fully as realised gain. If a purchase is missing, add it first.`),
        L("Trotzdem speichern", "Save anyway")))) { el.quantity.focus(); return; }
      body.oversell = true;
      await send();
    }
    $("#dlgTx").close(); f.reset(); toast(id ? L("Transaktion aktualisiert", "Transaction updated") : L("Transaktion gespeichert", "Transaction saved"));
    load().catch(() => {}); setTimeout(() => load().catch(() => {}), 4000);
  } catch (e) { fail(e.message); }
  finally { btn.disabled = false; }
}

/* ---------- Töpfe (Sparkonto-Portfolios) ---------- */
const POT_FREE = "free";
const potColor = (i) => slotColor(i % 8);
function renderPots(s) {
  const P = s.pots;
  const card = $("#potsCard");
  card.hidden = s.kind !== "savings" || !P;
  if (card.hidden) return;
  const accName = Object.fromEntries(P.accounts.map((a) => [a.symbol, a.name]));
  const multi = P.accounts.length > 1;
  const total = P.allocated + Math.max(0, P.free);
  // Farbe nach Anlage-Reihenfolge (ID), damit ein Topf beim Umsortieren seine Farbe behält
  const ids = P.pots.map((p) => p.id).sort((a, b) => a - b);
  const colorOf = (p) => potColor(ids.indexOf(p.id));
  const parts = P.pots.map((p) => ({ v: p.amount, c: colorOf(p), n: p.name }));
  if (P.free > 0) parts.push({ v: P.free, c: cssVar("--border"), n: L("Nicht zugeteilt", "Unallocated") });
  const stack = total > 0 ? `<div class="stack" role="img" aria-label="${esc(L("Aufteilung auf Töpfe", "Split across pots"))}">${parts.filter((x) => x.v > 0)
    .map((x) => `<div style="flex:${x.v};background:${x.c}" title="${esc(x.n)} ${num(x.v / total * 100, 1)} %"></div>`).join("")}</div>` : "";
  const byAcc = (by) => multi ? `<small class="pot-acc">${Object.entries(by).map(([a, v]) => `${esc(accName[a] || a)} ${amt(v, null, { dec: 0 })}`).join(" · ")}</small>` : "";
  // Summe der angezeigten Sparraten: ausgeschaltete, erreichte und abgelaufene Töpfe zählen nicht
  const rates = P.pots.map((p) => potRate(p, todayIso())).filter((r) => r && !r.overdue);
  const sumRate = rates.reduce((a, r) => a + r.monthly, 0);
  const totalLine = rates.length ? `<p class="pot-total">${L("Sparrate total", "Total savings rate")}: <b>${amt(sumRate, null, { dec: 0 })}</b> ${L("pro Monat", "per month")}
      <span class="hint">${rates.length} ${rates.length === 1 ? L("Topf", "pot") : L("Töpfe", "pots")}</span></p>` : "";
  const tiles = P.pots.map((p) => {
    const prog = p.target ? `<div class="pot-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p.progress)}"
        aria-label="${esc(L("Fortschritt zum Sparziel", "Progress to savings goal"))}"><i style="width:${p.progress.toFixed(1)}%;background:${colorOf(p)}"></i></div>
      <small>${p.progress >= 100 ? `<span class="up">✓ ${L("Ziel erreicht", "Goal reached")}</span> · ${amt(p.target, null, { dec: 0 })}`
        : L(`${num(p.progress, 0)} % von ${amt(p.target, null, { dec: 0 })} · noch ${amt(p.target - p.amount, null, { dec: 0 })}`,
          `${num(p.progress, 0)} % of ${amt(p.target, null, { dec: 0 })} · ${amt(p.target - p.amount, null, { dec: 0 })} to go`)}</small>` : "";
    const r = potRate(p, todayIso());
    const rate = !r ? "" : r.overdue
      ? `<small class="pot-rate">${L(`Zieldatum ${dateCH(p.target_date)} ist erreicht – bitte neu setzen`, `Target date ${dateCH(p.target_date)} has passed – please set a new one`)}</small>`
      : `<small class="pot-rate"><b>${amt(r.monthly, null, { dec: 0 })}</b> ${L(`pro Monat bis ${dateCH(p.target_date)} (${r.months}\u00a0${r.months === 1 ? "Monat" : "Monate"})`,
          `per month until ${dateCH(p.target_date)} (${r.months}\u00a0${r.months === 1 ? "month" : "months"})`)}</small>`;
    return `<div class="pot" draggable="${P.pots.length > 1}" data-pot="${p.id}" style="--pc:${colorOf(p)}"
        ${P.pots.length > 1 ? `title="${L("Mit der Maus ziehen, um die Reihenfolge zu ändern", "Drag with the mouse to change the order")}"` : ""}>
        <div class="pot-head"><i></i><b title="${esc(p.name)}">${esc(p.name)}</b>
          <button class="del edit" data-pot-edit="${p.id}" title="${L("Topf bearbeiten", "Edit pot")}" aria-label="${L("Topf bearbeiten", "Edit pot")}: ${esc(p.name)}">✎</button></div>
        <div class="pot-amt">${amt(p.amount)}</div>${prog}${rate}${byAcc(p.by_account)}
        <div class="pot-act"><button class="btn small ghost" data-pot-in="${p.id}">${L("+ Einlegen", "+ Add")}</button>
          <button class="btn small ghost" data-pot-out="${p.id}" ${p.amount > 0 ? "" : "disabled"}>${L("− Entnehmen", "− Take out")}</button></div>
      </div>`;
  }).join("");
  const freeBy = Object.fromEntries(P.accounts.map((a) => [a.symbol, a.free]));
  const freeTile = `<div class="pot free">
      <div class="pot-head"><i></i><b>${L("Nicht zugeteilt", "Unallocated")}</b></div>
      <div class="pot-amt">${amt(P.free)}</div>
      <small>${L("Frei verfügbar, inkl. Zinsen", "Freely available, incl. interest")}</small>${byAcc(freeBy)}
    </div>`;
  const empty = P.pots.length ? "" : `<p class="hint">${L("Noch keine Töpfe. Lege mit „+ Topf“ z.B. „Notgroschen“ oder „Ferien“ an und verschiebe Geld hinein.",
    "No pots yet. Use “+ Pot” to create e.g. “Emergency fund” or “Holidays” and move money into them.")}</p>`;
  const over = P.over.length ? `<p class="err">${L(`Auf ${P.over.map((a) => `„${esc(accName[a] || a)}“`).join(", ")} ist mehr in Töpfen als auf dem Konto liegt (z.B. nach einer Auszahlung). Bitte Geld aus einem Topf entnehmen.`,
    `${P.over.map((a) => `“${esc(accName[a] || a)}”`).join(", ")} has more money in pots than on the account (e.g. after a withdrawal). Please take money out of a pot.`)}</p>` : "";
  const potName = (id) => (id == null ? L("Nicht zugeteilt", "Unallocated") : null);
  const moves = P.moves.length ? `<details class="pot-moves"><summary>${L(`Verschiebungen (${P.moves.length})`, `Transfers (${P.moves.length})`)}</summary>
      <div class="table-wrap"><table class="table"><tbody>${P.moves.map((m) => `<tr>
        <td>${dateCH(m.date)}</td><td>${esc(m.from_name || potName(m.from_pot) || "–")} → ${esc(m.to_name || potName(m.to_pot) || "–")}${multi ? `<div class="src-tag">${esc(accName[m.account] || m.account)}</div>` : ""}</td>
        <td class="hint">${esc(m.note || "")}</td><td class="num">${amt(m.amount)}</td>
        <td class="num"><button class="del" data-move-del="${m.id}" title="${L("Rückgängig machen", "Undo")}" aria-label="${L("Verschiebung rückgängig machen", "Undo transfer")}">↺</button></td></tr>`).join("")}
      </tbody></table></div></details>` : "";
  $("#pots").innerHTML = `${totalLine}${stack}${over}<div class="pot-grid">${tiles}${freeTile}</div>${empty}${moves}`;
  potDrag();
  for (const b of document.querySelectorAll("[data-pot-edit]")) b.onclick = () => openPot(Number(b.dataset.potEdit));
  for (const b of document.querySelectorAll("[data-pot-in]")) b.onclick = () => openPotMove({ to: Number(b.dataset.potIn) });
  for (const b of document.querySelectorAll("[data-pot-out]")) b.onclick = () => openPotMove({ from: Number(b.dataset.potOut) });
  for (const b of document.querySelectorAll("[data-move-del]")) b.onclick = async () => {
    if (!(await confirmDialog(L("Verschiebung rückgängig machen?", "Undo transfer?"),
      L("Der Betrag geht zurück an die Quelle.", "The amount goes back to where it came from."), L("Rückgängig", "Undo")))) return;
    try {
      await api("/api/pots/move/delete", { method: "POST", body: { id: Number(b.dataset.moveDel), portfolio: state.pid } });
      toast(L("Verschiebung rückgängig gemacht", "Transfer undone")); load();
    } catch (e) { toast(e.message); }
  };
}
// Kacheln der Töpfe mit der Maus verschieben (HTML5 Drag & Drop); «Nicht zugeteilt» bleibt immer am Schluss.
function potDrag() {
  const grid = $("#pots .pot-grid");
  if (!grid) return;
  const order = () => [...grid.querySelectorAll(".pot[data-pot]")].map((t) => Number(t.dataset.pot));
  let drag = null, before = null;
  for (const t of grid.querySelectorAll(".pot[data-pot][draggable=true]")) {
    t.addEventListener("dragstart", (e) => {
      if (e.target.closest("button")) return e.preventDefault();
      drag = t; before = order();
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", t.dataset.pot);      // Firefox startet das Ziehen nur mit Daten
      requestAnimationFrame(() => t.classList.add("dragging"));
    });
    t.addEventListener("dragend", async () => {
      t.classList.remove("dragging");
      const now = order(), was = before;
      drag = before = null;
      if (!was || now.join() === was.join()) return;
      try {
        await api("/api/pots/order", { method: "POST", body: { portfolio: state.pid, order: now } });
      } catch (e) { toast(e.message); }
      load();
    });
  }
  grid.ondragover = (e) => {
    if (!drag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const over = e.target.closest(".pot");
    if (!over || over === drag) return;
    if (over.classList.contains("free")) return grid.insertBefore(drag, over);
    const r = over.getBoundingClientRect();
    const after = e.clientY > r.bottom ? true : e.clientY < r.top ? false : e.clientX > r.left + r.width / 2;
    grid.insertBefore(drag, after ? over.nextSibling : over);
  };
  grid.ondrop = (e) => { if (drag) e.preventDefault(); };
}
function openPot(id = null) {
  const p = id == null ? null : state.summary.pots.pots.find((x) => x.id === id);
  state.editPot = p ? p.id : null;
  $("#potTitle").textContent = p ? L("Topf bearbeiten", "Edit pot") : L("Neuer Topf", "New pot");
  $("#potName").value = p ? p.name : "";
  $("#potTarget").value = p?.target ?? "";
  $("#potDate").value = p?.target_date ?? "";
  $("#potRate").checked = p?.show_rate ?? true;
  $("#potDelete").hidden = !p;
  $("#dlgPot").showModal(); $("#potName").focus();
}
async function savePot() {
  const name = $("#potName").value.trim();
  if (!name) return $("#potName").focus();
  const body = { name, target: $("#potTarget").value, target_date: $("#potDate").value,
    show_rate: $("#potRate").checked, portfolio: state.pid };
  try {
    if (state.editPot != null) await api("/api/pots/update", { method: "POST", body: { ...body, id: state.editPot } });
    else await api("/api/pots", { method: "POST", body });
    $("#dlgPot").close();
    toast(state.editPot != null ? L("Topf gespeichert", "Pot saved") : L(`Topf „${name}“ angelegt`, `Pot “${name}” created`));
    load();
  } catch (e) { toast(e.message); }
}
async function deletePot() {
  const p = state.summary.pots.pots.find((x) => x.id === state.editPot);
  if (!p) return;
  $("#dlgPot").close();
  if (!(await confirmDialog(L(`Topf „${p.name}“ löschen?`, `Delete pot “${p.name}”?`),
    L("Das Geld im Topf wird wieder „nicht zugeteilt“. Kontostand und Transaktionen bleiben unverändert.",
      "The money in the pot becomes “unallocated” again. Account balance and transactions stay unchanged.")))) return;
  try {
    await api("/api/pots/delete", { method: "POST", body: { id: p.id, portfolio: state.pid } });
    toast(L("Topf gelöscht", "Pot deleted")); load();
  } catch (e) { toast(e.message); }
}
/* Verfügbarer Betrag einer Quelle (nicht zugeteilt oder Topf) auf einem Konto */
function potAvail(acc, from) {
  const P = state.summary.pots;
  if (from === POT_FREE) return P.accounts.find((a) => a.symbol === acc)?.free ?? 0;
  return P.pots.find((p) => String(p.id) === from)?.by_account[acc] ?? 0;
}
function potMoveHint() {
  const v = potAvail($("#pmAccount").value, $("#pmFrom").value);
  $("#pmAvail").innerHTML = `${L("Verfügbar", "Available")}: <a href="#" id="pmAll">${amt(Math.max(0, v))}</a>`;
  $("#pmAll").onclick = (e) => { e.preventDefault(); if (v > 0) $("#pmAmount").value = v.toFixed(2); };
}
function openPotMove({ from = null, to = null } = {}) {
  const P = state.summary.pots;
  if (!P.pots.length) { toast(L("Lege zuerst einen Topf an.", "Create a pot first.")); return openPot(); }
  const opts = `<option value="${POT_FREE}">${L("Nicht zugeteilt", "Unallocated")}</option>`
    + P.pots.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("");
  $("#pmFrom").innerHTML = opts; $("#pmTo").innerHTML = opts;
  $("#pmFrom").value = from != null ? String(from) : POT_FREE;
  $("#pmTo").value = to != null ? String(to) : from != null ? POT_FREE : String(P.pots[0].id);
  const accs = P.accounts;
  $("#pmAccount").innerHTML = accs.map((a) => `<option value="${esc(a.symbol)}">${esc(a.name)}</option>`).join("");
  // Konto vorschlagen, auf dem in der gewählten Quelle am meisten liegt
  const best = [...accs].sort((a, b) => potAvail(b.symbol, $("#pmFrom").value) - potAvail(a.symbol, $("#pmFrom").value))[0];
  if (best) $("#pmAccount").value = best.symbol;
  $("#pmAccount").closest("label").hidden = accs.length < 2;
  $("#pmAmount").value = ""; $("#pmNote").value = "";
  $("#pmDate").value = todayIso();
  $("#pmErr").hidden = true;
  potMoveHint();
  $("#dlgPotMove").showModal(); $("#pmAmount").focus();
}
async function savePotMove() {
  const from = $("#pmFrom").value, to = $("#pmTo").value, err = $("#pmErr");
  const fail = (m) => { err.textContent = m; err.hidden = false; };
  if (from === to) return fail(L("Quelle und Ziel sind gleich.", "Source and destination are the same."));
  const amount = Number($("#pmAmount").value);
  if (!(amount > 0)) return fail(L("Bitte einen Betrag eingeben.", "Please enter an amount."));
  try {
    await api("/api/pots/move", { method: "POST", body: { portfolio: state.pid, account: $("#pmAccount").value,
      from: from === POT_FREE ? null : Number(from), to: to === POT_FREE ? null : Number(to),
      amount, date: $("#pmDate").value, note: $("#pmNote").value.trim() } });
    $("#dlgPotMove").close(); toast(L("Geld verschoben", "Money moved")); load();
  } catch (e) { fail(e.message); }
}

/* ---------- Theme ---------- */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $('meta[name="theme-color"]').content = t === "dark" ? "#0d0d0d" : "#f9f9f7";
}
function initTheme() {
  let t = null;
  try { t = localStorage.getItem("fd-theme"); } catch {}
  applyTheme(t || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
}

/* ---------- Beträge verbergen ---------- */
const EYE = `<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
const EYE_OFF = `<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
function applyHide() {
  const b = $("#btnHide");
  b.innerHTML = state.hide ? EYE_OFF : EYE;
  b.title = state.hide ? L("Beträge anzeigen", "Show amounts") : L("Beträge verbergen", "Hide amounts");
  b.setAttribute("aria-label", b.title);
  b.setAttribute("aria-pressed", String(state.hide));
  b.classList.toggle("active", state.hide);
}
try { state.hide = localStorage.getItem("fd-hide") === "1"; } catch {}
applyHide();
$("#btnHide").onclick = () => {
  state.hide = !state.hide;
  try { localStorage.setItem("fd-hide", state.hide ? "1" : "0"); } catch {}
  applyHide();
  if (state.summary) render();
  if (!$("#planView").hidden && typeof renderPlan === "function") renderPlan();
  if (!$("#taxView").hidden && typeof renderTaxReport === "function") renderTaxReport();
};

/* ---------- Events ---------- */
initTheme();
$("#btnEmptyImport").onclick = openImport;
$("#emptyKind").onclick = async (e) => {
  const b = e.target.closest("button");
  if (!b || b.classList.contains("on")) return;
  try { await api("/api/portfolios/kind", { method: "POST", body: { id: state.pid, kind: b.dataset.kind } }); await load(); }
  catch (err) { toast(err.message, 6000); }
};
$("#btnEmptyAdd").onclick = $("#btnAddTx").onclick = openTxNew;
for (const b of document.querySelectorAll("[data-close]")) b.onclick = () => $("#" + b.dataset.close).close();
// Importierte Dateien nach dem Schliessen sofort aus dem Browser-Speicher entfernen
$("#dlgImport").addEventListener("close", () => {
  state.importText = null; state.importFiles = null; state.importRes = null; state.importAccounts = {};
  $("#impFile").value = ""; $("#impResult").innerHTML = "";
});
$("#txAll").onchange = (e) => {
  for (const t of state.filtered || []) e.target.checked ? state.sel.add(t.id) : state.sel.delete(t.id);
  renderTxs();
};
$("#btnBulkDel").onclick = async () => {
  const ids = [...state.sel];
  if (!ids.length || !(await confirmDialog(L(`${ids.length} Transaktionen löschen?`, `Delete ${ids.length} transactions?`),
    L("Die ausgewählten Transaktionen werden aus diesem Portfolio entfernt.", "The selected transactions will be removed from this portfolio.")))) return;
  try {
    const r = await api("/api/transactions/delete", { method: "POST", body: { ids } });
    state.sel.clear(); undoToast(L(`${r.deleted} Transaktionen gelöscht`, `${r.deleted} transactions deleted`), r.undo); await load();
  } catch (e) { toast(e.message); }
};
$("#btnBulkAcc").onclick = () => {
  const ids = [...state.sel];
  if (!ids.length) return;
  const accs = new Set(state.txs.filter((t) => state.sel.has(t.id)).map((t) => t.account || ""));
  $("#accName").value = accs.size === 1 ? [...accs][0] : "";
  $("#accTitle").textContent = L(`${ids.length} ${ids.length === 1 ? "Transaktion" : "Transaktionen"} einem Konto zuweisen`,
    `Assign ${ids.length} ${ids.length === 1 ? "transaction" : "transactions"} to an account`);
  a3AccountList();
  $("#dlgAcc").showModal();
};
$("#accSave").onclick = async () => {
  try {
    const r = await api("/api/transactions/account", { method: "POST",
      body: { ids: [...state.sel], account: $("#accName").value.trim(), portfolio: state.pid } });
    $("#dlgAcc").close(); state.sel.clear();
    toast(L(`${r.updated} Transaktionen zugewiesen`, `${r.updated} transactions assigned`)); load();
  } catch (e) { toast(e.message); }
};
$("#btnTheme").onclick = () => {
  const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(t); try { localStorage.setItem("fd-theme", t); } catch {}
  if (state.summary) render();
};
$("#btnImport").onclick = openImport;
$("#btnAdd").onclick = openTxNew;
$("#txSave").onclick = saveTx;
$("#txForm").onsubmit = (e) => { e.preventDefault(); saveTx(); };
$("#txForm").elements.type.onchange = () => { txFields(); txRecalc(); };
for (const k of ["quantity", "price", "fee"]) $("#txForm").elements[k].oninput = txRecalc;
$("#txForm").elements.total.oninput = () => { txTotalTyped = true; };
$("#txCancel").onclick = closeTx;
$("#dlgTx").querySelector(".dlg-head").onsubmit = (e) => { e.preventDefault(); closeTx(); };
$("#dlgTx").oncancel = (e) => { if (e.target === e.currentTarget) { e.preventDefault(); closeTx(); } };
$("#dlgTx").onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault(); closeTx(); } };   // sonst schliesst ein zweites Esc trotzdem
$("#aSave").onclick = () => saveAsset().catch((e) => toast(e.message));
$("#aTarget").oninput = targetHint;
$("#impCommit").onclick = commitImport;
$("#impFile").onchange = (e) => handleFiles(e.target.files);
$("#impProvider").onchange = () => { clearMapping(); showAccountField(); preview(); };
$("#impPortfolio").onchange = (e) => { state.importAccounts = {}; setImportTarget(Number(e.target.value)); preview(); };
$("#impAccount").onchange = () => preview();
$("#btnPotNew").onclick = () => openPot();
$("#btnPotMove").onclick = () => openPotMove();
$("#potSave").onclick = savePot;
$("#potDelete").onclick = deletePot;
$("#potName").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); savePot(); } };
$("#pmSave").onclick = savePotMove;
$("#pmAccount").onchange = potMoveHint;
$("#pmFrom").onchange = potMoveHint;
const drop = $("#drop");
["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => handleFiles(e.dataTransfer.files));
$("#rangeSeg").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  state.range = b.dataset.r;
  document.querySelectorAll("#rangeSeg button").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
  renderChart();
};
$("#txSearch").oninput = () => { state.txLimit = TX_PAGE; renderTxs(); };
$("#txSource").onchange = () => { state.txLimit = TX_PAGE; $("#btnDelSource").hidden = !$("#txSource").value; renderTxs(); };
$("#txMore").onclick = () => { state.txLimit += 100; renderTxs(); };
$("#btnDelSource").onclick = async () => {
  const src = $("#txSource").value;
  if (!src || !(await confirmDialog(L(`Quelle „${src}“ löschen?`, `Delete source “${src}”?`),
    L(`Alle Transaktionen der Quelle „${src}“ in diesem Portfolio werden entfernt, auch solche aus früheren Importen.`, `All transactions from source “${src}” in this portfolio will be removed, including those from earlier imports.`)))) return;
  try {
    const r = await api("/api/transactions/delete-source", { method: "POST", body: { source: src, portfolio: state.pid } });
    $("#txSource").value = ""; undoToast(L(`${r.deleted} Transaktionen gelöscht`, `${r.deleted} transactions deleted`), r.undo); await load();
  } catch (e) { toast(e.message, 6000); }
};
$("#btnRefresh").onclick = async () => {
  const b = $("#btnRefresh"); b.classList.add("loading"); b.disabled = true;
  try {
    const r = await api("/api/refresh", { method: "POST" });
    const n = Object.keys(r.errors || {}).length;
    toast(n ? L(`Kurse aktualisiert – ${n} Ticker fehlgeschlagen`, `Prices updated – ${n} tickers failed`) : L("Kurse aktualisiert", "Prices updated"));
    await load();
  } catch (e) { toast(e.message); }
  b.classList.remove("loading"); b.disabled = false;
};
let rz, rzW = innerWidth; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => {
  if (state.summary && innerWidth !== rzW) renderChart();   // nur Höhe geändert (Adressleiste am Handy): nichts neu zeichnen
  rzW = innerWidth; tabIndPos = null; placeTabInd(); }, 120); });

/* ---------- Anmeldung ---------- */
let authMode = "login", authNeedCode = false, authSetupCode = false, authRegOpen = false, appShown = false;
function showAuth(mode) {
  authMode = mode;
  $("#topbar").hidden = true; $("#app").hidden = $("#botNav").hidden = true; $("#authView").hidden = false;
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  const rec = mode === "recover";
  $("#authForm").hidden = rec; $("#recForm").hidden = !rec;
  if (rec) { $("#recErr").hidden = true; $("#recForm").elements.rcode.focus(); return; }
  const setup = mode === "setup", reg = mode === "register";
  if (setup || reg) authNeedCode = false;
  $("#authTitle").textContent = setup ? L("Willkommen – Zugang einrichten", "Welcome – set up your login")
    : reg ? L("Neues Konto erstellen", "Create a new account") : L("Anmelden", "Sign in");
  $("#authSub").textContent = setup
    ? L("Lege Benutzername und Passwort für dein Finanz-Dashboard fest. Mindestens 8 Zeichen.", "Choose a username and password for your finance dashboard. At least 8 characters.")
    : reg ? L("Du erhältst ein eigenes, leeres Dashboard – andere Benutzer sehen deine Daten nicht. Passwort mindestens 8 Zeichen.",
      "You get your own, empty dashboard – other users cannot see your data. Password at least 8 characters.")
    : L("Melde dich an, um dein Portfolio zu sehen.", "Sign in to see your portfolio.");
  $("#authRepeat").hidden = !(setup || reg);
  $("#authSetupField").hidden = $("#authSetupHint").hidden = !(setup && authSetupCode);
  const f = $("#authForm");
  f.elements.password.autocomplete = setup || reg ? "new-password" : "current-password";
  if (setup && !f.elements.username.value) f.elements.username.value = "admin";
  $("#authSubmit").textContent = setup ? L("Zugang einrichten", "Set up login") : reg ? L("Konto erstellen", "Create account") : L("Anmelden", "Sign in");
  $("#authErr").hidden = true;
  $("#authCodeField").hidden = !authNeedCode; $("#authForgot").hidden = setup || reg;
  const rb = $("#authRegister");
  rb.hidden = setup || !(authRegOpen || reg);
  rb.textContent = reg ? L("Ich habe schon ein Konto – anmelden", "I already have an account – sign in") : L("Neues Konto erstellen", "Create a new account");
  (authNeedCode ? f.elements.code : setup && authSetupCode ? f.elements.setupcode
    : setup || reg || !f.elements.username.value ? f.elements.username : f.elements.password).focus();
}
function showApp() {
  if (appShown) { location.reload(); return; }   // anderer Benutzer angemeldet: Seite mit frischem Zustand laden
  appShown = true; state.intro = true;
  $("#authView").hidden = true; $("#topbar").hidden = false; $("#app").hidden = $("#botNav").hidden = false;
  applyRoute();
  load().catch(() => {});        // die Meldung steht im Dashboard (loadBox)
  loadUpdate();
}
$("#authForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, err = $("#authErr");
  const username = f.elements.username.value.trim(), password = f.elements.password.value;
  const fail = (m, field) => { formErr("#authErr", m, field); if (field) field.focus(); };
  formErr("#authErr");
  if (!username) return fail(password ? L("Bitte den Benutzernamen eingeben.", "Please enter the username.") : L("Bitte Benutzername und Passwort eingeben.", "Please enter username and password."), f.elements.username);
  if (!password) return fail(L("Bitte das Passwort eingeben.", "Please enter the password."), f.elements.password);
  const isNew = authMode === "setup" || authMode === "register";
  if (isNew) {
    if (password.length < 8) return fail(L("Das Passwort muss mindestens 8 Zeichen lang sein.", "The password must be at least 8 characters long."), f.elements.password);
    if (password !== f.elements.password2.value) return fail(L("Die Passwörter stimmen nicht überein.", "The passwords do not match."), f.elements.password2);
    if (authSetupCode && authMode === "setup" && !f.elements.setupcode.value.trim()) return fail(L("Bitte den Einrichtungscode eingeben.", "Please enter the setup code."), f.elements.setupcode);
  }
  $("#authSubmit").disabled = true;
  try {
    const body = { username, password, lang: LANG };
    if (authMode !== "setup" && authNeedCode) body.code = f.elements.code.value.trim();
    if (authMode === "setup" && authSetupCode) body.setup_code = f.elements.setupcode.value.trim();
    if (isNew) delete body.code;
    const r = await api(authMode === "setup" ? "/api/setup" : authMode === "register" ? "/api/register" : "/api/login", { method: "POST", body });
    f.elements.password.value = ""; f.elements.password2.value = ""; f.elements.code.value = ""; f.elements.setupcode.value = "";
    authNeedCode = false;
    if (r.lang && r.lang !== LANG) applyLanguage(r.lang);
    if (typeof r.news === "boolean") state.newsOn = r.news;
    if (r.recovery_code) await showRecoveryCode(r.recovery_code);
    showApp();
  } catch (ex) {
    if (ex.message === "totp_required") {
      authNeedCode = true;
      $("#authCodeField").hidden = false;
      fail(L("Bitte den Code aus der Authenticator-App eingeben.", "Please enter the code from your authenticator app."), f.elements.code);
    } else fail(ex.message);
  }
  $("#authSubmit").disabled = false;
};
$("#authForgot").onclick = () => {
  $("#authErr").hidden = true;
  const rf = $("#recForm");
  if (!rf.elements.username.value) rf.elements.username.value = $("#authForm").elements.username.value.trim();
  showAuth("recover");
};
$("#authRegister").onclick = () => {
  const f = $("#authForm");
  f.elements.password.value = ""; f.elements.password2.value = "";
  if (authMode !== "register") f.elements.username.value = "";
  showAuth(authMode === "register" ? "login" : "register");
};
$("#recBack").onclick = () => showAuth("login");
$("#recForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, err = $("#recErr");
  const fail = (m, field) => { formErr("#recErr", m, field); if (field) field.focus(); };
  const code = f.elements.rcode.value.trim(), password = f.elements.password.value;
  formErr("#recErr");
  if (!code) return fail(L("Bitte den Wiederherstellungscode eingeben.", "Please enter the recovery code."), f.elements.rcode);
  if (!password) return fail(L("Bitte ein neues Passwort eingeben.", "Please enter a new password."), f.elements.password);
  if (password.length < 8) return fail(L("Das Passwort muss mindestens 8 Zeichen lang sein.", "The password must be at least 8 characters long."), f.elements.password);
  if (password !== f.elements.password2.value) return fail(L("Die Passwörter stimmen nicht überein.", "The passwords do not match."), f.elements.password2);
  err.hidden = true;
  const btn = f.querySelector("button[type=submit]"); btn.disabled = true;
  try {
    const r = await api("/api/recovery", { method: "POST", body: { username: f.elements.username.value.trim(), code, password } });
    f.reset(); authNeedCode = false;
    await showRecoveryCode(r.recovery_code, true);
    showApp();
  } catch (ex) { fail(ex.message); }
  btn.disabled = false;
};

/* Wiederherstellungscode einmalig anzeigen; weiter erst nach Bestätigung */
function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  return new Promise((res, rej) => {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy") ? res() : rej(new Error("copy")); } catch (x) { rej(x); } finally { ta.remove(); }
  });
}
function wireCopy(btn, getText) {
  btn.onclick = () => copyText(getText()).then(() => toast(L("Kopiert", "Copied")), () => toast(L("Kopieren nicht möglich – bitte von Hand markieren", "Copy not possible – please select it manually")));
}
function showRecoveryCode(code, afterReset = false) {
  return new Promise((resolve) => {
    const d = $("#dlgRecovery"), ack = $("#rcAck");
    $("#rcCode").textContent = code;
    $("#rcTitle").textContent = L("Wiederherstellungscode – jetzt sicher aufbewahren", "Recovery code – store it safely now");
    $("#rcText").textContent = (afterReset ? L("Dein Passwort wurde zurückgesetzt, der alte Code ist ungültig. ", "Your password was reset and the old code is no longer valid. ") : "")
      + L("Mit diesem Code kannst du ein vergessenes Passwort zurücksetzen. Er wird nur dieses eine Mal angezeigt. Bewahre ihn getrennt vom Passwort auf (z.B. im Passwortmanager oder ausgedruckt).",
        "With this code you can reset a forgotten password. It is shown only this once. Keep it separate from your password (e.g. in a password manager or printed out).");
    $("#rcCopy").textContent = L("Kopieren", "Copy"); $("#rcOk").textContent = L("Weiter", "Continue");
    $("#rcAck").nextElementSibling.textContent = L("Ich habe den Code gespeichert", "I have saved the code");
    ack.checked = false; $("#rcOk").disabled = true;
    ack.onchange = () => { $("#rcOk").disabled = !ack.checked; };
    wireCopy($("#rcCopy"), () => code);
    $("#rcOk").onclick = () => { if (!ack.checked) return; d.close(); $("#rcCode").textContent = ""; resolve(); };
    d.oncancel = (e) => e.preventDefault();
    d.showModal();
  });
}

/* ---------- Einstellungen ---------- */
const SET_ROUTE = "#/einstellungen";
const isSettingsRoute = () => location.hash === SET_ROUTE || location.hash.startsWith(SET_ROUTE + "/");
function applyRoute() {
  const settings = isSettingsRoute(), plan = location.hash === "#/vorsorge", taxes = location.hash === "#/steuern";
  $("#btnPlan").setAttribute("aria-pressed", plan); $("#btnSettings").setAttribute("aria-pressed", settings);
  const back = $("#dashView").hidden && !(settings || plan || taxes);
  if (!settings && !$("#settingsView").hidden) flushSettings();   // offene Eingaben vor dem Verlassen speichern
  $("#dashView").hidden = settings || plan || taxes; $("#taxView").hidden = !taxes; $("#settingsView").hidden = !settings; $("#planView").hidden = !plan;
  $("#btnSettings").classList.toggle("active", settings);
  $("#btnPlan").classList.toggle("active", plan);
  if (settings) { showSetTab(location.hash.slice(SET_ROUTE.length + 1) || setTabLast(), false); loadSettings(); }
  if (plan && typeof loadPlan === "function") loadPlan();
  $("#btnTax").setAttribute("aria-pressed", taxes); $("#btnTax").classList.toggle("active", taxes);
  for (const a of document.querySelectorAll("#botNav [data-nav]")) {
    if (a.dataset.nav === (plan ? "plan" : taxes ? "tax" : settings ? "" : "dash")) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  if (taxes && typeof loadTax === "function") loadTax();
  if (back) { state.intro = true; if (state.summary) render(); }   // zurück zum Dashboard: wieder einblenden
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", applyRoute);
/* Reiter der Einstellungen: Adresse #/einstellungen/<reiter>, Wechsel ohne neuen Verlaufseintrag */
const setTabs = () => [...document.querySelectorAll("#setTabs .set-tab")];
function setTabLast() { try { return sessionStorage.getItem("fd-set-tab") || ""; } catch { return ""; } }
function showSetTab(name, focus) {
  const tabs = setTabs().filter((b) => !b.hidden);
  const tab = tabs.find((b) => b.dataset.tab === name) || tabs[0];
  if (!tab) return;
  for (const b of setTabs()) {
    const on = b === tab;
    b.classList.toggle("on", on); b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
    $("#setPane-" + b.dataset.tab).hidden = !on;
  }
  try { sessionStorage.setItem("fd-set-tab", tab.dataset.tab); } catch {}
  const want = `${SET_ROUTE}/${tab.dataset.tab}`;
  if (isSettingsRoute() && location.hash !== want) history.replaceState(null, "", want);
  if (focus) tab.focus();
  tab.scrollIntoView({ block: "nearest", inline: "nearest" });
  syncUpdGo(); syncTabFade();
}
/* Hinweis im Kopf, solange ein Update bereitliegt und ein anderer Reiter offen ist (am Handy liegt «Updates» ausserhalb) */
function syncUpdGo() {
  const st = (typeof upd !== "undefined" && upd.st) || {}, tab = $("#setTab-updates"), b = $("#setUpdGo");
  b.hidden = !(st.available && st.behind > 0) || tab.hidden || tab.classList.contains("on");
  if (!b.hidden) b.textContent = updSummary(st).head;
}
$("#setUpdGo").onclick = () => showSetTab("updates", true);
/* Weicher Rand zeigt, dass es seitlich weitere Reiter gibt */
function syncTabFade() {
  const n = $("#setTabs"), rest = n.scrollWidth - n.clientWidth - n.scrollLeft;
  n.classList.toggle("more-r", rest > 8); n.classList.toggle("more-l", n.scrollLeft > 8);
}
$("#setTabs").addEventListener("scroll", syncTabFade, { passive: true });
window.addEventListener("resize", syncTabFade);
/* Meldung zu einem Formular bzw. Feld: sichtbar, vorgelesen und am Feld markiert */
function formErr(id, msg, field) {
  const e = $(id), scope = e.closest("form");
  if (scope) for (const x of scope.querySelectorAll(`[aria-describedby="${e.id}"]`)) { x.removeAttribute("aria-invalid"); x.removeAttribute("aria-describedby"); }
  e.textContent = msg || ""; e.hidden = !msg;
  if (msg && field) { field.setAttribute("aria-invalid", "true"); field.setAttribute("aria-describedby", e.id); }
}
/* Speicherstatus im Kartenkopf: "" = Ruhe, busy, ok, open (noch nicht gespeichert), err */
function saveState(id, st) {
  const el = $(id);
  el.dataset.st = st;
  el.textContent = { busy: L("Speichern …", "Saving …"), ok: L("Gespeichert ✓", "Saved ✓"), open: L("Noch nicht gespeichert", "Not saved yet"), err: L("Nicht gespeichert", "Not saved") }[st]
    || (id === "#accState" ? "" : L("wird automatisch gespeichert", "saved automatically"));
  el.classList.toggle("err", st === "err");
}
/* Reiter ohne sichtbare Karte ausblenden (z.B. «Benutzer» nur für Administratoren) */
function syncSetTabs() {
  for (const b of setTabs())
    b.hidden = ![...$("#setPane-" + b.dataset.tab).querySelectorAll(".settings-card")].some((c) => !c.hidden);
  const cur = setTabs().find((b) => b.classList.contains("on"));
  if (!cur || cur.hidden) showSetTab(cur ? "" : setTabLast(), false);
}
$("#setTabs").addEventListener("click", (e) => {
  const b = e.target.closest(".set-tab");
  if (b) showSetTab(b.dataset.tab, false);
});
$("#setTabs").addEventListener("keydown", (e) => {
  const tabs = setTabs().filter((b) => !b.hidden), i = tabs.indexOf(document.activeElement);
  if (i < 0) return;
  const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (j === undefined) return;
  e.preventDefault();
  showSetTab(tabs[(j + tabs.length) % tabs.length].dataset.tab, true);
});
async function loadSettings() {
  try {
    const s = await api("/api/settings");
    if (!state.portfolios.length) await loadPortfolios();
    renderPfList();
    const g = $("#formGeneral"), a = $("#formAccount");
    const keepGen = gen.dirty || gen.busy;   // offene Eingaben nicht mit dem gespeicherten Stand überschreiben
    if (!keepGen) {
    g.elements.title.value = s.title;
    $("#setBase").innerHTML = s.currencies.map((c) => `<option ${c === s.base ? "selected" : ""}>${c}</option>`).join("");
    const mins = [...(s.price_intervals || [])];
    if (s.price_default && !mins.includes(s.price_default)) mins.push(s.price_default);   // FD_PRICE_TTL ausserhalb der Liste
    $("#setTtl").innerHTML = mins.sort((x, y) => x - y).map((m) => `<option value="${m}" ${m === s.price_interval ? "selected" : ""}>${esc(intervalText(m))}</option>`).join("");
    $("#setLang").value = LANG;
    $("#setNews").checked = s.news !== false;
    $("#setBench").value = s.benchmark || "";
    saveState("#genState", $("#genState").dataset.st === "ok" ? "ok" : "");
    renderBenchState(s);
    }
    if (!accDirty()) a.elements.username.value = s.user || "";
    a.dataset.user = s.user || ""; saveState("#accState", accDirty() ? "open" : ""); state.user = s.user || "";
    for (const el of document.querySelectorAll("[data-user]")) el.value = s.user || "";   // Passwortmanager: zu welchem Konto das Passwort gehört
    $("#setSessions").textContent = L(`${s.sessions} aktive ${s.sessions === 1 ? "Sitzung" : "Sitzungen"} (angemeldete Browser/Geräte). Sitzungen laufen nach 30 Tagen ab.`,
      `${s.sessions} active ${s.sessions === 1 ? "session" : "sessions"} (signed-in browsers/devices). Sessions expire after 30 days.`);
    renderTotp(s);
    $("#setTabDot-sicherheit").hidden = !!s.recovery;
    $("#recState").innerHTML = s.recovery
      ? esc(L("Ein Wiederherstellungscode ist vorhanden. Aus Sicherheitsgründen wird er nicht mehr angezeigt – bei Verlust kannst du einen neuen erzeugen (der alte wird dann ungültig).",
        "A recovery code exists. For security it is not shown again – if you lose it you can generate a new one (the old one becomes invalid)."))
      : `<span class="warn"><b>${esc(L("Es gibt noch keinen Wiederherstellungscode.", "There is no recovery code yet."))}</b></span> `
        + esc(L("Erzeuge jetzt einen und bewahre ihn sicher auf – ohne Code bleibt bei einem vergessenen Passwort lokal nur ein Neubeginn, bei dem alle Daten gelöscht werden (auf einem Server der Befehl im Container).",
          "Generate one now and keep it safe – without a code, a forgotten password locally means starting over with all data deleted (on a server: the command in the container)."));
    loadAuthLog();
    $("#usersCard").hidden = !s.admin; $("#updCard").hidden = !s.admin;
    if (s.admin) loadUsers();
    if (s.admin) loadUpdate(true).then(() => { if (updWaiting() || (upd.st && upd.st.busy)) { upd.since = upd.since || Date.now(); updPoll(); } });
    $("#localCard").hidden = !s.local;
    $("#widgetCard").hidden = !!s.local;          // lokal nur über 127.0.0.1 erreichbar: kein Widget möglich
    if (!s.local) { loadWidgets(); widgetScript().catch(() => {}); }
    else state.widgetCount = 0;
    loadBackups();
    syncSetTabs();
    state.localStarter = s.local ? s.local.starter : null;
    if (s.local) $("#setLocal").textContent = L(
      `Läuft lokal auf diesem Computer (nur hier erreichbar) · Version ${s.local.version || "–"} · Daten in ${s.local.data_dir}`,
      `Running locally on this computer (reachable only here) · version ${s.local.version || "–"} · data in ${s.local.data_dir}`);
    $("#setData").textContent = L(`Zurzeit gespeichert: ${s.transactions} Transaktionen.`, `Currently stored: ${s.transactions} transactions.`);
    $("#setConn").textContent = s.https ? L("Verbindung verschlüsselt (HTTPS).", "Connection encrypted (HTTPS).") : L("Verbindung unverschlüsselt (HTTP).", "Connection unencrypted (HTTP).");
    state.recovery = !!s.recovery; $("#btnRecAsk").classList.toggle("primary", !s.recovery); $("#btnRecAsk").classList.toggle("ghost", !!s.recovery);
  } catch (e) { toast(e.message); }
}
/* Zwei-Faktor */
function renderTotp(s) {
  const on = !!s.totp, pending = !!state.totpSetup;
  $("#totpState").textContent = on
    ? L("Eingeschaltet: Bei der Anmeldung wird zusätzlich ein Code aus der Authenticator-App verlangt.", "On: signing in additionally requires a code from your authenticator app.")
    : pending ? L("Einrichtung läuft – bestätige den Code, damit die Zwei-Faktor-Anmeldung aktiv wird.", "Setup in progress – confirm a code to activate two-factor sign-in.")
    : L("Ausgeschaltet. Optional: Schützt dein Konto zusätzlich mit einem Code aus einer Authenticator-App.", "Off. Optional: protects your account with a code from an authenticator app.");
  // Das Passwort wird erst nach dem Klick abgefragt
  state.totpOn = on;
  const open = !!state.totpOpen;
  $("#totpAsk").hidden = open || pending; $("#btnTotpAsk").textContent = on ? L("Ausschalten …", "Switch off …") : L("Einschalten …", "Switch on …");
  $("#formTotpStart").hidden = on || pending || !open; $("#formTotpConfirm").hidden = on || !pending; $("#formTotpOff").hidden = !on || !open;
}
$("#btnTotpAsk").onclick = () => {
  state.totpOpen = true; renderTotp({ totp: state.totpOn });
  (state.totpOn ? $("#formTotpOff") : $("#formTotpStart")).elements.password.focus();
};
function showRecForm(open) { $("#recAsk").hidden = open; $("#formRecNew").hidden = !open; }
$("#btnRecAsk").onclick = () => { showRecForm(true); $("#formRecNew").elements.password.focus(); };
for (const b of document.querySelectorAll("[data-pwcancel]")) b.onclick = () => {
  b.closest("form").reset();
  if (b.dataset.pwcancel === "rec") { formErr("#recNewErr"); showRecForm(false); $("#btnRecAsk").focus(); return; }
  formErr("#totpErr"); formErr("#totpErr3");
  state.totpOpen = false; renderTotp({ totp: state.totpOn }); $("#btnTotpAsk").focus();
};
function totpErr(id, m) {
  const f = $(id).closest("form").elements, k = f.code && (!f.password || /code/i.test(m || "")) ? f.code : f.password;
  formErr(id, m, k); if (m) k.focus();
}
$("#formTotpStart").onsubmit = async (e) => {
  e.preventDefault(); const f = e.target; totpErr("#totpErr");
  if (!f.elements.password.value) return totpErr("#totpErr", L("Bitte das aktuelle Passwort eingeben.", "Please enter your current password."));
  try {
    const r = await api("/api/account/totp/start", { method: "POST", body: { password: f.elements.password.value } });
    f.reset(); state.totpSetup = r; state.totpOpen = false;
    $("#totpKey").textContent = r.secret.replace(/(.{4})/g, "$1 ").trim();
    $("#totpLink").href = r.uri;
    try { $("#totpQr").replaceChildren(QR.svg(r.uri, 184)); } catch { $("#totpQr").replaceChildren(); }
    $("#formTotpConfirm").elements.code.value = ""; totpErr("#totpErr2");
    renderTotp({ totp: false }); $("#formTotpConfirm").elements.code.focus();
  } catch (ex) { totpErr("#totpErr", ex.message); }
};
wireCopy($("#btnTotpCopy"), () => (state.totpSetup || {}).secret || "");
$("#btnTotpCancel").onclick = () => { state.totpSetup = null; $("#totpKey").textContent = ""; $("#totpQr").replaceChildren(); loadSettings(); };
$("#formTotpConfirm").onsubmit = async (e) => {
  e.preventDefault(); const f = e.target; totpErr("#totpErr2");
  try {
    await api("/api/account/totp/confirm", { method: "POST", body: { code: f.elements.code.value } });
    state.totpSetup = null; $("#totpKey").textContent = ""; $("#totpQr").replaceChildren(); f.reset();
    toast(L("Zwei-Faktor-Anmeldung eingeschaltet", "Two-factor sign-in switched on")); loadSettings();
  } catch (ex) { totpErr("#totpErr2", ex.message); }
};
$("#formTotpOff").onsubmit = async (e) => {
  e.preventDefault(); const f = e.target; totpErr("#totpErr3");
  try {
    await api("/api/account/totp/disable", { method: "POST", body: { password: f.elements.password.value, code: f.elements.code.value } });
    f.reset(); state.totpOpen = false; toast(L("Zwei-Faktor-Anmeldung ausgeschaltet", "Two-factor sign-in switched off")); loadSettings();
  } catch (ex) { totpErr("#totpErr3", ex.message); }
};
$("#formRecNew").onsubmit = async (e) => {
  e.preventDefault(); const f = e.target, pw = f.elements.password; formErr("#recNewErr");
  const fail = (m) => { formErr("#recNewErr", m, pw); pw.focus(); };
  if (!pw.value) return fail(L("Bitte das aktuelle Passwort eingeben.", "Please enter your current password."));
  try {
    const r = await api("/api/account/recovery/new", { method: "POST", body: { password: f.elements.password.value } });
    f.reset(); showRecForm(false); await showRecoveryCode(r.recovery_code); loadSettings();
  } catch (ex) { fail(ex.message); }
};

/* Anmeldeprotokoll */
const authEvent = (e) => ({
  setup: L("Zugang eingerichtet", "Login set up"), login_ok: L("Angemeldet", "Signed in"),
  login_fail: L("Fehlversuch (Passwort)", "Failed attempt (password)"), login_blocked: L("Gesperrt (zu viele Fehlversuche)", "Blocked (too many failed attempts)"),
  totp_fail: L("Fehlversuch (Code)", "Failed attempt (code)"), password_fail: L("Fehlversuch (Passwort in den Einstellungen)", "Failed attempt (password in settings)"), password_changed: L("Passwort geändert", "Password changed"),
  recovery_used: L("Passwort per Wiederherstellungscode zurückgesetzt", "Password reset with recovery code"),
  recovery_fail: L("Fehlversuch (Wiederherstellungscode)", "Failed attempt (recovery code)"),
  setup_fail: L("Fehlversuch (Einrichtungscode)", "Failed attempt (setup code)"),
  recovery_new: L("Neuer Wiederherstellungscode", "New recovery code"), totp_on: L("Zwei-Faktor eingeschaltet", "Two-factor switched on"),
  totp_off: L("Zwei-Faktor ausgeschaltet", "Two-factor switched off"), reset_cli: L("Anmeldung per Befehl zurückgesetzt", "Sign-in reset via command"),
  logout_others: L("Andere Geräte abgemeldet", "Other devices signed out"), register: L("Konto erstellt", "Account created"),
  user_deleted: L("Benutzer gelöscht", "User deleted"),
  widget_login: L("Widget angemeldet", "Widget signed in"), widget_revoked: L("Widget-Zugang widerrufen", "Widget access revoked") }[e] || e);
/* iPhone-Widget (Scriptable): Skript kopieren, Widget-Zugänge anzeigen und widerrufen */
async function loadWidgets() {
  try {
    const r = await api("/api/widget/tokens");
    const fmt = (ts) => new Date(ts * 1000).toLocaleString(LANG === "en" ? "en-GB" : "de-CH", { dateStyle: "medium", timeStyle: "short" });
    const day = (ts) => new Date(ts * 1000).toLocaleDateString(LANG === "en" ? "en-GB" : "de-CH", { dateStyle: "medium" });
    const list = $("#widgetList");
    state.widgetCount = r.tokens.length; wd.r = r;
    if (document.activeElement !== $("#widgetDays")) showWidgetDays(r.days);
    if (!$("#wdState").dataset.st) saveState("#wdState", "");
    list.innerHTML = r.tokens.map((w) => `<li data-id="${w.id}"><span class="ev">${esc(w.name || "Widget")}</span>
      <span class="t">${esc(w.expires == null ? L("unbegrenzt gültig", "valid indefinitely") : L(`gültig bis ${day(w.expires)}`, `valid until ${day(w.expires)}`))} · ${esc(w.last_used ? L(`zuletzt ${fmt(w.last_used)}`, `last used ${fmt(w.last_used)}`) : L("noch nicht abgerufen", "not used yet"))}</span>
      <button class="btn small ghost danger" type="button">${esc(L("Widerrufen", "Revoke"))}</button></li>`).join("")
      || `<li class="hint">${esc(L("Noch kein Widget angemeldet.", "No widget signed in yet."))}</li>`;
    $("#btnWidgetRevokeAll").hidden = r.tokens.length < 2;
    for (const li of list.querySelectorAll("li[data-id]")) {
      li.querySelector("button").onclick = () => revokeWidget(Number(li.dataset.id), li.querySelector(".ev").textContent);
    }
  } catch (e) { /* optional */ }
}
async function revokeWidget(id, name) {
  if (!(await confirmDialog(id === "all" ? L("Alle Widget-Zugänge widerrufen?", "Revoke all widget access?") : L(`Zugang von „${name}“ widerrufen?`, `Revoke access for “${name}”?`),
    L("Das Widget zeigt danach keine Zahlen mehr, bis du dich darin neu anmeldest.", "The widget stops showing figures until you sign in there again."), L("Widerrufen", "Revoke")))) return;
  try { await api("/api/widget/tokens/delete", { method: "POST", body: { id } }); toast(L("Widget-Zugang widerrufen", "Widget access revoked")); loadWidgets(); }
  catch (e) { toast(e.message); }
}
$("#btnWidgetRevokeAll").onclick = () => revokeWidget("all");
const wd = { r: null };
// Gültigkeit neuer und bestehender Widget-Zugänge: Anzahl Tage oder unbegrenzt
function showWidgetDays(days) {
  if (typeof days !== "number") return;
  $("#widgetMode").value = days === 0 ? "forever" : "days";
  if (days > 0) $("#widgetDays").value = days;
  else if (!$("#widgetDays").value) $("#widgetDays").value = 30;
  syncWidgetDays();
}
function syncWidgetDays() {
  const forever = $("#widgetMode").value === "forever";
  $("#widgetDaysField").hidden = forever;
  $("#widgetDays").required = !forever;
}
$("#widgetMode").onchange = () => { syncWidgetDays(); saveWidgetDays(); };
$("#widgetDays").onchange = () => saveWidgetDays();
$("#formWidgetDays").onsubmit = (ev) => { ev.preventDefault(); $("#widgetDays").blur(); };
async function saveWidgetDays() {
  formErr("#wdErr");
  const forever = $("#widgetMode").value === "forever";
  const days = forever ? 0 : Number($("#widgetDays").value);
  if (!forever && !(Number.isInteger(days) && days >= 1 && days <= 3650)) {
    saveState("#wdState", "err");
    return formErr("#wdErr", L("Bitte eine ganze Zahl von 1 bis 3650 Tagen eingeben.", "Please enter a whole number from 1 to 3650 days."), $("#widgetDays"));
  }
  // Gerechnet ab der Anmeldung: Eine kürzere Frist kann bestehende Zugänge sofort beenden
  const now = Date.now() / 1000, out = forever ? 0 : ((wd.r && wd.r.tokens) || []).filter((t) => (t.created || 0) + days * 86400 < now).length;
  if (out && !(await confirmDialog(L("Gültigkeit verkürzen?", "Shorten validity?"),
    L(`Mit ${days} Tagen ${out === 1 ? "läuft 1 Widget-Zugang" : `laufen ${out} Widget-Zugänge`} sofort ab. ${out === 1 ? "Dieses Widget" : "Diese Widgets"} musst du danach neu anmelden.`,
      `With ${days} days, ${out} widget access${out === 1 ? " expires" : "es expire"} immediately. You need to sign in there again.`), L("Verkürzen", "Shorten")))) {
    showWidgetDays(wd.r.days); return saveState("#wdState", "");
  }
  saveState("#wdState", "busy");
  try { await api("/api/widget/days", { method: "POST", body: { days } }); saveState("#wdState", "ok"); loadWidgets(); }
  catch (e) { saveState("#wdState", "err"); toast(e.message); }
}
// Skript vorab laden: Safari erlaubt das Kopieren nur direkt im Klick, nicht erst nach einem Netzwerkabruf
async function widgetScript() {
  if (state.widgetScript) return state.widgetScript;
  const r = await fetch("/scriptable-widget.js", { cache: "no-store" });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return (state.widgetScript = (await r.text()).replace("const DEFAULT_SERVER = \"\";", `const DEFAULT_SERVER = ${JSON.stringify(location.origin)};`));
}
$("#btnWidgetCopy").onclick = () => {
  const done = () => toast(L("Skript kopiert – in Scriptable ein neues Skript anlegen und einfügen", "Script copied – create a new script in Scriptable and paste it"));
  const fail = () => toast(L("Kopieren nicht möglich – bitte das Skript herunterladen", "Copy not possible – please download the script"));
  if (state.widgetScript) return copyText(state.widgetScript).then(done, fail);
  widgetScript().then(copyText).then(done, fail);
};
/* Benutzerverwaltung (nur Administrator) */
async function loadUsers() {
  try {
    const r = await api("/api/users");
    $("#setRegistration").checked = !!r.registration;
    const list = $("#userList");
    list.innerHTML = r.users.map((u) => `<div class="pf-row user-row" data-uid="${u.id}">
        <span class="pf-name">${esc(u.username)}${u.admin ? ` <span class="active-chip">${L("Administrator", "Administrator")}</span>` : ""}${u.username === state.user ? ` <span class="hint">(${L("du", "you")})</span>` : ""}</span>
        <span class="hint">${u.transactions == null ? "–" : u.transactions} ${L("Transaktionen", "transactions")}</span>
        <span class="pf-actions">${u.admin ? "" : `<button class="btn small ghost danger" data-act="delete">${L("Löschen", "Delete")}</button>`}</span></div>`).join("");
    for (const row of list.querySelectorAll(".user-row")) {
      const btn = row.querySelector('[data-act="delete"]');
      if (!btn) continue;
      const name = row.querySelector(".pf-name").firstChild.textContent;
      btn.onclick = async () => {
        if (!(await confirmDialog(L(`Benutzer „${name}“ löschen?`, `Delete user “${name}”?`),
          L("Das Konto und alle seine Portfolios, Transaktionen und Einstellungen werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.",
            "The account and all its portfolios, transactions and settings are deleted permanently. This cannot be undone.")))) return;
        try { await api("/api/users/delete", { method: "POST", body: { id: Number(row.dataset.uid) } }); toast(L("Benutzer gelöscht", "User deleted")); loadUsers(); }
        catch (e) { toast(e.message); }
      };
    }
  } catch (e) { toast(e.message); }
}
$("#setRegistration").onchange = async (e) => {
  try {
    const r = await api("/api/users/registration", { method: "POST", body: { enabled: e.target.checked } });
    toast(r.registration ? L("Registrierung erlaubt", "Sign-up allowed") : L("Registrierung ausgeschaltet", "Sign-up switched off"));
  } catch (ex) { e.target.checked = !e.target.checked; toast(ex.message); }
};
async function loadAuthLog() {
  try {
    const r = await api("/api/auth/log");
    const fmt = (ts) => new Date(ts * 1000).toLocaleString(LANG === "en" ? "en-GB" : "de-CH", { dateStyle: "medium", timeStyle: "short" });
    const last = r.last_login ? L(`Letzte Anmeldung: ${fmt(r.last_login.ts)} (${r.last_login.ip})`, `Last sign-in: ${fmt(r.last_login.ts)} (${r.last_login.ip})`) : L("Letzte Anmeldung: –", "Last sign-in: –");
    const n = r.fails_30d;
    const el = $("#authSummary");
    el.innerHTML = esc(last) + " · " + (n ? `<span class="warn"><b>${esc(L(`${n} Fehlversuch${n === 1 ? "" : "e"} in 30 Tagen`, `${n} failed attempt${n === 1 ? "" : "s"} in 30 days`))}</b></span>`
      : esc(L("keine Fehlversuche in 30 Tagen", "no failed attempts in 30 days")));
    $("#authLogList").innerHTML = r.entries.map((x) => {
      const bad = ["login_fail", "totp_fail", "recovery_fail", "password_fail", "setup_fail", "login_blocked"].includes(x.event);
      return `<li class="${bad ? "bad" : ""}"><span class="t">${esc(fmt(x.ts))}</span><span class="ev">${esc(authEvent(x.event))}</span><span class="ip">${esc(x.ip)}</span></li>`;
    }).join("") || `<li>${esc(L("Noch keine Einträge.", "No entries yet."))}</li>`;
  } catch (e) { /* Protokoll ist optional */ }
}
function intervalText(m) {
  if (m >= 7 * 24 * 60) return L("nur von Hand (FD_PRICE_TTL)", "manual only (FD_PRICE_TTL)");   // Test-/Demo-Betrieb
  if (m < 60) return L(`alle ${m} Minuten`, `every ${m} minutes`);
  const h = m / 60;
  if (h === 1) return L("jede Stunde", "every hour");
  return L(`alle ${num(h, h % 1 ? 1 : 0)} Stunden`, `every ${num(h, h % 1 ? 1 : 0)} hours`);
}
$("#btnSettings").onclick = () => {
  if (isSettingsRoute()) { location.hash = ""; return; }
  location.hash = SET_ROUTE;   // zuletzt benutzter Reiter; auf ein Update weist der Knopf im Kopf hin
};
$("#btnBack").onclick = () => { location.hash = ""; };
$("#botImport").onclick = openImport;
$("#btnPlan").onclick = () => { location.hash = location.hash === "#/vorsorge" ? "" : "#/vorsorge"; };
/* Allgemein: jede Änderung wird sofort gespeichert – Auswahl und Schalter direkt, Textfelder beim Verlassen des Feldes */
const gen = { dirty: false, busy: false, again: false, t: null, poll: 0 };
const BENCH_RX = /^[A-Za-z0-9^][A-Za-z0-9.^=-]{0,23}$/;   // wie im Server (validate.py)
async function saveGeneral() {
  clearTimeout(gen.t);
  if (gen.busy) { gen.again = true; return; }
  const f = $("#formGeneral"), el = f.elements, bench = el.benchmark.value.trim(), badBench = !!bench && !BENCH_RX.test(bench);
  formErr("#benchErr", badBench ? L("Kein gültiger Ticker, z.B. VT oder CHSPI.SW. Der bisherige Index bleibt.", "Not a valid ticker, e.g. VT or CHSPI.SW. The previous index stays.") : "", el.benchmark);
  if (badBench) $("#benchState").textContent = "";
  const old = state.summary?.benchmark?.ticker || "", oldNews = state.newsOn;
  const body = { title: el.title.value, base: el.base.value, lang: el.lang.value, news: el.news.checked, price_interval: +el.interval.value || undefined };
  if (!badBench) body.benchmark = bench;
  gen.dirty = false; gen.busy = true; saveState("#genState", "busy");
  let r;
  try { r = await api("/api/settings", { method: "POST", body }); }
  catch (ex) { gen.dirty = true; saveState("#genState", "err"); toast(L("Nicht gespeichert: ", "Not saved: ") + ex.message, 6000); }
  gen.busy = false;
  if (gen.again) { gen.again = false; return saveGeneral(); }
  if (!r) return;
  if (!gen.dirty) { el.title.value = r.title; saveState("#genState", badBench ? "err" : "ok"); }   // leerer Titel wird «Portfolio»
  $("#title").textContent = r.title; document.title = r.title;
  if (state.summary) state.summary.title = r.title;
  state.newsOn = r.news;
  if (r.lang !== LANG) { applyLanguage(r.lang); loadNews(true); }
  else if (!r.news) $("#news").hidden = true;
  else if (r.news !== oldNews) loadNews(true);
  const benchNew = r.benchmark !== old && !badBench;
  if (benchNew && r.benchmark) pollBench(r.benchmark); else if (!r.benchmark) renderBenchState({});
  if (r.base_changed) toast(L(`Basiswährung ${r.base} – Wechselkurse werden geladen …`, `Base currency ${r.base} – loading exchange rates …`), 4000);
  try {
    if (r.base_changed || (benchNew && r.benchmark)) { await load(); setTimeout(() => load().catch(() => {}), 8000); }
    else if (benchNew) await load();
  } catch (ex) { toast(ex.message); }
}
/* Ergebnis zum Vergleichsindex am Feld: Kurse gefunden, noch unterwegs oder nicht gefunden */
function renderBenchState(s) {
  const t = s.benchmark || "", st = s.benchmark_state;
  $("#benchState").textContent = !t || st === "error" ? "" : st === "ok" ? L(`Kurse für ${t} gefunden ✓`, `Prices found for ${t} ✓`) : L(`Kurse für ${t} werden geladen …`, `Loading prices for ${t} …`);
  formErr("#benchErr", t && st === "error" ? L(`Keine Kurse für «${t}» gefunden. Bitte den Ticker prüfen oder es später erneut versuchen.`, `No prices found for “${t}”. Please check the ticker or try again later.`) : "", $("#setBench"));
}
async function pollBench(t) {
  const n = ++gen.poll;
  renderBenchState({ benchmark: t });
  for (let i = 0; i < 12; i++) {
    await new Promise((ok) => setTimeout(ok, 1500));
    if (n !== gen.poll || $("#settingsView").hidden) return;
    const s = await api("/api/settings").catch(() => null);
    if (n !== gen.poll || gen.dirty || !s || s.benchmark !== t) return;
    if (s.benchmark_state !== "loading") return renderBenchState(s);
  }
}
$("#formGeneral").addEventListener("input", (e) => {
  gen.dirty = true;
  if (e.target.matches("input:not([type=checkbox])")) saveState("#genState", "open");
});
$("#formGeneral").addEventListener("change", (e) => {
  gen.dirty = true; clearTimeout(gen.t);
  gen.t = setTimeout(saveGeneral, e.target.tagName === "SELECT" ? 400 : 0);   // Pfeiltasten in Auswahlfeldern abwarten
});
$("#formGeneral").onsubmit = (e) => { e.preventDefault(); saveGeneral(); };
function flushSettings() { if (gen.dirty) saveGeneral(); }

function accDirty() {
  const f = $("#formAccount"), el = f.elements;
  return !!(el.current.value || el.new.value || el.new2.value || (f.dataset.user != null && el.username.value.trim() !== f.dataset.user));
}
$("#formAccount").addEventListener("input", () => saveState("#accState", accDirty() ? "open" : ""));
$("#formAccount").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  const fail = (m, k) => { formErr("#accErr", m, k && f.elements[k]); if (k) f.elements[k].focus(); };
  formErr("#accErr");
  const body = { username: f.elements.username.value.trim(), current: f.elements.current.value, new: f.elements.new.value };
  if (!body.current) return fail(L("Bitte das aktuelle Passwort eingeben.", "Please enter your current password."), "current");
  if (body.new && body.new.length < 8) return fail(L("Das neue Passwort muss mindestens 8 Zeichen lang sein.", "The new password must be at least 8 characters long."), "new");
  if (body.new !== f.elements.new2.value) return fail(L("Die neuen Passwörter stimmen nicht überein.", "The new passwords do not match."), "new2");
  try {
    await api("/api/account/password", { method: "POST", body });
    for (const k of ["current", "new", "new2"]) f.elements[k].value = "";
    delete f.dataset.user;
    toast(body.new ? L("Passwort geändert – andere Geräte wurden abgemeldet", "Password changed – other devices were signed out") : L("Gespeichert", "Saved"));
    loadSettings();
  } catch (ex) { fail(ex.message, /aktuell|current/i.test(ex.message) ? "current" : ""); }
};
$("#btnExport").onclick = () => download(`/api/export.csv?p=${state.pid}`, "transaktionen.csv").catch((e) => toast(e.message));
$("#btnLogoutOthers").onclick = async () => {
  const w = state.widgetCount || 0;
  if (!(await confirmDialog(L("Alle anderen Geräte abmelden?", "Sign out all other devices?"),
    L("Alle anderen Browser und Geräte müssen sich neu anmelden. Dieses Gerät bleibt angemeldet.", "All other browsers and devices need to sign in again. This device stays signed in.")
    + (w ? L(` Auch ${w === 1 ? "das iPhone-Widget verliert" : `die ${w} iPhone-Widgets verlieren`} den Zugang.`, ` ${w === 1 ? "The iPhone widget also loses" : `The ${w} iPhone widgets also lose`} access.`) : ""),
    L("Andere abmelden", "Sign out others")))) return;
  try { await api("/api/account/logout-others", { method: "POST" }); toast(L("Andere Geräte abgemeldet", "Other devices signed out")); loadSettings(); }
  catch (e) { toast(e.message); }
};
$("#btnLogout").onclick = async () => {
  await api("/api/logout", { method: "POST" }).catch(() => {});
  try { localStorage.removeItem("fd-pid"); } catch {}
  // Seite neu laden: der nächste Benutzer beginnt mit leerem Zustand (Portfolios, Plan, Einstellungen)
  history.replaceState(null, "", location.pathname + location.search);
  location.reload();
};
$("#btnQuit").onclick = async () => {
  if (!(await confirmDialog(L("Dashboard beenden?", "Quit the dashboard?"),
    L("Das Programm auf diesem Computer wird beendet. Deine Daten sind gespeichert. Zum erneuten Öffnen das Startprogramm ausführen.",
      "The program on this computer will be closed. Your data is saved. Run the start program to open it again."),
    L("Beenden", "Quit"), false))) return;
  try {
    await api("/api/local/quit", { method: "POST" });
    for (const d of document.querySelectorAll("dialog[open]")) d.close();
    const st = state.localStarter ? `<code>${esc(state.localStarter)}</code>` : L("das Startprogramm", "the start program");
    $("#quitInfo").innerHTML = L(`Du kannst dieses Browserfenster jetzt schliessen. Deine Daten sind gespeichert. Zum erneuten Öffnen ${st} starten.`,
      `You can close this browser window now. Your data is saved. To open the dashboard again, start ${st}.`);
    $("#topbar").hidden = true; $("#app").hidden = $("#botNav").hidden = true; $("#authView").hidden = true; $("#quitView").hidden = false;
    document.title = L("Dashboard beendet", "Dashboard closed");
  } catch (e) { toast(e.message); }
};

/* ---------- Portfolios ---------- */
async function loadPortfolios() {
  state.portfolios = await api("/api/portfolios");
  let pid = state.pid;
  if (pid == null) { try { pid = Number(localStorage.getItem("fd-pid")); } catch {} }
  if (!state.portfolios.some((p) => p.id === pid)) pid = state.portfolios[0]?.id;
  state.pid = pid;
  if (state.total == null) { try { state.total = localStorage.getItem("fd-total") === "1"; } catch {} }
  if (state.portfolios.length < 2) {           // «Gesamt» gibt es ab zwei Portfolios oder mit Posten des Nettovermögens
    try { state.netItems = (await api("/api/networth")).items; } catch { state.netItems = []; }
    if (!state.netItems.length) state.total = false;
  }
  renderTabs();
}
/* Unterstrich des aktiven Tabs gleitet zum neuen Tab. Das Element wird bei jedem renderTabs() neu eingefügt,
   deshalb zuerst ohne Übergang auf die alte Position setzen, dann zur neuen animieren. */
const tabInd = Object.assign(document.createElement("span"), { className: "pf-ind" });
tabInd.setAttribute("aria-hidden", "true");
let tabIndPos = null;
function placeTabInd() {
  const on = $("#pfTabs .pf-tab-wrap.on");
  if (!on || !on.offsetWidth) { tabInd.style.opacity = "0"; tabIndPos = null; return; }
  const pos = `translateX(${on.offsetLeft}px) scaleX(${on.offsetWidth})`;
  if (tabIndPos && tabIndPos !== pos) {
    tabInd.style.transition = "none"; tabInd.style.transform = tabIndPos;
    void tabInd.offsetWidth;
    tabInd.style.transition = "";
  }
  tabInd.style.opacity = ""; tabInd.style.transform = pos; tabIndPos = pos;
}
function renderTabs() {
  const nav = $("#pfTabs");
  const on = (p) => p.id === state.pid && !state.total;
  const html = (state.portfolios.length > 1 || state.netItems?.length ? `<span class="pf-tab-wrap ${state.total ? "on" : ""}" role="presentation"><button class="pf-tab pf-total ${state.total ? "on" : ""}" role="tab"
      aria-selected="${!!state.total}" tabindex="${state.total ? 0 : -1}" id="pfTotal" title="${L("Alle Portfolios zusammen", "All portfolios combined")}">${L("Gesamt", "Total")}</button></span>` : "")
    + state.portfolios.map((p) => `<span class="pf-tab-wrap ${on(p) ? "on" : ""}" role="presentation"><button class="pf-tab ${on(p) ? "on" : ""}" role="tab"
      aria-selected="${on(p)}" tabindex="${on(p) ? 0 : -1}" data-pid="${p.id}" title="${L("Doppelklick zum Umbenennen", "Double-click to rename")}">${esc(p.name)}${p.kind === "3a" ? '<span class="pf-kind" aria-hidden="true">3a</span>' : p.kind === "savings" ? `<span class="pf-kind" aria-hidden="true">${L("Spar", "Save")}</span>` : ""}</button></span>`).join("");
  const add = `<button class="pf-tab add" id="pfAdd" title="${L("Portfolio hinzufügen", "Add portfolio")}" aria-label="${L("Portfolio hinzufügen", "Add portfolio")}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.5v11M1.5 7h11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>`;
  // Unveränderte Tabs nicht neu aufbauen – sonst bricht der laufende Übergang des Unterstrichs ab
  if (nav._html === html && tabInd.isConnected) return placeTabInd();
  const focused = nav.contains(document.activeElement);
  nav.innerHTML = `<div class="pf-tablist" role="tablist" aria-label="Portfolios">${html}</div>${add}`;
  nav._html = html;
  nav.prepend(tabInd);
  const tabs = [...nav.querySelectorAll('[role="tab"]')], sel = tabs.find((b) => b.tabIndex === 0);
  if (focused && sel) sel.focus();
  // Pfeiltasten bewegen den Fokus, Enter oder Leertaste öffnet: Jeder Wechsel lädt Daten
  nav.querySelector(".pf-tablist").onkeydown = (e) => {
    const i = tabs.indexOf(e.target);
    const to = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
    if (i < 0 || to == null) return;
    e.preventDefault(); tabs[to].focus();
  };
  placeTabInd();
  for (const b of nav.querySelectorAll("[data-pid]")) {
    b.onclick = () => switchPortfolio(Number(b.dataset.pid));
    b.ondblclick = () => renamePortfolioInline(b, Number(b.dataset.pid));
  }
  $("#pfAdd").onclick = () => createPortfolio();
  if ($("#pfTotal")) $("#pfTotal").onclick = showTotal;
}
async function showTotal() {
  if (state.total) return;
  state.total = true; state.intro = true;
  try { localStorage.setItem("fd-total", "1"); } catch {}
  renderTabs();
  await load().catch(() => {});
}
/* Neues Portfolio: Name + Art (normal / Säule 3a) abfragen */
function newPortfolioDialog(name = "") {
  return new Promise((resolve) => {
    const d = $("#dlgPfNew");
    $("#pfNewName").value = name;
    d.querySelector('input[value="standard"]').checked = true;
    const done = (v) => { d.close(); resolve(v); };
    $("#pfNewOk").onclick = () => {
      const n = $("#pfNewName").value.trim();
      if (!n) return $("#pfNewName").focus();
      done({ name: n, kind: d.querySelector('input[name="pfKind"]:checked').value });
    };
    $("#pfNewCancel").onclick = () => done(null);
    $("#pfNewName").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("#pfNewOk").click(); } };
    d.onclose = () => resolve(null);
    d.showModal(); $("#pfNewName").focus();
  });
}
async function createPortfolio(name = "", { open = true } = {}) {
  const v = await newPortfolioDialog(name);
  if (!v) return null;
  try {
    const r = await api("/api/portfolios", { method: "POST", body: v });
    if (open) { state.pid = r.id; savePid(); state.sel.clear(); }
    if (!$("#settingsView").hidden) { await loadPortfolios(); renderPfList(); } else await load();
    toast(L(`Portfolio „${r.name}“ angelegt`, `Portfolio “${r.name}” created`));
    return r;
  } catch (e) { toast(e.message); return null; }
}
async function setPortfolioKind(pid, kind) {
  await api("/api/portfolios/kind", { method: "POST", body: { id: pid, kind } });
  await loadPortfolios(); renderPfList();
  toast(kind === "3a" ? L("Als Säule 3a markiert", "Marked as pillar 3a")
    : kind === "savings" ? L("Als Sparkonten mit Töpfen markiert", "Marked as savings accounts with pots")
    : L("Als normales Portfolio markiert", "Marked as standard portfolio"));
}
function savePid() { try { localStorage.setItem("fd-pid", String(state.pid)); } catch {} }
function selectPortfolio(pid) {
  if (state.total) { state.total = false; try { localStorage.setItem("fd-total", "0"); } catch {} }
  state.pid = pid; savePid(); state.intro = true;
  state.sel.clear(); state.txLimit = TX_PAGE;
  $("#txSearch").value = ""; $("#txSource").value = "";
  renderTabs();
}
async function switchPortfolio(pid) {
  if (pid === state.pid && !state.total) return;
  selectPortfolio(pid);
  await load().catch(() => {});        // die Meldung steht im Dashboard (loadBox)
}
function renamePortfolioInline(btn, pid) {
  if (!btn) return;
  const p = state.portfolios.find((x) => x.id === pid);
  const input = document.createElement("input");
  input.className = "pf-input"; input.value = p.name; input.maxLength = 40;
  input.setAttribute("aria-label", L("Portfolio umbenennen", "Rename portfolio"));
  btn.replaceWith(input); input.focus(); input.select();
  $("#pfTabs")._html = null;   // Tabs nach dem Umbenennen sicher neu aufbauen
  let done = false;
  const finish = async (save, key) => {
    if (done) return; done = true;
    const name = input.value.trim();
    if (save && name && name !== p.name) {
      await api("/api/portfolios/rename", { method: "POST", body: { id: pid, name } }).catch((e) => toast(e.message));
      p.name = name;
    }
    renderTabs();
    if (!$("#settingsView").hidden) renderPfList();
    if (!key) return;   // per Tastatur beendet: Fokus zurück an den Ausgangspunkt
    const back = $("#settingsView").hidden ? $(`#pfTabs [data-pid="${pid}"]`) : $(`#pfList [data-pid="${pid}"] [data-act="rename"]`);
    if (back) back.focus();
  };
  input.onkeydown = (e) => { if (e.key === "Enter") finish(true, true); if (e.key === "Escape") finish(false, true); };
  input.onblur = () => finish(true);
}
/* danger = roter Knopf: nur, wenn etwas verloren geht */
function confirmDialog(title, text, okLabel = L("Löschen", "Delete"), danger = true) {
  return new Promise((resolve) => {
    const d = $("#dlgConfirm");
    $("#cfTitle").textContent = title; $("#cfText").textContent = text; $("#cfOk").textContent = okLabel;
    $("#cfOk").className = `btn ${danger ? "danger-solid" : "primary"}`;
    $("#cfCancel").textContent = L("Abbrechen", "Cancel");
    const done = (v) => { d.close(); resolve(v); };
    $("#cfOk").onclick = () => done(true);
    $("#cfCancel").onclick = () => done(false);
    d.oncancel = (e) => { e.preventDefault(); done(false); };
    d.showModal(); $("#cfCancel").focus();
  });
}
async function deletePortfolio(pid) {
  const p = state.portfolios.find((x) => x.id === pid);
  if (!p) return;
  const last = state.portfolios.length <= 1;
  const ok = await confirmDialog(L(`Portfolio „${p.name}“ löschen?`, `Delete portfolio “${p.name}”?`),
    L(`Das Portfolio und alle ${p.count} Transaktionen darin werden endgültig gelöscht. Das kann nicht rückgängig gemacht werden – lade vorher bei Bedarf eine Sicherung herunter.`,
      `The portfolio and all ${p.count} transactions in it will be deleted permanently. This cannot be undone – download a backup first if needed.`)
    + (last ? L(" Da es dein letztes Portfolio ist, startest du danach mit einem leeren „Hauptportfolio“ und musst neu importieren.",
      " As this is your last portfolio, you will start over with an empty main portfolio and need to import again.") : ""),
    L("Portfolio löschen", "Delete portfolio"));
  if (!ok) return;
  try {
    await api("/api/portfolios/delete", { method: "POST", body: { id: pid } });
    const wasActive = state.pid === pid;
    if (wasActive) state.pid = null;
    if (!$("#settingsView").hidden) { await loadPortfolios(); renderPfList(); }
    else await load();
    toast(L(`Portfolio „${p.name}“ gelöscht`, `Portfolio “${p.name}” deleted`));
  } catch (e) { toast(e.message); }
}
function renderPfList() {
  const list = $("#pfList"), act = list.contains(document.activeElement) ? document.activeElement : null;
  const focusAt = act && act.dataset.act ? `[data-pid="${act.closest(".pf-row").dataset.pid}"] [data-act="${act.dataset.act}"]` : "";
  const cur = state.portfolios.find((p) => p.id === state.pid);
  $("#setActivePf").innerHTML = cur ? `${L("Geöffnetes Portfolio", "Open portfolio")}: <span class="active-chip">${esc(cur.name)}</span>` : "";
  $("#exportPf").innerHTML = cur ? `Portfolio: <b>${esc(cur.name)}</b>` : "";
  $("#btnBack").textContent = cur ? L(`← Zurück zu „${cur.name}“`, `← Back to “${cur.name}”`) : L("← Zurück zum Dashboard", "← Back to dashboard");
  list.innerHTML = state.portfolios.map((p) => `<div class="pf-row ${p.id === state.pid ? "active" : ""}" data-pid="${p.id}">
      <span class="pf-name">${esc(p.name)}${p.id === state.pid ? ` <span class="active-chip">${L("geöffnet", "open")}</span>` : ""}</span>
      <span class="hint">${p.count} ${L("Transaktionen", "transactions")}</span>
      <select class="inline" data-act="kind" aria-label="${L("Art des Portfolios", "Portfolio type")}">
        <option value="standard" ${p.kind === "standard" || !p.kind ? "selected" : ""}>${L("Normal", "Standard")}</option>
        <option value="3a" ${p.kind === "3a" ? "selected" : ""}>${L("Säule 3a", "Pillar 3a")}</option>
        <option value="savings" ${p.kind === "savings" ? "selected" : ""}>${L("Sparkonten", "Savings")}</option></select>
      <span class="pf-actions">
        ${p.id === state.pid ? "" : `<button class="btn small ghost" data-act="open">${L("Öffnen", "Open")}</button>`}
        <button class="btn small ghost" data-act="rename">${L("Umbenennen", "Rename")}</button>
        <button class="btn small ghost danger" data-act="delete">${L("Löschen", "Delete")}</button>
      </span></div>`).join("");
  for (const row of list.querySelectorAll(".pf-row")) {
    const pid = Number(row.dataset.pid);
    row.querySelector('[data-act="rename"]').onclick = () => renamePortfolioInline(row.querySelector(".pf-name"), pid);
    row.querySelector('[data-act="delete"]').onclick = () => deletePortfolio(pid);
    row.querySelector('[data-act="kind"]').onchange = (e) => setPortfolioKind(pid, e.target.value).catch((ex) => toast(ex.message));
    const open = row.querySelector('[data-act="open"]');
    if (open) open.onclick = async () => { await switchPortfolio(pid); renderPfList(); toast(L("Portfolio gewechselt", "Portfolio switched")); };
  }
  if (focusAt) { const el = list.querySelector(focusAt); if (el) el.focus(); }
}
$("#formPfAdd").onsubmit = async (e) => {
  e.preventDefault();
  const r = await createPortfolio(e.target.elements.name.value.trim(), { open: false });
  if (r) e.target.reset();
};

/* ---------- Sicherung ---------- */
async function download(url, fallback) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(L(`Fehler ${r.status}`, `Error ${r.status}`));
  const name = (r.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/)?.[1] || fallback;
  const href = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 5000);
}
$("#btnBackup").onclick = () => download("/api/backup", "finanz-dashboard-sicherung.json").then(() => toast(L("Sicherung heruntergeladen", "Backup downloaded"))).catch((e) => toast(e.message));
$("#restoreFile").onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = "";
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { return toast(L("Die Datei ist keine gültige Sicherung (JSON).", "The file is not a valid backup (JSON).")); }
  if (data.app !== "finance-dashboard") return toast(L("Die Datei ist keine Sicherung des Finanz-Dashboards.", "The file is not a backup of the finance dashboard."));
  const nTx = (data.transactions || []).length, nPf = (data.portfolios || []).length;
  const when = data.created ? new Date(data.created).toLocaleString(LOCALE) : L("unbekannt", "unknown");
  if (!(await confirmDialog(L(`Sicherung vom ${when} wiederherstellen?`, `Restore backup from ${when}?`),
    L(`${nPf} Portfolios, ${nTx} Transaktionen. Alle aktuellen Daten werden dabei ersetzt. Der bisherige Stand wird vorher als Sicherung abgelegt.`, `${nPf} portfolios, ${nTx} transactions. All current data will be replaced. The current state is saved as a backup first.`),
    L("Wiederherstellen", "Restore")))) return;
  try {
    const r = await api("/api/restore", { method: "POST", body: { backup: data } });
    state.pid = null; state.sel.clear();
    toast(L(`Wiederhergestellt: ${r.portfolios} Portfolios, ${r.transactions} Transaktionen`, `Restored: ${r.portfolios} portfolios, ${r.transactions} transactions`), 5000);
    await load(); loadSettings();
  } catch (ex) { toast(ex.message, 6000); }
};

/* ---------- Automatische Sicherungen ---------- */
const abReason = (r) => ({ auto: L("automatisch", "automatic"), manuell: L("manuell", "manual"), "vor-wiederherstellung": L("vor Wiederherstellung", "before restore") }[r] || r);
const fileSize = (b) => (b >= 1048576 ? `${num(b / 1048576, 1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const AB_SHOWN = 3;
const ab = { r: null, all: false };
const abWhen = (b) => { const t = b.name.match(/_(\d{6})_/)?.[1] || ""; return `${dateCH(b.date)}${t ? ` ${t.slice(0, 2)}:${t.slice(2, 4)}` : ""}`; };
function renderBackups(r) {
  const f = $("#formAutoBackup"), when = abWhen;
  ab.r = r;
  f.elements.mode.value = r.mode;
  if (document.activeElement !== f.elements.keep) f.elements.keep.value = r.keep;
  if (!$("#abState").dataset.st) saveState("#abState", "");
  const shown = ab.all ? r.backups : r.backups.slice(0, AB_SHOWN), more = r.backups.length > AB_SHOWN;
  $("#abList").innerHTML = r.backups.length ? `<ul class="ab-rows">${shown.map((b) => `<li>
      <span>${when(b)}<small class="sub">${abReason(b.reason)} · ${fileSize(b.size)}</small></span>
      <span class="ab-act"><button type="button" class="btn small ghost" data-abdl="${esc(b.name)}" aria-label="${L("Herunterladen", "Download")}: ${when(b)}">${L("Herunterladen", "Download")}</button>
        <button type="button" class="btn small ghost" data-abrs="${esc(b.name)}" aria-label="${L("Wiederherstellen", "Restore")}: ${when(b)}">${L("Wiederherstellen", "Restore")}</button>
        <button type="button" class="btn icon small" data-abdel="${esc(b.name)}" title="${L("Sicherung löschen", "Delete backup")}" aria-label="${L("Sicherung löschen", "Delete backup")}: ${when(b)}">✕</button></span></li>`).join("")}</ul>
      ${more ? `<button type="button" class="btn small ghost" id="abAll" aria-expanded="${ab.all}">${ab.all ? L("Weniger anzeigen", "Show fewer") : L(`Alle ${r.backups.length} Sicherungen anzeigen`, `Show all ${r.backups.length} backups`)}</button>` : ""}`
    : `<p class="hint">${r.mode === "off" ? L("Automatische Sicherungen sind ausgeschaltet.", "Automatic backups are turned off.")
      : L("Noch keine Sicherung – die erste entsteht automatisch innerhalb der nächsten Stunden, sobald Daten vorhanden sind.", "No backup yet – the first one is created automatically within the next few hours once there is data.")}</p>`;
  if ($("#abAll")) $("#abAll").onclick = () => { ab.all = !ab.all; renderBackups(ab.r); $("#abAll").focus(); };
  $("#abFolder").textContent = L(`Ordner: ${r.folder}`, `Folder: ${r.folder}`);
  for (const b of $("#abList").querySelectorAll("[data-abdl]"))
    b.onclick = () => download("/api/backups/download?name=" + encodeURIComponent(b.dataset.abdl), b.dataset.abdl.replace(/\.gz$/, "")).catch((e) => toast(e.message));
  for (const b of $("#abList").querySelectorAll("[data-abrs]")) b.onclick = () => restoreAutoBackup(r.backups.find((x) => x.name === b.dataset.abrs));
  for (const b of $("#abList").querySelectorAll("[data-abdel]")) b.onclick = async () => {
    if (!(await confirmDialog(L(`Sicherung vom ${when(r.backups.find((x) => x.name === b.dataset.abdel))} löschen?`, `Delete backup from ${when(r.backups.find((x) => x.name === b.dataset.abdel))}?`), L("Die Datei wird endgültig gelöscht.", "The file will be deleted permanently.")))) return;
    abCall("/api/backups/delete", { name: b.dataset.abdel });
  };
}
async function loadBackups() {
  try { renderBackups(await api("/api/backups")); } catch (e) { $("#abList").textContent = e.message; }
}
async function abCall(path, body) {
  try { const r = await api(path, { method: "POST", body }); renderBackups(r); return r; } catch (e) { toast(e.message, 5000); }
}
async function restoreAutoBackup(b) {
  if (!b) return;
  if (!(await confirmDialog(L(`Sicherung vom ${abWhen(b)} wiederherstellen?`, `Restore backup from ${abWhen(b)}?`),
    L("Alle aktuellen Daten werden ersetzt. Der bisherige Stand wird vorher als Sicherung abgelegt.", "All current data will be replaced. The current state is saved as a backup first."),
    L("Wiederherstellen", "Restore")))) return;
  const r = await abCall("/api/backups/restore", { name: b.name });
  if (!r) return;
  state.pid = null; state.sel.clear();
  toast(L(`Wiederhergestellt: ${r.counts.portfolios} Portfolios, ${r.counts.transactions} Transaktionen`, `Restored: ${r.counts.portfolios} portfolios, ${r.counts.transactions} transactions`), 5000);
  await load(); loadSettings();
}
async function saveBackupCfg() {
  const el = $("#formAutoBackup").elements, keep = Number(el.keep.value);
  formErr("#abErr");
  if (!(Number.isInteger(keep) && keep >= 1 && keep <= 365)) {
    saveState("#abState", "err");
    return formErr("#abErr", L("Bitte eine ganze Zahl von 1 bis 365 eingeben.", "Please enter a whole number from 1 to 365."), el.keep);
  }
  // Der Server löscht überzählige automatische Sicherungen sofort – vorher nachfragen
  const autos = ((ab.r && ab.r.backups) || []).filter((b) => b.reason === "auto").length, gone = autos - keep;
  if (gone > 0 && !(await confirmDialog(L(gone === 1 ? "Älteste Sicherung löschen?" : `${gone} älteste Sicherungen löschen?`, gone === 1 ? "Delete the oldest backup?" : `Delete the ${gone} oldest backups?`),
    L(`Du behältst nur noch ${keep} von ${autos} automatischen Sicherungen. Die übrigen werden sofort und endgültig gelöscht.`,
      `You keep only ${keep} of ${autos} automatic backups. The others are deleted immediately and permanently.`)))) {
    el.keep.value = ab.r.keep; return saveState("#abState", "");
  }
  saveState("#abState", "busy");
  saveState("#abState", (await abCall("/api/backups/settings", { mode: el.mode.value, keep })) ? "ok" : "err");
}
$("#abMode").onchange = $("#abKeep").onchange = () => saveBackupCfg();
$("#formAutoBackup").onsubmit = (e) => { e.preventDefault(); $("#abKeep").blur(); };
$("#btnAbRun").onclick = async () => { if (await abCall("/api/backups/run", {})) toast(L("Sicherung angelegt", "Backup created")); };
$("#btnNetSettings").onclick = () => openNet();

/* ---------- Updates ---------- */
const upd = { st: null, rid: null, action: null, timer: null, fails: 0, since: 0 };
const updDate = (iso) => (iso ? new Date(iso).toLocaleString(LOCALE, { dateStyle: "medium", timeStyle: "short" }) : "–");
async function loadUpdate(withLog = false) {
  try {
    const st = await api("/api/update/status" + (withLog ? "?log=1" : ""));
    upd.st = st; upd.fails = 0;
    renderUpdate();
    return st;
  } catch (e) { upd.fails++; return null; }
}
function updWaiting() {
  const st = upd.st;
  if (!upd.rid) return false;
  return !st || st.pending || st.busy || st.request_id !== upd.rid;
}
function verGt(a, b) {
  const pa = String(a || "").split(".").map(Number), pb = String(b || "").split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}
/* Kurzbeschreibung des verfügbaren Updates: «Version 1.2.0 verfügbar» + Anzahl Änderungen bzw. Versionen */
function updSummary(st) {
  const n = st.behind || 0, rel = st.mode === "release" || st.mode === "docker";
  const cv = (st.current || {}).version, rv = (st.remote || {}).version;
  const changes = rel ? (n > 1 ? L(`${n} neue Versionen`, `${n} new versions`) : "")
    : L(`${n} ${n === 1 ? "Änderung" : "Änderungen"}`, `${n} ${n === 1 ? "change" : "changes"}`);
  if (rv && (!cv || verGt(rv, cv))) return { head: L(`Version ${rv} verfügbar`, `Version ${rv} available`), sub: changes };
  if (rel) return { head: L(`${n} ${n === 1 ? "neue Version" : "neue Versionen"} verfügbar`, `${n} new ${n === 1 ? "version" : "versions"} available`), sub: "" };
  return { head: L(`${n} ${n === 1 ? "neue Änderung" : "neue Änderungen"} verfügbar`, `${n} new ${n === 1 ? "change" : "changes"} available`),
    sub: cv ? L(`ohne neue Versionsnummer (bleibt ${cv})`, `no new version number (stays ${cv})`) : "" };
}
function renderUpdate() {
  const st = upd.st || {};
  $("#updDot").hidden = $("#setTabDot-updates").hidden = !(st.available && st.behind > 0);
  if (!$("#settingsView") || $("#settingsView").hidden) return;
  syncUpdGo();
  $("#updUnavailable").hidden = st.available !== false;
  $("#updBody").hidden = !st.available;
  if (!st.available) return;
  const cur = st.current;
  const curMeta = `<small>${esc([cur && cur.date && updDate(cur.date), st.branch].filter(Boolean).join(" · "))}</small>`;
  const curGit = cur && cur.short && !/^v\d/.test(cur.short);       // Proxmox: Stand ist ein Commit
  $("#updCurrent").innerHTML = !cur ? "–"
    : cur.version ? `<b>${esc(L("Version ", "Version ") + cur.version)}</b>`
      + (curGit ? `<small><code>${esc(cur.short)}</code> ${esc(cur.subject)}</small>` : "") + curMeta
    : `<code>${esc(cur.short)}</code> ${esc(cur.subject)}${curMeta}`;
  const waiting = updWaiting(), busy = waiting || st.busy;
  const busyText = { check: L("Suche nach Updates …", "Checking for updates …"), update: L("Update wird installiert – das Dashboard startet gleich neu …", "Installing update – the dashboard will restart shortly …"),
    rollback: L("Vorherige Version wird wiederhergestellt …", "Restoring previous version …"),
    "channel-release": L("Kanal wird umgestellt …", "Switching channel …"), "channel-main": L("Kanal wird umgestellt …", "Switching channel …") }[upd.action || st.action] || L("Bitte warten …", "Please wait …");
  let html, cls = "";
  if (busy) html = `<span class="spin"></span>${esc(busyText)}`;
  else if (st.state === "error") { cls = "err"; html = esc(L("Fehler: ", "Error: ") + trErr(st.message || "")); }
  else if (st.behind > 0) {
    cls = "new"; const u = updSummary(st);
    html = esc(u.head) + (u.sub ? `<small>${esc(u.sub)}</small>` : "");
  }
  else if (st.current && st.last_check) { cls = "ok"; html = esc(L("Auf dem neuesten Stand", "Up to date")); }
  else html = esc(L("Noch nicht geprüft", "Not checked yet"));
  if (!busy && st.last_check) html += `<small>${esc(L("Zuletzt geprüft: ", "Last checked: ") + updDate(st.last_check))}</small>`;
  const sig = st.signature || {};
  if (!busy && sig.required && st.behind > 0) {
    html += sig.ok ? `<small>${esc(L("Signatur geprüft", "Signature verified") + (sig.signer ? `: ${sig.signer}` : ""))}</small>`
      : `<small class="warn">${esc(L("Nicht installierbar – Signatur fehlt oder ist ungültig", "Cannot be installed – signature missing or invalid")
        + (sig.error ? ` (${trErr(sig.error)})` : ""))}</small>`;
  } else if (!busy && sig.required) html += `<small>${esc(L("Signaturprüfung aktiv", "Signature check active"))}</small>`;
  else if (!busy && sig.required === false && st.mode !== "docker" && st.mode !== "release") {
    html += `<small>${esc(L("Ohne Signaturprüfung: Was auf GitHub liegt, wird mit root-Rechten installiert. GitHub-Konto mit Zwei-Faktor schützen oder auf den Kanal «Releases» wechseln.",
      "No signature check: whatever is on GitHub gets installed with root rights. Protect your GitHub account with two-factor sign-in or switch to the “Releases” channel."))}</small>`;
  }
  const el = $("#updState"); el.innerHTML = html; el.className = "readonly upd-state " + cls;
  const commits = st.behind > 0 ? (st.commits || []) : [];
  $("#updCommits").hidden = !commits.length;
  $("#updCommits").innerHTML = commits.map((c) => `<li>${esc(c.subject)} <small>${esc(updDate(c.date))} · <code>${esc(c.short)}</code></small></li>`).join("");
  // Kanal: nur Installationen mit Update-Dienst (Proxmox) kennen st.channel
  const ch = st.mode ? null : st.channel;
  $("#updChannelBox").hidden = $("#btnUpdChannel").hidden = !ch;
  if (ch) {
    const rel = ch === "release";
    $("#updChannel").innerHTML = esc(rel ? L("Releases", "Releases") : "main") + `<small>${esc(rel
      ? L("Nur veröffentlichte Versionen", "Published versions only")
      : L("Jede Änderung sofort, auch unveröffentlichte", "Every change right away, including unpublished ones"))}</small>`;
    $("#btnUpdChannel").textContent = rel ? L("Auf Kanal «main» wechseln", "Switch to “main” channel") : L("Auf Kanal «Releases» wechseln", "Switch to “Releases” channel");
    $("#btnUpdChannel").disabled = busy;
  }
  const docker = st.mode === "docker";
  $("#updDocker").hidden = !docker; $("#updHint").hidden = docker;
  $("#btnUpdInstall").hidden = docker || !(st.behind > 0);
  $("#btnUpdInstall").disabled = busy || st.dirty || st.ahead > 0 || (sig.required && sig.ok === false);
  $("#btnUpdCheck").disabled = busy;
  $("#btnUpdRollback").hidden = docker || !st.previous;
  $("#btnUpdRollback").disabled = busy;
  if (st.previous) $("#btnUpdRollback").title = `${st.previous.short} · ${st.previous.subject}`;
  const log = st.log || [];
  $("#updLogBox").hidden = !log.length || busy;
  $("#updLog").textContent = log.join("\n");
  if (st.state === "error" && log.length) $("#updLogBox").open = true;
}
async function updPoll() {
  clearTimeout(upd.timer);
  await loadUpdate(true);
  // Während eines Updates ist der Server kurz weg – einfach weiter versuchen (max. 30 Min.)
  if ((updWaiting() || (upd.st && upd.st.busy)) && Date.now() - upd.since < 30 * 60e3) { upd.timer = setTimeout(updPoll, 2000); return; }
  if (!upd.rid) return;
  const st = upd.st || {}, action = upd.action;
  upd.rid = null; upd.action = null;
  renderUpdate();
  if (st.state === "error") return toast(trErr(st.message || "") || L("Fehlgeschlagen", "Failed"), 8000);
  if (action === "check") return toast(st.behind > 0 ? L("Neue Version verfügbar", "New version available") : L("Das Dashboard ist auf dem neuesten Stand", "The dashboard is up to date"));
  if (action.startsWith("channel-")) return toast(action === "channel-release" ? L("Update-Kanal: Releases", "Update channel: Releases") : L("Update-Kanal: main", "Update channel: main"));
  toast(action === "update" ? L("Update installiert – Seite wird neu geladen …", "Update installed – reloading …") : L("Vorherige Version wiederhergestellt – Seite wird neu geladen …", "Previous version restored – reloading …"), 4000);
  setTimeout(() => location.reload(), 1500);
}
async function updRequest(action) {
  try {
    const r = await api("/api/update/request", { method: "POST", body: { action } });
    upd.rid = r.request_id; upd.action = action; upd.since = Date.now();
    renderUpdate();
    upd.timer = setTimeout(updPoll, 1200);
  } catch (e) { toast(e.message, 6000); }
}
$("#btnUpdCheck").onclick = () => updRequest("check");
$("#btnUpdInstall").onclick = async () => {
  const st = upd.st || {};
  if (!(await confirmDialog(L("Update jetzt installieren?", "Install update now?"),
    (() => { const u = updSummary(st); return u.head.replace(/ (verfügbar|available)$/, "") + (u.sub ? ` (${u.sub})` : "") + ". "; })()
      + L("Das Dashboard ist während des Updates kurz nicht erreichbar (meist unter einer Minute). Deine Daten bleiben unverändert.",
        "The dashboard will be briefly unavailable during the update (usually under a minute). Your data stays unchanged."),
    L("Aktualisieren", "Update"), false))) return;
  updRequest("update");
};
$("#btnUpdChannel").onclick = async () => {
  const toRel = (upd.st || {}).channel !== "release";
  if (!(await confirmDialog(toRel ? L("Auf Kanal «Releases» wechseln?", "Switch to the “Releases” channel?") : L("Auf Kanal «main» wechseln?", "Switch to the “main” channel?"),
    toRel ? L("Du erhältst nur noch veröffentlichte Versionen. Ihre Signatur wird vor der Installation geprüft, sofern ein Schlüssel hinterlegt ist. Die installierte Version bleibt; ist sie neuer als das letzte Release, kommt das nächste Update erst mit dem nächsten Release.",
      "You will only receive published versions. Their signature is checked before installation if a key is stored. The installed version stays; if it is newer than the latest release, the next update arrives with the next release.")
      : L("Du erhältst jede Änderung sofort, auch unveröffentlichte und weniger getestete. Die automatische Signaturprüfung gilt auf diesem Kanal nicht: Was auf GitHub im Branch main liegt, wird beim Update mit root-Rechten installiert.",
        "You will receive every change right away, including unpublished and less tested ones. The automatic signature check does not apply on this channel: whatever is in the main branch on GitHub gets installed with root rights during an update."),
    L("Wechseln", "Switch"), !toRel))) return;
  updRequest(toRel ? "channel-release" : "channel-main");
};
$("#btnUpdRollback").onclick = async () => {
  const p = (upd.st || {}).previous || {};
  if (!(await confirmDialog(L("Vorherige Version wiederherstellen?", "Restore previous version?"),
    L(`Zurück zu ${p.short}: ${p.subject}. Deine Daten bleiben unverändert.`, `Back to ${p.short}: ${p.subject}. Your data stays unchanged.`),
    L("Wiederherstellen", "Restore"), false))) return;
  updRequest("rollback");
};

/* ---------- Start ---------- */
(async () => {
  try {
    const st = await fetch("/api/auth/status").then((r) => r.json());
    if (st.news === false) state.newsOn = false;
    if (st.lang && st.lang !== LANG) applyLanguage(st.lang);
    authSetupCode = !!st.setup_code; authRegOpen = !!st.registration;
    const wantRecover = location.hash === "#/passwort-vergessen";   // Link aus dem Statusfenster
    if (wantRecover) history.replaceState(null, "", location.pathname + location.search);
    if (st.setup_required) showAuth("setup");
    else if (!st.authenticated) showAuth(wantRecover ? "recover" : "login");
    else showApp();
  } catch (e) { toast(L("Server nicht erreichbar: ", "Server not reachable: ") + e.message, 6000); }
})();
