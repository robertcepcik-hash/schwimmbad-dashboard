// Schwimmbad-Dashboard · Server (Anmeldung, Benutzer, Rechte, Rechnungsweg, alle Bereiche, Verträge, Statistik) · Version 0.10
// Node 22, einzige Abhängigkeit: pg. Passwörter mit scrypt (node:crypto), Sitzungen per HttpOnly-Cookie.
'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { exportieren } = require('./schnittstellen/export.js');

const CFG = {
  port: Number(process.env.PORT || 8080),
  cookieSecure: process.env.COOKIE_SECURE !== 'false',      // nur für lokale Tests ohne HTTPS auf false stellen
  sitzungMin: Number(process.env.SITZUNG_MINUTEN || 30),     // Abmeldung nach Inaktivität
  sperreVersuche: 5, sperreMin: 15,
  freigabeGrenze: Number(process.env.FREIGABE_GRENZE || 5000), // wie im Dashboard: bis 5.000 € „Freigeben bis 5.000 €“, darüber „Freigeben über 5.000 €“
  dashboard: process.env.DASHBOARD_DATEI || path.join(__dirname, 'public', 'dashboard.html'),
};
const pool = new Pool({ max: Number(process.env.PG_POOL_MAX || 10) }); // Verbindung über PGHOST, PGUSER, PGPASSWORD, PGDATABASE
// Bricht die Datenbank eine ruhende Verbindung ab (Neustart, Update), nicht abstürzen – die nächste Anfrage verbindet neu
pool.on('error', (e) => console.error(new Date().toISOString(), 'Datenbankverbindung unterbrochen:', e.message));

