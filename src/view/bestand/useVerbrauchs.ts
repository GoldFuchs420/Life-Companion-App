/**
 * useVerbrauchs (FA-405, MVVM-React-Bindung): Hook fuer den Modus
 * "Verwende was da ist" im Bestand-Screen. Laedt die Vorschlaege ueber den
 * Lader (frisch je Aufruf, FA-852); FA-800: Lader-Fehler -> kenntlicher
 * Hinweis + leere Liste statt Absturz.
 */
import { useCallback, useState } from 'react';
import type { VerbrauchsVorschlag } from '../../core/stock/VerbrauchsVorschlaege';

export interface VerbrauchsLadeErgebnis {
  vorschlaege: VerbrauchsVorschlag[];
  hinweis: string | null;
}

export function useVerbrauchs(lader: (() => VerbrauchsVorschlag[]) | undefined, i18nFehlerHinweis: string) {
  const [stand, setStand] = useState<VerbrauchsLadeErgebnis>({ vorschlaege: [], hinweis: null });
  const [ladestand, setLadestand] = useState(0);

  const laden = useCallback(() => {
    setLadestand((n) => n + 1);
  }, []);

  // Im Render berechnet (wie useBestand-Muster): frisch bei jedem ladestand
  const ergebnis: VerbrauchsLadeErgebnis = (() => {
    void ladestand;
    void stand;
    if (!lader) return { vorschlaege: [], hinweis: null };
    try {
      return { vorschlaege: lader(), hinweis: null };
    } catch {
      return { vorschlaege: [], hinweis: i18nFehlerHinweis };
    }
  })();

  return { ...ergebnis, laden };
}
