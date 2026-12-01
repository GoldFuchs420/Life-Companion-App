/**
 * Kategorie-Filter-Chips (FA-214/TC-OVR-04, UI-Grundlage): die komplette
 * Kette KategorieDao/Datenquelle -> ActivityRepository -> WochenansichtViewModel
 * (MVVM). Prueft: Seed-Kategorien sortiert geliefert, Chip-Auswahl graut die
 * Instanzen der Kategorie aus (gefiltert=true), Summen bleiben erhalten
 * (FA-214: ausgegraut statt entfernt), 'Alle' hebt den Filter auf.
 */
import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { Datenquelle } from '../../src/app/Datenquelle';
import { WochenansichtViewModel, type WochenansichtLader } from '../../src/view/wochenansicht/WochenansichtViewModel';

let tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-kfilter-'));

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function neueQuelle(): { quelle: Datenquelle; dir: string } {
  // Eigenes Verzeichnis je Quelle, damit sich Profil-Dateien nicht teilen.
  const dir = fs.mkdtempSync(path.join(tmp, 'q-'));
  const app = new NodeDriver(path.join(dir, 'app.db'));
  const quelle = new Datenquelle(app, {
    oeffneProfilDb: (pfad) => new NodeDriver(pfad),
    profilDatei: (id) => path.join(dir, `${id}.db`),
  });
  return { quelle, dir };
}

describe('Kategorie-Filter-Chips (FA-214, TC-OVR-04 UI-Grundlage)', () => {
  it('Datenquelle.kategorieLader: 7 Seed-Kategorien in Anzeige-Reihenfolge (mit Farbe)', () => {
    const { quelle } = neueQuelle();
    quelle.initialisieren();

    const kategorien = quelle.kategorieLader()();
    expect(kategorien.map((k) => k.name)).toEqual([
      'Sport',
      'Arbeit',
      'Studium',
      'Kochen/Rezepte',
      'Hygiene',
      'Haushalt',
      'Sonstiges',
    ]);
    for (const k of kategorien) {
      expect(k.farbe).toMatch(/^#[0-9A-F]{6}$/i);
      expect(k.id).toBeGreaterThan(0);
    }
    // Zweiter Aufruf liest frisch aus der DB (kein veralteter Cache).
    expect(quelle.kategorieLader()()).toHaveLength(7);
  });

  it('Chip-Flow durch die MVVM-Kette: Auswahl graut aus, Summen bleiben (FA-214)', () => {
    const { quelle, dir } = neueQuelle();

    // Profil-DB vorab mit denselben Migrationen/Seeds vorbereiten und
    // Test-Aktivitaeten in zwei Kategorien einfuegen.
    const vorab = new NodeDriver(path.join(dir, 'p-1.db'));
    applyMigrations(vorab, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
    applySeeds(vorab, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
    const sport = vorab.all<{ id: number }>("SELECT id FROM category WHERE name = 'Sport'")[0]!.id;
    const arbeit = vorab.all<{ id: number }>("SELECT id FROM category WHERE name = 'Arbeit'")[0]!.id;
    vorab.run(
      'INSERT INTO activity (id, titel, typ, kategorie_id, prioritaet, start, ende) VALUES ' +
        "('a-sport', 'Laufen', 'normal', ?, 'verfuegbar', '2026-03-02T08:00', '2026-03-02T09:00'), " +
        "('a-arbeit', 'Meeting', 'normal', ?, 'beschaeftigt', '2026-03-02T10:00', '2026-03-02T11:00')",
      [sport, arbeit],
    );
    vorab.close();

    quelle.initialisieren();
    const lader: WochenansichtLader = quelle.wochenansichtLader();
    const vm = new WochenansichtViewModel(lader);

    // Ohne Filter ('Alle'): alle Instanzen normal.
    const alle = vm.lade('2026-03-02');
    expect(alle.gesamtMin).toBe(120);
    expect(alle.tage[0]!.instanzen.map((i) => i.gefiltert)).toEqual([false, false]);

    // Chip 'Sport': Sport-Instanz ausgegraut, Arbeit-Instanz normal,
    // Summen zaehlen ALLE Instanzen (FA-214: ausgegraut statt entfernt).
    const sportGefiltert = vm.lade('2026-03-02', { kategorie_id: sport });
    const montag = sportGefiltert.tage[0]!.instanzen;
    expect(montag.find((i) => i.aktivitaet_id === 'a-sport')!.gefiltert).toBe(true);
    expect(montag.find((i) => i.aktivitaet_id === 'a-arbeit')!.gefiltert).toBe(false);
    expect(sportGefiltert.gesamtMin).toBe(120);
    expect(sportGefiltert.tage[0]!.summeMin).toBe(120);

    // Chip 'Arbeit': umgekehrt.
    const arbeitGefiltert = vm.lade('2026-03-02', { kategorie_id: arbeit });
    expect(arbeitGefiltert.tage[0]!.instanzen.find((i) => i.aktivitaet_id === 'a-arbeit')!.gefiltert).toBe(true);

    // 'Alle' (Filter zuruecksetzen) hebt das Ausgrauen auf.
    const zurueck = vm.lade('2026-03-02', {});
    expect(zurueck.tage[0]!.instanzen.every((i) => !i.gefiltert)).toBe(true);
  });
});
