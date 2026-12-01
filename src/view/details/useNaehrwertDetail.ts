/**
 * useNaehrwertDetail (FA-325, MVVM-React-Bindung): Hook fuer die Detailansicht.
 * Haelt Suchart (Zutat/Rezept), Suchbegriff, Auswahl und das geladene Detail;
 * FA-800: Lader-/Ladefehler werden kenntlich gemacht (kein Absturz).
 */
import { useCallback, useMemo, useState } from 'react';
import type { NaehrwertDetail, NaehrwertDetailErgebnis } from '../../core/nutrition/NaehrwertDetail';

export function useNaehrwertDetail(detail: NaehrwertDetail) {
  const [art, setArt] = useState<'zutat' | 'rezept'>('zutat');
  const [begriff, setBegriff] = useState('');
  const [auswahlId, setAuswahlId] = useState<string | null>(null);
  const [ladestand, setLadestand] = useState<number>(0);

  const liste = useMemo(() => {
    try {
      if (art === 'zutat') {
        const b = begriff.toLowerCase();
        return detail
          .zutatListe()
          .filter((z) => z.name.toLowerCase().includes(b))
          .map((z) => ({ id: z.id, name: z.name }));
      }
      return detail
        .rezeptListe()
        .filter((r) => r.titel.toLowerCase().includes(begriff.toLowerCase()))
        .map((r) => ({ id: r.id, name: r.titel }));
    } catch {
      return [];
    }
  }, [detail, art, begriff, ladestand]);

  const ergebnis = useMemo((): NaehrwertDetailErgebnis | null | 'fehler' => {
    if (auswahlId == null) return null;
    try {
      return art === 'zutat' ? detail.zutat(auswahlId) : detail.rezept(auswahlId);
    } catch {
      return 'fehler';
    }
  }, [detail, art, auswahlId, ladestand]);

  const waehlen = useCallback((id: string | null) => {
    setAuswahlId(id);
    setLadestand((n) => n + 1);
  }, []);

  const wechseln = useCallback((neu: 'zutat' | 'rezept') => {
    setArt(neu);
    setAuswahlId(null);
  }, []);

  return { art, wechseln, begriff, setBegriff, liste, auswahlId, waehlen, ergebnis, nachladen: () => setLadestand((n) => n + 1) };
}
