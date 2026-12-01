/**
 * VerwaltungScreen (FA-001-Rest, Issue #198): Verwaltungs-Maske mit zwei
 * Abschnitten - Kategorien (CRUD: Name, Farbe FA-901 als Palette-Chips +
 * Hex, Icon optional; Loeschen nur ohne Aktivitaets-Referenz, FA-800-Schutz)
 * und Zutaten (Liste mit Namens-Suche, Pflege von Name/Basis-Einheit/Barcode
 * FA-410/Stueckgewicht, Duplikat-Schutz; Naehrwert-Zeilen FA-327 direkt
 * pflegbar in der Anzeige-Einheit, intern ug-normiert). FA-800: Fehler als
 * Hinweis statt Absturz, Dialog bleibt im Entwurf. Design dunkel (FA-900),
 * Touch-Ziele min. 48 dp (FA-903).
 */
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { KategorieZeile } from '../../core/dao/KategorieDao';
import type { KategorieVerwaltung } from '../../core/verwaltung/KategorieVerwaltung';
import type { ZutatenVerwaltung, ZutatZeile } from '../../core/verwaltung/ZutatenVerwaltung';
import type { NutrientDisplay } from '../../core/dao/IngredientDao';
import { I18n } from '../../core/i18n/I18n';
import { FARBEN, TOUCH_TARGET_MIN } from '../design/Tokens';

/** FA-901-Kategorie-Palette (dunkel-taugliche Ausgangsfarben). */
const PALETTE = ['#E57373', '#FFB74D', '#FFF176', '#81C784', '#64B5F6', '#BA68C8', '#4DD0E1', '#A1887F'];

