-- Schwimmbad-Dashboard · Datenbank-Schema (PostgreSQL 16)
-- Teil 1: Anmeldung, Benutzer, Rollen, Rechte, Sitzungen, Protokoll
-- Teil 2: vorbereitete Fachtabellen (Rechnungen, Kontierung, Freigaben, Projekte)

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS citext;     -- Benutzernamen ohne Groß-/Kleinschreibung

-- ---------------------------------------------------------------- Rollen und Rechte
CREATE TABLE rolle (
  schluessel         text PRIMARY KEY CHECK (schluessel ~ '^[a-z]{2,20}$'),
  name               text NOT NULL,
  info               text NOT NULL DEFAULT '',
  start_reiter       text NOT NULL DEFAULT 'uebersicht',
  alle_kostenstellen boolean NOT NULL DEFAULT true,   -- false = nur die in rolle_kostenstelle genannten
  sortierung         int NOT NULL DEFAULT 0
);

CREATE TABLE recht (
  schluessel  text PRIMARY KEY,          -- z. B. tab_budget, freigabeKlein, kontieren, rechte
  gruppe      text NOT NULL,             -- 'Reiter sehen' | 'Aufgaben'
  bezeichnung text NOT NULL,
  sortierung  int NOT NULL DEFAULT 0
);

CREATE TABLE rolle_recht (
  rolle   text NOT NULL REFERENCES rolle ON UPDATE CASCADE ON DELETE CASCADE,
  recht   text NOT NULL REFERENCES recht ON UPDATE CASCADE ON DELETE CASCADE,
  erlaubt boolean NOT NULL,
  PRIMARY KEY (rolle, recht)
);

CREATE TABLE kostenstelle (
  name       text PRIMARY KEY,
  sap_nr     text,                       -- Kostenstellennummer in SAP (später)
  sortierung int NOT NULL DEFAULT 0,
  aktiv      boolean NOT NULL DEFAULT true
);

CREATE TABLE rolle_kostenstelle (         -- nur relevant, wenn rolle.alle_kostenstellen = false
  rolle        text NOT NULL REFERENCES rolle ON UPDATE CASCADE ON DELETE CASCADE,
  kostenstelle text NOT NULL REFERENCES kostenstelle ON UPDATE CASCADE ON DELETE CASCADE,
  PRIMARY KEY (rolle, kostenstelle)
);

-- ---------------------------------------------------------------- Benutzer
CREATE TABLE benutzer (
  id             text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  login          citext NOT NULL UNIQUE CHECK (login ~ '^[a-z0-9._-]{3,30}$'),
  name           text NOT NULL CHECK (length(trim(name)) > 0),
  rolle          text NOT NULL REFERENCES rolle ON UPDATE CASCADE,
  aktiv          boolean NOT NULL DEFAULT true,
  passwort_hash  text NOT NULL,          -- Format: scrypt$N$r$p$salt$hash (nie Klartext)
  muss_aendern   boolean NOT NULL DEFAULT false,
  fehlversuche   int NOT NULL DEFAULT 0,
  gesperrt_bis   timestamptz,
  letzte_anmeldung timestamptz,
  erstellt       timestamptz NOT NULL DEFAULT now(),
  geaendert      timestamptz NOT NULL DEFAULT now()
);

-- Abweichungen je Person von ihrer Rolle (Rolle = Vorlage)
CREATE TABLE benutzer_recht_abw (
  benutzer_id text NOT NULL REFERENCES benutzer ON DELETE CASCADE,
  recht       text NOT NULL REFERENCES recht ON UPDATE CASCADE ON DELETE CASCADE,
  erlaubt     boolean NOT NULL,
  PRIMARY KEY (benutzer_id, recht)
);
CREATE TABLE benutzer_kst_abw (
  benutzer_id  text NOT NULL REFERENCES benutzer ON DELETE CASCADE,
  kostenstelle text NOT NULL REFERENCES kostenstelle ON UPDATE CASCADE ON DELETE CASCADE,
  erlaubt      boolean NOT NULL,
  PRIMARY KEY (benutzer_id, kostenstelle)
);

