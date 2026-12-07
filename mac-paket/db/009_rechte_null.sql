-- Schwimmbad-Dashboard · Update 009 (27.11.2026): Startwerte der Rechte auf Null
-- Entscheidung der Geschäftsführung: Alle Haken stehen am Anfang auf „aus“. Nur die Geschäftsführung hat
-- „Benutzer & Rechte“ und vergibt alles Weitere selbst. Läuft nur EINMAL (Merker in „einstellung“):
-- ein zweiter Lauf ändert keine Haken, die inzwischen gesetzt wurden. Persönliche Abweichungen bleiben unberührt.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM einstellung WHERE schluessel = 'rechte_startwerte_null') THEN
    -- Schutz: Gibt es aktive Personen, muss danach mindestens eine „Benutzer & Rechte“ haben (Rolle GF oder persönliche Abweichung)
    IF EXISTS (SELECT 1 FROM benutzer WHERE aktiv) AND NOT EXISTS (
         SELECT 1 FROM benutzer b LEFT JOIN benutzer_recht_abw a ON a.benutzer_id = b.id AND a.recht = 'rechte'
         WHERE b.aktiv AND coalesce(a.erlaubt, b.rolle = 'gf')) THEN
      RAISE EXCEPTION 'Update 009 abgebrochen: Danach hätte keine aktive Person mehr „Benutzer & Rechte“. Bitte zuerst einer aktiven Person der Geschäftsführung diesen Haken geben (oder die persönliche Abweichung entfernen). Es wurde nichts geändert.';
    END IF;
    UPDATE rolle_recht SET erlaubt = (rolle = 'gf' AND recht = 'rechte');
    INSERT INTO einstellung (schluessel, wert) VALUES ('rechte_startwerte_null', to_jsonb(now()::text));
  END IF;
END $$;
