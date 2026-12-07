# Schwimmbad-Dashboard · Versionsverlauf

Jede Version liegt in einem eigenen Ordner `Version-NN_Datum`. Nichts wird überschrieben.

| Version | Datum | Inhalt | Prüfung |
|---|---|---|---|
| 24 | 26.11.2026 | Rechnung ablehnen, doppelte Rechnungen erkennen, Berichte & Listen (CSV, Drucken). Server 0.5. Mac-Testpaket. | Codex v23 (4 Funde) behoben |
| 26 | 27.11.2026 | Restbereiche an der Datenbank (Kasse, Vorauszahlungen, Budget, Einnahmen, Wirtschaftlichkeit). Startwerte der Rechte auf Null (nur GF hat „Benutzer & Rechte“). Server 0.7. | Codex (5 Funde) behoben |
| 27 | 27.11.2026 | Keine Modellrechnungen mehr: Kosten je Gast, Tageskosten, Jahresverlauf aus echten Daten. Excel direkt einlesen. Server 0.8. | Codex Rechte (4) + v27 (8) behoben |
| 28 | 29.11.2026 | Verträge: hochladen und auslesen, Fristen (gelb 90 / rot 30 Tage), Schreiben mit Vier-Augen-Freigabe, Folgevertrag. 5 neue Haken. Server 0.9 (`db/011`). | Codex (4 Funde) behoben, Testreihe grün |
| 29 | 29.11.2026 | Statistik: 11 Themen über 5 Jahre, Drucken/PDF, Excel, CSV. Haken „Statistik“ (53 Haken gesamt). Preisverlauf. Server 0.10 (`db/012`). | Codex (5 Funde) behoben, Testreihe grün |

## Wiederherstellung am 07.12.2026
Die Arbeitsdateien lagen auf dem Cloud-Rechner der Sitzung, der ausgetauscht wurde. Version 29 wurde aus dem Mac-Paket Version 27 und den protokollierten Arbeitsschritten genau nachgebaut.
- Dashboard: Zeichen für Zeichen identisch mit der veröffentlichten Demo (Version 41 des Artifacts).
- Server 0.10: Updates 001–012 laufen, Anmeldung, 53 Haken, Verträge und Statistik geprüft.
- Nicht wiederhergestellt (wird neu geschrieben): Schnittstellen-Beschreibung, Projekt-Notizen, Prüfberichte, Checkliste.

## Ablage
- `Version-29_2026-11-29/Schwimmbad-Test-Mac-v29.zip` – Startpaket für den Mac (Doppelklick auf Start.command)
- `Version-29_2026-11-29/Schwimmbad-Dashboard-v29.html` – Dashboard als einzelne Datei
- `Version-29_2026-11-29/server-vorbereitung/` – Server, Datenbank-Updates, Schnittstellen
- `Roadmap-Start-Januar.md` – 20 Punkte bis zum Start
