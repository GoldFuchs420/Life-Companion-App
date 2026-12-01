/**
 * GENERIERTE DATEI - nicht manuell bearbeiten!
 * Erzeugt von tools/erzeugeBundle.mjs (npm run bundle:erzeugen): die SQL-
 * Schritte sind als Strings eingebettet, damit die RN-Laufzeit ohne node:fs
 * migrieren/seeden kann (Bootstrap E2, FA-850..853). source-of-truth bleibt
 * migrations/ bzw. seed/; der Bundle-Test prueft die Paritaet.
 */
import type { MigrationStep } from './migrate';

export const MIGRATIONEN_APP_BUNDLE: MigrationStep[] = [
  { name: '0001_init.sql', sql: `CREATE TABLE db_meta (
  schluessel TEXT PRIMARY KEY,
  wert       TEXT NOT NULL
);

CREATE TABLE profile_registry (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  db_datei     TEXT NOT NULL UNIQUE,
  erstellt_am  TEXT NOT NULL
);

CREATE TABLE app_settings (
  schluessel TEXT PRIMARY KEY,
  wert       TEXT NOT NULL
);

CREATE TABLE provider_consent (
  provider      TEXT PRIMARY KEY,
  akzeptiert_am TEXT
);
` },
];

export const MIGRATIONEN_PROFILE_BUNDLE: MigrationStep[] = [
  { name: '0001_init.sql', sql: `CREATE TABLE db_meta (
  schluessel TEXT PRIMARY KEY,
  wert       TEXT NOT NULL
);

CREATE TABLE profile (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  geburtsdatum      TEXT NOT NULL,
  geschlecht        TEXT NOT NULL CHECK (geschlecht IN ('maennlich','weiblich','divers')),
  gewicht_kg        REAL NOT NULL,
  groesse_cm        REAL,
  aktivitaetslevel  TEXT NOT NULL DEFAULT 'moderat',
  waehrung           TEXT NOT NULL DEFAULT 'EUR'
);

CREATE TABLE settings (
  schluessel TEXT PRIMARY KEY,
  wert       TEXT NOT NULL
);

CREATE TABLE category (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  farbe      TEXT NOT NULL,
  icon       TEXT,
  sortierung INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE ingredient (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  basis_einheit   TEXT NOT NULL CHECK (basis_einheit IN ('g','ml')),
  stueckgewicht_g REAL,
  dichte_g_pro_ml REAL,
  barcode         TEXT
);
CREATE UNIQUE INDEX idx_ingredient_barcode ON ingredient(barcode) WHERE barcode IS NOT NULL;

CREATE TABLE nutrient (
  id                  INTEGER PRIMARY KEY,
  name                TEXT NOT NULL UNIQUE,
  kategorie           TEXT NOT NULL
                      CHECK (kategorie IN ('basis','vitamin','mineral','spurenelement','lipid','aminosaeure','alkohol','sonstiges')),
  einheit             TEXT NOT NULL CHECK (einheit IN ('mg','µg','ml')),
  stufe               TEXT NOT NULL
                      CHECK (stufe IN ('pflicht','empfohlen','optional')),
  normfaktor_nach_µg  REAL NOT NULL
);

CREATE TABLE ingredient_nutrient (
  ingredient_id         TEXT NOT NULL REFERENCES ingredient(id) ON DELETE CASCADE,
  nutrient_id           INTEGER NOT NULL REFERENCES nutrient(id),
  wert_normiert_pro_100 REAL NOT NULL CHECK (wert_normiert_pro_100 >= 0),
  quelle                TEXT,
  abgefragt_am          TEXT,
  PRIMARY KEY (ingredient_id, nutrient_id)
);

CREATE TABLE recipe (
  id                        TEXT PRIMARY KEY,
  titel                     TEXT NOT NULL,
  typ                       TEXT NOT NULL DEFAULT 'hauptgericht'
                            CHECK (typ IN ('hauptgericht','beilage','getraenk','snack','sonstiges')),
  kalorien_soll_pro_portion REAL
);

CREATE TABLE recipe_step (
  id           INTEGER PRIMARY KEY,
  recipe_id    TEXT NOT NULL REFERENCES recipe(id) ON DELETE CASCADE,
  laufnummer   INTEGER NOT NULL,
  titel        TEXT NOT NULL,
  beschreibung TEXT,
  dauer_min    INTEGER NOT NULL DEFAULT 0,
  UNIQUE (recipe_id, laufnummer)
);

CREATE TABLE recipe_ingredient (
  recipe_id     TEXT NOT NULL REFERENCES recipe(id) ON DELETE CASCADE,
  zeilen_nr     INTEGER NOT NULL,
  ingredient_id TEXT NOT NULL REFERENCES ingredient(id),
  menge         REAL NOT NULL CHECK (menge > 0),
  einheit       TEXT NOT NULL CHECK (einheit IN
                ('g','kg','ml','l','TL','EL','prise','tasse_150','tasse_250','tasse_330','stueck')),
  PRIMARY KEY (recipe_id, zeilen_nr)
);

CREATE TABLE unit_conversion (
  einheit             TEXT PRIMARY KEY,
  faktor_ml           REAL NOT NULL,
  default_g_faktor_ml REAL
);

CREATE TABLE ingredient_unit_override (
  ingredient_id TEXT NOT NULL REFERENCES ingredient(id) ON DELETE CASCADE,
  einheit       TEXT NOT NULL REFERENCES unit_conversion(einheit),
  gramm         REAL NOT NULL,
  PRIMARY KEY (ingredient_id, einheit)
);

CREATE TABLE activity_template (
  id              INTEGER PRIMARY KEY,
  titel           TEXT NOT NULL,
  beschreibung    TEXT,
  kategorie_id    INTEGER NOT NULL REFERENCES category(id),
  dauer_min       INTEGER NOT NULL,
  kcal_pro_stunde REAL
);

CREATE TABLE activity (
  id            TEXT PRIMARY KEY,
  titel         TEXT NOT NULL,
  beschreibung  TEXT,
  typ           TEXT NOT NULL DEFAULT 'normal'
                CHECK (typ IN ('normal','essen_rezept','essen_zutat')),
  kategorie_id  INTEGER NOT NULL REFERENCES category(id),
  prioritaet    TEXT NOT NULL DEFAULT 'verfuegbar'
                CHECK (prioritaet IN ('beschaeftigt','abwesend','verfuegbar')),
  start         TEXT NOT NULL,
  ende          TEXT NOT NULL,
  vorlage_id    INTEGER REFERENCES activity_template(id),
  rezept_id     TEXT     REFERENCES recipe(id),
  portionen     REAL NOT NULL DEFAULT 1 CHECK (portionen > 0),
  ingredient_id INTEGER REFERENCES ingredient(id),
  zutat_menge   REAL,
  zutat_einheit TEXT CHECK (zutat_einheit IS NULL OR zutat_einheit IN ('g','ml')),
  systemkalender_event_id TEXT
);
CREATE INDEX idx_activity_start     ON activity(start, ende);
CREATE INDEX idx_activity_kategorie ON activity(kategorie_id);

CREATE TABLE recurrence (
  id            INTEGER PRIMARY KEY,
  aktivitaet_id TEXT NOT NULL REFERENCES activity(id) ON DELETE CASCADE,
  typ           TEXT NOT NULL
                CHECK (typ IN ('intervall','monatstag','jahrstag','wochentage')),
  intervall     INTEGER NOT NULL DEFAULT 1,
  einheit       TEXT CHECK (einheit IN ('stunden','tage','wochen','monate','jahre')),
  wochentage    TEXT,
  tag_im_monat  INTEGER CHECK (tag_im_monat BETWEEN 1 AND 31),
  tag_im_jahr   TEXT,
  startdatum    TEXT NOT NULL,
  enddatum      TEXT
);
CREATE INDEX idx_recurrence_activity ON recurrence(aktivitaet_id);

CREATE TABLE shopping_category (
  id    INTEGER PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE
);

CREATE TABLE store (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE purchase (
  id       TEXT PRIMARY KEY,
  datum    TEXT NOT NULL,
  markt_id INTEGER REFERENCES store(id),
  notiz    TEXT
);
CREATE INDEX idx_purchase_datum ON purchase(datum);

CREATE TABLE purchase_item (
  id                   TEXT PRIMARY KEY,
  purchase_id          TEXT NOT NULL REFERENCES purchase(id) ON DELETE CASCADE,
  ingredient_id        TEXT NOT NULL REFERENCES ingredient(id),
  menge                REAL NOT NULL CHECK (menge > 0),
  einheit              TEXT NOT NULL CHECK (einheit IN ('g','kg','ml','l')),
  zustand              TEXT,
  shopping_category_id INTEGER REFERENCES shopping_category(id),
  preis                REAL CHECK (preis IS NULL OR preis >= 0),
  mhd                  TEXT,
  uebrig_gelassen      REAL
);
CREATE INDEX idx_purchase_item_ingredient ON purchase_item(ingredient_id);
CREATE INDEX idx_purchase_item_mhd        ON purchase_item(mhd) WHERE mhd IS NOT NULL;

CREATE TABLE stock_consumption (
  id               INTEGER PRIMARY KEY,
  purchase_item_id TEXT NOT NULL REFERENCES purchase_item(id),
  aktivitaet_id    TEXT REFERENCES activity(id),
  datum            TEXT NOT NULL,
  menge            REAL NOT NULL CHECK (menge > 0),
  einheit          TEXT NOT NULL CHECK (einheit IN ('g','ml'))
);
CREATE INDEX idx_consumption_posten ON stock_consumption(purchase_item_id);

CREATE TABLE reference_dge (
  nutrient_id   INTEGER NOT NULL REFERENCES nutrient(id),
  altersgruppe  TEXT NOT NULL,
  geschlecht    TEXT NOT NULL CHECK (geschlecht IN ('maennlich','weiblich','divers')),
  empfohlen_tag REAL NOT NULL,
  PRIMARY KEY (nutrient_id, altersgruppe, geschlecht)
);

CREATE VIEW v_ingredient_kcal_100 AS
SELECT i.id AS ingredient_id,
       ROUND( ( COALESCE(MAX(CASE WHEN n.name = 'Eiweiß'        THEN inr.wert_normiert_pro_100 END), 0) * 4
              + COALESCE(MAX(CASE WHEN n.name = 'Kohlenhydrate' THEN inr.wert_normiert_pro_100 END), 0) * 4
              + COALESCE(MAX(CASE WHEN n.name = 'Fett'          THEN inr.wert_normiert_pro_100 END), 0) * 9
              + COALESCE(MAX(CASE WHEN n.name = 'Ballaststoffe' THEN inr.wert_normiert_pro_100 END), 0) * 2
              + COALESCE(MAX(CASE WHEN n.name = 'Alkohol'       THEN inr.wert_normiert_pro_100 END), 0) * 7
              ) / 1000000.0, 1) AS kcal_pro_100
FROM ingredient i
LEFT JOIN ingredient_nutrient inr ON inr.ingredient_id = i.id
LEFT JOIN nutrient n              ON n.id = inr.nutrient_id
GROUP BY i.id;` },
  { name: '0002_calendar_sync.sql', sql: `-- FA-200/201/213: Abbildung der expandierten Instanzen auf Systemkalender-Events
-- des Kalenders "LifeCompanion". Die Serienlogik bleibt in der App-DB; die
-- Zuordnung erfolgt pro Instanz (Schluessel: Aktivitaet + Ordinal innerhalb der
-- sortierten Instanzen, damit Anker-Aenderungen als Update und nicht als Neu-Anlage
-- laufen). Konflikte per Last-write-wins ueber zuletzt_geschrieben.
CREATE TABLE calendar_sync (
  -- weiche Referenz auf activity(id): das Loeschen einer Aktivitaet darf die
  -- Mapping-Zeilen nicht per FK-Cascade sofort mit entfernen, sonst verliert
  -- der Abgleich die Zuordnung zu den Geraete-Events; veraltete Zeilen raeumt
  -- der naechste Sync-Lauf ab.
  aktivitaet_id       TEXT    NOT NULL,
  ordinal             INTEGER NOT NULL,
  external_id         TEXT    NOT NULL UNIQUE,
  instanz_start       TEXT    NOT NULL,
  titel               TEXT    NOT NULL,
  ende                TEXT    NOT NULL,
  zuletzt_geschrieben TEXT    NOT NULL,
  PRIMARY KEY (aktivitaet_id, ordinal)
);
CREATE INDEX idx_calendar_sync_external ON calendar_sync(external_id);
CREATE INDEX idx_calendar_sync_instanz  ON calendar_sync(instanz_start);
` },
];

