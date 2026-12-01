/**
 * Einkaufsplanung (FA-406/407, TC-EIN-01..05): Fehlbestandsliste (Einkaufs-
 * zettel) aus Bedarf der geplanten Rezepte im Zeitraum (inkl. Serien-Instanzen
 * FA-213, Rohmengen g/ml FA-333) gegen den FIFO-Bestand (FA-401); offene
 * Rezeptzeilen kenntlich (FA-334/FA-305), Uebernahme als Einkauf (FA-400/407)
 * mit optionalem Markt aus der Historie (FA-408); FA-800-Zeitraum-Fehler und
 * Profil-Folge der Datenquelle (FA-852).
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
import { StockRepository } from '../../src/core/stock/StockRepository';
import { Einkaufsplanung, EinkaufsplanFehler } from '../../src/core/einkauf/Einkaufsplanung';
import { EinkaufsplanungViewModel } from '../../src/view/einkauf/EinkaufsplanungViewModel';
import { Datenquelle } from '../../src/app/Datenquelle';
import { I18n } from '../../src/core/i18n/I18n';

let tmp: string;
let profile: NodeDriver;
let planung: Einkaufsplanung;
let viewModel: EinkaufsplanungViewModel;
let hafer: string;
let milch: string;
let salz: string;
let rezeptId: string;

const VON = '2027-01-01';
const BIS = '2027-01-07';

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-einkauf-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  planung = new Einkaufsplanung(profile);
  viewModel = new EinkaufsplanungViewModel(planung, new I18n('de'));

  const ingredients = new IngredientDao(profile);
  hafer = ingredients.create({ name: 'Haferflocken (E)', basis_einheit: 'g' });
  milch = ingredients.create({ name: 'Milch (E)', basis_einheit: 'ml' });
  salz = ingredients.create({ name: 'Salz (E)', basis_einheit: 'g' });

  const recipes = new RecipeDao(profile);
  rezeptId = recipes.create(
    { titel: 'Haferbrei (E)' },
    [{ titel: 'Kochen', dauer_min: 10 }],
    [
      { ingredient_id: hafer, menge: 100, einheit: 'g' },
      { ingredient_id: milch, menge: 200, einheit: 'ml' },
    ],
  );
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Einkaufsplanung (FA-406/407)', () => {
  it('TC-EIN-01: Bedarf (Rezept x Portionen) minus Bestand -> Fehlbestandsliste', () => {
    // Bestand: 300 g Hafer vor dem Zeitraum gekauft
    const stock = new StockRepository(profile);
    stock.createPurchase(
      { datum: '2026-12-20' },
      [{ ingredient_id: hafer, menge: 300, einheit: 'g' }],
    );

    const dao = new ActivityDao(profile);
    // 1 Instanz x 2 Portionen -> Bedarf 200 g Hafer + 400 ml Milch
    dao.create({
      titel: 'Haferbrei (E)',
      typ: 'essen_rezept',
      kategorie_id: 1,
      start: '2027-01-01T12:00',
      ende: '2027-01-01T12:30',
      rezept_id: rezeptId,
      portionen: 2,
    });

    const res = planung.fehlbestand(VON, BIS);
    // Hafer: Bedarf 200 g <= Bestand 300 g -> kein Posten
    expect(res.positionen.find((p) => p.ingredient_id === hafer)).toBeUndefined();
    // Milch: Bedarf 400 ml, kein Bestand -> voller Fehlbestand
    const milchPos = res.positionen.find((p) => p.ingredient_id === milch)!;
    expect(milchPos.bedarf_basis).toBe(400);
    expect(milchPos.bestand_basis).toBe(0);
    expect(milchPos.fehlt_basis).toBe(400);
    expect(milchPos.einheit).toBe('ml');
    expect(res.offeneZeilen).toEqual([]);
    expect(res.unvollstaendig).toEqual([]);
  });

  it('TC-EIN-02: Serie alle 2 Tage (FA-213) multipliziert den Bedarf korrekt', () => {
    const dao = new ActivityDao(profile);
    // Start 02., Serie alle 2 Tage -> Instanzen am 02./04./06. = 3 im Fenster
    dao.create(
      {
        titel: 'Haferbrei Serie (E)',
        typ: 'essen_rezept',
        kategorie_id: 1,
        start: '2027-01-02T08:00',
        ende: '2027-01-02T08:30',
        rezept_id: rezeptId,
        portionen: 1,
      },
      [{ typ: 'intervall', intervall: 2, einheit: 'tage', startdatum: '2027-01-02' }],
    );

    const res = planung.fehlbestand(VON, BIS);
    // Hafer: Bedarf 200 (01., 2 Portionen) + 3 x 100 = 500 g; Bestand 300 -> fehlt 200
    const haferPos = res.positionen.find((p) => p.ingredient_id === hafer)!;
    expect(haferPos.bedarf_basis).toBe(500);
    expect(haferPos.bestand_basis).toBe(300);
    expect(haferPos.fehlt_basis).toBe(200);
    // Milch: 400 + 3 x 200 = 1000 ml
    expect(res.positionen.find((p) => p.ingredient_id === milch)!.bedarf_basis).toBe(1000);
    // Sortiert nach Zutatenname: Haferflocken vor Milch
    expect(res.positionen[0]!.ingredient_id).toBe(hafer);
  });

  it('TC-EIN-03: nicht umrechenbare Rezeptzeile kenntlich (FA-334/FA-305), nicht still als 0', () => {
    const recipes = new RecipeDao(profile);
    const wuerzId = recipes.create(
      { titel: 'Wuerzkreation (E)' },
      [{ titel: 'Wuerzen', dauer_min: 5 }],
      [
        { ingredient_id: hafer, menge: 50, einheit: 'g' },
        // TL ohne Override/Dichte -> menge_basis null (Seed: default_g_faktor_ml NULL)
        { ingredient_id: salz, menge: 2, einheit: 'TL' },
      ],
    );
    const dao = new ActivityDao(profile);
    dao.create({
      titel: 'Wuerzkreation (E)',
      typ: 'essen_rezept',
      kategorie_id: 1,
      start: '2027-01-03T18:00',
      ende: '2027-01-03T18:10',
      rezept_id: wuerzId,
      portionen: 1,
    });

    const res = planung.fehlbestand(VON, BIS);
    expect(res.offeneZeilen).toHaveLength(1);
    expect(res.offeneZeilen[0]!.titel).toBe('Wuerzkreation (E)');
    expect(res.offeneZeilen[0]!.zeilen).toBe(1);
    // Die aufloesbare Zeile zaehlt trotzdem: Hafer 500 + 50 = 550 g -> fehlt 250
    expect(res.positionen.find((p) => p.ingredient_id === hafer)!.bedarf_basis).toBe(550);
  });

  it('TC-EIN-04: Uebernahme als Einkauf (FA-400/407), danach Bestand abgedeckt; leerer Markt ok (FA-800)', () => {
    const res = planung.fehlbestand(VON, BIS);
    const gewaehlt = res.positionen.filter((p) => p.ingredient_id === hafer || p.ingredient_id === milch);
    const purchase_id = planung.uebernehmen(gewaehlt, { datum: '2026-12-31', marktName: 'REWE (E)' });
    expect(purchase_id).not.toBeNull();

    // Einkauf in der DB: Markt + Posten in g/ml
    const markt = profile.all<{ name: string }>(
      'SELECT s.name FROM purchase p JOIN store s ON s.id = p.markt_id WHERE p.id = ?',
      [purchase_id!],
    )[0]!.name;
    expect(markt).toBe('REWE (E)');
    const items = profile.all<{ ingredient_id: string; menge: number; einheit: string }>(
      'SELECT ingredient_id, menge, einheit FROM purchase_item WHERE purchase_id = ?',
      [purchase_id!],
    );
    expect(items.find((i) => i.ingredient_id === hafer)).toMatchObject({ menge: 250, einheit: 'g' });
    expect(items.find((i) => i.ingredient_id === milch)).toMatchObject({ menge: 1000, einheit: 'ml' });
    // FA-408: Markt aus der Historie vorgeschlagen
    expect(planung.marktvorschlaege()).toContainEqual(
      expect.objectContaining({ name: 'REWE (E)', anzahl: 1 }),
    );

    // Nach dem Einkauf deckt der Bestand den Bedarf -> keine Positionen mehr
    const danach = planung.fehlbestand(VON, BIS);
    expect(danach.positionen).toEqual([]);

    // Ohne Auswahl: kein stiller No-op
    expect(planung.uebernehmen([], { datum: '2026-12-31' })).toBeNull();
    const vmLeer = viewModel.uebernehmen([], { datum: '2026-12-31' });
    expect(vmLeer.purchase_id).toBeNull();
    expect(vmLeer.hinweis).toContain('FA-800');
  });

  it('TC-EIN-05: ungueltiger Zeitraum -> Fehler/ViewModel-Hinweis FA-800; Datenquelle folgt dem Profil', () => {
    expect(() => planung.fehlbestand(BIS, VON)).toThrowError(
      expect.objectContaining({ code: 'RANGE_UNGUELTIG' }),
    );
    const res = viewModel.lade(BIS, VON);
    expect(res.ergebnis).toBeNull();
    expect(res.hinweis).toContain('FA-800');

    // FA-852: frische Treiber-Aufloesung des aktiven Profils
    const dir = fs.mkdtempSync(path.join(tmp, 'q-'));
    const app = new NodeDriver(path.join(dir, 'app.db'));
    const quelle = new Datenquelle(app, {
      oeffneProfilDb: (pfad) => new NodeDriver(pfad),
      profilDatei: (id) => path.join(dir, `${id}.db`),
    });
    quelle.initialisieren();
    const treiber = quelle.profilTreiber();
    // Zutat im PROFIL anlegen (Profile-DBs sind isoliert, TC-DBC-06)
    const milchProfil = new IngredientDao(treiber).create({ name: 'Milch (E)', basis_einheit: 'ml' });
    new ActivityDao(treiber).create({
      titel: 'Milch (E)',
      typ: 'essen_zutat',
      kategorie_id: 1,
      start: '2027-01-01T08:00',
      ende: '2027-01-01T08:10',
      ingredient_id: milchProfil,
      zutat_menge: 250,
      zutat_einheit: 'ml',
    });
    const zweit = quelle.anlegenProfil('Zweitprofil (E)');
    const vmZweit = new EinkaufsplanungViewModel(quelle.einkaufsplanung(), new I18n('de'));
    expect(vmZweit.lade(VON, BIS).ergebnis?.positionen ?? []).toEqual([]);
    quelle.wechseln(zweit.id);
    quelle.wechseln('p-1');
    const vm = new EinkaufsplanungViewModel(quelle.einkaufsplanung(), new I18n('de'));
    const plan = vm.lade(VON, BIS).ergebnis;
    expect(plan?.positionen.find((p) => p.ingredient_id === milchProfil)?.fehlt_basis).toBe(250);
  });
});
