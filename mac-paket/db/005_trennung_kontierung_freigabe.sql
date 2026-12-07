-- Schwimmbad-Dashboard · Update 0.4: Wer eine Rechnung kontiert hat, darf sie nicht selbst freigeben.
-- Gilt auch, wenn die Person beide Haken hat. Wiederholbar (ersetzt Funktion und Trigger).
BEGIN;

CREATE OR REPLACE FUNCTION freigabe_nicht_durch_kontierer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.entscheidung = 'freigegeben' AND EXISTS (
       SELECT 1 FROM kontierung_zeile k WHERE k.rechnung_id = NEW.rechnung_id AND k.kontiert_von = NEW.benutzer_id) THEN
    RAISE EXCEPTION 'Wer eine Rechnung kontiert hat, darf sie nicht selbst freigeben (Vier-Augen-Prinzip).';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS freigabe_trennung ON freigabe;
CREATE TRIGGER freigabe_trennung BEFORE INSERT OR UPDATE ON freigabe
  FOR EACH ROW EXECUTE FUNCTION freigabe_nicht_durch_kontierer();

COMMIT;
