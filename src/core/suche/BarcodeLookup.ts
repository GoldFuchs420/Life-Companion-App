/**
 * BarcodeLookup (FA-410, Issue #102): optionales Barcode-Feld an der Zutat.
 * Manuelle Eingabe (oder gescannt, FA-411) loest einen automatischen
 * Provider-Lookup aus (Standard: Open Food Facts, FA-502, Endpoint E8
 * GET /api/v1/barcode/{code}) und fuellt die Zutaten-Maske vor (FA-501);
 * der Commit bleibt beim Nutzer (FA-304/FA-503). Format-/Pruefziffernkontrolle
 * durch die App (EAN-8/EAN-13/UPC-A). 404 NOT_FOUND ist KEIN Fehler: die
 * Maske bleibt leer (FA-503). Vor dem Provider-Lookup wird lokal geprueft
 * (Zutat mit gleichem Barcode existiert bereits -> Hinweis statt Duplikat,
 * FA-800-sicher auch offline).
 */
import { IngredientDao } from '../dao/IngredientDao';
import type { DbDriver } from '../db/driver';
import { BackendClient, BackendFehler } from '../../backend/client/BackendClient';
import type { SearchResult } from '../../backend/proxy/types';

/**
 * EAN-8 / UPC-A (12) / EAN-13 mit Pruefziffernkontrolle (Gewichte 1/3 von
 * rechts). Nur Ziffern, Laenge 8/12/13.
 */
export function eanPruefen(code: string): boolean {
  if (!/^\d{8}$|^\d{12}$|^\d{13}$/.test(code)) return false;
  const ziffern = code.split('').map(Number);
  const pruefziffer = ziffern[ziffern.length - 1]!;
  let summe = 0;
  // Gewichte 3/1 alternierend von rechts (ohne Pruefziffer)
  for (let i = ziffern.length - 2, gewicht = 3; i >= 0; i--, gewicht = gewicht === 3 ? 1 : 3) {
    summe += ziffern[i]! * gewicht;
  }
  return (10 - (summe % 10)) % 10 === pruefziffer;
}

/** Lokale Zutat mit diesem Barcode (falls vorhanden, FA-800-sicher offline). */
export function zutatLokal(
  db: DbDriver,
  code: string,
): { id: string; name: string } | null {
  const t = db.all<{ id: string; name: string }>(
    'SELECT id, name FROM ingredient WHERE barcode = ?',
    [code],
  );
  return t[0] ?? null;
}

/**
 * E8-Barcode-Lookup ueber das Backend (Standard-Provider openfoodfacts,
 * FA-502). Kein Treffer (404 NOT_FOUND) -> null, kein Fehler-Dialog (FA-503).
 * Andere Fehler werden durchgereicht und im ViewModel auf FA-800-Hinweise
 * gemappt. Ohne Backend -> SucheFehler KEIN_BACKEND (wie die Begriffs-Suche).
 */
export async function lookupBarcode(
  client: BackendClient | null,
  code: string,
): Promise<SearchResult | null> {
  if (!client) {
    throw new BarcodeFehler('KEIN_BACKEND', 'Kein Backend-Client verfuegbar - App laeuft ohne externe Suche (FA-800)');
  }
  try {
    const antwort = await client.anforden<{ results: SearchResult[] }>(
      'GET',
      `/api/v1/barcode/${encodeURIComponent(code)}`,
    );
    return antwort?.results?.[0] ?? null;
  } catch (e) {
    if (e instanceof BackendFehler && e.code === 'NOT_FOUND') return null;
    throw e;
  }
}

/** Strukturierter FA-800-Fehler des Barcode-Lookups (wie SucheFehler). */
export class BarcodeFehler extends Error {
  constructor(
    readonly code: 'UNGUELTIG' | 'KEIN_BACKEND',
    message: string,
  ) {
    super(message);
  }
}
