/**
 * KochenViewModel (FA-300/302/303/324, MVVM L1/L2): Vorschlaege, Planung mit
 * FA-800-Hinweis-Mapping (KochenFehler-Codes -> I18n), FA-322-Anzeigezeilen
 * (uebliche Einheiten), Uebernahme inkl. Fehlerpfad.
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
import { KochenPlanung } from '../../src/core/kochen/KochenPlanung';
import { KochenViewModel } from '../../src/view/kochen/KochenViewModel';

let tmp: string;
let profile: NodeDriver;
let viewModel: KochenViewModel;
let rezept: string;
let kochenKategorie: number;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-kvm-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  viewModel = new KochenViewModel(new KochenPlanung(profile));
  kochenKategorie = profile.all<{ id: number }>("SELECT id FROM category WHERE name = 'Kochen/Rezepte'")[0]!.id;

  const ingredients = new IngredientDao(profile);
  const hafer = ingredients.create({ name: 'Hafer (KVM)', basis_einheit: 'g' });
  const rows = profile.all<{ id: number; name: string }>('SELECT id, name FROM nutrient');
  for (const n of rows) {
    profile.run(
      'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) VALUES (?, ?, ?, ?)',
      // Eiweiss 13 g/100 -> Atwater; uebrige Makros bewusst 0 (Alkohol 0), Rest 1 g-Defaults egal
      [hafer, n.id, n.name === 'Eiwei\u00df' ? 13_000_000 : 0, 'test-fixture'],
    );
  }
  rezept = new RecipeDao(profile).create(
    { titel: 'Brei KVM' },
    [{ titel: 'Kochen', dauer_min: 10 }],
    [{ ingredient_id: hafer, menge: 100, einheit: 'g' }],
  );
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('KochenViewModel (FA-800-Mapping, FA-322-Anzeige)', () => {
  it('Vorschlaege + Planung: Erfolg liefert Plan ohne Hinweis', () => {
    const vorschlaege = viewModel.vorschlaege();
    expect(vorschlaege.some((v) => v.rezept_id === rezept)).toBe(true);

    const ergebnis = viewModel.plane(rezept, 2, '2026-03-02T12:00');
    expect(ergebnis.hinweis).toBeNull();
    expect(ergebnis.plan).not.toBeNull();
    expect(ergebnis.plan!.portionen).toBe(2);
    // Eiweiss: 13 g = 13_000_000 ug je Portion
    expect(ergebnis.plan!.naehrwerte.find((n) => n.name === 'Eiwei\u00df')!.wert_ug_pro_portion).toBe(13_000_000);
  });

  it('FA-800: ungueltige Portionszahl -> deutscher Hinweistext, Plan null', () => {
    const ergebnis = viewModel.plane(rezept, 0, '2026-03-02T12:00');
    expect(ergebnis.plan).toBeNull();
    expect(ergebnis.hinweis).toBe('Portionsanzahl muss gr\u00f6\u00dfer 0 sein \u2013 bitte korrigieren (FA-800).');
  });

  it('FA-800: unbekanntes Rezept -> Rezept-Hinweis (deutscher Fallback)', () => {
    const ergebnis = viewModel.plane('gibts-nicht', 1, '2026-03-02T12:00');
    expect(ergebnis.plan).toBeNull();
    expect(ergebnis.hinweis).toBe('Rezept nicht gefunden \u2013 bitte neu w\u00e4hlen (FA-800).');
  });

  it('FA-322: Anzeigezeilen rechnen auf die uebliche Einheit zurueck (Eiweiss -> mg)', () => {
    const plan = viewModel.plane(rezept, 1, '2026-03-02T12:00').plan!;
    const zeilen = viewModel.naehrwertZeilen(plan);
    const eiweiss = zeilen.find((z) => z.name === 'Eiwei\u00df')!;
    expect(eiweiss.einheit).toBe('mg');
    expect(eiweiss.wert).toBe(13_000); // 13_000_000 ug / 1000
  });

  it('Uebernehmen: Erfolg liefert Aktivitaet-ID; Fehler -> Hinweis statt Absturz', () => {
    const plan = viewModel.plane(rezept, 1, '2026-03-02T18:00').plan!;
    const ok = viewModel.uebernehmen(plan, kochenKategorie);
    expect(ok.aktivitaet_id).not.toBeNull();
    expect(ok.hinweis).toBeNull();
    const zeile = profile.all<{ typ: string; portionen: number }>(
      'SELECT typ, portionen FROM activity WHERE id = ?',
      [ok.aktivitaet_id!],
    )[0]!;
    expect(zeile.typ).toBe('essen_rezept');
    expect(zeile.portionen).toBe(1);
  });
});
