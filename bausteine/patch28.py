import sys
p = sys.argv[1]; s = open(p, encoding='utf-8').read()
js = open(sys.argv[2], encoding='utf-8').read()
def R(a, b, n=1):
    global s
    c = s.count(a)
    if c != n: raise SystemExit(f'Anzahl {c} statt {n}: {a[:100]!r}')
    s = s.replace(a, b)

# ---------- CSS ----------
R('.kein-recht { display: none !important; }', '''.kein-recht { display: none !important; }
/* Verträge (v28) */
.v-unsicher, label.field.v-unsicher, tr.v-unsicher td { background: var(--warn-soft) !important; }
td.v-unsicher { box-shadow: inset 0 -2px 0 var(--warn); }
label.field.v-unsicher { border-radius: var(--radius-sm); padding: 6px; outline: 1px solid var(--warn); }
.v-pruef { display: flex; align-items: center; gap: 6px; color: var(--fg); font-size: .78rem; }
.v-hinweis { margin: 0 0 12px; padding: 10px 12px; border-radius: var(--radius-sm); border: 1px solid var(--warn); background: var(--warn-soft); font-size: .85rem; }
tr.r-grau td { color: var(--muted); }
.small { font-size: .78rem; }
textarea.brief { width: 100%; box-sizing: border-box; font: .9rem/1.5 var(--f-num, monospace); background: var(--surface); color: var(--fg); border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 10px; margin-top: 10px; }
textarea.brief[readonly] { opacity: .85; }
.vfilter { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 10px; }
.vfilter select { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 6px 8px; color: var(--fg); }''')
R('  #druck td.num, #druck th.num { text-align: right; } #druck ul { margin: 0; padding-left: 16px; }',
  '  #druck td.num, #druck th.num { text-align: right; } #druck ul { margin: 0; padding-left: 16px; }\n'
  '  #druck .brief { white-space: pre-wrap; font: 11pt/1.5 Arial, sans-serif; } #druck .entwurf { font-weight: 700; font-size: 13pt; border: 2px solid #000; padding: 4px 8px; display: inline-block; }\n'
  '  #druck .vermerk { margin-top: 28px; border-top: 1px solid #999; padding-top: 6px; font-size: 9pt; color: #444; }')

# ---------- HTML: Reiter und Karte ----------
R('    <button type="button" role="tab" data-t="stadt">Besucher &amp; Einnahmen</button>',
  '    <button type="button" role="tab" data-t="stadt">Besucher &amp; Einnahmen</button>\n    <button type="button" role="tab" data-t="vertraege">Verträge</button>')
R('  <p class="foot">Prototyp mit erfundenen Zahlen.', '''  <section class="card" id="sec-vertr" data-tab="vertraege">
    <div class="card-h"><div><h2 id="vertr-titel">Verträge</h2><p class="note">Rot: Frist in 30 Tagen · Gelb: in 90 Tagen oder Angabe unbestätigt · Grün: später · Grau: abgelaufen oder ersetzt. Frist = letzter Kündigungstag (bei automatischer Verlängerung), sonst Vertragsende.</p></div>
      <button class="btn small" id="btn-vertrag-neu" type="button" data-recht="vertraegePflegen">Vertrag hochladen</button></div>
    <div class="vfilter"><select id="v-art" aria-label="Art"><option value="">Alle Arten</option></select>
      <select id="v-status" aria-label="Status"><option value="">Alle</option><option value="bald">Frist in 90 Tagen</option><option value="aktiv">aktiv</option><option value="bitte prüfen">bitte prüfen</option><option value="gekündigt">gekündigt</option><option value="abgelaufen">abgelaufen</option><option value="ersetzt">ersetzt (Historie)</option></select></div>
    <div class="tbl-wrap"><table><thead><tr><th>Vertragspartner</th><th>Art</th><th class="num">Beginn</th><th class="num">Ende</th><th class="num">Kündigungsfrist</th><th>Verlängerung</th><th class="num">pro Jahr</th><th>Stand</th><th class="num"></th></tr></thead><tbody id="vertr-body"></tbody></table></div>
    <h3 class="sub-h" style="margin:18px 0 6px">Schreiben (Kündigung, Verlängerung, Angebotsanfrage)</h3>
    <p class="note">Jedes Schreiben ist ein Entwurf und muss vor dem Versand von einer zweiten Person freigegeben werden (Vier-Augen-Prinzip). Rechtlich nicht geprüft – im Zweifel Fachberatung einholen.</p>
    <div class="tbl-wrap"><table><thead><tr><th class="num" style="text-align:left">Datum</th><th>Art</th><th>Vertrag</th><th>Status</th><th>erstellt von</th><th class="num"></th></tr></thead><tbody id="vschr-body"></tbody></table></div>
  </section>

  <p class="foot">Prototyp mit erfundenen Zahlen.''')

