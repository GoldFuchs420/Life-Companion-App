/**
 * FA-362-Finish-Tests: Schliessungs-Vorschlaege der Mangel-Prognose im
 * Rezeptbuch tagesweise (RezeptbuchViewModel-Schicht):
 * - Vorschlaege zum geladenen Zeitraum (vorraetig -> lokal -> extern),
 * - Tap uebernimmt fuer GENAU diesen Tag (essen_zutat, Start <tag>T12:00)
 *   und der Eintrag erscheint sofort im Rezeptbuch,
 * - FA-800: externer Kandidat -> Hinweis statt Absturz; ohne MangelPrognose/
 *   ohne Referenz keine Vorschlaege und kein Fehler.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { MangelPrognose, type SchliessungsVorschlag } from '../../src/core/nutrition/MangelPrognose';
import { StockRepository } from '../../src/core/stock/StockRepository';
import { Rezeptbuch } from '../../src/core/rezeptbuch/Rezeptbuch';
import { RezeptbuchViewModel } from '../../src/view/rezeptbuch/RezeptbuchViewModel';
import { I18n } from '../../src/core/i18n/I18n';

let tmp: string;
let profile: NodeDriver;
let prognose: MangelPrognose;
let rezeptbuch: Rezeptbuch;
let viewModel: RezeptbuchViewModel;
let viewModelOhneMangel: RezeptbuchViewModel;
let kochenKategorie: number;

const VON = '2027-01-01';
const REFERENZ = { altersgruppe: '25-51', geschlecht: 'maennlich' as const };
const TAG = '2027-01-05';

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-rb362-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  prognose = new MangelPrognose(profile);
  rezeptbuch = new Rezeptbuch(profile);
  viewModel = new RezeptbuchViewModel(rezeptbuch, new I18n('de'), prognose);
  viewModelOhneMangel = new RezeptbuchViewModel(rezeptbuch, new I18n('de'));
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
  const liste = viewModel.vorschlaege(VON, 14, REFERENZ).vorschlaege;
  return liste.find((v) => v.nutrient_name === 'Eiwei\u00df')!;
}

describe('FA-362: Mangel-Vorschlaege im Rezeptbuch tagesweise', () => {
  it('TC-RB362-01: Vorschlaege zum Zeitraum, Reihenfolge vorraetig -> lokal -> extern', () => {
    const vorschlag = eiweissVorschlaege();
    expect(vorschlag).toBeTruthy();
    expect(vorschlag.kandidaten[0]!.origin).toBe('vorraetig');
    expect(vorschlag.kandidaten[0]!.name).toBe('Haferflocken');
    expect(vorschlag.kandidaten[1]!.origin).toBe('lokal');
    expect(vorschlag.kandidaten[vorschlag.kandidaten.length - 1]!.origin).toBe('extern');
  });

  it('TC-RB362-02: Tap uebernimmt fuer GENAU diesen Tag; Eintrag erscheint im Rezeptbuch', () => {
    const kandidat = eiweissVorschlaege().kandidaten[0]!;
    const res = viewModel.uebernehmen(kandidat, kochenKategorie, TAG);
    expect(res.hinweis).toBeNull();
    expect(res.aktivitaet_id).toBeTruthy();

    const zeile = profile.all<{ typ: string; start: string; ende: string; zutat_menge: number }>(
      'SELECT typ, start, ende, zutat_menge FROM activity WHERE id = ?',
      [res.aktivitaet_id!],
    )[0]!;
    expect(zeile.typ).toBe('essen_zutat');
    expect(zeile.start).toBe(`${TAG}T12:00`);
    expect(zeile.ende).toBe(`${TAG}T12:30`);
    expect(zeile.zutat_menge).toBe(100);

    // FA-362: der Eintrag erscheint sofort im Rezeptbuch auf genau diesem Tag.
    const buch = rezeptbuch.tage(TAG, 1, REFERENZ);
    expect(buch.tagesListe[0]!.eintraege).toHaveLength(1);
    expect(buch.tagesListe[0]!.eintraege[0]!.titel).toBe('Haferflocken');
    expect(buch.tagesListe[0]!.luecke).toBe(false);
  });

  it('TC-RB362-03: Tap auf anderen Tag legt den Eintrag auf diesem Tag an', () => {
    const kandidat = eiweissVorschlaege().kandidaten[1]!; // lokal (Quark)
    const tag2 = '2027-01-09';
    const res = viewModel.uebernehmen(kandidat, kochenKategorie, tag2);
    expect(res.aktivitaet_id).toBeTruthy();
    const zeile = profile.all<{ start: string }>(
      'SELECT start FROM activity WHERE id = ?',
      [res.aktivitaet_id!],
    )[0]!;
    expect(zeile.start).toBe(`${tag2}T12:00`);
  });

  it('TC-RB362-04: externer Kandidat -> FA-800-Hinweis statt Absturz (FA-507)', () => {
    const kandidat = eiweissVorschlaege().kandidaten.find((k) => k.origin === 'extern')!;
    const res = viewModel.uebernehmen(kandidat, kochenKategorie, TAG);
    expect(res.aktivitaet_id).toBeNull();
    expect(res.hinweis).toBe(new I18n('de').t('fehler_mangel_extern'));
  });

  it('TC-RB362-05: ohne MangelPrognose/ohne Referenz keine Vorschlaege, kein Fehler', () => {
    expect(viewModelOhneMangel.vorschlaege(VON, 14, REFERENZ).vorschlaege).toEqual([]);
    expect(viewModel.vorschlaege(VON, 14, undefined).vorschlaege).toEqual([]);
    // Uebernahme ohne Mangel-Modul: FA-800-Hinweis statt Absturz.
    const res = viewModelOhneMangel.uebernehmen(
      { origin: 'lokal', ingredient_id: 'ing-quark', name: 'Quark', menge_basis: null, hinweis: null },
      kochenKategorie,
      TAG,
    );
    expect(res.aktivitaet_id).toBeNull();
    expect(res.hinweis).toBe(new I18n('de').t('fehler_mangel_allgemein'));
  });

  it('TC-RB362-06: unbekannte Zutat -> FA-800-Hinweis ZUTAT_UNBEKANNT', () => {
    const res = viewModel.uebernehmen(
      { origin: 'lokal', ingredient_id: 'unbekannt', name: 'X', menge_basis: null, hinweis: null },
      kochenKategorie,
      TAG,
    );
    expect(res.aktivitaet_id).toBeNull();
    expect(res.hinweis).toBe(new I18n('de').t('fehler_mangel_zutat'));
  });
});
