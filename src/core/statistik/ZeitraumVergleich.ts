/**
 * ZeitraumVergleich (FA-604, Issue #117): Vergleich zweier Zeitraeume eines
 * Profils - DGE-Zufuhr pro Naehrstoff (Durchschnitt je Tag), Zeit je Kategorie
 * und die Gesamtsummen werden gegenuebergestellt; Delta = B - A, Prozentdelta
 * relativ zu A (null, wenn A = 0 - kein stiller Fallback, FA-800).
 *
 * Grundsaetze:
 * - Wiederverwendung der Statistik-Kernlogik (FA-600..603): beide Zeitraeume
 *   werden ueber Statistik.lade() geladen, FA-341-Hinweise und FA-800-
 *   Zeitraum-Fehler werden 1:1 durchgereicht.
 * - vergleiche() ist eine reine Funktion ohne RN-Import (mit Vitest pruefbar).
 */
import type { Statistik, StatistikErgebnis } from './Statistik';

export interface VergleichZeile {
  name: string;
  /** Wert im Zeitraum A (Basis). */
  wertA: number;
  /** Wert im Zeitraum B (Vergleich). */
  wertB: number;
  /** B - A. */
  delta: number;
  /** (B - A) / A in Prozent, gerundet auf 1 Nachkommastelle; null wenn A = 0. */
  deltaProzent: number | null;
}

export interface VergleichErgebnis {
  zeitraumA: { von: string; bis: string; tage: number };
  zeitraumB: { von: string; bis: string; tage: number };
  /** DGE-Zufuhr (Durchschnitt je Tag) je Naehrstoff, Reihenfolge wie A. */
  dgeZeilen: VergleichZeile[];
  /** Minuten je Kategorie (Vereinigungsmenge, Sortierung nach wertB absteigend, dann wertA). */
  kategorieZeilen: VergleichZeile[];
  gesamtMinuten: VergleichZeile;
  gesamtKcalVerbrauch: VergleichZeile;
}

/** Eine Vergleichszeile: Delta = B - A, Prozentdelta relativ zu A (null bei A = 0). */
export function vergleichZeile(name: string, wertA: number, wertB: number): VergleichZeile {
  const delta = wertB - wertA;
  const deltaProzent = wertA !== 0 ? Math.round((delta / wertA) * 1000) / 10 : null;
  return { name, wertA, wertB, delta, deltaProzent };
}

/** Vergleicht zwei geladene Statistik-Ergebnisse (FA-604). */
export function vergleiche(a: StatistikErgebnis, b: StatistikErgebnis): VergleichErgebnis {
  const dgeZeilen = a.dge.zeilen.map((z) => {
    const gegenstueck = b.dge.zeilen.find((x) => x.nutrient_name === z.nutrient_name);
    return vergleichZeile(z.nutrient_name, z.intake_pro_tag, gegenstueck?.intake_pro_tag ?? 0);
  });

  const namen = new Set<string>();
  for (const k of a.kategorien) namen.add(k.name);
  for (const k of b.kategorien) namen.add(k.name);
  const kategorieZeilen = [...namen]
    .map((name) => {
      const inA = a.kategorien.find((k) => k.name === name);
      const inB = b.kategorien.find((k) => k.name === name);
      return vergleichZeile(name, inA?.minuten ?? 0, inB?.minuten ?? 0);
    })
    .sort((x, y) => y.wertB - x.wertB || y.wertA - x.wertA || x.name.localeCompare(y.name));

  return {
    zeitraumA: { von: a.von, bis: a.bis, tage: a.tage },
    zeitraumB: { von: b.von, bis: b.bis, tage: b.tage },
    dgeZeilen,
    kategorieZeilen,
    gesamtMinuten: vergleichZeile('Gesamt', a.gesamtMinuten, b.gesamtMinuten),
    gesamtKcalVerbrauch: vergleichZeile(
      'Gesamt kcal',
      a.gesamtKcalVerbrauch,
      b.gesamtKcalVerbrauch,
    ),
  };
}

export class ZeitraumVergleich {
  constructor(private readonly statistik: Statistik) {}

  /** Laedt beide Zeitraeume ueber die Statistik-Kernlogik; FA-800-Fehler laufen durch. */
  lade(
    vonA: string,
    bisA: string,
    vonB: string,
    bisB: string,
    referenz: Parameters<Statistik['lade']>[2],
  ): VergleichErgebnis {
    const a = this.statistik.lade(vonA, bisA, referenz);
    const b = this.statistik.lade(vonB, bisB, referenz);
    return vergleiche(a, b);
  }
}
