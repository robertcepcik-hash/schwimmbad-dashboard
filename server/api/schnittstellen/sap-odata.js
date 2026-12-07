// Direkte SAP-Schnittstelle (OData v2) – VORBEREITET, standardmäßig AUS.
// Einschalten erst nach Abstimmung mit der SAP-Basis:  SAP_ODATA_AKTIV=true
// Zugang nur über Umgebungsvariablen (nie im Code): SAP_ODATA_URL, SAP_CLIENT (Mandant), SAP_BENUTZER, SAP_PASSWORT
// Dienste und Feldnamen: mapping/sap-odata.json (Vorschlag – mit SAP-Basis abstimmen)
// Aufruf:  node schnittstellen/sap-odata.js <quelle> [--probe]
'use strict';
const { ladeMapping, verarbeiten } = require('./lib.js');

function konfig() {
  const c = { aktiv: process.env.SAP_ODATA_AKTIV === 'true', url: process.env.SAP_ODATA_URL, mandant: process.env.SAP_CLIENT, benutzer: process.env.SAP_BENUTZER, passwort: process.env.SAP_PASSWORT,
    seite: Number(process.env.SAP_ODATA_SEITE || 500), zeitlimit: Number(process.env.SAP_ODATA_ZEITLIMIT_MS || 30000) };
  return c;
}
// Holt alle Datensätze eines Dienstes seitenweise und ordnet sie den Feldern zu
async function abrufen(quelle, c = konfig()) {
  if (!c.aktiv) throw new Error('Die SAP-Schnittstelle ist ausgeschaltet (SAP_ODATA_AKTIV ist nicht „true“). Bis dahin bitte Export-Dateien verwenden.');
  if (!c.url || !c.benutzer) throw new Error('SAP_ODATA_URL und SAP_BENUTZER fehlen.');
  const m = ladeMapping('sap-odata')[quelle]; if (!m) throw new Error(`Für „${quelle}“ ist in mapping/sap-odata.json kein Dienst eingetragen.`);
  const kopf = { Accept: 'application/json', Authorization: 'Basic ' + Buffer.from(`${c.benutzer}:${c.passwort || ''}`).toString('base64') };
  const saetze = []; let skip = 0;
  for (let runde = 0; runde < 10000; runde++) {
    const u = new URL(c.url.replace(/\/$/, '') + m.pfad);
    u.searchParams.set('$format', 'json'); u.searchParams.set('$top', String(c.seite)); u.searchParams.set('$skip', String(skip));
    if (m.filter) u.searchParams.set('$filter', m.filter);
    u.searchParams.set('$select', [...new Set(Object.values(m.felder))].join(','));
    if (c.mandant) u.searchParams.set('sap-client', c.mandant);
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), c.zeitlimit);
    let antwort;
    try { antwort = await fetch(u, { headers: kopf, signal: ctl.signal }); } finally { clearTimeout(t); }
    if (!antwort.ok) throw new Error(`SAP antwortet mit ${antwort.status} ${antwort.statusText} für ${m.pfad}`);
    const j = await antwort.json(), liste = (j.d && (j.d.results || j.d)) || j.value || [];
    for (const x of liste) { const s = { _zeile: saetze.length + 1, _roh: JSON.stringify(x).slice(0, 300) }; for (const [feld, sapFeld] of Object.entries(m.felder)) s[feld] = x[sapFeld]; saetze.push(s); }
    if (liste.length < c.seite) break;
    skip += c.seite;
  }
  return saetze;
}
async function odataImport(pool, quelle, { probe = false, vollstaendig = false } = {}, c) {
  const saetze = await abrufen(quelle, c);
  return verarbeiten(pool, quelle, saetze, { weg: 'odata', probe, vollstaendig });
}
module.exports = { konfig, abrufen, odataImport };
if (require.main === module) {
  const pool = require('./db.js'), a = process.argv.slice(2);
  odataImport(pool, a[0], { probe: a.includes('--probe'), vollstaendig: a.includes('--vollstaendig') })
    .then((r) => { console.log(`${r.probe ? 'PROBE · ' : ''}${r.quelle} über OData: ${r.gelesen} gelesen, ${r.uebernommen} übernommen, ${r.fehlerhaft} Fehler, ${r.hinweise.length} Hinweise`); [...r.fehler, ...r.hinweise].slice(0, 30).forEach((f) => console.log(`  ${f.zeile}: ${f.grund}`)); return pool.end(); })
    .catch((e) => { console.error('Abgebrochen: ' + e.message); pool.end().then(() => process.exit(3)); });
}
