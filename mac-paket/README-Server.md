# Schwimmbad-Dashboard · Server mit PostgreSQL

Diese Mappe enthält alles, um das Dashboard auf dem eigenen Server zu betreiben:
- echte Anmeldung
- Benutzerverwaltung
- Rechte je Rolle und je Person
- Protokoll in einer **PostgreSQL**-Datenbank

Stand: 29.11.2026 · Version 0.10.
- **Fertig:**
  - Anmeldung, Benutzer und Rechte (53 Haken), Vier-Augen-Prinzip
  - der komplette Rechnungsweg über den Server: Erfassen mit Dubletten-Prüfung, Kontieren, Freigeben, Ablehnen, Zahlliste
  - **neu in 0.6:** Kontostand und Zahlungsplan, Termine, Einstellungen, Projekte, Zuschuss, Forderungen, Lieferantenpreise, Chemie
    - Einlesen per Datei und Pflege im Dashboard
    - mit Rechteprüfung und Protokoll
  - **neu in 0.7:** Kassenabgleich mit Kartengutschriften und „Klären“, Vorauszahlungen der Gäste, Budget der Kostenstellen (Plan aus SAP oder von Hand), Einnahmen nach Bereich, Wirtschaftlichkeit, bezahlte Rechnungen in Recherche und Kostenstellen-Detail
    - alles aus der Datenbank; fehlt etwas, steht „kein Plan“, „noch nicht eingelesen“ oder „–“, nie ein Beispielwert
  - **neu in 0.8:** Es gibt keine Modellrechnungen mehr. Alles kommt aus der Datenbank:
    - **Was kostet ein Badegast?** Kosten je Bereich aus den SAP-Kostenstellen des letzten vollständigen Monats ÷ Gäste laut Kasse, Verbrauch je Gast aus der neuen Quelle `verbrauch`, Vorjahresmonat zum Vergleich. Der Rechner mit Schiebereglern ist entfernt.
    - **Betriebskosten pro Tag:** umschaltbar zwischen „Monatsschnitt je Tag“ (Monatskosten ÷ Tage) und „Nach Buchungstag“ (SAP-Einzelposten).
    - **Besucher im Jahresverlauf:** Ist aus der Kasse, Restmonate als gekennzeichnete Hochrechnung = Vorjahresmonat × Entwicklung bisher.
    - **Excel (.xlsx)** wird direkt eingelesen, ohne Zusatzprogramm.
  - **neu in 0.9: Verträge** (Reiter „Verträge“)
    - Arten: Lieferung/Wartung, Vermietung, Versicherung/Sonstiges (keine Personalverträge)
    - Vertrag als PDF oder Foto hochladen: Das Dashboard schlägt Partner, Beginn, Laufzeit, Kündigungsfrist, Verlängerung und Betrag vor. Unsichere Werte sind gelb, bis ein Mensch sie bestätigt.
    - Fristen: Ende, letzter Kündigungstag, automatische Verlängerung. Hinweis gelb ab 90 Tagen, rot ab 30 Tagen. Kündigungstage stehen auch in „Termine und Fristen“.
    - Schreiben-Entwürfe (Kündigung, Verlängerung, Angebotsanfrage) mit Vermerk „Entwurf – vor Versand prüfen“. Freigabe im Vier-Augen-Prinzip: Wer den Text geschrieben oder geändert hat, gibt ihn nicht frei (auch der Server prüft das).
    - Folgevertrag: Der alte Vertrag bleibt in der Historie („ersetzt“).
    - 5 neue Haken, Startwert „aus“: Reiter Verträge, Hinweis Vertragsfristen, Verträge pflegen, Schreiben entwerfen, Schreiben freigeben. Verträge mit Kostenstelle sieht nur, wer die Kostenstelle sehen darf.
    - Das hochgeladene Dokument selbst wird nicht gespeichert, nur sein Dateiname. Das Original gehört ins DMS.
    - Hinweis: Das Dashboard rechnet nur aus den eingetragenen Angaben. Es ersetzt keine rechtliche Prüfung.
  - **neu in 0.10: Statistik** (Knopf „Statistik“, Haken startet auf „aus“)
    - Entwicklung über 5 Jahre (wählbar bis 10): Gäste (Jahr, Monat, Wochentag), Einnahmen, Kosten und Kosten je Gast, Budget gegen Ist, Zuschussbedarf, Rechnungen und größte Lieferanten, Zahlungen (pünktlich, Skonto), Forderungen, Preisentwicklung je Produkt, Verbrauch je Gast, Kasse, Verträge, Projekte, Zuschuss
    - Ausgabe: Drucken / PDF (A4 quer, mit Diagrammen), Excel (.xlsx), CSV
    - Jede Person sieht nur Themen und Kostenstellen mit Haken. Fehlt etwas, steht „keine Daten“.
    - Neu: Preisverlauf (`db/012_statistik.sql`, Quelle `preisverlauf`). Ältere Jahre: die Exporte von Kasse und SAP einmal einlesen.
  - Import und Export für SAP, Kasse und WorkCycle
