import sys
p='/home/user/server-vorbereitung/api/server.js'; s=open(p,encoding='utf-8').read()
mod=open('/tmp/claude-0/-home-user/b36f16a6-2171-5a2f-802e-5706d3199841/scratchpad/server_vertraege28.js',encoding='utf-8').read()
def R(a,b,n=1):
    global s
    c=s.count(a)
    if c!=n: raise SystemExit(f'Anzahl {c} statt {n}: {a[:90]!r}')
    s=s.replace(a,b)
R("// Schwimmbad-Dashboard · Server (Anmeldung, Benutzer, Rechte, Rechnungsweg, alle Bereiche) · Version 0.8","// Schwimmbad-Dashboard · Server (Anmeldung, Benutzer, Rechte, Rechnungsweg, alle Bereiche, Verträge) · Version 0.9")
R("    Object.assign(out, await bereicheLaden(w, kst));","    Object.assign(out, await bereicheLaden(w, kst));\n    if (w.tab_vertraege || w.k_vertrag) Object.assign(out, await vertraegeLaden(w, kst)); // 0.9: Verträge (nur freigegebene Kostenstellen)")
R("""        FROM protokoll WHERE zeit > now() - interval '35 days' AND art IN ('Kontierung', 'Freigabe', 'Ablehnung', 'Erfassung', 'Zahlung', 'Import', 'Export') ORDER BY zeit DESC LIMIT 500`)).rows;""",
  """        FROM protokoll WHERE zeit > now() - interval '35 days' AND (art IN ('Kontierung', 'Freigabe', 'Ablehnung', 'Erfassung', 'Zahlung', 'Import', 'Export') OR (art = 'Vertrag' AND $1 AND EXISTS (SELECT 1 FROM vertrag v WHERE v.id = protokoll.vertrag_id AND (v.kostenstelle IS NULL OR v.kostenstelle = ANY($2) OR $3)))) ORDER BY zeit DESC LIMIT 500`, [!!w.tab_vertraege, kst, !w.kst])).rows; // Codex v28 Nr. 1""")
R("  chemiePflegen: 'Chemie-Bestand pflegen', einstellungen: 'Einstellungen',","  chemiePflegen: 'Chemie-Bestand pflegen', vertraegePflegen: 'Verträge erfassen, hochladen und pflegen', vertragEntwurf: 'Vertragsschreiben entwerfen', vertragFreigeben: 'Vertragsschreiben freigeben', einstellungen: 'Einstellungen',")
R("const OEFFENTLICH = new Set(", mod + "const OEFFENTLICH = new Set(")
open(p,'w',encoding='utf-8').write(s); print('ok')
