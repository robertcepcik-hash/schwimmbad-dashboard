# Testlauf auf dem Mac – Schritt für Schritt

Dieser Ordner enthält das Schwimmbad-Dashboard mit **echter Datenbank (PostgreSQL)** und **echter Anmeldung**, zum Ausprobieren auf **einem** Mac.

**Abgesichert:**
- Es läuft **nur auf diesem Mac**. Die Adresse `http://127.0.0.1:18080` ist von keinem anderen Gerät erreichbar.
- Die Datenbank hat keinen Zugang von außen.
- Alles bleibt **in diesem Ordner** und im Docker-Speicher „schwimmbad-test“. Andere Programme und Daten auf dem Mac werden nicht berührt.
- Das Datenbank-Passwort wird beim ersten Start zufällig erzeugt. Es steht in der Datei `.env`, die nur Ihr Benutzer lesen darf.

> **Nur für den Test.** Ohne HTTPS und mit Demo-Passwörtern. Für den echten Betrieb gilt die Anleitung `README.md` im Server-Paket.

---

## 1. Docker Desktop installieren (einmalig, ca. 10 Minuten)
1. Prüfen, welcher Chip im Mac steckt: **Apple-Menü  → Über diesen Mac → Chip**. Dort steht „Apple M…“ oder „Intel“.
2. Auf **docker.com** → „Download Docker Desktop“ die passende Version laden: **Apple Silicon** bei M1/M2/M3/M4, sonst **Intel chip**.
3. Die `.dmg`-Datei öffnen und Docker in den Ordner **Programme** ziehen.
4. **Docker** aus „Programme“ starten. Die Bedingungen bestätigen, eine Anmeldung ist nicht nötig („Skip“). Warten, bis unten links **„Engine running“** steht.

> **Lizenz:** Docker Desktop ist kostenlos für private Nutzung und kleine Unternehmen. Für größere Organisationen verlangt Docker eine kostenpflichtige Lizenz (laut Docker ab 250 Beschäftigten oder 10 Mio. US-Dollar Jahresumsatz). Für einen Einsatz bei den Stadtwerken bitte vorher die IT fragen.

## 2. Ordner ablegen
- Die ZIP-Datei `Schwimmbad-Test-Mac.zip` per Doppelklick entpacken.
- Den Ordner **„Schwimmbad-Test“** z. B. nach **Dokumente** legen.

## 3. Starten
- Im Ordner **`Start.command`** doppelklicken.
- **Beim allerersten Mal** blockiert macOS die Datei, weil sie aus dem Internet stammt:
  - **Rechtsklick** auf `Start.command` → **Öffnen** → **Öffnen**.
  - Gibt es diese Möglichkeit nicht (neuere macOS-Versionen): **Systemeinstellungen → Datenschutz & Sicherheit** → unten bei „Start.command wurde blockiert“ auf **„Dennoch öffnen“**.
- Es öffnet sich ein Terminal-Fenster:
  - Beim ersten Start dauert es **einige Minuten**: Programme werden geladen, die Datenbank angelegt, Demo-Personen und Beispieldaten eingelesen.
  - Danach öffnet sich der Browser mit **http://127.0.0.1:18080**.
- **Anmelden**, Passwort für alle `demo2026`:

| Person | Benutzername |
|---|---|
| Geschäftsführung | `gf1` |
| Badleitung | `badleitung` |
| Technikchef | `technik` |
| Buchhaltung | `buchhaltung` |

**Wichtig: Am Anfang sind alle Haken aus.** Nur `gf1` (und `gf2`) haben den Knopf „Benutzer & Rechte“. Dort vergibt die Geschäftsführung zuerst die Rechte, danach sehen die Personen genau das, was angehakt ist.

## 4. Was hier echt gespeichert wird
Alles Folgende steht nach dem Neuladen und nach einem Neustart noch da:
- **Anmeldung, Benutzer & Rechte**, insgesamt 47 Haken.
- **Rechnungsweg:**
  - Erfassen (Scan) mit Prüfung auf doppelte Rechnungen
  - Kontieren, Freigeben und Ablehnen, mit Vier-Augen-Prinzip und Grenze 5.000 €
  - Bezahlen: Die Zahlliste für die Stadtwerke landet als CSV-Datei im Ordner `export-ordner`.
- **Kontostand und geplante Zahlungen:** Knopf „Kontostand und Zahlungen“.
- **Termine:** „Termin anlegen“, „erledigt“.
- **Einstellungen:** Sie gelten für alle Personen.
- **Projekte:** „Neues Projekt“, „Stand ändern“, „Position hinzufügen“, Maßnahmen.
- **Zuschuss:** „Jetzt abrufen“, Verwendungsnachweis abhaken.
- **Forderungen:** Erinnern und Mahnen.
- **Lieferantenpreise:** „Preis eintragen“, „ändern“.
- **Chemie:** „Bestand“, „Bestellen“.
- **Neu in Version 26:**
  - **Kassenabgleich:** Kartenumsatz gegen Gutschrift, „Klären“ mit Grund.
  - **Schon kassiert, Leistung offen** (Vorauszahlungen der Gäste): „Beträge ändern“.
  - **Budget der Kostenstellen:** „Budget eintragen“, wenn aus SAP kein Plan für alle 12 Monate vorliegt.
  - **Einnahmen nach Bereich** und **Wirtschaftlichkeit:** aus Kasse und SAP-Daten, nur Anzeige.
