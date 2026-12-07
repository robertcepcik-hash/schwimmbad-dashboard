-- Schwimmbad-Dashboard · Update 0.5: Rechnung ablehnen bzw. zurückgeben, Bezeichnung „Berichte und Listen“.
-- Wiederholbar.
BEGIN;
ALTER TABLE rechnung ADD COLUMN IF NOT EXISTS abgelehnt_grund text;
ALTER TABLE rechnung ADD COLUMN IF NOT EXISTS abgelehnt_weg text CHECK (abgelehnt_weg IN ('zurueck', 'endgueltig'));
ALTER TABLE rechnung ADD COLUMN IF NOT EXISTS abgelehnt_von text REFERENCES benutzer ON DELETE SET NULL;
ALTER TABLE rechnung ADD COLUMN IF NOT EXISTS abgelehnt_am timestamptz;
UPDATE recht SET bezeichnung = 'Berichte und Listen (Tag, Woche, Monat) – nur Bereiche mit Haken' WHERE schluessel = 'bericht';
COMMIT;

-- Codex-Prüfung v23, Punkt 3: Wer je kontiert hat, bleibt gespeichert – auch wenn später jemand anderes die Kontierung ändert.
BEGIN;
CREATE TABLE IF NOT EXISTS kontierung_historie (
  rechnung_id bigint NOT NULL REFERENCES rechnung ON DELETE CASCADE,
  benutzer_id text NOT NULL REFERENCES benutzer,
  erstmals    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rechnung_id, benutzer_id)
);
INSERT INTO kontierung_historie (rechnung_id, benutzer_id)
  SELECT DISTINCT rechnung_id, kontiert_von FROM kontierung_zeile WHERE kontiert_von IS NOT NULL ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION kontierer_merken() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kontiert_von IS NOT NULL THEN
    INSERT INTO kontierung_historie (rechnung_id, benutzer_id) VALUES (NEW.rechnung_id, NEW.kontiert_von) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS kontierung_historie_merken ON kontierung_zeile;
CREATE TRIGGER kontierung_historie_merken AFTER INSERT OR UPDATE ON kontierung_zeile
  FOR EACH ROW EXECUTE FUNCTION kontierer_merken();

-- Vier-Augen-Prinzip prüft jetzt alle, die je kontiert haben
CREATE OR REPLACE FUNCTION freigabe_nicht_durch_kontierer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.entscheidung = 'freigegeben' AND (
       EXISTS (SELECT 1 FROM kontierung_zeile k WHERE k.rechnung_id = NEW.rechnung_id AND k.kontiert_von = NEW.benutzer_id)
    OR EXISTS (SELECT 1 FROM kontierung_historie h WHERE h.rechnung_id = NEW.rechnung_id AND h.benutzer_id = NEW.benutzer_id)) THEN
    RAISE EXCEPTION 'Wer eine Rechnung kontiert hat, darf sie nicht selbst freigeben (Vier-Augen-Prinzip).';
  END IF;
  RETURN NEW;
END $$;
COMMIT;

-- Laufende Nummer für Rechnungen, die im Dashboard erfasst werden (R-30001, R-30002, …)
CREATE SEQUENCE IF NOT EXISTS rechnung_nr_intern START 30001;
