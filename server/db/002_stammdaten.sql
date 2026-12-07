-- Schwimmbad-Dashboard · Stammdaten: Rollen, Rechte, Kostenstellen
-- Entspricht genau den Standardrechten des Dashboards (RECHTE_STD). Änderungen später über das Fenster „Benutzer & Rechte“.

BEGIN;

INSERT INTO rolle (schluessel, name, info, start_reiter, alle_kostenstellen, sortierung) VALUES
  ('gf',   'Geschäftsführung', 'sieht alles · gibt Rechnungen über 5.000 € frei · Monatsbericht', 'uebersicht', true, 1),
  ('bad',  'Badleitung',       'erfasst Rechnungen · gibt bis 5.000 € frei · Kassenabgleich',    'uebersicht', true, 2),
  ('tech', 'Technikchef',      'erfasst Rechnungen · bestellt · sieht die Technik-Budgets',       'kosten',     false, 3),
  ('buha', 'Buchhaltung',      'kontiert · Zahlvorschlag und Zahlung · Mahnungen · Einstellungen', 'rechnungen', true, 4);

INSERT INTO recht (schluessel, gruppe, bezeichnung, sortierung) VALUES
  ('tab_uebersicht', 'Reiter sehen', 'Übersicht', 1),
  ('tab_rechnungen', 'Reiter sehen', 'Rechnungen & Kasse', 2),
  ('tab_budget',     'Reiter sehen', 'Budget & Projekte', 3),
  ('tab_kosten',     'Reiter sehen', 'Kosten & Einkauf', 4),
  ('tab_stadt',      'Reiter sehen', 'Besucher & Einnahmen', 5),
  ('f_suche',           'Filterleiste', 'Suchfeld', 5),
  ('f_kst',             'Filterleiste', 'Auswahl Kostenstelle', 5),
  ('f_vorschau',        'Filterleiste', 'Vorschau und Mindestreserve', 5),
  ('f_vorjahr',         'Filterleiste', 'Mit Vorjahr vergleichen', 5),
  ('k_faellig',         'Kacheln und Hinweise', 'Fälligkeit', 5),
  ('k_skonto',          'Kacheln und Hinweise', 'Skonto', 5),
  ('k_freigabe',        'Kacheln und Hinweise', 'In Freigabe', 5),
  ('k_kontstatus',      'Kacheln und Hinweise', 'Hinweis Kontierung', 5),
  ('k_budget',          'Kacheln und Hinweise', 'Hinweis Über Budget', 5),
  ('sec_rechnungen',    'Bereiche sehen', 'Offene Rechnungen', 6),
  ('sec_fristen',       'Bereiche sehen', 'Termine und Fristen', 6),
  ('sec_kst',           'Bereiche sehen', 'Kostenstellen: Budget gegen Ist', 6),
  ('sec_einnahmen',     'Bereiche sehen', 'Einnahmen nach Bereich', 6),
  ('sec_konto',         'Bereiche sehen', 'Kontostand und Liquidität', 6),
  ('sec_kasse',         'Bereiche sehen', 'Kasse, Kassenabgleich und Vorauszahlungen der Gäste', 6),
  ('sec_besucher',      'Bereiche sehen', 'Besucherzahlen', 6),
  ('sec_ford',          'Bereiche sehen', 'Offene Forderungen', 6),
  ('sec_wirt',          'Bereiche sehen', 'Wirtschaftlichkeit und Kosten je Badegast', 6),
  ('sec_finanzfristen', 'Bereiche sehen', 'Finanz- und Personalfristen', 6),
  ('sec_log',           'Bereiche sehen', 'Protokoll: Heute erledigt und Heute bezahlt', 6),
  ('sec_zuschuss',      'Bereiche sehen', 'Zuschuss der Stadtwerke', 6),
  ('sec_projekte',      'Bereiche sehen', 'Projekte', 6),
  ('sec_preise',        'Bereiche sehen', 'Lieferantenpreise', 6),
  ('sec_chemie',        'Bereiche sehen', 'Chemie und Reinigungsmittel', 6),
  ('erfassen',       'Aufgaben', 'Rechnungen erfassen, scannen und per Handy senden', 10),
  ('recherche',      'Aufgaben', 'Recherche', 10),
  ('freigabeKlein',  'Aufgaben', 'Freigeben bis 5.000 €', 11),
  ('freigabeGross',  'Aufgaben', 'Freigeben über 5.000 €', 12),
  ('kontieren',      'Aufgaben', 'Kontieren (Sachkonten, Aufträge) – vereinbart: nur Buchhaltung', 13),
  ('bezahlen',       'Aufgaben', 'Zahlvorschlag und Zahlung', 14),
  ('bestellen',      'Aufgaben', 'Bestellen', 15),
  ('mahnen',         'Aufgaben', 'Mahnungen', 16),
  ('kasse',          'Aufgaben', 'Kassenabgleich', 17),
  ('zuschuss',       'Aufgaben', 'Zuschuss abrufen', 18),
  ('bericht',        'Aufgaben', 'Berichte und Listen (Tag, Woche, Monat) – nur Bereiche mit Haken', 19),
  ('einstellungen',  'Aufgaben', 'Einstellungen', 20),
  ('rechte',         'Aufgaben', 'Benutzer und Rechte verwalten', 21);

