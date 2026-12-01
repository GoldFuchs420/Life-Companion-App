/**
 * Rezeptbuch-Kern (FA-360..363): der Essens-Plan, tagesweise gelistet.
 *
 * Grundsaezte:
 * - FA-360: Betrachtungszeitraum = Starttag + Laenge; zulaessig 1-365 Tage
 *   (Standard kommende Woche, Voreinstellungen 1/2/4 Wochen). Ausserhalb
 *   -> RezeptbuchFehler mit FA-800-Hinweis, nie stiller Fallback. Die
 *   Virtualisierung ist Anzeige-Sache (Screen listet nur geladene Tage);
 *   die Kernlogik haelt pro Tag nur eine kompakte Zeilenliste.
 * - FA-361: je Tag die Essen-Eintraege INKLUSIVE expandierter Serien-Instanzen
   (NutritionAggregator, FA-213), Portionsanzahl, Naehrwerte in ueblichen
 *   Einheiten (FA-322) und Tages-Summen mit DGE-Ampel (Tages-Saldo je
 *   Pflichtkern gegen reference_dge; unterhalb schlaegt oberhalb).
 * - FA-362: Vorschlaege der Mangel-Prognose werden auf dem Tag per Tap
 *   uebernommen (MangelPrognose.uebernahmeZutat, TC-FEH-05) - hier nur
 *   Lesebasis; der Mangel-Tab fuehrt den Tap aus.
 * - FA-363: das Rezeptbuch haelt KEINE eigenen Daten - jeder Eintrag traegt
 *   die aktivitaet_id; geloeschte Referenzen (Rezept) machen den Eintrag
 *   unvollstaendig, bleiben aber sichtbar (Hinweis, FA-341/FA-800).
 * - kcal wird abgeleitet (Atwater FA-329/O-2), nie gespeichert.
 */
import type { DbDriver } from '../db/driver';
import {
  NutritionAggregator,
  anzahlTage,
  type EssenInstanz,
  type FehlenderWert,
} from '../nutrition/NutritionAggregator';
import { ampelStatus, type AmpelStatus, type DgeReferenz } from '../nutrition/DgeComparator';

export const REZEPTBUCH_MAX_TAGE = 365;
/** FA-360-Voreinstellungen: 1/2/4 Wochen (plus 1 Jahr als Maximal-Range). */
export const REZEPTBUCH_STANDARDS = [7, 14, 28] as const;

export class RezeptbuchFehler extends Error {
  constructor(
    readonly code: 'RANGE_UNGUELTIG',
    message: string,
  ) {
    super(message);
  }
}

export interface AnzeigeZeile {
  name: string;
  stufe: string;
  /** In der Anzeige-Einheit des Naehrstoffs (FA-322). */
  wert: number;
  einheit: string;
}

export interface RezeptbuchEintrag {
  aktivitaet_id: string;
  titel: string;
  typ: 'essen_rezept' | 'essen_zutat';
  portionen: number;
  /** false -> unvollstaendig erfasst (FA-341); bleibt sichtbar (FA-363). */
  erfasst: boolean;
  /** FA-363: abgeleitete kcal des Eintrags, null bei unvollstaendig erfassten. */
  kcal: number | null;
  naehrwerte: AnzeigeZeile[];
  hinweise: string[];
}

export interface RezeptbuchTag {
  datum: string;
  eintraege: RezeptbuchEintrag[];
  /** FA-361: Tages-Summen in Anzeige-Einheiten. */
  summen: AnzeigeZeile[];
  kcal: number | null;
  /** Tages-Ampel ueber die Pflichtkern-Zeilen; 'referenz_fehlt' bei fehlender DGE-Referenz. */
  ampel: AmpelStatus | 'referenz_fehlt';
  /** FA-341: Tag ohne Essen-Eintrag - kenntlich, nicht als 0 gezaehlt. */
  luecke: boolean;
}

export interface RezeptbuchErgebnis {
  von: string;
  bis: string;
  tage: number;
  tagesListe: RezeptbuchTag[];
}

