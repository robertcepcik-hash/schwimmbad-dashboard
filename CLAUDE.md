# Regeln für die Arbeit an diesem Projekt (verbindlich)

## Sicherung – darf nie ausgelassen werden
Die Arbeitsumgebung (Cloud-Rechner) kann jederzeit ersetzt werden; alles, was nur dort liegt, geht dann verloren (passiert am 07.12.2026).
1. **Nach jeder Änderung sofort sichern:** `git add -A`, `git commit`, `git push` in dieses Repository – nicht erst am Ende, nicht gesammelt.
2. **Nie außerhalb des Repositorys arbeiten**: Bausteine, Einbau-Skripte, Tests, Prüfberichte und Dokumente gehören in die Ordner dieses Repositorys (`dashboard/`, `server/`, `mac-paket/`, `bausteine/`, `tests/`, `dokumente/`), nicht in temporäre Ordner.
3. **Jede neue Version**: Eintrag in `dokumente/VERLAUF.md` (Version, Datum, Inhalt, Prüfergebnis) und Versionsnummer im Titel der Speicherung.
4. **Kopie für den Nutzer**: Zu jeder Version ein ZIP an den Nutzer schicken, damit er es in den Ordner `Schwimmbad` auf seinem Schreibtisch legt (die Cloud-Sitzung kann nicht direkt auf den Mac schreiben).
5. Vor dem Ende jeder Antwort prüfen: `git status` ist sauber und `git log origin/main..main` ist leer.

## Arbeitsweise mit dem Nutzer
- Der Nutzer entscheidet. Vor eigenen Entscheidungen fragen. Nichts erfinden.
- Einfache, kurze deutsche Sprache.
- Prüfberichte (z. B. Codex) erst vorlegen, dann nach Entscheidung des Nutzers beheben.
- Keine Passwörter, Schlüssel oder echten Daten ins Repository.
