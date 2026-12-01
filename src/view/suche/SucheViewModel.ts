/**
 * SucheViewModel (FA-501..507, MVVM): duenne ViewModel-Schicht ueber der
 * Suche/Commit-Kernlogik. Reines TypeScript (mit Vitest pruefbar):
 * - Einwilligung pro Provider lesen/setzen (FA-507, provider_consent in app.db),
 * - Suche ueber den BackendClient; ohne Backend (null) bzw. gescheitertem
 *   Handshake wird FA-800 als Hinweis gemeldet (app_ohne_backend), nie ein
 *   Absturz - die App bleibt voll nutzbar,
 * - Commit durch den Nutzer (FA-503): Draft -> Zutat in der AKTIVEN Profil-DB;
 *   der Profil-Treiber wird je Aufruf frisch aufgeloest (FA-852/FA-800),
 * - E7-Rezept-Suche: RecipeDraft -> Rezept-Anlegen-Entwurf (FA-503, FA-305),
 *   Uebernahme in die Maske durch den Nutzer (Handover via App),
 * - FA-800-Mapping: SucheFehler/BackendFehler/HandshakeFehler -> i18n-Texte.
 */
import { I18n } from '../../core/i18n/I18n';
import {
  einwilligungSetzen,
  einwilligungVon,
  einwilligungZurueckziehen,
  commitZutat,
  sucheZutaten,
  SucheFehler,
} from '../../core/suche/SucheCommit';
import { BackendClient, BackendFehler, HandshakeFehler } from '../../backend/client/BackendClient';
import { BarcodeFehler, eanPruefen, lookupBarcode, zutatLokal } from '../../core/suche/BarcodeLookup';
import type { DbDriver } from '../../core/db/driver';
import type { ProviderId, SearchResult } from '../../backend/proxy/types';
import { sucheRezepte, draftZuRezeptEntwurf, type RezeptEntwurfAusDraft } from '../../core/suche/RezeptSuche';

export interface SucheErgebnis {
  treffer: SearchResult[];
  hinweis: string | null;
}

export interface CommitErgebnis {
  zutat_id: string | null;
  hinweis: string | null;
}

/** FA-410: Ergebnis des Barcode-Lookups (lokal = bereits vorhandene Zutat). */
export interface BarcodeErgebnis extends SucheErgebnis {
  lokal: { id: string; name: string } | null;
}

export class SucheViewModel {
  constructor(
    private readonly client: BackendClient | null,
    private readonly appDb: DbDriver,
    private readonly profilDb: () => DbDriver,
    private readonly i18n: I18n = new I18n(),
  ) {}

  /** FA-507: true = Einwilligung liegt vor (einmalig, Zeitstempel gesetzt). */
  einwilligung(provider: ProviderId): boolean {
    return einwilligungVon(this.appDb, provider) != null;
  }

  /** FA-507: Toggle einer Einwilligung (Setzen oder Widerruf). */
  einwilligungSetzen(provider: ProviderId, granted: boolean): void {
    if (granted) {
      einwilligungSetzen(this.appDb, provider);
    } else {
      einwilligungZurueckziehen(this.appDb, provider);
    }
  }

  /**
   * Externe Zutaten-Suche (E6). Handshake wird bei Bedarf nachgeholt
   * (FA-506); Fehler landen als FA-800-Hinweis statt Absturz.
   */
  async suche(begriff: string, provider: ProviderId): Promise<SucheErgebnis> {
    try {
      if (this.client && this.client.zustand !== 'verbunden') {
        await this.client.handshake();
      }
      const treffer = await sucheZutaten(this.client, begriff, provider);
      return { treffer, hinweis: null };
    } catch (e) {
      return { treffer: [], hinweis: this.hinweisZuFehler(e) };
    }
  }

