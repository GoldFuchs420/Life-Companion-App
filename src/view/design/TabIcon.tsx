/**
 * TabIcon (FA-002, Issue #35): schlichte Icon-Sprache fuer die Menueeintraege
 * - eine kleine SVG-Form je App-Bereich, im Stil von "Simple Time Tracker"
 * (klare Flaechen, monochrom, FA-900). Reagiert auf den aktiven Zustand
 * (Akzentfarbe) und ist rein dekorativ (accessibilityElementsHidden), denn
 * der Tab-Text traegt die Beschriftung (FA-903).
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { FARBEN } from './Tokens';

export type TabBereich =
  | 'woche'
  | 'kochen'
  | 'mangel'
  | 'rezeptbuch'
  | 'rezepte'
  | 'suche'
  | 'statistik'
  | 'einkauf'
  | 'details'
  | 'bestand'
  | 'einstellungen'
  | 'verwaltung';

/** Eine Icon-Form als SVG-Kind (viewBox 0 0 24 24, stroke-basiert). */
function form(bereich: TabBereich, farbe: string): React.ReactNode {
  const s = { stroke: farbe, strokeWidth: 2, fill: 'none' as const };
  switch (bereich) {
    case 'woche':
      return (
        <>
          <Rect x={3} y={5} width={18} height={16} rx={2} {...s} />
          <Path d="M3 9h18M8 3v4M16 3v4" {...s} />
        </>
      );
    case 'kochen':
      return (
        <>
          <Path d="M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-6z" {...s} />
          <Path d="M2 10h20M9 6c0-1.5 1.5-1.5 1.5-3M14 6c0-1.5 1.5-1.5 1.5-3" {...s} />
        </>
      );
    case 'mangel':
      return (
        <>
          <Path d="M12 4 21 19H3L12 4z" {...s} />
          <Path d="M12 10v4" {...s} />
          <Circle cx={12} cy={16.5} r={0.5} fill={farbe} />
        </>
      );
    case 'rezeptbuch':
      return (
        <>
          <Path d="M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V4z" {...s} />
          <Path d="M5 17a2 2 0 0 1 2-2h11M9 8h5" {...s} />
        </>
      );
    case 'rezepte':
      return (
        <>
          <Path d="M8 6h12M8 12h12M8 18h12" {...s} />
          <Circle cx={4.5} cy={6} r={1} fill={farbe} />
          <Circle cx={4.5} cy={12} r={1} fill={farbe} />
          <Circle cx={4.5} cy={18} r={1} fill={farbe} />
        </>
      );
    case 'suche':
      return (
        <>
          <Circle cx={10.5} cy={10.5} r={6} {...s} />
          <Path d="M15 15l5 5" {...s} />
        </>
      );
    case 'statistik':
      return <Path d="M4 20V10M10 20V4M16 20v-8M4 20h17" {...s} />;
    case 'einkauf':
      return (
        <>
          <Path d="M3 4h3l2.5 11h10L21 8H7" {...s} />
          <Circle cx={10} cy={19.5} r={1.4} fill={farbe} />
          <Circle cx={17} cy={19.5} r={1.4} fill={farbe} />
        </>
      );
    case 'details':
      return (
        <>
          <Path d="M6 3h9l4 4v14H6V3z" {...s} />
          <Path d="M9 11h6M9 15h6" {...s} />
        </>
      );
    case 'bestand':
      return (
        <>
          <Path d="M4 8l8-4 8 4v9l-8 4-8-4V8z" {...s} />
          <Path d="M4 8l8 4 8-4M12 12v8" {...s} />
        </>
      );
    case 'verwaltung':
      return (
        <>
          <Path d="M4 7h16M4 12h16M4 17h16" {...s} />
          <Circle cx={9} cy={7} r={2} fill={farbe} />
          <Circle cx={15} cy={12} r={2} fill={farbe} />
          <Circle cx={7} cy={17} r={2} fill={farbe} />
        </>
      );
    case 'einstellungen':
      return (
        <>
          <Circle cx={12} cy={12} r={3.2} {...s} />
          <Path
            d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3 5.5 5.5"
            {...s}
          />
        </>
      );
  }
}

export function TabIcon({
  bereich,
  aktiv,
  groesse = 22,
}: {
  bereich: TabBereich;
  aktiv: boolean;
  groesse?: number;
}) {
  const farbe = aktiv ? FARBEN.akzent : FARBEN.textSekundaer;
  return (
    <Svg
      width={groesse}
      height={groesse}
      viewBox="0 0 24 24"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {form(bereich, farbe)}
    </Svg>
  );
}
