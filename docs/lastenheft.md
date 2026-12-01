# Lastenheft: LifeCompanion

**Version:** 0.55 · **Status:** überarbeitet und restrukturiert – Abläufe zuerst erzählt (Abschnitt 4); DB-Design verbindlich in `docs/datamodel.md`, API-Vertrag des In-App-Backends verbindlich in `docs/proxy-api.md`, Test-Katalog verbindlich in `docs/testkatalog.md` (Rev. 55); Änderungshistorie in Anhang B · **Plattform-Ziel:** Android 10+ (API 29), iOS folgt über dieselbe Codebasis

## 1. Zielsetzung

LifeCompanion ist eine mobile Begleit-App zur Organisation des Alltags und der Ernährung. Kernidee: ein **lokaler Kalender** mit wiederkommenden, kategorisierten Aktivitäten, der mit **Rezepten, Zutaten und Nährwertdaten** verbunden ist. Daraus entstehen automatisch **Ernährungs- und Aktivitätsstatistiken** pro Profil, vergleichbar mit den Empfehlungen der DGE.

**Kernwertversprechen:**

- Ein Tool statt vieler: Kalender + Rezepte + Bestand + Statistik in einer App.
- Volle Datenkontrolle: alle Daten lokal, frei exportierbar/importierbar.
- Keine stillen Datenlücken: fehlende Daten werden erkannt und interaktiv ergänzt, statt Berechnungen zu verfälschen oder die App abstürzen zu lassen.

## 2. Glossar

| Begriff | Bedeutung |
|---|---|
| Aktivität | Zeitlich geplanter Eintrag im Kalender mit Titel, Zeitraum, Wiederholung, Priorität, Kategorie |
| Vorlage | Wiederverwendbare Aktivitätsdefinition (z. B. „Radfahren“) |
| Rezept | Zubereitungsanleitung mit Zutatenliste und Portionsgröße; gilt auch für Getränke |
| Zutat / Lebensmittel | Nährwertgetragene Basis-Einheit; wird in g oder ml geführt |
| Nährwertprofil | Vollständiger Nährwerksatz einer Zutat (Makro-Nährwerte, Vitamine, Mineralstoffe, Lipide, Aminosäuren …) |
| Bestandsliste | Zugekaufte Zutatenmengen mit Datum; Basis für Vorrats- und Nährwertübersicht |
| Suchprovider | Austauschbarer Online-Quellenservice (z. B. Open Food Facts, naehrwertrechner.de, fddb, rewe.de/rezepte) |
| In-App-Backend | Eingebettetes Node.js-Backend (TypeScript, Fastify) innerhalb der App, lauscht nur auf 127.0.0.1; führt die Parser-/Provider-Suche aus (FA-500) |
| Priorität | Attribut einer Aktivität: *beschäftigt*, *abwesend*, *verfügbar* |
| DGE | Deutsche Gesellschaft für Ernährung; Quelle der Referenzwerte |
| Mangel-Prognose | Bedarf (DGE) minus erwartete Zufuhr im Prognose-Fenster aus den geplanten Essen-Einträgen; Fenster einstellbar, Standard 2 Wochen (FA-613) |
| Rezeptbuch | Ansicht im Hauptmenü: geplante Rezepte/Lebensmittel tagesweise gelistet mit Nährwerten und Vorschlägen (FA-360 ff.) |
| Fehlbestand | Menge einer Zutat, die der geplante Bedarf über den Bestand hinaus benötigt; Basis der Einkaufsplanung (FA-406) |
| Barcode | Maschinencode eines Produkts; an der Zutat hinterlegbar (FA-410), Suche über Open Food Facts, Kamera-Scanner in V2 (FA-411) |
| Produktkategorie | Einkaufs-Kategorie einer Zutat (Milchprodukte, Obst, Gemüse, Snacks, …); Seed-Katalog (FA-407) |
| Provider-Einwilligung | Einmalige explizite Zustimmung pro Suchprovider vor dem ersten Abruf; jederzeit widerrufbar (FA-507, O-8) |
| Offline-Modus | Betrachtungsmodus: die App läuft vollständig ohne Netz; Online-Suchen nur auf ausdrückliche Anforderung und mit klarem Online-/Offline-Zustand (FA-508) |

## 3. Systemlandschaft und Stack

### 3.1 Festgelegter Stack (Entscheidung O-1, O-4)

Das Frontend ist **React Native mit Expo in TypeScript**; Android kommt zuerst, iOS kann später über dieselbe Codebasis folgen. Das **Node-Backend** (ebenfalls TypeScript) dient ab Version 1 als Parser-/Provider-Schicht und ist **in die App eingebettet**:

| Ebene | Technologie | Begründung |
|---|---|---|
| App-Framework / UI | **React Native + Expo, TypeScript** | Eine Codebasis für Android und später iOS; entspricht der TS/JS-Präferenz |
| Architektur | **MVVM** (Views → ViewModel-Hooks → UseCases/Repository → DAO) | Explizite Anforderung; siehe Abschnitt 7 |
| Lokale DB | **SQLite** (expo-sqlite über ein eigenes DbDriver-Port, kein ORM – Anhang C, T-1) | Offline-first, relationales Datenmodell mit Umrechnungs- und Nährwerttabellen |
| Kalenderzugriff | expo-calendar / react-native-calendar-events, eigener Kalender „LifeCompanion“ | Native Kalender-Integration, siehe FA-200 |
| Hintergrundjobs / Sync | expo-task-manager / expo-background-fetch | Periodischer Kalender-Sync und Import-Jobs |
| State-/ViewModel-Binding | Zustand oder MobX als ViewModel-Layer | Leichtgewichtig, testbar |
| Networking (App) | fetch/axios, ausschließlich gegen das eingebettete Backend (127.0.0.1) | Klare Schnittstelle, keine direkten Website-Zugriffe aus der App |
| Import/Export | JSON-Bundle (versioniert) | Siehe FA-104 |
| In-App-Backend (Parser-/Provider-Schicht) | **Node.js (TypeScript, Fastify), in die App eingebettet** (z. B. nodejs-mobile), lauscht ausschließlich auf 127.0.0.1 | Parser und Provider-Adapter zentral gewartet, ohne App-Release nachzuschieben; kein LAN-Exposure, kein separater Serverbetrieb nötig |

**Folgentscheidung iOS:** Dank React Native kann iOS später **über dieselbe Codebasis** erfolgen; nur kalender- und plattformspezifische Native-Module werden pro Plattform gepflegt. Datenmodell- und Provider-Verträge gelten für beide Plattformen.

### 3.1.1 Systemkomponenten

```
┌──────────────────────────────────────────────┐     ┌────────────────────────┐
│  LifeCompanion App (Gerät)                   │     │  Provider (Internet)   │
│  ┌────────────────────────────────────────┐  │     │  Open Food Facts,      │
│  │ UI · React Native (Expo, TypeScript)   │  │     │  USDA,                 │
│  │ MVVM (Stores → UseCases → Repos)       │  │     │  naehrwertrechner,     │
│  └───────────────────┬────────────────────┘  │     │  fddb, rewe.de         │
│                      │ localhost (127.0.0.1) │     └───────────▲────────────┘
│  ┌───────────────────▼────────────────────┐  │                 │
│  │ In-App-Backend · Node.js (Fastify)     │──┼─────────────────┘
│  │ Provider-Adapter + Website-Parser      │  │
│  └────────────────────────────────────────┘  │
│  SQLite (lokal) + Systemkalender             │
└──────────────────────────────────────────────┘
```

Das In-App-Backend startet mit der App (intern in der App als Backend, nur 127.0.0.1 – kein LAN-Exposure, daher keine Authentifizierung nötig) und ist in den Einstellungen deaktivierbar; ohne Backend stehen lokale Suche und manuelle Erfassung bereit.

### 3.2 Architekturprinzipien

- **Offline-first:** Alle Kernfunktionen funktionieren ohne Netz; online wird nur für Suchprovider/Parser benötigt.
- **Single Source of Truth:** Die lokale SQLite-Datenbank. Der Systemkalender dient als Anzeige-/Synchronisationsziel, nicht als Datenquelle der App-Logik.
- **Validierung statt Annahme:** Rechenfunktionen (Statistik, Portionsrechner) nutzen keine erdachten Werte, sondern fordern fehlende Eingaben an (FA-800).
- **Backend eingebettet und austauschbar:** Das Node-Backend läuft als eigener Prozess im App-Kontext auf 127.0.0.1; fällt es aus, funktioniert die App weiter, nur die externe Suche bleibt aus.
- **Serie in der App, Instanz im Systemkalender:** Serienlogik strikt intern, der Systemkalender erhält expandierte Einzel-Events (FA-201/213).
- **Rohmengen statt Kochzustand:** Nährwerte gelten für Rohware, Mengen werden in Rohmengen erfasst (FA-335).
- **Ein Profil = eine Datenbank** (FA-851): strikte Isolation der Profildaten auf Datei-Ebene.
- **Datenbankentwurf vor Umsetzung** (FA-850): erst das Schema, dann die App; das Schema bleibt während der Umsetzung anpassbar.

## 4. Anwendungsabläufe

Dieser Abschnitt erzählt die wichtigsten Nutzerflüsse in fester Reihenfolge; die formalen Anforderungen dahinter stehen in Abschnitt 5.

### 4.1 Erstnutzung: Profil anlegen, Datenbasis steht sofort bereit

1. Erststart: die App legt Konfiguration und Katalogstrukturen an und **befüllt sie mit Seed-Daten** – Umrechnungstabelle, Standard-Kategorien (Sport, Arbeit, Studium, Kochen/Rezepte, Hygiene, Haushalt …), Nährstoff-Katalog, DGE-Referenzwerte, optionale Beispiel-Rezepte (FA-852).
2. Fehlen Seed-Daten, werden die Tabellen **leer angelegt** und die App bleibt voll nutzbar; ein Hinweis bietet an, die Seed-Daten erneut einzuspielen (FA-853, FA-800).
3. Der Nutzer legt ein **Profil** an (Name, Geburtsdatum/Alter, Gewicht, optional Größe, Geschlecht, Aktivitätslevel) – Basis der DGE-Vergleiche (FA-101). **Jedes Profil erhält seine eigene SQLite-Datenbank** (FA-851).
4. Ein Profil ist das **aktive Profil**; der Wechsel ist jederzeit möglich (FA-102).

### 4.2 Rezept anlegen: lokal → Provider → Maske → Commit → Schleife

1. Der Nutzer startet das Rezept-Anlegen im Rezeptmenü; Grunddaten (Titel, Typ, Schritte) werden eingetragen (FA-301, FA-302).
2. Beim Hinzufügen einer Zutatenzeile wird **erst lokal** in der Datenbank gesucht. Ohne Treffer wählt der Nutzer einen **Suchprovider** und ruft die Daten ab; das Ergebnis **vorbefüllt automatisch die Eingabemaske** (FA-501). **Speichern (Commit) erfolgt erst durch die ausdrückliche Bestätigung des Nutzers** (FA-304).
3. Die Nährwerte werden im **Stufenmodell** abgefragt: *Pflichtkern* (Eiweiß, Fett, Kohlenhydrate, Zucker, Ballaststoffe, Wasser) muss gefüllt sein; *Empfohlen* (Vitamine, Mineralstoffe) wird angefragt, Lücken bleiben sichtbar; *Optional* (Lipide, Aminosäuren, Alkohol) ist freiwillig (FA-340, FA-327).
4. Ein **abbrechbarer Loop** prüft jede Rezeptzeile auf vollständige Zutaten und führt Schritt für Schritt durch fehlende Ergänzungen; jederzeit pausier-/abbrechbar, der Zwischenstand bleibt erhalten (FA-305).
5. kcal werden beim Speichern nie übernommen, sondern **aus den Makros abgeleitet** (FA-329); externe kcal-Angaben dienen nur dem Rückvergleich.

### 4.3 Essen im Kalender planen

1. Neue Aktivität über Tap auf eine Tages-/Zeitzelle (Startzeit vorbelegt) oder aus der Vorlagenliste (FA-205, FA-209).
2. Für Essen wird entweder ein **gespeichertes Rezept** gewählt (Portionsanzahl abfragen, FA-303), ein einzelnes **Lebensmittel** erfasst (FA-328) oder eine normale Aktivität angelegt (FA-206).
3. Wiederholungen: mehrere Regeln pro Aktivität (alle *x* h/T/W/M/J, *x.* des Monats/Jahres, Wochentag(e)), jede mit eigenem Start und optionalem Ende (FA-207a–d); der RecurrenceResolver expandiert daraus Einzeltermine.
4. Kategorie und Priorität (*beschäftigt* / *abwesend* / *verfügbar*) werden gesetzt; Priorität ist reine Warnungs-/Anzeigelogik (FA-211).
5. **Serienlogik bleibt in der App-DB**; nur die expandierten Einzel-Events werden in den Systemkalender „LifeCompanion“ geschrieben (FA-200, FA-213, FA-201). Der Wochenkalender zeigt Überlappungen nebeneinander mit Warnung (FA-202, FA-203), navigierbar über KW/Datumsspanne (FA-204) und filterbar nach Kategorie (FA-214).

### 4.4 Rezeptbuch: Tagesplan mit Blick bis zu einem Jahr

1. Im Hauptmenü öffnet das **Rezeptbuch**: der Essens-Plan, tagesweise gelistet (FA-360).
2. Der Betrachtungszeitraum wird **im Rezeptbuch selbst** gewählt – Standard die kommende Woche, sonst Starttag + Länge bis **ein ganzes Jahr** (Voreinstellungen 1/2/4 Wochen); lange Ranges werden virtualisiert (FA-360).
3. Je Tag: geplante Rezepte/Lebensmittel inkl. expandierter Serien-Instanzen, Portionsanzahl, Nährwerte; Tages-Summen mit DGE-Ampel (FA-361).
4. Die **Vorschläge** der Mangel-Prognose und der Verbrauchsvorschläge (V2) erscheinen sichtbar auf dem jeweiligen Tag und werden per Tap als Essen-Eintrag übernommen (FA-362, FA-614, FA-405).
5. Das Rezeptbuch hält **keine eigenen Daten**; Verschieben/Löschen wirkt auf den Kalender-Eintrag (FA-363).

### 4.5 Mangel-Prognose: Lücken erkennen, Vorschlag übernehmen

1. Die App berechnet je Nährstoff „**DGE-Bedarf × Fenstertage − erwartete Zufuhr der geplanten Essen-Einträge**“ im **Prognose-Fenster** – einstellbar, Standard **14 Tage**, zulässig 1–365 (FA-613, FA-610).
2. Je Lücke erzeugt die App **Schließungs-Vorschläge** (Lebensmittel/Rezepte) mit Mengen, die die Lücke über die Fensterlänge abdecken; Reihenfolge: vorrätig → lokal gespeichert → externe Suche (FA-614, FA-502).
3. Ein Vorschlag wird per Tap an einem konkreten Tag in den Kalender übernommen und erscheint sofort auch im Rezeptbuch (FA-362).

### 4.6 Einkauf erfassen, Bestand verwalten

1. Einkauf mit Datum + Zutatenliste in Mengen erfassen (über die Eingabemaske, FA-501): „13.10.2026: 500 g Karotten, 1 kg Zucker, 500 g Brokkoli (TK)“ (FA-400).
2. Die Posten landen in der **Bestandsliste**; je Posten Nährwerte sichtbar; fehlt ein Nährwertprofil → lokale Suche, Suchprovider oder manuelle Anlage (FA-402, FA-800).
3. **FIFO-Abbuchung ab V1:** Kochen/Essen-Einträge buchen mengen-genau vom ältesten Posten ab; Deckungslücken werden angezeigt (FA-401).
4. Optionales **MHD** pro Posten mit Warnliste „läuft bald ab / ist abgelaufen“ (FA-404); in V2 schlägt der Modus „Verwende was da ist“ Rezepte zum MHD-kritischen Bestand vor (FA-405).
5. **Einkaufsplanung aus Fehlbeständen:** der Bedarf der geplanten Rezepte im Planungszeitraum (auch Serien wie „jeden 2. Sonntag“ oder „Mo–Fr 07:00“, FA-207a/213) wird gegen den Bestand gestellt; die Fehlbestandsliste ist der Einkaufszettel und wird per Tap in einen Einkauf übernommen (FA-406).
6. Beim Einkauf werden **Markt, Produktkategorie, Menge und Preis** erfasst (FA-407); war die Zutat schon mal gekauft, wird der Markt aus der Historie vorgeschlagen (FA-408), und Preis-/Mengenverläufe je Produkt sind einsehbar (FA-409).
7. Am Regal kann ein **Barcode** gescannt bzw. eingetippt werden; der Lookup über Open Food Facts vorbefüllt die Zutaten-Maske (FA-410).

### 4.7 Kochen: Aktivität mit Rezept und Teilschritten

1. Eine Aktivität „Kochen“ zeigt passende gespeicherte Rezepte als Vorschlag; die Auswahl übernimmt **Dauer** und ggf. **Teilschritte** (z. B. „Teig herrichten“ → „Pizza machen“) als Teil-Aktivitäten im selben Zeitraum-Block (FA-300).
2. Bei der Planung sind Portionsanzahl und Nährwertdetails (kcal + Pflichtkern-Makros, Details per Tap) einsehbar (FA-303, FA-324, FA-325).
3. Der Essen-Eintrag speist Zufuhr-Statistik und Bestandsabbuchung (FA-610, FA-401).

### 4.8 Auswertung: Statistik, Filter, Vergleich

1. **Ernährungsstatistik** je Profil und Zeitraum: Zufuhr je Nährstoff, gruppiert nach Kategorien; Ø pro Tag im **DGE-Vergleich nach Alter/Gewicht** als Balken-/Ring-Diagramme mit Ampel (FA-600, FA-601, FA-602).
2. Zufuhr zählt konventionsfest: alle „Essen“-Kalendereinträge × Portionsanzahl, Teilportionen erlaubt (FA-610).
3. **Aktivitätsstatistik:** Zeit pro Kategorie, geschätzter Verbrauch aus Vorlagen-kcal/h × Dauer (FA-603).
4. **Kategorie-Filter** wie im Kalender: gefilterte Anteile in Statistiken ausgegraut statt entfernt (FA-612, FA-214); Zeiträume-Vergleich (FA-604) und zwei-Profile-Vergleich (FA-103) ergänzen.

### 4.9 Export, Import, Profil-Wechsel

1. Über Einstellungen: **alle Daten als JSON-Bundle exportieren**, auf anderem Gerät importieren (FA-104).
2. Profil-Wechsel = Datenbank-Wechsel (FA-102, FA-851); Löschen nur mit Warnung (FA-105).
3. Beim Löschen von Referenzen (z. B. Rezept, das in geplanten Tagen verwendet wird) bleiben Anzeigen konsistent (FA-363).

### 4.10 Kalender-Synchronisation

