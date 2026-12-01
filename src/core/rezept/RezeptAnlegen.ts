/**
 * RezeptAnlegen-Kern (FA-301/302/305, FA-340): Grunddaten + Schritte +
 * Zutatenliste erfassen, jede Zeile auf vollstaendiges Pflichtkern-Profil
 * pruefen (abbrechbarer Loop FA-305) und speichern.
 *
 * Grundsaezte:
 * - FA-302: Rezept gilt fuer EINE Portion; 400-600 kcal ist nur Anzeige/
 *   Referenzwert (kalorien_soll_pro_portion optional), kein Muss, keine Sperre.
 * - FA-305: der Loop prueft Zeile fuer Zeile, ob die Zutat den PFLICHTKERN
 *   vollstaendig erfasst hat (Eiwei\u00df, Fett, Kohlenhydrate, Zucker,
 *   Ballaststoffe, Wasser - FA-340); offene Zeilen werden Schritt fuer Schritt
 *   durchlaufen. Pausieren/Abbrechen bleibt jederzeit moeglich - der
 *   Zwischenstand (Entwurf) bleibt erhalten; Speichern ist trotzdem moeglich,
 *   die Luecken bleiben kenntlich (FA-341/FA-800, kein stiller Fallback).
 * - FA-800: ungueltige Eingaben (leerer Titel, Menge <= 0, unbekannte Zutat)
 *   werfen RezeptAnlegenFehler mit Code -> ViewModel uebersetzt in Hinweise.
 */
import type { DbDriver } from '../db/driver';
import { RecipeDao, type RecipeTyp, type RecipeLineInput } from '../dao/RecipeDao';

export const PFLICHTKERN = ['Eiwei\u00df', 'Fett', 'Kohlenhydrate', 'Zucker', 'Ballaststoffe', 'Wasser'] as const;

export class RezeptAnlegenFehler extends Error {
  constructor(
    readonly code: 'TITEL_LEER' | 'MENGE_UNGUELTIG' | 'ZUTAT_UNBEKANNT' | 'SCHRITT_LEER',
    message: string,
  ) {
    super(message);
  }
}

/** Eine zu pruefende Rezeptzeile (Zutat + Menge + Einheit). */
export interface ZeilenEingabe {
  ingredient_id: string;
  menge: number;
  einheit: RecipeLineInput['einheit'];
}

export interface ZeilenPruefung {
  zeilenNr: number;
  ingredient_id: string;
  name: string;
  /** false -> Pflichtkern-Luecke; FA-305-Loop fuehrt zu dieser Zeile. */
  vollstaendig: boolean;
  /** Fehlende Pflichtkern-Naehrstoffe (FA-340); leer wenn vollstaendig. */
  fehlendePflichtkern: string[];
}

export interface PruefErgebnis {
  zeilen: ZeilenPruefung[];
  /** true -> alle Zeilen haben den Pflichtkern vollstaendig. */
  komplett: boolean;
  /** Naechste offene Zeile fuer den Loop (kleinste Zeilennummer zuerst). */
  naechsteOffene: ZeilenPruefung | null;
}

export interface RezeptSpeichernInput {
  titel: string;
  typ: RecipeTyp;
  kalorienSoll?: number | null;
  schritte: Array<{ titel: string; dauer_min?: number }>;
  zeilen: ZeilenEingabe[];
}

/** FA-340: fehlende Pflichtkern-Naehrstoffe einer Zutat (Luecken, nicht 0). */
export function pflichtkernLuecken(db: DbDriver, ingredientId: string): string[] {
  const vorhanden = new Set(
    db
      .all<{ name: string }>(
        'SELECT n.name FROM ingredient_nutrient inr JOIN nutrient n ON n.id = inr.nutrient_id ' +
        'WHERE inr.ingredient_id = ?',
        [ingredientId],
      )
      .map((r) => r.name),
  );
  return PFLICHTKERN.filter((n) => !vorhanden.has(n));
}

/** FA-305: alle Zeilen pruefen; Reihenfolge stabil (kleinste Zeilennummer zuerst). */
export function pruefeZeilen(db: DbDriver, zeilen: ZeilenEingabe[]): PruefErgebnis {
  const pruefungen: ZeilenPruefung[] = zeilen.map((z, i) => {
    const zutat = db
      .all<{ name: string }>('SELECT name FROM ingredient WHERE id = ?', [z.ingredient_id])[0];
    if (!zutat) {
      throw new RezeptAnlegenFehler('ZUTAT_UNBEKANNT', 'Zutat nicht gefunden - bitte neu waehlen');
    }
    const fehlende = pflichtkernLuecken(db, z.ingredient_id);
    return {
      zeilenNr: i + 1,
      ingredient_id: z.ingredient_id,
      name: zutat.name,
      vollstaendig: fehlende.length === 0,
      fehlendePflichtkern: fehlende,
    };
  });
  const offene = pruefungen.filter((p) => !p.vollstaendig);
  return {
    zeilen: pruefungen,
    komplett: offene.length === 0,
    naechsteOffene: offene[0] ?? null,
  };
}

/**
 * FA-301/302: Rezept speichern (Grunddaten + Schritte + Zutatenliste).
 * FA-305/FA-340: Speichern ist auch mit Pflichtkern-Luecken moeglich - die
 * Luecken werden zurueckgemeldet (kenntlich, FA-341), nicht still verworfen.
 */
export function speichern(
  db: DbDriver,
  input: RezeptSpeichernInput,
): { rezept_id: string; pflichtkernLuecken: ZeilenPruefung[] } {
  if (!input.titel || input.titel.trim().length === 0) {
    throw new RezeptAnlegenFehler('TITEL_LEER', 'Bitte einen Titel angeben');
  }
  for (const s of input.schritte) {
    if (!s.titel || s.titel.trim().length === 0) {
      throw new RezeptAnlegenFehler('SCHRITT_LEER', 'Schritte brauchen einen Titel');
    }
  }
  const zeilenPruefungen = pruefeZeilen(db, input.zeilen);
  for (const z of input.zeilen) {
    if (!Number.isFinite(z.menge) || z.menge <= 0) {
      throw new RezeptAnlegenFehler('MENGE_UNGUELTIG', 'Mengen muessen eine Zahl groesser 0 sein');
    }
  }
  const dao = new RecipeDao(db);
  const rezeptId = dao.create(
    { titel: input.titel.trim(), typ: input.typ, kalorien_soll_pro_portion: input.kalorienSoll ?? null },
    input.schritte.map((s) => ({ titel: s.titel.trim(), dauer_min: s.dauer_min ?? 0 })),
    input.zeilen.map((z) => ({ ingredient_id: z.ingredient_id, menge: z.menge, einheit: z.einheit })),
  );
  return { rezept_id: rezeptId, pflichtkernLuecken: zeilenPruefungen.zeilen.filter((p) => !p.vollstaendig) };
}
