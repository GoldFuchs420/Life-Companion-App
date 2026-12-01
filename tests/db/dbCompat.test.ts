import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { seedStand } from '../../src/core/db/seedCheck';
import { ProfilFehler, ProfilVerwaltung } from '../../src/core/db/ProfilVerwaltung';

const MIG_APP = path.resolve(__dirname, '../../migrations/app');
const MIG_PROFILE = path.resolve(__dirname, '../../migrations/profile');
const SEED_PROFILE = path.resolve(__dirname, '../../seed/profile');

let tmp: string;

function schemaVersion(db: NodeDriver): string {
  return db.all<{ wert: string }>("SELECT wert FROM db_meta WHERE schluessel = 'schema_version'")[0]!.wert;
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-dbcompat-'));
});

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('DB-Compat (FA-850..853, TC-DBC)', () => {
  it('TC-DBC-02: Migration auf bestehender Datei (0001 -> 0002) erhaelt alte Daten', () => {
    const db = new NodeDriver(path.join(tmp, 'upgrade.db'));
    const alle = loadSteps(MIG_PROFILE);
    const alte = alle.filter((s) => s.name.startsWith('0001'));
    applyMigrations(db, alte);
    db.run(
      "INSERT INTO profile (id, name, geburtsdatum, geschlecht, gewicht_kg) VALUES ('p-alt', 'Alt', '1980-01-01', 'divers', 70)",
    );

    // Upgrade-Pfad: nur die NEUEN Schritte (0002 calendar_sync) transaktionell darueber
    const neuere = alle.filter((s) => s.name.startsWith('0002'));
    expect(neuere.length).toBeGreaterThan(0);
    applyMigrations(db, neuere);
    expect(schemaVersion(db)).toBe('0002');
    const alt = db.all<{ name: string }>("SELECT name FROM profile WHERE id = 'p-alt'")[0]!;
    expect(alt.name).toBe('Alt');
    expect(db.all("SELECT * FROM calendar_sync")).toHaveLength(0);
    expect(db.all('PRAGMA foreign_key_check')).toHaveLength(0);

    // Transaktionalitaet: ein fehlschlagender Schritt wird komplett zurueckgerollt
    // (better-sqlite3 laesst die offene Transaktion bestehen -> explizit ROLLBACK).
    const kaputt = [{ name: '9999_broken.sql', sql: 'CREATE TABLE crash_tmp (id INTEGER); INSERT INTO nichtexistiert VALUES (1);' }];
    expect(() => applyMigrations(db, kaputt)).toThrow();
    db.run('ROLLBACK');
    expect(schemaVersion(db)).toBe('0002');
    expect(db.all("SELECT name FROM sqlite_master WHERE name = 'crash_tmp'")).toHaveLength(0);
    db.close();
  });

  it('TC-DBC-05: fehlende Seeds -> leere Tabellen, App laeuft, FA-800-Hinweis bietet Re-Import', () => {
    const db = new NodeDriver(path.join(tmp, 'ohne-seed.db'));
    applyMigrations(db, loadSteps(MIG_PROFILE));

    const stand = seedStand(db);
    expect(stand.vollstaendig).toBe(false);
    expect(stand.hinweis).toContain('FA-800');
    expect(stand.hinweis).toContain('Re-Import');
    expect(stand.kataloge.find((k) => k.name === 'nutrient')!.zeilen).toBe(0);

    // App laeuft mit leeren Katalogen weiter (kein Absturz bei Abfragen)
    expect(db.all('SELECT * FROM nutrient')).toHaveLength(0);

    // Nach Seed-Einspielung: vollstaendig, Hinweis verschwunden
    applySeeds(db, loadSteps(SEED_PROFILE), '0001');
    const danach = seedStand(db);
    expect(danach.vollstaendig).toBe(true);
    expect(danach.hinweis).toBeNull();
    db.close();
  });

  it('TC-DBC-06: zwei Profile parallel - strikte Isolation, kein Datenuebergriff', () => {
    const p1 = new NodeDriver(path.join(tmp, 'iso-p1.db'));
    const p2 = new NodeDriver(path.join(tmp, 'iso-p2.db'));
    for (const db of [p1, p2]) {
      applyMigrations(db, loadSteps(MIG_PROFILE));
      applySeeds(db, loadSteps(SEED_PROFILE), '0001');
    }
    p1.run("INSERT INTO ingredient (id, name, basis_einheit) VALUES ('ing-p1', 'Nur in P1', 'g')");
    p2.run("INSERT INTO ingredient (id, name, basis_einheit) VALUES ('ing-p2', 'Nur in P2', 'g')");

    expect(p1.all<{ id: string }>('SELECT id FROM ingredient').map((r) => r.id)).toEqual(['ing-p1']);
    expect(p2.all<{ id: string }>('SELECT id FROM ingredient').map((r) => r.id)).toEqual(['ing-p2']);
    p1.close();
    p2.close();
  });

  it('TC-DBC-07: Profil loeschen - Registry-Eintrag und Datei entfernt; FA-800-Fehler strukturiert', () => {
    const app = new NodeDriver(path.join(tmp, 'registry.db'));
    applyMigrations(app, loadSteps(MIG_APP));

    const dateiA = path.join(tmp, 'profil-a.db');
    const dateiB = path.join(tmp, 'profil-b.db');
    fs.writeFileSync(dateiA, 'x');
    fs.writeFileSync(dateiB, 'x');
    const verwaltung = new ProfilVerwaltung(app);
    verwaltung.anlegen('p-a', 'Anna', dateiA, new Date('2026-01-01T00:00:00.000Z'));
    verwaltung.anlegen('p-b', 'Ben', dateiB, new Date('2026-01-02T00:00:00.000Z'));
    expect(verwaltung.profile().map((p) => p.id)).toEqual(['p-a', 'p-b']);

    const entfernt = verwaltung.loeschen('p-a', (pfad) => fs.rmSync(pfad, { force: true }));
    expect(entfernt.id).toBe('p-a');
    expect(verwaltung.profile().map((p) => p.id)).toEqual(['p-b']);
    expect(fs.existsSync(dateiA)).toBe(false);
    expect(fs.existsSync(dateiB)).toBe(true);

    // unbekanntes Profil -> strukturierter Fehler (FA-800)
    let fehler: unknown;
    try {
      verwaltung.loeschen('gibts-nicht');
    } catch (e) {
      fehler = e;
    }
    expect(fehler).toBeInstanceOf(ProfilFehler);
    expect((fehler as ProfilFehler).code).toBe('PROFIL_UNBEKANNT');

    // letztes Profil bleibt bestehen (FA-800)
    fehler = undefined;
    try {
      verwaltung.loeschen('p-b');
    } catch (e) {
      fehler = e;
    }
    expect(fehler).toBeInstanceOf(ProfilFehler);
    expect((fehler as ProfilFehler).code).toBe('LETZTES_PROFIL');
    expect(verwaltung.profile()).toHaveLength(1);
    app.close();
  });
});