# ---------- Rechte ----------
R("['tab_stadt', 'Besucher & Einnahmen']]],", "['tab_stadt', 'Besucher & Einnahmen'], ['tab_vertraege', 'Verträge']]],")
R("['k_budget', 'Hinweis Über Budget']]],", "['k_budget', 'Hinweis Über Budget'], ['k_vertrag', 'Hinweis Vertragsfristen']]],")
R("['chemiePflegen', 'Chemie-Bestand pflegen']]]];",
  "['chemiePflegen', 'Chemie-Bestand pflegen'],\n      ['vertraegePflegen', 'Verträge erfassen, hochladen und pflegen'], ['vertragEntwurf', 'Vertragsschreiben entwerfen (Kündigung, Verlängerung, Anfrage)'], ['vertragFreigeben', 'Vertragsschreiben freigeben']]]];")
R("preisePflegen: false, chemiePflegen: false};", "preisePflegen: false, chemiePflegen: false, tab_vertraege: false, k_vertrag: false, vertraegePflegen: false, vertragEntwurf: false, vertragFreigeben: false};")
R("  const ALLE_TABS = ['uebersicht', 'rechnungen', 'budget', 'kosten', 'stadt'];", "  const ALLE_TABS = ['uebersicht', 'rechnungen', 'budget', 'kosten', 'stadt', 'vertraege'];")
R("    if (w.rechte) t.push('vergibt Rechte');",
  "    if (w.vertraegePflegen) t.push('pflegt Verträge'); if (w.vertragEntwurf) t.push('entwirft Vertragsschreiben'); if (w.vertragFreigeben) t.push('gibt Vertragsschreiben frei');\n    if (w.rechte) t.push('vergibt Rechte');")
R("    bericht: () => wirk().bericht,",
  "    bericht: () => wirk().bericht,\n    vertraegePflegen: () => !!wirk().vertraegePflegen, vertragEntwurf: () => !!wirk().vertragEntwurf,\n"
  "    vertragFreigeben: (s) => !!wirk().vertragFreigeben && !(s && ICH && (s.bearbeiter || []).includes(ICH.id)), // Vier-Augen: wer den Entwurf geschrieben oder geändert hat, gibt ihn nicht frei")
R("  const fristSichtbar = (f) => (f[2] === 'finanz' ? darfSehen('sec_finanzfristen') : f[2] === 'projekt' ? darfSehen('sec_projekte') : true);",
  "  const fristSichtbar = (f) => (f[2] === 'finanz' ? darfSehen('sec_finanzfristen') : f[2] === 'projekt' ? darfSehen('sec_projekte') : f[2] === 'vertrag' ? darfSehen('tab_vertraege') : true);")
R("  const logSichtbar = (l) => darf.kontieren() || !/kontier|kontenplan/i.test(l.art + ' ' + l.text);",
  "  const logSichtbar = (l) => (darf.kontieren() || !/kontier|kontenplan/i.test(l.art + ' ' + l.text)) && (l.art !== 'Vertrag' || (darfSehen('tab_vertraege') && !!window.__vlog && window.__vlog(l)));")
R("  function log(art, text) {\n    const d = new Date();\n    S.log.unshift({datum: TODAY, zeit: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, art, text});",
  "  function log(art, text, vid) {\n    const d = new Date();\n    S.log.unshift({datum: TODAY, zeit: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, art, text, ...(vid ? {vid} : {})});")
