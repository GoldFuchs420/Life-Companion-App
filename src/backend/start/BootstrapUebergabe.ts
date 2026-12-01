/**
 * Bootstrap-Uebergabe (E2, POST /api/v1/bootstrap - FA-500/505/507):
 * baut die Startuebergabe aus app.db und schickt sie nach dem Handshake an
 * das Backend. Grundsaetze:
 * - Voll-Spiegel (P5): providers[] enthaelt ALLE dem Backend bekannten
 *   Adapter mit enabled/order (Defaults aus der Adapter-Fabrik, Overrides
 *   aus app_settings 'provider.<id>.enabled'/'.order').
 * - Einwilligungen (FA-507): die protokollierte Wahrheit bleibt
 *   provider_consent in app.db; nur erteilte Einwilligungen (akzeptiert_am
 *   NOT NULL) werden gesendet - NULL bleibt 'missing' im Backend.
 * - FA-800: Fehler beim Lesen der app.db werden als BootstrapFehler
 *   strukturiert gemeldet (fallback 'app_ohne_backend'), nie als Absturz.
 */
import type { DbDriver } from '../../core/db/driver';
import type { BootstrapConsent, BootstrapProvider } from '../proxy/registry';
import type { ProviderId } from '../proxy/types';
import type { BackendClient } from '../client/BackendClient';
import type { AdapterEintrag } from './BackendStart';

export class BootstrapFehler extends Error {
  constructor(
    readonly code: 'APP_DB_UNLESBAR',
    message: string,
    readonly fallback: 'app_ohne_backend' = 'app_ohne_backend',
  ) {
    super(message);
    this.name = 'BootstrapFehler';
  }
}

export interface E2Payload {
  appVersion: string;
  clientApiVersion: string;
  locale: string;
  cacheDirectory: string;
  providers: BootstrapProvider[];
  consents: BootstrapConsent[];
}

export interface E2Antwort {
  accepted: boolean;
  effectiveConsents: number;
}

export interface E2Optionen {
  /** Dieselbe Adapter-Liste, die BackendStart registriert (Default-Reihenfolge O-3). */
  adapter: AdapterEintrag[];
  appVersion: string;
  clientApiVersion: string;
  locale?: string;
  cacheDirectory: string;
}

function override(app: DbDriver, schluessel: string): string | null {
  const zeile = app.all<{ wert: string }>(
    'SELECT wert FROM app_settings WHERE schluessel = ?',
    [schluessel],
  )[0];
  return zeile?.wert ?? null;
}

/** Baut die E2-Startuebergabe aus app.db (Konfiguration + Einwilligungslage). */
export function erzeugeE2Payload(app: DbDriver, optionen: E2Optionen): E2Payload {
  let consents: BootstrapConsent[];
  try {
    consents = app
      .all<{ provider: string; akzeptiert_am: string }>(
        'SELECT provider, akzeptiert_am FROM provider_consent WHERE akzeptiert_am IS NOT NULL ORDER BY provider',
      )
      .map((z) => ({ providerId: z.provider as ProviderId, granted: true, grantedAt: z.akzeptiert_am }));
  } catch (e) {
    throw new BootstrapFehler(
      'APP_DB_UNLESBAR',
      `provider_consent nicht lesbar: ${e instanceof Error ? e.message : String(e)} ` +
        '(FA-800: App laeuft ohne externe Suche weiter)',
    );
  }

  const providers: BootstrapProvider[] = optionen.adapter.map((eintrag) => {
    const enabledText = override(app, `provider.${eintrag.adapter.id}.enabled`);
    const orderText = override(app, `provider.${eintrag.adapter.id}.order`);
    return {
      providerId: eintrag.adapter.id,
      enabled: enabledText == null ? true : enabledText === '1',
      order: orderText != null && Number.isFinite(Number(orderText)) ? Number(orderText) : eintrag.order,
    };
  });

  return {
    appVersion: optionen.appVersion,
    clientApiVersion: optionen.clientApiVersion,
    locale: optionen.locale ?? 'de-DE',
    cacheDirectory: optionen.cacheDirectory,
    providers,
    consents,
  };
}

/**
 * Sendet die Startuebergabe an das Backend (E2). Der BackendClient muss
 * bereits Handshake haben (anforden blockiert sonst, FA-506).
 */
export async function uebergebeBootstrap(
  client: BackendClient,
  app: DbDriver,
  optionen: E2Optionen,
): Promise<E2Antwort> {
  const payload = erzeugeE2Payload(app, optionen);
  // BackendClient.pfad ist relativ zur Basis-URL (.../api/v1).
  return client.anforden<E2Antwort>('POST', '/bootstrap', payload);
}
