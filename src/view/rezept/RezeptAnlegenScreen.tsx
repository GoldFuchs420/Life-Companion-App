/**
 * RezeptAnlegenScreen (FA-301/302/305, FA-340): Grunddaten (Titel, Typ-Chips),
 * Zubereitungsschritte und Zutatenzeilen erfassen; FA-305-Loop prueft Zeile
 * fuer Zeile auf das Pflichtkern-Profil (FA-340) - Pausieren/Abbrechen behaelt
 * den Zwischenstand, Speichern bleibt moeglich und meldet Luecken kenntlich
 * (FA-341/FA-800). Design dunkel wie die anderen Screens.
 */
import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { DbDriver } from '../../core/db/driver';
import { I18n } from '../../core/i18n/I18n';
import { useRezeptAnlegen, type ZeilenEntwurf } from './useRezeptAnlegen';
import type { RezeptEntwurfAusDraft } from '../../core/suche/RezeptSuche';

const EINHEITEN: ZeilenEntwurf['einheit'][] = ['g', 'kg', 'ml', 'l', 'TL', 'EL', 'prise', 'tasse_150', 'tasse_250', 'tasse_330', 'stueck'];

export default function RezeptAnlegenScreen({
  db,
  vorbelegung,
  i18n = new I18n(),
}: {
  db: DbDriver;
  /** E7/FA-503: Vorbelegung aus der Rezept-Suche (RecipeDraft-Entwurf). */
  vorbelegung?: RezeptEntwurfAusDraft | null;
  i18n?: I18n;
}) {
  const {
    typen,
    titel,
    setTitel,
    typ,
    setTyp,
    schritte,
    fuegeSchrittHinzu,
    zeilen,
    fuegeZeileHinzu,
    entferneZeile,
    zutaten,
    pruefung,
    luecken,
    hinweis,
    gespeichertId,
    vorbelegungHinweise,
    pruefen,
    speichern,
  } = useRezeptAnlegen(db, i18n, vorbelegung);

  const [schrittText, setSchrittText] = useState('');
  const [schrittDauer, setSchrittDauer] = useState('');
  const [zutatId, setZutatId] = useState<string>('');
  const [mengeText, setMengeText] = useState('');
  const [einheit, setEinheit] = useState<ZeilenEntwurf['einheit']>('g');

  return (
    <View style={styles.root}>
      <Text style={styles.titel}>{i18n.t('rezept_anlegen')}</Text>
      {hinweis ? <Text style={styles.hinweis}>{hinweis}</Text> : null}
      {gespeichertId ? (
        <Text style={styles.erfolg}>{i18n.t('rezept_gespeichert')} ({gespeichertId.slice(0, 8)})</Text>
      ) : null}
      {vorbelegungHinweise.map((h, i) => (
        <Text key={i} style={styles.hinweis}>
          {h}
        </Text>
      ))}

      <Text style={styles.label}>{i18n.t('rezept_titel')}</Text>
      <TextInput
        style={styles.eingabe}
        testID="rezept-titel"
        value={titel}
        onChangeText={setTitel}
        placeholder={i18n.t('rezept_titel')}
        placeholderTextColor="#616161"
      />
      <View style={styles.zeile}>
        {typen.map((t) => (
          <TouchableOpacity
            key={t}
            testID={`rezept-typ-${t}`}
            style={[styles.chip, typ === t && styles.chipAktiv]}
            onPress={() => setTyp(t)}
          >
            <Text style={[styles.chipText, typ === t && styles.chipTextAktiv]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.bereich}>{i18n.t('rezept_schritte')}</Text>
      {schritte.map((s, i) => (
        <Text key={i} style={styles.zeilenWert}>
          {'\u2013'} {s.titel} ({s.dauerText || '0'} min)
        </Text>
      ))}
      <View style={styles.zeile}>
        <TextInput
          style={styles.eingabe}
          testID="rezept-schritt-titel"
          value={schrittText}
          onChangeText={setSchrittText}
          placeholder={i18n.t('rezept_schritt_titel')}
          placeholderTextColor="#616161"
        />
        <TextInput
          style={styles.eingabe}
          testID="rezept-schritt-dauer"
          value={schrittDauer}
          onChangeText={setSchrittDauer}
          placeholder="min"
          placeholderTextColor="#616161"
          keyboardType="number-pad"
        />
        <TouchableOpacity
          style={styles.knopf}
          testID="rezept-schritt-hinzu"
          onPress={() => {
            if (schrittText.trim().length === 0) return;
            fuegeSchrittHinzu(schrittText.trim(), schrittDauer);
            setSchrittText('');
            setSchrittDauer('');
          }}
        >
          <Text style={styles.knopfText}>+</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.bereich}>{i18n.t('rezept_zutaten')}</Text>
      {zeilen.map((z, i) => (
        <View key={i} style={styles.zeile}>
          <Text style={styles.zeilenWert}>
            {z.name} - {z.mengeText} {z.einheit}
          </Text>
          <TouchableOpacity style={styles.kleinKnopf} testID={`rezept-zeile-loeschen-${i}`} onPress={() => entferneZeile(i)}>
            <Text style={styles.kleinKnopfText}>{i18n.t('rezept_zeile_loeschen')}</Text>
          </TouchableOpacity>
        </View>
      ))}
      <View style={styles.zeile}>
        {zutaten.slice(0, 6).map((z) => (
          <TouchableOpacity
            key={z.id}
            testID={`rezept-zutat-${z.id}`}
            style={[styles.chip, zutatId === z.id && styles.chipAktiv]}
            onPress={() => setZutatId(z.id)}
          >
            <Text style={[styles.chipText, zutatId === z.id && styles.chipTextAktiv]}>{z.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.zeile}>
        <TextInput
          style={styles.eingabe}
          testID="rezept-menge"
          value={mengeText}
          onChangeText={setMengeText}
          placeholder={i18n.t('rezept_menge')}
          placeholderTextColor="#616161"
          keyboardType="decimal-pad"
        />
        {EINHEITEN.map((e) => (
          <TouchableOpacity
            key={e}
            testID={`rezept-einheit-${e}`}
            style={[styles.chip, einheit === e && styles.chipAktiv]}
            onPress={() => setEinheit(e)}
          >
            <Text style={[styles.chipText, einheit === e && styles.chipTextAktiv]}>{e}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          style={styles.knopf}
          testID="rezept-zeile-hinzu"
          onPress={() => {
            const zutat = zutaten.find((z) => z.id === zutatId);
            if (!zutat || mengeText.trim().length === 0) return;
            fuegeZeileHinzu({ ingredient_id: zutat.id, name: zutat.name, mengeText, einheit });
            setMengeText('');
            setZutatId('');
          }}
        >
          <Text style={styles.knopfText}>+</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.zeile}>
        <TouchableOpacity style={styles.knopf} testID="rezept-pruefen" onPress={pruefen}>
          <Text style={styles.knopfText}>{i18n.t('rezept_pruefen')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.knopf} testID="rezept-speichern" onPress={speichern}>
          <Text style={styles.knopfText}>{i18n.t('rezept_speichern')}</Text>
        </TouchableOpacity>
      </View>

      {pruefung ? (
        <View style={styles.karte}>
          <Text style={styles.zeilenName}>
            {pruefung.komplett
              ? i18n.t('rezept_pruefung_ok')
              : `${i18n.t('rezept_pruefung_offen')}: ${pruefung.naechsteOffene!.name}`}
          </Text>
          {pruefung.zeilen
            .filter((z) => !z.vollstaendig)
            .map((z) => (
              <Text key={z.zeilenNr} style={styles.hinweis}>
                {z.zeilenNr}. {z.name}: {i18n.t('rezept_fehlt')} {z.fehlendePflichtkern.join(', ')} (FA-340/FA-305)
              </Text>
            ))}
          <Text style={styles.zeilenWert}>{i18n.t('rezept_loop_hinweis')}</Text>
        </View>
      ) : null}
      {luecken.length > 0 ? (
        <Text style={styles.hinweis}>
          {i18n.t('rezept_luecken_gespeichert')} ({luecken.length})
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', padding: 8 },
  titel: { color: '#F5F5F5', fontSize: 20, fontWeight: '600', marginVertical: 8 },
  bereich: { color: '#F57C00', fontSize: 15, fontWeight: '600', marginTop: 10, marginBottom: 4 },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  label: { color: '#BDBDBD', fontSize: 13 },
  eingabe: {
    backgroundColor: '#1E1E1E',
    borderColor: '#424242',
    borderWidth: 1,
    borderRadius: 6,
    color: '#F5F5F5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 110,
  },
  chip: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#424242',
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  chipAktiv: { borderColor: '#4CAF50', backgroundColor: '#1B2E1B' },
  chipText: { color: '#BDBDBD', fontSize: 12 },
  chipTextAktiv: { color: '#4CAF50' },
  knopf: {
    backgroundColor: '#263238',
    borderColor: '#F57C00',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignSelf: 'flex-start',
  },
  knopfText: { color: '#F57C00', fontSize: 13 },
  kleinKnopf: {
    borderColor: '#E57373',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  kleinKnopfText: { color: '#E57373', fontSize: 11 },
  karte: {
    backgroundColor: '#1E1E1E',
    borderRadius: 8,
    padding: 10,
    marginVertical: 4,
    gap: 4,
  },
  zeilenName: { color: '#F5F5F5', fontSize: 14 },
  zeilenWert: { color: '#9E9E9E', fontSize: 12 },
  hinweis: { color: '#FFB74D', fontSize: 12 },
  erfolg: { color: '#4CAF50', fontSize: 13 },
});
