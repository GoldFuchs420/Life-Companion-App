/**
 * ProfilVerwaltung (FA-851, TC-DBC-06/07): verwaltet die Eintraege in
 * app.db.profile_registry und die Zuordnung zu den Profil-DB-Dateien.
 *
 * Grundsaetze:
 * - Profilwechsel = DB-Wechsel: das Aktive-Profil ist nur die Wahl der Datei;
 *   Isolation liegt in getrennten DBs (kein gemeinsamer Inhalt).
 * - Loeschen entfernt Registry-Eintrag UND Datei; die Datei-Loeschung wird
 *   injiziert (Runtime: RN-FS / expo-file-system), damit der Kern testbar
 *   bleibt (FA-854/855).
 * - FA-800: unbekannte Profile und das Loeschen des letzten Profils sind
 *   strukturierte Fehler, keine Abstuerze.
 */
import type { DbDriver } from './driver';

export interface ProfilEintrag {
  id: string;
  name: string;
  db_datei: string;
  erstellt_am: string;
}

export class ProfilFehler extends Error {
  constructor(
    readonly code: 'PROFIL_UNBEKANNT' | 'LETZTES_PROFIL',
    message: string,
  ) {
    super(message);
    this.name = 'ProfilFehler';
  }
}

export class ProfilVerwaltung {
  constructor(private readonly app: DbDriver) {}

  /** Alle registrierten Profile (stabil nach erstellt_am). */
  profile(): ProfilEintrag[] {
    return this.app.all<ProfilEintrag>(
      'SELECT id, name, db_datei, erstellt_am FROM profile_registry ORDER BY erstellt_am, id',
    );
  }

  /** TC-DBC-06: Registrierung eines neuen Profils (DB-Datei wird extern angelegt). */
  anlegen(id: string, name: string, dbDatei: string, jetzt: Date = new Date()): void {
    this.app.run(
      'INSERT INTO profile_registry (id, name, db_datei, erstellt_am) VALUES (?, ?, ?, ?)',
      [id, name, dbDatei, jetzt.toISOString()],
    );
  }

  /**
   * TC-DBC-07: Profil loeschen - Registry-Eintrag entfernen, Datei via
   * injizierte Loesch-Funktion entfernen. Das letzte Profil bleibt bewusst
   * bestehen (strukturierter Fehler, FA-800).
   */
  loeschen(id: string, loescheDatei: (pfad: string) => void = () => undefined): ProfilEintrag {
    const eintrag = this.profile().find((p) => p.id === id);
    if (!eintrag) {
      throw new ProfilFehler('PROFIL_UNBEKANNT', `Profil ${id} ist nicht registriert (FA-800)`);
    }
    if (this.profile().length <= 1) {
      throw new ProfilFehler(
        'LETZTES_PROFIL',
        'Das letzte Profil kann nicht geloescht werden \u2013 bitte zunaechst ein neues anlegen (FA-800)',
      );
    }
    this.app.run('DELETE FROM profile_registry WHERE id = ?', [id]);
    loescheDatei(eintrag.db_datei);
    return eintrag;
  }
}
