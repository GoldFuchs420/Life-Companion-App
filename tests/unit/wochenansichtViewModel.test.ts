/**
 * WochenansichtViewModel-Tests (TC-UI-09-Vorbereitung, FA-202/204/214):
 * ISO-Kalenderwoche inkl. Jahresgrenzen, Mo-So-Rahmen, Tagesgruppierung
 * und Summen, Woche-zurueck/vor ueber Grenzen, I18n-Labels, FA-214
 * (gefiltert bleibt in den Summen), FA-800 (Lader-Fehler strukturiert).
 */
import { describe, expect, it } from 'vitest';
import type { KalenderInstanz, Wochenansicht } from '../../src/core/activity/ActivityRepository';
import { I18n } from '../../src/core/i18n/I18n';
import {
  isoKalenderwoche,
  montagVon,
  sonntagVon,
  verschiebeTage,
  WochenansichtViewModel,
  type WochenansichtLader,
} from '../../src/view/wochenansicht/WochenansichtViewModel';

function instanz(id: string, start: string, ende: string, extra: Partial<KalenderInstanz> = {}): KalenderInstanz {
  return {
    aktivitaet_id: id,
    titel: `Akt ${id}`,
    typ: 'essen',
    kategorie_id: 1,
    prioritaet: 'verfuegbar',
    vorlage_id: null,
    start,
    ende,
    ueberlappt: false,
    konflikt_beschaeftigt: false,
    gefiltert: false,
    ...extra,
  };
}

const LEER: Wochenansicht = { von: '', bis: '', instanzen: [], ueberlappungen: [] };

// Realitaetsnah wie ActivityRepository.wochenansicht: nur Instanzen im Zeitraum.
function laderMit(instanzen: KalenderInstanz[]): WochenansichtLader {
  return (von, bis) => ({
    von,
    bis,
    instanzen: instanzen.filter((i) => i.start.slice(0, 10) >= von && i.start.slice(0, 10) <= bis),
    ueberlappungen: [],
  });
}

describe('WochenansichtViewModel (TC-UI-09-Vorbereitung)', () => {
  it('ISO-Kalenderwoche inkl. Jahresgrenzen (FA-204)', () => {
    expect(isoKalenderwoche('2026-01-01')).toEqual({ jahr: 2026, kw: 1 });
    // Montag 29.12.2025 gehoert zu KW 1 / 2026 (Donnerstag-Regel)
    expect(isoKalenderwoche('2025-12-29')).toEqual({ jahr: 2026, kw: 1 });
    expect(isoKalenderwoche('2024-12-30')).toEqual({ jahr: 2025, kw: 1 });
    // 2026 beginnt mit Donnerstag -> 53 Wochen
    expect(isoKalenderwoche('2026-12-31')).toEqual({ jahr: 2026, kw: 53 });
    // Freitag 01.01.2021 gehoert noch zu KW 53 / 2020
    expect(isoKalenderwoche('2021-01-01')).toEqual({ jahr: 2020, kw: 53 });
  });

  it('Woche laeuft Montag bis Sonntag; Verschiebung UTC-fest', () => {
    expect(montagVon('2026-03-04')).toBe('2026-03-02');
    expect(sonntagVon('2026-03-04')).toBe('2026-03-08');
    // Sonntag gehoert zur Woche, die am Vortag (Montag) beginnt
    expect(montagVon('2026-03-01')).toBe('2026-02-23');
    expect(verschiebeTage('2026-01-05', -7)).toBe('2025-12-29');
    expect(verschiebeTage('2025-12-29', 7)).toBe('2026-01-05');
  });

  it('Tagesgruppierung, Tagessummen und Konfliktzaehlung (FA-202/211)', () => {
    const vm = new WochenansichtViewModel(
      laderMit([
        instanz('a', '2026-03-02T07:30:00.000Z', '2026-03-02T08:00:00.000Z'),
        instanz('b', '2026-03-03T18:00:00.000Z', '2026-03-03T19:00:00.000Z', { konflikt_beschaeftigt: true }),
        // Mittag desselben Montags, andere Aktivitaet (Starttag entscheidet)
        instanz('c', '2026-03-02T12:00:00.000Z', '2026-03-02T12:45:00.000Z'),
        // Vor der Woche -> ignoriert
        instanz('d', '2026-02-23T10:00:00.000Z', '2026-02-23T11:00:00.000Z'),
      ]),
    );
    const modell = vm.lade('2026-03-04');
    expect(modell.von).toBe('2026-03-02');
    expect(modell.bis).toBe('2026-03-08');
    expect(modell.kw).toBe(10);
    expect(modell.ueberschrift).toBe('Kalenderwoche 10 / 2026');
    expect(modell.tage).toHaveLength(7);
    expect(modell.tage[0]!.datum).toBe('2026-03-02');
    expect(modell.tage[0]!.wochentagLabel).toBe('Mo');
    expect(modell.tage[0]!.instanzen.map((i) => i.aktivitaet_id)).toEqual(['a', 'c']);
    expect(modell.tage[0]!.summeMin).toBe(75);
    expect(modell.tage[1]!.summeMin).toBe(60);
    expect(modell.tage[2]!.instanzen).toHaveLength(0);
    expect(modell.gesamtMin).toBe(135);
    expect(modell.konfliktAnzahl).toBe(1);
  });

  it('FA-214: gefilterte Instanzen bleiben sichtbar und zaehlen mit; I18n-Labels (FA-106)', () => {
    const vm = new WochenansichtViewModel(
      laderMit([
        instanz('a', '2026-03-02T08:00:00.000Z', '2026-03-02T09:00:00.000Z', { gefiltert: true }),
      ]),
      new I18n('en'),
    );
    const modell = vm.lade('2026-03-04', { kategorie_id: 1 });
    expect(modell.tage[0]!.instanzen[0]!.gefiltert).toBe(true);
    expect(modell.gesamtMin).toBe(60);
    expect(modell.ueberschrift).toBe('Calendar week 10 / 2026');
    expect(modell.tage[0]!.wochentagLabel).toBe('Mon');
    expect(modell.tage[5]!.wochentagLabel).toBe('Sat');
  });

  it('Navigation ueber Monats-/Jahresgrenzen haelt den Wochentag (TC-UI-09)', () => {
    const vm = new WochenansichtViewModel(() => LEER);
    expect(vm.vorherigeWoche('2026-01-05')).toBe('2025-12-29');
    expect(vm.naechsteWoche('2025-12-29')).toBe('2026-01-05');
    const modell = vm.lade(vm.naechsteWoche('2025-12-29'));
    expect(modell.von).toBe('2026-01-05');
    expect(modell.kw).toBe(2);
  });

  it('FA-800: Lader-Fehler wird strukturiert geworfen (Hook zeigt Hinweis)', () => {
    const vm = new WochenansichtViewModel(() => {
      throw new Error('DB nicht erreichbar');
    });
    expect(() => vm.lade('2026-03-04')).toThrow('DB nicht erreichbar');
  });
});
