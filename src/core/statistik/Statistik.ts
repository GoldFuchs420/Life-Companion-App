/**
 * Statistik (FA-600..603, TC-UI-07-Vorbereitung): Zeitraum-Auswertung eines
 * Profils - Zeit und orientierender kcal-Verbrauch je Kategorie (FA-603,
 * NUR Vorlagen-kcal/h, FA-208: leer/0 = keine kcal, FA-800-sicher) sowie die
 * DGE-Ampel der durchschnittlichen taeglichen Zufuhr im Zeitraum (FA-601/602,
 * NutritionAggregator + DgeComparator, Referenz aus reference_dge).
 *
 * Grundsaetze:
 * - FA-341: unvollstaendig erfasste Tage/Nutriente werden kenntlich als
 *   Hinweise gemeldet, nie still als 0 verrechnet.
 * - FA-800: ungueltiger Zeitraum -> strukturierter StatistikFehler statt
 *   Absturz; die ViewModels mappen ihn auf einen Hinweistext.
 * - Auswertung nach Kategorie, nicht nach Prioritaet (FA-211); gefilterte
 *   Instanzen bleiben in den Summen vollstaendig (FA-214).
 */
import type { DbDriver } from '../db/driver';
import {
  ActivityRepository,
  type WochenansichtFilter,
} from '../activity/ActivityRepository';
import { ActivityStatistics, type KategorieZeile } from '../stats/ActivityStatistics';
import { NutritionAggregator, anzahlTage } from '../nutrition/NutritionAggregator';
import {
  DgeComparator,
  type DgeErgebnis,
  type DgeReferenz,
} from '../nutrition/DgeComparator';

export class StatistikFehler extends Error {
  constructor(
    readonly code: 'ZEITRAUM_UNGUELTIG',
    message: string,
  ) {
    super(message);
    this.name = 'StatistikFehler';
  }
}

export interface StatistikErgebnis {
  von: string;
  bis: string;
  tage: number;
  /** Zeit + kcal je Kategorie, absteigend nach Minuten (FA-603). */
  kategorien: KategorieZeile[];
  /** DGE-Ampel der Zufuhr im Zeitraum (FA-601/602). */
  dge: DgeErgebnis;
  gesamtMinuten: number;
  gesamtKcalVerbrauch: number;
  /**
   * FA-612/FA-214: gewaehlte Filter-Kategorie (null = kein Filter). Reine
   * Anzeige-Logik: die Zeilen der gefilterten Kategorie werden im UI
   * ausgegraut, ALLE Summen bleiben vollstaendig (nicht entfernt).
   */
  gefilterteKategorieId: number | null;
  /** FA-341/FA-800: kenntliche Hinweise statt stiller Nullen. */
  hinweise: string[];
}

export class Statistik {
  constructor(private readonly db: DbDriver) {}

  lade(
    von: string,
    bis: string,
    referenz: DgeReferenz,
    filter: WochenansichtFilter = {},
  ): StatistikErgebnis {
    const tage = anzahlTage(von, bis);
    if (tage <= 0) {
      throw new StatistikFehler(
        'ZEITRAUM_UNGUELTIG',
        `Ungueltiger Zeitraum (FA-800): ${von} bis ${bis}`,
      );
    }

    const instanzen = new ActivityRepository(this.db).wochenansicht(von, bis, filter).instanzen;
    const kategorien = new ActivityStatistics(this.db).zeitProKategorie(instanzen);
    const aggregat = new NutritionAggregator(this.db).aggregate(von, bis);
    const dge = new DgeComparator(this.db).compare(aggregat.proNutrient, referenz);

    const hinweise: string[] = [];
    for (const f of aggregat.fehlendeNutrientwerte) {
      hinweise.push(`${f.name}: ${f.hinweis}`);
    }
    for (const tag of aggregat.unvollstaendigeTage) {
      hinweise.push(
        `${tag}: unvollstaendig erfasste Eintraege - Tag kenntlich, nicht als 0 verrechnet (FA-341)`,
      );
    }

    return {
      von,
      bis,
      tage,
      kategorien,
      dge,
      gesamtMinuten: kategorien.reduce((s, k) => s + k.minuten, 0),
      gesamtKcalVerbrauch:
        Math.round(kategorien.reduce((s, k) => s + k.kcal_verbrauch, 0) * 10) / 10,
      gefilterteKategorieId: filter.kategorie_id ?? null,
      hinweise,
    };
  }
}
