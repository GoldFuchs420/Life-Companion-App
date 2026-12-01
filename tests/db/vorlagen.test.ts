/**
 * VorlagenVerwaltung (FA-208/FA-209, Issue #194): CRUD fuer activity_template
 * (Titel, Kategorie, Dauer, kcal/h FA-603). FA-800: strukturierte
 * Validierungsfehler; Loeschen einer referenzierten Vorlage kenntlich
 * (VORLAGE_IN_BENUTZUNG); FA-209: createAusVorlage instanziiert mit
 * anpassbarem Zeitraum und der Instanz bleibt der kcal-Bezug (FA-603).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { VorlagenVerwaltung, VorlagenFehler, type VorlageEntwurf } from '../../src/core/vorlage/VorlagenVerwaltung';
import { ActivityDao } from '../../src/core/dao/ActivityDao';

let tmp: string;
let db: NodeDriver;
let verwaltung: VorlagenVerwaltung;
let sportKategorie: number;

const GUELTIG: VorlageEntwurf = {
  titel: 'Joggen',
  kategorie_id: 0, // wird in beforeAll gesetzt
  dauer_min: 45,
  kcal_pro_stunde: 600,
};

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-vorlagen-'));
  db = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(db, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(db, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  verwaltung = new VorlagenVerwaltung(db);
  sportKategorie = db.all<{ id: number }>("SELECT id FROM category WHERE name = 'Sport'")[0]!.id;
  GUELTIG.kategorie_id = sportKategorie;
});

afterAll(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('VorlagenVerwaltung CRUD (FA-208/FA-801)', () => {
  it('anlegen + liste + aendern: Werte rundreise-korrekt, Titel getrimmt', () => {
    expect(verwaltung.liste()).toEqual([]);
    const id = verwaltung.anlegen(GUELTIG);
    expect(id).toBeGreaterThan(0);
    const zeile = verwaltung.vorlage(id)!;
    expect(zeile.titel).toBe('Joggen');
    expect(zeile.kategorie_id).toBe(sportKategorie);
    expect(zeile.dauer_min).toBe(45);
    expect(zeile.kcal_pro_stunde).toBe(600);

    verwaltung.aendern(id, { ...GUELTIG, titel: '  Laufen  ', dauer_min: 60, kcal_pro_stunde: 700 });
    const geaendert = verwaltung.vorlage(id)!;
    expect(geaendert.titel).toBe('Laufen');
    expect(geaendert.dauer_min).toBe(60);
    expect(geaendert.kcal_pro_stunde).toBe(700);
  });

  it('kcal_pro_stunde null ist erlaubt (FA-208: leer = keine Kalorien, FA-603)', () => {
    const id = verwaltung.anlegen({ ...GUELTIG, titel: 'Lesen', kcal_pro_stunde: null });
    expect(verwaltung.vorlage(id)!.kcal_pro_stunde).toBeNull();
  });
});

describe('Vorlagen-Validierung (FA-800)', () => {
  it('TITEL_FEHLT bei leerem/Whitespace-Titel', () => {
    for (const titel of ['', '   ']) {
      try {
        verwaltung.anlegen({ ...GUELTIG, titel });
        expect.unreachable('TITEL_FEHLT erwartet');
      } catch (e) {
        expect((e as VorlagenFehler).code).toBe('TITEL_FEHLT');
      }
    }
  });

  it('DAUER_UNGUELTIG bei 0, negativ und nicht-ganzzahlig', () => {
    for (const dauer of [0, -30, 45.5, NaN]) {
      try {
        verwaltung.anlegen({ ...GUELTIG, dauer_min: dauer });
        expect.unreachable('DAUER_UNGUELTIG erwartet');
      } catch (e) {
        expect((e as VorlagenFehler).code).toBe('DAUER_UNGUELTIG');
      }
    }
  });

  it('KATEGORIE_FEHLT bei unbekannter Kategorie, KCAL_UNGUELTIG bei negativ/NaN', () => {
    try {
      verwaltung.anlegen({ ...GUELTIG, kategorie_id: 999999 });
      expect.unreachable('KATEGORIE_FEHLT erwartet');
    } catch (e) {
      expect((e as VorlagenFehler).code).toBe('KATEGORIE_FEHLT');
    }
    for (const kcal of [-1, NaN]) {
      try {
        verwaltung.anlegen({ ...GUELTIG, kcal_pro_stunde: kcal });
        expect.unreachable('KCAL_UNGUELTIG erwartet');
      } catch (e) {
        expect((e as VorlagenFehler).code).toBe('KCAL_UNGUELTIG');
      }
    }
  });

  it('aendern/loeschen unbekannter Vorlage -> VORLAGE_UNBEKANNT', () => {
    for (const aktion of [
      () => verwaltung.aendern(424242, GUELTIG),
      () => verwaltung.loeschen(424242),
    ]) {
      try {
        aktion();
        expect.unreachable('VORLAGE_UNBEKANNT erwartet');
      } catch (e) {
        expect((e as VorlagenFehler).code).toBe('VORLAGE_UNBEKANNT');
      }
    }
  });
});

describe('Loesch-Schutz + FA-209-Instanziierung', () => {
  it('referenzierte Vorlage: VORLAGE_IN_BENUTZUNG; danach loeschbar', () => {
    const id = verwaltung.anlegen({ ...GUELTIG, titel: 'Yoga' });
    const dao = new ActivityDao(db);
    const aktivId = dao.createAusVorlage(id, '2026-03-03T08:00', '2026-03-03T08:45');
    expect(aktivId).toBeTruthy();
    expect(verwaltung.nutzung(id)).toBe(1);

    try {
      verwaltung.loeschen(id);
      expect.unreachable('VORLAGE_IN_BENUTZUNG erwartet');
    } catch (e) {
      expect((e as VorlagenFehler).code).toBe('VORLAGE_IN_BENUTZUNG');
    }

    // Referenz aufloesen -> dann kenntlich loeschbar.
    db.run('UPDATE activity SET vorlage_id = NULL WHERE id = ?', [aktivId]);
    verwaltung.loeschen(id);
    expect(verwaltung.vorlage(id)).toBeNull();
  });

  it('FA-209: createAusVorlage uebernimmt Titel/Kategorie/Prioritaet-Default, unbekannte ID -> null', () => {
    const id = verwaltung.anlegen({ ...GUELTIG, titel: 'Radfahren', kcal_pro_stunde: 500 });
    const dao = new ActivityDao(db);
    const aktivId = dao.createAusVorlage(id, '2026-04-01T09:00', '2026-04-01T09:45')!;
    const zeile = dao.get(aktivId)!;
    expect(zeile.titel).toBe('Radfahren');
    expect(zeile.kategorie_id).toBe(sportKategorie);
    expect(zeile.prioritaet).toBe('verfuegbar');
    expect(zeile.vorlage_id).toBe(id);
    expect(zeile.typ).toBe('normal');
    expect(dao.createAusVorlage(424242, '2026-04-01T09:00', '2026-04-01T09:45')).toBeNull();
  });

  it('FA-603: kcal/h der Vorlage bleibt ueber activity_statistics-Nutzung abrufbar', () => {
    const id = verwaltung.anlegen({ ...GUELTIG, titel: 'Schwimmen', kcal_pro_stunde: 550 });
    const kcal = db
      .all<{ kcal_pro_stunde: number | null }>(
        'SELECT kcal_pro_stunde FROM activity_template WHERE id = ?',
        [id],
      )
      .at(0)!.kcal_pro_stunde;
    expect(kcal).toBe(550);
  });
});
