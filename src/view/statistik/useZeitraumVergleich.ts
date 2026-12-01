/**
 * useZeitraumVergleich (FA-604, MVVM-React-Bindung): Hook fuer den Vergleichs-
 * bereich des Statistik-Screens. Zeitraum A ist die im Screen gewaehlte
 * Auswahl (vonText/tage), Zeitraum B hat eigene Eingaben (Von + Range-Chips);
 * laedt beide Perioden ueber das StatistikViewModel; FA-800-Hinweise kenntlich.
 */
import { useCallback, useMemo, useState } from 'react';
import type { StatistikViewModel } from './StatistikViewModel';
import type { VergleichErgebnis } from '../../core/statistik/ZeitraumVergleich';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';
import { heuteIso } from '../wochenansicht/WochenansichtViewModel';
import { bisVon, RANGEN } from './useStatistik';
import { I18n } from '../../core/i18n/I18n';

export interface VergleichLadeErgebnis {
  vergleich: VergleichErgebnis | null;
  hinweis: string | null;
}

export function useZeitraumVergleich(
  viewModel: StatistikViewModel,
  vonAText: string,
  tageA: number,
  referenz: DgeReferenz | null,
  i18n?: I18n,
) {
  const i18nSicher = useMemo(() => i18n ?? new I18n(), [i18n]);
  const [vonBText, setVonBText] = useState(heuteIso());
  const [tageB, setTageB] = useState<number>(7);
  const [geladen, setGeladen] = useState<{
    vonA: string;
    bisA: string;
    vonB: string;
    bisB: string;
    nr: number;
  } | null>(null);

  const laden = useCallback((): void => {
    const bisA = bisVon(vonAText, tageA);
    const bisB = bisVon(vonBText, tageB);
    setGeladen((vorher) => ({
      vonA: vonAText,
      bisA,
      vonB: vonBText,
      bisB,
      nr: (vorher?.nr ?? 0) + 1,
    }));
  }, [vonAText, tageA, vonBText, tageB]);

  const ergebnis = useMemo((): VergleichLadeErgebnis | null => {
    if (!geladen || !referenz) return null;
    return viewModel.vergleiche(geladen.vonA, geladen.bisA, geladen.vonB, geladen.bisB, referenz);
  }, [viewModel, geladen, referenz, i18nSicher]);

  return {
    vonBText,
    setVonBText,
    tageB,
    setTageB,
    ergebnis,
    laden,
    RANGEN,
  };
}
