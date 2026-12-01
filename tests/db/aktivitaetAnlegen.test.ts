/**
 * FA-205: Aktivitaet aus der Wochenansicht anlegen - der Tages-Tap liefert
 * das Datum, die Maske den Rest. FA-800: leerer Titel, Ende vor Start und
 * fehlende Kategorie sind strukturierte Fehler; die angelegte Aktivitaet
 * erscheint in der Wochenansicht des aktiven Profils.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { AktivitaetAnlegen, AktivitaetAnlegenFehler } from '../../src/core/aktivitaet/AktivitaetAnlegen';
import { ActivityRepository } from '../../src/core/activity/ActivityRepository';

let tmp: string;
let db: NodeDriver;
let sportKategorie: number;
let anlegen: AktivitaetAnlegen;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-aktivitaet-'));
  db = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(db, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(db, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  sportKategorie = db.all<{ id: number }>("SELECT id FROM category WHERE name = 'Sport'")[0]!.id;
  anlegen = new AktivitaetAnlegen(db);
});

afterAll(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('AktivitaetAnlegen (FA-205)', () => {
  it('Legt eine Einzel-Aktivitaet an (typ normal, prioritaet verfuegbar als Default)', () => {
    const id = anlegen.anlegen({
      titel: '  Joggen  ',
      start: '2026-03-03T08:00',
      ende: '2026-03-03T09:30',
      kategorie_id: sportKategorie,
    });
    expect(id).toBeTruthy();

    const zeile = db.all<{ titel: string; typ: string; prioritaet: string; start: string }>(
      'SELECT titel, typ, prioritaet, start FROM activity WHERE id = ?',
      [id],
    )[0]!;
    expect(zeile.titel).toBe('Joggen'); // getrimmt
    expect(zeile.typ).toBe('normal');
    expect(zeile.prioritaet).toBe('verfuegbar');
    expect(zeile.start).toBe('2026-03-03T08:00');

    // Die Wochenansicht zeigt die neue Instanz sofort
    const ansicht = new ActivityRepository(db).wochenansicht('2026-03-02', '2026-03-08');
    expect(ansicht.instanzen.some((i) => i.titel === 'Joggen')).toBe(true);
  });

  it('FA-800: leerer Titel -> TITEL_FEHLT', () => {
    expect(() =>
      anlegen.anlegen({ titel: '   ', start: '2026-03-03T08:00', ende: '2026-03-03T09:00', kategorie_id: sportKategorie }),
    ).toThrowError(expect.objectContaining({ code: 'TITEL_FEHLT' }));
  });

  it('FA-800: Ende vor Start -> ZEITRAUM_UNGUELTIG', () => {
    expect(() =>
      anlegen.anlegen({ titel: 'Test', start: '2026-03-03T10:00', ende: '2026-03-03T09:00', kategorie_id: sportKategorie }),
    ).toThrowError(expect.objectContaining({ code: 'ZEITRAUM_UNGUELTIG' }));
  });

  it('FA-800: fehlende/ungueltige Kategorie -> KATEGORIE_FEHLT', () => {
    expect(() =>
      anlegen.anlegen({ titel: 'Test', start: '2026-03-03T08:00', ende: '2026-03-03T09:00', kategorie_id: 0 }),
    ).toThrowError(expect.objectContaining({ code: 'KATEGORIE_FEHLT' }));
  });

  it('FA-800: falsches Format -> ZEITRAUM_UNGUELTIG (kein stiller Fallback)', () => {
    expect(() =>
      anlegen.anlegen({ titel: 'Test', start: '03.03.2026 08:00', ende: '2026-03-03T09:00', kategorie_id: sportKategorie }),
    ).toThrowError(expect.objectContaining({ code: 'ZEITRAUM_UNGUELTIG' }));
  });
});
