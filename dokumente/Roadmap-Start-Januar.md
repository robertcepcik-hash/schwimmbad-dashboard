# Roadmap: Schwimmbad-Dashboard bis zum Start Mitte Januar 2027

Stand: 07.12.2026 · zum Abhaken: [ ] offen, [x] erledigt

## Context
Das Dashboard ist fachlich fertig gebaut (Version 29, Server 0.10):
- Demo, Datenbank, Anmeldung für 6 Personen und Rechte mit 53 Haken
- Rechnungsweg mit Vier-Augen-Prinzip, alle Bereiche, Verträge und Statistik
- Import/Export, Mac-Testpaket, Codex-Prüfungen, Testreihe grün

Für den echten Start Mitte Januar fehlt nicht mehr die Programmierung, sondern der **Betrieb mit echten Daten**: Server, Sicherheit, Datenschutz, echte Exporte, Abnahme, Schulung und ein Plan für den Start. Ziel ist, in 8–10 Arbeitstagen (bis ca. 18.12.) mit 2–3 Punkten pro Tag fertig zu sein. Danach bleibt bis Mitte Januar Zeit für eine Prüfung durch Dritte und den Parallelbetrieb.

**Wichtig:** Diese Sitzung läuft auf einem neuen Rechner. Meine Arbeitsdateien sind hier nicht mehr vorhanden. Der aktuelle Stand steckt vollständig im Mac-Paket `Schwimmbad-Test-Mac.zip` (v29) beim Nutzer und in der veröffentlichten Demo. Punkt 1 sichert das dauerhaft.

Entscheidungen des Nutzers:
- Code kommt in ein **privates GitHub-Repository**.
- Der Betriebsort ist **noch offen**.
- Ob ein Personalrat zustimmen muss, ist **noch unklar**.

Legende „Wer“: **C** = ich (Claude) · **N** = du · **IT** = IT der Stadtwerke · **BH** = Buchhaltung · **GF** = Geschäftsführung

## Die 20 Punkte

### Block A – Grundlage sichern und Weichen stellen (Tag 1–2)
- [x] 1. **Code sichern (C + N):** *Erledigt 07.12.: privates Repository robertcepcik-hash/schwimmbad-dashboard.* Du lädst `Schwimmbad-Test-Mac.zip` hier hoch. Ich lege ein privates GitHub-Repository an mit Dashboard, Server, Datenbank-Updates 001–012 und Tests. Ab dann ist jede Version gespeichert und nachvollziehbar.
- [ ] 2. **Betriebsort entscheiden (N + GF + IT):** *Vorlage erstellt 07.12. (`dokumente/Entscheidungsvorlage-Serverbetrieb.md`), Entscheidung offen.* Server der Stadtwerke-IT (Linux-VM, nur intern/VPN) oder externer Hoster in Deutschland. Ich liefere dafür eine einseitige Entscheidungsvorlage mit Anforderungen (Docker, PostgreSQL 16, 2 CPU, 4 GB RAM, 50 GB, Backup).
- [ ] 3. *(zurückgestellt am 07.12., Entscheidung Nutzer: in der Vorbereitungsphase nicht relevant; vor dem echten Start erneut prüfen)* **Personalrat und Datenschutz klären (N):** Gibt es einen Personalrat/Betriebsrat? Das Protokoll zeigt, wer was getan hat, und ist damit meist zustimmungspflichtig. Den Termin früh setzen, weil die Zustimmung Zeit braucht. Den Datenschutzbeauftragten informieren.
- [ ] 4. **Ansprechpartner und Termine festlegen (N):** IT (Server), Buchhaltung (SAP-Exporte), Kasse (Kassensystem), WorkCycle, GF (Freigabe). Einen kurzen Termin je Stelle in den ersten 3 Tagen ansetzen.

### Block B – Server und Sicherheit (Tag 2–5)
- [ ] 5. **Server bereitstellen (IT, C liefert Anleitung):**
   - Linux-VM mit Docker, PostgreSQL und eigenem Benutzer
   - Installationsskript und Prüfliste aus `README.md`, angepasst an den gewählten Betriebsort
- [ ] 6. **HTTPS und Zugang (IT + C):**
   - interne Adresse mit Zertifikat, Reverse Proxy
   - `COOKIE_SECURE=true`, `HINTER_PROXY=true`
   - nur aus dem internen Netz oder per VPN erreichbar, Firewall
- [ ] 7. **Datensicherung und Wiederherstellung (IT + C):**
   - tägliche Sicherung der Datenbank (pg_dump), 30 Tage aufbewahren, Kopie an einem zweiten Ort
   - **Wiederherstellung einmal echt testen**
- [ ] 8. **Sicherheits-Grundcheck (C + IT):**
   - Betriebssystem-Updates, starke DB-Passwörter (nicht im Code), Sitzungsdauer
   - Sperre nach Fehlversuchen prüfen, Protokoll-Aufbewahrung festlegen
   - Notfall-Admin-Zugang hinterlegen
   - Ich prüfe die Konfiguration des echten Servers mit einer Checkliste.