1. Der Systemkalender **„LifeCompanion“** wird von der App gelesen und geschrieben (FA-200).
2. Sync ist bidirektional für die eigene Kalender-ID; die App pflegt die Serienlogik in ihrer DB und gleicht die **expandierten Einzel-Events** mit dem Systemkalender per „Last write wins“ pro Instanz ab (FA-201, FA-213).
3. Sync läuft on-start/on-change und über Hintergrundjobs (Stack 3.1); fehlgeschlagene oder fehlende Grundlagen erzeugen Hinweise statt Fehler (FA-800).

### 4.11 Datenschutz: Einwilligung und Offline-Nutzung

1. Alle externen Anfragen – Nährwert-, Barcode-, Lebensmittelsuchen und Rezept-Suchen (FA-502, FA-306, FA-410) – fallen unter die Transparenz-Pflicht: die Einstellungen zeigen pro Provider, was wann angefragt wird (FA-507).
2. Beim **ersten Suchversuch** pro Provider fragt die App einmalig nach der Einwilligung; ohne Bestätigung wird der Provider nie kontaktiert und die lokale bzw. manuelle Erfassung angeboten (FA-507, O-8).
3. Widerruft der Nutzer die Einwilligung später, schaltet die App den Provider sofort ab; bereits übernommene Daten behalten ihre Herkunftsangaben (`quelle`, `abgefragt_am`, FA-506).
4. **Offline:** ohne Netz (oder Flugmodus) ist die App vollständig nutzbar; externe Suche zeigt einen klaren Offline-Hinweis und nutzt ggf. den Ergebnis-Cache, statt zu scheitern (FA-508, FA-800).

## 5. Funktionale Anforderungen

Zählweise Prioritäten: **M** = Muss (V1), **S** = Soll (V1 sofern Aufwand vertretbar), **K** = Kann (Ausbau).

### 5.1 Hauptmenü und Navigation

| ID | Anforderung | Prio |
|---|---|---|
| FA-001 | Hauptmenü mit Einträgen: Kalender, **Rezeptbuch (Tagesplan),** Aktivitäten/Vorlagen, Kategorien, Rezepte, Zutaten/Lebensmittel, Bestand/Einkäufe, Profile, Statistiken, Einstellungen, Export/Import; ab V3 zusätzlich **Teilen** (Bluetooth-Geräteaustausch, FA-910) | M |
| FA-002 | Menüeinträge mit Icon + beschrifteter Fläche; Design siehe FA-900 | M |

### 5.2 Profile

| ID | Anforderung | Prio |
|---|---|---|
| FA-100 | Mehrere **Profile** anlegen, umbenennen, löschen. Jedes Profil isoliert seine Kalender-, Rezept-, Bestands- und Statistikdaten | M |
| FA-101 | Profildaten: Name, **Geburtsdatum/Alter**, **Gewicht**, optional Größe, Geschlecht, Aktivitätslevel → Basis der DGE-Referenzwerte | M |
| FA-102 | Ein Profil als **aktives Profil** auswählen und zwischen Profilen wechseln; Daten des aktiven Profils einsehen | M |
| FA-103 | **Vergleichsmodus:** zwei Profile direkt nebeneinander vergleichen (Statistiken, Zeit pro Kategorie, Ø kcal/Tag) | S |
| FA-104 | Alle Daten (Profil, Kalender, Aktivitäten, Rezepte, Zutaten, Bestand, Einstellungen) als **Export-Datei** sichern und auf anderem Gerät importieren | M |
| FA-105 | Beim Löschen eines Profils: Bestätigungsdialog mit Warnung über Datenverlust | M |
| FA-106 | **Profil-/App-Einstellungen:** Sprache (DE, EN, FR, IT, ES – Umschalter mit Länderflaggen, Voreinstellung aus der Systemsprache), **Währung** (Standard EUR) und weitere Voreinstellungen (Prognose-Fenster FA-613, Standard-Kategorien-Filter FA-214); Sprache global; Währung und Prognose-Einstellungen pro Profil | M |

### 5.3 Kalender und Aktivitäten

| ID | Anforderung | Prio |
|---|---|---|
| FA-200 | **Lokaler Kalender „LifeCompanion“** entsprechend dem App-Namen wird als eigener Systemkalender integriert; App liest und schreibt ihn | M |
| FA-201 | Kalender-Sync mit dem Systemkalender (bidirektional für die eigene Kalender-ID). Serienlogik bleibt ausschließlich in der App-DB (FA-207); der Systemkalender erhält die expandierten Instanzen als Einzel-Events. Konfliktfälle (gleichzeitige Änderung) per „Last write wins“ **pro Instanz**, dokumentiert | M |
| FA-202 | **Wochenansicht 0–24 Uhr**, Tage als Spalten, Zeit als Zeilen; mehrere zeitgleiche Aktivitäten werden **nebeneinander** dargestellt | M |
| FA-203 | Bei Überlappungen wird auf den Konflikt **hingewiesen** (visuelle Markierung + Hinweistext); die Überlappung wird nicht verhindert | M |
| FA-204 | Navigation zwischen Wochen über ←/→-Buttons oder Swipe; Anzeige der **KW-Nummer** und der **Datumsspanne** (z. B. „KW 42 · 14.–20. Okt 2026“) | M |
| FA-205 | Tap auf Tages-/Zeitzelle: neues Aktivitätsfenster mit vorbelegter Startzeit | M |
| FA-206 | Aktivität: Titel, Beschreibung, **Zeitraum** (Beginn/Ende), **Kategorie**, **Priorität** (*beschäftigt*, *abwesend*, *verfügbar*), **Wiederholungen** (Liste), ggf. Referenz auf Rezept oder Vorlage | M |
| FA-207 | **Mehrere Wiederholungen pro Aktivität**, jede mit eigenem Startdatum und **optionalem absolutem Enddatum** | M |
| FA-207a | Wiederholungstyp: alle *x* Stunden / Tage / Wochen / Monate / Jahre (Intervall konfigurierbar). Kombinierbar mit Wochentag(en) für Muster wie „jeden 2. Sonntag“ (= alle 14 Tage, Sonntag) oder „Mo–Fr“ | M |
| FA-207b | Wiederholungstyp: immer am *x.* Tag des Monats | M |
| FA-207c | Wiederholungstyp: immer am *x.* Tag des Jahres (inkl. Schaltjahresregel) | M |
| FA-207d | Wiederholungstyp: an Wochentag(en) (Montag, Dienstag, …; Mehrfachauswahl) | M |
| FA-208 | **Vorlagen:** Aktivitäten (nicht-kochen, z. B. „Radfahren“) als Vorlage speichern mit Titel, Beschreibung, Voreinstellung der Zeitspanne, Wiederholungen, Kategorie und optional **kcal-Verbrauch pro Stunde** (rein orientierend; leer/0 = „verbraucht keine Kalorien“, z. B. Hygiene, Haushalt) | M |
| FA-209 | Aus Vorlage: Aktivität im Kalender instanziieren, Werte übernehmen, Zeitraum anpassen | M |
| FA-210 | Kalendereintrag vom Typ **„Essen/Rezept“** (FA-300) ist fachlich ebenfalls eine Aktivität mit Kategorie „Kochen/Rezepte“ und erbt Priorität, Beschreibung, Wiederholung etc. | M |
| FA-211 | **Prioritäts-Semantik:** reine Warnungs-/Anzeige-Logik – *beschäftigt* löst die Überlappungs-Warnung aus (FA-203) und wird farblich hervorgehoben; *verfügbar* und *abwesend* beeinflussen nur Farbe/Anzeige, keine weitere Berechnungs- oder Auswertungslogik (Auswertung nach Priorität ggf. als Ausbaustufe) | M |
| FA-212 | Serien-Editing: V1 bearbeitet eine Serie nur als Ganzes; „nur diesen Termin / alle / ab hier“ sowie Ausnahmen-Listen (Urlaub/Krankheit, `EXDATE`-Analogie) sind Ausbaustufe V2 | K |
| FA-213 | **Serien-Expansion:** der RecurrenceResolver erzeugt die Instanzen einer Aktivität aus allen Wiederholungsregeln (FA-207) inkl. optionalem Serien-Ende (inklusive); im Systemkalender existieren nur die expandierten Einzel-Events. Instanzen nutzen die **Wanduhr** des Ankers (keine UTC-Konversion → DST-fest, TC-REC-09) und erben Titel/Uhrzeit/Dauer vom Anker; nicht existierende Termine (31.02., 29.02.) werden übersprungen und als „ausgelassen“ markiert, nie auf Nachbardaten verschoben (TC-REC-04/05) | M |
| FA-214 | **Kategorie-Filter:** die Wochenansicht lässt sich nach einer oder mehreren Kategorien filtern (Filter-Chips); nicht gefilterte Termine werden **ausgegraut** statt ausgeblendet, damit Layout und Zeilenausrichtung erhalten bleiben – leichtere Übersicht über z. B. nur Kochen oder nur Sport | M |

### 5.4 Rezepte, Zutaten, Nährwerte

#### 5.4.1 Rezepte

| ID | Anforderung | Prio |
|---|---|---|
| FA-300 | In der Aktivität „Kochen“ (Kalender) werden gespeicherte Rezepte als Vorschlag angezeigt; Auswahl übernimmt Rezept-**Dauer** und ggf. **Teilschritte** (z. B. „Teig herrichten“ → „Pizza machen“) als sequenzielle Teil-Aktivitäten im selben Zeitraum-Block | M |
| FA-301 | **Rezeptmenü** (eigener Menüpunkt): Rezepte anlegen, bearbeiten, löschen, suchen, kategorisieren (z. B. Hauptgericht / Getränk / Snack) | M |
| FA-302 | Rezept enthält: Titel, Typ, Zubereitungsschritte, ggf. Unterteilung in Teilschritte, Zutatenliste; gilt **für eine Portion**. 400–600 kcal ist nur **Anzeige/Referenzwert** (die errechneten kcal pro Portion werden angezeigt), kein Muss und keine Sperre | M |
| FA-303 | Beim Hinzufügen zum Kalender wählt der Nutzer die **Anzahl Portionen**; alle Nährwerte skalieren mit | M |
| FA-304 | Beim Rezeptanlegen ist der **erste Suchschritt lokal** in der Datenbank; danach kann online gesucht werden (Suchprovider wählbar) und die Ergebnisse füllen automatisch die Eingabemaske. **Speichern/Commit erfolgt erst durch explizite Nutzerbestätigung.** | M |
| FA-305 | **Abbrechbarer Loop** beim Rezept-Erstellen: prüft, ob für jede Rezeptzeile eine Zutat mit vollständigem Nährwertprofil existiert; falls nicht, führt der Loop Schritt für Schritt durch Suchen/Anlegen und kann jederzeit pausiert/abgebrochen werden (Zwischenstand bleibt erhalten) | M |
| FA-306 | V1-Rezeptsuche alternativ **manuell** oder über **rewe.de/rezepte** (Suchprovider über das In-App-Backend); fachlicher Pin: Rezept-Datenhaltung ist provider-agnostisch | M |
| FA-307 | Auch **Getränke** lassen sich als Rezepte pflegen (Typ „Getränk“) | M |

#### 5.4.2 Zutaten / Lebensmittel

| ID | Anforderung | Prio |
|---|---|---|
| FA-320 | Zutaten werden **immer in Gramm (g) oder Milliliter (ml)** geführt; die Basiseinheit wird beim Anlegen festgelegt und bleibt konstant (z. B. Karotte → g) | M |
| FA-321 | Nährwertangaben beziehen sich auf **100 g bzw. 100 ml** (Referenz wie bei fddb / naehrwertrechner.de) | M |
| FA-322 | Nährwerte werden milligrammgenau gespeichert. Jeder Nährstoff führt seine **übliche Einheit** (mg; µg für B12, Vitamin D, Folsäure; ml für Wasser); intern werden alle Werte auf µg normiert gespeichert, das UI zeigt die übliche Einheit und rechnet Eingaben um. Energie (kcal) wird **nicht gespeichert**, sondern aus den Makro-Nährwerten abgeleitet (FA-329) | M |
| FA-323 | Nährwertkategorien: Basis-Nährwerte (Eiweiß, Fett, Kohlenhydrate, Zucker, Ballaststoffe, **Wasser**) sowie **Vitamine, Mineralstoffe, Spurenelemente, Lipide (einfach/mehrfach ungesättigt), Aminosäuren, Alkohol (für Getränke, FA-307; 7 kcal/g), weitere** | M |
| FA-324 | **Grundlegende Nährwerte** direkt sichtbar am Rezept: kcal, Eiweiß, Fett (gesättigt, einfach ungesättigt, mehrfach ungesättigt), Kohlenhydrate, davon Zucker, Wasser, Ballaststoffe | M |
| FA-325 | **Detailansicht** pro Rezept/Zutat: alle verfügbaren Nährwerte, gruppiert nach Nährwertkategorien | S |
| FA-326 | Zutaten können über **naehrwertrechner.de** abgerufen werden; der Nutzer **sichtet** die Werte (fddb als weitere Quelle optional) und übernimmt sie danach in die lokale Datenbank | M |
| FA-327 | Fehlende Nährwerte lösen einen aktiven **Eingabe-Hinweis** aus, keinen Fehler. Die Pflicht gilt über das **Stufenmodell (FA-340)**; „0 / nicht angegeben“ ist als bewusster Wert wählbar und unterscheidet sich im UI sichtbar von „fehlt“ | M |
| FA-328 | Auch ein **einzelnes Lebensmittel** (ohne Rezept) kann über den Kalender als Aktivität „Essen“ erfasst werden | M |
| FA-329 | **Energieberechnung (Brennwert-Ableitung, Entscheidung O-2):** kcal = Eiweiß × 4 + Kohlenhydrate × 4 + Fett × 9 (Atwater-Faktoren, bezogen auf g); Ballaststoffe werden mit × 2 kcal/g einberechnet ; Alkohol × 7 kcal/g (FA-323). Von externen Quellen gelieferte kcal-Angaben werden **nicht** in die Datenbank übernommen, sondern nur zum Rückvergleich neben die berechneten kcal gestellt; Abweichungen werden angezeigt (Quellen können abweichen, da sie andere Brennwertansätze nutzen) | M |
| FA-340 | **Nährwert-Stufenmodell:** *Pflichtkern* = Eiweiß, Fett, Kohlenhydrate, Zucker, Ballaststoffe, Wasser – muss gefüllt sein, sonst schließt der abbrechbare Loop (FA-305) nicht ab. *Empfohlen* = 13 Vitamine, 13 Mineralstoffe/Spurenelemente – Füllung wird angefragt, Lücken sichtbar markiert, Speichern bleibt möglich. *Optional* = Lipide, Aminosäuren, Alkohol – freiwillig | M |
| FA-341 | Lücken aus *Empfohlen/Optional* werden in der Detailansicht und Statistik (FA-600/601) als „offene Punkte“ markiert und in Zufuhr-Summen als „unvollständig erfasst“ ausgewiesen, nicht als 0 gezählt. Konkret (Rev. 14): eine erfasste Nährwert-Zeile mit Wert 0 ist eine **bewusste 0**; das **Fehlen** der Zeile (Nährstoff im Katalog, keine `ingredient_nutrient`-Zeile) markiert den Tag „unvollständig erfasst“ mit FA-800-Meldung (fehlende Pflichtwerte zusätzlich per Eingabeaufforderung, FA-340); vorhandene Teilwerte der betroffenen Instanz werden trotzdem aggregiert (TC-AGG-03) | M |

#### 5.4.3 Einheiten und Umrechnung

| ID | Anforderung | Prio |
|---|---|---|
| FA-330 | Mengenangaben in Rezepten können wahlweise in **Stück, Tassen (150 / 250 / 330 ml), TL, EL, Prise, g, kg, ml, l** erfolgen | M |
| FA-331 | **Umrechnungstabelle in der Datenbank** (`unit_conversion`), z. B. 1 TL Öl = 5 ml; pro Zutat können nutzerspezifische Dichte-/Stückgewichte hinterlegt werden (z. B. „1 Karotte ≈ 80 g“) | M |
| FA-332 | Externe Angaben wie „1,5 TL Zucker“ oder „2 Tassen Mehl“ werden über die Tabelle automatisch in g/ml umgerechnet | M |
| FA-333 | Mengenangaben in Rezepten werden intern auf g/ml normiert und daraus hochgerechnet (Rezept → 1 Portion → N Portionen) | M |
| FA-334 | Fehlt eine Umrechnungsregel → nicht-abrupte Eingabeaufforderung statt Berechnung mit erdachten Werten (FA-800) | M |
| FA-335 | **Rohmengen-Annahme:** Nährwerte gelten für Rohware; alle Mengen werden in Rohmengen erfasst (z. B. Reis roh, nicht gekocht). Gewichtsverlust/-gewinn durchs Kochen (Wasserverlust) wird in V1 nicht modelliert; die Portionsrechnung bleibt auf Rohmengen | M |

#### 5.4.4 Rezeptbuch (Tagesplan)

Neben dem Kalender existiert das **Rezeptbuch** als eigene Ansicht im Hauptmenü: der Essens-Plan, tagesweise gelistet.

| ID | Anforderung | Prio |
|---|---|---|
| FA-360 | **Rezeptbuch-Ansicht:** im Hauptmenü als eigener Punkt; listet Tage chronologisch. Der Zeitraum wird **im Rezeptbuch selbst** gewählt – Standard die kommende Woche, sonst **beliebige Range bis ein ganzes Jahr** (Starttag + Länge; Voreinstellungen 1/2/4 Wochen). Bei langen Ranges werden Tage virtualisiert (nur sichtbare Bereiche rendern), Tageszusammenfassungen werden vor- oder inkrementell aggregiert. Pro Tag: alle geplanten Essen-/Rezept-Einträge und Einzel-Lebensmittel aus dem Kalender – zusammengeführt inkl. der expandierten Wiederholungs-Instanzen (FA-213) – mit Titel, Portionsanzahl und den berechneten Nährwerten (kcal + Pflichtkern-Makros; volle Details per Tap, FA-325) | M |
| FA-361 | **Tages-Summen:** je Tag die Summe der geplanten Zufuhr direkt vergleichbar mit dem DGE-Bedarf des Profils (Ampel-Logik wie FA-602); Lücken-Tage werden sichtbar markiert (FA-341) | M |
| FA-362 | **Vorschlags-Sichtbarkeit:** die Schließungs-Vorschläge der Mangel-Prognose (FA-614) und die Verbrauchs-Vorschläge (FA-405, V2) erscheinen **im Rezeptbuch tagesweise** auf dem jeweiligen Tag und sind dort per Tap als Essen-Eintrag für genau diesen Tag übernehmbar | M |
| FA-363 | **Keine separate Datenhaltung:** das Rezeptbuch ist eine Anzeige-/Bearbeitungs-Abkürzung; Single Source of Truth bleiben Kalender-/Rezept-Datenbank. Verschieben/Löschen im Rezeptbuch wirkt auf den Kalender-Eintrag; Löschen eines Rezepts markiert betroffene Tage sichtbar | M |

### 5.5 Bestand / Einkäufe

