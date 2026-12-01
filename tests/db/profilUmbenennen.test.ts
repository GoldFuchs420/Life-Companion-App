/**
 * FA-100: Profil umbenennen (TC-DBC-11) - nur der Anzeigename aendert sich,
 * ID/DB-Datei/Daten bleiben unberuehrt; FA-800: leerer/zulanger Name und
 * unbekannte ID sind strukturierte Fehler. Das aktive Profil zieht sofort
 * nach (Datenquelle.benenneProfilUm).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { ProfilFehler } from '../../src/core/db/ProfilVerwaltung';
import { Datenquelle } from '../../src/app/Datenquelle';

let tmp: string;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-rename-'));
});

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function neueQuelle(): { quelle: Datenquelle; dir: string } {
  const dir = fs.mkdtempSync(path.join(tmp, 'r-'));
  const app = new NodeDriver(path.join(dir, 'app.db'));
  const quelle = new Datenquelle(app, {
    oeffneProfilDb: (pfad) => new NodeDriver(pfad),
    profilDatei: (id) => path.join(dir, `${id}.db`),
  });
  return { quelle, dir };
}

describe('Profil umbenennen (FA-100)', () => {
  it('TC-DBC-08: Umbenennen aendert nur den Namen, ID/Daten bleiben unberuehrt', () => {
    const { quelle, dir } = neueQuelle();
    quelle.initialisieren();
    quelle.anlegenProfil('Zweitprofil');

    const aktualisiert = quelle.benenneProfilUm('p-1', 'Mein Kalender');
    expect(aktualisiert.name).toBe('Mein Kalender');
    expect(aktualisiert.id).toBe('p-1');
    expect(aktualisiert.db_datei).toContain('p-1.db');

    // Registry aktualisiert, DB-Datei unveraendert vorhanden
    const eintraege = quelle.profilListe();
    expect(eintraege.find((p) => p.id === 'p-1')!.name).toBe('Mein Kalender');
    expect(fs.existsSync(path.join(dir, 'p-1.db'))).toBe(true);

    // Daten der Profil-DB bleiben erhalten (Isolation unberuehrt)
    expect(fs.existsSync(path.join(dir, 'p-2.db'))).toBe(true);
  });

  it('Aktives Profil zieht beim Umbenennen sofort nach', () => {
    const { quelle } = neueQuelle();
    quelle.initialisieren();
    quelle.benenneProfilUm('p-1', 'Umbenannt');
    expect(quelle.aktivesProfil.name).toBe('Umbenannt');
  });

  it('FA-800: leerer Name -> NAME_UNGUELTIG, unbekannte ID -> PROFIL_UNBEKANNT', () => {
    const { quelle } = neueQuelle();
    quelle.initialisieren();
    expect(() => quelle.benenneProfilUm('p-1', '   ')).toThrowError(
      expect.objectContaining({ code: 'NAME_UNGUELTIG' }),
    );
    expect(() => quelle.benenneProfilUm('p-x', 'Neu')).toThrowError(
      expect.objectContaining({ code: 'PROFIL_UNBEKANNT' }),
    );
  });

  it('FA-800: zu langer Name (> 80 Zeichen) -> NAME_UNGUELTIG', () => {
    const { quelle } = neueQuelle();
    quelle.initialisieren();
    expect(() => quelle.benenneProfilUm('p-1', 'x'.repeat(81))).toThrowError(
      expect.objectContaining({ code: 'NAME_UNGUELTIG' }),
    );
  });
});
