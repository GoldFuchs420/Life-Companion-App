import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';

// TC-DGE-04: Verbindliche DGE-Referenzwerte nach FA-601-Pruefung (Rev. 46)
// Prueft Vollstaendigkeit der Seed-Referenzen fuer '25-51' (m/w) und die
// gegen DGE/OEGE-Referenzwerte 3. Auflage 2025 verifizierten Werte.

let tmp: string;
let profile: NodeDriver;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-dge-pruefung-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function referenz(naehrstoff: string, geschlecht: string): number | undefined {
  const zeilen = profile.all<{ empfohlen_tag: number }>(
    "SELECT dge.empfohlen_tag FROM reference_dge dge " +
    "JOIN nutrient n ON n.id = dge.nutrient_id " +
    "WHERE n.name = ? AND dge.altersgruppe = '25-51' AND dge.geschlecht = ?",
    [naehrstoff, geschlecht],
  );
  return zeilen[0]?.empfohlen_tag;
}

describe('DGE-Referenzwerte verbindlich geprueft (FA-601, TC-DGE-04)', () => {
  it('44 Referenz-Zeilen fuer 25-51 (22 Naehrstoffe x m/w), alle positiv', () => {
    const zeilen = profile.all<{ name: string; geschlecht: string; empfohlen_tag: number }>(
      "SELECT n.name, dge.geschlecht, dge.empfohlen_tag FROM reference_dge dge " +
      "JOIN nutrient n ON n.id = dge.nutrient_id " +
      "WHERE dge.altersgruppe = '25-51'",
    );
    expect(zeilen.length).toBe(44);
    for (const z of zeilen) {
      expect(z.empfohlen_tag).toBeGreaterThan(0);
    }
    const namen = new Set(zeilen.map((z) => z.name));
    expect(namen.size).toBe(22);
  });

  it('Pflichtkern (6 Naehrstoffe) fuer beide Geschlechter vorhanden', () => {
    const pflichtkern = ['Eiweiß', 'Fett', 'Kohlenhydrate', 'Zucker', 'Ballaststoffe', 'Wasser'];
    for (const name of pflichtkern) {
      for (const g of ['maennlich', 'weiblich']) {
        expect(referenz(name, g)).toBeDefined();
      }
    }
  });

  it('Korrigierte Werte nach 3. Auflage 2025 (Vitamin A, E, K, Folat, Jod, Kalium, Natrium, Wasser)', () => {
    // Vitamin A: Revision 2020 (850/700 µg RAE, vorher 1100/880)
    expect(referenz('Vitamin A', 'maennlich')).toBe(850);
    expect(referenz('Vitamin A', 'weiblich')).toBe(700);
    // Vitamin E: Revision 3. Auflage 2025 (8/8 mg, vorher 13/12)
    expect(referenz('Vitamin E', 'maennlich')).toBe(8);
    expect(referenz('Vitamin E', 'weiblich')).toBe(8);
    // Vitamin K: 3. Auflage 2025 (70/60 µg, vorher 80/65)
    expect(referenz('Vitamin K', 'maennlich')).toBe(70);
    expect(referenz('Vitamin K', 'weiblich')).toBe(60);
    // Folsaeure: Revision 2024 (300/300 µg FaE, vorher 400)
    expect(referenz('Folsäure', 'maennlich')).toBe(300);
    expect(referenz('Folsäure', 'weiblich')).toBe(300);
    // Jod: Revision 2025 (150/150 µg, vorher 200)
    expect(referenz('Jod', 'maennlich')).toBe(150);
    expect(referenz('Jod', 'weiblich')).toBe(150);
    // Kalium/Natrium: Schaetzwerte unisex (Stand 2016)
    expect(referenz('Kalium', 'weiblich')).toBe(4000);
    expect(referenz('Natrium', 'weiblich')).toBe(1500);
    // Wasser: Gesamtwasserzufuhr Getraenke + feste Nahrung, 25-<51 J. (2600 ml)
    expect(referenz('Wasser', 'maennlich')).toBe(2600);
    expect(referenz('Wasser', 'weiblich')).toBe(2600);
  });

  it('Unveraenderte Kernwerte (Eiweiß, Vitamin D, C, Eisen, Selen, Zink)', () => {
    expect(referenz('Eiweiß', 'maennlich')).toBe(56_000); // 0,8 g/kg bei 70 kg
    expect(referenz('Eiweiß', 'weiblich')).toBe(48_000); // 0,8 g/kg bei 60 kg
    expect(referenz('Vitamin D', 'maennlich')).toBe(20);
    expect(referenz('Vitamin C', 'weiblich')).toBe(95);
    expect(referenz('Eisen', 'weiblich')).toBe(15);
    expect(referenz('Selen', 'maennlich')).toBe(70);
    expect(referenz('Zink', 'weiblich')).toBe(8);
  });
});
