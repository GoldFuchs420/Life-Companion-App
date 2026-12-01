/**
 * useRezeptAnlegen (FA-301/302/305, MVVM-React-Bindung): Hook fuer den
 * Rezept-Anlegen-Screen. Haelt den Entwurf (Zwischenstand FA-305: Pausieren/
 * Abbrechen verlieren nichts), laedt die Zutaten-Auswahl und fuehrt
 * Pruefung/Speichern ueber das ViewModel aus.
 */
import { useMemo, useState } from 'react';
import { RezeptAnlegenViewModel, REZEPT_TYPEN } from './RezeptAnlegenViewModel';
import type { RecipeTyp } from '../../core/dao/RecipeDao';
import type { ZeilenEingabe, ZeilenPruefung, PruefErgebnis } from '../../core/rezept/RezeptAnlegen';
import type { DbDriver } from '../../core/db/driver';
import type { I18n } from '../../core/i18n/I18n';

export interface SchrittEntwurf {
  titel: string;
  dauerText: string;
}

export interface ZeilenEntwurf {
  ingredient_id: string;
  name: string;
  mengeText: string;
  einheit: ZeilenEingabe['einheit'];
}

/** '100,5' -> 100.5; unparsebar -> null (FA-800). */
export function parseZahl(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function useRezeptAnlegen(db: DbDriver, i18n?: I18n) {
  const viewModel = useMemo(() => new RezeptAnlegenViewModel(db, i18n), [db, i18n]);
  const [titel, setTitel] = useState('');
  const [typ, setTyp] = useState<RecipeTyp>('hauptgericht');
  const [schritte, setSchritte] = useState<SchrittEntwurf[]>([]);
  const [zeilen, setZeilen] = useState<ZeilenEntwurf[]>([]);
  const [pruefung, setPruefung] = useState<PruefErgebnis | null>(null);
  const [luecken, setLuecken] = useState<ZeilenPruefung[]>([]);
  const [hinweis, setHinweis] = useState<string | null>(null);
  const [gespeichertId, setGespeichertId] = useState<string | null>(null);

  const zutaten = useMemo(
    () => db.all<{ id: string; name: string; basis_einheit: string }>('SELECT id, name, basis_einheit FROM ingredient ORDER BY name'),
    [db],
  );

  function fuegeSchrittHinzu(titel: string, dauerText: string): void {
    setSchritte([...schritte, { titel, dauerText }]);
  }

  function fuegeZeileHinzu(z: ZeilenEntwurf): void {
    setZeilen([...zeilen, z]);
  }

  function entferneZeile(index: number): void {
    setZeilen(zeilen.filter((_, i) => i !== index));
  }

  /** FA-305: Loop-Pruefung starten (Pausieren = Zustand bleibt, nichts geht verloren). */
  function pruefen(): void {
    const eingaben: ZeilenEingabe[] = [];
    for (const z of zeilen) {
      const menge = parseZahl(z.mengeText);
      if (menge == null || menge <= 0) {
        setHinweis(i18n ? i18n.t('fehler_rezept_menge') : null);
        return;
      }
      eingaben.push({ ingredient_id: z.ingredient_id, menge, einheit: z.einheit });
    }
    const res = viewModel.pruefe(eingaben);
    setHinweis(res.hinweis);
    setPruefung(res.ergebnis);
  }

  /** FA-305/340: Speichern (auch mit Luecken); Entwurfs-Zustand bleibt erhalten. */
  function speichernEntwurf(): void {
    const eingaben: ZeilenEingabe[] = [];
    for (const z of zeilen) {
      const menge = parseZahl(z.mengeText);
      if (menge == null || menge <= 0) {
        setHinweis(i18n ? i18n.t('fehler_rezept_menge') : null);
        return;
      }
      eingaben.push({ ingredient_id: z.ingredient_id, menge, einheit: z.einheit });
    }
    const res = viewModel.speichern({
      titel,
      typ,
      schritte: schritte.map((s) => ({ titel: s.titel, dauer_min: parseZahl(s.dauerText) ?? 0 })),
      zeilen: eingaben,
    });
    setHinweis(res.hinweis);
    setLuecken(res.luecken);
    setGespeichertId(res.rezept_id);
  }

  return {
    typen: REZEPT_TYPEN,
    titel,
    setTitel,
    typ,
    setTyp,
    schritte,
    fuegeSchrittHinzu,
    zeilen,
    fuegeZeileHinzu,
    entferneZeile,
    zutaten,
    pruefung,
    luecken,
    hinweis,
    gespeichertId,
    pruefen,
    speichern: speichernEntwurf,
  };
}
