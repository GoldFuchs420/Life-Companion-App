import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { IngredientDao } from '../../src/core/dao/IngredientDao';
import { RecipeDao } from '../../src/core/dao/RecipeDao';
import { ActivityDao } from '../../src/core/dao/ActivityDao';
import { Rezeptbuch, RezeptbuchFehler, pruefeRange } from '../../src/core/rezeptbuch/Rezeptbuch';
import { RezeptbuchViewModel } from '../../src/view/rezeptbuch/RezeptbuchViewModel';
import { I18n } from '../../src/core/i18n/I18n';

let tmp: string;
let profile: NodeDriver;
let rezeptbuch: Rezeptbuch;
let viewModel: RezeptbuchViewModel;
let kochenKategorie: number;
let rezeptId: string;

const VON = '2027-01-01';
const REFERENZ = { altersgruppe: '25-51', geschlecht: 'maennlich' as const };

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-rezeptbuch-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  rezeptbuch = new Rezeptbuch(profile);
  viewModel = new RezeptbuchViewModel(rezeptbuch, new I18n('de'));
  kochenKategorie = profile.all<{ id: number }>(
    "SELECT id FROM category WHERE name = 'Kochen/Rezepte'",
  )[0]!.id;

  const ingredients = new IngredientDao(profile);
  const recipes = new RecipeDao(profile);
  const hafer = ingredients.create({ name: 'Hafer (RB)', basis_einheit: 'g' });
  // Voller Katalog (FA-341-Testbasis): Eiwei\u00df 13 g/100, Rest 1 g/100, Alkohol 0
  // -> Atwater 13*4 + 1*4 + 1*9 + 1*2 = 67 kcal je 100 g.
  const rows = profile.all<{ id: number; name: string }>('SELECT id, name FROM nutrient');
  for (const n of rows) {
    const wert = n.name === 'Eiwei\u00df' ? 13_700_000 : n.name === 'Alkohol' ? 0 : 1_000_000;
    profile.run(
      'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) VALUES (?, ?, ?, ?)',
      [hafer, n.id, wert, 'test-fixture'],
    );
  }
  rezeptId = recipes.create(
    { titel: 'Haferbrei' },
    [{ titel: 'Kochen', dauer_min: 10 }],
    [{ ingredient_id: hafer, menge: 100, einheit: 'g' }],
  );
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function zeileEiweiss(tag: { summen: Array<{ name: string; wert: number; einheit: string }> }) {
  return tag.summen.find((z) => z.name === 'Eiwei\u00df');
}

