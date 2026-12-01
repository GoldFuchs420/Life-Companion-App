/**
 * EinkaufsplanungScreen (FA-406/407): Einkaufszettel aus Fehlbestaenden -
 * Planungszeitraum waehlen (Range-Chips 7/14/28 Tage), Fehlbestandsliste
 * (Bedarf − Bestand) je Zutat, Positionen per Tap auswaehlen und ganz oder in
 * Teilen als Einkauf uebernehmen (FA-400/407; Markt optional, FA-800:
 * fehlende Angaben blockieren nie). Offene Rezeptzeilen (FA-334/FA-305) und
 * unvollstaendige Essen-Eintraege (FA-341) sind kenntlich. Design dunkel wie
 * Rezeptbuch/Kochen.
 */
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useState } from 'react';
import type { Einkaufsplanung } from '../../core/einkauf/Einkaufsplanung';
import { I18n } from '../../core/i18n/I18n';
import { useEinkaufsplanung, RANGEN } from './useEinkaufsplanung';

export default function EinkaufsplanungScreen({
  planung,
  i18n = new I18n(),
}: {
  planung: Einkaufsplanung;
  i18n?: I18n;
}) {
  const { vonText, setVonText, tage, setTage, ergebnis, auswahl, umschalten, uebernahme, laden, uebernehmen } =
    useEinkaufsplanung(planung, i18n);
  const [markt, setMarkt] = useState('');
  const plan = ergebnis?.ergebnis ?? null;

  return (
    <View style={styles.root}>
      <Text style={styles.titel}>{i18n.t('einkauf')}</Text>

      <View style={styles.zeile}>
        <Text style={styles.label}>{i18n.t('einkauf_von')}</Text>
        <TextInput
          style={styles.eingabe}
          testID="einkauf-von"
          value={vonText}
          onChangeText={setVonText}
          placeholder="2027-01-01"
          placeholderTextColor="#616161"
        />
        {RANGEN.map((n) => (
          <TouchableOpacity
            key={n}
            testID={`einkauf-range-${n}`}
            style={[styles.chip, tage === n && styles.chipAktiv]}
            onPress={() => setTage(n)}
          >
            <Text style={[styles.chipText, tage === n && styles.chipTextAktiv]}>
              {i18n.t('einkauf_range_tage', { n: String(n) })}
            </Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={styles.knopf} testID="einkauf-laden" onPress={laden}>
          <Text style={styles.knopfText}>{i18n.t('einkauf_laden')}</Text>
        </TouchableOpacity>
      </View>

      {ergebnis?.hinweis ? (
        <Text style={styles.hinweis} testID="einkauf-hinweis">
          {ergebnis.hinweis}
        </Text>
      ) : null}
      {uebernahme?.purchase_id != null ? (
        <Text style={styles.erfolg} testID="einkauf-uebernommen">
          {i18n.t('einkauf_uebernommen')}
        </Text>
      ) : null}
      {uebernahme?.hinweis ? <Text style={styles.hinweis}>{uebernahme.hinweis}</Text> : null}

      {plan != null ? (
        plan.positionen.length === 0 ? (
          <Text style={styles.hinweis} testID="einkauf-leer">
            {i18n.t('einkauf_leer')}
          </Text>
        ) : (
          <>
            <Text style={styles.abschnitt}>{i18n.t('einkauf_liste')}</Text>
            {plan.positionen.map((p) => {
              const gewaehlt = auswahl.has(p.ingredient_id);
              return (
                <TouchableOpacity
                  key={p.ingredient_id}
                  testID={`einkauf-pos-${p.ingredient_id}`}
                  style={[styles.position, gewaehlt && styles.positionAktiv]}
                  onPress={() => umschalten(p.ingredient_id)}
                >
                  <Text style={styles.zeilenWert}>
                    {gewaehlt ? '\u2611' : '\u2610'} {p.name}: {p.fehlt_basis} {p.einheit}
                    {'  '}({i18n.t('einkauf_bedarf')}: {p.bedarf_basis} {p.einheit}, {i18n.t('einkauf_bestand')}:{' '}
                    {p.bestand_basis} {p.einheit})
                  </Text>
                  {/* FA-409: Preis-/Mengenverlauf je Produkt (letzte 3 Einkaeufe) */}
                  {planung.verlauf(p.ingredient_id).slice(-3).map((v, i) => (
                    <Text key={i} style={styles.verlaufZeile}>
                      {i18n.t('einkauf_verlauf')} {v.datum}: {v.menge} {v.einheit}
                      {v.preis != null ? ` \u2013 ${v.preis.toFixed(2)}` : ''}
                      {v.markt ? ` @ ${v.markt}` : ''}
                    </Text>
                  ))}
                </TouchableOpacity>
              );
            })}

            {plan.offeneZeilen.length > 0 ? (
              <View style={styles.hinweisBox}>
                {plan.offeneZeilen.map((o) => (
                  <Text key={o.aktivitaet_id} style={styles.hinweis}>
                    {o.titel}: {o.zeilen} {i18n.t('einkauf_offene_zeilen')}
                  </Text>
                ))}
              </View>
            ) : null}
            {plan.unvollstaendig.length > 0 ? (
              <View style={styles.hinweisBox}>
                {plan.unvollstaendig.map((u) => (
                  <Text key={u.aktivitaet_id} style={styles.hinweis}>
                    {u.titel}: {i18n.t('einkauf_unvollstaendig')}
                  </Text>
                ))}
              </View>
            ) : null}

            <View style={styles.zeile}>
              <Text style={styles.label}>{i18n.t('einkauf_markt')}</Text>
              <TextInput
                style={styles.eingabe}
                testID="einkauf-markt"
                value={markt}
                onChangeText={setMarkt}
                placeholder={
                  // FA-408: Markt des letzten Einkaufs der ersten gewaehlten
                  // Zutat, sonst der haeufigste Markt aus der Historie.
                  (plan && auswahl.size > 0
                    ? planung.marktVorschlagFuer(
                        plan.positionen.find((p) => auswahl.has(p.ingredient_id))!.ingredient_id,
                      )
                    : null) ?? planung.marktvorschlaege().at(0)?.name ?? ''
                }
                placeholderTextColor="#616161"
              />
              <TouchableOpacity
                style={styles.knopf}
                testID="einkauf-uebernehmen"
                onPress={() => uebernehmen(markt.trim() === '' ? null : markt.trim())}
              >
                <Text style={styles.knopfText}>{i18n.t('einkauf_uebernehmen')}</Text>
              </TouchableOpacity>
            </View>
          </>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', padding: 16 },
  titel: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', marginBottom: 12 },
  zeile: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  label: { color: '#BDBDBD' },
  eingabe: {
    borderColor: '#424242',
    borderWidth: 1,
    borderRadius: 6,
    color: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    minWidth: 110,
  },
  chip: {
    borderColor: '#424242',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipAktiv: { backgroundColor: '#2E7D32', borderColor: '#2E7D32' },
  chipText: { color: '#BDBDBD' },
  chipTextAktiv: { color: '#FFFFFF' },
  knopf: { backgroundColor: '#2E7D32', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 6 },
  knopfText: { color: '#FFFFFF', fontWeight: '600' },
  hinweis: { color: '#FFB74D', marginTop: 8 },
  hinweisBox: { marginTop: 8 },
  erfolg: { color: '#4CAF50', marginTop: 8 },
  abschnitt: { color: '#FFFFFF', fontWeight: '700', marginTop: 16, marginBottom: 4 },
  position: { paddingVertical: 6, borderBottomColor: '#2A2A2A', borderBottomWidth: 1 },
  positionAktiv: { backgroundColor: '#1B3A1B' },
  zeilenWert: { color: '#E0E0E0' },
  verlaufZeile: { color: '#9E9E9E', fontSize: 12, paddingLeft: 12 },
});