- **Noch offen:**
  - die echte SAP-Anbindung (Formate abstimmen, OData einschalten)
  - Die Kartengebühr (0,9 %) ist fest eingestellt und muss mit dem Vertrag abgeglichen werden.

**Testlauf auf einem Mac:** eigenes Paket `Schwimmbad-Test` mit Doppelklick-Start (siehe `ANLEITUNG-MAC.md` dort).

---

## Aufbau

```
Browser (https)  →  Webserver mit Zertifikat (nginx/Caddy)  →  api (Node 22, Port 8080)  →  db (PostgreSQL 16)
```

| Ordner/Datei | Inhalt |
|---|---|
| `db/001_schema.sql` | Tabellen, Sichten, Schreibschutz für das Protokoll |
| `db/002_stammdaten.sql` | Rollen, Rechte, Kostenstellen (= Standard des Dashboards) |
| `api/server.js` | Anmeldung, Sitzungen, Benutzer- und Rechteverwaltung, liefert das Dashboard aus |
| `api/erster-admin.js` | legt den ersten Admin mit Einmal-Passwort an |
| `api/public/dashboard.html` | das Dashboard (schaltet sich auf dem Server automatisch in den Servermodus) |
| `docker-compose.yml` | startet Datenbank und API zusammen |
| `db/003_schnittstellen.sql` | Tabellen für Importe, Exporte, Kasse, WorkCycle |
| `db/004_rechte_nachtragen.sql` | Update: ergänzt fehlende Rechte, ändert keine gesetzten Haken |
| `db/005_trennung_kontierung_freigabe.sql` | Vier-Augen-Prinzip: Wer eine Rechnung kontiert hat, kann sie nicht selbst freigeben (Prüfung in der Datenbank) |
| `db/007_bereiche.sql` | Kontostand, Zahlungsplan, Termine, Einstellungen, Projekte (mit Positionen und Maßnahmen), Zuschuss, Forderungen, Lieferantenpreise, Chemie; 5 neue Haken |
| `db/008_restbereiche.sql` | Kartengutschriften, Klärungen im Kassenabgleich, Vorauszahlungen, Budget je Kostenstelle, Erlöse außerhalb der Kasse, Bargeld-Differenz je Kassentag (neu in 0.7, keine neuen Haken) |
| `db/010_verbrauch.sql` | Verbrauch je Monat (Gas, Strom, Wasser) für „Was kostet ein Badegast?“ (neu in 0.8, wiederholbar) |
| `db/012_statistik.sql` | Haken „Statistik“ (Start „aus“), Preisverlauf mit Trigger (neu in 0.10, wiederholbar) |
| `db/011_vertraege.sql` | Verträge, Vertragsschreiben, 5 neue Haken (Start „aus“) (neu in 0.9, wiederholbar) |
| `db/009_rechte_null.sql` | Startwerte der Rechte: alle Haken aus, nur die Geschäftsführung hat „Benutzer & Rechte“ (läuft je Datenbank nur einmal, ändert danach keine gesetzten Haken) |
| `db/006_ablehnen.sql` | Ablehnen/Zurückgeben, alle Kontierer je Rechnung (`kontierung_historie`), laufende Nummer für erfasste Rechnungen, Bezeichnung „Berichte und Listen“ |
| `api/schnittstellen/` | Einlesen (SAP, Kasse, WorkCycle), Zurückgeben (Buchungsvorschlag, Zahlliste), vorbereitete SAP-OData-Schnittstelle – **Anleitung: `SCHNITTSTELLEN.md`** |
| `import-ordner/`, `export-ordner/` | Eingang für Export-Dateien, Ausgang für Buchungsvorschlag und Zahlliste |

