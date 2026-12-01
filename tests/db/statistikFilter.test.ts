/**
 * Statistik Kategorie-Filter (FA-612, Issue #120): dieselbe Filter-Chip-Logik
 * wie FA-214 in den Statistiken (Zeitraum x Kategorie) - die gewaehlte
 * Kategorie wird als gefilterteKategorieId gemeldet und im UI ausgegraut,
 * ALLE Zeilen und Summen bleiben vollstaendig (nicht entfernt); ohne Filter
 * bleibt gefilterteKategorieId null. FA-800: Filterfehler aendern nichts.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { ActivityDao } from '../../src/core/dao/ActivityDao';
import { Statistik } from '../../src/core/statistik/Statistik';
import { StatistikViewModel } from '../../src/view/statistik/StatistikViewModel';
import { I18n } from '../../src/core/i18n/I18n';

let tmp: string;
let profile: NodeDriver;
let statistik: Statistik;
let viewModel: StatistikViewModel;
let kochenKategorie: number;
let sportKategorie: number;

const VON = '2027-04-01';
const BIS = '2027-04-07';
const REFERENZ = { altersgruppe: '25-51', geschlecht: 'maennlich' as const };

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-statistikfilter-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  statistik = new Statistik(profile);
  viewModel = new StatistikViewModel(statistik, new I18n('de'));
  kochenKategorie = profile.all<{ id: number }>(
    "SELECT id FROM category WHERE name = 'Kochen/Rezepte'",
  )[0]!.id;
  sportKategorie = profile.all<{ id: number }>(
    "SELECT id FROM category WHERE name = 'Sport'",
  )[0]!.id;

  const dao = new ActivityDao(profile);
  dao.create({
    titel: 'Laufen (F)',
    kategorie_id: sportKategorie,
    start: '2027-04-02T08:00',
    ende: '2027-04-02T09:00',
  });
  dao.create({
    titel: 'Lesen (F)',
    kategorie_id: kochenKategorie,
    start: '2027-04-03T08:00',
    ende: '2027-04-03T08:30',
  });
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Statistik Kategorie-Filter (FA-612)', () => {
  it('ohne Filter: gefilterteKategorieId null, vollstaendige Summen', () => {
    const res = statistik.lade(VON, BIS, REFERENZ);
    expect(res.gefilterteKategorieId).toBeNull();
    expect(res.gesamtMinuten).toBe(90);
    expect(res.kategorien).toHaveLength(2);
  });

  it('mit Filter Sport: gefilterteKategorieId gesetzt, Summen bleiben vollstaendig (FA-214)', () => {
    const res = statistik.lade(VON, BIS, REFERENZ, { kategorie_id: sportKategorie });
    expect(res.gefilterteKategorieId).toBe(sportKategorie);

    // FA-214: nichts entfernt - beide Kategorien erscheinen mit vollstaendigen Werten
    expect(res.kategorien).toHaveLength(2);
    const sport = res.kategorien.find((k) => k.kategorie_id === sportKategorie)!;
    const kochen = res.kategorien.find((k) => k.kategorie_id === kochenKategorie)!;
    expect(sport.minuten).toBe(60);
    expect(kochen.minuten).toBe(30);
    expect(res.gesamtMinuten).toBe(90);
  });

  it('mit Filter Kochen/Rezepte: Markierung folgt der Auswahl, Summen identisch', () => {
    const ohne = statistik.lade(VON, BIS, REFERENZ);
    const mit = statistik.lade(VON, BIS, REFERENZ, { kategorie_id: kochenKategorie });
    expect(mit.gefilterteKategorieId).toBe(kochenKategorie);
    expect(mit.gesamtMinuten).toBe(ohne.gesamtMinuten);
    expect(mit.dge.zeilen).toEqual(ohne.dge.zeilen);
  });

  it('ViewModel reicht den Filter durch (FA-800: Fehler weiterhin als Hinweis)', () => {
    const ok = viewModel.lade(VON, BIS, REFERENZ, { kategorie_id: sportKategorie });
    expect(ok.ergebnis?.gefilterteKategorieId).toBe(sportKategorie);
    expect(ok.hinweis).toBeNull();

    const fehler = viewModel.lade(VON, '2027-03-01', REFERENZ, { kategorie_id: sportKategorie });
    expect(fehler.ergebnis).toBeNull();
    expect(fehler.hinweis).toContain('FA-800');
  });
});