// ---------------------------------------------------------------- Passwörter (scrypt)
const SCRYPT = { N: 32768, r: 8, p: 1, len: 32 };
const scrypt = (pw, salt, o) => new Promise((ok, fehler) => crypto.scrypt(String(pw).normalize('NFC'), salt, o.len, { N: o.N, r: o.r, p: o.p, maxmem: 128 * o.N * o.r * 2 }, (e, k) => (e ? fehler(e) : ok(k))));
async function pwHash(pw) {
  const salt = crypto.randomBytes(16), k = await scrypt(pw, salt, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${k.toString('base64')}`;
}
async function pwPruefen(pw, gespeichert) {
  const t = String(gespeichert || '').split('$');
  if (t.length !== 6 || t[0] !== 'scrypt') { await scrypt(pw, Buffer.alloc(16), SCRYPT); return false; } // gleiche Rechenzeit
  const soll = Buffer.from(t[5], 'base64'), ist = await scrypt(pw, Buffer.from(t[4], 'base64'), { N: +t[1], r: +t[2], p: +t[3], len: soll.length });
  return ist.length === soll.length && crypto.timingSafeEqual(ist, soll);
}
const pwRegel = (p) => (String(p || '').length < 8 ? 'Das Passwort braucht mindestens 8 Zeichen.' : !/[A-Za-zÄÖÜäöüß]/.test(p) || !/\d/.test(p) ? 'Das Passwort braucht Buchstaben und Ziffern.' : '');
const LOGIN_RE = /^[a-z0-9._-]{3,30}$/;

// ---------------------------------------------------------------- Rechte (gleiche Regeln wie im Dashboard: es gilt genau, was angehakt ist)
async function ladeRechte(db) {
  const rollen = (await db.query('SELECT schluessel, alle_kostenstellen FROM rolle ORDER BY sortierung')).rows;
  const rr = (await db.query('SELECT rolle, recht, erlaubt FROM rolle_recht')).rows;
  const rk = (await db.query('SELECT rolle, kostenstelle FROM rolle_kostenstelle')).rows;
  const out = {};
  for (const r of rollen) {
    const o = {};
    for (const x of rr.filter((x) => x.rolle === r.schluessel)) o[x.recht] = x.erlaubt;
    o.kst = r.alle_kostenstellen ? null : rk.filter((x) => x.rolle === r.schluessel).map((x) => x.kostenstelle);
    out[r.schluessel] = o;
  }
  return out;
}
async function ladeBenutzer(db, id) {
  const q = await db.query('SELECT id, login::text AS login, name, rolle, aktiv, muss_aendern FROM benutzer' + (id ? ' WHERE id = $1' : ' ORDER BY rolle, name'), id ? [id] : []);
  const ids = q.rows.map((b) => b.id);
  const ra = (await db.query('SELECT benutzer_id, recht, erlaubt FROM benutzer_recht_abw WHERE benutzer_id = ANY($1)', [ids])).rows;
  const ka = (await db.query('SELECT benutzer_id, kostenstelle, erlaubt FROM benutzer_kst_abw WHERE benutzer_id = ANY($1)', [ids])).rows;
  return q.rows.map((b) => {
    const abw = {};
    for (const x of ra.filter((x) => x.benutzer_id === b.id)) abw[x.recht] = x.erlaubt;
    const plus = ka.filter((x) => x.benutzer_id === b.id && x.erlaubt).map((x) => x.kostenstelle), minus = ka.filter((x) => x.benutzer_id === b.id && !x.erlaubt).map((x) => x.kostenstelle);
    if (plus.length) abw.kstPlus = plus; if (minus.length) abw.kstMinus = minus;
    return { id: b.id, login: b.login, name: b.name, rolle: b.rolle, aktiv: b.aktiv, mussAendern: b.muss_aendern, abw };
  });
}
function wirksam(u, rechte, alleKst) {
  const b = { ...(rechte[u.rolle] || {}) }, a = u.abw || {};
  for (const [k, v] of Object.entries(a)) if (typeof v === 'boolean') b[k] = v;
  const plus = a.kstPlus || [], minus = a.kstMinus || [];
  if (plus.length || minus.length) { const l = [...new Set([...(b.kst || alleKst), ...plus])].filter((k) => !minus.includes(k)); b.kst = alleKst.every((k) => l.includes(k)) ? null : l; }
  return b;
}
const alleKostenstellen = async (db) => (await db.query('SELECT name FROM kostenstelle WHERE aktiv ORDER BY sortierung')).rows.map((r) => r.name);

// ---------------------------------------------------------------- Protokoll, Sitzung
const protokoll = (db, req, u, art, text) => db.query('INSERT INTO protokoll (benutzer_id, login, art, text, ip) VALUES ($1, $2, $3, $4, $5)', [u ? u.id : null, u ? u.login : null, art, text, ipVon(req)]);
const ipVon = (req) => (process.env.HINTER_PROXY === 'true' && req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress) || null;
const tokenHash = (t) => crypto.createHash('sha256').update(t).digest();
function cookie(token, maxAge) {
  return `sb_sitzung=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}` + (CFG.cookieSecure ? '; Secure' : '');
}
function tokenAus(req) { const m = /(?:^|;\s*)sb_sitzung=([A-Za-z0-9_-]{20,})/.exec(req.headers.cookie || ''); return m ? m[1] : null; }
async function sitzungPruefen(req, verlaengern = true) {
  const t = tokenAus(req); if (!t) return null;
  const q = await pool.query(`SELECT s.benutzer_id FROM sitzung s JOIN benutzer b ON b.id = s.benutzer_id WHERE s.token_hash = $1 AND s.ablauf > now() AND b.aktiv`, [tokenHash(t)]);
  if (!q.rows.length) return null;
  if (verlaengern) await pool.query(`UPDATE sitzung SET letzte_aktivitaet = now(), ablauf = now() + make_interval(mins => $2) WHERE token_hash = $1`, [tokenHash(t), CFG.sitzungMin]);
  return (await ladeBenutzer(pool, q.rows[0].benutzer_id))[0] || null;
}

// ---------------------------------------------------------------- Grenze gegen massenhaftes Raten (Fehlversuche pro IP)
const versuche = new Map();
function zuViele(ip) { const j = Date.now(), l = (versuche.get(ip) || []).filter((t) => j - t < 10 * 60000); versuche.set(ip, l); return l.length >= 30; }
const merkeVersuch = (ip) => versuche.set(ip, [...(versuche.get(ip) || []), Date.now()]);

// ---------------------------------------------------------------- HTTP-Hilfen
const SICHER = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store' };
function antwort(res, code, daten, kopf = {}) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...SICHER, ...kopf }); res.end(JSON.stringify(daten)); }
const fehler = (res, code, text, kopf) => antwort(res, code, { fehler: text }, kopf);
function koerper(req) {
  return new Promise((ok, nein) => {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return nein(Object.assign(new Error('Nur JSON erlaubt.'), { code: 415 }));
    let d = ''; req.on('data', (c) => { d += c; if (d.length > 200000) { nein(Object.assign(new Error('Zu groß.'), { code: 413 })); req.destroy(); } });
    req.on('end', () => { let v; try { v = d ? JSON.parse(d) : {}; } catch (e) { return nein(Object.assign(new Error('Ungültiges JSON.'), { code: 400 })); }
      if (!v || typeof v !== 'object' || Array.isArray(v)) return nein(Object.assign(new Error('Erwartet wird ein JSON-Objekt.'), { code: 400 })); ok(v); });
  });
}
let DASHBOARD = null;
function dashboard() {
  if (!DASHBOARD) DASHBOARD = fs.readFileSync(CFG.dashboard, 'utf8').replace('<body>', '<body>\n<script>window.SB_SERVER = true;</script>');
  return DASHBOARD;
}
const standAntwort = async (u) => ({ benutzer: u, rechte: await ladeRechte(pool), mussAendern: !!u.mussAendern });

// ---------------------------------------------------------------- Endpunkte
const routen = {
  'GET /': async (req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...SICHER }); res.end(dashboard()); },

  'POST /api/anmelden': async (req, res) => {
    const ip = ipVon(req), b = await koerper(req), login = String(b.login || '').trim().toLowerCase(), pw = String(b.passwort || '');
    if (zuViele(ip)) return fehler(res, 429, 'Zu viele fehlgeschlagene Anmeldeversuche von diesem Gerät. Bitte in 10 Minuten erneut versuchen.');
    const q = await pool.query('SELECT id, login::text AS login, passwort_hash, aktiv, gesperrt_bis, fehlversuche FROM benutzer WHERE login = $1', [login]);
    const u = q.rows[0];
    if (u && u.gesperrt_bis && new Date(u.gesperrt_bis) > new Date()) { await pwPruefen(pw, null); return fehler(res, 423, `Zu viele Fehlversuche. Das Konto ist bis ${new Date(u.gesperrt_bis).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr gesperrt.`); }
    const ok = await pwPruefen(pw, u ? u.passwort_hash : null);
    if (!u || !ok || !u.aktiv) {
      if (u) {
        // atomar: die Datenbank zählt selbst hoch, damit gleichzeitige Fehlversuche nicht verloren gehen
        await pool.query(`UPDATE benutzer SET fehlversuche = CASE WHEN fehlversuche + 1 >= $2 THEN 0 ELSE fehlversuche + 1 END, gesperrt_bis = CASE WHEN fehlversuche + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE gesperrt_bis END WHERE id = $1`, [u.id, CFG.sperreVersuche, CFG.sperreMin]);
      }
      merkeVersuch(ip);
      await protokoll(pool, req, null, 'Anmeldung', `Fehlgeschlagener Anmeldeversuch für „${login.slice(0, 30)}“`);
      return fehler(res, 401, 'Benutzername oder Passwort falsch.');
    }
    const token = crypto.randomBytes(32).toString('base64url');
    await pool.query(`INSERT INTO sitzung (token_hash, benutzer_id, ablauf, ip, geraet) VALUES ($1, $2, now() + make_interval(mins => $3), $4, $5)`, [tokenHash(token), u.id, CFG.sitzungMin, ip, String(req.headers['user-agent'] || '').slice(0, 200)]);
    await pool.query('UPDATE benutzer SET fehlversuche = 0, gesperrt_bis = NULL, letzte_anmeldung = now() WHERE id = $1', [u.id]);
    const ich = (await ladeBenutzer(pool, u.id))[0];
    await protokoll(pool, req, ich, 'Anmeldung', `${ich.name} hat sich angemeldet`);
    antwort(res, 200, await standAntwort(ich), { 'Set-Cookie': cookie(token, CFG.sitzungMin * 60) });
  },

  'POST /api/abmelden': async (req, res) => {
    await koerper(req).catch(() => ({}));
    const t = tokenAus(req), u = await sitzungPruefen(req, false);
    if (t) await pool.query('DELETE FROM sitzung WHERE token_hash = $1', [tokenHash(t)]);
    if (u) await protokoll(pool, req, u, 'Anmeldung', `${u.name} hat sich abgemeldet`);
    antwort(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
  },

  'GET /api/ich': async (req, res, u) => antwort(res, 200, await standAntwort(u)),
  'POST /api/aktiv': async (req, res) => { await koerper(req); antwort(res, 200, { ok: true }); },

  // Fachdaten für das Dashboard – nur, was die Person sehen darf (gleiche Regeln wie im Dashboard)
  'GET /api/daten': async (req, res, u) => {
    const kstAlle = await alleKostenstellen(pool), w = wirksam(u, await ladeRechte(pool), kstAlle), kst = w.kst || kstAlle;
    const out = { stand: (await pool.query("SELECT quelle, max(ende) AS zeit FROM import_lauf WHERE status IN ('ok', 'mit Fehlern') GROUP BY quelle")).rows };
    if (w.sec_rechnungen || w.k_faellig || w.k_skonto || w.k_freigabe || w.k_kontstatus) {
      out.rechnungen = (await pool.query(`SELECT r.nr_intern, r.rechnungsnr, r.sap_beleg, l.name AS lieferant, r.kostenstelle, r.betrag_brutto::float AS betrag_brutto,
          to_char(r.faellig, 'YYYY-MM-DD') AS faellig, r.skonto_prozent::float AS skonto_prozent, to_char(r.skonto_bis, 'YYYY-MM-DD') AS skonto_bis, r.status,
          r.abgelehnt_grund, r.abgelehnt_weg, to_char(r.abgelehnt_am, 'YYYY-MM-DD') AS abgelehnt_am,
          (SELECT array_agg(h.benutzer_id ORDER BY h.erstmals) FROM kontierung_historie h WHERE h.rechnung_id = r.id) AS kontierer, -- alle, die je kontiert haben (Vier-Augen-Prinzip)
          CASE WHEN $3 THEN (SELECT json_agg(json_build_object('konto', k.sachkonto, 'kst', k.kostenstelle, 'auftrag', coalesce(k.auftrag_nr, ''), 'text', coalesce(k.buchungstext, ''), 'st', k.steuer, 'netto', k.netto::float) ORDER BY k.zeile)
            FROM kontierung_zeile k WHERE k.rechnung_id = r.id) END AS konten
        FROM rechnung r JOIN lieferant l ON l.id = r.lieferant_id
        WHERE r.status <> 'bezahlt' AND (r.kostenstelle = ANY($1) OR (r.kostenstelle IS NULL AND $2)) ORDER BY r.faellig`, [kst, !w.kst, !!w.kontieren])).rows;
    }
    if (w.kontieren) {
      out.sachkonten = (await pool.query('SELECT nr, name, kostenstelle AS kst, steuer AS st FROM sachkonto ORDER BY nr')).rows;
      out.auftraege = (await pool.query('SELECT nr, name FROM auftrag ORDER BY nr')).rows;
    }
    Object.assign(out, await bereicheLaden(w, kst));
    if (w.tab_vertraege || w.k_vertrag) Object.assign(out, await vertraegeLaden(w, kst)); // 0.9: Verträge (nur freigegebene Kostenstellen)
    if (w.sec_log) { // für „Erledigt“ in Tages- und Wochenliste
      out.protokoll = (await pool.query(`SELECT to_char(zeit AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS datum, to_char(zeit AT TIME ZONE 'Europe/Berlin', 'HH24:MI') AS zeit, art, text
        FROM protokoll WHERE zeit > now() - interval '35 days' AND (art IN ('Kontierung', 'Freigabe', 'Ablehnung', 'Erfassung', 'Zahlung', 'Import', 'Export') OR (art = 'Vertrag' AND $1 AND EXISTS (SELECT 1 FROM vertrag v WHERE v.id = protokoll.vertrag_id AND (v.kostenstelle IS NULL OR v.kostenstelle = ANY($2) OR $3)))) ORDER BY zeit DESC LIMIT 500`, [!!w.tab_vertraege, kst, !w.kst])).rows; // Codex v28 Nr. 1
    }
    if (w.sec_kst || w.k_budget) {
      // Ist und Plan laufendes Jahr, Vorjahr bis zum selben Monat, Budget von Hand (wenn kein vollständiger Plan aus SAP)
      // Vorjahr: dieselben Monate wie das Ist dieser Kostenstelle (Codex v26 Nr. 4); mit SAP-Einzelposten zusätzlich tagesgenau bis zum letzten Buchungstag des laufenden Jahres
      out.kostenstellen = (await pool.query(`WITH mon AS (SELECT DISTINCT kostenstelle, right(periode, 2) AS m FROM kostenstelle_wert WHERE left(periode, 4) = to_char(current_date, 'YYYY') AND ist IS NOT NULL),
        st AS (SELECT kostenstelle, (max(buchungsdatum) - interval '1 year')::date AS vj_bis FROM kostenstelle_buchung WHERE extract(year FROM buchungsdatum) = extract(year FROM current_date) GROUP BY kostenstelle),
        vt AS (SELECT kb.kostenstelle, sum(kb.betrag)::float AS ist_vj FROM kostenstelle_buchung kb JOIN st ON st.kostenstelle = kb.kostenstelle
               JOIN mon ON mon.kostenstelle = kb.kostenstelle AND mon.m = to_char(kb.buchungsdatum, 'MM')
               WHERE extract(year FROM kb.buchungsdatum) = extract(year FROM current_date) - 1 AND kb.buchungsdatum <= st.vj_bis GROUP BY kb.kostenstelle)
        SELECT k.name, c.ist, coalesce(c.monate, 0) AS monate, c.plan_jahr, coalesce(c.plan_monate, 0) AS plan_monate,
          CASE WHEN st.kostenstelle IS NOT NULL THEN coalesce(vt.ist_vj, 0) ELSE v.ist_vj END AS ist_vj, to_char(st.vj_bis, 'YYYY-MM-DD') AS vj_bis, b.budget::float AS budget_hand
        FROM kostenstelle k
        LEFT JOIN (SELECT kostenstelle, sum(ist)::float AS ist, count(ist)::int AS monate, sum(plan)::float AS plan_jahr, count(plan)::int AS plan_monate FROM kostenstelle_wert
                   WHERE left(periode, 4) = to_char(current_date, 'YYYY') GROUP BY kostenstelle) c ON c.kostenstelle = k.name
        LEFT JOIN (SELECT w.kostenstelle, sum(w.ist)::float AS ist_vj FROM kostenstelle_wert w JOIN mon ON mon.kostenstelle = w.kostenstelle AND mon.m = right(w.periode, 2)
                   WHERE left(w.periode, 4) = to_char(current_date - interval '1 year', 'YYYY') GROUP BY w.kostenstelle) v ON v.kostenstelle = k.name -- Vorjahr: dieselben Monate wie das Ist dieser Kostenstelle (Codex v26 Nr. 4)
        LEFT JOIN kostenstelle_budget b ON b.kostenstelle = k.name AND b.jahr = extract(year FROM current_date)::int
        LEFT JOIN st ON st.kostenstelle = k.name LEFT JOIN vt ON vt.kostenstelle = k.name
        WHERE k.name = ANY($1) AND (c.kostenstelle IS NOT NULL OR b.kostenstelle IS NOT NULL OR v.kostenstelle IS NOT NULL)`, [kst])).rows;
    }
    if (w.sec_kasse || w.sec_besucher || w.sec_wirt) { // Umsätze nur mit „Kasse“ oder „Wirtschaftlichkeit“ (Tageseinnahmen); Kartenumsatz und Bargeld-Differenz nur mit „Kasse“; mit „Besucher“ allein nur Datum und Besucherzahl (Codex v26 Nr. 1)
      out.kasse = (await pool.query(w.sec_kasse
        ? `SELECT to_char(datum, 'YYYY-MM-DD') AS datum, sum(besucher)::int AS besucher, sum(umsatz)::float AS umsatz, sum(umsatz_karte)::float AS karte, sum(bar_differenz)::float AS bar_differenz
           FROM kasse_tag WHERE datum > current_date - 400 GROUP BY datum ORDER BY datum`
        : w.sec_wirt ? `SELECT to_char(datum, 'YYYY-MM-DD') AS datum, sum(besucher)::int AS besucher, sum(umsatz)::float AS umsatz FROM kasse_tag WHERE datum > current_date - 400 GROUP BY datum ORDER BY datum`
        : `SELECT to_char(datum, 'YYYY-MM-DD') AS datum, sum(besucher)::int AS besucher FROM kasse_tag WHERE datum > current_date - 400 GROUP BY datum ORDER BY datum`)).rows;
    }
    if (w.sec_kasse) {
      out.kartengutschriften = (await pool.query("SELECT to_char(kassentag, 'YYYY-MM-DD') AS kassentag, betrag::float AS betrag, to_char(eingang, 'YYYY-MM-DD') AS eingang FROM kartengutschrift WHERE kassentag > current_date - 120")).rows;
      out.klaerungen = (await pool.query("SELECT to_char(kassentag, 'YYYY-MM-DD') AS kassentag, grund FROM kasse_klaerung WHERE kassentag > current_date - 120")).rows;
      out.vorauszahlungen = (await pool.query('SELECT art, betrag::float AS betrag, to_char(stand, \'YYYY-MM-DD\') AS stand FROM vorauszahlung ORDER BY art')).rows;
    }
    if (w.sec_einnahmen || w.sec_wirt) out.einnahmen = await einnahmenLaden();
    if (w.sec_besucher) { const e = out.einnahmen || await einnahmenLaden(); out.besucher = e ? { bis: e.bis, besucher_monate: e.besucher_monate, kasse_tage_monate: e.kasse_tage_monate } : null; } // Jahresverlauf: nur Besucher, keine Umsätze
    if (w.sec_wirt) { // 0.8: Verbrauch je Monat und Kosten nach Buchungstag (SAP-Einzelposten) für Kosten je Badegast und Tageskosten
      // Verbrauch nur zu sichtbaren Kostenstellen: Gas und Strom → Energie, Wasser → Wasser/Abwasser (Codex v27 Nr. 1)
      const medien = [...(kst.includes('Energie') ? ['gas', 'strom'] : []), ...(kst.includes('Wasser/Abwasser') ? ['wasser'] : [])];
      out.verbrauch = (await pool.query(`SELECT periode, medium, menge::float AS menge, einheit, kosten::float AS kosten FROM verbrauch
        WHERE left(periode, 4) >= to_char(current_date - interval '1 year', 'YYYY') AND medium = ANY($1) ORDER BY periode, medium`, [medien])).rows;
      // Einzelposten für denselben Zeitraum wie die Kassentage; kst_tage_von = erster Tag mit Einzelposten (davor: keine Daten statt 0 €) (Codex v27 Nr. 7)
      out.kst_tage = (await pool.query(`SELECT to_char(buchungsdatum, 'YYYY-MM-DD') AS datum, kostenstelle AS name, sum(betrag)::float AS betrag FROM kostenstelle_buchung
        WHERE buchungsdatum > current_date - 400 AND kostenstelle = ANY($1) GROUP BY 1, 2 ORDER BY 1`, [kst])).rows;
      out.kst_tage_von = (await pool.query("SELECT to_char(min(buchungsdatum), 'YYYY-MM-DD') AS d FROM kostenstelle_buchung")).rows[0].d;
    }
    if (w.sec_kst || w.sec_wirt) out.kst_monate = (await pool.query(`SELECT kostenstelle AS name, periode, ist::float AS ist, plan::float AS plan FROM kostenstelle_wert
        WHERE left(periode, 4) >= to_char(current_date - interval '1 year', 'YYYY') AND kostenstelle = ANY($1) ORDER BY periode`, [kst])).rows;
    if (w.sec_rechnungen || w.recherche) out.buchungen = (await pool.query(`SELECT coalesce(r.sap_beleg, r.nr_intern) AS nr, l.name AS lieferant, r.kostenstelle AS kst, r.betrag_brutto::float AS betrag,
        to_char(coalesce(r.datum, r.faellig), 'YYYY-MM-DD') AS datum, r.status FROM rechnung r JOIN lieferant l ON l.id = r.lieferant_id
        WHERE r.status IN ('bezahlt', 'an Stadtwerke übergeben') AND coalesce(r.datum, r.faellig) > current_date - 450 AND (r.kostenstelle = ANY($1) OR (r.kostenstelle IS NULL AND $2))
        ORDER BY 5 DESC LIMIT 3000`, [kst, !w.kst])).rows; // bezahlte bzw. übergebene Rechnungen für Recherche und Kostenstellen-Detail
    antwort(res, 200, out);
  },

  // Rechnung erfassen (Scan, Handy, Datei) – mit Prüfung auf doppelte Rechnung
  'POST /api/rechnung': async (req, res, u) => {
    const b = await koerper(req);
    const kstAlle = await alleKostenstellen(pool), w = wirksam(u, await ladeRechte(pool), kstAlle);
    if (!w.erfassen) return fehler(res, 403, 'Für das Erfassen fehlt der Haken „Rechnungen erfassen“.');
    const lieferant = String(b.lieferant || '').trim().slice(0, 200), rnr = String(b.rechnungsnr || '').trim().slice(0, 60) || null;
    const betrag = Math.round(Number(b.betrag) * 100) / 100, faellig = String(b.faellig || ''), kst = String(b.kst || '');
    const iso = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
    if (!lieferant || !(betrag > 0) || betrag > 99999999 || !iso(faellig)) return fehler(res, 400, 'Bitte Lieferant, Betrag und Fälligkeit (JJJJ-MM-TT) angeben.');
    if (!kstAlle.includes(kst)) return fehler(res, 400, `Kostenstelle „${kst}“ ist unbekannt.`);
    if (w.kst && !w.kst.includes(kst)) return fehler(res, 403, `Kostenstelle „${kst}“ ist für Sie nicht freigegeben.`);
    const skPct = Math.max(0, Math.min(100, Number(b.skontoPct) || 0)), skBis = iso(String(b.skontoBis || '')) ? b.skontoBis : null;
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      // doppelte Rechnung: gleicher Lieferant und gleiche Rechnungsnummer, oder gleicher Betrag mit Fälligkeit innerhalb von 30 Tagen
      const d = (await db.query(`SELECT r.nr_intern, r.sap_beleg, r.status, r.betrag_brutto::float AS betrag, to_char(r.faellig, 'DD.MM.YYYY') AS faellig FROM rechnung r JOIN lieferant l ON l.id = r.lieferant_id
        WHERE lower(l.name) = lower($1) AND ((($2)::text IS NOT NULL AND lower(r.rechnungsnr) = lower($2)) OR (r.betrag_brutto = $3 AND abs(r.faellig - $4::date) <= 30)) ORDER BY r.id DESC LIMIT 1`, [lieferant, rnr, betrag, faellig])).rows[0];
      if (d && !b.trotzdem) { await db.query('ROLLBACK'); return antwort(res, 409, { fehler: `Mögliche Doppelrechnung: ${d.sap_beleg || d.nr_intern} von ${lieferant} über ${d.betrag.toFixed(2).replace('.', ',')} €, fällig ${d.faellig} (${d.status}).`, dublette: d }); }
      let lid = (await db.query('SELECT id FROM lieferant WHERE lower(name) = lower($1)', [lieferant])).rows[0];
      if (!lid) lid = (await db.query('INSERT INTO lieferant (name) VALUES ($1) RETURNING id', [lieferant])).rows[0];
      const nr = 'R-' + (await db.query("SELECT nextval('rechnung_nr_intern') AS n")).rows[0].n;
      await db.query(`INSERT INTO rechnung (nr_intern, rechnungsnr, lieferant_id, faellig, betrag_brutto, skonto_prozent, skonto_bis, status, quelle, kostenstelle, erfasst_von)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $11, $8, $9, $10)`, [nr, rnr, lid.id, faellig, betrag, skPct, skBis, String(b.quelle || 'dashboard').slice(0, 20), kst, u.id,
        (await einstellungen(db)).kontierung === false ? 'in Freigabe' : 'zu kontieren']);
      await protokoll(db, req, u, 'Erfassung', `${nr} ${lieferant} erfasst: ${betrag.toFixed(2)} € auf ${kst}` + (d ? `, trotz Hinweis auf mögliche Doppelrechnung (${d.sap_beleg || d.nr_intern})` : ''));
      await db.query('COMMIT');
      antwort(res, 200, { nr });
    } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; } finally { db.release(); }
  },
  // Zahlung: ausgewählte, freigegebene Rechnungen als Zahlliste an die Stadtwerke (Datei im Export-Ordner)
  'POST /api/zahlung': async (req, res, u) => {
    const b = await koerper(req), belege = (Array.isArray(b.belege) ? b.belege : []).map(String).slice(0, 500);
    const kstAlle = await alleKostenstellen(pool), w = wirksam(u, await ladeRechte(pool), kstAlle);
    if (!w.bezahlen) return fehler(res, 403, 'Für Zahlungen fehlt der Haken „Zahlvorschlag und Zahlung“.');
    if (!belege.length) return fehler(res, 400, 'Keine Rechnungen ausgewählt.');
    const ids = (await pool.query(`SELECT id FROM rechnung WHERE (sap_beleg = ANY($1) OR nr_intern = ANY($1)) AND status = 'freigegeben' AND exportiert_zahlung IS NULL
      AND ($2::text[] IS NULL OR kostenstelle = ANY($2))`, [belege, w.kst])).rows.map((r) => r.id);
    if (!ids.length) return fehler(res, 409, 'Keine der ausgewählten Rechnungen ist freigegeben und noch nicht übergeben.');
    const e = await exportieren('zahlliste', { ids, wer: u.login });
    if (!e.datei) return fehler(res, 409, 'Die Rechnungen wurden inzwischen schon übergeben.');
    await protokoll(pool, req, u, 'Zahlung', `Zahlliste an die Stadtwerke: ${e.rechnungen} Rechnung(en), ${e.summe.toFixed(2)} € → ${path.basename(e.datei)}`);
    antwort(res, 200, { anzahl: e.rechnungen, summe: e.summe, datei: path.basename(e.datei), uebersprungen: belege.length - ids.length });
  },

  // Kontierung, Freigabe, Ablehnen – Rechte werden hier geprüft, nicht nur im Browser
  'PUT /api/rechnung/:nr/kontierung': async (req, res, u, nr) => {
    const b = await koerper(req), zeilen = Array.isArray(b.zeilen) ? b.zeilen : [];
    await mitRechnung(req, res, u, nr, async (db, r, w) => {
      if (!w.kontieren) return fehler(res, 403, 'Für das Kontieren fehlt der Haken „Kontieren“.');
      if (!['zu kontieren', 'in Freigabe'].includes(r.status)) return fehler(res, 409, `Die Rechnung steht auf „${r.status}“ und kann nicht mehr kontiert werden.`);
      if (!zeilen.length || zeilen.length > 50) return fehler(res, 400, 'Bitte 1 bis 50 Kontierzeilen angeben.');
      const SATZ = { V19: 0.19, V7: 0.07, V0: 0 }, r2 = (x) => Math.round(x * 100) / 100;
      let brutto = 0;
      for (const [i, z] of zeilen.entries()) {
        const netto = Number(z.netto);
        if (!(netto > 0) || !(z.st in SATZ)) return fehler(res, 400, `Zeile ${i + 1}: Netto muss größer 0 sein, Steuer V19, V7 oder V0.`);
        if (!(await db.query('SELECT 1 FROM sachkonto WHERE nr = $1', [String(z.konto || '')])).rowCount) return fehler(res, 400, `Zeile ${i + 1}: Sachkonto „${z.konto}“ ist unbekannt.`);
        if (w.kst && !w.kst.includes(z.kst)) return fehler(res, 403, `Zeile ${i + 1}: Kostenstelle „${z.kst}“ ist für Sie nicht freigegeben.`);
        if (!(await db.query('SELECT 1 FROM kostenstelle WHERE name = $1', [String(z.kst || '')])).rowCount) return fehler(res, 400, `Zeile ${i + 1}: Kostenstelle „${z.kst}“ ist unbekannt.`);
        if (z.auftrag && !(await db.query('SELECT 1 FROM auftrag WHERE nr = $1', [String(z.auftrag)])).rowCount) return fehler(res, 400, `Zeile ${i + 1}: Auftrag „${z.auftrag}“ ist unbekannt.`);
        brutto += netto + r2(netto * SATZ[z.st]);
      }
      if (Math.abs(r2(brutto) - Number(r.betrag_brutto)) > 0.01) return fehler(res, 400, `Die Kontierung ergibt ${r2(brutto).toFixed(2)} € brutto, die Rechnung ${Number(r.betrag_brutto).toFixed(2)} €.`);
      await db.query('DELETE FROM kontierung_zeile WHERE rechnung_id = $1', [r.id]);
      for (const [i, z] of zeilen.entries()) await db.query('INSERT INTO kontierung_zeile (rechnung_id, zeile, sachkonto, kostenstelle, auftrag_nr, buchungstext, steuer, netto, kontiert_von) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [r.id, i + 1, String(z.konto), String(z.kst), z.auftrag ? String(z.auftrag) : null, String(z.text || '').slice(0, 200) || null, z.st, r2(Number(z.netto)), u.id]);
      const haupt = zeilen.reduce((m, z) => (Number(z.netto) > Number(m.netto) ? z : m), zeilen[0]).kst;
      await db.query("UPDATE rechnung SET status = 'in Freigabe', kostenstelle = $2, abgelehnt_weg = NULL WHERE id = $1", [r.id, haupt]);
      await protokoll(db, req, u, 'Kontierung', `${nr} ${r.lieferant} kontiert` + (zeilen.length > 1 ? `, aufgeteilt auf ${zeilen.length} Zeilen` : ''));
      return true;
    });
  },
  'POST /api/rechnung/:nr/freigabe': async (req, res, u, nr) => {
    await koerper(req);
    await mitRechnung(req, res, u, nr, async (db, r, w) => {
      const fehlt = freigabeFehlt(r, w, u); if (fehlt) return fehler(res, 403, fehlt);
      if (r.status !== 'in Freigabe') return fehler(res, 409, `Die Rechnung steht auf „${r.status}“ und kann nicht freigegeben werden.`);
      await db.query("INSERT INTO freigabe (rechnung_id, benutzer_id, betrag, entscheidung) VALUES ($1, $2, $3, 'freigegeben')", [r.id, u.id, r.betrag_brutto]);
      await db.query("UPDATE rechnung SET status = 'freigegeben' WHERE id = $1", [r.id]);
      await protokoll(db, req, u, 'Freigabe', `${nr} ${r.lieferant} freigegeben (${Number(r.betrag_brutto).toFixed(2)} €)`);
      return true;
    });
  },
  'POST /api/rechnung/:nr/ablehnen': async (req, res, u, nr) => {
    const b = await koerper(req), weg = b.weg, grund = String(b.begruendung || '').trim();
    if (!['zurueck', 'endgueltig'].includes(weg)) return fehler(res, 400, 'Bitte „zurück an Buchhaltung“ oder „endgültig ablehnen“ wählen.');
    if (grund.length < 5) return fehler(res, 400, 'Bitte eine Begründung angeben (mindestens 5 Zeichen).');
    await mitRechnung(req, res, u, nr, async (db, r, w) => {
      const fehlt = freigabeFehlt(r, w, u); if (fehlt) return fehler(res, 403, fehlt.replace('freigeben', 'ablehnen'));
      if ((await db.query('SELECT 1 FROM kontierung_historie WHERE rechnung_id = $1 AND benutzer_id = $2', [r.id, u.id])).rowCount) return fehler(res, 403, 'Wer eine Rechnung kontiert hat, darf sie nicht selbst ablehnen (Vier-Augen-Prinzip).');
      if (r.status !== 'in Freigabe') return fehler(res, 409, `Die Rechnung steht auf „${r.status}“ und kann nicht abgelehnt werden.`);
      await db.query("INSERT INTO freigabe (rechnung_id, benutzer_id, betrag, entscheidung, begruendung) VALUES ($1, $2, $3, 'abgelehnt', $4)", [r.id, u.id, r.betrag_brutto, grund.slice(0, 500)]);
      await db.query('UPDATE rechnung SET status = $2, abgelehnt_grund = $3, abgelehnt_weg = $4, abgelehnt_von = $5, abgelehnt_am = now() WHERE id = $1',
        [r.id, weg === 'zurueck' ? 'zu kontieren' : 'abgelehnt', grund.slice(0, 500), weg, u.id]);
      await protokoll(db, req, u, 'Ablehnung', `${nr} ${r.lieferant} ${weg === 'zurueck' ? 'zurück an die Buchhaltung' : 'endgültig abgelehnt'}: ${grund.slice(0, 200)}`);
      return true;
    });
  },

  'POST /api/passwort': async (req, res, u) => {
    const b = await koerper(req), r = pwRegel(b.neu);
    if (r) return fehler(res, 400, r);
    const q = await pool.query('SELECT passwort_hash FROM benutzer WHERE id = $1', [u.id]);
    if (!(await pwPruefen(String(b.alt || ''), q.rows[0].passwort_hash))) return fehler(res, 401, 'Das bisherige Passwort ist falsch.');
    if (b.alt === b.neu) return fehler(res, 400, 'Das neue Passwort muss sich vom alten unterscheiden.');
    await pool.query('UPDATE benutzer SET passwort_hash = $2, muss_aendern = false, geaendert = now() WHERE id = $1', [u.id, await pwHash(b.neu)]);
    await pool.query('DELETE FROM sitzung WHERE benutzer_id = $1 AND token_hash <> $2', [u.id, tokenHash(tokenAus(req))]); // andere Geräte abmelden
    await protokoll(pool, req, u, 'Anmeldung', `${u.name} hat das Passwort geändert`);
    antwort(res, 200, { ok: true });
  },

  'GET /api/verwaltung': async (req, res, u) => {
    if (!wirksam(u, await ladeRechte(pool), await alleKostenstellen(pool)).rechte) return fehler(res, 403, 'Keine Berechtigung.');
    antwort(res, 200, { rechte: await ladeRechte(pool), benutzer: await ladeBenutzer(pool) });
  },

  'PUT /api/verwaltung': async (req, res, u) => {
    const kstAlle = await alleKostenstellen(pool), rechteAlt = await ladeRechte(pool);
    if (!wirksam(u, rechteAlt, kstAlle).rechte) return fehler(res, 403, 'Keine Berechtigung.');
    const b = await koerper(req);
    const rechtKeys = (await pool.query('SELECT schluessel FROM recht')).rows.map((r) => r.schluessel), rollen = Object.keys(rechteAlt);
    // --- prüfen
    const rechte = {};
    for (const r of rollen) {
      const e = (b.rechte || {})[r] || {}; rechte[r] = {};
      for (const k of rechtKeys) rechte[r][k] = e[k] === true;
      rechte[r].kst = Array.isArray(e.kst) ? e.kst.filter((k) => kstAlle.includes(k)) : null;
    }
    if (!Array.isArray(b.benutzer) || !b.benutzer.length) return fehler(res, 400, 'Die Benutzerliste fehlt.');
    const vorhanden = new Map((await ladeBenutzer(pool)).map((x) => [x.id, x])), logins = new Set(), liste = [];
    for (const x of b.benutzer) {
      const login = String(x.login || '').trim().toLowerCase(), name = String(x.name || '').trim();
      if (!name) return fehler(res, 400, 'Jede Person braucht einen Namen.');
      if (!LOGIN_RE.test(login)) return fehler(res, 400, `Ungültiger Benutzername „${login}“.`);
      if (logins.has(login)) return fehler(res, 400, `Den Benutzernamen „${login}“ gibt es doppelt.`);
      logins.add(login);
      if (!rollen.includes(x.rolle)) return fehler(res, 400, `Unbekannte Rolle bei ${name}.`);
      const neu = !vorhanden.has(x.id);
      if (x.passwort != null && x.passwort !== '') { const r = pwRegel(x.passwort); if (r) return fehler(res, 400, `${name}: ${r}`); } else if (neu) return fehler(res, 400, `${name}: Startpasswort fehlt.`);
      const abw = {};
      for (const [k, v] of Object.entries(x.abw || {})) {
        if (rechtKeys.includes(k) && typeof v === 'boolean') abw[k] = v;
        if ((k === 'kstPlus' || k === 'kstMinus') && Array.isArray(v)) abw[k] = v.filter((s) => kstAlle.includes(s));
      }
      liste.push({ id: neu ? null : x.id, login, name, rolle: x.rolle, aktiv: x.aktiv !== false, abw, passwort: x.passwort || null });
    }
    if (!liste.some((x) => x.aktiv && wirksam(x, rechte, kstAlle).rechte)) return fehler(res, 400, 'Mindestens eine aktive Person muss „Benutzer und Rechte verwalten“ dürfen.');
    const ich = liste.find((x) => x.id === u.id);
    if (!ich || !ich.aktiv || !wirksam(ich, rechte, kstAlle).rechte) return fehler(res, 400, 'So würden Sie sich selbst aussperren.');
    // --- speichern (eine Transaktion)
    const hashes = await Promise.all(liste.map((x) => (x.passwort ? pwHash(x.passwort) : null)));
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      for (const r of rollen) {
        for (const k of rechtKeys) await db.query('UPDATE rolle_recht SET erlaubt = $3 WHERE rolle = $1 AND recht = $2', [r, k, rechte[r][k]]);
        await db.query('UPDATE rolle SET alle_kostenstellen = $2 WHERE schluessel = $1', [r, rechte[r].kst === null]);
        await db.query('DELETE FROM rolle_kostenstelle WHERE rolle = $1', [r]);
        for (const k of rechte[r].kst || []) await db.query('INSERT INTO rolle_kostenstelle (rolle, kostenstelle) VALUES ($1, $2)', [r, k]);
      }
      const behalten = liste.filter((x) => x.id).map((x) => x.id);
      const weg = [...vorhanden.keys()].filter((id) => !behalten.includes(id));
      if (weg.length) { // Personen mit erteilten Freigaben bleiben aus Nachweisgründen (GoBD) erhalten
        const mitFreigabe = (await db.query('SELECT DISTINCT b.name FROM freigabe f JOIN benutzer b ON b.id = f.benutzer_id WHERE f.benutzer_id = ANY($1)', [weg])).rows.map((r) => r.name);
        if (mitFreigabe.length) { await db.query('ROLLBACK'); return fehler(res, 400, `${mitFreigabe.join(', ')} hat bereits Freigaben erteilt und kann aus Nachweisgründen (GoBD) nicht gelöscht werden – bitte stattdessen deaktivieren.`); }
        await db.query('DELETE FROM benutzer WHERE id = ANY($1)', [weg]);
      }
      // Logins erst frei machen, damit Tausch von Benutzernamen möglich ist
      for (const x of liste.filter((x) => x.id)) await db.query("UPDATE benutzer SET login = 'tmp-' || substr(md5(id), 1, 20) WHERE id = $1", [x.id]);
      for (let i = 0; i < liste.length; i++) {
        const x = liste[i], h = hashes[i];
        if (x.id) await db.query(`UPDATE benutzer SET login = $2, name = $3, rolle = $4, aktiv = $5, geaendert = now()` + (h ? ', passwort_hash = $6, muss_aendern = true, fehlversuche = 0, gesperrt_bis = NULL' : '') + ' WHERE id = $1', [x.id, x.login, x.name, x.rolle, x.aktiv, ...(h ? [h] : [])]);
        else x.id = (await db.query('INSERT INTO benutzer (login, name, rolle, aktiv, passwort_hash, muss_aendern) VALUES ($1, $2, $3, $4, $5, true) RETURNING id', [x.login, x.name, x.rolle, x.aktiv, h])).rows[0].id;
        if (!x.aktiv || h) await db.query('DELETE FROM sitzung WHERE benutzer_id = $1 AND benutzer_id <> $2', [x.id, u.id]);
        await db.query('DELETE FROM benutzer_recht_abw WHERE benutzer_id = $1', [x.id]);
        await db.query('DELETE FROM benutzer_kst_abw WHERE benutzer_id = $1', [x.id]);
        for (const [k, v] of Object.entries(x.abw)) if (typeof v === 'boolean') await db.query('INSERT INTO benutzer_recht_abw VALUES ($1, $2, $3)', [x.id, k, v]);
        for (const k of x.abw.kstPlus || []) await db.query('INSERT INTO benutzer_kst_abw VALUES ($1, $2, true)', [x.id, k]);
        for (const k of x.abw.kstMinus || []) await db.query('INSERT INTO benutzer_kst_abw VALUES ($1, $2, false)', [x.id, k]);
      }
      await protokoll(db, req, u, 'Rechte', `Benutzer und Rechte geändert (${liste.length} Benutzer, ${weg.length} entfernt)`);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
    antwort(res, 200, { rechte: await ladeRechte(pool), benutzer: await ladeBenutzer(pool) });
  },
};
// Rechnung suchen (SAP-Beleg oder interne Nummer), Kostenstelle prüfen, in einer Transaktion bearbeiten
async function mitRechnung(req, res, u, nr, tun) {
  const kstAlle = await alleKostenstellen(pool), w = wirksam(u, await ladeRechte(pool), kstAlle);
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const q = await db.query(`SELECT r.id, r.status, r.betrag_brutto, r.kostenstelle, l.name AS lieferant FROM rechnung r JOIN lieferant l ON l.id = r.lieferant_id
      WHERE r.sap_beleg = $1 OR r.nr_intern = $1 ORDER BY r.id LIMIT 2 FOR UPDATE OF r`, [nr]);
    const r = q.rows[0];
    if (!r || q.rows.length > 1) { await db.query('ROLLBACK'); return fehler(res, 404, 'Rechnung nicht gefunden.'); }
    if (w.kst && (!r.kostenstelle || !w.kst.includes(r.kostenstelle))) { await db.query('ROLLBACK'); return fehler(res, 404, 'Rechnung nicht gefunden.'); } // fremde Kostenstelle: nicht verraten, dass es sie gibt
    const ok = await tun(db, r, w);
    if (ok === true) { await db.query('COMMIT'); antwort(res, 200, { ok: true }); } else await db.query('ROLLBACK');
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    if (/Vier-Augen/.test(e.message)) return fehler(res, 403, 'Wer eine Rechnung kontiert hat, darf sie nicht selbst freigeben (Vier-Augen-Prinzip).');
    throw e;
  } finally { db.release(); }
}
function freigabeFehlt(r, w, u) {
  const gross = Number(r.betrag_brutto) > CFG.freigabeGrenze;
  if (gross ? !w.freigabeGross : !w.freigabeKlein) return `Für diese Rechnung fehlt der Haken „Freigeben ${gross ? 'über' : 'bis'} ${CFG.freigabeGrenze.toLocaleString('de-DE')} €“ – Sie dürfen sie nicht freigeben.`;
  return '';
}
// Routen mit Platzhalter: „:x“ steht für einen Teil des Pfads (höchstens 120 Zeichen, ohne „/“)
let PARAM_ROUTEN = null; // wird beim ersten Aufruf gebildet, wenn alle Routen eingetragen sind
const paramRouten = () => Object.keys(routen).filter((k) => k.includes('/:')).map((k) => [new RegExp('^' + k.replace(/\//g, '\\/').replace(/:[a-z]+/g, '([^/]{1,120})') + '$'), k]);
function routeFinden(schluessel) {
  if (routen[schluessel]) return { h: routen[schluessel], arg: [] };
  PARAM_ROUTEN = PARAM_ROUTEN || paramRouten();
  for (const [re, k] of PARAM_ROUTEN) { const m = re.exec(schluessel); if (m) { try { return { h: routen[k], arg: m.slice(1).map(decodeURIComponent) }; } catch (e) { return { h: null, arg: [] }; } } }
  return { h: null, arg: [] };
}
// ---------------------------------------------------------------- Einnahmen (0.7): aus den Kassentagen je Bereich und den Erlösen außerhalb der Kasse
async function einnahmenLaden() {
  const bis = (await pool.query("SELECT to_char(max(datum), 'YYYY-MM-DD') AS d FROM kasse_tag WHERE extract(year FROM datum) = extract(year FROM current_date)")).rows[0].d; // als Text: keine Zeitzonen-Verschiebung
  if (!bis) return null;
  const q = (await pool.query(`WITH g AS (SELECT $1::date AS bis, ($1::date - interval '1 year')::date AS bis_vj),
      k AS (SELECT bereich AS sparte, sum(CASE WHEN extract(year FROM datum) = extract(year FROM g.bis) AND datum <= g.bis THEN umsatz END)::float AS ist,
                   sum(CASE WHEN extract(year FROM datum) = extract(year FROM g.bis_vj) AND datum <= g.bis_vj THEN umsatz END)::float AS vj FROM kasse_tag, g GROUP BY bereich),
      e AS (SELECT sparte, sum(CASE WHEN left(periode, 4) = to_char(g.bis, 'YYYY') AND periode <= to_char(g.bis, 'YYYY-MM') THEN betrag END)::float AS ist,
                   sum(CASE WHEN left(periode, 4) = to_char(g.bis_vj, 'YYYY') AND periode <= to_char(g.bis_vj, 'YYYY-MM') THEN betrag END)::float AS vj FROM erloes, g GROUP BY sparte)
    SELECT sparte, coalesce(sum(ist), 0) AS ist, coalesce(sum(vj), 0) AS vj FROM (SELECT * FROM k UNION ALL SELECT * FROM e) x GROUP BY sparte HAVING coalesce(sum(ist), 0) <> 0 OR coalesce(sum(vj), 0) <> 0 ORDER BY 2 DESC`, [bis])).rows;
  // Monatsvergleich (Codex v26 Nr. 3): Vorjahresmonat nur bis zum gleichen Tag; Erlöse außerhalb der Kasse (Monatswerte) nur, wenn der Monat abgeschlossen ist
  const z = (await pool.query(`WITH g AS (SELECT $1::date AS bis, ($1::date - interval '1 year')::date AS bis_vj, ($1::date + 1 = date_trunc('month', $1::date) + interval '1 month') AS voll)
    SELECT to_char(g.bis, 'YYYY-MM') AS periode, g.voll AS monat_voll,
      (SELECT coalesce(sum(besucher), 0) FROM kasse_tag WHERE extract(year FROM datum) = extract(year FROM g.bis) AND datum <= g.bis)::int AS gaeste,
      (SELECT coalesce(sum(besucher), 0) FROM kasse_tag WHERE extract(year FROM datum) = extract(year FROM g.bis_vj) AND datum <= g.bis_vj)::int AS gaeste_vj,
      (SELECT coalesce(sum(besucher), 0) FROM kasse_tag WHERE to_char(datum, 'YYYY-MM') = to_char(g.bis, 'YYYY-MM'))::int AS m_besucher,
      (SELECT coalesce(sum(besucher), 0) FROM kasse_tag WHERE to_char(datum, 'YYYY-MM') = to_char(g.bis_vj, 'YYYY-MM') AND datum <= g.bis_vj)::int AS m_besucher_vj,
      ((SELECT coalesce(sum(umsatz), 0) FROM kasse_tag WHERE to_char(datum, 'YYYY-MM') = to_char(g.bis, 'YYYY-MM') AND datum <= g.bis) + CASE WHEN g.voll THEN (SELECT coalesce(sum(betrag), 0) FROM erloes WHERE periode = to_char(g.bis, 'YYYY-MM')) ELSE 0 END)::float AS m_erloes,
      ((SELECT coalesce(sum(umsatz), 0) FROM kasse_tag WHERE to_char(datum, 'YYYY-MM') = to_char(g.bis_vj, 'YYYY-MM') AND datum <= g.bis_vj) + CASE WHEN g.voll THEN (SELECT coalesce(sum(betrag), 0) FROM erloes WHERE periode = to_char(g.bis_vj, 'YYYY-MM')) ELSE 0 END)::float AS m_erloes_vj
    FROM g`, [bis])).rows[0];
  const bm = (await pool.query(`SELECT extract(year FROM datum)::int AS j, extract(month FROM datum)::int AS m, sum(besucher)::int AS b, count(DISTINCT datum)::int AS t, sum(umsatz)::float AS u FROM kasse_tag
    WHERE extract(year FROM datum) >= extract(year FROM $1::date) - 1 AND datum <= $1::date GROUP BY 1, 2`, [bis])).rows;
  const em = (await pool.query(`SELECT periode, sum(betrag)::float AS b FROM erloes WHERE left(periode, 4)::int >= extract(year FROM $1::date) - 1 GROUP BY 1`, [bis])).rows;
  const jahr = Number(bis.slice(0, 4)), je = (j, f) => Array.from({ length: 12 }, (_, i) => { const x = bm.find((y) => y.j === j && y.m === i + 1); return x ? f(x) : null; });
  const ums = (j) => je(j, (x) => x.u + ((em.find((e) => e.periode === `${j}-${String(x.m).padStart(2, '0')}`) || {}).b || 0)); // Kasse + Erlöse außerhalb der Kasse
  return { besucher_monate: { jahr: je(jahr, (x) => x.b), vorjahr: je(jahr - 1, (x) => x.b) }, kasse_tage_monate: { jahr: je(jahr, (x) => x.t), vorjahr: je(jahr - 1, (x) => x.t) },
    umsatz_monate: { jahr: ums(jahr), vorjahr: ums(jahr - 1) }, bis, sparten: q.map((x) => ({ sparte: x.sparte === 'gesamt' ? 'Kasse' : x.sparte, ist: Number(x.ist), vj: Number(x.vj) })), ...z };
}

// ---------------------------------------------------------------- Bereiche (0.6)
const einstellungen = async (db) => ((await db.query("SELECT wert FROM einstellung WHERE schluessel = 'dashboard'")).rows[0] || {}).wert || {};
async function bereicheLaden(w, kst) { // dieselben Sichtbarkeitsregeln wie im Dashboard
  const o = { einstellungen: await einstellungen(pool) };
  if (w.sec_konto) {
    o.konten = (await pool.query('SELECT name, saldo::float AS saldo, to_char(stand, \'YYYY-MM-DD\') AS stand FROM konto ORDER BY sortierung, name')).rows;
    o.zahlungsplan = (await pool.query("SELECT id, to_char(tag, 'YYYY-MM-DD') AS tag, text, betrag::float AS betrag FROM zahlungsplan WHERE tag >= current_date - 7 ORDER BY tag")).rows;
  }
  if (w.sec_fristen) o.termine = (await pool.query(`SELECT id, to_char(datum, 'YYYY-MM-DD') AS datum, text, art FROM termin WHERE NOT erledigt
      AND (art <> 'finanz' OR $1) AND (art <> 'projekt' OR $2) ORDER BY datum`, [!!w.sec_finanzfristen, !!w.sec_projekte])).rows;
  if (w.sec_projekte) o.projekte = (await pool.query(`SELECT p.id::text AS id, p.kurz, p.name, p.status, p.fortschritt::float AS fortschritt, to_char(p.termin, 'YYYY-MM-DD') AS termin, p.budget::float AS budget, p.hinweis,
      p.geschlossen, to_char(p.beginn, 'YYYY-MM-DD') AS beginn, p.art, p.kostenstelle AS kst, p.verantwortlich, p.massnahmen,
      coalesce((SELECT json_agg(json_build_object('id', x.id, 'd', to_char(x.datum, 'YYYY-MM-DD'), 'art', x.art, 't', x.text, 'b', x.betrag::float, 'abger', x.abgerechnet) ORDER BY x.datum, x.id) FROM projekt_position x WHERE x.projekt_id = p.id), '[]') AS pos
    FROM projekt p ORDER BY p.geschlossen, p.termin NULLS LAST, p.id`)).rows;
  if (w.sec_zuschuss) {
    const z = (await pool.query("SELECT jahr, bewilligt::float AS bewilligt, abgerufen_vorher::float AS abgerufen_vorher, to_char(nachweis_frist, 'YYYY-MM-DD') AS frist FROM zuschuss_jahr ORDER BY (jahr = extract(year FROM current_date)) DESC, jahr DESC LIMIT 1")).rows[0];
    o.zuschuss = z ? { ...z, raten: (await pool.query("SELECT id, to_char(tag, 'YYYY-MM-DD') AS tag, betrag::float AS betrag, status FROM zuschuss_rate WHERE jahr = $1 ORDER BY tag", [z.jahr])).rows,
      nachweis: (await pool.query('SELECT id, text, erledigt FROM zuschuss_nachweis WHERE jahr = $1 ORDER BY id', [z.jahr])).rows } : null;
  }
  if (w.sec_ford) o.forderungen = (await pool.query(`SELECT id, schuldner AS name, beleg, betrag::float AS betrag, (current_date - seit) AS tage, erinnert_am IS NOT NULL OR gemahnt_am IS NOT NULL AS erinnert
      FROM forderung WHERE NOT erledigt ORDER BY seit`)).rows;
  if (w.sec_preise) o.preise = (await pool.query(`SELECT * FROM (SELECT p.id, p.lieferant, p.artikel, p.einheit, p.preis_alt::float AS alt, p.preis_neu::float AS neu, to_char(p.datum, 'YYYY-MM-DD') AS datum, p.cent,
        coalesce(p.kostenstelle, (SELECT r.kostenstelle FROM rechnung r JOIN lieferant l ON l.id = r.lieferant_id WHERE lower(l.name) = lower(p.lieferant) AND r.kostenstelle IS NOT NULL ORDER BY r.id DESC LIMIT 1)) AS kst
      FROM lieferantenpreis p) x WHERE ($1::text[] IS NULL OR x.kst = ANY($1)) ORDER BY lieferant, artikel`, [w.kst || null])).rows; // ohne bekannte Kostenstelle nur für Personen mit allen Kostenstellen
  if (w.sec_chemie) o.chemie = (await pool.query(`SELECT name, kat, einheit, inhalt::float AS inhalt, bestand::float AS bestand, verbrauch_woche::float AS woche, vj_je_1000::float AS vj, lieferzeit AS lief, preis::float AS preis,
      preis_lieferant, preis_artikel, hinweis, bestellt_am IS NOT NULL AND bestellt_am > current_date - lieferzeit - 7 AS bestellt FROM chemie_artikel ORDER BY kat, name`)).rows;
  return o;
}
// Ein Haken genügt nicht immer: Wer pflegt, muss den Bereich auch sehen dürfen (wie im Dashboard „Reiter mit anhaken“)
async function mitRecht(req, res, u, haken, tun) {
  const kstAlle = await alleKostenstellen(pool), w = wirksam(u, await ladeRechte(pool), kstAlle);
  if (!w[haken]) return fehler(res, 403, `Dafür fehlt der Haken „${RECHT_TEXT[haken] || haken}“.`);
  const db = await pool.connect();
  try { await db.query('BEGIN'); const r = await tun(db, w); if (r && r.fehler) { await db.query('ROLLBACK'); return fehler(res, r.code || 400, r.fehler); } await db.query('COMMIT'); antwort(res, 200, r || { ok: true }); }
  catch (e) { await db.query('ROLLBACK').catch(() => {}); if (e.code === '23505') return fehler(res, 409, 'Diesen Eintrag gibt es schon.'); if (e.code === '23514' || e.code === '22P02' || e.code === '22008' || e.code === '22003') return fehler(res, 400, 'Ungültiger Wert.'); throw e; }
  finally { db.release(); }
}
const RECHT_TEXT = { kontostandPflegen: 'Kontostand und Zahlungsplan pflegen', terminePflegen: 'Termine und Fristen pflegen', projektePflegen: 'Projekte pflegen', preisePflegen: 'Lieferantenpreise pflegen',
  chemiePflegen: 'Chemie-Bestand pflegen', vertraegePflegen: 'Verträge erfassen, hochladen und pflegen', vertragEntwurf: 'Vertragsschreiben entwerfen', vertragFreigeben: 'Vertragsschreiben freigeben', einstellungen: 'Einstellungen', zuschuss: 'Zuschuss abrufen', mahnen: 'Mahnungen', bestellen: 'Bestellen' };
const istDatum = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const massnahmenListe = (l) => (Array.isArray(l) ? l : []).slice(0, 100).map((m) => ({ t: text(m && m.t, 200), ok: !!(m && m.ok) })).filter((m) => m.t);
const betragOk = (v) => Number.isFinite(Number(v)) && Math.abs(Number(v)) < 1e11;
Object.assign(routen, {
  'POST /api/kasse/:datum/klaeren': async (req, res, u, datum) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'kasse', async (db) => {
      const g = text(b.grund); if (!istDatum(datum) || !g) return { fehler: 'Bitte einen Grund angeben.' };
      await db.query('INSERT INTO kasse_klaerung (kassentag, grund, von) VALUES ($1, $2, $3) ON CONFLICT (kassentag) DO UPDATE SET grund = EXCLUDED.grund, von = EXCLUDED.von, am = now()', [datum, g, u.id]);
      await protokoll(db, req, u, 'Kassenabgleich', `Differenz vom ${datum} geklärt: ${g}`); }); },
  'PUT /api/vorauszahlung': async (req, res, u) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'kasse', async (db) => {
      const art = text(b.art, 80); if (!art || !betragOk(b.betrag) || Number(b.betrag) < 0) return { fehler: 'Bitte Art und Betrag (ab 0) angeben.' };
      await db.query('INSERT INTO vorauszahlung (art, betrag, stand) VALUES ($1, $2, current_date) ON CONFLICT (art) DO UPDATE SET betrag = EXCLUDED.betrag, stand = current_date', [art, Number(b.betrag)]);
      await protokoll(db, req, u, 'Kasse', `Vorauszahlungen „${art}“: ${Number(b.betrag).toFixed(2)} €`); }); },
  'PUT /api/budget': async (req, res, u) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'einstellungen', async (db, w) => {
      const k = text(b.kostenstelle, 60); if (!k || !betragOk(b.budget) || Number(b.budget) < 0) return { fehler: 'Bitte Kostenstelle und Budget (ab 0) angeben.' };
      if (w.kst && !w.kst.includes(k)) return { code: 403, fehler: 'Diese Kostenstelle ist für Sie nicht freigegeben.' };
      if (!(await db.query('SELECT 1 FROM kostenstelle WHERE name = $1', [k])).rowCount) return { fehler: 'Kostenstelle unbekannt.' };
      await db.query('INSERT INTO kostenstelle_budget (jahr, kostenstelle, budget) VALUES (extract(year FROM current_date)::int, $1, $2) ON CONFLICT (jahr, kostenstelle) DO UPDATE SET budget = EXCLUDED.budget', [k, Number(b.budget)]);
      await protokoll(db, req, u, 'Budget', `${k}: ${Number(b.budget).toFixed(2)} €`); }); },
  'PUT /api/konto': async (req, res, u) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'kontostandPflegen', async (db) => {
      const name = text(b.name, 80); if (!name || !betragOk(b.saldo) || (b.stand && !istDatum(b.stand))) return { fehler: 'Bitte Konto, Saldo und gültiges Datum angeben.' };
      await db.query('INSERT INTO konto (name, saldo, stand) VALUES ($1, $2, coalesce($3::date, current_date)) ON CONFLICT (name) DO UPDATE SET saldo = EXCLUDED.saldo, stand = EXCLUDED.stand', [name, Number(b.saldo), b.stand || null]);
      await protokoll(db, req, u, 'Kontostand', `${name}: ${Number(b.saldo).toFixed(2)} €`); }); },
  'POST /api/zahlungsplan': async (req, res, u) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'kontostandPflegen', async (db) => {
      const t = text(b.text); if (!istDatum(b.tag) || !t || !betragOk(b.betrag) || Number(b.betrag) === 0) return { fehler: 'Bitte Datum, Text und Betrag (Auszahlung negativ) angeben.' };
      const id = (await db.query('INSERT INTO zahlungsplan (tag, text, betrag) VALUES ($1, $2, $3) RETURNING id', [b.tag, t, Number(b.betrag)])).rows[0].id;
      await protokoll(db, req, u, 'Zahlungsplan', `${b.tag} ${t}: ${Number(b.betrag).toFixed(2)} €`); return { id }; }); },
  'DELETE /api/zahlungsplan/:id': async (req, res, u, id) => {
    await mitRecht(req, res, u, 'kontostandPflegen', async (db) => {
      const r = (await db.query('DELETE FROM zahlungsplan WHERE id = $1 RETURNING text', [Number(id) || 0])).rows[0]; if (!r) return { code: 404, fehler: 'Nicht gefunden.' };
      await protokoll(db, req, u, 'Zahlungsplan', `gelöscht: ${r.text}`); }); },
  'POST /api/termin': async (req, res, u) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'terminePflegen', async (db, w) => {
      const t = text(b.text), art = ['finanz', 'projekt', 'betrieb'].includes(b.art) ? b.art : 'betrieb';
      if (!istDatum(b.datum) || !t) return { fehler: 'Bitte Datum und Termin angeben.' };
      if (art === 'finanz' && !w.sec_finanzfristen) return { code: 403, fehler: 'Finanztermine brauchen den Haken „Finanz- und Personalfristen“.' };
      if (art === 'projekt' && !w.sec_projekte) return { code: 403, fehler: 'Projekttermine brauchen den Haken „Projekte“.' };
      const id = (await db.query('INSERT INTO termin (datum, text, art) VALUES ($1, $2, $3) RETURNING id', [b.datum, t, art])).rows[0].id;
      await protokoll(db, req, u, 'Termin', `${b.datum}: ${t} (${art})`); return { id }; }); },
  'POST /api/termin/:id/erledigt': async (req, res, u, id) => { await koerper(req);
    await mitRecht(req, res, u, 'terminePflegen', async (db, w) => {
      const r = (await db.query('SELECT text, art FROM termin WHERE id = $1', [Number(id) || 0])).rows[0];
      if (!r || (r.art === 'finanz' && !w.sec_finanzfristen) || (r.art === 'projekt' && !w.sec_projekte)) return { code: 404, fehler: 'Nicht gefunden.' };
      await db.query('UPDATE termin SET erledigt = true WHERE id = $1', [Number(id)]); await protokoll(db, req, u, 'Termin', `erledigt: ${r.text}`); }); },
  'PUT /api/einstellungen': async (req, res, u) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'einstellungen', async (db, w) => {
      const n = (v, min, max) => Number.isFinite(Number(v)) && Number(v) >= min && Number(v) <= max;
      if (!n(b.reserve, 0, 1e9) || !n(b.vorlauf, 0, 60) || !n(b.preisWarn, 0, 100) || !['netto', 'brutto'].includes(b.basis)) return { fehler: 'Ungültige Einstellung (Mindestreserve, Vorwarnzeit 0–60 Tage, Preiswarnung 0–100 %).' };
      const soll = {}; for (const [k, v] of Object.entries(b.soll || {})) { if (!n(v, 0, 1000)) return { fehler: `Soll „${k}“ ungültig.` }; soll[text(k, 30)] = Number(v); }
      const wert = { reserve: Number(b.reserve), vorlauf: Number(b.vorlauf), preisWarn: Number(b.preisWarn), basis: b.basis, soll, projektLief: typeof b.projektLief === 'object' && b.projektLief ? b.projektLief : {},
        kontierung: b.kontierung !== false, vst19: text(b.vst19, 20), vst7: text(b.vst7, 20) };
      await db.query("INSERT INTO einstellung (schluessel, wert, geaendert_von) VALUES ('dashboard', $1, $2) ON CONFLICT (schluessel) DO UPDATE SET wert = EXCLUDED.wert, geaendert_am = now(), geaendert_von = EXCLUDED.geaendert_von", [wert, u.id]);
      let n2 = 0; // Kontenplan und Aufträge nur mit Haken „Kontieren“ (der Abschnitt ist sonst nicht sichtbar); vorhandene Konten werden nicht gelöscht (Buchungen verweisen darauf)
      if (w.kontieren && Array.isArray(b.kontenplan)) for (const k of b.kontenplan.slice(0, 500)) { if (!/^\w{3,12}$/.test(String(k.nr || '')) || !text(k.name)) continue;
        await db.query("INSERT INTO sachkonto (nr, name, kostenstelle, steuer) VALUES ($1, $2, (SELECT name FROM kostenstelle WHERE name = $3), $4) ON CONFLICT (nr) DO UPDATE SET name = EXCLUDED.name, kostenstelle = EXCLUDED.kostenstelle, steuer = EXCLUDED.steuer",
          [String(k.nr), text(k.name), text(k.kst, 60), ['V19', 'V7', 'V0'].includes(k.st) ? k.st : 'V19']); n2++; }
      if (w.kontieren && Array.isArray(b.auftraege)) for (const a of b.auftraege.slice(0, 500)) { if (!/^\w{3,12}$/.test(String(a.nr || '')) || !text(a.name)) continue;
        await db.query('INSERT INTO auftrag (nr, name) VALUES ($1, $2) ON CONFLICT (nr) DO UPDATE SET name = EXCLUDED.name', [String(a.nr), text(a.name)]); n2++; }
      if (wert.kontierung === false) await db.query("UPDATE rechnung SET status = 'in Freigabe' WHERE status = 'zu kontieren'");
      await protokoll(db, req, u, 'Einstellungen', `Mindestreserve ${wert.reserve} €, Vorwarnzeit ${wert.vorlauf} Tage, Preiswarnung ${wert.preisWarn} %, ${wert.basis}, Kontierung ${wert.kontierung ? 'an' : 'aus'}` + (n2 ? `, ${n2} Konten/Aufträge` : '')); }); },
  'POST /api/projekt': async (req, res, u) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'projektePflegen', async (db) => {
      const kurz = text(b.kurz, 40), name = text(b.name); if (!kurz || !name || !betragOk(b.budget) || Number(b.budget) < 0 || (b.termin && !istDatum(b.termin)) || (b.beginn && !istDatum(b.beginn))) return { fehler: 'Bitte Kurzname, Name, Budget und gültige Daten angeben.' };
      const id = (await db.query(`INSERT INTO projekt (kurz, name, art, budget, status, fortschritt, termin, beginn, hinweis, geschlossen, kostenstelle, verantwortlich, massnahmen) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, (SELECT name FROM kostenstelle WHERE name = $11), $12, $13) RETURNING id`,
        [kurz, name, text(b.art, 60) || 'Sanierung / Investition', Number(b.budget), text(b.status, 40) || 'Planung', Math.min(1, Math.max(0, Number(b.fortschritt) || 0)), b.termin || null, b.beginn || null, text(b.hinweis, 1000) || null, !!b.geschlossen, text(b.kostenstelle, 60),
         text(b.verantwortlich, 100) || null, JSON.stringify(massnahmenListe(b.massnahmen))])).rows[0].id;
      for (const x of (Array.isArray(b.pos) ? b.pos : []).slice(0, 100)) {
        const art = ['Angebot', 'Auftrag', 'Nachtrag', 'Abschlag', 'Schlussrechnung'].includes(x.art) ? x.art : null; if (!art || !istDatum(x.d) || !text(x.t) || !betragOk(x.b)) return { fehler: 'Ungültige Projektposition.' };
        await db.query('INSERT INTO projekt_position (projekt_id, datum, art, text, betrag, abgerechnet) VALUES ($1, $2, $3, $4, $5, $6)', [id, x.d, art, text(x.t), Number(x.b), !!x.abger]); }
      await protokoll(db, req, u, 'Projekt', `angelegt: ${name} (Budget ${Number(b.budget).toFixed(2)} €)`); return { id: String(id) }; }); },
  'PUT /api/projekt/:id': async (req, res, u, id) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'projektePflegen', async (db) => {
      const p = (await db.query('SELECT name FROM projekt WHERE id = $1', [Number(id) || 0])).rows[0]; if (!p) return { code: 404, fehler: 'Nicht gefunden.' };
      if ((b.termin && !istDatum(b.termin)) || (b.budget != null && (!betragOk(b.budget) || Number(b.budget) < 0)) || (b.fortschritt != null && !(Number(b.fortschritt) >= 0 && Number(b.fortschritt) <= 1))) return { fehler: 'Ungültiger Wert.' };
      await db.query('UPDATE projekt SET status = coalesce($2, status), fortschritt = coalesce($3, fortschritt), termin = coalesce($4::date, termin), budget = coalesce($5, budget), hinweis = coalesce($6, hinweis), massnahmen = coalesce($7::jsonb, massnahmen) WHERE id = $1',
        [Number(id), b.status ? text(b.status, 40) : null, b.fortschritt != null ? Number(b.fortschritt) : null, b.termin || null, b.budget != null ? Number(b.budget) : null, b.hinweis != null ? text(b.hinweis, 1000) : null,
         Array.isArray(b.massnahmen) ? JSON.stringify(massnahmenListe(b.massnahmen)) : null]);
      await protokoll(db, req, u, 'Projekt', `geändert: ${p.name}`); }); },
  'POST /api/projekt/:id/position': async (req, res, u, id) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'projektePflegen', async (db) => {
      const p = (await db.query('SELECT name FROM projekt WHERE id = $1', [Number(id) || 0])).rows[0]; if (!p) return { code: 404, fehler: 'Nicht gefunden.' };
      const art = ['Angebot', 'Auftrag', 'Nachtrag', 'Abschlag', 'Schlussrechnung'].includes(b.art) ? b.art : null;
      if (!art || !istDatum(b.d) || !text(b.t) || !betragOk(b.b) || Number(b.b) === 0) return { fehler: 'Bitte Art, Datum, Text und Betrag angeben.' };
      await db.query('INSERT INTO projekt_position (projekt_id, datum, art, text, betrag, abgerechnet) VALUES ($1, $2, $3, $4, $5, $6)', [Number(id), b.d, art, text(b.t), Number(b.b), !!b.abger]);
      await protokoll(db, req, u, 'Projekt', `${p.name}: ${art} ${text(b.t)} ${Number(b.b).toFixed(2)} €`); }); },
  'POST /api/zuschuss/rate/:id/abrufen': async (req, res, u, id) => { await koerper(req);
    await mitRecht(req, res, u, 'zuschuss', async (db) => {
      const r = (await db.query("UPDATE zuschuss_rate SET status = 'abgerufen', tag = least(tag, current_date + 3) WHERE id = $1 AND status = 'geplant' RETURNING betrag::float AS betrag, to_char(tag, 'DD.MM.YYYY') AS tag", [Number(id) || 0])).rows[0];
      if (!r) return { code: 409, fehler: 'Diese Rate ist nicht mehr geplant.' };
      await protokoll(db, req, u, 'Zuschuss', `Rate über ${r.betrag.toFixed(2)} € bei den Stadtwerken abgerufen (Eingang erwartet ${r.tag})`); return r; }); },
  'POST /api/zuschuss/nachweis/:id': async (req, res, u, id) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'zuschuss', async (db) => {
      const r = (await db.query('UPDATE zuschuss_nachweis SET erledigt = $2 WHERE id = $1 RETURNING text', [Number(id) || 0, !!b.erledigt])).rows[0]; if (!r) return { code: 404, fehler: 'Nicht gefunden.' };
      await protokoll(db, req, u, 'Zuschuss', `Verwendungsnachweis: ${r.text} ${b.erledigt ? 'fertig' : 'offen'}`); }); },
  'POST /api/forderung/:id/erinnern': async (req, res, u, id) => { await koerper(req);
    await mitRecht(req, res, u, 'mahnen', async (db) => {
      const f = (await db.query('SELECT schuldner, betrag::float AS betrag, current_date - seit AS tage FROM forderung WHERE id = $1 AND NOT erledigt', [Number(id) || 0])).rows[0]; if (!f) return { code: 404, fehler: 'Nicht gefunden.' };
      const mahnung = f.tage > 60;
      await db.query(`UPDATE forderung SET ${mahnung ? 'gemahnt_am' : 'erinnert_am'} = current_date WHERE id = $1`, [Number(id)]);
      await protokoll(db, req, u, 'Mahnwesen', `${mahnung ? 'Mahnung' : 'Zahlungserinnerung'} an ${f.schuldner} über ${f.betrag.toFixed(2)} €`); }); },
  'PUT /api/preis': async (req, res, u) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'preisePflegen', async (db, w) => {
      const lf = text(b.lieferant), art = text(b.artikel); if (!lf || !art || !betragOk(b.preis) || Number(b.preis) < 0) return { fehler: 'Bitte Lieferant, Artikel und Preis angeben.' };
      const kst = text(b.kst, 60) || null; if (w.kst && (!kst || !w.kst.includes(kst))) return { code: 403, fehler: 'Diese Kostenstelle ist für Sie nicht freigegeben.' };
      const alt = (await db.query(`SELECT coalesce(p.kostenstelle, (SELECT r.kostenstelle FROM rechnung r JOIN lieferant l ON l.id = r.lieferant_id WHERE lower(l.name) = lower(p.lieferant) AND r.kostenstelle IS NOT NULL ORDER BY r.id DESC LIMIT 1)) AS kst
        FROM lieferantenpreis p WHERE p.lieferant = $1 AND p.artikel = $2 FOR UPDATE OF p`, [lf, art])).rows[0];
      if (alt && w.kst && (!alt.kst || !w.kst.includes(alt.kst))) return { code: 403, fehler: 'Dieser Preis gehört zu einer Kostenstelle, die für Sie nicht freigegeben ist.' }; // Codex v25 Nr. 1
      await db.query(`INSERT INTO lieferantenpreis (lieferant, artikel, einheit, preis_neu, cent, kostenstelle) VALUES ($1, $2, $3, $4, $5, (SELECT name FROM kostenstelle WHERE name = $6))
        ON CONFLICT (lieferant, artikel) DO UPDATE SET preis_alt = CASE WHEN lieferantenpreis.preis_neu <> EXCLUDED.preis_neu THEN lieferantenpreis.preis_neu ELSE lieferantenpreis.preis_alt END,
          preis_neu = EXCLUDED.preis_neu, datum = current_date, einheit = EXCLUDED.einheit, cent = EXCLUDED.cent, kostenstelle = coalesce(EXCLUDED.kostenstelle, lieferantenpreis.kostenstelle)`,
        [lf, art, text(b.einheit, 20) || 'Stück', Number(b.preis), !!b.cent, kst]);
      await protokoll(db, req, u, 'Preise', `${lf}, ${art}: ${Number(b.preis)} je ${text(b.einheit, 20) || 'Stück'}`); }); },
  'PUT /api/chemie/:name': async (req, res, u, name) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'chemiePflegen', async (db) => {
      if (!(Number(b.bestand) >= 0 && Number(b.bestand) < 1e6)) return { fehler: 'Bestand ungültig.' };
      const r = (await db.query('UPDATE chemie_artikel SET bestand = $2, bestellt_am = CASE WHEN $3 THEN NULL ELSE bestellt_am END WHERE name = $1 RETURNING einheit', [name, Number(b.bestand), !!b.lieferungEingegangen])).rows[0];
      if (!r) return { code: 404, fehler: 'Nicht gefunden.' };
      await protokoll(db, req, u, 'Chemie', `Bestand ${name}: ${Number(b.bestand)} ${r.einheit}` + (b.lieferungEingegangen ? ' (Lieferung eingegangen)' : '')); }); },
  'POST /api/chemie/:name/bestellen': async (req, res, u, name) => { const b = await koerper(req);
    await mitRecht(req, res, u, 'bestellen', async (db) => {
      if (!(Number(b.menge) > 0 && Number(b.menge) < 1e5)) return { fehler: 'Menge ungültig.' };
      const r = (await db.query('UPDATE chemie_artikel SET bestellt_am = current_date WHERE name = $1 RETURNING einheit', [name])).rows[0]; if (!r) return { code: 404, fehler: 'Nicht gefunden.' };
      await db.query('INSERT INTO chemie_bestellung (artikel, menge, bestellt_von) VALUES ($1, $2, $3)', [name, Number(b.menge), u.id]);
      await protokoll(db, req, u, 'Bestellung', `${Number(b.menge)} × ${name} bestellt`); }); },
});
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
// ---------------------------------------------------------------- Statistik (0.10): mehrere Jahre, nur Themen mit Haken, nur erlaubte Kostenstellen
// Rechnet in der Datenbank je Jahr und Monat zusammen. Fehlt etwas, fehlt der Wert (Dashboard zeigt „keine Daten“).
async function statistikLaden(w, kst, von, bis) {
  const p = [von, bis], zeit0 = 'BETWEEN make_date($1, 1, 1) AND make_date($2, 12, 31)', q = async (sql, args = p) => (await pool.query(sql, args)).rows;
  const J = Number(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date()).slice(0, 4));
  const jahre = []; for (let y = von; y <= bis; y++) jahre.push(y);
  const leer12 = () => Array(12).fill(null), D = { quelle: 'server', J, jahre, bisMonat: 12 };
  const monatsweise = (rows, wert) => { const o = {}; for (const r of rows) { (o[r.j] = o[r.j] || leer12())[r.m - 1] = wert(r); } return o; };
  const kstArgs = [...p, kst, !w.kst];
  // laufendes Jahr: Vergleich bis zum letzten vollständigen Kassenmonat
  const letzt = (await q(`SELECT to_char(max(datum), 'YYYY-MM-DD') AS d FROM kasse_tag WHERE extract(year FROM datum) = $1`, [J]))[0].d;
  if (letzt) { const m = Number(letzt.slice(5, 7)), ende = new Date(Date.UTC(J, m, 0)).toISOString().slice(0, 10); D.bisMonat = letzt === ende ? m : m - 1; }
  // Codex v29 Nr. 2: im laufenden Jahr nur bis zum Ende des letzten vollständigen Kassenmonats (gleiche Grenze wie „bis …“)
  const grenze = bis < J ? `${bis}-12-31` : D.bisMonat >= 12 || !letzt ? `${bis}-12-31` : new Date(Date.UTC(J, D.bisMonat, 0)).toISOString().slice(0, 10);
  const zeitG = `BETWEEN make_date($1, 1, 1) AND least(make_date($2, 12, 31), '${grenze}'::date)`, perG = grenze.slice(0, 7);
  if (w.sec_besucher || w.sec_einnahmen || w.sec_wirt || w.sec_kasse) { // Gäste auch für Kennzahlen je Gast (wie bisher bei „Wirtschaftlichkeit“)
    const g = await q(`SELECT extract(year FROM datum)::int AS j, extract(month FROM datum)::int AS m, sum(besucher)::int AS b, count(DISTINCT datum)::int AS t FROM kasse_tag WHERE datum ${zeitG} GROUP BY 1, 2`);
    D.gaeste = monatsweise(g, (r) => r.b); D.tage = monatsweise(g, (r) => r.t);
  }
  if (w.sec_besucher) {
    const wt = await q(`WITH d AS (SELECT datum, sum(besucher) AS b FROM kasse_tag WHERE datum ${zeitG} GROUP BY datum) SELECT extract(year FROM datum)::int AS j, extract(isodow FROM datum)::int AS w, round(avg(b))::int AS b FROM d GROUP BY 1, 2`);
    D.wochentag = {}; for (const r of wt) (D.wochentag[r.j] = D.wochentag[r.j] || Array(7).fill(null))[r.w - 1] = r.b;
  }
  if (w.sec_einnahmen) {
    const k = await q(`SELECT extract(year FROM datum)::int AS j, extract(month FROM datum)::int AS m, CASE WHEN bereich = 'gesamt' THEN 'Kasse' ELSE bereich END AS s, sum(umsatz)::float AS u FROM kasse_tag WHERE datum ${zeitG} AND umsatz IS NOT NULL GROUP BY 1, 2, 3
      UNION ALL SELECT left(periode, 4)::int, right(periode, 2)::int, sparte, sum(betrag)::float FROM erloes WHERE left(periode, 4)::int BETWEEN $1 AND $2 AND periode <= '${perG}' GROUP BY 1, 2, 3`);
    D.einnahmen = {}; for (const r of k) { const y = (D.einnahmen[r.j] = D.einnahmen[r.j] || {}); const a = (y[r.s] = y[r.s] || leer12()); a[r.m - 1] = (a[r.m - 1] || 0) + r.u; }
  }
  if (w.sec_kst || w.sec_wirt) {
    const k = await q(`SELECT left(periode, 4)::int AS j, right(periode, 2)::int AS m, kostenstelle AS k, ist::float AS ist FROM kostenstelle_wert WHERE left(periode, 4)::int BETWEEN $1 AND $2 AND periode <= '${perG}' AND ist IS NOT NULL AND (kostenstelle = ANY($3) OR $4)`, kstArgs);
    D.kosten = {}; for (const r of k) ((D.kosten[r.j] = D.kosten[r.j] || {})[r.k] = (D.kosten[r.j][r.k] || leer12()))[r.m - 1] = r.ist;
    if (w.sec_kst) {
      // Budget: Plan aus SAP, wenn alle 12 Monate geplant sind, sonst Budget von Hand (wie im Dashboard)
      const b = await q(`WITH pl AS (SELECT left(periode, 4)::int AS j, kostenstelle AS k, sum(plan)::float AS plan, count(plan)::int AS n FROM kostenstelle_wert
          WHERE left(periode, 4)::int BETWEEN $1 AND $2 AND (kostenstelle = ANY($3) OR $4) GROUP BY 1, 2), -- Budget: ganzes Jahr
        ha AS (SELECT jahr AS j, kostenstelle AS k, budget::float AS hand FROM kostenstelle_budget WHERE jahr BETWEEN $1 AND $2 AND (kostenstelle = ANY($3) OR $4))
        SELECT coalesce(pl.j, ha.j) AS j, coalesce(pl.k, ha.k) AS k, CASE WHEN pl.n = 12 THEN pl.plan ELSE ha.hand END AS b FROM pl FULL JOIN ha ON ha.j = pl.j AND ha.k = pl.k`, kstArgs);
      D.budget = {}; for (const r of b) if (r.b != null) (D.budget[r.j] = D.budget[r.j] || {})[r.k] = r.b;
    }
  }
  const rSicht = '(r.kostenstelle = ANY($3) OR (r.kostenstelle IS NULL AND $4))';
  if (w.sec_rechnungen) {
    const m = await q(`SELECT extract(year FROM coalesce(r.datum, r.faellig))::int AS j, extract(month FROM coalesce(r.datum, r.faellig))::int AS m, count(*)::int AS n, sum(r.betrag_brutto)::float AS s
      FROM rechnung r WHERE coalesce(r.datum, r.faellig) ${zeitG} AND r.status <> 'abgelehnt' AND ${rSicht} GROUP BY 1, 2`, kstArgs);
    const ab = await q(`SELECT extract(year FROM coalesce(r.datum, r.faellig))::int AS j, count(*)::int AS n FROM rechnung r WHERE coalesce(r.datum, r.faellig) ${zeitG} AND r.status = 'abgelehnt' AND ${rSicht} GROUP BY 1`, kstArgs);
    const li = await q(`SELECT extract(year FROM coalesce(r.datum, r.faellig))::int AS j, l.name AS n, sum(r.betrag_brutto)::float AS s FROM rechnung r JOIN lieferant l ON l.id = r.lieferant_id
      WHERE coalesce(r.datum, r.faellig) ${zeitG} AND r.status <> 'abgelehnt' AND ${rSicht} GROUP BY 1, 2`, kstArgs);
    const ks = await q(`SELECT extract(year FROM coalesce(r.datum, r.faellig))::int AS j, r.kostenstelle AS k, sum(r.betrag_brutto)::float AS s FROM rechnung r
      WHERE coalesce(r.datum, r.faellig) ${zeitG} AND r.status <> 'abgelehnt' AND r.kostenstelle IS NOT NULL AND ${rSicht} GROUP BY 1, 2`, kstArgs);
    D.rechnungen = {};
    const R = (j) => (D.rechnungen[j] = D.rechnungen[j] || { anzahl: leer12(), summe: leer12(), abgelehnt: 0, lief: {}, kst: {} });
    for (const r of m) { R(r.j).anzahl[r.m - 1] = r.n; R(r.j).summe[r.m - 1] = r.s; }
    for (const r of ab) R(r.j).abgelehnt = r.n; for (const r of li) R(r.j).lief[r.n] = r.s; for (const r of ks) R(r.j).kst[r.k] = r.s;
  }
  if (w.bezahlen || w.sec_rechnungen) { // bezahlt = an die Stadtwerke übergeben (Zahlliste); pünktlich = bis zur Fälligkeit
    const z = await q(`SELECT extract(year FROM e.zeit AT TIME ZONE 'Europe/Berlin')::int AS j, count(*)::int AS n,
        count(*) FILTER (WHERE (e.zeit AT TIME ZONE 'Europe/Berlin')::date <= r.faellig)::int AS p,
        coalesce(sum(r.betrag_brutto * r.skonto_prozent / 100) FILTER (WHERE r.skonto_prozent > 0 AND r.skonto_bis IS NOT NULL AND (e.zeit AT TIME ZONE 'Europe/Berlin')::date <= r.skonto_bis), 0)::float AS g,
        coalesce(sum(r.betrag_brutto * r.skonto_prozent / 100) FILTER (WHERE r.skonto_prozent > 0 AND r.skonto_bis IS NOT NULL AND (e.zeit AT TIME ZONE 'Europe/Berlin')::date > r.skonto_bis), 0)::float AS v
      FROM rechnung r JOIN export_lauf e ON e.id = r.exportiert_zahlung WHERE (e.zeit AT TIME ZONE 'Europe/Berlin')::date ${zeitG} AND ${rSicht} GROUP BY 1`, kstArgs);
    D.zahlungen = {}; for (const r of z) D.zahlungen[r.j] = { anzahl: r.n, puenktlich: r.p, skontoGenutzt: Math.round(r.g * 100) / 100, skontoEntgangen: Math.round(r.v * 100) / 100 };
  }
  if (w.sec_ford) {
    const f = await q(`SELECT extract(year FROM seit)::int AS j, count(*)::int AS n, sum(betrag)::float AS s, count(erinnert_am)::int AS e, count(gemahnt_am)::int AS g FROM forderung WHERE seit ${zeitG} GROUP BY 1`);
    D.forderungen = {}; for (const r of f) D.forderungen[r.j] = { anzahl: r.n, summe: r.s, erinnert: r.e, gemahnt: r.g };
  }
  if (w.sec_preise) { // letzter Preis je Jahr; ohne Kostenstelle nur für Personen mit allen Kostenstellen (wie bei den Lieferantenpreisen)
    const pr = await q(`SELECT DISTINCT ON (lieferant, artikel, j) lieferant, artikel, einheit, cent, kostenstelle, extract(year FROM datum)::int AS j, preis::float AS preis
      FROM lieferantenpreis_verlauf WHERE datum ${zeit0} AND (kostenstelle = ANY($3) OR (kostenstelle IS NULL AND $4)) ORDER BY lieferant, artikel, j, datum DESC`, kstArgs);
    const m = new Map(); for (const r of pr) { const k = r.lieferant + '\u0000' + r.artikel; if (!m.has(k)) m.set(k, { lieferant: r.lieferant, artikel: r.artikel, einheit: r.einheit, cent: r.cent, kst: r.kostenstelle || '', werte: {} }); m.get(k).werte[r.j] = r.preis; }
    D.preise = [...m.values()];
  }
  if (w.sec_wirt) {
    const medien = [...(kst.includes('Energie') || !w.kst ? ['gas', 'strom'] : []), ...(kst.includes('Wasser/Abwasser') || !w.kst ? ['wasser'] : [])];
    const v = await q(`SELECT left(periode, 4)::int AS j, right(periode, 2)::int AS m, medium, menge::float AS menge FROM verbrauch WHERE left(periode, 4)::int BETWEEN $1 AND $2 AND periode <= '${perG}' AND medium = ANY($3)`, [...p, medien]);
    D.verbrauch = {}; for (const r of v) ((D.verbrauch[r.j] = D.verbrauch[r.j] || {})[r.medium] = (D.verbrauch[r.j][r.medium] || leer12()))[r.m - 1] = r.menge;
  }
  if (w.sec_chemie) {
    const c = await q(`SELECT extract(year FROM b.bestellt_am AT TIME ZONE 'Europe/Berlin')::int AS j, b.artikel, a.einheit, sum(b.menge)::float AS menge FROM chemie_bestellung b JOIN chemie_artikel a ON a.name = b.artikel
      WHERE a.kat = 'Chemie' AND (b.bestellt_am AT TIME ZONE 'Europe/Berlin')::date ${zeitG} GROUP BY 1, 2, 3`);
    D.chemie = {}; for (const r of c) (D.chemie[r.j] = D.chemie[r.j] || []).push({ artikel: r.artikel, einheit: r.einheit, menge: r.menge });
  }
  if (w.sec_kasse) {
    const k = await q(`WITH d AS (SELECT datum, sum(bar_differenz) AS diff, sum(umsatz_karte) AS karte, sum(umsatz) FILTER (WHERE umsatz_karte IS NOT NULL) AS mit FROM kasse_tag WHERE datum ${zeitG} GROUP BY datum)
      SELECT extract(year FROM datum)::int AS j, count(*)::int AS t, count(diff)::int AS mitDiff, count(*) FILTER (WHERE diff IS NOT NULL AND diff <> 0)::int AS dt, coalesce(sum(abs(diff)), 0)::float AS ds,
        CASE WHEN sum(mit) > 0 THEN (sum(karte) / sum(mit))::float END AS ka FROM d GROUP BY 1`);
    D.kasse = {}; for (const r of k) D.kasse[r.j] = { tage: r.t, diffTage: r.mitdiff ? r.dt : null, diffSumme: r.mitdiff ? r.ds : null, karte: r.ka }; // ohne Kassenabschluss-Differenzen: „keine Daten“
  }
  if (w.sec_zuschuss) {
    const z = await q(`SELECT z.jahr AS j, z.bewilligt::float AS b, (z.abgerufen_vorher + coalesce((SELECT sum(betrag) FROM zuschuss_rate r WHERE r.jahr = z.jahr AND r.status <> 'geplant'), 0))::float AS a
      FROM zuschuss_jahr z WHERE z.jahr BETWEEN $1 AND $2`);
    D.zuschuss = {}; for (const r of z) D.zuschuss[r.j] = { bewilligt: r.b, abgerufen: r.a };
  }
  return D;
}
Object.assign(routen, {
  'GET /api/statistik': async (req, res, u) => {
    const kstAlle = await alleKostenstellen(pool), w = wirksam(u, await ladeRechte(pool), kstAlle), kst = w.kst || kstAlle;
    if (!w.statistik) return fehler(res, 403, 'Dafür fehlt der Haken „Statistik“.');
    const url = new URL(req.url, 'http://x'), von = Number(url.searchParams.get('von')), bis = Number(url.searchParams.get('bis'));
    if (!Number.isInteger(von) || !Number.isInteger(bis) || von < 2000 || bis > 2100 || von > bis || bis - von > 9) return fehler(res, 400, 'Bitte einen Zeitraum von höchstens 10 Jahren wählen.');
    antwort(res, 200, await statistikLaden(w, kst, von, bis));
  },
});
const OEFFENTLICH = new Set(['GET /', 'POST /api/anmelden', 'POST /api/abmelden']);

const server = http.createServer(async (req, res) => {
  const pfad = new URL(req.url, 'http://x').pathname, schluessel = `${req.method} ${pfad}`, { h, arg } = routeFinden(schluessel);
  try {
    if (!h) return fehler(res, 404, 'Nicht gefunden.');
    let u = null;
    if (!OEFFENTLICH.has(schluessel)) { u = await sitzungPruefen(req); if (!u) return fehler(res, 401, 'Bitte anmelden.', { 'Set-Cookie': cookie('', 0) }); }
    await h(req, res, u, ...arg);
  } catch (e) {
    if (e.code && typeof e.code === 'number') return fehler(res, e.code, e.message);
    console.error(new Date().toISOString(), schluessel, e);
    if (!res.headersSent) fehler(res, 500, 'Interner Fehler.');
  }
});
// Abgelaufene Sitzungen regelmäßig löschen
setInterval(() => pool.query('DELETE FROM sitzung WHERE ablauf < now()').catch(() => {}), 10 * 60000).unref();
if (require.main === module) server.listen(CFG.port, () => console.log(`Schwimmbad-Dashboard läuft auf Port ${CFG.port}`));
module.exports = { server, pool, pwHash, pwPruefen, wirksam, ladeRechte };
