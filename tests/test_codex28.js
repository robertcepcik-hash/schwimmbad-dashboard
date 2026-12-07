// Codex-Funde v28 (Verträge): 1 Protokoll nur zu sichtbaren Verträgen · 2 keine Ersatz-Kostenstelle · 3 Kündigungsfrist eindeutig, sonst gelb · 4 Verlängerungen vollständig
const { chromium } = require('playwright'); const anmelden = require('./anmelden.js'); const { execFileSync } = require('child_process');
const ENV = { ...process.env, PGPASSWORD: 'testpw', PGHOST: '127.0.0.1', PGPORT: '55432', PGUSER: 'postgres', PGDATABASE: 'schwimmbad' };
const sql = (q) => execFileSync('psql', ['-At', '-c', q], { env: ENV }).toString().trim();
let n = 0, f = 0; const ok = (t, v) => { v ? n++ : f++; console.log((v ? '✓ ' : '✗ ') + t); };
const BASIS = 'http://127.0.0.1:8099';
async function login(l) { const r = await fetch(BASIS + '/api/anmelden', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: l, passwort: 'demo2026' }) });
  const c = (r.headers.get('set-cookie') || '').split(';')[0]; return async (pfad, daten, methode) => { const x = await fetch(BASIS + '/api/' + pfad, { method: methode || (daten ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', Cookie: c }, body: daten ? JSON.stringify(daten) : undefined }); return { code: x.status, d: await x.json().catch(() => ({})) }; }; }
(async () => {
  const TEIL = process.argv[2] || 'demo';
  if (TEIL === 'demo') {
    const b = await chromium.launch(), errs = []; const p = await b.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => { if (!sessionStorage.getItem('x')) { localStorage.clear(); sessionStorage.setItem('x', '1');
      localStorage.setItem('sb-rechte', JSON.stringify({bad: {tab_vertraege: true, vertraegePflegen: true, vertragEntwurf: true, kst: null}, tech: {tab_vertraege: true, tab_rechnungen: true, sec_log: true, kst: ['Wartung/Instandhaltung']}})); } });
    await p.goto('file://' + __dirname + '/Schwimmbad-Dashboard-v28.html'); await p.waitForTimeout(400);
    const a = await p.evaluate(() => ({
      v: window.vertragAusText('Gebäudeversicherung\nMuster Versicherung AG\nVersicherungsbeginn: 01.01.2027\nLaufzeit 12 Monate\nPrämie jährlich 1.200,00 €'),
      k: window.vertragAusText('Servicevertrag\nX Service GmbH\nBeginn: 01.01.2027\nDer Vertrag ist kündbar nach 12 Monaten mit einer Kündigungsfrist von 3 Monaten.'),
      k2: window.vertragAusText('Servicevertrag\nX Service GmbH\nBeginn: 01.01.2027\nkündbar nach 12 Monaten.'),
      w: window.vertragFristen({beginn: '2000-01-01', laufzeit: 1, kuendZahl: 1, kuendEinheit: 'Monate', auto: true, verlaengerung: 1}, '2026-11-29') }));
    ok(`Nr. 2: Kostenstelle ist nur ein Vorschlag nach Stichworten und immer gelb (Versicherung: „${a.v.v.kst}“, unsicher: ${a.v.unsicher.join(', ')})`, a.v.unsicher.includes('kst'));
    ok(`Nr. 2: ohne Stichwort keine Ersatz-Kostenstelle (Servicevertrag: „${a.k.v.kst}“)`, a.k.v.kst === '' && a.k.unsicher.includes('kst'));
    ok(`Nr. 3: „kündbar nach 12 Monaten mit einer Kündigungsfrist von 3 Monaten“ → 3 Monate, sicher (${a.k.v.kuendZahl}, gelb: ${a.k.unsicher.includes('kuend')})`, a.k.v.kuendZahl === 3 && !a.k.unsicher.includes('kuend'));
    ok(`Nr. 3: nur „kündbar nach 12 Monaten“ → Vorschlag gelb (unsicher), nicht als sicher (${a.k2.v.kuendZahl}, gelb: ${a.k2.unsicher.includes('kuend')})`, a.k2.unsicher.includes('kuend'));
    ok(`Nr. 4: monatliche Verlängerung seit 2000 (über 300 Schritte) → Ende in der Zukunft, nicht „abgelaufen“ (${a.w.ende}, ${a.w.status}, ${a.w.verlaengert} Verlängerungen)`, a.w.ende >= '2026-12-01' && a.w.status !== 'abgelaufen' && a.w.verlaengert > 300 && a.w.kuendTag >= '2026-11-29');
    await anmelden(p, 'badleitung'); await p.evaluate(() => window.showTab('vertraege'));
    await p.locator('#vertr-body tr', { hasText: 'Glanz' }).locator('button').click(); await p.click('#scan-modal button:has-text("Kündigung entwerfen")'); await p.waitForTimeout(200); await p.click('#scan-modal button:has-text("Schließen")');
    await p.locator('#vertr-body tr', { hasText: 'Klimatechnik' }).locator('button').click(); await p.click('#scan-modal button:has-text("Angebot anfragen")'); await p.waitForTimeout(200); await p.click('#scan-modal button:has-text("Schließen")');
    await anmelden(p, 'technik'); await p.waitForTimeout(300);
    const log = await p.locator('#log').textContent();
    ok(`Nr. 1 (Demo): Technik (nur Wartung) sieht im Protokoll den Lüftungs-Eintrag, aber nicht die Reinigung (Glanz)`, /Klimatechnik/.test(log) && !/Glanz/.test(log));
    ok('Keine Skriptfehler' + (errs.length ? ': ' + errs.join(' | ') : ''), !errs.length); await b.close();
  } else { // vorher: srv26.sh neu; srv26.sh start
    const gf = await login('gf1'); const v = (await gf('verwaltung')).d, r = v.rechte;
    r.bad = { ...r.bad, tab_vertraege: true, vertraegePflegen: true, vertragEntwurf: true }; r.gf = { ...r.gf, tab_vertraege: true, vertragFreigeben: true };
    r.tech = { ...r.tech, tab_vertraege: true, sec_log: true, tab_rechnungen: true, kst: ['Wartung/Instandhaltung'] };
    await gf('verwaltung', { rechte: r, benutzer: v.benutzer }, 'PUT');
    const bad = await login('badleitung'), tech = await login('technik');
    const a = await bad('vertrag', { art: 'Lieferung/Wartung', partner: 'Reinigung Geheim GmbH', beginn: '2026-01-01', laufzeit: 24, kst: 'Reinigung' });
    const c = await bad('vertrag', { art: 'Lieferung/Wartung', partner: 'Wartung Sichtbar GmbH', beginn: '2026-01-01', laufzeit: 24, kst: 'Wartung/Instandhaltung' });
    const s = await bad(`vertrag/${a.d.id}/schreiben`, { art: 'kuendigung', text: 'K' }); await bad(`schreiben/${s.d.id}/einreichen`, {}); await gf(`schreiben/${s.d.id}/ablehnen`, { grund: 'Geheimer Grund zur Reinigung' });
    const pl = ((await tech('daten')).d.protokoll || []).map((l) => l.text).join(' | ');
    ok(`Nr. 1 (Server): Technik (nur Wartung) sieht den eigenen Bereich im Protokoll, aber keine Reinigungs-Einträge und keinen Ablehnungsgrund (${pl.slice(0, 120)})`, /Wartung Sichtbar/.test(pl) && !/Reinigung Geheim|Geheimer Grund/.test(pl));
    ok('Nr. 1 (Server): Vertragseinträge im Protokoll tragen die Vertragsnummer', sql(`select count(*) from protokoll where art = 'Vertrag' and vertrag_id is null`) === '0');
    const w = await bad('vertrag', { art: 'Lieferung/Wartung', partner: 'Monatlich seit 2000 GmbH', beginn: '2000-01-01', laufzeit: 1, kuendZahl: 1, auto: true, verlaengerung: 1, kst: 'Wartung/Instandhaltung' });
    const s2 = await bad(`vertrag/${w.d.id}/schreiben`, { art: 'kuendigung', text: 'K' }); await bad(`schreiben/${s2.d.id}/einreichen`, {}); await gf(`schreiben/${s2.d.id}/freigabe`, {}); const vs = await bad(`schreiben/${s2.d.id}/versendet`, {});
    const ende = sql(`select ende from vertrag where id = ${w.d.id}`);
    ok(`Nr. 4 (Server): Kündigung nach über 300 monatlichen Verlängerungen speichert ein Ende in der Zukunft (${ende})`, vs.code === 200 && ende >= '2026-12-01');
  }
  console.log(`${n} bestanden, ${f} nicht bestanden.`); process.exit(f ? 1 : 0);
})();