/** FA-360: zulaessig 1-365 Tage; sonst Fehler mit FA-800-Hinweis. */
export function pruefeRange(anzahl: number): number {
  if (anzahl == null || !Number.isFinite(anzahl)) {
    throw new RezeptbuchFehler('RANGE_UNGUELTIG', 'Zeitraum muss eine Tageszahl zwischen 1 und 365 sein');
  }
  const n = Math.trunc(anzahl);
  if (n < 1 || n > REZEPTBUCH_MAX_TAGE) {
    throw new RezeptbuchFehler('RANGE_UNGUELTIG', `Zeitraum muss zwischen 1 und ${REZEPTBUCH_MAX_TAGE} Tagen liegen`);
  }
  return n;
}

function datumPlusTagen(iso: string, tage: number): string {
  const d = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + tage));
  return d.toISOString().slice(0, 10);
}

/** FA-329/O-2: Atwater aus ug-Summen (P x4, KH x4, F x9, Faser x2, Alkohol x7). */
function kcalAusUg(beitraege: Array<{ name: string; wert_ug: number }>): number {
  const FAKTOREN: Record<string, number> = {
    'Eiwei\u00df': 4,
    Kohlenhydrate: 4,
    Fett: 9,
    Ballaststoffe: 2,
    Alkohol: 7,
  };
  let ugKcal = 0;
  for (const b of beitraege) {
    const f = FAKTOREN[b.name];
    if (f) ugKcal += b.wert_ug * f;
  }
  return Math.round((ugKcal / 1_000_000) * 10) / 10;
}

interface AktivMeta {
  titel: string;
  portionen: number;
  rezept_id: string | null;
}

export class Rezeptbuch {
  private readonly aggregator: NutritionAggregator;

  constructor(private readonly db: DbDriver) {
    this.aggregator = new NutritionAggregator(db);
  }

  /**
   * FA-360/361: Tagesliste fuer Starttag + Laenge (1-365 Tage). Ohne
   * DgeReferenz bleiben die Tages-Ampeln bei 'referenz_fehlt' (FA-800:
   * Anzeige-Hinweis statt stiller Annahme).
   */
  tage(von: string, anzahl: number, referenz?: DgeReferenz): RezeptbuchErgebnis {
    const laenge = pruefeRange(anzahl);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(von) || Number.isNaN(Date.parse(von + 'T00:00Z'))) {
      throw new RezeptbuchFehler('RANGE_UNGUELTIG', 'Starttag bitte als JJJJ-MM-TT angeben');
    }
    const bis = datumPlusTagen(von, laenge - 1);
    const agg = this.aggregator.aggregate(von, bis);

    // FA-363: Eintrags-Metadaten (Titel, Portionen) direkt aus der Aktivitaet.
    const metas = new Map<string, AktivMeta>();
    for (const m of this.db.all<{ id: string; titel: string; portionen: number; rezept_id: string | null }>(
      "SELECT id, titel, portionen, rezept_id FROM activity WHERE typ IN ('essen_rezept','essen_zutat')",
    )) {
      metas.set(m.id, { titel: m.titel, portionen: m.portionen, rezept_id: m.rezept_id });
    }
    const rezepte = new Set(
      this.db.all<{ id: string }>('SELECT id FROM recipe').map((r) => r.id),
    );

    // FA-322: Anzeige-Einheiten je Naehrstoff (FA-800-sicher mit Default).
    const nutrientMeta = new Map(
      this.db
        .all<{ name: string; stufe: string; einheit: string; normfaktor: number }>(
          'SELECT name, stufe, einheit, normfaktor_nach_\u00b5g AS normfaktor FROM nutrient',
        )
        .map((n) => [n.name, n]),
    );
    const zuZeile = (name: string, wertUg: number): AnzeigeZeile => {
      const meta = nutrientMeta.get(name);
      const faktor = meta?.normfaktor ?? 1;
      return {
        name,
        stufe: meta?.stufe ?? 'unbekannt',
        wert: Math.round((wertUg / faktor) * 100) / 100,
        einheit: meta?.einheit ?? '\u00b5g',
      };
    };

