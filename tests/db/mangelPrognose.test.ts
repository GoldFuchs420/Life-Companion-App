import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import {
  MangelPrognose,
  pruefeFenster,
  FENSTER_STANDARD,
  FensterFehler,
  type PrognoseErgebnis,
} from '../../src/core/nutrition/MangelPrognose';
import { StockRepository } from '../../src/core/stock/StockRepository';

let tmp: string;
let profile: NodeDriver;
let prognose: MangelPrognose;
let kochenKategorie: number;

const VON = '2027-01-01';
const REFERENZ = { altersgruppe: '25-51', geschlecht: 'maennlich' as const };

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-feh-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  prognose = new MangelPrognose(profile);
  kochenKategorie = profile.all<{ id: number }>(
    "SELECT id FROM category WHERE name = 'Kochen/Rezepte'",
  )[0]!.id;

  profile.run(
    "INSERT INTO ingredient (id, name, basis_einheit) VALUES ('ing-oats', 'Haferflocken', 'g'), " +
    "('ing-hirse', 'Hirse', 'g'), ('ing-linsen', 'Linsen', 'g'), ('ing-quark', 'Quark', 'g')",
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
  einfuegen('ing-hirse', 'Eiwei\u00df', 11_000_000);
  einfuegen('ing-linsen', 'Eiwei\u00df', 24_000_000);
  einfuegen('ing-quark', 'Eiwei\u00df', 12_000_000);
  einfuegen('ing-quark', 'Wasser', 71_000_000);
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function legeEssenZutat(id: string, start: string, ingredientId: string, menge: number): void {
  profile.run(
    'INSERT INTO activity (id, titel, typ, kategorie_id, prioritaet, start, ende, ingredient_id, zutat_menge, zutat_einheit) ' +
    "VALUES (?, ?, 'essen_zutat', ?, 'verfuegbar', ?, ?, ?, ?, 'g')",
    [id, 'Zutat ' + id, kochenKategorie, start, start.slice(0, 10) + 'T08:30', ingredientId, menge],
  );
}

function zeileVon(ergebnis: PrognoseErgebnis, name: string) {
  return ergebnis.zeilen.find((z) => z.nutrient_name === name);
}

describe('MangelPrognose (FA-613/614, TC-FEH)', () => {
  it('TC-FEH-01: Standard-Fenster 14 Tage, Bedarf \u00d7 Fenster, leerer Plan = voller Mangel', () => {
    const res = prognose.prognose(VON, REFERENZ);
    expect(res.tage).toBe(FENSTER_STANDARD);
    expect(res.bis).toBe('2027-01-14');

    const eiweiss = zeileVon(res, 'Eiwei\u00df')!;
    expect(eiweiss.einheit).toBe('mg');
    expect(eiweiss.bedarf_fenster).toBe(57_000 * 14);
    expect(eiweiss.zufuhr_geplant).toBe(0);
    expect(eiweiss.mangel).toBe(57_000 * 14);
    expect(eiweiss.status).toBe('unterhalb');
    expect(res.lueckenTage).toHaveLength(14);
  });

  it('TC-FEH-02: Fenster-Grenzen 1 und 365 zugelassen, 0/366 abgelehnt mit Hinweis (FA-800)', () => {
    expect(pruefeFenster(1)).toBe(1);
    expect(pruefeFenster(365)).toBe(365);
    expect(prognose.prognose(VON, REFERENZ, 1).bis).toBe(VON);
    expect(() => prognose.prognose(VON, REFERENZ, 0)).toThrow(FensterFehler);
    expect(() => prognose.prognose(VON, REFERENZ, 366)).toThrow(FensterFehler);
    try {
      prognose.prognose(VON, REFERENZ, 366);
      expect.unreachable();
    } catch (e) {
      expect((e as FensterFehler).hinweis).toContain('365');
    }
  });

  it('TC-FEH-03: Bedarf \u00d7 Fenster - geplante Zufuhr inkl. Serien-Instanzen', () => {
    legeEssenZutat('f1', '2027-01-01', 'ing-oats', 500);
    profile.run(
      "INSERT INTO recurrence (aktivitaet_id, typ, intervall, einheit, startdatum) " +
      "VALUES ('f1', 'intervall', 2, 'tage', '2027-01-01')",
    );

    const res = prognose.prognose(VON, REFERENZ);
    // 7 Instanzen (01., 03., ..., 13.) je 500 g x 13,7 g/100 g = 68,5 g Eiwei\u00df
    const eiweiss = zeileVon(res, 'Eiwei\u00df')!;
    expect(eiweiss.zufuhr_geplant).toBe(479_500);
    expect(eiweiss.bedarf_fenster).toBe(798_000);
    expect(eiweiss.mangel).toBe(318_500);
    expect(eiweiss.deckung).toBeCloseTo(0.601, 2);
    expect(eiweiss.status).toBe('unterhalb');
  });

  it('TC-FEH-04: Vorschlagsreihenfolge vorr\u00e4tig \u2192 lokal \u2192 extern (FA-614)', () => {
    new StockRepository(profile).createPurchase(
      { datum: '2026-12-30' },
      [{ ingredient_id: 'ing-oats', menge: 2000, einheit: 'g' }],
    );

    const res = prognose.prognose(VON, REFERENZ);
    const vorschlaege = prognose.schliessungsVorschlaege(res);
    expect(vorschlaege.length).toBeGreaterThan(0);
    expect(vorschlaege.every((v) => v.mangel > 0)).toBe(true);

    const eiweiss = vorschlaege.find((v) => v.nutrient_name === 'Eiwei\u00df')!;
    const origins = eiweiss.kandidaten.map((k) => k.origin);
    expect(origins[0]).toBe('vorraetig');
    expect(origins.at(-1)).toBe('extern');
    expect(eiweiss.kandidaten[0]).toMatchObject({ origin: 'vorraetig', name: 'Haferflocken', menge_basis: 2000 });
    const erstesLokal = eiweiss.kandidaten.find((k) => k.origin === 'lokal')!;
    expect(erstesLokal.name).toBe('Hirse');
    expect(erstesLokal.menge_basis).toBeNull();
    expect(eiweiss.kandidaten.at(-1)!.hinweis).toContain('FA-507');
  });

  it('TC-FEH-04b: ohne Mangel keine Vorschlaege', () => {
    const leer = { von: VON, bis: VON, tage: 14, zeilen: [], lueckenTage: [], unvollstaendigeTage: [], fehlendeNutrientwerte: [] };
    expect(prognose.schliessungsVorschlaege(leer as unknown as PrognoseErgebnis)).toEqual([]);
  });

  it('TC-FEH-06: Luecken-Tage gekennzeichnet; unvollstaendig erfasste Tage werden nicht als 0 verrechnet (FA-341)', () => {
    const res = prognose.prognose(VON, REFERENZ);
    expect(res.lueckenTage).not.toContain('2027-01-01');
    expect(res.lueckenTage).toContain('2027-01-02');
    expect(res.lueckenTage).toHaveLength(7);

    profile.run(
      "INSERT INTO ingredient (id, name, basis_einheit) VALUES ('ing-leer', 'Ohne Daten', 'g')",
    );
    legeEssenZutat('f2', '2027-01-02', 'ing-leer', 100);
    const res2 = prognose.prognose(VON, REFERENZ);
    expect(res2.unvollstaendigeTage).toContain('2027-01-02');
    expect(res2.fehlendeNutrientwerte.length).toBeGreaterThan(0);
    // Zufuhr bleibt unveraendert (479 500 mg) – fehlende Daten sind kein stiller Null-Fallback
    expect(zeileVon(res2, 'Eiwei\u00df')!.zufuhr_geplant).toBe(479_500);
  });
});
