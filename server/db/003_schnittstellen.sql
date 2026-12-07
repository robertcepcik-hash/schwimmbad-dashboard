-- Schwimmbad-Dashboard · Schnittstellen zu SAP, Kassensystem und WorkCycle
-- Läuft nach 001_schema.sql und 002_stammdaten.sql. Importe sind wiederholbar (keine Dopplungen).

BEGIN;

-- ---------------------------------------------------------------- Protokoll der Importe und Exporte
CREATE TABLE import_lauf (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  quelle      text NOT NULL,                       -- sap-offene-posten, kasse, workcycle, …
  weg         text NOT NULL DEFAULT 'datei' CHECK (weg IN ('datei', 'odata')),
  datei       text,
  start       timestamptz NOT NULL DEFAULT now(),
  ende        timestamptz,
  gelesen     int NOT NULL DEFAULT 0,
  uebernommen int NOT NULL DEFAULT 0,
  fehlerhaft  int NOT NULL DEFAULT 0,
  status      text NOT NULL DEFAULT 'läuft' CHECK (status IN ('läuft', 'ok', 'mit Fehlern', 'abgebrochen')),
  hinweis     text
);
CREATE TABLE import_fehler (
  lauf_id bigint NOT NULL REFERENCES import_lauf ON DELETE CASCADE,
  zeile   int,
  grund   text NOT NULL,
  inhalt  text
);
CREATE TABLE export_lauf (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  art      text NOT NULL CHECK (art IN ('buchungsvorschlag', 'zahlliste')),
  zeit     timestamptz NOT NULL DEFAULT now(),
  datei    text NOT NULL,
  anzahl   int NOT NULL,
  summe    numeric(14,2) NOT NULL,
  erneut   boolean NOT NULL DEFAULT false
);

-- ---------------------------------------------------------------- Verknüpfung mit SAP-Nummern
CREATE UNIQUE INDEX lieferant_sap_kreditor ON lieferant (sap_kreditor) WHERE sap_kreditor IS NOT NULL;
CREATE UNIQUE INDEX kostenstelle_sap_nr ON kostenstelle (sap_nr) WHERE sap_nr IS NOT NULL;

-- Plan und Ist je Kostenstelle und Monat (aus SAP-Kostenstellenbericht)
CREATE TABLE kostenstelle_wert (
  kostenstelle text NOT NULL REFERENCES kostenstelle ON UPDATE CASCADE ON DELETE CASCADE,
  periode      text NOT NULL CHECK (periode ~ '^\d{4}-\d{2}$'),
  plan         numeric(14,2),
  ist          numeric(14,2),
  quelle_lauf  bigint REFERENCES import_lauf,
  PRIMARY KEY (kostenstelle, periode)
);

-- Offene Posten aus SAP landen in „rechnung“; Schlüssel = Buchungskreis + Geschäftsjahr + Belegnummer
ALTER TABLE rechnung
  ADD COLUMN sap_beleg          text,
  ADD COLUMN sap_buchungskreis  text NOT NULL DEFAULT '',
  ADD COLUMN sap_geschaeftsjahr int  NOT NULL DEFAULT 0,
  ADD COLUMN kostenstelle       text REFERENCES kostenstelle ON UPDATE CASCADE,
  ADD COLUMN quelle_lauf        bigint REFERENCES import_lauf,
  ADD COLUMN exportiert_buchung bigint REFERENCES export_lauf,
  ADD COLUMN exportiert_zahlung bigint REFERENCES export_lauf;
CREATE UNIQUE INDEX rechnung_sap ON rechnung (sap_buchungskreis, sap_geschaeftsjahr, sap_beleg) WHERE sap_beleg IS NOT NULL;

-- ---------------------------------------------------------------- Kassensystem: Tageswerte
CREATE TABLE kasse_tag (
  datum        date NOT NULL,
  bereich      text NOT NULL DEFAULT 'gesamt',     -- z. B. Bad, Sauna, Kiosk – oder „gesamt“
  besucher     int,
  umsatz_bar   numeric(14,2),
  umsatz_karte numeric(14,2),
  umsatz       numeric(14,2),
  quelle_lauf  bigint REFERENCES import_lauf,
  PRIMARY KEY (datum, bereich)
);

-- ---------------------------------------------------------------- WorkCycle: Freigaben von außen
CREATE TABLE freigabe_extern (
  schluessel  text PRIMARY KEY,                    -- SAP-Belegnummer oder Rechnungsnummer
  status      text NOT NULL,                       -- Status-Text aus WorkCycle (Original)
  status_neu  text,                                -- übersetzter Status für „rechnung“
  freigeber   text,
  zeit        timestamptz,
  quelle_lauf bigint REFERENCES import_lauf
);

COMMIT;
