/**
 * TC-DBC-10 (FA-851): Laufzeit-Verbindungen - max. 2 offene Verbindungen
 * (app.db + aktives Profil). Die Datenquelle schliesst inaktive Profil-
 * Treiber bei jedem Wechsel/Loeschen; ein spaeterer Wechsel oeffnet die
 * DB neu (Daten bleiben erhalten, Isolation TC-DBC-06 unberuehrt).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { Datenquelle } from '../../src/app/Datenquelle';

let tmp: string;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-dbc10-'));
});

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function neueQuelle(): { quelle: Datenquelle; dir: string } {
  const dir = fs.mkdtempSync(path.join(tmp, 'q-'));
  const app = new NodeDriver(path.join(dir, 'app.db'));
  const quelle = new Datenquelle(app, {
    oeffneProfilDb: (pfad) => new NodeDriver(pfad),
    profilDatei: (id) => path.join(dir, `${id}.db`),
  });
  return { quelle, dir };
}

describe('TC-DBC-10: max. 2 offene Verbindungen (app.db + aktives Profil, FA-851)', () => {
  it('Wechsel unter drei Profilen haelt genau eine Profil-Verbindung offen; alte sind geschlossen', () => {
    const { quelle } = neueQuelle();
    quelle.initialisieren();
    expect(quelle.offeneProfilVerbindungen()).toBe(1);

    const ersterTreiber = quelle.profilTreiber();
    const zweit = quelle.anlegenProfil('Zweitprofil');
    expect(quelle.offeneProfilVerbindungen()).toBe(1);
    // Der Treiber des VORHERIGEN Profils ist geschlossen (FA-800: nutzbar fuer nichts mehr).
    expect(() => ersterTreiber.all('SELECT 1')).toThrow();

    const dritt = quelle.anlegenProfil('Drittprofil');
    expect(quelle.offeneProfilVerbindungen()).toBe(1);

    // Hin- und herwechseln: der Cache bleibt bei genau einem Treiber.
    quelle.wechseln('p-1');
    expect(quelle.offeneProfilVerbindungen()).toBe(1);
    quelle.wechseln(zweit.id);
    expect(quelle.offeneProfilVerbindungen()).toBe(1);
    quelle.wechseln(dritt.id);
    expect(quelle.offeneProfilVerbindungen()).toBe(1);
    expect(quelle.aktivesProfil.id).toBe(dritt.id);
  });

  it('nach Reopen sind die Daten vollstaendig da (Isolation TC-DBC-06 unberuehrt)', () => {
    const { quelle, dir } = neueQuelle();
    quelle.initialisieren();

    // Aktivitaet in p-1 schreiben
    const sport = new NodeDriver(path.join(dir, 'p-1.db'))
      .all<{ id: number }>("SELECT id FROM category WHERE name = 'Sport'")[0]!.id;
    const p1 = new NodeDriver(path.join(dir, 'p-1.db'));
    p1.run(
      "INSERT INTO activity (id, titel, typ, kategorie_id, prioritaet, start, ende) " +
        "VALUES ('a-1', 'Laufen', 'normal', ?, 'verfuegbar', '2026-03-03T08:00', '2026-03-03T09:00')",
      [sport],
    );
    p1.close();

    const zweit = quelle.anlegenProfil('Zweitprofil');
    const laderZweit = quelle.wochenansichtLader();
    expect(laderZweit('2026-03-02', '2026-03-08').instanzen).toEqual([]);

    // Zurueck zu p-1: Verbindung wird neu geoeffnet, Daten sind da
    quelle.wechseln('p-1');
    const laderP1 = quelle.wochenansichtLader();
    expect(laderP1('2026-03-02', '2026-03-08').instanzen.map((i) => i.titel)).toEqual(['Laufen']);
    expect(quelle.offeneProfilVerbindungen()).toBe(1);

    // Zweitprofil bleibt isoliert
    quelle.wechseln(zweit.id);
    expect(quelle.wochenansichtLader()('2026-03-02', '2026-03-08').instanzen).toEqual([]);
    expect(quelle.offeneProfilVerbindungen()).toBe(1);
  });

  it('Loeschung: geloeschter Treiber ist geschlossen, Rest-Profil bleibt offen', () => {
    const { quelle } = neueQuelle();
    quelle.initialisieren();
    const zweit = quelle.anlegenProfil('Zweitprofil');
    const geloeschterTreiber = quelle.profilTreiber();

    quelle.loeschen(zweit.id, () => undefined);
    expect(() => geloeschterTreiber.all('SELECT 1')).toThrow();
    expect(quelle.offeneProfilVerbindungen()).toBe(1);
    expect(quelle.aktivesProfil.id).toBe('p-1');
    expect(() => quelle.profilTreiber().all('SELECT COUNT(*) FROM category')).not.toThrow();
  });
});
