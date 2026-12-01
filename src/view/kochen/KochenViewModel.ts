/**
 * KochenViewModel (FA-300/302/303/324, FA-800): duenne ViewModel-Schicht
 * ueber der KochenPlanung. Haelt keine Anzeige-Logik mit React-Zustand
 * (das macht useKochen), sondern:
 * - Vorschlags-/Plan-/Uebernahme-Aufrufe an die Kernlogik,
 * - FA-800-Mapping: KochenFehler-Codes -> I18n-Hinweistexte statt Absturz,
 * - FA-322-Anzeigezeilen (uebliche Einheiten) fuer den Screen.
 * Reines TypeScript, mit Vitest pruefbar (L1/L2, MVVM Lastenheft 3.1).
 */
import { I18n } from '../../core/i18n/I18n';
import {
  KochenPlanung,
  type KochenPlan,
  type RezeptVorschlag,
} from '../../core/kochen/KochenPlanung';

export interface PlanErgebnis {
  plan: KochenPlan | null;
  hinweis: string | null;
}

export interface UebernahmeErgebnis {
  aktivitaet_id: string | null;
  hinweis: string | null;
}

export class KochenViewModel {
  constructor(
    private readonly planung: KochenPlanung,
    private readonly i18n: I18n = new I18n(),
  ) {}

  /** FA-300: gespeicherte Rezepte als Vorschlagsliste (mit abgeleiteten kcal). */
  vorschlaege(): RezeptVorschlag[] {
    return this.planung.vorschlaege();
  }

  /**
   * FA-303/324: Plan mit Portionszahl und Zeitrahmen berechnen.
   * FA-800: Fehler (ungueltige Portionen, unbekanntes Rezept, DB-Problem)
   * werden als Hinweistext zurueckgegeben statt zu werfen.
   */
  plane(rezeptId: string, portionen: number, start: string, ende: string | null = null): PlanErgebnis {
    try {
      return { plan: this.planung.plane(rezeptId, portionen, start, ende), hinweis: null };
    } catch (e) {
      return { plan: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  /** FA-322: Anzeigezeilen in ueblichen Einheiten fuer den Screen. */
  naehrwertZeilen(plan: KochenPlan): Array<{ name: string; stufe: string; wert: number; einheit: string }> {
    return this.planung.naehrwertAnzeige(plan);
  }

  /**
   * FA-300: Plan als Kalendereintrag annehmen. FA-800: Fehler als Hinweis
   * statt Absturz; bei Erfolg aktivitaet_id.
   */
  uebernehmen(plan: KochenPlan, kategorieId: number): UebernahmeErgebnis {
    try {
      return { aktivitaet_id: this.planung.uebernehmen(plan, kategorieId), hinweis: null };
    } catch (e) {
      return { aktivitaet_id: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  private hinweisZuFehler(e: unknown): string {
    if (e instanceof Error && 'code' in e) {
      const code = (e as { code: string }).code;
      if (code === 'PORTIONEN_UNGUELTIG') return this.i18n.t('fehler_kochen_portionen');
      if (code === 'REZEPT_UNBEKANNT') return this.i18n.t('fehler_kochen_rezept');
    }
    return this.i18n.t('fehler_kochen_allgemein');
  }
}
