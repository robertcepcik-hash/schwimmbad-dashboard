#!/bin/bash
# Schwimmbad-Dashboard · Testlauf auf dem Mac starten (Doppelklick)
cd "$(dirname "$0")" || exit 1
ende() { echo; read -r -p "Zum Schließen Enter drücken …" _; exit "${1:-0}"; }
fehler() { echo; echo "❌ $1"; ende 1; }
echo "Schwimmbad-Dashboard · Testlauf"; echo "================================"

command -v docker >/dev/null 2>&1 || fehler "Docker Desktop ist nicht installiert. Bitte zuerst ANLEITUNG-MAC.md, Schritt 1."
if ! docker info >/dev/null 2>&1; then
  echo "Docker Desktop wird gestartet …"
  command -v open >/dev/null 2>&1 && open -a Docker >/dev/null 2>&1
  for _ in $(seq 1 90); do docker info >/dev/null 2>&1 && break; sleep 2; done
  docker info >/dev/null 2>&1 || fehler "Docker läuft nicht. Bitte Docker Desktop öffnen, warten bis „Engine running“ erscheint, dann erneut starten."
fi

if [ ! -f .env ]; then   # zufälliges Datenbank-Passwort, nur für diesen Ordner, nur für den Besitzer lesbar
  ( umask 077; printf 'DB_PASSWORT=%s\n' "$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 32)" > .env )
  echo "✓ Datenbank-Passwort erzeugt (Datei .env)"
fi
mkdir -p import-ordner/eingang import-ordner/erledigt import-ordner/fehler export-ordner
# Server läuft als Ihr Benutzer (Dateien im Import-/Export-Ordner gehören Ihnen)
grep -v '^HOST_[UG]ID=' .env > .env.neu; printf 'HOST_UID=%s\nHOST_GID=%s\n' "$(id -u)" "$(id -g)" >> .env.neu; ( umask 077; cat .env.neu > .env ); rm -f .env.neu

PORT_MAC=$(grep -E "^MAC_PORT=[0-9]+$" .env | cut -d= -f2); ADRESSE="http://127.0.0.1:${PORT_MAC:-18080}"
echo "Starte Datenbank und Server (beim ersten Mal einige Minuten) …"
docker compose up -d --build || fehler "Start fehlgeschlagen. Die Meldungen oben bitte als Bildschirmfoto schicken."

printf "Warte auf den Server "
for _ in $(seq 1 90); do curl -fs -o /dev/null "$ADRESSE/" && break; printf "."; sleep 2; done; echo
curl -fs -o /dev/null "$ADRESSE/" || fehler "Der Server antwortet nicht. Anzeigen mit:  docker compose logs api"

if [ ! -f .eingerichtet ]; then
  echo "Erstes Einrichten: Demo-Personen und Beispieldaten …"
  docker compose exec -T api node erster-admin.js --demo || fehler "Demo-Personen konnten nicht angelegt werden."
  for q in "sap-kostenstellen sap-kostenstellen_beispiel.txt" "sap-einzelposten sap-einzelposten_beispiel.csv" "sap-kreditoren sap-kreditoren_beispiel.csv" "sap-sachkonten sap-sachkonten_beispiel.csv" \
           "sap-offene-posten sap-offene-posten_beispiel.txt" "workcycle workcycle_beispiel.csv" "kasse kasse_beispiel.csv" \
           "konten konten_beispiel.csv" "zahlungsplan zahlungsplan_beispiel.csv" "termine termine_beispiel.csv" "projekte projekte_beispiel.csv" \
           "projekt-positionen projekt-positionen_beispiel.csv" "zuschuss zuschuss_beispiel.csv" "zuschuss-raten zuschuss-raten_beispiel.csv" \
           "zuschuss-nachweis zuschuss-nachweis_beispiel.csv" "forderungen forderungen_beispiel.csv" "preise preise_beispiel.csv" "chemie chemie_beispiel.csv" \
           "kartengutschriften kartengutschriften_beispiel.csv" "vorauszahlungen vorauszahlungen_beispiel.csv" "budget budget_beispiel.csv" "erloese erloese_beispiel.csv" \
           "sap-kostenstellen sap-kostenstellen-historie_beispiel.csv" "sap-einzelposten sap-einzelposten-historie_beispiel.csv" "kasse kasse-historie_beispiel.csv" "verbrauch verbrauch_beispiel.csv" \
           "kasse kasse-statistik_beispiel.csv" "sap-kostenstellen sap-kostenstellen-statistik_beispiel.csv" "verbrauch verbrauch-statistik_beispiel.csv" "preisverlauf preisverlauf_beispiel.csv" "zuschuss zuschuss-statistik_beispiel.csv"; do
    set -- $q; docker compose exec -T api node schnittstellen/import.js "$1" "schnittstellen/beispiele/$2" | head -1
  done
  date > .eingerichtet; date > .stand-008; date > .stand-010; date > .stand-011; date > .stand-012
