// Schwimmbad-Dashboard · Schnittstellen: gemeinsame Bausteine für Datei-Import, OData und Export
// Einzige Abhängigkeit: pg. Alle Feld-Zuordnungen stehen in mapping/*.json und werden mit der IT abgestimmt.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const MAPPING_ORDNER = process.env.MAPPING_ORDNER || path.join(__dirname, 'mapping');
const QUELLEN = ['sap-kreditoren', 'sap-sachkonten', 'sap-kostenstellen', 'sap-offene-posten', 'kasse', 'workcycle',
  'konten', 'zahlungsplan', 'termine', 'projekte', 'projekt-positionen', 'zuschuss', 'zuschuss-raten', 'zuschuss-nachweis', 'forderungen', 'preise', 'chemie',
  'kartengutschriften', 'vorauszahlungen', 'budget', 'erloese', 'sap-einzelposten', 'verbrauch', 'preisverlauf'];
const ladeMapping = (name) => JSON.parse(fs.readFileSync(path.join(MAPPING_ORDNER, name + '.json'), 'utf8'));

// ---------------------------------------------------------------- Datei lesen (UTF-8 oder Windows-1252)
// ---------------------------------------------------------------- Excel (.xlsx) lesen, ohne Zusatzbibliothek (0.8)
// Liest das erste Tabellenblatt und gibt es als Text mit Tabulator-Trennung zurück; danach gilt dieselbe Prüfung wie bei CSV.
const XLSX_MAX_DATEI = 20 * 1024 * 1024, XLSX_MAX_EINTRAG = 100 * 1024 * 1024, XLSX_MAX_GESAMT = 200 * 1024 * 1024;
function zipEintraege(buf) {
  if (buf.length > XLSX_MAX_DATEI) throw new Error('Die Excel-Datei ist zu groß (über 20 MB). Bitte aufteilen oder als CSV speichern.');
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Die Excel-Datei ist beschädigt (kein ZIP-Verzeichnis).');
  const n = buf.readUInt16LE(e + 10); let o = buf.readUInt32LE(e + 16); const out = {}; let gesamt = 0;
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(o) !== 0x02014b50) throw new Error('Die Excel-Datei ist beschädigt (ZIP-Verzeichnis).');
    const art = buf.readUInt16LE(o + 10), gross = buf.readUInt32LE(o + 20), roh = buf.readUInt32LE(o + 24), ln = buf.readUInt16LE(o + 28), lx = buf.readUInt16LE(o + 30), lk = buf.readUInt16LE(o + 32), lok = buf.readUInt32LE(o + 42);
    const name = buf.slice(o + 46, o + 46 + ln).toString('utf8'), dat = lok + 30 + buf.readUInt16LE(lok + 26) + buf.readUInt16LE(lok + 28);
    if (dat + gross > buf.length) throw new Error('Die Excel-Datei ist beschädigt (Eintrag unvollständig).');
    out[name] = () => { // Länge je Eintrag fest (Codex v27 Nr. 2); Grenzen gegen „ZIP-Bomben“ (Nr. 3)
      if (roh > XLSX_MAX_EINTRAG) throw new Error('Die Excel-Datei ist zu groß (ein Teil über 100 MB entpackt).');
      let b; if (art === 0) b = buf.slice(dat, dat + roh); else if (art === 8) { try { b = require('node:zlib').inflateRawSync(buf.slice(dat, dat + gross), { maxOutputLength: XLSX_MAX_EINTRAG }); } catch (e) { throw new Error(/maxOutputLength|buffer|larger/i.test(e.message) ? 'Die Excel-Datei ist zu groß (ein Teil über 100 MB entpackt).' : 'Die Excel-Datei ist beschädigt (Entpacken fehlgeschlagen).'); } }
      else throw new Error('Die Excel-Datei nutzt eine unbekannte Komprimierung.');
      gesamt += b.length; if (gesamt > XLSX_MAX_GESAMT) throw new Error('Die Excel-Datei ist zu groß (über 200 MB entpackt).');
      return b; };
    o += 46 + ln + lx + lk;
  }
  return out;
}
const xmlText = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(Number(d))).replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
function xlsxText(buf) {
  const z = zipEintraege(buf), lies = (n) => (z[n] ? z[n]().toString('utf8') : '');
  const wb = lies('xl/workbook.xml'), rels = lies('xl/_rels/workbook.xml.rels'), d1904 = /<workbookPr\b[^>]*date1904="(1|true)"/.test(wb); // Datumssystem 1904 (Codex v27 Nr. 4)
  const erstes = (wb.match(/<sheet\b[^>]*r:id="([^"]+)"/) || [])[1];
  const ziel = erstes && (rels.match(new RegExp(`<Relationship\\b[^>]*Id="${erstes}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${erstes}"`)) || [])[1];
  const blatt = ziel ? 'xl/' + ziel.replace(/^\/?(xl\/)?/, '') : 'xl/worksheets/sheet1.xml';
  if (!z[blatt]) throw new Error('In der Excel-Datei wurde kein Tabellenblatt gefunden.');
  const shared = [...lies('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlText([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  const st = lies('xl/styles.xml'), eigene = Object.fromEntries([...st.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].map((m) => [m[1], xmlText(m[2])]));
  const xfs = ((st.match(/<cellXfs\b[\s\S]*?<\/cellXfs>/) || [''])[0].match(/<xf\b[^>]*>/g) || []).map((x) => (x.match(/numFmtId="(\d+)"/) || [])[1]);
  const istDatum = (s) => { const id = xfs[Number(s)]; if (id === undefined) return false; const n = Number(id); if ((n >= 14 && n <= 22) || (n >= 45 && n <= 47)) return true; const f = eigene[id]; return !!f && /[dmy]/i.test(f.replace(/\[[^\]]*\]|"[^"]*"/g, '')) && !/^[#0.,\s]+$/.test(f); };
  const spalte = (ref) => { let n = 0; for (const c of ref.replace(/\d+$/, '')) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
  const zeilen = [];
  for (const r of lies(blatt).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g)) {
    const werte = [];
    for (const c of (r[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = c[1], inn = c[2] || '', ref = (at.match(/r="([A-Z]+\d+)"/) || [])[1], t = (at.match(/t="([^"]+)"/) || [])[1], s = (at.match(/s="(\d+)"/) || [])[1];
      const v = (inn.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      let w = '';
      if (t === 's') w = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') w = xmlText([...inn.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(''));
      else if (t === 'str' || t === 'e') w = v === undefined ? '' : xmlText(v);
      else if (t === 'b') w = v === '1' ? 'ja' : 'nein';
      else if (v !== undefined) {
        const n = Number(v);
        if (s !== undefined && istDatum(s) && Number.isFinite(n)) { const d = new Date((d1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)) + Math.round(n * 864e5)); w = `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`; }
        else w = Number.isFinite(n) ? String(Math.round(n * 1e6) / 1e6).replace('.', ',') : v; // Zahl im deutschen Format (Komma), damit 1.234 nicht als 1234 gelesen wird
      }
      const i = ref ? spalte(ref) : werte.length; while (werte.length < i) werte.push(''); werte[i] = String(w).replace(/[\t\r\n]+/g, ' ');
    }
    zeilen.push(werte.join('\t'));
  }
  return zeilen.join('\n');
}

function dateiText(pfad) {
  const buf = fs.readFileSync(pfad);
  if (buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50) return xlsxText(buf); // Excel .xlsx (ZIP)
  if (buf.length > 8 && buf.readUInt32BE(0) === 0xd0cf11e0) throw new Error('Altes Excel-Format (.xls) wird nicht gelesen. Bitte als .xlsx oder CSV speichern.');
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch (e) { text = new TextDecoder('windows-1252').decode(buf); } // ältere SAP-Exporte
  return text.replace(/^﻿/, '');
}

// ---------------------------------------------------------------- CSV / SAP-Liste zerlegen
function zeileTeilen(z, trenner) {
  if (trenner === '|') return z.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((x) => x.trim());
  const out = []; let feld = '', inQ = false;
  for (let i = 0; i < z.length; i++) {
    const c = z[i];
    if (inQ) { if (c === '"') { if (z[i + 1] === '"') { feld += '"'; i++; } else inQ = false; } else feld += c; }
    else if (c === '"') inQ = true;
    else if (c === trenner) { out.push(feld.trim()); feld = ''; }
    else feld += c;
  }
  out.push(feld.trim());
  return out;
}
const normKopf = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').replace(/[.:]/g, '').trim();

// Liefert die Datensätze als Objekte {feld: rohwert} gemäß Mapping; erkennt Trennzeichen und Kopfzeile selbst.
function tabelleLesen(text, mapping) {
  const zeilen = text.split(/\r?\n/);
  const spaltenNamen = Object.fromEntries(Object.entries(mapping.felder).map(([f, d]) => [f, (Array.isArray(d.spalte) ? d.spalte : [d.spalte]).map(normKopf)]));
  const pflicht = Object.entries(mapping.felder).filter(([, d]) => d.pflicht).map(([f]) => f);
  let kopf = null, kopfZeile = -1, trenner = null;
  for (let i = 0; i < Math.min(zeilen.length, 60) && !kopf; i++) {
    for (const t of ['|', ';', '\t', ',']) {
      if (!zeilen[i].includes(t)) continue;
      const teile = zeileTeilen(zeilen[i], t).map(normKopf);
      if (pflicht.every((f) => spaltenNamen[f].some((n) => teile.includes(n)))) { kopf = teile; kopfZeile = i; trenner = t; break; }
    }
  }
  if (!kopf) {
    const fehlt = pflicht.map((f) => `${f} (${(Array.isArray(mapping.felder[f].spalte) ? mapping.felder[f].spalte : [mapping.felder[f].spalte]).join(' / ')})`);
    throw new Error('Kopfzeile nicht gefunden. Erwartet werden die Spalten: ' + fehlt.join(', ') + '. Bitte Export oder mapping/' + mapping.quelle + '.json prüfen.');
  }
  const index = Object.fromEntries(Object.entries(spaltenNamen).map(([f, namen]) => [f, kopf.findIndex((k) => namen.includes(k))]));
  const saetze = [];
  for (let i = kopfZeile + 1; i < zeilen.length; i++) {
    const z = zeilen[i];
    if (!z.trim() || /^[\s|\-=_*]+$/.test(z)) continue;                 // Leer- und Trennlinien (SAP-Listen)
    const teile = zeileTeilen(z, trenner);
    if (teile.map(normKopf).join() === kopf.join()) continue;          // wiederholte Kopfzeile (Seitenumbruch)
    if (teile.every((t) => !t)) continue;
    const satz = { _zeile: i + 1, _roh: z.slice(0, 300) };
    for (const [f, ix] of Object.entries(index)) satz[f] = ix >= 0 ? teile[ix] : undefined;
    saetze.push(satz);
  }
  return { saetze, trenner: trenner === '\t' ? 'Tab' : trenner };
}

// ---------------------------------------------------------------- Werte umwandeln (deutsches Format)
function zahl(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') return v;
  let s = String(v).trim().replace(/\s/g, '').replace(/[€EUR]+$/i, '');
  let minus = false;
  if (/-$/.test(s)) { minus = true; s = s.slice(0, -1); }                 // SAP: 1.234,56-
  if (/^-/.test(s)) { minus = !minus; s = s.slice(1); }
  if (/,\d{1,}$/.test(s) || /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  return (minus ? -1 : 1) * Number(s);
}
function datum(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim();
  let m = s.match(/^\/Date\((-?\d+)\)\/$/);                            // OData v2
  if (m) return new Date(Number(m[1])).toISOString().slice(0, 10);
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) { const d = `${m[1]}-${m[2]}-${m[3]}`; const t = new Date(d + 'T00:00:00Z'); return isNaN(t) || t.toISOString().slice(0, 10) !== d ? 'X' : d; }
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; const d = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; const t = new Date(d + 'T00:00:00Z'); return isNaN(t) || t.toISOString().slice(0, 10) !== d ? 'X' : d; } // 31.02. → unlesbar
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/); if (m) { const d = `${m[1]}-${m[2]}-${m[3]}`; const t = new Date(d + 'T00:00:00Z'); return isNaN(t) || t.toISOString().slice(0, 10) !== d ? 'X' : d; } // SAP intern JJJJMMTT, 20260231 → unlesbar
  return 'X';
}
function periode(v) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})[-./](\d{1,2})$/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}`;
  m = s.match(/^(\d{1,3})[./](\d{4})$/); if (m) return `${m[2]}-${String(Number(m[1])).padStart(2, '0')}`; // 010.2026 oder 10.2026
  m = s.match(/^0?1\.(\d{1,2})\.(\d{4})$/); if (m) return `${m[2]}-${m[1].padStart(2, '0')}`; // Monatserster aus Excel-Datum (01.10.2026)
  return null;
}

// ---------------------------------------------------------------- Ein Import-Lauf (Datei oder OData)
// saetze: [{feld: rohwert, _zeile}] · liefert Zusammenfassung; bei probe wird nichts gespeichert
async function verarbeiten(pool, quelle, saetze, { datei = null, weg = 'datei', probe = false, vollstaendig = false } = {}) {
  if (!QUELLEN.includes(quelle)) throw new Error('Unbekannte Quelle: ' + quelle + '. Möglich: ' + QUELLEN.join(', '));
  const mapping = ladeMapping(quelle), E = mapping.einstellungen || {};
  const db = await pool.connect(), fehler = [], hinweise = [];
  let lauf = null, uebernommen = 0;
  try {
    if (!probe) lauf = (await pool.query('INSERT INTO import_lauf (quelle, weg, datei, gelesen) VALUES ($1, $2, $3, $4) RETURNING id', [quelle, weg, datei, saetze.length])).rows[0].id;
    await db.query('BEGIN');
    const kstNamen = new Map((await db.query('SELECT name, sap_nr FROM kostenstelle')).rows.flatMap((r) => [[r.name.toLowerCase(), r.name], ...(r.sap_nr ? [[r.sap_nr.toLowerCase(), r.name]] : [])]));
    const zuordnungKst = Object.fromEntries(Object.entries(E.kostenstellen_zuordnung || {}).map(([k, v]) => [k.toLowerCase(), v]));
    const kstFinden = (roh) => { if (!roh) return null; const k = String(roh).trim().toLowerCase(); return kstNamen.get(zuordnungKst[k] ? zuordnungKst[k].toLowerCase() : k) || null; };
    const gesehen = [];
    for (const s of saetze) {
      const f = (grund) => fehler.push({ zeile: s._zeile ?? null, grund, inhalt: s._roh || JSON.stringify(s).slice(0, 300) });
      const h = (grund) => hinweise.push({ zeile: s._zeile ?? null, grund: 'Hinweis: ' + grund, inhalt: s._roh || JSON.stringify(s).slice(0, 300) }); // gespeichert, aber bitte ansehen
      await db.query('SAVEPOINT z');
      try {
        const ergebnis = await SPEICHERN[quelle](db, s, { E, kstFinden, f, h, lauf });
        if (ergebnis === false) { await db.query('ROLLBACK TO SAVEPOINT z'); continue; }
        if (ergebnis && ergebnis.schluessel) gesehen.push(ergebnis.schluessel);
        uebernommen++; await db.query('RELEASE SAVEPOINT z');
      } catch (e) { await db.query('ROLLBACK TO SAVEPOINT z'); f('Datenbank: ' + e.message); }
    }
    let bezahlt = 0;
    if (quelle === 'sap-offene-posten' && vollstaendig) { // Datei = vollständige Liste: was fehlt, ist in SAP nicht mehr offen
      if (fehler.length) {
        hinweise.push({ zeile: null, grund: `Hinweis: Abgleich „nicht mehr offen → bezahlt“ NICHT ausgeführt, weil ${fehler.length} Zeile(n) fehlerhaft sind. Datei korrigieren und erneut einlesen.`, inhalt: '' });
      } else if (!gesehen.length) { // gültige, leere Liste (Kopfzeile erkannt, keine Posten): nichts ist mehr offen
        bezahlt = (await db.query(`UPDATE rechnung SET status = 'bezahlt' WHERE sap_beleg IS NOT NULL AND status <> 'bezahlt'`)).rowCount;
        if (bezahlt) hinweise.push({ zeile: null, grund: `Hinweis: Die vollständige Liste war leer. Alle ${bezahlt} SAP-Belege gelten jetzt als bezahlt.`, inhalt: '' });
      } else { // nur die Buchungskreise und Geschäftsjahre, die in der Datei vorkommen
        const umfang = [...new Set(gesehen.map((k) => k.split('|').slice(0, 2).join('|')))];
        bezahlt = (await db.query(`UPDATE rechnung SET status = 'bezahlt' WHERE sap_beleg IS NOT NULL AND status <> 'bezahlt' AND (sap_buchungskreis || '|' || sap_geschaeftsjahr) = ANY($2) AND NOT ((sap_buchungskreis || '|' || sap_geschaeftsjahr || '|' || sap_beleg) = ANY($1))`, [gesehen, umfang])).rowCount;
      }
    }
    if (probe) await db.query('ROLLBACK');
    else {
      for (const x of [...fehler, ...hinweise]) await db.query('INSERT INTO import_fehler (lauf_id, zeile, grund, inhalt) VALUES ($1, $2, $3, $4)', [lauf, x.zeile, x.grund, x.inhalt]);
      await db.query('UPDATE import_lauf SET ende = now(), uebernommen = $2, fehlerhaft = $3, status = $4, hinweis = $5 WHERE id = $1', [lauf, uebernommen, fehler.length, fehler.length ? 'mit Fehlern' : 'ok', [bezahlt ? `${bezahlt} Belege nicht mehr offen → bezahlt` : '', hinweise.length ? `${hinweise.length} Hinweise` : ''].filter(Boolean).join(' · ') || null]);
      await db.query("INSERT INTO protokoll (art, text) VALUES ('Import', $1)", [`${quelle}${datei ? ' aus ' + path.basename(datei) : ' über OData'}: ${uebernommen} übernommen, ${fehler.length} fehlerhaft${hinweise.length ? `, ${hinweise.length} Hinweise` : ''}`]);
      await db.query('COMMIT');
    }
    return { lauf, quelle, gelesen: saetze.length, uebernommen, fehlerhaft: fehler.length, fehler, hinweise, bezahlt, probe };
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    if (lauf) await pool.query("UPDATE import_lauf SET ende = now(), status = 'abgebrochen', hinweis = $2 WHERE id = $1", [lauf, e.message.slice(0, 500)]);
    throw e;
  } finally { db.release(); }
}

// ---------------------------------------------------------------- Speichern je Quelle
const pflichtText = (s, feld, f, name) => { const v = (s[feld] ?? '').toString().trim(); if (!v) { f(`${name} fehlt`); return null; } return v; };
const SPEICHERN = {
  async 'sap-kreditoren'(db, s, { f }) {
    const nr = pflichtText(s, 'kreditor', f, 'Kreditor-Nummer'); const name = pflichtText(s, 'name', f, 'Name'); if (!nr || !name) return false;
    const vorhanden = await db.query('SELECT id FROM lieferant WHERE sap_kreditor = $1', [nr]);
    if (vorhanden.rows.length) await db.query('UPDATE lieferant SET name = $2 WHERE id = $1', [vorhanden.rows[0].id, name]);
    else await db.query('INSERT INTO lieferant (name, sap_kreditor) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET sap_kreditor = EXCLUDED.sap_kreditor', [name, nr]);
  },
  async 'sap-sachkonten'(db, s, { E, kstFinden, f }) {
    const nr = pflichtText(s, 'konto', f, 'Sachkonto'); const name = pflichtText(s, 'name', f, 'Bezeichnung'); if (!nr || !name) return false;
    let steuer = (s.steuer || '').trim();
    const tab = E.steuer_zuordnung || {};
    if (steuer in tab) steuer = tab[steuer]; else if (!['V19', 'V7', 'V0'].includes(steuer)) { f(`Steuerkennzeichen „${steuer}“ unbekannt – in mapping/sap-sachkonten.json unter steuer_zuordnung ergänzen`); return false; }
    const kst = s.kostenstelle ? kstFinden(s.kostenstelle) : null;
    if (s.kostenstelle && !kst) { f(`Kostenstelle „${s.kostenstelle}“ unbekannt`); return false; }
    await db.query('INSERT INTO sachkonto (nr, name, kostenstelle, steuer) VALUES ($1, $2, $3, $4) ON CONFLICT (nr) DO UPDATE SET name = EXCLUDED.name, kostenstelle = EXCLUDED.kostenstelle, steuer = EXCLUDED.steuer', [nr, name, kst, steuer]);
  },
  async 'sap-kostenstellen'(db, s, { E, f, lauf }) {
    const sapNr = pflichtText(s, 'kostenstelle', f, 'Kostenstelle'); if (!sapNr) return false;
    const zu = E.kostenstellen_zuordnung || {};
    const name = zu[sapNr] || (s.bezeichnung || '').trim();
    const k = (await db.query('SELECT name FROM kostenstelle WHERE lower(name) = lower($1) OR sap_nr = $2', [name, sapNr])).rows[0];
    if (!k) { f(`Kostenstelle „${sapNr} ${name}“ gibt es im Dashboard nicht – in mapping/sap-kostenstellen.json unter kostenstellen_zuordnung zuordnen`); return false; }
    await db.query('UPDATE kostenstelle SET sap_nr = $2 WHERE name = $1', [k.name, sapNr]);
    if (s.periode !== undefined && s.periode !== '') {
      const p = periode(s.periode); if (!p) { f(`Periode „${s.periode}“ unlesbar (erwartet z. B. 10.2026 oder 2026-10)`); return false; }
      const plan = zahl(s.plan), ist = zahl(s.ist);
      if (Number.isNaN(plan) || Number.isNaN(ist)) { f('Plan oder Ist ist keine Zahl'); return false; }
      await db.query('INSERT INTO kostenstelle_wert (kostenstelle, periode, plan, ist, quelle_lauf) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (kostenstelle, periode) DO UPDATE SET plan = EXCLUDED.plan, ist = EXCLUDED.ist, quelle_lauf = EXCLUDED.quelle_lauf', [k.name, p, plan, ist, lauf]);
    }
  },
  async 'sap-offene-posten'(db, s, { E, kstFinden, f, lauf }) {
    const kred = pflichtText(s, 'kreditor', f, 'Kreditor'); const beleg = pflichtText(s, 'beleg', f, 'Belegnummer'); if (!kred || !beleg) return false;
    const faellig = datum(s.faellig); if (!faellig || faellig === 'X') { f(`Fälligkeit „${s.faellig || ''}“ unlesbar`); return false; }
    let betrag = zahl(s.betrag); if (betrag === null || Number.isNaN(betrag)) { f(`Betrag „${s.betrag || ''}“ unlesbar`); return false; }
    if (E.betrag_vorzeichen === 'absolut') betrag = Math.abs(betrag); else if (E.betrag_vorzeichen === 'umdrehen') betrag = -betrag;
    if (betrag < 0) { f('Betrag negativ (Gutschrift?) – einstellbar über betrag_vorzeichen'); return false; }
    const belegdatum = datum(s.belegdatum); if (belegdatum === 'X') { f(`Belegdatum „${s.belegdatum}“ unlesbar`); return false; }
    const skBis = datum(s.skonto_bis); const skPct = zahl(s.skonto_prozent);
    const kst = s.kostenstelle ? kstFinden(s.kostenstelle) : null;
    if (s.kostenstelle && !kst) { f(`Kostenstelle „${s.kostenstelle}“ unbekannt`); return false; }
    let lief = (await db.query('SELECT id FROM lieferant WHERE sap_kreditor = $1', [kred])).rows[0];
    if (!lief) {
      if (!s.name) { f(`Kreditor ${kred} unbekannt – zuerst die Kreditorenliste einlesen oder Spalte „Name“ mitliefern`); return false; }
      lief = (await db.query('INSERT INTO lieferant (name, sap_kreditor) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET sap_kreditor = EXCLUDED.sap_kreditor RETURNING id', [s.name.trim(), kred])).rows[0];
    }
    const bukrs = (s.buchungskreis || '').trim(), gjahr = Number(zahl(s.geschaeftsjahr) || (belegdatum ? belegdatum.slice(0, 4) : 0));
    await db.query(`INSERT INTO rechnung (nr_intern, rechnungsnr, lieferant_id, datum, faellig, betrag_brutto, skonto_prozent, skonto_bis, status, quelle, sap_beleg, sap_buchungskreis, sap_geschaeftsjahr, kostenstelle, quelle_lauf)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'sap', $10, $11, $12, $13, $14)
      ON CONFLICT (sap_buchungskreis, sap_geschaeftsjahr, sap_beleg) WHERE sap_beleg IS NOT NULL DO UPDATE SET rechnungsnr = EXCLUDED.rechnungsnr, lieferant_id = EXCLUDED.lieferant_id, datum = EXCLUDED.datum,
        faellig = EXCLUDED.faellig, betrag_brutto = EXCLUDED.betrag_brutto, skonto_prozent = EXCLUDED.skonto_prozent, skonto_bis = EXCLUDED.skonto_bis, kostenstelle = EXCLUDED.kostenstelle, quelle_lauf = EXCLUDED.quelle_lauf,
        status = CASE WHEN rechnung.status = 'bezahlt' THEN $9 ELSE rechnung.status END`,
      [`SAP-${bukrs ? bukrs + '-' : ''}${gjahr ? gjahr + '-' : ''}${beleg}`, (s.rechnungsnr || '').trim() || null, lief.id, belegdatum, faellig, betrag, Number.isNaN(skPct) || skPct === null ? 0 : skPct, skBis && skBis !== 'X' ? skBis : null,
       E.standard_status || 'in Freigabe', beleg, bukrs, gjahr, kst, lauf]);
    return { schluessel: `${bukrs}|${gjahr}|${beleg}` };
  },
  async kasse(db, s, { f, lauf }) {
    const d = datum(s.datum); if (!d || d === 'X') { f(`Datum „${s.datum || ''}“ unlesbar`); return false; }
    const bes = zahl(s.besucher), bar = zahl(s.umsatz_bar), karte = zahl(s.umsatz_karte), diff = zahl(s.differenz); let ges = zahl(s.umsatz);
    if ([bes, bar, karte, ges, diff].some((x) => Number.isNaN(x))) { f('Eine Zahl ist unlesbar'); return false; }
    if (ges === null && (bar !== null || karte !== null)) ges = (bar || 0) + (karte || 0);
    await db.query('INSERT INTO kasse_tag (datum, bereich, besucher, umsatz_bar, umsatz_karte, umsatz, quelle_lauf, bar_differenz) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (datum, bereich) DO UPDATE SET bar_differenz = EXCLUDED.bar_differenz, besucher = EXCLUDED.besucher, umsatz_bar = EXCLUDED.umsatz_bar, umsatz_karte = EXCLUDED.umsatz_karte, umsatz = EXCLUDED.umsatz, quelle_lauf = EXCLUDED.quelle_lauf',
      [d, (s.bereich || '').trim() || 'gesamt', bes === null ? null : Math.round(bes), bar, karte, ges, lauf, diff]);
  },
  async workcycle(db, s, { E, f, h, lauf }) {
    const schluessel = (s.beleg || s.rechnungsnr || '').trim(); if (!schluessel) { f('Belegnummer oder Rechnungsnummer fehlt'); return false; }
    const st = pflichtText(s, 'status', f, 'Status'); if (!st) return false;
    const tab = E.status_zuordnung || {};
    const neu = tab[st] ?? tab[st.toLowerCase()];
    if (neu === undefined) { f(`Status „${st}“ unbekannt – in mapping/workcycle.json unter status_zuordnung ergänzen`); return false; }
    const zeit = s.zeit ? datum(String(s.zeit).split(' ')[0]) : null;
    await db.query('INSERT INTO freigabe_extern (schluessel, status, status_neu, freigeber, zeit, quelle_lauf) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (schluessel) DO UPDATE SET status = EXCLUDED.status, status_neu = EXCLUDED.status_neu, freigeber = EXCLUDED.freigeber, zeit = EXCLUDED.zeit, quelle_lauf = EXCLUDED.quelle_lauf',
      [schluessel, st, neu, (s.freigeber || '').trim() || null, zeit && zeit !== 'X' ? zeit : null, lauf]);
    if (neu) {
      // genau eine Rechnung zuordnen: SAP-Beleg (mit Buchungskreis/Geschäftsjahr, wenn geliefert), Rechnungs- oder interne Nummer
      const bukrs = (s.buchungskreis || '').trim() || null, gjahr = (s.geschaeftsjahr || '').trim() || null;
      const treffer = (await db.query(`SELECT id, nr_intern FROM rechnung WHERE ((sap_beleg = $1 AND ($2::text IS NULL OR sap_buchungskreis::text = $2) AND ($3::text IS NULL OR sap_geschaeftsjahr::text = $3))
          OR rechnungsnr = $1 OR nr_intern = $1) AND status NOT IN ('bezahlt', 'an Stadtwerke übergeben')`, [schluessel, bukrs, gjahr])).rows;
      if (treffer.length > 1) { f(`„${schluessel}“ passt zu ${treffer.length} Rechnungen (z. B. gleiche Belegnummer in mehreren Jahren). Nichts geändert – bitte Buchungskreis und Geschäftsjahr mitliefern`); return false; }
      if (!treffer.length) { if (E.unbekannte_melden !== false) h(`Keine passende offene Rechnung für „${schluessel}“ gefunden – Status gemerkt, wird beim nächsten Einlesen der offenen Posten nicht automatisch nachgetragen`); return; }
      if (neu === 'freigegeben' && !String(s.freigeber || '').trim()) { f('Freigabe ohne „Freigegeben von“ nicht übernommen – ohne Freigeber lässt sich das Vier-Augen-Prinzip nicht prüfen'); return false; }
      if (neu === 'freigegeben') { // Vier-Augen-Prinzip auch für Freigaben aus WorkCycle (Zuordnung über Benutzername oder Name)
        const selbst = (await db.query(`SELECT b.name FROM kontierung_historie k JOIN benutzer b ON b.id = k.benutzer_id
            WHERE k.rechnung_id = $1 AND (lower(b.login::text) = lower($2) OR lower(b.name) = lower($2)) LIMIT 1`, [treffer[0].id, String(s.freigeber).trim()])).rows[0];
        if (selbst) { f(`Freigabe von „${s.freigeber}“ nicht übernommen: ${selbst.name} hat diese Rechnung selbst kontiert (Vier-Augen-Prinzip)`); return false; }
      }
      await db.query('UPDATE rechnung SET status = $2 WHERE id = $1', [treffer[0].id, neu]);
    }
  },
};

// ---------------------------------------------------------------- Bereiche (0.6): Kontostand, Termine, Projekte, Zuschuss, Forderungen, Preise, Chemie
const pflichtZahl = (s, feld, f, name, { min = -Infinity } = {}) => { const v = zahl(s[feld]); if (v === null || Number.isNaN(v)) { f(`${name} fehlt oder ist unlesbar („${s[feld] ?? ''}“)`); return null; } if (v < min) { f(`${name} darf nicht kleiner als ${min} sein`); return null; } return v; };
const kannZahl = (s, feld, f, name) => { const v = zahl(s[feld]); if (Number.isNaN(v)) { f(`${name} unlesbar („${s[feld]}“)`); return undefined; } return v; };
const pflichtDatum = (s, feld, f, name) => { const d = datum(s[feld]); if (!d || d === 'X') { f(`${name} „${s[feld] ?? ''}“ fehlt oder ist unlesbar`); return null; } return d; };
const kannDatum = (s, feld, f, name) => { if (!s[feld]) return null; const d = datum(s[feld]); if (d === 'X') { f(`${name} „${s[feld]}“ unlesbar`); return undefined; } return d; };
const jaNein = (v) => /^(ja|j|x|1|true|wahr|erledigt|bezahlt|eingegangen)$/i.test(String(v || '').trim());
Object.assign(SPEICHERN, {
  async 'sap-einzelposten'(db, s, { f, kstFinden, lauf }) { // tagesgenauer Vorjahresvergleich je Kostenstelle
    const kst = kstFinden(s.kostenstelle); const beleg = pflichtText(s, 'beleg', f, 'Belegnummer'); const tag = pflichtDatum(s, 'buchungsdatum', f, 'Buchungsdatum'); const b = pflichtZahl(s, 'betrag', f, 'Betrag');
    if (!beleg || !tag || b === null) return false;
    if (!kst) { f(`Kostenstelle „${s.kostenstelle || ''}“ unbekannt – zuerst sap-kostenstellen einlesen oder in mapping/sap-einzelposten.json zuordnen`); return false; }
    await db.query(`INSERT INTO kostenstelle_buchung (kostenstelle, beleg, position, buchungsdatum, betrag, text, quelle_lauf) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (kostenstelle, beleg, position) DO UPDATE SET buchungsdatum = EXCLUDED.buchungsdatum, betrag = EXCLUDED.betrag, text = EXCLUDED.text, quelle_lauf = EXCLUDED.quelle_lauf`,
      [kst, beleg, String(s.position || '').trim().slice(0, 20), tag, b, String(s.text || '').trim().slice(0, 200) || null, lauf]);
  },
  async verbrauch(db, s, { f, lauf }) { // Gas, Strom (kWh), Wasser (m³) je Monat
    const per = periode(s.periode); if (!per || per === 'X') { f(`Periode „${s.periode || ''}“ unlesbar (z. B. 10.2026 oder 2026-10)`); return false; }
    const roh = String(s.medium || '').trim().toLowerCase(), medium = /gas/.test(roh) ? 'gas' : /strom/.test(roh) ? 'strom' : /wasser/.test(roh) ? 'wasser' : null;
    if (!medium) { f(`Medium „${s.medium || ''}“ unbekannt (erlaubt: Gas, Strom, Wasser)`); return false; }
    const menge = pflichtZahl(s, 'menge', f, 'Menge', { min: 0 }); const kosten = kannZahl(s, 'kosten', f, 'Kosten'); if (menge === null || kosten === undefined) return false;
    // Einheiten: Gas/Strom kWh oder MWh (→ kWh), Wasser m³ oder Liter (→ m³); gespeichert wird immer kWh bzw. m³ (Codex v27 Nr. 8)
    const roh2 = String(s.einheit || '').trim().toLowerCase().replace(/\s/g, '').replace('cbm', 'm³').replace('m3', 'm³');
    const FAKTOR = medium === 'wasser' ? { '': 1, 'm³': 1, l: 0.001, liter: 0.001 } : { '': 1, kwh: 1, mwh: 1000 };
    if (!(roh2 in FAKTOR)) { f(`Einheit „${s.einheit}“ für ${medium === 'wasser' ? 'Wasser' : medium === 'gas' ? 'Gas' : 'Strom'} nicht erlaubt (erlaubt: ${medium === 'wasser' ? 'm³ oder Liter' : 'kWh oder MWh'})`); return false; }
    await db.query('INSERT INTO verbrauch (periode, medium, menge, einheit, kosten, quelle_lauf) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (periode, medium) DO UPDATE SET menge = EXCLUDED.menge, einheit = EXCLUDED.einheit, kosten = EXCLUDED.kosten, quelle_lauf = EXCLUDED.quelle_lauf',
      [per, medium, menge * FAKTOR[roh2], medium === 'wasser' ? 'm³' : 'kWh', kosten ?? null, lauf]);
  },
  async kartengutschriften(db, s, { f }) {
    const tag = pflichtDatum(s, 'kassentag', f, 'Kassentag'); const b = pflichtZahl(s, 'betrag', f, 'Betrag'); const ein = kannDatum(s, 'eingang', f, 'Eingang');
    if (!tag || b === null || ein === undefined) return false;
    await db.query('INSERT INTO kartengutschrift (kassentag, betrag, eingang) VALUES ($1, $2, $3) ON CONFLICT (kassentag) DO UPDATE SET betrag = EXCLUDED.betrag, eingang = EXCLUDED.eingang', [tag, b, ein]);
  },
  async vorauszahlungen(db, s, { f }) {
    const art = pflichtText(s, 'art', f, 'Art'); const b = pflichtZahl(s, 'betrag', f, 'Betrag', { min: 0 }); const st = kannDatum(s, 'stand', f, 'Stand');
    if (!art || b === null || st === undefined) return false;
    await db.query('INSERT INTO vorauszahlung (art, betrag, stand) VALUES ($1, $2, coalesce($3::date, current_date)) ON CONFLICT (art) DO UPDATE SET betrag = EXCLUDED.betrag, stand = EXCLUDED.stand', [art, b, st]);
  },
  async budget(db, s, { f, kstFinden }) {
    const jahr = pflichtZahl(s, 'jahr', f, 'Jahr', { min: 2000 }); const b = pflichtZahl(s, 'budget', f, 'Budget', { min: 0 }); const kst = kstFinden(s.kostenstelle);
    if (jahr === null || b === null) return false; if (!kst) { f(`Kostenstelle „${s.kostenstelle || ''}“ unbekannt`); return false; }
    await db.query('INSERT INTO kostenstelle_budget (jahr, kostenstelle, budget) VALUES ($1, $2, $3) ON CONFLICT (jahr, kostenstelle) DO UPDATE SET budget = EXCLUDED.budget', [Math.round(jahr), kst, b]);
  },
  async erloese(db, s, { f }) {
    const per = periode(s.periode); const sp = pflichtText(s, 'sparte', f, 'Sparte'); const b = pflichtZahl(s, 'betrag', f, 'Betrag');
    if (!per || per === 'X') { f(`Periode „${s.periode || ''}“ unlesbar (z. B. 10.2026 oder 2026-10)`); return false; } if (!sp || b === null) return false;
    await db.query('INSERT INTO erloes (periode, sparte, betrag) VALUES ($1, $2, $3) ON CONFLICT (periode, sparte) DO UPDATE SET betrag = EXCLUDED.betrag', [per, sp, b]);
  },
  async konten(db, s, { f }) {
    const name = pflichtText(s, 'konto', f, 'Konto'); const saldo = pflichtZahl(s, 'saldo', f, 'Saldo'); const stand = kannDatum(s, 'stand', f, 'Stand');
    if (!name || saldo === null || stand === undefined) return false;
    await db.query('INSERT INTO konto (name, saldo, stand) VALUES ($1, $2, coalesce($3::date, current_date)) ON CONFLICT (name) DO UPDATE SET saldo = EXCLUDED.saldo, stand = EXCLUDED.stand', [name, saldo, stand]);
  },
  async zahlungsplan(db, s, { f }) {
    const tag = pflichtDatum(s, 'tag', f, 'Datum'); const text = pflichtText(s, 'text', f, 'Text'); const betrag = pflichtZahl(s, 'betrag', f, 'Betrag');
    if (!tag || !text || betrag === null) return false;
    if (betrag === 0) { f('Betrag 0 ergibt keine Zahlung'); return false; }
    await db.query('INSERT INTO zahlungsplan (tag, text, betrag) VALUES ($1, $2, $3) ON CONFLICT (tag, text) DO UPDATE SET betrag = EXCLUDED.betrag', [tag, text, betrag]);
  },
  async termine(db, s, { f }) {
    const d = pflichtDatum(s, 'datum', f, 'Datum'); const text = pflichtText(s, 'text', f, 'Termin'); if (!d || !text) return false;
    const art = String(s.art || 'betrieb').trim().toLowerCase();
    if (!['finanz', 'projekt', 'betrieb'].includes(art)) { f(`Art „${s.art}“ unbekannt (finanz, projekt oder betrieb)`); return false; }
    await db.query('INSERT INTO termin (datum, text, art, erledigt) VALUES ($1, $2, $3, $4) ON CONFLICT (datum, text) DO UPDATE SET art = EXCLUDED.art, erledigt = EXCLUDED.erledigt', [d, text, art, jaNein(s.erledigt)]);
  },
  async projekte(db, s, { f, kstFinden }) {
    const kurz = pflichtText(s, 'kurz', f, 'Kurzname'); const name = pflichtText(s, 'name', f, 'Projektname'); const budget = pflichtZahl(s, 'budget', f, 'Budget', { min: 0 });
    const termin = kannDatum(s, 'termin', f, 'Termin'); const fort = kannZahl(s, 'fortschritt', f, 'Fortschritt');
    if (!kurz || !name || budget === null || termin === undefined || fort === undefined) return false;
    const fp = fort === null ? 0 : fort > 1 ? fort / 100 : fort; if (fp < 0 || fp > 1) { f('Fortschritt muss zwischen 0 und 100 % liegen'); return false; }
    const kst = s.kostenstelle ? kstFinden(s.kostenstelle) : null; if (s.kostenstelle && !kst) { f(`Kostenstelle „${s.kostenstelle}“ unbekannt`); return false; }
    await db.query(`INSERT INTO projekt (kurz, name, budget, status, fortschritt, termin, hinweis, kostenstelle) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (kurz) DO UPDATE SET name = EXCLUDED.name, budget = EXCLUDED.budget, status = EXCLUDED.status, fortschritt = EXCLUDED.fortschritt, termin = EXCLUDED.termin, hinweis = EXCLUDED.hinweis, kostenstelle = EXCLUDED.kostenstelle`,
      [kurz, name, budget, (s.status || 'Planung').trim(), fp, termin, (s.hinweis || '').trim() || null, kst]);
  },
  async 'projekt-positionen'(db, s, { f }) {
    const kurz = pflichtText(s, 'kurz', f, 'Projekt (Kurzname)'); const d = pflichtDatum(s, 'datum', f, 'Datum'); const text = pflichtText(s, 'text', f, 'Text'); const betrag = pflichtZahl(s, 'betrag', f, 'Betrag');
    if (!kurz || !d || !text || betrag === null) return false;
    const art = String(s.art || '').trim(); const ARTEN = ['Angebot', 'Auftrag', 'Nachtrag', 'Abschlag', 'Schlussrechnung'];
    const a = ARTEN.find((x) => x.toLowerCase() === art.toLowerCase()); if (!a) { f(`Art „${art}“ unbekannt (${ARTEN.join(', ')})`); return false; }
    const pj = (await db.query('SELECT id FROM projekt WHERE lower(kurz) = lower($1)', [kurz])).rows[0]; if (!pj) { f(`Projekt „${kurz}“ unbekannt – zuerst die Projekte einlesen`); return false; }
    await db.query('INSERT INTO projekt_position (projekt_id, datum, art, text, betrag, abgerechnet) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (projekt_id, datum, art, text) DO UPDATE SET betrag = EXCLUDED.betrag, abgerechnet = EXCLUDED.abgerechnet',
      [pj.id, d, a, text, betrag, jaNein(s.abgerechnet) || ['Abschlag', 'Schlussrechnung'].includes(a) && betrag < 0]);
  },
  async zuschuss(db, s, { f }) {
    const jahr = pflichtZahl(s, 'jahr', f, 'Jahr', { min: 2000 }); const bew = pflichtZahl(s, 'bewilligt', f, 'Bewilligt', { min: 0 }); const vorher = kannZahl(s, 'abgerufen_vorher', f, 'Bereits abgerufen'); const frist = kannDatum(s, 'nachweis_frist', f, 'Frist Verwendungsnachweis');
    if (jahr === null || bew === null || vorher === undefined || frist === undefined) return false;
    await db.query('INSERT INTO zuschuss_jahr (jahr, bewilligt, abgerufen_vorher, nachweis_frist) VALUES ($1, $2, $3, $4) ON CONFLICT (jahr) DO UPDATE SET bewilligt = EXCLUDED.bewilligt, abgerufen_vorher = EXCLUDED.abgerufen_vorher, nachweis_frist = EXCLUDED.nachweis_frist', [Math.round(jahr), bew, vorher || 0, frist]);
  },
  async 'zuschuss-raten'(db, s, { f }) {
    const jahr = pflichtZahl(s, 'jahr', f, 'Jahr', { min: 2000 }); const tag = pflichtDatum(s, 'tag', f, 'Datum'); const betrag = pflichtZahl(s, 'betrag', f, 'Betrag', { min: 0.01 });
    if (jahr === null || !tag || betrag === null) return false;
    const st = String(s.status || 'geplant').trim().toLowerCase(); if (!['geplant', 'abgerufen', 'eingegangen'].includes(st)) { f(`Status „${s.status}“ unbekannt (geplant, abgerufen, eingegangen)`); return false; }
    if (!(await db.query('SELECT 1 FROM zuschuss_jahr WHERE jahr = $1', [Math.round(jahr)])).rowCount) { f(`Zuschuss-Jahr ${jahr} unbekannt – zuerst „zuschuss“ einlesen`); return false; }
    await db.query('INSERT INTO zuschuss_rate (jahr, tag, betrag, status) VALUES ($1, $2, $3, $4) ON CONFLICT (jahr, tag) DO UPDATE SET betrag = EXCLUDED.betrag, status = EXCLUDED.status', [Math.round(jahr), tag, betrag, st]);
  },
  async 'zuschuss-nachweis'(db, s, { f }) {
    const jahr = pflichtZahl(s, 'jahr', f, 'Jahr', { min: 2000 }); const text = pflichtText(s, 'text', f, 'Unterlage'); if (jahr === null || !text) return false;
    if (!(await db.query('SELECT 1 FROM zuschuss_jahr WHERE jahr = $1', [Math.round(jahr)])).rowCount) { f(`Zuschuss-Jahr ${jahr} unbekannt – zuerst „zuschuss“ einlesen`); return false; }
    await db.query('INSERT INTO zuschuss_nachweis (jahr, text, erledigt) VALUES ($1, $2, $3) ON CONFLICT (jahr, text) DO UPDATE SET erledigt = EXCLUDED.erledigt', [Math.round(jahr), text, jaNein(s.erledigt)]);
  },
  async forderungen(db, s, { f }) {
    const name = pflichtText(s, 'schuldner', f, 'Schuldner'); const betrag = pflichtZahl(s, 'betrag', f, 'Betrag', { min: 0.01 }); const seit = pflichtDatum(s, 'seit', f, 'Fällig seit');
    if (!name || betrag === null || !seit) return false;
    await db.query(`INSERT INTO forderung (schuldner, beleg, betrag, seit, erledigt) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (schuldner, seit, betrag) DO UPDATE SET beleg = EXCLUDED.beleg, erledigt = EXCLUDED.erledigt`,
      [name, (s.beleg || '').trim() || null, betrag, seit, jaNein(s.erledigt)]);
  },
  async preise(db, s, { f, kstFinden }) {
    const lf = pflichtText(s, 'lieferant', f, 'Lieferant'); const art = pflichtText(s, 'artikel', f, 'Artikel'); const neu = pflichtZahl(s, 'preis', f, 'Preis', { min: 0 }); const d = kannDatum(s, 'datum', f, 'Datum');
    if (!lf || !art || neu === null || d === undefined) return false;
    const kst = s.kostenstelle ? kstFinden(s.kostenstelle) : null; if (s.kostenstelle && !kst) { f(`Kostenstelle „${s.kostenstelle}“ unbekannt`); return false; }
    // neuer Preis: der bisherige wird zum Vergleichspreis
    await db.query(`INSERT INTO lieferantenpreis (lieferant, artikel, einheit, preis_neu, datum, cent, kostenstelle) VALUES ($1, $2, $3, $4, coalesce($5::date, current_date), $6, $7)
      ON CONFLICT (lieferant, artikel) DO UPDATE SET preis_alt = CASE WHEN lieferantenpreis.preis_neu <> EXCLUDED.preis_neu THEN lieferantenpreis.preis_neu ELSE lieferantenpreis.preis_alt END,
        preis_neu = EXCLUDED.preis_neu, datum = EXCLUDED.datum, einheit = EXCLUDED.einheit, cent = EXCLUDED.cent, kostenstelle = coalesce(EXCLUDED.kostenstelle, lieferantenpreis.kostenstelle)`,
      [lf, art, (s.einheit || 'Stück').trim(), neu, d, jaNein(s.cent), kst]);
  },
  async preisverlauf(db, s, { f, kstFinden }) { // 0.10: frühere Preise mit Datum (ändert den aktuellen Preis nicht)
    const lf = pflichtText(s, 'lieferant', f, 'Lieferant'); const art = pflichtText(s, 'artikel', f, 'Artikel'); const p = pflichtZahl(s, 'preis', f, 'Preis', { min: 0 }); const d = pflichtDatum(s, 'datum', f, 'Datum');
    if (!lf || !art || p === null || !d) return false;
    const kst = s.kostenstelle ? kstFinden(s.kostenstelle) : null; if (s.kostenstelle && !kst) { f(`Kostenstelle „${s.kostenstelle}“ unbekannt`); return false; }
    await db.query(`INSERT INTO lieferantenpreis_verlauf (lieferant, artikel, einheit, preis, datum, cent, kostenstelle) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (lieferant, artikel, datum) DO UPDATE SET preis = EXCLUDED.preis, einheit = EXCLUDED.einheit, cent = EXCLUDED.cent, kostenstelle = coalesce(EXCLUDED.kostenstelle, lieferantenpreis_verlauf.kostenstelle)`,
      [lf, art, (s.einheit || 'Stück').trim(), p, d, jaNein(s.cent), kst]);
  },
  async chemie(db, s, { f }) {
    const name = pflichtText(s, 'artikel', f, 'Artikel'); const best = pflichtZahl(s, 'bestand', f, 'Bestand', { min: 0 }); const wo = kannZahl(s, 'verbrauch_woche', f, 'Verbrauch je Woche');
    const vj = kannZahl(s, 'vj_je_1000', f, 'Vorjahr je 1.000 Gäste'); const lz = kannZahl(s, 'lieferzeit', f, 'Lieferzeit'); const pr = kannZahl(s, 'preis', f, 'Preis'); const inh = kannZahl(s, 'inhalt', f, 'Inhalt');
    if (!name || best === null || [wo, vj, lz, pr, inh].includes(undefined)) return false;
    const kat = /^rein/i.test(s.kategorie || '') ? 'Reinigung' : /^chem/i.test(s.kategorie || '') ? 'Chemie' : null; if (!kat) { f(`Kategorie „${s.kategorie || ''}“ unbekannt (Chemie oder Reinigung)`); return false; }
    await db.query(`INSERT INTO chemie_artikel (name, kat, einheit, inhalt, bestand, verbrauch_woche, vj_je_1000, lieferzeit, preis, hinweis) VALUES ($1, $2, $3, coalesce($4::numeric, 1), $5, coalesce($6::numeric, 0), $7::numeric, coalesce($8::int, 7), $9::numeric, $10)
      ON CONFLICT (name) DO UPDATE SET kat = EXCLUDED.kat, einheit = EXCLUDED.einheit, inhalt = EXCLUDED.inhalt, bestand = EXCLUDED.bestand, verbrauch_woche = EXCLUDED.verbrauch_woche,
        vj_je_1000 = EXCLUDED.vj_je_1000, lieferzeit = EXCLUDED.lieferzeit, preis = coalesce(EXCLUDED.preis, chemie_artikel.preis), hinweis = EXCLUDED.hinweis`,
      [name, kat, (s.einheit || 'Stück').trim(), inh, best, wo, vj, lz === null ? null : Math.round(lz), pr, (s.hinweis || '').trim() || null]);
  },
});

// ---------------------------------------------------------------- CSV schreiben (für Exporte)
function csvSchreiben(zeilen, spalten, { trenner = ';', dezimal = ',' } = {}) {
  const wert = (v, typ) => {
    if (v === null || v === undefined) return '';
    if (typ === 'zahl') { const s = Number(v).toFixed(2); return dezimal === ',' ? s.replace('.', ',') : s; }
    if (typ === 'datum') { const d = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10); const [y, m, t] = d.split('-'); return `${t}.${m}.${y}`; }
    const s = String(v); return /[";\n\t,]/.test(s) || s.includes(trenner) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [spalten.map((s) => s.titel).join(trenner), ...zeilen.map((z) => spalten.map((s) => wert(z[s.feld], s.typ)).join(trenner))].join('\r\n') + '\r\n';
}
function kodieren(text, kodierung) {
  if (kodierung === 'windows-1252') { // Zeichen außerhalb von Windows-1252 werden zu „?“
    const tab = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94 };
    return Buffer.from([...text].map((c) => tab[c] ?? (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63)));
  }
  return Buffer.from('﻿' + text, 'utf8');
}

// Ordner anlegen und prüfen, ob der Server dort schreiben darf (Container-Benutzer node, UID 1000)
function ordnerBereit(ordner) {
  try { fs.mkdirSync(ordner, { recursive: true }); fs.accessSync(ordner, fs.constants.W_OK); }
  catch (e) { throw new Error(`Der Ordner „${ordner}“ ist nicht beschreibbar (${e.code || e.message}). Auf dem Server einmal ausführen: sudo chown -R 1000:1000 import-ordner export-ordner`); }
}

module.exports = { ordnerBereit, QUELLEN, ladeMapping, dateiText, tabelleLesen, zahl, datum, periode, verarbeiten, csvSchreiben, kodieren, MAPPING_ORDNER };
