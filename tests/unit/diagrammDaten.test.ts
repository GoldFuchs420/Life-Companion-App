/**
 * FA-602 (TC-DIA): Diagramm-Daten - Balken fuer die DGE-Ampel (inkl. Zahlen-
 * Tooltip, 150-%-Kappung, kenntliche Leerzeile ohne Referenz) und Ring-
 * Segmente fuer die Kategorie-Zeitverteilung (Summe 100 %/360 Grad,
 * Palette-Rotation, Tooltip mit min/kcal).
 */
import { describe, expect, it } from 'vitest';
import type { DgeZeile } from '../../src/core/nutrition/DgeComparator';
import type { KategorieZeile } from '../../src/core/stats/ActivityStatistics';
import {
  AMPEL_BALKENFARBE,
  BALKEN_MAX_PROZENT,
  RING_PALETTE,
  balkenZeilen,
  ringSegmente,
} from '../../src/core/statistik/DiagrammDaten';

function dgeZeile(teil: Partial<DgeZeile>): DgeZeile {
  return {
    nutrient_name: 'Test',
    stufe: 'pflicht',
    einheit: 'mg',
    intake_pro_tag: 50,
    empfohlen_tag: 100,
    ist_anteil: 0.5,
    status: 'unterhalb',
    ...teil,
  };
}

describe('balkenZeilen (FA-602)', () => {
  it('Ampellogik faerbt den Balken; Tooltip enthaelt die Zahlenwerte', () => {
    const zeilen = balkenZeilen([
      dgeZeile({ nutrient_name: 'Eiweiss', intake_pro_tag: 62, empfohlen_tag: 56, ist_anteil: 1.107, status: 'innerhalb' }),
      dgeZeile({ nutrient_name: 'Eisen', intake_pro_tag: 4, empfohlen_tag: 10, ist_anteil: 0.4, status: 'unterhalb' }),
      dgeZeile({ nutrient_name: 'Natrium', intake_pro_tag: 2000, empfohlen_tag: 1500, ist_anteil: 1.333, status: 'oberhalb' }),
    ]);
    expect(zeilen[0]!.farbe).toBe(AMPEL_BALKENFARBE.innerhalb);
    expect(zeilen[1]!.farbe).toBe(AMPEL_BALKENFARBE.unterhalb);
    expect(zeilen[2]!.farbe).toBe(AMPEL_BALKENFARBE.oberhalb);
    expect(zeilen[0]!.tooltip).toBe('Eiweiss: 62 / 56 mg (111 %)');
    expect(zeilen[0]!.anteilProzent).toBeCloseTo((62 / 56) * 100, 9);
    expect(zeilen[1]!.fuellProzent).toBe(40);
  });

  it('Balkenbreite wird bei 150 % gekappt (Anzeige), der Tooltip nennt den echten Anteil', () => {
    const [z] = balkenZeilen([dgeZeile({ intake_pro_tag: 300, empfohlen_tag: 100, ist_anteil: 3, status: 'oberhalb' })]);
    expect(z!.anteilProzent).toBe(300); // echter Anteil im Tooltip
    expect(z!.fuellProzent).toBe(150); // Anzeige gekappt
    expect(z!.tooltip).toBe('Test: 300 / 100 mg (300 %)');
  });

  it('FA-800: fehlende Referenz (empfohlen 0) -> kenntliche Leerzeile ohne Fuellung', () => {
    const [z] = balkenZeilen([dgeZeile({ intake_pro_tag: 20, empfohlen_tag: 0, ist_anteil: 0, status: 'unterhalb' })]);
    expect(z!.fuellProzent).toBe(0);
    expect(z!.farbe).toBe(AMPEL_BALKENFARBE.referenz_fehlt);
    expect(z!.tooltip).toContain('(keine Referenz)');
  });

  it('Zufuhr 0 -> kein Balken (fuell 0), Zufuhr minimal -> sichtbarer 2-%-Strich', () => {
    const zeilen = balkenZeilen([
      dgeZeile({ nutrient_name: 'A', intake_pro_tag: 0, empfohlen_tag: 100, ist_anteil: 0, status: 'unterhalb' }),
      dgeZeile({ nutrient_name: 'B', intake_pro_tag: 0.5, empfohlen_tag: 100, ist_anteil: 0.005, status: 'unterhalb' }),
    ]);
    expect(zeilen[0]!.fuellProzent).toBe(0);
    expect(zeilen[1]!.fuellProzent).toBe(2);
  });
});

describe('ringSegmente (FA-602)', () => {
  const kategorien: KategorieZeile[] = [
    { kategorie_id: 1, name: 'Sport', minuten: 120, kcal_verbrauch: 300 },
    { kategorie_id: 2, name: 'Arbeit', minuten: 180, kcal_verbrauch: 0 },
  ];

  it('Winkelsumme exakt 360, Prozent-Summe exakt 100', () => {
    const { segmente, gesamtMinuten } = ringSegmente(kategorien);
    expect(gesamtMinuten).toBe(300);
    expect(segmente.map((s) => s.grad).reduce((a, b) => a + b, 0)).toBeCloseTo(360, 9);
    expect(segmente.map((s) => s.anteilProzent).reduce((a, b) => a + b, 0)).toBe(100);
    expect(segmente[0]!.grad).toBeCloseTo(144, 9);
    expect(segmente[0]!.anteilProzent).toBe(40);
  });

  it('Tooltip mit min/kcal (FA-602)', () => {
    const { segmente } = ringSegmente(kategorien);
    expect(segmente[0]!.tooltip).toBe('Sport: 120 min (40 %) \u2013 300 kcal');
    expect(segmente[1]!.tooltip).toBe('Arbeit: 180 min (60 %)');
  });

  it('Leere Kategorie-Liste -> keine Segmente (FA-800-sicher)', () => {
    const { segmente, gesamtMinuten } = ringSegmente([]);
    expect(segmente).toHaveLength(0);
    expect(gesamtMinuten).toBe(0);
  });

  it('Palette rotiert bei mehr als 7 Kategorien', () => {
    const viele: KategorieZeile[] = Array.from({ length: 9 }, (_, i) => ({
      kategorie_id: i + 1,
      name: `K${i + 1}`,
      minuten: 10,
      kcal_verbrauch: 0,
    }));
    const { segmente } = ringSegmente(viele);
    expect(segmente[7]!.farbe).toBe(RING_PALETTE[0]); // 8. Kategorie = erste Palette-Farbe
    expect(segmente[8]!.farbe).toBe(RING_PALETTE[1]);
  });

  it('SVG-Pfade: Donut-Segmente mit Bogen-Befehlen, Startwinkel kumulativ; 100 % = voller Kreis', () => {
    const { segmente } = ringSegmente(kategorien);
    // Segment 1 startet am 12-Uhr-Punkt (60, 4) = Zentrum minus Aussenradius
    expect(segmente[0]!.pfad.startsWith(`M 60.00 4.00 A 56 56 0 0 1`)).toBe(true);
    expect(segmente[0]!.pfad).toContain(`L`);
    expect(segmente[0]!.pfad.endsWith('Z')).toBe(true);
    // Segment 2 (216 Grad > 180) erhaelt das gross-arc-Flag 1
    expect(segmente[1]!.pfad).toContain(`M`);
    expect(segmente[1]!.pfad).toContain(`A 56 56 0 1 1`);

    const einzeln = ringSegmente([{ kategorie_id: 1, name: 'Nur', minuten: 60, kcal_verbrauch: 0 }]);
    expect(einzeln.segmente[0]!.pfad).toBe(''); // voller Kreis als Circle
  });
});
