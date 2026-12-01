/**
 * LifeCompanion - App-Einstieg (Expo/React Native, MVVM \u00fcber die
 * Wochenansicht als ersten Screen, FA-202/204).
 *
 * Das Migrations-/Seed-Bundle (src/core/db/bundle.ts) steht seit der
 * Bootstrap-E2-Runde fuer die RN-Laufzeit bereit; die Live-Verdrahtung
 * (app.db oeffnen, aktives Profil, Wochenansicht-Lader darueber) folgt mit
 * der Profil-Wechsel-UI. Bis dahin liefert ein Demo-Lader eine fest
 * verdrahtete Woche, klar als Demo gekennzeichnet. FA-800: schlaegt der
 * Lader fehl, zeigt der Screen einen Hinweis statt abzustuerzen.
 */
import { useMemo } from 'react';
import { StatusBar } from 'expo-status-bar';
import WochenansichtScreen from './src/view/wochenansicht/WochenansichtScreen';
import type { Wochenansicht } from './src/core/activity/ActivityRepository';

const DEMO_WOCHE: Wochenansicht = {
  von: '2026-03-02',
  bis: '2026-03-08',
  instanzen: [
    {
      aktivitaet_id: 'demo-1',
      titel: 'Fr\u00fchst\u00fcck (Haferflocken)',
      typ: 'essen',
      kategorie_id: 1,
      prioritaet: 'verfuegbar',
      vorlage_id: null,
      start: '2026-03-02T07:30:00.000Z',
      ende: '2026-03-02T08:00:00.000Z',
      ueberlappt: false,
      konflikt_beschaeftigt: false,
      gefiltert: false,
    },
    {
      aktivitaet_id: 'demo-2',
      titel: 'Abendlauf',
      typ: 'aktivitaet',
      kategorie_id: 3,
      prioritaet: 'beschaeftigt',
      vorlage_id: 2,
      start: '2026-03-03T18:00:00.000Z',
      ende: '2026-03-03T19:00:00.000Z',
      ueberlappt: true,
      konflikt_beschaeftigt: true,
      gefiltert: false,
    },
  ],
  ueberlappungen: [{ a: 'demo-2', b: 'demo-3' }],
};

// Demo-Lader bis Bootstrap E2: liefert die Demo-Woche unabh\u00e4ngig vom Zeitraum.
function demoLader(von: string, bis: string): Wochenansicht {
  return { ...DEMO_WOCHE, von, bis };
}

export default function App() {
  const lader = useMemo(() => demoLader, []);
  return (
    <>
      <WochenansichtScreen lader={lader} startFokus="2026-03-04" />
      <StatusBar style="auto" />
    </>
  );
}
