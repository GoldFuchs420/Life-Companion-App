/**
 * EinkaufsplanungViewModel (FA-406/407, FA-800): duenne ViewModel-Schicht ueber
 * der Einkaufsplanung-Kernlogik. Reines TypeScript (mit Vitest pruefbar, MVVM):
 * - Fehlbestandsliste (Einkaufszettel) zum Planungszeitraum laden,
 * - Auswahl per Tap ganz/in Teilen als Einkauf uebernehmen (FA-400),
 * - FA-800-Mapping: EinkaufsplanFehler/ProfilFehler -> I18n-Hinweistexte statt
 *   Absturz; fehlende Details (Markt) blockieren nie (FA-407).
 */
import { I18n } from '../../core/i18n/I18n';
import {
  Einkaufsplanung,
  EinkaufsplanFehler,
  type EinkaufsplanErgebnis,
  type FehlbestandsPosition,
} from '../../core/einkauf/Einkaufsplanung';
import { ProfilFehler } from '../../core/db/ProfilVerwaltung';

export interface EinkaufsplanLadeErgebnis {
  ergebnis: EinkaufsplanErgebnis | null;
  hinweis: string | null;
}

export interface EinkaufsUebernahmeErgebnis {
  purchase_id: string | null;
  hinweis: string | null;
}

export class EinkaufsplanungViewModel {
  constructor(
    private readonly planung: Einkaufsplanung,
    private readonly i18n: I18n = new I18n(),
  ) {}

  /** FA-406: Einkaufszettel laden; FA-800: Fehler als Hinweis statt Absturz. */
  lade(von: string, bis: string): EinkaufsplanLadeErgebnis {
    try {
      return { ergebnis: this.planung.fehlbestand(von, bis), hinweis: null };
    } catch (e) {
      return { ergebnis: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  /**
   * FA-400/407: gewaehlte Positionen als Einkauf uebernehmen. Leere Auswahl
   * ist FA-800 kenntlich (kein stiller No-op); Markt optional.
   */
  uebernehmen(
    positionen: FehlbestandsPosition[],
    opts: { datum: string; marktName?: string | null },
  ): EinkaufsUebernahmeErgebnis {
    if (positionen.length === 0) {
      return { purchase_id: null, hinweis: this.i18n.t('einkauf_auswahl_leer') };
    }
    try {
      const purchase_id = this.planung.uebernehmen(positionen, opts);
      return { purchase_id, hinweis: null };
    } catch (e) {
      return { purchase_id: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  marktvorschlaege(): Array<{ id: number; name: string; anzahl: number }> {
    try {
      return this.planung.marktvorschlaege();
    } catch {
      return [];
    }
  }

  private hinweisZuFehler(e: unknown): string {
    if (e instanceof EinkaufsplanFehler && e.code === 'RANGE_UNGUELTIG') {
      return this.i18n.t('fehler_einkauf_range');
    }
    if (e instanceof ProfilFehler) {
      return this.i18n.t('fehler_einkauf_allgemein');
    }
    return this.i18n.t('fehler_einkauf_allgemein');
  }
}
