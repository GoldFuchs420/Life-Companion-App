/**
 * KochenPlanung (FA-300/302/303/324, TC-PRF-Vorbereitung): Rezept-Vorschlaege
 * mit abgeleiteten kcal, Portions-Skalierung (FA-303), Teil-Aktivitaeten im
 * Zeitraum-Block (FA-300), FA-800-Fehler statt Absturz, FA-341-Luecken als
 * Hinweise; uebernehmen legt EINE essen_rezept-Aktivitaet an (FA-610-Lesebasis).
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
import { KochenPlanung, KochenFehler, plusMinuten } from '../../src/core/kochen/KochenPlanung';

let tmp: string;
let profile: NodeDriver;
let planung: KochenPlanung;
let kochenKategorie: number;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-kochen-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  planung = new KochenPlanung(profile);
  kochenKategorie = profile.all<{ id: number }>("SELECT id FROM category WHERE name = 'Kochen/Rezepte'")[0]!.id;
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function vollenKatalogErfassen(ingredientId: string, overrides: Record<string, number>, vollstaendig = true): void {
  const rows = profile.all<{ id: number; name: string }>('SELECT id, name FROM nutrient');
  for (const n of rows) {
    const wert = overrides[n.name] ?? (vollstaendig ? 1_000_000 : null);
    if (wert == null) continue; // Luecke bewusst lassen (FA-341-Test)
    profile.run(
      'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) VALUES (?, ?, ?, ?)',
      [ingredientId, n.id, wert, 'test-fixture'],
    );
  }
}

// Atwater-Referenz: 13 g Eiweiss + 60 g KH + 7 g Fett + 10 g Faser je 100 g
// -> 13*4 + 60*4 + 7*9 + 10*2 = 375 kcal je 100 g (Makros vollstaendig erfasst).
const MAKROS: Record<string, number> = {
  'Eiwei\u00df': 13_000_000,
  Kohlenhydrate: 60_000_000,
  Fett: 7_000_000,
  Ballaststoffe: 10_000_000,
  Alkohol: 0, // bewusst 0 (kein Alkohol im Rezept), damit 375 kcal/100 exakt bleibt
};

function rezeptMitZutaten(ingredients: IngredientDao, recipes: RecipeDao, titel: string): string {
  const hafer = ingredients.create({ name: `Hafer (${titel})`, basis_einheit: 'g' });
  const milch = ingredients.create({ name: `Milch (${titel})`, basis_einheit: 'ml' });
  vollenKatalogErfassen(hafer, MAKROS);
  vollenKatalogErfassen(milch, MAKROS);
  return recipes.create(
    { titel },
    [
      { titel: 'Teig herrichten', dauer_min: 20 },
      { titel: 'Backen', dauer_min: 40 },
    ],
    [
      { ingredient_id: hafer, menge: 100, einheit: 'g' },
      { ingredient_id: milch, menge: 150, einheit: 'ml' },
    ],
  );
}

describe('KochenPlanung (FA-300/303/324)', () => {
  it('FA-300: Vorschlaege mit abgeleiteten kcal; plane() liefert sequenzielle Teil-Aktivitaeten', () => {
    const ingredients = new IngredientDao(profile);
    const recipes = new RecipeDao(profile);
    const rezept = rezeptMitZutaten(ingredients, recipes, 'Pizza KP-01');

    const vorschlaege = planung.vorschlaege();
    const vorschlag = vorschlaege.find((v) => v.rezept_id === rezept)!;
    expect(vorschlag.titel).toBe('Pizza KP-01');
    // 100 g + 150 ml mit je 375 kcal/100 -> 375 + 562,5 = 937,5 kcal je Portion.
    expect(vorschlag.kcal_pro_portion).toBe(937.5);
    expect(vorschlag.fehlende_zeilen).toBe(0);

    const plan = planung.plane(rezept, 1, '2026-03-02T17:00');
    // Schritte mit Dauer laufen sequenziell ab Start (FA-300).
    expect(plan.teilAktivitaeten.map((t) => [t.titel, t.start, t.ende])).toEqual([
      ['Teig herrichten', '2026-03-02T17:00', '2026-03-02T17:20'],
      ['Backen', '2026-03-02T17:20', '2026-03-02T18:00'],
    ]);
    expect(plan.dauerGesamtMin).toBe(60);
    expect(plan.ende).toBe('2026-03-02T18:00');
    expect(plan.hinweise).toHaveLength(0);
    expect(plan.unvollstaendig).toBe(false);
  });

  it('FA-303: Portionszahl skaliert nur die Gesamtanzeige; FA-302: kcal-Referenz nur Hinweis', () => {
    const ingredients = new IngredientDao(profile);
    const recipes = new RecipeDao(profile);
    const rezept = rezeptMitZutaten(ingredients, recipes, 'Brei KP-02');

    const eine = planung.plane(rezept, 1, '2026-03-03T12:00');
    const zwei = planung.plane(rezept, 2, '2026-03-03T12:00');
    expect(eine.kcal_pro_portion).toBe(937.5);
    expect(zwei.kcal_pro_portion).toBe(937.5); // pro Portion unveraendert (FA-302)
    expect(zwei.kcal_gesamt).toBe(1875);
    expect(zwei.portionen).toBe(2);
    // FA-324: Naehrwerte pro Portion, intern ug-normiert (Eiweiss 13 g -> 13_000_000 ug)
    const eiweiss = zwei.naehrwerte.find((n) => n.name === 'Eiwei\u00df')!;
    expect(eiweiss.wert_ug_pro_portion).toBe(32_500_000); // 13 g + 1,5*13 g
    expect(eiweiss.stufe).toBe('pflicht');
    // FA-302/TC-POR-03: 937,5 kcal liegt AUSSERHALB des Referenzbands - nur
    // Anzeige/Hinweis, keine Sperre (Plan bleibt vollstaendig nutzbar).
    expect(zwei.kcalReferenz.imBereich).toBe(false);
    expect(zwei.kcalReferenz.text).toContain('nur Hinweis');
  });

  it('FA-800: ungueltige Portionszahl / unbekanntes Rezept -> strukturierter Fehler', () => {
    const ingredients = new IngredientDao(profile);
    const recipes = new RecipeDao(profile);
    const rezept = rezeptMitZutaten(ingredients, recipes, 'Salat KP-03');

    expect(() => planung.plane(rezept, 0, '2026-03-04T12:00')).toThrow(KochenFehler);
    try {
      planung.plane(rezept, 0, '2026-03-04T12:00');
    } catch (e) {
      expect((e as KochenFehler).code).toBe('PORTIONEN_UNGUELTIG');
      expect((e as Error).message).toContain('FA-800');
    }
    try {
      planung.plane('gibts-nicht', 2, '2026-03-04T12:00');
      expect.unreachable();
    } catch (e) {
      expect((e as KochenFehler).code).toBe('REZEPT_UNBEKANNT');
    }
  });

  it('FA-341/FA-800: fehlende Naehrwerte werden als Hinweise gemeldet, kcal bleibt abgeleitet', () => {
    const ingredients = new IngredientDao(profile);
    const recipes = new RecipeDao(profile);
    const luecke = ingredients.create({ name: 'Wassermelone (KP-04)', basis_einheit: 'g' });
    // Nur Eiweiss erfasst -> alle uebrigen Pflichtkerna fehlen (FA-341).
    vollenKatalogErfassen(luecke, { 'Eiwei\u00df': 1_000_000 }, false);
    const rezept = recipes.create(
      { titel: 'Melone KP-04' },
      [],
      [{ ingredient_id: luecke, menge: 200, einheit: 'g' }],
    );

    const plan = planung.plane(rezept, 1, '2026-03-05T08:00');
    expect(plan.unvollstaendig).toBe(true);
    expect(plan.fehlendeNutriente.length).toBeGreaterThan(0);
    expect(plan.hinweise.some((h) => h.includes('FA-341'))).toBe(true);
    // Vorhandene Werte werden NICHT als 0 interpretiert: Eiweiss 2 g -> 2_000_000 ug.
    const eiweiss = plan.naehrwerte.find((n) => n.name === 'Eiwei\u00df')!;
    expect(eiweiss.wert_ug_pro_portion).toBe(2_000_000);
    expect(plan.kcal_pro_portion).toBe(8); // 2 g * 4 kcal/g
  });

  it('FA-300: Schritte ohne Dauer teilen die Restzeit; uebernehmen legt essen_rezept-Aktivitaet an', () => {
    const ingredients = new IngredientDao(profile);
    const recipes = new RecipeDao(profile);
    const hafer = ingredients.create({ name: 'Hafer (KP-05)', basis_einheit: 'g' });
    vollenKatalogErfassen(hafer, MAKROS);
    const rezept = recipes.create(
      { titel: 'Brei KP-05' },
      [
        { titel: 'Vorbereiten', dauer_min: 30 },
        { titel: 'Ruhen', dauer_min: 0 },
        { titel: 'Servieren', dauer_min: 0 },
      ],
      [{ ingredient_id: hafer, menge: 100, einheit: 'g' }],
    );

    // Fenster 90 min: 30 fix + Rest 60 gleich auf 2 Schritte verteilt.
    const plan = planung.plane(rezept, 2, '2026-03-02T17:00', '2026-03-02T18:30');
    expect(plan.teilAktivitaeten.map((t) => [t.titel, t.start, t.ende])).toEqual([
      ['Vorbereiten', '2026-03-02T17:00', '2026-03-02T17:30'],
      ['Ruhen', '2026-03-02T17:30', '2026-03-02T18:00'],
      ['Servieren', '2026-03-02T18:00', '2026-03-02T18:30'],
    ]);
    expect(plan.ende).toBe('2026-03-02T18:30');

    // Uebernehmen: EINE essen_rezept-Aktivitaet (Aggregator-Lesebasis FA-610).
    const id = planung.uebernehmen(plan, kochenKategorie);
    const zeile = profile.all<{ typ: string; rezept_id: string | null; portionen: number; kategorie_id: number; beschreibung: string | null }>(
      'SELECT typ, rezept_id, portionen, kategorie_id, beschreibung FROM activity WHERE id = ?',
      [id],
    )[0]!;
    expect(zeile.typ).toBe('essen_rezept');
    expect(zeile.rezept_id).toBe(rezept);
    expect(zeile.portionen).toBe(2);
    expect(zeile.kategorie_id).toBe(kochenKategorie);
    expect(zeile.beschreibung).toContain('Vorbereiten');
  });

  it('FA-300/FA-800: Rezeptdauer ueberschreitet das Fenster -> Hinweis, Reihenfolge bleibt', () => {
    const ingredients = new IngredientDao(profile);
    const recipes = new RecipeDao(profile);
    const hafer = ingredients.create({ name: 'Hafer (KP-06)', basis_einheit: 'g' });
    vollenKatalogErfassen(hafer, MAKROS);
    const rezept = recipes.create(
      { titel: 'Brot KP-06' },
      [
        { titel: 'Teig', dauer_min: 20 },
        { titel: 'Backen', dauer_min: 20 },
      ],
      [{ ingredient_id: hafer, menge: 100, einheit: 'g' }],
    );

    const plan = planung.plane(rezept, 1, '2026-03-02T17:00', '2026-03-02T17:30');
    expect(plan.hinweise.some((h) => h.includes('ueberschreitet'))).toBe(true);
    expect(plan.ende).toBe(plusMinuten('2026-03-02T17:00', 40)); // Reihenfolge bleibt vollstaendig
  });
});
