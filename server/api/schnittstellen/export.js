// Zurückgeben an SAP bzw. die Stadtwerke
// Aufruf:  node schnittstellen/export.js buchungsvorschlag|zahlliste [--erneut] [--ordner <pfad>]
//   buchungsvorschlag: kontierte Rechnungen (Kontierung der Buchhaltung) – eine Zeile je Kontierzeile
//   zahlliste:         freigegebene Rechnungen für den Ausgleich durch die Stadtwerke
//   --erneut           auch bereits exportierte Rechnungen nochmals ausgeben (wird im Protokoll vermerkt)
// Spalten, Titel, Trennzeichen und Kodierung: mapping/export-<art>.json (Format mit SAP/Stadtwerken abstimmen)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { ladeMapping, csvSchreiben, kodieren, ordnerBereit } = require('./lib.js');
const pool = require('./db.js');

const ABFRAGE = {
  buchungsvorschlag: (erneut) => `
    SELECT r.id AS rechnung_id, r.nr_intern, r.rechnungsnr, r.sap_beleg, r.sap_buchungskreis AS buchungskreis, to_char(r.datum, 'YYYY-MM-DD') AS belegdatum, to_char(r.faellig, 'YYYY-MM-DD') AS faellig, r.betrag_brutto,
           l.sap_kreditor AS kreditor, l.name AS lieferant, k.zeile, k.sachkonto, k.kostenstelle, ks.sap_nr AS kostenstelle_sap, k.auftrag_nr AS auftrag,
           k.steuer, k.netto, round(k.netto * CASE k.steuer WHEN 'V19' THEN 0.19 WHEN 'V7' THEN 0.07 ELSE 0 END, 2) AS steuerbetrag, k.buchungstext
    FROM kontierung_zeile k JOIN rechnung r ON r.id = k.rechnung_id JOIN lieferant l ON l.id = r.lieferant_id LEFT JOIN kostenstelle ks ON ks.name = k.kostenstelle
    WHERE r.status NOT IN ('zu kontieren', 'abgelehnt') ${erneut ? '' : 'AND r.exportiert_buchung IS NULL'}
    ORDER BY r.id, k.zeile`,
  zahlliste: (erneut, auswahl) => `
    SELECT r.id AS rechnung_id, r.nr_intern, r.rechnungsnr, r.sap_beleg, r.sap_buchungskreis AS buchungskreis, to_char(r.datum, 'YYYY-MM-DD') AS belegdatum, to_char(r.faellig, 'YYYY-MM-DD') AS faellig, r.betrag_brutto,
           r.skonto_prozent, to_char(r.skonto_bis, 'YYYY-MM-DD') AS skonto_bis, CASE WHEN r.skonto_bis >= current_date THEN round(r.betrag_brutto * r.skonto_prozent / 100, 2) ELSE 0 END AS skonto_betrag,
           r.betrag_brutto - CASE WHEN r.skonto_bis >= current_date THEN round(r.betrag_brutto * r.skonto_prozent / 100, 2) ELSE 0 END AS zahlbetrag,
           l.sap_kreditor AS kreditor, l.name AS lieferant
    FROM rechnung r JOIN lieferant l ON l.id = r.lieferant_id
    WHERE ${erneut ? "r.status IN ('freigegeben', 'an Stadtwerke übergeben')" : "r.status = 'freigegeben' AND r.exportiert_zahlung IS NULL"}
      ${auswahl ? 'AND r.id = ANY($1)' : ''}
    ORDER BY r.faellig, r.id`,
};

async function exportieren(art, { erneut = false, ordner, ids = null, wer = '' } = {}) { // ids: nur diese Rechnungen (Zahlung aus dem Dashboard)
  if (!ABFRAGE[art]) throw new Error('Unbekannte Art: ' + art + ' (buchungsvorschlag oder zahlliste)');
  const m = ladeMapping('export-' + art);
  ordner = ordner || process.env.EXPORT_ORDNER || path.join(__dirname, '..', '..', 'export-ordner');
  ordnerBereit(ordner);
  const db = await pool.connect(); let tmp = null;
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['export-' + art]); // zwei Exporte derselben Art laufen nacheinander, nie gleichzeitig
    const zeilen = (await db.query(ABFRAGE[art](erneut, !!ids), ids ? [ids] : [])).rows;
    if (!zeilen.length) { await db.query('ROLLBACK'); return { art, anzahl: 0, summe: 0, datei: null }; }
    const summe = zeilen.reduce((s, z) => s + Number(art === 'zahlliste' ? z.zahlbetrag : z.netto), 0);
    const stempel = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const lauf = (await db.query('INSERT INTO export_lauf (art, datei, anzahl, summe, erneut) VALUES ($1, $2, $3, $4, $5) RETURNING id', [art, '', zeilen.length, summe.toFixed(2), erneut])).rows[0].id;
    const datei = path.join(ordner, `${art}_${stempel}_lauf${lauf}.csv`); // Laufnummer macht den Namen eindeutig
    await db.query('UPDATE export_lauf SET datei = $2 WHERE id = $1', [lauf, datei]);
    const rIds = [...new Set(zeilen.map((z) => z.rechnung_id))];
    if (art === 'buchungsvorschlag') await db.query('UPDATE rechnung SET exportiert_buchung = $1 WHERE id = ANY($2)', [lauf, rIds]);
    else await db.query(`UPDATE rechnung SET exportiert_zahlung = $1, status = 'an Stadtwerke übergeben' WHERE id = ANY($2)`, [lauf, rIds]);
    await db.query("INSERT INTO protokoll (art, text) VALUES ('Export', $1)", [`${art}: ${zeilen.length} Zeilen, Summe ${summe.toFixed(2)} €${erneut ? ' (erneut)' : ''}${wer ? ' · aus dem Dashboard von ' + wer : ''} → ${path.basename(datei)}`]);
    // erst unter Arbeitsnamen schreiben; nur nach erfolgreichem Speichern in der Datenbank wird daraus die richtige Datei
    tmp = datei + '.in-arbeit';
    fs.writeFileSync(tmp, kodieren(csvSchreiben(zeilen, m.spalten, m), m.kodierung), { flag: 'wx' }); // wx: vorhandene Datei nie überschreiben
    await db.query('COMMIT');
    fs.renameSync(tmp, datei); tmp = null;
    return { art, anzahl: zeilen.length, rechnungen: rIds.length, summe: Number(summe.toFixed(2)), datei, lauf };
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    if (tmp) { try { fs.unlinkSync(tmp); } catch (_) { /* nichts zu löschen */ } }
    throw e;
  } finally { db.release(); }
}
module.exports = { exportieren };
if (require.main === module) {
  const a = process.argv.slice(2), art = a[0], oi = a.indexOf('--ordner');
  exportieren(art, { erneut: a.includes('--erneut'), ordner: oi >= 0 ? a[oi + 1] : undefined })
    .then((r) => { console.log(r.anzahl ? `${r.art}: ${r.anzahl} Zeilen (${r.rechnungen} Rechnungen), Summe ${r.summe.toFixed(2)} € → ${r.datei}` : `${r.art}: nichts Neues zu exportieren.`); return pool.end(); })
    .catch((e) => { console.error('Abgebrochen: ' + e.message); pool.end().then(() => process.exit(3)); });
}
