-- Schwimmbad-Dashboard · Update 010 (Server 0.8): Verbrauch je Monat (Gas, Strom, Wasser) für „Was kostet ein Badegast?“
-- Wiederholbar.
CREATE TABLE IF NOT EXISTS verbrauch (
  periode     text NOT NULL CHECK (periode ~ '^\d{4}-\d{2}$'),
  medium      text NOT NULL CHECK (medium IN ('gas', 'strom', 'wasser')),
  menge       numeric(14,3) NOT NULL CHECK (menge >= 0),
  einheit     text NOT NULL,
  kosten      numeric(14,2),
  quelle_lauf bigint REFERENCES import_lauf(id),
  PRIMARY KEY (periode, medium)
);
