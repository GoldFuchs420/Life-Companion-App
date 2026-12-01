import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import {
  MangelPrognose,
  UebernahmeFehler,
  type SchliessungsVorschlag,
  type VorschagsKandidat,
} from '../../src/core/nutrition/MangelPrognose';
import { StockRepository } from '../../src/core/stock/StockRepository';
import { MangelViewModel } from '../../src/view/mangel/MangelViewModel';
import { I18n } from '../../src/core/i18n/I18n';

let tmp: string;
let profile: NodeDriver;
let prognose: MangelPrognose;
let viewModel: MangelViewModel;
let kochenKategorie: number;

const VON = '2027-01-01';
const REFERENZ = { altersgruppe: '25-51', geschlecht: 'maennlich' as const };
const START = '2027-01-05T12:00';

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-feh05-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  prognose = new MangelPrognose(profile);
  viewModel = new MangelViewModel(prognose, new I18n('de'));
  kochenKategorie = profile.all<{ id: number }>(
    "SELECT id FROM category WHERE name = 'Kochen/Rezepte'",
  )[0]!.id;

  profile.run(
    "INSERT INTO ingredient (id, name, basis_einheit) VALUES ('ing-oats', 'Haferflocken', 'g'), " +
    "('ing-quark', 'Quark', 'g')",
  );

  const nutrientId = (name: string): number =>
    profile.all<{ id: number }>('SELECT id FROM nutrient WHERE name = ?', [name])[0]!.id;

  const einfuegen = (ing: string, nutrient: string, wert: number): void => {
    profile.run(
      'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) VALUES (?, ?, ?, ?)',
      [ing, nutrientId(nutrient), wert, 'test-fixture'],
    );
  };
  einfuegen('ing-oats', 'Eiwei\u00df', 13_700_000);
  einfuegen('ing-quark', 'Eiwei\u00df', 12_000_000);

  // 'vorraetig'-Kandidat: offener Bestand Haferflocken
  new StockRepository(profile).createPurchase(
    { datum: '2026-12-30' },
    [{ ingredient_id: 'ing-oats', menge: 2000, einheit: 'g' }],
  );
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function eiweissVorschlaege(): SchliessungsVorschlag {
  const res = prognose.prognose(VON, REFERENZ);
  const vorschlaege = prognose.schliessungsVorschlaege(res);
  return vorschlaege.find((v) => v.nutrient_name === 'Eiwei\u00df')!;
}

function zeileEiweissMangel(): number {
  const res = prognose.prognose(VON, REFERENZ);
  return res.zeilen.find((z) => z.nutrient_name === 'Eiwei\u00df')!.mangel;
}

