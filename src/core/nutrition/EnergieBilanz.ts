/**
 * EnergieBilanz (FA-611, Issue #119): Grundumsatz (Mifflin-St-Jeor aus
 * Gewicht/Groesse/Alter/Geschlecht) x PAL-Faktor als Gesamtumsatz, Bilanz
 * gegen die Zufuhr (FA-610: alle Essen-Instanzen x Portionen) - kcal wird
 * abgeleitet (Atwater FA-329/O-2: P x4, KH x4, F x9, Faser x2, Alkohol x7),
 * nie gespeichert. FA-800/FA-341: fehlende Profilwerte (groesse_cm),
 * 'divers' ohne Mifflin-St-Jeor-Referenz und unbekannte Aktivitaetslevel
 * werden kenntlich gemacht (null + Hinweis), nie still als 0 verrechnet;
 * unvollstaendig erfasste Tage werden kenntlich (FA-341).
 */
import type { DbDriver } from '../db/driver';
import { NutritionAggregator } from './NutritionAggregator';
import { roundKcal } from '../energy/EnergyCalculator';
import { alterVonGeburtsdatum } from './DgeComparator';

/** K-Default-PAL-Faktoren (aktivitaetslevel -> PAL). */
export const PAL_FAKTOREN: Record<string, number> = {
  sitzend: 1.2,
  leicht: 1.375,
  moderat: 1.55,
  aktiv: 1.725,
  sehr_aktiv: 1.9,
};

/** PAL-Faktor zum Aktivitaetslevel; unbekannt -> null (FA-800, kein stiller Fallback). */
export function palFaktor(level: string): number | null {
  const wert = PAL_FAKTOREN[level.trim().toLowerCase()];
  return wert ?? null;
}

/**
 * Mifflin-St-Jeor (1990): 10 x kg + 6,25 x cm - 5 x Alter + 5 (maennlich)
 * bzw. -161 (weiblich); 'divers' ohne Referenz -> null (FA-800).
 */
export function grundumsatz(p: {
  gewicht_kg: number | null;
  groesse_cm: number | null;
  alter: number | null;
  geschlecht: string;
}): number | null {
  if (
    p.gewicht_kg == null ||
    p.groesse_cm == null ||
    p.alter == null ||
    p.gewicht_kg <= 0 ||
    p.groesse_cm <= 0
  ) {
    return null;
  }
  if (p.geschlecht === 'maennlich') {
    return roundKcal(10 * p.gewicht_kg + 6.25 * p.groesse_cm - 5 * p.alter + 5);
  }
  if (p.geschlecht === 'weiblich') {
    return roundKcal(10 * p.gewicht_kg + 6.25 * p.groesse_cm - 5 * p.alter - 161);
  }
  return null; // 'divers': keine Mifflin-St-Jeor-Referenz (FA-800, kenntlich)
}

export interface EnergieBilanzErgebnis {
  von: string;
  bis: string;
  tage: number;
  /** Grundumsatz pro Tag (Mifflin-St-Jeor), null bei fehlenden Profilwerten. */
  grundumsatz_kcal: number | null;
  /** PAL-Faktor zum Aktivitaetslevel, null bei unbekanntem Level. */
  pal: number | null;
  /** Gesamtumsatz pro Tag (Grundumsatz x PAL), null wenn eine Komponente fehlt. */
  gesamtumsatz_kcal: number | null;
  /** Gesamtumsatz im Zeitraum (pro Tag x Tage), null wenn eine Komponente fehlt. */
  gesamtumsatz_zeitraum_kcal: number | null;
  /** Zufuhr im Zeitraum (FA-610, Atwater abgeleitet), null wenn unvollstaendig erfasst. */
  zufuhr_kcal: number | null;
  /** Bilanz = Zufuhr - Gesamtumsatz (negativ = Defizit), null wenn eine Seite fehlt. */
  bilanz_kcal: number | null;
  /** FA-341: unvollstaendig erfasste Tage (Zufuhr kenntlich, nicht still 0). */
  unvollstaendigeTage: string[];
  /** FA-800-Hinweise (fehlende Profilwerte, unbekanntes Level, FA-341). */
  hinweise: string[];
}

