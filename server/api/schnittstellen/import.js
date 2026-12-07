// Einlesen einer Export-Datei
// Aufruf:  node schnittstellen/import.js <quelle> <datei> [--probe] [--vollstaendig]
//   quelle:  sap-kreditoren | sap-sachkonten | sap-kostenstellen | sap-offene-posten | kasse | workcycle
//   --probe        nur prüfen, nichts speichern
//   --vollstaendig (nur sap-offene-posten) die Datei enthält ALLE offenen Posten → was fehlt, wird als bezahlt markiert
'use strict';
const path = require('node:path');
const { QUELLEN, ladeMapping, dateiText, tabelleLesen, verarbeiten } = require('./lib.js');
const pool = require('./db.js');

async function importiereDatei(quelle, datei, opt = {}) {
  const mapping = ladeMapping(quelle);
  const { saetze, trenner } = tabelleLesen(dateiText(datei), mapping);
  const r = await verarbeiten(pool, quelle, saetze, { ...opt, datei: path.resolve(datei) });
  return { ...r, trenner };
}
function bericht(r) {
  const l = [`${r.probe ? 'PROBE (nichts gespeichert) · ' : ''}${r.quelle}: ${r.gelesen} Zeilen gelesen (Trennzeichen ${r.trenner}), ${r.uebernommen} übernommen, ${r.fehlerhaft} Fehler, ${r.hinweise.length} Hinweise` + (r.lauf ? ` · Lauf ${r.lauf}` : '') + (r.bezahlt ? ` · ${r.bezahlt} nicht mehr offen → bezahlt` : '')];
  const alle = [...r.fehler, ...r.hinweise].sort((a, b) => (a.zeile ?? 0) - (b.zeile ?? 0));
  for (const f of alle.slice(0, 50)) l.push(`  Zeile ${f.zeile ?? '?'}: ${f.grund}`);
  if (alle.length > 50) l.push(`  … und ${alle.length - 50} weitere (siehe Tabelle import_fehler)`);
  return l.join('\n');
}
module.exports = { importiereDatei, bericht };

if (require.main === module) {
  const args = process.argv.slice(2), quelle = args[0], datei = args[1];
  if (!QUELLEN.includes(quelle) || !datei) { console.log('Aufruf: node schnittstellen/import.js <quelle> <datei> [--probe] [--vollstaendig]\nQuellen: ' + QUELLEN.join(', ')); process.exit(2); }
  importiereDatei(quelle, datei, { probe: args.includes('--probe'), vollstaendig: args.includes('--vollstaendig') })
    .then((r) => { console.log(bericht(r)); return pool.end().then(() => process.exit(r.fehlerhaft ? 1 : 0)); })
    .catch((e) => { console.error('Abgebrochen: ' + e.message); pool.end().then(() => process.exit(3)); });
}
