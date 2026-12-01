/**
 * MangelViewModel (FA-613/614, TC-FEH-05, FA-800): duenne ViewModel-Schicht
 * ueber der MangelPrognose. Reines TypeScript (mit Vitest pruefbar, MVVM):
 * - Prognose + Schliessungs-Vorschlaege laden,
 * - Tap-Uebernahme eines Vorschlags an die Kernlogik delegieren,
 * - FA-800-Mapping: FensterFehler/UebernahmeFehler-Codes -> I18n-Hinweistexte
 *   statt Absturz.
 */
import { I18n } from '../../core/i18n/I18n';
import {
  MangelPrognose,
  UebernahmeFehler,
  FensterFehler,
  type PrognoseErgebnis,
  type SchliessungsVorschlag,
  type VorschagsKandidat,
} from '../../core/nutrition/MangelPrognose';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';

export interface MangelLadeErgebnis {
  ergebnis: PrognoseErgebnis | null;
  hinweis: string | null;
}

export interface MangelUebernahmeErgebnis {
  aktivitaet_id: string | null;
  hinweis: string | null;
}

export class MangelViewModel {
  constructor(
    private readonly prognose: MangelPrognose,
    private readonly i18n: I18n = new I18n(),
  ) {}

  /** FA-613/TC-FEH-01..03: Prognose fuer ein Fenster laden; FA-800 bei Fenster-Fehlern. */
  lade(von: string, referenz: DgeReferenz, tage: number): MangelLadeErgebnis {
    try {
      return { ergebnis: this.prognose.prognose(von, referenz, tage), hinweis: null };
    } catch (e) {
      return { ergebnis: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  /** FA-614/TC-FEH-04: Schliessungs-Vorschlaege zu einer geladenen Prognose. */
  vorschlaege(ergebnis: PrognoseErgebnis): SchliessungsVorschlag[] {
    return this.prognose.schliessungsVorschlaege(ergebnis);
  }

  /**
   * TC-FEH-05 (FA-362): Tap auf einen Vorschlag -> Essen-Eintrag am gewaehlten
   * Tag. FA-800: Fehler als Hinweistext statt Absturz; bei Erfolg aktivitaet_id.
   */
  uebernehmen(
    kandidat: VorschagsKandidat,
    kategorieId: number,
    start: string,
    menge: number,
  ): MangelUebernahmeErgebnis {
    try {
      return { aktivitaet_id: this.prognose.uebernahmeZutat(kandidat, kategorieId, start, menge), hinweis: null };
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
    return this.i18n.t('fehler_mangel_allgemein');
  }
}