export class EnergieBilanz {
  private readonly aggregator: NutritionAggregator;

  constructor(private readonly db: DbDriver) {
    this.aggregator = new NutritionAggregator(db);
  }

  bilanz(von: string, bis: string, heute: Date = new Date()): EnergieBilanzErgebnis {
    const profil = this.db
      .all<{
        gewicht_kg: number;
        groesse_cm: number | null;
        geburtsdatum: string;
        geschlecht: string;
        aktivitaetslevel: string;
      }>('SELECT gewicht_kg, groesse_cm, geburtsdatum, geschlecht, aktivitaetslevel FROM profile LIMIT 1')
      .at(0) ?? null;

    const hinweise: string[] = [];
    let gu: number | null = null;
    let pal: number | null = null;

    if (!profil) {
      hinweise.push('Kein Profil vorhanden (FA-800).');
    } else {
      gu = grundumsatz({
        gewicht_kg: profil.gewicht_kg ?? null,
        groesse_cm: profil.groesse_cm,
        alter: alterVonGeburtsdatum(profil.geburtsdatum, heute),
        geschlecht: profil.geschlecht,
      });
      if (gu == null && profil.geschlecht === 'divers') {
        hinweise.push('Geschlecht \u201edivers\u201c ohne Mifflin-St-Jeor-Referenz \u2013 Gesamtumsatz fehlt kenntlich (FA-800).');
      } else if (gu == null) {
        hinweise.push('Gr\u00f6\u00dfe oder Alter fehlen im Profil \u2013 Grundumsatz fehlt kenntlich (FA-800).');
      }
      pal = palFaktor(profil.aktivitaetslevel);
      if (pal == null) {
        hinweise.push(`Unbekanntes Aktivit\u00e4tslevel \u201e${profil.aktivitaetslevel}\u201c (FA-800).`);
      }
    }

    const agg = this.aggregator.aggregate(von, bis);
    const unvollstaendigeTage = agg.unvollstaendigeTage;
    if (unvollstaendigeTage.length > 0) {
      hinweise.push('Unvollst\u00e4ndig erfasste Tage \u2013 Zufuhr ist zu niedrig statt still 0 (FA-341/FA-800).');
    }

    // Zufuhr: Atwater \u00fcber die ug-Summen des Zeitraums (FA-610/FA-329).
    let zufuhr: number | null = null;
    if (unvollstaendigeTage.length === 0) {
      const ug = new Map<string, number>(
        agg.proNutrient.map((z) => [z.name, z.wert_total_ug]),
      );
      const kcalUg =
        (ug.get('Eiwei\u00df') ?? 0) * 4 +
        (ug.get('Kohlenhydrate') ?? 0) * 4 +
        (ug.get('Fett') ?? 0) * 9 +
        (ug.get('Ballaststoffe') ?? 0) * 2 +
        (ug.get('Alkohol') ?? 0) * 7;
      zufuhr = roundKcal(kcalUg / 1_000_000);
    }

    const gu_pro_tag = gu;
    const pal_sicher = pal;
    const gesamt_pro_tag = gu_pro_tag != null && pal_sicher != null ? roundKcal(gu_pro_tag * pal_sicher) : null;
    const tage = agg.tage;
    const gesamt_zeitraum = gesamt_pro_tag != null ? roundKcal(gesamt_pro_tag * tage) : null;
    const bilanz =
      zufuhr != null && gesamt_zeitraum != null ? roundKcal(zufuhr - gesamt_zeitraum) : null;

    return {
      von,
      bis,
      tage,
      grundumsatz_kcal: gu_pro_tag,
      pal: pal_sicher,
      gesamtumsatz_kcal: gesamt_pro_tag,
      gesamtumsatz_zeitraum_kcal: gesamt_zeitraum,
      zufuhr_kcal: zufuhr,
      bilanz_kcal: bilanz,
      unvollstaendigeTage,
      hinweise,
    };
  }
}