## Installation (Test-Umgebung zuerst!)

1. Docker und Docker Compose auf dem Server bereitstellen.
2. In diesem Ordner `.env.beispiel` nach `.env` kopieren und ein langes, zufälliges Datenbank-Passwort eintragen.
3. Ordner für Import und Export beschreibbar machen. Der Server läuft im Container als Benutzer `node` mit UID 1000:
   ```bash
   mkdir -p import-ordner/eingang export-ordner && sudo chown -R 1000:1000 import-ordner export-ordner
   ```
4. Starten:
   ```bash
   docker compose up -d --build
   ```
   Beim allerersten Start legt PostgreSQL Schema und Stammdaten automatisch an.
5. Ersten Admin anlegen (Rolle Geschäftsführung):
   ```bash
   docker compose exec api node erster-admin.js admin "Vorname Nachname"
   ```
   Das Einmal-Passwort erscheint nur einmal. Beim ersten Anmelden muss ein eigenes gewählt werden.
6. Einen Webserver mit **HTTPS** davorschalten, der auf `127.0.0.1:8080` weiterleitet. Ein Beispiel für Caddy:
   ```
   dashboard.stadtwerke.intern {
     tls intern
     reverse_proxy 127.0.0.1:8080
   }
   ```
7. Im Browser öffnen und anmelden. Alle weiteren Personen legt die Geschäftsführung über **„Benutzer & Rechte“** an.

Nur für Test und Pilot gibt es `node erster-admin.js --demo`. Das legt die 6 Demo-Personen mit dem Passwort `demo2026` an. **Nicht in der Produktion verwenden.**

## Update einer bestehenden Installation

Die Dateien in `db/` laufen **nur beim allerersten Start** automatisch. Bei einem Update von Version 0.2 die neuen Dateien einmal von Hand einspielen. Vorher eine Sicherung machen.

```bash
docker compose exec db pg_dump -U schwimmbad schwimmbad > sicherung_vor_update.sql
```
```bash
docker compose exec -T db psql -U schwimmbad -d schwimmbad -v ON_ERROR_STOP=1 < db/003_schnittstellen.sql
```
```bash
docker compose exec -T db psql -U schwimmbad -d schwimmbad -v ON_ERROR_STOP=1 < db/004_rechte_nachtragen.sql
```
```bash
docker compose exec -T db psql -U schwimmbad -d schwimmbad -v ON_ERROR_STOP=1 < db/005_trennung_kontierung_freigabe.sql
```
```bash
docker compose exec -T db psql -U schwimmbad -d schwimmbad -v ON_ERROR_STOP=1 < db/006_ablehnen.sql
```
```bash
docker compose exec -T db psql -U schwimmbad -d schwimmbad -v ON_ERROR_STOP=1 < db/007_bereiche.sql
```
```bash
docker compose exec -T db psql -U schwimmbad -d schwimmbad -v ON_ERROR_STOP=1 < db/008_restbereiche.sql
```
```bash
docker compose exec -T db psql -U schwimmbad -d schwimmbad -v ON_ERROR_STOP=1 < db/009_rechte_null.sql
```
```bash
docker compose exec -T db psql -U schwimmbad -d schwimmbad -v ON_ERROR_STOP=1 < db/010_verbrauch.sql
```
```bash
docker compose exec -T db psql -U schwimmbad -d schwimmbad -v ON_ERROR_STOP=1 < db/011_vertraege.sql
```
```bash
docker compose exec -T db psql -U schwimmbad -d schwimmbad -v ON_ERROR_STOP=1 < db/012_statistik.sql
```
```bash
docker compose up -d --build
```