-- ---------------------------------------------------------------- Sitzungen (nur Hash des Tokens)
CREATE TABLE sitzung (
  token_hash   bytea PRIMARY KEY,
  benutzer_id  text NOT NULL REFERENCES benutzer ON DELETE CASCADE,
  erstellt     timestamptz NOT NULL DEFAULT now(),
  letzte_aktivitaet timestamptz NOT NULL DEFAULT now(),
  ablauf       timestamptz NOT NULL,
  ip           inet,
  geraet       text
);
CREATE INDEX sitzung_benutzer ON sitzung (benutzer_id);

-- ---------------------------------------------------------------- Protokoll (nur anhängen, nie ändern)
CREATE TABLE protokoll (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  zeit        timestamptz NOT NULL DEFAULT now(),
  benutzer_id text,                     -- bewusst ohne Fremdschlüssel: Einträge bleiben, auch wenn ein Benutzer gelöscht wird
  login       text,
  art         text NOT NULL,            -- Anmeldung, Rechte, Freigabe, Kontierung, …
  text        text NOT NULL,
  ip          inet
);
CREATE INDEX protokoll_zeit ON protokoll (zeit DESC);

CREATE FUNCTION protokoll_schreibschutz() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Das Protokoll darf nicht geändert oder gelöscht werden.';
END $$;
CREATE TRIGGER protokoll_kein_update BEFORE UPDATE OR DELETE ON protokoll FOR EACH ROW EXECUTE FUNCTION protokoll_schreibschutz();
CREATE TRIGGER protokoll_kein_truncate BEFORE TRUNCATE ON protokoll FOR EACH STATEMENT EXECUTE FUNCTION protokoll_schreibschutz();

-- ---------------------------------------------------------------- Wirksame Rechte (Rolle + Abweichung)
-- Gleiche Regel wie im Dashboard: Abweichung der Person vor Rolle, sonst Haken der Rolle. Es gilt genau, was angehakt ist.
CREATE VIEW wirksame_rechte AS
SELECT b.id AS benutzer_id, b.login, r.schluessel AS recht,
       COALESCE(a.erlaubt, rr.erlaubt, false) AS erlaubt
FROM benutzer b
CROSS JOIN recht r
LEFT JOIN rolle_recht rr ON rr.rolle = b.rolle AND rr.recht = r.schluessel
LEFT JOIN benutzer_recht_abw a ON a.benutzer_id = b.id AND a.recht = r.schluessel;

CREATE VIEW wirksame_kostenstellen AS
SELECT b.id AS benutzer_id, b.login, k.name AS kostenstelle,
       COALESCE(a.erlaubt, ro.alle_kostenstellen OR rk.kostenstelle IS NOT NULL) AS erlaubt
FROM benutzer b
JOIN rolle ro ON ro.schluessel = b.rolle
CROSS JOIN kostenstelle k
LEFT JOIN rolle_kostenstelle rk ON rk.rolle = b.rolle AND rk.kostenstelle = k.name
LEFT JOIN benutzer_kst_abw a ON a.benutzer_id = b.id AND a.kostenstelle = k.name
WHERE k.aktiv;

-- ================================================================ Fachtabellen (vorbereitet)
CREATE TABLE lieferant (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        text NOT NULL UNIQUE,
  sap_kreditor text,
  projekt_id  bigint                     -- Standard-Projektzuordnung (FK unten)
);

CREATE TABLE sachkonto (
  nr          text PRIMARY KEY,          -- eigener Kontenplan der Buchhaltung
  name        text NOT NULL,
  kostenstelle text REFERENCES kostenstelle ON UPDATE CASCADE,
  steuer      text NOT NULL DEFAULT 'V19' CHECK (steuer IN ('V19', 'V7', 'V0'))
);