INSERT INTO kostenstelle (name, sortierung) VALUES
  ('Personal', 1), ('Energie', 2), ('Wartung/Instandhaltung', 3), ('Wasser/Abwasser', 4),
  ('Reinigung', 5), ('Kiosk-Wareneinsatz', 6), ('Chemikalien', 7), ('Verwaltung', 8);

-- Rechte je Rolle: zuerst alles verboten, dann erlauben
INSERT INTO rolle_recht (rolle, recht, erlaubt) SELECT r.schluessel, x.schluessel, false FROM rolle r CROSS JOIN recht x;
UPDATE rolle_recht SET erlaubt = true WHERE recht LIKE 'tab\_%' AND NOT (rolle = 'tech' AND recht IN ('tab_stadt', 'tab_rechnungen', 'tab_kosten'));
-- Bereiche: alle Rollen sehen alles, die Technik nur Projekte und Kostenstellen (ihre Reiter Rechnungen/Kosten sind aus)
UPDATE rolle_recht SET erlaubt = true WHERE recht LIKE 'sec\_%' AND (rolle <> 'tech' OR recht IN ('sec_projekte', 'sec_kst'));
-- Filterleiste, Kacheln und Hinweise: Startwert für alle = sichtbar (wie bisher)
UPDATE rolle_recht SET erlaubt = true WHERE recht LIKE 'f\_%' OR recht LIKE 'k\_%';
UPDATE rolle_recht SET erlaubt = true WHERE recht = 'recherche';
UPDATE rolle_recht SET erlaubt = true WHERE (rolle, recht) IN (
  ('gf', 'freigabeKlein'), ('gf', 'freigabeGross'), ('gf', 'zuschuss'), ('gf', 'bericht'), ('gf', 'rechte'),
  ('bad', 'erfassen'), ('bad', 'freigabeKlein'), ('bad', 'kasse'), ('bad', 'bericht'),
  ('tech', 'erfassen'),
  ('buha', 'erfassen'), ('buha', 'kontieren'), ('buha', 'bezahlen'), ('buha', 'bestellen'), ('buha', 'mahnen'),
  ('buha', 'kasse'), ('buha', 'zuschuss'), ('buha', 'bericht'), ('buha', 'einstellungen'));

-- Technik sieht nur die Technik-Kostenstellen
INSERT INTO rolle_kostenstelle (rolle, kostenstelle) VALUES
  ('tech', 'Wartung/Instandhaltung'), ('tech', 'Energie'), ('tech', 'Wasser/Abwasser'), ('tech', 'Chemikalien'), ('tech', 'Reinigung');

COMMIT;
