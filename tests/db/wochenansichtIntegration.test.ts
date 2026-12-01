/**
 * Wochenansicht-Integration (TC-UI-09-Vorbereitung, FA-202/204/214): die
 * komplette MVVM-Kette WochenansichtViewModel -> ActivityRepository ->
 * ActivityDao/SQLite (NodeDriver) mit echten Migrationen/Seeds. Prueft:
 * Serien-Expansion erscheint taggenau (FA-213), FA-214-Ausgrauen bleibt in
 * den Summen, 'beschaeftigt'-Konfliktzaehlung (FA-211/TC-OVR-02).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import { ActivityRepository } from '../../src/core/activity/ActivityRepository';
import { I18n } from '../../src/core/i18n/I18n';
import { WochenansichtViewModel, type WochenansichtLader } from '../../src/view/wochenansicht/WochenansichtViewModel';

let tmp: string;
let profile: NodeDriver;
let repo: ActivityRepository;
let sport: number;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-wochen-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  repo = new ActivityRepository(profile);
  sport = profile.all<{ id: number }>("SELECT id FROM category WHERE name = 'Sport'")[0]!.id;
});

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  profile.close();
});

describe('Wochenansicht-Integration (TC-UI-09-Vorbereitung)', () => {
  it('Serien-Expansion, Konflikte und Filter durch die ganze MVVM-Kette', () => {
    // Einmalig: Fruehstueck Montag 07:30-08:00 (Sport-Kategorie)
    profile.run(
      "INSERT INTO activity (id, titel, typ, kategorie_id, prioritaet, start, ende) " +
        "VALUES ('a-frueh', 'Fruehstueck', 'essen_rezept', ?, 'verfuegbar', '2026-03-02T07:30', '2026-03-02T08:00')",
      [sport],
    );
    // Serie: Abendlauf Mo+Mi 18:00-19:00, beschaeftigt
    profile.run(
      "INSERT INTO activity (id, titel, typ, kategorie_id, prioritaet, start, ende) " +
        "VALUES ('a-lauf', 'Abendlauf', 'normal', ?, 'beschaeftigt', '2026-03-02T18:00', '2026-03-02T19:00')",
      [sport],
    );
    profile.run(
      "INSERT INTO recurrence (aktivitaet_id, typ, intervall, einheit, wochentage, startdatum, enddatum) " +
        "VALUES ('a-lauf', 'wochentage', 1, 'wochen', 'Mo,Mi', '2026-03-01', '2026-03-31')",
    );
    // Ueberlappende 'beschaeftigt'-Aktivitaet am Mittwoch 18:30-19:30
    profile.run(
      "INSERT INTO activity (id, titel, typ, kategorie_id, prioritaet, start, ende) " +
        "VALUES ('a-kraft', 'Krafttraining', 'normal', ?, 'beschaeftigt', '2026-03-04T18:30', '2026-03-04T19:30')",
      [sport],
    );

    const lader: WochenansichtLader = (von, bis, filter) => repo.wochenansicht(von, bis, filter);
    const vm = new WochenansichtViewModel(lader, new I18n('de'));

    const modell = vm.lade('2026-03-04');
    expect(modell.von).toBe('2026-03-02');
    expect(modell.kw).toBe(10);

    // Montag: Fruehstueck + erste Serien-Instanz
    expect(modell.tage[0]!.instanzen.map((i) => i.titel)).toEqual(['Fruehstueck', 'Abendlauf']);
    expect(modell.tage[0]!.summeMin).toBe(90);
    // Mittwoch: Serie + Ueberlappung -> beide als Konflikt markiert
    expect(modell.tage[2]!.instanzen.map((i) => i.titel)).toEqual(['Abendlauf', 'Krafttraining']);
    expect(modell.tage[2]!.instanzen.every((i) => i.konflikt_beschaeftigt)).toBe(true);
    expect(modell.tage[2]!.instanzen.every((i) => i.ueberlappt)).toBe(true);
    expect(modell.konfliktAnzahl).toBe(2);
    // Gesamtsumme ueber alle Instanzen der Woche (Mo 90 + Mi 2x60)
    expect(modell.gesamtMin).toBe(210);

    // FA-214: Filter auf die Serien-Kategorie -> Serie ausgegraut, Summen bleiben
    const gefiltertModell = vm.lade('2026-03-04', { kategorie_id: sport });
    const mittwoch = gefiltertModell.tage[2]!.instanzen;
    expect(mittwoch.every((i) => i.gefiltert)).toBe(true);
    expect(gefiltertModell.tage[2]!.summeMin).toBe(120);
    expect(gefiltertModell.gesamtMin).toBe(210);

    // KW-Navigation haelt die Instanzen-Kette: Vorwoche ist leer
    const vorwoche = vm.lade(vm.vorherigeWoche('2026-03-04'));
    expect(vorwoche.gesamtMin).toBe(0);
    const folgewoche = vm.lade(vm.naechsteWoche('2026-03-04'));
    // Folgewoche: Serie weiter (Mo+Mi 60 min), Fruehstueck/Krafttraining einmalig
    expect(folgewoche.tage[0]!.instanzen.map((i) => i.titel)).toEqual(['Abendlauf']);
    expect(folgewoche.tage[2]!.instanzen.map((i) => i.titel)).toEqual(['Abendlauf']);
    expect(folgewoche.gesamtMin).toBe(120);
  });
});
