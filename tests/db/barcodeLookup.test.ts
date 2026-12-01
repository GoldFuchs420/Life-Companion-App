/**
 * BarcodeLookup (FA-410, Issue #102): optionales Barcode-Feld an der Zutat.
 * Pruefziffernkontrolle (EAN-8/UPC-A/EAN-13, App-seitig), lokale Zutat zum
 * Barcode (offline FA-800-sicher vor dem Provider-Lookup), E8-Lookup ueber
 * das Backend (Standard openfoodfacts FA-502; 404 NOT_FOUND -> null, kein
 * Fehler-Dialog FA-503) und ViewModel-Mapping auf FA-800-Hinweise. Commit
 * bleibt beim Nutzer (FA-304/FA-503, committen() unverändert).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { IngredientDao } from '../../src/core/dao/IngredientDao';
import { BackendClient, BackendFehler } from '../../src/backend/client/BackendClient';
import { eanPruefen, lookupBarcode, zutatLokal } from '../../src/core/suche/BarcodeLookup';
import { SucheViewModel } from '../../src/view/suche/SucheViewModel';

const EAN13 = '4006381333931';

let tmp: string;
let appDb: NodeDriver;
let profil: NodeDriver;

type FetchAufruf = { url: string };
function clientMit(antworten: Map<string, { status: number; koerper: string }>) {
  const aufrufe: FetchAufruf[] = [];
  const fetchImpl = async (url: string) => {
    aufrufe.push({ url });
    const pfad = url.replace(/^https?:\/\/[^/]+/, '');
    const antwort = antworten.get(pfad) ?? { status: 500, koerper: '{}' };
    return {
      ok: antwort.status >= 200 && antwort.status < 300,
      status: antwort.status,
      text: async () => antwort.koerper,
    };
  };
  const client = new BackendClient('http://127.0.0.1:59999', { fetchImpl, warteFn: async () => {} });
  return { client, aufrufe };
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-barcode-'));
  appDb = new NodeDriver(path.join(tmp, 'app.db'));
  profil = new NodeDriver(path.join(tmp, 'p1.db'));
  const schritte = loadSteps(path.resolve(__dirname, '../../migrations/app'));
  applyMigrations(appDb, schritte);
  applyMigrations(profil, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profil, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
});

afterAll(() => {
  appDb.close();
  profil.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('eanPruefen (FA-410)', () => {
  it('EAN-13/UPC-A/EAN-8 mit gueltiger Pruefziffer; Fehlerfaelle false', () => {
    expect(eanPruefen(EAN13)).toBe(true); // EAN-13, Pruefziffer 1
    expect(eanPruefen('036000291452')).toBe(true); // UPC-A, Pruefziffer 2
    expect(eanPruefen('73513537')).toBe(true); // EAN-8, Pruefziffer 7
    expect(eanPruefen('4006381333932')).toBe(false); // Pruefziffer falsch
    expect(eanPruefen('123')).toBe(false); // zu kurz
    expect(eanPruefen('40063813339310')).toBe(false); // zu lang
    expect(eanPruefen('400638133393x')).toBe(false); // Nicht-Ziffer
    expect(eanPruefen('')).toBe(false);
  });
});

describe('zutatLokal (FA-410)', () => {
  it('Lokale Zutat mit Barcode gefunden; unbekannter Barcode -> null', () => {
    new IngredientDao(profil).create({ name: 'Hafer (D)', basis_einheit: 'g', barcode: EAN13 });
    expect(zutatLokal(profil, EAN13)).toEqual({ id: expect.any(String), name: 'Hafer (D)' });
    expect(zutatLokal(profil, '036000291452')).toBeNull();
  });
});

describe('lookupBarcode (FA-410, E8)', () => {
  it('Treffer: GET /api/v1/barcode/{code} -> erster SearchResult', async () => {
    const treffer = { resultId: 'openfoodfacts::x', kind: 'ingredient', providerId: 'openfoodfacts' };
    const { client, aufrufe } = clientMit(
      new Map([
        ['/health', { status: 200, koerper: JSON.stringify({ apiVersion: '1.0' }) }],
        [`/api/v1/barcode/${EAN13}`, { status: 200, koerper: JSON.stringify({ results: [treffer] }) }],
      ]),
    );
    await client.handshake();
    const res = await lookupBarcode(client, EAN13);
    expect(res?.resultId).toBe('openfoodfacts::x');
    expect(aufrufe.some((a) => a.url.endsWith(`/api/v1/barcode/${EAN13}`))).toBe(true);
  });

  it('404 NOT_FOUND -> null, kein Fehler-Dialog (FA-503)', async () => {
    const { client } = clientMit(
      new Map([
        ['/health', { status: 200, koerper: JSON.stringify({ apiVersion: '1.0' }) }],
        [`/api/v1/barcode/${EAN13}`, { status: 404, koerper: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'kein Treffer' } }) }],
      ]),
    );
    await client.handshake();
    await expect(lookupBarcode(client, EAN13)).resolves.toBeNull();
  });

  it('Andere Backend-Fehler werden durchgereicht (FA-800-Mapping im ViewModel)', async () => {
    const { client } = clientMit(
      new Map([
        ['/health', { status: 200, koerper: JSON.stringify({ apiVersion: '1.0' }) }],
        [`/api/v1/barcode/${EAN13}`, { status: 503, koerper: JSON.stringify({ error: { code: 'PROVIDER_UNAVAILABLE', message: 'Provider offline' } }) }],
      ]),
    );
    await client.handshake();
    await expect(lookupBarcode(client, EAN13)).rejects.toBeInstanceOf(BackendFehler);
  });
});

describe('SucheViewModel.barcodeSuchen (FA-410/FA-800)', () => {
  it('Ungueltiger Barcode -> FA-800-Hinweis ohne Lookup', async () => {
    const vm = new SucheViewModel(null, appDb, () => profil);
    const res = await vm.barcodeSuchen('123');
    expect(res.treffer).toHaveLength(0);
    expect(res.lokal).toBeNull();
    expect(res.hinweis).toContain('Barcode');
  });

  it('Lokal vorhandene Zutat -> Hinweis statt Provider-Duplikat (offline FA-800-sicher)', async () => {
    const vm = new SucheViewModel(null, appDb, () => profil);
    const res = await vm.barcodeSuchen(EAN13);
    expect(res.lokal?.name).toBe('Hafer (D)');
    expect(res.treffer).toHaveLength(0);
    expect(res.hinweis).toBeNull();
  });

  it('Ohne Backend -> FA-800-Hinweis (app_ohne_backend-Verhalten)', async () => {
    const vm = new SucheViewModel(null, appDb, () => profil);
    const res = await vm.barcodeSuchen('036000291452');
    expect(res.treffer).toHaveLength(0);
    expect(res.lokal).toBeNull();
    expect(res.hinweis).toContain('Backend');
  });
});
