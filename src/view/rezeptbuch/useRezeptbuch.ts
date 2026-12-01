/**
 * useRezeptbuch (FA-360..363, FA-362, MVVM-React-Bindung): Hook fuer den
 * Rezeptbuch-Screen. Haelt Starttag + Range-Auswahl (FA-360-Voreinstellungen
 * 1/2/4 Wochen plus 1 Jahr), laedt die Tagesliste und zeigt FA-800-Hinweise.
 * FA-362: mit MangelPrognose werden die Schliessungs-Vorschlaege zum
 * geladenen Zeitraum berechnet und je Tag zum Tap angeboten; nach erfolgreicher
 * Uebernahme wird die Tagesliste neu geladen (Eintrag erscheint sofort).
 * Virtualisierung: die Screen-Liste rendert die geladenen Tage direkt; bei
 * langen Ranges (365) bleibt die Kernlogik kompakt (eine Zeilenliste je Tag).
 */
import { useCallback, useMemo, useState } from 'react';
import { RezeptbuchViewModel, type RezeptbuchUebernahmeErgebnis } from './RezeptbuchViewModel';
import type { Rezeptbuch } from '../../core/rezeptbuch/Rezeptbuch';
import type { MangelPrognose, VorschagsKandidat } from '../../core/nutrition/MangelPrognose';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';
import { heuteIso } from '../wochenansicht/WochenansichtViewModel';
import type { I18n } from '../../core/i18n/I18n';

export const RANGEN = [7, 14, 28, 365] as const;

export function useRezeptbuch(
  rezeptbuch: Rezeptbuch,
  referenz: DgeReferenz | null,
  i18n?: I18n,
  mangel?: MangelPrognose,
) {
  const viewModel = useMemo(() => new RezeptbuchViewModel(rezeptbuch, i18n, mangel), [rezeptbuch, i18n, mangel]);
  const [vonText, setVonText] = useState(`${heuteIso()}`);
  const [tage, setTage] = useState<number>(7);
  const [geladen, setGeladen] = useState<{ von: string; tage: number; nr: number } | null>(null);
  const [uebernahme, setUebernahme] = useState<RezeptbuchUebernahmeErgebnis | null>(null);

  const laden = useCallback((): void => {
    setGeladen((vorher) => ({ von: vonText, tage, nr: (vorher?.nr ?? 0) + 1 }));
  }, [vonText, tage]);

  const ergebnis = useMemo(() => {
    if (!geladen) return null;
    return viewModel.lade(geladen.von, geladen.tage, referenz ?? undefined);
  }, [viewModel, geladen, referenz]);

  // FA-362: Vorschlaege zum selben Zeitraum (einmal berechnet, je Tag angezeigt).
  const vorschlaege = useMemo(() => {
    if (!geladen || !referenz) return [];
    return viewModel.vorschlaege(geladen.von, geladen.tage, referenz).vorschlaege;
  }, [viewModel, geladen, referenz]);

  const uebernehmen = useCallback(
    (kandidat: VorschagsKandidat, kategorieId: number | null, tag: string): void => {
      if (kategorieId == null) {
        setUebernahme({ aktivitaet_id: null, hinweis: i18n ? i18n.t('fehler_mangel_allgemein') : null });
        return;
      }
      const res = viewModel.uebernehmen(kandidat, kategorieId, tag);
      setUebernahme(res);
      // FA-362: nach Erfolg Tagesliste neu laden (Eintrag erscheint sofort).
      if (res.aktivitaet_id != null) {
        setGeladen((vorher) => (vorher ? { ...vorher, nr: vorher.nr + 1 } : vorher));
      }
    },
    [viewModel, i18n],
  );

  return {
    vonText,
    setVonText,
    tage,
    setTage,
    ergebnis,
    vorschlaege,
    uebernahme,
    laden,
    uebernehmen,
  };
}
