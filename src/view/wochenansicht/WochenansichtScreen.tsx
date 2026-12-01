/**
 * WochenansichtScreen - erster echter App-Screen (FA-202/204/214,
 * TC-UI-09-Vorbereitung). Duenne View ueber useWochenansicht (MVVM):
 * KW-Ueberschrift mit Pfeil-Navigation, 7 Tage Mo-So, Instanzen mit
 * Uhrzeit/Titel; FA-214: Kategorie-Filter-Chips - gefilterte Instanzen
 * werden ausgegraut statt entfernt und zaehlen in den Summen weiter;
 * FA-211/TC-OVR-02: 'beschaeftigt'-Konflikte rot markiert; FA-800:
 * Lade-/Kategorie-Fehler als Hinweis bzw. leere Chip-Leiste statt Absturz.
 */
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { KalenderInstanz } from '../../core/activity/ActivityRepository';
import type { KategorieZeile } from '../../core/dao/KategorieDao';
import type { ProfilEintrag } from '../../core/db/ProfilVerwaltung';
import { I18n } from '../../core/i18n/I18n';
import type { AktivitaetDetails } from '../../core/aktivitaet/AktivitaetBearbeiten';
import type { RecurrenceInput } from '../../core/dao/ActivityDao';
import type { VorlageZeile } from '../../core/vorlage/VorlagenVerwaltung';
import { useWochenansicht } from './useWochenansicht';
import type { WochenansichtLader } from './WochenansichtViewModel';
import { kategorieFarbe } from '../design/Tokens';
import {
  GESCHLECHTER,
  GUELTIGE_LEVELS,
  type ProfilDatenZeile,
} from '../../core/db/ProfilDaten';

function uhrzeit(iso: string): string {
  return iso.slice(11, 16);
}

function instanzZeile(inst: KalenderInstanz, farbe: string, onOeffnen: () => void) {
  return (
    <TouchableOpacity
      key={`${inst.aktivitaet_id}-${inst.start}`}
      testID={`instanz-tap-${inst.aktivitaet_id}-${inst.start}`}
      style={[styles.instanz, inst.konflikt_beschaeftigt && styles.konflikt, inst.gefiltert && styles.gefiltert]}
      onPress={onOeffnen}
      accessibilityLabel={`${inst.titel} ${inst.start}`}
    >
      <View
        style={[styles.instanzFarbe, { backgroundColor: farbe }]}
        testID={`instanz-farbe-${inst.aktivitaet_id}-${inst.start}`}
      />
      <Text style={styles.instanzZeit}>
        {uhrzeit(inst.start)}{'\u2013'}{uhrzeit(inst.ende)}
      </Text>
      <Text style={styles.instanzTitel}>{inst.titel}</Text>
      {inst.gefiltert ? <Text style={styles.filterHinweis}>gefiltert</Text> : null}
    </TouchableOpacity>
  );
}

