// ---------------------------------------------------------------- Verträge (0.9): gleiche Regeln wie im Dashboard
const V_ARTEN = ['Lieferung/Wartung', 'Vermietung', 'Versicherung/Sonstiges'], V_EINHEITEN = ['Monate', 'Wochen', 'Tage'];
const V_FELDER = ['art', 'partner', 'nummer', 'beginn', 'ende', 'laufzeit', 'kuend', 'auto', 'verlaengerung', 'betragJahr', 'kst'];
const S_ARTEN = { kuendigung: 'Kündigung', verlaengerung: 'Verlängerung', anfrage: 'Angebotsanfrage' };
const tagPlus = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const monatPlus = (s, n) => { const d = new Date(s + 'T00:00:00Z'), t = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(Math.min(t, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.toISOString().slice(0, 10); };
const vorFrist = (ende, n, e) => (e === 'Wochen' ? tagPlus(ende, -7 * n) : e === 'Tage' ? tagPlus(ende, -n) : tagPlus(monatPlus(tagPlus(ende, 1), -n), -1));
function vertragEnde(v, heute) { // Ende inkl. automatischer Verlängerungen (wie vertragFristen im Dashboard)
  let ende = v.ende || (v.beginn && v.laufzeit_monate > 0 ? tagPlus(monatPlus(v.beginn, v.laufzeit_monate), -1) : '');
  if (ende && v.status !== 'gekündigt' && v.auto_verlaengerung && v.kuendigung_zahl > 0 && v.verlaengerung_monate > 0)
    for (let i = 0; vorFrist(ende, v.kuendigung_zahl, v.kuendigung_einheit) < heute; i++) { if (i >= 20000) return null; ende = tagPlus(monatPlus(tagPlus(ende, 1), v.verlaengerung_monate), -1); } // Codex v28 Nr. 4: vollständig rechnen, sonst kein Ergebnis
  return ende;
}
const heuteBerlin = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const V_SPALTEN = `v.id::text AS id, v.art, v.partner, v.gegenstand, v.nummer, to_char(v.beginn, 'YYYY-MM-DD') AS beginn, to_char(v.ende, 'YYYY-MM-DD') AS ende, v.laufzeit_monate, v.kuendigung_zahl,
  v.kuendigung_einheit, v.auto_verlaengerung, v.verlaengerung_monate, v.betrag_jahr::float AS betrag_jahr, v.kostenstelle, v.unsicher, v.status, v.dokument_name,
  v.vorgaenger_id::text AS vorgaenger_id, v.nachfolger_id::text AS nachfolger_id`;
async function vertraegeLaden(w, kst) {
  const sicht = '(v.kostenstelle IS NULL OR v.kostenstelle = ANY($1) OR $2)'; // nur freigegebene Kostenstellen (Verträge ohne Kostenstelle, z. B. Vermietung, für alle mit Haken)
  const rows = (await pool.query(`SELECT ${V_SPALTEN} FROM vertrag v WHERE ${sicht} ORDER BY v.id`, [kst, !w.kst])).rows;
  const o = {};
  // Nur „Hinweis Vertragsfristen“ ohne Reiter: nur, was für die Fristen nötig ist – keine Partner, Nummern, Beträge, Schreiben
  o.vertraege = w.tab_vertraege ? rows : rows.map((v) => ({ id: v.id, art: v.art, partner: '', beginn: v.beginn, ende: v.ende, laufzeit_monate: v.laufzeit_monate, kuendigung_zahl: v.kuendigung_zahl,
    kuendigung_einheit: v.kuendigung_einheit, auto_verlaengerung: v.auto_verlaengerung, verlaengerung_monate: v.verlaengerung_monate, kostenstelle: v.kostenstelle, unsicher: v.unsicher, status: v.status, nachfolger_id: v.nachfolger_id }));
  if (w.tab_vertraege) o.vertrag_schreiben = (await pool.query(`SELECT s.id::text AS id, s.vertrag_id::text AS vertrag_id, s.art, s.text, s.status, to_char(s.erstellt_am AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS datum,
      s.erstellt_von, s.erstellt_name, s.bearbeiter, s.freigegeben_name, to_char(s.freigegeben_am AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS freigegeben_am, s.grund
    FROM vertrag_schreiben s JOIN vertrag v ON v.id = s.vertrag_id WHERE ${sicht} ORDER BY s.id`, [kst, !w.kst])).rows;
  return o;
}
function vertragEingabe(b, w) { // prüft die Eingaben; nichts wird ergänzt oder erfunden
  const ganz = (x, max) => { const n = Number(x ?? 0); return Number.isInteger(n) && n >= 0 && n <= max ? n : null; };
  const v = { art: b.art, partner: text(b.partner, 120), gegenstand: text(b.gegenstand, 120), nummer: text(b.nummer, 60), beginn: b.beginn || null, ende: b.ende || null,
    laufzeit_monate: ganz(b.laufzeit, 1200), kuendigung_zahl: ganz(b.kuendZahl, 1000), kuendigung_einheit: b.kuendEinheit || 'Monate', auto_verlaengerung: b.auto === true,
    verlaengerung_monate: ganz(b.verlaengerung, 1200), betrag_jahr: Number(b.betragJahr || 0), kostenstelle: text(b.kst, 60) || null,
    unsicher: JSON.stringify([...new Set((Array.isArray(b.unsicher) ? b.unsicher : []).filter((f) => V_FELDER.includes(f)))]), dokument_name: text(b.dokument, 200) };
  if (!V_ARTEN.includes(v.art)) return { fehler: 'Bitte eine Vertragsart wählen.' };
  if (!v.partner) return { fehler: 'Bitte den Vertragspartner eintragen.' };
  if ((v.beginn && !istDatum(v.beginn)) || (v.ende && !istDatum(v.ende))) return { fehler: 'Bitte gültige Daten für Beginn und Ende angeben.' };
  if (v.beginn && v.ende && v.ende < v.beginn) return { fehler: 'Das Ende liegt vor dem Beginn.' };
  if (v.laufzeit_monate === null || v.kuendigung_zahl === null || v.verlaengerung_monate === null) return { fehler: 'Laufzeit, Kündigungsfrist und Verlängerung als ganze Zahlen ab 0 angeben.' };
  if (!V_EINHEITEN.includes(v.kuendigung_einheit)) return { fehler: 'Kündigungsfrist in Monaten, Wochen oder Tagen angeben.' };
  if (!betragOk(v.betrag_jahr) || v.betrag_jahr < 0) return { fehler: 'Bitte einen Betrag ab 0 angeben.' };
  if (v.kostenstelle && w.kst && !w.kst.includes(v.kostenstelle)) return { code: 403, fehler: 'Diese Kostenstelle ist für Sie nicht freigegeben.' };
  return { v };
}
async function vertragHolen(db, id, w) { // nur sichtbare Verträge; sperrt die Zeile für die Änderung
  const v = (await db.query(`SELECT v.*, to_char(v.beginn, 'YYYY-MM-DD') AS beginn, to_char(v.ende, 'YYYY-MM-DD') AS ende FROM vertrag v WHERE v.id = $1 FOR UPDATE`, [/^\d{1,18}$/.test(String(id)) ? id : 0])).rows[0];
  if (!v || (v.kostenstelle && w.kst && !w.kst.includes(v.kostenstelle))) return null;
  return v;
}
async function schreibenHolen(db, id, w) {
  const s = (await db.query('SELECT * FROM vertrag_schreiben WHERE id = $1 FOR UPDATE', [/^\d{1,18}$/.test(String(id)) ? id : 0])).rows[0];
  if (!s) return null;
  const v = await vertragHolen(db, s.vertrag_id, w); return v ? { s, v } : null;
}
const vNicht = { code: 404, fehler: 'Vertrag nicht gefunden.' }, sNicht = { code: 404, fehler: 'Schreiben nicht gefunden.' };
const ohneReiter = { code: 403, fehler: 'Dafür fehlt der Haken „Verträge“ (Reiter).' };
// Codex v28 Nr. 1: Vertragseinträge im Protokoll tragen die Vertragsnummer, damit nur Berechtigte (Kostenstelle) sie sehen
const vProt = (db, req, u, vid, t) => db.query("INSERT INTO protokoll (benutzer_id, login, art, text, ip, vertrag_id) VALUES ($1, $2, 'Vertrag', $3, $4, $5)", [u.id, u.login, t, ipVon(req), vid]);
const unbestaetigt = (u) => { const l = JSON.parse(u); return l.length ? ` (unbestätigt: ${l.join(', ')})` : ''; };
const V_EINF = `INSERT INTO vertrag (art, partner, gegenstand, nummer, beginn, ende, laufzeit_monate, kuendigung_zahl, kuendigung_einheit, auto_verlaengerung, verlaengerung_monate, betrag_jahr, kostenstelle, unsicher, dokument_name, angelegt_von, vorgaenger_id)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16, $17) RETURNING id`;
const vWerte = (v) => [v.art, v.partner, v.gegenstand, v.nummer, v.beginn, v.ende, v.laufzeit_monate, v.kuendigung_zahl, v.kuendigung_einheit, v.auto_verlaengerung, v.verlaengerung_monate, v.betrag_jahr, v.kostenstelle, v.unsicher, v.dokument_name];
async function kstPruefen(db, v) { return !v.kostenstelle || (await db.query('SELECT 1 FROM kostenstelle WHERE name = $1', [v.kostenstelle])).rowCount; }
Object.assign(routen, {
  'POST /api/vertrag': async (req, res, u) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'vertraegePflegen', async (db, w) => {
      if (!w.tab_vertraege) return ohneReiter;
      const e = vertragEingabe(b, w); if (e.fehler) return e; const v = e.v;
      if (!(await kstPruefen(db, v))) return { fehler: 'Kostenstelle unbekannt.' };
      const id = (await db.query(V_EINF, [...vWerte(v), u.id, null])).rows[0].id;
      await vProt(db, req, u, id, `${v.partner}: hochgeladen und bestätigt${unbestaetigt(v.unsicher)}`); return { id: String(id) }; }); },
  'PUT /api/vertrag/:id': async (req, res, u, id) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'vertraegePflegen', async (db, w) => {
      if (!w.tab_vertraege) return ohneReiter;
      const alt = await vertragHolen(db, id, w); if (!alt) return vNicht;
      const e = vertragEingabe({ dokument: alt.dokument_name, ...b }, w); if (e.fehler) return e; const v = e.v;
      if (!(await kstPruefen(db, v))) return { fehler: 'Kostenstelle unbekannt.' };
      await db.query(`UPDATE vertrag SET art = $1, partner = $2, gegenstand = $3, nummer = $4, beginn = $5, ende = $6, laufzeit_monate = $7, kuendigung_zahl = $8, kuendigung_einheit = $9, auto_verlaengerung = $10,
        verlaengerung_monate = $11, betrag_jahr = $12, kostenstelle = $13, unsicher = $14::jsonb, dokument_name = $15, geaendert_am = now() WHERE id = $16`, [...vWerte(v), alt.id]);
      await vProt(db, req, u, alt.id, `${v.partner}: geändert${unbestaetigt(v.unsicher) || ' · alle Angaben bestätigt'}`); }); },
  'POST /api/vertrag/:id/folgevertrag': async (req, res, u, id) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'vertraegePflegen', async (db, w) => {
      if (!w.tab_vertraege) return ohneReiter;
      const alt = await vertragHolen(db, id, w); if (!alt) return vNicht;
      if (alt.nachfolger_id) return { code: 409, fehler: 'Für diesen Vertrag gibt es schon einen Folgevertrag.' };
      const e = vertragEingabe(b, w); if (e.fehler) return e; const v = e.v;
      if (!(await kstPruefen(db, v))) return { fehler: 'Kostenstelle unbekannt.' };
      const neu = (await db.query(V_EINF, [...vWerte(v), u.id, alt.id])).rows[0].id;
      await db.query('UPDATE vertrag SET nachfolger_id = $2, geaendert_am = now() WHERE id = $1', [alt.id, neu]);
      await vProt(db, req, u, neu, `${v.partner}: Folgevertrag angelegt${unbestaetigt(v.unsicher)}`); return { id: String(neu) }; }); },
  'POST /api/vertrag/:id/schreiben': async (req, res, u, id) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'vertragEntwurf', async (db, w) => {
      if (!w.tab_vertraege) return ohneReiter;
      const v = await vertragHolen(db, id, w); if (!v) return vNicht;
      if (v.nachfolger_id) return { code: 409, fehler: 'Dieser Vertrag ist durch einen Folgevertrag ersetzt.' };
      if (!S_ARTEN[b.art]) return { fehler: 'Bitte Kündigung, Verlängerung oder Angebotsanfrage wählen.' };
      const t = String(b.text ?? '').slice(0, 20000); if (!t.trim()) return { fehler: 'Das Schreiben ist leer.' };
      const sid = (await db.query('INSERT INTO vertrag_schreiben (vertrag_id, art, text, erstellt_von, erstellt_name, bearbeiter) VALUES ($1, $2, $3, $4, $5, ARRAY[$4]) RETURNING id', [v.id, b.art, t, u.id, u.name])).rows[0].id;
      await vProt(db, req, u, v.id, `${S_ARTEN[b.art]} an ${v.partner}: Entwurf erstellt`); return { id: String(sid) }; }); },
});
// Text ändern / einreichen: wer schreibt, kommt in die Liste der Bearbeiter (darf dann nicht freigeben)
const textMerken = (db, s, t, u) => db.query('UPDATE vertrag_schreiben SET text = $2, bearbeiter = CASE WHEN text IS DISTINCT FROM $2 AND NOT ($3 = ANY(bearbeiter)) THEN bearbeiter || $3 ELSE bearbeiter END WHERE id = $1', [s.id, t, u.id]);
function schreibenRoute(haken, tun) {
  return async (req, res, u, id) => { const b = await koerper(req);
    await mitRecht(req, res, u, haken, async (db, w) => {
      if (!w.tab_vertraege) return ohneReiter;
      const x = await schreibenHolen(db, id, w); if (!x) return sNicht;
      return tun(db, x.s, x.v, b, u, req);
    }); };
}
const vierAugen = (s, u) => (s.bearbeiter || []).includes(u.id) ? { code: 403, fehler: 'Wer ein Schreiben verfasst oder geändert hat, darf es nicht selbst freigeben oder ablehnen (Vier-Augen-Prinzip).' } : null;
Object.assign(routen, {
  'POST /api/schreiben/:id/text': schreibenRoute('vertragEntwurf', async (db, s, v, b, u) => {
    if (!['Entwurf', 'abgelehnt'].includes(s.status)) return { code: 409, fehler: `Das Schreiben steht auf „${s.status}“ und kann nicht mehr geändert werden.` };
    const t = String(b.text ?? '').slice(0, 20000); if (!t.trim()) return { fehler: 'Das Schreiben ist leer.' };
    await textMerken(db, s, t, u); }),
  'POST /api/schreiben/:id/einreichen': schreibenRoute('vertragEntwurf', async (db, s, v, b, u, req) => {
    if (!['Entwurf', 'abgelehnt'].includes(s.status)) return { code: 409, fehler: `Das Schreiben steht auf „${s.status}“.` };
    const t = String(b.text ?? s.text).slice(0, 20000); if (!t.trim()) return { fehler: 'Das Schreiben ist leer.' };
    await textMerken(db, s, t, u);
    await db.query("UPDATE vertrag_schreiben SET status = 'in Freigabe', grund = NULL WHERE id = $1", [s.id]);
    await vProt(db, req, u, v.id, `${S_ARTEN[s.art]} an ${v.partner}: zur Freigabe eingereicht`); }),
  'POST /api/schreiben/:id/freigabe': schreibenRoute('vertragFreigeben', async (db, s, v, b, u, req) => {
    const va = vierAugen(s, u); if (va) return va;
    if (s.status !== 'in Freigabe') return { code: 409, fehler: `Das Schreiben steht auf „${s.status}“ und kann nicht freigegeben werden.` };
    await db.query("UPDATE vertrag_schreiben SET status = 'freigegeben', freigegeben_von = $2, freigegeben_name = $3, freigegeben_am = now() WHERE id = $1", [s.id, u.id, u.name]);
    await vProt(db, req, u, v.id, `${S_ARTEN[s.art]} an ${v.partner}: freigegeben`); }),
  'POST /api/schreiben/:id/ablehnen': schreibenRoute('vertragFreigeben', async (db, s, v, b, u, req) => {
    const va = vierAugen(s, u); if (va) return va;
    if (s.status !== 'in Freigabe') return { code: 409, fehler: `Das Schreiben steht auf „${s.status}“ und kann nicht abgelehnt werden.` };
    const g = text(b.grund, 500); if (g.length < 5) return { fehler: 'Bitte einen Grund angeben (mindestens 5 Zeichen).' };
    await db.query("UPDATE vertrag_schreiben SET status = 'abgelehnt', grund = $2 WHERE id = $1", [s.id, g]);
    await vProt(db, req, u, v.id, `${S_ARTEN[s.art]} an ${v.partner}: abgelehnt (${g.slice(0, 200)})`); }),
  'POST /api/schreiben/:id/versendet': schreibenRoute('vertragEntwurf', async (db, s, v, b, u, req) => {
    if (s.status !== 'freigegeben') return { code: 409, fehler: 'Nur freigegebene Schreiben können als versendet vermerkt werden.' };
    await db.query("UPDATE vertrag_schreiben SET status = 'versendet', versendet_am = now() WHERE id = $1", [s.id]);
    if (s.art === 'kuendigung') { const ende = vertragEnde(v, heuteBerlin()); if (ende === null) return { code: 409, fehler: 'Das Vertragsende lässt sich aus den Angaben nicht berechnen. Bitte die Vertragsangaben prüfen.' }; await db.query("UPDATE vertrag SET status = 'gekündigt', ende = coalesce($2::date, ende), geaendert_am = now() WHERE id = $1", [v.id, ende || null]); }
    await vProt(db, req, u, v.id, `${S_ARTEN[s.art]} an ${v.partner}: versendet`); }),
});