describe('Rezeptbuch (FA-360..363)', () => {
  it('TC-UI-04-Vorbereitung: tagesweise Liste inkl. Serien-Instanzen, Portionen, Tages-Summen und Ampel', () => {
    const dao = new ActivityDao(profile);
    // Rezept-Eintrag am 01. (2 Portionen) + Serie alle 2 Tage ab 02. (Zutat 100 g)
    dao.create({
      titel: 'Haferbrei',
      typ: 'essen_rezept',
      kategorie_id: kochenKategorie,
      start: '2027-01-01T12:00',
      ende: '2027-01-01T12:30',
      rezept_id: rezeptId,
      portionen: 2,
    });
    dao.create(
      {
        titel: 'Quark',
        typ: 'essen_zutat',
        kategorie_id: kochenKategorie,
        start: '2027-01-02T08:00',
        ende: '2027-01-02T08:30',
        ingredient_id: (profile.all<{ id: string }>("SELECT id FROM ingredient WHERE name = 'Hafer (RB)'")[0]!.id),
        zutat_menge: 100,
        zutat_einheit: 'g',
      },
      [{ typ: 'intervall', intervall: 2, einheit: 'tage', startdatum: '2027-01-02' }],
    );

    const res = rezeptbuch.tage(VON, 14, REFERENZ);
    expect(res.tage).toBe(14);
    expect(res.tagesListe).toHaveLength(14);

    const tag1 = res.tagesListe[0]!;
    expect(tag1.eintraege).toHaveLength(1);
    expect(tag1.eintraege[0]!.portionen).toBe(2);
    // 200 g x 69,8 kcal/100 g (Atwater, FA-329) = 139,6 kcal
    expect(tag1.eintraege[0]!.kcal).toBe(139.6);
    // 200 g (2 Portionen x 100 g) x 13,7 g/100 g = 27 400 mg Eiweiss
    expect(zeileEiweiss(tag1)).toMatchObject({ wert: 27_400, einheit: 'mg' });

    // Serie: 02., 04., 06., ... -> 7 Instanzen im 14-Tage-Fenster
    const serienTage = res.tagesListe.filter((t) => t.eintraege.some((e) => e.typ === 'essen_zutat'));
    expect(serienTage).toHaveLength(7);
    // je 100 g x 13,7 g/100 g = 13 700 mg
    expect(zeileEiweiss(serienTage[0]!)).toMatchObject({ wert: 13_700 });
    // 100 g x 69,8 kcal/100 g = 69,8 kcal je Instanz
    expect(serienTage[0]!.eintraege[0]!.kcal).toBe(69.8);

    // FA-341: Tage ohne Eintrag kenntlich; Ampel: 27 400 mg < 90 % von 57 000 mg -> unterhalb
    expect(res.tagesListe.filter((t) => t.luecke)).toHaveLength(6);
    const leer = res.tagesListe.find((t) => t.luecke)!;
    expect(leer.ampel).toBe('unterhalb');
    expect(tag1.ampel).toBe('unterhalb');
  });

  it('FA-360: Range 1 und 365 zugelassen, 0/366 abgelehnt mit FA-800-Hinweis', () => {
    expect(pruefeRange(1)).toBe(1);
    expect(pruefeRange(365)).toBe(365);
    for (const schlecht of [0, 366, Number.NaN]) {
      expect(() => rezeptbuch.tage(VON, schlecht, REFERENZ)).toThrowError(RezeptbuchFehler);
      const res = viewModel.lade(VON, schlecht, REFERENZ);
      expect(res.ergebnis).toBeNull();
      expect(res.hinweis).toBe(
        'Zeitraum muss zwischen 1 und 365 Tagen liegen \u2013 bitte korrigieren (FA-800).',
      );
    }
  });

  it('FA-363: geloeschte Rezept-Referenz -> Eintrag bleibt sichtbar mit Hinweis, kein Absturz', () => {
    const dao = new ActivityDao(profile);
    const id = dao.create({
      titel: 'Verwaist',
      typ: 'essen_rezept',
      kategorie_id: kochenKategorie,
      start: '2027-02-01T12:00',
      ende: '2027-02-01T12:30',
      rezept_id: rezeptId,
      portionen: 1,
    });
    // Simulation einer verwaisten Referenz (wie sie z. B. durch einen Bundle-Import
    // entstehen koennte): FK-Pruefung bewusst aus, Kinder + Rezept loeschen, wieder an.
    // Normal schuetzt der FK (activity.rezept_id REFERENCES recipe) davor - FA-363
    // verlangt trotzdem konsistente Anzeigen, deshalb ist der Pfad im Rezeptbuch
    // defensiv abgedeckt (Hinweis statt Absturz).
    profile.run('DELETE FROM recipe_ingredient WHERE recipe_id = ?', [rezeptId]);
    profile.run('DELETE FROM recipe_step WHERE recipe_id = ?', [rezeptId]);
    profile.run('PRAGMA foreign_keys = OFF');
    profile.run('DELETE FROM recipe WHERE id = ?', [rezeptId]);
    profile.run('PRAGMA foreign_keys = ON');

    const res = rezeptbuch.tage('2027-02-01', 1, REFERENZ);
    const tag = res.tagesListe[0]!;
    // Der 01.02. traegt zusaetzlich eine Serien-Instanz aus dem ersten Test
    // (alle 2 Tage ab 02.01. ohne Ende) - wir pruefen gezielt den Verwaist-Eintrag.
    const eintrag = tag.eintraege.find((e) => e.titel === 'Verwaist')!;
    expect(eintrag.aktivitaet_id).toBe(id);
    expect(eintrag.erfasst).toBe(false);
    expect(eintrag.kcal).toBeNull();
    expect(eintrag.hinweise.join(' ')).toContain('FA-363');
  });
});
