/**
 * FA-212 (TC-REC-10, V1): Serie nur als Ganzes bearbeiten - Basisfelder und
 * komplette Regelmenge werden ersetzt (transaktionell, alles oder nichts);
 * FA-800: unbekannte ID, leerer Titel, Ende vor Start und ungueltige Regeln
 * sind strukturierte Fehler. Ganz-Serien-Loeschen raeumt calendar_sync mit auf.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { AktivitaetAnlegen } from '../../src/core/aktivitaet/AktivitaetAnlegen';
import {
  AktivitaetBearbeiten,
  AktivitaetBearbeitenFehler,
} from '../../src/core/aktivitaet/AktivitaetBearbeiten';
import { ActivityRepository } from '../../src/core/activity/ActivityRepository';

let tmp: string;
let db: NodeDriver;
let sportKategorie: number;
let haushaltKategorie: number;
let anlegen: AktivitaetAnlegen;
let bearbeiten: AktivitaetBearbeiten;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-bearbeiten-'));
  db = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(db, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(db, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  sportKategorie = db.all<{ id: number }>("SELECT id FROM category WHERE name = 'Sport'")[0]!.id;
  haushaltKategorie = db.all<{ id: number }>("SELECT id FROM category WHERE name != 'Sport'")[0]!.id;
  anlegen = new AktivitaetAnlegen(db);
  bearbeiten = new AktivitaetBearbeiten(db);
});

afterAll(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('AktivitaetBearbeiten (FA-212 V1)', () => {
  it('Bearbeitet die Serie als Ganzes: Basisfelder + Regelmenge komplett ersetzt', () => {
    const id = anlegen.anlegen({
      titel: 'Joggen',
      start: '2026-03-02T08:00',
      ende: '2026-03-02T09:00',
      kategorie_id: sportKategorie,
    });

    bearbeiten.bearbeiten(id, {
      titel: '  Yoga  ',
      start: '2026-03-03T07:30',
      ende: '2026-03-03T08:30',
      kategorie_id: haushaltKategorie,
      prioritaet: 'abwesend',
      wiederholungen: [
        { typ: 'wochentage', wochentage: 'Mo,Mi,Fr', startdatum: '2026-03-02' },
        { typ: 'monatstag', tag_im_monat: 1, startdatum: '2026-03-01' },
      ],
    });

    const zeile = db.all<{ titel: string; kategorie_id: number; prioritaet: string; start: string }>(
      'SELECT titel, kategorie_id, prioritaet, start FROM activity WHERE id = ?',
      [id],
    )[0]!;
    expect(zeile.titel).toBe('Yoga'); // getrimmt
    expect(zeile.kategorie_id).toBe(haushaltKategorie);
    expect(zeile.prioritaet).toBe('abwesend');
    expect(zeile.start).toBe('2026-03-03T07:30');

    const regeln = db.all<{ typ: string; wochentage: string | null; tag_im_monat: number | null }>(
      'SELECT typ, wochentage, tag_im_monat FROM recurrence WHERE aktivitaet_id = ? ORDER BY id',
      [id],
    );
    expect(regeln).toHaveLength(2); // alte Menge (leer) komplett ersetzt
    expect(regeln[0]!.typ).toBe('wochentage');
    expect(regeln[0]!.wochentage).toBe('Mo,Mi,Fr');
    expect(regeln[1]!.typ).toBe('monatstag');

    // Wochenansicht zeigt die Serien-Instanzen der neuen Regeln
    const ansicht = new ActivityRepository(db).wochenansicht('2026-03-02', '2026-03-08');
    const yogas = ansicht.instanzen.filter((i) => i.titel === 'Yoga');
    expect(yogas.length).toBeGreaterThanOrEqual(3); // Mo/Mi/Fr in der Woche
    expect(yogas.every((i) => i.kategorie_id === haushaltKategorie)).toBe(true);
  });

  it('FA-800: unbekannte Aktivitaet -> AKTIVITAET_UNBEKANNT', () => {
    expect(() =>
      bearbeiten.bearbeiten('gibt-es-nicht', {
        titel: 'X',
        start: '2026-03-03T08:00',
        ende: '2026-03-03T09:00',
        kategorie_id: sportKategorie,
        wiederholungen: [],
      }),
    ).toThrowError(expect.objectContaining({ code: 'AKTIVITAET_UNBEKANNT' }));
  });

  it('FA-800: Ende vor Start -> ZEITRAUM_UNGUELTIG und NICHTS geaendert (transaktionell)', () => {
    const id = anlegen.anlegen({
      titel: 'Original',
      start: '2026-03-02T08:00',
      ende: '2026-03-02T09:00',
      kategorie_id: sportKategorie,
    });
    expect(() =>
      bearbeiten.bearbeiten(id, {
        titel: 'Geaendert',
        start: '2026-03-02T10:00',
        ende: '2026-03-02T09:00',
        kategorie_id: haushaltKategorie,
        wiederholungen: [],
      }),
    ).toThrowError(expect.objectContaining({ code: 'ZEITRAUM_UNGUELTIG' }));

    const zeile = db.all<{ titel: string }>('SELECT titel FROM activity WHERE id = ?', [id])[0]!;
    expect(zeile.titel).toBe('Original'); // keine halbe Aenderung
  });

  it('FA-800: ungueltige Regel (monatstag 32) -> REGEL_UNGUELTIG, Regeln unveraendert', () => {
    const id = anlegen.anlegen({
      titel: 'Mit Serie',
      start: '2026-03-02T08:00',
      ende: '2026-03-02T09:00',
      kategorie_id: sportKategorie,
    });
    db.run("INSERT INTO recurrence (aktivitaet_id, typ, intervall, einheit, startdatum) VALUES (?, 'intervall', 2, 'tage', '2026-03-02')", [id]);

    expect(() =>
      bearbeiten.bearbeiten(id, {
        titel: 'Neu',
        start: '2026-03-02T08:00',
        ende: '2026-03-02T09:00',
        kategorie_id: sportKategorie,
        wiederholungen: [{ typ: 'monatstag', tag_im_monat: 32, startdatum: '2026-03-02' }],
      }),
    ).toThrowError(expect.objectContaining({ code: 'REGEL_UNGUELTIG' }));

    const regeln = db.all<{ typ: string }>('SELECT typ FROM recurrence WHERE aktivitaet_id = ?', [id]);
    expect(regeln).toHaveLength(1);
    expect(regeln[0]!.typ).toBe('intervall'); // alte Regel bleibt (Rollback)
  });

  it('FA-800: jahrstag 02-31 (unreal) -> REGEL_UNGUELTIG; 02-29 (Schaltjahr-Regel FA-207c) ist erlaubt', () => {
    const id = anlegen.anlegen({
      titel: 'Jahrstag',
      start: '2026-03-02T08:00',
      ende: '2026-03-02T09:00',
      kategorie_id: sportKategorie,
    });
    expect(() =>
      bearbeiten.bearbeiten(id, {
        titel: 'Jahrstag',
        start: '2026-03-02T08:00',
        ende: '2026-03-02T09:00',
        kategorie_id: sportKategorie,
        wiederholungen: [{ typ: 'jahrstag', tag_im_jahr: '02-31', startdatum: '2026-03-02' }],
      }),
    ).toThrowError(expect.objectContaining({ code: 'REGEL_UNGUELTIG' }));

    bearbeiten.bearbeiten(id, {
      titel: 'Jahrstag',
      start: '2026-03-02T08:00',
      ende: '2026-03-02T09:00',
      kategorie_id: sportKategorie,
      wiederholungen: [{ typ: 'jahrstag', tag_im_jahr: '02-29', startdatum: '2026-03-02' }],
    });
    const regeln = db.all<{ typ: string; tag_im_jahr: string }>(
      'SELECT typ, tag_im_jahr FROM recurrence WHERE aktivitaet_id = ?',
      [id],
    );
    expect(regeln).toHaveLength(1);
    expect(regeln[0]!.tag_im_jahr).toBe('02-29');
  });

  it('Loescht die Serie als Ganzes inkl. calendar_sync-Mapping', () => {
    const id = anlegen.anlegen({
      titel: 'Wird geloescht',
      start: '2026-03-02T08:00',
      ende: '2026-03-02T09:00',
      kategorie_id: sportKategorie,
    });
    db.run(
      "INSERT INTO recurrence (aktivitaet_id, typ, intervall, einheit, startdatum) VALUES (?, 'intervall', 1, 'wochen', '2026-03-02')",
      [id],
    );
    db.run(
      "INSERT INTO calendar_sync (aktivitaet_id, ordinal, external_id, instanz_start, titel, ende, zuletzt_geschrieben) VALUES (?, 0, 'ext-1', '2026-03-02T08:00', 'Wird geloescht', '2026-03-02T09:00', '2026-03-01T12:00')",
      [id],
    );

    bearbeiten.loeschen(id);

    expect(db.all('SELECT id FROM activity WHERE id = ?', [id])).toHaveLength(0);
    expect(db.all('SELECT id FROM recurrence WHERE aktivitaet_id = ?', [id])).toHaveLength(0);
    expect(db.all('SELECT external_id FROM calendar_sync WHERE aktivitaet_id = ?', [id])).toHaveLength(0);
  });

  it('FA-800: Loeschen einer unbekannten Aktivitaet -> AKTIVITAET_UNBEKANNT', () => {
    expect(() => bearbeiten.loeschen('fehlt')).toThrowError(
      expect.objectContaining({ code: 'AKTIVITAET_UNBEKANNT' }),
    );
  });
});
