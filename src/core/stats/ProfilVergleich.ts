/**
 * ProfilVergleich (FA-103, TC-EXP-05): zwei Profile nebeneinander vergleichen –
 * Aktivitaetszeit je Kategorie, kcal-Verbrauch (Vorlagen kcal/h × Dauer, FA-603)
 * und kcal-Zufuhr ø/Tag (Atwater O-2 auf Basis des NutritionAggregators).
 *
 * Grundsaetze:
 * - Rein lesend; jedes Profil ist eine eigene Profil-DB (DbDriver).
 * - Keine stillen Fallbacks (FA-800): unvollstaendig erfasste Tage werden je
 *   Profil als `unvollstaendigeTage` kenntlich gemacht (keine getuerkten Durchschnitte,
 *   FA-341); das UI zeigt dazu einen Hinweis.
 * - kcal-Verbrauch NUR aus Vorlagen-kcal/h × Dauer; Essen-kcal sind Zufuhr und
 *   werden nicht doppelt gebucht (FA-610).
 */
import type { DbDriver } from '../db/driver';
import { ActivityRepository } from '../activity/ActivityRepository';
import { ActivityStatistics, type KategorieZeile } from './ActivityStatistics';
import { NutritionAggregator } from '../nutrition/NutritionAggregator';
import { roundKcal } from '../energy/EnergyCalculator';

export interface ProfilSeite {
  profilName: string;
  tage: number;
  gesamtMinuten: number;
  /** Vorlagen kcal/h × Dauer (FA-603/208); nicht die Zufuhr. */
  kcalVerbrauch: number;
  /** Atwater (O-2) ueber die aggregierte Zufuhr des Zeitraums. */
  kcalZufuhrProTag: number;
  /** FA-341/FA-800: Tage mit unvollstaendig erfassten Essen-Eintraegen. */
  unvollstaendigeTage: number;
  kategorien: KategorieZeile[];
}

export interface ProfilVergleichErgebnis {
  von: string;
  bis: string;
  links: ProfilSeite;
  rechts: ProfilSeite;
}

/** Atwater (O-2: Faser ×2, Alkohol ×7) ueber die aggregierten µg-Gesamtwerte. */
export function kcalZufuhrGesamt(proNutrient: { name: string; wert_total_ug: number }[]): number {
  const wert = new Map(proNutrient.map((n) => [n.name, n.wert_total_ug]));
  const ug =
    (wert.get('Eiwei\u00df') ?? 0) * 4 +
    (wert.get('Kohlenhydrate') ?? 0) * 4 +
    (wert.get('Fett') ?? 0) * 9 +
    (wert.get('Ballaststoffe') ?? 0) * 2 +
    (wert.get('Alkohol') ?? 0) * 7;
  return roundKcal(ug / 1_000_000);
}

/** Statistik-Seite eines Profils fuer den Zeitraum (Lesepfad, FA-800-sicher). */
export function profilSeite(db: DbDriver, von: string, bis: string): ProfilSeite {
  const ansicht = new ActivityRepository(db).wochenansicht(von, bis);
  const kategorien = new ActivityStatistics(db).zeitProKategorie(ansicht.instanzen);
  const agg = new NutritionAggregator(db).aggregate(von, bis);
  const kcalZufuhr = kcalZufuhrGesamt(agg.proNutrient);

  return {
    profilName:
      db.all<{ name: string }>('SELECT name FROM profile LIMIT 1').at(0)?.name ?? '(unbenannt)',
    tage: agg.tage,
    gesamtMinuten: kategorien.reduce((summe, k) => summe + k.minuten, 0),
    kcalVerbrauch: roundKcal(kategorien.reduce((summe, k) => summe + k.kcal_verbrauch, 0)),
    kcalZufuhrProTag: roundKcal(kcalZufuhr / Math.max(agg.tage, 1)),
    unvollstaendigeTage: agg.unvollstaendigeTage.length,
    kategorien,
  };
}

export class ProfilVergleich {
  /** Zwei Profile nebeneinander (FA-103): identische Auswertung je Seite. */
  vergleiche(links: DbDriver, rechts: DbDriver, von: string, bis: string): ProfilVergleichErgebnis {
    return { von, bis, links: profilSeite(links, von, bis), rechts: profilSeite(rechts, von, bis) };
  }
}
