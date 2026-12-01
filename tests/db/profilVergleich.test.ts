import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import type { DbDriver } from '../../src/core/db/driver';
import { ProfilVergleich, profilSeite, kcalZufuhrGesamt } from '../../src/core/stats/ProfilVergleich';

let tmp: string;
let anna: NodeDriver;
let ben: NodeDriver;

const VON = '2026-01-05';
const BIS = '2026-01-11';

function vollkatalog(db: DbDriver, ingredientId: string, wertPro100: number): void {
  for (const n of db.all<{ id: number }>('SELECT id FROM nutrient')) {
    db.run(
      'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) VALUES (?, ?, ?, ?)',
      [ingredientId, n.id, wertPro100, 'test-fixture'],
    );
  }
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-pvgl-'));
  anna = new NodeDriver(path.join(tmp, 'anna.db'));
  ben = new NodeDriver(path.join(tmp, 'ben.db'));
  for (const db of [anna, ben]) {
    applyMigrations(db, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
    applySeeds(db, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  }

  anna.run(
    "INSERT INTO profile (id, name, geburtsdatum, geschlecht, gewicht_kg) VALUES ('p-a', 'Anna', '1990-01-01', 'weiblich', 65)",
  );
  ben.run(
    "INSERT INTO profile (id, name, geburtsdatum, geschlecht, gewicht_kg) VALUES ('p-b', 'Ben', '1995-06-15', 'maennlich', 80)",
  );

  const kochenA = anna.all<{ id: number }>("SELECT id FROM category WHERE name = 'Kochen/Rezepte'")[0]!.id;
  const sportA = anna.all<{ id: number }>("SELECT id FROM category WHERE name = 'Sport'")[0]!.id;
  const kochenB = ben.all<{ id: number }>("SELECT id FROM category WHERE name = 'Kochen/Rezepte'")[0]!.id;
  const sportB = ben.all<{ id: number }>("SELECT id FROM category WHERE name = 'Sport'")[0]!.id;

  // --- Profil Anna: vollstaendig erfasstes Essen + Sport-Vorlage ---
  anna.run(
    "INSERT INTO ingredient (id, name, basis_einheit) VALUES ('ing-a', 'Haferflocken', 'g')",
  );
  vollkatalog(anna, 'ing-a', 1_000_000);
  anna.run("INSERT INTO recipe (id, titel, typ) VALUES ('rec-a', 'Haferbrei', 'hauptgericht')");
  anna.run(
    "INSERT INTO recipe_ingredient (recipe_id, zeilen_nr, ingredient_id, menge, einheit) VALUES ('rec-a', 1, 'ing-a', 60, 'g')",
  );
  anna.run(
    "INSERT INTO activity (id, titel, typ, kategorie_id, start, ende, rezept_id, portionen) " +
    "VALUES ('act-a1', 'Mittagessen', 'essen_rezept', ?, '2026-01-05T12:00:00.000Z', '2026-01-05T12:30:00.000Z', 'rec-a', 1)",
    [kochenA],
  );
  anna.run(
    "INSERT INTO activity_template (titel, kategorie_id, dauer_min, kcal_pro_stunde) VALUES ('Laufen', ?, 60, 600)",
    [sportA],
  );
  const vorlageA = anna.all<{ id: number }>('SELECT id FROM activity_template')[0]!.id;
  anna.run(
    "INSERT INTO activity (id, titel, typ, kategorie_id, vorlage_id, start, ende) " +
    "VALUES ('act-a2', 'Laufen', 'normal', ?, ?, '2026-01-06T18:00:00.000Z', '2026-01-06T19:00:00.000Z')",
    [sportA, vorlageA],
  );

  // --- Profil Ben: andere Vorlage-Daten + unvollstaendig erfasste Zutat (FA-341) ---
  ben.run(
    "INSERT INTO activity_template (titel, kategorie_id, dauer_min, kcal_pro_stunde) VALUES ('Radfahren', ?, 45, 300)",
    [sportB],
  );
  const vorlageB = ben.all<{ id: number }>('SELECT id FROM activity_template')[0]!.id;
  ben.run(
    "INSERT INTO activity (id, titel, typ, kategorie_id, vorlage_id, start, ende) " +
    "VALUES ('act-b1', 'Radfahren', 'normal', ?, ?, '2026-01-06T09:00:00.000Z', '2026-01-06T09:45:00.000Z')",
    [sportB, vorlageB],
  );
  ben.run(
    "INSERT INTO ingredient (id, name, basis_einheit) VALUES ('ing-b', 'Unbekannte Zutat', 'g')",
  );
  ben.run(
    "INSERT INTO activity (id, titel, typ, kategorie_id, start, ende, ingredient_id, zutat_menge, zutat_einheit) " +
    "VALUES ('act-b2', 'Snack', 'essen_zutat', ?, '2026-01-07T15:00:00.000Z', '2026-01-07T15:10:00.000Z', 'ing-b', 50, 'g')",
    [kochenB],
  );
});

afterAll(() => {
  anna.close();
  ben.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('ProfilVergleich (FA-103, TC-EXP-05)', () => {
  it('TC-EXP-05: zwei Profile korrekt nebeneinander (Statistiken, Kategoriezeit, kcal \u00f8)', () => {
    const ergebnis = new ProfilVergleich().vergleiche(anna, ben, VON, BIS);

    expect(ergebnis.von).toBe(VON);
    expect(ergebnis.bis).toBe(BIS);
    expect(ergebnis.links.profilName).toBe('Anna');
    expect(ergebnis.rechts.profilName).toBe('Ben');
    expect(ergebnis.links.tage).toBe(7);
    expect(ergebnis.rechts.tage).toBe(7);

    // Aktivitaetszeit (Ben: 45 min Sport + 10 min Snack)
    expect(ergebnis.links.gesamtMinuten).toBe(90);
    expect(ergebnis.rechts.gesamtMinuten).toBe(55);

    // kcal-Verbrauch: Vorlage 600 kcal/h × 1 h bzw. 300 × 0,75 h
    expect(ergebnis.links.kcalVerbrauch).toBe(600);
    expect(ergebnis.rechts.kcalVerbrauch).toBe(225);

    // Kategoriezeit je Profil getrennt
    const sportLinks = ergebnis.links.kategorien.find((k) => k.name === 'Sport')!;
    const kochenLinks = ergebnis.links.kategorien.find((k) => k.name === 'Kochen/Rezepte')!;
    expect(sportLinks.minuten).toBe(60);
    expect(kochenLinks.minuten).toBe(30);
    const sportRechts = ergebnis.rechts.kategorien.find((k) => k.name === 'Sport')!;
    const kochenRechts = ergebnis.rechts.kategorien.find((k) => k.name === 'Kochen/Rezepte')!;
    expect(sportRechts.minuten).toBe(45);
    expect(kochenRechts.minuten).toBe(10);
  });

  it('TC-EXP-05: kcal \u00f8/Tag aus Atwater; unvollstaendige Tage kenntlich gemacht (FA-341/800)', () => {
    // Anna: 60 g Zutat mit je 1 g der fuenf Atwater-Naehrstoffe pro 100 g
    // -> 0,6 g × (4+4+9+2+7) = 15,6 kcal gesamt / 7 Tage
    expect(kcalZufuhrGesamt([
      { name: 'Eiwei\u00df', wert_total_ug: 600_000 },
      { name: 'Kohlenhydrate', wert_total_ug: 600_000 },
      { name: 'Fett', wert_total_ug: 600_000 },
      { name: 'Ballaststoffe', wert_total_ug: 600_000 },
      { name: 'Alkohol', wert_total_ug: 600_000 },
    ])).toBe(15.6);

    const links = profilSeite(anna, VON, BIS);
    expect(links.kcalZufuhrProTag).toBe(2.2);
    expect(links.unvollstaendigeTage).toBe(0);

    // Ben: Zutat ohne Naehrwertzeilen -> Tag unvollstaendig, kein stiller 0-Durchschnitt
    const rechts = profilSeite(ben, VON, BIS);
    expect(rechts.unvollstaendigeTage).toBe(1);
    expect(rechts.kcalZufuhrProTag).toBe(0);
  });
});
