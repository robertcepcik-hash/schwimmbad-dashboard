-- Schwimmbad-Dashboard · Update 0.6: Kontostand, Zahlungsplan, Termine, Einstellungen, Projekte, Zuschuss,
-- Forderungen, Lieferantenpreise, Chemie – in der Datenbank statt Beispielzahlen. Dazu 5 neue Haken.
-- Wiederholbar (IF NOT EXISTS / ON CONFLICT). Ändert keine gesetzten Haken.
BEGIN;

CREATE TABLE IF NOT EXISTS konto (
  name        text PRIMARY KEY,
  saldo       numeric(14,2) NOT NULL,
  stand       date NOT NULL DEFAULT current_date,
  sortierung  int NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS zahlungsplan (            -- geplante Ein- (+) und Auszahlungen (−) für die Liquiditätsvorschau
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tag         date NOT NULL,
  text        text NOT NULL CHECK (length(trim(text)) > 0),
  betrag      numeric(14,2) NOT NULL CHECK (betrag <> 0),
  UNIQUE (tag, text)
);
CREATE TABLE IF NOT EXISTS termin (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  datum       date NOT NULL,
  text        text NOT NULL CHECK (length(trim(text)) > 0),
  art         text NOT NULL DEFAULT 'betrieb' CHECK (art IN ('finanz', 'projekt', 'betrieb')),
  erledigt    boolean NOT NULL DEFAULT false,
  UNIQUE (datum, text)
);
CREATE TABLE IF NOT EXISTS einstellung (
  schluessel  text PRIMARY KEY,
  wert        jsonb NOT NULL,
  geaendert_am timestamptz NOT NULL DEFAULT now(),
  geaendert_von text REFERENCES benutzer ON DELETE SET NULL
);

ALTER TABLE projekt ADD COLUMN IF NOT EXISTS fortschritt numeric(4,3) NOT NULL DEFAULT 0 CHECK (fortschritt BETWEEN 0 AND 1);
ALTER TABLE projekt ADD COLUMN IF NOT EXISTS termin date;
ALTER TABLE projekt ADD COLUMN IF NOT EXISTS hinweis text;
ALTER TABLE projekt ADD COLUMN IF NOT EXISTS massnahmen jsonb NOT NULL DEFAULT '[]';   -- Maßnahmen-Liste [{t, ok}]
CREATE TABLE IF NOT EXISTS projekt_position (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  projekt_id  bigint NOT NULL REFERENCES projekt ON DELETE CASCADE,
  datum       date NOT NULL,
  art         text NOT NULL CHECK (art IN ('Angebot', 'Auftrag', 'Nachtrag', 'Abschlag', 'Schlussrechnung')),
  text        text NOT NULL,
  betrag      numeric(12,2) NOT NULL,
  abgerechnet boolean NOT NULL DEFAULT false,
  UNIQUE (projekt_id, datum, art, text)
);

CREATE TABLE IF NOT EXISTS zuschuss_jahr (
  jahr        int PRIMARY KEY,
  bewilligt   numeric(14,2) NOT NULL CHECK (bewilligt >= 0),
  abgerufen_vorher numeric(14,2) NOT NULL DEFAULT 0,   -- bis zum Start abgerufene Summe
  nachweis_frist date
);
CREATE TABLE IF NOT EXISTS zuschuss_rate (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  jahr        int NOT NULL REFERENCES zuschuss_jahr ON DELETE CASCADE,
  tag         date NOT NULL,
  betrag      numeric(14,2) NOT NULL CHECK (betrag > 0),
  status      text NOT NULL DEFAULT 'geplant' CHECK (status IN ('geplant', 'abgerufen', 'eingegangen')),
  UNIQUE (jahr, tag)
);
CREATE TABLE IF NOT EXISTS zuschuss_nachweis (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  jahr        int NOT NULL REFERENCES zuschuss_jahr ON DELETE CASCADE,
  text        text NOT NULL,
  erledigt    boolean NOT NULL DEFAULT false,
  UNIQUE (jahr, text)
);

CREATE TABLE IF NOT EXISTS forderung (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  schuldner   text NOT NULL,
  beleg       text,
  betrag      numeric(12,2) NOT NULL CHECK (betrag > 0),
  seit        date NOT NULL,                 -- fällig seit
  erinnert_am date,
  gemahnt_am  date,
  erledigt    boolean NOT NULL DEFAULT false,
  UNIQUE (schuldner, seit, betrag)
);

CREATE TABLE IF NOT EXISTS lieferantenpreis (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lieferant   text NOT NULL,
  artikel     text NOT NULL,
  einheit     text NOT NULL DEFAULT 'Stück',
  preis_alt   numeric(12,4),
  preis_neu   numeric(12,4) NOT NULL CHECK (preis_neu >= 0),
  datum       date NOT NULL DEFAULT current_date,
  cent        boolean NOT NULL DEFAULT false,  -- Preis in Cent (z. B. Gas je kWh)
  kostenstelle text REFERENCES kostenstelle ON UPDATE CASCADE,
  UNIQUE (lieferant, artikel)
);

CREATE TABLE IF NOT EXISTS chemie_artikel (
  name        text PRIMARY KEY,
  kat         text NOT NULL CHECK (kat IN ('Chemie', 'Reinigung')),
  einheit     text NOT NULL DEFAULT 'Stück',
  inhalt      numeric(10,2) NOT NULL DEFAULT 1,
  bestand     numeric(10,2) NOT NULL DEFAULT 0 CHECK (bestand >= 0),
  verbrauch_woche numeric(10,3) NOT NULL DEFAULT 0 CHECK (verbrauch_woche >= 0),
  vj_je_1000  numeric(10,3),                   -- Verbrauch je 1.000 Gäste im Vorjahr
  lieferzeit  int NOT NULL DEFAULT 7 CHECK (lieferzeit >= 0),
  preis       numeric(10,2),
  preis_lieferant text, preis_artikel text,    -- Preis aus Lieferantenpreisen
  hinweis     text,
  bestellt_am date
);
CREATE TABLE IF NOT EXISTS chemie_bestellung (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  artikel     text NOT NULL REFERENCES chemie_artikel ON UPDATE CASCADE ON DELETE CASCADE,
  menge       numeric(10,2) NOT NULL CHECK (menge > 0),
  bestellt_am timestamptz NOT NULL DEFAULT now(),
  bestellt_von text REFERENCES benutzer ON DELETE SET NULL
);

-- Neue Haken (Aufgaben) mit Startwerten; vorhandene Haken bleiben unverändert
INSERT INTO recht (schluessel, gruppe, bezeichnung, sortierung) VALUES
  ('kontostandPflegen', 'Aufgaben', 'Kontostand und Zahlungsplan pflegen', 22),
  ('terminePflegen',    'Aufgaben', 'Termine und Fristen pflegen', 23),
  ('projektePflegen',   'Aufgaben', 'Projekte pflegen', 24),
  ('preisePflegen',     'Aufgaben', 'Lieferantenpreise pflegen', 25),
  ('chemiePflegen',     'Aufgaben', 'Chemie-Bestand pflegen', 26)
ON CONFLICT (schluessel) DO NOTHING;
INSERT INTO rolle_recht (rolle, recht, erlaubt)
SELECT r.schluessel, x.recht, (r.schluessel, x.recht) IN (
    ('gf', 'kontostandPflegen'), ('buha', 'kontostandPflegen'),
    ('gf', 'terminePflegen'), ('buha', 'terminePflegen'),
    ('gf', 'projektePflegen'), ('bad', 'projektePflegen'), ('tech', 'projektePflegen'),
    ('buha', 'preisePflegen'), ('bad', 'preisePflegen'),
    ('buha', 'chemiePflegen'), ('bad', 'chemiePflegen'))
FROM rolle r CROSS JOIN (VALUES ('kontostandPflegen'), ('terminePflegen'), ('projektePflegen'), ('preisePflegen'), ('chemiePflegen')) x(recht)
ON CONFLICT (rolle, recht) DO NOTHING;

COMMIT;

-- Codex-Prüfung v25, Nr. 3: Vier-Augen-Prinzip in der Datenbank auch für Ablehnungen
BEGIN;
CREATE OR REPLACE FUNCTION freigabe_nicht_durch_kontierer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.entscheidung IN ('freigegeben', 'abgelehnt') AND (
       EXISTS (SELECT 1 FROM kontierung_zeile k WHERE k.rechnung_id = NEW.rechnung_id AND k.kontiert_von = NEW.benutzer_id)
    OR EXISTS (SELECT 1 FROM kontierung_historie h WHERE h.rechnung_id = NEW.rechnung_id AND h.benutzer_id = NEW.benutzer_id)) THEN
    RAISE EXCEPTION 'Wer eine Rechnung kontiert hat, darf sie nicht selbst freigeben oder ablehnen (Vier-Augen-Prinzip).';
  END IF;
  RETURN NEW;
END $$;
COMMIT;