export default function VerwaltungScreen({
  kategorienLader,
  zutatenLader,
  i18n = new I18n(),
}: {
  kategorienLader?: (() => KategorieVerwaltung) | undefined;
  zutatenLader?: (() => ZutatenVerwaltung) | undefined;
  i18n?: I18n;
}) {
  // ---------- Kategorien ----------
  const [katListe, setKatListe] = useState<KategorieZeile[]>(() => {
    try {
      return kategorienLader?.().liste() ?? [];
    } catch {
      return []; // FA-800: leere Liste statt Absturz
    }
  });
  const [katEditId, setKatEditId] = useState<number | null>(null);
  const [katName, setKatName] = useState('');
  const [katFarbe, setKatFarbe] = useState<string>(PALETTE[0]!);
  const [katIcon, setKatIcon] = useState('');
  const [katHinweis, setKatHinweis] = useState<string | null>(null);

  function katFormZuruecksetzen(): void {
    setKatEditId(null);
    setKatName('');
    setKatFarbe(PALETTE[0]!);
    setKatIcon('');
    setKatHinweis(null);
  }

  function katLaden(): void {
    try {
      setKatListe(kategorienLader?.().liste() ?? []);
    } catch {
      setKatListe([]); // FA-800
    }
  }

  function katBearbeiten(k: KategorieZeile): void {
    setKatEditId(k.id);
    setKatName(k.name);
    setKatFarbe(k.farbe);
    setKatHinweis(null);
  }

  function katSpeichern(): void {
    const verw = kategorienLader?.();
    if (!verw) return;
    try {
      const entwurf = { name: katName, farbe: katFarbe, icon: katIcon.trim() || null };
      if (katEditId == null) {
        verw.neu(entwurf);
      } else {
        verw.aendern(katEditId, entwurf);
      }
      katFormZuruecksetzen();
      katLaden();
    } catch (e) {
      setKatHinweis(e instanceof Error ? e.message : String(e)); // FA-800: Entwurf bleibt
    }
  }

  function katLoeschen(id: number): void {
    try {
      kategorienLader?.().loeschen(id);
      if (katEditId === id) katFormZuruecksetzen();
      katLaden();
    } catch (e) {
      setKatHinweis(e instanceof Error ? e.message : String(e)); // FA-800 (z. B. IN_BENUTZUNG)
    }
  }

  // ---------- Zutaten ----------
  const [zutSuche, setZutSuche] = useState('');
  const [zutListe, setZutListe] = useState<ZutatZeile[]>(() => {
    try {
      return zutatenLader?.().liste('') ?? [];
    } catch {
      return []; // FA-800
    }
  });
  const [zutEditId, setZutEditId] = useState<string | null>(null);
  const [zutName, setZutName] = useState('');
  const [zutEinheit, setZutEinheit] = useState<'g' | 'ml'>('g');
  const [zutBarcode, setZutBarcode] = useState('');
  const [zutStueck, setZutStueck] = useState('');
  const [zutHinweis, setZutHinweis] = useState<string | null>(null);
  const [zutNaehrwerte, setZutNaehrwerte] = useState<NutrientDisplay[]>([]);
  const [nwName, setNwName] = useState('');
  const [nwWert, setNwWert] = useState('');

  function zutLaden(suche: string): void {
    setZutSuche(suche);
    try {
      setZutListe(zutatenLader?.().liste(suche) ?? []);
    } catch {
      setZutListe([]); // FA-800
    }
  }

  function naehrwerteLaden(id: string): void {
    try {
      setZutNaehrwerte(zutatenLader?.().naehrwerte(id) ?? []);
    } catch {
      setZutNaehrwerte([]); // FA-800
    }
  }

  function zutFormZuruecksetzen(): void {
    setZutEditId(null);
    setZutName('');
    setZutEinheit('g');
    setZutBarcode('');
    setZutStueck('');
    setZutNaehrwerte([]);
    setNwName('');
    setNwWert('');
    setZutHinweis(null);
  }

  function zutBearbeiten(z: ZutatZeile): void {
    setZutEditId(z.id);
    setZutName(z.name);
    setZutEinheit(z.basis_einheit);
    setZutBarcode(z.barcode ?? '');
    setZutStueck(z.stueckgewicht_g == null ? '' : String(z.stueckgewicht_g));
    setZutHinweis(null);
    naehrwerteLaden(z.id);
  }

  function zutSpeichern(): void {
    const verw = zutatenLader?.();
    if (!verw) return;
    const stueck = zutStueck.trim() === '' ? null : Number(zutStueck.replace(',', '.'));
    try {
      const entwurf = {
        name: zutName,
        basis_einheit: zutEinheit,
        barcode: zutBarcode.trim() || null,
        stueckgewicht_g: stueck != null && Number.isFinite(stueck) ? stueck : null,
      };
      if (zutEditId == null) {
        const id = verw.neu(entwurf);
        zutLaden(zutSuche);
        zutBearbeiten({ ...entwurf, id, stueckgewicht_g: entwurf.stueckgewicht_g ?? null, dichte_g_pro_ml: null });
        return;
      }
      verw.aendern(zutEditId, entwurf);
      zutLaden(zutSuche);
      naehrwerteLaden(zutEditId);
      setZutHinweis(null);
    } catch (e) {
      setZutHinweis(e instanceof Error ? e.message : String(e)); // FA-800: Entwurf bleibt
    }
  }

  function naehrwertHinzufuegen(): void {
    if (zutEditId == null) return;
    const wert = Number(nwWert.replace(',', '.'));
    try {
      zutatenLader?.().naehrwertSetzen(zutEditId, nwName, wert);
      setNwName('');
      setNwWert('');
      setZutHinweis(null);
      naehrwerteLaden(zutEditId);
    } catch (e) {
      setZutHinweis(e instanceof Error ? e.message : String(e)); // FA-800
    }
  }

  function naehrwertWeg(name: string): void {
    if (zutEditId == null) return;
    try {
      zutatenLader?.().naehrwertEntfernen(zutEditId, name);
      naehrwerteLaden(zutEditId);
    } catch (e) {
      setZutHinweis(e instanceof Error ? e.message : String(e)); // FA-800
    }
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.inhalt}>
      <Text style={styles.titel}>{i18n.t('verwaltung')}</Text>

      <Text style={styles.abschnitt}>{i18n.t('kat_abschnitt')}</Text>
      {katListe.length === 0 ? <Text style={styles.hinweisText}>{i18n.t('kat_leer')}</Text> : null}
      {katListe.map((k) => (
        <View key={k.id} style={styles.zeile} testID={`kat-zeile-${k.id}`}>
          <View style={[styles.dot, { backgroundColor: k.farbe }]} />
          <Text style={styles.zeilenText}>{k.name}</Text>
          <TouchableOpacity
            testID={`kat-bearbeiten-${k.id}`}
            style={styles.miniKnopf}
            onPress={() => katBearbeiten(k)}
          >
            <Text style={styles.miniText}>{i18n.t('kat_bearbeiten')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID={`kat-loeschen-${k.id}`}
            style={[styles.miniKnopf, styles.miniGefahr]}
            onPress={() => katLoeschen(k.id)}
          >
            <Text style={styles.miniText}>{i18n.t('loeschen')}</Text>
          </TouchableOpacity>
        </View>
      ))}
      <Text style={styles.unterAbschnitt}>{katEditId == null ? i18n.t('kat_neu') : `${i18n.t('kat_bearbeiten')} #${katEditId}`}</Text>
      <TextInput
        testID="kat-name"
        style={styles.feld}
        value={katName}
        onChangeText={setKatName}
        placeholder={i18n.t('kat_name')}
        placeholderTextColor={FARBEN.textTertiaer}
      />
      <View style={styles.chipZeile}>
        {PALETTE.map((f) => (
          <TouchableOpacity
            key={f}
            testID={`kat-palette-${f.slice(1)}`}
            style={[styles.farbChip, katFarbe === f && styles.chipAktiv]}
            onPress={() => setKatFarbe(f)}
          >
            <View style={[styles.dot, { backgroundColor: f }]} />
          </TouchableOpacity>
        ))}
      </View>
      <TextInput
        testID="kat-farbe"
        style={styles.feld}
        value={katFarbe}
        onChangeText={setKatFarbe}
        placeholder={i18n.t('kat_farbe')}
        placeholderTextColor={FARBEN.textTertiaer}
      />
      <TextInput
        testID="kat-icon"
        style={styles.feld}
        value={katIcon}
        onChangeText={setKatIcon}
        placeholder={i18n.t('kat_icon')}
        placeholderTextColor={FARBEN.textTertiaer}
      />
      <TouchableOpacity testID="kat-speichern" style={styles.knopf} onPress={katSpeichern}>
        <Text style={styles.knopfText}>{i18n.t('profil_speichern')}</Text>
      </TouchableOpacity>
      {katEditId != null ? (
        <TouchableOpacity testID="kat-abbrechen" style={styles.miniKnopf} onPress={katFormZuruecksetzen}>
          <Text style={styles.miniText}>{i18n.t('profil_abbrechen')}</Text>
        </TouchableOpacity>
      ) : null}
      {katHinweis ? (
        <Text style={styles.fehler} testID="kat-hinweis">
          {katHinweis}
        </Text>
      ) : null}

      <Text style={styles.abschnitt}>{i18n.t('zut_abschnitt')}</Text>
      <TextInput
        testID="zut-suche"
        style={styles.feld}
        value={zutSuche}
        onChangeText={(t) => zutLaden(t)}
        placeholder={i18n.t('zut_suche')}
        placeholderTextColor={FARBEN.textTertiaer}
      />
      {zutListe.length === 0 ? <Text style={styles.hinweisText}>{i18n.t('zut_leer')}</Text> : null}
      {zutListe.map((z) => (
        <TouchableOpacity
          key={z.id}
          testID={`zut-zeile-${z.id}`}
          style={styles.zeile}
          onPress={() => zutBearbeiten(z)}
        >
          <Text style={styles.zeilenText}>
            {z.name} ({z.basis_einheit})
            {z.barcode ? ` - ${z.barcode}` : ''}
          </Text>
        </TouchableOpacity>
      ))}
      <Text style={styles.unterAbschnitt}>{zutEditId == null ? i18n.t('zut_neu') : `${i18n.t('zut_name')}: ${zutName}`}</Text>
      <TextInput
        testID="zut-name"
        style={styles.feld}
        value={zutName}
        onChangeText={setZutName}
        placeholder={i18n.t('zut_name')}
        placeholderTextColor={FARBEN.textTertiaer}
      />
      <View style={styles.chipZeile}>
        {(['g', 'ml'] as const).map((e) => (
          <TouchableOpacity
            key={e}
            testID={`zut-einheit-${e}`}
            style={[styles.chip, zutEinheit === e && styles.chipAktiv]}
            onPress={() => setZutEinheit(e)}
          >
            <Text style={[styles.chipText, zutEinheit === e && styles.chipTextAktiv]}>{e}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <TextInput
        testID="zut-barcode"
        style={styles.feld}
        value={zutBarcode}
        onChangeText={setZutBarcode}
        placeholder={i18n.t('zut_barcode')}
        placeholderTextColor={FARBEN.textTertiaer}
      />
      <TextInput
        testID="zut-stueck"
        style={styles.feld}
        value={zutStueck}
        onChangeText={setZutStueck}
        keyboardType="numeric"
        placeholder={i18n.t('zut_stueck')}
        placeholderTextColor={FARBEN.textTertiaer}
      />
      <TouchableOpacity testID="zut-speichern" style={styles.knopf} onPress={zutSpeichern}>
        <Text style={styles.knopfText}>{i18n.t('profil_speichern')}</Text>
      </TouchableOpacity>
      {zutEditId != null ? (
        <TouchableOpacity testID="zut-abbrechen" style={styles.miniKnopf} onPress={zutFormZuruecksetzen}>
          <Text style={styles.miniText}>{i18n.t('profil_abbrechen')}</Text>
        </TouchableOpacity>
      ) : null}

      {zutEditId != null ? (
        <>
          <Text style={styles.unterAbschnitt}>{i18n.t('naehrwert_abschnitt')}</Text>
          {zutNaehrwerte.map((n) => (
            <View key={n.nutrient_name} style={styles.zeile}>
              <Text style={styles.zeilenText}>
                {n.nutrient_name}: {n.anzeige_pro_100} {n.einheit}
              </Text>
              <TouchableOpacity
                testID={`nw-weg-${n.nutrient_name}`}
                style={[styles.miniKnopf, styles.miniGefahr]}
                onPress={() => naehrwertWeg(n.nutrient_name)}
              >
                <Text style={styles.miniText}>{i18n.t('naehrwert_weg')}</Text>
              </TouchableOpacity>
            </View>
          ))}
          <TextInput
            testID="nw-name"
            style={styles.feld}
            value={nwName}
            onChangeText={setNwName}
            placeholder={i18n.t('naehrwert_name')}
            placeholderTextColor={FARBEN.textTertiaer}
          />
          <TextInput
            testID="nw-wert"
            style={styles.feld}
            value={nwWert}
            onChangeText={setNwWert}
            keyboardType="numeric"
            placeholder={i18n.t('naehrwert_wert')}
            placeholderTextColor={FARBEN.textTertiaer}
          />
          <TouchableOpacity testID="nw-hinzu" style={styles.knopf} onPress={naehrwertHinzufuegen}>
            <Text style={styles.knopfText}>{i18n.t('naehrwert_hinzu')}</Text>
          </TouchableOpacity>
        </>
      ) : null}
      {zutHinweis ? (
        <Text style={styles.fehler} testID="zut-hinweis">
          {zutHinweis}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: FARBEN.hintergrund },
  inhalt: { padding: 16, paddingBottom: 48 },
  titel: { color: FARBEN.text, fontSize: 20, fontWeight: '700', marginBottom: 8 },
  abschnitt: { color: FARBEN.textSekundaer, marginTop: 16, marginBottom: 6, fontWeight: '600', fontSize: 16 },
  unterAbschnitt: { color: FARBEN.textSekundaer, marginTop: 12, marginBottom: 6, fontWeight: '600' },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  zeilenText: { color: FARBEN.text, flexShrink: 1, flexGrow: 1 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  farbChip: {
    borderWidth: 2,
    borderColor: FARBEN.rahmen,
    borderRadius: 6,
    padding: 8,
    minHeight: TOUCH_TARGET_MIN,
    minWidth: TOUCH_TARGET_MIN,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipZeile: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  chip: {
    borderWidth: 1,
    borderColor: FARBEN.textSekundaer,
    borderRadius: 6,
    paddingHorizontal: 14,
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
  },
  chipAktiv: { borderColor: FARBEN.akzent, backgroundColor: '#1B2E1B' },
  chipText: { color: FARBEN.text, fontWeight: '600' },
  chipTextAktiv: { color: FARBEN.akzent },
  feld: {
    backgroundColor: FARBEN.flaeche,
    color: FARBEN.text,
    borderRadius: 6,
    padding: 10,
    marginTop: 6,
    minHeight: TOUCH_TARGET_MIN,
  },
  knopf: {
    backgroundColor: '#2E7D32',
    borderRadius: 6,
    paddingHorizontal: 12,
    marginTop: 8,
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
    alignItems: 'center',
  },
  knopfText: { color: FARBEN.text, fontWeight: '600' },
  miniKnopf: {
    borderWidth: 1,
    borderColor: FARBEN.textSekundaer,
    borderRadius: 6,
    paddingHorizontal: 10,
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
  },
  miniGefahr: { borderColor: FARBEN.fehler },
  miniText: { color: FARBEN.text, fontSize: 12 },
  hinweisText: { color: FARBEN.textSekundaer, fontSize: 12 },
  fehler: { color: FARBEN.fehler, marginTop: 6 },
});
