/**
 * FA-207-UI: Wiederholungen beim Anlegen einer Aktivitaet erfassen. Die
 * Neu-Maske (FA-205) uebergibt optionale RecurrenceInput-Regeln (FA-207a-d,
 * kombinierbar) an den Kern; AktivitaetAnlegen validiert sie FA-800-identisch
 * ueber die gemeinsame RegelPruefung (single source mit FA-212) und legt die
 * Serie an. Abnahme (Issue #193): die angelegte Serie erscheint expandiert
 * in der Wochenansicht (FA-213/TC-REC-01..10-Vorbereitung).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import {
  AktivitaetAnlegen,
  AktivitaetAnlegenFehler,
} from '../../src/core/aktivitaet/AktivitaetAnlegen';
import { AktivitaetBearbeiten } from '../../src/core/aktivitaet/AktivitaetBearbeiten';
import { ActivityRepository } from '../../src/core/activity/ActivityRepository';
import { ActivityDao, type RecurrenceInput } from '../../src/core/dao/ActivityDao';
import { regelFehler } from '../../src/core/aktivitaet/RegelPruefung';

let tmp: string;
let db: NodeDriver;
let sportKategorie: number;
let anlegen: AktivitaetAnlegen;
let dao: ActivityDao;

const TAG = '2026-03-03';

function intervallRegel(abweichung: Partial<RecurrenceInput> = {}): RecurrenceInput {
  return {
    typ: 'intervall',
    intervall: 2,
    einheit: 'wochen',
    startdatum: TAG,
    ...abweichung,
  };
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-fa207ui-'));
  db = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(db, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(db, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  sportKategorie = db.all<{ id: number }>("SELECT id FROM category WHERE name = 'Sport'")[0]!.id;
  anlegen = new AktivitaetAnlegen(db);
  dao = new ActivityDao(db);
});

afterAll(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('AktivitaetAnlegen mit Wiederholungen (FA-207-UI)', () => {
  it('Legt eine Serie mit KOMBINIERTEN Regeln an (FA-207a Intervall + FA-207b Wochentage)', () => {
    const id = anlegen.anlegen({
      titel: 'Training',
      start: `${TAG}T08:00`,
      ende: `${TAG}T09:30`,
      kategorie_id: sportKategorie,
      wiederholungen: [
        intervallRegel(),
        { typ: 'wochentage', wochentage: 'Mo,Do', startdatum: TAG },
      ],
    });
    const regeln = dao.recurrencesOf(id);
    expect(regeln).toHaveLength(2);
    const typen = regeln.map((r) => r.typ).sort();
    expect(typen).toEqual(['intervall', 'wochentage']);
    const wt = regeln.find((r) => r.typ === 'wochentage')!;
    expect(wt.wochentage).toBe('Mo,Do');
    expect(wt.startdatum).toBe(TAG); // startdatum = Aktivitaets-Start-Tag
    for (const r of regeln) expect(r.enddatum).toBeNull(); // offen per Default
  });

  it('Einzel-Aktivitaet ohne Regeln bleibt eine Einzel-Aktivitaet (recurrencesOf leer)', () => {
    const id = anlegen.anlegen({
      titel: 'Einmalig',
      start: `${TAG}T10:00`,
      ende: `${TAG}T11:00`,
      kategorie_id: sportKategorie,
    });
    expect(dao.recurrencesOf(id)).toHaveLength(0);
  });

  it('Regeln mit optionalem enddatum werden vollstaendig gespeichert', () => {
    const id = anlegen.anlegen({
      titel: 'Begrenzte Serie',
      start: `${TAG}T08:00`,
      ende: `${TAG}T09:00`,
      kategorie_id: sportKategorie,
      wiederholungen: [
        { typ: 'monatstag', tag_im_monat: 15, startdatum: TAG, enddatum: '2026-12-31' },
        { typ: 'jahrstag', tag_im_jahr: '12-24', startdatum: TAG },
      ],
    });
    const regeln = dao.recurrencesOf(id);
    expect(regeln).toHaveLength(2);
    expect(regeln.find((r) => r.typ === 'monatstag')!.enddatum).toBe('2026-12-31');
    expect(regeln.find((r) => r.typ === 'jahrstag')!.tag_im_jahr).toBe('12-24');
  });

  it('FA-213-Abnahme: die angelegte Serie erscheint EXPANDIERT in der Wochenansicht', () => {
    const id = anlegen.anlegen({
      titel: 'Seriell',
      start: `${TAG}T07:00`,
      ende: `${TAG}T08:00`,
      kategorie_id: sportKategorie,
      wiederholungen: [intervallRegel({ intervall: 1, einheit: 'wochen' })],
    });
    // Startwoche (Mo 2026-03-02) und Folgewoche (Mo 2026-03-09)
    const repo = new ActivityRepository(db);
    const erste = repo.wochenansicht('2026-03-02', '2026-03-08');
    const zweite = repo.wochenansicht('2026-03-09', '2026-03-15');
    expect(erste.instanzen.some((i) => i.aktivitaet_id === id && i.start === `${TAG}T07:00`)).toBe(true);
    expect(zweite.instanzen.some((i) => i.aktivitaet_id === id && i.start === '2026-03-10T07:00')).toBe(true);
  });
});

describe('FA-800: ungueltige Regeln sind strukturierte Fehler (kein Schreiben)', () => {
  const faelle: Array<[string, RecurrenceInput]> = [
    ['Intervall 0', intervallRegel({ intervall: 0 })],
    ['unbekannte Einheit', intervallRegel({ einheit: 'stundenx' as RecurrenceInput['einheit'] })],
    ['unbekannter Wochentag', { typ: 'wochentage', wochentage: 'Mo,Xy', startdatum: TAG }],
    ['leere Wochentage', { typ: 'wochentage', wochentage: '', startdatum: TAG }],
    ['monatstag 32', { typ: 'monatstag', tag_im_monat: 32, startdatum: TAG }],
    ['jahrstag kein reales Datum', { typ: 'jahrstag', tag_im_jahr: '13-45', startdatum: TAG }],
    ['enddatum vor startdatum', intervallRegel({ enddatum: '2026-03-01' })],
    ['startdatum falsches Format', intervallRegel({ startdatum: '03.03.2026' })],
  ];
  for (const [name, regel] of faelle) {
    it(`Wirft REGEL_UNGUELTIG: ${name}, legt NICHTS an (FA-800)`, () => {
      const vor = db.all<{ n: number }>('SELECT COUNT(*) AS n FROM activity')[0]!.n;
      try {
        anlegen.anlegen({
          titel: 'Soll fehlschlagen',
          start: `${TAG}T08:00`,
          ende: `${TAG}T09:00`,
          kategorie_id: sportKategorie,
          wiederholungen: [regel],
        });
        expect.unreachable(`${name} haette REGEL_UNGUELTIG werfen muessen`);
      } catch (e) {
        expect(e).toBeInstanceOf(AktivitaetAnlegenFehler);
        expect((e as AktivitaetAnlegenFehler).code).toBe('REGEL_UNGUELTIG');
      }
      const nach = db.all<{ n: number }>('SELECT COUNT(*) AS n FROM activity')[0]!.n;
      expect(nach).toBe(vor); // nichts halb angelegt
    });
  }
});

describe('Gemeinsame RegelPruefung (single source mit FA-212)', () => {
  it('regelFehler laesst gueltige Regeln durch', () => {
    expect(regelFehler(intervallRegel())).toBeNull();
    expect(regelFehler({ typ: 'wochentage', wochentage: 'Mo,Di,Do', startdatum: TAG })).toBeNull();
    expect(regelFehler({ typ: 'jahrstag', tag_im_jahr: '02-29', startdatum: TAG })).toBeNull(); // 29.2 real
  });

  it('FA-212: AktivitaetBearbeiten validiert identisch (REGEL_UNGUELTIG)', () => {
    const id = anlegen.anlegen({
      titel: 'Serie zum Bearbeiten',
      start: `${TAG}T09:00`,
      ende: `${TAG}T10:00`,
      kategorie_id: sportKategorie,
    });
    const bearbeiten = new AktivitaetBearbeiten(db);
    try {
      bearbeiten.bearbeiten(id, {
        titel: 'Serie zum Bearbeiten',
        start: `${TAG}T09:00`,
        ende: `${TAG}T10:00`,
        kategorie_id: sportKategorie,
        wiederholungen: [{ typ: 'monatstag', tag_im_monat: 40, startdatum: TAG }],
      });
      expect.unreachable('tag_im_monat 40 haette REGEL_UNGUELTIG werfen muessen');
    } catch (e) {
      expect((e as Error).message).toContain('tag_im_monat');
    }
  });
});
