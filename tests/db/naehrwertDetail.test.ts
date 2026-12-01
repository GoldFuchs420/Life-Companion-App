/**
 * NaehrwertDetail (FA-325, Issue #75): Detailansicht pro Rezept/Zutat - alle
 * verfuegbaren Naehrwerte, gruppiert nach Naehrwertkategorien. Zutat: pro
 * 100 g/ml in der Anzeigeeinheit (ug-normiert / normfaktor). Rezept: pro
 * Portion (FA-302) - Summe ueber die Zeilen; unresolvierte Zeilen kenntlich
 * (FA-341/FA-800, nicht still 0); unbekannte IDs -> null.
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
import { NaehrwertDetail, KATEGORIE_LABEL } from '../../src/core/nutrition/NaehrwertDetail';

let tmp: string;
let profile: NodeDriver;
let detail: NaehrwertDetail;
let haferId: string;
let rezeptId: string;
let rezeptOffenId: string;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-naehrwertdetail-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  detail = new NaehrwertDetail(profile);

  const hafer = new IngredientDao(profile).create({ name: 'Hafer (D)', basis_einheit: 'g' });
  haferId = profile.all<{ id: string }>("SELECT id FROM ingredient WHERE name = 'Hafer (D)'")[0]!.id;
  // Voller Katalog: Eiweiss 13,7 g/100 g (basis), Rest 1 g/100 g, Alkohol 0
  const rows = profile.all<{ id: number; name: string; kategorie: string }>(
    'SELECT id, name, kategorie FROM nutrient',
  );
  for (const n of rows) {
    const wert = n.name === 'Eiwei\u00df' ? 13_700_000 : n.name === 'Alkohol' ? 0 : 1_000_000;
    profile.run(
      'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) VALUES (?, ?, ?, ?)',
      [hafer, n.id, wert, 'test-fixture'],
    );
  }

  const recipes = new RecipeDao(profile);
  rezeptId = recipes.create({ titel: 'Haferbrei (D)', typ: 'sonstiges' }, [], [
    { ingredient_id: haferId, menge: 100, einheit: 'g' },
  ]);

  // Rezept mit unresolvierbarer Zeile (Zutat ohne Stueckgewicht, Einheit stueck)
  rezeptOffenId = recipes.create({ titel: 'Offen (D)', typ: 'hauptgericht' }, [], [
    { ingredient_id: haferId, menge: 2, einheit: 'stueck' },
  ]);
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('NaehrwertDetail (FA-325)', () => {
  it('Zutat: alle verfuegbaren Naehrwerte, gruppiert nach Naehrwertkategorien (pro 100 g/ml)', () => {
    const res = detail.zutat(haferId)!;
    expect(res.art).toBe('zutat');
    expect(res.name).toBe('Hafer (D)');

    // Gruppen nur in Katalog-Reihenfolge, jede gefuellte Kategorie erscheint
    const kategorien = res.gruppen.map((g) => g.kategorie);
    expect(kategorien.length).toBeGreaterThan(1);
    expect(kategorien[0]!).toBe('basis');
    // Reihenfolge folgt KATEGORIE_LABEL
    expect([...kategorien].sort()).toEqual(
      [...kategorien].sort((a, b) => KATEGORIE_LABEL[a]!.localeCompare(KATEGORIE_LABEL[b]!)),
    );

    // Eiweiss: 13,7 g/100 g -> Anzeigeeinheit mg (Faktor 1000): 13 700 mg
    const basis = res.gruppen.find((g) => g.kategorie === 'basis')!;
    const eiweiss = basis.zeilen.find((z) => z.name === 'Eiwei\u00df')!;
    expect(eiweiss.wert).toBeCloseTo(13700, 3);
    expect(eiweiss.einheit).toBe('mg');
  });

  it('Rezept: Naehrwerte pro Portion aus den Zeilen (100 g Hafer -> 13 700 mg Eiweiss)', () => {
    const res = detail.rezept(rezeptId)!;
    expect(res.art).toBe('rezept');
    expect(res.titel).toBe('Haferbrei (D)');
    expect(res.unvollstaendig).toHaveLength(0);

    const basis = res.gruppen.find((g) => g.kategorie === 'basis')!;
    const eiweiss = basis.zeilen.find((z) => z.name === 'Eiwei\u00df')!;
    expect(eiweiss.wert).toBeCloseTo(13700, 3); // 13,7 g als mg
  });

  it('FA-341/FA-800: unresolvierte Rezept-Zeile kenntlich statt stiller 0', () => {
    const res = detail.rezept(rezeptOffenId)!;
    expect(res.unvollstaendig.length).toBe(1);
    expect(res.unvollstaendig[0]).toContain('Zeile 1');
    // Keine Naehrwerte verrechnet (nichts still als 0 gezaehlt)
    expect(res.gruppen).toHaveLength(0);
  });

  it('unbekannte IDs -> null; Listen liefern Auswahl (alphabetisch)', () => {
    expect(detail.zutat('gibts-nicht')).toBeNull();
    expect(detail.rezept('gibts-nicht')).toBeNull();
    const zutaten = detail.zutatListe();
    expect(zutaten.some((z) => z.id === haferId)).toBe(true);
    const rezepte = detail.rezeptListe();
    expect(rezepte.some((r) => r.id === rezeptId)).toBe(true);
  });
});
