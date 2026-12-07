# Entscheidungsvorlage: Wo läuft das Schwimmbad-Dashboard?

Stand: 07.12.2026 · Roadmap Punkt 2 · Entscheidung durch: Geschäftsführung, mit der IT

## Worum es geht
Das Dashboard (Version 29, Server 0.10) ist fertig gebaut und getestet. Für den Start Mitte Januar 2027 braucht es einen festen Server, auf dem es dauerhaft läuft. Dafür gibt es zwei Wege.

## Was der Server braucht
| Punkt | Bedarf |
|---|---|
| Betriebssystem | Linux (z. B. Ubuntu 24.04 LTS oder Debian 12) |
| Software | Docker mit Docker Compose; darin PostgreSQL 16 und Node.js 22 (bringt das Paket mit) |
| Leistung | 2 CPU-Kerne, 4 GB Arbeitsspeicher, 50 GB Speicher |
| Netz | nur intern bzw. über VPN erreichbar, verschlüsselt (HTTPS mit Zertifikat) |
| Datensicherung | täglich, 30 Tage aufbewahrt, Kopie an einem zweiten Ort; Wiederherstellung einmal getestet |
| Zugang | 6 Personen; Anmeldung mit Benutzername und Passwort (später Windows-Anmeldung möglich) |
| Dateien | Import-Ordner für SAP-, Kassen- und WorkCycle-Exporte, Export-Ordner für die Zahlliste |
| Betreuung | eine Ansprechperson für Updates, Sicherung und Störungen |

## Weg A: Server der Stadtwerke-IT (Empfehlung)
- **Vorteile:**
  - Die Daten bleiben im eigenen Haus.
  - Es gibt kurze Wege zu SAP, Kasse, WorkCycle und den Exportordnern.
  - Es ist kein Vertrag mit Dritten nötig.
  - Die Datensicherung läuft über die bestehende Sicherung der IT.
- **Zu klären:**
  - Hat die IT Kapazität vor Mitte Januar?
  - Wer betreut den Server?
  - Ist Docker erlaubt?
- **Datenschutz:** Ein Eintrag im Verzeichnis der Verarbeitungstätigkeiten genügt.

## Weg B: Externer Anbieter in Deutschland
- **Vorteile:** Der Server kann schnell verfügbar sein und belastet die eigene IT nicht.
- **Nachteile:**
  - Es braucht einen Vertrag zur Auftragsverarbeitung (Art. 28 DSGVO).
  - Die Daten (Rechnungen, Personen, Protokoll) liegen außer Haus.
  - Der Zugang aus dem internen Netz muss eigens eingerichtet werden (VPN).
  - Die Exportdateien müssen sicher übertragen werden.
  - Es entstehen laufende Kosten.
- **Zu klären:** Anbieter, Rechenzentrum in Deutschland, Kosten, Vertrag, Ansprechperson.

## Empfehlung
**Weg A**, wenn die IT bis **18.12.2026** einen Server zusagen kann. Sonst Weg B als Übergang, mit Umzug zur IT später.

## Entscheidung
- [ ] Weg A: Server der Stadtwerke-IT · Ansprechperson IT: ______________________
- [ ] Weg B: externer Anbieter · Anbieter: ______________________

Datum: ____________  Unterschrift Geschäftsführung: ______________________

## Nächste Schritte nach der Entscheidung
1. Server bereitstellen (Roadmap Punkt 5). Die Installationsanleitung liefere ich passend zum gewählten Weg.
2. HTTPS und Zugang (Punkt 6), Datensicherung (Punkt 7), Sicherheits-Grundcheck (Punkt 8).
