/**
 * Suche/Commit-Kern-Tests (FA-501..507, TC-PRV/TC-FEH-Ergaenzung):
 * - Einwilligung (FA-507) in app.db: setzen/lesen/widerrufen, Persistenz.
 * - sucheZutaten (E6): Begriff-Regel, URL-Encoding, BackendFehler-Durchreich.
 * - commitZutat (FA-503): Draft -> Zutat mit Nährwerten (µg-normiert 1:1,
 *   quelle = providerId), DRAFT_UNGUELTIG bei Rezept-Treffer.
 * - SucheViewModel: FA-800-Mapping ohne Backend / bei BackendFehlern.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { BackendClient, BackendFehler } from '../../src/backend/client/BackendClient';
import type { SearchResult, IngredientDraft } from '../../src/backend/proxy/types';
import {
  einwilligungSetzen,
  einwilligungVon,
  einwilligungZurueckziehen,
  sucheZutaten,
  commitZutat,
  SucheFehler,
} from '../../src/core/suche/SucheCommit';
import { SucheViewModel } from '../../src/view/suche/SucheViewModel';
import { I18n } from '../../src/core/i18n/I18n';

let tmp: string;
let appDb: NodeDriver;
let profilDb: NodeDriver;

const TREFFER: SearchResult = {
  resultId: 'openfoodfacts::4006381333931',
  kind: 'ingredient',
  providerId: 'openfoodfacts',
  queriedAt: '2027-01-01T10:00:00.000Z',
  fromCache: false,
  sourceUrl: 'https://world.openfoodfacts.org/product/4006381333931',
  fidelity: 'teilweise',
  draft: {
    kind: 'ingredient',
    name: 'Haferflocken',
    basisEinheit: 'g',
    stueckgewichtG: null,
    dichteGProMl: null,
    barcode: '4006381333931',
    nutrients: [
      { nutrientName: 'Eiwei\u00df', wertNormiertPro100: 13_500_000, einheit: 'g', stufe: 'pflichtkern', angegeben: true },
      { nutrientName: 'Fett', wertNormiertPro100: 7_000_000, einheit: 'g', stufe: 'pflichtkern', angegeben: true },
      { nutrientName: 'Kohlenhydrate', wertNormiertPro100: null, einheit: 'g', stufe: 'pflichtkern', angegeben: false },
      { nutrientName: 'Vitamin D', wertNormiertPro100: 3, einheit: '\u00b5g', stufe: 'empfohlen', angegeben: true },
    ],
  } as IngredientDraft,
} as unknown as SearchResult;

function fakeClient(
  antworten: Record<string, { ok: boolean; koerper: unknown }>,
): BackendClient {
  return new BackendClient('http://127.0.0.1:1/api/v1', {
    fetchImpl: async (url) => {
      const pfad = url.replace('http://127.0.0.1:1/api/v1', '');
      if (pfad === '/health') {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ status: 'ok', apiVersion: '1.0.0', minClientApiVersion: '1.0.0' }),
        };
      }
      const hit = antworten[pfad];
      if (!hit) throw new Error(`unerwarteter Pfad ${pfad}`);
      return { ok: hit.ok, status: hit.ok ? 200 : 400, text: async () => JSON.stringify(hit.koerper) };
    },
    versuche: 1,
    warteFn: async () => undefined,
  });
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-suche-'));
  appDb = new NodeDriver(path.join(tmp, 'app.db'));
  applyMigrations(appDb, loadSteps(path.resolve(__dirname, '../../migrations/app')));
  profilDb = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profilDb, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profilDb, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
});

describe('Einwilligung FA-507 (provider_consent in app.db)', () => {
  it('TC-SUCHE-01: ohne Einwilligung null, nach Setzen Zeitstempel, nach Widerruf null', () => {
    expect(einwilligungVon(appDb, 'openfoodfacts')).toBeNull();
    const fest = new Date('2027-01-01T08:00:00.000Z');
    einwilligungSetzen(appDb, 'openfoodfacts', fest);
    expect(einwilligungVon(appDb, 'openfoodfacts')).toBe(fest.toISOString());
    // Einmalig: erneutes Setzen ersetzt die Zeile, bleibt genau eine pro Provider.
    einwilligungSetzen(appDb, 'openfoodfacts', new Date('2027-01-02T08:00:00.000Z'));
    const zeilen = appDb.all<{ provider: string }>(
      "SELECT provider FROM provider_consent WHERE provider = 'openfoodfacts'",
    );
    expect(zeilen).toHaveLength(1);
    einwilligungZurueckziehen(appDb, 'openfoodfacts');
    expect(einwilligungVon(appDb, 'openfoodfacts')).toBeNull();
  });

  it('TC-SUCHE-02: ViewModel-Toggle (einwilligungSetzen/Widerruf) spiegelt die DB', () => {
    const vm = new SucheViewModel(null, appDb, () => profilDb, new I18n('de'));
    expect(vm.einwilligung('usda')).toBe(false);
    vm.einwilligungSetzen('usda', true);
    expect(vm.einwilligung('usda')).toBe(true);
    vm.einwilligungSetzen('usda', false);
    expect(vm.einwilligung('usda')).toBe(false);
  });
});

describe('sucheZutaten (E6, FA-505/506)', () => {
  it('TC-SUCHE-03: Begriff < 2 Zeichen -> SucheFehler BEGRIFF_KURZ (FA-800)', async () => {
    await expect(sucheZutaten(fakeClient({}), ' H ', 'openfoodfacts')).rejects.toMatchObject({
      code: 'BEGRIFF_KURZ',
    });
  });

  it('TC-SUCHE-04: GET mit URL-encoding und results-Extraktion', async () => {
    const client = fakeClient({
      '/api/v1/search/ingredients?query=Hafer%20flocken&providerId=openfoodfacts&limit=20&allowCache=true':
        { ok: true, koerper: { results: [TREFFER], queryTerms: ['Hafer flocken'], providerId: 'openfoodfacts' } },
    });
    await client.handshake(); // FA-506: Endpunkte sind erst nach Handshake offen
    const treffer = await sucheZutaten(client, 'Hafer flocken', 'openfoodfacts');
    expect(treffer).toHaveLength(1);
    expect(treffer[0]!.resultId).toBe('openfoodfacts::4006381333931');
  });

  it('TC-SUCHE-05: BackendFehler (CONSENT_REQUIRED) wird strukturiert durchgereicht', async () => {
    const client = fakeClient({
      '/api/v1/search/ingredients?query=Hafer&providerId=fddb&limit=20&allowCache=true': {
        ok: false,
        koerper: {
          error: {
            code: 'CONSENT_REQUIRED',
            message: 'Einwilligung fehlt',
            providerId: 'fddb',
            retryable: false,
            fallback: 'einwilligung_einholen',
            queriedAt: '2027-01-01T10:00:00.000Z',
          },
        },
      },
    });
    await client.handshake();
    await expect(sucheZutaten(client, 'Hafer', 'fddb')).rejects.toBeInstanceOf(BackendFehler);
  });

  it('TC-SUCHE-06: ohne Client (App ohne Backend) -> SucheFehler KEIN_BACKEND (FA-800)', async () => {
    await expect(sucheZutaten(null, 'Hafer', 'openfoodfacts')).rejects.toMatchObject({
      code: 'KEIN_BACKEND',
    });
  });
});

describe('commitZutat (FA-503)', () => {
  it('TC-SUCHE-07: Draft -> Zutat; nur angegebene Nährwerte, µg 1:1, quelle = Provider', () => {
    const id = commitZutat(profilDb, TREFFER);
    expect(id).toBeTruthy();
    const zeile = profilDb.all<{ name: string; barcode: string | null; basis_einheit: string }>(
      'SELECT name, barcode, basis_einheit FROM ingredient WHERE id = ?',
      [id],
    )[0]!;
    expect(zeile.name).toBe('Haferflocken');
    expect(zeile.barcode).toBe('4006381333931');
    expect(zeile.basis_einheit).toBe('g');
    const werte = profilDb.all<{ nutrient_name: string; wert_normiert_pro_100: number; quelle: string }>(
      'SELECT nutrient.name AS nutrient_name, iv.wert_normiert_pro_100, iv.quelle ' +
      'FROM ingredient_nutrient iv JOIN nutrient ON nutrient.id = iv.nutrient_id WHERE iv.ingredient_id = ? ' +
      'ORDER BY nutrient.name',
      [id],
    );
    // Nur angegeben=true-Zeilen (Kohlenhydrate-Luecke bleibt Luecke, FA-341).
    expect(werte.map((w) => w.nutrient_name).sort()).toEqual(['Eiwei\u00df', 'Fett', 'Vitamin D']);
    const eiweiss = werte.find((w) => w.nutrient_name === 'Eiwei\u00df')!;
    expect(eiweiss.wert_normiert_pro_100).toBe(13_500_000); // µg-normiert 1:1 (FA-322)
    expect(eiweiss.quelle).toBe('openfoodfacts');
  });

  it('TC-SUCHE-08: Rezept-Treffer / leerer Name -> SucheFehler DRAFT_UNGUELTIG (FA-800)', () => {
    const rezept = { ...TREFFER, draft: { kind: 'recipe', name: 'Pizza' } } as unknown as SearchResult;
    expect(() => commitZutat(profilDb, rezept)).toThrow(SucheFehler);
    const leer = {
      ...TREFFER,
      draft: { ...TREFFER.draft, name: '   ' },
    } as unknown as SearchResult;
    expect(() => commitZutat(profilDb, leer)).toThrow(SucheFehler);
  });
});

describe('SucheViewModel: FA-800-Mapping', () => {
  it('TC-SUCHE-09: Client ohne erreichbares Backend -> Offline-Hinweis, kein Absturz', async () => {
    const client = new BackendClient('http://127.0.0.1:1/api/v1', {
      fetchImpl: async () => {
        throw new Error('connect refused');
      },
      versuche: 1,
      warteFn: async () => undefined,
    });
    const vm = new SucheViewModel(client, appDb, () => profilDb, new I18n('de'));
    const res = await vm.suche('Hafer', 'openfoodfacts');
    expect(res.treffer).toHaveLength(0);
    expect(res.hinweis).toBe(vmHinweis('fehler_suche_offline'));
  });

  it('TC-SUCHE-10: CONSENT_REQUIRED/REVOKED -> Einwilligungs-Hinweise (FA-507/FA-800)', async () => {
    const fehlerkoerper = (code: string, fallback: string) => ({
      ok: false,
      koerper: {
        error: { code, message: 'x', providerId: 'fddb', retryable: false, fallback, queriedAt: '2027-01-01T10:00:00.000Z' },
      },
    });
    const client = fakeClient({
      '/api/v1/search/ingredients?query=Hafer&providerId=fddb&limit=20&allowCache=true': fehlerkoerper(
        'CONSENT_REQUIRED',
        'einwilligung_einholen',
      ),
    });
    const vm = new SucheViewModel(client, appDb, () => profilDb, new I18n('de'));
    const res = await vm.suche('Hafer', 'fddb');
    expect(res.hinweis).toBe(vmHinweis('fehler_suche_consent'));

    const client2 = fakeClient({
      '/api/v1/search/ingredients?query=Hafer&providerId=fddb&limit=20&allowCache=true': fehlerkoerper(
        'CONSENT_REVOKED',
        'lokale_suche',
      ),
    });
    const vm2 = new SucheViewModel(client2, appDb, () => profilDb, new I18n('de'));
    const res2 = await vm2.suche('Hafer', 'fddb');
    expect(res2.hinweis).toBe(vmHinweis('fehler_suche_revoked'));
  });

  it('TC-SUCHE-11: null-Client -> Offline-Hinweis; Commit-Fehler -> allgemein (FA-800)', async () => {
    const vm = new SucheViewModel(null, appDb, () => profilDb, new I18n('de'));
    const res = await vm.suche('Hafer', 'openfoodfacts');
    expect(res.hinweis).toBe(vmHinweis('fehler_suche_offline'));
    const murks = {
      ...TREFFER,
      draft: { kind: 'recipe', name: 'Pizza' },
    } as unknown as SearchResult;
    const commit = vm.committen(murks);
    expect(commit.zutat_id).toBeNull();
    expect(commit.hinweis).toBe(vmHinweis('fehler_suche_allgemein'));
  });
});

/** Erwarteter Hinweistext (Deutsch-Fallback der I18n-Instanz). */
function vmHinweis(schluessel: string): string {
  return new I18n('de').t(schluessel);
}
