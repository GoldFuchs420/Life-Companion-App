/**
 * RN-seitige Verdrahtung des eingebetteten Backends (FA-500/505/506, P1):
 * nimmt das Start-Signal des Embedded-Node entgegen (Port, IMMER 127.0.0.1)
 * und baut daraus einen verbundenen BackendClient. Scheitert Signal oder
 * Handshake, laeuft die App ohne externe Suche weiter (FA-800, fallback
 * app_ohne_backend) - die Suche zeigt ihren bekannten Hinweis statt zu
 * crashed.
 *
 * Importiert bewusst NICHT aus src/backend/start oder src/backend/proxy:
 * Fastify und die Provider-Adapter gehoeren nur in den Embedded-Node
 * (src/backend/start/EmbeddedEinstieg.ts), nicht in den App-Bundle.
 */
import { BackendClient, HandshakeFehler } from '../backend/client/BackendClient';

export interface BackendStartSignal {
  port: number;
  host: string;
}

/** Liefert das Start-Signal des Embedded-Node oder null (kein Backend). */
export type BackendSignalQuelle = () =>
  | Promise<BackendStartSignal | null>
  | BackendStartSignal
  | null;

export interface VerdrahtungErgebnis {
  /** Verbundener Client (Handshake ok) oder null - App laeuft ohne Suche weiter. */
  client: BackendClient | null;
  /** FA-800-Hinweis oder null bei Erfolg. */
  hinweis: string | null;
}

/**
 * Vertrag mit dem nativen Glue: dieses setzt beim App-Start eine Funktion
 * unter diesem globalThis-Schluessel, die das Start-Signal des Embedded-Node
 * liefert (Port vom Messager-Ereignis 'backend-port'). Fehlt der Schluessel,
 * gibt die Default-Quelle null zurueck (app_ohne_backend, FA-800).
 */
export const GLUE_SIGNAL_GLOBAL = '__LifeCompanionBackendSignal';

export function signalQuelleVomGlue(): Promise<BackendStartSignal | null> | BackendStartSignal | null {
  const quelle = (globalThis as Record<string, unknown>)[GLUE_SIGNAL_GLOBAL];
  return typeof quelle === 'function' ? (quelle as BackendSignalQuelle)() : null;
}

/** P1: ausschliesslich 127.0.0.1 mit gueltigem Port wird akzeptiert. */
function istGueltig(signal: BackendStartSignal | null | undefined): signal is BackendStartSignal {
  return (
    signal != null &&
    Number.isFinite(signal.port) &&
    signal.port > 0 &&
    signal.port <= 65535 &&
    signal.host === '127.0.0.1'
  );
}

/**
 * Verbindet die App mit dem Embedded-Backend: Signal holen, P1-validieren,
 * Client bauen und den FA-506-Handshake fahren. Jeder Fehler wird als
 * { client: null, hinweis } gemeldet - niemals ein Absturz (FA-800).
 */
export async function verbindeBackend(
  signalQuelle: BackendSignalQuelle = signalQuelleVomGlue,
  clientOptionen: { versuche?: number; warteMs?: number; timeoutMs?: number } = {},
): Promise<VerdrahtungErgebnis> {
  let signal: BackendStartSignal | null = null;
  try {
    signal = (await signalQuelle()) ?? null;
  } catch (e) {
    return {
      client: null,
      hinweis:
        `Backend-Signal nicht lesbar: ${e instanceof Error ? e.message : String(e)} ` +
        '(FA-800: App laeuft ohne externe Suche weiter)',
    };
  }

  if (!istGueltig(signal)) {
    return {
      client: null,
      hinweis:
        signal != null
          ? 'Backend-Signal verworfen - nur 127.0.0.1 mit gueltigem Port wird akzeptiert (P1, FA-800)'
          : 'Kein Backend-Signal vom Embedded-Node - App laeuft ohne externe Suche weiter (FA-800, app_ohne_backend)',
    };
  }

  const client = new BackendClient(`http://127.0.0.1:${signal.port}/api/v1`, {
    versuche: clientOptionen.versuche ?? 3,
    warteMs: clientOptionen.warteMs ?? 250,
    timeoutMs: clientOptionen.timeoutMs ?? 5000,
  });
  try {
    await client.handshake();
    return { client, hinweis: null };
  } catch (e) {
    return {
      client: null,
      hinweis:
        e instanceof Error
          ? e.message
          : 'Handshake mit dem Backend gescheitert (FA-800, app_ohne_backend)',
    };
  }
}