- `009_rechte_null.sql` bricht mit Meldung ab und ändert nichts, wenn danach keine aktive Person mehr „Benutzer & Rechte“ hätte. `004_rechte_nachtragen.sql` trägt neue Haken nur noch als „aus“ nach (Ausnahme: Geschäftsführung „Benutzer & Rechte“).
- **Ladefehler:** Kann das Dashboard die Daten vom Server nicht laden, bleibt es leer und meldet das deutlich. Es zeigt auf dem Server nie Beispielzahlen.
- `003_schnittstellen.sql` legt die Tabellen für Importe und Exporte an. Nur **einmal** ausführen.
- `004_rechte_nachtragen.sql` ergänzt **nur fehlende** Rechte mit ihren Startwerten. **Bereits gesetzte Haken bleiben unverändert.** Die Datei kann gefahrlos mehrfach laufen.
- `005_trennung_kontierung_freigabe.sql` (neu in 0.4) `006_ablehnen.sql` (neu in 0.5) , `007_bereiche.sql` (neu in 0.6) und `008_restbereiche.sql` (neu in 0.7) können ebenfalls mehrfach laufen. **Wichtig:** Ohne 006, 007 und 008 lädt das Dashboard auf dem Server keine Daten.

## Sicherheit: was eingebaut ist

| Thema | Umsetzung |
|---|---|
| Passwörter | **scrypt** (speicherhart, N=32768, r=8, p=1, 16 Byte Salt), nie im Klartext gespeichert, Vergleich in konstanter Zeit |
| Passwortregeln | mind. 8 Zeichen, Buchstaben und Ziffern; neue oder zurückgesetzte Passwörter müssen beim ersten Anmelden geändert werden |
| Fehlversuche | 5 falsche Passwörter → Konto 15 Minuten gesperrt (die Datenbank zählt selbst, auch bei gleichzeitigen Versuchen); zusätzlich höchstens 30 Fehlversuche pro Gerät in 10 Minuten |
| Sitzungen | Zufalls-Token (32 Byte) im Cookie `HttpOnly; Secure; SameSite=Strict`; in der Datenbank nur als SHA-256-Hash; Abmeldung nach 30 Minuten ohne Aktivität |
| Rechte | werden **auf dem Server** geprüft, nicht nur im Browser ausgeblendet |
| Rechte | Es gilt **genau, was angehakt ist**. Es gibt keine fest eingebauten Zusatzrechte, auch nicht für die Geschäftsführung. |
| Vier-Augen-Prinzip | Wer eine Rechnung kontiert hat, kann **diese** Rechnung nicht selbst freigeben – auch nicht mit beiden Haken (Wunsch des Auftraggebers, 13.11.2026). Im Dashboard und in der Datenbank geprüft. |
| Selbstschutz | Beim Speichern geprüft: mindestens eine aktive Person mit dem Recht „Benutzer und Rechte verwalten“; man kann sich nicht selbst aussperren |
| Protokoll | Anmeldungen, Fehlversuche, Passwort- und Rechteänderungen; die Tabelle `protokoll` ist per Trigger **nicht änderbar und nicht löschbar** |
| Angriffe über Formulare | API nimmt nur JSON an; Cookie `SameSite=Strict` |
| Netzwerk | API nur auf `127.0.0.1`, Datenbank nur im internen Docker-Netz |

## Rechnungsweg über den Server (neu in 0.5)

| Schritt | Endpunkt | Haken | Prüfungen auf dem Server |
|---|---|---|---|
| Erfassen | `POST /api/rechnung` | Rechnungen erfassen | Kostenstelle erlaubt, Datum gültig, **doppelte Rechnung** (gleicher Lieferant + Rechnungsnr. oder gleicher Betrag ± 30 Tage) → Rückfrage, „trotzdem“ wird protokolliert |
| Kontieren | `PUT /api/rechnung/<nr>/kontierung` | Kontieren | Sachkonto, Kostenstelle, Auftrag vorhanden; Summe = Rechnungsbetrag; jede Person, die je kontiert hat, wird gemerkt |
| Freigeben | `POST /api/rechnung/<nr>/freigabe` | Freigeben bis / über 5.000 € | Betragsgrenze, **Vier-Augen-Prinzip** (auch per Datenbank-Trigger), Kostenstelle |
| Ablehnen | `POST /api/rechnung/<nr>/ablehnen` | wie Freigeben | Begründung Pflicht; „zurück an Buchhaltung“ oder „endgültig“ |
| Zahlung | `POST /api/zahlung` | Zahlvorschlag und Zahlung | nur freigegebene Rechnungen; erzeugt die **Zahlliste** (CSV im Export-Ordner), Status „an Stadtwerke übergeben“; „bezahlt“ setzt der SAP-Abgleich |

