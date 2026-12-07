
  // ---------- Verträge (v28): auslesen, Fristen erkennen, Erneuerung mit Schreiben, Freigabe und Folgevertrag ----------
  // Keine Rechtsberatung: Jedes Schreiben ist ein Entwurf und braucht die Freigabe einer zweiten Person (Vier-Augen-Prinzip).
  const V_ARTEN = ['Lieferung/Wartung', 'Vermietung', 'Versicherung/Sonstiges'];
  const V_GELB = 90, V_ROT = 30; // Vorwarnung: gelb ab 90 Tagen, rot ab 30 Tagen vor der Frist
  const V_EINHEITEN = ['Monate', 'Wochen', 'Tage'];
  const V_FELD = {art: 'Art', partner: 'Vertragspartner', gegenstand: 'Gegenstand', nummer: 'Vertragsnummer', beginn: 'Beginn', ende: 'Ende', laufzeit: 'Laufzeit',
    kuend: 'Kündigungsfrist', auto: 'Automatische Verlängerung', verlaengerung: 'Verlängerungszeitraum', betragJahr: 'Betrag pro Jahr', kst: 'Kostenstelle'};
  const S_ARTEN = {kuendigung: 'Kündigung', verlaengerung: 'Verlängerung', anfrage: 'Angebotsanfrage'};
  const ENTWURF_VERMERK = 'Entwurf – vor Versand prüfen';
  const PRUEF_VERMERK = 'Rechtlich nicht geprüft – im Zweifel Fachberatung einholen.';
  const addMonate = (s, n) => { const d = toD(s), tag = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
    d.setUTCDate(Math.min(tag, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.toISOString().slice(0, 10); };
  const vorFrist = (ende, n, einheit) => (einheit === 'Wochen' ? addDays(ende, -7 * n) : einheit === 'Tage' ? addDays(ende, -n) : addDays(addMonate(addDays(ende, 1), -n), -1));
  const nachLaufzeit = (beginn, monate) => addDays(addMonate(beginn, monate), -1);
  // Fristen aus den Vertragsangaben. Fehlt etwas, wird nichts erfunden: es steht dann in „fehlt“.
  function vertragFristen(v, heute = TODAY) {
    const fehlt = [];
    let ende = istDatum(v.ende) ? v.ende : istDatum(v.beginn) && Number(v.laufzeit) > 0 ? nachLaufzeit(v.beginn, Number(v.laufzeit)) : '';
    if (!istDatum(v.beginn)) fehlt.push('Beginn');
    if (!ende) fehlt.push('Ende oder Laufzeit');
    const kn = Number(v.kuendZahl) || 0, ke = V_EINHEITEN.includes(v.kuendEinheit) ? v.kuendEinheit : 'Monate', vm = Number(v.verlaengerung) || 0;
    if (v.auto && !(kn > 0)) fehlt.push('Kündigungsfrist');
    if (v.auto && !(vm > 0)) fehlt.push('Verlängerungszeitraum');
    let verlaengert = 0;
    // Automatische Verlängerung: Ist der letzte Kündigungstag vorbei (und nicht gekündigt), läuft der Vertrag um den Verlängerungszeitraum weiter
    if (ende && v.status !== 'gekündigt' && !v.nachfolger && v.auto && kn > 0 && vm > 0)
      while (vorFrist(ende, kn, ke) < heute) { if (verlaengert >= 20000) { ende = ''; fehlt.push('Verlängerungen (bitte prüfen)'); break; } ende = nachLaufzeit(addDays(ende, 1), vm); verlaengert++; } // Codex v28 Nr. 4: vollständig rechnen
    const kuendTag = ende && kn > 0 ? vorFrist(ende, kn, ke) : '';
    const mitKuend = v.auto && v.status !== 'gekündigt';
    const frist = mitKuend ? kuendTag : ende;
    const fristArt = mitKuend ? 'letzter Kündigungstag' : v.status === 'gekündigt' ? 'Vertragsende (gekündigt)' : 'Vertragsende';
    const tage = frist ? diffDays(heute, frist) : null;
    const unsicher = (v.unsicher || []).length > 0;
    let status;
    if (v.nachfolger) status = 'ersetzt';
    else if (ende && ende < heute) status = 'abgelaufen';
    else if (v.status === 'gekündigt') status = 'gekündigt';
    else if (fehlt.length) status = 'bitte prüfen';
    else if (tage != null && tage <= V_GELB) status = mitKuend ? 'Frist läuft ab' : 'läuft aus';
    else status = 'aktiv';
    const zuEnde = status === 'ersetzt' || status === 'abgelaufen' || status === 'gekündigt';
    const stufe = status === 'ersetzt' || status === 'abgelaufen' ? 'grau' : !zuEnde && tage != null && tage <= V_ROT ? 'rot'
      : (!zuEnde && tage != null && tage <= V_GELB) || (!zuEnde && fehlt.length) || unsicher ? 'gelb' : 'gruen';
    return {ende, kuendTag, frist, fristArt, tage, verlaengert, fehlt, unsicher, status, stufe, bald: !zuEnde && tage != null && tage <= V_GELB};
  }
  window.vertragFristen = vertragFristen; window.vertragAusText = (t) => vertragAusText(t); // für Tests der Fristen-Rechnung (rechnet nur, ändert nichts)
  window.__vlog = (l) => { if (SERVER) return true; const v = S.vertraege.find((x) => x.id === l.vid); return !!v && vertragSichtbar(v); }; // Codex v28 Nr. 1: Protokoll nur zu sichtbaren Verträgen (Server filtert selbst)
  const vertragKstOk = (v) => !v.kst || darf.kstSehen(v.kst);
  const vertragSichtbar = (v) => darfSehen('tab_vertraege') && vertragKstOk(v);
  const vName = (v) => v.partner + (v.gegenstand ? ' · ' + v.gegenstand : '');
  const kuendText = (v) => (Number(v.kuendZahl) > 0 ? `${v.kuendZahl} ${Number(v.kuendZahl) === 1 ? {Monate: 'Monat', Wochen: 'Woche', Tage: 'Tag'}[v.kuendEinheit || 'Monate'] : v.kuendEinheit || 'Monate'}` : '–');
  const verlText = (v) => (v.auto ? (Number(v.verlaengerung) > 0 ? `automatisch um ${v.verlaengerung} Monate` : 'automatisch (Zeitraum fehlt)') : 'nein');
  const vUnsicher = (v, f) => (v.unsicher || []).includes(f);
  const schreibenSichtbar = (s) => { const v = S.vertraege.find((x) => x.id === s.vertragId); return !!v && vertragSichtbar(v); };
  const neueId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const VSTUFE_TAG = {rot: 'crit', gelb: 'warn', gruen: 'ok', grau: ''};
  const UIV = {art: '', status: ''};
  function fristInfo(f) {
    if (f.status === 'ersetzt') return 'ersetzt durch Folgevertrag';
    if (f.status === 'abgelaufen') return 'abgelaufen am ' + dLong(f.ende);
    if (!f.frist) return 'bitte prüfen: ' + f.fehlt.join(', ');
    const t = f.tage === 0 ? 'heute' : f.tage === 1 ? 'morgen' : `in ${f.tage} Tagen`;
    return `${f.fristArt} ${dLong(f.frist)} · ${t}`;
  }
  function renderVertraege() {
    const box = $('#vertr-body'); if (!box) return;
    $('#btn-vertrag-neu').hidden = !darf.vertraegePflegen();
    const fo = UI.focus === 'vertraege' || UI.focus === 'vschreiben' ? UI.focus : '';
    const alle = S.vertraege.filter(vertragSichtbar).map((v) => ({v, f: vertragFristen(v)}));
    const passt = ({v, f}) => (!UIV.art || v.art === UIV.art) && (!UIV.status || (UIV.status === 'bald' ? f.bald : f.status === UIV.status)) && (fo !== 'vertraege' || f.bald || f.unsicher);
    const rang = {rot: 0, gelb: 1, gruen: 2, grau: 3};
    const rows = alle.filter(passt).sort((a, b) => rang[a.f.stufe] - rang[b.f.stufe] || String(a.f.frist || '9').localeCompare(String(b.f.frist || '9')));
    $('#vertr-titel').textContent = fo === 'vertraege' ? `Verträge: Frist in den nächsten ${V_GELB} Tagen oder Angaben unbestätigt` : 'Verträge';
    const zelle = (v, feld, text, cls = '') => { const u = [].concat(feld).some((x) => vUnsicher(v, x)); return el('td', {class: cls + (u ? ' v-unsicher' : ''), title: u ? 'Unbestätigt – bitte prüfen' : null, text}); };
    box.replaceChildren(...(rows.length ? rows.map(({v, f}) => el('tr', {class: f.stufe === 'rot' ? 'r-crit' : f.stufe === 'gelb' ? 'r-orange' : f.stufe === 'gruen' ? 'r-ok' : 'r-grau', 'data-vid': v.id},
      el('td', {class: vUnsicher(v, 'partner') ? 'v-unsicher' : ''}, el('b', {text: v.partner || '–'}), v.gegenstand ? el('div', {class: 't-muted small', text: v.gegenstand}) : null,
        v.beispiel ? el('span', {class: 'tag ok', style: 'margin-top:3px;display:inline-block', text: 'Beispiel – erfunden'}) : null),
      zelle(v, 'art', v.art, 't-muted'),
      zelle(v, 'beginn', dLong(v.beginn) || '–', 'num'),
      zelle(v, ['ende', 'laufzeit'], dLong(f.ende) || '–', 'num'),
      zelle(v, 'kuend', kuendText(v), 'num'),
      zelle(v, ['auto', 'verlaengerung'], verlText(v)),
      zelle(v, 'betragJahr', Number(v.betragJahr) > 0 ? eur.format(v.betragJahr) + (v.art === 'Vermietung' ? ' Einnahme' : '') : '–', 'num'),
      el('td', {}, el('span', {class: 'tag ' + (VSTUFE_TAG[f.stufe] || ''), text: f.unsicher && f.stufe === 'gelb' && !f.bald && !f.fehlt.length ? 'unbestätigt' : f.status}),
        el('div', {class: 'small t-muted', style: 'margin-top:3px', text: fristInfo(f)})),
      el('td', {class: 'num'}, el('button', {class: 'btn small', type: 'button', text: 'Öffnen', onclick: () => openModal(() => vertragStep(v.id), true)}))))
      : [el('tr', {}, el('td', {colspan: 9, class: 'empty', text: S.vertraege.length && !alle.length ? 'Keine Verträge in den freigegebenen Kostenstellen.' : alle.length ? 'Keine Verträge zu diesem Filter.' : 'Noch keine Verträge. Mit „Vertrag hochladen“ einen Vertrag einlesen.'}))]));
    // Schreiben (Kündigung, Verlängerung, Angebotsanfrage) mit Status
    const sl = S.schreiben.filter(schreibenSichtbar).filter((s) => fo !== 'vschreiben' || (s.status === 'in Freigabe' && darf.vertragFreigeben(s)))
      .sort((a, b) => ({'in Freigabe': 0, Entwurf: 1, abgelehnt: 2, freigegeben: 3, versendet: 4}[a.status] - {'in Freigabe': 0, Entwurf: 1, abgelehnt: 2, freigegeben: 3, versendet: 4}[b.status]) || String(b.datum).localeCompare(String(a.datum)));
    $('#vschr-body').replaceChildren(...(sl.length ? sl.map((s) => { const v = S.vertraege.find((x) => x.id === s.vertragId);
      return el('tr', {}, el('td', {class: 'num', style: 'text-align:left', text: dLong(s.datum)}), el('td', {text: S_ARTEN[s.art] || s.art}), el('td', {text: vName(v)}),
        el('td', {}, el('span', {class: 'tag ' + (s.status === 'in Freigabe' ? 'warn' : s.status === 'abgelehnt' ? 'crit' : s.status === 'Entwurf' ? 'orange' : 'ok'), text: s.status})),
        el('td', {class: 't-muted', text: s.erstelltName || ''}),
        el('td', {class: 'num'}, el('button', {class: 'btn small', type: 'button', text: 'Öffnen', onclick: () => openModal(() => schreibenStep(s.id), true)}))); })
      : [el('tr', {}, el('td', {colspan: 6, class: 'empty', text: 'Noch keine Schreiben.'}))]));
  }
  $('#v-art').append(...V_ARTEN.map((a) => new Option(a, a)));
  $('#v-art').addEventListener('change', (e) => { UIV.art = e.target.value; renderVertraege(); });
  $('#v-status').addEventListener('change', (e) => { UIV.status = e.target.value; renderVertraege(); });
  $('#btn-vertrag-neu').addEventListener('click', () => openModal(vertragNeuStep));

  // Detailfenster eines Vertrags
  function vertragStep(id) {
    const v = S.vertraege.find((x) => x.id === id); if (!v || !vertragSichtbar(v)) { closeModal(); return; }
    const f = vertragFristen(v), vor = S.vertraege.find((x) => x.id === v.vorgaenger), nach = S.vertraege.find((x) => x.id === v.nachfolger);
    const zeile = (feld, label, wert) => el('tr', {class: vUnsicher(v, feld) ? 'v-unsicher' : ''}, el('td', {class: 't-muted', text: label}), el('td', {text: wert}),
      el('td', {class: 'small', text: vUnsicher(v, feld) ? 'unbestätigt' : ''}));
    const offen = f.status !== 'ersetzt' && f.status !== 'abgelaufen';
    const entw = (art, text) => el('button', {class: 'btn', type: 'button', text, onclick: () => schreibenNeu(v.id, art)});
    const sl = S.schreiben.filter((s) => s.vertragId === v.id);
    mdSet(closeModal, el('h2', {id: 'scan-title', text: vName(v)}),
      v.beispiel ? el('p', {class: 'note', text: 'Beispiel – erfundener Vertrag für die Demo.'}) : null,
      el('div', {class: 'tbl-wrap'}, el('table', {}, el('tbody', {},
        zeile('art', 'Art', v.art), zeile('partner', 'Vertragspartner', v.partner || '–'), zeile('nummer', 'Vertragsnummer', v.nummer || '–'),
        zeile('beginn', 'Beginn', dLong(v.beginn) || '–'), zeile('laufzeit', 'Laufzeit', Number(v.laufzeit) > 0 ? `${v.laufzeit} Monate` : '–'),
        zeile('ende', f.verlaengert ? `Ende (nach ${f.verlaengert} automatischen Verlängerung${f.verlaengert > 1 ? 'en' : ''})` : 'Ende', dLong(f.ende) || '–'),
        zeile('kuend', 'Kündigungsfrist', kuendText(v)), el('tr', {}, el('td', {class: 't-muted', text: 'Letzter Kündigungstag'}), el('td', {text: dLong(f.kuendTag) || '–'}), el('td')),
        zeile('auto', 'Automatische Verlängerung', verlText(v)),
        zeile('betragJahr', v.art === 'Vermietung' ? 'Einnahme pro Jahr' : 'Betrag pro Jahr', Number(v.betragJahr) > 0 ? eur2.format(v.betragJahr) : '–'),
        zeile('kst', 'Kostenstelle', v.kst || '–'),
        el('tr', {}, el('td', {class: 't-muted', text: 'Dokument'}), el('td', {text: v.dokument || '–'}), el('td')),
        el('tr', {}, el('td', {class: 't-muted', text: 'Stand'}), el('td', {}, el('span', {class: 'tag ' + (VSTUFE_TAG[f.stufe] || ''), text: f.status}), document.createTextNode(' ' + fristInfo(f))), el('td'))))),
      f.unsicher ? el('p', {class: 'v-hinweis', text: `Gelb = unbestätigt: ${v.unsicher.map((x) => V_FELD[x] || x).join(', ')}. Bitte mit dem Vertrag vergleichen und unter „Bearbeiten / bestätigen“ bestätigen.`}) : null,
      vor || nach ? el('p', {class: 'note', style: 'margin-top:12px'}, document.createTextNode('Historie: '),
        vor ? el('button', {class: 'linkbtn', type: 'button', text: `Vorgänger: ${dLong(vor.beginn)}–${dLong(vertragFristen(vor).ende)}`, onclick: () => vertragStep(vor.id)}) : null,
        vor && nach ? document.createTextNode(' · ') : null,
        nach ? el('button', {class: 'linkbtn', type: 'button', text: `ersetzt durch Folgevertrag ab ${dLong(nach.beginn)}`, onclick: () => vertragStep(nach.id)}) : null) : null,
      sl.length ? el('div', {style: 'margin-top:12px'}, el('p', {class: 'sub-h', text: 'Schreiben zu diesem Vertrag'}),
        ...sl.map((s) => el('button', {class: 'linkbtn', style: 'display:block', type: 'button', text: `${dLong(s.datum)} · ${S_ARTEN[s.art]} · ${s.status}`, onclick: () => schreibenStep(s.id)}))) : null,
      el('div', {class: 'modal-actions'},
        darf.vertragEntwurf() && offen ? entw('kuendigung', 'Kündigung entwerfen') : null,
        darf.vertragEntwurf() && offen ? entw('verlaengerung', 'Verlängerung entwerfen') : null,
        darf.vertragEntwurf() && offen ? entw('anfrage', 'Angebot anfragen') : null,
        darf.vertraegePflegen() && !v.nachfolger ? el('button', {class: 'btn', type: 'button', text: 'Folgevertrag anlegen', onclick: () => folgevertragStep(v.id)}) : null,
        darf.vertraegePflegen() ? el('button', {class: 'btn primary', type: 'button', id: 'v-bearbeiten', text: 'Bearbeiten / bestätigen', onclick: () => vertragForm(v, {})}) : null,
        el('button', {class: 'btn', type: 'button', text: 'Schließen', onclick: closeModal})));
  }

  // Hochladen: PDF oder Foto · Vorschlag · Mensch prüft und bestätigt
  const VERTRAG_BEISPIEL = {datei: 'Beispiel-Wartungsvertrag.pdf', text: [
    'Wartungsvertrag Wasseraufbereitung', 'Vertragsnummer: WV-2027-118', 'zwischen', 'Aqua Technik Service GmbH, Industriestraße 4, 00000 Musterstadt', '– Auftragnehmer –', 'und dem Schwimmbad – Auftraggeber –',
    '§ 1 Gegenstand: Wartung der Filteranlage, Dosiertechnik sowie Mess- und Regeltechnik, zwei Wartungen pro Jahr.',
    '§ 2 Laufzeit: Der Vertrag beginnt am 01.01.2027 und hat eine Laufzeit von 24 Monaten.',
    '§ 3 Kündigung: Der Vertrag kann mit einer Frist von drei Monaten zum Ende der Laufzeit gekündigt werden. Wird er nicht gekündigt, verlängert er sich stillschweigend.',
    '§ 4 Vergütung: Die Wartungspauschale beträgt 6.480,00 € pro Jahr zzgl. Umsatzsteuer.', 'Musterstadt, 15.11.2026'].join('\n')};
  function vertragNeuStep() {
    if (!darf.vertraegePflegen()) { closeModal(); return; }
    mdSet(closeModal, el('h2', {id: 'scan-title', text: 'Vertrag hochladen'}),
      el('p', {class: 'note', text: 'Das Dashboard liest Partner, Beginn, Laufzeit, Kündigungsfrist, Verlängerung und Betrag aus und macht einen Vorschlag. Unsichere Werte sind gelb. Gespeichert wird erst, wenn du geprüft und bestätigt hast. Keine Personalverträge.'}),
      el('button', {class: 'dropzone', type: 'button', id: 'v-datei', onclick: pickVertrag}, el('b', {text: 'Vertrag wählen'}), el('small', {text: 'PDF oder Foto'})),
      SERVER ? null : el('p', {class: 'sub-h', style: 'margin-top:14px', text: 'Oder für die Demo'}),
      SERVER ? null : el('div', {class: 'docs'}, el('button', {class: 'doc', type: 'button', id: 'v-beispiel', onclick: () => vertragVorschlag(vertragAusText(VERTRAG_BEISPIEL.text), VERTRAG_BEISPIEL.datei, 'text')},
        el('span', {class: 'fn', text: VERTRAG_BEISPIEL.datei}), el('b', {text: 'Beispiel-Wartungsvertrag (erfunden)'}), el('small', {text: 'zeigt das Auslesen mit unsicheren Feldern'}))),
      el('div', {class: 'modal-actions'}, el('button', {class: 'btn', type: 'button', text: 'Ohne Datei eintragen', onclick: () => vertragForm(null, {neu: true})}),
        el('button', {class: 'btn', type: 'button', text: 'Abbrechen', onclick: closeModal})));
  }
  function pickVertrag() {
    const inp = el('input', {type: 'file', accept: 'application/pdf,.pdf,image/*', style: 'display:none'});
    inp.addEventListener('change', () => { if (inp.files && inp.files[0]) vertragImport(inp.files[0]); });
    document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
  }
  const ZAHLWORT = {ein: 1, eine: 1, einen: 1, einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, achtzehn: 18, vierundzwanzig: 24, sechsunddreißig: 36};
  const ZN = '(\\d{1,3}|ein(?:e[mnr]?)?|zwei|drei|vier|fünf|sechs|sieben|acht(?:zehn)?|neun|zehn|elf|zwölf|vierundzwanzig|sechsunddreißig)';
  const zahlWort = (x) => (/^\d+$/.test(x) ? Number(x) : ZAHLWORT[String(x).toLowerCase()] || 0);
  const DAT = '(\\d{1,2}\\.\\s?\\d{1,2}\\.\\s?\\d{2,4})';
  // Liest typische deutsche Verträge aus dem Text. Gibt nur zurück, was wirklich im Text steht; alles andere ist „unsicher“.
  function vertragAusText(text) {
    const t = String(text || ''), lines = t.split('\n').map((x) => x.trim()).filter(Boolean), unsicher = new Set(), v = {};
    const m1 = (re) => { const m = t.match(re); return m ? m : null; };
    // Art
    v.art = /miet|vermiet|nutzungsvertrag|überlassung|hallenzeit|bahnenbeleg|schulschwimm|belegungsplan/i.test(t) ? 'Vermietung'
      : /versicherung|police|prämie|versicherungsschein/i.test(t) ? 'Versicherung/Sonstiges'
      : /wartung|liefer|bezug|versorg|reinigung|service|energie|strom|gas|wasser|chemie/i.test(t) ? 'Lieferung/Wartung' : '';
    if (!v.art) { v.art = 'Lieferung/Wartung'; unsicher.add('art'); }
    // Partner: bekannter Partner im Text, sonst Zeile mit Rechtsform (dann unsicher)
    const bekannt = [...new Set([...S.vertraege.map((x) => x.partner), ...bekannteLieferanten().keys()])].filter((n) => n && n.length > 3);
    v.partner = bekannt.find((n) => t.toLowerCase().includes(n.toLowerCase())) || '';
    if (!v.partner) {
      const kand = lines.filter((l) => !/schwimmbad|hallenbad|freibad|stadtwerke|auftraggeber|vermieter\b/i.test(l));
      const firma = kand.find((l) => /\b(GmbH|AG|KG|OHG|UG|e\.\s?K\.|GbR|e\.\s?V\.|SE|VVaG|mbH)\b/.test(l));
      if (firma) v.partner = firma.split(/,|\s[·|•–-]\s/)[0].trim().slice(0, 80);
      unsicher.add('partner');
    }
    // Gegenstand: Überschrift mit „…vertrag“
    const kopf = lines.find((l) => l.length < 90 && /vertrag\b|vereinbarung\b|versicherung\b/i.test(l) && !/^§|nummer|nr\./i.test(l));
    v.gegenstand = kopf || '';
    const nr = m1(/(?:Vertrags|Versicherungsschein|Policen|Kunden|Miet)[\s-]*(?:nummer|nr\.?)\s*[:.]?\s*([A-Za-z0-9][A-Za-z0-9\-\/.]*\d[A-Za-z0-9\-\/]*)/i);
    v.nummer = nr ? nr[1].replace(/[.]$/, '') : '';
    if (!v.nummer) unsicher.add('nummer');
    // Beginn und Ende
    const vb = m1(new RegExp('vom\\s*' + DAT + '\\s*(?:bis|–|-)\\s*(?:zum\\s*)?' + DAT, 'i'));
    const mb = vb ? [0, vb[1]] : m1(new RegExp('(?:Vertragsbeginn|Versicherungsbeginn|Mietbeginn|Beginn|beginnt\\s*(?:am|mit\\s*dem)|gültig\\s*ab|in\\s*Kraft\\s*(?:am|ab)|ab\\s*dem)\\D{0,25}?' + DAT, 'i'));
    const me = vb ? [0, vb[2]] : m1(new RegExp('(?:Vertragsende|Versicherungsablauf|Ablauf(?:datum)?|endet\\s*(?:am|mit\\s*(?:dem|Ablauf\\s*des))|gültig\\s*bis|befristet\\s*bis)\\D{0,25}?' + DAT, 'i'));
    v.beginn = mb ? deDatum(mb[1].replace(/\s/g, '')) : ''; v.ende = me ? deDatum(me[1].replace(/\s/g, '')) : '';
    if (!v.beginn) unsicher.add('beginn');
    // Laufzeit
    const lz = m1(new RegExp('(?:Laufzeit|Vertragsdauer|Dauer)[^\\n.]{0,40}?' + ZN + '\\s*(Monat|Jahr)', 'i'));
    v.laufzeit = lz ? zahlWort(lz[1]) * (/jahr/i.test(lz[2]) ? 12 : 1) : 0;
    if (!v.ende && !v.laufzeit) { unsicher.add('ende'); unsicher.add('laufzeit'); }
    // Kündigungsfrist
    // Codex v28 Nr. 3: ausdrückliche „Kündigungsfrist …“ oder „… Monate vor/zum Ende“ gilt als erkannt; jede andere Zahl nach „kündig…“ nur als unsicherer Vorschlag
    const kf1 = m1(new RegExp('Kündigungsfrist[^\\n.]{0,40}?' + ZN + '\\s*(Monat|Woche|Tag)', 'i')) || m1(new RegExp(ZN + '\\s*(Monat|Woche|Tag)\\w*\\s*(?:vor|zum)\\s*(?:dem\\s*)?(?:Ablauf|Ende|Laufzeitende)', 'i'));
    const kf = kf1 || m1(new RegExp('kündig\\w*[^\\n]{0,60}?' + ZN + '\\s*(Monat|Woche|Tag)', 'i'));
    v.kuendZahl = kf ? zahlWort(kf[1]) : 0; v.kuendEinheit = kf ? (/woche/i.test(kf[2]) ? 'Wochen' : /tag/i.test(kf[2]) ? 'Tage' : 'Monate') : 'Monate';
    if (kf && !kf1) unsicher.add('kuend');
    if (!v.kuendZahl) unsicher.add('kuend');
    // Automatische Verlängerung
    const nein = /verlängert\s+sich\s+nicht|keine\s+(?:automatische|stillschweigende)\s+Verlängerung|endet\s+automatisch|ohne\s+dass\s+es\s+einer\s+Kündigung\s+bedarf/i.test(t);
    const vl = m1(new RegExp('verlänger\\w*\\s+sich[^\\n.]{0,60}?um\\s*(?:jeweils\\s*)?(?:weitere\\s*)?' + ZN + '\\s*(Monat|Jahr)', 'i'));
    if (nein) { v.auto = false; v.verlaengerung = 0; }
    else if (vl) { v.auto = true; v.verlaengerung = zahlWort(vl[1]) * (/jahr/i.test(vl[2]) ? 12 : 1); }
    else if (/verlänger\w*\s+sich|stillschweigend|automatisch\s+verlänger/i.test(t)) { v.auto = true; v.verlaengerung = 0; unsicher.add('verlaengerung'); }
    else { v.auto = false; v.verlaengerung = 0; unsicher.add('auto'); }
    // Betrag pro Jahr (monatlich × 12, vierteljährlich × 4)
    const AMT = '(\\d{1,3}(?:[.\\s ]\\d{3})*,\\d{2}|\\d+,\\d{2}|\\d{1,3}(?:\\.\\d{3})+)';
    const jb = m1(new RegExp('(?:Jahres(?:betrag|prämie|miete|pauschale|entgelt|beitrag|vergütung)|jährlich|pro\\s*Jahr|je\\s*Jahr|p\\.\\s?a\\.)[^\\n\\d]{0,40}' + AMT, 'i')) || m1(new RegExp(AMT + '\\s*(?:€|EUR)?\\s*(?:netto\\s*)?(?:pro|je)\\s*Jahr', 'i'));
    const mb2 = !jb && (m1(new RegExp('(?:monatlich|pro\\s*Monat|je\\s*Monat|Monats(?:betrag|miete|pauschale|abschlag)|Abschlag)[^\\n\\d]{0,40}' + AMT, 'i')) || m1(new RegExp(AMT + '\\s*(?:€|EUR)?\\s*(?:netto\\s*)?(?:pro|je)\\s*Monat', 'i')));
    const qb = !jb && !mb2 && m1(new RegExp('(?:vierteljährlich|pro\\s*Quartal|je\\s*Quartal)[^\\n\\d]{0,40}' + AMT, 'i'));
    v.betragJahr = jb ? deZahl(jb[1]) : mb2 ? r2(deZahl(mb2[1]) * 12) : qb ? r2(deZahl(qb[1]) * 4) : 0;
    if (!v.betragJahr) unsicher.add('betragJahr');
    // Kostenstelle (bei Vermietung keine: das sind Einnahmen)
    v.kst = v.art === 'Vermietung' ? '' : kstTreffer(t + ' ' + v.gegenstand) || ''; // Codex v28 Nr. 2: ohne Treffer leer und gelb, kein Ersatzwert
    if (v.art !== 'Vermietung') unsicher.add('kst'); // Codex v28 Nr. 2: Die Kostenstelle steht nie im Vertrag – sie ist nur ein Vorschlag nach Stichworten und bleibt gelb, bis ein Mensch sie bestätigt
    return {v, unsicher: [...unsicher]};
  }
  async function vertragClaudeLiest(text, bild) {
    const prompt = 'Du liest einen Vertrag eines Schwimmbads (heute ist der ' + dLong(TODAY) + '). Antworte nur mit einem JSON-Objekt dieser Form: '
      + '{"art": "", "partner": "", "gegenstand": "", "nummer": "", "beginn": "JJJJ-MM-TT", "ende": "JJJJ-MM-TT", "laufzeit_monate": 0, "kuendigung_zahl": 0, "kuendigung_einheit": "Monate", '
      + '"auto_verlaengerung": false, "verlaengerung_monate": 0, "betrag_jahr": 0, "kostenstelle": "", "unsicher": []}. '
      + 'art ist genau einer dieser Werte: ' + V_ARTEN.join(', ') + '. kuendigung_einheit ist Monate, Wochen oder Tage. kostenstelle ist leer bei Vermietung, sonst genau einer dieser Werte: ' + KST.join(', ') + '. '
      + 'betrag_jahr = Betrag pro Jahr in Euro (monatliche Beträge mal 12). partner = der Vertragspartner des Schwimmbads, nicht das Schwimmbad selbst. '
      + 'Erfinde nichts: Was nicht ausdrücklich im Vertrag steht, bleibt "" bzw. 0. unsicher = Liste der Feldnamen (art, partner, nummer, beginn, ende, laufzeit, kuend, auto, verlaengerung, betragJahr, kst), '
      + 'die fehlen, nicht eindeutig sind oder die du ableiten musstest. Ist es ein Arbeits- oder Personalvertrag oder gar kein Vertrag, setze partner auf "".'
      + (text ? '\n\nVertragstext:\n' + text.slice(0, 30000) : '');
    const r = await hsample.json(prompt, bild ? {images: [(await alsJpeg(bild)) || bild]} : {});
    if (!r || typeof r !== 'object' || !r.partner) return null;
    const ok = (d) => (istDatum(d) ? d : '');
    const v = {art: V_ARTEN.includes(r.art) ? r.art : 'Lieferung/Wartung', partner: String(r.partner || '').slice(0, 120), gegenstand: String(r.gegenstand || '').slice(0, 120), nummer: String(r.nummer || '').slice(0, 60),
      beginn: ok(r.beginn), ende: ok(r.ende), laufzeit: Math.max(0, Math.round(Number(r.laufzeit_monate) || 0)), kuendZahl: Math.max(0, Math.round(Number(r.kuendigung_zahl) || 0)),
      kuendEinheit: V_EINHEITEN.includes(r.kuendigung_einheit) ? r.kuendigung_einheit : 'Monate', auto: r.auto_verlaengerung === true, verlaengerung: Math.max(0, Math.round(Number(r.verlaengerung_monate) || 0)),
      betragJahr: Math.max(0, Number(r.betrag_jahr) || 0), kst: KST.includes(r.kostenstelle) ? r.kostenstelle : ''};
    const u = new Set((Array.isArray(r.unsicher) ? r.unsicher : []).filter((x) => V_FELD[x]));
    if (!v.beginn) u.add('beginn'); if (!v.ende && !v.laufzeit) { u.add('ende'); u.add('laufzeit'); } if (!v.kuendZahl) u.add('kuend'); if (v.auto && !v.verlaengerung) u.add('verlaengerung');
    if (!v.betragJahr) u.add('betragJahr'); if (!v.nummer) u.add('nummer'); if (v.art !== 'Vermietung') u.add('kst'); // Kostenstelle steht nie im Vertrag: immer bestätigen lassen
    return {v, unsicher: [...u]};
  }
  async function vertragImport(file) {
    if (!darf.vertraegePflegen()) return;
    const istPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name), istBild = /^image\//.test(file.type);
    if (!istPdf && !istBild) { toast('Bitte den Vertrag als PDF oder Foto wählen.', 'crit'); return; }
    const stat = el('div', {class: 'hthink', text: istPdf ? 'PDF wird geöffnet …' : 'Bild wird vorbereitet …'});
    mdSet(vertragNeuStep, el('h2', {id: 'scan-title', text: 'Vertrag wird gelesen'}),
      el('div', {class: 'scanning'}, el('div', {class: 'fn', style: 'font-family:var(--f-num);color:var(--accent)', text: file.name}), stat, el('div', {class: 'scanline'}, el('span'))));
    const my = step;
    let text = '', bild = null, d = null, quelle = '', fehler = '';
    try { if (istPdf) { stat.textContent = 'Text wird aus dem PDF gelesen …'; ({text, bild} = await pdfLesen(file, 12)); } else bild = file; }
    catch (e) { fehler = istPdf ? 'Das PDF konnte nicht geöffnet werden. Zum Lesen von PDFs braucht das Dashboard einmal kurz Internet.' : 'Das Bild konnte nicht geöffnet werden.'; }
    const mitText = text.replace(/\s/g, '').length > 30;
    if ((mitText || bild) && !hReady) { stat.textContent = 'Verbindung zu Claude wird aufgebaut …'; await warteAufClaude(); }
    if (hsample && (mitText || (bild && hImg))) {
      stat.textContent = 'Claude liest den Vertrag …';
      try { d = await vertragClaudeLiest(mitText ? text : '', mitText ? null : bild); if (d) quelle = 'claude'; } catch (e) { d = null; }
    }
    if (!d && mitText) { d = vertragAusText(text); quelle = 'text'; }
    if (ov.hidden || step !== my) return;
    if (!d) { vertragForm(null, {neu: true, datei: file.name, hinweis: fehler || (istBild ? 'Fotos kann nur Claude auslesen (auf claude.ai, angemeldet). Bitte die Angaben eintragen.' : 'In diesem PDF steht kein lesbarer Text (vermutlich eingescannt). Bitte die Angaben eintragen.')}); return; }
    vertragVorschlag(d, file.name, quelle);
  }
  function vertragVorschlag(d, datei, quelle) {
    vertragForm({...d.v, unsicher: d.unsicher, dokument: datei}, {neu: true, datei, quelle,
      hinweis: `${quelle === 'claude' ? 'Claude hat' : 'Das Dashboard hat'} „${datei}“ gelesen. ` + (d.unsicher.length ? `Gelb und bitte prüfen: ${d.unsicher.map((x) => V_FELD[x]).join(', ')}.` : 'Bitte alle Angaben mit dem Vertrag vergleichen.')});
  }

  // Formular: neu, aus Vorschlag, bearbeiten, Folgevertrag. Unsichere Felder sind gelb und werden mit „geprüft“ bestätigt.
  function vertragForm(v0, o) {
    if (!darf.vertraegePflegen()) { closeModal(); return; }
    const alt = v0 && v0.id ? S.vertraege.find((x) => x.id === v0.id) : null;
    const v = {art: 'Lieferung/Wartung', partner: '', gegenstand: '', nummer: '', beginn: '', ende: '', laufzeit: 0, kuendZahl: 0, kuendEinheit: 'Monate', auto: false, verlaengerung: 0, betragJahr: 0, kst: '', unsicher: [], ...(v0 || {})};
    const uns = new Set(v.unsicher || []);
    const inp = (id, val, typ = 'text') => el('input', {id, type: typ, value: val == null ? '' : String(val), ...(typ === 'number' ? {min: '0', step: typ === 'number' ? '1' : null} : {})});
    const c = {art: el('select', {id: 'vf-art'}, ...V_ARTEN.map((a) => new Option(a, a, false, a === v.art))), partner: inp('vf-partner', v.partner), gegenstand: inp('vf-gegenstand', v.gegenstand),
      nummer: inp('vf-nummer', v.nummer), beginn: inp('vf-beginn', v.beginn, 'date'), ende: inp('vf-ende', v.ende, 'date'), laufzeit: inp('vf-laufzeit', v.laufzeit || '', 'number'),
      kuendZahl: inp('vf-kuend', v.kuendZahl || '', 'number'), kuendEinheit: el('select', {id: 'vf-kuend-einheit'}, ...V_EINHEITEN.map((a) => new Option(a, a, false, a === v.kuendEinheit))),
      auto: el('input', {type: 'checkbox', id: 'vf-auto', checked: v.auto ? '' : false}), verlaengerung: inp('vf-verl', v.verlaengerung || '', 'number'),
      betragJahr: el('input', {type: 'number', step: '0.01', min: '0', id: 'vf-betrag', value: v.betragJahr ? String(v.betragJahr) : ''}),
      kst: el('select', {id: 'vf-kst'}, ...(wirk().kst ? [] : [new Option('– ohne (z. B. Vermietung) –', '')]), ...KST.filter((k) => darf.kstSehen(k)).map((k) => new Option(k, k, false, k === v.kst)))};
    const haken = {};
    const fld = (feld, label, ctl, hilfe) => {
      const lb = el('label', {class: 'field' + (uns.has(feld) ? ' v-unsicher' : ''), 'data-feld': feld}, document.createTextNode(label), ctl, hilfe ? el('span', {class: 'conf', text: hilfe}) : null);
      if (uns.has(feld)) {
        haken[feld] = el('input', {type: 'checkbox', id: 'vf-ok-' + feld});
        haken[feld].addEventListener('change', () => lb.classList.toggle('v-unsicher', !haken[feld].checked));
        lb.append(el('span', {class: 'v-pruef'}, haken[feld], document.createTextNode(' geprüft – stimmt mit dem Vertrag überein')));
      }
      return lb;
    };
    // Wer einen Wert selbst einträgt oder ändert, hat ihn geprüft
    const bindeFeld = (feld, ...ctls) => ctls.forEach((x) => x.addEventListener('input', () => { if (haken[feld] && !haken[feld].checked) { haken[feld].checked = true; haken[feld].dispatchEvent(new Event('change')); } }));
    bindeFeld('art', c.art); bindeFeld('partner', c.partner); bindeFeld('nummer', c.nummer); bindeFeld('beginn', c.beginn); bindeFeld('ende', c.ende); bindeFeld('laufzeit', c.laufzeit);
    bindeFeld('kuend', c.kuendZahl, c.kuendEinheit); bindeFeld('auto', c.auto); bindeFeld('verlaengerung', c.verlaengerung); bindeFeld('betragJahr', c.betragJahr); bindeFeld('kst', c.kst);
    const lesen = () => ({art: c.art.value, partner: c.partner.value.trim(), gegenstand: c.gegenstand.value.trim(), nummer: c.nummer.value.trim(), beginn: c.beginn.value, ende: c.ende.value,
      laufzeit: Math.max(0, Math.round(Number(c.laufzeit.value) || 0)), kuendZahl: Math.max(0, Math.round(Number(c.kuendZahl.value) || 0)), kuendEinheit: c.kuendEinheit.value,
      auto: c.auto.checked, verlaengerung: Math.max(0, Math.round(Number(c.verlaengerung.value) || 0)), betragJahr: Math.max(0, r2(Number(c.betragJahr.value) || 0)), kst: c.kst.value,
      unsicher: [...uns].filter((f) => !(haken[f] && haken[f].checked))});
    const vorschau = el('p', {class: 'flow', id: 'vf-vorschau'});
    const zeigeVorschau = () => { const f = vertragFristen({...lesen(), status: alt ? alt.status : 'aktiv'});
      vorschau.textContent = `Berechnet: Ende ${dLong(f.ende) || '–'}${f.verlaengert ? ` (nach ${f.verlaengert} automatischen Verlängerungen)` : ''} · letzter Kündigungstag ${dLong(f.kuendTag) || '–'}` + (f.fehlt.length ? ` · bitte prüfen: ${f.fehlt.join(', ')}` : f.tage != null ? ` · ${f.fristArt} in ${f.tage} Tagen` : ''); };
    Object.values(c).forEach((x) => { x.addEventListener('input', zeigeVorschau); x.addEventListener('change', zeigeVorschau); });
    const fb = fehlerBox();
    mdSet(alt ? () => vertragStep(alt.id) : closeModal, el('h2', {id: 'scan-title', text: o.folge ? 'Folgevertrag anlegen' : alt ? 'Vertrag bearbeiten / bestätigen' : 'Vertrag prüfen und speichern'}),
      o.hinweis ? el('p', {class: uns.size ? 'v-hinweis' : 'note', id: 'vf-hinweis', text: o.hinweis}) : null,
      el('div', {class: 'form'}, fld('art', 'Art', c.art), fld('partner', 'Vertragspartner', c.partner), el('label', {class: 'field'}, document.createTextNode('Gegenstand'), c.gegenstand),
        fld('nummer', 'Vertragsnummer', c.nummer), fld('beginn', 'Beginn', c.beginn), fld('laufzeit', 'Laufzeit in Monaten', c.laufzeit, 'Ende wird daraus berechnet, wenn kein Enddatum eingetragen ist'),
        fld('ende', 'Ende (wenn im Vertrag genannt)', c.ende), fld('kuend', 'Kündigungsfrist', el('div', {style: 'display:flex;gap:6px'}, c.kuendZahl, c.kuendEinheit), 'vor Ende der Laufzeit'),
        fld('auto', 'Verlängert sich automatisch', el('span', {}, c.auto, document.createTextNode(' ja'))), fld('verlaengerung', 'Verlängerung um Monate', c.verlaengerung),
        fld('betragJahr', 'Betrag pro Jahr (€)', c.betragJahr, 'bei Vermietung: Einnahme'), fld('kst', 'Kostenstelle', c.kst)),
      vorschau,
      el('p', {class: 'note', style: 'margin-top:10px', text: 'Hinweis: Das Dashboard berechnet die Fristen nur aus diesen Angaben. Es ersetzt keine rechtliche Prüfung.'}), fb,
      el('div', {class: 'modal-actions'}, el('button', {class: 'btn', type: 'button', text: 'Abbrechen', onclick: alt ? () => vertragStep(alt.id) : closeModal}),
        el('button', {class: 'btn primary', type: 'button', id: 'vf-ok', text: alt ? 'Speichern' : 'Bestätigen und speichern', onclick: async () => {
          const n = lesen();
          if (!n.partner) return zeigeFehler(fb, 'Bitte den Vertragspartner eintragen.');
          if (n.beginn && n.ende && n.ende < n.beginn) return zeigeFehler(fb, 'Das Ende liegt vor dem Beginn.');
          if (n.kst && !darf.kstSehen(n.kst)) return zeigeFehler(fb, 'Diese Kostenstelle ist für dich nicht freigegeben.');
          const wort = alt ? 'geändert' : o.folge ? 'Folgevertrag angelegt' : 'hochgeladen und bestätigt';
          if (SERVER) {
            try {
              const daten = {...n, dokument: v.dokument || o.datei || ''};
              if (alt) await api(`vertrag/${encodeURIComponent(alt.id)}`, daten, 'PUT');
              else if (o.folge) await api(`vertrag/${encodeURIComponent(o.folge)}/folgevertrag`, daten);
              else await api('vertrag', daten);
              toast(`Vertrag ${n.partner}: ${wort}.`); await serverDatenLaden(); closeModal();
            } catch (e) { zeigeFehler(fb, e.message); }
            return;
          }
          if (alt) { Object.assign(alt, n); log('Vertrag', `${n.partner}: geändert` + (n.unsicher.length ? ` (noch unbestätigt: ${n.unsicher.map((x) => V_FELD[x]).join(', ')})` : ' · alle Angaben bestätigt'), alt.id); }
          else {
            const neu = {...n, id: neueId('v'), status: 'aktiv', dokument: v.dokument || o.datei || '', vorgaenger: o.folge || '', nachfolger: ''};
            S.vertraege.push(neu);
            if (o.folge) { const a = S.vertraege.find((x) => x.id === o.folge); if (a) a.nachfolger = neu.id; }
            log('Vertrag', `${n.partner}: ${wort}` + (n.unsicher.length ? ` (unbestätigt: ${n.unsicher.map((x) => V_FELD[x]).join(', ')})` : ''), neu.id);
          }
          closeModal(); renderAll(); toast(`Vertrag ${n.partner}: ${wort}.`);
        }})));
    zeigeVorschau();
  }
  function folgevertragStep(id) {
    const a = S.vertraege.find((x) => x.id === id); if (!a || a.nachfolger) return;
    const f = vertragFristen(a);
    vertragForm({art: a.art, partner: a.partner, gegenstand: a.gegenstand, nummer: '', beginn: f.ende ? addDays(f.ende, 1) : '', ende: '', laufzeit: a.laufzeit, kuendZahl: a.kuendZahl, kuendEinheit: a.kuendEinheit,
      auto: a.auto, verlaengerung: a.verlaengerung, betragJahr: a.betragJahr, kst: a.kst, unsicher: ['nummer', 'beginn', 'laufzeit', 'betragJahr']},
    {neu: true, folge: a.id, hinweis: `Übernommen aus dem bisherigen Vertrag. Gelb: bitte mit dem neuen Vertrag vergleichen. Der bisherige Vertrag bleibt in der Historie und wird „ersetzt durch Folgevertrag“.`});
  }

  // Schreiben: Kündigung, Verlängerung, Angebotsanfrage – immer erst Entwurf, dann Freigabe durch eine zweite Person
  function schreibenVorlage(art, v) {
    const f = vertragFristen(v), wer = ICH ? ICH.name : '';
    const kopf = ['[Absender: Name und Anschrift des Schwimmbads]', '', v.partner, '[Anschrift ergänzen]', '', `[Ort], ${dLong(TODAY)}`, ''];
    const bez = `${v.gegenstand || 'Vertrag'}${v.nummer ? ', Vertragsnummer ' + v.nummer : ''}`;
    const ende = dLong(f.ende) || '[Vertragsende ergänzen]';
    const text = art === 'kuendigung' ? [`Betreff: Kündigung – ${bez}`, '', 'Sehr geehrte Damen und Herren,', '',
      `hiermit kündigen wir den oben genannten Vertrag fristgerecht zum ${ende}, hilfsweise zum nächstmöglichen Termin.`, '',
      'Bitte bestätigen Sie uns den Eingang dieser Kündigung und das Vertragsende schriftlich.']
      : art === 'verlaengerung' ? [`Betreff: Verlängerung – ${bez}`, '', 'Sehr geehrte Damen und Herren,', '',
        `der oben genannte Vertrag läuft nach unseren Unterlagen bis zum ${ende}. Wir möchten ihn über diesen Termin hinaus verlängern.`, '',
        'Bitte senden Sie uns Ihr Angebot mit den Bedingungen und Preisen für die Verlängerung zu.']
      : [`Betreff: Anfrage – Angebot für ${v.gegenstand || 'die Leistung aus dem Vertrag'}${v.nummer ? ' (bisher Vertragsnummer ' + v.nummer + ')' : ''}`, '', 'Sehr geehrte Damen und Herren,', '',
        `der bisherige Vertrag läuft nach unseren Unterlagen bis zum ${ende}. Für die Zeit danach bitten wir um ein Angebot.`, '',
        'Bitte nennen Sie uns Leistungsumfang, Preise, Laufzeit und Kündigungsfrist.'];
    return [...kopf, ...text, '', 'Mit freundlichen Grüßen', '', wer].join('\n');
  }
  function schreibenNeu(vid, art) {
    const v = S.vertraege.find((x) => x.id === vid); if (!v || !darf.vertragEntwurf()) return;
    const text = schreibenVorlage(art, v);
    if (SERVER) { api(`vertrag/${encodeURIComponent(vid)}/schreiben`, {art, text}).then(async (r) => { toast(`${S_ARTEN[art]}: Entwurf erstellt.`); await serverDatenLaden(); schreibenStep(r && r.id); })
      .catch((e) => toast(e.message, 'crit')); return; }
    const s = {id: neueId('s'), vertragId: vid, art, text, status: 'Entwurf', datum: TODAY, erstelltVon: ICH ? ICH.id : '', erstelltName: ICH ? ICH.name : '', bearbeiter: ICH ? [ICH.id] : [], freigegebenName: '', grund: ''};
    S.schreiben.push(s); log('Vertrag', `${S_ARTEN[art]} an ${v.partner}: Entwurf erstellt`, v.id); renderAll(); schreibenStep(s.id);
  }
  function schreibenStep(id) {
    const s = S.schreiben.find((x) => x.id === id); if (!s || !schreibenSichtbar(s)) { closeModal(); return; }
    const v = S.vertraege.find((x) => x.id === s.vertragId);
    const bearbeitbar = (s.status === 'Entwurf' || s.status === 'abgelehnt') && darf.vertragEntwurf();
    const ta = el('textarea', {id: 'vs-text', class: 'brief', rows: '18', ...(bearbeitbar ? {} : {readonly: ''})}); ta.value = s.text;
    const fb = fehlerBox(), eigen = !!(ICH && (s.bearbeiter || []).includes(ICH.id));
    const sAktion = async (pfad, daten, meldung, demo) => {
      if (SERVER) { try { await api(`schreiben/${encodeURIComponent(s.id)}/${pfad}`, daten); toast(meldung); await serverDatenLaden(); schreibenStep(s.id); } catch (e) { zeigeFehler(fb, e.message); } return; }
      demo(); renderAll(); toast(meldung); schreibenStep(s.id);
    };
    const merkeText = () => { if (ta.value !== s.text) { s.text = ta.value; if (ICH && !(s.bearbeiter || []).includes(ICH.id)) s.bearbeiter = [...(s.bearbeiter || []), ICH.id]; } };
    const grund = el('input', {id: 'vs-grund', placeholder: 'Grund der Ablehnung (Pflicht)'});
    const banner = s.status === 'freigegeben' || s.status === 'versendet'
      ? el('p', {class: 'flow', id: 'vs-vermerk', text: `Freigegeben von ${s.freigegebenName || '–'}${s.freigegebenAm ? ' am ' + dLong(s.freigegebenAm) : ''}. ${PRUEF_VERMERK}`})
      : el('p', {class: 'v-hinweis', id: 'vs-entwurf', text: `${ENTWURF_VERMERK}. ${PRUEF_VERMERK}`});
    mdSet(() => (v ? vertragStep(v.id) : closeModal()), el('h2', {id: 'scan-title', text: `${S_ARTEN[s.art]} · ${v ? v.partner : ''}`}),
      el('p', {class: 'note', text: `Status: ${s.status} · erstellt von ${s.erstelltName || '–'} am ${dLong(s.datum)}` + (s.grund ? ` · abgelehnt: ${s.grund}` : '')}),
      banner, ta,
      s.status === 'in Freigabe' && darf.vertragFreigeben(s) ? el('div', {class: 'form', style: 'margin-top:10px'}, el('label', {class: 'field'}, document.createTextNode('Ablehnen nur mit Grund'), grund)) : null,
      s.status === 'in Freigabe' && eigen && wirk().vertragFreigeben ? el('p', {class: 'note', id: 'vs-vieraugen', style: 'margin-top:10px', text: 'Diesen Entwurf hast du selbst geschrieben oder geändert. Freigeben muss eine andere Person (Vier-Augen-Prinzip).'}) : null,
      fb,
      el('div', {class: 'modal-actions'},
        bearbeitbar ? el('button', {class: 'btn', type: 'button', id: 'vs-speichern', text: 'Entwurf speichern', onclick: () => sAktion('text', {text: ta.value}, 'Entwurf gespeichert.', merkeText)}) : null,
        bearbeitbar ? el('button', {class: 'btn primary', type: 'button', id: 'vs-einreichen', text: 'Zur Freigabe einreichen', onclick: () => {
          if (!ta.value.trim()) return zeigeFehler(fb, 'Das Schreiben ist leer.');
          sAktion('einreichen', {text: ta.value}, 'Zur Freigabe eingereicht.', () => { merkeText(); s.status = 'in Freigabe'; s.grund = ''; log('Vertrag', `${S_ARTEN[s.art]} an ${v.partner}: zur Freigabe eingereicht`, v.id); }); }}) : null,
        s.status === 'in Freigabe' && darf.vertragFreigeben(s) ? el('button', {class: 'btn', type: 'button', id: 'vs-ablehnen', text: 'Ablehnen', onclick: () => {
          const g = grund.value.trim(); if (g.length < 5) return zeigeFehler(fb, 'Bitte einen Grund angeben (mindestens 5 Zeichen).');
          sAktion('ablehnen', {grund: g}, 'Schreiben abgelehnt.', () => { s.status = 'abgelehnt'; s.grund = g; log('Vertrag', `${S_ARTEN[s.art]} an ${v.partner}: abgelehnt (${g})`, v.id); }); }}) : null,
        s.status === 'in Freigabe' && darf.vertragFreigeben(s) ? el('button', {class: 'btn primary', type: 'button', id: 'vs-freigeben', text: 'Freigeben', onclick: () =>
          sAktion('freigabe', {}, 'Schreiben freigegeben.', () => { s.status = 'freigegeben'; s.freigegebenName = ICH ? ICH.name : ''; s.freigegebenVon = ICH ? ICH.id : ''; s.freigegebenAm = TODAY; log('Vertrag', `${S_ARTEN[s.art]} an ${v.partner}: freigegeben`, v.id); })}) : null,
        el('button', {class: 'btn', type: 'button', id: 'vs-drucken', text: s.status === 'freigegeben' || s.status === 'versendet' ? 'Drucken' : 'Entwurf drucken', onclick: () => schreibenDrucken(s, ta.value)}),
        el('button', {class: 'btn', type: 'button', text: 'Als Datei speichern', onclick: () => dateiAnbieten(`${S_ARTEN[s.art]}_${(v ? v.partner : '').replace(/[^A-Za-z0-9ÄÖÜäöüß]+/g, '-')}_${TODAY}.txt`,
          (s.status === 'freigegeben' || s.status === 'versendet' ? '' : ENTWURF_VERMERK.toUpperCase() + '\n\n') + ta.value + '\n\n---\nInterner Vermerk (nicht mitsenden): ' + (s.freigegebenName ? `freigegeben von ${s.freigegebenName}. ` : 'noch nicht freigegeben. ') + PRUEF_VERMERK, 'text/plain;charset=utf-8')}),
        s.status === 'freigegeben' && darf.vertragEntwurf() ? el('button', {class: 'btn', type: 'button', id: 'vs-versendet', text: 'Als versendet vermerken', onclick: () =>
          sAktion('versendet', {}, s.art === 'kuendigung' ? 'Versendet vermerkt. Der Vertrag steht jetzt auf „gekündigt“.' : 'Versendet vermerkt.', () => {
            s.status = 'versendet'; s.versendetAm = TODAY;
            if (s.art === 'kuendigung' && v) { const f = vertragFristen(v); v.ende = f.ende; v.status = 'gekündigt'; }
            log('Vertrag', `${S_ARTEN[s.art]} an ${v.partner}: versendet`, v.id); })}) : null,
        el('button', {class: 'btn', type: 'button', text: 'Schließen', onclick: closeModal})));
  }
  function schreibenDrucken(s, text) {
    let box = $('#druck'); if (!box) { box = el('div', {id: 'druck'}); document.body.append(box); }
    const frei = s.status === 'freigegeben' || s.status === 'versendet';
    box.replaceChildren(frei ? null : el('p', {class: 'entwurf', text: ENTWURF_VERMERK.toUpperCase()}), el('div', {class: 'brief', text}),
      el('p', {class: 'vermerk', text: 'Interner Vermerk (nicht mitsenden): ' + (frei ? `freigegeben von ${s.freigegebenName || '–'}. ` : 'noch nicht freigegeben. ') + PRUEF_VERMERK}));
    const html = document.documentElement; html.classList.add('druckt');
    const ende = () => { html.classList.remove('druckt'); window.removeEventListener('afterprint', ende); };
    window.addEventListener('afterprint', ende);
    try { window.print(); } catch (e) { toast('Drucken ist hier nicht möglich. Bitte als Datei speichern.', 'crit'); }
    setTimeout(ende, 60000);
  }
