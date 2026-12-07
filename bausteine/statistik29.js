
  // ---------- Statistik (v29): mehrere Jahre, alle Bereiche, Drucken / Excel / CSV ----------
  // Regeln: nur Themen mit Haken, nur freigegebene Kostenstellen. Fehlt etwas: „keine Daten“, nie ein Ersatzwert.
  const ST_STD_JAHRE = 5, ST_MAX_JAHRE = 10;
  const ST_AUS_KEY = 'sb-statistik-aus';
  const UIS = {von: 0, bis: 0};
  let ST_SERVER = null, ST_LADEN = null;
  const stAus = () => { try { return new Set(JSON.parse(store.get(ST_AUS_KEY) || '[]')); } catch (e) { return new Set(); } };
  const stSumme = (a) => (Array.isArray(a) && a.some((x) => x != null) ? a.reduce((s, x) => s + (x || 0), 0) : null);
  const stTeil = (a, bis) => (Array.isArray(a) ? stSumme(a.slice(0, bis)) : null); // Summe der ersten „bis“ Monate
  const stZufall = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); }; // fest, damit die Demo immer gleich aussieht
  const stRund = (x, s = 10) => Math.round(x / s) * s;

  // Demo: erfundene Vorjahre, laufendes Jahr und Vorjahr wie im übrigen Dashboard (BESUCHER_26/25, Kostenstellen, ERLOESE, Preise)
  function statistikDemo() {
    const J = Number(TODAY.slice(0, 4)), jahre = [J - 4, J - 3, J - 2, J - 1, J], bm = BESUCHER_26.length; // Daten bis Oktober
    const gf = {[J - 4]: .84, [J - 3]: .9, [J - 2]: .96}; // Entwicklung der Gäste gegenüber dem Vorjahr (erfunden)
    const gaeste = {}, tage = {};
    for (const y of jahre) {
      gaeste[y] = MONATE.map((_, i) => y === J ? (BESUCHER_26[i] ?? null) : y === J - 1 ? BESUCHER_25[i] : stRund(BESUCHER_25[i] * gf[y] * (.97 + stZufall(y * 13 + i) * .06)));
      tage[y] = gaeste[y].map((g, i) => (g == null ? null : monatTage(y, i)));
    }
    const WT = [.86, .9, .92, .95, 1.02, 1.23, 1.12]; // Mo–So, erfundenes Muster
    const wochentag = Object.fromEntries(jahre.map((y) => { const s = stSumme(gaeste[y]), t = stSumme(tage[y]); return [y, t ? WT.map((w) => Math.round(s / t * w)) : null]; }));
    // Einnahmen je Bereich: Jahr und Vorjahr aus ERLOESE (bis Oktober), auf Monate nach Gästen verteilt; ältere Jahre nach Gästen und Preisstand (erfunden)
    const anteil = (y) => { const s = stSumme(gaeste[y]); return gaeste[y].map((g) => (g == null ? null : g / s)); };
    const s10 = (y) => stTeil(gaeste[y], bm);
    const einnahmen = {};
    for (const y of jahre) {
      einnahmen[y] = {};
      for (const [name, ist, vj] of ERLOESE) {
        const voll = y === J ? ist : y === J - 1 ? vj * stSumme(gaeste[y]) / s10(y) : vj * stSumme(gaeste[J - 1]) / s10(J - 1) * stSumme(gaeste[y]) / stSumme(gaeste[J - 1]) * Math.pow(.97, J - 1 - y);
        const a = anteil(y), basis = y === J ? s10(y) / stSumme(gaeste[y]) : 1;
        einnahmen[y][name] = a.map((x) => (x == null ? null : Math.round(voll * x / basis / 10) * 10));
      }
    }
    const karte = {[J - 4]: .38, [J - 3]: .44, [J - 2]: .51, [J - 1]: .57, [J]: .62};
    // Kosten je Kostenstelle und Monat: wie monatsDaten (Jahr und Vorjahr), ältere Jahre mit erfundenen Faktoren
    const KF = {Energie: {[J - 4]: 1.1, [J - 3]: 1.28, [J - 2]: 1.08}, Personal: {[J - 4]: .89, [J - 3]: .93, [J - 2]: .97}};
    const kosten = {}, budget = {};
    for (const y of jahre) { kosten[y] = {}; budget[y] = {}; }
    for (const k of S.kst) {
      const w = KST_SAISON[k.name] || Array(10).fill(10), ws = w.reduce((a, b) => a + b, 0), w12 = [...w, w[9], w[0]];
      const vj = w12.map((x, i) => Math.round(k.vj * x / ws * (i < 10 ? (0.96 + ((i * 37) % 9) / 100) : 1) / 100) * 100);
      kosten[J][k.name] = MONATE.map((_, i) => (i < 10 ? Math.round(k.ist * w[i] / ws / 100) * 100 : null));
      kosten[J - 1][k.name] = vj;
      for (const y of [J - 4, J - 3, J - 2]) { const f = (KF[k.name] || {})[y] || {[J - 4]: .92, [J - 3]: .95, [J - 2]: .98}[y]; kosten[y][k.name] = vj.map((x) => Math.round(x * f / 100) * 100); }
      for (const y of jahre) budget[y][k.name] = y === J ? k.budget : Math.round(stSumme(kosten[y][k.name]) * (1.01 + stZufall(y + k.name.length) * .05) / 1000) * 1000;
    }
    // Rechnungen: Sachkosten ohne Personal laufen über Rechnungen (erfundene Aufteilung je Lieferant)
    const liefJeKst = {};
    for (const r of [...S.rechnungen, ...S.paidList, ...S.preise.map((p) => ({lieferant: p.lieferant, kst: p.kst || bekannteLieferanten().get(p.lieferant)}))]) if (r.kst && r.kst !== 'Personal') (liefJeKst[r.kst] = liefJeKst[r.kst] || new Set()).add(r.lieferant);
    const rechnungen = {};
    for (const y of jahre) {
      const anzahl = MONATE.map(() => 0), summe = MONATE.map(() => 0), lief = {}, kst = {}; let leer = true;
      for (const [name, arr] of Object.entries(kosten[y])) {
        if (name === 'Personal' || !darf.kstSehen(name)) continue; // wie auf dem Server: nur freigegebene Kostenstellen
        const ls = [...(liefJeKst[name] || [])].sort(); if (!ls.length) continue;
        arr.forEach((x, i) => { if (x == null) return; leer = false; const b = Math.round(x * .9); summe[i] += b; anzahl[i] += Math.max(1, Math.round(b / 1650));
          kst[name] = (kst[name] || 0) + b; ls.forEach((l, j) => { const t = Math.round(b * (j === 0 ? .55 : .45 / (ls.length - 1 || 1))); lief[l] = (lief[l] || 0) + (ls.length === 1 ? b : t); }); });
      }
      const n = stSumme(anzahl), monat = MONATE.map((_, i) => Object.values(kosten[y]).some((a) => a[i] != null));
      rechnungen[y] = leer ? null : {anzahl: anzahl.map((x, i) => (monat[i] ? x : null)), summe: summe.map((x, i) => (monat[i] ? x : null)),
        abgelehnt: Math.round(n * (.012 + stZufall(y) * .01)), lief, kst};
    }
    const zahlungen = Object.fromEntries(jahre.map((y, k) => { const n = rechnungen[y] ? stSumme(rechnungen[y].anzahl) : 0;
      return [y, {anzahl: n, puenktlich: Math.round(n * [.88, .9, .93, .95, .97][k]), skontoGenutzt: Math.round(n * [2.1, 2.6, 3.4, 3.9, 4.3][k]) * 10, skontoEntgangen: Math.round(n * [1.6, 1.3, .9, .6, .35][k]) * 10}]; }));
    const forderungen = Object.fromEntries(jahre.map((y, k) => [y, {anzahl: [41, 44, 39, 46, 38][k], summe: [52300, 56900, 51200, 60400, 48700][k], erinnert: [12, 14, 11, 13, 9][k], gemahnt: [5, 6, 4, 5, 3][k]}]));
    // Preise: Vorjahr = „alt“, laufendes Jahr = „neu“, davor rückwärts mit erfundener Teuerung je Produkt
    const preise = S.preise.map((p, n) => { const r = Math.max(.01, Math.min(.12, (p.neu / p.alt - 1) * .7 + .01)), werte = {};
      for (const y of jahre) werte[y] = y === J ? p.neu : y === J - 1 ? p.alt : Math.round(p.alt / Math.pow(1 + r * (.8 + stZufall(n * 7 + y) * .4), J - 1 - y) * 10000) / 10000;
      return {lieferant: p.lieferant, artikel: p.artikel, einheit: p.einheit, cent: !!p.cent, kst: p.kst || bekannteLieferanten().get(p.lieferant) || '', werte}; });
    // Verbrauch: Oktober-Werte aus MEDIEN je Gast, Gas nach Jahreszeit (erfunden)
    const okt = BESUCHER_26[9], ES = KST_SAISON.Energie, ES12 = [...ES, ES[9], ES[0]];
    const verbrauch = {};
    for (const y of jahre) { verbrauch[y] = {};
      const wf = {[J - 4]: 1.09, [J - 3]: 1.05, [J - 2]: .98, [J - 1]: 1.02, [J]: .96}[y], sf = {[J - 4]: 1.07, [J - 3]: 1.05, [J - 2]: 1.03, [J - 1]: 1.01, [J]: 1}[y]; // Witterung und Sparmaßnahmen (erfunden)
      for (const m of MEDIEN.filter((x) => x.menge)) verbrauch[y][m.key] = gaeste[y].map((g, i) => (g == null ? null : Math.round(m.key === 'gas' ? m.menge * ES12[i] / ES[9] * wf * (.97 + stZufall(y * 3 + i) * .06)
        : m.key === 'strom' ? m.menge * Math.pow(g / okt, .3) * sf : m.menge * g / okt * sf))); }
    const chemie = Object.fromEntries(jahre.map((y) => [y, S.chem.filter((c) => c.kat === 'Chemie' && c.vj).map((c, n) => ({artikel: c.name, einheit: c.einheit, menge: Math.round(stSumme(gaeste[y]) / 1000 * c.vj * (1.04 - (y - J + 4) * .012) * (.97 + stZufall(n + y) * .06) * 10) / 10}))]));
    const kasse = Object.fromEntries(jahre.map((y, k) => [y, {tage: stSumme(tage[y]), diffTage: [14, 11, 9, 8, 5][k], diffSumme: [412.3, 286.9, 231.5, 198.2, 96.4][k], karte: karte[y]}]));
    const zuschuss = Object.fromEntries(jahre.map((y, k) => [y, y === J ? {bewilligt: ZU_BEWILLIGT, abgerufen: zuschussStand().abgerufen} : {bewilligt: [960000, 1010000, 1060000, 1100000][k], abgerufen: [951000, 1004000, 1057500, 1098000][k]}]));
    return {quelle: 'demo', J, jahre, bisMonat: bm, gaeste, tage, wochentag, einnahmen, kosten, budget, rechnungen, zahlungen, forderungen, preise, verbrauch, chemie, kasse, zuschuss};
  }
  // Verträge (beide Modi, aus den geladenen Verträgen): Betrag je Jahr anteilig nach Monaten der Laufzeit
  function vertragJahre(jahre) {
    const out = {};
    for (const y of jahre) out[y] = {summe: {}, fehlt: {}, anzahl: 0, kuendigungen: 0, folge: 0};
    for (const v of S.vertraege.filter(vertragSichtbar)) {
      const f = vertragFristen(v), bis = v.nachfolger ? (v.ende || f.ende) : f.ende; if (!istDatum(v.beginn)) continue;
      for (const y of jahre) {
        const a = v.beginn > `${y}-01-01` ? v.beginn : `${y}-01-01`, e = bis && bis < `${y}-12-31` ? bis : `${y}-12-31`; if (a > e) continue;
        // Codex v29 Nr. 4: je Kalendermonat 1/12 des Jahresbetrags, angebrochene Monate nach Tagen dieses Monats
        let anteil = 0;
        for (let m = 0; m < 12; m++) { const ms = `${y}-${String(m + 1).padStart(2, '0')}-01`, me = addDays(addMonate(ms, 1), -1), x = a > ms ? a : ms, z = e < me ? e : me;
          if (x <= z) anteil += (diffDays(x, z) + 1) / (diffDays(ms, me) + 1) / 12; }
        // Codex v29 Nr. 5: fehlender oder unbestätigter Betrag ist kein 0 €, sondern macht die Summe unvollständig
        const roh = v.betragJahr, b = Number(roh), fehlt = roh == null || roh === '' || !Number.isFinite(b) || (b === 0 && (v.unsicher || []).includes('betragJahr'));
        if (fehlt) out[y].fehlt[v.art] = (out[y].fehlt[v.art] || 0) + 1;
        else out[y].summe[v.art] = Math.round(((out[y].summe[v.art] || 0) + b * anteil) * 100) / 100;
        out[y].anzahl++;
        if (v.vorgaenger && v.beginn.slice(0, 4) === String(y)) out[y].folge++;
      }
    }
    for (const s of S.schreiben.filter(schreibenSichtbar)) if (s.art === 'kuendigung' && (s.status === 'versendet') && out[Number((s.versendetAm || s.datum || '').slice(0, 4))]) out[Number((s.versendetAm || s.datum).slice(0, 4))].kuendigungen++;
    return out;
  }
  // ---------- Themen ----------
  const ZELLE = {eur: (x) => eur.format(x), eur2: (x) => eur2.format(x), int: (x) => int.format(Math.round(x)), pct: (x) => pct1.format(x), dpct: (x) => signPct(x), dec1: (x) => dec1.format(x), dec2: (x) => dec2.format(x)};
  const zFmt = (c) => (c == null || (typeof c === 'object' && c.v == null) ? 'keine Daten' : typeof c === 'object' ? (Number.isFinite(c.v) ? (ZELLE[c.f] || String)(c.v) : 'keine Daten') : String(c));
  const zv = (v, f) => ({v: v == null || !Number.isFinite(v) ? null : v, f});
  const veraend = (a, b) => (a != null && b ? a / b - 1 : null);
  // Codex v29 Nr. 2: im laufenden Jahr zählen alle Monatsreihen nur bis zum letzten vollständigen Monat (dieselbe Grenze wie die Beschriftung „bis …“)
  function statistikKappen(D) {
    const J = D.J, bm = D.bisMonat; if (!(bm < 12)) return D;
    const cut = (a) => (Array.isArray(a) ? a.map((x, i) => (i < bm ? x : null)) : a);
    const jahr = (o, f) => (o && o[J] ? {...o, [J]: f(o[J])} : o);
    const jeName = (x) => Object.fromEntries(Object.entries(x).map(([k, a]) => [k, cut(a)]));
    return {...D, gaeste: jahr(D.gaeste, cut), tage: jahr(D.tage, cut), einnahmen: jahr(D.einnahmen, jeName), kosten: jahr(D.kosten, jeName), verbrauch: jahr(D.verbrauch, jeName),
      rechnungen: jahr(D.rechnungen, (r) => (r ? {...r, anzahl: cut(r.anzahl), summe: cut(r.summe)} : r))};
  }
  function statistikThemen(D) {
    if (!UIS.bis) { UIS.bis = D.J; UIS.von = D.J - ST_STD_JAHRE + 1; }
    D = statistikKappen(D);
    const W = wirk(), Y = D.jahre.filter((y) => y >= UIS.von && y <= UIS.bis), J = D.J, bm = D.bisMonat;
    if (!Y.length) return [];
    const lab = (y) => (y === J && bm < 12 ? (bm ? `${y} (bis ${MONATE[bm - 1]}.)` : `${y} (laufend)`) : String(y));
    const jahrWert = (arr) => (arr ? stSumme(arr) : null);
    // Vergleich zum Vorjahr; laufendes Jahr nur mit denselben Monaten des Vorjahres
    // Codex v29 Nr. 2: endet ein Thema im laufenden Jahr früher (z. B. Kosten bis Sep.), vergleicht es nur diese Monate
    const bisT = (a) => { if (!Array.isArray(a)) return 0; let t = 0; a.forEach((x, i) => { if (x != null) t = i + 1; }); return t; };
    const vglArr = (get, y) => { const a = get(y), b = get(y - 1); if (!a || !b) return null; const t = y === J ? Math.min(bm, bisT(a)) : 12; return t < 12 ? veraend(stTeil(a, t), stTeil(b, t)) : veraend(stSumme(a), stSumme(b)); };
    const stand = (a, name) => { if (!Y.includes(J) || !a) return ''; const t = bisT(a); return t && t < bm ? ` · ${J}: ${name} nur bis ${MONATE_LANG[t - 1]} eingelesen, Vergleich mit denselben Monaten` : ''; };
    const kopfJ = (erste, ...rest) => [erste, ...Y.map(lab), ...rest];
    const zahlIdx = (n) => Array.from({length: n}, (_, i) => i + 1);
    const T = [];
    const kstOk = (k) => darf.kstSehen(k);
    const gOk = W.sec_besucher || W.sec_einnahmen || W.sec_wirt || W.sec_kasse; // wie auf dem Server: Gäste nur mit einem dieser Haken
    const gSum = (y) => (gOk && D.gaeste && D.gaeste[y] ? jahrWert(D.gaeste[y]) : null); // Codex v29 Nr. 1
    // 1 Badegäste
    if (W.sec_besucher && D.gaeste) {
      const zeilen = [['Gäste', ...Y.map((y) => zv(gSum(y), 'int'))], ['Öffnungstage', ...Y.map((y) => zv(jahrWert(D.tage[y]), 'int'))],
        ['Gäste je Öffnungstag', ...Y.map((y) => zv(gSum(y) && jahrWert(D.tage[y]) ? gSum(y) / jahrWert(D.tage[y]) : null, 'int'))],
        ['Veränderung zum Vorjahr', ...Y.map((y) => zv(vglArr((j) => D.gaeste[j], y), 'dpct'))]];
      const ly = Y[Y.length - 1], vy = Y[Y.length - 2];
      const gm = (y) => (D.gaeste[y] || []).map((g, i) => ({g, i})).filter((x) => x.g != null);
      const top = gm(ly).length ? gm(ly).reduce((a, x) => (x.g > a.g ? x : a)) : null, low = gm(ly).length ? gm(ly).reduce((a, x) => (x.g < a.g ? x : a)) : null;
      T.push({key: 'gaeste', titel: 'Badegäste', sub: 'aus den Kassentagen',
        kacheln: [[`Gäste ${lab(ly)}`, zv(gSum(ly), 'int'), vglArr((j) => D.gaeste[j], ly)], [`Gäste ${vy ?? ''}`, zv(vy ? gSum(vy) : null, 'int')],
          ['Gäste je Öffnungstag', zv(gSum(ly) && jahrWert(D.tage[ly]) ? gSum(ly) / jahrWert(D.tage[ly]) : null, 'int')], ['Stärkster Monat', top ? `${MONATE_LANG[top.i]} · ${int.format(top.g)}` : 'keine Daten'],
          ['Schwächster Monat', low ? `${MONATE_LANG[low.i]} · ${int.format(low.g)}` : 'keine Daten']],
        chart: {typ: 'linien', titel: 'Gäste je Monat', labels: MONATE, reihen: Y.map((y) => ({name: lab(y), werte: D.gaeste[y] || []})), fmt: 'int'},
        tabellen: [{titel: 'Gäste je Jahr', kopf: kopfJ('Kennzahl'), zeilen, zahl: zahlIdx(Y.length)},
          {titel: 'Gäste je Monat', kopf: kopfJ('Monat'), zeilen: MONATE_LANG.map((m, i) => [m, ...Y.map((y) => zv((D.gaeste[y] || [])[i], 'int'))]), zahl: zahlIdx(Y.length)},
          ...(D.wochentag ? [{titel: 'Durchschnitt je Wochentag', kopf: kopfJ('Wochentag'), zeilen: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'].map((t, i) => [t, ...Y.map((y) => zv(D.wochentag[y] ? D.wochentag[y][i] : null, 'int'))]), zahl: zahlIdx(Y.length)}] : [])]});
    }
    // 2 Einnahmen
    if (W.sec_einnahmen && D.einnahmen) {
      const bereiche = [...new Set(Y.flatMap((y) => Object.keys(D.einnahmen[y] || {})))];
      const eSum = (y) => (D.einnahmen[y] && Object.keys(D.einnahmen[y]).length ? MONATE.map((_, i) => { const v = Object.values(D.einnahmen[y]).map((a) => a[i]); return v.some((x) => x != null) ? v.reduce((s, x) => s + (x || 0), 0) : null; }) : null);
      const zeilen = [...bereiche.map((b) => [b, ...Y.map((y) => zv(jahrWert((D.einnahmen[y] || {})[b]), 'eur'))]),
        ['Summe', ...Y.map((y) => zv(jahrWert(eSum(y)), 'eur'))], ['Veränderung zum Vorjahr', ...Y.map((y) => zv(vglArr(eSum, y), 'dpct'))],
        ...(W.sec_besucher ? [['Einnahme je Gast', ...Y.map((y) => zv(jahrWert(eSum(y)) && gSum(y) ? jahrWert(eSum(y)) / gSum(y) : null, 'eur2'))]] : []),
        ...(W.sec_kasse && D.kasse ? [['Anteil Kartenzahlung (Kasse)', ...Y.map((y) => zv(D.kasse[y] ? D.kasse[y].karte : null, 'pct'))]] : [])];
      const ly = Y[Y.length - 1];
      T.push({key: 'einnahmen', titel: 'Einnahmen', sub: 'Kasse je Bereich und Erlöse außerhalb der Kasse' + stand(eSum(J), 'Einnahmen'),
        kacheln: [[`Einnahmen ${lab(ly)}`, zv(jahrWert(eSum(ly)), 'eur'), vglArr(eSum, ly)], ...(W.sec_besucher ? [['Einnahme je Gast', zv(jahrWert(eSum(ly)) && gSum(ly) ? jahrWert(eSum(ly)) / gSum(ly) : null, 'eur2')]] : [])],
        chart: {typ: 'balken', titel: 'Einnahmen je Jahr', labels: Y.map(lab), reihen: [{name: 'Einnahmen', werte: Y.map((y) => jahrWert(eSum(y)))}], fmt: 'eur', teilLetzt: Y[Y.length - 1] === J && bm < 12},
        tabellen: [{titel: 'Einnahmen je Bereich', kopf: kopfJ('Bereich'), zeilen, zahl: zahlIdx(Y.length)}]});
    }
    // 3 Kosten
    if ((W.sec_kst || W.sec_wirt) && D.kosten) {
      const ks = KST.filter((k) => kstOk(k) && Y.some((y) => (D.kosten[y] || {})[k]));
      const kSum = (y) => (D.kosten[y] ? MONATE.map((_, i) => { const v = ks.map((k) => ((D.kosten[y][k] || [])[i])); return v.some((x) => x != null) ? v.reduce((s, x) => s + (x || 0), 0) : null; }) : null);
      const zeilen = [...ks.map((k) => [k, ...Y.map((y) => zv(jahrWert((D.kosten[y] || {})[k]), 'eur'))]), ['Summe', ...Y.map((y) => zv(jahrWert(kSum(y)), 'eur'))],
        ['Veränderung zum Vorjahr', ...Y.map((y) => zv(vglArr(kSum, y), 'dpct'))]];
      if (W.sec_wirt && (W.sec_besucher || W.sec_wirt)) zeilen.push(['Kosten je Badegast', ...Y.map((y) => zv(jahrWert(kSum(y)) && gSum(y) ? jahrWert(kSum(y)) / gSum(y) : null, 'eur2'))]);
      const tab = [{titel: 'Kosten je Kostenstelle (Ist laut SAP)', kopf: kopfJ('Kostenstelle'), zeilen, zahl: zahlIdx(Y.length)}];
      // Codex v29 Nr. 3: Kostenstellen mit Ist, aber ohne Budget (sobald für das Jahr überhaupt Budgets vorliegen)
      const budgetFehlt = (y) => (D.budget && D.budget[y] && ks.some((k) => D.budget[y][k] != null) ? ks.filter((k) => D.budget[y][k] == null && jahrWert((D.kosten[y] || {})[k]) != null) : []);
      if (W.sec_kst && D.budget) tab.push({titel: 'Budget gegen Ist', kopf: kopfJ('Kennzahl'), zahl: zahlIdx(Y.length), zeilen: [
        ['Budget', ...Y.map((y) => { const f = budgetFehlt(y); return f.length ? `unvollständig – Budget fehlt für: ${f.join(', ')}` : zv(D.budget[y] && ks.some((k) => D.budget[y][k] != null) ? ks.reduce((s, k) => s + D.budget[y][k], 0) : null, 'eur'); })],
        ['Ist', ...Y.map((y) => zv(jahrWert(kSum(y)), 'eur'))],
        ['Ist in % vom Budget', ...Y.map((y) => { if (budgetFehlt(y).length) return 'unvollständig'; const b = D.budget[y] ? ks.reduce((s, k) => s + (D.budget[y][k] || 0), 0) : 0; return zv(b && jahrWert(kSum(y)) != null ? jahrWert(kSum(y)) / b : null, 'pct'); })]]});
      // Zuschussbedarf nur, wenn alle Kostenstellen sichtbar sind (sonst wäre die Summe unvollständig)
      if (!W.kst && W.sec_einnahmen && D.einnahmen) tab.push({titel: 'Zuschussbedarf (Kosten minus Einnahmen)', kopf: kopfJ('Kennzahl'), zahl: zahlIdx(Y.length), zeilen: [
        ['Zuschussbedarf', ...Y.map((y) => { const e = D.einnahmen[y] ? stSumme(Object.values(D.einnahmen[y]).map(stSumme)) : null, k = jahrWert(kSum(y)); return zv(e != null && k != null ? k - e : null, 'eur'); })]]});
      const ly = Y[Y.length - 1];
      T.push({key: 'kosten', titel: 'Kosten', sub: (W.kst ? `nur Ihre Kostenstellen: ${ks.join(', ')}` : 'alle Kostenstellen') + stand(kSum(J), 'Kosten'),
        kacheln: [[`Kosten ${lab(ly)}`, zv(jahrWert(kSum(ly)), 'eur'), vglArr(kSum, ly)], ...(W.sec_wirt ? [['Kosten je Badegast', zv(jahrWert(kSum(ly)) && gSum(ly) ? jahrWert(kSum(ly)) / gSum(ly) : null, 'eur2')]] : [])],
        chart: {typ: 'balken', titel: 'Kosten je Jahr', labels: Y.map(lab), reihen: [{name: 'Kosten', werte: Y.map((y) => jahrWert(kSum(y)))}], fmt: 'eur', teilLetzt: Y[Y.length - 1] === J && bm < 12},
        tabellen: tab});
    }
    // 4 Rechnungen
    if (W.sec_rechnungen && D.rechnungen) {
      const R = (y) => D.rechnungen[y];
      const top = (y) => Object.entries((R(y) || {}).lief || {});
      const lief = [...new Set(Y.flatMap((y) => top(y).map(([n]) => n)))].map((n) => [n, Y.reduce((s, y) => s + ((R(y) || {lief: {}}).lief[n] || 0), 0)]).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n]) => n);
      const ksR = KST.filter((k) => kstOk(k) && Y.some((y) => R(y) && R(y).kst && R(y).kst[k] != null));
      const ly = Y[Y.length - 1];
      T.push({key: 'rechnungen', titel: 'Rechnungen', sub: (W.kst ? 'nur Ihre Kostenstellen' : 'alle Eingangsrechnungen') + stand(R(J) ? R(J).summe : null, 'Rechnungen'),
        kacheln: [[`Rechnungen ${lab(ly)}`, zv(R(ly) ? jahrWert(R(ly).anzahl) : null, 'int')], [`Summe ${lab(ly)}`, zv(R(ly) ? jahrWert(R(ly).summe) : null, 'eur'), vglArr((y) => (R(y) ? R(y).summe : null), ly)]],
        chart: {typ: 'balken', titel: 'Rechnungssumme je Jahr', labels: Y.map(lab), reihen: [{name: 'Summe', werte: Y.map((y) => (R(y) ? jahrWert(R(y).summe) : null))}], fmt: 'eur', teilLetzt: Y[Y.length - 1] === J && bm < 12},
        tabellen: [{titel: 'Rechnungen je Jahr', kopf: kopfJ('Kennzahl'), zahl: zahlIdx(Y.length), zeilen: [
          ['Anzahl', ...Y.map((y) => zv(R(y) ? jahrWert(R(y).anzahl) : null, 'int'))], ['Summe', ...Y.map((y) => zv(R(y) ? jahrWert(R(y).summe) : null, 'eur'))],
          ['Durchschnitt je Rechnung', ...Y.map((y) => zv(R(y) && jahrWert(R(y).anzahl) ? jahrWert(R(y).summe) / jahrWert(R(y).anzahl) : null, 'eur'))],
          ['Veränderung Summe zum Vorjahr', ...Y.map((y) => zv(vglArr((j) => (R(j) ? R(j).summe : null), y), 'dpct'))], ['Abgelehnt', ...Y.map((y) => zv(R(y) ? R(y).abgelehnt : null, 'int'))]]},
          {titel: 'Größte Lieferanten (Summe der Rechnungen)', kopf: kopfJ('Lieferant'), zahl: zahlIdx(Y.length), zeilen: lief.map((n) => [n, ...Y.map((y) => zv(R(y) ? (R(y).lief[n] ?? null) : null, 'eur'))])},
          {titel: 'Rechnungen je Kostenstelle', kopf: kopfJ('Kostenstelle'), zahl: zahlIdx(Y.length), zeilen: ksR.map((k) => [k, ...Y.map((y) => zv(R(y) && R(y).kst ? (R(y).kst[k] ?? null) : null, 'eur'))])}]});
    }
    // 5 Zahlungen und Forderungen
    const zOk = (W.bezahlen || W.sec_rechnungen) && D.zahlungen, fOk = W.sec_ford && D.forderungen;
    if (zOk || fOk) {
      const tab = [];
      if (zOk) tab.push({titel: 'Bezahlte Rechnungen', kopf: kopfJ('Kennzahl'), zahl: zahlIdx(Y.length), zeilen: [
        ['Bezahlt (Anzahl)', ...Y.map((y) => zv(D.zahlungen[y] ? D.zahlungen[y].anzahl : null, 'int'))],
        ['Pünktlich bezahlt', ...Y.map((y) => zv(D.zahlungen[y] && D.zahlungen[y].anzahl ? D.zahlungen[y].puenktlich / D.zahlungen[y].anzahl : null, 'pct'))],
        ['Skonto genutzt', ...Y.map((y) => zv(D.zahlungen[y] ? D.zahlungen[y].skontoGenutzt : null, 'eur'))], ['Skonto entgangen', ...Y.map((y) => zv(D.zahlungen[y] ? D.zahlungen[y].skontoEntgangen : null, 'eur'))]]});
      if (fOk) tab.push({titel: 'Forderungen (Vereine, Schulen, Kunden)', kopf: kopfJ('Kennzahl'), zahl: zahlIdx(Y.length), zeilen: [
        ['Neue Forderungen', ...Y.map((y) => zv(D.forderungen[y] ? D.forderungen[y].anzahl : null, 'int'))], ['Summe', ...Y.map((y) => zv(D.forderungen[y] ? D.forderungen[y].summe : null, 'eur'))],
        ['Erinnert', ...Y.map((y) => zv(D.forderungen[y] ? D.forderungen[y].erinnert : null, 'int'))], ['Gemahnt', ...Y.map((y) => zv(D.forderungen[y] ? D.forderungen[y].gemahnt : null, 'int'))]]});
      const ly = Y[Y.length - 1], z = zOk ? D.zahlungen[ly] : null;
      T.push({key: 'zahlungen', titel: 'Zahlungen und Forderungen', sub: zOk ? 'pünktlich = bis zur Fälligkeit an die Stadtwerke übergeben' : '',
        kacheln: [...(zOk ? [['Pünktlich bezahlt', zv(z && z.anzahl ? z.puenktlich / z.anzahl : null, 'pct')], ['Skonto entgangen', zv(z ? z.skontoEntgangen : null, 'eur')]] : []),
          ...(fOk ? [['Neue Forderungen', zv(D.forderungen[ly] ? D.forderungen[ly].summe : null, 'eur')]] : [])],
        chart: zOk ? {typ: 'balken', titel: 'Pünktlich bezahlt (Anteil)', labels: Y.map(lab), reihen: [{name: 'pünktlich', werte: Y.map((y) => (D.zahlungen[y] && D.zahlungen[y].anzahl ? D.zahlungen[y].puenktlich / D.zahlungen[y].anzahl : null))}], fmt: 'pct'} : null,
        tabellen: tab});
    }
    // 6 Preise
    if (W.sec_preise && D.preise) {
      const P = D.preise.filter((p) => (p.kst ? kstOk(p.kst) : !W.kst)).map((p) => {
        const ys = Y.filter((y) => p.werte[y] != null), a = ys.length ? p.werte[ys[0]] : null, b = ys.length ? p.werte[ys[ys.length - 1]] : null, n = ys.length ? ys[ys.length - 1] - ys[0] : 0;
        return {...p, ges: a && b && n ? b / a - 1 : null, jahr: a && b && n ? Math.pow(b / a, 1 / n) - 1 : null, ys}; }).sort((x, y) => (y.ges ?? -9) - (x.ges ?? -9));
      const pf = (p) => (p.cent ? 'dec2' : 'eur2');
      T.push({key: 'preise', titel: 'Preise', sub: 'Lieferantenpreise je Produkt, Stand jeweils zum Jahresende (laufendes Jahr: heute)',
        kacheln: P.slice(0, 3).map((p) => [`${p.artikel}`, zv(p.ges, 'dpct'), null, `${p.lieferant} · ${p.jahr != null ? signPct(p.jahr) + ' je Jahr' : ''}`]),
        chart: {typ: 'linien', titel: 'Preisindex (erstes Jahr = 100) – die 5 stärksten Steigerungen', labels: Y.map(lab), reihen: P.filter((p) => p.ges != null).slice(0, 5).map((p) => ({name: p.artikel, werte: Y.map((y) => (p.werte[y] != null && p.werte[p.ys[0]] ? p.werte[y] / p.werte[p.ys[0]] * 100 : null))})), fmt: 'dec1', farbig: true},
        tabellen: [{titel: 'Preise je Produkt', kopf: kopfJ('Produkt (Lieferant, Einheit)', 'gesamt', 'je Jahr'), zahl: zahlIdx(Y.length + 2),
          zeilen: P.map((p) => [`${p.artikel} (${p.lieferant}, ${p.einheit}${p.cent ? ', in Cent' : ''})`, ...Y.map((y) => zv(p.werte[y] ?? null, pf(p))), zv(p.ges, 'dpct'), zv(p.jahr, 'dpct')])}]});
    }
    // 7 Verbrauch
    const vOk = W.sec_wirt && D.verbrauch, cOk = W.sec_chemie && D.chemie;
    if (vOk || cOk) {
      const MED = [['gas', 'Gas', 'kWh', 'Energie'], ['strom', 'Strom', 'kWh', 'Energie'], ['wasser', 'Wasser', 'm³', 'Wasser/Abwasser']].filter((m) => kstOk(m[3]));
      const vS = (y, k) => (D.verbrauch[y] ? jahrWert(D.verbrauch[y][k]) : null);
      const tab = [];
      if (vOk && MED.length) tab.push({titel: 'Verbrauch je Jahr', kopf: kopfJ('Medium'), zahl: zahlIdx(Y.length), zeilen: [
        ...MED.map(([k, n, e]) => [`${n} (${e})`, ...Y.map((y) => zv(vS(y, k), 'int'))]),
        ...MED.map(([k, n, e]) => [`${n} je Gast (${e === 'm³' ? 'Liter' : e})`, ...Y.map((y) => zv(vS(y, k) != null && gSum(y) ? vS(y, k) * (e === 'm³' ? 1000 : 1) / gSum(y) : null, 'dec1'))])]});
      if (cOk) { const arts = [...new Set(Y.flatMap((y) => (D.chemie[y] || []).map((c) => c.artikel)))];
        tab.push({titel: 'Chemie je 1.000 Gäste', kopf: kopfJ('Produkt'), zahl: zahlIdx(Y.length), zeilen: arts.map((a) => { const e = Y.map((y) => (D.chemie[y] || []).find((c) => c.artikel === a)).find(Boolean);
          return [`${a} (${e ? e.einheit : ''})`, ...Y.map((y) => { const c = (D.chemie[y] || []).find((x) => x.artikel === a); return zv(c && gSum(y) ? c.menge / gSum(y) * 1000 : null, 'dec2'); })]; })}); }
      const ly = Y[Y.length - 1];
      T.push({key: 'verbrauch', titel: 'Verbrauch', sub: 'Energie und Wasser aus der Verbrauchsdatei, Chemie aus den Bestellungen',
        kacheln: vOk ? MED.map(([k, n, e]) => [`${n} je Gast ${lab(ly)}`, zv(vS(ly, k) != null && gSum(ly) ? vS(ly, k) * (e === 'm³' ? 1000 : 1) / gSum(ly) : null, 'dec1'), null, e === 'm³' ? 'Liter' : e]) : [],
        chart: vOk && MED.some((m) => m[0] === 'gas') ? {typ: 'linien', titel: 'Gasverbrauch je Monat (kWh)', labels: MONATE, reihen: Y.map((y) => ({name: lab(y), werte: (D.verbrauch[y] || {}).gas || []})), fmt: 'int'} : null,
        tabellen: tab});
    }
    // 8 Kasse
    if (W.sec_kasse && D.kasse) T.push({key: 'kasse', titel: 'Kasse', sub: 'Kassentage und Bargeld-Differenzen laut Kassenabschluss',
      kacheln: [], chart: null, tabellen: [{titel: 'Kasse je Jahr', kopf: kopfJ('Kennzahl'), zahl: zahlIdx(Y.length), zeilen: [
        ['Kassentage', ...Y.map((y) => zv(D.kasse[y] ? D.kasse[y].tage : null, 'int'))], ['Tage mit Bargeld-Differenz', ...Y.map((y) => zv(D.kasse[y] ? D.kasse[y].diffTage : null, 'int'))],
        ['Summe der Differenzen (Betrag)', ...Y.map((y) => zv(D.kasse[y] ? D.kasse[y].diffSumme : null, 'eur2'))], ['Anteil Kartenzahlung', ...Y.map((y) => zv(D.kasse[y] ? D.kasse[y].karte : null, 'pct'))]]}]});
    // 9 Verträge
    if (W.tab_vertraege) {
      const V = vertragJahre(Y), arten = V_ARTEN.filter((a) => Y.some((y) => V[y].summe[a] != null || V[y].fehlt[a]));
      T.push({key: 'vertraege', titel: 'Verträge', sub: 'Betrag je Jahr anteilig nach Laufzeit · Vermietung = Einnahme',
        kacheln: [], chart: null, tabellen: [{titel: 'Verträge je Jahr', kopf: kopfJ('Kennzahl'), zahl: zahlIdx(Y.length), zeilen: [
          ...arten.map((a) => [a, ...Y.map((y) => (V[y].fehlt[a] ? `unvollständig (${V[y].fehlt[a]} ohne Betrag)` : zv(V[y].summe[a] ?? null, 'eur')))]), ['Laufende Verträge', ...Y.map((y) => zv(V[y].anzahl, 'int'))],
          ['Kündigungen versendet', ...Y.map((y) => zv(V[y].kuendigungen, 'int'))], ['Folgeverträge begonnen', ...Y.map((y) => zv(V[y].folge, 'int'))]]}]});
    }
    // 10 Projekte
    if (W.sec_projekte && S.projekte.length) T.push({key: 'projekte', titel: 'Projekte', sub: 'Budget gegen Prognose und abgerechnet',
      kacheln: [], chart: null, tabellen: [{titel: 'Projekte', kopf: ['Projekt', 'Ende', 'Budget', 'Prognose', 'abgerechnet', 'Abweichung', 'Stand'], zahl: [2, 3, 4, 5],
        zeilen: S.projekte.map((p) => { const s = projStand(p); return [p.name, p.termin ? dLong(p.termin) : '–', zv(p.budget, 'eur'), zv(s.prognose, 'eur'), zv(s.abger, 'eur'), zv(s.ueber, 'eur'), p.status]; })}]});
    // 11 Zuschuss
    if (W.sec_zuschuss && D.zuschuss) T.push({key: 'zuschuss', titel: 'Zuschuss der Stadtwerke', sub: '',
      kacheln: [], chart: {typ: 'balken', titel: 'Zuschuss bewilligt je Jahr', labels: Y.map(String), reihen: [{name: 'bewilligt', werte: Y.map((y) => (D.zuschuss[y] ? D.zuschuss[y].bewilligt : null))}], fmt: 'eur'},
      tabellen: [{titel: 'Zuschuss je Jahr', kopf: kopfJ('Kennzahl'), zahl: zahlIdx(Y.length), zeilen: [
        ['Bewilligt', ...Y.map((y) => zv(D.zuschuss[y] ? D.zuschuss[y].bewilligt : null, 'eur'))], ['Abgerufen', ...Y.map((y) => zv(D.zuschuss[y] ? D.zuschuss[y].abgerufen : null, 'eur'))],
        ['Rest', ...Y.map((y) => zv(D.zuschuss[y] ? D.zuschuss[y].bewilligt - D.zuschuss[y].abgerufen : null, 'eur'))]]}]});
    return T;
  }
  // ---------- Diagramm (SVG, eine Achse; laufendes Jahr blau, Vorjahr orange, ältere grau; Werte als Tooltip) ----------
  const ST_FARBEN = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'];
  function stDiagramm(c) {
    if (!c) return null;
    const W = 760, H = 250, L = 64, R = 12, O = 14, U = 30, werte = c.reihen.flatMap((r) => r.werte).filter((x) => x != null && Number.isFinite(x));
    if (!werte.length) return el('p', {class: 'empty', text: `${c.titel}: keine Daten`});
    const roh0 = c.typ === 'linien' && c.fmt === 'dec1' ? Math.min(...werte, 100) : 0, rohMax = Math.max(...werte), sp = (rohMax - roh0) || Math.abs(rohMax) || 1;
    const st = (() => { const r = sp / 4, e = Math.pow(10, Math.floor(Math.log10(r))), m = r / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e; })(); // runde Achsenwerte
    const min = Math.floor(roh0 / st) * st, max = Math.max(min + st, Math.ceil(rohMax * 1.04 / st) * st), schritte = Math.round((max - min) / st);
    const y = (v) => O + (H - O - U) * (1 - (v - min) / (max - min)), n = c.labels.length, bw = (W - L - R) / n;
    const svg = svgEl('svg', {viewBox: `0 0 ${W} ${H}`, class: 'st-chart', role: 'img', 'aria-label': c.titel});
    for (let k = 0; k <= schritte; k++) { const v = min + st * k, yy = y(v);
      svg.append(svgEl('line', {x1: L, x2: W - R, y1: yy, y2: yy, class: 'st-gitter'}));
      const t = svgEl('text', {x: L - 6, y: yy + 4, 'text-anchor': 'end', class: 'st-achse'}); t.textContent = c.fmt === 'pct' ? pct.format(v) : c.fmt === 'eur' ? eur.format(v) : int.format(v); svg.append(t); }
    c.labels.forEach((lb, i) => { const t = svgEl('text', {x: L + bw * i + bw / 2, y: H - 10, 'text-anchor': 'middle', class: 'st-achse'}); t.textContent = lb; svg.append(t); });
    const nR = c.reihen.length, farbe = (k) => (c.farbig ? ST_FARBEN[k % ST_FARBEN.length] : k === nR - 1 ? ST_FARBEN[0] : k === nR - 2 ? ST_FARBEN[1] : '#8a8f98');
    const tip = (el2, text) => { const t = svgEl('title'); t.textContent = text; el2.append(t); return el2; };
    if (c.typ === 'balken') {
      const r = c.reihen[0], b = Math.min(56, bw * .55);
      r.werte.forEach((v, i) => { if (v == null) return; const x = L + bw * i + (bw - b) / 2, yy = y(v), teil = c.teilLetzt && i === n - 1;
        svg.append(tip(svgEl('rect', {x, y: yy, width: b, height: Math.max(1, y(min) - yy), rx: 4, fill: ST_FARBEN[0], 'fill-opacity': teil ? .45 : 1, class: 'st-balken'}), `${c.labels[i]}: ${zFmt(zv(v, c.fmt))}${teil ? ' (Jahr noch nicht vollständig)' : ''}`));
        const t = svgEl('text', {x: x + b / 2, y: yy - 5, 'text-anchor': 'middle', class: 'st-wert'}); t.textContent = zFmt(zv(v, c.fmt)); svg.append(t); });
    } else {
      c.reihen.forEach((r, k) => { let d = ''; r.werte.forEach((v, i) => { if (v == null) return; d += (d && r.werte[i - 1] != null ? 'L' : 'M') + (L + bw * i + bw / 2) + ' ' + y(v); });
        if (d) svg.append(svgEl('path', {d, fill: 'none', stroke: farbe(k), 'stroke-width': k >= nR - 2 || c.farbig ? 2.5 : 1.5, class: 'st-linie'}));
        r.werte.forEach((v, i) => { if (v == null) return; svg.append(tip(svgEl('circle', {cx: L + bw * i + bw / 2, cy: y(v), r: 4, fill: farbe(k), class: 'st-punkt'}), `${r.name} · ${c.labels[i]}: ${zFmt(zv(v, c.fmt))}`)); }); });
    }
    const leg = c.reihen.length > 1 ? el('div', {class: 'st-legende'}, ...c.reihen.map((r, k) => el('span', {}, el('i', {style: `background:${farbe(k)}`}), document.createTextNode(r.name)))) : null;
    return el('figure', {class: 'st-fig'}, el('figcaption', {text: c.titel + (c.teilLetzt ? ' · hell = Jahr noch nicht vollständig' : '')}), svg, leg);
  }
  // ---------- Fenster ----------
  async function statistikDaten() {
    if (!SERVER) return statistikDemo();
    const key = `${UIS.von}-${UIS.bis}`;
    if (ST_SERVER && ST_SERVER.key === key) return ST_SERVER.d;
    const d = await api(`statistik?von=${UIS.von}&bis=${UIS.bis}`);
    ST_SERVER = {key, d}; return d;
  }
  function statistikOeffnen() {
    if (!darf.statistik()) return;
    const J = Number(TODAY.slice(0, 4)); if (!UIS.bis) { UIS.bis = J; UIS.von = J - ST_STD_JAHRE + 1; }
    ST_SERVER = null; openModal(() => statistikStep(), true);
  }
  async function statistikStep() {
    mdSet(closeModal, el('h2', {id: 'scan-title', text: 'Statistik'}), el('p', {class: 'note', text: 'Wird berechnet …'}));
    const my = step;
    md.classList.add('xwide');
    let D; try { D = await statistikDaten(); } catch (e) { if (step === my) mdSet(closeModal, el('h2', {id: 'scan-title', text: 'Statistik'}), el('p', {class: 'warnbox', text: 'Die Statistik konnte nicht vom Server geladen werden: ' + (e.message || '')})); return; }
    if (step !== my || ov.hidden) return;
    const J = D.J, alleJ = D.jahre && D.jahre.length ? D.jahre : [J];
    const jahrWahl = Array.from({length: ST_MAX_JAHRE}, (_, i) => J - ST_MAX_JAHRE + 1 + i);
    const T = statistikThemen(D), aus = stAus(), gew = T.filter((t) => !aus.has(t.key));
    const vonSel = el('select', {id: 'st-von', 'aria-label': 'von'}, ...jahrWahl.map((y) => new Option(String(y), String(y), false, y === UIS.von)));
    const bisSel = el('select', {id: 'st-bis', 'aria-label': 'bis'}, ...jahrWahl.map((y) => new Option(String(y), String(y), false, y === UIS.bis)));
    const zeitraum = () => { let v = Number(vonSel.value), b = Number(bisSel.value); if (v > b) [v, b] = [b, v]; UIS.von = v; UIS.bis = b; statistikStep(); };
    vonSel.addEventListener('change', zeitraum); bisSel.addEventListener('change', zeitraum);
    const beispiel = D.quelle === 'demo' ? 'Beispiel – erfunden: Die Vorjahre sind erfundene Demodaten.' : '';
    const meta = [`Zeitraum ${UIS.von}–${UIS.bis}`, `Stand ${dLong(TODAY)}`, D.bisMonat < 12 && UIS.bis === J ? (D.bisMonat ? `${J} bis ${MONATE_LANG[D.bisMonat - 1]} (Vergleich mit denselben Monaten des Vorjahres)` : `${J}: noch kein vollständiger Monat`) : '', ICH ? `erstellt von ${ICH.name}` : '', beispiel].filter(Boolean);
    const teile = el('fieldset', {class: 'ber-teile', id: 'st-teile'}, el('legend', {text: 'Was soll hinein? (nur Bereiche, für die Sie einen Haken haben)'}),
      ...(T.length ? T.map((t) => el('label', {}, el('input', {type: 'checkbox', 'data-teil': t.key, checked: aus.has(t.key) ? false : '', onchange: (e) => {
        const a = stAus(); if (e.target.checked) a.delete(t.key); else a.add(t.key); store.set(ST_AUS_KEY, JSON.stringify([...a])); statistikStep(); }}), document.createTextNode(t.titel)))
        : [el('span', {class: 't-muted', text: 'Für die Statistik fehlen Bereichs-Haken (z. B. „Besucherzahlen“, „Kostenstellen“). Die Geschäftsführung vergibt sie unter „Benutzer & Rechte“.'})]));
    const kachel = ([l, v, d, s]) => el('div', {}, el('small', {text: l}), el('b', {text: zFmt(v)}), d != null && Number.isFinite(d) ? el('small', {class: d >= 0 ? 'st-plus' : 'st-minus', text: `${signPct(d)} zum Vorjahr`}) : s ? el('small', {text: s}) : null);
    const tabelle = (x) => el('div', {class: 'tbl-wrap'}, el('table', {class: 'st-tab'}, el('caption', {text: x.titel}),
      el('thead', {}, el('tr', {}, ...x.kopf.map((k, i) => el('th', {class: (x.zahl || []).includes(i) ? 'num' : '', text: k})))),
      el('tbody', {}, ...(x.zeilen.length ? x.zeilen.map((r) => el('tr', {}, ...r.map((v, i) => el('td', {class: ((x.zahl || []).includes(i) ? 'num' : '') + (zFmt(v) === 'keine Daten' ? ' t-muted' : ''), text: zFmt(v)})))) : [el('tr', {}, el('td', {colspan: x.kopf.length, class: 'empty', text: 'keine Daten'}))]))));
    mdSet(closeModal, el('h2', {id: 'scan-title', text: 'Statistik'}),
      el('div', {class: 'st-kopf'}, el('label', {}, document.createTextNode('von '), vonSel), el('label', {}, document.createTextNode('bis '), bisSel),
        el('span', {class: 't-muted', style: 'font-size:.82rem', text: meta.slice(1).filter((x) => x !== beispiel).join(' · ')})),
      beispiel ? el('p', {class: 'v-hinweis', id: 'st-beispiel', text: beispiel + ' Laufendes Jahr und Vorjahr entsprechen den übrigen Demozahlen.'}) : null,
      teile,
      el('div', {class: 'st-inhalt', id: 'st-inhalt'}, ...(gew.length ? gew.map((t) => el('section', {class: 'st-thema', 'data-teil': t.key},
        el('h3', {text: t.titel}), t.sub ? el('p', {class: 'note', text: t.sub}) : null,
        t.kacheln.length ? el('div', {class: 'calc-out st-kacheln'}, ...t.kacheln.map(kachel)) : null,
        stDiagramm(t.chart), ...t.tabellen.map(tabelle))) : [el('p', {class: 'empty', text: 'Nichts ausgewählt.'})])),
      el('div', {class: 'modal-actions'},
        el('button', {class: 'btn', type: 'button', text: 'Schließen', onclick: closeModal}),
        el('button', {class: 'btn', type: 'button', id: 'st-csv', disabled: gew.length ? false : '', text: 'CSV', onclick: () => dateiAnbieten(`Statistik_${UIS.von}-${UIS.bis}_${TODAY}.csv`, statistikCsv(gew, meta))}),
        el('button', {class: 'btn', type: 'button', id: 'st-xlsx', disabled: gew.length ? false : '', text: 'Excel', onclick: () => dateiAnbieten(`Statistik_${UIS.von}-${UIS.bis}_${TODAY}.xlsx`, statistikXlsx(gew, meta))}),
        el('button', {class: 'btn primary', type: 'button', id: 'st-druck', disabled: gew.length ? false : '', text: 'Drucken / PDF', onclick: () => statistikDrucken(gew, meta)})));
    md.classList.add('xwide');
  }
  // ---------- Ausgabe ----------
  const csvZahl = (c) => (c && typeof c === 'object' ? (c.v == null ? 'keine Daten' : c.f === 'pct' || c.f === 'dpct' ? (c.v * 100).toLocaleString('de-DE', {maximumFractionDigits: 1}) + ' %'
    : c.v.toLocaleString('de-DE', {useGrouping: false, maximumFractionDigits: c.f === 'int' ? 0 : 2})) : String(c ?? ''));
  function statistikCsv(T, meta) {
    const z = [['Statistik'], [meta.join(' · ')], []];
    for (const t of T) { z.push([t.titel.toUpperCase()]); if (t.sub) z.push([t.sub]); for (const x of t.tabellen) { z.push([x.titel], x.kopf, ...x.zeilen.map((r) => r.map(csvZahl)), []); } }
    return csvText(z);
  }
  // .xlsx ohne Zusatzbibliothek: ZIP (ohne Kompression) mit Arbeitsmappe, Formaten und einem Blatt je Thema
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zipOhneKompression(dateien, typ) {
    const enc = new TextEncoder(), teile = [], zentral = []; let off = 0;
    const d = new Date(), zeit = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), datum = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of dateien) {
      const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, zeit, true); h.setUint16(12, datum, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      teile.push(new Uint8Array(h.buffer), name, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, zeit, true); c.setUint16(14, datum, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      zentral.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + data.length;
    }
    const gr = zentral.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, dateien.length, true); e.setUint16(10, dateien.length, true); e.setUint32(12, gr, true); e.setUint32(16, off, true);
    return new Blob([...teile, ...zentral, new Uint8Array(e.buffer)], {type: typ});
  }
  const xmlEsc = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const spalte = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const XLSX_STIL = {txt: 0, fett: 1, eur: 2, pct: 3, dpct: 3, int: 4, dec1: 5, dec2: 5, eur2: 6, titel: 7, kd: 8};
  function statistikXlsx(T, meta) {
    const namen = new Set();
    const blattName = (t) => { let n = t.replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31).trim() || 'Blatt'; let k = 2; while (namen.has(n)) n = n.slice(0, 28) + ' ' + k++; namen.add(n); return n; };
    const blaetter = T.map((t) => {
      const rows = [[{t: 'Statistik · ' + t.titel, s: 'titel'}], [{t: meta.join(' · ')}], ...(t.sub ? [[{t: t.sub}]] : []), []];
      let breite = 1;
      for (const x of t.tabellen) {
        rows.push([{t: x.titel, s: 'fett'}], x.kopf.map((k) => ({t: k, s: 'fett'})));
        for (const r of x.zeilen) rows.push(r.map((c) => (c && typeof c === 'object' ? (c.v == null ? {t: 'keine Daten', s: 'kd'} : {n: c.v, s: c.f}) : {t: String(c ?? '')})));
        rows.push([]); breite = Math.max(breite, x.kopf.length);
      }
      const xml = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((c, ci) => { const ref = spalte(ci) + (ri + 1), st = XLSX_STIL[c.s] || 0;
        return c.n != null ? `<c r="${ref}" s="${st}"><v>${c.n}</v></c>` : `<c r="${ref}" t="inlineStr" s="${st}"><is><t xml:space="preserve">${xmlEsc(c.t)}</t></is></c>`; }).join('') + '</row>').join('');
      const cols = `<cols><col min="1" max="1" width="44" customWidth="1"/><col min="2" max="${Math.max(2, breite)}" width="16" customWidth="1"/></cols>`;
      return {name: blattName(t.titel), xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${xml}</sheetData></worksheet>`};
    });
    const NS = 'http://schemas.openxmlformats.org';
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${NS}/spreadsheetml/2006/main">`
      + `<numFmts count="4"><numFmt numFmtId="164" formatCode="#,##0 &quot;€&quot;"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="#,##0.00"/><numFmt numFmtId="167" formatCode="#,##0.00 &quot;€&quot;"/></numFmts>`
      + `<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><i/><sz val="11"/><color rgb="FF888888"/><name val="Calibri"/></font></fonts>`
      + `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`
      + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9">`
      + `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>`
      + `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`
      + `<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`
      + `<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>`
      + `<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>`
      + blaetter.map((b, i) => `<sheet name="${xmlEsc(b.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>';
    const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS}/package/2006/relationships">`
      + blaetter.map((b, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${blaetter.length + 1}" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
      + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`
      + blaetter.map((b, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>';
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    return zipOhneKompression([{name: '[Content_Types].xml', data: ct}, {name: '_rels/.rels', data: rels}, {name: 'xl/workbook.xml', data: wb}, {name: 'xl/_rels/workbook.xml.rels', data: wbRels},
      {name: 'xl/styles.xml', data: styles}, ...blaetter.map((b, i) => ({name: `xl/worksheets/sheet${i + 1}.xml`, data: b.xml}))], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }
  window.__statistikXlsx = (T, meta) => statistikXlsx(T, meta); // für Tests
  function statistikDrucken(T, meta) {
    let box = $('#druck'); if (!box) { box = el('div', {id: 'druck'}); document.body.append(box); }
    box.className = 'st-druck';
    box.replaceChildren(el('h1', {text: 'Statistik'}), el('p', {text: meta.join(' · ')}),
      ...T.map((t, k) => el('section', {class: 'st-seite' + (k ? ' neu' : '')}, el('h2', {text: t.titel}), t.sub ? el('p', {text: t.sub}) : null,
        t.kacheln.length ? el('table', {class: 'st-dk'}, el('tbody', {}, el('tr', {}, ...t.kacheln.map(([l, v, d, s]) => el('td', {}, el('small', {text: l}), el('b', {text: zFmt(v)}),
          el('small', {text: d != null && Number.isFinite(d) ? `${signPct(d)} zum Vorjahr` : s || ''})))))) : null,
        stDiagramm(t.chart),
        ...t.tabellen.map((x) => [el('h3', {text: x.titel}), el('table', {}, el('thead', {}, el('tr', {}, ...x.kopf.map((h, i) => el('th', {class: (x.zahl || []).includes(i) ? 'num' : '', text: h})))),
          el('tbody', {}, ...x.zeilen.map((r) => el('tr', {}, ...r.map((v, i) => el('td', {class: (x.zahl || []).includes(i) ? 'num' : '', text: zFmt(v)}))))))]).flat())),
      el('p', {class: 'st-fuss', text: 'Quelle: Schwimmbad-Dashboard · Kasse, SAP-Kostenstellen, Rechnungen, Verbrauchsdatei, Verträge. „keine Daten“ = für diesen Zeitraum nicht eingelesen.'}));
    const html = document.documentElement; html.classList.add('druckt');
    const ende = () => { html.classList.remove('druckt'); box.className = ''; window.removeEventListener('afterprint', ende); };
    window.addEventListener('afterprint', ende);
    try { window.print(); } catch (e) { toast('Drucken ist hier nicht möglich. Bitte Excel oder CSV herunterladen.', 'crit'); }
    setTimeout(ende, 60000);
  }
  $('#btn-statistik').addEventListener('click', statistikOeffnen);
  window.__statistikThemen = () => statistikThemen(statistikDemo()); // für Tests (rechnet nur)
  window.__vertragJahre = (j) => vertragJahre(j); // für Tests (rechnet nur)
