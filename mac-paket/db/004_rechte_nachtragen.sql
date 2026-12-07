-- Schwimmbad-Dashboard · Update einer bestehenden Installation: fehlende Rechte nachtragen
-- Ergänzt nur, was fehlt (neue Rechte und deren Startwerte je Rolle). Vorhandene Haken bleiben UNVERÄNDERT.
-- Kann gefahrlos mehrfach ausgeführt werden. Bei einer Neuinstallation ändert es nichts.

BEGIN;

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
  ('bericht',        'Aufgaben', 'Monatsbericht (nur Bereiche mit Haken)', 19),
  ('einstellungen',  'Aufgaben', 'Einstellungen', 20),
  ('rechte',         'Aufgaben', 'Benutzer und Rechte verwalten', 21)
ON CONFLICT (schluessel) DO NOTHING;

-- Fehlende Kombinationen Rolle/Recht: Startwert „aus“ (Entscheidung 27.11.2026: alle Haken aus,
-- nur die Geschäftsführung hat „Benutzer & Rechte“). Bereits gesetzte Haken bleiben unverändert.
INSERT INTO rolle_recht (rolle, recht, erlaubt)
SELECT r.schluessel, x.schluessel, (r.schluessel = 'gf' AND x.schluessel = 'rechte')
FROM rolle r CROSS JOIN recht x
ON CONFLICT (rolle, recht) DO NOTHING;

COMMIT;
