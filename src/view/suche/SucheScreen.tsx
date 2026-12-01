/**
 * SucheScreen (FA-501..507): externe Zutaten-Suche. Provider-Chips mit
 * Einwilligungs-Toggle (FA-507, einmalig je Provider), Suchbegriff, Treffer-
 * liste mit Fidelity/Luecken-Hinweis (FA-341/FA-800) und Uebernehmen-Knopf
 * (FA-503: Draft-Vorbefuellung, Commit durch den Nutzer). Ohne Backend bzw.
 * bei Provider-Fehlern FA-800-Hinweis statt Absturz. Suchart-Toggle Zutaten
 * (E6, Commit FA-503) / Rezepte (E7 - Uebernahme in die Rezept-Maske via
 * onRezeptEntwurf, FA-305-Offene-Zeilen bleiben kenntlich). Design dunkel.
 */
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { BackendClient } from '../../backend/client/BackendClient';
import type { DbDriver } from '../../core/db/driver';
import { I18n } from '../../core/i18n/I18n';
import type { SearchResult } from '../../backend/proxy/types';
import type { RezeptEntwurfAusDraft } from '../../core/suche/RezeptSuche';
import { useSuche } from './useSuche';

const FIDELITY_SCHLUESSEL: Record<string, string> = {
  vollstaendig: 'suche_fidelity_vollstaendig',
  teilweise: 'suche_fidelity_teilweise',
  minimal: 'suche_fidelity_minimal',
};

