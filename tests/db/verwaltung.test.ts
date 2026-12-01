import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeDriver } from '../../src/core/db/nodeDriver';
import { applyMigrations, applySeeds } from '../../src/core/db/migrate';
import { loadSteps } from '../../src/core/db/steps';
import {
  KategorieVerwaltung,
  KategorieVerwaltungFehler,
} from '../../src/core/verwaltung/KategorieVerwaltung';
import {
  ZutatenVerwaltung,
  ZutatenVerwaltungFehler,
} from '../../src/core/verwaltung/ZutatenVerwaltung';

let tmp: string;
let profile: NodeDriver;
let kat: KategorieVerwaltung;
let zut: ZutatenVerwaltung;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-verwaltung-'));
  profile = new NodeDriver(path.join(tmp, 'p1.db'));
  applyMigrations(profile, loadSteps(path.resolve(__dirname, '../../migrations/profile')));
  applySeeds(profile, loadSteps(path.resolve(__dirname, '../../seed/profile')), '0001');
  kat = new KategorieVerwaltung(profile);
  zut = new ZutatenVerwaltung(profile);
});

afterAll(() => {
  profile.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('KategorieVerwaltung (FA-001-Rest, Issue #198)', () => {
  it('CRUD-Rundreise: neu liefert MAX(id)+1 mit fortlaufender Sortierung, aendern haelt die ID stabil', () => {
    const vorSeed = kat.liste().length;
    expect(vorSeed).toBeGreaterThanOrEqual(7);
    const id1 = kat.neu({ name: 'Garten', farbe: '#81C784' });
    const id2 = kat.neu({ name: 'Fitness', farbe: '#64B5F6', icon: 'run' });
    expect(id2).toBe(id1 + 1);
    const zeilen = kat.liste();
    expect(zeilen.map((z) => z.name)).toContain('Garten');
    const garten = zeilen.find((z) => z.name === 'Garten')!;
    expect(garten.farbe).toBe('#81C784');
    expect(garten.icon ?? null).toBeNull();
    kat.aendern(id1, { name: 'Gartenarbeit', farbe: '#66BB6A', icon: 'plant' });
    const nachAenderung = kat.liste().find((z) => z.id === id1)!;
    expect(nachAenderung.name).toBe('Gartenarbeit');
    expect(nachAenderung.farbe).toBe('#66BB6A');
    expect(nachAenderung.icon).toBe('plant');
    // Loeschen ohne Referenz funktioniert
    kat.loeschen(id2);
    expect(kat.liste().find((z) => z.id === id2)).toBeUndefined();
  });

  it('FA-800: leerer Name und Farbfehler sind strukturierte Fehler, kein Absturz', () => {
    for (const name of ['', '   ']) {
      try {
        kat.neu({ name, farbe: '#81C784' });
        expect.unreachable('NAME_FEHLT erwartet');
      } catch (e) {
        expect(e).toBeInstanceOf(KategorieVerwaltungFehler);
        expect((e as KategorieVerwaltungFehler).code).toBe('NAME_FEHLT');
      }
    }
    for (const farbe of ['', 'rot', '#12345', '#GGHHII', '81C784']) {
      try {
        kat.neu({ name: 'Farbtest', farbe });
        expect.unreachable('FARBE_UNGUELTIG erwartet');
      } catch (e) {
        expect((e as KategorieVerwaltungFehler).code).toBe('FARBE_UNGUELTIG');
      }
    }
  });

  it('NAME_DOPPELT case-insensitive (auch gegen Seed-Kategorien); eigener Name beim aendern ok', () => {
    try {
      kat.neu({ name: 'sport', farbe: '#81C784' });
      expect.unreachable('NAME_DOPPELT erwartet (Seed Sport)');
    } catch (e) {
      expect((e as KategorieVerwaltungFehler).code).toBe('NAME_DOPPELT');
    }
    const id = kat.neu({ name: 'Bibliothek', farbe: '#BA68C8' });
    try {
      kat.neu({ name: 'BIBLIOTHEK', farbe: '#BA68C8' });
      expect.unreachable('NAME_DOPPELT erwartet');
    } catch (e) {
      expect((e as KategorieVerwaltungFehler).code).toBe('NAME_DOPPELT');
    }
    // Eigener Name beim aendern (ohneId-Logik) ist erlaubt
    kat.aendern(id, { name: 'Bibliothek', farbe: '#BA68C8' });
    // Anderer Name einer Seed-Kategorie beim aendern bleibt gesperrt
    try {
      kat.aendern(id, { name: 'Studium', farbe: '#BA68C8' });
      expect.unreachable('NAME_DOPPELT erwartet (aendern)');
    } catch (e) {
      expect((e as KategorieVerwaltungFehler).code).toBe('NAME_DOPPELT');
    }
    kat.loeschen(id);
  });

  it('KATEGORIE_UNBEKANNT bei aendern/loeschen einer nicht vorhandenen ID', () => {
    for (const op of ['aendern', 'loeschen'] as const) {
      try {
        if (op === 'aendern') kat.aendern(424242, { name: 'X', farbe: '#81C784' });
        else kat.loeschen(424242);
        expect.unreachable('KATEGORIE_UNBEKANNT erwartet');
      } catch (e) {
        expect((e as KategorieVerwaltungFehler).code).toBe('KATEGORIE_UNBEKANNT');
      }
    }
  });

  it('KATEGORIE_IN_BENUTZUNG: referenzierte Kategorie ist loesch-gesperrt, nutzung() zaehlt, danach loeschbar', () => {
    const id = kat.neu({ name: 'Archiv', farbe: '#A1887F' });
    profile.run(
      "INSERT INTO activity (id, titel, kategorie_id, start, ende) VALUES ('a-archiv-1', 'Aufr\u00e4umen', ?, '2025-03-01T10:00', '2025-03-01T11:00')",
      [id],
    );
    expect(kat.nutzung(id)).toBe(1);
    try {
      kat.loeschen(id);
      expect.unreachable('KATEGORIE_IN_BENUTZUNG erwartet');
    } catch (e) {
      expect((e as KategorieVerwaltungFehler).code).toBe('KATEGORIE_IN_BENUTZUNG');
    }
    profile.run('DELETE FROM activity WHERE id = ?', ['a-archiv-1']);
    expect(kat.nutzung(id)).toBe(0);
    kat.loeschen(id);
    expect(kat.liste().find((z) => z.name === 'Archiv')).toBeUndefined();
  });
});

describe('ZutatenVerwaltung (FA-001-Rest, Issue #198)', () => {
  it('neu/liste/zutat: Anlage mit Feldern, Barcode leer -> null, Suche filtert case-insensitive', () => {
    const vorher = zut.liste().length;
    const id = zut.neu({ name: 'Haferflocken-Test', basis_einheit: 'g', barcode: '  ' });
    expect(id.length).toBeGreaterThan(0);
    expect(zut.liste().length).toBe(vorher + 1);
    const zeile = zut.zutat(id)!;
    expect(zeile.name).toBe('Haferflocken-Test');
    expect(zeile.basis_einheit).toBe('g');
    expect(zeile.barcode).toBeNull();
    zut.neu({ name: 'Mandelmilch-Test', basis_einheit: 'ml' });
    expect(zut.liste('HAFER').map((z) => z.name)).toContain('Haferflocken-Test');
    expect(zut.liste('HAFER').map((z) => z.name)).not.toContain('Mandelmilch-Test');
  });

  it('FA-800: NAME_FEHLT, NAME_DOPPELT (case-insensitive), BARCODE_DOPPELT, BASIS_EINHEIT_UNGUELTIG', () => {
    try {
      zut.neu({ name: '  ', basis_einheit: 'g' });
      expect.unreachable('NAME_FEHLT erwartet');
    } catch (e) {
      expect((e as ZutatenVerwaltungFehler).code).toBe('NAME_FEHLT');
    }
    try {
      zut.neu({ name: 'haferflocken-test', basis_einheit: 'g' });
      expect.unreachable('NAME_DOPPELT erwartet');
    } catch (e) {
      expect((e as ZutatenVerwaltungFehler).code).toBe('NAME_DOPPELT');
    }
    const barcode = '4006381333931';
    zut.neu({ name: 'Barcode-Zutat', basis_einheit: 'g', barcode });
    try {
      zut.neu({ name: 'Andere Zutat', basis_einheit: 'g', barcode });
      expect.unreachable('BARCODE_DOPPELT erwartet');
    } catch (e) {
      expect((e as ZutatenVerwaltungFehler).code).toBe('BARCODE_DOPPELT');
    }
    try {
      zut.neu({ name: 'Falsche Einheit', basis_einheit: 'kg' as 'g' });
      expect.unreachable('BASIS_EINHEIT_UNGUELTIG erwartet');
    } catch (e) {
      expect((e as ZutatenVerwaltungFehler).code).toBe('BASIS_EINHEIT_UNGUELTIG');
    }
  });

  it('aendern: Felder aktualisiert, eigener Name/Barcode ok, fremde Duplikate gesperrt, ZUTAT_UNBEKANNT', () => {
    const id = zut.neu({ name: 'Quinoa', basis_einheit: 'g', stueckgewicht_g: 100 });
    zut.aendern(id, { name: 'Quinoa', basis_einheit: 'g', barcode: '1234567890123', stueckgewicht_g: 120, dichte_g_pro_ml: null });
    const zeile = zut.zutat(id)!;
    expect(zeile.barcode).toBe('1234567890123');
    expect(zeile.stueckgewicht_g).toBe(120);
    // Eigener Name + eigener Barcode beim aendern bleiben erlaubt (ohneId)
    zut.aendern(id, { name: 'Quinoa', basis_einheit: 'g', barcode: '1234567890123' });
    try {
      zut.aendern(id, { name: 'Haferflocken-Test', basis_einheit: 'g' });
      expect.unreachable('NAME_DOPPELT erwartet');
    } catch (e) {
      expect((e as ZutatenVerwaltungFehler).code).toBe('NAME_DOPPELT');
    }
    try {
      zut.aendern(id, { name: 'Quinoa', basis_einheit: 'g', barcode: '4006381333931' });
      expect.unreachable('BARCODE_DOPPELT erwartet');
    } catch (e) {
      expect((e as ZutatenVerwaltungFehler).code).toBe('BARCODE_DOPPELT');
    }
    try {
      zut.aendern('keine-id', { name: 'X', basis_einheit: 'g' });
      expect.unreachable('ZUTAT_UNBEKANNT erwartet');
    } catch (e) {
      expect((e as ZutatenVerwaltungFehler).code).toBe('ZUTAT_UNBEKANNT');
    }
  });

  it('naehrwertSetzen: ug-Normierung (Zucker 50 mg -> 50000 normiert), Upsert ueberschreibt, quelle manuell', () => {
    const id = zut.neu({ name: 'Naehrwert-Zutat', basis_einheit: 'g' });
    zut.naehrwertSetzen(id, 'Zucker', 50);
    const roh = profile.all<{ wert: number; quelle: string }>(
      'SELECT wert_normiert_pro_100 AS wert, quelle FROM ingredient_nutrient WHERE ingredient_id = ?',
      [id],
    )[0]!;
    expect(roh.wert).toBe(50000);
    expect(roh.quelle).toBe('manuell');
    // Upsert ueberschreibt
    zut.naehrwertSetzen(id, 'Zucker', 12.5);
    const roh2 = profile.all<{ wert: number }>(
      'SELECT wert_normiert_pro_100 AS wert FROM ingredient_nutrient WHERE ingredient_id = ?',
      [id],
    )[0]!;
    expect(roh2.wert).toBe(12500);
    // Anzeige-Rundreise: 12500 / 1000 = 12.5 mg
    const zeilen = zut.naehrwerte(id);
    const zucker = zeilen.find((n) => n.nutrient_name === 'Zucker')!;
    expect(zucker.einheit).toBe('mg');
    expect(zucker.anzeige_pro_100).toBeCloseTo(12.5, 6);
  });

  it('naehrwertSetzen/Entfernen: FA-800-Fehler bei unbekannter Zutat/Naehrwert und ungueltigem Wert', () => {
    const id = zut.neu({ name: 'Fehler-Zutat', basis_einheit: 'g' });
    try {
      zut.naehrwertSetzen('keine-id', 'Zucker', 1);
      expect.unreachable('ZUTAT_UNBEKANNT erwartet');
    } catch (e) {
      expect((e as ZutatenVerwaltungFehler).code).toBe('ZUTAT_UNBEKANNT');
    }
    try {
      zut.naehrwertSetzen(id, 'Unsinn-Naehrwert', 1);
      expect.unreachable('NAEHRWERT_UNBEKANNT erwartet');
    } catch (e) {
      expect((e as ZutatenVerwaltungFehler).code).toBe('NAEHRWERT_UNBEKANNT');
    }
    for (const wert of [-1, Number.NaN]) {
      try {
        zut.naehrwertSetzen(id, 'Zucker', wert);
        expect.unreachable('WERT_UNGUELTIG erwartet');
      } catch (e) {
        expect((e as ZutatenVerwaltungFehler).code).toBe('WERT_UNGUELTIG');
      }
    }
    try {
      zut.naehrwertEntfernen('keine-id', 'Zucker');
      expect.unreachable('ZUTAT_UNBEKANNT erwartet (entfernen)');
    } catch (e) {
      expect((e as ZutatenVerwaltungFehler).code).toBe('ZUTAT_UNBEKANNT');
    }
  });

  it('naehrwertEntfernen: Zeile ist weg (FA-341 fehlt statt bewusste 0), danach wieder setzbar', () => {
    const id = zut.neu({ name: 'Entfern-Zutat', basis_einheit: 'g' });
    zut.naehrwertSetzen(id, 'Eiwei\u00df', 10);
    expect(zut.naehrwerte(id).length).toBe(1);
    zut.naehrwertEntfernen(id, 'Eiwei\u00df');
    expect(zut.naehrwerte(id).length).toBe(0);
    const roh = profile.all<{ n: number }>(
      'SELECT COUNT(*) AS n FROM ingredient_nutrient WHERE ingredient_id = ?',
      [id],
    )[0]!;
    expect(roh.n).toBe(0);
    zut.naehrwertSetzen(id, 'Eiwei\u00df', 11);
    expect(zut.naehrwerte(id)[0]!.anzeige_pro_100).toBeCloseTo(11, 6);
  });
});
