-- Seed: DGE-Referenzwerte (FA-601, FA-852)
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