export const SEED_APP_BUNDLE: MigrationStep[] = [
  { name: 'provider_consent.sql', sql: `-- Seed: provider_consent (FA-507, O-8) – jeder Provider nur nach einmaliger
-- Einwilligungs-Zeile kontaktierbar; Vorgabe: akzeptiert_am = NULL.
INSERT OR IGNORE INTO provider_consent (provider, akzeptiert_am) VALUES ('openfoodfacts',    NULL);
INSERT OR IGNORE INTO provider_consent (provider, akzeptiert_am) VALUES ('usda',             NULL);
INSERT OR IGNORE INTO provider_consent (provider, akzeptiert_am) VALUES ('naehrwertrechner', NULL);
INSERT OR IGNORE INTO provider_consent (provider, akzeptiert_am) VALUES ('fddb',             NULL);
INSERT OR IGNORE INTO provider_consent (provider, akzeptiert_am) VALUES ('rewe',             NULL);
` },
];

export const SEED_PROFILE_BUNDLE: MigrationStep[] = [
  { name: '001_categories.sql', sql: `-- Seed: Standard-Kategorien (FA-901, FA-852)
INSERT OR IGNORE INTO category (name, farbe, icon, sortierung) VALUES ('Sport',           '#7C4DFF', 'sports',  10);
INSERT OR IGNORE INTO category (name, farbe, icon, sortierung) VALUES ('Arbeit',          '#0288D1', 'work',    20);
INSERT OR IGNORE INTO category (name, farbe, icon, sortierung) VALUES ('Studium',         '#00897B', 'school',  30);
INSERT OR IGNORE INTO category (name, farbe, icon, sortierung) VALUES ('Kochen/Rezepte',  '#F57C00', 'cooking', 40);
INSERT OR IGNORE INTO category (name, farbe, icon, sortierung) VALUES ('Hygiene',         '#5D4037', 'bath',    50);
INSERT OR IGNORE INTO category (name, farbe, icon, sortierung) VALUES ('Haushalt',        '#455A64', 'home',    60);
INSERT OR IGNORE INTO category (name, farbe, icon, sortierung) VALUES ('Sonstiges',       '#9E9E9E', 'more',    999);
` },
  { name: '002_nutrients.sql', sql: `-- Seed: Nährstoff-Katalog (FA-322/323/340, FA-852)
-- einheit = Anzeigeeinheit; normfaktor_nach_µg = mg->1000, µg->1, ml->1 (FA-322)
-- Pflichtkern (stufe='pflicht')
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Eiweiß',        'basis',   'mg', 'pflicht', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Fett',          'basis',   'mg', 'pflicht', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Kohlenhydrate', 'basis',   'mg', 'pflicht', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Zucker',        'basis',   'mg', 'pflicht', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Ballaststoffe', 'basis',   'mg', 'pflicht', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Wasser',        'basis',   'ml', 'pflicht', 1);

-- Vitamine (stufe='empfohlen')
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Vitamin A',            'vitamin', 'µg', 'empfohlen', 1);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Vitamin D',            'vitamin', 'µg', 'empfohlen', 1);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Vitamin E',            'vitamin', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Vitamin K',            'vitamin', 'µg', 'empfohlen', 1);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Vitamin C',            'vitamin', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Vitamin B1',            'vitamin', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Vitamin B2',            'vitamin', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Vitamin B3',            'vitamin', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Vitamin B6',            'vitamin', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Folsäure',              'vitamin', 'µg', 'empfohlen', 1);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Vitamin B12',           'vitamin', 'µg', 'empfohlen', 1);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Biotin',                'vitamin', 'µg', 'empfohlen', 1);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Pantothensäure',       'vitamin', 'mg', 'empfohlen', 1000);

-- Mineralstoffe (stufe='empfohlen')
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Natrium',             'mineral', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Kalium',              'mineral', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Calcium',             'mineral', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Magnesium',            'mineral', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Phosphor',            'mineral', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Chlorid',             'mineral', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Schwefel',            'mineral', 'mg', 'empfohlen', 1000);

-- Spurenelemente (stufe='empfohlen')
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Eisen',               'spurenelement', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Zink',                'spurenelement', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Jod',                 'spurenelement', 'µg', 'empfohlen', 1);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Selen',               'spurenelement', 'µg', 'empfohlen', 1);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Kupfer',              'spurenelement', 'mg', 'empfohlen', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Fluor',               'spurenelement', 'mg', 'empfohlen', 1000);

-- Lipide (stufe='optional')
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Fettsäuren gesättigt',        'lipid', 'mg', 'optional', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Einfach ungesättigt',         'lipid', 'mg', 'optional', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Mehrfach ungesättigt',        'lipid', 'mg', 'optional', 1000);

-- Aminosäuren-Grundset (stufe='optional')
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Lysin',        'aminosaeure', 'mg', 'optional', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Methionin',    'aminosaeure', 'mg', 'optional', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Leucin',       'aminosaeure', 'mg', 'optional', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Isoleucin',    'aminosaeure', 'mg', 'optional', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Valin',        'aminosaeure', 'mg', 'optional', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Threonin',     'aminosaeure', 'mg', 'optional', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Tryptophan',   'aminosaeure', 'mg', 'optional', 1000);
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Phenylalanin', 'aminosaeure', 'mg', 'optional', 1000);

-- Alkohol (stufe='optional', Atwater-Faktor 7 kcal/g)
INSERT OR IGNORE INTO nutrient (name, kategorie, einheit, stufe, normfaktor_nach_µg) VALUES ('Alkohol', 'alkohol', 'mg', 'optional', 1000);
` },
  { name: '003_unit_conversion.sql', sql: `-- Seed: Einheits-Umrechnung (FA-331, FA-852)
-- default_g_faktor_ml bewusst NULL: kein Raten von Dichten (FA-334)
INSERT OR IGNORE INTO unit_conversion (einheit, faktor_ml, default_g_faktor_ml) VALUES ('TL',        5,   NULL);
INSERT OR IGNORE INTO unit_conversion (einheit, faktor_ml, default_g_faktor_ml) VALUES ('EL',        15,  NULL);
INSERT OR IGNORE INTO unit_conversion (einheit, faktor_ml, default_g_faktor_ml) VALUES ('prise',     0.5, NULL);
INSERT OR IGNORE INTO unit_conversion (einheit, faktor_ml, default_g_faktor_ml) VALUES ('tasse_150', 150, NULL);
INSERT OR IGNORE INTO unit_conversion (einheit, faktor_ml, default_g_faktor_ml) VALUES ('tasse_250', 250, NULL);
INSERT OR IGNORE INTO unit_conversion (einheit, faktor_ml, default_g_faktor_ml) VALUES ('tasse_330', 330, NULL);
` },
  { name: '004_shopping_categories.sql', sql: `-- Seed: Einkaufs-Kategorien (FA-407, FA-852)
INSERT OR IGNORE INTO shopping_category (name) VALUES ('Milchprodukte');
INSERT OR IGNORE INTO shopping_category (name) VALUES ('Obst');
INSERT OR IGNORE INTO shopping_category (name) VALUES ('Gemüse');
INSERT OR IGNORE INTO shopping_category (name) VALUES ('Kartoffeln');
INSERT OR IGNORE INTO shopping_category (name) VALUES ('Getreide/Backwaren');
INSERT OR IGNORE INTO shopping_category (name) VALUES ('Fleisch/Fisch');
INSERT OR IGNORE INTO shopping_category (name) VALUES ('Tiefkühl');
INSERT OR IGNORE INTO shopping_category (name) VALUES ('Snacks');
INSERT OR IGNORE INTO shopping_category (name) VALUES ('Getränke');
INSERT OR IGNORE INTO shopping_category (name) VALUES ('Sonstiges');
` },
  { name: '005_reference_dge.sql', sql: `-- Seed: DGE-Referenzwerte (FA-601, FA-852)
-- Altersgruppe 25-51, Werte in der Anzeigeeinheit des jeweiligen Nährstoffs pro TAG.
-- VERBINDLICH geprüft gegen DGE/ÖGE-Referenzwerte 3. Auflage 2025 (dge.de/wissenschaft/referenzwerte,
-- Stand 2025/2026) inkl. Teil-Revisionen 2016-2025 – verbindliche Prüfung in M3 abgeschlossen (FA-601).
-- Fehlende Altersgruppen/Elemente führen bewusst zu 'Referenz nicht verfuegbar' (TC-DGE-02, FA-800).

-- Pflichtkern
-- Eiweiß: 0,8 g/kg Körpergewicht (DGE, Stand 2008, unverändert) bei Referenz-BG 70 kg (m) / 60 kg (w).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 56000  FROM nutrient WHERE name = 'Eiweiß';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 48000   FROM nutrient WHERE name = 'Eiweiß';
-- Fett: DGE gibt 30 En% an; g-Wert = Näherung bei mittlerer Energiezufuhr (ca. 2160/1800 kcal).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 72000  FROM nutrient WHERE name = 'Fett';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 60000   FROM nutrient WHERE name = 'Fett';
-- Kohlenhydrate: DGE empfiehlt mindestens 50 En%; g-Wert = Näherung bei mittlerer Energiezufuhr.
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 300000 FROM nutrient WHERE name = 'Kohlenhydrate';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 250000  FROM nutrient WHERE name = 'Kohlenhydrate';
-- Zucker: DGE empfiehlt maximal 10 En% (ca. 50 g/Tag, unisex).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 50000  FROM nutrient WHERE name = 'Zucker';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 50000   FROM nutrient WHERE name = 'Zucker';
-- Ballaststoffe: mindestens 30 g/Tag (DGE, unisex).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 30000  FROM nutrient WHERE name = 'Ballaststoffe';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 30000   FROM nutrient WHERE name = 'Ballaststoffe';
-- Wasser: Gesamtwasserzufuhr aus Getränken + fester Nahrung, 25 bis unter 51 Jahre
-- (DGE, Stand 2000, unverändert; unisex, energieabhängig ca. 1 ml/kcal).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 2600   FROM nutrient WHERE name = 'Wasser';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 2600    FROM nutrient WHERE name = 'Wasser';

-- ausgewählte Vitamine (DGE-Referenzwerte 3. Auflage 2025, 25 bis unter 51 Jahre)
-- Vitamin A: Revision 2020, µg RAE (Retinolaktivitätsäquivalent).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 850    FROM nutrient WHERE name = 'Vitamin A';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 700     FROM nutrient WHERE name = 'Vitamin A';
-- Vitamin D: Schätzwert bei fehlender Eigensynthese in der Haut (DGE, Stand 2012, unverändert).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 20     FROM nutrient WHERE name = 'Vitamin D';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 20      FROM nutrient WHERE name = 'Vitamin D';
-- Vitamin E: Revision 3. Auflage 2025, mg RRR-alpha-Tocopherol (Schätzwert, unisex).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 8      FROM nutrient WHERE name = 'Vitamin E';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 8       FROM nutrient WHERE name = 'Vitamin E';
-- Vitamin K: µg (Stand 3. Auflage 2025).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 70     FROM nutrient WHERE name = 'Vitamin K';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 60      FROM nutrient WHERE name = 'Vitamin K';
-- Vitamin C: mg (unverändert).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 110    FROM nutrient WHERE name = 'Vitamin C';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 95      FROM nutrient WHERE name = 'Vitamin C';
-- Folsäure: Revision 2024, µg Folat-Äquivalent (FÄ), unisex.
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 300     FROM nutrient WHERE name = 'Folsäure';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 300    FROM nutrient WHERE name = 'Folsäure';
-- Vitamin B12: µg (Schätzwert, unisex).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 4      FROM nutrient WHERE name = 'Vitamin B12';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 4       FROM nutrient WHERE name = 'Vitamin B12';

-- ausgewählte Mineralstoffe/Spurenelemente
-- Natrium: Schätzwert, unisex (Stand 2016).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 1500   FROM nutrient WHERE name = 'Natrium';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 1500    FROM nutrient WHERE name = 'Natrium';
-- Kalium: Schätzwert, unisex (Stand 2016).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 4000   FROM nutrient WHERE name = 'Kalium';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 4000    FROM nutrient WHERE name = 'Kalium';
-- Calcium: mg (Stand 2000, unverändert).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 1000   FROM nutrient WHERE name = 'Calcium';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 1000    FROM nutrient WHERE name = 'Calcium';
-- Magnesium: mg (Stand 2000, unverändert).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 350    FROM nutrient WHERE name = 'Magnesium';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 300     FROM nutrient WHERE name = 'Magnesium';
-- Phosphor: mg (Stand 2000, unverändert).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 700    FROM nutrient WHERE name = 'Phosphor';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 700     FROM nutrient WHERE name = 'Phosphor';
-- Eisen: mg (Stand 2004, unverändert; w 15 gilt bis zur Menopause).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 10     FROM nutrient WHERE name = 'Eisen';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 15      FROM nutrient WHERE name = 'Eisen';
-- Zink: mg bei niedriger Phytatzufuhr (330 mg/Tag, Stand 2019); bei moderater Phytatzufuhr m 14, w 10.
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 11     FROM nutrient WHERE name = 'Zink';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 8       FROM nutrient WHERE name = 'Zink';
-- Jod: µg, Revision 2025 (unisex ab 13 Jahren; bisher 200 µg/Tag für Erwachsene unter 51 Jahren).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 150    FROM nutrient WHERE name = 'Jod';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 150     FROM nutrient WHERE name = 'Jod';
-- Selen: µg (Stand 2000, unverändert).
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'maennlich', 70     FROM nutrient WHERE name = 'Selen';
INSERT OR IGNORE INTO reference_dge (nutrient_id, altersgruppe, geschlecht, empfohlen_tag)
  SELECT id, '25-51', 'weiblich', 60      FROM nutrient WHERE name = 'Selen';
` },
];
