-- Schwimmbad-Dashboard · Update 0.7: Kassenabgleich, Vorauszahlungen der Gäste, Budget je Kostenstelle, Einnahmen.
-- Wiederholbar. Ändert keine gesetzten Haken (es kommen keine neuen Haken dazu).
BEGIN;
ALTER TABLE kasse_tag ADD COLUMN IF NOT EXISTS bar_differenz numeric(10,2);   -- Bargeld-Differenz laut Kassenabschluss
CREATE TABLE IF NOT EXISTS kartengutschrift (       -- Gutschrift des Zahlungsdienstleisters je Kassentag (Kontoauszug/SAP)
  kassentag   date PRIMARY KEY,
  betrag      numeric(14,2) NOT NULL,
  eingang     date
);
CREATE TABLE IF NOT EXISTS kasse_klaerung (         -- geklärte Differenzen im Kassenabgleich
  kassentag   date PRIMARY KEY,
  grund       text NOT NULL CHECK (length(trim(grund)) > 0),
  von         text REFERENCES benutzer ON DELETE SET NULL,
  am          timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vorauszahlung (          -- „Schon kassiert, Leistung offen“
  art         text PRIMARY KEY,                     -- z. B. Saisonkarten, Gutscheine im Umlauf
  betrag      numeric(14,2) NOT NULL CHECK (betrag >= 0),
  stand       date NOT NULL DEFAULT current_date
);
CREATE TABLE IF NOT EXISTS kostenstelle_budget (    -- Budget von Hand, solange aus SAP kein Plan für alle 12 Monate vorliegt
  jahr        int NOT NULL,
  kostenstelle text NOT NULL REFERENCES kostenstelle ON UPDATE CASCADE,
  budget      numeric(14,2) NOT NULL CHECK (budget >= 0),
  PRIMARY KEY (jahr, kostenstelle)
);
CREATE TABLE IF NOT EXISTS erloes (                 -- Einnahmen außerhalb der Kasse (z. B. Vermietung an Vereine/Schulen) je Monat
  periode     text NOT NULL CHECK (periode ~ '^\d{4}-\d{2}$'),
  sparte      text NOT NULL,
  betrag      numeric(14,2) NOT NULL,
  PRIMARY KEY (periode, sparte)
);
COMMIT;

-- Kostenstellen-Einzelposten aus SAP (z. B. KSB1) mit Buchungsdatum: damit wird das Vorjahr tagesgenau verglichen
CREATE TABLE IF NOT EXISTS kostenstelle_buchung (
  kostenstelle  text NOT NULL REFERENCES kostenstelle ON UPDATE CASCADE ON DELETE CASCADE,
  beleg         text NOT NULL,
  position      text NOT NULL DEFAULT '',
  buchungsdatum date NOT NULL,
  betrag        numeric(14,2) NOT NULL,
  text          text,
  quelle_lauf   bigint REFERENCES import_lauf(id),
  PRIMARY KEY (kostenstelle, beleg, position)
);
CREATE INDEX IF NOT EXISTS kostenstelle_buchung_datum ON kostenstelle_buchung (kostenstelle, buchungsdatum);
