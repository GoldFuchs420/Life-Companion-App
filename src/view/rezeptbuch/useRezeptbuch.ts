/**
 * useRezeptbuch (FA-360..363, MVVM-React-Bindung): Hook fuer den
 * Rezeptbuch-Screen. Haelt Starttag + Range-Auswahl (FA-360-Voreinstellungen
 * 1/2/4 Wochen plus 1 Jahr), laedt die Tagesliste und zeigt FA-800-Hinweise.
 * Virtualisierung: die Screen-Liste rendert die geladenen Tage direkt; bei
 * langen Ranges (365) bleibt die Kernlogik kompakt (eine Zeilenliste je Tag).
 */
import { useMemo, useState } from 'react';
import { RezeptbuchViewModel } from './RezeptbuchViewModel';
import type { Rezeptbuch } from '../../core/rezeptbuch/Rezeptbuch';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';
import { heuteIso } from '../wochenansicht/WochenansichtViewModel';
import type { I18n } from '../../core/i18n/I18n';

export const RANGEN = [7, 14, 28, 365] as const;

export function useRezeptbuch(rezeptbuch: Rezeptbuch, referenz: DgeReferenz | null, i18n?: I18n) {
  const viewModel = useMemo(() => new RezeptbuchViewModel(rezeptbuch, i18n), [rezeptbuch, i18n]);
  const [vonText, setVonText] = useState(`${heuteIso()}`);
  const [tage, setTage] = useState<number>(7);
  const [geladen, setGeladen] = useState<{ von: string; tage: number; nr: number } | null>(null);

  const laden = (): void => {
    setGeladen({ von: vonText, tage, nr: (geladen?.nr ?? 0) + 1 });
  };

  const ergebnis = useMemo(() => {
    if (!geladen) return null;
    return viewModel.lade(geladen.von, geladen.tage, referenz ?? undefined);
  }, [viewModel, geladen, referenz]);

  return {
    vonText,
    setVonText,
    tage,
    setTage,
    ergebnis,
    laden,
  };
}
