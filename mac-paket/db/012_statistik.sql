-- Schwimmbad-Dashboard · Update 012 (Server 0.10): Statistik über mehrere Jahre
-- Wiederholbar. Neuer Haken „Statistik“ startet auf „aus“; die Geschäftsführung vergibt ihn.
BEGIN;

INSERT INTO recht (schluessel, gruppe, bezeichnung, sortierung) VALUES ('statistik', 'Aufgaben', 'Statistik (nur Bereiche mit Haken)', 25)
ON CONFLICT (schluessel) DO NOTHING;
INSERT INTO rolle_recht (rolle, recht, erlaubt) SELECT r.schluessel, 'statistik', false FROM rolle r ON CONFLICT (rolle, recht) DO NOTHING;

-- Preisverlauf: jeder Preis mit Datum (bisher nur „alt“ und „neu“). Ältere Preise kommen über die Quelle „preisverlauf“.
CREATE TABLE IF NOT EXISTS lieferantenpreis_verlauf (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lieferant    text NOT NULL,
  artikel      text NOT NULL,
  einheit      text NOT NULL DEFAULT 'Stück',
  preis        numeric(12,4) NOT NULL CHECK (preis >= 0),
  datum        date NOT NULL,
  cent         boolean NOT NULL DEFAULT false,
  kostenstelle text REFERENCES kostenstelle ON UPDATE CASCADE,
  UNIQUE (lieferant, artikel, datum)
);

CREATE OR REPLACE FUNCTION lieferantenpreis_merken() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO lieferantenpreis_verlauf (lieferant, artikel, einheit, preis, datum, cent, kostenstelle)
  VALUES (NEW.lieferant, NEW.artikel, NEW.einheit, NEW.preis_neu, NEW.datum, NEW.cent, NEW.kostenstelle)
  ON CONFLICT (lieferant, artikel, datum) DO UPDATE SET preis = EXCLUDED.preis, einheit = EXCLUDED.einheit, cent = EXCLUDED.cent, kostenstelle = coalesce(EXCLUDED.kostenstelle, lieferantenpreis_verlauf.kostenstelle);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS lieferantenpreis_verlauf_trg ON lieferantenpreis;
CREATE TRIGGER lieferantenpreis_verlauf_trg AFTER INSERT OR UPDATE OF preis_neu, datum, einheit, cent, kostenstelle ON lieferantenpreis FOR EACH ROW EXECUTE FUNCTION lieferantenpreis_merken();

-- Startpunkt: die heutigen Preise (der frühere Preis „alt“ hat kein Datum und wird deshalb nicht übernommen)
INSERT INTO lieferantenpreis_verlauf (lieferant, artikel, einheit, preis, datum, cent, kostenstelle)
SELECT lieferant, artikel, einheit, preis_neu, datum, cent, kostenstelle FROM lieferantenpreis
ON CONFLICT (lieferant, artikel, datum) DO NOTHING;

CREATE INDEX IF NOT EXISTS kasse_tag_jahr ON kasse_tag (datum);
CREATE INDEX IF NOT EXISTS rechnung_datum ON rechnung (coalesce(datum, faellig));

COMMIT;