Jeder Schritt steht im unveränderbaren Protokoll. Rechnungen anderer Kostenstellen werden mit „nicht gefunden“ beantwortet.

## Bereiche über den Server (neu in 0.6)

Jeder Bereich wird nur an Personen ausgeliefert, die ihn sehen dürfen. Für Finanztermine gilt zusätzlich der Haken „Finanz- und Personalfristen“, für Preise die Kostenstellen der Person.

| Bereich | Einlesen (Quelle) | Pflegen im Dashboard | Haken zum Pflegen | Startwerte |
|---|---|---|---|---|
| Kontostand, geplante Zahlungen | `konten`, `zahlungsplan` | „Kontostand und Zahlungen“ | Kontostand und Zahlungsplan pflegen | GF, Buchhaltung |
| Termine und Fristen | `termine` | „Termin anlegen“, „erledigt“ | Termine und Fristen pflegen | GF, Buchhaltung |
| Einstellungen | – | Fenster „Einstellungen“ (gilt für alle) | Einstellungen | Buchhaltung |
| Projekte | `projekte`, `projekt-positionen` | „Neues Projekt“, „Stand ändern“, „Position hinzufügen“, Maßnahmen | Projekte pflegen | GF, Badleitung, Technik |
| Zuschuss | `zuschuss`, `zuschuss-raten`, `zuschuss-nachweis` | „Jetzt abrufen“, Nachweis abhaken | Zuschuss abrufen | GF, Buchhaltung |
| Forderungen | `forderungen` | „Erinnern“ / „Mahnen“ | Mahnungen | Buchhaltung |
| Lieferantenpreise | `preise` | „Preis eintragen“, „ändern“ | Lieferantenpreise pflegen | Buchhaltung, Badleitung |
| Chemie und Reinigung | `chemie` | „Bestand“, „Bestellen“ | Chemie-Bestand pflegen / Bestellen | Bestand: Buchhaltung, Badleitung · Bestellen: Buchhaltung |

**Neu in 0.7 (ohne neue Haken):**

| Bereich | Einlesen (Quelle) | Pflegen im Dashboard | Haken |
|---|---|---|---|
| Vorjahresvergleich Kosten (tagesgenau) | `sap-einzelposten` (z. B. KSB1, mit Buchungsdatum) | nur Anzeige | Kostenstellen |
| Kassenabgleich | `kasse` (mit Kartenumsatz, optional Bargeld-Differenz), `kartengutschriften` | „Klären“ mit Grund | Kasse |
| Vorauszahlungen der Gäste | `vorauszahlungen` | „Beträge ändern“ | Kasse |
| Budget der Kostenstellen | Plan aus `sap-kostenstellen`; sonst `budget` | „Budget eintragen“ (nur ohne vollständigen SAP-Plan) | Einstellungen, nur eigene Kostenstellen |
| Einnahmen nach Bereich | Kassentage je Bereich, dazu `erloese` (z. B. Vermietung) | nur Anzeige | Abschnitt „Einnahmen“ |
| Wirtschaftlichkeit | Kosten aus `sap-kostenstellen`, Erlöse und Gäste aus der Kasse | nur Anzeige | Abschnitt „Wirtschaftlichkeit“ |

Der Technikchef hat in der Vorlage keinen Haken für Preise und Chemie, weil sein Reiter „Kosten & Einkauf“ ausgeschaltet ist. Die GF kann das im Fenster „Benutzer & Rechte“ ändern.

