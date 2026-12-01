/**
 * Einkauf-Vertiefung (FA-408/409, TC-EIN-06/07): Preis-/Mengenverlauf je
 * Zutat (aeltester Einkauf zuerst, Mengen in g/ml) und Markt-Vorschlag aus
 * dem letzten Einkauf DIESER Zutat; ohne Historie leer/null (FA-800-sicher).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { IngredientDao } from '../../src/core/dao/IngredientDao';
import { StockRepository } from '../../src/core/stock/StockRepository';
import { Einkaufsplanung } from '../../src/core/einkauf/Einkaufsplanung';

let tmp: string;
let profile: NodeDriver;
let planung: Einkaufsplanung;
let hafer: string;
let milch: string;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-einkauf-verlauf-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  planung = new Einkaufsplanung(profile);

  const ingredients = new IngredientDao(profile);
  hafer = ingredients.create({ name: 'Haferflocken (V)', basis_einheit: 'g' });
  milch = ingredients.create({ name: 'Milch (V)', basis_einheit: 'ml' });

  const stock = new StockRepository(profile);
  stock.createPurchase(
    { datum: '2026-12-01', markt_id: ensureStore(profile, 'REWE (V)') },
    [{ ingredient_id: hafer, menge: 1, einheit: 'kg', preis: 3.49 }],
  );
  stock.createPurchase(
    { datum: '2026-12-15' },
    [{ ingredient_id: hafer, menge: 500, einheit: 'g', preis: 1.99 }],
  );
  stock.createPurchase(
    { datum: '2026-12-20', markt_id: ensureStore(profile, 'Aldi (V)') },
    [{ ingredient_id: hafer, menge: 250, einheit: 'g', preis: 0.99 }],
  );
});

function ensureStore(db: NodeDriver, name: string): number {
  const vorhanden = db.all<{ id: number }>('SELECT id FROM store WHERE name = ?', [name]).at(0);
  if (vorhanden) return vorhanden.id;
  db.run('INSERT INTO store (name) VALUES (?)', [name]);
  return db.all<{ id: number }>('SELECT id FROM store WHERE name = ?', [name])[0]!.id;
}

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Einkaufs-Verlauf (FA-408/409)', () => {
  it('TC-EIN-06: Preis-/Mengenverlauf je Zutat (FA-409) - aufsteigend, g/ml, mit Markt/Preis', () => {
    const verlauf = planung.verlauf(hafer);
    expect(verlauf).toHaveLength(3);
    // kg wird auf g normalisiert (FA-333)
    expect(verlauf[0]).toEqual({
      datum: '2026-12-01',
      menge: 1000,
      einheit: 'g',
      preis: 3.49,
      markt: 'REWE (V)',
    });
    expect(verlauf[1]).toMatchObject({ datum: '2026-12-15', menge: 500, markt: null });
    expect(verlauf[2]).toMatchObject({ datum: '2026-12-20', menge: 250, preis: 0.99, markt: 'Aldi (V)' });
    // Ohne Historie: leere Liste statt Absturz (FA-800)
    expect(planung.verlauf(milch)).toEqual([]);
  });

  it('TC-EIN-07: Markt-Vorschlag aus dem letzten Einkauf der Zutat (FA-408)', () => {
    // Letzter Einkauf mit Markt ist der vom 20. (der vom 15. hat keinen Markt)
    expect(planung.marktVorschlagFuer(hafer)).toBe('Aldi (V)');
    expect(planung.marktVorschlagFuer(milch)).toBeNull();
  });
});
