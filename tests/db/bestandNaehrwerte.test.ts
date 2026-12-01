/**
 * BestandNaehrwerte (FA-402, Issue #94): pro Bestandsposten die Pflichtkern-
 * Naehrwerte auf die Restmenge skaliert (intern ug-normiert pro 100 g/ml,
 * Anzeige = wert / normfaktor). Fehlt das Naehrwertprofil (Pflichtkern-
 * Luecken) -> profilVollstaendig = false + fehlende Namen (FA-800-Basis).
 * MHD-Kennzeichnung folgt FA-404 (Vorwarnung 3 Tage, ohne MHD keine Warnung).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { IngredientDao } from '../../src/core/dao/IngredientDao';
import { StockRepository } from '../../src/core/stock/StockRepository';
import { BestandNaehrwerte } from '../../src/core/stock/BestandNaehrwerte';

const HEUTE = '2026-02-10';

let tmp: string;
let profile: NodeDriver;
let stock: StockRepository;
let liste: BestandNaehrwerte;

/** Voller Pflichtkern: Eiweiss 13,7 g/100 g (ug-normiert), Rest 1 g/100 g, Alkohol 0. */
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

function erzeugeZutat(name: string, mitProfil: boolean): string {
  new IngredientDao(profile).create({ name, basis_einheit: 'g' });
  const id = profile.all<{ id: string }>('SELECT id FROM ingredient WHERE name = ?', [name])[0]!.id;
  if (mitProfil) fuelleKatalog(id);
  return id;
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-bestandnaehrwerte-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  stock = new StockRepository(profile);
  liste = new BestandNaehrwerte(profile);
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('BestandNaehrwerte (FA-402)', () => {
  it('Posten mit vollstaendigem Profil: Pflichtkern auf die Restmenge skaliert (FIFO)', () => {
    const haferId = erzeugeZutat('Hafer (D)', true);
    stock.createPurchase({ datum: '2026-01-05' }, [{ ingredient_id: haferId, menge: 100, einheit: 'g', mhd: '2026-06-01' }]);

    const res = liste.liste(HEUTE);
    expect(res).toHaveLength(1);
    const posten = res[0]!;
    expect(posten.name).toBe('Hafer (D)');
    expect(posten.rest).toBeCloseTo(100, 6);
    expect(posten.einheit).toBe('g');
    expect(posten.profilVollstaendig).toBe(true);
    expect(posten.fehlendePflichtkern).toHaveLength(0);
    expect(posten.mhd_art).toBe('ok');

    // Eiweiss: 13,7 g/100 g -> Anzeigeeinheit mg (Faktor 1000): 100 g Rest -> 13 700 mg
    const eiweiss = posten.naehrwerte.find((n) => n.name === 'Eiwei\u00df')!;
    expect(eiweiss.wert).toBeCloseTo(13_700, 3);
    expect(eiweiss.einheit).toBe('mg');

    // FIFO-Verbrauch 30 g -> Rest 70 g -> 9 590 mg Eiweiss
    stock.verbrauche(haferId, 30, '2026-02-01');
    const nach = liste.liste(HEUTE)[0]!;
    expect(nach.rest).toBeCloseTo(70, 6);
    const eiweissNach = nach.naehrwerte.find((n) => n.name === 'Eiwei\u00df')!;
    expect(eiweissNach.wert).toBeCloseTo(9_590, 3);
  });

  it('Zutat ohne Naehrwertprofil: profilVollstaendig false, fehlende Pflichtkern-Namen (FA-800)', () => {
    const ohneId = erzeugeZutat('Ohne Profil (D)', false);
    stock.createPurchase({ datum: '2026-01-06' }, [{ ingredient_id: ohneId, menge: 250, einheit: 'g' }]);

    const posten = liste.liste(HEUTE).find((p) => p.ingredient_id === ohneId)!;
    expect(posten.profilVollstaendig).toBe(false);
    expect(posten.naehrwerte).toHaveLength(0);
    // 6 Pflichtkern-Namen als FA-800-Hinweisbasis (Eiwei\u00df, Fett, Kohlenhydrate, Zucker, Ballaststoffe, Wasser)
    expect(posten.fehlendePflichtkern).toHaveLength(6);
    expect(posten.fehlendePflichtkern).toContain('Eiwei\u00df');
    expect(posten.fehlendePflichtkern).toContain('Wasser');
  });

  it('MHD-Kennzeichnung je Posten: abgelaufen / laeuft_bald_ab / ok / null (FA-404)', () => {
    const altId = erzeugeZutat('Alt (D)', true);
    const baldId = erzeugeZutat('Bald (D)', true);
    const frischId = erzeugeZutat('Frisch (D)', true);
    const ohneMhdId = erzeugeZutat('Ohne MHD (D)', true);
    stock.createPurchase({ datum: '2026-01-10' }, [{ ingredient_id: altId, menge: 100, einheit: 'g', mhd: '2020-01-01' }]);
    stock.createPurchase({ datum: '2026-01-11' }, [{ ingredient_id: baldId, menge: 100, einheit: 'g', mhd: '2026-02-12' }]);
    stock.createPurchase({ datum: '2026-01-12' }, [{ ingredient_id: frischId, menge: 100, einheit: 'g', mhd: '2026-03-01' }]);
    stock.createPurchase({ datum: '2026-01-13' }, [{ ingredient_id: ohneMhdId, menge: 100, einheit: 'g', mhd: null }]);

    const postenVon = (id: string) => liste.liste(HEUTE).find((p) => p.ingredient_id === id)!;
    expect(postenVon(altId).mhd_art).toBe('abgelaufen');
    expect(postenVon(baldId).mhd_art).toBe('laeuft_bald_ab'); // HEUTE + 2 <= Vorwarnung 3 Tage
    expect(postenVon(frischId).mhd_art).toBe('ok');
    expect(postenVon(ohneMhdId).mhd_art).toBeNull();
    expect(postenVon(ohneMhdId).mhd).toBeNull();
  });

  it('Leerer Bestand -> []; voll verbrauchter Posten (rest 0) erscheint nicht', () => {
    const leerId = erzeugeZutat('Leer (D)', true);
    // Ohne Einkaufsposten kein Bestand
    expect(liste.liste(HEUTE).find((p) => p.ingredient_id === leerId)).toBeUndefined();

    stock.createPurchase({ datum: '2026-01-20' }, [{ ingredient_id: leerId, menge: 100, einheit: 'g' }]);
    stock.verbrauche(leerId, 100, '2026-01-21');
    expect(liste.liste(HEUTE).find((p) => p.ingredient_id === leerId)).toBeUndefined();
  });
});
