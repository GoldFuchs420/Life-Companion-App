/**
 * ZeitraumVergleich (FA-604, Issue #117): Vergleich zweier Zeitraeume eines
 * Profils - DGE-Zufuhr (Durchschnitt je Tag), Zeit je Kategorie (Vereinigungs-
 * menge, Sortierung nach wertB) und Gesamtsummen; Delta = B - A, Prozentdelta
 * relativ zu A (null bei A = 0, kein stiller Fallback FA-800); Zeitraum-Fehler
 * laufen als StatistikFehler durch und werden vom ViewModel auf Hinweise
 * gemappt (FA-800).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { IngredientDao } from '../../src/core/dao/IngredientDao';
import { ActivityDao } from '../../src/core/dao/ActivityDao';
import { Statistik } from '../../src/core/statistik/Statistik';
import { ZeitraumVergleich, vergleichZeile } from '../../src/core/statistik/ZeitraumVergleich';
import { StatistikViewModel } from '../../src/view/statistik/StatistikViewModel';
import { I18n } from '../../src/core/i18n/I18n';

let tmp: string;
let profile: NodeDriver;
let statistik: Statistik;
let vergleich: ZeitraumVergleich;
let viewModel: StatistikViewModel;
let kochenKategorie: number;
let sportKategorie: number;

const VON_A = '2027-02-01';
const BIS_A = '2027-02-07';
const VON_B = '2027-03-01';
const BIS_B = '2027-03-07';
const REFERENZ = { altersgruppe: '25-51', geschlecht: 'maennlich' as const };

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-zeitraumvergleich-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  statistik = new Statistik(profile);
  vergleich = new ZeitraumVergleich(statistik);
  viewModel = new StatistikViewModel(statistik, new I18n('de'));
  kochenKategorie = profile.all<{ id: number }>(
    "SELECT id FROM category WHERE name = 'Kochen/Rezepte'",
  )[0]!.id;
  sportKategorie = profile.all<{ id: number }>(
    "SELECT id FROM category WHERE name = 'Sport'",
  )[0]!.id;

  const hafer = new IngredientDao(profile).create({ name: 'Hafer (Vgl)', basis_einheit: 'g' });
  // Voller Katalog: Eiweiss 13,7 g/100 g, Rest 1 g/100 g, Alkohol 0.
  const rows = profile.all<{ id: number; name: string }>('SELECT id, name FROM nutrient');
  for (const n of rows) {
    const wert = n.name === 'Eiwei\u00df' ? 13_700_000 : n.name === 'Alkohol' ? 0 : 1_000_000;
    profile.run(
      'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) VALUES (?, ?, ?, ?)',
      [hafer, n.id, wert, 'test-fixture'],
    );
  }
  const haferId = profile.all<{ id: string }>(
    "SELECT id FROM ingredient WHERE name = 'Hafer (Vgl)'",
  )[0]!.id;

  const dao = new ActivityDao(profile);
  profile.run(
    'INSERT INTO activity_template (titel, kategorie_id, dauer_min, kcal_pro_stunde) VALUES (?, ?, ?, ?)',
    ['Laufen (Vgl)', sportKategorie, 60, 600],
  );
  const vorlage = profile.all<{ id: number }>(
    "SELECT id FROM activity_template WHERE titel = 'Laufen (Vgl)'",
  )[0]!.id;

  // Zeitraum A (7 Tage): taeglich 100 g Hafer (13,7 g Eiweiss/Tag) + 150 min Sport (1500 kcal)
  for (let tag = 1; tag <= 7; tag++) {
    const datum = `2027-02-${String(tag).padStart(2, '0')}`;
    dao.create({
      titel: 'Haferbrei A',
      typ: 'essen_zutat',
      kategorie_id: kochenKategorie,
      start: `${datum}T12:00`,
      ende: `${datum}T12:30`,
      ingredient_id: haferId,
      zutat_menge: 100,
      zutat_einheit: 'g',
    });
  }
  dao.create({
    titel: 'Laufen A',
    kategorie_id: sportKategorie,
    start: '2027-02-02T08:00',
    ende: '2027-02-02T10:30',
    vorlage_id: vorlage,
  });

  // Zeitraum B (7 Tage): taeglich 200 g Hafer (27,4 g Eiweiss/Tag) + 60 min Sport + 30 min Lesen
  for (let tag = 1; tag <= 7; tag++) {
    const datum = `2027-03-${String(tag).padStart(2, '0')}`;
    dao.create({
      titel: 'Haferbrei B',
      typ: 'essen_zutat',
      kategorie_id: kochenKategorie,
      start: `${datum}T12:00`,
      ende: `${datum}T12:30`,
      ingredient_id: haferId,
      zutat_menge: 200,
      zutat_einheit: 'g',
    });
  }
  dao.create({
    titel: 'Laufen B',
    kategorie_id: sportKategorie,
    start: '2027-03-02T08:00',
    ende: '2027-03-02T09:00',
    vorlage_id: vorlage,
  });
  dao.create({
    titel: 'Lesen B',
    kategorie_id: kochenKategorie,
    start: '2027-03-03T08:00',
    ende: '2027-03-03T08:30',
  });
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('ZeitraumVergleich (FA-604)', () => {
  it('DGE-Zufuhr je Tag: Delta und Prozentdelta (13,7 -> 27,4 g Eiweiss = +13,7 / +100 %)', () => {
    const res = vergleich.lade(VON_A, BIS_A, VON_B, BIS_B, REFERENZ);
    expect(res.zeitraumA.tage).toBe(7);
    expect(res.zeitraumB.tage).toBe(7);

    // DGE-Zeile in der Anzeigeeinheit (Eiweiss: mg) - 13,7 g/Tag -> 13700
    const eiweiss = res.dgeZeilen.find((z) => z.name === 'Eiwei\u00df')!;
    expect(eiweiss.wertA).toBeCloseTo(13700, 9);
    expect(eiweiss.wertB).toBeCloseTo(27400, 9);
    expect(eiweiss.delta).toBeCloseTo(13700, 9);
    expect(eiweiss.deltaProzent).toBe(100);
  });

  it('Kategorien: Delta je Kategorie inkl. Essen-Eintraegen, Sortierung nach wertB absteigend', () => {
    const res = vergleich.lade(VON_A, BIS_A, VON_B, BIS_B, REFERENZ);

    const sport = res.kategorieZeilen.find((z) => z.name === 'Sport')!;
    expect(sport.wertA).toBe(150);
    expect(sport.wertB).toBe(60);
    expect(sport.delta).toBe(-90);
    expect(sport.deltaProzent).toBe(-60);

    // Kochen/Rezepte: 7 x 30 min Haferbrei (210) in A; in B + 30 min Lesen (240)
    const kochen = res.kategorieZeilen.find((z) => z.name === 'Kochen/Rezepte')!;
    expect(kochen.wertA).toBe(210);
    expect(kochen.wertB).toBe(240);
    expect(kochen.delta).toBe(30);
    expect(kochen.deltaProzent).toBeCloseTo(14.3, 9);

    // Sortierung nach wertB absteigend: Kochen/Rezepte (240) vor Sport (60)
    expect(res.kategorieZeilen[0]!.name).toBe('Kochen/Rezepte');
  });

  it('Gesamtsummen: Minuten und kcal-Verbrauch (Vorlagen-kcal/h)', () => {
    const res = vergleich.lade(VON_A, BIS_A, VON_B, BIS_B, REFERENZ);
    expect(res.gesamtMinuten.wertA).toBe(150 + 210);
    expect(res.gesamtMinuten.wertB).toBe(60 + 30 + 210);
    expect(res.gesamtKcalVerbrauch.wertA).toBe(1500);
    expect(res.gesamtKcalVerbrauch.wertB).toBe(600);
  });

  it('vergleichZeile: Kategorie nur in B (wertA 0) -> Prozentdelta null (kein stiller Fallback)', () => {
    expect(vergleichZeile('Nur in B', 0, 30).deltaProzent).toBeNull();
  });

  it('vergleichZeile: Prozentdelta null bei A = 0, Rundung auf 1 Nachkommastelle', () => {
    expect(vergleichZeile('x', 0, 30).deltaProzent).toBeNull();
    expect(vergleichZeile('x', 3, 4).deltaProzent).toBeCloseTo(33.3, 9);
    expect(vergleichZeile('x', 3, 2).deltaProzent).toBeCloseTo(-33.3, 9);
  });

  it('FA-800: ungueltiger Zeitraum B -> strukturierter Fehler, ViewModel-Hinweis statt Absturz', () => {
    expect(() => vergleich.lade(VON_A, BIS_A, VON_B, '2027-02-01', REFERENZ)).toThrowError();

    const res = viewModel.vergleiche(VON_A, BIS_A, VON_B, '2027-02-01', REFERENZ);
    expect(res.vergleich).toBeNull();
    expect(res.hinweis).toBe(
      'Zeitraum muss g\u00fcltig sein \u2013 bitte korrigieren (FA-800).',
    );
  });
});
