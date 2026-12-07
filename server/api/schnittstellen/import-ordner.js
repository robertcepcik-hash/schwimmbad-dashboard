// Verarbeitet alle Dateien im Eingangsordner. Die Quelle steht am Anfang des Dateinamens:
//   sap-offene-posten_2026-11-12.csv · kasse_2026-11-12.csv · workcycle_….csv · sap-kostenstellen_….txt …
// Danach liegt die Datei in erledigt/ oder fehler/ (mit .txt-Bericht daneben).
// Aufruf (z. B. täglich per Zeitplan):  node schnittstellen/import-ordner.js [ordner]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { QUELLEN, ordnerBereit } = require('./lib.js');
const { importiereDatei, bericht } = require('./import.js');
const pool = require('./db.js');

const REIHENFOLGE = ['sap-kostenstellen', 'sap-kreditoren', 'sap-sachkonten', 'sap-offene-posten', 'workcycle', 'kasse']; // Stammdaten zuerst
async function ordnerVerarbeiten(basis) {
  const ein = path.join(basis, 'eingang'), ok = path.join(basis, 'erledigt'), bad = path.join(basis, 'fehler');
  for (const d of [ein, ok, bad]) ordnerBereit(d);
  const dateien = fs.readdirSync(ein).filter((n) => !n.startsWith('.') && fs.statSync(path.join(ein, n)).isFile());
  const quelleVon = (n) => QUELLEN.filter((q) => n.toLowerCase().startsWith(q)).sort((a, b) => b.length - a.length)[0];
  dateien.sort((a, b) => REIHENFOLGE.indexOf(quelleVon(a)) - REIHENFOLGE.indexOf(quelleVon(b)) || a.localeCompare(b));
  const ergebnisse = [];
  for (const n of dateien) {
    const q = quelleVon(n), stempel = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    let text, ziel;
    if (!q) { text = `Quelle nicht erkannt. Der Dateiname muss mit einer Quelle beginnen: ${QUELLEN.join(', ')}`; ziel = bad; }
    else {
      try { const r = await importiereDatei(q, path.join(ein, n), { vollstaendig: /vollstaendig/i.test(n) }); text = bericht(r); ziel = r.uebernommen || r.bezahlt ? ok : bad; }
      catch (e) { text = 'Abgebrochen: ' + e.message; ziel = bad; }
    }
    const neu = path.join(ziel, `${stempel}_${n}`);
    fs.renameSync(path.join(ein, n), neu); fs.writeFileSync(neu + '.bericht.txt', text + '\n');
    ergebnisse.push({ datei: n, ziel: path.basename(ziel), text });
    console.log(`${n} → ${path.basename(ziel)}\n${text}\n`);
  }
  if (!dateien.length) console.log('Keine Dateien im Eingang.');
  return ergebnisse;
}
module.exports = { ordnerVerarbeiten };
if (require.main === module) {
  ordnerVerarbeiten(process.argv[2] || process.env.IMPORT_ORDNER || path.join(__dirname, '..', '..', 'import-ordner'))
    .then(() => pool.end()).catch((e) => { console.error(e.message); pool.end().then(() => process.exit(3)); });
}
