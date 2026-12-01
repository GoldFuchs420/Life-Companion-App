/**
 * useWochenansicht - duenner React-Hook ueber dem WochenansichtViewModel
 * (MVVM, FA-202/204). Enthaelt KEINE Anzeige-Logik: Zustand (Fokus, Filter)
 * plus Aufruf des ViewModels; FA-800: Lader-Fehler werden abgefangen und als
 * Hinweis-Text zurueckgegeben statt die App abstuerzen zu lassen.
 */
import { useCallback, useMemo, useState } from 'react';
import type { WochenansichtFilter } from '../../core/activity/ActivityRepository';
import { I18n } from '../../core/i18n/I18n';
import {
  heuteIso,
  WochenansichtViewModel,
  type WochenansichtLader,
  type WochenansichtModell,
} from './WochenansichtViewModel';

export function useWochenansicht(
  lader: WochenansichtLader,
  startFokus: string = heuteIso(),
  i18n: I18n = new I18n(),
): {
  modell: WochenansichtModell | null;
  hinweis: string | null;
  fokus: string;
  vorherigeWoche: () => void;
  naechsteWoche: () => void;
  setzeKategorieFilter: (kategorieId?: number) => void;
  /** FA-214: aktuell ausgewaehlte Filter-Kategorie (undefined = 'Alle'). */
  aktiveKategorieId?: number;
} {
  const viewModel = useMemo(() => new WochenansichtViewModel(lader, i18n), [lader, i18n]);
  const [fokus, setFokus] = useState(startFokus);
  const [filter, setFilter] = useState<WochenansichtFilter>({});

  // FA-800: Fehler des Laders (z. B. DB-Problem) -> Hinweis statt Absturz.
  const ergebnis = useMemo<{ modell: WochenansichtModell | null; hinweis: string | null }>(() => {
    try {
      return { modell: viewModel.lade(fokus, filter), hinweis: null };
    } catch {
      return { modell: null, hinweis: i18n.t('hinweis_wochenansicht_laden') };
    }
  }, [viewModel, fokus, filter, i18n]);

  const vorherigeWoche = useCallback(() => setFokus((f) => viewModel.vorherigeWoche(f)), [viewModel]);
  const naechsteWoche = useCallback(() => setFokus((f) => viewModel.naechsteWoche(f)), [viewModel]);
  const setzeKategorieFilter = useCallback(
    (kategorieId?: number) => setFilter(kategorieId == null ? {} : { kategorie_id: kategorieId }),
    [],
  );

  return {
    modell: ergebnis.modell,
    hinweis: ergebnis.hinweis,
    fokus,
    vorherigeWoche,
    naechsteWoche,
    setzeKategorieFilter,
    aktiveKategorieId: filter.kategorie_id,
  };
}
