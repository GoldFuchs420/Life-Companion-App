import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { IngredientDao } from '../../src/core/dao/IngredientDao';
import { RecipeDao } from '../../src/core/dao/RecipeDao';
import {
  pruefeZeilen,
  speichern,
  pflichtkernLuecken,
  RezeptAnlegenFehler,
  type ZeilenEingabe,
} from '../../src/core/rezept/RezeptAnlegen';
import { RezeptAnlegenViewModel } from '../../src/view/rezept/RezeptAnlegenViewModel';
import { I18n } from '../../src/core/i18n/I18n';

let tmp: string;
let profile: NodeDriver;
let viewModel: RezeptAnlegenViewModel;
let vollId: string;
let lueckenId: string;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-rezept-anlegen-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  viewModel = new RezeptAnlegenViewModel(profile, new I18n('de'));

  const ingredients = new IngredientDao(profile);
  vollId = ingredients.create({ name: 'Voll', basis_einheit: 'g' });
  lueckenId = ingredients.create({ name: 'Luecke', basis_einheit: 'g' });

  const rows = profile.all<{ id: number; name: string }>('SELECT id, name FROM nutrient');
  for (const n of rows) {
    // 'Voll' bekommt den ganzen Katalog; 'Luecke' nur Eiwe\u00df (Pflichtkern-Luecke)
    profile.run(
      'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) VALUES (?, ?, ?, ?)',
      [vollId, n.id, 1_000_000, 'test-fixture'],
    );
  }
  const eiweissId = profile.all<{ id: number }>('SELECT id FROM nutrient WHERE name = ?', ['Eiwei\u00df'])[0]!.id;
  profile.run(
    'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) VALUES (?, ?, ?, ?)',
    [lueckenId, eiweissId, 11_000_000, 'test-fixture'],
  );
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('RezeptAnlegen (FA-301/302/305, FA-340)', () => {
  it('FA-340: pflichtkernLuecken erkennt Luecken; vollstaendige Zutat hat keine', () => {
    expect(pflichtkernLuecken(profile, vollId)).toEqual([]);
    const fehlende = pflichtkernLuecken(profile, lueckenId);
    expect(fehlende).toContain('Fett');
    expect(fehlende).toContain('Wasser');
    expect(fehlende).not.toContain('Eiwei\u00df');
    expect(fehlende).toHaveLength(5);
  });

  it('FA-305: Loop-Pruefung markiert offene Zeilen; naechsteOffene fuehrt zum ersten Engpass', () => {
    const zeilen: ZeilenEingabe[] = [
      { ingredient_id: lueckenId, menge: 100, einheit: 'g' },
      { ingredient_id: vollId, menge: 50, einheit: 'ml' },
    ];
    const res = pruefeZeilen(profile, zeilen);
    expect(res.komplett).toBe(false);
    expect(res.naechsteOffene!.zeilenNr).toBe(1);
    expect(res.naechsteOffene!.name).toBe('Luecke');
    expect(res.zeilen[1]!.vollstaendig).toBe(true);

    const ok = pruefeZeilen(profile, [{ ingredient_id: vollId, menge: 200, einheit: 'g' }]);
    expect(ok.komplett).toBe(true);
    expect(ok.naechsteOffene).toBeNull();
  });

  it('FA-301/302: speichern legt Rezept + Schritte + Zeilen an; FA-800 bei leerem Titel/menge 0', () => {
    const res = speichern(profile, {
      titel: 'Porridge',
      typ: 'hauptgericht',
      schritte: [{ titel: 'Aufkochen', dauer_min: 10 }],
      zeilen: [{ ingredient_id: vollId, menge: 80, einheit: 'g' }],
    });
    expect(res.rezept_id).toBeTruthy();
    expect(res.pflichtkernLuecken).toEqual([]);

    const dao = new RecipeDao(profile);
    expect(dao.get(res.rezept_id)!.titel).toBe('Porridge');
    expect(dao.stepsOf(res.rezept_id)).toHaveLength(1);
    expect(dao.linesOf(res.rezept_id)[0]!.menge).toBe(80);

    // FA-800: leerer Titel
    expect(() =>
      speichern(profile, { titel: '  ', typ: 'snack', schritte: [], zeilen: [] }),
    ).toThrowError(RezeptAnlegenFehler);
    // FA-800: menge 0
    expect(() =>
      speichern(profile, {
        titel: 'X',
        typ: 'snack',
        schritte: [],
        zeilen: [{ ingredient_id: vollId, menge: 0, einheit: 'g' }],
      }),
    ).toThrowError(RezeptAnlegenFehler);
  });

  it('FA-305/340: ViewModel speichert auch mit Pflichtkern-Luecken und meldet sie kenntlich; FA-800-Hinweise', () => {
    const ok = viewModel.speichern({
      titel: 'Mit Luecke',
      typ: 'beilage',
      schritte: [],
      zeilen: [{ ingredient_id: lueckenId, menge: 100, einheit: 'g' }],
    });
    expect(ok.rezept_id).toBeTruthy();
    expect(ok.hinweis).toBeNull();
    expect(ok.luecken).toHaveLength(1);
    expect(ok.luecken[0]!.fehlendePflichtkern).toContain('Fett');

    const titelFehler = viewModel.speichern({ titel: '', typ: 'snack', schritte: [], zeilen: [] });
    expect(titelFehler.rezept_id).toBeNull();
    expect(titelFehler.hinweis).toBe('Bitte einen Titel angeben (FA-800).');

    const pruefung = viewModel.pruefe([{ ingredient_id: lueckenId, menge: 100, einheit: 'g' }]);
    expect(pruefung.hinweis).toBeNull();
    expect(pruefung.ergebnis!.komplett).toBe(false);
  });
});