export default function SucheScreen({
  client,
  appDb,
  profilDb,
  onRezeptEntwurf,
  i18n = new I18n(),
}: {
  client: BackendClient | null;
  appDb: DbDriver;
  profilDb: () => DbDriver;
  /** E7: Rezept-Entwurf an die Rezept-Maske uebergeben (App schaltet den Tab). */
  onRezeptEntwurf?: (entwurf: RezeptEntwurfAusDraft) => void;
  i18n?: I18n;
}) {
  const {
    begriff,
    setBegriff,
    suchArt,
    setSuchArt,
    provider,
    setProvider,
    consentListe,
    consentAendern,
    treffer,
    hinweis,
    sucheLaeuft,
    commit,
    suchen,
    uebernehmen,
    rezeptUebernehmen,
    barcode,
    setBarcode,
    lokalZutat,
    barcodeSuchen,
  } = useSuche(client, appDb, profilDb, i18n);

  return (
    <View style={styles.root}>
      <Text style={styles.titel}>{i18n.t('suche')}</Text>
      {hinweis ? <Text style={styles.hinweis}>{hinweis}</Text> : null}
      {commit?.zutat_id ? (
        <Text style={styles.erfolg}>{i18n.t('suche_uebernommen')}</Text>
      ) : null}
      {commit?.hinweis ? <Text style={styles.hinweis}>{commit.hinweis}</Text> : null}

      <View style={styles.zeile}>
        <TextInput
          style={[styles.eingabe, styles.begriff]}
          testID="suche-begriff"
          value={begriff}
          onChangeText={setBegriff}
          placeholder={i18n.t('suche_begriff')}
          placeholderTextColor="#616161"
        />
        <TouchableOpacity style={styles.knopf} testID="suche-starten" onPress={suchen}>
          <Text style={styles.knopfText}>{i18n.t('suche_starten')}</Text>
        </TouchableOpacity>
      </View>

      {/* FA-410: optionales Barcode-Feld - Lookup fuellt die Maske vor, Commit FA-304 */}
      <View style={styles.zeile}>
        <TextInput
          style={[styles.eingabe, styles.begriff]}
          testID="suche-barcode"
          value={barcode}
          onChangeText={setBarcode}
          placeholder={i18n.t('suche_barcode')}
          placeholderTextColor="#616161"
          keyboardType="numeric"
        />
        <TouchableOpacity style={styles.knopf} testID="suche-barcode-laden" onPress={barcodeSuchen}>
          <Text style={styles.knopfText}>{i18n.t('suche_barcode_laden')}</Text>
        </TouchableOpacity>
      </View>
      {lokalZutat ? (
        <Text style={styles.hinweis} testID="suche-barcode-lokal">
          {i18n.t('suche_barcode_lokal', { name: lokalZutat.name })}
        </Text>
      ) : null}

      <View style={styles.zeile}>
        {(['zutat', 'rezept'] as const).map((art) => (
          <TouchableOpacity
            key={art}
            testID={`suche-art-${art}`}
            style={[styles.chip, suchArt === art && styles.chipAktiv]}
            onPress={() => setSuchArt(art)}
          >
            <Text style={styles.chipText}>{i18n.t(art === 'rezept' ? 'suche_rezepte' : 'suche_zutaten')}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.zeile}>
        {consentListe.map((c) => (
          <TouchableOpacity
            key={c.id}
            testID={`provider-chip-${c.id}`}
            style={[styles.chip, provider === c.id && styles.chipAktiv]}
            onPress={() => setProvider(c.id)}
          >
            <Text style={styles.chipText}>
              {c.granted ? '\u2713 ' : ''}
              {i18n.t(`provider_${c.id}`)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity
        testID={`einwilligung-${provider}`}
        style={[styles.knopf, styles.knopfKlein]}
        onPress={() =>
          consentAendern(
            provider,
            !(consentListe.find((c) => c.id === provider)?.granted ?? false),
          )
        }
      >
        <Text style={styles.knopfText}>
          {consentListe.find((c) => c.id === provider)?.granted
            ? i18n.t('suche_einwilligung_widerrufen')
            : i18n.t('suche_einwilligung')}
        </Text>
      </TouchableOpacity>

      {treffer.length === 0 ? (
        sucheLaeuft ? (
          <Text style={styles.label}>{i18n.t('suche_laeuft')}</Text>
        ) : (
          <Text style={styles.label}>{i18n.t('suche_ohne_treffer')}</Text>
        )
      ) : (
        treffer.map((t, index) => (
          <View key={t.resultId} style={styles.karte} testID={`suche-treffer-${index}`}>
            <Text style={styles.zeilenName}>{t.draft.name}</Text>
            <Text style={styles.zeilenWert}>
              {i18n.t('suche_fidelity')}:{' '}
              {i18n.t(FIDELITY_SCHLUESSEL[t.fidelity] ?? 'suche_fidelity_minimal')}
            </Text>
            {t.missingNutrients.length > 0 ? (
              <Text style={styles.hinweis}>
                {i18n.t('suche_fehlt')}: {t.missingNutrients.join(', ')}
              </Text>
            ) : null}
            <TouchableOpacity
              style={[styles.knopf, styles.knopfKlein]}
              testID={`suche-uebernehmen-${index}`}
              onPress={() => {
                if (t.kind === 'recipe') {
                  const entwurf = rezeptUebernehmen(t);
                  if (entwurf && onRezeptEntwurf) onRezeptEntwurf(entwurf);
                } else {
                  uebernehmen(t);
                }
              }}
            >
              <Text style={styles.knopfText}>
                {t.kind === 'recipe' ? i18n.t('suche_als_rezept') : i18n.t('suche_uebernehmen')}
              </Text>
            </TouchableOpacity>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', padding: 8 },
  titel: { color: '#F5F5F5', fontSize: 20, fontWeight: '600', marginVertical: 8 },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  label: { color: '#BDBDBD', fontSize: 13, marginTop: 8 },
  eingabe: {
    backgroundColor: '#1E1E1E',
    borderColor: '#424242',
    borderWidth: 1,
    borderRadius: 6,
    color: '#F5F5F5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 90,
  },
  begriff: { flex: 1, minWidth: 140 },
  chip: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#424242',
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  chipAktiv: { borderColor: '#4CAF50', backgroundColor: '#1B2E1B' },
  chipText: { color: '#BDBDBD', fontSize: 13 },
  knopf: {
    backgroundColor: '#263238',
    borderColor: '#F57C00',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  knopfKlein: { paddingHorizontal: 10, paddingVertical: 6 },
  knopfText: { color: '#F57C00', fontSize: 13 },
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
