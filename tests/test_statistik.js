// Statistik (v29): Demo – Knopf/Rechte, Themen je Haken, Kostenstellen, Zahlen nachgerechnet, Druck mit Diagrammen, Excel (openpyxl + eigener Leser), CSV
const { chromium } = require('playwright'); const anmelden = require('./anmelden.js'); const { execFileSync } = require('child_process'); const fs = require('fs');
const S = __dirname, DATEI = process.env.DATEI || 'Schwimmbad-Dashboard-v29.html';
let n = 0, f = 0; const ok = (t, v) => { v ? n++ : f++; console.log((v ? '✓ ' : '✗ ') + t); };
const sichtbar = (p, s) => p.locator(s).first().isVisible().catch(() => false);
const ALLE = {statistik: true, sec_besucher: true, sec_einnahmen: true, sec_kasse: true, sec_kst: true, sec_wirt: true, sec_rechnungen: true, bezahlen: true, sec_ford: true, sec_preise: true, sec_chemie: true, tab_vertraege: true, sec_projekte: true, sec_zuschuss: true};
async function mitRechten(p, r) { await p.evaluate((r) => { localStorage.clear(); localStorage.setItem('sb-rechte', JSON.stringify(r)); }, r); await p.reload(); await p.waitForTimeout(300); }
const themen = (p) => p.locator('#st-inhalt section.st-thema').evaluateAll((l) => l.map((x) => x.dataset.teil));
(async () => {
  const b = await chromium.launch(), errs = []; const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('file://' + S + '/' + DATEI); await p.waitForTimeout(400);
  // 1) Startwert Null
  await mitRechten(p, {}); await anmelden(p, 'gf1');
  ok('Start: Knopf „Statistik“ ohne Haken nicht sichtbar (auch nicht für die GF)', !(await sichtbar(p, '#btn-statistik')));
  await p.click('#btn-user'); await p.waitForTimeout(300);
  ok('Haken „Statistik“ steht im Rechte-Fenster', (await p.locator('input[data-r="bad"][data-k="statistik"]').count()) === 1);
  await p.click('#scan-modal .xbtn, #scan-modal button:has-text("Abbrechen")').catch(() => {}); await p.keyboard.press('Escape');
  // 2) nur Statistik + Besucher
  await mitRechten(p, {bad: {statistik: true, sec_besucher: true, kst: null}}); await anmelden(p, 'badleitung');
  ok('Mit Haken „Statistik“: Knopf sichtbar', await sichtbar(p, '#btn-statistik'));
  await p.click('#btn-statistik'); await p.waitForTimeout(600);
  ok(`Nur „Besucherzahlen“ angehakt → nur das Thema Badegäste (${(await themen(p)).join(',')})`, (await themen(p)).join(',') === 'gaeste');
  const t = await p.locator('#st-inhalt').innerText();
  ok('Keine Kosten, Einnahmen oder Rechnungen sichtbar', !/Kostenstelle|Einnahmen je Bereich|Lieferant/.test(t));
  ok('Demo trägt „Beispiel – erfunden“', /Beispiel – erfunden/.test(await p.locator('#st-beispiel').innerText()));
  // 3) Zahlen nachrechnen (laufendes Jahr = BESUCHER_26, Vorjahr = BESUCHER_25)
  const J = Number((await p.evaluate(() => new Date().getFullYear())));
  const g26 = [11200, 10800, 11600, 10400, 12900, 13800, 14200, 14100, 9530, 9870].reduce((a, x) => a + x, 0), g25 = [10900, 10300, 11200, 9900, 12000, 13000, 13600, 13400, 9290, 9310, 10100, 9800];
  const g25s = g25.reduce((a, x) => a + x, 0), g25t = g25.slice(0, 10).reduce((a, x) => a + x, 0);
  const tab = await p.locator('#st-inhalt table.st-tab').first().locator('tbody tr').first().innerText();
  ok(`Gäste ${J} = Summe Jan–Okt der übrigen Demo (${g26.toLocaleString('de-DE')}) und Vorjahr ${g25s.toLocaleString('de-DE')}`, tab.includes(g26.toLocaleString('de-DE')) && tab.includes(g25s.toLocaleString('de-DE')));
  const pz = ((g26 / g25t - 1) * 100).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  ok(`Veränderung ${J}: mit denselben Monaten des Vorjahres (+${pz} %), nicht mit dem ganzen Vorjahr`, (await p.locator('#st-inhalt').innerText()).includes(`+${pz} %`));
  ok('Laufendes Jahr gekennzeichnet „(bis Okt.)“', /\(bis Okt\.\)/.test(t));
  ok('Nov./Dez. im laufenden Jahr: „keine Daten“ statt 0', /November\s+[\d.]+\s+[\d.]+\s+[\d.]+\s+[\d.]+\s+keine Daten/.test(t));
  // 4) alle Bereiche, Kostenstellen-Beschränkung
  await p.keyboard.press('Escape'); await mitRechten(p, {bad: {...ALLE, kst: null}, tech: {...ALLE, kst: ['Wartung/Instandhaltung']}});
  await anmelden(p, 'badleitung'); await p.click('#btn-statistik'); await p.waitForTimeout(800);
  const alle = await themen(p);
  ok(`Alle Bereiche angehakt → 11 Themen (${alle.join(', ')})`, alle.length === 11);
  await anmelden(p, 'technik'); await p.click('#btn-statistik'); await p.waitForTimeout(800);
  const kt = await p.locator('#st-inhalt [data-teil="kosten"]').innerText();
  ok('Technik (nur Kostenstelle Wartung): Kosten nur Wartung, kein Personal/Energie', /Wartung\/Instandhaltung/.test(kt) && !/Personal|Energie/.test(kt));
  ok('… kein Zuschussbedarf (Summe wäre unvollständig)', !/Zuschussbedarf/.test(kt));
  const rt = await p.locator('#st-inhalt [data-teil="rechnungen"]').innerText();
  ok('… Rechnungen/Lieferanten nur aus Wartung (kein Energieversorger)', !/Energieversorger|Wasserverband/.test(rt));
  const vt = await p.locator('#st-inhalt [data-teil="verbrauch"]').innerText();
  ok('… Verbrauch ohne Gas/Strom/Wasser (Kostenstellen Energie und Wasser nicht freigegeben)', !/Gas \(kWh\)|Wasser \(m³\)/.test(vt));
  // 5) Zeitraum und Auswahl
  await anmelden(p, 'badleitung'); await p.click('#btn-statistik'); await p.waitForTimeout(600);
  await p.selectOption('#st-von', String(J - 2)); await p.waitForTimeout(500);
  const kopf = await p.locator('#st-inhalt table.st-tab').first().locator('thead').innerText();
  ok(`Zeitraum ${J - 2}–${J}: Tabellen zeigen nur diese Jahre`, !kopf.includes(String(J - 3)) && kopf.includes(String(J - 2)));
  await p.selectOption('#st-von', String(J - 4)); await p.waitForTimeout(500);
  await p.uncheck('#st-teile input[data-teil="preise"]'); await p.waitForTimeout(400);
  ok('Abgewähltes Thema verschwindet und bleibt gemerkt', !(await themen(p)).includes('preise') && await p.evaluate(() => localStorage.getItem('sb-statistik-aus')).then((x) => /preise/.test(x)));
  await p.check('#st-teile input[data-teil="preise"]'); await p.waitForTimeout(400);
  // 6) Preise: Steigerung je Produkt = letzter / erster Wert
  const pr = await p.evaluate(() => { const T = window.__statistikThemen(); const x = T.find((t) => t.key === 'preise'); return x.tabellen[0].zeilen.map((r) => ({n: r[0], erst: r[1].v, letzt: r[5].v, ges: r[6].v})); });
  ok(`Preise: „gesamt“ = letzter ÷ erster Preis − 1 (${pr.length} Produkte)`, pr.length > 0 && pr.every((x) => Math.abs(x.letzt / x.erst - 1 - x.ges) < 1e-9));
  ok('Preise: sortiert nach stärkster Steigerung', pr.every((x, i) => !i || pr[i - 1].ges >= x.ges));
  // 7) Diagramme ohne NaN, kein undefined
  const svgs = await p.locator('#st-inhalt svg.st-chart').count(), txt = await p.locator('#st-inhalt').innerText();
  ok(`Diagramme vorhanden (${svgs}) und keine NaN/undefined/Infinity`, svgs >= 6 && !/NaN|undefined|Infinity/.test(txt) && !(await p.locator('#st-inhalt svg').evaluateAll((l) => l.some((s) => /NaN/.test(s.innerHTML)))));
  // 8) Druck: Seiten je Thema, Diagramme, Tabellen; PDF querformat
  await p.evaluate(() => { window.print = () => { window.__gedruckt = (window.__gedruckt || 0) + 1; }; });
  await p.click('#st-druck'); await p.waitForTimeout(200);
  const d = await p.evaluate(() => ({ s: document.querySelectorAll('#druck .st-seite').length, svg: document.querySelectorAll('#druck svg.st-chart').length, tab: document.querySelectorAll('#druck table').length, neu: document.querySelectorAll('#druck .st-seite.neu').length, g: window.__gedruckt, t: document.querySelector('#druck').innerText }));
  ok(`Druckansicht: ${d.s} Themen-Seiten, ${d.svg} Diagramme, ${d.tab} Tabellen, Seitenumbruch je Thema`, d.s === 11 && d.svg >= 6 && d.tab >= 15 && d.neu === 10 && d.g === 1);
  ok('Druck: Titel, Zeitraum, Stand, Beispiel-Vermerk und Quelle', /Statistik/.test(d.t) && /Zeitraum/.test(d.t) && /Stand/.test(d.t) && /Beispiel – erfunden/.test(d.t) && /Quelle:/.test(d.t));
  await p.emulateMedia({ media: 'print' }); await p.pdf({ path: S + '/test_statistik.pdf', preferCSSPageSize: true }); await p.emulateMedia({ media: 'screen' });
  const info = execFileSync('pdfinfo', [S + '/test_statistik.pdf']).toString();
  ok(`PDF: A4 quer, mehrere Seiten (${(info.match(/Pages:\s+(\d+)/) || [])[1]} Seiten)`, /841\.\d+ x 59[45]\.\d+ pts/.test(info) && Number((info.match(/Pages:\s+(\d+)/) || [])[1]) >= 11);
  await p.evaluate(() => document.documentElement.classList.remove('druckt'));
  // 9) Excel
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#st-xlsx')]); const xp = S + '/test_statistik.xlsx'; await dl.saveAs(xp);
  ok(`Excel-Datei heißt Statistik_…xlsx (${dl.suggestedFilename()})`, /^Statistik_\d{4}-\d{4}_\d{4}-\d\d-\d\d\.xlsx$/.test(dl.suggestedFilename()));
  const py = execFileSync('python3', ['-c', `
import openpyxl, json, sys
wb = openpyxl.load_workbook(sys.argv[1])
out = {'blaetter': wb.sheetnames}
ws = wb['Badegäste']
for row in ws.iter_rows(values_only=True):
    if row and row[0] == 'Gäste': out['gaeste'] = list(row); break
ws = wb['Kosten']
for row in ws.iter_rows():
    if row[0].value == 'Summe': out['summe_fmt'] = row[1].number_format; out['summe'] = row[1].value; break
print(json.dumps(out, default=str))`, xp]).toString();
  const X = JSON.parse(py);
  ok(`Excel mit openpyxl lesbar: ${X.blaetter.length} Blätter (${X.blaetter.slice(0, 4).join(', ')} …)`, X.blaetter.length === 11 && X.blaetter.includes('Badegäste') && X.blaetter.includes('Preise'));
  ok(`Excel: Gäste als echte Zahlen (${X.gaeste.slice(1).join(', ')})`, X.gaeste.slice(1).every((v) => typeof v === 'number') && X.gaeste[5] === g26 && X.gaeste[4] === g25s);
  ok(`Excel: Euro-Format (${X.summe_fmt}) und Zahl ${X.summe}`, /€/.test(X.summe_fmt) && typeof X.summe === 'number');
  const lib = require('/home/user/server-vorbereitung/api/schnittstellen/lib.js');
  const txt1 = await lib.dateiText ? await lib.dateiText(xp) : '';
  ok('Excel: auch mit dem eigenen Leser des Servers lesbar (erstes Blatt)', typeof txt1 === 'string' && /Gäste/.test(txt1));
  // 10) CSV
  const [dc] = await Promise.all([p.waitForEvent('download'), p.click('#st-csv')]); const cp = S + '/test_statistik.csv'; await dc.saveAs(cp);
  const csv = fs.readFileSync(cp, 'utf8');
  ok('CSV: dieselben Gäste-Zahlen, Semikolon, deutsches Komma, „keine Daten“ bei Lücken', csv.includes(`Gäste;`) && csv.includes(String(g26)) && csv.includes(String(g25s)) && /keine Daten/.test(csv) && /\d,\d/.test(csv));
  ok('Keine Skriptfehler' + (errs.length ? ': ' + errs.join(' | ') : ''), !errs.length);
  await b.close(); console.log(`${n} bestanden, ${f} nicht bestanden.`); process.exit(f ? 1 : 0);
})();
