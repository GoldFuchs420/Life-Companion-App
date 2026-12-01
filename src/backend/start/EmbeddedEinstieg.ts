/**
 * Einstieg des EMBEDDED NODE (nodejs-mobile, FA-500, P1/P9) - bewusst DUENNER
 * Glue: startet genau den BackendStartProzess (127.0.0.1, app-gewaehlter Port,
 * idempotent) und meldet den resultierenden Port an die RN-Seite.
 *
 * WICHTIG: Dieses Modul laeuft in einer echten Node-Runtime (nodejs-mobile),
 * NICHT im Hermes-Kontext der App. Die RN-Seite darf es deshalb NICHT
 * importieren - sonst landet Fastify im App-Bundle. Die App-Seite bekommt den
 * Port ausschliesslich als Signal (siehe src/app/BackendVerdrahtung.ts).
 */
import { BackendStartProzess } from './BackendStart';

export interface EmbeddedStartSignal {
  port: number;
  host: '127.0.0.1';
}

/** Eine Instanz pro Embedded-Node-Lebenszeit (idempotenter Start, P9). */
let prozess: BackendStartProzess | undefined;

/**
 * Startet das Backend im Embedded-Node (E1-Grundlage): Default-Port 0 =
 * freier Port auf 127.0.0.1 (P1), der tatsaechliche Port wird zurueckgegeben
 * und - wenn das native Glue vorhanden ist - an die App gemeldet. Idempotent:
 * ein zweiter Aufruf meldet den Port der laufenden Instanz (P9).
 */
export async function starteEmbeddedBackend(port = 0): Promise<EmbeddedStartSignal> {
  if (!prozess) prozess = new BackendStartProzess();
  const ergebnis = await prozess.starten(port);
  meldePortAnApp(ergebnis.port);
  return { port: ergebnis.port, host: ergebnis.host };
}

/** Stoppt das Backend (Neustart bleibt moeglich); FA-800-sicher. */
export async function stoppeEmbeddedBackend(): Promise<void> {
  if (!prozess) return;
  await prozess.stoppen();
}

/**
 * Port-Meldung an die RN-Seite ueber den nodejs-mobile-Messager, sofern das
 * native Modul in dieser Runtime vorhanden ist; ohne natives Glue bleibt die
 * Meldung beim Aufrufer (Tests/In-Process). Der require ist bewusst dynamisch
 * (eval), damit kein Bundler das optionale native Modul statisch aufloest -
 * es ist eine optionale Runtime-Abhaengigkeit des nativen Glue.
 */
function meldePortAnApp(port: number): void {
  try {
    // eslint-disable-next-line no-eval -- siehe Kommentar: optionales natives Modul
    const dynamisch = eval('require') as ((id: string) => unknown) | undefined;
    if (typeof dynamisch !== 'function') return;
    const messager = dynamisch('nodejs-mobile-react-native/messager') as
      | { postMessage?: (ereignis: string, nachricht: string) => void }
      | { default?: { postMessage?: (ereignis: string, nachricht: string) => void } }
      | undefined;
    const api = (messager as { default?: { postMessage?: (e: string, m: string) => void } })?.default
      ?.postMessage ?? (messager as { postMessage?: (e: string, m: string) => void })?.postMessage;
    api?.('backend-port', String(port));
  } catch {
    // FA-800: ohne natives Glue schlaegt die Meldung fehl - kein Absturz.
  }
}
