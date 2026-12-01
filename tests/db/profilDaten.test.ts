/**
 * ProfilDaten (FA-101/FA-102, Issue #195, TC-PRF): Anzeige- und Speichern
 * der Profildaten (Geburtsdatum, Gewicht, Groesse, Geschlecht, Level).
 * FA-800: strukturierte Validierungsfehler, kein stiller Fallback; eine
 * fehlende profile-Zeile ist kenntlich (null) und wird per UPSERT angelegt.
 * Integration: nach dem Speichern liefert die Energiebilanz (FA-611) einen
 * Grundumsatz und die DGE-Referenz (FA-601) folgt dem Geschlecht.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { Datenquelle } from '../../src/app/Datenquelle';
import {
  ProfilDaten,
  ProfilDatenFehler,
  GESCHLECHTER,
  GUELTIGE_LEVELS,
  type ProfilAenderung,
} from '../../src/core/db/ProfilDaten';
import { PAL_FAKTOREN, EnergieBilanz } from '../../src/core/nutrition/EnergieBilanz';

let tmp: string;
let db: NodeDriver;
let daten: ProfilDaten;

const GUETIG: ProfilAenderung = {
  geburtsdatum: '1996-01-01',
  geschlecht: 'maennlich',
  gewicht_kg: 70,
  groesse_cm: 175,
  aktivitaetslevel: 'moderat',
};

function mit(a: Partial<ProfilAenderung>): ProfilAenderung {
  return { ...GUETIG, ...a };
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-profilDaten-'));
  db = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(db, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(db, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  daten = new ProfilDaten(db, 'p-1', 'Test');
});

afterAll(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('ProfilDaten.lade (FA-101)', () => {
  it('ohne profile-Zeile: null (kenntlich, FA-800 - kein stiller Default)', () => {
    expect(daten.lade()).toBeNull();
  });

  it('mit Zeile: alle Felder inkl. Groesse null und Waehrung', () => {
    db.run(
      'INSERT INTO profile (id, name, geburtsdatum, geschlecht, gewicht_kg, groesse_cm, aktivitaetslevel) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?)',
      ['p-2', 'Zweit', '1990-05-05', 'weiblich', 60, null, 'sitzend'],
    );
    const zeile = new ProfilDaten(db, 'p-2', 'Zweit').lade();
    expect(zeile).not.toBeNull();
    expect(zeile!.geburtsdatum).toBe('1990-05-05');
    expect(zeile!.geschlecht).toBe('weiblich');
    expect(zeile!.gewicht_kg).toBe(60);
    expect(zeile!.groesse_cm).toBeNull();
    expect(zeile!.aktivitaetslevel).toBe('sitzend');
    // Aufraeumen: bilanz() liest LIMIT 1 - die Zweit-Zeile wuerde FA-611 verfaelschen.
    db.run("DELETE FROM profile WHERE id = 'p-2'");
  });
});

describe('ProfilDaten.speichere (FA-102, UPSERT)', () => {
  it('Erstspeichern legt die Zeile an (Name aus der Registry), Zweit-Speichern updatet', () => {
    expect(daten.lade()).toBeNull();
    daten.speichere(GUETIG);
    const erste = daten.lade()!;
    expect(erste.name).toBe('Test');
    expect(erste.gewicht_kg).toBe(70);

    daten.speichere(mit({ geschlecht: 'weiblich', gewicht_kg: 65.5, groesse_cm: null }));
    const zweite = daten.lade()!;
    expect(zweite.id).toBe('p-1');
    expect(zweite.geschlecht).toBe('weiblich');
    expect(zweite.gewicht_kg).toBe(65.5);
    expect(zweite.groesse_cm).toBeNull();
    expect(zweite.name).toBe('Test');
  });
});

describe('ProfilDaten-Validierung (FA-800)', () => {
  it('GEBURTSDATUM_UNGUELTIG: Format + Kalender-Plausibilitaet (Schaltjahr)', () => {
    for (const d of ['1996-13-01', '01.01.1996', '', '1996-02-30', '1995-02-29']) {
      expect(() => daten.speichere(mit({ geburtsdatum: d }))).toThrowError(ProfilDatenFehler);
      try {
        daten.speichere(mit({ geburtsdatum: d }));
      } catch (e) {
        expect((e as ProfilDatenFehler).code).toBe('GEBURTSDATUM_UNGUELTIG');
      }
    }
    expect(() => daten.speichere(mit({ geburtsdatum: '1996-02-29' }))).not.toThrow();
  });

  it('GEWICHT_UNGUELTIG: 0, negativ, NaN, > 1000; Grenze 1000 gilt', () => {
    for (const g of [0, -5, NaN, 1001]) {
      expect(() => daten.speichere(mit({ gewicht_kg: g }))).toThrowError(ProfilDatenFehler);
    }
    expect(() => daten.speichere(mit({ gewicht_kg: 1000 }))).not.toThrow();
  });

  it('GROESSE_UNGUELTIG: null ok; 0/-5/301 abgelehnt', () => {
    expect(() => daten.speichere(mit({ groesse_cm: null }))).not.toThrow();
    for (const g of [0, -5, 301]) {
      try {
        daten.speichere(mit({ groesse_cm: g }));
        expect.unreachable(`${g} haette GROESSE_UNGUELTIG werfen muessen`);
      } catch (e) {
        expect((e as ProfilDatenFehler).code).toBe('GROESSE_UNGUELTIG');
      }
    }
  });

  it('GESCHLECHT_UNGUELTIG und LEVEL_UNBEKANNT; Kataloge konsistent', () => {
    try {
      daten.speichere(mit({ geschlecht: 'x' }));
      expect.unreachable('GESCHLECHT_UNGUELTIG erwartet');
    } catch (e) {
      expect((e as ProfilDatenFehler).code).toBe('GESCHLECHT_UNGUELTIG');
    }
    try {
      daten.speichere(mit({ aktivitaetslevel: 'sportlich' }));
      expect.unreachable('LEVEL_UNBEKANNT erwartet');
    } catch (e) {
      expect((e as ProfilDatenFehler).code).toBe('LEVEL_UNBEKANNT');
    }
    expect(GESCHLECHTER).toEqual(['maennlich', 'weiblich', 'divers']);
    expect(GUELTIGE_LEVELS).toEqual(Object.keys(PAL_FAKTOREN).sort());
  });
});

describe('Integration FA-611/FA-601', () => {
  it('nach dem Speichern liefert die Energiebilanz den Grundumsatz (1648,8 kcal)', () => {
    daten.speichere(GUETIG);
    const ergebnis = new EnergieBilanz(db).bilanz(
      '2027-02-01',
      '2027-02-01',
      new Date('2026-01-01T12:00:00'),
    );
    expect(ergebnis.grundumsatz_kcal).toBe(1648.8);
  });

  it('Datenquelle.profilDaten(): frischer Treiber je Aufruf (FA-852), DGE folgt', () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'q-'));
    const app = new NodeDriver(path.join(dir, 'app.db'));
    const quelle = new Datenquelle(app, {
      oeffneProfilDb: (pfad) => new NodeDriver(pfad),
      profilDatei: (id) => path.join(dir, `${id}.db`),
    });
    quelle.initialisieren();
    expect(quelle.profilDaten().lade()).toBeNull();
    expect(quelle.dgeReferenz()).toEqual({ altersgruppe: '25-51', geschlecht: 'divers' });

    quelle.profilDaten().speichere({
      geburtsdatum: '1990-06-01',
      geschlecht: 'maennlich',
      gewicht_kg: 80,
      groesse_cm: 180,
      aktivitaetslevel: 'aktiv',
    });
    const zeile = quelle.profilDaten().lade();
    expect(zeile).not.toBeNull();
    expect(zeile!.gewicht_kg).toBe(80);
    expect(zeile!.aktivitaetslevel).toBe('aktiv');
    expect(quelle.dgeReferenz()).toEqual({ altersgruppe: '25-51', geschlecht: 'maennlich' });
    app.close();
  });
});
