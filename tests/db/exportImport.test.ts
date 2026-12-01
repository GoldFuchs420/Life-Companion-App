import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import type { DbDriver } from '../../src/core/db/driver';
import {
  BUNDLE_FORMAT,
  BUNDLE_FORMAT_VERSION,
  ExportFehler,
  exportiereProfil,
  importiereProfil,
} from '../../src/core/export/ExportRepository';
import type { Bundle } from '../../src/core/export/ExportRepository';

let tmp: string;
let profile: NodeDriver;
let ziel: NodeDriver;
let bundle: Bundle;

function schemaVersionOfDb(db: DbDriver): string {
  return db.all<{ wert: string }>("SELECT wert FROM db_meta WHERE schluessel = 'schema_version'")[0]!.wert;
}

function zeilenzahlen(db: DbDriver, namen: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const name of namen) {
    out[name] = db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM "${name}"`)[0]!.n;
  }
  return out;
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-export-'));
  profile = new NodeDriver(path.join(tmp, 'quelle.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');

  const nutrientId = profile.all<{ id: number }>(
    "SELECT id FROM nutrient WHERE name = 'Eiwei\u00df'",
  )[0]!.id;
  const kategorieId = profile.all<{ id: number }>(
    'SELECT id FROM category ORDER BY id LIMIT 1',
  )[0]!.id;

  profile.run(
    "INSERT INTO ingredient (id, name, basis_einheit, barcode) VALUES ('ing-1', 'Haferflocken', 'g', '4006381333931')",
  );
  // 13,7 g Eiweiss pro 100 g -> µg-normiert
  profile.run(
    'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle, abgefragt_am) ' +
    "VALUES ('ing-1', ?, 13700000, 'test', '2026-01-01T10:00:00.000Z')",
    [nutrientId],
  );
  profile.run(
    "INSERT INTO recipe (id, titel, typ, kalorien_soll_pro_portion) VALUES ('rec-1', 'Haferbrei', 'hauptgericht', 420)",
  );
  profile.run(
    "INSERT INTO recipe_step (recipe_id, laufnummer, titel, beschreibung, dauer_min) " +
    "VALUES ('rec-1', 1, 'Aufkochen', 'Milch erhitzen', 5)",
  );
  profile.run(
    "INSERT INTO recipe_ingredient (recipe_id, zeilen_nr, ingredient_id, menge, einheit) VALUES ('rec-1', 1, 'ing-1', 60, 'g')",
  );
  profile.run(
    "INSERT INTO activity (id, titel, typ, kategorie_id, start, ende, rezept_id, portionen) " +
    "VALUES ('act-1', 'Fr\u00fchst\u00fcck', 'essen_rezept', ?, '2026-01-05T08:00:00.000Z', '2026-01-05T08:20:00.000Z', 'rec-1', 2)",
    [kategorieId],
  );
  profile.run(
    "INSERT INTO recurrence (aktivitaet_id, typ, intervall, einheit, wochentage, startdatum) " +
    "VALUES ('act-1', 'wochentage', 1, 'wochen', '1,2,3,4,5', '2026-01-05')",
  );
  profile.run(
    'INSERT INTO calendar_sync (aktivitaet_id, ordinal, external_id, instanz_start, titel, ende, zuletzt_geschrieben) ' +
    "VALUES ('act-1', 0, 'ext-evt-1', '2026-01-05T08:00:00.000Z', 'Fr\u00fchst\u00fcck', '2026-01-05T08:20:00.000Z', '2026-01-05T07:00:00.000Z')",
  );

  bundle = exportiereProfil(profile, new Date('2026-01-10T12:00:00.000Z'));

  // Ziel-DB: frische Installation (Abnahme 7, TC-EXP-02)
  ziel = new NodeDriver(path.join(tmp, 'ziel.db'));
  applyMigrations(ziel, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(ziel, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
});

afterAll(() => {
  profile.close();
  ziel.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Export/Import JSON-Bundle (FA-104)', () => {
  it('TC-EXP-01: Export enthaelt Header mit Versionsangabe aus db_meta und alle Tabellenzeilen', () => {
    expect(bundle.format).toBe(BUNDLE_FORMAT);
    expect(bundle.formatVersion).toBe(BUNDLE_FORMAT_VERSION);
    expect(bundle.schemaVersion).toBe(schemaVersionOfDb(profile));
    expect(bundle.erstelltAm).toBe('2026-01-10T12:00:00.000Z');

    expect(bundle.tabellen.activity).toHaveLength(1);
    expect(bundle.tabellen.recurrence).toHaveLength(1);
    expect(bundle.tabellen.calendar_sync).toHaveLength(1);
    expect(bundle.tabellen.ingredient).toHaveLength(1);
    expect(bundle.tabellen.db_meta).toBeUndefined();

    const ing = bundle.tabellen.ingredient![0]! as Record<string, unknown>;
    expect(ing.name).toBe('Haferflocken');
    expect(ing.barcode).toBe('4006381333931');
  });

  it('TC-EXP-02: Import auf frischer Installation (Round-Trip) - alle Zeilen inkl. Kalender-Mapping', () => {
    const ergebnis = importiereProfil(ziel, JSON.stringify(bundle));

    for (const [name, zeilen] of Object.entries(bundle.tabellen)) {
      const n = ziel.all<{ n: number }>(`SELECT COUNT(*) AS n FROM "${name}"`)[0]!.n;
      expect(n, name).toBe(zeilen.length);
    }
    expect(ergebnis.tabellen.length).toBeGreaterThan(5);

    const ing = ziel.all<{ name: string; barcode: string | null }>(
      'SELECT name, barcode FROM ingredient WHERE id = ?', ['ing-1'],
    )[0]!;
    expect(ing.name).toBe('Haferflocken');
    expect(ing.barcode).toBe('4006381333931');

    const rezi = ziel.all<{ wochentage: string; typ: string }>(
      'SELECT wochentage, typ FROM recurrence WHERE aktivitaet_id = ?', ['act-1'],
    )[0]!;
    expect(rezi.typ).toBe('wochentage');
    expect(rezi.wochentage).toBe('1,2,3,4,5');

    const cs = ziel.all<{ external_id: string; zuletzt_geschrieben: string; titel: string }>(
      'SELECT external_id, zuletzt_geschrieben, titel FROM calendar_sync WHERE aktivitaet_id = ?', ['act-1'],
    )[0]!;
    expect(cs.external_id).toBe('ext-evt-1');
    expect(cs.zuletzt_geschrieben).toBe('2026-01-05T07:00:00.000Z');
    expect(cs.titel).toBe('Fr\u00fchst\u00fcck');

    const schritt = ziel.all<{ titel: string; dauer_min: number }>(
      'SELECT titel, dauer_min FROM recipe_step WHERE recipe_id = ?', ['rec-1'],
    )[0]!;
    expect(schritt.titel).toBe('Aufkochen');
    expect(schritt.dauer_min).toBe(5);
  });

  it('TC-EXP-03: Format-Version-Konflikt -> ExportFehler BUNDLE_VERSION, kein Halbaufnahme-Zustand', () => {
    const vorher = zeilenzahlen(ziel, Object.keys(bundle.tabellen));
    const kaputt = JSON.stringify({ ...bundle, formatVersion: 999 });

    let fehler: unknown;
    try {
      importiereProfil(ziel, kaputt);
    } catch (e) {
      fehler = e;
    }
    expect(fehler).toBeInstanceOf(ExportFehler);
    expect((fehler as ExportFehler).code).toBe('BUNDLE_VERSION');
    expect((fehler as ExportFehler).message).toContain('FA-800');

    expect(zeilenzahlen(ziel, Object.keys(bundle.tabellen))).toEqual(vorher);
  });

  it('TC-EXP-04: invalide Datei -> ExportFehler BUNDLE_UNGUELTIG statt Absturz', () => {
    let fehler: unknown;
    try {
      importiereProfil(ziel, 'kein json');
    } catch (e) {
      fehler = e;
    }
    expect(fehler).toBeInstanceOf(ExportFehler);
    expect((fehler as ExportFehler).code).toBe('BUNDLE_UNGUELTIG');

    // gueltiges JSON, aber ohne format-Feld -> ebenfalls sauber abgelehnt
    fehler = undefined;
    try {
      importiereProfil(ziel, JSON.stringify({ formatVersion: 1, schemaVersion: schemaVersionOfDb(ziel), tabellen: {} }));
    } catch (e) {
      fehler = e;
    }
    expect(fehler).toBeInstanceOf(ExportFehler);
    expect((fehler as ExportFehler).code).toBe('BUNDLE_UNGUELTIG');
  });
});
