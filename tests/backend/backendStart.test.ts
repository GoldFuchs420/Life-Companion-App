import { afterAll, afterEach, describe, expect, it } from 'vitest';
import {
  BackendStartFehler,
  BackendStartProzess,
} from '../../src/backend/start/BackendStart';
import { BackendClient, HandshakeFehler } from '../../src/backend/client/BackendClient';
import { erzeugeStandardAdapter } from '../../src/backend/providers';

const prozesse: BackendStartProzess[] = [];

async function neuGestartet(port = 0): Promise<BackendStartProzess> {
  const prozess = new BackendStartProzess();
  prozesse.push(prozess);
  await prozess.starten(port);
  return prozess;
}

afterEach(async () => {
  for (const p of prozesse.splice(0)) await p.stoppen();
});

afterAll(async () => {
  for (const p of prozesse) await p.stoppen();
});

describe('BackendStartProzess (FA-500, P1/P9; nodejs-mobile-Startprozess)', () => {
  it('TC-START-01: startet auf 127.0.0.1 mit freiem Port und ist idempotent', async () => {
    const prozess = await neuGestartet();
    expect(prozess.zustand).toBe('laufend');
    expect(prozess.port).toBeGreaterThan(0);

    const erster = prozess.port!;
    const nochmal = await prozess.starten();
    expect(nochmal.port).toBe(erster);
    expect(nochmal.host).toBe('127.0.0.1');
    expect(prozess.serverInstanz).toBe(prozess.serverInstanz);

    // Client-Basis-URL laesst sich aus dem Ergebnis bauen
    expect(`${nochmal.host}:${nochmal.port}`).toBe(`127.0.0.1:${erster}`);
  });

  it('TC-START-02: BackendClient-Handshake gegen den gestarteten Server; nach stoppen() FA-800-Fallback', async () => {
    const prozess = await neuGestartet();
    const client = new BackendClient(`http://127.0.0.1:${prozess.port}/api/v1`, {
      versuche: 3,
      warteMs: 1,
      timeoutMs: 2000,
    });
    const health = await client.handshake();
    expect(health.status).toBe('ok');
    expect(health.apiVersion.split('.')[0]).toBe('1');
    expect(client.zustand).toBe('verbunden');

    await prozess.stoppen();
    expect(prozess.zustand).toBe('gestoppt');
    expect(prozess.port).toBeNull();

    let fehler: unknown;
    try {
      await client.handshake();
    } catch (e) {
      fehler = e;
    }
    expect(fehler).toBeInstanceOf(HandshakeFehler);
    expect((fehler as HandshakeFehler).code).toBe('HANDSHAKE_FAILED');
    expect((fehler as HandshakeFehler).fallback).toBe('app_ohne_backend');
    expect(client.zustand).toBe('gescheitert');

    // Wiederanlauf nach Stopp/Fehlschlag (P9: deaktivierbar/aktivierbar)
    await prozess.starten();
    expect(prozess.zustand).toBe('laufend');
    expect(prozess.port).toBeGreaterThan(0);
  });

  it('TC-START-03: Start-Fehler -> strukturierter BackendStartFehler statt Absturz (FA-800)', async () => {
    const prozess = new BackendStartProzess();
    prozesse.push(prozess);

    let fehler: unknown;
    try {
      await prozess.starten(0, {
        adapter: () => {
          throw new Error('Adapter-Fabrik explodiert');
        },
      });
    } catch (e) {
      fehler = e;
    }
    expect(fehler).toBeInstanceOf(BackendStartFehler);
    expect((fehler as BackendStartFehler).code).toBe('START_FEHLGESCHLAGEN');
    expect((fehler as BackendStartFehler).fallback).toBe('app_ohne_backend');
    expect((fehler as BackendStartFehler).message).toContain('FA-800');
    expect(prozess.zustand).toBe('gescheitert');
    expect(prozess.fehler?.code).toBe('START_FEHLGESCHLAGEN');
    expect(erzeugeStandardAdapter()).toHaveLength(5);

    // Wiederanlauf mit funktionierender Fabrik
    await prozess.starten();
    expect(prozess.zustand).toBe('laufend');
    expect(prozess.fehler).toBeUndefined();
  });
});