| ID | Anforderung | Prio |
|---|---|---|
| FA-400 | **Einkäufe erfassen:** Datum + Liste von Zutaten mit Mengen (z. B. „13.10.2026: 500 g Karotten, 1 kg Zucker, 500 g Brokkoli (TK)“) | M |
| FA-401 | Eingaben werden in die **Bestandsliste** übertragen; Bestand steigt. **FIFO-Abbuchung ab V1** – Kochen/Essen-Einträge buchen mengen-genau vom Bestand ab (ältester Posten zuerst); reicht der Bestand nicht, wird die Deckungslücke angezeigt, ohne den Bestand unsichtbar negativ zu machen | M |
| FA-402 | Pro Bestandsposten Nährwerte anzeigen. Fehlt das Nährwertprofil lokal → Suche (Suchprovider) oder manuelle Anlage der Zutat | M |
| FA-403 | Kennzeichnung „tiefgekühlt / trocken / …“ als Zusatzattribut (reine Information, keine Logik in V1) | S |
| FA-404 | **MHD/Verfallsdatum:** optionales Feld pro Bestandsposten; Warnliste „läuft bald ab / ist abgelaufen“; ohne MHD-Datum bleibt der Posten einfach ohne Warnung | S |
| FA-405 | **Verbrauchs-Rezeptvorschläge (V2):** aus der MHD-Warnliste und der Bestandsliste lässt sich ein Modus „Verwende was da ist“ starten; die App schlägt Rezepte vor, die den (MHD-kritischen) Bestand möglichst vollständig verwenden, und zeigt an, welche Zutaten zum Bestand passen und welche fehlen | K |
| FA-406 | **Einkaufsplanung aus Fehlbeständen:** die App vergleicht für einen Planungszeitraum (Standard: kommende Woche, sonst wie Rezeptbuch-Range FA-360) den **Bedarf der geplanten Rezepte/Lebensmittel** (Zutatenmengen × Portionen, inkl. Serien-Instanzen FA-213, umgerechnet auf Rohmengen FA-335) mit dem **Bestand** (FIFO-Posten FA-401) und erzeugt daraus die **Fehlbestandsliste als Einkaufszettel**. Die Liste lässt sich per Tap ganz oder in Teilen in einen neuen Einkauf übernehmen (FA-400) | M |
| FA-407 | **Einkaufsdetails:** pro Einkauf ein **Markt** (freier Name, aus Historie vorbefüllt) und pro Position eine **Produktkategorie** (Seed-Katalog: Milchprodukte, Obst, Gemüse, Snacks, Getränke, …), **Menge** und **Preis**; fehlende Angaben können bewusst frei gelassen werden, ohne die App zu blockieren (FA-800) | M |
| FA-408 | **Marktvorschlag (Preise rein lokal):** wurde eine Zutat schon einmal gekauft, schlägt die App beim Erfassen den Markt vor, bei dem sie zuletzt (bzw. im Schnitt am günstigsten) gekauft wurde; die Vorbefüllung ist nur Vorschlag und jederzeit änderbar. Keine Online-Preisabfragen – Preisdaten stammen ausschließlich aus der eigenen Einkaufshistorie (Entscheidung O-6) | S |
| FA-409 | **Preis- und Mengenverläufe:** je Zutat/Produkt die Entwicklung von Preis und gekaufter Menge über die Zeit (einfacher Linien- bzw. Balkenverlauf, ggf. Ø-Preis pro kg/l); basiert nur auf den selbst erfassten Einkäufen; „Marktsuche“ zeigt die Preisunterschiede nach Markt aus der Historie | S |
| FA-410 | **Barcode an der Zutat:** optionales Barcode-Feld; Eingabe (manuell oder gescannt, FA-411) löst einen automatischen Provider-Lookup aus (Standard: Open Food Facts, FA-502) und füllt die Zutaten-Maske vor (FA-501); Commit bleibt beim Nutzer (FA-304) | M |
| FA-411 | **Kamera-Barcode-Scanner:** kommt in V2 (Kamera-Berechtigung, Barcode-Erkennung) neben der manuellen Barcode-Eingabe (FA-410); schlägt er fehl oder ist die Kamera nicht verfügbar → normale Suche/manuelle Erfassung (FA-800) | S |

### 5.6 Suchprovider, Parser, In-App-Backend

> Die **verbindliche Ausgestaltung** der Backend-Schnittstelle (Endpunkte, Draft-Schemas, Fehlermodell, Adapter-Interface, Consent- und Offline-Verhalten) liegt in **[`docs/proxy-api.md`](proxy-api.md)**; Abweichungen werden dort dokumentiert.

| ID | Anforderung | Prio |
|---|---|---|
| FA-500 | **In-App-Backend (Node/TypeScript; Entscheidung O-4):** eingebettetes Node.js-Backend innerhalb der App (z. B. nodejs-mobile), lauscht ausschließlich auf **127.0.0.1** – kein LAN-/Netz-Exposure, daher keine Authentifizierung nötig. Ruft die Provider ab, parst strukturiert und liefert JSON an die UI; dadurch Wartung der Parser ohne App-Release. In den Einstellungen deaktivierbar | M |
| FA-501 | Pro Entitätsart existiert **eine Eingabemaske** (Zutat, Rezept, Aktivitätsvorlage, Kategorie, Profil, Einkauf, …); Parser/Proxy **vorbefüllt** diese Maske – der Nutzer prüft, korrigiert und committet | M |
| FA-502 | **Suchprovider-Auswahl und -Reihenfolge** (Entscheidung O-3 – APIs zuerst): 1. **Open Food Facts** (offizielle API), 2. USDA FoodData Central (optional ergänzend), 3. Website-Provider **naehrwertrechner.de**, 4. **fddb**, 5. **rewe.de/rezepte** (Rezepte). Auswählbar im UI (Dropdown/Badges); Standard bei Nährwertabfragen: Open Food Facts | M |
| FA-503 | Parser-Fehler → keine App-Fehler, sondern klarer Hinweis + angebotene manuelle Erfassung | M |
| FA-504 | Provider-Interface mit klarer Vertragsdefinition (JSON-Schema pro Entität), damit weitere Quellen ohne App- und Proxy-Rework nachrüstbar sind | M |
| FA-505 | Provider-Adapter im Backend sind einzeln konfigurierbar (aktiv/inaktiv, Reihenfolge), jede Antwort wird mit Provider- und Abfragedatum protokolliert, damit die Herkunft der übernommenen Daten nachvollziehbar bleibt | S |
| FA-506 | UI und Backend stimmen sich beim Start per Versions-Handshake ab (interne API-Version; Inkompatibilität → Hinweis). Übernommene Daten tragen in der **Datenbank** Quelle und Abfragedatum (`quelle`, `abgefragt_am`), nicht nur im Backend-Log | M |
| FA-507 | **Provider-Einwilligung (O-8):** bevor die App einen Suchprovider das erste Mal kontaktiert, muss der Nutzer ihn **einmalig explizit bestätigen** (Open Food Facts, USDA, naehrwertrechner.de, fddb, rewe.de/rezepte – jeder einzeln). Die Einwilligung wird mit Datum protokolliert (`provider_consent`), ist in den Einstellungen jederzeit sichtbar und **widerrufbar**; ohne Einwilligung wird der Provider nie angerufen – auch nicht für Barcode- oder Rezept-Anfragen (FA-410, FA-306) | M |
| FA-508 | **Offline-Funktion:** alle Kernfunktionen (Kalender, Rezeptbuch, Bestand, Statistik, Export/Import, Serien) laufen **komplett offline**. Online-Funktionen (Provider-Suche, Barcode-Lookup) werden nur auf **ausdrückliche Nutzeranforderung** ausgeführt, nie automatisch im Hintergrund. Der Online-/Offline-Zustand ist jederzeit sichtbar; offline werden Suchanfragen mit klarem Hinweis blockiert statt mit Fehlerklick abgebrochen, bereits geladene Suchergebnisse und Provider-Daten bleiben aus dem Cache nutzbar (`abgefragt_am`, FA-506) | M |

### 5.7 Statistiken

| ID | Anforderung | Prio |
|---|---|---|
| FA-600 | **Ernährungsstatistik** pro Profil und Zeitraum (Tag/Woche/Monat/freier Zeitraum): zugeführte Gesamtmenge je Nährstoff, detailliert, gruppiert nach Nährwertkategorien | M |
| FA-601 | **Durchschnitt pro Tag** im Vergleich zu den **DGE-Empfehlungen**, abhängig von Alter/Gewicht des Profils (Referenzwerte in einer Tabelle, nicht hart kodiert). Ausgestaltung (Rev. 14): `reference_dge.empfohlen_tag` steht in der **Anzeigeeinheit** des Nährstoffs pro Tag, intern wird auf µg normiert (`empfohlen_tag × normfaktor_nach_µg`); fehlt die passende Zeile (unseeded Altersgruppe/Geschlecht), erscheint „Referenzwert fehlt – ergänzen/überspringen“ (FA-800) – **kein stiller Fallback** auf eine andere Altersgruppe. Verbindliche Pruefung abgeschlossen (Rev. 46, TC-DGE-04): Seed-Werte gegen DGE/ÖGE 3. Auflage 2025 geprueft und korrigiert, Quellen im Seed dokumentiert | M |
| FA-602 | Visualisierung: Balken-/Ring-Diagramme, Ampellogik (unter/innerhalb/über DGE), Tooltip mit Zahlenwerten. Schwellen (Rev. 14): „innerhalb“ = **± 10 %** um die Empfehlung (relative Toleranz, K-Default); reine Anzeige-Logik, nie eine Sperre | M |
| FA-603 | **Aktivitätsstatistik im Profil:** wie viel Zeit in welcher **Kategorie** mit welchen Aktivitäten verbracht wurde; geschätzter **Kalorienverbrauch** aus Vorlagen-kcal/h × Dauer (orientierend) | M |
| FA-604 | Vergleich zweier Zeiträume | K |
| FA-610 | **Zähllogik für die Zufuhr:** Intake = Σ über alle Kalender-Einträge vom Typ „Essen/Rezept“ bzw. „Essen/Zutat“ × Portionsanzahl im Zeitraum. Teilportionen (z. B. 0,5) sind erlaubt. Reste-Abrechnung („nur die Hälfte gegessen“ mit Portionsangabe beim Eintrag) als Ausbaustufe | M |
| FA-611 | **Grundumsatz/Energiebilanz:** Grundumsatz (Mifflin-St-Jeor aus Gewicht/Größe/Alter/Geschlecht) × PAL-Faktor als Gesamtumsatz, Bilanz gegen die Zufuhr aus FA-610 – Ausbaustufe V2 | K |
| FA-612 | **Kategorie-Filter:** dieselbe Filter-Chip-Logik wie FA-214 gilt auch in den Statistiken (Zeitraum × Kategorie); gefilterte Anteile werden ausgegraut/transparent gezeigt statt entfernt | S |
| FA-613 | **Mangel-Prognose (V1; Fenster einstellbar):** die App erkennt, welche Nährstoffe im **Prognose-Fenster** noch fehlen. Das Fenster ist **einstellbar**: Standard **14 Tage (2 Wochen)** – Tagesauflösung ist für die Vorschlagsqualität zu unruhig, 2 Wochen glätten Tages- und Wochenzyklen sinnvoll; zulässig sind 1–365 Tage (bis ein ganzes Jahr). Berechnung: DGE-Bedarf (FA-601) × Fenstertage − erwartete Zufuhr der geplanten Essen-Einträge im Fenster inkl. Aggregation der Wiederholungs-Instanzen (FA-610, FA-213). Anzeige je Nährstoff als Liste/Ring mit Ampel; „unvollständig erfasste“ Tage werden gekennzeichnet, nicht als 0 gezählt (FA-341) | M |
| FA-614 | **Schließungs-Vorschläge (V1):** zu jeder Prognose-Lücke werden Lebensmittel- und Rezept-Vorschläge vorgeschlagen, die die Lücke **im gewählten Prognose-Fenster** schlössen (z. B. Nüsse, Snacks, Getränke), mit Menge, die die Lücke über die Fensterlänge hinweg abdeckt. Vorschlags-Reihenfolge: 1. lokal vorrätige Zutaten (Bestand), 2. lokal gespeicherte Zutaten/Rezepte, 3. externe Suche über das In-App-Backend (FA-502). Ein Vorschlag lässt sich per Tap als Essen-Eintrag in den Kalender übernehmen | M |

### 5.8 Robustheit, Eingabelogik

| ID | Anforderung | Prio |
|---|---|---|
| FA-800 | Fehlende Berechnungsgrundlagen (Nährwerte, Umrechnungen, Profildaten für DGE) lösen **niemals einen Absturz** aus. Stattdessen: Dialog „Es fehlen Daten: X, Y – bitte ergänzen / überspringen / abbrechen“ | M |
| FA-801 | Für **jede** persistente Entität existiert eine Anzeige- und Eingabemaske (CRUD), konsistent aufgebaut | M |
| FA-802 | Alle Statistik-, Kalender- und Rezeptrechnungen laufen über zentrale **Calculation-Services** mit Unit-Tests (Einheiten-Umrechnungen sind die häufigste Fehlerquelle) | M |

### 5.9 Datenbankstruktur, Seed-Daten und Testfälle

> Der **verbindliche Test-Katalog** (Testfall-Tabellen je FA-Gruppe, Fixtures, Traceability zu den Abnahmekriterien, CI-Ausführung) liegt in **[`docs/testkatalog.md`](testkatalog.md)**; FA-854/855 sind dort ausgegestaltet.

| ID | Anforderung | Prio |
|---|---|---|
| FA-850 | **Eigene Entwurfsphase für die Datenbankstruktur vor der App-Umsetzung:** ER-Modell und Tabellenschema werden zuerst vollständig entworfen und dokumentiert (Abschnitt 6 ist die Ausgangsskizze); Ziel-Datenbank ist **SQLite**. Anpassungen am Schema während der Umsetzung sind ausdrücklich erlaubt und werden versioniert (Migrationen statt Handumbau) | M |
| FA-851 | **Jedes Profil erhält eine eigene Datenbank** (eine SQLite-Datei pro Profil). Profilwechsel = Datenbankwechsel; Löschen eines Profils löscht seine Datenbankdatei vollständig. Die nutzende DB-Library muss mehrere gleichzeitig verwaltete Datenbankverbindungen unterstützen (aktives Profil + Zugriff auf Katalog-/Referenztabellen) | M |
| FA-852 | **Seed-Daten:** Datenbanken und Tabellen werden beim ersten Start bzw. bei der Profil-Anlage **vorab mit grundlegenden Daten gefüllt**: Einheiten-Umrechnungstabelle (FA-331), Standard-Kategorien (Sport, Arbeit, Studium, Kochen/Rezepte, Hygiene, Haushalt, …), Nährstoff-Katalog (alle Nährwerte mit Kategorie und Einheit, FA-323), DGE-Referenzwerte (FA-601) sowie optional einige Beispiel-Zutaten/Rezepte zum Einstieg | M |
| FA-853 | Fehlen Seed-Daten (z. B. Datei beschädigt oder nicht mitgeliefert), werden die betroffenen Tabellen **leer angelegt** und die App läuft trotzdem (Prinzip FA-800); ein Hinweis bietet an, Seed-Daten erneut einzuspielen | M |
| FA-854 | **Ausführliche Testfälle werden zusammen mit der App angelegt und gepflegt** (Test-Katalog im Projekt): Unit-Tests für Calculation-Services (Brennwert-Ableitung FA-329, Unit-Converter, RecurrenceResolver, PortionCalculator), DB-Integrationstests gegen jedes Schema-Migrationslevel, UI-Smoke-Tests der Kernflüsse. Jeder Testfall referenziert seine FA-ID, so bleibt das Lastenheft rückverfolgbar | M |
| FA-855 | Testfälle nutzen die Seed-Daten als wiederverwendbare Test-Fixtures; ein separater Datensatz synthetischer Test-Profile/-Rezepte stellt deterministische Statistik-Ergebnisse sicher | S |

### 5.10 Design und Bedienbarkeit

| ID | Anforderung | Prio |
|---|---|---|
| FA-900 | Modernes Design, **Orientierung an „Simple Time Tracker“** (F-Droid): klare Flächen, kräftige Kategoriefarben, große Touch-Targets, Dark-Mode | M |
| FA-901 | Konsistente Farb- und Icon-Sprache; Kategorien erhalten eigene Farbcodes, die im Kalender sichtbar sind | M |
| FA-902 | Bedienbarkeit: Swipe-/Tap-Gesten im Kalender, Undo beim Löschen | S |
| FA-903 | **Barrierefreiheit:** TalkBack-Beschriftungen, Kontrast-Anforderungen, Touch-Ziele min. 48 dp | S |

### 5.11 Teilen zwischen Geräten (V3)

| ID | Anforderung | Prio |
|---|---|---|
| FA-910 | **Bluetooth-Schnittstelle (V3):** direkter Austausch zwischen der App auf zwei Android-Geräten per BLE/WLAN-Direct; eigener Menüpunkt **„Teilen“** im Hauptmenü (FA-001); überträgt das Export-Bundle-Format (FA-104) als Grundlage | K |
| FA-911 | **Austauschbare Objekte:** einzelne **Aktivitäten, Rezepte, Zutaten oder ganze Profile** sind wählbar; beim Empfang werden sie sauber in die empfangende Datenbank integriert (neue IDs, Referenzen bleiben erhalten); ein empfangenes Profil wird als neues Profil mit eigener Datenbank angelegt (FA-851) | K |
| FA-912 | **Empfangs-Dialog:** Vorschau der eingehenden Objekte mit Bestätigung vor dem Übernehmen; bereits vorhandene Objekte werden als Konflikt angezeigt (überspringen oder als neues Objekt anlegen); Import folgt den FA-800-Grundsätzen und scheitert nie mit Absturz | K |

## 6. Datenmodell (Skizze)

> Geltungsbereich: Dieses Schema ist Ausgangspunkt der Entwurfsphase (FA-850) und gilt **pro Profildatenbank** (FA-851); Seed-/Katalogdaten werden beim Anlegen jeder Profildatenbank eingespielt (FA-852). Die **verbindliche Ausgestaltung** (ER-Modell, vollständiges DDL, Seed-Inhalte, Migrationen, Test-Fixtures) liegt in **[`docs/datamodel.md`](datamodel.md)**; Abweichungen zwischen Skizze und Ausgestaltung sind dort dokumentiert.

