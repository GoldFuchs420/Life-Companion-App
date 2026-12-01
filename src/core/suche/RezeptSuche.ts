/**
 * Rezept-Suche (E7, FA-501..505, FA-302/305/329): externe Rezept-Suche und
 * Ueberfuehrung des RecipeDraft in den Rezept-Anlegen-Entwurf.
 *
 * Grundsaezte:
 * - E7 (docs/proxy-api.md): GET /api/v1/search/recipes mit URL-encoded query;
 *   Fehlerkoerper wirft der BackendClient als BackendFehler (FA-800-Mapping
 *   im SucheViewModel), ohne Backend -> SucheFehler KEIN_BACKEND.
 * - FA-302: ein Rezept gilt fuer EINE Portion. Liefert der Provider Angaben
 *   fuer mehrere Portionen, werden die Mengen NICHT still skaliert - der
 *   Entwurf traegt einen kenntlichen Pruef-Hinweis (FA-800/FA-341).
 * - FA-329: providerKcal ist nur Rueckvergleich und wird NICHT gespeichert
 *   (auch nicht als kalorien_soll_pro_portion) - nur Hinweis im Entwurf.
 * - Einheiten-Mapping Draft ('Tasse'/'Stueck') -> RecipeLineInput
 *   ('tasse_250'/'stueck' etc.); Tasse ohne Angabe = 250 ml (Umrechnungs-
 *   tabelle, Standard-Tasse). Unbekannte Einheiten -> 'g' mit Hinweis.
 * - FA-305: Zeilen, deren Zutat lokal NICHT aufgeloest werden kann, bleiben
 *   im Entwurf als offene Zeile (rohText als Name, ingredient_id ''); der
 *   Nutzer loest sie in der Maske auf oder bricht ab - nie still wegwerfen.
 */
import type { BackendClient } from '../../backend/client/BackendClient';
import type { RecipeDraft, SearchResult } from '../../backend/proxy/types';
import type { RecipeLineInput, RecipeTyp } from '../dao/RecipeDao';
import { SucheFehler } from './SucheCommit';

/** Draft-Einheit -> Rezept-Zeilen-Einheit (Umrechnungstabelle FA-203). */
export const EINHEIT_VON_DRAFT: Record<string, RecipeLineInput['einheit']> = {
  g: 'g',
  kg: 'kg',
  ml: 'ml',
  l: 'l',
  TL: 'TL',
  EL: 'EL',
  Tasse: 'tasse_250',
  Stueck: 'stueck',
};

const REZEPT_TYPEN: readonly RecipeTyp[] = ['hauptgericht', 'beilage', 'getraenk', 'snack', 'sonstiges'];

/** Zeile des Rezept-Entwurfs aus einem RecipeDraft (FA-503-Vorbefuellung). */
export interface RezeptZeilenEntwurf {
  /** '' = lokal nicht aufgeloest (FA-305: offene Zeile, Nutzer waehlt Zutat). */
  ingredient_id: string;
  name: string;
  menge: number;
  einheit: RecipeLineInput['einheit'];
  /** false -> Zeile muss in der Maske noch aufgeloest werden (FA-305). */
  aufgeloest: boolean;
}

/** Rezept-Anlegen-Entwurf aus einem RecipeDraft (Vorbelegung der Maske). */
export interface RezeptEntwurfAusDraft {
  titel: string;
  typ: RecipeTyp;
  schritte: { titel: string; dauer_min: number }[];
  zeilen: RezeptZeilenEntwurf[];
  /** Kenntliche Hinweise (FA-302-Portionen, FA-329-providerKcal, Offene Zeilen). */
  hinweise: string[];
}

/**
 * E7: GET /api/v1/search/recipes. Begriff >= 2 Zeichen (sonst QUERY_REQUIRED
 * serverseitig - wir pruefen lokal vor); Antwort = SearchResponse (nur
 * Rezept-Treffer werden durchgereicht).
 */
export async function sucheRezepte(
  client: BackendClient | null,
  begriff: string,
  providerId: string,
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
    `/api/v1/search/recipes?query=${encodeURIComponent(term)}` +
    `&providerId=${encodeURIComponent(providerId)}&limit=${limit}&allowCache=true`;
  const antwort = await client.anforden<{ results: SearchResult[] }>('GET', pfad);
  return (antwort?.results ?? []).filter((t) => t.kind === 'recipe');
}

/**
 * FA-503: RecipeDraft -> Rezept-Anlegen-Entwurf. Zutaten werden case-
 * insensitiv per Name lokal aufgeloest; nicht aufloesbare Zeilen bleiben
 * offen (FA-305). FA-302/FA-329-Hinweise landen kenntlich in hinweise.
 */
export function draftZuRezeptEntwurf(
  treffer: SearchResult,
  zutaten: Array<{ id: string; name: string }>,
): RezeptEntwurfAusDraft {
  const draft = treffer.draft as RecipeDraft | undefined;
  if (!draft || treffer.kind !== 'recipe' || draft.name.trim().length === 0) {
    throw new SucheFehler('DRAFT_UNGUELTIG', 'Treffer ist kein gueltiges Rezept (FA-800)');
  }

  const hinweise: string[] = [];
  const portionen = Number(draft.portionen);
  if (Number.isFinite(portionen) && portionen > 1) {
    hinweise.push(
      `Provider-Angaben gelten fuer ${portionen} Portionen - bitte Mengen pruefen (Rezept gilt fuer EINE Portion, FA-302).`,
    );
  }
  if (draft.providerKcal != null) {
    hinweise.push(
      `Provider-kcal (nur Referenz, nie gespeichert, FA-329): ${draft.providerKcal}` +
        (draft.providerKcalHinweis ? ` (${draft.providerKcalHinweis})` : ''),
    );
  }

  const nachName = new Map(zutaten.map((z) => [z.name.trim().toLowerCase(), z.id]));
  const zeilen: RezeptZeilenEntwurf[] = [];
  let offene = 0;
  for (const zeile of draft.ingredients ?? []) {
    const einheit = EINHEIT_VON_DRAFT[zeile.einheit] ?? 'g';
    const id = zeile.resolved
      ? zeile.resolved.replace(/^local:ingredient:/, '')
      : nachName.get(zeile.rohText.trim().toLowerCase()) ?? '';
    if (!id) offene++;
    zeilen.push({
      ingredient_id: id,
      name: id ? zutaten.find((z) => z.id === id)?.name ?? zeile.rohText : zeile.rohText,
      menge: Number(zeile.menge) || 0,
      einheit,
      aufgeloest: Boolean(id),
    });
  }
  if (offene > 0) {
    hinweise.push(`${offene} Zeile(n) nicht lokal aufgeloest - bitte in der Maske zuordnen (FA-305).`);
  }

  return {
    titel: draft.name.trim(),
    typ: REZEPT_TYPEN.includes(draft.typ as RecipeTyp) ? (draft.typ as RecipeTyp) : 'sonstiges',
    schritte: (draft.steps ?? []).map((s) => ({
      titel: s.titel,
      dauer_min: Number.isFinite(Number(s.dauerMin)) ? Math.max(0, Math.trunc(Number(s.dauerMin))) : 0,
    })),
    zeilen,
    hinweise,
  };
}
