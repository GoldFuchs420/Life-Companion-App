/**
 * E7-Rezept-Suche-Tests (FA-501..505, FA-302/305/329):
 * - sucheRezepte (E7): Begriff-Regel, ohne Backend, results-Filter auf 'recipe'.
 * - draftZuRezeptEntwurf: Typ-Mapping, Schritte, Einheiten-Mapping
 *   ('Tasse' -> 'tasse_250', 'Stueck' -> 'stueck'), lokale Aufloesung per
 *   Name (case-insensitiv), offene Zeilen kenntlich (FA-305),
 *   FA-302-Portions- und FA-329-kcal-Hinweise (nie als Soll gespeichert).
 * - SucheViewModel: Rezept-Suche + Entwurf-Uebergabe, FA-800-Mapping.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { BackendClient } from '../../src/backend/client/BackendClient';
import type { SearchResult } from '../../src/backend/proxy/types';
import {
  sucheRezepte,
  draftZuRezeptEntwurf,
  EINHEIT_VON_DRAFT,
} from '../../src/core/suche/RezeptSuche';
import { SucheViewModel } from '../../src/view/suche/SucheViewModel';
import { I18n } from '../../src/core/i18n/I18n';

let tmp: string;
let profile: NodeDriver;

const REZEPT_TREFFER: SearchResult = {
  resultId: 'rewe::pizza-margherita',
  kind: 'recipe',
  providerId: 'rewe',
  queriedAt: '2027-01-01T10:00:00.000Z',
  fromCache: false,
  sourceUrl: 'https://www.rewe.de/rezepte/pizza-margherita',
  fidelity: 'teilweise',
  draft: {
    kind: 'recipe',
    name: 'Pizza Margherita',
    typ: 'hauptgericht',
    portionen: 2,
    steps: [
      { laufnummer: 1, titel: 'Teig bereiten', dauerMin: 20 },
      { laufnummer: 2, titel: 'Backen', dauerMin: 15 },
    ],
    ingredients: [
      { rohText: 'Mehl', menge: 500, einheit: 'g', resolved: null, suggestion: null },
      { rohText: 'Wasser', menge: 1.5, einheit: 'Tasse', resolved: null, suggestion: null },
      { rohText: 'Tomaten', menge: 2, einheit: 'Stueck', resolved: null, suggestion: null },
      { rohText: 'Safran', menge: 1, einheit: 'prise', resolved: null, suggestion: null },
    ],
    providerKcal: 372,
    providerKcalHinweis: 'pro Portion',
  },
} as unknown as SearchResult;

function fakeClient(suchePfad: string, results: unknown[]): BackendClient {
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
      if (pfad === suchePfad) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ results, queryTerms: ['Pizza'], providerId: 'rewe' }),
        };
      }
      throw new Error(`unerwarteter Pfad ${pfad}`);
    },
    versuche: 1,
    warteFn: async () => undefined,
  });
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-e7-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  profile.run(
    "INSERT INTO ingredient (id, name, basis_einheit) VALUES ('ing-mehl', 'Mehl', 'g'), " +
    "('ing-tomate', 'Tomaten', 'g')",
  );
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('sucheRezepte (E7, FA-501..505)', () => {
  it('TC-E7-01: Begriff < 2 Zeichen -> BEGRIFF_KURZ; ohne Client -> KEIN_BACKEND', async () => {
    await expect(sucheRezepte(fakeClient('', []), ' P ', 'rewe')).rejects.toMatchObject({
      code: 'BEGRIFF_KURZ',
    });
    await expect(sucheRezepte(null, 'Pizza', 'rewe')).rejects.toMatchObject({ code: 'KEIN_BACKEND' });
  });

  it('TC-E7-02: GET /api/v1/search/recipes mit URL-Encoding, Filter auf kind=recipe', async () => {
    const zutat = { ...REZEPT_TREFFER, kind: 'ingredient', resultId: 'rewe::mehl' } as unknown as SearchResult;
    const client = fakeClient(
      '/api/v1/search/recipes?query=Pizza%20Margherita&providerId=rewe&limit=20&allowCache=true',
      [REZEPT_TREFFER, zutat],
    );
    await client.handshake();
    const treffer = await sucheRezepte(client, 'Pizza Margherita', 'rewe');
    expect(treffer).toHaveLength(1);
    expect(treffer[0]!.kind).toBe('recipe');
  });
});

describe('draftZuRezeptEntwurf (FA-503/305/302/329)', () => {
  const ZUTATEN = [
    { id: 'ing-mehl', name: 'Mehl' },
    { id: 'ing-tomate', name: 'Tomaten' },
  ];

  it('TC-E7-03: vollstaendiges Mapping inkl. Einheiten (Tasse->tasse_250, Stueck->stueck)', () => {
    expect(EINHEIT_VON_DRAFT['Tasse']).toBe('tasse_250');
    expect(EINHEIT_VON_DRAFT['Stueck']).toBe('stueck');
    const entwurf = draftZuRezeptEntwurf(REZEPT_TREFFER, ZUTATEN);
    expect(entwurf.titel).toBe('Pizza Margherita');
    expect(entwurf.typ).toBe('hauptgericht');
    expect(entwurf.schritte.map((s) => s.titel)).toEqual(['Teig bereiten', 'Backen']);
    expect(entwurf.schritte[0]!.dauer_min).toBe(20);
    // Aufgeloeste Zeilen: Mehl (g) und Tomaten (Stueck -> stueck)
    const mehl = entwurf.zeilen.find((z) => z.name === 'Mehl')!;
    expect(mehl.ingredient_id).toBe('ing-mehl');
    expect(mehl.einheit).toBe('g');
    expect(mehl.aufgeloest).toBe(true);
    const tomate = entwurf.zeilen.find((z) => z.name === 'Tomaten')!;
    expect(tomate.einheit).toBe('stueck');
    // Wasser: nicht lokal vorhanden -> offene Zeile (FA-305), Tasse -> tasse_250
    const wasser = entwurf.zeilen.find((z) => z.name === 'Wasser')!;
    expect(wasser.ingredient_id).toBe('');
    expect(wasser.einheit).toBe('tasse_250');
    expect(wasser.aufgeloest).toBe(false);
  });

  it('TC-E7-04: FA-302-Portions- und FA-329-kcal-Hinweise kenntlich, nie als Soll', () => {
    const entwurf = draftZuRezeptEntwurf(REZEPT_TREFFER, ZUTATEN);
    expect(entwurf.hinweise.some((h) => h.includes('FA-302') && h.includes('2 Portionen'))).toBe(true);
    expect(entwurf.hinweise.some((h) => h.includes('FA-329') && h.includes('372'))).toBe(true);
    // FA-329: kcal wird NICHT als kalorien_soll_pro_portion uebernommen.
    expect(entwurf).not.toHaveProperty('kalorienSoll');
    // Offene Zeilen kenntlich (FA-305).
    expect(entwurf.hinweise.some((h) => h.includes('nicht lokal aufgeloest'))).toBe(true);
  });

  it('TC-E7-05: unbekannter Typ -> sonstiges; leerer Name -> DRAFT_UNGUELTIG', () => {
    const fremd = {
      ...REZEPT_TREFFER,
      draft: { ...REZEPT_TREFFER.draft, typ: 'zzz-unbekannt' },
    } as unknown as SearchResult;
    expect(draftZuRezeptEntwurf(fremd, ZUTATEN).typ).toBe('sonstiges');
    const leer = {
      ...REZEPT_TREFFER,
      draft: { ...REZEPT_TREFFER.draft, name: '  ' },
    } as unknown as SearchResult;
    expect(() => draftZuRezeptEntwurf(leer, ZUTATEN)).toThrowError(
      expect.objectContaining({ code: 'DRAFT_UNGUELTIG' }) as Error,
    );
  });
});

describe('SucheViewModel: Rezept-Suche + Uebergabe', () => {
  it('TC-E7-06: Rezept-Treffer -> Entwurf; FA-800 ohne Backend -> Hinweis', async () => {
    const client = fakeClient(
      '/api/v1/search/recipes?query=Pizza&providerId=rewe&limit=20&allowCache=true',
      [REZEPT_TREFFER],
    );
    const appDb = new NodeDriver(path.join(tmp, 'app.db'));
    applyMigrations(appDb, loadSteps(path.resolve(__dirname, '../../migrations/app')));
    const vm = new SucheViewModel(client, appDb, () => profile, new I18n('de'));
    const res = await vm.sucheRezepte('Pizza', 'rewe');
    expect(res.hinweis).toBeNull();
    expect(res.treffer).toHaveLength(1);
    const uebergabe = vm.zuRezeptEntwurf(res.treffer[0]!);
    expect(uebergabe.hinweis).toBeNull();
    expect(uebergabe.entwurf!.titel).toBe('Pizza Margherita');

    // FA-800: ohne Backend bleibt die App nutzbar (Offline-Hinweis).
    const vmOhne = new SucheViewModel(null, appDb, () => profile, new I18n('de'));
    const res2 = await vmOhne.sucheRezepte('Pizza', 'rewe');
    expect(res2.treffer).toHaveLength(0);
    expect(res2.hinweis).toBe(new I18n('de').t('fehler_suche_offline'));
  });
});
