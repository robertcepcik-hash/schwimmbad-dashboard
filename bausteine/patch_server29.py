p='/home/user/server-vorbereitung/api/server.js'; s=open(p,encoding='utf-8').read()
mod=open('/tmp/claude-0/-home-user/b36f16a6-2171-5a2f-802e-5706d3199841/scratchpad/server_statistik29.js',encoding='utf-8').read()
a="// Schwimmbad-Dashboard · Server (Anmeldung, Benutzer, Rechte, Rechnungsweg, alle Bereiche, Verträge) · Version 0.9"
assert a in s; s=s.replace(a,"// Schwimmbad-Dashboard · Server (Anmeldung, Benutzer, Rechte, Rechnungsweg, alle Bereiche, Verträge, Statistik) · Version 0.10")
a="const OEFFENTLICH = new Set("
assert s.count(a)==1; s=s.replace(a, mod + a)
open(p,'w',encoding='utf-8').write(s); print('ok')
