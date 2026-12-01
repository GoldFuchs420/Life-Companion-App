/**
 * VerbrauchsVorschlaege (FA-405, Issue #97): Modus "Verwende was da ist" -
 * Rezeptvorschlaege, die den MHD-kritischen Bestand (FA-404-Warnliste, FA-401-
 * Restmengen) moeglichst vollstaendig verwenden. Abdeckung auf den verfuegbaren
 * Rest gekappt, Sortierung absteigend, Rezepte ohne kritische Zutat bleiben
 * unberuecksichtigt, unresolvierte Zeilen kenntlich statt stiller 0 (FA-305/341).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { IngredientDao } from '../../src/core/dao/IngredientDao';
import { RecipeDao } from '../../src/core/dao/RecipeDao';
import { StockRepository } from '../../src/core/stock/StockRepository';
import { VerbrauchsVorschlaege } from '../../src/core/stock/VerbrauchsVorschlaege';

const HEUTE = '2026-02-10';

let tmp: string;
let profile: NodeDriver;
let stock: StockRepository;
let vorschlaege: VerbrauchsVorschlaege;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-verbrauchs-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  stock = new StockRepository(profile);
  vorschlaege = new VerbrauchsVorschlaege(profile);
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function zutat(name: string, basis_einheit: 'g' | 'ml' = 'g'): string {
  new IngredientDao(profile).create({ name, basis_einheit });
  return profile.all<{ id: string }>('SELECT id FROM ingredient WHERE name = ?', [name])[0]!.id;
}

let haferId: string;
let milchId: string;
let mehlId: string;

beforeAll(() => {
  haferId = zutat('Hafer (D)');
  milchId = zutat('Milch (D)', 'ml');
  mehlId = zutat('Mehl (D)');

  // Kritischer Bestand: Hafer 50 g (abgelaufen) + 100 g (bald) = 150 g, Milch 500 ml (bald)
  stock.createPurchase({ datum: '2026-01-05' }, [{ ingredient_id: haferId, menge: 50, einheit: 'g', mhd: '2026-02-01' }]);
  stock.createPurchase({ datum: '2026-01-06' }, [{ ingredient_id: haferId, menge: 100, einheit: 'g', mhd: '2026-02-12' }]);
  stock.createPurchase({ datum: '2026-01-07' }, [{ ingredient_id: milchId, menge: 500, einheit: 'ml', mhd: '2026-02-11' }]);
  // Nicht kritisch: Mehl ohne MHD
  stock.createPurchase({ datum: '2026-01-08' }, [{ ingredient_id: mehlId, menge: 500, einheit: 'g' }]);

  const recipes = new RecipeDao(profile);
  // Haferbrei: 80 g Hafer + 20 g Mehl -> Abdeckung 80/650 = 12 %
  recipes.create({ titel: 'Haferbrei (D)', typ: 'sonstiges' }, [], [
    { ingredient_id: haferId, menge: 80, einheit: 'g' },
    { ingredient_id: mehlId, menge: 20, einheit: 'g' },
  ]);
  // Milchreis: 400 ml Milch + 200 g Hafer -> 400 + min(200, 150) = 550/650 = 85 %
  recipes.create({ titel: 'Milchreis (D)', typ: 'sonstiges' }, [], [
    { ingredient_id: milchId, menge: 400, einheit: 'ml' },
    { ingredient_id: haferId, menge: 200, einheit: 'g' },
  ]);
  // Nur Mehl: keine kritische Zutat -> kein Vorschlag
  recipes.create({ titel: 'Nur Mehl (D)', typ: 'hauptgericht' }, [], [
    { ingredient_id: mehlId, menge: 100, einheit: 'g' },
  ]);
  // Offene Zeile: Hafer 2 stueck (ohne Stueckgewicht, unresolviert) + 100 ml Milch
  recipes.create({ titel: 'Offen (D)', typ: 'hauptgericht' }, [], [
    { ingredient_id: haferId, menge: 2, einheit: 'stueck' },
    { ingredient_id: milchId, menge: 100, einheit: 'ml' },
  ]);
});

describe('VerbrauchsVorschlaege (FA-405)', () => {
  it('Vorschlaege nach Abdeckung sortiert; passt/fehlt korrekt; Verbrauch auf den Rest gekappt', () => {
    const res = vorschlaege.vorschlaege(HEUTE);
    expect(res.map((v) => v.titel)).toEqual(['Milchreis (D)', 'Offen (D)', 'Haferbrei (D)']);

    const milchreis = res[0]!;
    expect(milchreis.abdeckung_prozent).toBe(85); // (400 + min(200, 150)) / 650
    expect(milchreis.passt.map((z) => z.name).sort()).toEqual(['Hafer (D)', 'Milch (D)']);
    expect(milchreis.fehlt).toHaveLength(0);
    // Zeile 200 g > Rest 150 g: rest_kritisch zeigt den verfuegbaren Rest
    const haferZeile = milchreis.passt.find((z) => z.name === 'Hafer (D)')!;
    expect(haferZeile.menge_basis).toBe(200);
    expect(haferZeile.rest_kritisch).toBeCloseTo(150, 6);

    const haferbrei = res[2]!;
    expect(haferbrei.abdeckung_prozent).toBe(12); // 80 / 650
    expect(haferbrei.passt.map((z) => z.name)).toEqual(['Hafer (D)']);
    expect(haferbrei.fehlt.map((z) => z.name)).toEqual(['Mehl (D)']);
  });

  it('Rezept ohne kritische Zutat bleibt unberuecksichtigt', () => {
    const res = vorschlaege.vorschlaege(HEUTE);
    expect(res.find((v) => v.titel === 'Nur Mehl (D)')).toBeUndefined();
  });

  it('Unresolvierte Zeile kenntlich (FA-305/341) und nicht in die Abdeckung eingerechnet', () => {
    const offen = vorschlaege.vorschlaege(HEUTE).find((v) => v.titel === 'Offen (D)')!;
    expect(offen.fehlende_zeilen).toBe(1);
    expect(offen.passt.map((z) => z.name)).toEqual(['Milch (D)']); // stueck-Zeile nicht als g gewertet
    expect(offen.abdeckung_prozent).toBe(15); // nur 100 ml Milch / 650
  });

  it('Ohne MHD-kritischen Bestand -> keine Vorschlaege (leere Liste)', () => {
    expect(vorschlaege.vorschlaege('2020-01-01')).toEqual([]);
  });
});
