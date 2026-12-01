import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import {
  I18n,
  LOCALE_VON,
  SPRACHEN,
  STANDARD_SPRACHE,
  STANDARD_WAEHRUNG,
  WOERTERBUECHER,
  formatiereWaehrung,
  waehrungVonProfil,
} from '../../src/core/i18n/I18n';

let tmp: string;
let profil: NodeDriver;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-i18n-'));
  profil = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profil, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profil, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  profil.run(
    "INSERT INTO profile (id, name, geburtsdatum, geschlecht, gewicht_kg) VALUES ('p-1', 'Test', '1990-01-01', 'divers', 70)",
  );
});

afterAll(() => {
  profil.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('I18n (FA-106)', () => {
  it('TC-I18N-01: alle f\u00fcnf Sprachen vollst\u00e4ndig (DE/EN/FR/IT/ES)', () => {
    expect([...SPRACHEN]).toEqual(['de', 'en', 'fr', 'it', 'es']);
    expect(Object.keys(LOCALE_VON)).toHaveLength(5);
    const schluessel = Object.keys(WOERTERBUECHER[STANDARD_SPRACHE]);
    expect(schluessel.length).toBeGreaterThanOrEqual(15);
    for (const sprache of SPRACHEN) {
      for (const k of schluessel) {
        const text = WOERTERBUECHER[sprache][k];
        expect(typeof text, `${sprache}/${k}`).toBe('string');
        expect((text ?? '').length, `${sprache}/${k}`).toBeGreaterThan(0);
      }
    }
  });

  it('TC-I18N-02: fehlende \u00dcbersetzung -> sichtbarer Fallback Deutsch, keine rohen Keys', () => {
    const i18n = new I18n('en');
    expect(i18n.t('speichern')).toBe('Save');

    const buch = WOERTERBUECHER.en;
    const gesichert = buch.speichern;
    delete buch.speichern;
    try {
      // Fehlender Schl\u00fcssel in EN -> deutscher Fallback (kein roher Key)
      expect(i18n.t('speichern')).toBe('Speichern');
    } finally {
      buch.speichern = gesichert!;
    }

    // V\u00f6llig unbekannter Schl\u00fcssel: Schluessel selbst, kein Absturz (FA-800)
    expect(i18n.t('gibts_nicht')).toBe('gibts_nicht');

    // Parameter-Interpolation inkl. Deutsch-Fallback im Falle fehlender Uebersetzung
    expect(i18n.t('hinweis_unvollstaendig_erfasst', { anzahl: 3 })).toBe(
      'Days with incompletely recorded entries: 3',
    );

    // Sprachwechsel zur Laufzeit ohne Datenverlust (FA-106)
    i18n.setSprache('es');
    expect(i18n.sprache).toBe('es');
    expect(i18n.t('heute')).toBe('Hoy');
  });

  it('TC-I18N-03: W\u00e4hrung folgt der Profil-Einstellung (Standard EUR)', () => {
    expect(waehrungVonProfil(profil)).toBe('EUR');

    const eur = formatiereWaehrung(13.37, waehrungVonProfil(profil), 'de');
    expect(eur).toContain('13,37');
    expect(eur).toContain('\u20ac');

    // Profil-Einstellung schaltet die Waehrung, nicht die Geraete-Sprache
    profil.run("UPDATE profile SET waehrung = 'USD' WHERE id = 'p-1'");
    expect(waehrungVonProfil(profil)).toBe('USD');
    const usd = formatiereWaehrung(13.37, waehrungVonProfil(profil), 'de');
    expect(usd).not.toContain('\u20ac');
    expect(usd).toContain('13,37');
    profil.run("UPDATE profile SET waehrung = 'EUR' WHERE id = 'p-1'");

    // FA-800: unbekannte Waehrung -> kein Absturz
    expect(() => formatiereWaehrung(1, 'XXX_FAKE', 'de')).not.toThrow();
  });
});
