/**
 * useMangel (FA-613/614, TC-FEH-05, MVVM-React-Bindung): Hook fuer den
 * Mangel-Prognose-Screen. Haelt Fenster-/Mengen-Eingaben (FA-800-sicher
 * geparsed), laedt Prognose + Schliessungs-Vorschlaege und delegiert die
 * Tap-Uebernahme an das MangelViewModel. Nach erfolgreicher Uebernahme wird
 * die Prognose neu geladen (neue Identitaet -> frische Anzeige).
 */
import { useMemo, useState } from 'react';
import { MangelViewModel, type MangelUebernahmeErgebnis } from './MangelViewModel';
import type { MangelPrognose } from '../../core/nutrition/MangelPrognose';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';
import { heuteIso } from '../wochenansicht/WochenansichtViewModel';
import type { I18n } from '../../core/i18n/I18n';

/** '100,5' -> 100.5; unparsebar -> null (FA-800: Hinweis statt stiller 0). */
export function parseMenge(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** '14' -> 14; unparsebar -> null. */
export function parseTage(text: string): number | null {
  const n = Number(text.trim());
  return Number.isInteger(n) ? n : null;
}

export function useMangel(prognose: MangelPrognose, referenz: DgeReferenz, i18n?: I18n) {
  const viewModel = useMemo(() => new MangelViewModel(prognose, i18n), [prognose, i18n]);
  const [vonText, setVonText] = useState(`${heuteIso()}`);
  const [tageText, setTageText] = useState('14');
  const [mengeText, setMengeText] = useState('100');
  // null = noch nicht geladen (Lade-Knopf); nach Uebernahme wird neu geladen.
  const [geladen, setGeladen] = useState<{ von: string; tage: number } | null>(null);
  const [hinweis, setHinweis] = useState<string | null>(null);
  const [uebernahme, setUebernahme] = useState<MangelUebernahmeErgebnis | null>(null);

  const menge = parseMenge(mengeText);
  const tage = parseTage(tageText);

  const laden = (): void => {
    setUebernahme(null);
    if (tage == null || menge == null) {
      setHinweis(i18n ? i18n.t('fehler_mangel_menge') : null);
      return;
    }
    setGeladen({ von: vonText, tage });
    setHinweis(null);
  };

  const ergebnis = useMemo(() => {
    if (!geladen) return null;
    const res = viewModel.lade(geladen.von, referenz, geladen.tage);
    return res.hinweis ? { ergebnis: null, hinweis: res.hinweis } : { ergebnis: res.ergebnis, hinweis: null };
  }, [viewModel, geladen, referenz]);

  const vorschlaege = useMemo(() => {
    if (!ergebnis?.ergebnis) return [];
    return viewModel.vorschlaege(ergebnis.ergebnis);
  }, [viewModel, ergebnis]);

  function uebernehmen(kandidat: Parameters<MangelViewModel['uebernehmen']>[0], kategorieId: number | null): void {
    if (!geladen || kategorieId == null) {
      setHinweis(i18n ? i18n.t('fehler_mangel_allgemein') : null);
      return;
    }
    if (menge == null || menge <= 0) {
      setHinweis(i18n ? i18n.t('fehler_mangel_menge') : null);
      return;
    }
    const start = `${geladen.von}T12:00`;
    const res = viewModel.uebernehmen(kandidat, kategorieId, start, menge);
    setUebernahme(res);
    // Nach Erfolg Prognose frisch laden (Eintrag fliesst sofort ein, FA-362).
    setGeladen(res.aktivitaet_id != null ? { ...geladen } : geladen);
  }

  return {
    vonText,
    setVonText,
    tageText,
    setTageText,
    mengeText,
    setMengeText,
    ergebnis,
    vorschlaege,
    hinweis,
    uebernahme,
    laden,
    uebernehmen,
  };
}
