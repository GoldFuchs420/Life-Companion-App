/**
 * DiagrammDaten (FA-602): reine, pruefbare Diagramm-Daten ohne RN-Import -
 * Balken-Zeilen fuer die DGE-Ampel (inkl. Zahlenwert-Tooltip) und Ring-
 * Segmente fuer die Kategorie-Zeitverteilung. Ampellogik kommt aus dem
 * DgeComparator (unter/innerhalb/ueber, +/- 10 %), die Farben hier nur
 * fuer die Anzeige zugeordnet.
 *
 * Grundsaetze:
 * - FA-800: fehlende Referenz (empfohlen <= 0) ist KEIN stiller Balken,
 *   sondern eine kenntliche Zeile ohne Fuellung.
 * - FA-602-Tooltip: jede Zeile/Segment traegt ihre Zahlenwerte als Text.
 */
import type { DgeZeile } from '../nutrition/DgeComparator';
import type { KategorieZeile } from '../stats/ActivityStatistics';

export const AMPEL_BALKENFARBE = {
  unterhalb: '#E57373',
  innerhalb: '#4CAF50',
  oberhalb: '#FFB74D',
  referenz_fehlt: '#757575',
};

export const RING_PALETTE = ['#4CAF50', '#42A5F5', '#FFB74D', '#AB47BC', '#EF5350', '#26C6DA', '#9CCC65'];

/** Balkenbreite wird bei 150 % gekappt (Anzeige, die Zahl bleibt im Tooltip). */
export const BALKEN_MAX_PROZENT = 150;

export interface BalkenZeile {
  nutrient_name: string;
  /** intake/empfohlen in Prozent, ungekapppt (fuer den Tooltip). */
  anteilProzent: number;
  /** Fuellbreite: anteil gekappt bei 150 %, min. 2 % wenn Zufuhr > 0. */
  fuellProzent: number;
  farbe: string;
  /** FA-602-Tooltip mit den Zahlenwerten, z. B. "Eiweiss: 62 / 56 g (111 %)". */
  tooltip: string;
}

export function balkenZeilen(zeilen: DgeZeile[]): BalkenZeile[] {
  return zeilen.map((z) => {
    if (z.empfohlen_tag <= 0) {
      // FA-800: kenntliche Leerzeile statt stiller 100-%-Balken
      return {
        nutrient_name: z.nutrient_name,
        anteilProzent: 0,
        fuellProzent: 0,
        farbe: AMPEL_BALKENFARBE.referenz_fehlt,
        tooltip: `${z.nutrient_name}: ${z.intake_pro_tag} ${z.einheit} (keine Referenz)`,
      };
    }
    const anteil = (z.intake_pro_tag / z.empfohlen_tag) * 100;
    const fuell = z.intake_pro_tag > 0 ? Math.max(Math.min(anteil, BALKEN_MAX_PROZENT), 2) : 0;
    return {
      nutrient_name: z.nutrient_name,
      anteilProzent: anteil,
      fuellProzent: fuell,
      farbe: AMPEL_BALKENFARBE[z.status] ?? AMPEL_BALKENFARBE.referenz_fehlt,
      tooltip: `${z.nutrient_name}: ${z.intake_pro_tag} / ${z.empfohlen_tag} ${z.einheit} (${Math.round(anteil)} %)`,
    };
  });
}

export interface RingSegment {
  label: string;
  /** Anteil an der Gesamtzeit in Prozent (Summe gerundet = 100). */
  anteilProzent: number;
  /** Winkel in Grad (Summe exakt 360 bei gesamtMinuten > 0). */
  grad: number;
  farbe: string;
  /** FA-602-Tooltip, z. B. "Sport: 120 min (40 %) – 300 kcal". */
  tooltip: string;
  /** SVG-Pfad des Donut-Segments; '' bei vollem Kreis (360 Grad, als Circle gerendert). */
  pfad: string;
}

/** Geometrie des Ring-Diagramms (Viewbox 120x120). */
export const RING_GROESSE = 120;
export const RING_ZENTRUM = 60;
export const RING_RADIUS_AUSSEN = 56;
export const RING_RADIUS_INNEN = 32;

function punkt(winkelGrad: number, radius: number): string {
  const a = (winkelGrad * Math.PI) / 180;
  const x = RING_ZENTRUM + radius * Math.sin(a);
  const y = RING_ZENTRUM - radius * Math.cos(a);
  return `${x.toFixed(2)} ${y.toFixed(2)}`;
}

function segmentPfad(startGrad: number, grad: number): string {
  if (grad >= 359.5) return ''; // voller Kreis -> Screen rendert einen Circle-Stroke
  const gross = grad > 180 ? 1 : 0;
  return (
    `M ${punkt(startGrad, RING_RADIUS_AUSSEN)}` +
    ` A ${RING_RADIUS_AUSSEN} ${RING_RADIUS_AUSSEN} 0 ${gross} 1 ${punkt(startGrad + grad, RING_RADIUS_AUSSEN)}` +
    ` L ${punkt(startGrad + grad, RING_RADIUS_INNEN)}` +
    ` A ${RING_RADIUS_INNEN} ${RING_RADIUS_INNEN} 0 ${gross} 0 ${punkt(startGrad, RING_RADIUS_INNEN)}` +
    ' Z'
  );
}

export function ringSegmente(kategorien: KategorieZeile[]): { segmente: RingSegment[]; gesamtMinuten: number } {
  const gesamtMinuten = kategorien.reduce((s, k) => s + k.minuten, 0);
  if (gesamtMinuten <= 0) {
    return { segmente: [], gesamtMinuten: 0 };
  }
  // Prozent gerundet, Rest auf das letzte Segment (Summe = 100).
  const roh = kategorien.map((k) => (k.minuten / gesamtMinuten) * 100);
  const gerundet = roh.map((p) => Math.round(p));
  const differenz = 100 - gerundet.reduce((s, p) => s + p, 0);
  if (gerundet.length > 0) {
    gerundet[gerundet.length - 1] = gerundet[gerundet.length - 1]! + differenz;
  }

  const segmente = kategorien.map((k, i) => {
    const startGrad = kategorien.slice(0, i).reduce((s, v) => s + (v.minuten / gesamtMinuten) * 360, 0);
    const grad = (k.minuten / gesamtMinuten) * 360;
    return {
      label: k.name,
      anteilProzent: gerundet[i]!,
      grad,
      farbe: RING_PALETTE[i % RING_PALETTE.length]!,
      tooltip:
        `${k.name}: ${k.minuten} min (${gerundet[i]} %)` +
        (k.kcal_verbrauch > 0 ? ` \u2013 ${k.kcal_verbrauch} kcal` : ''),
      pfad: segmentPfad(startGrad, grad),
    };
  });
  return { segmente, gesamtMinuten };
}