    const eintraegeProTag = new Map<string, RezeptbuchEintrag[]>();
    const fuerInstanz = (instanz: EssenInstanz): RezeptbuchEintrag => {
      const meta = metas.get(instanz.aktivitaet_id);
      const nachName = new Map<string, number>();
      for (const b of instanz.beitraege) {
        nachName.set(b.name, (nachName.get(b.name) ?? 0) + b.wert_ug);
      }
      const zeilen = [...nachName.entries()]
        .sort((a, b) => (a[0] < b[0] ? -1 : 1))
        .map(([name, ug]) => zuZeile(name, ug));
      const hinweise: string[] = [];
      if (instanz.typ === 'essen_rezept' && meta?.rezept_id && !rezepte.has(meta.rezept_id)) {
        // FA-363: Referenz geloescht -> Eintrag bleibt sichtbar, kein Absturz.
        hinweise.push('Referenz gel\u00f6scht \u2013 Eintrag bleibt sichtbar, N\u00e4hrwerte fehlen (FA-363/FA-800).');
      }
      if (!instanz.erfasst && hinweise.length === 0) {
        hinweise.push('Eintrag unvollst\u00e4ndig erfasst \u2013 N\u00e4hrwerte fehlen (FA-341/FA-800).');
      }
      return {
        aktivitaet_id: instanz.aktivitaet_id,
        titel: meta?.titel ?? instanz.aktivitaet_id,
        typ: instanz.typ,
        portionen: meta?.portionen ?? 1,
        erfasst: instanz.erfasst,
        kcal: instanz.erfasst ? kcalAusUg(instanz.beitraege) : null,
        naehrwerte: zeilen,
        hinweise,
      };
    };

    for (const instanz of agg.instanzen) {
      const datum = instanz.start.slice(0, 10);
      const liste = eintraegeProTag.get(datum) ?? [];
      liste.push(fuerInstanz(instanz));
      eintraegeProTag.set(datum, liste);
    }

    // Tages-Summen + DGE-Ampel (FA-361) ueber die Pflichtkern-Zeilen;
    // Toleranz Standard +-10 % (K-Default, Anhang C).
    const referenzZeilen = referenz
      ? this.db.all<{
          name: string;
          stufe: string;
          einheit: string;
          normfaktor: number;
          empfohlen: number;
        }>(
          'SELECT n.name, n.stufe, n.einheit, n.normfaktor_nach_\u00b5g AS normfaktor, dge.empfohlen_tag AS empfohlen ' +
          'FROM nutrient n JOIN reference_dge dge ' +
          '  ON dge.nutrient_id = n.id AND dge.altersgruppe = ? AND dge.geschlecht = ? ' +
          "WHERE n.stufe = 'pflicht' ORDER BY n.name",
          [referenz.altersgruppe, referenz.geschlecht],
        )
      : [];

    const tagesListe: RezeptbuchTag[] = [];
    for (let i = 0; i < laenge; i++) {
      const datum = datumPlusTagen(von, i);
      const eintraege = eintraegeProTag.get(datum) ?? [];
      const summeUg = new Map<string, number>();
      for (const e of eintraege) {
        for (const z of e.naehrwerte) {
          const meta = nutrientMeta.get(z.name);
          summeUg.set(z.name, (summeUg.get(z.name) ?? 0) + z.wert * (meta?.normfaktor ?? 1));
        }
      }
      const summen = [...summeUg.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([name, ug]) => zuZeile(name, ug));
      const kcal = eintraege.every((e) => e.kcal != null) && eintraege.length > 0
        ? Math.round(eintraege.reduce((s, e) => s + (e.kcal ?? 0), 0) * 10) / 10
        : null;

      let ampel: AmpelStatus | 'referenz_fehlt' = 'referenz_fehlt';
      if (referenzZeilen.length > 0) {
        ampel = 'innerhalb';
        for (const r of referenzZeilen) {
          const anzeige = (summeUg.get(r.name) ?? 0) / r.normfaktor;
          const status = ampelStatus(anzeige / Math.max(r.empfohlen, 1e-9), referenz?.toleranz ?? 0.1);
          if (status === 'unterhalb' && ampel !== 'unterhalb') ampel = 'unterhalb';
          else if (status === 'oberhalb' && ampel === 'innerhalb') ampel = 'oberhalb';
        }
      }

      tagesListe.push({
        datum,
        eintraege,
        summen,
        kcal,
        ampel,
        luecke: eintraege.length === 0,
      });
    }

    return { von, bis, tage: laenge, tagesListe };
  }
}

// FA-800-sicher: fehlende Naehrwerte einer Instanz durchgereicht (Typ-Export fuer Tests).
export type { FehlenderWert };
