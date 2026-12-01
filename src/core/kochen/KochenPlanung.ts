/**
 * KochenPlanung (FA-300/303/324/302, TC-PRF-Vorbereitung): plant einen
 * "Kochen"-Kalendereintrag aus einem gespeicherten Rezept.
 *
 * Grundsaezte:
 * - FA-300: gespeicherte Rezepte werden als Vorschlag geliefert; die Auswahl
 *   uebernimmt Rezeptdauer und ggf. Teilschritte als sequenzielle
 *   Teil-Aktivitaeten im selben Zeitraum-Block (Anzeige-Ebene; in der DB
 *   bleibt der Kochen-Eintrag EINE Aktivitaet vom Typ 'essen_rezept' mit
 *   rezept_id + portionen - so liest der NutritionAggregator sie, FA-610).
 * - FA-302: Rezepte gelten fuer EINE Portion; die Naehrwerte pro Portion sind
 *   also die Zeilensummen UNVERAENDERT. Die Portionszahl skaliert nur die
 *   Gesamtanzeige (FA-303) und spaeter die Intake-Zaehlung (Aggregator).
 * - FA-302/TC-POR-03: 400-600 kcal ist reiner Referenz-/Anzeigewert, nie eine
 *   Sperre; kcal wird abgeleitet (Atwater-View v_ingredient_kcal_100), nicht
 *   gespeichert (FA-329/O-2).
 * - FA-324: grundlegende Naehrwerte kommen als Zeilenliste (intern ug-normiert
 *   pro Portion, FA-322) zurueck; der Screen zeigt die ueblichen Einheiten.
 * - FA-341/FA-800: fehlende Daten (nicht aufloesbare Zeilen, fehlende
 *   Naehrwerte, Schritte ohne Dauer) werden als Hinweise gemeldet, nie als 0
 *   interpretiert und nie mit Absturz.
 */
import type { DbDriver } from '../db/driver';
import { RecipeDao } from '../dao/RecipeDao';
import type { AktivitaetInput } from '../dao/ActivityDao';
import { ActivityDao } from '../dao/ActivityDao';
import { roundKcal } from '../energy/EnergyCalculator';
import { RecipeRepository } from '../repo/RecipeRepository';
import { kcalProPortion, kcalReferenzHinweis, type KcalReferenz } from '../nutrition/PortionCalculator';
import type { FehlenderWert } from '../nutrition/NutritionAggregator';

export class KochenFehler extends Error {
  constructor(
    readonly code: 'REZEPT_UNBEKANNT' | 'PORTIONEN_UNGUELTIG',
    message: string,
  ) {
    super(message);
  }
}

export interface RezeptVorschlag {
  rezept_id: string;
  titel: string;
  typ: string;
  /** FA-324: abgeleitete kcal je Portion (Atwater), null bei unloesbaren Zeilen. */
  kcal_pro_portion: number | null;
  /** FA-305: Anzahl ungelöster Zeilen (> 0 = Validierungs-Loop noetig). */
  fehlende_zeilen: number;
}

export interface TeilAktivitaet {
  titel: string;
  start: string;
  ende: string;
  dauer_min: number;
}

export interface NaehrwertZeile {
  name: string;
  stufe: string;
  /** Intern ug-normiert, JE PORTION (Rezept gilt fuer eine Portion, FA-302). */
  wert_ug_pro_portion: number;
}

export interface KochenPlan {
  rezept_id: string;
  titel: string;
  portionen: number;
  start: string;
  ende: string;
  /** FA-324: kcal je Portion (abgeleitet) und Gesamtsumme fuer die Portionszahl. */
  kcal_pro_portion: number | null;
  kcal_gesamt: number | null;
  /** FA-302/TC-POR-03: nur Anzeige, nie eine Sperre. */
  kcalReferenz: KcalReferenz;
  /** FA-324: Zeilenliste pro Portion (intern ug-normiert, FA-322). */
  naehrwerte: NaehrwertZeile[];
  /** FA-341/FA-800: fehlende Naehrwerte/Zutaten – Eingabeaufforderung, keine 0. */
  fehlendeNutriente: FehlenderWert[];
  unvollstaendig: boolean;
  hinweise: string[];
  /** FA-300: sequenzielle Teil-Aktivitaeten im selben Zeitraum-Block. */
  teilAktivitaeten: TeilAktivitaet[];
  dauerGesamtMin: number;
}

