/**
 * RezeptbuchViewModel (FA-360..363, FA-362, FA-800): duenne ViewModel-Schicht
 * ueber der Rezeptbuch-Kernlogik. Reines TypeScript (mit Vitest pruefbar, MVVM):
 * - Tagesliste fuer Starttag + Laenge laden,
 * - FA-362: Schliessungs-Vorschlaege der Mangel-Prognose tagesweise liefern
 *   (einmal pro Range berechnet, auf dem jeweiligen Tag per Tap uebernehmbar);
 *   optional - ohne MangelPrognose/Referenz keine Vorschlaege (kein Fehler),
 * - Tap-Uebernahme delegiert an MangelPrognose.uebernahmeZutat (TC-FEH-05)
 *   mit Start <tag>T12:00 und Standard-Menge 100 g/ml,
 * - FA-800-Mapping: RezeptbuchFehler/FensterFehler/UebernahmeFehler ->
 *   I18n-Hinweistexte statt Absturz.
 */
import { I18n } from '../../core/i18n/I18n';
import {
  Rezeptbuch,
  RezeptbuchFehler,
  type RezeptbuchErgebnis,
} from '../../core/rezeptbuch/Rezeptbuch';
import {
  MangelPrognose,
  UebernahmeFehler,
  FensterFehler,
  TAP_STANDARD_MENGE,
  type SchliessungsVorschlag,
  type VorschagsKandidat,
} from '../../core/nutrition/MangelPrognose';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';

export interface RezeptbuchLadeErgebnis {
  ergebnis: RezeptbuchErgebnis | null;
  hinweis: string | null;
}

export interface RezeptbuchVorschlaege {
  vorschlaege: SchliessungsVorschlag[];
  hinweis: string | null;
}

export interface RezeptbuchUebernahmeErgebnis {
  aktivitaet_id: string | null;
  hinweis: string | null;
}

export class RezeptbuchViewModel {
  constructor(
    private readonly rezeptbuch: Rezeptbuch,
    private readonly i18n: I18n = new I18n(),
    private readonly mangel?: MangelPrognose,
  ) {}

  /** FA-360: Tagesliste laden; FA-800: Fehler als Hinweistext statt Absturz. */
  lade(von: string, tage: number, referenz?: DgeReferenz): RezeptbuchLadeErgebnis {
    try {
      return { ergebnis: this.rezeptbuch.tage(von, tage, referenz), hinweis: null };
    } catch (e) {
      return { ergebnis: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  /**
   * FA-362: Schliessungs-Vorschlaege fuer den geladenen Zeitraum (gleiche
   * Range wie das Rezeptbuch, FA-614-Reihenfolge vorraetig -> lokal -> extern).
   * Ohne MangelPrognose oder Referenz: leere Liste ohne Fehler (FA-800-sicher).
   */
  vorschlaege(von: string, tage: number, referenz?: DgeReferenz): RezeptbuchVorschlaege {
    if (!this.mangel || !referenz) return { vorschlaege: [], hinweis: null };
    try {
      const ergebnis = this.mangel.prognose(von, referenz, tage);
      return { vorschlaege: this.mangel.schliessungsVorschlaege(ergebnis), hinweis: null };
    } catch (e) {
      return { vorschlaege: [], hinweis: this.hinweisZuFehler(e) };
    }
  }

  /**
   * FA-362: Tap auf einen Kandidat an einem konkreten Tag -> essen_zutat
   * fuer GENAU diesen Tag (Start <tag>T12:00, 30 min, Standard 100 g/ml).
   */
  uebernehmen(kandidat: VorschagsKandidat, kategorieId: number, tag: string): RezeptbuchUebernahmeErgebnis {
    if (!this.mangel) {
      return { aktivitaet_id: null, hinweis: this.i18n.t('fehler_mangel_allgemein') };
    }
    try {
      const start = `${tag}T12:00`;
      const id = this.mangel.uebernahmeZutat(kandidat, kategorieId, start, TAP_STANDARD_MENGE);
      return { aktivitaet_id: id, hinweis: null };
    } catch (e) {
      return { aktivitaet_id: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  private hinweisZuFehler(e: unknown): string {
    if (e instanceof FensterFehler) {
      return this.i18n.t('fehler_mangel_fenster');
    }
    if (e instanceof UebernahmeFehler) {
      switch (e.code) {
        case 'EXTERN_KEINE_DIREKTE_UEBERNAHME':
          return this.i18n.t('fehler_mangel_extern');
        case 'ZUTAT_UNBEKANNT':
          return this.i18n.t('fehler_mangel_zutat');
        case 'MENGE_UNGUELTIG':
          return this.i18n.t('fehler_mangel_menge');
      }
    }
    if (e instanceof RezeptbuchFehler && e.code === 'RANGE_UNGUELTIG') {
      return this.i18n.t('fehler_rezeptbuch_range');
    }
    return this.i18n.t('fehler_rezeptbuch_allgemein');
  }
}
