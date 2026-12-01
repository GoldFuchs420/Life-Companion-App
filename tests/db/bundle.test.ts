/**
 * Bundle-Paritaet (Bootstrap E2, FA-850..853): das eingebettete SQL-Modul
 * (src/core/db/bundle.ts, RN-Laufzeit ohne node:fs) muss deckungsgleich mit
 * migrations/ bzw. seed/ sein und auf frischer Datei eine vollstaendige,
 * konsistente DB erzeugen.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { seedStand } from '../../src/core/db/seedCheck';
import {
  MIGRATIONEN_APP_BUNDLE,
  MIGRATIONEN_PROFILE_BUNDLE,
  SEED_APP_BUNDLE,
  SEED_PROFILE_BUNDLE,
} from '../../src/core/db/bundle';

let tmp: string;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-bundle-'));
});

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Migrations-/Seed-Bundle (Bootstrap E2)', () => {
  it('Paritaet: Bundle-Schritte deckungsgleich mit migrations/ und seed/', () => {
    const paare: Array<[string, string, typeof MIGRATIONEN_APP_BUNDLE]> = [
      ['MIGRATIONEN_APP_BUNDLE', '../../migrations/app', MIGRATIONEN_APP_BUNDLE],
      ['MIGRATIONEN_PROFILE_BUNDLE', '../../migrations/profile', MIGRATIONEN_PROFILE_BUNDLE],
      ['SEED_APP_BUNDLE', '../../seed/app', SEED_APP_BUNDLE],
      ['SEED_PROFILE_BUNDLE', '../../seed/profile', SEED_PROFILE_BUNDLE],
    ];
    for (const [name, ordner, bundle] of paare) {
      const dateien = loadSteps(path.resolve(__dirname, ordner));
      expect(dateien.map((s) => s.name), name).toEqual(bundle.map((s) => s.name));
      expect(dateien.map((s) => s.sql), name).toEqual(bundle.map((s) => s.sql));
    }
  });

  it('Bundle auf frischer Datei: vollstaendige DB, schema_version, provider_consent NULL', () => {
    const app = new NodeDriver(path.join(tmp, 'app-bundle.db'));
    applyMigrations(app, MIGRATIONEN_APP_BUNDLE);
    applySeeds(app, SEED_APP_BUNDLE, '0001');
    const profil = new NodeDriver(path.join(tmp, 'profil-bundle.db'));
    applyMigrations(profil, MIGRATIONEN_PROFILE_BUNDLE);
    applySeeds(profil, SEED_PROFILE_BUNDLE, '0001');

    const version = profil.all<{ wert: string }>(
      "SELECT wert FROM db_meta WHERE schluessel = 'schema_version'",
    )[0]!.wert;
    expect(version).toBe('0002');
    expect(seedStand(profil).vollstaendig).toBe(true);

    // app-DB: 5 Provider ohne Einwilligung (FA-507, TC-DBC-09-Paritaet)
    const consents = app.all<{ akzeptiert_am: string | null }>(
      'SELECT akzeptiert_am FROM provider_consent ORDER BY provider',
    );
    expect(consents).toHaveLength(5);
    expect(consents.every((c) => c.akzeptiert_am === null)).toBe(true);

    app.close();
    profil.close();
  });
});
