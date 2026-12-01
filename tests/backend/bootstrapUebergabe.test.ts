/**
 * Bootstrap-Uebergabe E2 (FA-500/505/507): Payload aus app.db bauen und
 * ueber BackendClient + echten Proxy-Server uebergeben. Deckt ab:
 * Voll-Spiegel der Provider mit app_settings-Overrides, nur erteilte
 * Einwilligungen (provider_consent akzeptiert_am NOT NULL, FA-507),
 * FA-800-BootstrapFehler bei unlesbarer app.db.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { BackendStartProzess } from '../../src/backend/start/BackendStart';
import { BackendClient } from '../../src/backend/client/BackendClient';
import { erzeugeStandardAdapter } from '../../src/backend/providers';
import {
  BootstrapFehler,
  erzeugeE2Payload,
  uebergebeBootstrap,
} from '../../src/backend/start/BootstrapUebergabe';

let tmp: string;
let app: NodeDriver;
const prozesse: BackendStartProzess[] = [];

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-e2-'));
  app = new NodeDriver(path.join(tmp, 'app.db'));
  applyMigrations(app, loadSteps(path.resolve(__dirname, '../../migrations/app')));
  applySeeds(app, loadSteps(path.resolve(__dirname, '../../seed/app')), '0001');
});

afterEach(async () => {
  for (const p of prozesse.splice(0)) await p.stoppen();
});

afterAll(async () => {
  for (const p of prozesse) await p.stoppen();
  app.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const OPTIONEN = {
  adapter: erzeugeStandardAdapter(),
  appVersion: '1.2.0',
  clientApiVersion: '1.0.0',
  cacheDirectory: '/data/lc/cache',
};

describe('Bootstrap-Uebergabe (E2, FA-500/505/507)', () => {
  it('Payload aus app.db: Voll-Spiegel der Provider, nur erteilte Einwilligungen', () => {
    // Overrides: usda deaktiviert, fddb hinten sortiert
    app.run("INSERT INTO app_settings (schluessel, wert) VALUES ('provider.usda.enabled', '0')");
    app.run("INSERT INTO app_settings (schluessel, wert) VALUES ('provider.fddb.order', '9')");
    // Zwei Einwilligungen erteilt, drei bleiben NULL (missing)
    app.run("UPDATE provider_consent SET akzeptiert_am = '2026-12-01T07:00:00.000Z' WHERE provider = 'openfoodfacts'");
    app.run("UPDATE provider_consent SET akzeptiert_am = '2026-12-01T07:05:00.000Z' WHERE provider = 'rewe'");

    const payload = erzeugeE2Payload(app, OPTIONEN);
    expect(payload.appVersion).toBe('1.2.0');
    expect(payload.locale).toBe('de-DE');
    expect(payload.providers).toHaveLength(5);

    const usda = payload.providers.find((p) => p.providerId === 'usda')!;
    expect(usda.enabled).toBe(false);
    const fddb = payload.providers.find((p) => p.providerId === 'fddb')!;
    expect(fddb.order).toBe(9);
    const off = payload.providers.find((p) => p.providerId === 'openfoodfacts')!;
    expect(off.enabled).toBe(true);
    expect(off.order).toBe(1);

    expect(payload.consents.map((c) => c.providerId)).toEqual(['openfoodfacts', 'rewe']);
    expect(payload.consents.every((c) => c.granted && c.grantedAt.length > 0)).toBe(true);
  });

  it('Uebergabe ueber echten Server: accepted + effectiveConsents, E3 spiegelt Lage', async () => {
    const prozess = new BackendStartProzess();
    prozesse.push(prozess);
    await prozess.starten();

    const client = new BackendClient(`http://127.0.0.1:${prozess.port}/api/v1`, {
      versuche: 3,
      warteMs: 1,
      timeoutMs: 2000,
    });
    await client.handshake();

    const antwort = await uebergebeBootstrap(client, app, OPTIONEN);
    expect(antwort.accepted).toBe(true);
    expect(antwort.effectiveConsents).toBe(2);

    const zustand = await client.anforden<
      Array<{ providerId: string; consent: string; enabled: boolean; order: number }>
    >('GET', '/providers');
    const off = zustand.find((z) => z.providerId === 'openfoodfacts')!;
    expect(off.consent).toBe('granted');
    const rewe = zustand.find((z) => z.providerId === 'rewe')!;
    expect(rewe.consent).toBe('granted');
    // usda: Einwilligung NULL -> missing; Override enabled=0 wurde uebernommen
    const usda = zustand.find((z) => z.providerId === 'usda')!;
    expect(usda.consent).toBe('missing');
    expect(usda.enabled).toBe(false);
    // dritt-Provider ohne Einwilligung -> missing
    const fddb = zustand.find((z) => z.providerId === 'fddb')!;
    expect(fddb.consent).toBe('missing');
  });

  it('FA-800: unlesbare app.db -> strukturierter BootstrapFehler statt Absturz', () => {
    const kaputt = new NodeDriver(path.join(tmp, 'kaputt.db'));
    try {
      expect(() => erzeugeE2Payload(kaputt, OPTIONEN)).toThrow(BootstrapFehler);
      try {
        erzeugeE2Payload(kaputt, OPTIONEN);
      } catch (e) {
        expect((e as BootstrapFehler).code).toBe('APP_DB_UNLESBAR');
        expect((e as BootstrapFehler).fallback).toBe('app_ohne_backend');
      }
    } finally {
      kaputt.close();
    }
  });
});
