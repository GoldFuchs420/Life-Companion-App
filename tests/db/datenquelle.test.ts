/**
 * Datenquelle (Live-Verdrahtung, Bootstrap/FA-851..853): app.db-Init ueber das
 * BUNDLE, aktives Profil in app_settings, Profil-Wechsel/-Loeschung,
 * Wochenansicht-Lader je Profil mit strikter Isolation (TC-DBC-06),
 * FA-800-Seed-Hinweis (FA-853).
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
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-quelle-'));
});

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function neueQuelle(seeden = true): { quelle: Datenquelle; app: NodeDriver; dir: string } {
  // Eigenes Verzeichnis je Quelle, damit sich Profil-Dateien nicht teilen.
  const dir = fs.mkdtempSync(path.join(tmp, 'q-'));
  const app = new NodeDriver(path.join(dir, 'app.db'));
  const quelle = new Datenquelle(app, {
    oeffneProfilDb: (pfad) => new NodeDriver(pfad),
    profilDatei: (id) => path.join(dir, `${id}.db`),
    seeden,
  });
  return { quelle, app, dir };
}

describe('Datenquelle (Live-Verdrahtung des ersten Screens)', () => {
  it('Erstinbetriebnahme: Standardprofil angelegt, geseedet, Wochenansicht-Lader liefert Daten', () => {
    const { quelle, app, dir } = neueQuelle();
    const ergebnis = quelle.initialisieren();
    expect(ergebnis.aktivesProfil.id).toBe('p-1');
    expect(ergebnis.aktivesProfil.name).toBe('Standardprofil');
    expect(ergebnis.anzahlProfile).toBe(1);
    expect(ergebnis.seedHinweis).toBeNull();

    // Wochenansicht-Lader laeuft gegen die Profil-DB (initial leer)
    const lader = quelle.wochenansichtLader();
    expect(lader('2026-03-02', '2026-03-08').instanzen).toEqual([]);

    // Aktivitaet in der PROFIL-DB (zweite Verbindung auf dieselbe Datei)
    const sport = new NodeDriver(path.join(dir, 'p-1.db'))
      .all<{ id: number }>("SELECT id FROM category WHERE name = 'Sport'")[0]!.id;
    const profil = new NodeDriver(path.join(dir, 'p-1.db'));
    profil.run(
      "INSERT INTO activity (id, titel, typ, kategorie_id, prioritaet, start, ende) " +
        "VALUES ('a-1', 'Test', 'normal', ?, 'verfuegbar', '2026-03-03T08:00', '2026-03-03T09:00')",
      [sport],
    );
    profil.close();
    expect(lader('2026-03-02', '2026-03-08').instanzen.map((i) => i.titel)).toEqual(['Test']);

    app.close();
    quelle.schliessen();
  });

  it('Aktiv-Profil wird persistiert; Wechsel isoliert (TC-DBC-06) und ueberlebt Neustart', () => {
    const { quelle, app } = neueQuelle();
    quelle.initialisieren();
    const p2 = quelle.anlegenProfil('Zweitprofil');
    expect(p2.id).toBe('p-2');
    expect(quelle.aktivesProfil.id).toBe('p-2');

    // Isolation: Aktivitaet in p2 ist in p1 nicht sichtbar
    const lader2 = quelle.wochenansichtLader();
    expect(lader2('2026-03-02', '2026-03-08').instanzen).toHaveLength(0);

    quelle.wechseln('p-1');
    expect(quelle.aktivesProfil.id).toBe('p-1');

    // Neustart: neue Datenquelle auf derselben app.db liest aktiv_profil
    const zweite = new Datenquelle(app, {
      oeffneProfilDb: (pfad) => new NodeDriver(pfad),
      profilDatei: (id) => path.join(tmp, `${id}.db`),
    });
    const wieder = zweite.initialisieren();
    expect(wieder.aktivesProfil.id).toBe('p-1');
    expect(wieder.anzahlProfile).toBe(2);
    zweite.schliessen();

    app.close();
    quelle.schliessen();
  });

  it('FA-800: unbekanntes Profil, letztes Profil, Loeschung des aktiven Profils faengt ab', () => {
    const { quelle, app } = neueQuelle();
    quelle.initialisieren();
    quelle.anlegenProfil('Zweit');

    expect(() => quelle.wechseln('gibts-nicht')).toThrow(ProfilFehler);
    try {
      quelle.wechseln('gibts-nicht');
    } catch (e) {
      expect((e as ProfilFehler).code).toBe('PROFIL_UNBEKANNT');
    }

    quelle.wechseln('p-2');
    const entfernt = quelle.loeschen('p-2', (pfad) => fs.rmSync(pfad, { force: true }));
    expect(entfernt.id).toBe('p-2');
    // aktives Loch -> automatisch erstes Rest-Profil
    expect(quelle.aktivesProfil.id).toBe('p-1');

    // letztes Profil bleibt bestehen
    expect(() => quelle.loeschen('p-1', () => undefined)).toThrow(ProfilFehler);
    try {
      quelle.loeschen('p-1', () => undefined);
    } catch (e) {
      expect((e as ProfilFehler).code).toBe('LETZTES_PROFIL');
    }
    expect(quelle.profilListe()).toHaveLength(1);

    app.close();
    quelle.schliessen();
  });

  it('FA-853: fehlende Seeds -> FA-800-Re-Import-Hinweis statt Absturz', () => {
    const { quelle, app } = neueQuelle(false);
    const ergebnis = quelle.initialisieren();
    expect(ergebnis.seedHinweis).toContain('FA-800');
    expect(ergebnis.seedHinweis).toContain('Re-Import');
    // die App laeuft weiter: Wochenansicht-Lader funktioniert trotzdem
    expect(quelle.wochenansichtLader()('2026-03-02', '2026-03-08').instanzen).toEqual([]);
    app.close();
    quelle.schliessen();
  });
  it('Wochenansicht- und Kategorie-Lader folgen dem aktiven Profil (FA-852, FA-800-Sicherheit)', () => {
    const { quelle, dir } = neueQuelle();
    quelle.initialisieren();

    // Lader VOR dem Wechsel erzeugen: sie muessen nach dem Wechsel die neue
    // Profil-DB lesen, nicht still die alte (veralteter Treiber = FA-800-Risiko).
    const lader = quelle.wochenansichtLader();
    const katLader = quelle.kategorieLader();

    const zweit = quelle.anlegenProfil('Zweitprofil'); // wechselt zu p-2 und oeffnet die DB
    expect(zweit.id).toBe('p-2');

    // Aktivitaet in der Zweitprofil-DB einfuegen (zweite Verbindung).
    const p2 = new NodeDriver(path.join(dir, 'p-2.db'));
    p2.run(
      'INSERT INTO activity (id, titel, typ, kategorie_id, prioritaet, start, ende) ' +
        "VALUES ('p2-lauf', 'Zweitprofil-Lauf', 'normal', 1, 'verfuegbar', '2026-03-02T08:00', '2026-03-02T09:00')",
    );
    p2.close();

    // Der VOR dem Wechsel erzeugte Lader liest jetzt die Zweitprofil-DB.
    const ansicht = lader('2026-03-02', '2026-03-08');
    expect(ansicht.instanzen.map((i) => i.aktivitaet_id)).toEqual(['p2-lauf']);
    expect(katLader()).toHaveLength(7); // Seeds des Zweitprofils

    // Wechsel zurueck: derselbe Lader liest wieder p-1 (ohne die Test-Aktivitaet).
    quelle.wechseln('p-1');
    expect(lader('2026-03-02', '2026-03-08').instanzen).toHaveLength(0);
  });
});