CREATE TABLE projekt (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kurz        text NOT NULL UNIQUE,
  name        text NOT NULL,
  art         text NOT NULL DEFAULT 'Sanierung / Investition',
  beginn      date,
  ende        date,
  budget      numeric(12,2) NOT NULL DEFAULT 0,
  kostenstelle text REFERENCES kostenstelle ON UPDATE CASCADE,
  status      text NOT NULL DEFAULT 'geplant',
  geschlossen boolean NOT NULL DEFAULT false,   -- Bad in dieser Zeit geschlossen (Schließzeit)
  verantwortlich text
);
ALTER TABLE lieferant ADD FOREIGN KEY (projekt_id) REFERENCES projekt ON DELETE SET NULL;

CREATE TABLE auftrag (
  nr          text PRIMARY KEY,          -- interne Auftragsnummer, z. B. 400120
  name        text NOT NULL,
  projekt_id  bigint REFERENCES projekt ON DELETE SET NULL
);

CREATE TABLE rechnung (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nr_intern   text NOT NULL UNIQUE,      -- z. B. R-24820
  rechnungsnr text,                      -- Nummer des Lieferanten
  lieferant_id bigint NOT NULL REFERENCES lieferant,
  datum       date,
  faellig     date NOT NULL,
  betrag_brutto numeric(12,2) NOT NULL CHECK (betrag_brutto >= 0),
  skonto_prozent numeric(5,2) NOT NULL DEFAULT 0,
  skonto_bis  date,
  status      text NOT NULL DEFAULT 'zu kontieren'
              CHECK (status IN ('zu kontieren', 'in Freigabe', 'freigegeben', 'an Stadtwerke übergeben', 'bezahlt', 'abgelehnt')),
  quelle      text,                      -- pdf, foto, e-rechnung, handy
  datei_ref   text,                      -- Verweis ins Archiv/DMS (GoBD)
  erfasst_von text REFERENCES benutzer ON DELETE SET NULL,
  erfasst_am  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rechnung_status ON rechnung (status, faellig);

CREATE TABLE rechnung_position (
  rechnung_id bigint NOT NULL REFERENCES rechnung ON DELETE CASCADE,
  pos         int NOT NULL,
  text        text NOT NULL,
  netto       numeric(12,2) NOT NULL,
  kostenstelle text REFERENCES kostenstelle ON UPDATE CASCADE,
  auftrag_nr  text REFERENCES auftrag ON UPDATE CASCADE,
  PRIMARY KEY (rechnung_id, pos)
);

CREATE TABLE kontierung_zeile (            -- nur die Buchhaltung
  rechnung_id bigint NOT NULL REFERENCES rechnung ON DELETE CASCADE,
  zeile       int NOT NULL,
  sachkonto   text NOT NULL REFERENCES sachkonto ON UPDATE CASCADE,
  kostenstelle text NOT NULL REFERENCES kostenstelle ON UPDATE CASCADE,
  auftrag_nr  text REFERENCES auftrag ON UPDATE CASCADE,
  buchungstext text,
  steuer      text NOT NULL DEFAULT 'V19' CHECK (steuer IN ('V19', 'V7', 'V0')),
  netto       numeric(12,2) NOT NULL,
  kontiert_von text REFERENCES benutzer ON DELETE SET NULL,
  kontiert_am timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rechnung_id, zeile)
);

CREATE TABLE freigabe (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rechnung_id bigint NOT NULL REFERENCES rechnung ON DELETE CASCADE,
  benutzer_id text NOT NULL REFERENCES benutzer,
  betrag      numeric(12,2) NOT NULL,
  entscheidung text NOT NULL CHECK (entscheidung IN ('freigegeben', 'abgelehnt')),
  begruendung text,
  zeit        timestamptz NOT NULL DEFAULT now()
);

COMMIT;
