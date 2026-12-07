# Erzeugt FIKTIVE Beispieldateien 2022–2024 (+ Preisverlauf, Zuschuss) für die Statistik. Grundlage: die Historie-Beispiele 2025.
import csv, math, datetime as dt, os, sys
B = sys.argv[1]
def de(x, n=2): return f"{x:,.{n}f}".replace(',', 'X').replace('.', ',').replace('X', '.')
def zahl(s): return float(s.replace('.', '').replace(',', '.'))
def zf(n): x = math.sin(n * 12.9898) * 43758.5453; return x - math.floor(x)
JAHRE = [2022, 2023, 2024]
GF = {2022: .84, 2023: .9, 2024: .96}       # Gäste im Verhältnis zu 2025 (erfunden)
KF = {'Energie': {2022: 1.1, 2023: 1.28, 2024: 1.08}, 'Personal': {2022: .89, 2023: .93, 2024: .97}}
AF = {2022: .92, 2023: .95, 2024: .98}
# Kasse: Tageswerte 2025 als Muster
k25 = {}
with open(os.path.join(B, 'kasse-historie_beispiel.csv'), encoding='utf-8') as f:
    for r in csv.DictReader(f, delimiter='\t'):
        d = dt.datetime.strptime(r['Datum'], '%d.%m.%Y').date()
        if d.year == 2025: k25[(d.month, d.day)] = (int(r['Besucher']), zahl(r['Umsatz bar']), zahl(r['Umsatz Karte']))
with open(os.path.join(B, 'kasse-statistik_beispiel.csv'), 'w', encoding='utf-8', newline='') as f:
    f.write('Datum\tBesucher\tUmsatz bar\tUmsatz Karte\tUmsatz gesamt\n')
    karte = {2022: .38, 2023: .44, 2024: .51}
    for y in JAHRE:
        d = dt.date(y, 1, 1)
        while d.year == y:
            b0, bar, kar = k25.get((d.month, d.day), k25.get((d.month, 28)))
            b = round(b0 * GF[y] * (.96 + zf(d.toordinal()) * .08)); u = (bar + kar) / b0 * b * (.97 ** (2025 - y))
            uk = u * karte[y]; f.write(f"{d.strftime('%d.%m.%Y')}\t{b}\t{de(u - uk)}\t{de(uk)}\t{de(u)}\n"); d += dt.timedelta(days=1)
# SAP-Kostenstellen 2022–2024 mit Plan
rows = []
with open(os.path.join(B, 'sap-kostenstellen-historie_beispiel.csv'), encoding='utf-8') as f:
    for r in csv.DictReader(f, delimiter=';'):
        if r['Periode'].endswith('2025'): rows.append(r)
with open(os.path.join(B, 'sap-kostenstellen-statistik_beispiel.csv'), 'w', encoding='utf-8', newline='') as f:
    f.write('Kostenstelle;Bezeichnung;Periode;Plan;Ist\n')
    for y in JAHRE:
        for r in rows:
            fa = KF.get(r['Bezeichnung'], AF).get(y, AF[y]); ist = zahl(r['Ist']) * fa * (.98 + zf(y + len(r['Bezeichnung']) + int(r['Periode'][:2])) * .04)
            plan = ist * (1.01 + zf(y * 7 + len(r['Bezeichnung'])) * .04)
            f.write(f"{r['Kostenstelle']};{r['Bezeichnung']};{r['Periode'][:3]}{y};{de(plan)};{de(ist)}\n")
# Verbrauch 2022–2024
with open(os.path.join(B, 'verbrauch_beispiel.csv'), encoding='utf-8') as f:
    v25 = [r for r in csv.DictReader(f, delimiter=';') if r['Periode'].startswith('2025')]
WF = {2022: 1.09, 2023: 1.05, 2024: .98}; SF = {2022: 1.07, 2023: 1.05, 2024: 1.03}
with open(os.path.join(B, 'verbrauch-statistik_beispiel.csv'), 'w', encoding='utf-8', newline='') as f:
    f.write('Periode;Medium;Menge;Einheit;Kosten\n')
    for y in JAHRE:
        for r in v25:
            m = zahl(r['Menge']); m *= WF[y] if r['Medium'] == 'Gas' else SF[y] * (GF[y] if r['Medium'] == 'Wasser' else GF[y] ** .3)
            preis = zahl(r['Kosten']) / zahl(r['Menge']) * (KF['Energie'][y] if r['Medium'] != 'Wasser' else AF[y])
            f.write(f"{y}{r['Periode'][4:]};{r['Medium']};{de(m, 0)};{r['Einheit']};{de(m * preis)}\n")
# Preisverlauf: Preise je Jahresanfang 2022–2025 (der Preis 2026 kommt aus preise_beispiel.csv)
with open(os.path.join(B, 'preise_beispiel.csv'), encoding='utf-8') as f: P = list(csv.DictReader(f, delimiter=';'))
with open(os.path.join(B, 'preisverlauf_beispiel.csv'), 'w', encoding='utf-8', newline='') as f:
    f.write('Lieferant;Artikel;Einheit;Preis;Datum;Cent;Kostenstelle\n')
    for n, p in enumerate(P):
        neu = zahl(p['Preis']); r = .03 + zf(n * 5) * .07
        for y in [2022, 2023, 2024, 2025]:
            preis = neu / (1 + r) ** (2026 - y) * (1.15 if p['Kostenstelle'] == 'Energie' and y == 2023 else 1)
            f.write(f"{p['Lieferant']};{p['Artikel']};{p['Einheit']};{de(preis, 4 if p['Cent'] else 2)};01.03.{y};{p['Cent']};{p['Kostenstelle']}\n")
# Zuschuss je Jahr 2022–2025
with open(os.path.join(B, 'zuschuss-statistik_beispiel.csv'), 'w', encoding='utf-8', newline='') as f:
    f.write('Jahr;Bewilligt;Bereits abgerufen;Frist Verwendungsnachweis\n')
    for y, b, a in [(2022, 960000, 951000), (2023, 1010000, 1004000), (2024, 1060000, 1057500), (2025, 1100000, 1098000)]:
        f.write(f"{y};{de(b)};{de(a)};30.11.{y}\n")
print('ok')
