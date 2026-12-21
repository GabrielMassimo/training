# Training – persönliche Sport-App

Web-App (PWA) fürs iPhone: Workouts starten, Gewichte pro Übung festhalten, Verlauf und Statistiken ansehen. Der Besitzer ist kein Entwickler.

## Arbeitsregeln

- Antworten immer auf Deutsch, mit kurzen Erklärungen ohne Fachjargon.
- In kleinen Schritten arbeiten. Nach jedem funktionierenden Schritt ein Commit mit klarer deutscher Nachricht.
- Jede Änderung, die man in der App bemerkt, in `CHANGELOG.md` festhalten.
- Vor dem Commit prüfen: `npm run build` läuft ohne Fehler, und der geänderte Ablauf wurde im Browser ausprobiert.
- Nichts bauen, was nicht besprochen ist. Bei Unklarheit erst fragen.

## Technik

| Baustein | Wahl |
|---|---|
| Oberfläche | React + TypeScript mit Vite |
| Speicher auf dem Gerät | IndexedDB über Dexie (`src/db.ts`) |
| Icons | lucide-react, Strichstärke 1,5. Die Zeichen der Leiste, die Pfeile und die Flamme sind eigene Zeichnungen aus der Walnut-Vorlage. |
| Schrift | Walnut: Cormorant Garamond (400 und 700) und DM Sans (400). Noch nicht umgestellte Bildschirme: Source Serif 4 + Systemschrift. Alle liegen mit ihren Lizenztexten in `src/fonts/` und funktionieren offline. |
| Offline und Homescreen | vite-plugin-pwa (Einstellungen in `vite.config.ts`). Eine neue Dateiart (wie zuletzt `webp` und `woff`) muss dort in `globPatterns` stehen, sonst fehlt sie offline. |
| Online stellen | GitHub Pages über `.github/workflows/deploy.yml`, läuft bei jedem Push auf `main` |
| Sync (geplant) | Supabase |