```
profile(id, name, geburtsdatum, geschlecht, gewicht_kg, groesse_cm, aktivitaetslevel)

category(id, name, farbe, icon)
activity(id, profil_id, titel, beschreibung, kategorie_id, prioritaet,   -- beschaeftigt|abwesend|verfuegbar
         start, ende, vorlage_id, rezept_id, portionen)
activity_template(id, titel, beschreibung, kategorie_id, dauer_default,
                  kcal_pro_stunde)
recurrence(id, aktivitaet_id, typ, intervall, wochentage[], tag_im_monat,
           tag_im_jahr, startdatum, enddatum NULL)                       -- mehrere pro Aktivität; Ausnahmen/Instanz-Editing erst V2 (FA-212)

ingredient(id, name, basis_einheit,             -- 'g' | 'ml'
           stueckgewicht_g NULL, dichte_g_pro_ml NULL, barcode NULL)  -- FA-410
nutrient(id, name, kategorie,                    -- vitamin|mineral|spurenelement|lipid|amino|alkohol|…
         einheit)                                 -- 'mg' | 'µg' | 'ml' (nur Wasser); je Nährstoff fest (FA-322)
ingredient_nutrient(ingredient_id, nutrient_id, wert_normiert_pro_100,    -- normiert je Nährstoff-Einheit (FA-322), Referenz 100 g/ml
                    quelle NULL, abgefragt_am NULL)                        -- Herkunft (FA-506)
-- kcal wird nicht gespeichert, sondern per Brennwert-Ableitung errechnet (FA-329):
-- kcal = Eiweiß×4 + Kohlenhydrate×4 + Fett×9 + Ballaststoffe×2 + Alkohol×7  (pro g)

recipe(id, titel, typ, teilschritte, kalorien_soll_pro_portion)  -- reiner Anzeige-/Referenzwert, kein Muss (FA-302)
recipe_ingredient(recipe_id, ingredient_id, menge, einheit)               -- g|kg|ml|l|TL|EL|Tasse|Stueck
unit_conversion(id, einheit, faktor_ml, default_g_faktor_ml)
ingredient_unit_override(ingredient_id, einheit, gramm)                    -- nutzerspezifisch, überschreibt Default

shopping_category(id, name, farbe NULL)                                    -- Seed-Katalog: Milchprodukte, Obst, Gemüse, Snacks, … (FA-407)

purchase(id, profil_id, datum, markt)                                      -- Markt frei oder aus Historie (FA-407/408)
purchase_item(id, purchase_id, ingredient_id, menge, einheit, zustand,     -- z. B. 'TK' | 'trocken' | 'frisch'
              shopping_category_id NULL, preis NULL,                       -- Produktkategorie + Preis (FA-407)
              mhd NULL, uebrig_gelassen NULL)                              -- MHD (FA-404); Reste-Anteil K (FA-610)

reference_dge(nutrient_id, altersgruppe, geschlecht, empfohlen_tag)        -- Referenzwerte, nicht hart kodiert

provider_consent(provider, akzeptiert_am NULL)                             -- einmalige Einwilligung pro Provider (FA-507, O-8)

settings(schluessel, wert)   -- u. a. Prognose-Fenster in Tagen, Standard 14, 1–365 (FA-613), Standard-Kategorien-Filter (FA-214),
                             -- Sprache (FA-106), Währung (FA-106)
```

Hinweise zum Modell:

- Nährwerte liegen **zeilenweise pro Nährstoff** in einer Zuordnungstabelle (`ingredient_nutrient`), **intern µg-normiert** (FA-322), nicht als breite Spaltenstraße → neue Nährstoffe sind migrationsfrei ergänzbar.
- Energie (kcal) ist ein Sonderfall: chemische Energie lässt sich nicht in Milligramm messen. Festlegung (O-2, FA-329): kcal wird **abgeleitet, nicht gespeichert** – aus den Makro-Nährwerten inklusive Ballaststoffen (× 2) und Alkohol (× 7). Einheiten sind nährstoffspezifisch (FA-322: mg/µg/ml, intern auf µg normiert).

## 7. Architektur: MVVM-Schichten (React Native / TypeScript)

```
┌─────────────── View (React-Komponenten) ───────────────────────────┐
│  KalenderScreen · RezeptbuchScreen (Tagesplan) · RezeptScreen ·     │
│  StatistikScreen · CRUD-Masken ·                                    │
│  MainScreen (Hauptmenü)                                             │
├─────────────── ViewModel (Zustand-/MobX-Store + Selektoren) ───────┤
│  KalenderViewModel · RezeptViewModel · BestandViewModel ·           │
│  StatistikViewModel · ProviderSearchViewModel                       │
├─────────────── UseCase / Domain-Services (rein TypeScript, testbar) ─┤
│  RecurrenceResolver · PortionCalculator · UnitConverter ·           │
│  EnergyCalculator (Brennwert-Ableitung, FA-329) ·                   │
│  NutritionAggregator · DgeComparator · OverlapDetector              │
├─────────────── Repository (Interfaces + Implementierungen) ──────┤
│  KalenderRepository (SQLite + expo-calendar) · RezeptRepository ·   │
│  IngredientRepository · PurchaseRepository · ExportRepository       │
├─────────────── Datenquellen ──────────────────────────────────────┤
│  SQLite (lokal, Single Source of Truth, expo-sqlite über DbDriver-Port) ·      │
│  Systemkalender (expo-calendar, Sync via expo-task-manager) ·       │
│  In-App-Backend (fetch/axios, REST/JSON)                           │
└───────────────────────────────────────────────────────────────────┘
```

ViewModels halten nur Darstellungszustand (Stores/Selektoren) und delegieren Berechnung an UseCases → Unit-Tests ohne UI möglich. Dependency Injection per Kontext-Factory oder Tsyringe.

Hinweis zur Datenhaltung: Die lokalen SQLite-Datenbanken (eine pro Profil, FA-851) sind die architektonische Vorgabe aus Abschnitt 5.9; das Schema aus Abschnitt 6 wird in der Entwurfsphase (FA-850) verbindlich ausgearbeitet und darf während der Umsetzung paketweise angepasst werden.

## 8. Nicht-funktionale Anforderungen

- **Datenschutz:** Gesundheits- und Essverhaltensdaten (Nährwerte, Gewicht, Alter) sind sensibel; Verarbeitung rein lokal auf dem Gerät, keine Cloud-Pflicht, keine Werbe-/Tracking-SDKs. Datenschutz gilt für **alle** externen Anfragen: Nährwert-, **Lebensmittel-, Barcode- und Rezept-Suchen** – sie gehen nur an die gewählten, **einmalig vom Nutzer bestätigten Provider** (FA-507, O-8) und werden in den Einstellungen transparent dokumentiert (welcher Provider erhält welche Daten, Attributions-Pflicht von Open Food Facts); nur Suchbegriffe/Nährwert- bzw. Rezeptabfragen, keine persönlichen Daten; keine Telemetrie, keine Konten. Barcode-Abfragen gehen nur an den gewählten Provider (Standard Open Food Facts); **Preisdaten werden ausschließlich lokal aus der eigenen Einkaufshistorie gebildet** – keine Online-Preisabfragen (O-6). DSGVO-Prüfung, falls später Sync/Backup über Drittanbieter angeboten wird.
- **Robustheit:** keine unbehandelten Fehler bei fehlenden Daten (FA-800); Import/Parsing scheitert niemals mit Absturz, sondern führt zu Hinweis und Nachfrage.
- **Performance:** Wochenansicht bleibt auch mit mehreren hundert Einträgen flüssig (lazy render, FlatList/FlashList).
- **Testbarkeit:** Umrechnung, Energie-Ableitung (FA-329), Wiederholungslogik, Statistik = Unit-Tests; UI-Smoke-Tests.
- **Sprache (V1-Mehrsprachigkeit):** UI ab V1 auf **Deutsch, Englisch, Französisch, Italienisch, Spanisch** (alle Texte als Ressourcen, i18n-Framework ab Tag 1, kein festkodierter Text); Sprachumschalter in den Einstellungen mit Länderflaggen (Flaggen stehen konventionell für die Sprachen, Fallback bei Fehlen: Deutsch); Restansichten ohne Übersetzung fallen sichtbar auf Deutsch zurück.
- **Lizenz/Vertrieb (Entscheidung O-5):** Vertrieb **ausschließlich über F-Droid**; daher nur FOSS-Libraries (keine proprietären SDKs, keine Google-Play-Services-Abhängigkeiten im Kern), Lizenz **LGPL-3.0** (bewusst gewählt; Hinweis: LGPL ist primär eine Bibliotheks-Lizenz, für eine Gesamt-App zulässig, üblicher wäre GPL-3.0). Das In-App-Backend ist eingebettet und optional deaktivierbar; ohne es stehen lokale Suche und manuelle Erfassung bereit.

## 9. Phasenplanung (Meilensteine)

| Meilenstein | Inhalt |
|---|---|
| **M1 – Fundament** | Projektsetup, **Datenbankentwurf (ER-Modell, Schemadefinition, Migrationen)**, Seed-Daten-Anlage, Profil-CRUD inkl. **Profil-Datenbanken (FA-851)**, MVVM-Gerüst, Design-System, **Test-Katalog-Anlage (FA-854)** |
| **M2 – Kalender & Aktivitäten** | Wochenansicht, Aktivitäten, Wiederholungen, Prioritäten, Kategorien, Vorlagen, Kalender-Sync, Kategorie-Filter (FA-214) |
| **M3 – Zutaten & Rezepte** | Zutaten-CRUD mit Nährwertprofil, Rezept-CRUD, Portions- und Einheiten-Umrechnung, lokale Suche, **In-App-Backend (Node/TS) mit Provider-Adaptern** (Open Food Facts zuerst, darauf folgend die Website-Provider), **Provider-Einwilligung (FA-507) und Offline-Funktion mit Ergebnis-Cache (FA-508)** |
| **M4 – Integration Kochen** | Aktivität „Kochen“ mit Rezeptvorschlag, Teilschritte, Portionen, Nährwertdetails, **Rezeptbuch-Grundansicht (FA-360/361/363)** |
| **M5 – Bestand & Einkäufe** | Einkaufserfassung mit **Markt/Produktkategorie/Menge/Preis (FA-407)**, Bestandsliste inkl. **FIFO-Abbuchung (FA-401)**, MHD-Warnliste (FA-404), **Einkaufsplanung aus Fehlbeständen (FA-406)**, **Barcode-Feld + Provider-Lookup (FA-410)**, Warn-/Nachfrage-Logik (FA-800) |
| **M6 – Statistiken** | Ernährungs- und Aktivitätsstatistik, DGE-Vergleich, Profil-Wechsel und -Vergleich, **Mangel-Prognose mit Schließungs-Vorschlägen (FA-613/614)**, Rezeptbuch-Vorschlagsansicht tagesweise (FA-362), Kategorie-Filter (FA-612) |
| **M7 – Export/Import, Sprachen & Feinschliff** | JSON-Export/Import, **Mehrsprachigkeit DE/EN/FR/IT/ES (FA-106)**, **Preis-/Mengenverläufe und Marktvorschläge (FA-408/409)**, Design-Feinschliff, Stabilitätstest |
| **M8 – Ausbaustufe** | iOS über dieselbe Codebasis (O-1), Serien-Editing und Ausnahmen (FA-212), Grundumsatz-Bilanz (FA-611), Reste-Abrechnung (FA-610), Verbrauchs-Rezeptvorschläge (FA-405), **Kamera-Barcode-Scanner (FA-411)**, **Bluetooth-Teilen zwischen Geräten (FA-910–912, V3)**, weitere Such-Provider |