fi
if [ ! -f .stand-008 ]; then   # Update einer älteren Test-Datenbank auf Version 26 (Kasse, Vorauszahlungen, Budget, Einnahmen)
  echo "Update der Testdatenbank auf Version 26 …"
  docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U schwimmbad -d schwimmbad -f /docker-entrypoint-initdb.d/008_restbereiche.sql || fehler "Update 008 fehlgeschlagen."
  for q in "sap-einzelposten sap-einzelposten_beispiel.csv" "kasse kasse_beispiel.csv" "kartengutschriften kartengutschriften_beispiel.csv" "vorauszahlungen vorauszahlungen_beispiel.csv" "budget budget_beispiel.csv" "erloese erloese_beispiel.csv"; do
    set -- $q; docker compose exec -T api node schnittstellen/import.js "$1" "schnittstellen/beispiele/$2" | head -1
  done
  date > .stand-008
fi
if [ ! -f .stand-009 ]; then   # Startwerte der Rechte: alle Haken aus, nur die Geschäftsführung hat „Benutzer & Rechte“ (läuft je Datenbank nur einmal)
  docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U schwimmbad -d schwimmbad -f /docker-entrypoint-initdb.d/009_rechte_null.sql || fehler "Update 009 fehlgeschlagen."
  date > .stand-009
fi
if [ ! -f .stand-010 ]; then   # Update auf Version 27: Verbrauch je Monat, Beispieldaten mit Vorjahr (Kosten je Gast, Tageskosten, Jahresverlauf)
  echo "Update der Testdatenbank auf Version 27 …"
  docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U schwimmbad -d schwimmbad -f /docker-entrypoint-initdb.d/010_verbrauch.sql || fehler "Update 010 fehlgeschlagen."
  for q in "sap-kostenstellen sap-kostenstellen-historie_beispiel.csv" "sap-einzelposten sap-einzelposten-historie_beispiel.csv" "kasse kasse-historie_beispiel.csv" "verbrauch verbrauch_beispiel.csv"; do
    set -- $q; docker compose exec -T api node schnittstellen/import.js "$1" "schnittstellen/beispiele/$2" | head -1
  done
  date > .stand-010
fi
if [ ! -f .stand-011 ]; then   # Update auf Version 28: Verträge (neue Haken starten auf „aus“, die Geschäftsführung vergibt sie)
  echo "Update der Testdatenbank auf Version 28 (Verträge) …"
  docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U schwimmbad -d schwimmbad -f /docker-entrypoint-initdb.d/011_vertraege.sql || fehler "Update 011 fehlgeschlagen."
  date > .stand-011
fi
if [ ! -f .stand-012 ]; then   # Update auf Version 29: Statistik (Haken startet auf „aus“), Preisverlauf, fiktive Beispieldaten 2022–2024
  echo "Update der Testdatenbank auf Version 29 (Statistik) …"
  docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U schwimmbad -d schwimmbad -f /docker-entrypoint-initdb.d/012_statistik.sql || fehler "Update 012 fehlgeschlagen."
  for q in "kasse kasse-statistik_beispiel.csv" "sap-kostenstellen sap-kostenstellen-statistik_beispiel.csv" "verbrauch verbrauch-statistik_beispiel.csv" "preisverlauf preisverlauf_beispiel.csv" "zuschuss zuschuss-statistik_beispiel.csv"; do
    set -- $q; docker compose exec -T api node schnittstellen/import.js "$1" "schnittstellen/beispiele/$2" | head -1
  done
  date > .stand-012
fi

echo; echo "✅ Läuft:  $ADRESSE   (nur auf diesem Mac erreichbar)"
echo "   Anmelden z. B. mit  gf1 / demo2026  ·  badleitung / demo2026  ·  buchhaltung / demo2026  ·  technik / demo2026"
command -v open >/dev/null 2>&1 && open "$ADRESSE"
ende 0