### Block C – Echte Daten anbinden (Tag 4–8)
- [ ] 9. **SAP-Exporte abstimmen (BH + C):** offene Posten (FBL1N), Kreditoren, Sachkonten, Kostenstellen (Plan/Ist), Einzelposten. Die Buchhaltung schickt je eine echte Beispieldatei, ich passe die Zuordnungen in `mapping/*.json` an. Mit dem Import-Protokoll prüfen wir, dass jede Zeile ohne Fehler ankommt.
- [ ] 10. **Kassensystem-Export abstimmen (Kasse + C):** Tagesabschluss mit Besuchern, Bereichen, bar/Karte und Bargeld-Differenz. Dazu die Kartengebühr (heute fest 0,9 %) gegen den Vertrag prüfen.
- [ ] 11. **WorkCycle abstimmen (BH + C):** Freigabestatus der Rechnungen; ein Testlauf hin und zurück.
- [ ] 12. **Automatischen Import einrichten (IT + C):**
    - Import-Ordner und Zeitplan (z. B. täglich 6:00 Uhr)
    - bei Fehlern Nachricht an eine feste Person
    - Export der Zahlliste an die Stadtwerke festlegen
- [ ] 13. **Echte Stammdaten und Vorjahre einlesen (BH + N + C):**
    - Kostenstellen, Budgets 2027, Sachkonten, Konten, Termine, Zuschuss 2027
    - 5 Jahre Kasse/SAP für die Statistik und der Preisverlauf
    - **echte Verträge hochladen und bestätigen**
    - Die fiktiven Beispieldaten kommen **nicht** auf den echten Server.

### Block D – Prüfen und abnehmen (Tag 7–9)
- [ ] 14. **Benutzer und Rechte einrichten (GF + C):** die 6 echten Personen anlegen. Die GF vergibt die Haken nach einem Rechtekonzept: Wer sieht was, wer gibt frei, Vier-Augen. Das Rechtekonzept schreibe ich als Vorlage zum Unterschreiben.
- [ ] 15. **Fachliche Abnahme mit echten Daten (BH + GF + N, C liefert Checkliste):**
    - Zahlen gegen SAP und Kasse abgleichen: offene Posten, Kostenstellen Ist/Plan, Kassentage, Kontostand
    - Rechnungsweg einmal komplett durchspielen
    - Ergebnisse protokollieren
- [ ] 16. **Inhalte prüfen lassen (N):**
    - Vertragsschreiben (Kündigung, Verlängerung, Anfrage) vom Justiziar bzw. der Rechtsberatung
    - Sollwerte je Gast (Reinigung 0,11 €) von der Buchhaltung
    - Texte der Hinweise
- [ ] 17. **Unabhängige Endprüfung (C + Dritte):**
    - Codex-Prüfung des Endstands
    - auf Wunsch ein externer IT-Sicherheits-Check (Penetrationstest light) des echten Servers
    - Funde beheben, nach deiner Entscheidung

### Block E – Start vorbereiten (Tag 9–10, Puffer bis Januar)
- [ ] 18. **Schulung und Anleitungen (C + N):**
    - Kurzanleitung je Rolle (1–2 Seiten)
    - Filme mit Version 29 neu aufnehmen (mit Verträgen und Statistik)
    - 1 Schulungstermin pro Rolle
- [ ] 19. **Betriebshandbuch (C):** Start und Stopp, Update einspielen, Sicherung und Wiederherstellung, Benutzer und Passwort zurücksetzen, was tun bei Importfehlern, Ansprechpartner.
- [ ] 20. **Startplan mit Parallelbetrieb (N + GF + C):**
    - Stichtag festlegen; 2–4 Wochen läuft das Dashboard **neben** den bisherigen Abläufen
    - tägliche Kurzkontrolle der Zahlen
    - Rückfallplan, falls etwas nicht stimmt
    - feste Ansprechperson für Fragen
    - Danach offizielle Freigabe durch die GF

## Tagesplan (2–3 Punkte pro Tag)
| Tag | Datum | Punkte |
|---|---|---|
| 1 | Mo 07.12. | 1 Code sichern · 2 Betriebsort-Vorlage · 3 Personalrat/Datenschutz anfragen |
| 2 | Di 08.12. | 4 Ansprechpartner/Termine · 5 Server beantragen bzw. bereitstellen |
| 3 | Mi 09.12. | 6 HTTPS/Zugang · 9 SAP-Exporte (Beispieldateien anfordern) |
| 4 | Do 10.12. | 7 Datensicherung · 10 Kassensystem-Export |
| 5 | Fr 11.12. | 8 Sicherheits-Grundcheck · 11 WorkCycle |
| 6 | Mo 14.12. | 12 Automatischer Import · 13 Stammdaten/Vorjahre (Teil 1) |
| 7 | Di 15.12. | 13 Verträge/Vorjahre (Teil 2) · 14 Benutzer und Rechtekonzept |
| 8 | Mi 16.12. | 15 Fachliche Abnahme · 16 Inhalte prüfen lassen |
| 9 | Do 17.12. | 17 Endprüfung · 18 Schulung/Anleitungen |
| 10 | Fr 18.12. | 19 Betriebshandbuch · 20 Startplan |
| Puffer | bis 15.01. | Funde beheben, Personalrat-Zustimmung, Parallelbetrieb, externe Prüfung |

**Ehrlicher Hinweis:** Die Punkte, die ich selbst machen kann, schaffe ich in diesem Zeitraum. Engpässe sind Zusagen von außen: Server der IT, echte Exportdateien von Buchhaltung und Kasse, Zustimmung des Personalrats, Prüfung durch den Justiziar. Deshalb werden diese Anfragen an Tag 1–3 gestellt. Der Puffer bis Mitte Januar fängt Verzögerungen über die Feiertage auf.

## Verifikation
- Jeder Punkt hat ein prüfbares Ergebnis, z. B. Repository vorhanden, Wiederherstellung getestet, Importprotokoll fehlerfrei, Abnahmeprotokoll unterschrieben, Handbuch fertig.
- Vor dem Start: komplette Testreihe grün und Codex-Prüfung des Endstands, mit Funden zur Entscheidung durch dich.
