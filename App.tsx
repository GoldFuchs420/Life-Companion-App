/**
 * LifeCompanion - App-Einstieg (Expo/React Native, MVVM): live verdrahtete
 * Wochenansicht (FA-202/204). Die Datenquelle (src/app/Datenquelle) oeffnet
 * app.db mit dem Migrations-/Seed-Bundle (ohne node:fs), bereitet das aktive
 * Profil vor und liefert den Wochenansicht-Lader. FA-800: bis zur fertigen
 * Initialisierung (oder bei Fehler) liefert der Lader einen strukturierten
 * Fehler - der Screen zeigt dann einen Hinweis statt abzuestuerzen.
 */
import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { openDatabaseAsync, openDatabaseSync } from 'expo-sqlite';
import * as FileSystem from 'expo-file-system';
import { ExpoDriver } from './src/core/db/expoDriver';
import { Datenquelle } from './src/app/Datenquelle';
import WochenansichtScreen from './src/view/wochenansicht/WochenansichtScreen';
import type { WochenansichtLader } from './src/view/wochenansicht/WochenansichtViewModel';
import type { KategorieZeile } from './src/core/dao/KategorieDao';

// Bis die Datenquelle bereit ist: strukturierter Fehler -> FA-800-Hinweis im Screen.
function nochNichtBereit(): WochenansichtLader {
  return () => {
    throw new Error('Datenquelle wird initialisiert ...');
  };
}

export default function App() {
  // null = Initialisierung laeuft; der Screen bekommt dann einen FA-800-Hinweis-Lader.
  const [lader, setLader] = useState<WochenansichtLader | null>(null);
  const [kategorieLader, setKategorieLader] = useState<(() => KategorieZeile[]) | null>(null);

  useEffect(() => {
    let abgebrochen = false;
    (async () => {
      try {
        const appSqlite = await openDatabaseAsync('app.db');
        const basis = FileSystem.documentDirectory ?? '';
        const quelle = new Datenquelle(ExpoDriver.from(appSqlite), {
          oeffneProfilDb: (pfad) => ExpoDriver.from(openDatabaseSync(basis + pfad)),
          profilDatei: (id) => `profil-${id}.db`,
        });
        const ergebnis = quelle.initialisieren();
        if (ergebnis.seedHinweis) {
          console.warn(ergebnis.seedHinweis); // FA-800: Hinweis, kein Absturz
        }
        const echteLader = quelle.wochenansichtLader();
        const echteKategorien = quelle.kategorieLader();
        if (!abgebrochen) {
          setLader(() => echteLader);
          setKategorieLader(() => echteKategorien);
        }
      } catch (e) {
        // FA-800: App bleibt im Hinweis-Betrieb (Wochenansicht zeigt den Text).
        console.warn('Datenquelle nicht bereit:', e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      abgebrochen = true;
    };
  }, []);

  return (
    <>
      <WochenansichtScreen lader={lader ?? nochNichtBereit()} kategorieLader={kategorieLader ?? undefined} />
      <StatusBar style="auto" />
    </>
  );
}
