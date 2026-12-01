/**
 * useSuche (FA-501..507, MVVM-React-Bindung): Hook fuer den Suche-Screen.
 * Haelt Suchbegriff und gewaehlten Provider, die Einwilligungen (FA-507)
 * und die Trefferliste; Suche und Uebernehmen (FA-503) delegieren ans
 * SucheViewModel. FA-800: Hinweise als Text statt Absturz. Suchart-Toggle
 * Zutaten (E6, Commit FA-503) / Rezepte (E7, Entwurf fuer die Rezept-Maske).
 */
import { useCallback, useMemo, useState } from 'react';
import { SucheViewModel, type CommitErgebnis } from './SucheViewModel';
import type { BackendClient } from '../../backend/client/BackendClient';
import type { DbDriver } from '../../core/db/driver';
import { PROVIDER_IDS } from '../../core/suche/SucheCommit';
import type { ProviderId, SearchResult } from '../../backend/proxy/types';
import type { RezeptEntwurfAusDraft } from '../../core/suche/RezeptSuche';
import type { I18n } from '../../core/i18n/I18n';

export function useSuche(
  client: BackendClient | null,
  appDb: DbDriver,
  profilDb: () => DbDriver,
  i18n?: I18n,
) {
  const viewModel = useMemo(
    () => new SucheViewModel(client, appDb, profilDb, i18n),
    [client, appDb, profilDb, i18n],
  );
  const [begriff, setBegriff] = useState('');
  const [suchArt, setSuchArt] = useState<'zutat' | 'rezept'>('zutat');
  const [provider, setProvider] = useState<ProviderId>(PROVIDER_IDS[0] as ProviderId);
  const [treffer, setTreffer] = useState<SearchResult[]>([]);
  const [hinweis, setHinweis] = useState<string | null>(null);
  const [sucheLaeuft, setSucheLaeuft] = useState(false);
  const [commit, setCommit] = useState<CommitErgebnis | null>(null);
  // FA-410: Barcode-Feld + lokal bereits vorhandene Zutat zum selben Barcode.
  const [barcode, setBarcode] = useState('');
  const [lokalZutat, setLokalZutat] = useState<{ id: string; name: string } | null>(null);
  // Versionszaehler: nach Einwilligungs-Aenderung frisch lesen (FA-507-Toggle).
  const [consentVersion, setConsentVersion] = useState(0);

  const consentListe = useMemo(
    () => PROVIDER_IDS.map((p) => ({ id: p, granted: viewModel.einwilligung(p) })),
    [viewModel, consentVersion],
  );

  const consentAendern = useCallback(
    (p: ProviderId, granted: boolean): void => {
      viewModel.einwilligungSetzen(p, granted);
      setConsentVersion((v) => v + 1);
    },
    [viewModel],
  );

  const suchen = useCallback(async (): Promise<void> => {
    setCommit(null);
    setSucheLaeuft(true);
    const res =
      suchArt === 'rezept'
        ? await viewModel.sucheRezepte(begriff, provider)
        : await viewModel.suche(begriff, provider);
    setSucheLaeuft(false);
    setTreffer(res.treffer);
    setHinweis(res.hinweis);
  }, [viewModel, begriff, provider, suchArt]);

  /** FA-410: Barcode-Lookup (E8); Ergebnis in die Trefferliste (Commit FA-304). */
  const barcodeSuchen = useCallback(async (): Promise<void> => {
    setCommit(null);
    setSucheLaeuft(true);
    const res = await viewModel.barcodeSuchen(barcode);
    setSucheLaeuft(false);
    setLokalZutat(res.lokal);
    setTreffer(res.treffer);
    setHinweis(res.hinweis);
  }, [viewModel, barcode]);

  const uebernehmen = useCallback(
    (t: SearchResult): void => {
      setCommit(viewModel.committen(t));
    },
    [viewModel],
  );

  /** E7/FA-503: Rezept-Treffer in den Rezept-Anlegen-Entwurf ueberfuehren. */
  const rezeptUebernehmen = useCallback(
    (t: SearchResult): RezeptEntwurfAusDraft | null => {
      const res = viewModel.zuRezeptEntwurf(t);
      if (res.hinweis) setHinweis(res.hinweis);
      return res.entwurf;
    },
    [viewModel],
  );

  return {
    begriff,
    setBegriff,
    suchArt,
    setSuchArt,
    provider,
    setProvider,
    consentListe,
    consentAendern,
    treffer,
    hinweis,
    sucheLaeuft,
    commit,
    suchen,
    uebernehmen,
    rezeptUebernehmen,
    barcode,
    setBarcode,
    lokalZutat,
    barcodeSuchen,
  };
}