/** 'YYYY-MM-DDTHH:MM' + Minuten -> 'YYYY-MM-DDTHH:MM' (Wanduhr, UTC-fest gerechnet). */
export function plusMinuten(start: string, minuten: number): string {
  const d = new Date(
    Date.UTC(
      Number(start.slice(0, 4)),
      Number(start.slice(5, 7)) - 1,
      Number(start.slice(8, 10)),
      Number(start.slice(11, 13)),
      Number(start.slice(14, 16)),
    ) + minuten * 60000,
  );
  return d.toISOString().slice(0, 16);
}

/** Dauer in Minuten zwischen zwei 'YYYY-MM-DDTHH:MM'-Zeitstempeln. */
export function dauerZwischen(start: string, ende: string): number {
  const ms = (s: string) =>
    Date.UTC(
      Number(s.slice(0, 4)),
      Number(s.slice(5, 7)) - 1,
      Number(s.slice(8, 10)),
      Number(s.slice(11, 13)),
      Number(s.slice(14, 16)),
    );
  return Math.round((ms(ende) - ms(start)) / 60000);
}

export class KochenPlanung {
  private readonly rezepte: RecipeDao;
  private readonly repository: RecipeRepository;

  constructor(private readonly db: DbDriver) {
    this.rezepte = new RecipeDao(db);
    this.repository = new RecipeRepository(db);
  }

  /** FA-300: gespeicherte Rezepte als Vorschlagsliste (mit kcal je Portion). */
  vorschlaege(): RezeptVorschlag[] {
    return this.rezepte.list().map((r) => {
      const resolved = this.repository.resolveLines(r.id);
      const zeilen = resolved?.zeilen ?? [];
      const basis = zeilen
        .filter((z) => z.result.menge_basis != null)
        .map((z) => ({
          menge_basis: z.result.menge_basis!,
          einheit_basis: z.result.einheit_basis,
          kcal_pro_100: this.kcal100(z.ingredient_id),
        }));
      return {
        rezept_id: r.id,
        titel: r.titel,
        typ: r.typ,
        kcal_pro_portion: basis.length > 0 ? kcalProPortion(basis, 1) : null,
        fehlende_zeilen: resolved?.unresolvedCount ?? 0,
      };
    });
  }

