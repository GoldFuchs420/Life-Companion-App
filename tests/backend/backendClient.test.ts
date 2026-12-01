/**
 * BackendClient-Tests (FA-505/506, FA-854): Handshake-Retry mit Backoff,
 * Major-Mismatch-Block, dauerhaftes Scheitern -> App ohne externe Suche
 * (FA-800), Endpunkt-Aufruf mit Fehlerkoerper-Durchreichung; ein
 * Integrationstest gegen den echten Loopback-Server.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  API_MAJOR_ERWARTET,
  BackendClient,
  BackendFehler,
  HandshakeFehler,
} from '../../src/backend/client/BackendClient';
import { ProxyServer, starteProxyServer } from '../../src/backend/proxy/server';
import { ProviderRegistry } from '../../src/backend/proxy/registry';
import { SearchResultCache } from '../../src/backend/proxy/cache';

interface Antwort {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}

function antwort(status: number, inhalt: string): Antwort {
  return { ok: status >= 200 && status < 300, status, text: async () => inhalt };
}

function healthJson(apiVersion: string): string {
  return JSON.stringify({ status: 'ok', apiVersion, minClientApiVersion: '1.0.0' });
}

describe('BackendClient (FA-505/506)', () => {
  it('Retry mit Backoff: erster Versuch schl\u00e4gt fehl, zweiter klappt (FA-506)', async () => {
    const aufrufe: string[] = [];
    const warten: number[] = [];
    const client = new BackendClient('http://127.0.0.1:39999/api/v1', {
      fetchImpl: async (url) => {
        aufrufe.push(url);
        if (aufrufe.length === 1) throw new Error('ECONNREFUSED');
        return antwort(200, healthJson('1.0.0'));
      },
      warteFn: async (ms) => {
        warten.push(ms);
      },
      versuche: 3,
    });
    const health = await client.handshake();
    expect(client.zustand).toBe('verbunden');
    expect(health.apiVersion).toBe('1.0.0');
    expect(aufrufe).toHaveLength(2);
    expect(warten).toEqual([200]); // nur nach dem ersten Fehlversuch gewartet
  });

  it('Major-Mismatch blockiert: VERSION_MISMATCH, keine Endpunkt-Aufrufe mehr (FA-506)', async () => {
    const aufrufe: string[] = [];
    const client = new BackendClient('http://127.0.0.1:39999/api/v1', {
      fetchImpl: async (url) => {
        aufrufe.push(url);
        return antwort(200, healthJson('2.4.0'));
      },
      versuche: 3,
      warteFn: async () => undefined,
    });
    await expect(client.handshake()).rejects.toMatchObject({ code: 'VERSION_MISMATCH' });
    expect(client.zustand).toBe('gescheitert');
    const ende = aufrufe.length;
    await expect(client.anforden('GET', '/providers')).rejects.toMatchObject({ code: 'HANDSHAKE_FAILED' });
    expect(aufrufe).toHaveLength(ende);
  });

  it('Dauerhaftes Scheitern: strukturierter Fehler mit Fallback-Hinweis (FA-800)', async () => {
    const client = new BackendClient('http://127.0.0.1:39999/api/v1', {
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED');
      },
      versuche: 4,
      warteFn: async () => undefined,
    });
    await expect(client.handshake()).rejects.toMatchObject({
      code: 'HANDSHAKE_FAILED',
      fallback: 'app_ohne_backend',
    });
    expect(client.zustand).toBe('gescheitert');
  });

  it('Endpunkt-Aufruf reicht Fehlerkoerper strukturiert durch (Abschnitt 5)', async () => {
    const fehlerkoerper = JSON.stringify({
      error: {
        code: 'CONSENT_REVOKED',
        message: 'Einwilligung widerrufen',
        providerId: 'fddb',
        retryable: false,
        fallback: 'einwilligung_einholen',
        queriedAt: '2026-12-01T08:00:00Z',
      },
    });
    const client = new BackendClient('http://127.0.0.1:39999/api/v1', {
      fetchImpl: async (url, init) => {
        if (url.endsWith('/health')) return antwort(200, healthJson(`1.0.0`));
        return antwort(403, fehlerkoerper);
      },
    });
    await client.handshake();
    const fehler = await client.anforden('GET', '/search/ingredients?providerId=fddb&query=hafer').catch((e) => e);
    expect(fehler).toBeInstanceOf(BackendFehler);
    expect((fehler as BackendFehler).code).toBe('CONSENT_REVOKED');
    expect((fehler as BackendFehler).fallback).toBe('einwilligung_einholen');
  });

  it('Integration: Handshake gegen den echten Loopback-Server (FA-500/506)', async () => {
    const wegwerf = new ProxyServer({ registry: new ProviderRegistry(), cache: new SearchResultCache() });
    const gestartet = await starteProxyServer(wegwerf, 0);
    try {
      expect(gestartet.host).toBe('127.0.0.1');
      const client = new BackendClient(`http://127.0.0.1:${gestartet.port}/api/v1`, { versuche: 2, warteMs: 10 });
      const health = await client.handshake();
      expect(client.zustand).toBe('verbunden');
      expect(health.apiVersion.split('.')[0]).toBe(String(API_MAJOR_ERWARTET));
    } finally {
      await wegwerf.schliessen();
    }
  });
});
