/**
 * Startprozess des eingebetteten Backends (FA-500, P1/P9) - die nodejs-mobile-
 * Anbindung ist bewusst DUENN: das native Runtime-Glue (nodejs-mobile /
 * react-native-nodejs) startet nur diesen Code im Embedded-Node und liest
 * das Ergebnis (Port). Die gesamte Startlogik - Server bauen, ausschliesslich
 * auf 127.0.0.1 binden (P1), Port zurueckmelden, strukturiertes Scheitern -
 * liegt hier und ist damit ohne Geraet testbar (FA-854/855).
 *
 * Grundsaetze:
 * - App-gewaehlter Port; Default 0 = lauscht auf 127.0.0.1:<freier Port> und
 *   meldet den tatsaechlichen Port zurueck (P1, TC-API-01).
 * - Kein Absturz (FA-800): Start-Fehler werden als BackendStartFehler mit
 *   fallback 'app_ohne_backend' gemeldet - die App laeuft ohne externe Suche
 *   weiter. Der Zustand 'gescheitert' ist wieder anlaufbar (Neustart erlaubt).
 * - Idempotent: ein zweiter starten()-Aufruf meldet die laufende Instanz,
 *   statt einen zweiten Server zu binden.
 */
import { ProviderRegistry } from '../proxy/registry';
import { SearchResultCache } from '../proxy/cache';
import { ProxyServer, starteProxyServer } from '../proxy/server';
import { erzeugeStandardAdapter } from '../providers';
import type { ProviderAdapter, ProviderLogZeile } from '../proxy/types';

export type BackendStartZustand = 'gestoppt' | 'laufend' | 'gescheitert';

export class BackendStartFehler extends Error {
  constructor(
    readonly code: 'START_FEHLGESCHLAGEN' | 'BEREITS_GESTARTET',
    message: string,
    readonly fallback: 'app_ohne_backend' = 'app_ohne_backend',
  ) {
    super(message);
    this.name = 'BackendStartFehler';
  }
}

export interface AdapterEintrag {
  readonly adapter: ProviderAdapter;
  readonly order: number;
}

export interface BackendStartErgebnis {
  port: number;
  host: '127.0.0.1';
  startedAt: string;
}

export interface BackendStartOptionen {
  /** Adapter-Fabrik; Default: erzeugeStandardAdapter (P8, Prioritaet O-3). */
  adapter?: () => AdapterEintrag[];
  /** FA-505: Protokoll-Sink. */
  logSink?: (zeile: ProviderLogZeile) => void;
  /** Uhr injizierbar (Tests). */
  jetzt?: () => Date;
}

function portVon(server: ProxyServer | undefined): number | null {
  const adresse = server?.app.server.address();
  return adresse != null && typeof adresse !== 'string' ? adresse.port : null;
}

export class BackendStartProzess {
  private server?: ProxyServer;
  private zustandWert: BackendStartZustand = 'gestoppt';
  private letzterFehler?: BackendStartFehler;

  get zustand(): BackendStartZustand {
    return this.zustandWert;
  }

  /** Letzter strukturierter Start-Fehler (FA-800) oder undefined. */
  get fehler(): BackendStartFehler | undefined {
    return this.letzterFehler;
  }

  /** Port der laufenden Instanz fuer den BackendClient (127.0.0.1) oder null. */
  get port(): number | null {
    return portVon(this.server);
  }

  /** Serverinstanz (fuer Tests/In-Process-Nutzung) oder undefined. */
  get serverInstanz(): ProxyServer | undefined {
    return this.server;
  }

  /**
   * Baut und startet den Proxy-Server auf 127.0.0.1 (P1). Idempotent: bei
   * bereits laufender Instanz wird deren Port ohne zweiten Bind gemeldet.
   */
  async starten(port = 0, optionen: BackendStartOptionen = {}): Promise<BackendStartErgebnis> {
    const laufenderPort = portVon(this.server);
    if (this.zustandWert === 'laufend' && this.server && laufenderPort != null) {
      return { port: laufenderPort, host: '127.0.0.1', startedAt: this.startedAt ?? '' };
    }

    try {
      const registry = new ProviderRegistry();
      for (const eintrag of (optionen.adapter ?? erzeugeStandardAdapter)()) {
        registry.register(eintrag.adapter, eintrag.order);
      }
      const server = new ProxyServer({
        registry,
        cache: new SearchResultCache(),
        logSink: optionen.logSink,
        jetzt: optionen.jetzt,
      });
      const adresse = await starteProxyServer(server, port);
      this.server = server;
      this.startedAt = (optionen.jetzt ?? (() => new Date()))().toISOString();
      this.zustandWert = 'laufend';
      this.letzterFehler = undefined;
      return { port: adresse.port, host: adresse.host, startedAt: this.startedAt };
    } catch (e) {
      this.zustandWert = 'gescheitert';
      this.letzterFehler = new BackendStartFehler(
        'START_FEHLGESCHLAGEN',
        `Backend startet nicht: ${e instanceof Error ? e.message : String(e)} ` +
          '(FA-800: App laeuft ohne externe Suche weiter)',
      );
      throw this.letzterFehler;
    }
  }

  /** Stoppt den Server; danach ist ein Neustart moeglich. FA-800-sicher. */
  async stoppen(): Promise<void> {
    const server = this.server;
    this.server = undefined;
    this.zustandWert = 'gestoppt';
    this.startedAt = undefined;
    if (!server) return;
    try {
      await server.schliessen();
    } catch {
      // FA-800: Stop-Fehler sind unkritisch, die Instanz wird verworfen.
    }
  }

  private startedAt?: string;
}