  /**
   * Plant den Kochen-Eintrag (FA-303/324): Portionszahl, abgeleitete kcal,
   * Naehrwerte pro Portion, FA-300-Teil-Aktivitaeten. FA-800: ungueltige
   * Portionszahl / unbekanntes Rezept -> strukturierter Fehler, kein Absturz.
   */
  plane(rezeptId: string, portionen: number, start: string, ende: string | null = null): KochenPlan {
    const rezept = this.rezepte.get(rezeptId);
    if (!rezept) {
      throw new KochenFehler('REZEPT_UNBEKANNT', `Rezept ${rezeptId} ist nicht gespeichert (FA-800)`);
    }
    if (!Number.isFinite(portionen) || portionen <= 0) {
      throw new KochenFehler('PORTIONEN_UNGUELTIG', 'Portionsanzahl muss groesser 0 sein – bitte korrigieren (FA-800)');
    }

    const resolved = this.repository.resolveLines(rezeptId)!;
    const hinweise: string[] = [];
    if (resolved.unresolvedCount > 0) {
      hinweise.push(
        `${resolved.unresolvedCount} Zutat(en) nicht aufloesbar – bitte ergaenzen (FA-305/FA-800)`,
      );
    }

    // Naehrwerte pro Portion (FA-302: Zeilensummen, keine Teilung durch Portionen).
    const kumuliert = new Map<string, NaehrwertZeile>();
    const fehlende = new Map<string, FehlenderWert>();
    for (const zeile of resolved.zeilen) {
      if (zeile.result.menge_basis == null) continue; // unvollstaendig -> Hinweis oben
      for (const b of this.zutatBeitraege(zeile.ingredient_id, zeile.result.menge_basis)) {
        const bisher = kumuliert.get(b.name);
        kumuliert.set(b.name, {
          name: b.name,
          stufe: b.stufe,
          wert_ug_pro_portion: (bisher?.wert_ug_pro_portion ?? 0) + b.wert_ug,
        });
      }
      for (const f of this.fehlendeNaehrstoffe(zeile.ingredient_id)) {
        fehlende.set(f.name, f);
      }
    }
    if (fehlende.size > 0) {
      hinweise.push(`${fehlende.size} Naehrwert(e) fehlen in den Zutatendaten – ergaenzen (FA-341/FA-800)`);
    }

    // kcal abgeleitet (FA-329): Zeilenbasis mit Atwater-kcal je 100 g/ml.
    const basis = resolved.zeilen
      .filter((z) => z.result.menge_basis != null)
      .map((z) => ({
        menge_basis: z.result.menge_basis!,
        einheit_basis: z.result.einheit_basis,
        kcal_pro_100: this.kcal100(z.ingredient_id),
      }));
    const kcalPro = basis.length > 0 ? kcalProPortion(basis, 1) : null;

    const block = this.teilBlocke(resolved.titel, this.rezepte.stepsOf(rezeptId), start, ende, hinweise);
    const dauerGesamt = block.liste.reduce((s, b) => s + b.dauer_min, 0);

    return {
      rezept_id: rezeptId,
      titel: rezept.titel,
      portionen,
      start,
      ende: block.ende,
      kcal_pro_portion: kcalPro,
      kcal_gesamt: kcalPro == null ? null : roundKcal(kcalPro * portionen),
      kcalReferenz: kcalReferenzHinweis(kcalPro),
      naehrwerte: [...kumuliert.values()].sort((a, b) => (a.name < b.name ? -1 : 1)),
      fehlendeNutriente: [...fehlende.values()],
      unvollstaendig: resolved.unresolvedCount > 0 || fehlende.size > 0,
      hinweise,
      teilAktivitaeten: block.liste,
      dauerGesamtMin: dauerGesamt,
    };
  }

  /**
   * FA-322-Anzeigezeilen: intern ug-normierte Werte je Portion werden in die
   * uebliche Einheit des Naehrstoff-Katalogs zurueckgerechnet (mg -> /1000,
   * ug -> /1, ml -> /1). FA-800: unbekannter Name -> Einheit 'ug' (Faktor 1)
   * statt Absturz.
   */
  naehrwertAnzeige(plan: KochenPlan): Array<{ name: string; stufe: string; wert: number; einheit: string }> {
    return plan.naehrwerte.map((zeile) => {
      const kat = this.db
        .all<{ einheit: string; normfaktor: number }>(
          'SELECT einheit, normfaktor_nach_\u00b5g AS normfaktor FROM nutrient WHERE name = ?',
          [zeile.name],
        )
        .at(0);
      const faktor = kat?.normfaktor ?? 1;
      return {
        name: zeile.name,
        stufe: zeile.stufe,
        wert: Math.round((zeile.wert_ug_pro_portion / faktor) * 100) / 100,
        einheit: kat?.einheit ?? '\u00b5g',
      };
    });
  }

  /**
   * FA-300: nimmt den Plan als Kalendereintrag an - EINE Aktivitaet vom Typ
   * 'essen_rezept' (rezept_id + portionen); die Teil-Aktivitaeten leben auf
   * der Anzeige-Ebene im selben Zeitraum-Block. Kategorie ist die Kochen-/
   * Rezepte-Kategorie des Profils.
   */
  uebernehmen(plan: KochenPlan, kategorieId: number, prioritaet: AktivitaetInput['prioritaet'] = 'verfuegbar'): string {
    const dao = new ActivityDao(this.db);
    return dao.create({
      titel: plan.titel,
      typ: 'essen_rezept',
      kategorie_id: kategorieId,
      prioritaet,
      start: plan.start,
      ende: plan.ende,
      rezept_id: plan.rezept_id,
      portionen: plan.portionen,
      beschreibung:
        plan.teilAktivitaeten.length > 1
          ? plan.teilAktivitaeten.map((t, i) => `${i + 1}. ${t.titel}`).join(' \u2192 ')
          : null,
    });
  }

