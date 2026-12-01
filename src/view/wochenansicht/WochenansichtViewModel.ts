/**
 * WochenansichtViewModel - MVVM-ViewModel fuer den ersten App-Screen
 * (FA-202/204/214, TC-UI-09-Vorbereitung).
 *
 * Grundsaetze:
 * - Reines TypeScript, ohne React-Import: die Anzeige-Logik ist mit Vitest
 *   pruefbar (L1/L2); der React-Hook (useWochenansicht) und die RN-View sind
 *   duenne Wrapper darueber (MVVM, Lastenheft 3.1).
 * - Die Wochenlogik (Expansion, Ueberlappungen, Kategorie-Filter) bleibt im
 *   ActivityRepository; das ViewModel gruppiert nur fuer die Anzeige:
 *   7 Tage Mo-So, ISO-Kalenderwoche (FA-204), Tagessummen.
 * - FA-214: gefilterte Instanzen bleiben sichtbar (gefiltert = true) und
 *   zaehlen in die Summen - ausgegraut statt entfernt.
 * - FA-800: das ViewModel wirft bei Lader-Fehlern strukturiert; der Hook
 *   faengt ab und zeigt einen Hinweis statt Absturz.
 */
import {
  dauerMinuten,
  type KalenderInstanz,
  type Wochenansicht,
  type WochenansichtFilter,
} from '../../core/activity/ActivityRepository';
import { I18n } from '../../core/i18n/I18n';

/** Montag der Woche, die das Datum enthaelt (ISO 8601: Woche beginnt Montag). */
export function montagVon(datum: string): string {
  const d = new Date(`${datum}T00:00:00.000Z`);
  const wochentag = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  return verschiebeTage(datum, -(wochentag - 1));
}

/** Sonntag derselben Woche (= Montag + 6 Tage). */
export function sonntagVon(datum: string): string {
  return verschiebeTage(montagVon(datum), 6);
}

/** Datum ('YYYY-MM-DD') um n Tage verschieben (UTC-fest, kein DST-Problem). */
export function verschiebeTage(datum: string, tage: number): string {
  const d = new Date(`${datum}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

/** Heutiges Datum lokal ('YYYY-MM-DD') - nicht UTC, damit die Ansicht abends nicht springt. */
export function heuteIso(): string {
  const jetzt = new Date();
  const mm = String(jetzt.getMonth() + 1).padStart(2, '0');
  const tt = String(jetzt.getDate()).padStart(2, '0');
  return `${jetzt.getFullYear()}-${mm}-${tt}`;
}

/**
 * ISO-Kalenderwoche (DIN 1355 / ISO 8601, FA-204): Woche 1 ist die Woche mit dem
 * ersten Donnerstag des Jahres; Montag ist der erste Tag.
 */
export function isoKalenderwoche(datum: string): { jahr: number; kw: number } {
  const d = new Date(`${datum}T00:00:00.000Z`);
  const wochentag = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  // Der Donnerstag dieser Woche entscheidet ueber das ISO-Jahr.
  const donnerstag = new Date(d.getTime() + (4 - wochentag) * 86400000);
  const jahr = donnerstag.getUTCFullYear();
  const jahresanfang = Date.UTC(jahr, 0, 1);
  const kw = Math.floor((donnerstag.getTime() - jahresanfang) / 86400000 / 7) + 1;
  return { jahr, kw };
}

export const WOCHENTAG_KEYS = ['wo_mo', 'wo_di', 'wo_mi', 'wo_do', 'wo_fr', 'wo_sa', 'wo_so'] as const;

export interface TagModell {
  datum: string;
  /** I18n-Schluessel des Wochentags ('wo_mo' ... 'wo_so'). */
  wochentagKey: string;
  /** Aufgeloestes Label (i18n, z. B. 'Mo'/'Mon'). */
  wochentagLabel: string;
  /** Instanzen, die an diesem Tag STARTEN (Mehrtages-Spannen gehoeren zum Starttag). */
  instanzen: KalenderInstanz[];
  summeMin: number;
}

export interface WochenansichtModell {
  von: string;
  bis: string;
  jahr: number;
  kw: number;
  /** Fertige Ueberschrift, z. B. 'Kalenderwoche 5 / 2026' (I18n, FA-106). */
  ueberschrift: string;
  tage: TagModell[];
  /** Gesamtsumme aller Instanzen inkl. gefilterter (FA-214: ausgegraut, nicht entfernt). */
  gesamtMin: number;
  /** Anzahl der Instanzen mit 'beschaeftigt'-Konflikt (FA-211/TC-OVR-02). */
  konfliktAnzahl: number;
}

/** Lader-Port: in der App ActivityRepository.wochenansicht, im Test eine Fassade. */
export type WochenansichtLader = (
  von: string,
  bis: string,
  filter?: WochenansichtFilter,
) => Wochenansicht;

export class WochenansichtViewModel {
  constructor(
    private readonly lader: WochenansichtLader,
    private readonly i18n: I18n = new I18n(),
  ) {}

  /** Baut das Anzeigemodell fuer die Woche, die `fokus` enthaelt (FA-202/204). */
  lade(fokus: string, filter: WochenansichtFilter = {}): WochenansichtModell {
    const von = montagVon(fokus);
    const bis = sonntagVon(von);
    const ansicht = this.lader(von, bis, filter);
    const { jahr, kw } = isoKalenderwoche(fokus);

    const tage: TagModell[] = [];
    for (let i = 0; i < 7; i++) {
      const datum = verschiebeTage(von, i);
      const instanzen = ansicht.instanzen.filter((inst) => inst.start.slice(0, 10) === datum);
      const schluessel = WOCHENTAG_KEYS[i]!;
      tage.push({
        datum,
        wochentagKey: schluessel,
        wochentagLabel: this.i18n.t(schluessel),
        instanzen,
        summeMin: instanzen.reduce((summe, inst) => summe + dauerMinuten(inst), 0),
      });
    }

    return {
      von,
      bis,
      jahr,
      kw,
      ueberschrift: `${this.i18n.t('kalenderwoche')} ${kw} / ${jahr}`,
      tage,
      gesamtMin: ansicht.instanzen.reduce((summe, inst) => summe + dauerMinuten(inst), 0),
      konfliktAnzahl: ansicht.instanzen.filter((inst) => inst.konflikt_beschaeftigt).length,
    };
  }

  /** Swipe-/Pfeil-Navigation: Fokus eine Woche zurueck/vor (ueber Monats-/Jahresgrenzen). */
  vorherigeWoche(fokus: string): string {
    return verschiebeTage(fokus, -7);
  }

  naechsteWoche(fokus: string): string {
    return verschiebeTage(fokus, 7);
  }
}