**Umsetzungsstand (Rev. 55):** M1 abgeschlossen (DB-Artefakte + Scaffold). Die **M2-Domänenlogik ist vollständig umgesetzt und getestet** (PR #142–#145): UnitConverter, DAOs + RecipeRepository (abbrechbarer unresolved-Loop, FA-305), Bestand/FIFO/MHD, RecurrenceResolver (Wanduhr/DST-fest), NutritionAggregator + DgeComparator – 64 automatisierte Tests (L1/L2) in CI je PR. Danach folgten Aktivitäten/Wochenansicht/Vorlagen/Statistik (PR #147), Kalender-Sync (#148, Anhang C T-8), Proxy-API-Kern (#149) und die Provider-Adapter mit Fixtures/Golden-Drafts (TC-PRV 01–06); danach die Mangel-Prognose (TC-FEH 01–04/06), der Backend-Client mit Handshake-Retry (FA-505/506), Export/Import als JSON-Bundle (FA-104, TC-EXP 01–04) der Zwei-Profile-Vergleich (FA-103, TC-EXP-05) der Backend-Startprozess (FA-500, P1/P9, TC-START 01–03; nodejs-mobile-Glue dünn) und die I18n-Grundlage (FA-106, TC-I18N 01–03: fünf Sprachen, Deutsch-Fallback, Währung je Profil) sowie der DB-Compat/Upgrade-Pfad (TC-DBC 01–09: transaktionale Migrationen inkl. Rollback, Seed-Check mit FA-800-Re-Import-Hinweis, Profil-Isolation und -Löschung FA-851) sowie als erster echter App-Screen die Wochenansicht (FA-202/204/214: WochenansichtViewModel + useWochenansicht + WochenansichtScreen, ISO-Kalenderwoche, Tagesgruppierung, FA-800-Lade-Hinweis; Demo-Daten bis zur Geräte-Verdrahtung) sowie die Bootstrap-Übergabe E2 (Migrations-/Seed-Bundle ohne node:fs, E2-Payload aus app.db inkl. provider_consent über BackendClient an das Backend – FA-500/505/507) sowie die Datenquelle als Live-Verdrahtung des ersten Screens (`src/app/Datenquelle`: app.db/Profil-DB über das Bundle, aktives Profil in app_settings, Profil-Wechsel/‐anlegen/‐löschen mit FA-800-Regeln, Wochenansicht-Lader je Profil; App.tsx nutzt sie mit ExpoDriver statt Demo-Daten) sowie die Kategorie-Filter-Chips auf der Wochenansicht (FA-214: `KategorieDao`/`kategorieLader()` liefern die Seed-Kategorien, Auswahl graut Instanzen aus statt sie zu entfernen, Summen bleiben vollständig, FA-800-Regeln) sowie die Profil-Wechsel-UI (FA-852: Profil-Chips im WochenansichtScreen, Wechsel über `Datenquelle.wechseln()` mit neu erzeugten Ladern; Wochenansicht-/Kategorie-Lader lösen den Profil-Treiber je Aufruf frisch auf, FA-800-Sicherheit gegen veraltete Treiber) sowie die Kochen-Planung (FA-300/302/303/324: `src/core/kochen/KochenPlanung` mit Rezept-Vorschlaegen inkl. abgeleiteter kcal, sequenziellen Teil-Aktivitaeten im Zeitraum-Block, Portions-Skalierung nur fuer die Gesamtanzeige, FA-341-Luecken-Hinweisen; `uebernehmen()` legt eine essen_rezept-Aktivitaet an) und der Kochen-Flow-UI (KochenViewModel/useKochen/KochenScreen: Vorschlagsliste, Plan-Vorschau mit FA-322-Anzeige-Einheiten, FA-800-I18n-Hinweise, Übernehmen; App-Tabs Wochenansicht/Kochen) sowie die TC-FEH-05 Tap-Übernahme (FA-614/FA-362: `MangelPrognose.uebernahmeZutat()` legt aus einem vorrätigen/lokalen Schließungs-Vorschlag eine essen_zutat-Aktivität am gewählten Tag an – externer Vorschlag nur über die Provider-Suche (FA-507), FA-800-Hinweise für Menge/Zutat/Fenster; MangelViewModel/useMangel/MangelScreen als dritter App-Tab mit Ampel-Anzeige, Lücken-/Unvollständig-Hinweisen (FA-341) und Tap-Übernahme) sowie das Rezeptbuch (FA-360–363: `src/core/rezeptbuch/Rezeptbuch` tagesweise mit Range 1–365 Tage inkl. FA-800-Range-Fehler, Serien-Instanzen mit Portionen, Tages-Summen mit DGE-Ampel über die Pflichtkern-Zeilen, kcal abgeleitet (Atwater FA-329), Lücken-Tage kenntlich (FA-341), gelöschte Rezept-Referenz bleibt sichtbar mit FA-363-Hinweis statt Absturz; RezeptbuchViewModel/useRezeptbuch/RezeptbuchScreen mit Range-Chips 1/2/4 Wochen + 1 Jahr als vierter App-Tab) sowie das Rezept-Anlegen lokal (FA-301/302/305/340: `src/core/rezept/RezeptAnlegen` mit Pflichtkern-Prüfung je Zeile (abbrechbarer Loop FA-305: Überspringen/Abbrechen erhält den Entwurf, Speichern bleibt möglich und meldet Lücken kenntlich FA-341), FA-800-Hinweisen bei leerem Titel/Menge 0; `RezeptAnlegenViewModel`/`useRezeptAnlegen`/`RezeptAnlegenScreen` als fünfter App-Tab – der Provider-Draft-Zweig folgt mit der Such-UI) sowie die Suchprovider-UI mit Provider-Draft-Commit (FA-501..507: `src/core/suche/SucheCommit` mit Einwilligung pro Provider in `provider_consent` (FA-507, setzen/lesen/widerrufen), Suche über BackendClient E6 mit URL-Encoding, BackendFehler-Durchreich und FA-800-Mapping (app_ohne_backend, CONSENT_REQUIRED/REVOKED → Hinweise); Commit durch den Nutzer FA-503 – Draft-Vorbefüllung wird erst auf Übernehmen zur Zutat mit den angegebenen µg-normierten Nährwerten (quelle = providerId); `SucheViewModel`/`useSuche`/`SucheScreen` als sechster App-Tab mit Provider-Chips, Einwilligungs-Toggle, Trefferliste mit Fidelity/Lücken-Hinweis (FA-341); `Datenquelle.suche()`/`appTreiber()`) sowie der FA-362-Finish (Schliessungs-Vorschläge der Mangel-Prognose erscheinen tagesweise im Rezeptbuch: `RezeptbuchViewModel` mit optionaler `MangelPrognose` liefert die Vorschläge zum geladenen Zeitraum (vorraetig → lokal → extern, FA-614), der Tap auf dem Tag übernimmt als essen_zutat für GENAU diesen Tag (Start <Tag>T12:00, 100 g/ml) und der Eintrag erscheint nach sofortigem Nachladen im Rezeptbuch; extern nur über die Suche (FA-507), FA-800-Hinweise statt Absturz) sowie die E7-Rezept-Suche (RecipeDraft als Vorbefuellung der Rezept-Anlegen-Maske, FA-501..505/302/305/329: `src/core/suche/RezeptSuche` – Suche `/api/v1/search/recipes` mit URL-Encoding und results-Filter auf `kind === 'recipe'`, `draftZuRezeptEntwurf` mappt den Draft in einen Rezept-Entwurf: Einheiten-Mapping ('Tasse' → 'tasse_250', 'Stueck' → 'stueck', unbekannt → 'g'), lokale Zutaten-Aufloesung per Name (case-insensitiv), offene Zeilen kenntlich mit Zuordnungs-Hinweis (FA-305), FA-302-Hinweis bei Provider-Portionen > 1 statt stiller Skalierung, providerKcal nur als Hinweis und nie als kcal-Soll (FA-329); Suchart-Chips Zutaten/Rezepte im SucheScreen, Uebergabe per `onRezeptEntwurf` als Vorbelegung in die Rezept-Anlegen-Maske (Titel/Typ/Schritte/Zeilen + kenntliche Hinweise, FA-800-I18n)) sowie die Altersgruppen-Ableitung aus dem Geburtsdatum (FA-601/FA-852: `dgeReferenz()` liest geburtsdatum/geschlecht aus der Profil-DB und leitet die DGE-Altersgruppe über `alterVonGeburtsdatum`/`altersgruppeVonAlter` ab; ohne Profil-Zeile gilt weiter die Seed-Gruppe '25-51' als dokumentierter Anzeige-Default, unlesbares Datum fällt kenntlich auf den Default zurück statt Absturz (FA-800), beim Profilwechsel zieht die Referenz sofort nach; fehlende Referenzzeilen anderer Gruppen bleiben kenntliche FA-800-Hinweise, TC-DGE-02) sowie die nodejs-mobile-Verdrahtung (FA-500/505/506, P1/P9: `src/backend/start/EmbeddedEinstieg` als dünner Glue-Einstieg des Embedded-Node – startet den BackendStartProzess, meldet den 127.0.0.1-Port idempotent an die App; `src/app/BackendVerdrahtung` auf der RN-Seite validiert das Start-Signal (ausschliesslich 127.0.0.1 mit gueltigem Port), faehrt den FA-506-Handshake und faellt kenntlich auf `app_ohne_backend` zurueck (FA-800); App.tsx ersetzt den Platzhalter-Port durch die echte Verdrahtung, SucheViewModel/SucheScreen bekommen den verbundenen Client oder null) sowie die Maestro-Flow-Vorbereitung (TC-UI-Geräte-Fälle, FA-854: `.maestro/` mit sechs statisch validierten Flows für die umgesetzten Screens – Erstnutzung/Profil-Chips (TC-UI-01), Rezept-Anlegen mit FA-305-Assert (02), Rezeptbuch-Ranges (04), Kochen (06), Wochenansicht mit KW-Navigation `woche-zurueck`/`woche-vor` + Kategorie-Chips (09), Backend-aus/Flugmodus mit FA-800-Assert (11); Validierung als Vitest-Test, Geräteläufe via `npm run test:maestro`) sowie die Verbindungs-Begrenzung TC-DBC-10 (FA-851: `Datenquelle.schliesseInaktiveTreiber()` schliesst nach jedem Profilwechsel/-anlegen/-loeschen alle inaktiven Profil-Treiber - max. 2 offene Verbindungen (app.db + aktives Profil), Beobachter `offeneProfilVerbindungen()`; Reopen nach Wechsel mit vollständigen Daten (Isolation TC-DBC-06 unberuehrt), App.tsx zieht `profilTreiber` beim Wechsel nach) sowie die Statistik-Auswertung als siebter App-Tab (FA-600..603, TC-UI-07: `src/core/statistik/Statistik` mit Zeit + orientierendem kcal-Verbrauch je Kategorie (NUR Vorlagen-kcal/h, FA-603/208) und DGE-Ampel der durchschnittlichen Tages-Zufuhr über NutritionAggregator + DgeComparator (± 10 %, FA-601/602), FA-341-Hinweise für unvollständige Tage/Fehlwerte statt stiller 0, FA-800-Zeitraum-Prüfung; `Datenquelle.statistik()` mit frischer Treiber-Auflösung (FA-852), StatistikViewModel/useStatistik/StatistikScreen mit Range-Chips 7/14/28 Tage) sowie die Einkaufsplanung aus Fehlbestaenden (FA-406/407, TC-FIF-05/06/07: `src/core/einkauf/Einkaufsplanung` – Bedarf der geplanten Rezepte/Zutaten im Planungszeitraum (Zutatenmengen × Portionen, inkl. Serien-Instanzen FA-213, Rohmengen g/ml FA-333) gegen den FIFO-Bestand (FA-401), offene Rezeptzeilen kenntlich (FA-334/FA-305), Essen-Eintraege ohne Zutat/Menge als unvollstaendig (FA-341); Uebernahme der Auswahl als Einkauf (FA-400/407) mit optionalem Markt aus der Historie (FA-408), FA-800-Zeitraum-Pruefung; EinkaufsplanungViewModel/useEinkaufsplanung/EinkaufsplanungScreen als achter App-Tab; FA-408/409-Vertiefung: Preis-/Mengenverlauf je Zutat in der Einkaufsmaske einsehbar (`verlauf()`, letzte Einkaeufe mit Datum/Menge/Preis/Markt) und Markt-Vorbefuellung aus dem letzten Einkauf DER gewaehlten Zutat (`marktVorschlagFuer()`, sonst haeufigster Markt der Historie)) sowie die Maestro-Flow-Erweiterung (FA-854: acht statisch validierte Geraete-Flows – neu TC-UI-05 Einkauf (Range-Chips + Laden) und TC-UI-07 Statistik (Range-Chips + Laden), testID-Scan über src/ + App.tsx)) sowie die verbindliche DGE-Referenzwerte-Pruefung (FA-601 abgeschlossen, TC-DGE-04: Seed `005_reference_dge.sql` gegen DGE/ÖGE-Referenzwerte 3. Auflage 2025 verifiziert – Korrekturen Vitamin A 850/700 µg RAE, Vitamin E 8/8 mg, Vitamin K 70/60 µg, Folat 300 µg FÄ, Jod 150 µg (Revision 2025), Kalium 4000/4000 und Natrium 1500/1500 (unisex-Schätzwerte, Stand 2016), Wasser 2600/2600 ml (Getränke + feste Nahrung), Eiweiß exakt 0,8 g/kg BG (56/48 g), Ballaststoffe w 30 g; Quellen-Kommentar je Block im Seed, Spiegel in `bundle.ts` synchron) sowie die Profil-Verwaltung aus der Wochenansicht (FA-100/FA-105: Umbenennen- und Lösch-Bestaetigungs-Dialog unter den Profil-Chips – Umbenennen aendert NUR den Anzeigenamen in `profile_registry` (ID/DB-Datei/Daten unberuehrt, max. 80 Zeichen, FA-800-Strukturfehler `NAME_UNGUELTIG`), Loeschen erst nach Bestaetigung mit FA-800-Hinweis statt Absturz) sowie das Aktivitaet-Anlegen aus der Tageszelle (FA-205: Tap auf den Tageskopf oeffnet die Neues-Ereignis-Maske mit vorbelegtem Datum – Titel, Start, Dauer in Minuten, Kategorie-Chips; Validierung im Kern `AktivitaetAnlegen` (TITEL_FEHLT/ZEITRAUM_UNGUELTIG/KATEGORIE_FEHLT als strukturierte FA-800-Fehler, Dialog bleibt offen), einfache Einzel-Aktivitaet, Wiederholungen folgen mit FA-207-Editing separat; TC-DBC-11) sowie das Serien-Editing V1 (FA-212: `AktivitaetBearbeiten` – Serie NUR als Ganzes bearbeiten, Basisfelder + komplette Regelmenge werden transaktionell ersetzt, Regel-Validierung mit FA-800-Strukturfehlern, Ganz-Serien-Loeschen inkl. calendar_sync-Aufraeumen; UI: Tap auf eine Instanz oeffnet den Bearbeiten-Dialog mit Vorbefuellung, Regel-Chips, Loeschen erst nach zweitem Tap; TC-REC-10) sowie die Balken-/Ring-Diagramme in der Statistik (FA-602, Issue #115: `src/core/statistik/DiagrammDaten` + `react-native-svg` – DGE-Balken je Nährstoff mit Ampel-Färbung (unterhalb rot / innerhalb grün / oberhalb orange / Referenz fehlt grau), Fuellbreite bei 150 % gekappt mit echtem Anteil im Tooltip, fehlende Referenz als kenntliche Leerzeile statt stiller 100-%-Balken (FA-800), Zufuhr 0 → kein Balken / minimal → sichtbarer 2-%-Strich; Ring-Donut der Kategoriezeit mit Palette-Rotation, exakt 100 % gerundet mit Rest-Ausgleich / exakt 360° Winkel, voller Kreis als Circle-Fallback, Legende mit Tooltips (Name, Minuten, Anteil, kcal); Diagramm-Daten als reine Funktionen ohne RN-Import) sowie den Vergleich zweier Zeiträume (FA-604, Issue #117: `src/core/statistik/ZeitraumVergleich` – beide Zeiträume über die Statistik-Kernlogik geladen, Delta = B − A, Prozentdelta relativ zu A (null bei A = 0, kein stiller Fallback FA-800), DGE-Zufuhr je Naehrstoff in der Anzeigeeinheit, Kategorien als Vereinigungsmenge (Sortierung nach wertB absteigend), Gesamtsummen; UI: Vergleichsbereich im StatistikScreen mit eigenem Von-Feld + Range-Chips + Vergleichen-Button, FA-800-Zeitraum-Fehler als Hinweis statt Absturz, 3 neue i18n-Keys × 5 Sprachen) sowie den Kategorie-Filter in den Statistiken (FA-612, Issue #120: dieselbe Filter-Chip-Logik wie FA-214 – `Statistik.lade` nimmt einen optionalen `WochenansichtFilter` und meldet `gefilterteKategorieId`, die Zeilen der gefilterten Kategorie erscheinen im StatistikScreen ausgegraut (Opacity + Hinweistext), ALLE Zeilen und Summen bleiben vollständig statt entfernt zu werden, DGE unverändert; Chips über `kategorieLader()` mit FA-800-Fehlern als leere Chip-Leiste, testIDs filter-chip-alle/filter-chip-<id>, neuer i18n-Key filter_gefiltert × 5 Sprachen) sowie die Naehrwert-Detailansicht pro Rezept/Zutat (FA-325, Issue #75: `src/core/nutrition/NaehrwertDetail` – alle verfuegbaren Naehrwerte gruppiert nach Naehrwertkategorien in Katalog-Reihenfolge; Zutat pro 100 g/ml in der Anzeigeeinheit (µg-normiert / normfaktor) inkl. kcal/100 (Atwater FA-329); Rezept pro Portion (FA-302) als Summe ueber die Zeilen, unresolvierte Zeilen kenntlich statt stiller 0 (FA-341/FA-800); `NaehrwertDetailScreen` + Hook als neunter App-Tab mit Suchart-Chips, Suchfeld, Trefferliste und Gruppen-Detail; 11 neue i18n-Keys × 5 Sprachen) sowie die Nährwerte je Bestandsposten (FA-402, Issue #94: `src/core/stock/BestandNaehrwerte` – pro offenen FIFO-Posten die Pflichtkern-Nährwerte auf die Restmenge skaliert (intern µg-normiert pro 100 g/ml, Anzeige = Wert / normfaktor_nach_µg), MHD-Kennzeichnung je Posten nach FA-404 (abgelaufen / läuft bald ab bei Vorwarnung 3 Tage / ok, ohne MHD keine Warnung); fehlt das Nährwertprofil → `profilVollstaendig = false` + fehlende Pflichtkern-Namen als FA-800-Basis (Suche über Suchprovider oder manuelle Anlage der Zutat, nie still leere Werte); `Datenquelle.bestandLader()` mit frischer Treiber-Auflösung (Bootstrap + Profilwechsel/-löschung); `BestandScreen` + `useBestand` als zehnter App-Tab mit Aktualisieren-Button, MHD-Warnungen und FA-800-Hinweisen; 7 neue i18n-Keys × 5 Sprachen) sowie den Verbrauchs-Vorschlagsmodus (FA-405, Issue #97: "Verwende was da ist" – `src/core/stock/VerbrauchsVorschlaege` schlägt aus der MHD-Warnliste (FA-404) und dem FIFO-Bestand (FA-401) Rezepte vor, die den MHD-kritischen Bestand möglichst vollständig verwenden: Abdeckung des kritischen Bestands je Rezept (Verbrauch auf den Rest gekappt, Posten je Zutat + Einheit aggregiert), Sortierung absteigend, Zutaten kenntlich in passt/fehlt (FA-800), unresolvierte Zeilen als fehlende_zeilen kenntlich statt stiller 0 (FA-305/341); Modus als Toggle im BestandScreen mit `Datenquelle.verbrauchsLader()` (frisch je Aufruf, FA-852); 7 neue i18n-Keys × 5 Sprachen) sowie das Barcode-Feld an der Zutat (FA-410, Issue #102: `src/core/suche/BarcodeLookup` – optionales Barcode-Feld mit App-seitiger Format-/Prüfziffernkontrolle (EAN-8/UPC-A/EAN-13), automatischer Provider-Lookup über E8 `GET /api/v1/barcode/{code}` (Standard openfoodfacts FA-502) mit Draft-Vorbefüllung in die Trefferliste (FA-501), Commit durch den Nutzer (FA-304/FA-503), 404 NOT_FOUND → keine Treffer ohne Fehler-Dialog (FA-503); lokale Zutat mit gleichem Barcode wird zuerst geprüft (Hinweis statt Duplikat, offline FA-800-sicher); Barcode-Eingabe im SucheScreen (testIDs suche-barcode/-barcode-laden/-barcode-lokal), 4 neue i18n-Keys × 5 Sprachen; Kamera-Scanner folgt FA-411/V2) – 296 automatisierte Tests gesamt; offen sind TC-UI (Geräteläufe) und TC-PRF.

## 10. Abnahmekriterien

1. Alle **M**-Anforderungen sind laut Test-Katalog (FA-854) bestanden; kein unvollständiger Pflichtkern-Loop offen (FA-340).
2. Wochenansicht rendert 500 Einträge/Woche ohne spürbares Ruckeln; KW-Navigation/Swipe reagiert sofort (FA-202/204).
3. Ein neues Rezept inkl. vollständiger Pflichtkern-Nährwerte ist in einer geführten Sitzung in ≤ 3 Minuten anlegbar (FA-304/305).
4. Profilwechsel wechselt die Datenbank (FA-851); Daten des inaktiven Profils sind nicht sichtbar.
5. FIFO-Abbuchung: Kochen einer Rezeptportion reduziert den Bestand korrekt; Deckungslücken werden angezeigt (FA-401).
6. Bei deaktiviertem In-App-Backend bleibt die App voll nutzbar ohne externe Suche (FA-500).
7. Export → Import auf leerer Installation rekonstruiert alle Profildaten inkl. Kalender-Einträgen (FA-104).
8. Zielplattform: **Android 10+ (API 29)**; UI-Smoke-Tests auf Referenzgerät; Zielband 400–600 kcal erscheint nur als Anzeige (FA-302).
9. Mangel-Prognose: für das einstellbare Fenster (Standard 14 Tage, 1–365) wird je Nährstoff „Bedarf − geplante Zufuhr“ angezeigt; ein Schließungs-Vorschlag (Menge bezogen auf das Fenster) lässt sich per Tap als Essen-Eintrag übernehmen (FA-613/614).
10. Kategorie-Filter: gefilterte Wochenansicht lädt schnell und zeigt nicht gefilterte Termine ausgegraut (FA-214).
11. Rezeptbuch: die Tagesansicht listet geplante Rezepte/Lebensmittel mit Nährwerten und Tages-Summen – auch über eine von-bis-Range bis ein ganzes Jahr ohne spürbares Ruckeln (Virtualisierung); Vorschläge sind pro Tag sichtbar und per Tap in den Kalender übernehmbar (FA-360–363).
12. Einkaufsplanung: der Bedarf geplanter Rezepte einer Wochenplanung (inkl. Serie „jeden 2. Sonntag“) minus Bestand ergibt die Fehlbestandsliste; die Liste lässt sich in einen Einkauf übernehmen, der mit Markt, Produktkategorie, Menge und Preis gepflegt ist (FA-406/407).
13. Sprachwechsel zwischen DE/EN/FR/IT/ES direkt in den Einstellungen (Umschalter mit Länderflaggen); Kalender, Rezepte, Bestand, Statistik und Import/-export sind vollständig übersetzt, ohne Datenverlust (FA-106).
14. Datenschutz/Offline: ohne erteilte Einwilligung verlässt **keine** Anfrage das Gerät (auch nicht Barcode-/Rezept-Suchen) – per Netz-Beobachtung geprüft; im Flugzeugmodus sind Kalender, Rezeptbuch, Bestand und Statistik voll nutzbar, Suchen zeigen einen Offline-Hinweis statt Fehler (FA-507/508).

## 11. Risikoregister

| Risiko | Wirkung | Gegenmaßnahme |
|---|---|---|
| Provider blockiert oder stellt ab (Website-Scraping) | Externe Suche fällt aus | APIs zuerst (O-3), Antwort-Caching, manuelle Erfassung bleibt |
| Parser-Bruch nach Website-Rework | Falsche/leere Vorschläge | Parser im In-App-Backend versioniert (FA-500), Validierung vor Masken-Füllung (FA-501) |
| Android-Batterieoptimierung stoppt Hintergrund-Sync | Kalender-Sync hinkt | Zusätzlich Sync on-start/on-change statt nur Background-Job; Nutzer-Hinweis |
| Eingebettetes Node-Runtime inkompatibel (nodejs-mobile + Expo, Geräteunterschiede) | Backend startet nicht | Fallback lokale Suche + manuelle Erfassung (FA-500); Kompatibilität früh in M3 testen |
| Multi-DB-Komplexität (mehrere offene DB-Verbindungen, FA-851) | Fehlverhalten bei Profilwechsel | DB-Integrationstests pro Migrationslevel (FA-854) |
| F-Droid-Repro-Builds mit React Native | Vertrieb verzögert | Dependencies festnageln, keine Binär-Blobs, Build-Pipeline früh einrichten |
| Große Ranges (bis 1 Jahr) in Rezeptbuch/Prognose | Performance-Einbruch, Akkuverbrauch | Virtualisierung + inkrementelle/vorberechnete Tages-Aggregation (FA-360); Umfang in Abnahmekriterium 11 geprüft |
| DGE-Referenzwerte-Lizenz | Tabelle evtl. nicht frei verteilbar | Referenzwerte als Seed-Daten (FA-852) mit Quellenangabe, nutzeranpassbar |
| Prognose basiert auf geplanten, nicht konsumierten Einträgen | Mangel-Prognose kann Wirklichkeit verfehlen | Ausweis als Planungs-/Prognose-Wert; Kennzeichnung unvollständig erfasster Tage (FA-341); Abgleich mit tatsächlicher Zufuhr (FA-610) in der Rückblick-Statistik |
| Übersetzungsaufwand für 5 Sprachen ab V1 | M7/Fertigstellung verzögert sich | i18n-Framework und Text-Bausteine ab Tag 1 (M1), Kern-Flüsse zuerst übersetzt, sichtbarer Deutsch-Fallback; Gemeinschafts-Anpassungen nach Release denkbar (F-Droid) |
| BLE-Kompatibilität zwischen Android-Geräten (V3) | Teilen-Funktion unzuverlässig | Späte Phase (M8/V3), Übertragung über das robuste Export-Bundle (FA-104), Empfang nur nach Vorschau+Bestätigung (FA-912); als K-Stufe planbar ohne V1-Risiko |

## 12. Anhang

### Anhang A – Getroffene Entscheidungen

| ID | Frage | Entscheidung |
|---|---|---|
| **O-1** | Tech-Stack | **React Native + Expo, TypeScript** (zunächst Kotlin nativ gewählt, auf Wunsch des Auftraggebers geändert). Frontend und Node-Backend vollständig in TypeScript; iOS später über dieselbe Codebasis |
| **O-2** | Energie-Berechnung | kcal wird **nicht gespeichert**, sondern aus den Makro-Nährwerten über Brennwert-Faktoren abgeleitet: **Eiweiß × 4, Kohlenhydrate × 4, Fett × 9, Ballaststoffe × 2, Alkohol × 7** kcal/g (FA-329). Kcal-Angaben von externen Quellen dienen nur dem Rückvergleich und werden angezeigt, nicht übernommen |
| **O-3** | Datenquellen | **Offizielle APIs zuerst:** Open Food Facts als Standard-Provider, USDA FoodData Central optional; danach Website-Provider naehrwertrechner.de, fddb, rewe.de/rezepte über das Provider-Interface (FA-502) |
| **O-4** | Backend | **Eingebettetes Node-Backend (TypeScript, Fastify) ab V1**, läuft intern in der App als Backend und lauscht ausschließlich auf 127.0.0.1 – kein LAN, keine Authentifizierung nötig; optional deaktivierbar (FA-500) |
| **O-5** | Lizenz/Vertrieb | Vertrieb **nur über F-Droid**; Lizenz **LGPL-3.0**; nur FOSS-Libraries, keine proprietären SDKs |
| **O-6** | Preis-/Marktdaten | **Rein lokal:** Preise und Märkte kommen ausschließlich aus der selbst erfassten Einkaufshistorie; keine Online-Preisabfragen (Datenschutz, F-Droid-Freundlichkeit). Erweiterung über das Provider-Interface (FA-504) bleibt möglich |
| **O-7** | Barcode | Barcode-Feld an der Zutat **ab V1** mit Open-Food-Facts-Lookup (FA-410); **Kamera-Scanner in V2** (FA-411); interne Modell-Abstufung wie Provider-Suche (FA-502) |
| **O-8** | Provider-Einwilligung | Einmalige, explizite Zustimmung **pro Provider** vor dem ersten Abruf (auch Rezept- und Barcode-Suchen); protokolliert in `provider_consent`, jederzeit widerrufbar; ohne Einwilligung kontaktiert die App den Provider nie (FA-507) |
| **O-9** | Backend-Vertrag | Das In-App-Backend ist **nur Provider-/Parser-Schicht**: loopback-only (127.0.0.1), zustandslos bzgl. Nutzerdaten, schreibt nie in SQLite, liefert Drafts für die Masken; Commit, Berechnungen und Speicherung bleiben in der App. Verbindlicher Vertrag: `docs/proxy-api.md` (FA-500/504) |

### Anhang B – Änderungshistorie

| Rev. | Inhalt |
|---|---|
| 1 | Ursprüngliche Anforderungen vom Auftraggeber zusammengetragen; Lastenheft-Vorschlag erstellt; offene Punkte O-1 bis O-5 abgefragt |
| 2 | O-1 zu React Native + Expo + TypeScript geändert; Lizenz zu LGPL-3.0 geändert |
| 3 | DB-Requirements ergänzt: Entwurfsphase vor Umsetzung (FA-850), ein Profil = eine Datenbank (FA-851), Seed-Daten (FA-852/853), Test-Katalog (FA-854/855) |
| 4 | Review-Klärungen: eingebettetes Backend auf 127.0.0.1 (FA-500/506), Serienlogik intern + expandierte Instanzen im Systemkalender (FA-201/213), Nährwert-Stufenmodell (FA-340/341), Einheiten pro Nährstoff intern µg-normiert (FA-322), Rohmengen (FA-335), FIFO (FA-401), MHD (FA-404), Prioritäts-Semantik (FA-211), Intake-Zähllogik (FA-610), Barrierefreiheit (FA-903), Abnahmekriterien + Risikoregister ergänzt |
| 5 | Kategorie-Filter (FA-214/612), Mangel-Prognose mit Schließungs-Vorschlägen (FA-613/614), Verbrauchs-Rezeptvorschläge V2 (FA-405) |
| 6 | Rezeptbuch als Tagesplan-Ansicht im Hauptmenü (FA-360–363) |
| 7 | Prognose-Fenster einstellbar (Standard 14 Tage, 1–365), Rezeptbuch-Range im Rezeptbuch selbst wählbar bis 1 Jahr mit Virtualisierung (FA-360/613/614) |
| 8 (→ v0.9) | Restrukturierung: neuer Abschnitt 4 „Anwendungsabläufe“ (zehn Nutzerflüsse mit FA-Querverweisen), Meilensteine als Phasenplanung hinter die NFA verschoben, Datenbank-/Seed-/Test-Abschnitt als 5.9 in die Anforderungen integriert, inline Rev.-Markierungen in Anhang B ausgelagert, veraltete „Proxy im Heimnetz“-Formulierungen durch die Entscheidung „eingebettetes Backend auf 127.0.0.1“ ersetzt |
| 9 (→ v0.10) | Einkaufsplanung aus Fehlbeständen (FA-406, Einkaufsdetails Markt/Produktkategorie/Menge/Preis (FA-407), Marktvorschlag + Preis-/Mengenverläufe rein lokal (FA-408/409, O-6), Barcode-Feld mit OFF-Lookup ab V1 (FA-410, O-7), Kamera-Scanner V2 (FA-411), Bluetooth-Teilen V3 (FA-910–912), Mehrsprachigkeit DE/EN/FR/IT/ES (FA-106), Wiederholungstypen kombinierbar (FA-207a) |
| 10 (→ v0.11) | Datenschutz für alle externen Anfragen (auch Rezept-/Barcode-Suchen) präzisiert; Provider-Einwilligung: einmalige Zustimmung pro Provider, protokolliert und widerrufbar (FA-507, O-8); Offline-Funktion: Kern offline, Online nur auf Anforderung, Ergebnis-Cache (FA-508) |
| 11 (→ v0.12) | Datenbank-Entwurf (FA-850) in `docs/datamodel.md` ausgearbeitet: zwei DB-Dateien (`app.db` + eine je Profil), 25 Tabellen, kcal-View, Seed-Katalog, Migrationen, Test-Fixtures; Skizze in Abschnitt 6 bleibt Überblick, Ausgestaltung ist dort verlinkt |
| 12 (→ v0.13) | API-Vertrag des In-App-Backends in `docs/proxy-api.md` ausgearbeitet: Loopback-Prinzipien, Handshake/Bootstrap, 9 Endpunkte, Draft-Schemas (FA-504), Consent-Erzwingung (FA-507), Offline-Pfad (FA-508), Fehlermodell (FA-503), Adapter-Interface, Testbarkeit; Anhang A um O-8 (fehlend) und O-9 ergänzt |
| 13 (→ v0.14) | Test-Katalog (FA-854/855) in `docs/testkatalog.md` ausgearbeitet: Testpyramide L1–L6 (Vitest/jest-expo/Maestro), TC-Gruppen für Berechnungslogik (Energie, Umrechnung, µg-Normierung, Recurrence, Portion, Aggregation, DGE, Prognose), Bestand/FIFO, Kalender-Sync, DB-Integration, Backend-Vertrag, Provider-Fixtures, Export/Import, UI-Smoke der Abläufe 4.1–4.11, i18n, Performance/Barrierefreiheit; deterministische Fixtures, Abnahme-Traceability 1–14, CI-Konventionen, offene Punkte F-1…F-6 |

| 14 (→ v0.15) | Erster Umsetzungs-Durchlauf dokumentiert: M1 (DB-Artefakte, Scaffold) und die M2-Domänenlogik (UnitConverter, DAOs/Repository, FIFO/MHD/Portion, RecurrenceResolver, NutritionAggregator/DgeComparator) fertig mit 64 automatisierten Tests in CI; **Anhang C (T-1…T-7)** mit verbindlichen Präzisierungen (DbDriver-Port statt ORM, Wanduhr/DST-Semantik, „fehlt ≠ 0“, FIFO/Bestand, Ampel ± 10 %, Altersgruppen-Mapping, Teststand); FA-213/341/601/602 um Ausgestaltungshinweise erweitert; Umsetzungsstand in Abschnitt 9; drizzle-Bezüge durch die umgesetzte DbDriver-Port-Entscheidung ersetzt |
| 15 (→ v0.16) | M2-Domänenlogik Aktivitäten dokumentiert (Wochenansicht mit Serien-Expansion, Überlappungs-/Konflikt-/Filter-Flags FA-202/211/214, Vorlagen-Instanziierung FA-208/209, Aktivitätsstatistik FA-603, TC-OVR); Kalender-Sync-Ebene ergänzt: `SystemCalendarPort` + `CalendarSyncRepository` (FA-200/201/213, TC-KAL-01..05), Migration 0002 `calendar_sync`, **Anhang C um T-8 (Kalender-Sync-Semantik)** erweitert, T-7 auf 80 Tests aktualisiert |
| 16 (→ v0.17) | M3-Start: Proxy-API-Kern umgesetzt gemäss `proxy-api.md` – Fastify-Backend (Endpunkte E1–E9, nur 127.0.0.1, P1–P9), Provider-Registry (aktiv/Reihenfolge/Einwilligung-Spiegel FA-505/507), Ergebnis-Cache mit Offline-Pfad (FA-508), Fehlermodell inkl. CONSENT_REQUIRED/REVOKED, HANDSHAKE_FAILED-Block nach falscher Major-Version (FA-506), Anfrage-Protokoll ohne Nutzerdaten (FA-505), Fake-Adapter für Contract-Tests; echte Provider-Adapter/Fixtures folgen (TC-PRV) |

| 17 (→ v0.18) | M3-Provider-Adapter umgesetzt (FA-502/504/508, TC-PRV 01–06): OFF (API + Barcode, Attributions-Warnung FA-502), USDA (API-Key nur Backend-Config, ohne Key PROVIDER_UNAVAILABLE statt stiller Fallback FA-800), fddb/naehrwertrechner/rewe als Website-Parser („davon Zucker“ → Seed-Katalog FA-322), Fehler wie PARSE_FAILED/OFFLINE/RATE_LIMITED statt Absturz (FA-503), Vorbefuellung als Draft (FA-501/304), Fixtures + Golden-Drafts pro Provider, 114 automatisierte Tests; T-7 aktualisiert |

| 18 (→ v0.19) | Mangel-Prognose umgesetzt (FA-613/614, TC-FEH): `MangelPrognose` auf NutritionAggregator + reference_dge – Fenster 1–365 Tage (Standard 14, außerhalb FensterFehler mit Hinweis FA-800), Bedarf × Fenster − geplante Zufuhr inkl. Serien-Instanzen (FA-213), Lücken-Tage kenntlich gemacht und nicht als 0 verrechnet (FA-341), Schließungs-Vorschläge in fester Reihenfolge vorrätig → lokal → extern (FA-614; Übernahme per Tap = UI, FA-362); 120 automatisierte Tests; T-7 aktualisiert |
| 19 (→ v0.20) | Backend-Client (FA-505/506) und Export/Import als JSON-Bundle (FA-104, TC-EXP 01–04) umgesetzt: Handshake-Retry mit 5 Versuchen und verdoppelndem Backoff, Major-Mismatch blockiert, Dauer-Scheitern → HandshakeFehler mit Fallback `app_ohne_backend` (FA-800); Bundle-Format `lifecompanion-profil` v1 mit schema_version aus db_meta, Import mit vollständiger Validierung vor einer atomaren Aufnahme (kein Halbaufnahme-Zustand), Versions-/Validitäts-Hinweise statt Absturz (FA-800); 129 automatisierte Tests; T-7 aktualisiert |
| 20 (→ v0.21) | Zwei-Profile-Vergleich umgesetzt (FA-103, TC-EXP-05): `ProfilVergleich`/`profilSeite` werten zwei Profil-DBs mit identischer Logik aus – Gesamtzeit und kcal-Verbrauch (Vorlagen kcal/h × Dauer, FA-603), Kategoriezeit je Profil, kcal ø/Tag via Atwater (O-2) über das NutritionAggregat; unvollständig erfasste Tage werden kenntlich gemacht statt still verrechnet (FA-341/FA-800); 131 automatisierte Tests; T-7 aktualisiert |
| 21 (→ v0.22) | Backend-Startprozess umgesetzt (FA-500, P1/P9, TC-START 01–03): `BackendStartProzess` kapselt den kompletten Startpfad des eingebetteten Node-Backends – Fastify-Server mit Standard-Registry, ausschließlich 127.0.0.1 mit app-gewähltem Port (0 = freier Port), idempotenter Start, sauberer Stopp; Start-Fehler strukturiert (`BackendStartFehler`, fallback `app_ohne_backend`, FA-800) mit Wiederanlauf statt Absturz; Loopback-Integration mit `BackendClient` (FA-505/506) getestet; nodejs-mobile-Glue bleibt dünn (startet nur diesen Code, liest den Port); 134 automatisierte Tests; T-7 aktualisiert |
| 26 (→ v0.27) | Datenquelle als Live-Verdrahtung umgesetzt (FA-851..853): `src/app/Datenquelle` orchestriert app.db und Profil-DBs über das Migrations-/Seed-Bundle – versionsbewusste Migrationen (nur Schritte neuer als schema_version, FA-850), Standardprofil bei Erstinbetriebnahme, aktives Profil in `app_settings.aktiv_profil` inkl. Neustart-Szenario, Profil-Wechsel/Anlegen/Löschen mit strukturierten FA-800-Fehlern (`PROFIL_UNBEKANNT`/`LETZTES_PROFIL`), FA-853-Seed-Hinweis mit Weiterbetrieb; `App.tsx` verdrahtet die Wochenansicht live mit ExpoDriver statt Demo-Daten (Initialisierungs-Fehler → FA-800-Hinweis im Screen); 157 automatisierte Tests; T-7 aktualisiert |
| 27 (→ v0.28) | Kategorie-Filter-Chips (FA-214) auf der Wochenansicht umgesetzt: `src/core/dao/KategorieDao` + `Datenquelle.kategorieLader()` (7 Seed-Kategorien, frisch je Aufruf), Filter-Chips im `WochenansichtScreen` (Auswahl/Aufhebung, aktive Markierung, FA-800: Lader-Fehler → leere Chip-Leiste), `useWochenansicht` legt `aktiveKategorieId` offen; Ausgrauen statt Entfernen bleibt über `ActivityRepository` (gefiltert=true, Summen vollständig); 159 automatisierte Tests; T-7 aktualisiert |
| 28 (→ v0.29) | Profil-Wechsel-UI (FA-852) umgesetzt: Profil-Chips im `WochenansichtScreen` (aktives Profil markiert, Tap wechselt über `Datenquelle.wechseln()`), App hält die Datenquelle und erzeugt Wochenansicht-/Kategorie-Lader nach dem Wechsel neu (neue Identität → ViewModel berechnet frisch); FA-800: unbekannte Profil-ID → Warn-Hinweis statt Absturz; `wochenansichtLader()`/`kategorieLader()` lösen den Profil-Treiber je Aufruf frisch auf (Test: vor dem Wechsel erzeugter Lader folgt dem aktiven Profil); 160 automatisierte Tests; T-7 aktualisiert |
| 29 (→ v0.30) | Kochen-Planung (FA-300/302/303/324) umgesetzt: `src/core/kochen/KochenPlanung` – `vorschlaege()` mit abgeleiteten kcal je Portion (Atwater, FA-329), `plane()` mit sequenziellen Teil-Aktivitaeten (FA-300: Schritte mit Dauer ab Start, Schritte ohne Dauer teilen Restzeit bis Fensterende, Ueberschreitung nur Hinweis), Portionszahl skaliert nur die Gesamtanzeige (FA-303; Rezept gilt fuer eine Portion, FA-302), 400–600 kcal reine Anzeige (TC-POR-03), FA-341-Luecken als Hinweise (FA-800), `uebernehmen()` legt EINE essen_rezept-Aktivitaet an (rezept_id + portionen, FA-610-Lesebasis); 166 automatisierte Tests; T-7 aktualisiert |
| 54 (→ v0.55) | Barcode an der Zutat (FA-410, Issue #102): neue Kernklasse `src/core/suche/BarcodeLookup` – optionales Barcode-Feld an der Zutat mit App-seitiger Format-/Prüfziffernkontrolle (EAN-8/UPC-A/EAN-13, Gewichte 1/3 von rechts); manuelle Eingabe (Kamera-Scan folgt FA-411/V2) löst einen automatischen Provider-Lookup aus (E8 `GET /api/v1/barcode/{code}`, Standard openfoodfacts FA-502) und füllt die Trefferliste mit dem Zutaten-Draft vor (FA-501), Commit durch den Nutzer (FA-304/FA-503); 404 NOT_FOUND → keine Treffer ohne Fehler-Dialog (FA-503); lokale Zutat mit gleichem Barcode zuerst geprüft (Hinweis statt Duplikat, offline FA-800-sicher); `SucheViewModel.barcodeSuchen` mit FA-800-Mapping (ungültiger Barcode / kein Backend / Backend-Fehler als Hinweise statt Absturz), Barcode-Eingabe im SucheScreen (testIDs suche-barcode/-barcode-laden/-barcode-lokal), 4 neue i18n-Keys × 5 Sprachen; 8 neue Tests; 296 automatisierte Tests; T-7 aktualisiert |
| 53 (→ v0.54) | Verbrauchs-Rezeptvorschlaege (FA-405, Issue #97): Modus "Verwende was da ist" im Bestand-Screen – neue Kernklasse `src/core/stock/VerbrauchsVorschlaege`: aus der MHD-Warnliste (FA-404) und dem FIFO-Bestand (FA-401) werden Rezepte vorgeschlagen, die den MHD-kritischen Bestand möglichst vollständig verwenden (Abdeckung des kritischen Bestands je Rezept, Verbrauch auf den verfügbaren Rest gekappt, kritische Posten je Zutat + Einheit aggregiert, Sortierung absteigend); je Vorschlag passt-/fehlt-Listen kenntlich (FA-800: nicht still), unresolvierte Zeilen als fehlende_zeilen kenntlich und nicht in die Abdeckung eingerechnet (FA-305/341), Rezepte ohne kritische Zutat bleiben unberücksichtigt, ohne kritischen Bestand leere Liste; `Datenquelle.verbrauchsLader()` mit frischer Treiber-Auflösung (Bootstrap + Profilwechsel/-löschung); Toggle-Button im `BestandScreen` (testIDs bestand-verwende, verwende-<i>/-passt-/-fehlt-/-zeilen-/-leer/-hinweis), 7 neue i18n-Keys × 5 Sprachen; 4 neue Tests; 288 automatisierte Tests; T-7 aktualisiert |
| 52 (→ v0.53) | Nährwerte je Bestandsposten (FA-402, Issue #94): neue Kernklasse `src/core/stock/BestandNaehrwerte` – pro offenen FIFO-Posten (FA-401) die Pflichtkern-Nährwerte auf die Restmenge skaliert (intern µg-normiert pro 100 g/ml, Anzeige = Wert / normfaktor_nach_µg; 100 g Hafer-Rest → 13 700 mg Eiweiß, nach FIFO-Verbrauch 70 g → 9 590 mg), MHD-Kennzeichnung je Posten nach FA-404 (abgelaufen / laeuft_bald_ab bei Vorwarnung 3 Tagen / ok, ohne MHD null = keine Warnung); fehlt das Nährwertprofil → `profilVollstaendig = false` + fehlende Pflichtkern-Namen als FA-800-Basis (Suche über Suchprovider oder manuelle Anlage der Zutat statt stiller Leerwerte); `Datenquelle.bestandLader()` mit frischer Treiber-Auflösung (Bootstrap + Profilwechsel/-löschung); `BestandScreen` + `useBestand` als zehnter App-Tab (Aktualisieren-Button, testIDs bestand-laden/-posten-*/-naehrwerte-*/-profil-fehlt-*, MHD-Warnungen, FA-800-Hinweise), 7 neue i18n-Keys × 5 Sprachen; 4 neue Tests; 284 automatisierte Tests; T-7 aktualisiert |
| 51 (→ v0.52) | Naehrwert-Detailansicht pro Rezept/Zutat (FA-325, Issue #75): neue Kernklasse `src/core/nutrition/NaehrwertDetail` – alle verfuegbaren Naehrwerte, gruppiert nach Naehrwertkategorien (basis/vitamin/mineral/spurenelement/lipid/aminosaeure/alkohol/sonstiges, feste Katalog-Reihenfolge mit deutschen Labels); Zutat: pro 100 g/ml in der Anzeigeeinheit (intern µg-normiert, Anzeige = Wert / normfaktor_nach_µg) inkl. kcal pro 100 aus der Atwater-View (FA-329); Rezept: pro Portion (FA-302) als Summe ueber alle aufgeloesten Zeilen, unresolvierte Zeilen landen kenntlich in `unvollstaendig` statt still als 0 gezaehlt zu werden (FA-341/FA-800), unbekannte IDs -> null; Auswahl-Listen `zutatListe()`/`rezeptListe()`; `Datenquelle.naehrwertDetail()` mit frischer Treiber-Aufloesung (Bootstrap + Profilwechsel/-loeschung); `NaehrwertDetailScreen` + `useNaehrwertDetail` als neunter App-Tab (Suchart-Chips Zutaten/Rezepte, Suchfeld, Trefferliste, Gruppen-Detail, testIDs detail-art-*/-suche/-treffer-*/-ergebnis/-gruppe-*, FA-800-Ladefehler als Hinweis), 11 neue i18n-Keys × 5 Sprachen; 4 neue Tests; 280 automatisierte Tests; T-7 aktualisiert |
| 50 (→ v0.51) | Kategorie-Filter in den Statistiken (FA-612, Issue #120): dieselbe Filter-Chip-Logik wie FA-214 – `Statistik.lade(von, bis, referenz, filter?)` mit `WochenansichtFilter` und neuem Feld `gefilterteKategorieId` im `StatistikErgebnis`; die Zeilen der gefilterten Kategorie werden im StatistikScreen ausgegraut (Opacity 0.4 + Hinweistext), ALLE Zeilen und Summen bleiben vollständig (nicht entfernt, FA-214), DGE unverändert; Filter-Chips im Screen über `kategorieLader()` (frisch je Ladevorgang, FA-800: Lader-Fehler → leere Chip-Leiste statt Absturz), testIDs filter-chip-alle/filter-chip-<id> wie in der Wochenansicht; `StatistikViewModel.lade` reicht den Filter durch (FA-800-Verhalten unverändert), neuer i18n-Key filter_gefiltert × 5 Sprachen; 4 neue Tests; 276 automatisierte Tests; T-7 aktualisiert |
| 49 (→ v0.50) | Vergleich zweier Zeiträume (FA-604, Issue #117): neue Kernklasse `src/core/statistik/ZeitraumVergleich` – beide Zeiträume über die Statistik-Kernlogik (FA-600..603) geladen, reine Vergleichsfunktion `vergleiche()` (mit Vitest prüfbar): Delta = B − A, Prozentdelta relativ zu A (null bei A = 0, kein stiller Fallback FA-800), DGE-Zufuhr je Naehrstoff in der Anzeigeeinheit, Kategorien als Vereinigungsmenge beider Zeiträume (Sortierung nach wertB absteigend, dann wertA), Gesamtsummen Minuten/kcal; `StatistikViewModel.vergleiche()` mappt FA-800-Zeitraum-Fehler auf Hinweise; UI: Vergleichsbereich im StatistikScreen (Zeitraum A = Screen-Auswahl, Zeitraum B mit eigenem Von-Feld + Range-Chips, testIDs statistik-vergleich-von/-range-*/-laden/-hinweis/-leer und vergleich-dge-*/-kat-*/-gesamt, Zeilenformat „Name: A → B (+delta, +x %)“), 3 neue i18n-Keys × 5 Sprachen; 6 neue Tests; 272 automatisierte Tests; T-7 aktualisiert |
| 48 (→ v0.49) | Balken-/Ring-Diagramme in der Statistik (FA-602, Issue #115): neue Kernklasse `src/core/statistik/DiagrammDaten` (reine Funktionen, mit Vitest prüfbar) – `balkenZeilen()`: Ampel-Färbung je DGE-Zeile (unterhalb #E57373 / innerhalb #4CAF50 / oberhalb #FFB74D / referenz_fehlt #757575), Anteil ungekapppt im Tooltip, Fuellbreite min(anteil, 150) mit sichtbarem 2-%-Strich bei minimaler Zufuhr, fehlende Referenz (empfohlen ≤ 0) als kenntliche Leerzeile ohne Fuellung (FA-800); `ringSegmente()`: Donut-Geometrie 120×120 (Zentrum 60/60, Radius 56/32) als SVG-Pfad via react-native-svg (15.8.0, MIT), Prozent gerundet mit Rest-Ausgleich (Summe exakt 100), Winkel exakt (Summe 360), Palette-Rotation, voller Kreis (≥ 359.5°) als Circle-Fallback; StatistikScreen rendert Balken (testID diagramm-balken-*) + Ring mit Legende (testID diagramm-ring / diagramm-legende-*) mit Tooltips (Name: Minuten (Anteil) – kcal); 9 neue Tests; 266 automatisierte Tests; T-7 aktualisiert |
| 47 (→ v0.48) | Serien-Editing V1 (FA-212, TC-REC-10): Serie nur als Ganzes bearbeiten - neue Kernklasse `src/core/aktivitaet/AktivitaetBearbeiten` (bearbeiten: Basisfelder + komplette Regelmenge ersetzt, transaktionell BEGIN/COMMIT mit Rollback; details: Vorbefuellung; loeschen: Serie inkl. recurrence-FK-Cascade und calendar_sync-Aufraeumen); Regel-Validierung (Intervall, Wochentage, Monatstag 1..31, Jahrstag MM-TT mit Schaltjahr-Probe) mit FA-800-Strukturfehlern; UI: Instanz-Tap oeffnet den Bearbeiten-Dialog (Titel/Start/Dauer/Kategorie, Regel-Chips mit Entfernen, Regel-Hinzufuegen mit Typ-/Einheits-/Wochentag-Chips, Enddatum, Loeschen erst nach zweitem Tap), 21 neue i18n-Keys × 5 Sprachen; 7 neue Tests; 257 automatisierte Tests; T-7 aktualisiert |
| 46 (→ v0.47) | Profil-Verwaltung aus der Wochenansicht (FA-100: Umbenennen aendert nur den Anzeigenamen in `profile_registry`, ID/DB-Datei/Daten unberuehrt, `PROFIL_NAME_MAX` 80, FA-800 `NAME_UNGUELTIG`; FA-105: Lösch-Bestaetigungsdialog vor jeder Loeschung) und Aktivitaet-Anlegen aus der Tageszelle (FA-205: Tap auf den Tageskopf oeffnet die Neues-Ereignis-Maske – Titel, Start HH:MM, Dauer in Minuten, Kategorie-Chips; Validierung im Kern `AktivitaetAnlegen` mit strukturierten FA-800-Fehlern, Dialog bleibt offen; einfache Einzel-Aktivitaet, FA-207-Wiederholungen folgen separat); neue Kernklasse `src/core/aktivitaet/AktivitaetAnlegen`, 9 neue Tests (TC-DBC-11); 250 automatisierte Tests; T-7 aktualisiert |
| 45 (→ v0.46) | DGE-Referenzwerte verbindlich geprueft (FA-601, TC-DGE-04): Seed `005_reference_dge.sql` gegen DGE/ÖGE-Referenzwerte 3. Auflage 2025 verifiziert – Korrekturen Vitamin A (850/700 µg RAE, Rev. 2020), Vitamin E (8/8 mg, Rev. 2025), Vitamin K (70/60 µg), Folat (300 µg FÄ, Rev. 2024), Jod (150 µg, Rev. 2025, unisex ab 13 J.), Kalium (4000/4000) und Natrium (1500/1500) als unisex-Schätzwerte (Stand 2016), Wasser (2600/2600 ml, Getränke + feste Nahrung), Eiweiß exakt 0,8 g/kg BG (56000/48000, Tests angepasst), Ballaststoffe w 30000 (mind. 30 g/Tag); unverändert Fett/KH/Zucker (En%-Näherung), Vitamin D 20 µg (fehlende Eigensynthese), Calcium/Magnesium/Phosphor/Eisen/Zink/Selen/Vitamin C/B12; Header von 'Orientierungswerte' auf verbindliche Pruefung umgestellt, Quellen-Kommentar je Block; `bundle.ts`-Spiegel synchron; 241 automatisierte Tests; T-7 aktualisiert |
| 44 (→ v0.45) | Maestro-Flows fuer die neuen Screens ergaenzt (FA-854, TC-UI-05/07): `tc-ui-05-einkauf.yaml` (Range-Chips + Laden, FA-406/407) und `tc-ui-07-statistik.yaml` (Range-Chips + Laden, FA-600..602), Validierungstest auf acht Flows erweitert; 237 automatisierte Tests; T-7 unverändert |
| 43 (→ v0.44) | Einkauf-Vertiefung umgesetzt (FA-408/409, TC-EIN-06/07): Preis-/Mengenverlauf je Zutat (`Einkaufsplanung.verlauf()` – aeltester Einkauf zuerst, Mengen g/ml, mit Markt/Preis) in der Einkaufsmaske je Position einsehbar, Markt-Vorschlag aus dem letzten Einkauf der gewählten Zutat (`marktVorschlagFuer()`) als Vorbefuellung; 237 automatisierte Tests; T-7 aktualisiert |
| 42 (→ v0.43) | Einkaufsplanung aus Fehlbestaenden umgesetzt (FA-406/407, TC-FIF-05/06/07): `Einkaufsplanung`-Kern (Bedarf inkl. Serien FA-213 und Rohmengen FA-333 gegen FIFO-Bestand FA-401, offene Zeilen FA-334/FA-305 kenntlich, FA-341), Uebernahme als Einkauf mit optionalem Markt (FA-400/407/408), `Datenquelle.einkaufsplanung()` mit frischer Treiber-Aufloesung, EinkaufsplanungViewModel/useEinkaufsplanung/EinkaufsplanungScreen als achter App-Tab; i18n-Keys in fünf Sprachen; 235 automatisierte Tests; T-7 aktualisiert |
| 41 (→ v0.42) | Statistik-Screen als siebter App-Tab umgesetzt (FA-600..603, TC-UI-07): `Statistik`-Kern (Zeit + kcal je Kategorie nur aus Vorlagen-kcal/h, DGE-Ampel der Tages-Zufuhr, FA-341-Hinweise, FA-800-Zeitraum-Fehler), `Datenquelle.statistik()` mit frischer Treiber-Auflösung, StatistikViewModel/useStatistik/StatistikScreen mit Range-Chips 7/14/28 Tage und testIDs; i18n-Keys in fünf Sprachen; 230 automatisierte Tests; T-7 aktualisiert |
| 40 (→ v0.41) | Verbindungs-Begrenzung TC-DBC-10 umgesetzt (FA-851): `Datenquelle.schliesseInaktiveTreiber()` haelt nach jedem Profilwechsel/-anlegen/-loeschen max. 2 offene Verbindungen (app.db + aktives Profil), inaktive Treiber geschlossen und aus dem Cache entfernt, Reopen mit vollständigen Daten (TC-DBC-06 unberuehrt), Beobachter `offeneProfilVerbindungen()`, App.tsx zieht `profilTreiber` beim Wechsel nach; 225 automatisierte Tests; T-7 aktualisiert |
| 39 (→ v0.40) | Maestro-Flow-Vorbereitung umgesetzt (TC-UI-Geräte-Fälle, FA-854): `.maestro/` mit sechs Flows (TC-UI-01/02/04/06/09/11) für die umgesetzten Screens inkl. KW-Navigation-testIDs (woche-zurueck/woche-vor) und FA-800-Asserts, `tests/ui/maestroFlows.test.ts` validiert appId/launchApp/testID-Referenzen statisch, `npm run test:maestro` für die CLI; 222 automatisierte Tests; T-7 aktualisiert |
| 38 (→ v0.39) | nodejs-mobile-Verdrahtung umgesetzt (FA-500/505/506, P1/P9): `EmbeddedEinstieg` (E1-Start im Embedded-Node, 127.0.0.1 mit freiem Port, idempotent, Port-Meldung über den nodejs-mobile-Messager – optionale native Runtime-Abhängigkeit), `BackendVerdrahtung` (RN-Seite ohne Fastify-Importe: P1-Signal-Validierung, FA-506-Handshake, kenntlicher app_ohne_backend-Fallback FA-800), App.tsx mit echtem Client-State statt Platzhalter-Port; 218 automatisierte Tests; T-7 aktualisiert |
| 37 (→ v0.38) | Altersgruppen-Ableitung aus dem Geburtsdatum umgesetzt (FA-601/FA-852): `dgeReferenz()` leitet die DGE-Altersgruppe aus geburtsdatum/geschlecht der Profil-DB ab (`alterVonGeburtsdatum` → `altersgruppeVonAlter`), ohne Profil-Zeile gilt der dokumentierte Anzeige-Default '25-51', unlesbares Datum fällt kenntlich auf den Default zurück (FA-800), Profilwechsel aktualisiert die Referenz in App.tsx sofort; fehlende Referenzzeilen anderer Gruppen bleiben kenntliche FA-800-Hinweise (TC-DGE-02); 211 automatisierte Tests; T-7 aktualisiert |
| 36 (→ v0.37) | E7-Rezept-Suche umgesetzt (FA-501..505/302/305/329): `src/core/suche/RezeptSuche` – Suche `/api/v1/search/recipes` mit URL-Encoding und results-Filter auf `kind === 'recipe'`, RecipeDraft → Rezept-Entwurf (`draftZuRezeptEntwurf`) mit Einheiten-Mapping ('Tasse' → 'tasse_250', 'Stueck' → 'stueck', unbekannt → 'g'), lokaler Zutaten-Aufloesung per Name, offenen Zeilen kenntlich (FA-305), FA-302-Hinweis bei Provider-Portionen > 1 (keine stille Skalierung), providerKcal nur als Hinweis, nie als kcal-Soll (FA-329); Suchart-Chips Zutaten/Rezepte im SucheScreen, Uebergabe als Vorbelegung in die Rezept-Anlegen-Maske (FA-800-I18n-Hinweise); 207 automatisierte Tests; T-7 aktualisiert |
| 35 (→ v0.36) | FA-362-Finish umgesetzt: Mangel-Schliessungs-Vorschläge tagesweise im Rezeptbuch (`RezeptbuchViewModel` + optionale `MangelPrognose`, Tap-Übernahme pro Tag als essen_zutat, FA-800-Regeln für extern/ohne Referenz); 201 automatisierte Tests; T-7 aktualisiert |
| 34 (→ v0.35) | Suchprovider-UI + Provider-Draft-Commit umgesetzt (FA-501..507): `src/core/suche/SucheCommit` (Einwilligung FA-507 in `provider_consent`, Suche E6 über BackendClient, Commit FA-503 mit µg-normierten Werten 1:1), `SucheViewModel`/`useSuche`/`SucheScreen` als sechster App-Tab, `Datenquelle.suche()`/`appTreiber()`; 195 automatisierte Tests; T-7 aktualisiert |
| 33 (→ v0.34) | Rezept-Anlegen lokal umgesetzt (FA-301/302/305/340): `src/core/rezept/RezeptAnlegen` (Pflichtkern-Lücken je Zutat, FA-305-Loop-Prüfung mit naechsteOffene, speichern() mit FA-800-Validierung, Speichern mit Lücken kenntlich), `RezeptAnlegenViewModel`/`useRezeptAnlegen`/`RezeptAnlegenScreen` (Typ-Chips, Schritte, Zutatenzeilen, Prüfen/Speichern) als fünfter App-Tab, `Datenquelle.profilTreiber()`; 184 automatisierte Tests; T-7 aktualisiert |
| 32 (→ v0.33) | Rezeptbuch umgesetzt (FA-360–363): `src/core/rezeptbuch/Rezeptbuch` (Tagesliste 1–365 Tage, FA-800-Range-Fehler, Serien-Instanzen inkl. Portionen, Tages-Summen mit DGE-Ampel über die Pflichtkern-Zeilen, kcal abgeleitet FA-329, FA-341-Lücken-Tage, FA-363 verwaiste Referenz bleibt sichtbar mit Hinweis), `RezeptbuchViewModel`/`useRezeptbuch`/`RezeptbuchScreen` (Range-Chips 1/2/4 Wochen + 1 Jahr) als vierter App-Tab; `Datenquelle.rezeptbuch()`; 180 automatisierte Tests; T-7 aktualisiert |
| 31 (→ v0.32) | TC-FEH-05 Tap-Übernahme umgesetzt (FA-614/FA-362): `MangelPrognose.uebernahmeZutat()` (essen_zutat-Aktivität 30 min ab Start, extern nur über Suche FA-507, `UebernahmeFehler`-Codes), `MangelViewModel`/`useMangel`/`MangelScreen` als Mangel-Tab (Fenster 1–365, Ampel, FA-341-Hinweise, Tap-Übernahme mit FA-800-I18n-Hinweisen), `Datenquelle.mangelPrognose()`/`dgeReferenz()`; 177 automatisierte Tests; T-7 aktualisiert |
| 30 (→ v0.31) | Kochen-Flow-UI (FA-300/303) umgesetzt: `KochenViewModel` (FA-800-Mapping der `KochenFehler`-Codes auf I18n-Hinweise in 5 Sprachen, FA-322-Anzeigezeilen via `naehrwertAnzeige()`), `useKochen` (Zustand Auswahl/Portionen/Start + Plan-Vorschau), `KochenScreen` (Vorschlagsliste mit kcal, Portions-/Start-Eingabe, Nährwerte in üblichen Einheiten, Schrittfolge, Übernehmen-Button), `Datenquelle.kochenPlanung()`/`kochenKategorieId()`, App-Tabs Wochenansicht/Kochen; 171 automatisierte Tests; T-7 aktualisiert |
| 25 (→ v0.26) | Bootstrap-Übergabe E2 umgesetzt (FA-500/505/507): `tools/erzeugeBundle.mjs` bettet Migrations-/Seed-SQL als `src/core/db/bundle.ts` ein – die RN-Laufzeit migriert/seeded ohne node:fs, Bundle-Parität getestet; `BootstrapUebergabe` baut die E2-Payload aus app.db (Voll-Spiegel der Provider mit app_settings-Overrides P5, nur erteilte Einwilligungen aus provider_consent FA-507) und übergibt sie über den BackendClient an das Backend (Round-Trip über den echten Server getestet, effectiveConsents/E3-Spiegel); unlesbare app.db → strukturierter `BootstrapFehler` (fallback `app_ohne_backend`, FA-800); 153 automatisierte Tests; T-7 aktualisiert |
| 24 (→ v0.25) | Wochenansicht als erster App-Screen umgesetzt (FA-202/204/214, TC-UI-09-Vorbereitung): MVVM-Kette `WochenansichtViewModel` (rein, Vitest-getestet) → `useWochenansicht`-Hook → `WochenansichtScreen`; ISO-Kalenderwoche mit Donnerstag-Regel inkl. Jahresgrenzen, Mo–So-Rahmen UTC-fest, Tagesgruppierung nach Starttag, Tagessummen, KW-Navigation zurück/vor; gefilterte Instanzen ausgegraut statt entfernt und in Summen enthalten (FA-214); Lade-Fehler → FA-800-Hinweis im Hook statt Absturz; Wochentags-Labels in fünf Sprachen ergänzt (FA-106); App zeigt Demo-Daten bis Bootstrap E2 (Migrations-Bundle folgt); 148 automatisierte Tests; T-7 aktualisiert |
| 23 (→ v0.24) | DB-Compat/Upgrade-Pfad umgesetzt (TC-DBC 01–09): `seedCheck` prüft Katalog-Mindestbestände und liefert FA-800-Re-Import-Hinweis statt Absturz (FA-853), `ProfilVerwaltung` (FA-851) mit strukturierter Löschung inkl. injiziertem Datei-Callback – letztes Profil bleibt bestehen (`LETZTES_PROFIL`), unbekanntes Profil → `PROFIL_UNBEKANNT` (FA-800); Upgrade-Pfad spielt nur neue Migrationsschritte ein, jeder Schritt transaktionell mit komplettem Rollback (FA-850); 141 automatisierte Tests; T-7 aktualisiert |
| 22 (→ v0.23) | I18n-Grundlage umgesetzt (FA-106, TC-I18N 01–03): `src/core/i18n/I18n.ts` mit fünf Sprachen (DE/EN/FR/IT/ES) und Vollständigkeits-Check je Schlüssel, Fallback-Kette gewählte Sprache → Deutsch → Schlüssel (keine rohen Keys, FA-800), Parameter-Interpolation, Sprachwechsel zur Laufzeit ohne Datenverlust; Währung folgt der Profil-Einstellung (`profile.waehrung`, Standard EUR) statt der Geräte-Sprache, Intl-Formatierung mit FA-800-Fallback (Hermes ohne Intl); 137 automatisierte Tests; T-7 aktualisiert |

### Anhang C – Technische Präzisierungen aus der Umsetzung (M1/M2)

Aus der laufenden Umsetzung entstandene verbindliche Präzisierungen – jeweils mit FA-Anker und TC-Abdeckung.
Sie wenden die FA-Anforderungen an, ohne sie zu ändern.

| ID | Thema | Präzisierung |
|---|---|---|
| **T-1** | Treiber-Abstraktion | Das `DbDriver`-Port (`execScript`/`run`/`all`/`close`) mit zwei Implementierungen: `NodeDriver` (better-sqlite3, Tests/CI) und `ExpoDriver` (expo-sqlite, Laufzeit); beide aktivieren `PRAGMA foreign_keys = ON`. Migrationen/Seeds werden aus den Verzeichnissen `migrations/` bzw. `seed/` als sortierte SQL-Schritte geladen; `schema_version`/`seed_version` werden aus dem `NNNN_`-Dateipräfix abgeleitet. **Kein ORM** – explizites SQL pro DAO |
| **T-2** | Serien-Semantik | `expandiere()`/`expandiereAlle()` liefern Wanduhr-Instanzen (`YYYY-MM-DDTHH:MM`, UTC-los → DST-fest, TC-REC-09); Instanzen erben Titel/Uhrzeit/Dauer vom Anker via `instanzFuer()`; Enddatum inklusive (TC-REC-07); nicht existierende Termine (31.02., 29.02.) werden als `ausgelassen` markiert, nie auf Nachbardaten verschoben (TC-REC-04/05); mehrere Regeln einer Aktivität → duplikatfreie Vereinigung (TC-REC-06) |
| **T-3** | Mengen-Umrechnung | Priorität: Zutat-Override (`ingredient_unit_override`) > Dichte > Seed-Default (`default_g_faktor_ml`); ohne Grundlage → `menge_basis: null` + Hinweis (FA-334/FA-800); `parseMenge` akzeptiert Komma (FA-330) |
| **T-4** | Bestand/FIFO | Kaufmengen werden beim Anlegen intern normiert (kg→g, l→ml); FIFO-Abbuchung mit Zuteilungsliste; Bestand bleibt ≥ 0, Mehrbedarf steht als `deckungsluecke` (FA-401); MHD-Warnung nur für Posten mit MHD (FA-404) |
| **T-5** | Lücken-Semantik | „fehlt“ ≠ „bewusste 0“ (FA-341/TC-NRM-05): eine Zeile mit `wert = 0` ist vorhanden; das Fehlen einer Zeile eines Katalog-Nährstoffs (unabhängig von der Stufe) markiert den Tag „unvollständig erfasst“ mit FA-800-Meldung; vorhandene Teilwerte werden trotzdem aggregiert (kein stiller Totalausfall) |
| **T-6** | DGE-Vergleich | `reference_dge.empfohlen_tag` in Anzeigeeinheit pro Tag, intern µg via `normfaktor_nach_µg`; Ampel „innerhalb“ = ± 10 % (relative Toleranz, K-Default); Altersgruppen 15-19 / 19-25 / 25-51 / 51-65 / 65+ (K-Default-Mapping aus dem Profil-Alter); fehlende Gruppe oder Geschlecht „divers“ ohne Seed → „Referenzwert fehlt“ (FA-800), **kein stiller Fallback**; DGE-Seed (aktuell nur 25-51, m/w, FA-852) bleibt verbindlich in M3 zu prüfen |
| **T-7** | Teststand | 296 automatisierte Tests (L1/L2, Vitest) decken TC-ENE, TC-UMR, TC-NRM (04/05), TC-REC, TC-POR, TC-FIF, TC-AGG, TC-DGE, TC-OVR (01–04), TC-KAL (01–05) sowie FA-208/209/603, die Proxy-API-Vertragstests (TC-API 01–12 Kern, Fastify, FA-500–508) , die Provider-Adapter mit Fixtures/Golden-Drafts (TC-PRV 01–06: OFF/USDA/fddb/naehrwertrechner/rewe, Barcode, PARSE_FAILED, Host-Whitelist) sowie die Mangel-Prognose (TC-FEH 01–04/06: Fenster 1–365, Bedarf − Zufuhr inkl. Serien, Vorschlagsreihenfolge vorrätig → lokal → extern, FA-341-Lücken), den Backend-Client (FA-505/506: Handshake-Retry mit verdoppelndem Backoff, Major-Mismatch-Block, Fallback `app_ohne_backend`) und Export/Import (TC-EXP 01–04: Bundle inkl. schema_version aus db_meta, Round-Trip auf frischer Installation inkl. Kalender-Einträge, Versions-/Validitäts-Hinweise FA-800), Zwei-Profile-Vergleich (TC-EXP-05: FA-103, zwei Profil-DBs nebeneinander – Kategoriezeit, kcal-Verbrauch, kcal ø/Tag via Atwater, FA-341-Lücken-Tage kenntlich), Backend-Startprozess (TC-START 01–03: FA-500/P1/P9, 127.0.0.1-Bind mit freiem Port, idempotenter Start, Loopback-Handshake mit dem BackendClient, strukturierter Start-Fehler FA-800), I18n-Grundlage (TC-I18N 01–03: FA-106, fünf Sprachen mit Vollständigkeits-Check, Deutsch-Fallback statt roher Keys, Währung je Profil), DB-Compat/Upgrade-Pfad (TC-DBC 01–09: transaktionale Migrationen inkl. Rollback, Seed-Check mit FA-800-Hinweis, ProfilVerwaltung FA-851), Wochenansicht-ViewModel (TC-UI-09-Vorbereitung: ISO-Kalenderwoche, Tagesgruppierung, FA-214-Ausgrauen, FA-800-Lade-Hinweis; Integrationstest bis SQLite inkl. Serien-Expansion), Bootstrap-E2 (Äquivalent Migrations-/Seed-Bundle ohne node:fs, E2-Übergabe aus app.db inkl. provider_consent), Datenquelle/Live-Verdrahtung (versionsbewusste Migrationen, Profil-Wechsel FA-800-Regeln, FA-853-Seed-Hinweis), Kategorie-Filter-Chips (FA-214: `KategorieDao`/`kategorieLader()`, Chip-Flow bis SQLite – Ausgrauen statt Entfernen, Summen vollständig), Profil-Wechsel-UI (FA-852: Lader folgen dem aktiven Profil, Wechsel-Chips), Kochen-Planung (FA-300/303/324: Vorschlaege, Teil-Aktivitaeten, Portions-Skalierung, uebernehmen) und Kochen-Flow-UI (FA-300/303: Vorschlagsliste, Plan-Vorschau, FA-800-I18n-Hinweise, uebernehmen) sowie die Tap-Übernahme der Mangel-Prognose (TC-FEH-05: `mangelUebernahme.test.ts` – essen_zutat am gewählten Tag mit sofortigem Prognose-Nachzug, extern-Regel FA-507, FA-800-Hinweise, MangelViewModel) sowie das Rezeptbuch (FA-360–363: `rezeptbuch.test.ts` – Tagesliste 1–365 Tage, Serien-Instanzen, Tages-Summen mit Ampel, FA-363 verwaiste Referenz, FA-800-Range-Fehler) sowie das Rezept-Anlegen lokal (FA-301/302/305: `rezeptAnlegen.test.ts` – Pflichtkern-Prüfung FA-340, Loop mit naechsteOffene, Speichern mit kenntlichen Lücken, FA-800-Hinweise) sowie die Suchprovider-UI mit Provider-Draft-Commit (FA-501..507: `sucheCommit.test.ts` – Einwilligung FA-507 setzen/lesen/widerrufen, E6-Suche mit URL-Encoding und BackendFehler-Durchreich, Commit FA-503 mit nur angegebenen µg-normierten Nährwerten und quelle = providerId, FA-800-Mapping ohne Backend und bei CONSENT_REQUIRED/REVOKED) sowie der FA-362-Finish (Mangel-Vorschläge tagesweise im Rezeptbuch: `rezeptbuchVorschlaege.test.ts` – Vorschlagsreihenfolge FA-614, Tap-Übernahme pro Tag als essen_zutat mit sofortigem Nachladen, externer Kandidat → FA-800-Hinweis FA-507, ohne Mangel/Referenz keine Vorschläge) sowie die E7-Rezept-Suche (RecipeDraft als Vorbefuellung der Rezept-Anlegen-Maske: `rezeptSuche.test.ts` – E7-Suche mit URL-Encoding und kind-Filter, Einheiten-Mapping 'Tasse' → 'tasse_250'/'Stueck' → 'stueck', lokale Zutaten-Aufloesung per Name, offene Zeilen kenntlich (FA-305), FA-302-Hinweis bei Portionen > 1 ohne stiller Skalierung, providerKcal nur Hinweis (FA-329), DRAFT_UNGUELTIG bei leerem Namen, FA-800 ohne Backend) sowie die Altersgruppen-Ableitung aus dem Geburtsdatum (FA-601/FA-852: `dgeAlter.test.ts` – Ableitung 25-51/15-19/65+ je Alter, geschlecht folgt der Profil-Zeile, dokumentierter Default '25-51' ohne Profil-Zeile bzw. bei unlesbarem Datum, Profilwechsel zieht die Referenz nach) sowie die nodejs-mobile-Verdrahtung (FA-500/505/506: `verdrahtung.test.ts` – EmbeddedEinstieg E1-Start idempotent P9, P1-Signal-Validierung (fremde Hosts/ungueltige Ports verworfen), FA-506-Handshake gegen echten Server, kenntlicher app_ohne_backend-Fallback ohne Signal/bei Quellen-Fehler/totem Port, Glue-Global als Default-Quelle) sowie die Maestro-Flow-Vorbereitung (FA-854: `maestroFlows.test.ts` – sechs statisch validierte Geräte-Flows in `.maestro/`, appId/launchApp/testID-Referenzen geprüft, KW-Navigation per testID) sowie die Verbindungs-Begrenzung (TC-DBC-10: `verbindungen.test.ts` – Treiber-Sweep haelt max. 2 offene Verbindungen, inaktive Treiber geschlossen, Reopen mit vollständigen Daten, Loeschung schliesst den geloeschten Treiber) sowie die Statistik-Auswertung (TC-STAT 01–05: `statistik.test.ts` – Zeit/kcal je Kategorie nur aus Vorlagen-kcal/h mit Sortierung und Gesamtsummen, DGE-Ampel der Tages-Zufuhr über Pflichtkern-Zeilen, FA-800-Zeitraum-Fehler mit ViewModel-Hinweis, FA-341-Hinweise statt stiller 0, `Datenquelle.statistik()` folgt dem aktiven Profil) sowie die FA-602-Diagramm-Daten (`diagrammDaten.test.ts` – Balken: Ampel-Färbung, Fuellbreite 150-%-Kappung mit echtem Anteil im Tooltip, fehlende Referenz als Leerzeile, 2-%-Strich bei minimaler Zufuhr; Ring: Prozent-Summe exakt 100 mit Rest-Ausgleich, Winkel-Summe exakt 360, Palette-Rotation, Donut-Pfad mit gross-arc-Flag, voller Kreis als leerer Pfad = Circle-Fallback) sowie den FA-604-Zeitraum-Vergleich (`zeitraumVergleich.test.ts` – DGE-Delta + Prozentdelta in der Anzeigeeinheit, Kategorien-Delta inkl. Essen-Eintraege mit Sortierung nach wertB, Gesamtsummen, Prozentdelta null bei A = 0, FA-800-Zeitraum-Fehler mit ViewModel-Hinweis) sowie den FA-612-Kategorie-Filter in den Statistiken (`statistikFilter.test.ts` – gefilterteKategorieId gesetzt/null, Summen und DGE-Zeilen bleiben vollständig statt entfernt zu werden, ViewModel reicht den Filter mit unverändertem FA-800-Verhalten durch) sowie die FA-325-Naehrwert-Detailansicht (`naehrwertDetail.test.ts` – Zutat gruppiert pro 100 g/ml in der Anzeigeeinheit, Rezept pro Portion aus den Zeilen, unresolvierte Zeile kenntlich statt stiller 0, unbekannte IDs -> null, Auswahl-Listen) sowie die FA-402-Bestand-Naehrwerte (`bestandNaehrwerte.test.ts` – Pflichtkern auf die Restmenge skaliert inkl. FIFO-Verbrauch, Zutat ohne Profil als FA-800-Basis, MHD-Kennzeichnung abgelaufen/laeuft_bald_ab/ok/ohne MHD, voll verbrauchter Posten erscheint nicht) sowie die FA-405-Verbrauchs-Vorschlaege (`verbrauchsVorschlaege.test.ts` – Abdeckung des MHD-kritischen Bestands mit Rest-Kappung und Posten-Aggregation, Sortierung absteigend, passt/fehlt kenntlich, unresolvierte Zeilen als fehlende_zeilen ohne Abdeckungsbeitrag, Rezepte ohne kritische Zutat ausgeschlossen, leerer kritischer Bestand → leere Liste) sowie das FA-410-Barcode-Feld (`barcodeLookup.test.ts` – Pruefziffernkontrolle EAN-8/UPC-A/EAN-13 inkl. Fehlerfaelle, lokale Zutat zum Barcode, E8-Lookup Treffer/404-null/Fehler-Durchreich, ViewModel-Mapping ungueltig/lokal/ohne Backend als FA-800-Hinweise) sowie die Einkaufsplanung (TC-FIF-05/06/07: `einkauf.test.ts` – Fehlbestandsliste aus Bedarf (Serien FA-213, Portionen FA-302, g/ml FA-333) minus FIFO-Bestand (FA-401), offene Zeilen FA-334/FA-305 kenntlich, Uebernahme als Einkauf mit optionalem Markt FA-400/407/408, danach Bestand abgedeckt, FA-800-Zeitraum-Fehler, Profil-Folge der Datenquelle) sowie den Einkauf-Verlauf (TC-EIN-06/07: `einkaufVerlauf.test.ts` – Preis-/Mengenverlauf je Zutat aufsteigend mit kg-Normalisierung auf g/ml, Markt-Vorschlag aus dem letzten Einkauf der Zutat, ohne Historie leer/null FA-800-sicher) ab; CI (GitHub Actions, node 22) mit Test+Typecheck auf jeden PR (F-1/F-4 aktiv); Coverage-Report optional per `npm run test:coverage` (F-3-Default, ohne harte Schwellwert-Fails); Mapping in `docs/testkatalog.md` Abschnitt 10 |
| **T-8** | Kalender-Sync-Semantik | Der Systemkalender „LifeCompanion“ ist im Sync-Fenster eine Projektion der App-DB: Serienlogik bleibt App-intern, das Geraet erhaelt nur expandierte Einzel-Events (FA-201/213). LWW pro Instanz (FA-201): das Geraete-Event traegt `aktualisiertAm`, der App-Push `zuletzt_geschrieben` (Wanduhr, minutengenau); bei Gleichstand zaehlt der App-Stand. Externe Aenderungen an Events von Einzel-Aktivitaeten werden in die App-DB uebernommen (Event wird retour angetaktet); an Serien-Instanzen erzeugen sie einen Konflikt-Hinweis (FA-800), da Instanzen den Serienregeln folgen. Fehlende Events werden rekonstruiert, veraltete Mappings samt Geraete-Event entfernt; Events ohne App-Mapping werden als Aktivitaet der Kategorie „Sonstiges“ importiert. Mapping-Tabelle `calendar_sync` (Aktivitaet + Ordinal, weiche Referenz) siehe `datamodel.md` §4.2 |
