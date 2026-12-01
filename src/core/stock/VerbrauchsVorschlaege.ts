/**
 * VerbrauchsVorschlaege (FA-405, Issue #97): Modus "Verwende was da ist" -
 * aus der MHD-Warnliste (FA-404) und dem FIFO-Bestand (FA-401) werden Rezepte
 * vorgeschlagen, die den MHD-kritischen Bestand moeglichst vollstaendig
 * verwenden. Je Vorschlag: Abdeckung des kritischen Bestands (g/ml, FA-333),
 * welche Zutaten zum Bestand passen und welche fehlen (FA-800: kenntlich,
 * nicht still). Unresolvierte Zeilen werden nicht still als 0 gezaehlt
 * (FA-305/FA-341) und nicht in die Abdeckung eingerechnet.
 */
import type { DbDriver } from '../db/driver';
import { RecipeRepository, type ResolvedLine } from '../repo/RecipeRepository';
import { StockRepository } from './StockRepository';

export interface VerbrauchZeile {
  ingredient_id: string;
  name: string;
  /** Zeilenmenge in der Basiseinheit (g/ml, FA-333). */
  menge_basis: number;
  einheit_basis: 'g' | 'ml';
  /** Rest im MHD-kritischen Bestand; null, wenn die Zutat nicht kritisch ist. */
  rest_kritisch: number | null;
}

export interface VerbrauchsVorschlag {
  rezept_id: string;
  titel: string;
  typ: string;
  /** Anteil des MHD-kritischen Bestands, den das Rezept verbraucht (0..100, gerundet). */
  abdeckung_prozent: number;
  /** FA-305: Anzahl ungelöster Zeilen des Rezepts (> 0 = kenntlicher Hinweis). */
  fehlende_zeilen: number;
  /** Zutaten, die den kritischen Bestand verwenden. */
  passt: VerbrauchZeile[];
  /** Zutaten, die im kritischen Bestand fehlen (oder nicht umrechenbar sind). */
  fehlt: VerbrauchZeile[];
}

function addTage(isoDatum: string, tage: number): string {
  const d = new Date(`${isoDatum}T12:00:00`);
  d.setDate(d.getDate() + tage);
  return d.toISOString().slice(0, 10);
}

/** Kritischer Posten (aggregiert je Zutat + Basiseinheit). */
interface Kritisch {
  ingredient_id: string;
  name: string;
  einheit: 'g' | 'ml';
  rest: number;
}

export class VerbrauchsVorschlaege {
  private readonly stock: StockRepository;
  private readonly rezepte: RecipeRepository;

  constructor(private readonly db: DbDriver) {
    this.stock = new StockRepository(db);
    this.rezepte = new RecipeRepository(db);
  }

  /**
   * Rezeptvorschlaege fuer "Verwende was da ist", sortiert nach Abdeckung
   * absteigend (bei Gleichstand Titel). Rezepte OHNE Treffer im kritischen
   * Bestand sind keine Verbrauchs-Vorschlaege und bleiben unberuecksichtigt.
   */
  vorschlaege(heute: string, vorwarnung_tage = 3): VerbrauchsVorschlag[] {
    // Kritischer Bestand: MHD-Warnliste, aggregiert je Zutat + Basiseinheit
    const grenze = addTage(heute, vorwarnung_tage);
    const kritisch = new Map<string, Kritisch>();
    for (const w of this.stock.bestand()) {
      if (w.mhd == null || w.mhd > grenze) continue;
      const mapKey = `${w.ingredient_id}|${w.einheit}`;
      const vor = kritisch.get(mapKey);
      if (vor) {
        vor.rest += w.rest;
      } else {
        kritisch.set(mapKey, { ingredient_id: w.ingredient_id, name: w.name, einheit: w.einheit, rest: w.rest });
      }
    }

    const gesamtRest = [...kritisch.values()].reduce((s, k) => s + k.rest, 0);
    if (gesamtRest <= 1e-9) return [];

    const rezeptIds = this.db.all<{ id: string }>('SELECT id FROM recipe');
    const vorschlaege: VerbrauchsVorschlag[] = [];

    for (const { id } of rezeptIds) {
      const resolved = this.rezepte.resolveLines(id);
      if (!resolved) continue;

      const passt: VerbrauchZeile[] = [];
      const fehlt: VerbrauchZeile[] = [];
      const verbrauchtProZutat = new Map<string, number>();

      for (const zeile of resolved.zeilen) {
        const z = this.zeileFuer(zeile, kritisch);
        if (z === null) continue; // unresolviert: FA-305/341, kenntlich, nicht in Abdeckung
        if (z.rest_kritisch != null && z.menge_basis > 1e-9) {
          passt.push(z);
          const mapKey = `${z.ingredient_id}|${z.einheit_basis}`;
          verbrauchtProZutat.set(
            mapKey,
            (verbrauchtProZutat.get(mapKey) ?? 0) + z.menge_basis,
          );
        } else {
          fehlt.push(z);
        }
      }

      if (passt.length === 0) continue;

      // Verbrauch je Zutat auf den verfuegbaren Rest gekappt (nicht doppelt zaehlen)
      let verbraucht = 0;
      for (const [mapKey, menge] of verbrauchtProZutat) {
        const k = kritisch.get(mapKey)!;
        verbraucht += Math.min(menge, k.rest);
      }
      const abdeckung_prozent = Math.round((verbraucht / gesamtRest) * 100);

      vorschlaege.push({
        rezept_id: id,
        titel: resolved.titel,
        typ: resolved.typ,
        abdeckung_prozent,
        fehlende_zeilen: resolved.unresolvedCount,
        passt,
        fehlt,
      });
    }

    return vorschlaege.sort(
      (a, b) =>
        b.abdeckung_prozent - a.abdeckung_prozent ||
        a.titel.localeCompare(b.titel),
    );
  }

  /** Zeile in Basiseinheit (g/ml) mapping; unresolvierte Zeilen -> null. */
  private zeileFuer(zeile: ResolvedLine, kritisch: Map<string, Kritisch>): VerbrauchZeile | null {
    if (zeile.result.menge_basis == null) return null;
    const einheit = zeile.result.einheit_basis === 'ml' ? 'ml' : 'g';
    const k = kritisch.get(`${zeile.ingredient_id}|${einheit}`);
    return {
      ingredient_id: zeile.ingredient_id,
      name: zeile.name,
      menge_basis: zeile.result.menge_basis,
      einheit_basis: einheit,
      rest_kritisch: k ? k.rest : null,
    };
  }
}
