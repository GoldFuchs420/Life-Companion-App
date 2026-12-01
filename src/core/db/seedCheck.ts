/**
 * Seed-Pruefung (FA-852/853, TC-DBC-05): erkennt fehlende/beschaedigte Seed-
 * Daten strukturiert - die App laeuft mit leeren Katalog-Tabellen weiter und
 * meldet einen Hinweis, der den Re-Import anbietet (FA-800: kein Absturz,
 * kein stiller falscher Zustand).
 */
import type { DbDriver } from './driver';

export interface KatalogStand {
  name: string;
  zeilen: number;
  erwartetMin: number;
}

export interface SeedStand {
  vollstaendig: boolean;
  kataloge: KatalogStand[];
  /** FA-800-Hinweis (Re-Import anbieten) oder null, wenn alles da ist. */
  hinweis: string | null;
}

/** Mindestbestaende aus den Seeds (FA-852; dokumentiert in datamodel.md Abschnitt 8). */
export const KATALOG_MINDESTEM: Record<string, number> = {
  nutrient: 44,
  category: 7,
  unit_conversion: 6,
  shopping_category: 10,
};

export function seedStand(db: DbDriver, mindestens: Record<string, number> = KATALOG_MINDESTEM): SeedStand {
  const kataloge: KatalogStand[] = [];
  for (const [name, erwartetMin] of Object.entries(mindestens)) {
    let zeilen = 0;
    try {
      zeilen = db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM "${name}"`)[0]?.n ?? 0;
    } catch {
      // FA-800: Tabelle fehlt (beschaedigte DB) -> als 0 melden statt Absturz.
      zeilen = 0;
    }
    kataloge.push({ name, zeilen, erwartetMin });
  }
  const vollstaendig = kataloge.every((k) => k.zeilen >= k.erwartetMin);
  return {
    vollstaendig,
    kataloge,
    hinweis: vollstaendig
      ? null
      : 'Seed-Daten fehlen oder sind unvollst\u00e4ndig \u2013 bitte Re-Import der Kataloge ausf\u00fchren (FA-800).',
  };
}