R("    einstellungen: 'Knopf „Einstellungen“', rechte:",
  "    tab_vertraege: 'Reiter „Verträge“: Liste, Fristen, Schreiben (nur freigegebene Kostenstellen)', k_vertrag: 'Hinweise „Verträge: Frist in 90 Tagen“ und „Angaben unbestätigt“',\n"
  "    vertraegePflegen: 'Knöpfe „Vertrag hochladen“, „Bearbeiten / bestätigen“, „Folgevertrag anlegen“', vertragEntwurf: 'Knöpfe „Kündigung entwerfen“, „Verlängerung entwerfen“, „Angebot anfragen“, Schreiben bearbeiten, einreichen, „Als versendet vermerken“',\n"
  "    vertragFreigeben: 'Knöpfe „Freigeben“ und „Ablehnen“ bei Vertragsschreiben · nicht bei eigenen Entwürfen (Vier-Augen)', tab_vertraege_x: '',\n"
  "    einstellungen: 'Knopf „Einstellungen“', rechte:")
s = s.replace(", tab_vertraege_x: '',", ",")
R("kontostandPflegen: 'sec_konto', terminePflegen: 'sec_fristen', projektePflegen: 'sec_projekte', preisePflegen: 'sec_preise', chemiePflegen: 'sec_chemie'};",
  "kontostandPflegen: 'sec_konto', terminePflegen: 'sec_fristen', projektePflegen: 'sec_projekte', preisePflegen: 'sec_preise', chemiePflegen: 'sec_chemie',\n"
  "    k_vertrag: 'tab_uebersicht', vertraegePflegen: 'tab_vertraege', vertragEntwurf: 'tab_vertraege', vertragFreigeben: 'tab_vertraege'};")

# ---------- Beispielverträge (Demo; Datumswerte werden wie alle Demodaten auf heute verschoben) ----------
R('''    abgelehnt: [],
    memo: {}
  });''', '''    abgelehnt: [],
    memo: {},
    vertraege: [],
    schreiben: []
  });''')
R('  const seed = () => ({', '  const SERVER_START = !!window.SB_SERVER; // im Servermodus keine Beispielverträge\n' + "  // Beispielverträge (Demo, erfunden). Verschoben um ganze Monate statt Tage, damit Beginn und Ende wie echte Verträge auf Monatsanfang/-ende fallen.\n  function mitVertraegen(st) {\n    st.vertraege = []; st.schreiben = [];\n    if (SERVER_START) return st;\n    const vm = Math.round(VERSATZ / 30.44);\n    const mon = (x) => { if (!x) return x; const d = new Date(x + 'T00:00:00Z'), ende = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() === d.getUTCDate();\n      const z = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + vm, 1)); if (ende) z.setUTCMonth(z.getUTCMonth() + 1, 0); else z.setUTCDate(d.getUTCDate()); return z.toISOString().slice(0, 10); };\n    st.vertraege = [\n      {id: 'v1', art: 'Lieferung/Wartung', partner: 'Energieversorger Süd', gegenstand: 'Stromliefervertrag', nummer: 'SL-4471-2025', beginn: '2025-01-01', ende: '', laufzeit: 24, kuendZahl: 3, kuendEinheit: 'Monate', auto: true, verlaengerung: 12, betragJahr: 16100, kst: 'Energie', unsicher: [], status: 'aktiv', beispiel: true},\n      {id: 'v2', art: 'Lieferung/Wartung', partner: 'Wasserverband', gegenstand: 'Wasserliefer- und Abwasservertrag', nummer: 'WV-0815', beginn: '2024-04-01', ende: '', laufzeit: 36, kuendZahl: 3, kuendEinheit: 'Monate', auto: true, verlaengerung: 12, betragJahr: 8400, kst: 'Wasser/Abwasser', unsicher: [], status: 'aktiv', beispiel: true},\n      {id: 'v3', art: 'Lieferung/Wartung', partner: 'Chlor & Wasser GmbH', gegenstand: 'Rahmenvertrag Chlor und Wasserpflege', nummer: 'RV-2025-31', beginn: '2025-12-01', ende: '', laufzeit: 12, kuendZahl: 0, kuendEinheit: 'Monate', auto: false, verlaengerung: 0, betragJahr: 9800, kst: 'Chemikalien', unsicher: [], status: 'aktiv', beispiel: true},\n      {id: 'v4', art: 'Lieferung/Wartung', partner: 'Klimatechnik Berger GmbH', gegenstand: 'Wartungsvertrag Lüftungsanlage', nummer: 'W-2024-077', beginn: '2024-01-01', ende: '', laufzeit: 36, kuendZahl: 6, kuendEinheit: 'Wochen', auto: true, verlaengerung: 12, betragJahr: 5200, kst: 'Wartung/Instandhaltung', unsicher: [], status: 'aktiv', beispiel: true},\n      {id: 'v5', art: 'Lieferung/Wartung', partner: 'Glanz Gebäudeservice GmbH', gegenstand: 'Unterhaltsreinigung Umkleiden und Duschen', nummer: 'GR-118', beginn: '2026-01-01', ende: '', laufzeit: 24, kuendZahl: 3, kuendEinheit: 'Monate', auto: true, verlaengerung: 12, betragJahr: 21600, kst: 'Reinigung', unsicher: ['kuend'], status: 'aktiv', beispiel: true},\n      {id: 'v6', art: 'Vermietung', partner: 'SV Delphin e.V.', gegenstand: 'Hallenzeiten Vereinstraining', nummer: 'M-2025-04', beginn: '2025-09-01', ende: '', laufzeit: 12, kuendZahl: 3, kuendEinheit: 'Monate', auto: true, verlaengerung: 12, betragJahr: 4800, kst: '', unsicher: [], status: 'aktiv', beispiel: true},\n      {id: 'v7a', art: 'Vermietung', partner: 'Grundschule am Park', gegenstand: 'Schulschwimmen', nummer: 'M-2025-09', beginn: '2025-08-01', ende: '2026-07-31', laufzeit: 12, kuendZahl: 0, kuendEinheit: 'Monate', auto: false, verlaengerung: 0, betragJahr: 3600, kst: '', unsicher: [], status: 'aktiv', beispiel: true, nachfolger: 'v7'},\n      {id: 'v7', art: 'Vermietung', partner: 'Grundschule am Park', gegenstand: 'Schulschwimmen', nummer: 'M-2026-09', beginn: '2026-08-01', ende: '2027-07-31', laufzeit: 12, kuendZahl: 0, kuendEinheit: 'Monate', auto: false, verlaengerung: 0, betragJahr: 3800, kst: '', unsicher: [], status: 'aktiv', beispiel: true, vorgaenger: 'v7a'},\n      {id: 'v8', art: 'Versicherung/Sonstiges', partner: 'Muster Versicherung AG', gegenstand: 'Gebäude- und Inhaltsversicherung', nummer: 'GV-55.123.900', beginn: '2023-01-01', ende: '', laufzeit: 12, kuendZahl: 1, kuendEinheit: 'Monate', auto: true, verlaengerung: 12, betragJahr: 7350, kst: 'Verwaltung', unsicher: [], status: 'aktiv', beispiel: true}].map((v) => ({...v, beginn: mon(v.beginn), ende: mon(v.ende)}));\n    return st;\n  }\n" + '  const seed = () => ({')
R('shiftDeep(seed())', 'mitVertraegen(shiftDeep(seed()))', 2)

