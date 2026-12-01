/**
 * Einstellungen (FA-106, Issue #196, TC-I18N-03): App-Sprache in app_settings
 * (profilunabhaengig, Default de, FA-800 bei unbekanntem Wert) und Waehrung
 * je Profil (setzeWaehrung nur mit bestehender profile-Zeile, ISO-3-Code,
 * FA-800-Validierungsfehler); waehrungVonProfil folgt der Aenderung.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { Datenquelle } from '../../src/app/Datenquelle';
import { ProfilDatenFehler, type ProfilAenderung } from '../../src/core/db/ProfilDaten';
import { waehrungVonProfil, SPRACHEN } from '../../src/core/i18n/I18n';

let tmp: string;

const GUETIG: ProfilAenderung = {
  geburtsdatum: '1996-01-01',
  geschlecht: 'maennlich',
  gewicht_kg: 70,
  groesse_cm: 175,
  aktivitaetslevel: 'moderat',
};

function neueQuelle(): { quelle: Datenquelle; app: NodeDriver; dir: string } {
  const dir = fs.mkdtempSync(path.join(tmp, 'q-'));
  const app = new NodeDriver(path.join(dir, 'app.db'));
  const quelle = new Datenquelle(app, {
    oeffneProfilDb: (pfad) => new NodeDriver(pfad),
    profilDatei: (id) => path.join(dir, `${id}.db`),
  });
  quelle.initialisieren();
  return { quelle, app, dir };
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-einstellungen-'));
});

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Sprache (FA-106, app_settings)', () => {
  it('Default de ohne Eintrag; setzen haelt die Wahl fest (auch nach Neuladen)', () => {
    const { quelle, app, dir } = neueQuelle();
    expect(quelle.spracheLaden()).toBe('de');

    quelle.spracheSetzen('fr');
    expect(quelle.spracheLaden()).toBe('fr');

    // Persistenz: zweite Datenquelle auf derselben app.db liest die Wahl.
    const zweite = new Datenquelle(app, {
      oeffneProfilDb: (pfad) => new NodeDriver(pfad),
      profilDatei: (id) => path.join(dir, `${id}.db`),
    });
    zweite.initialisieren();
    expect(zweite.spracheLaden()).toBe('fr');
  });

  it('FA-800: unbekannter Wert in app_settings -> dokumentierter Default de', () => {
    const { quelle, app } = neueQuelle();
    app.run(
      "INSERT INTO app_settings (schluessel, wert) VALUES ('sprache', 'xx') "
        + 'ON CONFLICT(schluessel) DO UPDATE SET wert = excluded.wert',
    );
    expect(quelle.spracheLaden()).toBe('de');
  });

  it('SPRACHEN-Katalog deckt genau die fuenf unterstuetzten Sprachen ab', () => {
    expect(SPRACHEN).toEqual(['de', 'en', 'fr', 'it', 'es']);
  });
});

describe('Waehrung je Profil (FA-106, TC-I18N-03)', () => {
  it('setzeWaehrung ohne profile-Zeile -> false (kenntlich, FA-800)', () => {
    const { quelle } = neueQuelle();
    expect(quelle.profilDaten().lade()).toBeNull();
    expect(quelle.profilDaten().setzeWaehrung('CHF')).toBe(false);
  });

  it('mit Zeile: true + lade().waehrung geaendert; waehrungVonProfil folgt', () => {
    const { quelle } = neueQuelle();
    const daten = quelle.profilDaten();
    daten.speichere(GUETIG);
    expect(daten.lade()!.waehrung).toBe('EUR');
    expect(daten.setzeWaehrung('CHF')).toBe(true);
    expect(daten.lade()!.waehrung).toBe('CHF');
    expect(waehrungVonProfil(quelle.profilTreiber())).toBe('CHF');
  });

  it('WAEHRUNG_UNGUELTIG: kleingeschrieben, 2/4 Zeichen, leer', () => {
    const { quelle } = neueQuelle();
    const daten = quelle.profilDaten();
    daten.speichere(GUETIG);
    for (const w of ['eur', 'EU', 'EURO', '']) {
      try {
        daten.setzeWaehrung(w);
        expect.unreachable(`${w} haette WAEHRUNG_UNGUELTIG werfen muessen`);
      } catch (e) {
        expect((e as ProfilDatenFehler).code).toBe('WAEHRUNG_UNGUELTIG');
      }
    }
  });

  it('speichere mit waehrung: INSERT setzt sie, UPDATE per COALESCE unveraendert lassen', () => {
    const { quelle } = neueQuelle();
    const daten = quelle.profilDaten();
    daten.speichere({ ...GUETIG, waehrung: 'USD' });
    expect(daten.lade()!.waehrung).toBe('USD');
    // Ohne waehrung bleibt die bestehende Einstellung unberuehrt.
    daten.speichere({ ...GUETIG, gewicht_kg: 72 });
    const zeile = daten.lade()!;
    expect(zeile.waehrung).toBe('USD');
    expect(zeile.gewicht_kg).toBe(72);
  });
});
