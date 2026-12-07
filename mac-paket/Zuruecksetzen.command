#!/bin/bash
# Testlauf auf Anfang: löscht die TEST-Datenbank dieses Ordners (sonst nichts auf dem Mac)
cd "$(dirname "$0")" || exit 1
echo "Achtung: Alle Daten des Testlaufs (Rechnungen, Benutzer, Protokoll) werden gelöscht."
read -r -p "Zum Bestätigen JA eingeben: " a
if [ "$a" = "JA" ]; then
  docker compose down -v && rm -f .eingerichtet .stand-008 .stand-009 .stand-010 .stand-011 .stand-012 && echo "✓ Zurückgesetzt. Neu starten mit Start.command."
else echo "Abgebrochen, nichts gelöscht."; fi
echo; read -r -p "Zum Schließen Enter drücken …" _
