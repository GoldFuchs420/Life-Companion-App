/**
 * Altersgruppen-Ableitung aus dem Geburtsdatum (FA-601/FA-852):
 * dgeReferenz() liest geburtsdatum/geschlecht aus der Profil-DB und leitet
 * die DGE-Altersgruppe ab (alterVonGeburtsdatum -> altersgruppeVonAlter).
 * Ohne Profil-Zeile gilt der dokumentierte Anzeige-Default '25-51'
 * (Seed-Gruppe); fehlende Referenzzeilen anderer Gruppen bleiben
 * kenntliche FA-800-Hinweise im Screen (TC-DGE-02).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { Datenquelle } from '../../src/app/Datenquelle';

let tmp: string;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-dge-alt-'));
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

/** Profil-Zeile in der Profil-DB schreiben (Tabelle ist nach dem Seed leer). */
function schreibeProfil(dir: string, id: string, geburtsdatum: string, geschlecht: string): void {
  const db = new NodeDriver(path.join(dir, `${id}.db`));
  db.run(
    'INSERT INTO profile (id, name, geburtsdatum, geschlecht, gewicht_kg) VALUES (?, ?, ?, ?, ?) ' +
      'ON CONFLICT(id) DO UPDATE SET geburtsdatum = excluded.geburtsdatum, geschlecht = excluded.geschlecht',
    [id, 'Test', geburtsdatum, geschlecht, 70],
  );
  db.close();
}

describe('DgeReferenz: Altersgruppe aus dem Geburtsdatum (FA-601/FA-852)', () => {
  it('ohne Profil-Zeile: dokumentierter Anzeige-Default 25-51 mit geschlecht divers', () => {
    const { quelle } = neueQuelle();
    quelle.initialisieren();
    expect(quelle.dgeReferenz()).toEqual({ altersgruppe: '25-51', geschlecht: 'divers' });
  });

  it('FA-601: Altersgruppe wird aus dem Geburtsdatum abgeleitet (25-51 / 15-19 / 65+)', () => {
    const { quelle, dir } = neueQuelle();
    quelle.initialisieren();

    // Geburtsdaten bewusst so gewaehlt, dass die Gruppe bis weit nach 2030 stabil bleibt.
    schreibeProfil(dir, 'p-1', '1990-01-01', 'maennlich');
    expect(quelle.dgeReferenz().altersgruppe).toBe('25-51');
    expect(quelle.dgeReferenz().geschlecht).toBe('maennlich');

    schreibeProfil(dir, 'p-1', '2015-01-01', 'weiblich');
    expect(quelle.dgeReferenz().altersgruppe).toBe('15-19');
    expect(quelle.dgeReferenz().geschlecht).toBe('weiblich');

    schreibeProfil(dir, 'p-1', '1940-01-01', 'divers');
    expect(quelle.dgeReferenz().altersgruppe).toBe('65+');
    expect(quelle.dgeReferenz().geschlecht).toBe('divers');

    schreibeProfil(dir, 'p-1', '2024-06-01', 'maennlich');
    expect(quelle.dgeReferenz().altersgruppe).toBe('15-19');
  });

  it('unlesbares Geburtsdatum faellt kenntlich auf den dokumentierten Default zurueck', () => {
    const { quelle, dir } = neueQuelle();
    quelle.initialisieren();
    schreibeProfil(dir, 'p-1', '', 'maennlich');
    const referenz = quelle.dgeReferenz();
    expect(referenz.altersgruppe).toBe('25-51');
    expect(referenz.geschlecht).toBe('maennlich');
  });

  it('Profilwechsel: dgeReferenz folgt dem aktiven Profil (FA-852)', () => {
    const { quelle, dir } = neueQuelle();
    quelle.initialisieren();
    schreibeProfil(dir, 'p-1', '1990-01-01', 'maennlich');

    const zweit = quelle.anlegenProfil('Zweitprofil');
    schreibeProfil(dir, zweit.id, '1940-01-01', 'weiblich');

    // Aktiv ist das neue Profil -> Ableitung aus dessen Geburtsdatum.
    expect(quelle.dgeReferenz()).toEqual({ altersgruppe: '65+', geschlecht: 'weiblich' });

    quelle.wechseln('p-1');
    expect(quelle.dgeReferenz()).toEqual({ altersgruppe: '25-51', geschlecht: 'maennlich' });

    quelle.wechseln(zweit.id);
    expect(quelle.dgeReferenz()).toEqual({ altersgruppe: '65+', geschlecht: 'weiblich' });
  });
});
