/**
 * App-seitiger Backend-Client (FA-505/506, docs/proxy-api.md Abschnitt 2):
 * die App verbindet sich nach dem Start mit http://127.0.0.1:<port>/api/v1
 * und fragt GET /health an, bis der Handshake klappt (FA-506).
 *
 * Grundsaetze:
 * - Handshake-Retry mit Backoff (K-Default: 5 Versuche, Start 200 ms, verdoppelt);
 *   Connect-Timeout 5 s pro Versuch (Abschnitt 2).
 * - Major-Version-Abgleich: weicht die Major-Version des Backends ab, wird der
 *   Client blockiert (zustand 'gescheitert') und keine weiteren Endpunkte
 *   gerufen (FA-506, TC-API-03 serverseitig gespiegelt).
 * - Scheitert der Handshake dauerhaft, laeuft die App weiter OHNE externe
 *   Suche: strukturierter Fehler mit fallback 'app_ohne_backend' (FA-800),
 *   nie ein Absturz.
 * - fetch ist injizierbar \u2013 Tests ohne Netz (FA-854/855).
 */
import type { FehlerKoerper } from '../proxy/types';

export type ClientZustand = 'unverbunden' | 'verbunden' | 'gescheitert';

export type FallbackHinweis = 'app_ohne_backend' | 'einwilligung_einholen' | 'spaeter';

export interface HealthAntwort {
  status: string;
  apiVersion: string;
  minClientApiVersion: string;
}

/** Erwartete Major-Version des API-Vertrags (docs/proxy-api.md, apiVersion '1.x.y'). */
export const API_MAJOR_ERWARTET = 1;

export class HandshakeFehler extends Error {
  constructor(
    readonly code: 'HANDSHAKE_FAILED' | 'VERSION_MISMATCH',
    message: string,
    readonly fallback: FallbackHinweis = 'app_ohne_backend',
  ) {
    super(message);
  }
}

export interface BackendClientOptionen {
  /** Injizierbarer fetch (url, init) \u2192 Antwort; Default: globalThis.fetch. */
  readonly fetchImpl?: (
    url: string,
    init?: { signal?: AbortSignal; method?: string; headers?: Record<string, string>; body?: string },
  ) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
  /** Anzahl Handshake-Versuche (K-Default 5). */
  readonly versuche?: number;
  /** Start-Backoff in ms (K-Default 200, verdoppelt je Versuch). */
  readonly warteMs?: number;
  /** Wartefunktion injizierbar (Tests ohne echte Wartezeit). */
  readonly warteFn?: (ms: number) => Promise<void>;
  /** Timeout pro Versuch in ms (K-Default 5000, Abschnitt 2). */
  readonly timeoutMs?: number;
}

const VERSUCHE_STANDARD = 5;
const WARTE_STANDARD = 200;

export class BackendClient {
  zustand: ClientZustand = 'unverbunden';
  private readonly fetchImpl: NonNullable<BackendClientOptionen['fetchImpl']>;
  private readonly versuche: number;
  private readonly warteMs: number;
  private readonly warteFn: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;

  constructor(
    private readonly basisUrl: string,
    optionen: BackendClientOptionen = {},
  ) {
    this.fetchImpl =
      optionen.fetchImpl ??
      ((url, init) => fetch(url, init) as Promise<{ ok: boolean; status: number; text: () => Promise<string> }>);
    this.versuche = optionen.versuche ?? VERSUCHE_STANDARD;
    this.warteMs = optionen.warteMs ?? WARTE_STANDARD;
    this.warteFn = optionen.warteFn ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.timeoutMs = optionen.timeoutMs ?? 5000;
  }

  /** FA-506: GET /health bis Erfolg oder dauerhaftes Scheitern; blockiert bei falscher Major. */
  async handshake(): Promise<HealthAntwort> {
    let zuletzt: unknown = null;
    for (let versuch = 1; versuch <= this.versuche; versuch++) {
      try {
        const res = await this.fetchImpl(`${this.basisUrl}/health`, {
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (!res.ok) {
          zuletzt = new HandshakeFehler('HANDSHAKE_FAILED', `Health antwortet HTTP ${res.status}`);
          continue;
        }
        const antwort = (JSON.parse(await res.text()) ?? {}) as Partial<HealthAntwort>;
        if (typeof antwort.apiVersion !== 'string') {
          zuletzt = new HandshakeFehler('HANDSHAKE_FAILED', 'Health ohne apiVersion (FA-506)');
          continue;
        }
        const major = Number.parseInt(antwort.apiVersion.split('.')[0] ?? '', 10);
        if (major !== API_MAJOR_ERWARTET) {
          this.zustand = 'gescheitert';
          throw new HandshakeFehler(
            'VERSION_MISMATCH',
            'Backend- und App-Version stimmen nicht \u00fcberein \u2013 bitte App aktualisieren (FA-506)',
          );
        }
        this.zustand = 'verbunden';
        return {
          status: 'ok',
          apiVersion: antwort.apiVersion,
          minClientApiVersion: antwort.minClientApiVersion ?? antwort.apiVersion,
        };
      } catch (e) {
        if (e instanceof HandshakeFehler) throw e;
        zuletzt = e;
      }
      if (versuch < this.versuche) await this.warteFn(this.warteMs * 2 ** (versuch - 1));
    }
    this.zustand = 'gescheitert';
    throw new HandshakeFehler(
      'HANDSHAKE_FAILED',
      `Handshake nach ${this.versuche} Versuchen gescheitert (${zuletzt instanceof Error ? zuletzt.message : 'unbekannt'}) \u2013 App laeuft ohne externe Suche weiter (FA-800)`,
    );
  }

  /**
   * Aufgerufener Endpunkt nach erfolgreichem Handshake; Fehlerkoerper des
   * Backends (Abschnitt 5) werden strukturiert durchgereicht (FA-503/800).
   */
  async anforden<T>(
    methode: 'GET' | 'POST' | 'PUT' | 'DELETE',
    pfad: string,
    body?: unknown,
  ): Promise<T> {
    if (this.zustand !== 'verbunden') {
      throw new HandshakeFehler('HANDSHAKE_FAILED', 'Kein Handshake \u2013 Endpunkte sind blockiert (FA-506)');
    }
    const res = await this.fetchImpl(`${this.basisUrl}${pfad}`, {
      method: methode,
      headers: body != null ? { 'content-type': 'application/json' } : undefined,
      body: body != null ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const text = await res.text();
    if (!res.ok) {
      try {
        const koerper = (JSON.parse(text) ?? {}) as FehlerKoerper;
        if (koerper.error?.code) {
          throw new BackendFehler(koerper.error.code, koerper.error.message, koerper.error.fallback);
        }
      } catch (e) {
        if (e instanceof BackendFehler) throw e;
      }
      throw new BackendFehler('PROVIDER_UNAVAILABLE', `HTTP ${res.status} vom Backend`);
    }
    return (text.length > 0 ? JSON.parse(text) : null) as T;
  }
}

/** Strukturierter Endpunkt-Fehler aus dem Fehlerkoerper des Backends (Abschnitt 5). */
export class BackendFehler extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fallback?: string,
  ) {
    super(message);
  }
}