Läuft die Vorschau, während Dateien geschrieben werden, liest sie manchmal eine halb geschriebene Datei und zeigt eine leere Seite („does not provide an export"). Dann die Datei noch einmal speichern und neu laden.

Befehle: `npm run dev` (Vorschau auf http://localhost:5173), `npm run build` (prüft Typen und baut), `npm run preview` (zeigt die fertig gebaute App auf http://localhost:4173, nur dort ist der Offline-Betrieb aktiv), `npm run icons` (erzeugt die PNG-Icons neu aus `public/icon.svg`).

GitHub Pages gibt es im kostenlosen Tarif nur für öffentliche Repos. Deshalb gehört nichts Persönliches in den Code: keine Namen, keine Zugangsdaten. Die Trainingsdaten selbst liegen nur auf dem Gerät.

## Aufbau

- `src/db.ts` – Datenbank und Datentypen
- `src/seed.ts` – Startübungen mit Gewichten und Tipps
- `src/catalog.ts` – Grundrepertoire zum Hinzufügen: die Startübungen und 16 weitere übliche Übungen, jede mit drei Tipps, nach Körperbereich geordnet
- `src/actions.ts` – alles, was Daten verändert (Workout starten, Gewicht setzen, beenden, Training löschen, Körpergewicht eintragen und löschen, Urlaub beginnen und beenden, Übungen hinzufügen, bearbeiten, verschieben und entfernen)
- `src/backup.ts` – Sicherungsdatei erstellen („Daten sichern")
- `src/queries.ts` – alles, was Daten nur liest (ein Training mit seinen Übungen, Liste aller Trainings, Zahlen für die Statistik, Körpergewicht), das Wochenziel `WEEK_GOAL` und der Abstand fürs Wiegen `WEIGH_EVERY_DAYS`
- `src/streak.ts` – Serie und Punkte: die Regeln als Zahlen (`STREAK_MIN`, `POINTS_…`), die Berechnung (`computeStreak`) und die Abfrage (`loadStreak`)
- `src/format.ts` – Zahlen, Zeiten, Datum in deutscher Schreibweise
- `src/Calendar.tsx` – Monatskalender im Verlauf: ein Punkt je Training (gefüllt für Oberkörper, Ring für Unterkörper), ein Tipp auf den Tag öffnet das Training
- `src/StreakFlame.tsx` – Flamme mit den Trainings in Folge oben rechts im Bildkopf des Startbildschirms. Ein Tipp öffnet das Detailfenster mit Wochen in Folge, Punkten, den Regeln und dem Schalter für den Urlaub
- `src/Dialog.tsx` – Detailfenster im Design Walnut (Serie, Körpergewicht): liegt über der Seite, schließt mit Kreuz, Escape oder einem Tipp daneben
- `src/BodyWeightRow.tsx` – Zeile „Körpergewicht" auf dem Startbildschirm: letzter Wert, Hinweis nach einer Woche, Eintragen im Detailfenster
- `src/WeightInput.tsx` – Eingabefeld für ein Gewicht, gemeinsam für Workout und Körpergewicht
- `src/motion.tsx` – Helfer für Bewegung: Zahl rollt bei einer Änderung (`useRoll`), Zahl zählt hoch (`useCountUp`), Haken zeichnet sich (`DrawnCheck`), Elemente gleiten an ihren neuen Platz (`Glide`), Abfrage von „Bewegung reduzieren" (`reducedMotion`)
- `src/TabBar.tsx` – Leiste am unteren Rand (Start, Verlauf, Statistik, Übungen), auf allen Bereichen im Design Walnut. Ihre Farben kommen vom jeweiligen Bildschirm (`--tab-…` in `src/walnut.css`). Während eines Workouts und in der Zusammenfassung ist sie ausgeblendet.
- `src/charts.tsx` – Diagramme (Balken, Linie, kleine Verlaufslinie), selbst gebaut ohne Zusatzbibliothek
- `src/figures.ts` – Strichfiguren zu den 32 Übungen des Repertoires: pro Übung eine Funktion, die aus dem Stand der Bewegung (0 bis 1) die Linien berechnet
- `src/ExerciseFigure.tsx` – zeichnet eine Figur, still oder bewegt
- `src/screens/` – die Bildschirme (Start, Verlauf, Statistik, Übungen, Workout, Zusammenfassung)
- `src/walnut.css` – das Design „Walnut": Farben und Schriften als Variablen (`--wn-…`), Startseite, Leiste, Detailfenster. Alles Neue kommt hierhin.
- `src/styles.css` – das bisherige Design „Apotheke" der noch nicht umgestellten Bildschirme und die gemeinsamen Animationen (`fade-in`, `rise-in` …)
- `src/images/` – die zwei Studiofotos der Startseite (Oberkörper: Hantelbank, Unterkörper: Beinpresse)
- `src/fonts/` – die Schriften mit ihren Lizenztexten
- `docs/walnut-prompts.md` – Prompts für ChatGPT, mit denen der Besitzer Entwürfe und Bilder für die übrigen Bildschirme erstellen lässt

## Datenregeln

- Offline zuerst: Jede Eingabe wird sofort in IndexedDB gespeichert. Die App darf nie auf Netz warten.
- Gewichte immer in kg. Anzeige mit Komma (`47,5`), Eingabe akzeptiert Komma und Punkt.
- Eine Übung hält entweder ein Gewicht in kg oder Wiederholungen fest (Feld `unit`, fehlt es, gilt kg). Der Wert steht in beiden Fällen im Feld `weight`. Anzeige immer über `formatAmount` und `unitLabel` aus `src/format.ts`, nie fest „kg" dahinterschreiben. Wiederholungen sind ganze Zahlen mit Schrittweite 1, die Einheit einer Übung ändert sich später nicht mehr.
- Entfernte Übungen bleiben in der Datenbank (`removedAt`), damit Verlauf und Statistik ihre Werte behalten. Alles, was die Übungen eines Workouts auflistet, filtert mit `isActive` aus `src/db.ts` oder nimmt `loadExercises`. Ganz gelöscht wird eine Übung nur, wenn sie noch keinen Wert hat.
- Die Reihenfolge (`position`) ändert nur `moveExercise` und zählt die Plätze danach lückenlos neu. Neue und wieder aufgenommene Übungen kommen ans Ende ihres Workouts.
- Jeder Datensatz hat eine `id` (Text) und `updatedAt` (Zeitstempel). Das braucht der spätere Sync.
- Die Stoppuhr rechnet immer aus `startedAt`, nie mit einem Zähler. So überlebt sie ein Schließen der App.
- Ein laufendes Workout ist eine Session mit `endedAt: null`. Es gibt höchstens eine.
- Gewichte stehen während des Workouts als Einträge (`entries`) in der Datenbank. Erst beim Beenden wird das Gewicht an der Übung übernommen, nicht erledigte Einträge werden gelöscht.
- Jede Übung hat ihre eigene Schrittweite für Plus/Minus (0,5 · 1 · 2,5 · 5 kg).
- Änderungen an einem Eintrag immer in der Datenbank-Transaktion aus dem gespeicherten Stand berechnen (siehe `saveEntry` in `src/actions.ts`), nie aus dem Stand auf dem Bildschirm. Sonst gehen bei schnellem Tippen Schritte verloren.
- Änderungen am Datenbank-Schema nur über eine neue `db.version(n)`, nie die alte Version umschreiben. Das gilt auch, wenn vorhandene Daten umgebaut werden: Texte und Werte dafür stehen fest in der Version und kommen nicht aus `src/seed.ts`.
- Die Kennung (`id`) einer Übung bleibt, auch wenn ihr Name sich ändert. Muss eine Übung doch unter eine andere Kennung umziehen (Version 4: Bankdrücken zu Schrägbankdrücken, Rückenstrecker zu Hyperextensions), ziehen ihre Einträge (`entries`) im selben Schritt mit. Selbst geänderte Namen und Tipps bleiben dabei stehen.
- Gewichte von vor der App stehen als `earlier` an der Übung (ältestes zuerst, ohne Datum, Quelle: `EARLIER_WEIGHTS` in `src/seed.ts`). Sie erscheinen nur in der Statistik, als Ringe links vor den Trainings, und ändern nie das vorgeschlagene Gewicht.
- Das Körpergewicht steht in der eigenen Tabelle `bodyWeights`. Pro Tag gibt es höchstens einen Eintrag, ein zweiter am selben Tag ersetzt den ersten (`saveBodyWeight`). Werte auf 0,1 kg gerundet, erlaubt sind 20 bis 400 kg.
- Die Erinnerung ans Wiegen ist ein Hinweis auf dem Startbildschirm, sobald der letzte Eintrag `WEIGH_EVERY_DAYS` (7) Tage oder länger her ist. Echte Mitteilungen aufs iPhone gibt es nicht, dafür bräuchte es einen Server.
- Serie und Punkte werden nie gespeichert, sondern jedes Mal aus den Trainings und Urlauben berechnet (`computeStreak` in `src/streak.ts`). Eine Woche (Montag bis Sonntag) zählt ab `STREAK_MIN` (2) Trainings. Eine Woche mit weniger lässt die Serie reißen, außer sie läuft noch oder liegt ganz oder teilweise in einem Urlaub. Punkte: 10 je Training, dazu 2 für jede Woche, die die Serie vor dieser Woche schon gedauert hat (höchstens 20), und 10 extra für das Training, mit dem das Wochenziel erreicht ist. Die Texte in der App nennen diese Zahlen aus den Konstanten, nie fest.
- Urlaube stehen in der Tabelle `vacations` (Version 5). Es läuft höchstens einer (`endedAt: null`). Er endet von Hand oder mit dem nächsten beendeten Training (`finishWorkout`). Endet er am selben Tag, an dem er begonnen hat, wird er gelöscht, damit die Woche nicht als Urlaubswoche gilt.
- Wird ein Training gelöscht, bestimmt `deleteSession` das letzte Gewicht der betroffenen Übungen neu aus dem jüngsten verbleibenden Training. Gibt es keines mehr, bleibt das Gewicht stehen.

## Design „Walnut"

Seit dem 21.12.2026 ist „Walnut" das Design der App: ein ruhiges, warm beleuchtetes Privatstudio, aufgebaut wie ein übersichtliches Trainingstagebuch. Die Startseite beantwortet zuerst, welche Einheit ansteht und wie man sie beginnt. **Alles Neue und alles, was überarbeitet wird, folgt Walnut.** Der Name bezeichnet nur den Stil und steht nirgends in der App.

Stand der Umstellung: Startseite, Leiste am unteren Rand und Detailfenster sind umgestellt. Workout, Zusammenfassung, Verlauf, Statistik und Übungen tragen noch das alte Design (siehe „Übergang" weiter unten).

### Farben, Schriften, Formen

| Einsatz | Festlegung | Variable |
|---|---|---|
| Fläche | Warmes Elfenbein `#F8EFE6` | `--wn-cream` |
| Text | Dunkles Braun `#32190E` | `--wn-ink` |
| Text sekundär | `#705847` | `--wn-muted` |
| Hauptaktion, aktiver Reiter | Espresso `#482611` | `--wn-espresso` |
| Text im Foto und auf dem Hauptknopf | Helles Elfenbein `#FFFAF3` | `--wn-ivory` |
| Linien | `#D7C6B7` | `--wn-stroke` |
| Offene Segmente | `#CBBBAD` | `--wn-track` |
| Flamme | Orange `#FF810E`, heller Kern `#FFD35C` | `--wn-fire`, `--wn-core` |

- Farben nur über die Variablen in `src/walnut.css`, nie direkt im Code. Das Orange bleibt der Flamme der Serie vorbehalten.
- Titel: Cormorant Garamond Regular, aufrecht, bei 390 px Breite etwa 59 px, Zeilenhöhe 1, Buchstabenabstand −0,025 em.
- Zwischenüberschriften und Hauptaktion: Cormorant Garamond Bold, 22 bis 25 px.
- Zahlen, kurze Beschreibungen, Eingaben: DM Sans Regular, meist 16 bis 19 px. Gewicht mit Dezimalkomma und Leerzeichen vor kg.
- Abstände: 18 px am Rand, 14 px auf sehr kleinen Displays, 12 bis 18 px vertikal je Abschnitt.
- Form: feine waagerechte Linien, etwa 11 px Radius bei Schaltflächen und kleinen Bildern. Keine Kachelreihen, keine Karten mit Rahmen, keine dekorativen Schatten, keine Emojis. Ein Verlauf nur dort, wo er Schrift auf einem Foto lesbar macht.
- Eine Hauptaktion pro Bildschirm (dunkel gefüllt). Weitere Aktionen sind umrandet oder nur Text.
- Walnut ist ein helles Design. Einen Dunkelmodus gibt es dafür nicht (Stand 21.12.2026, nicht besprochen).
- Technik: Alles im neuen Design steht in einem Element mit der Klasse `wn`. Schriften dort einzeln angeben (`font-family`, `font-size`, `font-weight`, `line-height`), nicht als Kurzform `font:`. Die Kurzform setzt die Ziffernform zurück, und Cormorant zeigt dann Ziffern mit Unterlängen.

### Startseite

- Das Studiofoto belegt auf üblichen Smartphones knapp die obere Hälfte und reicht bis an beide Außenkanten. Der Name der nächsten Einheit sitzt links unten im Bild. Oben links steht das Datum, rechts die antippbare Flamme mit den Trainings in Folge („0 Trainings", „1 Training" oder die tatsächliche Zahl). Der Besitzer wollte dort Trainings statt Wochen (21.12.2026), die Wochen stehen im Detailfenster. Die Flamme bleibt auch bei null erreichbar.
- Oberkörper zeigt das Motiv mit der Hantelbank, Unterkörper die Beinpresse (`src/images/`). Beide Bilder sind nur Stimmung, alle Angaben stehen als Text. Ein zurückhaltender dunkler Verlauf oben und unten sorgt für Kontrast. Fällt das Bild aus, steht Espresso hinter dem Text.
- Direkt unter dem Foto folgt die breite, dunkle Hauptaktion mit Pfeil. Darunter steht die andere Einheit in einer einzigen antippbaren Zeile mit kleinem Foto, Name, Übungsanzahl und Pfeil. Keine Begrüßung, keine motivierenden Werbetexte.
- Das Wochenziel hat eine lesbare Zahl und je Zieltraining ein schmales Segment. Über dem Ziel bleibt der Balken voll, die tatsächliche Anzahl bleibt ablesbar. Die Serie rechnet weiter `computeStreak`.
- Körpergewicht bleibt eine schlichte Zeile. Darunter stehen als Nebenangaben die letzten Trainings und „Daten sichern".
- Die Leiste unten enthält Start, Verlauf, Statistik und Übungen. Der aktive Reiter unterscheidet sich auch durch die Form (gefülltes Zeichen) und kräftigere Schrift, nicht nur durch die Farbe.
- Einzelheiten öffnen sich in einem Detailfenster (`src/Dialog.tsx`), nicht als aufklappende Karte. So ist es bei der Serie und beim Körpergewicht.

### Übertragung auf weitere Ansichten

- Beim Training stehen Übung, Gewicht, Wiederholungen und die nächste Aktion im Mittelpunkt. Titel in Serifenschrift, große Zahlen und Eingabefelder in DM Sans. Die großen Studiofotos bleiben der Startseite vorbehalten.
- Verlauf und Übungen verwenden offene, fein getrennte Listen mit rechts ausgerichteten Werten. Funktionssymbole erhalten klare, ausreichend große Trefferflächen. Vorhandene Übungshilfen und Sortierfunktionen bleiben erhalten.
- In der Statistik erhalten Diagramme eine espressofarbene Linie, dezente Hilfslinien und beschriftete Werte. Fortschritt als Zahl ausgeben. Die Flamme steht ausschließlich für die Serie.
- Die Oberfläche bleibt deutsch. Präzise Bezeichnungen wie „Training fortsetzen", „Gewicht eintragen" und „Daten sichern". Hilfe nur dort, wo sie für die nächste Handlung nötig ist. Texte kurz, ohne Ausrufezeichen, Knöpfe beginnen mit einem Verb.
- Bilder kann der Besitzer hier nicht erzeugen. Er lässt Entwürfe und Fotos in ChatGPT erstellen, mit Prompts von hier (`docs/walnut-prompts.md`), und lädt das Ergebnis hoch. Eine Vorlage ist ein Bild und keine Datenquelle: Beispielwerte daraus (Datum, Gewichte, Anzahlen) kommen nie in die App.

### Bedienbarkeit

- Echte Schaltflächen, sichtbarer Tastaturfokus, Berührungsflächen mindestens 44 × 44 px, lesbare Kontraste.
- Die sicheren Bereiche des iPhones für Kamera und Gestenleiste beachten (`--wn-top`, `--wn-bottom`).
- Die Leiste darf keine Inhalte dauerhaft verdecken, auch nicht bei großer Schrift oder geringer Höhe. Umbruch und Scrollen zulassen.
- In breiten Browserfenstern bleibt der Inhalt auf 480 px begrenzt und steht mittig.

### Übergang: Bildschirme im alten Design „Apotheke"

Workout, Zusammenfassung, Verlauf, Statistik und Übungen sind noch nicht umgestellt. Bis dahin gilt für sie das Folgende. Dort nichts Neues im alten Stil bauen: Wer einen dieser Bildschirme umbaut, stellt ihn auf Walnut um.

| Rolle | Hell | Dunkel |
|---|---|---|
| Hintergrund | `#F6F2E6` | `#1C1915` |
| Karte | `#FFFDF6` | `#26221D` |
| Text | `#252320` | `#EFE8D8` |
| Text gedämpft | `#6E675B` | `#A39B8B` |
| Hauptknopf | `#2B2622` | `#EFE8D8` |
| Akzent (Bernstein) | `#7A4A2B` | `#C9966B` |
| Haken (Grün) | `#66704F` | `#9AA87A` |
| Linien | `#DDD4C2` | `#3B352C` |

- Farben nur über die CSS-Variablen in `src/styles.css`, nie direkt im Code.
- Serifenschrift (Source Serif 4) für Überschriften, Übungsnamen und Zahlen, Systemschrift für alles andere. Zwei Schriftstärken: 400 und 500.
- Hell- und Dunkelmodus folgen dort dem iPhone. Die Startseite ist immer hell. Bei dunkel gestelltem iPhone passen die Bereiche deshalb bis zur Umstellung nicht zusammen.
- Diagramme: eine Datenfarbe (Bernstein). Der gewählte Balken oder Punkt ist kräftig, der Rest zurückgenommen. Darunter steht in Worten, was gewählt ist; Antippen wählt einen anderen. Bernstein und Grün nie als zwei Datenfarben nebeneinander, sie sind sich zu ähnlich (nachgemessen). Hilfslinien dünn und durchgezogen, nur die Ziellinie gestrichelt.

### Bewegung

- Kurz und ruhig: 0,2 bis 0,45 Sekunden, Kurve `--ease`. Bewegung zeigt, was gerade passiert (aufklappen, abhaken, Bildschirm wechseln). Nichts läuft in Dauerschleife, einzige Ausnahme ist die Figur auf der offenen Übungskarte.
- Die Animationen stehen in `src/styles.css`, die Abläufe im Abschnitt „Bewegung". Animationen beim Erscheinen laufen mit `backwards`, damit danach nichts an den Elementen hängen bleibt.
- „Bewegung reduzieren": Eine Regel am Ende des Abschnitts stellt alle Dauern auf null. Bewegung im Code fragt vorher `reducedMotion()` aus `src/motion.tsx`.
- Ein Detailfenster erscheint kurz von unten (`rise-in`) und schließt ohne Bewegung.
- Kein Ablauf wartet darauf, dass eine Animation endet. Das Verwerfen eines Workouts läuft über einen Zeitgeber (`SHEET_OUT_MS` in `src/App.tsx`).
- Das Workout liegt als Blatt über den Bereichen: `src/App.tsx` hält den Zustand `sheet` (in, open, out). Solange das Blatt fährt, bleibt der Bildschirm darunter als `.underlay` stehen.
- Im Workout sind Zeile und Karte jeder Übung immer beide da (`.fold`), die zugeklappte Hälfte ist `inert`. Nicht auf „entweder Zeile oder Karte" zurückbauen, sonst springt die Liste wieder.
- Bewegt werden nur `transform` und `opacity`. Eine Höhe, die Bild für Bild wächst, ruckelt auf dem iPhone, auch mit dem Trick über `grid-template-rows` (vom Besitzer gemeldet, 19.12.2026). Ändert sich eine Höhe, springt die Anordnung sofort um, und `Glide` aus `src/motion.tsx` lässt alles Verschobene von seinem alten Platz herübergleiten. Damit das wie Auf- und Zuklappen aussieht, decken die Zeilen im Workout (`.item` mit Hintergrund und `position: relative`), und `.curtain` deckt ab, was unter der Liste liegt.
- Animationen nur prüfen, wenn die Vorschau sichtbar ist. In der ausgeblendeten Vorschau bleiben sie stehen, und die Messwerte stimmen nicht. Dasselbe gilt, wenn das Fenster der Claude-App verdeckt ist: Dann kommt nur etwa ein Bild pro Sekunde, und Bildschirmfotos direkt nach einem Wechsel zeigen einen Zwischenstand.

### Figuren zu den Übungen

- Die Figur gehört zur Kennung der Übung (`id`). Eine neue Übung im Repertoire (`src/catalog.ts`) bekommt auch eine Figur in `src/figures.ts`. Eigene Übungen haben keine.
- Drei Farben: Körper in Textfarbe, Gerät (Bank, Sitz, Seil) dünn und gedämpft, das, was Hände oder Füße bewegen (Stange, Griff, Hantel, Polster), in Bernstein.
- Bewegt ist nur die Figur auf der aufgeklappten Übungskarte im Workout. Überall sonst steht sie still. Bei „Bewegung reduzieren" steht sie immer still.
- Neue Figuren vor dem Hochladen am Anfang, in der Mitte und am Ende der Bewegung ansehen, groß und klein.

## Plan

1. ✅ Grundgerüst: Repo, Projektregeln, Changelog
2. ✅ Minimalversion: zwei Workouts, Stoppuhr, Gewichte, Tipps, Speichern
3. ✅ Aufs iPhone – online seit 19.12.2026 unter https://gabrielmassimo.github.io/training/, läuft vom Homescreen (vom Besitzer bestätigt). Einzeln noch nicht rückgemeldet: Statusleiste, Teilen-Menü der Sicherung, Offline-Start im Flugmodus
4. ✅ Verlauf aller Trainings: Monatskalender, Liste nach Monaten, Detailansicht, Löschen
5. ✅ Statistiken: Trainings pro Woche (8 Wochen, Ziellinie), Trainingsdauer (letzte 12 Trainings), Gewichtsverlauf pro Übung mit Detailansicht. Die alten Werte aus den Notizen sind als Startpunkte „vor der App" drin.
   - ✅ Zusatz: Körpergewicht eintragen (Startbildschirm, Hinweis einmal pro Woche) und Verlauf in der Statistik
6. ✅ Übungen in der App verwalten: Reiter „Übungen" mit Reihenfolge, Bearbeiten, Entfernen, Grundrepertoire (32 Übungen mit je drei Tipps) und eigener Übung. Übungen mit dem eigenen Körpergewicht zählen Wiederholungen statt kg. Übungen nach Zeit (zum Beispiel Unterarmstütz) gibt es noch nicht.
   - ✅ Zusatz: Strichfiguren zu allen 32 Übungen des Repertoires, bewegt auf der Übungskarte im Workout, als Standbild in den Listen
   - ✅ Zusatz: Animationen in der ganzen App (Workout schiebt sich herein, Karten klappen auf, Haken und Zahlen bewegen sich, Diagramme zeichnen sich). In der Zusammenfassung steht dazu das Wochenziel.
   - ✅ Zusatz: Serie (Wochen und Trainings in Folge), Punkte und Urlaub, als Karte auf dem Startbildschirm und in der Zusammenfassung
   - ✅ Korrektur: Das bisherige Bankdrücken ist Schrägbankdrücken, der bisherige Rückenstrecker ist Hyperextensions (am schrägen Polster, Gewicht vor der Brust). Die Werte sind umgezogen. Bankdrücken flach steht im Repertoire, der Rückenstrecker am Gerät ohne Wert am Ende des Oberkörper-Workouts.
7. Neues Design „Walnut" (Vorlage des Besitzers vom 21.12.2026)
   - ✅ Startseite mit Bildkopf, Flamme für die Serie, Detailfenstern und neuer Leiste. Vom Besitzer in der Vorschau abgenommen und lokal gespeichert, noch nicht online (Stand 21.12.2026).
   - Offen: Workout, Zusammenfassung, Verlauf, Statistik, Übungen. Der Besitzer lässt dafür Entwürfe in ChatGPT erstellen (`docs/walnut-prompts.md`).
8. Sync mit Supabase

## GitHub

- Repo: https://github.com/GabrielMassimo/training (öffentlich)
- App-Adresse: https://gabrielmassimo.github.io/training/
- Jeder Push auf `main` stellt die App nach etwa einer Minute neu online. Den Stand zeigt https://github.com/GabrielMassimo/training/actions.
- Auf dem iPhone haben Safari und die App auf dem Homescreen getrennte Speicher. Trainiert wird nur in der Homescreen-App.
- Git-Autor ist das GitHub-Konto mit der anonymen noreply-Adresse von GitHub. Das ist nur in diesem Projekt eingestellt, nie die private E-Mail-Adresse verwenden.
- Beim Hochladen (`git push`) öffnet sich bei Bedarf ein Anmeldefenster von GitHub. Dort meldet sich der Besitzer selbst an.

## Offene Punkte

- Die App heißt vorläufig „Training".
- Walnut ist lokal gespeichert, aber nicht hochgeladen (Stand 21.12.2026). Der Besitzer hat die Vorschau abgenommen, das Veröffentlichen aber noch nicht freigegeben: nicht pushen, bevor er es sagt. Solange liegt auf `main` mehr, als online ist.
- Das Foto der Beinpresse (`src/images/unterkoerper.webp`) gefällt dem Besitzer nicht so gut. Er lässt in ChatGPT ein neues erstellen (Prompt in `docs/walnut-prompts.md`). Ein neues Bild mit `sharp` in WebP umwandeln, quadratisch, etwa 1254 px, unter 250 kB.
- Statusleiste des iPhones: Damit das Foto der Startseite bis unter die Uhrzeit reicht, müsste in `index.html` `apple-mobile-web-app-status-bar-style` auf `black-translucent` stehen. Dann ist die Uhrzeit auf allen Bildschirmen weiß, auch auf den hellen. Vor dem Veröffentlichen mit dem Besitzer klären. Bis dahin beginnt das Foto unter der Statusleiste.
- Dunkelmodus: Walnut ist hell, die alten Bildschirme folgen dem iPhone. Ob die App künftig immer hell ist, ist nicht entschieden.
- `theme-color` (`index.html`) und `background_color` (`vite.config.ts`) tragen noch die Farben von Apotheke.
- Serie: Dass eine Woche ab 2 Trainings zählt, war ein Vorschlag. Der Besitzer hat die Zahl noch nicht ausdrücklich bestätigt (Stand 20.12.2026).
- Dehnen (gewünscht am 20.12.2026, noch nicht gebaut): einmal am Tag 5 bis 7 Minuten einfache Dehnübungen für zu Hause, getrennt von den Gym-Workouts, als eigene Karte auf dem Startbildschirm, mit Timer. Eine Übungsliste ist vorgeschlagen, der Besitzer wollte später darüber sprechen.
- Neue Nutzer starten mit den Übungen und Gewichten des Besitzers (`src/seed.ts`). Für das Teilen mit Freunden wäre ein Start ohne Gewichte sinnvoll, entschieden ist das nicht.