# ---------- Hinweise (Übersicht), Termine, Fokus ----------
R("    if (freigabe.length && darfSehen('k_freigabe'))",
  """    if (darfSehen('k_vertrag')) { // Vertragsfristen: nur Verträge der freigegebenen Kostenstellen
      const vs = S.vertraege.filter(vertragKstOk).map((v) => vertragFristen(v)), bald = vs.filter((f) => f.bald), rot = bald.filter((f) => f.stufe === 'rot'), uns = vs.filter((f) => f.unsicher && f.status !== 'ersetzt' && f.status !== 'abgelaufen');
      const go = darfSehen('tab_vertraege') ? 'vertraege' : undefined;
      if (bald.length) chips.push([rot.length ? 'crit' : 'warn', `Verträge: ${bald.length} Frist${bald.length > 1 ? 'en' : ''} in ${V_GELB} Tagen` + (rot.length ? ` (${rot.length} in ${V_ROT} Tagen)` : ''), go]);
      if (uns.length) chips.push(['warn', `Verträge: ${uns.length} mit unbestätigten Angaben`, go]);
    }
    const vsf = S.schreiben.filter((x) => x.status === 'in Freigabe' && schreibenSichtbar(x) && darf.vertragFreigeben(x));
    if (vsf.length) chips.push(['act', `${vsf.length} Vertragsschreiben warte${vsf.length > 1 ? 'n' : 't'} auf Freigabe`, 'vschreiben']);
    if (freigabe.length && darfSehen('k_freigabe'))""")