## Rechte: Rolle als Vorlage, Abweichung je Person

- Rechte in drei Gruppen:
  - **Reiter sehen**
  - **Bereiche sehen** (z. B. Kontostand, Kasse, Forderungen, Wirtschaftlichkeit, Finanzfristen)
  - **Aufgaben** (z. B. erfassen, freigeben, kontieren)
  
  Dazu kommen die **Kostenstellen**, die eine Rolle sieht.
- Tabellen `rolle_recht` und `rolle_kostenstelle`: was eine Rolle darf
- Tabellen `benutzer_recht_abw` und `benutzer_kst_abw`: Ausnahmen für einzelne Personen
- Sichten `wirksame_rechte` und `wirksame_kostenstellen`: das Ergebnis je Person, z. B. für Prüfungen durch die Revision:
  ```sql
  SELECT login, recht FROM wirksame_rechte WHERE erlaubt ORDER BY login, recht;
  ```

## Betrieb

- **Datensicherung:**
  ```bash
  docker compose exec db pg_dump -U schwimmbad schwimmbad > sicherung_$(date +%F).sql
  ```
  Täglich, außerhalb des Servers aufbewahren und die **Wiederherstellung einmal testen**.
- **Update:** neue Dateien einspielen, dann `docker compose up -d --build`. Immer zuerst in der Test-Umgebung.
- **Protokoll ansehen:**
  ```sql
  SELECT zeit, login, art, text FROM protokoll ORDER BY zeit DESC LIMIT 50;
  ```
- **Konto entsperren:**
  ```sql
  UPDATE benutzer SET gesperrt_bis = NULL, fehlversuche = 0 WHERE login = '…';
  ```

## Noch offen (nächste Schritte)

- **Wichtig:** Sobald Rechnungen und andere Fachdaten über den Server laufen, muss jede Abfrage nach `wirksame_rechte` und `wirksame_kostenstellen` filtern. Der Server darf dann nur liefern, was die Person sehen darf. Im Dashboard ist das schon so umgesetzt.

- Anmeldung über das **Windows-Konto** (Active Directory / Entra ID) statt eigener Passwörter. Die Tabellen sind dafür vorbereitet.
- Datenimport aus SAP, Kassensystem und WorkCycle: **vorbereitet**, siehe `SCHNITTSTELLEN.md` (Formate noch abzustimmen)
- Archiv der Rechnungsbilder (GoBD) über das vorhandene DMS
- Personalrat und Datenschutz einbinden, weil das Protokoll festhält, wer was getan hat

## Getestet

Getestet mit PostgreSQL 16.15 und Node 22 (zuletzt 12.11.2026, Gesamtprüfung):
- Schema und Stammdaten laufen fehlerfrei durch.
- Die Rechte aus der Datenbank stimmen mit dem Dashboard überein, die Sicht `wirksame_rechte` mit der Server-Logik.
- Anmelden, Sperre, Passwortwechsel, Pflichtwechsel bei neuen Personen, Selbstschutz, doppelte Benutzernamen, Abmelden und Schreibschutz des Protokolls funktionieren.
- Im Browser im Servermodus: Benutzer anlegen, Rechte je Person ändern und Wirkung nach dem Anmelden.
- 12.11.: API 22/22, Server im Browser 13/13, Schnittstellen 23/23 (auch Zeitzone Europe/Berlin), `/api/daten` 7/7, Klick-Rundgang im Servermodus mit leerer und gefüllter Datenbank ohne Fehler, Server übersteht einen Neustart der Datenbank.
- Dabei behoben: Löschen einer Person mit Freigaben (jetzt verständliche Meldung statt Serverfehler), Servermodus zeigte bei leerer Datenbank Beispielzahlen, Diagramme hingen bei lauter Null-Werten, Server stürzte bei abgebrochener Datenbankverbindung ab, Update-Weg `004` ergänzt, Ordnerrechte beschrieben, Hinweise beim Import nicht mehr als Fehler gezählt, Export-Datum unabhängig von der Zeitzone.
- 13.11.: Gegenprüfung durch Codex (7 Funde) – alle behoben bzw. wie gewünscht umgesetzt: Abgleich „vollständig“ nur ohne fehlerhafte Zeilen und nur im gelieferten Buchungskreis/Geschäftsjahr, leere vollständige Liste gleicht alles ab, Exporte gesperrt gegen gleichzeitige Läufe und mit eindeutigem Dateinamen, Fehlversuche atomar gezählt, SAP-Datum JJJJMMTT mit Kalenderprüfung, Vier-Augen-Prinzip. Neue Tests 11/11, alle bisherigen Tests weiter grün.
- 26.11. (0.5):
  - **Neu:**
    - API für Kontierung, Freigabe und Ablehnen: 24/24
    - Erfassen und Zahlung: 21/21
    - Servermodus über die Oberfläche: 8/8
  - **Bisherige Tests:** alle weiter grün
  - **Mac-Paket:** mit echtem Docker durchgespielt: Start, kompletter Rechnungsweg im Browser, Stopp, Zurücksetzen
  - **Gegenprüfung durch Codex (v23, 4 Funde), alle behoben:**
    - WorkCycle mit Buchungskreis und Geschäftsjahr, Mehrdeutiges wird nicht geändert
    - Vier-Augen-Prinzip auch für WorkCycle
    - alle Kontierer werden gemerkt
    - Exportdatei erst nach erfolgreichem Speichern