- **Protokoll:** Wer wann was getan hat.

Beim ersten Start werden fiktive Beispieldaten eingelesen, wie später die echten Exporte aus SAP, Kasse und WorkCycle.

Wer das Paket schon einmal gestartet hatte: `Start.command` bringt die Testdatenbank beim nächsten Start selbst auf den neuesten Stand (Version 29).

## 5. Echte Rechnungen statt Modellwerte (neu in Version 27)
- **Was kostet ein Badegast?** Kosten aus den SAP-Kostenstellen ÷ Gäste aus der Kasse, Verbrauch aus der Verbrauchsdatei.
- **Betriebskosten pro Tag:** oben rechts umschalten zwischen „Monatsschnitt je Tag“ und „Nach Buchungstag“.
- **Besucher im Jahresverlauf:** Ist aus der Kasse, Rest des Jahres als grau gekennzeichnete Hochrechnung.
- Die Beispieldaten enthalten dafür ein fiktives Jahr Vorlauf (Kasse, Kosten, Buchungen, Verbrauch).
- Importdateien dürfen jetzt auch **Excel (.xlsx)** sein.

> **Sollwerte prüfen:** Die Sollwerte je Gast (Fenster „Einstellungen“) sind Startwerte. Beim Bereich **Reinigung** steht 0,11 € – dieser Wert war nur für Reinigungsmittel gedacht; verglichen wird jetzt die ganze Kostenstelle Reinigung. Bitte von der Buchhaltung prüfen lassen.

## 5b. Verträge (neu in Version 28)
- Neuer Reiter **„Verträge“**. Die 5 neuen Haken starten auf „aus“: Die Geschäftsführung vergibt sie unter „Benutzer & Rechte“ (Reiter Verträge, Hinweis Vertragsfristen, Verträge pflegen, Schreiben entwerfen, Schreiben freigeben).
- In der Testdatenbank gibt es **keine Beispielverträge**. Verträge legt man mit **„Vertrag hochladen“** an (PDF oder Foto) oder mit „Ohne Datei eintragen“.
- Unsichere Angaben sind gelb, bis jemand „geprüft“ anhakt oder den Wert selbst einträgt.
- Schreiben (Kündigung, Verlängerung, Angebotsanfrage) sind immer Entwürfe. Freigeben muss eine **andere** Person (Vier-Augen-Prinzip). Rechtlich geprüft sind sie nicht.
- Hinweis: Fotos liest nur Claude (auf claude.ai). Auf dem Mac-Test werden PDFs mit Text ausgelesen; bei Fotos trägt man die Angaben selbst ein.

## 5c. Statistik (neu in Version 29)
- Neuer Knopf **„Statistik“** oben. Er erscheint erst, wenn die Geschäftsführung den Haken **„Statistik“** vergibt. Darin sieht jede Person nur die Bereiche und Kostenstellen, für die sie Haken hat.
- Er zeigt die Entwicklung über die letzten 5 Jahre (wählbar bis 10): Gäste, Einnahmen, Kosten, Rechnungen, Zahlungen, Preise, Verbrauch, Kasse, Verträge, Projekte und Zuschuss.
- Ausgabe: **Drucken / PDF** (A4 quer, mit Diagrammen), **Excel** und **CSV**.
- Für die Jahre 2022 bis 2024 liest `Start.command` **fiktive** Beispieldateien ein. Im Echtbetrieb kommen die älteren Jahre aus den Exporten von Kasse und SAP, frühere Preise über die Quelle `preisverlauf`.

## 6. Anhalten, Zurücksetzen, Entfernen
- **Anhalten:** `Stopp.command`. Die Daten bleiben, weiter geht es mit `Start.command`.
- **Auf Anfang:** `Zuruecksetzen.command` und mit **JA** bestätigen. Das löscht nur die Testdatenbank dieses Ordners.
- **Ganz entfernen:**
  1. `Zuruecksetzen.command` ausführen.
  2. Im Terminal in diesem Ordner `docker compose down --rmi local` eingeben.
  3. Den Ordner löschen.

## 7. Wenn etwas nicht klappt
| Meldung | Was tun |
|---|---|
| „Docker Desktop ist nicht installiert“ | Schritt 1 |
| „Docker läuft nicht“ | Docker Desktop öffnen, auf „Engine running“ warten, erneut starten |
| Datei lässt sich nicht öffnen („keine Berechtigung“) | Terminal öffnen, in den Ordner wechseln, `chmod +x *.command` eingeben |
| „Der Server antwortet nicht“ | Im Terminal im Ordner `docker compose logs api` eingeben, die letzten Zeilen als Bildschirmfoto schicken |
| Port 18080 ist belegt | In der Datei `.env` (im Ordner, mit TextEdit öffnen; versteckte Dateien zeigt Cmd+Shift+Punkt) eine Zeile `MAC_PORT=18081` ergänzen und `Start.command` erneut starten |

Bei Fehlern bitte festhalten: **Wer war angemeldet, welcher Knopf, was ist passiert.** Am besten mit Bildschirmfoto.
