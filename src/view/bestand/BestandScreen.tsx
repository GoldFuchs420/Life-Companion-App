/**
 * BestandScreen (FA-402/FA-405, Issue #94/#97): Bestandsliste mit Naehrwerten
 * pro Posten - Restmenge (FIFO FA-401), MHD-Kennzeichnung (FA-404) und die
 * Pflichtkern-Werte auf die Restmenge skaliert. Fehlt das Naehrwertprofil der
 * Zutat, erscheint ein FA-800-Hinweis (Suche oder manuelle Anlage) statt
 * stiller Luecken. FA-405: Modus "Verwende was da ist" - Rezeptvorschlaege,
 * die den MHD-kritischen Bestand verwenden (Abdeckung, passt/fehlt kenntlich).
 * FA-800: Lader-Fehler als Hinweis statt Absturz. Design dunkel.
 */
import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { BestandPostenDetail } from '../../core/stock/BestandNaehrwerte';
import type { VerbrauchsVorschlag } from '../../core/stock/VerbrauchsVorschlaege';
import { I18n } from '../../core/i18n/I18n';
import { useBestand } from './useBestand';
import { useVerbrauchs } from './useVerbrauchs';

export default function BestandScreen({
  lader,
  verwendeLader,
  i18n = new I18n(),
}: {
  lader?: () => BestandPostenDetail[];
  verwendeLader?: () => VerbrauchsVorschlag[];
  i18n?: I18n;
}) {
  const { posten, hinweis, laden } = useBestand(lader, i18n.t('fehler_bestand_laden'));
  const { vorschlaege, hinweis: verwendeHinweis, laden: verwendeLaden } = useVerbrauchs(
    verwendeLader,
    i18n.t('fehler_verwende_laden'),
  );
  const [verwendeAktiv, setVerwendeAktiv] = useState(false);

  return (
    <View style={styles.root}>
      <View style={styles.kopf}>
        <Text style={styles.titel}>{i18n.t('bestand')}</Text>
        <View style={styles.kopfKnopfe}>
          <TouchableOpacity
            style={[styles.knopf, verwendeAktiv && styles.knopfAktiv]}
            testID="bestand-verwende"
            onPress={() => {
              if (!verwendeAktiv) verwendeLaden();
              setVerwendeAktiv((v) => !v);
            }}
          >
            <Text style={styles.knopfText}>{i18n.t('bestand_verwende')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.knopf} testID="bestand-laden" onPress={laden}>
            <Text style={styles.knopfText}>{i18n.t('bestand_aktualisieren')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {hinweis ? (
        <Text style={styles.hinweis} testID="bestand-hinweis">
          {hinweis}
        </Text>
      ) : null}

      {posten.map((p, i) => (
        <View key={p.purchase_item_id} style={styles.posten} testID={`bestand-posten-${i}`}>
          <View style={styles.postenKopf}>
            <Text style={styles.postenName}>{p.name}</Text>
            <Text style={styles.postenMenge}>
              {Math.round(p.rest * 10) / 10} {p.einheit}
            </Text>
          </View>
          {p.mhd_art === 'abgelaufen' || p.mhd_art === 'laeuft_bald_ab' ? (
            <Text style={styles.mhdWarnung}>
              {i18n.t(
                p.mhd_art === 'abgelaufen' ? 'bestand_mhd_abgelaufen' : 'bestand_mhd_bald',
                { datum: p.mhd ?? '' },
              )}
            </Text>
          ) : null}
          {p.profilVollstaendig ? (
            <Text style={styles.naehrwerte} testID={`bestand-naehrwerte-${i}`}>
              {p.naehrwerte.map((n) => `${n.name} ${n.wert} ${n.einheit}`).join(', ')}
            </Text>
          ) : (
            <Text style={styles.hinweis} testID={`bestand-profil-fehlt-${i}`}>
              {i18n.t('bestand_profil_fehlt')} {p.fehlendePflichtkern.join(', ')}
            </Text>
          )}
        </View>
      ))}

      {verwendeAktiv ? (
        <View>
          {verwendeHinweis ? (
            <Text style={styles.hinweis} testID="verwende-hinweis">
              {verwendeHinweis}
            </Text>
          ) : vorschlaege.length === 0 ? (
            <Text style={styles.hinweis} testID="verwende-leer">
              {i18n.t('verwende_leer')}
            </Text>
          ) : (
            vorschlaege.map((v, i) => (
              <View key={v.rezept_id} style={styles.posten} testID={`verwende-${i}`}>
                <Text style={styles.postenName}>{v.titel}</Text>
                <Text style={styles.postenMenge}>
                  {i18n.t('verwende_abdeckung', { prozent: String(v.abdeckung_prozent) })}
                </Text>
                {v.passt.length > 0 ? (
                  <Text style={styles.naehrwerte} testID={`verwende-passt-${i}`}>
                    {i18n.t('verwende_passt', {
                      namen: v.passt.map((z) => `${z.name} ${Math.round(z.menge_basis * 10) / 10} ${z.einheit_basis}`).join(', '),
                    })}
                  </Text>
                ) : null}
                {v.fehlt.length > 0 ? (
                  <Text style={styles.hinweis} testID={`verwende-fehlt-${i}`}>
                    {i18n.t('verwende_fehlt', {
                      namen: v.fehlt.map((z) => `${z.name} ${Math.round(z.menge_basis * 10) / 10} ${z.einheit_basis}`).join(', '),
                    })}
                  </Text>
                ) : null}
                {v.fehlende_zeilen > 0 ? (
                  <Text style={styles.hinweis} testID={`verwende-zeilen-${i}`}>
                    {i18n.t('verwende_fehlende_zeilen', { anzahl: String(v.fehlende_zeilen) })}
                  </Text>
                ) : null}
              </View>
            ))
          )}
        </View>
      ) : null}

      {posten.length === 0 && !hinweis ? (
        <Text style={styles.hinweis} testID="bestand-leer">
          {i18n.t('bestand_leer')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', padding: 16 },
  kopf: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  titel: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  knopf: { backgroundColor: '#2E7D32', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 6 },
  knopfAktiv: { backgroundColor: '#1565C0' },
  kopfKnopfe: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  knopfText: { color: '#FFFFFF', fontWeight: '600' },
  posten: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#2A2A2A' },
  postenKopf: { flexDirection: 'row', justifyContent: 'space-between' },
  postenName: { color: '#FFFFFF', fontWeight: '600' },
  postenMenge: { color: '#90CAF9' },
  naehrwerte: { color: '#BDBDBD', fontSize: 12, marginTop: 2 },
  mhdWarnung: { color: '#FFB74D', fontSize: 12, marginTop: 2 },
  hinweis: { color: '#FFB74D', marginTop: 4 },
});
