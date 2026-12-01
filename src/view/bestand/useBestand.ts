/**
 * useBestand (FA-402, MVVM-React-Bindung): Hook fuer den Bestand-Screen.
 * Laedt die Posten mit Naehrwerten ueber den Lader (frisch je Aufruf, FA-852);
 * FA-800: Lader-Fehler -> kenntlicher Hinweis + leere Liste statt Absturz.
 */
import { useCallback, useState } from 'react';
import type { BestandPostenDetail } from '../../core/stock/BestandNaehrwerte';

export interface BestandLadeErgebnis {
  posten: BestandPostenDetail[];
  hinweis: string | null;
}

export function useBestand(lader: (() => BestandPostenDetail[]) | undefined, i18nFehlerHinweis: string) {
  const [stand, setStand] = useState<BestandLadeErgebnis>({ posten: [], hinweis: null });
  const [ladestand, setLadestand] = useState(0);

  const laden = useCallback(() => {
    setLadestand((n) => n + 1);
  }, []);

  // Im Render berechnet (wie kategorieLader-Muster): frisch bei jedem ladestand
  const ergebnis: BestandLadeErgebnis = (() => {
    void ladestand;
    if (!lader) return { posten: [], hinweis: null };
    try {
      return { posten: lader(), hinweis: null };
    } catch {
      return { posten: [], hinweis: i18nFehlerHinweis };
    }
  })();

  return { ...ergebnis, laden };
}
