#!/bin/bash
# Testlauf anhalten – die Daten bleiben erhalten
cd "$(dirname "$0")" || exit 1
docker compose stop && echo "✓ Angehalten. Wieder starten mit Start.command."
echo; read -r -p "Zum Schließen Enter drücken …" _
