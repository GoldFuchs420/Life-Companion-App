/**
 * EnergieBilanz (FA-611, Issue #119, TC-ENE2): Grundumsatz (Mifflin-St-Jeor
 * aus Gewicht/Groesse/Alter/Geschlecht) x PAL-Faktor als Gesamtumsatz, Bilanz
 * gegen die Zufuhr (FA-610: alle Essen-Instanzen x Portionen, Atwater
 * abgeleitet FA-329). FA-800: fehlende Profilwerte/'divers'/unbekanntes Level
 * -> null + Hinweis (kein stiller Fallback); FA-341: unvollstaendig erfasste
 * Tage -> Zufuhr null + Hinweis statt stiller 0.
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
import { ActivityDao } from '../../src/core/dao/ActivityDao';
import {
  EnergieBilanz,
  grundumsatz,
  palFaktor,
} from '../../src/core/nutrition/EnergieBilanz';

const HEUTE = new Date('2026-01-01T12:00:00');
const KOCHE = 'Kochen/Rezepte';

let tmp: string;
let profile: NodeDriver;
let bilanz: EnergieBilanz;
let haferId: string;
let kochenKategorie: number;

/** Voller Katalog: Eiweiss 13,7 g/100 g (ug-normiert), Rest 1 g/100 g, Alkohol 0. */
function fuelleKatalog(ingredientId: string): void {
  const rows = profile.all<{ id: number; name: string }>('SELECT id, name FROM nutrient');
  for (const n of rows) {
    const wert = n.name === 'Eiwei\u00df' ? 13_700_000 : n.name === 'Alkohol' ? 0 : 1_000_000;
    profile.run(
      'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) VALUES (?, ?, ?, ?)',
      [ingredientId, n.id, wert, 'test-fixture'],
    );
  }
}

/** Profil-Zeile schreiben (Tabelle ist nach dem Seed leer). */
function schreibeProfil(
  db: NodeDriver,
  felder: { geschlecht?: string; level?: string; groesse?: number | null } = {},
): void {
  db.run(
    'INSERT INTO profile (id, name, geburtsdatum, geschlecht, gewicht_kg, groesse_cm, aktivitaetslevel) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET geburtsdatum = excluded.geburtsdatum, ' +
      'geschlecht = excluded.geschlecht, gewicht_kg = excluded.gewicht_kg, groesse_cm = excluded.groesse_cm, ' +
      'aktivitaetslevel = excluded.aktivitaetslevel',
    [
      'p-1',
      'Test',
      '1996-01-01',
      felder.geschlecht ?? 'maennlich',
      70,
      felder.groesse === undefined ? 175 : felder.groesse,
      felder.level ?? 'moderat',
    ],
  );
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-energiebilanz-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  bilanz = new EnergieBilanz(profile);
  schreibeProfil(profile);
  kochenKategorie = profile.all<{ id: number }>(
    "SELECT id FROM category WHERE name = '" + KOCHE + "'",
  )[0]!.id;

  haferId = new IngredientDao(profile).create({ name: 'Hafer (EB)', basis_einheit: 'g' });
  fuelleKatalog(haferId);
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Grundumsatz (Mifflin-St-Jeor)', () => {
  it('maennlich 70 kg/175 cm/30 J -> 1648,8 kcal; weiblich -> 1482,8 kcal', () => {
    expect(grundumsatz({ gewicht_kg: 70, groesse_cm: 175, alter: 30, geschlecht: 'maennlich' })).toBe(1648.8);
    expect(grundumsatz({ gewicht_kg: 70, groesse_cm: 175, alter: 30, geschlecht: 'weiblich' })).toBe(1482.8);
  });

  it('FA-800: divers ohne Referenz, fehlende/ungueltige Werte -> null (kein stiller Fallback)', () => {
    expect(grundumsatz({ gewicht_kg: 70, groesse_cm: 175, alter: 30, geschlecht: 'divers' })).toBeNull();
    expect(grundumsatz({ gewicht_kg: 70, groesse_cm: null, alter: 30, geschlecht: 'maennlich' })).toBeNull();
    expect(grundumsatz({ gewicht_kg: 0, groesse_cm: 175, alter: 30, geschlecht: 'maennlich' })).toBeNull();
    expect(grundumsatz({ gewicht_kg: 70, groesse_cm: 175, alter: null, geschlecht: 'maennlich' })).toBeNull();
  });
});

describe('palFaktor', () => {
  it('K-Defaults; Trim/Lowercase toleriert; unbekannt -> null (FA-800)', () => {
    expect(palFaktor('moderat')).toBe(1.55);
    expect(palFaktor(' MODERAT ')).toBe(1.55);
    expect(palFaktor('sehr_aktiv')).toBe(1.9);
    expect(palFaktor('sportlich')).toBeNull();
  });
});

