/**
 * useEinkaufsplanung (FA-406/407, MVVM-React-Bindung): Hook fuer den Einkauf-
 * Screen. Haelt Starttag + Range-Auswahl (7/14/28 Tage), berechnet das
 * bis-Datum lokal (T12:00-Anker gegen Zeitzonen-Verschiebung), laedt die
 * Fehlbestandsliste und haelt die Tap-Auswahl fuer die Einkauf-Uebernahme;
 * FA-800-Hinweise werden kenntlich gemacht.
 */
import { useCallback, useMemo, useState } from 'react';
import { EinkaufsplanungViewModel, type EinkaufsplanLadeErgebnis } from './EinkaufsplanungViewModel';
import type { Einkaufsplanung } from '../../core/einkauf/Einkaufsplanung';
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

export function useEinkaufsplanung(planung: Einkaufsplanung, i18n?: I18n) {
  const viewModel = useMemo(() => new EinkaufsplanungViewModel(planung, i18n), [planung, i18n]);
  const [vonText, setVonText] = useState(heuteIso());
  const [tage, setTage] = useState<number>(7);
  const [geladen, setGeladen] = useState<{ von: string; bis: string; nr: number } | null>(null);
  const [auswahl, setAuswahl] = useState<Set<string>>(new Set());
  const [uebernahme, setUebernahme] = useState<{ purchase_id: string | null; hinweis: string | null } | null>(null);

  const laden = useCallback((): void => {
    const bis = bisVon(vonText, tage);
    setAuswahl(new Set());
    setUebernahme(null);
    setGeladen((vorher) => ({ von: vonText, bis, nr: (vorher?.nr ?? 0) + 1 }));
  }, [vonText, tage]);

  const ergebnis = useMemo((): EinkaufsplanLadeErgebnis | null => {
    if (!geladen) return null;
    return viewModel.lade(geladen.von, geladen.bis);
  }, [viewModel, geladen]);

  const umschalten = useCallback((ingredientId: string): void => {
    setAuswahl((vorher) => {
      const neu = new Set(vorher);
      if (neu.has(ingredientId)) neu.delete(ingredientId);
      else neu.add(ingredientId);
      return neu;
    });
  }, []);

  const uebernehmen = useCallback(
    (marktName: string | null): void => {
      const plan = ergebnis?.ergebnis;
      if (!plan) return;
      const gewaehlt = plan.positionen.filter((p) => auswahl.has(p.ingredient_id));
      const res = viewModel.uebernehmen(gewaehlt, { datum: heuteIso(), marktName });
      setUebernahme(res);
      // FA-406: nach Erfolg neu laden - die uebernommenen Posten decken den
      // Bedarf, die Positionen fallen aus der Fehlbestandsliste.
      if (res.purchase_id != null) {
        setAuswahl(new Set());
        setGeladen((vorher) => (vorher ? { ...vorher, nr: vorher.nr + 1 } : vorher));
      }
    },
    [ergebnis, auswahl, viewModel],
  );

  return {
    vonText,
    setVonText,
    tage,
    setTage,
    ergebnis,
    auswahl,
    umschalten,
    uebernahme,
    laden,
    uebernehmen,
  };
}
