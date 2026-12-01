/**
 * useKochen - duenner React-Hook ueber dem KochenViewModel (MVVM, FA-300/303):
 * Zustand (Rezept-Auswahl, Portionszahl, Start) + Plan-Vorschau. FA-800:
 * Planungs-/Uebernahme-Fehler liegen als Hinweistext vor, die App stuerzt
 * nicht ab; ungültige Eingaben erzeugen den Hinweis, der Plan bleibt null.
 */
import { useCallback, useMemo, useState } from 'react';
import type { KochenPlanung, KochenPlan } from '../../core/kochen/KochenPlanung';
import { I18n } from '../../core/i18n/I18n';
import { KochenViewModel, type UebernahmeErgebnis } from './KochenViewModel';
import { heuteIso } from '../wochenansicht/WochenansichtViewModel';

export interface KochenUebernahme extends UebernahmeErgebnis {
  /** FA-300: bei Erfolg wird der Kochen-Eintrag angelegt; App schliesst den Flow. */
}

export function useKochen(
  planung: KochenPlanung,
  kategorieId: number | null,
  i18n: I18n = new I18n(),
) {
  const viewModel = useMemo(() => new KochenViewModel(planung, i18n), [planung, i18n]);
  const [ausgewaehlt, setAusgewaehlt] = useState<string | null>(null);
  const [portionenText, setPortionenText] = useState('1');
  const [startText, setStartText] = useState(`${heuteIso()}T12:00`);
  const [uebernahme, setUebernahme] = useState<KochenUebernahme | null>(null);

  const portionen = Number(portionenText.replace(',', '.'));
  const start = startText.trim();

  // FA-800: Planungsfehler -> Hinweis statt Absturz; Plan bleibt null.
  const { plan, hinweis } = useMemo<{ plan: KochenPlan | null; hinweis: string | null }>(() => {
    if (!ausgewaehlt) return { plan: null, hinweis: null };
    const ergebnis = viewModel.plane(ausgewaehlt, portionen, start);
    return { plan: ergebnis.plan, hinweis: ergebnis.hinweis };
  }, [viewModel, ausgewaehlt, portionen, start]);

  const waehleRezept = useCallback((rezeptId: string) => {
    setAusgewaehlt(rezeptId);
    setUebernahme(null);
  }, []);

  const uebernehmen = useCallback((): void => {
    if (!plan || kategorieId == null) return;
    const ergebnis = viewModel.uebernehmen(plan, kategorieId);
    setUebernahme(ergebnis.aktivitaet_id ? { ...ergebnis, aktivitaet_id: ergebnis.aktivitaet_id } : ergebnis);
  }, [viewModel, plan, kategorieId]);

  return {
    viewModel,
    vorschlaege: useMemo(() => viewModel.vorschlaege(), [viewModel]),
    ausgewaehlt,
    waehleRezept,
    portionenText,
    setzePortionen: setPortionenText,
    startText,
    setzeStart: setStartText,
    plan,
    hinweis,
    uebernahme,
    uebernehmen,
  };
}