- 26.11. (0.6):
  - **Neue Bereiche:** API 40/40, Oberfläche im Servermodus 15/15, leere Datenbank ohne Beispieldaten 4/4
  - **Haken einzeln:** 47 Haken, Prüfung 58/58
  - **Alle bisherigen Tests:** grün
  - **Klick-Rundgänge:** Demo, Server leer und Server mit Daten, ohne Fehler
  - **Mac-Paket:** mit echtem Docker (Benutzer 501) durchgespielt, alle Beispieldaten eingelesen, Änderungen nach dem Neuladen erhalten
- 27.11. (0.8): **Codex-Gegenprüfungen behoben** – Rechte (4 Funde) und Version 27 (8 Funde), dazu Ladefehler ohne Beispielzahlen. Eigene Tests 18/18, komplette Testreihe grün.
- 27.11. (0.7), **Startwerte der Rechte auf Null** (Entscheidung der GF): nur die GF hat „Benutzer & Rechte“ und vergibt alles selbst; `009` stellt eine bestehende Datenbank einmalig um. Tests: Demo 12/12, Server 15/15, Mac-Docker (Update und Neuinstallation) geprüft. Alle Funktionstests laufen mit den früheren Haken als Testvorbelegung weiter grün.
- 27.11. (0.7):
  - **Gegenprüfung durch Codex (5 Funde), alle behoben:** Kassenumsätze nur mit Haken „Kasse“; zu hohe Kartengutschrift wird als Differenz erkannt; Monatsvergleich mit gleichem Vorjahreszeitraum; Vorjahreskosten je Kostenstelle, tagesgenau mit SAP-Einzelposten; vollständiger SAP-Plan auch mit 0 € erkannt. Eigene Tests 16/16.
  - **Alle Tests grün:** Demo (7 Suiten, Kacheln unverändert, Klick-Rundgang), Server (16 Suiten, leere Datenbank, Klick-Rundgänge leer und mit Daten).
  - **Checkliste automatisch mit Bildschirmfotos:** Demo 25/25, Server 13/13.
  - **Mac-Paket mit echtem Docker (Benutzer 501):** Neuinstallation, Update älterer Testdatenbank, Stopp, Zurücksetzen, Neustart; Tests 11/11, 7/7, 13/13.
- 26.11. (0.6), **Gegenprüfung durch Codex (5 Funde), alle behoben:**
  - Preise fremder Kostenstellen sind nicht mehr überschreibbar.
  - WorkCycle-Freigabe ohne Freigeber wird abgewiesen.
  - Vier-Augen-Prinzip auch beim Ablehnen, im Server und als Datenbank-Trigger (in `007`).
  - Projekttermine nur mit Haken „Projekte“.
  - Leere oder falsche Anfrage ergibt 400 statt Serverfehler.
  - Eigene Tests: 12/12.