describe('EnergieBilanz.bilanz (FA-611)', () => {
  it('ein Tag mit 100 g Zutat: Atwater-Zufuhr 69,8 kcal, Gesamtumsatz 2555,6 kcal, Bilanz -2485,8', () => {
    new ActivityDao(profile).create({
      titel: 'Haferfruehstueck',
      typ: 'essen_zutat',
      kategorie_id: kochenKategorie,
      start: '2027-02-01T12:00',
      ende: '2027-02-01T12:30',
      ingredient_id: haferId,
      zutat_menge: 100,
      zutat_einheit: 'g',
    });
    const res = bilanz.bilanz('2027-02-01', '2027-02-01', HEUTE);
    expect(res.tage).toBe(1);
    expect(res.grundumsatz_kcal).toBe(1648.8);
    expect(res.pal).toBe(1.55);
    expect(res.gesamtumsatz_kcal).toBe(2555.6);
    expect(res.gesamtumsatz_zeitraum_kcal).toBe(2555.6);
    // Atwater: E 13,7x4 + KH 1x4 + F 1x9 + Faser 1x2 = 69,8 kcal/100 g
    expect(res.zufuhr_kcal).toBe(69.8);
    expect(res.bilanz_kcal).toBe(-2485.8);
    expect(res.unvollstaendigeTage).toEqual([]);
    expect(res.hinweise).toEqual([]);
  });

  it('zwei Tage: Gesamtumsatz-Zeitraum = pro Tag x 2 (anzahlTage inklusive)', () => {
    new ActivityDao(profile).create({
      titel: 'Abendbrot',
      typ: 'essen_zutat',
      kategorie_id: kochenKategorie,
      start: '2027-05-02T19:00',
      ende: '2027-05-02T19:20',
      ingredient_id: haferId,
      zutat_menge: 100,
      zutat_einheit: 'g',
    });
    const res = bilanz.bilanz('2027-05-01', '2027-05-02', HEUTE);
    expect(res.tage).toBe(2);
    expect(res.gesamtumsatz_zeitraum_kcal).toBe(5111.2);
    expect(res.zufuhr_kcal).toBe(69.8);
  });

  it('FA-610: essen_rezept mit 2 Portionen verdoppelt die Zufuhr (69,8 -> 139,6 kcal)', () => {
    const rezeptId = new RecipeDao(profile).create(
      { titel: 'Haferbrei (EB)', typ: 'sonstiges' },
      [],
      [{ ingredient_id: haferId, menge: 100, einheit: 'g' }],
    );
    new ActivityDao(profile).create({
      titel: 'Haferbrei x2',
      typ: 'essen_rezept',
      kategorie_id: kochenKategorie,
      start: '2027-04-01T12:00',
      ende: '2027-04-01T12:30',
      rezept_id: rezeptId,
      portionen: 2,
    });
    const res = bilanz.bilanz('2027-04-01', '2027-04-01', HEUTE);
    expect(res.zufuhr_kcal).toBe(139.6);
    expect(res.bilanz_kcal).toBe(-2416);
  });

  it('FA-341: essen_zutat ohne Menge -> Zufuhr null + Hinweis, nicht still 0', () => {
    new ActivityDao(profile).create({
      titel: 'Ohne Menge',
      typ: 'essen_zutat',
      kategorie_id: kochenKategorie,
      start: '2027-03-01T12:00',
      ende: '2027-03-01T12:30',
      ingredient_id: haferId,
      zutat_menge: null,
      zutat_einheit: null,
    });
    const res = bilanz.bilanz('2027-03-01', '2027-03-01', HEUTE);
    expect(res.zufuhr_kcal).toBeNull();
    expect(res.bilanz_kcal).toBeNull();
    expect(res.unvollstaendigeTage).toContain('2027-03-01');
    expect(res.hinweise.some((h) => h.includes('FA-341'))).toBe(true);
  });

  it('FA-800: ohne Profil-Zeile -> Grundumsatz null + Hinweis', () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'leer-'));
    const leer = new NodeDriver(path.join(dir, 'p.db'));
    applyMigrations(leer, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
    applySeeds(leer, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
    const res = new EnergieBilanz(leer).bilanz('2027-02-01', '2027-02-01', HEUTE);
    expect(res.grundumsatz_kcal).toBeNull();
    expect(res.gesamtumsatz_kcal).toBeNull();
    expect(res.hinweise.some((h) => h.includes('Kein Profil'))).toBe(true);
    leer.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('FA-800: divers-Profil -> Grundumsatz null + kenntlicher Hinweis', () => {
    schreibeProfil(profile, { geschlecht: 'divers' });
    const res = bilanz.bilanz('2027-02-01', '2027-02-01', HEUTE);
    expect(res.grundumsatz_kcal).toBeNull();
    expect(res.gesamtumsatz_kcal).toBeNull();
    expect(res.hinweise.some((h) => h.includes('divers'))).toBe(true);
    schreibeProfil(profile, { geschlecht: 'maennlich' });
  });

  it('FA-800: unbekanntes Aktivitaetslevel -> PAL null, Gesamtumsatz null + Hinweis', () => {
    schreibeProfil(profile, { level: 'sportlich' });
    const res = bilanz.bilanz('2027-02-01', '2027-02-01', HEUTE);
    expect(res.pal).toBeNull();
    expect(res.gesamtumsatz_kcal).toBeNull();
    expect(res.gesamtumsatz_zeitraum_kcal).toBeNull();
    expect(res.bilanz_kcal).toBeNull();
    expect(res.hinweise.some((h) => h.includes('sportlich'))).toBe(true);
    expect(res.zufuhr_kcal).toBe(69.8); // Zufuhr unabhaengig berechnet
    schreibeProfil(profile, { level: 'moderat' });
  });
});