describe('TC-FEH-05 Tap-Uebernahme (FA-614/FA-362)', () => {
  it('TC-FEH-05a: Tap auf vorraetigen Kandidaten legt essen_zutat an; Prognose fliesst sofort nach', () => {
    const vorschlag = eiweissVorschlaege();
    const kandidat = vorschlag.kandidaten.find((k) => k.origin === 'vorraetig')!;
    expect(kandidat.name).toBe('Haferflocken');

    const mangelVorher = zeileEiweissMangel();
    const id = prognose.uebernahmeZutat(kandidat, kochenKategorie, START, 100);
    expect(id).toBeTruthy();

    const zeile = profile
      .all<{ typ: string; ingredient_id: string; zutat_menge: number; zutat_einheit: string; kategorie_id: number; start: string; ende: string }>(
        'SELECT typ, ingredient_id, zutat_menge, zutat_einheit, kategorie_id, start, ende FROM activity WHERE id = ?',
        [id],
      )[0]!;
    expect(zeile.typ).toBe('essen_zutat');
    expect(zeile.ingredient_id).toBe('ing-oats');
    expect(zeile.zutat_menge).toBe(100);
    expect(zeile.zutat_einheit).toBe('g');
    expect(zeile.kategorie_id).toBe(kochenKategorie);
    expect(zeile.start).toBe(START);
    expect(zeile.ende).toBe('2027-01-05T12:30');

    // FA-362: Eintrag erscheint sofort in der Prognose (100 g x 13,7 g/100 g = 13 700 mg)
    expect(zeileEiweissMangel()).toBe(mangelVorher - 13_700);
  });

  it('TC-FEH-05b: Tap auf lokalen Kandidaten legt den Eintrag ebenfalls an', () => {
    const vorschlag = eiweissVorschlaege();
    const kandidat = vorschlag.kandidaten.find((k) => k.origin === 'lokal')!;
    expect(kandidat.name).toBe('Quark');

    const id = prognose.uebernahmeZutat(kandidat, kochenKategorie, START, 200);
    const zeile = profile
      .all<{ typ: string; ingredient_id: string; zutat_menge: number }>(
        'SELECT typ, ingredient_id, zutat_menge FROM activity WHERE id = ?',
        [id],
      )[0]!;
    expect(zeile.typ).toBe('essen_zutat');
    expect(zeile.ingredient_id).toBe('ing-quark');
    expect(zeile.zutat_menge).toBe(200);
  });

  it('TC-FEH-05c: externer Kandidat wird abgelehnt (FA-507/FA-800) - Hinweis statt Absturz', () => {
    const extern: VorschagsKandidat = {
      origin: 'extern',
      ingredient_id: null,
      name: 'Eiwei\u00df',
      menge_basis: null,
      hinweis: null,
    };
    expect(() => prognose.uebernahmeZutat(extern, kochenKategorie, START, 100)).toThrowError(UebernahmeFehler);
    const res = viewModel.uebernehmen(extern, kochenKategorie, START, 100);
    expect(res.aktivitaet_id).toBeNull();
    expect(res.hinweis).toBe(
      'Externer Vorschlag kann nicht direkt \u00fcbernommen werden \u2013 bitte erst \u00fcber die Suche speichern (FA-507/FA-800).',
    );
  });

  it('TC-FEH-05d: ungueltige Menge (0, negativ, nicht-numerisch) wird mit Hinweis abgelehnt (FA-800)', () => {
    const kandidat = eiweissVorschlaege().kandidaten[0]!;
    for (const menge of [0, -5, Number.NaN]) {
      const res = viewModel.uebernehmen(kandidat, kochenKategorie, START, menge);
      expect(res.aktivitaet_id).toBeNull();
      expect(res.hinweis).toBe('Menge muss eine Zahl gr\u00f6\u00dfer 0 sein \u2013 bitte korrigieren (FA-800).');
    }
  });

  it('TC-FEH-05e: unbekannte Zutat wird mit Hinweis abgelehnt (FA-800)', () => {
    const ghost: VorschagsKandidat = {
      origin: 'lokal',
      ingredient_id: 'ing-existiert-nicht',
      name: 'Geist',
      menge_basis: null,
      hinweis: null,
    };
    const res = viewModel.uebernehmen(ghost, kochenKategorie, START, 100);
    expect(res.aktivitaet_id).toBeNull();
    expect(res.hinweis).toBe('Zutat nicht gefunden \u2013 bitte Vorschlag neu laden (FA-800).');
  });

  it('TC-FEH-05f: ViewModel laedt Prognose; ungueltiges Fenster gibt FA-800-Hinweis statt Absturz', () => {
    const ok = viewModel.lade(VON, REFERENZ, 14);
    expect(ok.hinweis).toBeNull();
    expect(ok.ergebnis!.tage).toBe(14);
    expect(viewModel.vorschlaege(ok.ergebnis!).length).toBeGreaterThan(0);

    const schlecht = viewModel.lade(VON, REFERENZ, 366);
    expect(schlecht.ergebnis).toBeNull();
    expect(schlecht.hinweis).toBe(
      'Prognose-Fenster muss zwischen 1 und 365 Tagen liegen \u2013 bitte korrigieren (FA-800).',
    );
  });
});
