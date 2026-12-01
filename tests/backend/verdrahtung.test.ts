/**
 * nodejs-mobile-Verdrahtung (FA-500/505/506, P1/P9, FA-800):
 * - EmbeddedEinstieg: E1-Start im Embedded-Node (127.0.0.1, idempotent, P9).
 * - BackendVerdrahtung: RN-Seite nimmt das Start-Signal entgegen (nur
 *   127.0.0.1 mit gueltigem Port, P1), faehrt den FA-506-Handshake und
 *   faellt kenntlich auf app_ohne_backend zurueck (FA-800).
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  starteEmbeddedBackend,
  stoppeEmbeddedBackend,
} from '../../src/backend/start/EmbeddedEinstieg';
import {
  GLUE_SIGNAL_GLOBAL,
  signalQuelleVomGlue,
  verbindeBackend,
  type BackendSignalQuelle,
} from '../../src/app/BackendVerdrahtung';
import { BackendStartProzess } from '../../src/backend/start/BackendStart';

const prozesse: BackendStartProzess[] = [];

afterEach(async () => {
  await stoppeEmbeddedBackend();
  for (const p of prozesse.splice(0)) await p.stoppen();
  delete (globalThis as Record<string, unknown>)[GLUE_SIGNAL_GLOBAL];
});

describe('nodejs-mobile-Verdrahtung (E1-Start, P1/P9, FA-800)', () => {
  it('TC-VW-01: echte Runde - Embedded-Start, P1-Signal, verbundener Client', async () => {
    const signal = await starteEmbeddedBackend();
    expect(signal.host).toBe('127.0.0.1');
    expect(signal.port).toBeGreaterThan(0);

    const ergebnis = await verbindeBackend(async () => signal, {
      versuche: 2,
      warteMs: 1,
      timeoutMs: 3000,
    });
    expect(ergebnis.hinweis).toBeNull();
    expect(ergebnis.client).not.toBeNull();
    expect(ergebnis.client!.zustand).toBe('verbunden');
  });

  it('TC-VW-02: Embedded-Start ist idempotent (P9) - zweiter Aufruf meldet denselben Port', async () => {
    const erster = await starteEmbeddedBackend();
    const zweiter = await starteEmbeddedBackend();
    expect(zweiter.port).toBe(erster.port);
    expect(zweiter.host).toBe('127.0.0.1');
  });

  it('TC-VW-03: P1 - Signale mit fremdem Host oder ungueltigem Port werden verworfen', async () => {
    const ungueltig: BackendSignalQuelle[] = [
      () => ({ port: 8765, host: '0.0.0.0' }),
      () => ({ port: 8765, host: '192.168.1.10' }),
      () => ({ port: 0, host: '127.0.0.1' }),
      () => ({ port: -5, host: '127.0.0.1' }),
      () => ({ port: 99999, host: '127.0.0.1' }),
      () => ({ port: Number.NaN, host: '127.0.0.1' }),
    ];
    for (const quelle of ungueltig) {
      const ergebnis = await verbindeBackend(quelle);
      expect(ergebnis.client).toBeNull();
      expect(ergebnis.hinweis).toContain('P1');
    }
  });

  it('TC-VW-04: ohne Signal - kenntlicher FA-800-Fallback app_ohne_backend', async () => {
    const ergebnis = await verbindeBackend(() => null);
    expect(ergebnis.client).toBeNull();
    expect(ergebnis.hinweis).toContain('app_ohne_backend');

    // Default-Quelle ohne Glue-Global liefert ebenfalls kein Signal
    expect(await verbindeBackend().then((r) => r.client)).toBeNull();
    expect(signalQuelleVomGlue()).toBeNull();
  });

  it('TC-VW-05: Glue-Global als Default-Quelle - verbundener Client gegen echten Server', async () => {
    const prozess = new BackendStartProzess();
    prozesse.push(prozess);
    await prozess.starten();
    (globalThis as Record<string, unknown>)[GLUE_SIGNAL_GLOBAL] = () => ({
      port: prozess.port!,
      host: '127.0.0.1',
    });

    const ergebnis = await verbindeBackend(undefined, {
      versuche: 2,
      warteMs: 1,
      timeoutMs: 3000,
    });
    expect(ergebnis.hinweis).toBeNull();
    expect(ergebnis.client!.zustand).toBe('verbunden');
  });

  it('TC-VW-06: Signal auf totem Port - Handshake scheitert kenntlich (FA-506/FA-800)', async () => {
    const ergebnis = await verbindeBackend(() => ({ port: 1, host: '127.0.0.1' }), {
      versuche: 1,
      warteMs: 1,
      timeoutMs: 300,
    });
    expect(ergebnis.client).toBeNull();
    expect(ergebnis.hinweis).toContain('FA-800');
  });

  it('TC-VW-07: wirft die Signal-Quelle, wird der Fehler kenntlich gemeldet statt Absturz', async () => {
    const ergebnis = await verbindeBackend(() => {
      throw new Error('Glue nicht initialisiert');
    });
    expect(ergebnis.client).toBeNull();
    expect(ergebnis.hinweis).toContain('Glue nicht initialisiert');
    expect(ergebnis.hinweis).toContain('FA-800');
  });
});
