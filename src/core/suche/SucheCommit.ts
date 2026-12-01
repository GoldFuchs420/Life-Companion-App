/**
 * Suche-Commit-Kern (FA-501..507, TC-PRV/TC-FEH-Ergaenzung): lokale Seite der
 * externen Suche. Grundsaetze:
 * - Einwilligung pro Provider (FA-507) liegt in app.db (provider_consent) und
 *   wird einmalig gesetzt; Widerruf loescht die Zeile. Die App liest/schreibt
 *   die Einwilligung selbst, das Backend prueft sie serverseitig erneut.
 * - Suche laeuft ueber den BackendClient (FA-505/506): nur GET
 *   /api/v1/search/ingredients mit URL-encoded query; das Backend liefert
 *   Draft-Objekte (FA-503) - niemals direkte Provider-Daten in der DB.
 * - Commit durch den Nutzer (FA-503): erst der Uebernehmen-Button schreibt
 *   die Zutat mit Nährwerten in die Profil-DB; die µg-normierten Werte
 *   (FA-322) werden 1:1 uebernommen, quelle = providerId.
 * - FA-800: strukturierte Fehler statt Absturz (SucheFehler, Mapping im
 *   ViewModel); kein Backend -> app_ohne_backend-Hinweis, App bleibt nutzbar.
 */
import type { DbDriver } from '../db/driver';
import { IngredientDao } from '../dao/IngredientDao';
import type { BackendClient } from '../../backend/client/BackendClient';
import type { IngredientDraft, ProviderId, SearchResult } from '../../backend/proxy/types';

/** Reihenfolge der Provider-Chips (FA-504, aus docs/proxy-api.md). */
export const PROVIDER_IDS: readonly ProviderId[] = [
  'openfoodfacts',
  'usda',
  'naehrwertrechner',
  'fddb',
  'rewe',
] as const;

/** Strukturierter Fehler der lokalen Such-Seite (FA-800-Mapping im ViewModel). */
export class SucheFehler extends Error {
  constructor(
    readonly code: 'BEGRIFF_KURZ' | 'KEIN_BACKEND' | 'DRAFT_UNGUELTIG',
    message: string,
  ) {
    super(message);
  }
}

/** FA-507: akzeptiert_am der Einwilligung; null = nie eingewilligt. */
export function einwilligungVon(db: DbDriver, provider: ProviderId): string | null {
  return (
    db.all<{ akzeptiert_am: string }>(
      'SELECT akzeptiert_am FROM provider_consent WHERE provider = ?',
      [provider],
    )[0]?.akzeptiert_am ?? null
  );
}

/** FA-507: einmalige Einwilligung setzen (Zeitstempel Wanduhr). */
export function einwilligungSetzen(db: DbDriver, provider: ProviderId, jetzt: Date = new Date()): void {
  db.run('INSERT OR REPLACE INTO provider_consent (provider, akzeptiert_am) VALUES (?, ?)', [
    provider,
    jetzt.toISOString(),
  ]);
}

/** FA-507: Widerruf entfernt die Zeile (Status wieder 'missing'). */
export function einwilligungZurueckziehen(db: DbDriver, provider: ProviderId): void {
  db.run('DELETE FROM provider_consent WHERE provider = ?', [provider]);
}

/**
 * E6 (docs/proxy-api.md Abschnitt 3): GET /api/v1/search/ingredients.
 * Begriffslaenge >= 2 (sonst QUERY_REQUIRED serverseitig - wir pruefen lokal
 * vor), Antwort ist SearchResponse; bei Fehlerkoerper wirft der BackendClient
 * einen BackendFehler (durchgereicht, FA-800-Mapping im ViewModel).
 */
export async function sucheZutaten(
  client: BackendClient | null,
  begriff: string,
  providerId: ProviderId,
  limit = 20,
): Promise<SearchResult[]> {
  const term = begriff.trim();
  if (term.length < 2) {
    throw new SucheFehler('BEGRIFF_KURZ', 'Suchbegriff muss mindestens 2 Zeichen haben (FA-800)');
  }
  if (!client) {
    throw new SucheFehler('KEIN_BACKEND', 'Kein Backend-Client verfuegbar - App laeuft ohne externe Suche (FA-800)');
  }
  const pfad =
    `/api/v1/search/ingredients?query=${encodeURIComponent(term)}` +
    `&providerId=${encodeURIComponent(providerId)}&limit=${limit}&allowCache=true`;
  const antwort = await client.anforden<{ results: SearchResult[] }>('GET', pfad);
  return antwort?.results ?? [];
}

/**
 * FA-503: Commit durch den Nutzer - Draft-Vorbefuellung wird zur echten Zutat
 * in der Profil-DB. Nur angegebene Nährwerte (angegeben=true, Wert vorhanden)
 * werden gespeichert; µg-normierte Werte 1:1, quelle = providerId (Herkunft).
 */
export function commitZutat(db: DbDriver, treffer: SearchResult): string {
  const draft = treffer.draft as IngredientDraft | undefined;
  if (
    !draft ||
    treffer.kind !== 'ingredient' ||
    draft.name.trim().length === 0 ||
    !Array.isArray(draft.nutrients)
  ) {
    throw new SucheFehler('DRAFT_UNGUELTIG', 'Treffer ist keine gueltige Zutat (FA-800)');
  }
  const dao = new IngredientDao(db);
  return dao.create(
    {
      name: draft.name.trim(),
      basis_einheit: draft.basisEinheit,
      stueckgewicht_g: draft.stueckgewichtG,
      dichte_g_pro_ml: draft.dichteGProMl,
      barcode: draft.barcode,
    },
    draft.nutrients
      .filter((n) => n.angegeben && n.wertNormiertPro100 != null && Number.isFinite(n.wertNormiertPro100))
      .map((n) => ({
        nutrient_name: n.nutrientName,
        wert_normiert_pro_100: n.wertNormiertPro100 as number,
        quelle: treffer.providerId,
      })),
  );
}