R("    nachbestellen: {title: 'Produkte, die jetzt nachbestellt werden sollten', kind: 'warn', target: 'sec-chemie'},",
  "    nachbestellen: {title: 'Produkte, die jetzt nachbestellt werden sollten', kind: 'warn', target: 'sec-chemie'},\n"
  "    vertraege: {title: 'Verträge mit Frist in den nächsten 90 Tagen oder unbestätigten Angaben', kind: 'warn', target: 'sec-vertr'},\n"
  "    vschreiben: {title: 'Vertragsschreiben, die auf deine Freigabe warten', kind: 'act', target: 'sec-vertr'},")
R("    const fristen = [...FRISTEN, ...S.projekte.filter((p) => p.geschlossen && p.start).flatMap((p) => [[p.start, `${p.kurz}: Bad schließt`, 'projekt'], [addDays(p.termin, 1), `${p.kurz}: Bad öffnet wieder`, 'projekt']])]",
  "    const fristen = [...FRISTEN, ...S.projekte.filter((p) => p.geschlossen && p.start).flatMap((p) => [[p.start, `${p.kurz}: Bad schließt`, 'projekt'], [addDays(p.termin, 1), `${p.kurz}: Bad öffnet wieder`, 'projekt']]),\n"
  "      ...S.vertraege.filter(vertragKstOk).map((v) => [v, vertragFristen(v)]).filter(([, f]) => f.bald && f.frist >= TODAY).map(([v, f]) => [f.frist, `Vertrag ${v.partner}: ${f.fristArt}`, 'vertrag'])]")

# ---------- renderAll, PDF-Seiten, Datei-Typ ----------
R(" renderSide(); renderErl(); drawCharts(); }", " renderSide(); renderErl(); renderVertraege(); drawCharts(); }")
R("  async function pdfLesen(file) {", "  async function pdfLesen(file, seiten = 3) {")
R("    for (let p = 1; p <= Math.min(pdf.numPages, 3); p++) {", "    for (let p = 1; p <= Math.min(pdf.numPages, seiten); p++) {")
R("  async function dateiAnbieten(name, text) { // in claude.ai über „downloads“, sonst normaler Browser-Download\n    const blob = new Blob(['\\ufeff' + text], {type: 'text/csv;charset=utf-8'});",
  "  async function dateiAnbieten(name, text, typ = 'text/csv;charset=utf-8') { // in claude.ai über „downloads“, sonst normaler Browser-Download\n    const blob = new Blob(['\\ufeff' + text], {type: typ});")

# ---------- Servermodus: Verträge laden ----------
R("    if (Array.isArray(d.protokoll)) S.log = d.protokoll.map",
  """    S.vertraege = Array.isArray(d.vertraege) ? d.vertraege.map((v) => ({id: String(v.id), art: v.art, partner: v.partner, gegenstand: v.gegenstand || '', nummer: v.nummer || '', beginn: v.beginn || '', ende: v.ende || '',
      laufzeit: Number(v.laufzeit_monate) || 0, kuendZahl: Number(v.kuendigung_zahl) || 0, kuendEinheit: v.kuendigung_einheit || 'Monate', auto: !!v.auto_verlaengerung, verlaengerung: Number(v.verlaengerung_monate) || 0,
      betragJahr: Number(v.betrag_jahr) || 0, kst: v.kostenstelle || '', unsicher: Array.isArray(v.unsicher) ? v.unsicher : [], status: v.status || 'aktiv', dokument: v.dokument_name || '',
      vorgaenger: v.vorgaenger_id ? String(v.vorgaenger_id) : '', nachfolger: v.nachfolger_id ? String(v.nachfolger_id) : ''})) : [];
    S.schreiben = Array.isArray(d.vertrag_schreiben) ? d.vertrag_schreiben.map((x) => ({id: String(x.id), vertragId: String(x.vertrag_id), art: x.art, text: x.text, status: x.status, datum: x.datum,
      erstelltVon: x.erstellt_von, erstelltName: x.erstellt_name || '', bearbeiter: x.bearbeiter || [], freigegebenName: x.freigegeben_name || '', freigegebenAm: x.freigegeben_am || '', grund: x.grund || ''})) : [];
    if (Array.isArray(d.protokoll)) S.log = d.protokoll.map""")

# ---------- Vertragslogik einfügen (nach den Terminen) ----------
R("  function preisStep(p) {", js + "\n  function preisStep(p) {")
open(p, 'w', encoding='utf-8').write(s)
print('ok')
