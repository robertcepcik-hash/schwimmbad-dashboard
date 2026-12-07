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
