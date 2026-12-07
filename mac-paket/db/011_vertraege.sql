-- Schwimmbad-Dashboard · Update 011 (Server 0.9): Verträge, Vertragsschreiben (Kündigung, Verlängerung, Angebotsanfrage), Freigabe im Vier-Augen-Prinzip
-- Wiederholbar. Neue Rechte starten auf „aus“; die Geschäftsführung vergibt sie unter „Benutzer & Rechte“.
BEGIN;

CREATE TABLE IF NOT EXISTS vertrag (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  art                 text NOT NULL CHECK (art IN ('Lieferung/Wartung', 'Vermietung', 'Versicherung/Sonstiges')),
  partner             text NOT NULL CHECK (length(trim(partner)) > 0),
  gegenstand          text NOT NULL DEFAULT '',
  nummer              text NOT NULL DEFAULT '',
  beginn              date,
  ende                date,                        -- nur wenn im Vertrag genannt (sonst aus Beginn + Laufzeit berechnet)
  laufzeit_monate     int  NOT NULL DEFAULT 0 CHECK (laufzeit_monate BETWEEN 0 AND 1200),
  kuendigung_zahl     int  NOT NULL DEFAULT 0 CHECK (kuendigung_zahl BETWEEN 0 AND 1000),
  kuendigung_einheit  text NOT NULL DEFAULT 'Monate' CHECK (kuendigung_einheit IN ('Monate', 'Wochen', 'Tage')),
  auto_verlaengerung  boolean NOT NULL DEFAULT false,
  verlaengerung_monate int NOT NULL DEFAULT 0 CHECK (verlaengerung_monate BETWEEN 0 AND 1200),
  betrag_jahr         numeric(14,2) NOT NULL DEFAULT 0 CHECK (betrag_jahr >= 0),
  kostenstelle        text REFERENCES kostenstelle(name) ON UPDATE CASCADE,
  unsicher            jsonb NOT NULL DEFAULT '[]',  -- Felder, die noch kein Mensch bestätigt hat (gelb)
  status              text NOT NULL DEFAULT 'aktiv' CHECK (status IN ('aktiv', 'gekündigt')),
  dokument_name       text NOT NULL DEFAULT '',
  vorgaenger_id       bigint REFERENCES vertrag(id),
  nachfolger_id       bigint REFERENCES vertrag(id),
  angelegt_von        text,
  angelegt_am         timestamptz NOT NULL DEFAULT now(),
  geaendert_am        timestamptz NOT NULL DEFAULT now(),
  CHECK (ende IS NULL OR beginn IS NULL OR ende >= beginn)
);

CREATE TABLE IF NOT EXISTS vertrag_schreiben (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vertrag_id      bigint NOT NULL REFERENCES vertrag(id) ON DELETE CASCADE,
  art             text NOT NULL CHECK (art IN ('kuendigung', 'verlaengerung', 'anfrage')),
  text            text NOT NULL,
  status          text NOT NULL DEFAULT 'Entwurf' CHECK (status IN ('Entwurf', 'in Freigabe', 'freigegeben', 'abgelehnt', 'versendet')),
  erstellt_von    text NOT NULL,
  erstellt_name   text NOT NULL DEFAULT '',
  erstellt_am     timestamptz NOT NULL DEFAULT now(),
  bearbeiter      text[] NOT NULL DEFAULT '{}',   -- alle, die den Text geschrieben oder geändert haben (Vier-Augen-Prinzip)
  freigegeben_von text,
  freigegeben_name text,
  freigegeben_am  timestamptz,
  grund           text,
  versendet_am    timestamptz
);
-- Protokoll: Vertragseinträge mit Vertragsbezug, damit nur Berechtigte (Kostenstelle) sie sehen
ALTER TABLE protokoll ADD COLUMN IF NOT EXISTS vertrag_id bigint;
CREATE INDEX IF NOT EXISTS vertrag_schreiben_vertrag ON vertrag_schreiben (vertrag_id);

INSERT INTO recht (schluessel, gruppe, bezeichnung, sortierung) VALUES
  ('tab_vertraege',    'Reiter sehen', 'Verträge', 6),
  ('k_vertrag',        'Kacheln und Hinweise', 'Hinweis Vertragsfristen', 5),
  ('vertraegePflegen', 'Aufgaben', 'Verträge erfassen, hochladen und pflegen', 22),
  ('vertragEntwurf',   'Aufgaben', 'Vertragsschreiben entwerfen (Kündigung, Verlängerung, Anfrage)', 23),
  ('vertragFreigeben', 'Aufgaben', 'Vertragsschreiben freigeben', 24)
ON CONFLICT (schluessel) DO NOTHING;

-- Startwert „aus“ für alle Rollen; vorhandene Haken bleiben unverändert
INSERT INTO rolle_recht (rolle, recht, erlaubt)
SELECT r.schluessel, x.schluessel, false FROM rolle r CROSS JOIN recht x
WHERE x.schluessel IN ('tab_vertraege', 'k_vertrag', 'vertraegePflegen', 'vertragEntwurf', 'vertragFreigeben')
ON CONFLICT (rolle, recht) DO NOTHING;

COMMIT;
