import sys
p = sys.argv[1]; s = open(p, encoding='utf-8').read()
js = open(sys.argv[2], encoding='utf-8').read()
def R(a, b, n=1):
    global s
    c = s.count(a)
    if c != n: raise SystemExit(f'Anzahl {c} statt {n}: {a[:100]!r}')
    s = s.replace(a, b)
# Knopf in der Kopfleiste (neben „Berichte & Listen“)
i = s.index('      <button class="btn" id="btn-bericht" type="button">'); j = s.index('</button>', i) + len('</button>')
s = s[:j] + '\n      <button class="btn" id="btn-statistik" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/></svg>Statistik</button>' + s[j:]
# CSS
R('/* Verträge (v28) */', '''/* Statistik (v29) */
.st-kopf { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin: 0 0 10px; }
.st-kopf select { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 5px 8px; color: var(--fg); }
.st-inhalt { display: flex; flex-direction: column; gap: 22px; }
.st-thema { border-top: 1px solid var(--line); padding-top: 14px; }
.st-thema h3 { margin: 0 0 4px; font-family: var(--f-display); font-weight: var(--display-weight); font-size: 1.1rem; }
.st-kacheln { grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); margin: 10px 0; }
.st-plus { color: var(--ok); } .st-minus { color: var(--crit); }
.st-fig { margin: 8px 0 12px; } .st-fig figcaption { font-size: .82rem; color: var(--muted); margin-bottom: 4px; }
.st-chart { width: 100%; height: auto; max-height: 300px; color: var(--muted); }
.st-chart .st-gitter { stroke: var(--line); stroke-width: 1; } .st-chart .st-achse { fill: currentColor; font-size: 11px; } .st-chart .st-wert { fill: var(--fg); font-size: 11px; }
.st-chart .st-punkt { stroke: var(--surface); stroke-width: 2; }
.st-legende { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: .78rem; color: var(--muted); } .st-legende i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 5px; vertical-align: -1px; }
table.st-tab caption { text-align: left; font-weight: 600; padding: 6px 0; color: var(--fg); }
/* Verträge (v28) */''')
R('''  #druck .vermerk {''', '''  #druck.st-druck { page: quer; } #druck .st-seite.neu { break-before: page; } #druck .st-seite h2 { margin-top: 0; }
  #druck .st-dk td { border: 1px solid #bbb; vertical-align: top; } #druck .st-dk small { display: block; color: #444; font-size: 8.5pt; } #druck .st-dk b { display: block; font-size: 12pt; }
  #druck .st-fig { margin: 6px 0; break-inside: avoid; } #druck .st-chart { width: 100%; max-height: 62mm; color: #333; } #druck .st-chart .st-gitter { stroke: #ccc; } #druck .st-chart .st-wert, #druck .st-chart .st-achse { fill: #222; }
  #druck .st-legende { font-size: 8.5pt; color: #222; display: flex; gap: 10px; } #druck .st-legende i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 4px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  #druck .st-chart rect, #druck .st-chart path, #druck .st-chart circle { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  #druck h3 { font-size: 11pt; margin: 10px 0 3px; } #druck .st-fuss { margin-top: 14px; font-size: 8.5pt; color: #555; } #druck table { break-inside: auto; } #druck tr { break-inside: avoid; }
  #druck .vermerk {''')
R('@media print {', '@page quer { size: A4 landscape; margin: 12mm; }\n@media print {', 1)
# Rechte
R("['vertragFreigeben', 'Vertragsschreiben freigeben']]]];", "['vertragFreigeben', 'Vertragsschreiben freigeben'], ['statistik', 'Statistik (nur Bereiche mit Haken)']]]];")
R("vertraegePflegen: false, vertragEntwurf: false, vertragFreigeben: false};", "vertraegePflegen: false, vertragEntwurf: false, vertragFreigeben: false, statistik: false};")
R("    if (w.rechte) t.push('vergibt Rechte');", "    if (w.statistik) t.push('Statistik');\n    if (w.rechte) t.push('vergibt Rechte');")
R("    bericht: () => wirk().bericht,", "    bericht: () => wirk().bericht,\n    statistik: () => !!wirk().statistik,")
R("    einstellungen: 'Knopf „Einstellungen“', rechte:", "    statistik: 'Knopf „Statistik“: Entwicklung über mehrere Jahre, drucken, Excel, CSV – darin nur Bereiche und Kostenstellen mit Haken',\n    einstellungen: 'Knopf „Einstellungen“', rechte:")
R("$('#btn-bericht').hidden = !darf.bericht();", "$('#btn-bericht').hidden = !darf.bericht(); $('#btn-statistik').hidden = !darf.statistik();")
# Datei: auch fertige Blobs (Excel)
R("    const blob = new Blob(['\\ufeff' + text], {type: typ});", "    const blob = text instanceof Blob ? text : new Blob(['\\ufeff' + text], {type: typ});")
# Codex v29 Nr. 5: leeres Betragsfeld beim Vertrag = Betrag fehlt (gelb, in der Statistik „unvollständig“), nicht 0 €
R("      unsicher: [...uns].filter((f) => !(haken[f] && haken[f].checked))});",
  "      unsicher: (() => { const u = [...uns].filter((f) => !(haken[f] && haken[f].checked)); if (c.betragJahr.value.trim() === '' && !u.includes('betragJahr')) u.push('betragJahr'); return u; })()});")
# Statistik-Logik vor den Berichten einfügen
R("  function renderBericht() {", js + "\n  function renderBericht() {")
open(p, 'w', encoding='utf-8').write(s)
print('ok')
