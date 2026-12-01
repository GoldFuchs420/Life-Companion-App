/**
 * Maestro-Flow-Vorbereitung (TC-UI-Geraetefaelle, FA-854): die YAML-Flows in
 * .maestro/ werden statisch validiert - appId passt zur app.json, jeder Flow
 * startet mit launchApp, und alle referenzierten testIDs existieren in den
 * Screens (statisch oder als Template-Praefix wie 'rezeptbuch-range-'). Die
 * eigentlichen Geraetelaeufe bleiben Abnahme-Faelle mit der Maestro-CLI
 * (`npm run test:maestro`, TC-UI-01/02/04/06/09/11).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { loadAll } from 'js-yaml';
import { describe, expect, it } from 'vitest';

const WURZEL = process.cwd();
const FLOW_DIR = path.join(WURZEL, '.maestro');
const APP_ID = 'de.lifecompanion.app';

function flowDateien(): string[] {
  return readdirSync(FLOW_DIR)
    .filter((f) => f.endsWith('.yaml'))
    .sort();
}

/** Alle .tsx/.ts unter src rekursiv (fuer den testID-Scan). */
function quellDateien(dir: string): string[] {
  const ergebnis: string[] = [];
  for (const eintrag of readdirSync(dir)) {
    const pfad = path.join(dir, eintrag);
    if (statSync(pfad).isDirectory()) ergebnis.push(...quellDateien(pfad));
    else if (/\.tsx?$/.test(eintrag)) ergebnis.push(pfad);
  }
  return ergebnis;
}

interface TestIdMenge {
  statisch: Set<string>;
  praefixe: string[];
}

/** Static testIDs ("rezept-titel") und Template-Praefixe ("rezeptbuch-range-"). */
function sammleTestIds(): TestIdMenge {
  const statisch = new Set<string>();
  const praefixe = new Set<string>();
  for (const datei of [...quellDateien(path.join(WURZEL, 'src')), path.join(WURZEL, 'App.tsx')]) {
    const text = readFileSync(datei, 'utf8');
    for (const m of text.matchAll(/testID="([^"]+)"/g)) statisch.add(m[1]!);
    for (const m of text.matchAll(/testID=\{`([^`]+)`\}/g)) {
      const template = m[1]!;
      if (template.includes('${')) praefixe.add(template.split('${')[0]!);
      else statisch.add(template);
    }
  }
  return { statisch, praefixe: [...praefixe] };
}

/** Alle `id: "..."`-Referenzen eines geparsten Flows (rekursiv). */
function sammleIdReferenzen(knoten: unknown, funde: string[] = []): string[] {
  if (Array.isArray(knoten)) {
    for (const element of knoten) sammleIdReferenzen(element, funde);
  } else if (knoten && typeof knoten === 'object') {
    for (const [schluessel, wert] of Object.entries(knoten as Record<string, unknown>)) {
      if (schluessel === 'id' && typeof wert === 'string') funde.push(wert);
      else sammleIdReferenzen(wert, funde);
    }
  }
  return funde;
}

describe('Maestro-Flow-Vorbereitung (TC-UI-Geraetefaelle, FA-854)', () => {
  it('je Flow: gueltiges YAML, korrekte appId, Start mit launchApp', () => {
    const dateien = flowDateien();
    expect(dateien.length).toBeGreaterThan(0);
    for (const datei of dateien) {
      const dokumente = loadAll(readFileSync(path.join(FLOW_DIR, datei), 'utf8')) as unknown[];
      expect(Array.isArray(dokumente), datei).toBe(true);
      const konfig = dokumente[0] as { appId?: string };
      expect(konfig?.appId, datei).toBe(APP_ID);
      const befehle = dokumente[1] as unknown[];
      expect(Array.isArray(befehle), datei).toBe(true);
      expect(befehle[0], `${datei}: erster Befehl muss launchApp sein`).toEqual('launchApp');
    }
  });

  it('je Flow: referenzierte testIDs existieren (statisch oder Template-Praefix)', () => {
    const menge = sammleTestIds();
    for (const datei of flowDateien()) {
      const dokumente = loadAll(readFileSync(path.join(FLOW_DIR, datei), 'utf8')) as unknown[];
      for (const id of sammleIdReferenzen(dokumente)) {
        const getroffen =
          menge.statisch.has(id) || menge.praefixe.some((p) => id.startsWith(p));
        expect(getroffen, `${datei}: unbekannte testID "${id}"`).toBe(true);
      }
    }
  });

  it('umgesetzte Screens sind abgedeckt: TC-UI-01/02/04/05/06/07/09/11 (Rest folgt mit den Screens)', () => {
    expect(flowDateien()).toEqual([
      'tc-ui-01-erstnutzung.yaml',
      'tc-ui-02-rezept-anlegen.yaml',
      'tc-ui-04-rezeptbuch.yaml',
      'tc-ui-05-einkauf.yaml',
      'tc-ui-06-kochen.yaml',
      'tc-ui-07-statistik.yaml',
      'tc-ui-09-wochenansicht.yaml',
      'tc-ui-11-backend-aus.yaml',
    ]);
  });

  it('Wochenansicht-Navigation ist per testID adressierbar (woche-zurueck/woche-vor/hinweis)', () => {
    const menge = sammleTestIds();
    expect(menge.statisch.has('woche-zurueck')).toBe(true);
    expect(menge.statisch.has('woche-vor')).toBe(true);
    expect(menge.statisch.has('woche-hinweis')).toBe(true);
  });
});
