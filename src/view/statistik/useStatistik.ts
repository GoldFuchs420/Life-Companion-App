/**
 * useStatistik (FA-600..603, MVVM-React-Bindung): Hook fuer den Statistik-
 * Screen. Haelt Starttag + Range-Auswahl (7/14/28 Tage), berechnet das
 * bis-Datum lokal (T12:00-Anker gegen Zeitzonen-Verschiebung) und laedt die
 * Statistik; FA-800-Hinweise werden kenntlich gemacht (kein stiller Fallback).
 */
import { useCallback, useMemo, useState } from 'react';
import { StatistikViewModel, type StatistikLadeErgebnis } from './StatistikViewModel';
import type { Statistik } from '../../core/statistik/Statistik';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';
import { heuteIso } from '../wochenansicht/WochenansichtViewModel';
import type { I18n } from '../../core/i18n/I18n';

export const RANGEN = [7, 14, 28] as const;

/** bis = von + (tage - 1), T12:00-Anker gegen Zeitzonen-Verschiebung. */
export function bisVon(von: string, tage: number): string {
  const d = new Date(`${von}T12:00:00`);
  if (Number.isNaN(d.getTime())) return von;
  d.setDate(d.getDate() + (tage - 1));
  return d.toISOString().slice(0, 10);
}

export function useStatistik(
  statistik: Statistik,
  referenz: DgeReferenz | null,
  i18n?: I18n,
) {
  const viewModel = useMemo(() => new StatistikViewModel(statistik, i18n), [statistik, i18n]);
  const [vonText, setVonText] = useState(heuteIso());
  const [tage, setTage] = useState<number>(7);
  const [kategorieId, setKategorieId] = useState<number | null>(null);
  const [geladen, setGeladen] = useState<{ von: string; bis: string; nr: number } | null>(null);

  const laden = useCallback((): void => {
    const bis = bisVon(vonText, tage);
    setGeladen((vorher) => ({ von: vonText, bis, nr: (vorher?.nr ?? 0) + 1 }));
  }, [vonText, tage]);

  const ergebnis = useMemo((): StatistikLadeErgebnis | null => {
    if (!geladen || !referenz) return null;
    return viewModel.lade(
      geladen.von,
      geladen.bis,
      referenz,
      kategorieId != null ? { kategorie_id: kategorieId } : {},
    );
  }, [viewModel, geladen, referenz, kategorieId]);

  return {
    vonText,
    setVonText,
    tage,
    setTage,
    kategorieId,
    setKategorieId,
    ergebnis,
    laden,
    viewModel,
  };
}
