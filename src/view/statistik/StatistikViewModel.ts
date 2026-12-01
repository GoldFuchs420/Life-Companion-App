/**
 * StatistikViewModel (FA-600..603, FA-800): duenne ViewModel-Schicht ueber der
 * Statistik-Kernlogik. Reines TypeScript (mit Vitest pruefbar, MVVM):
 * - Zeitraum-Auswertung laden (Zeit/kcal je Kategorie FA-603 + DGE-Ampel
 *   FA-601/602),
 * - FA-800-Mapping: StatistikFehler/ProfilFehler -> I18n-Hinweistexte statt
 *   Absturz (kein stiller Fallback).
 */
import { I18n } from '../../core/i18n/I18n';
import {
  Statistik,
  StatistikFehler,
  type StatistikErgebnis,
} from '../../core/statistik/Statistik';
import type { VergleichErgebnis } from '../../core/statistik/ZeitraumVergleich';
import type {
  EnergieBilanz,
  EnergieBilanzErgebnis,
} from '../../core/nutrition/EnergieBilanz';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';
import type { WochenansichtFilter } from '../../core/activity/ActivityRepository';
import { ZeitraumVergleich } from '../../core/statistik/ZeitraumVergleich';
import { ProfilFehler } from '../../core/db/ProfilVerwaltung';

export interface StatistikLadeErgebnis {
  ergebnis: StatistikErgebnis | null;
  hinweis: string | null;
}

export class StatistikViewModel {
  constructor(
    private readonly statistik: Statistik,
    private readonly i18n: I18n = new I18n(),
  ) {}

  /** FA-600: Statistik zum Zeitraum laden; FA-800: Fehler als Hinweis statt Absturz. */
  lade(
    von: string,
    bis: string,
    referenz: DgeReferenz,
    filter: WochenansichtFilter = {},
  ): StatistikLadeErgebnis {
    try {
      return { ergebnis: this.statistik.lade(von, bis, referenz, filter), hinweis: null };
    } catch (e) {
      return { ergebnis: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  /** FA-604: Zwei Zeiträume vergleichen; FA-800: Fehler als Hinweis statt Absturz. */
  vergleiche(
    vonA: string,
    bisA: string,
    vonB: string,
    bisB: string,
    referenz: Parameters<Statistik['lade']>[2],
  ): { vergleich: VergleichErgebnis | null; hinweis: string | null } {
    try {
      return {
        vergleich: new ZeitraumVergleich(this.statistik).lade(
          vonA,
          bisA,
          vonB,
          bisB,
          referenz,
        ),
        hinweis: null,
      };
    } catch (e) {
      return { vergleich: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  /** FA-611: Energiebilanz zum Zeitraum laden; FA-800: Fehler als Hinweis statt Absturz. */
  ladeEnergiebilanz(
    energiebilanz: EnergieBilanz,
    von: string,
    bis: string,
  ): { bilanz: EnergieBilanzErgebnis | null; hinweis: string | null } {
    try {
      return { bilanz: energiebilanz.bilanz(von, bis), hinweis: null };
    } catch (e) {
      return { bilanz: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  private hinweisZuFehler(e: unknown): string {
    if (e instanceof StatistikFehler && e.code === 'ZEITRAUM_UNGUELTIG') {
      return this.i18n.t('fehler_statistik_zeitraum');
    }
    if (e instanceof ProfilFehler) {
      return this.i18n.t('fehler_statistik_allgemein');
    }
    return this.i18n.t('fehler_statistik_allgemein');
  }
}
