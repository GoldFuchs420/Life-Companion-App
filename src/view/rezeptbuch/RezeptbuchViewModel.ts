/**
 * RezeptbuchViewModel (FA-360..363, FA-800): duenne ViewModel-Schicht ueber
 * der Rezeptbuch-Kernlogik. Reines TypeScript (mit Vitest pruefbar, MVVM):
 * - Tagesliste fuer Starttag + Laenge laden,
 * - FA-800-Mapping: RezeptbuchFehler -> I18n-Hinweistexte statt Absturz.
 */
import { I18n } from '../../core/i18n/I18n';
import {
  Rezeptbuch,
  RezeptbuchFehler,
  type RezeptbuchErgebnis,
} from '../../core/rezeptbuch/Rezeptbuch';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';

export interface RezeptbuchLadeErgebnis {
  ergebnis: RezeptbuchErgebnis | null;
  hinweis: string | null;
}

export class RezeptbuchViewModel {
  constructor(
    private readonly rezeptbuch: Rezeptbuch,
    private readonly i18n: I18n = new I18n(),
  ) {}

  /** FA-360: Tagesliste laden; FA-800: Fehler als Hinweistext statt Absturz. */
  lade(von: string, tage: number, referenz?: DgeReferenz): RezeptbuchLadeErgebnis {
    try {
      return { ergebnis: this.rezeptbuch.tage(von, tage, referenz), hinweis: null };
    } catch (e) {
      return { ergebnis: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  private hinweisZuFehler(e: unknown): string {
    if (e instanceof RezeptbuchFehler && e.code === 'RANGE_UNGUELTIG') {
      return this.i18n.t('fehler_rezeptbuch_range');
    }
    return this.i18n.t('fehler_rezeptbuch_allgemein');
  }
}