  /** FA-503: Uebernehmen eines Treffers -> Zutat in der aktiven Profil-DB. */
  /**
   * FA-410: Barcode-Lookup (E8, Standard-Provider openfoodfacts FA-502).
   * Format-/Pruefziffernkontrolle lokal (EAN-8/UPC-A/EAN-13), dann lokale
   * Zutat pruefen (bereits vorhanden -> Hinweis statt Duplikat, offline
   * FA-800-sicher), sonst Provider-Lookup; 404 NOT_FOUND -> keine Treffer,
   * kein Fehler (FA-503). Der Commit bleibt beim Nutzer (FA-304/FA-503).
   */
  async barcodeSuchen(code: string): Promise<BarcodeErgebnis> {
    const trimmed = code.trim();
    if (!eanPruefen(trimmed)) {
      return { treffer: [], lokal: null, hinweis: this.i18n.t('fehler_barcode_ungueltig') };
    }
    const lokal = zutatLokal(this.profilDb(), trimmed);
    if (lokal) return { treffer: [], lokal, hinweis: null };
    try {
      if (this.client && this.client.zustand !== 'verbunden') {
        await this.client.handshake();
      }
      const treffer = await lookupBarcode(this.client, trimmed);
      return { treffer: treffer ? [treffer] : [], lokal: null, hinweis: null };
    } catch (e) {
      return { treffer: [], lokal: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  committen(treffer: SearchResult): CommitErgebnis {
    try {
      return { zutat_id: commitZutat(this.profilDb(), treffer), hinweis: null };
    } catch (e) {
      return { zutat_id: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  /**
   * E7 (FA-501..505): externe Rezept-Suche. Handshake bei Bedarf; Fehler als
   * FA-800-Hinweis statt Absturz (gleiches Mapping wie die Zutaten-Suche).
   */
  async sucheRezepte(begriff: string, provider: ProviderId): Promise<SucheErgebnis> {
    try {
      if (this.client && this.client.zustand !== 'verbunden') {
        await this.client.handshake();
      }
      const treffer = await sucheRezepte(this.client, begriff, provider);
      return { treffer, hinweis: null };
    } catch (e) {
      return { treffer: [], hinweis: this.hinweisZuFehler(e) };
    }
  }

  /**
   * FA-503/FA-305: RecipeDraft in den Rezept-Anlegen-Entwurf ueberfuehren
   * (Zutaten werden lokal case-insensitiv aufgeloest; offene Zeilen bleiben
   * kenntlich). FA-800: Fehler als Hinweis statt Absturz.
   */
  zuRezeptEntwurf(treffer: SearchResult): { entwurf: RezeptEntwurfAusDraft | null; hinweis: string | null } {
    try {
      const zutaten = this.profilDb().all<{ id: string; name: string }>(
        'SELECT id, name FROM ingredient',
      );
      return { entwurf: draftZuRezeptEntwurf(treffer, zutaten), hinweis: null };
    } catch (e) {
      return { entwurf: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  private hinweisZuFehler(e: unknown): string {
    if (e instanceof SucheFehler) {
      switch (e.code) {
        case 'BEGRIFF_KURZ':
          return this.i18n.t('fehler_suche_begriff');
        case 'KEIN_BACKEND':
          return this.i18n.t('fehler_suche_offline');
        case 'DRAFT_UNGUELTIG':
          return this.i18n.t('fehler_suche_allgemein');
      }
    }
    if (e instanceof BarcodeFehler) {
      switch (e.code) {
        case 'KEIN_BACKEND':
          return this.i18n.t('fehler_suche_offline');
        case 'UNGUELTIG':
          return this.i18n.t('fehler_barcode_ungueltig');
      }
    }
    if (e instanceof BackendFehler) {
      switch (e.code) {
        case 'CONSENT_REQUIRED':
          return this.i18n.t('fehler_suche_consent');
        case 'CONSENT_REVOKED':
          return this.i18n.t('fehler_suche_revoked');
        case 'PROVIDER_DISABLED':
        case 'PROVIDER_UNAVAILABLE':
        case 'PARSE_FAILED':
        case 'OFFLINE':
        case 'TIMEOUT':
        case 'RATE_LIMITED':
        case 'HANDSHAKE_FAILED':
          return this.i18n.t('fehler_suche_offline');
        default:
          return this.i18n.t('fehler_suche_allgemein');
      }
    }
    if (e instanceof HandshakeFehler) {
      return this.i18n.t('fehler_suche_offline');
    }
    return this.i18n.t('fehler_suche_allgemein');
  }
}