export default function WochenansichtScreen({
  lader,
  startFokus,
  kategorieLader,
  profilListe,
  aktivesProfil,
  profilWechseln,
  profilUmbenennen,
  profilLoeschen,
  profilDatenLader,
  profilSpeichern,
  vorlagenLader,
  vorlageSpeichern,
  vorlageLoeschen,
  aktivitaetErstellen,
  aktivitaetBearbeiten,
  aktivitaetLoeschen,
  aktivitaetDetails,
}: {
  lader: WochenansichtLader;
  startFokus?: string;
  /** FA-214: Kategorien fuer die Filter-Chips; ohne Lader bleibt die Leiste leer. */
  kategorieLader?: () => KategorieZeile[];
  /** FA-852: Profil-Wechsel-Chips; ohne Liste bleibt die Leiste leer. */
  profilListe?: ProfilEintrag[];
  aktivesProfil?: ProfilEintrag;
  profilWechseln?: (id: string) => void;
  /** FA-100: benennt ein Profil um; liefert FA-800-Hinweis oder null bei Erfolg. */
  profilUmbenennen?: (id: string, neuerName: string) => string | null;
  /** FA-105: loescht ein Profil NACH Bestaetigung; liefert FA-800-Hinweis oder null. */
  profilLoeschen?: (id: string) => string | null;
  /** FA-101/102: laedt die Profildaten des aktiven Profils (null = noch keine Zeile, FA-800). */
  profilDatenLader?: () => ProfilDatenZeile | null;
  /** FA-208: Vorlagen-Liste fuer Verwaltung und "Aus Vorlage"-Chips (frisch je Aufruf). */
  vorlagenLader?: () => VorlageZeile[];
  /** FA-208: speichert eine Vorlage (id null = anlegen); liefert FA-800-Hinweis oder null. */
  vorlageSpeichern?: (
    id: number | null,
    entwurf: { titel: string; beschreibung?: string | null; kategorie_id: number; dauer_min: number; kcal_pro_stunde: number | null },
  ) => string | null;
  /** FA-208/801: loescht eine Vorlage; in Benutzung -> kenntlicher FA-800-Hinweis. */
  vorlageLoeschen?: (id: number) => string | null;
  /** FA-101: speichert die Profildaten; liefert FA-800-Hinweis oder null bei Erfolg. */
  profilSpeichern?: (aenderung: {
    geburtsdatum: string;
    geschlecht: string;
    gewicht_kg: number;
    groesse_cm: number | null;
    aktivitaetslevel: string;
  }) => string | null;
  /** FA-205: legt die Aktivitaet aus der Tageszelle an; liefert FA-800-Hinweis oder null. */
  aktivitaetErstellen?: (entwurf: {
    titel: string;
    start: string;
    ende: string;
    kategorie_id: number;
    /** FA-207-UI: optionale Regeln (FA-207a-d, kombinierbar). */
    wiederholungen?: RecurrenceInput[];
  }) => string | null;
  /** FA-212: bearbeitet die Serie als Ganzes; liefert FA-800-Hinweis oder null. */
  aktivitaetBearbeiten?: (
    id: string,
    aenderung: {
      titel: string;
      start: string;
      ende: string;
      kategorie_id: number;
      prioritaet?: 'beschaeftigt' | 'abwesend' | 'verfuegbar';
      beschreibung?: string | null;
      wiederholungen: RecurrenceInput[];
    },
  ) => string | null;
  /** FA-212: loescht die Serie als Ganzes; liefert FA-800-Hinweis oder null. */
  aktivitaetLoeschen?: (id: string) => string | null;
  /** FA-212: liest die Serie fuer die Dialog-Vorbefuellung. */
  aktivitaetDetails?: (id: string) => AktivitaetDetails | null;
}) {
  const {
    modell,
    hinweis,
    vorherigeWoche,
    naechsteWoche,
    setzeKategorieFilter,
    aktiveKategorieId,
  } = useWochenansicht(lader, startFokus);
  const i18n = useMemo(() => new I18n(), []);

  // FA-800: Kategorie-Fehler (z. B. DB-Problem) -> leere Chip-Leiste statt Absturz.
  const [kategorien, setKategorien] = useState<KategorieZeile[] | null>(null);
  if (kategorien === null && kategorieLader) {
    try {
      setKategorien(kategorieLader());
    } catch {
      setKategorien([]);
    }
  }
  const liste = kategorien ?? [];

  // FA-100: Umbenennen-Dialog (nur aktives Profil, Daten bleiben unberuehrt).
  const [renameZiel, setRenameZiel] = useState<ProfilEintrag | null>(null);
  const [renameName, setRenameName] = useState('');
  const [renameHinweis, setRenameHinweis] = useState<string | null>(null);
  // FA-105: Loesch-Bestaetigung statt direktem Loeschen.
  const [loeschZiel, setLoeschZiel] = useState<ProfilEintrag | null>(null);
  const [loeschHinweis, setLoeschHinweis] = useState<string | null>(null);
  // FA-205: Neue-Ereignis-Maske, Datum kommt aus der angetippten Tageszelle.
  const [neuTag, setNeuTag] = useState<string | null>(null);
  const [neuTitel, setNeuTitel] = useState('');
  const [neuStart, setNeuStart] = useState('08:00');
  const [neuDauer, setNeuDauer] = useState('60');
  const [neuKategorie, setNeuKategorie] = useState<number | null>(null);
  const [neuHinweis, setNeuHinweis] = useState<string | null>(null);
  // FA-207-UI: Wiederholungs-Regeln (FA-207a-d, kombinierbar) direkt in der Neu-Maske.
  const [neuRegeln, setNeuRegeln] = useState<RecurrenceInput[]>([]);
  const [neuRegelTyp, setNeuRegelTyp] = useState<'intervall' | 'wochentage' | 'monatstag' | 'jahrstag'>('intervall');
  const [neuRegelIntervall, setNeuRegelIntervall] = useState('1');
  const [neuRegelEinheit, setNeuRegelEinheit] = useState<'stunden' | 'tage' | 'wochen' | 'monate' | 'jahre'>('wochen');
  const [neuRegelTage, setNeuRegelTage] = useState<string[]>([]);
  const [neuRegelMonatstag, setNeuRegelMonatstag] = useState('1');
  const [neuRegelJahrstag, setNeuRegelJahrstag] = useState('');
  const [neuRegelEnddatum, setNeuRegelEnddatum] = useState('');

  function renameSpeichern(): void {
    if (!renameZiel) return;
    const fehler = profilUmbenennen?.(renameZiel.id, renameName);
    if (fehler) {
      setRenameHinweis(fehler); // FA-800: Dialog bleibt offen, Entwurf erhalten
      return;
    }
    setRenameZiel(null);
    setRenameHinweis(null);
  }

  function loeschBestaetigen(): void {
    if (!loeschZiel) return;
    const fehler = profilLoeschen?.(loeschZiel.id);
    if (fehler) {
      setLoeschHinweis(fehler); // FA-800 (z. B. letztes Profil)
      return;
    }
    setLoeschZiel(null);
    setLoeschHinweis(null);
  }

  // FA-101/102: Profildaten-Editor (einsehen + aendern, FA-800-Validierung im Kern).
  const [editorOffen, setEditorOffen] = useState(false);
  const [editorLeer, setEditorLeer] = useState(false);
  const [editorGeburtsdatum, setEditorGeburtsdatum] = useState('');
  const [editorGewicht, setEditorGewicht] = useState('');
  const [editorGroesse, setEditorGroesse] = useState('');
  const [editorGeschlecht, setEditorGeschlecht] = useState('divers');
  const [editorLevel, setEditorLevel] = useState('moderat');
  const [editorHinweis, setEditorHinweis] = useState<string | null>(null);

  function editorOeffnen(): void {
    setEditorHinweis(null);
    const daten = profilDatenLader?.();
    if (daten) {
      setEditorLeer(false);
      setEditorGeburtsdatum(daten.geburtsdatum);
      setEditorGewicht(String(daten.gewicht_kg));
      setEditorGroesse(daten.groesse_cm == null ? '' : String(daten.groesse_cm));
      setEditorGeschlecht(daten.geschlecht);
      setEditorLevel(daten.aktivitaetslevel);
    } else {
      // FA-800: neu angelegtes Profil ohne profile-Zeile - kenntlich (leere Maske).
      setEditorLeer(true);
      setEditorGeburtsdatum('');
      setEditorGewicht('');
      setEditorGroesse('');
      setEditorGeschlecht('divers');
      setEditorLevel('moderat');
    }
    setEditorOffen(true);
  }

  function editorSpeichern(): void {
    const gewicht = Number(editorGewicht.replace(',', '.'));
    const groesse = editorGroesse.trim() === '' ? null : Number(editorGroesse.replace(',', '.'));
    const fehler = profilSpeichern?.({
      geburtsdatum: editorGeburtsdatum.trim(),
      geschlecht: editorGeschlecht,
      gewicht_kg: gewicht,
      groesse_cm: groesse,
      aktivitaetslevel: editorLevel,
    });
    if (fehler) {
      setEditorHinweis(fehler); // FA-800: Dialog bleibt offen, Entwurf erhalten
      return;
    }
    setEditorOffen(false);
    setEditorHinweis(null);
  }

  function neuOeffnen(datum: string): void {
    setNeuTag(datum);
    setNeuTitel('');
    setNeuStart('08:00');
    setNeuDauer('60');
    setNeuKategorie(liste[0]?.id ?? null);
    setNeuHinweis(null);
    setNeuRegeln([]); // FA-207-UI: Regel-Entwurf frisch je Oeffnen
    setNeuRegelTage([]);
    setNeuRegelEnddatum('');
    vorlageChipsLaden(); // FA-209: Chips "Aus Vorlage" frisch je Oeffnen
  }

  function neuSpeichern(): void {
    if (!neuTag) return;
    const dauer = Number.parseInt(neuDauer, 10);
    if (!Number.isFinite(dauer) || dauer <= 0) {
      setNeuHinweis(i18n.t('neu_hinweis_zeit'));
      return;
    }
    const startMin = Number.parseInt(neuStart.slice(0, 2), 10) * 60 + Number.parseInt(neuStart.slice(3, 5), 10);
    const ende = new Date(`${neuTag}T00:00:00.000Z`);
    ende.setUTCMinutes(startMin + dauer);
    const start = `${neuTag}T${neuStart}`;
    const endeIso = ende.toISOString().slice(0, 16);
    if (endeIso <= start) {
      setNeuHinweis(i18n.t('neu_hinweis_zeit'));
      return;
    }
    const fehler = aktivitaetErstellen?.({
      titel: neuTitel,
      start,
      ende: endeIso,
      kategorie_id: neuKategorie ?? 0,
      wiederholungen: neuRegeln.map((r) => ({ ...r, startdatum: neuTag })),
    });
    if (fehler) {
      setNeuHinweis(i18n.t('neu_hinweis_leer')); // FA-800: Details kommen aus dem strukturierten Fehler
      return;
    }
    setNeuTag(null);
  }

  /** FA-207-UI: Regel (FA-207a-d) der Entwurfsliste hinzufuegen; kombinierbar (FA-207). */
  function neuRegelHinzufuegen(): void {
    if (!neuTag) return;
    const intervall = Number.parseInt(neuRegelIntervall, 10);
    const regel: RecurrenceInput = {
      typ: neuRegelTyp,
      intervall: Number.isFinite(intervall) ? intervall : undefined,
      einheit: neuRegelTyp === 'intervall' ? neuRegelEinheit : undefined,
      wochentage: neuRegelTyp === 'wochentage' ? [...neuRegelTage].sort().join(',') : undefined,
      tag_im_monat: neuRegelTyp === 'monatstag' ? Number.parseInt(neuRegelMonatstag, 10) : undefined,
      tag_im_jahr: neuRegelTyp === 'jahrstag' ? neuRegelJahrstag : undefined,
      startdatum: neuTag,
      enddatum: neuRegelEnddatum.trim().length > 0 ? neuRegelEnddatum.trim() : null,
    };
    setNeuRegeln([...neuRegeln, regel]); // FA-305-Sinnbild: Entwurf bleibt erhalten
    setNeuRegelEnddatum('');
  }

  // FA-208/209: Vorlagen-Verwaltung + "Aus Vorlage"-Chips im Neu-Dialog.
  const [vorlagenOffen, setVorlagenOffen] = useState(false);
  const [vorlageListe, setVorlageListe] = useState<VorlageZeile[]>([]);
  const [vorlageHinweis, setVorlageHinweis] = useState<string | null>(null);
  const [neuVorlageTitel, setNeuVorlageTitel] = useState('');
  const [neuVorlageDauer, setNeuVorlageDauer] = useState('60');
  const [neuVorlageKcal, setNeuVorlageKcal] = useState('');
  const [neuVorlageKat, setNeuVorlageKat] = useState<number | null>(null);
  const [vorlageKcalEntwurf, setVorlageKcalEntwurf] = useState<Record<number, string>>({});

  function vorlageChipsLaden(): void {
    try {
      setVorlageListe(vorlagenLader?.() ?? []);
    } catch {
      setVorlageListe([]); // FA-800: leere Liste statt Absturz
    }
  }

  function vorlagenOeffnen(): void {
    vorlageChipsLaden();
    setNeuVorlageKat(liste[0]?.id ?? null);
    setVorlageHinweis(null);
    setVorlagenOffen(true);
  }

  /** FA-209: Werte aus der Vorlage uebernehmen; Zeitraum bleibt anpassbar. */
  function vorlageUebernehmen(v: VorlageZeile): void {
    neuOeffnen(modell?.von ?? new Date().toISOString().slice(0, 10));
    setNeuTitel(v.titel);
    setNeuDauer(String(v.dauer_min));
    setNeuKategorie(v.kategorie_id);
    setVorlagenOffen(false);
  }

  function vorlageZeileSpeichern(v: VorlageZeile): void {
    if (!vorlageSpeichern) return;
    const roh = vorlageKcalEntwurf[v.id];
    const kcal =
      roh === undefined || roh.trim().length === 0
        ? v.kcal_pro_stunde
        : Number(roh.replace(',', '.'));
    const fehler = vorlageSpeichern(v.id, {
      titel: v.titel,
      beschreibung: v.beschreibung,
      kategorie_id: v.kategorie_id,
      dauer_min: v.dauer_min,
      kcal_pro_stunde: kcal,
    });
    if (fehler) {
      setVorlageHinweis(fehler); // FA-800: Dialog bleibt offen
      return;
    }
    setVorlageHinweis(null);
    vorlageChipsLaden();
  }

  function vorlageZeileLoeschen(id: number): void {
    const fehler = vorlageLoeschen?.(id);
    if (fehler) {
      setVorlageHinweis(fehler); // FA-800: z. B. VORLAGE_IN_BENUTZUNG
      return;
    }
    setVorlageHinweis(null);
    vorlageChipsLaden();
  }

  function vorlageNeuSpeichern(): void {
    if (!vorlageSpeichern) return;
    const dauer = Number.parseInt(neuVorlageDauer, 10);
    const kcal =
      neuVorlageKcal.trim().length === 0 ? null : Number(neuVorlageKcal.replace(',', '.'));
    const fehler = vorlageSpeichern(null, {
      titel: neuVorlageTitel,
      kategorie_id: neuVorlageKat ?? 0,
      dauer_min: dauer,
      kcal_pro_stunde: kcal,
    });
    if (fehler) {
      setVorlageHinweis(fehler); // FA-800: strukturierte Fehlercodes als Hinweis
      return;
    }
    setNeuVorlageTitel('');
    setNeuVorlageDauer('60');
    setNeuVorlageKcal('');
    setVorlageHinweis(null);
    vorlageChipsLaden();
  }

  /** FA-208: aktuelle Bearbeiten-Werte als neue Vorlage sichern (kcal/h spaeter pflegbar). */
  function alsVorlageSpeichern(): void {
    if (!vorlageSpeichern) return;
    const dauer = Number.parseInt(editDauer, 10);
    const fehler = vorlageSpeichern(null, {
      titel: editTitel,
      kategorie_id: editKategorie ?? 0,
      dauer_min: dauer,
      kcal_pro_stunde: null,
    });
    if (fehler) {
      setEditHinweis(fehler); // FA-800: Dialog bleibt offen
      return;
    }
    setEditHinweis(null);
  }

  // FA-212: Serie nur als Ganzes bearbeiten - der Tap auf eine Instanz
  // oeffnet den Dialog mit den vollstaendig vorbelegten Werten; die
  // Regelmenge wird als Kopie gefuehrt und beim Speichern komplett ersetzt.
  const [editZiel, setEditZiel] = useState<{ id: string; datum: string; prioritaet: 'beschaeftigt' | 'abwesend' | 'verfuegbar'; beschreibung: string | null } | null>(null);
  const [editTitel, setEditTitel] = useState('');
  const [editStart, setEditStart] = useState('08:00');
  const [editDauer, setEditDauer] = useState('60');
  const [editKategorie, setEditKategorie] = useState<number | null>(null);
  const [editRegeln, setEditRegeln] = useState<RecurrenceInput[]>([]);
  // Entwurf einer zusaetzlichen Regel im Dialog
  const [regelTyp, setRegelTyp] = useState<'intervall' | 'wochentage' | 'monatstag' | 'jahrstag'>('intervall');
  const [regelIntervall, setRegelIntervall] = useState('1');
  const [regelEinheit, setRegelEinheit] = useState<RecurrenceInput['einheit']>('tage');
  const [regelTage, setRegelTage] = useState<string[]>([]);
  const [regelMonatstag, setRegelMonatstag] = useState('1');
  const [regelJahrstag, setRegelJahrstag] = useState('01-01');
  const [regelEnddatum, setRegelEnddatum] = useState('');
  const [editHinweis, setEditHinweis] = useState<string | null>(null);
  const [editLoeschBestaetigt, setEditLoeschBestaetigt] = useState(false);

  const WOCHENTAG_CHIPS: Array<{ kuerzel: 'Mo' | 'Di' | 'Mi' | 'Do' | 'Fr' | 'Sa' | 'So'; label: string }> = [
    { kuerzel: 'Mo', label: 'Mo' },
    { kuerzel: 'Di', label: 'Di' },
    { kuerzel: 'Mi', label: 'Mi' },
    { kuerzel: 'Do', label: 'Do' },
    { kuerzel: 'Fr', label: 'Fr' },
    { kuerzel: 'Sa', label: 'Sa' },
    { kuerzel: 'So', label: 'So' },
  ];

  function editOeffnen(id: string, instanzStart: string, titel: string, kategorieId: number, prioritaet: 'beschaeftigt' | 'abwesend' | 'verfuegbar'): void {
    const details = aktivitaetDetails?.(id);
    setEditZiel({ id, datum: instanzStart.slice(0, 10), prioritaet, beschreibung: details?.beschreibung ?? null });
    setEditTitel(titel);
    setEditStart(instanzStart.slice(11, 16));
    setEditDauer('60');
    setEditKategorie(kategorieId);
    setEditRegeln(details?.wiederholungen ?? []);
    setRegelTyp('intervall');
    setRegelIntervall('1');
    setRegelEinheit('tage');
    setRegelTage([]);
    setRegelMonatstag('1');
    setRegelJahrstag('01-01');
    setRegelEnddatum('');
    setEditHinweis(null);
    setEditLoeschBestaetigt(false);
  }

  function regelHinzufuegen(): void {
    if (!editZiel) return;
    const intervall = Number.parseInt(regelIntervall, 10);
    const regel: RecurrenceInput = {
      typ: regelTyp,
      intervall: Number.isFinite(intervall) ? intervall : undefined,
      einheit: regelTyp === 'intervall' ? regelEinheit : undefined,
      wochentage: regelTyp === 'wochentage' ? [...regelTage].sort().join(',') : undefined,
      tag_im_monat: regelTyp === 'monatstag' ? Number.parseInt(regelMonatstag, 10) : undefined,
      tag_im_jahr: regelTyp === 'jahrstag' ? regelJahrstag : undefined,
      startdatum: editZiel.datum,
      enddatum: regelEnddatum.trim().length > 0 ? regelEnddatum.trim() : null,
    };
    setEditRegeln([...editRegeln, regel]); // FA-305-Sinnbild: Entwurf bleibt erhalten, nichts geht verloren
    setRegelEnddatum('');
  }

  function editSpeichern(): void {
    if (!editZiel) return;
    const dauer = Number.parseInt(editDauer, 10);
    if (!Number.isFinite(dauer) || dauer <= 0) {
      setEditHinweis(i18n.t('neu_hinweis_zeit'));
      return;
    }
    const startMin = Number.parseInt(editStart.slice(0, 2), 10) * 60 + Number.parseInt(editStart.slice(3, 5), 10);
    const ende = new Date(`${editZiel.datum}T00:00:00.000Z`);
    ende.setUTCMinutes(startMin + dauer);
    const fehler = aktivitaetBearbeiten?.(editZiel.id, {
      titel: editTitel,
      start: `${editZiel.datum}T${editStart}`,
      ende: ende.toISOString().slice(0, 16),
      kategorie_id: editKategorie ?? 0,
      prioritaet: editZiel.prioritaet,
      beschreibung: editZiel.beschreibung,
      wiederholungen: editRegeln,
    });
    if (fehler) {
      setEditHinweis(fehler); // FA-800: Dialog bleibt offen, Entwurf erhalten
      return;
    }
    setEditZiel(null);
  }

  function editLoeschen(): void {
    if (!editZiel) return;
    if (!editLoeschBestaetigt) {
      // FA-105-Geist: Loeschen erst nach bewusster Bestaetigung (zwei Taps).
      setEditLoeschBestaetigt(true);
      return;
    }
    const fehler = aktivitaetLoeschen?.(editZiel.id);
    if (fehler) {
      setEditHinweis(fehler);
      return;
    }
    setEditZiel(null);
  }

  function regelLabel(r: RecurrenceInput): string {
    const basis = r.typ === 'intervall'
      ? `${r.intervall ?? 1} ${r.einheit ?? ''}`
      : r.typ === 'wochentage'
        ? r.wochentage ?? ''
        : r.typ === 'monatstag'
          ? `${i18n.t('edit_typ_monatstag')} ${r.tag_im_monat ?? ''}`
          : `${i18n.t('edit_typ_jahrstag')} ${r.tag_im_jahr ?? ''}`;
    return `${i18n.t(`edit_typ_${r.typ}`)}: ${basis}`;
  }

  if (hinweis || !modell) {
    return (
      <View style={styles.root}>
        <Text style={styles.titel}>LifeCompanion</Text>
        <Text style={styles.hinweis} testID="woche-hinweis">{hinweis ?? ''}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.kopf}>
        <TouchableOpacity testID="woche-zurueck" onPress={vorherigeWoche} accessibilityLabel="Vorherige Woche">
          <Text style={styles.pfeil}>{'\u2039'}</Text>
        </TouchableOpacity>
        <Text style={styles.titel}>{modell.ueberschrift}</Text>
        <TouchableOpacity testID="woche-vor" onPress={naechsteWoche} accessibilityLabel="Naechste Woche">
          <Text style={styles.pfeil}>{'\u203a'}</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.bereich}>
        {modell.von} bis {modell.bis}
        {modell.konfliktAnzahl > 0 ? `  \u00b7  ${modell.konfliktAnzahl} Konflikt(e)` : ''}
      </Text>
      {profilListe && profilListe.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsLeiste}>
          {profilListe.map((p) => {
            const aktiv = aktivesProfil?.id === p.id;
            return (
              <TouchableOpacity
                key={p.id}
                testID={`profil-chip-${p.id}`}
                style={[styles.chip, aktiv && styles.chipAktiv]}
                onPress={() => profilWechseln?.(p.id)}
                accessibilityLabel={i18n.t('profil_wechseln')}
              >
                <Text style={[styles.chipText, aktiv && styles.chipTextAktiv]}>{p.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}
      {profilListe && profilListe.length > 0 && aktivesProfil ? (
        <View style={styles.verwaltung}>
          <TouchableOpacity
            testID="vorlagen-verwalten"
            style={styles.verwaltungsButton}
            onPress={vorlagenOeffnen}
            accessibilityLabel={i18n.t('vorlagen_button')}
          >
            <Text style={styles.verwaltungsText}>{i18n.t('vorlagen_button')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="profil-bearbeiten"
            style={styles.verwaltungsButton}
            onPress={editorOeffnen}
            accessibilityLabel={i18n.t('profil_bearbeiten')}
          >
            <Text style={styles.verwaltungsText}>{i18n.t('profil_bearbeiten')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="profil-umbenennen"
            style={styles.verwaltungsButton}
            onPress={() => {
              setRenameHinweis(null);
              setRenameName(aktivesProfil.name);
              setRenameZiel(aktivesProfil);
            }}
            accessibilityLabel={i18n.t('profil_umbenennen')}
          >
            <Text style={styles.verwaltungsText}>{i18n.t('profil_umbenennen')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="profil-loeschen"
            style={styles.verwaltungsButton}
            onPress={() => {
              setLoeschHinweis(null);
              setLoeschZiel(aktivesProfil);
            }}
            accessibilityLabel={i18n.t('profil_loeschen')}
          >
            <Text style={styles.verwaltungsText}>{i18n.t('profil_loeschen')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {liste.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsLeiste}>
          <TouchableOpacity
            testID="filter-chip-alle"
            style={[styles.chip, aktiveKategorieId == null && styles.chipAktiv]}
            onPress={() => setzeKategorieFilter(undefined)}
            accessibilityLabel={i18n.t('filter_alle')}
          >
            <Text style={[styles.chipText, aktiveKategorieId == null && styles.chipTextAktiv]}>
              {i18n.t('filter_alle')}
            </Text>
          </TouchableOpacity>
          {liste.map((k) => {
            const aktiv = aktiveKategorieId === k.id;
            return (
              <TouchableOpacity
                key={k.id}
                testID={`filter-chip-${k.id}`}
                style={[styles.chip, aktiv && styles.chipAktiv]}
                onPress={() => setzeKategorieFilter(aktiv ? undefined : k.id)}
                accessibilityLabel={`${i18n.t('filter_alle')}: ${k.name}`}
              >
                <View style={[styles.chipDot, { backgroundColor: k.farbe }]} />
                <Text style={[styles.chipText, aktiv && styles.chipTextAktiv]}>{k.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}
      <ScrollView>
        {modell.tage.map((tag) => (
          <View key={tag.datum} style={styles.tag}>
            <TouchableOpacity
              testID={`tag-zelle-${tag.datum}`}
              onPress={() => neuOeffnen(tag.datum)}
              accessibilityLabel={`${i18n.t('neu_ereignis')}: ${tag.datum}`}
            >
              <Text style={styles.tagKopf}>
                {tag.wochentagLabel} {tag.datum}
                {tag.summeMin > 0 ? `  \u00b7  ${tag.summeMin} min` : ''}
              </Text>
            </TouchableOpacity>
            {tag.instanzen.length === 0 ? (
              <Text style={styles.leer}>-</Text>
            ) : (
              tag.instanzen.map((inst) =>
                instanzZeile(
                  inst,
                  // FA-901: Kategorie-Farbe sichtbar im Kalender; ohne Seed-Farbe deterministische Palette
                  kategorieFarbe(
                    kategorien?.find((k) => k.id === inst.kategorie_id)?.farbe,
                    inst.kategorie_id,
                  ),
                  () =>
                    editOeffnen(inst.aktivitaet_id, inst.start, inst.titel, inst.kategorie_id, inst.prioritaet),
                ),
              )
            )}
          </View>
        ))}
      </ScrollView>
      <Text style={styles.summe}>Gesamt: {modell.gesamtMin} min</Text>
      {renameZiel ? (
        <View style={styles.overlay}>
          <View style={styles.dialog} testID="profil-rename-dialog">
            <Text style={styles.dialogTitel}>{i18n.t('profil_umbenennen')}</Text>
            <TextInput
              testID="profil-rename-eingabe"
              style={styles.eingabe}
              value={renameName}
              onChangeText={setRenameName}
              placeholder={renameZiel.name}
              placeholderTextColor="#616161"
            />
            {renameHinweis ? <Text style={styles.fehlerText} testID="profil-rename-hinweis">{renameHinweis}</Text> : null}
            <View style={styles.dialogButtons}>
              <TouchableOpacity testID="profil-rename-speichern" style={styles.dialogButton} onPress={renameSpeichern}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_speichern')}</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="profil-rename-abbrechen" style={styles.dialogButton} onPress={() => setRenameZiel(null)}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_abbrechen')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : null}
      {editorOffen ? (
        <View style={styles.overlay} testID="profil-editor-dialog">
          <View style={styles.dialog}>
            <Text style={styles.dialogTitel}>{i18n.t('profil_editor_titel')}</Text>
            {editorLeer ? (
              <Text style={styles.fehlerText} testID="profil-editor-leer">
                {i18n.t('profil_editor_leer')}
              </Text>
            ) : null}
            <Text style={styles.dialogText}>{i18n.t('profil_geburtsdatum')}</Text>
            <TextInput
              testID="profil-editor-geburtsdatum"
              style={styles.eingabe}
              value={editorGeburtsdatum}
              onChangeText={setEditorGeburtsdatum}
              placeholder="1996-01-01"
              placeholderTextColor="#616161"
            />
            <Text style={styles.dialogText}>{i18n.t('profil_gewicht')}</Text>
            <TextInput
              testID="profil-editor-gewicht"
              style={styles.eingabe}
              value={editorGewicht}
              onChangeText={setEditorGewicht}
              placeholder="70"
              keyboardType="numbers-and-punctuation"
              placeholderTextColor="#616161"
            />
            <Text style={styles.dialogText}>{i18n.t('profil_groesse')}</Text>
            <TextInput
              testID="profil-editor-groesse"
              style={styles.eingabe}
              value={editorGroesse}
              onChangeText={setEditorGroesse}
              placeholder="175"
              keyboardType="numbers-and-punctuation"
              placeholderTextColor="#616161"
            />
            <Text style={styles.dialogText}>{i18n.t('profil_geschlecht')}</Text>
            <View style={styles.zeile}>
              {GESCHLECHTER.map((g) => (
                <TouchableOpacity
                  key={g}
                  testID={`profil-editor-geschlecht-${g}`}
                  style={[styles.chip, editorGeschlecht === g && styles.chipAktiv]}
                  onPress={() => setEditorGeschlecht(g)}
                >
                  <Text style={[styles.chipText, editorGeschlecht === g && styles.chipTextAktiv]}>
                    {i18n.t(`geschlecht_${g}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.dialogText}>{i18n.t('profil_level')}</Text>
            <View style={styles.zeile}>
              {GUELTIGE_LEVELS.map((l) => (
                <TouchableOpacity
                  key={l}
                  testID={`profil-editor-level-${l}`}
                  style={[styles.chip, editorLevel === l && styles.chipAktiv]}
                  onPress={() => setEditorLevel(l)}
                >
                  <Text style={[styles.chipText, editorLevel === l && styles.chipTextAktiv]}>
                    {i18n.t(`level_${l}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {editorHinweis ? (
              <Text style={styles.fehlerText} testID="profil-editor-hinweis">
                {editorHinweis}
              </Text>
            ) : null}
            <View style={styles.dialogButtons}>
              <TouchableOpacity
                testID="profil-editor-speichern"
                style={styles.dialogButton}
                onPress={editorSpeichern}
              >
                <Text style={styles.dialogButtonText}>{i18n.t('profil_speichern')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="profil-editor-abbrechen"
                style={styles.dialogButton}
                onPress={() => setEditorOffen(false)}
              >
                <Text style={styles.dialogButtonText}>{i18n.t('profil_abbrechen')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : null}
      {loeschZiel ? (
        <View style={styles.overlay} testID="profil-loesch-dialog">
          <View style={styles.dialog}>
            <Text style={styles.dialogTitel}>{i18n.t('profil_loeschen')}</Text>
            <Text style={styles.dialogText}>
              {loeschZiel.name} {i18n.t('profil_loesch_frage')}
            </Text>
            {loeschHinweis ? <Text style={styles.fehlerText} testID="profil-loesch-hinweis">{loeschHinweis}</Text> : null}
            <View style={styles.dialogButtons}>
              <TouchableOpacity testID="profil-loesch-ja" style={styles.dialogButton} onPress={loeschBestaetigen}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_ja')}</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="profil-loesch-nein" style={styles.dialogButton} onPress={() => setLoeschZiel(null)}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_nein')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : null}
      {neuTag != null ? (
        <View style={styles.overlay} testID="neu-ereignis-dialog">
          <ScrollView style={styles.dialogScroll} contentContainerStyle={styles.dialog}>
            <Text style={styles.dialogTitel}>
              {i18n.t('neu_ereignis')} {neuTag}
            </Text>
            <TextInput
              testID="neu-titel"
              style={styles.eingabe}
              value={neuTitel}
              onChangeText={setNeuTitel}
              placeholder={i18n.t('neu_titel')}
              placeholderTextColor="#616161"
            />
            {vorlageListe.length > 0 ? (
              <View style={styles.zeile}>
                {vorlageListe.map((v) => (
                  <TouchableOpacity
                    key={v.id}
                    testID={`vorlage-chip-${v.id}`}
                    style={styles.chip}
                    onPress={() => {
                      setNeuTitel(v.titel);
                      setNeuDauer(String(v.dauer_min));
                      setNeuKategorie(v.kategorie_id);
                    }}
                  >
                    <Text style={styles.chipText}>{v.titel}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
            <View style={styles.zeile}>
              <TextInput
                testID="neu-start"
                style={[styles.eingabe, styles.eingabeHalb]}
                value={neuStart}
                onChangeText={setNeuStart}
                placeholder={i18n.t('neu_start')}
                placeholderTextColor="#616161"
              />
              <TextInput
                testID="neu-dauer"
                style={[styles.eingabe, styles.eingabeHalb]}
                value={neuDauer}
                onChangeText={setNeuDauer}
                keyboardType="numeric"
                placeholder={i18n.t('neu_dauer')}
                placeholderTextColor="#616161"
              />
            </View>
            <View style={styles.zeile}>
              {liste.map((k) => {
                const aktiv = neuKategorie === k.id;
                return (
                  <TouchableOpacity
                    key={k.id}
                    testID={`neu-kat-${k.id}`}
                    style={[styles.chip, aktiv && styles.chipAktiv]}
                    onPress={() => setNeuKategorie(k.id)}
                  >
                    <View style={[styles.chipDot, { backgroundColor: k.farbe }]} />
                    <Text style={[styles.chipText, aktiv && styles.chipTextAktiv]}>{k.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.dialogTitel}>{i18n.t('edit_typ')}</Text>
            {neuRegeln.length > 0 ? (
              <View style={styles.zeile}>
                {neuRegeln.map((r, index) => (
                  <TouchableOpacity
                    key={`${r.typ}-${index}`}
                    testID={`neu-regel-weg-${index}`}
                    style={[styles.chip, styles.chipAktiv]}
                    onPress={() => setNeuRegeln(neuRegeln.filter((_, i) => i !== index))}
                    accessibilityLabel={i18n.t('edit_regel_weg')}
                  >
                    <Text style={styles.chipTextAktiv}>{regelLabel(r)} {'\u00d7'}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={styles.dialogText}>{i18n.t('edit_typ_keine')}</Text>
            )}
            <View style={styles.zeile}>
              {(['intervall', 'wochentage', 'monatstag', 'jahrstag'] as const).map((t) => (
                <TouchableOpacity
                  key={t}
                  testID={`neu-typ-${t}`}
                  style={[styles.chip, neuRegelTyp === t && styles.chipAktiv]}
                  onPress={() => setNeuRegelTyp(t)}
                >
                  <Text style={[styles.chipText, neuRegelTyp === t && styles.chipTextAktiv]}>
                    {i18n.t(`edit_typ_${t}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {neuRegelTyp === 'intervall' ? (
              <View style={styles.zeile}>
                <TextInput
                  testID="neu-intervall"
                  style={[styles.eingabe, styles.eingabeHalb]}
                  value={neuRegelIntervall}
                  onChangeText={setNeuRegelIntervall}
                  keyboardType="numeric"
                  placeholder={i18n.t('edit_intervall')}
                  placeholderTextColor="#616161"
                />
                <View style={styles.zeile}>
                  {(['stunden', 'tage', 'wochen', 'monate', 'jahre'] as const).map((e) => (
                    <TouchableOpacity
                      key={e}
                      testID={`neu-einheit-${e}`}
                      style={[styles.chip, neuRegelEinheit === e && styles.chipAktiv]}
                      onPress={() => setNeuRegelEinheit(e)}
                    >
                      <Text style={[styles.chipText, neuRegelEinheit === e && styles.chipTextAktiv]}>
                        {i18n.t(`edit_einheit_${e}`)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}
            {neuRegelTyp === 'wochentage' ? (
              <View style={styles.zeile}>
                {WOCHENTAG_CHIPS.map((w) => {
                  const aktiv = neuRegelTage.includes(w.kuerzel);
                  return (
                    <TouchableOpacity
                      key={w.kuerzel}
                      testID={`neu-wt-${w.kuerzel}`}
                      style={[styles.chip, aktiv && styles.chipAktiv]}
                      onPress={() =>
                        setNeuRegelTage(aktiv ? neuRegelTage.filter((t) => t !== w.kuerzel) : [...neuRegelTage, w.kuerzel])
                      }
                    >
                      <Text style={[styles.chipText, aktiv && styles.chipTextAktiv]}>{w.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
            {neuRegelTyp === 'monatstag' ? (
              <TextInput
                testID="neu-monatstag"
                style={styles.eingabe}
                value={neuRegelMonatstag}
                onChangeText={setNeuRegelMonatstag}
                keyboardType="numeric"
                placeholder={i18n.t('edit_tag_im_monat')}
                placeholderTextColor="#616161"
              />
            ) : null}
            {neuRegelTyp === 'jahrstag' ? (
              <TextInput
                testID="neu-jahrstag"
                style={styles.eingabe}
                value={neuRegelJahrstag}
                onChangeText={setNeuRegelJahrstag}
                placeholder={i18n.t('edit_tag_im_jahr')}
                placeholderTextColor="#616161"
              />
            ) : null}
            <TextInput
              testID="neu-enddatum"
              style={styles.eingabe}
              value={neuRegelEnddatum}
              onChangeText={setNeuRegelEnddatum}
              placeholder={i18n.t('edit_enddatum')}
              placeholderTextColor="#616161"
            />
            <TouchableOpacity testID="neu-regel-hinzu" style={styles.dialogButton} onPress={neuRegelHinzufuegen}>
              <Text style={styles.dialogButtonText}>{i18n.t('edit_regel_hinzu')}</Text>
            </TouchableOpacity>
            {neuHinweis ? <Text style={styles.fehlerText} testID="neu-hinweis">{neuHinweis}</Text> : null}
            <View style={styles.dialogButtons}>
              <TouchableOpacity testID="neu-speichern" style={styles.dialogButton} onPress={neuSpeichern}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_speichern')}</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="neu-abbrechen" style={styles.dialogButton} onPress={() => setNeuTag(null)}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_abbrechen')}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      ) : null}
      {vorlagenOffen ? (
        <View style={styles.overlay} testID="vorlagen-dialog">
          <ScrollView style={styles.dialogScroll} contentContainerStyle={styles.dialog}>
            <Text style={styles.dialogTitel}>{i18n.t('vorlagen_titel')}</Text>
            {vorlageListe.map((v) => (
              <View key={v.id} style={styles.vorlageZeile}>
                <TouchableOpacity
                  testID={`vorlage-verwenden-${v.id}`}
                  style={styles.vorlageChip}
                  onPress={() => vorlageUebernehmen(v)}
                >
                  <Text style={styles.vorlageName}>{v.titel}</Text>
                  <Text style={styles.vorlageMeta}>
                    {v.dauer_min} min{' \u00b7 '}
                    {v.kcal_pro_stunde != null
                      ? `${v.kcal_pro_stunde} kcal/h`
                      : i18n.t('vorlage_ohne_kcal')}
                  </Text>
                </TouchableOpacity>
                <TextInput
                  testID={`vorlage-kcal-${v.id}`}
                  style={[styles.eingabe, styles.eingabeKlein]}
                  value={vorlageKcalEntwurf[v.id] ?? (v.kcal_pro_stunde != null ? String(v.kcal_pro_stunde) : '')}
                  onChangeText={(t) => setVorlageKcalEntwurf({ ...vorlageKcalEntwurf, [v.id]: t })}
                  keyboardType="numeric"
                  placeholder={i18n.t('vorlage_kcal_platzhalter')}
                  placeholderTextColor="#616161"
                />
                <View style={styles.dialogButtons}>
                  <TouchableOpacity
                    testID={`vorlage-speichern-${v.id}`}
                    style={styles.dialogButton}
                    onPress={() => vorlageZeileSpeichern(v)}
                  >
                    <Text style={styles.dialogButtonText}>{i18n.t('profil_speichern')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID={`vorlage-loeschen-${v.id}`}
                    style={styles.dialogButton}
                    onPress={() => vorlageZeileLoeschen(v.id)}
                  >
                    <Text style={styles.dialogButtonText}>{i18n.t('edit_loeschen')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
            <Text style={styles.dialogText}>{i18n.t('vorlage_neu')}</Text>
            <TextInput
              testID="vorlage-neu-titel"
              style={styles.eingabe}
              value={neuVorlageTitel}
              onChangeText={setNeuVorlageTitel}
              placeholder={i18n.t('neu_titel')}
              placeholderTextColor="#616161"
            />
            <View style={styles.zeile}>
              <TextInput
                testID="vorlage-neu-dauer"
                style={[styles.eingabe, styles.eingabeHalb]}
                value={neuVorlageDauer}
                onChangeText={setNeuVorlageDauer}
                keyboardType="numeric"
                placeholder={i18n.t('neu_dauer')}
                placeholderTextColor="#616161"
              />
              <TextInput
                testID="vorlage-neu-kcal"
                style={[styles.eingabe, styles.eingabeHalb]}
                value={neuVorlageKcal}
                onChangeText={setNeuVorlageKcal}
                keyboardType="numeric"
                placeholder={i18n.t('vorlage_kcal_platzhalter')}
                placeholderTextColor="#616161"
              />
            </View>
            <View style={styles.zeile}>
              {liste.map((k) => {
                const aktiv = neuVorlageKat === k.id;
                return (
                  <TouchableOpacity
                    key={k.id}
                    testID={`vorlage-neu-kat-${k.id}`}
                    style={[styles.chip, aktiv && styles.chipAktiv]}
                    onPress={() => setNeuVorlageKat(k.id)}
                  >
                    <View style={[styles.chipDot, { backgroundColor: k.farbe }]} />
                    <Text style={[styles.chipText, aktiv && styles.chipTextAktiv]}>{k.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {vorlageHinweis ? <Text style={styles.fehlerText} testID="vorlage-hinweis">{vorlageHinweis}</Text> : null}
            <View style={styles.dialogButtons}>
              <TouchableOpacity testID="vorlage-neu-speichern" style={styles.dialogButton} onPress={vorlageNeuSpeichern}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_speichern')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="vorlagen-schliessen"
                style={styles.dialogButton}
                onPress={() => setVorlagenOffen(false)}
              >
                <Text style={styles.dialogButtonText}>{i18n.t('profil_abbrechen')}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      ) : null}
      {editZiel ? (
        <View style={styles.overlay} testID="edit-ereignis-dialog">
          <ScrollView style={styles.dialogScroll} contentContainerStyle={styles.dialog}>
            <Text style={styles.dialogTitel}>{i18n.t('edit_ereignis')}</Text>
            <Text style={styles.dialogText}>{i18n.t('edit_serie_hinweis')}</Text>
            <TextInput
              testID="edit-titel"
              style={styles.eingabe}
              value={editTitel}
              onChangeText={setEditTitel}
              placeholder={i18n.t('neu_titel')}
              placeholderTextColor="#616161"
            />
            <View style={styles.zeile}>
              <TextInput
                testID="edit-start"
                style={[styles.eingabe, styles.eingabeHalb]}
                value={editStart}
                onChangeText={setEditStart}
                placeholder={i18n.t('neu_start')}
                placeholderTextColor="#616161"
              />
              <TextInput
                testID="edit-dauer"
                style={[styles.eingabe, styles.eingabeHalb]}
                value={editDauer}
                onChangeText={setEditDauer}
                keyboardType="numeric"
                placeholder={i18n.t('neu_dauer')}
                placeholderTextColor="#616161"
              />
            </View>
            <View style={styles.zeile}>
              {liste.map((k) => {
                const aktiv = editKategorie === k.id;
                return (
                  <TouchableOpacity
                    key={k.id}
                    testID={`edit-kat-${k.id}`}
                    style={[styles.chip, aktiv && styles.chipAktiv]}
                    onPress={() => setEditKategorie(k.id)}
                  >
                    <View style={[styles.chipDot, { backgroundColor: k.farbe }]} />
                    <Text style={[styles.chipText, aktiv && styles.chipTextAktiv]}>{k.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.dialogTitel}>{i18n.t('edit_typ')}</Text>
            {editRegeln.length > 0 ? (
              <View style={styles.zeile}>
                {editRegeln.map((r, index) => (
                  <TouchableOpacity
                    key={`${r.typ}-${index}`}
                    testID={`edit-regel-weg-${index}`}
                    style={[styles.chip, styles.chipAktiv]}
                    onPress={() => setEditRegeln(editRegeln.filter((_, i) => i !== index))}
                    accessibilityLabel={i18n.t('edit_regel_weg')}
                  >
                    <Text style={styles.chipTextAktiv}>{regelLabel(r)} {'\u00d7'}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={styles.dialogText}>{i18n.t('edit_typ_keine')}</Text>
            )}
            <View style={styles.zeile}>
              {(['intervall', 'wochentage', 'monatstag', 'jahrstag'] as const).map((t) => (
                <TouchableOpacity
                  key={t}
                  testID={`edit-typ-${t}`}
                  style={[styles.chip, regelTyp === t && styles.chipAktiv]}
                  onPress={() => setRegelTyp(t)}
                >
                  <Text style={[styles.chipText, regelTyp === t && styles.chipTextAktiv]}>
                    {i18n.t(`edit_typ_${t}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {regelTyp === 'intervall' ? (
              <View style={styles.zeile}>
                <TextInput
                  testID="edit-intervall"
                  style={[styles.eingabe, styles.eingabeHalb]}
                  value={regelIntervall}
                  onChangeText={setRegelIntervall}
                  keyboardType="numeric"
                  placeholder={i18n.t('edit_intervall')}
                  placeholderTextColor="#616161"
                />
                <View style={styles.zeile}>
                  {(['stunden', 'tage', 'wochen', 'monate', 'jahre'] as const).map((e) => (
                    <TouchableOpacity
                      key={e}
                      testID={`edit-einheit-${e}`}
                      style={[styles.chip, regelEinheit === e && styles.chipAktiv]}
                      onPress={() => setRegelEinheit(e)}
                    >
                      <Text style={[styles.chipText, regelEinheit === e && styles.chipTextAktiv]}>
                        {i18n.t(`edit_einheit_${e}`)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}
            {regelTyp === 'wochentage' ? (
              <View style={styles.zeile}>
                {WOCHENTAG_CHIPS.map((w) => {
                  const aktiv = regelTage.includes(w.kuerzel);
                  return (
                    <TouchableOpacity
                      key={w.kuerzel}
                      testID={`edit-wt-${w.kuerzel}`}
                      style={[styles.chip, aktiv && styles.chipAktiv]}
                      onPress={() =>
                        setRegelTage(aktiv ? regelTage.filter((t) => t !== w.kuerzel) : [...regelTage, w.kuerzel])
                      }
                    >
                      <Text style={[styles.chipText, aktiv && styles.chipTextAktiv]}>{w.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
            {regelTyp === 'monatstag' ? (
              <TextInput
                testID="edit-monatstag"
                style={styles.eingabe}
                value={regelMonatstag}
                onChangeText={setRegelMonatstag}
                keyboardType="numeric"
                placeholder={i18n.t('edit_tag_im_monat')}
                placeholderTextColor="#616161"
              />
            ) : null}
            {regelTyp === 'jahrstag' ? (
              <TextInput
                testID="edit-jahrstag"
                style={styles.eingabe}
                value={regelJahrstag}
                onChangeText={setRegelJahrstag}
                placeholder={i18n.t('edit_tag_im_jahr')}
                placeholderTextColor="#616161"
              />
            ) : null}
            <TextInput
              testID="edit-enddatum"
              style={styles.eingabe}
              value={regelEnddatum}
              onChangeText={setRegelEnddatum}
              placeholder={i18n.t('edit_enddatum')}
              placeholderTextColor="#616161"
            />
            <TouchableOpacity testID="edit-regel-hinzu" style={styles.dialogButton} onPress={regelHinzufuegen}>
              <Text style={styles.dialogButtonText}>{i18n.t('edit_regel_hinzu')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="edit-als-vorlage"
              style={styles.dialogButton}
              onPress={alsVorlageSpeichern}
            >
              <Text style={styles.dialogButtonText}>{i18n.t('vorlage_als_speichern')}</Text>
            </TouchableOpacity>
            {editHinweis ? <Text style={styles.fehlerText} testID="edit-hinweis">{editHinweis}</Text> : null}
            <View style={styles.dialogButtons}>
              <TouchableOpacity
                testID="edit-speichern"
                style={styles.dialogButton}
                onPress={editSpeichern}
              >
                <Text style={styles.dialogButtonText}>{i18n.t('profil_speichern')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="edit-loeschen"
                style={styles.dialogButton}
                onPress={editLoeschen}
              >
                <Text style={styles.dialogButtonText}>
                  {editLoeschBestaetigt ? i18n.t('edit_loesch_frage') : i18n.t('edit_loeschen')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="edit-abbrechen"
                style={styles.dialogButton}
                onPress={() => setEditZiel(null)}
              >
                <Text style={styles.dialogButtonText}>{i18n.t('profil_abbrechen')}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', paddingTop: 8, paddingHorizontal: 12 },
  kopf: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titel: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  pfeil: { color: '#FFFFFF', fontSize: 28, paddingHorizontal: 16 },
  bereich: { color: '#9E9E9E', marginTop: 4, marginBottom: 8 },
  chipsLeiste: { flexGrow: 0, marginBottom: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E1E1E',
    borderRadius: 16,
    paddingVertical: 4,
    paddingHorizontal: 12,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#424242',
  },
  chipAktiv: { borderColor: '#4CAF50', backgroundColor: '#1B2E1B' },
  chipDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  chipText: { color: '#BDBDBD', fontSize: 12 },
  chipTextAktiv: { color: '#FFFFFF', fontWeight: '600' },
  tag: { marginBottom: 12 },
  tagKopf: { color: '#BDBDBD', fontWeight: '600', marginBottom: 4 },
  leer: { color: '#616161' },
  instanz: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E1E1E',
    borderRadius: 6,
    padding: 8,
    marginBottom: 4,
    minHeight: 48,
  },
  // FA-901: Kategorie-Farbe als klarer Punkt vor der Instanz
  instanzFarbe: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  konflikt: { borderLeftWidth: 3, borderLeftColor: '#F44336' },
  gefiltert: { opacity: 0.4 },
  instanzZeit: { color: '#9E9E9E', fontSize: 12, marginRight: 8 },
  instanzTitel: { color: '#FFFFFF', fontSize: 14 },
  filterHinweis: { color: '#757575', fontSize: 11 },
  summe: { color: '#BDBDBD', paddingVertical: 8 },
  hinweis: { color: '#FFB74D', marginTop: 12 },
  verwaltung: { flexDirection: 'row', marginBottom: 8 },
  verwaltungsButton: {
    backgroundColor: '#1E1E1E',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#424242',
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginRight: 8,
  },
  verwaltungsText: { color: '#BDBDBD', fontSize: 12 },
  zeile: { flexDirection: 'row', flexWrap: 'wrap' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  dialogScroll: { width: '100%', maxWidth: 420 },
  dialog: {
    backgroundColor: '#1E1E1E',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 24,
    width: '100%',
    maxWidth: 420,
  },
  dialogTitel: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', marginBottom: 12 },
  dialogText: { color: '#BDBDBD', marginBottom: 12 },
  eingabe: {
    borderWidth: 1,
    borderColor: '#424242',
    borderRadius: 6,
    color: '#FFFFFF',
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginBottom: 10,
  },
  eingabeHalb: { flex: 1, marginRight: 8 },
  eingabeKlein: { minWidth: 90, maxWidth: 120 },
  vorlageZeile: {
    borderWidth: 1,
    borderColor: '#2A2A2A',
    borderRadius: 6,
    padding: 8,
    marginBottom: 8,
  },
  vorlageChip: { marginBottom: 6 },
  vorlageName: { color: '#FFFFFF', fontWeight: '600' },
  vorlageMeta: { color: '#BDBDBD', fontSize: 12 },
  dialogButtons: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4 },
  dialogButton: {
    backgroundColor: '#2E2E2E',
    borderRadius: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginLeft: 8,
  },
  dialogButtonText: { color: '#FFFFFF', fontSize: 13 },
  fehlerText: { color: '#FFB74D', marginBottom: 10, fontSize: 12 },
});
