/**
 * Statistik (FA-600..603, TC-STAT-01..05): Zeitraum-Auswertung eines Profils -
 * Zeit + kcal je Kategorie (FA-603, NUR Vorlagen-kcal/h), DGE-Ampel der
 * taeglichen Zufuhr (FA-601/602), FA-800-Zeitraum-Fehler, FA-341-Hinweise bei
 * unvollstaendig erfassten Tagen und Profil-Folge der Datenquelle (frische
 * Treiber-Aufloesung, FA-852/TC-DBC-10).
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
import { Statistik, StatistikFehler } from '../../src/core/statistik/Statistik';
import { StatistikViewModel } from '../../src/view/statistik/StatistikViewModel';
import { Datenquelle } from '../../src/app/Datenquelle';
import { I18n } from '../../src/core/i18n/I18n';

let tmp: string;
let profile: NodeDriver;
let statistik: Statistik;
let viewModel: StatistikViewModel;
let kochenKategorie: number;
let sportKategorie: number;

const VON = '2027-01-01';
const BIS = '2027-01-07';
const REFERENZ = { altersgruppe: '25-51', geschlecht: 'maennlich' as const };

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-statistik-'));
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

  const hafer = new IngredientDao(profile).create({ name: 'Hafer (RB)', basis_einheit: 'g' });
  // Voller Katalog (FA-341-Testbasis): Eiwei\u00df 13,7 g/100 g, Rest 1 g/100 g, Alkohol 0.
  const rows = profile.all<{ id: number; name: string }>('SELECT id, name FROM nutrient');
  for (const n of rows) {
    const wert = n.name === 'Eiwei\u00df' ? 13_700_000 : n.name === 'Alkohol' ? 0 : 1_000_000;
    profile.run(
      'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) VALUES (?, ?, ?, ?)',
      [hafer, n.id, wert, 'test-fixture'],
    );
  }
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Statistik (FA-600..603)', () => {
  it('TC-STAT-01: Zeit + kcal je Kategorie (FA-603, nur Vorlagen-kcal/h, Sortierung nach Minuten)', () => {
    const dao = new ActivityDao(profile);
    profile.run(
      'INSERT INTO activity_template (titel, kategorie_id, dauer_min, kcal_pro_stunde) VALUES (?, ?, ?, ?)',
      ['Laufen (Vorlage)', sportKategorie, 60, 600],
    );
    const vorlage = profile.all<{ id: number }>(
      "SELECT id FROM activity_template WHERE titel = 'Laufen (Vorlage)'",
    )[0]!.id;

    // 60 min mit Vorlage (600 kcal/h -> 600 kcal) + 90 min zweite Instanz (900 kcal)
    dao.create({
      titel: 'Laufen',
      kategorie_id: sportKategorie,
      start: '2027-01-01T08:00',
      ende: '2027-01-01T09:00',
      vorlage_id: vorlage,
    });
    dao.create({
      titel: 'Laufen',
      kategorie_id: sportKategorie,
      start: '2027-01-03T09:00',
      ende: '2027-01-03T10:30',
      vorlage_id: vorlage,
    });
    // 60 min ohne Vorlage -> 0 kcal (FA-208: leer/0 = keine Kalorien)
    dao.create({
      titel: 'Lesen',
      kategorie_id: kochenKategorie,
      start: '2027-01-02T08:00',
      ende: '2027-01-02T09:00',
    });

    const res = statistik.lade(VON, BIS, REFERENZ);
    expect(res.tage).toBe(7);

    const sport = res.kategorien.find((k) => k.kategorie_id === sportKategorie)!;
    expect(sport.minuten).toBe(150);
    expect(sport.kcal_verbrauch).toBe(1500);

    const kochen = res.kategorien.find((k) => k.kategorie_id === kochenKategorie)!;
    expect(kochen.minuten).toBe(60);
    expect(kochen.kcal_verbrauch).toBe(0);

    // Absteigend nach Minuten: Sport (150) vor Kochen (60)
    expect(res.kategorien[0]!.kategorie_id).toBe(sportKategorie);
    expect(res.gesamtMinuten).toBe(210);
    expect(res.gesamtKcalVerbrauch).toBe(1500);
  });

  it('TC-STAT-02: DGE-Ampel der taeglichen Zufuhr (FA-601/602, Pflichtkern-Zeilen)', () => {
    const dao = new ActivityDao(profile);
    const hafer = profile.all<{ id: string }>(
      "SELECT id FROM ingredient WHERE name = 'Hafer (RB)'",
    )[0]!.id;
    // Taeglich 100 g Hafer vom 01. bis 07. -> 13,7 g Eiweiss je Tag
    dao.create(
      {
        titel: 'Haferbrei',
        typ: 'essen_zutat',
        kategorie_id: kochenKategorie,
        start: '2027-01-01T12:00',
        ende: '2027-01-01T12:30',
        ingredient_id: hafer,
        zutat_menge: 100,
        zutat_einheit: 'g',
      },
      [{ typ: 'intervall', intervall: 1, einheit: 'tage', startdatum: '2027-01-01' }],
    );

    const res = statistik.lade(VON, BIS, REFERENZ);
    expect(res.tage).toBe(7);

    const eiweiss = res.dge.zeilen.find((z) => z.nutrient_name === 'Eiwei\u00df')!;
    expect(eiweiss.intake_pro_tag).toBe(13_700);
    expect(eiweiss.empfohlen_tag).toBe(57_000);
    expect(eiweiss.status).toBe('unterhalb');
    // Pflichtkern (6 Naehrstoffe) ist in den Ampel-Zeilen vertreten
    expect(res.dge.zeilen.length).toBeGreaterThanOrEqual(6);
    expect(res.dge.altersgruppe).toBe('25-51');
  });

  it('TC-STAT-03: ungueltiger Zeitraum -> StatistikFehler, ViewModel-Hinweis FA-800', () => {
    expect(() => statistik.lade(BIS, VON, REFERENZ)).toThrowError(
      expect.objectContaining({ code: 'ZEITRAUM_UNGUELTIG' }),
    );
    const res = viewModel.lade(BIS, VON, REFERENZ);
    expect(res.ergebnis).toBeNull();
    expect(res.hinweis).toContain('FA-800');
  });

  it('TC-STAT-04: essen_zutat ohne Menge -> FA-341-Hinweis statt stiller 0', () => {
    const dao = new ActivityDao(profile);
    const hafer = profile.all<{ id: string }>(
      "SELECT id FROM ingredient WHERE name = 'Hafer (RB)'",
    )[0]!.id;
    dao.create({
      titel: 'Hafer ohne Menge',
      typ: 'essen_zutat',
      kategorie_id: kochenKategorie,
      start: '2027-01-05T12:00',
      ende: '2027-01-05T12:30',
      ingredient_id: hafer,
      zutat_menge: null,
      zutat_einheit: null,
    });

    const res = statistik.lade(VON, BIS, REFERENZ);
    expect(res.hinweise.length).toBeGreaterThan(0);
    expect(res.hinweise.join('\n')).toContain('FA-341');
  });

  it('TC-STAT-05: Datenquelle.statistik() folgt dem aktiven Profil (FA-852)', () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'q-'));
    const app = new NodeDriver(path.join(dir, 'app.db'));
    const quelle = new Datenquelle(app, {
      oeffneProfilDb: (pfad) => new NodeDriver(pfad),
      profilDatei: (id) => path.join(dir, `${id}.db`),
    });
    quelle.initialisieren();

    const treiber = quelle.profilTreiber();
    const sport = treiber.all<{ id: number }>(
      "SELECT id FROM category WHERE name = 'Sport'",
    )[0]!.id;
    new ActivityDao(treiber).create({
      titel: 'Radfahren',
      kategorie_id: sport,
      start: '2027-01-01T08:00',
      ende: '2027-01-01T09:30',
    });

    const zweit = quelle.anlegenProfil('Zweitprofil');
    const vmZweit = new StatistikViewModel(quelle.statistik(), new I18n('de'));
    expect(vmZweit.lade(VON, BIS, REFERENZ).ergebnis?.gesamtMinuten).toBe(0);

    // Zurueck zu p-1: Statistik loest den Treiber JEDESMAL frisch auf.
    quelle.wechseln(zweit.id);
    quelle.wechseln('p-1');
    const vm = new StatistikViewModel(quelle.statistik(), new I18n('de'));
    const res = vm.lade(VON, BIS, REFERENZ);
    expect(res.ergebnis).not.toBeNull();
    expect(res.ergebnis!.gesamtMinuten).toBe(90);
  });
});