  /**
   * FA-300: sequenzielle Teil-Bloecke. Regeln:
   * - Schritte mit dauer_min > 0 laufen direkt nacheinander ab `start`.
   * - Schritte mit dauer_min = 0 teilen sich zu gleichen Teilen die Restzeit
   *   bis `ende` (nur mit ende; sonst Hinweis und uebersprungen, FA-800).
   * - Ueberschreitet die Schrittfolge das Fenster -> Hinweis, Reihenfolge bleibt.
   * - Ohne Schritte: ein Block mit dem Rezepttitel (Dauer aus dem Fenster,
   *   ohne ende Dauer 0 mit Hinweis).
   */
  private teilBlocke(
    rezeptTitel: string,
    steps: Array<{ titel: string; dauer_min: number }>,
    start: string,
    ende: string | null,
    hinweise: string[],
  ): { liste: TeilAktivitaet[]; ende: string } {
    const fensterEnde = ende ?? start;

    if (steps.length === 0) {
      const dauer = Math.max(dauerZwischen(start, fensterEnde), 0);
      if (dauer === 0) hinweise.push('Keine Schritte und kein Zeitrahmen – Dauer bitte angeben (FA-800)');
      return {
        liste: dauer > 0 ? [{ titel: rezeptTitel, start, ende: fensterEnde, dauer_min: dauer }] : [],
        ende: fensterEnde,
      };
    }

    const liste: TeilAktivitaet[] = [];
    let cursor = start;
    for (const schritt of steps) {
      if (schritt.dauer_min > 0) {
        const blockEnde = plusMinuten(cursor, schritt.dauer_min);
        liste.push({ titel: schritt.titel, start: cursor, ende: blockEnde, dauer_min: schritt.dauer_min });
        cursor = blockEnde;
      }
    }

    const ohneDauer = steps.filter((s) => !(s.dauer_min > 0));
    if (ohneDauer.length > 0) {
      const rest = dauerZwischen(cursor, fensterEnde);
      if (ende == null || rest <= 0) {
        hinweise.push(`${ohneDauer.length} Schritt(e) ohne Dauer – bitte Dauer ergaenzen (FA-800)`);
      } else {
        const anteil = Math.floor(rest / ohneDauer.length);
        for (const schritt of ohneDauer) {
          const blockEnde = plusMinuten(cursor, anteil);
          liste.push({ titel: schritt.titel, start: cursor, ende: blockEnde, dauer_min: anteil });
          cursor = blockEnde;
        }
      }
    }

    if (ende != null && cursor > ende) {
      hinweise.push('Rezeptdauer ueberschreitet den gewaehlten Zeitrahmen (FA-800)');
    }
    return { liste, ende: cursor > fensterEnde ? cursor : fensterEnde };
  }

  private kcal100(ingredientId: string): number {
    return (
      this.db
        .all<{ kcal_pro_100: number | null }>(
          'SELECT kcal_pro_100 FROM v_ingredient_kcal_100 WHERE ingredient_id = ?',
          [ingredientId],
        )
        .at(0)?.kcal_pro_100 ?? 0
    );
  }

  private zutatBeitraege(ingredientId: string, mengeBasis: number): Array<{ name: string; stufe: string; wert_ug: number }> {
    return this.db
      .all<{ name: string; stufe: string; wert: number }>(
        'SELECT n.name, n.stufe, inr.wert_normiert_pro_100 AS wert ' +
          'FROM ingredient_nutrient inr JOIN nutrient n ON n.id = inr.nutrient_id ' +
          'WHERE inr.ingredient_id = ? ORDER BY n.name',
        [ingredientId],
      )
      .map((v) => ({ name: v.name, stufe: v.stufe, wert_ug: (mengeBasis / 100) * v.wert }));
  }

  private fehlendeNaehrstoffe(ingredientId: string): FehlenderWert[] {
    return this.db
      .all<{ name: string; stufe: string }>(
        'SELECT n.name, n.stufe FROM nutrient n ' +
          'WHERE n.id NOT IN (SELECT nutrient_id FROM ingredient_nutrient WHERE ingredient_id = ?) ' +
          'ORDER BY n.name',
        [ingredientId],
      )
      .map((f) => ({ name: f.name, stufe: f.stufe, hinweis: 'Naehrwert fehlt in den Zutatendaten - ergaenzen (FA-800)' }));
  }
}
