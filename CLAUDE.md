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
| Schrift | Cormorant Garamond (400 und 700) und DM Sans (400). Beide liegen mit ihren Lizenztexten in `src/fonts/` und funktionieren offline. |
| Offline und Homescreen | vite-plugin-pwa (Einstellungen in `vite.config.ts`). Eine neue Dateiart (wie zuletzt `webp`, `woff` und `bin`) muss dort in `globPatterns` stehen, sonst fehlt sie offline. |
| Online stellen | GitHub Pages über `.github/workflows/deploy.yml`, läuft bei jedem Push auf `main` |
| Sync (geplant) | Supabase |

Läuft die Vorschau, während Dateien geschrieben werden, liest sie manchmal eine halb geschriebene Datei und zeigt eine leere Seite („does not provide an export"). Dann die Datei noch einmal speichern und neu laden.

Befehle: `npm run dev` (Vorschau auf http://localhost:5173), `npm run build` (prüft Typen und baut), `npm run preview` (zeigt die fertig gebaute App auf http://localhost:4173, nur dort ist der Offline-Betrieb aktiv), `npm run icons` (erzeugt die PNG-Icons neu aus `public/icon.svg`), `npm run body` (rechnet die 3D-Körper neu, gut zwei Minuten, mit `-- --uebung=gesaess` nur eine Übung, mit `-- --entwurf --nach=<Ordner>` grob in einen anderen Ordner zum Ausprobieren).

GitHub Pages gibt es im kostenlosen Tarif nur für öffentliche Repos. Deshalb gehört nichts Persönliches in den Code: keine Namen, keine Zugangsdaten. Die Trainingsdaten selbst liegen nur auf dem Gerät.

## Aufbau

- `src/db.ts` – Datenbank und Datentypen
- `src/seed.ts` – Startübungen mit Gewichten und Tipps
- `src/catalog.ts` – Grundrepertoire zum Hinzufügen: die Startübungen und 16 weitere übliche Übungen, jede mit drei Tipps, nach Körperbereich geordnet
- `src/actions.ts` – alles, was Daten verändert (Workout starten, Gewicht setzen, beenden, Training löschen, Körpergewicht eintragen und löschen, Urlaub beginnen und beenden, Übungen hinzufügen, bearbeiten, verschieben und entfernen, Dehnrunde festhalten)
- `src/backup.ts` – Sicherungsdatei erstellen („Daten sichern")
- `src/queries.ts` – alles, was Daten nur liest (ein Training mit seinen Übungen, Liste aller Trainings, Zahlen für die Statistik, Körpergewicht, letzte Dehnrunde), das Wochenziel `WEEK_GOAL` und der Abstand fürs Wiegen `WEIGH_EVERY_DAYS`
- `src/streak.ts` – Serie und Punkte: die Regeln als Zahlen (`STREAK_MIN`, `POINTS_…`), die Berechnung (`computeStreak`) und die Abfrage (`loadStreak`)
- `src/stretching.ts` – die Dehnrunde für zu Hause: sechs Übungen mit Dauer, Seiten und zwei Hinweisen (`STRETCHES`), daraus die Abschnitte der Runde (`STEPS`, Übungen je Seite zählen zweimal, `second` markiert die zweite Seite), die Zeit zum Einrichten (`PREP_SECONDS`) und die Dehnzeit, ab der eine Runde zählt (`MIN_ROUND_SECONDS`)
- `src/breathing.ts` – die vier Atemübungen (`BREATHS`) mit Zählzeiten (`beat`: einatmen, halten, ausatmen, halten in Sekunden), Runden und Hinweis, dazu `momentOf`: wo die Übung nach so vielen Sekunden steht und wie weit der Kreis offen ist. `night: true` heißt: dunkler Bildschirm
- `src/water.ts` – die Welle im Atemkreis, von oben gesehen: Sand, Wasser, Schaum, abends Meeresleuchten. Gezeichnet mit WebGL (ein Shader), ohne Zusatzbibliothek und ohne Bilddatei. Die Farben liest sie aus `src/walnut.css` (`--wn-sand`, `--wn-sea` …, nur als `#rrggbb`)
- `src/sea.ts` – das Meeresrauschen, aus Rauschen und Filtern im Gerät erzeugt: drei Schichten (Grollen, Welle, Schaum), `breathe` stellt sie auf den nächsten Abschnitt des Atems ein. `src/useSea.ts` verbindet es mit der laufenden Übung
- `src/BreathRow.tsx` – Zeile „Atmen" auf dem Startbildschirm, öffnet die Auswahl der Übungen
- `src/useAwake.ts` – hält den Bildschirm an, solange beim Dehnen oder Atmen die Zeit läuft
- `src/format.ts` – Zahlen, Zeiten, Datum in deutscher Schreibweise
- `src/Calendar.tsx` – Monatskalender im Verlauf: ein Punkt je Training (gefüllt für Oberkörper, Ring für Unterkörper), ein Tipp auf den Tag öffnet das Training. Die Punkte sind salbeigrün
- `src/StreakFlame.tsx` – Flamme mit der Zahl der Trainings in Folge oben rechts im Bildkopf des Startbildschirms. Ein Tipp öffnet das Detailfenster mit Wochen in Folge, Punkten, den Regeln und dem Schalter für den Urlaub. Die Zeichnung der Flamme (`Flame`) nutzt auch die Zusammenfassung.
- `src/Dialog.tsx` – Detailfenster (Serie, Körpergewicht): liegt über der Seite, schließt mit Kreuz, Escape oder einem Tipp daneben. Mit `sheet` sitzt es als Rückfrage am unteren Rand, ohne Kreuz (Workout beenden, Training löschen, Übung entfernen, Eintrag löschen). Nach dem Schließen liegt der Fokus wieder auf dem Knopf, der es geöffnet hat.
- `src/BodyWeightRow.tsx` – Zeile „Körpergewicht" auf dem Startbildschirm: letzter Wert, Hinweis nach einer Woche, Eintragen im Detailfenster
- `src/StretchRow.tsx` – Zeile „Dehnen" auf dem Startbildschirm: zeigt, ob heute gedehnt wurde, und startet die Runde
- `src/WeightInput.tsx` – Eingabefeld für ein Gewicht, gemeinsam für Workout und Körpergewicht
- `src/motion.tsx` – Helfer für Bewegung: Zahl rollt bei einer Änderung (`useRoll`), Zahl zählt hoch (`useCountUp`), Haken zeichnet sich (`DrawnCheck`), Elemente gleiten an ihren neuen Platz (`Glide`), Abfrage von „Bewegung reduzieren" (`reducedMotion`)
- `src/tone.ts` – kurze Töne fürs Dehnen und Atmen (beim Atmen tiefer, leiser und länger). Sie werden im Gerät erzeugt (Web Audio), eine Tondatei gibt es nicht. `unlockTone` muss direkt in einem Tipp laufen, sonst bleibt das iPhone still.
- `src/TabBar.tsx` – Leiste am unteren Rand (Start, Verlauf, Statistik, Übungen). Während eines Workouts, in der Zusammenfassung, beim Dehnen und während einer Atemübung ist sie ausgeblendet.
- `src/StatusTone.tsx` – dunkler Ton für die Statusleiste des iPhones (`DarkStatus`): stellt `theme-color` um und legt einen festen Streifen an den oberen Rand, der nichts malt. Die Startseite setzt es ein, solange ihr Foto am oberen Rand steht, die Atemübungen für abends ebenfalls.
- `src/charts.tsx` – Diagramme (Balken, Linie, kleine Verlaufslinie), selbst gebaut ohne Zusatzbibliothek. Balken mit `reached` haben ihr Ziel erreicht und sind grün
- `src/figures.ts` – Strichfiguren zu den 32 Übungen des Repertoires: pro Übung eine Funktion, die aus dem Stand der Bewegung (0 bis 1) die Linien berechnet
- `src/stretchFigures.ts` – gezeichnete Körper zu den sechs Dehnübungen: pro Übung eine Funktion, die aus dem Stand der Bewegung (0 bis 1) und dem Atem Flächen berechnet (Kopf, T-Shirt, Hose, Arme, Beine, Matte, leuchtende Stelle). `kind` legt fest, ob sie durchgehend wechselt (`flow`) oder einmal in die Dehnung geht und sie hält (`hold`). `secondSide: true` heißt: So gezeichnet zeigt die Figur die rechte, also die zweite Seite. Zu sehen nur noch, wenn das Gerät die 3D-Figur nicht zeigen kann.
- `src/StretchFigure.tsx` – zeigt so einen Körper und bewegt ihn. Er beginnt in der lockeren Haltung und bleibt bei einer Pause stehen, wo er ist. Für jeden Abschnitt neu einsetzen (`key`).
- `src/StretchStage.tsx` – die 3D-Figur oben im Dehn-Bildschirm: lädt Körper und Haltungen, folgt der Uhr der Runde, lässt sich drehen und zeigt auf Wunsch den Weg in die Dehnung noch einmal
- `src/body/` – die 3D-Figur, ohne Zusatzbibliothek: `motions.ts` (Liste der Übungen), `motion.ts` (was zu einer Übung gehört und gemeinsame Helfer), je Übung die Haltung an jeder Stelle des Weges mit Texten, leuchtender Stelle und Blick (`fours.ts` für Katze-Kuh und Kindhaltung, `lunge.ts` Hüftbeuger, `fold.ts` Vorbeuge, `glute.ts` Gesäß, `door.ts` Brust), `rig.ts` (Knochen und Gelenke), `scene.ts` (zeichnet mit WebGL 2, im Stil einer Bleistiftzeichnung), `math.ts`. Dazu `koerper.bin` (das Netz) und je Übung `haltung-<name>.bin` (seine Form in den Haltungen), zusammen rund 3,7 MB
- `scripts/make-body.mjs` und `scripts/body/shape.mjs` – erzeugen diese `.bin`-Dateien. Die Formen von Körper und Kleidung stehen in `shape.mjs`
- `src/ExerciseFigure.tsx` – zeichnet eine Strichfigur, still oder bewegt. `size` ist Höhe und Breite.
- `src/useReorder.ts` – Übungen mit dem Finger verschieben: am Griff sofort, auf der Zeile nach kurzem Halten (`HOLD_MS`). Während des Ziehens wird nur mit `transform` gezeichnet, die Zeilen werden erst beim Loslassen umsortiert. Sonst verliert das iPhone die Berührung.
- `src/screens/` – die Bildschirme (Start, Verlauf, Statistik, Übungen, Workout, Zusammenfassung, Dehnen, Atmen)
- `src/App.tsx` – hält fest, welcher Bereich und welche Detailansicht offen ist, und führt das Workout als Blatt. Öffnet sich eine Detailansicht, merkt sich `go` die Scrollstelle der Übersicht und stellt sie beim Zurückgehen wieder her. Dehnrunde (`stretching`) und laufende Atemübung (`breath`) liegen wie die Zusammenfassung allein auf dem Bildschirm. Die Auswahl der Atemübungen ist eine Unterseite der Startseite (`breathing`). Die Startseite bleibt dahinter geladen und nur ausgeblendet, sonst fände sie ihre Scrollstelle nicht wieder.
- `src/walnut.css` – das Design „Walnut": Farben und Schriften als Variablen (`--wn-…`), Schaltflächen, Detailfenster, Leiste und alle Bildschirme. Alles Neue kommt hierhin.
- `src/styles.css` – nur die Grundlagen (Zurücksetzen der Browser-Vorgaben, Fokusrahmen) und die gemeinsamen Animationen (`fade-in`, `rise-in` …)
- `src/images/` – die zwei Studiofotos der Startseite (Oberkörper: Hantelbank, Unterkörper: Beinpresse)
- `src/fonts/` – die Schriften mit ihren Lizenztexten
- `docs/walnut-prompts.md` – Prompts für ChatGPT, mit denen der Besitzer Entwürfe und Bilder für die übrigen Bildschirme erstellen lässt

## Datenregeln

- Offline zuerst: Jede Eingabe wird sofort in IndexedDB gespeichert. Die App darf nie auf Netz warten.
- Gewichte immer in kg. Anzeige mit Komma (`47,5`), Eingabe akzeptiert Komma und Punkt.
- Eine Übung hält entweder ein Gewicht in kg oder Wiederholungen fest (Feld `unit`, fehlt es, gilt kg). Der Wert steht in beiden Fällen im Feld `weight`. Anzeige immer über `formatAmount` und `unitLabel` aus `src/format.ts`, nie fest „kg" dahinterschreiben. Wiederholungen sind ganze Zahlen mit Schrittweite 1, die Einheit einer Übung ändert sich später nicht mehr.
- Entfernte Übungen bleiben in der Datenbank (`removedAt`), damit Verlauf und Statistik ihre Werte behalten. Alles, was die Übungen eines Workouts auflistet, filtert mit `isActive` aus `src/db.ts` oder nimmt `loadExercises`. Ganz gelöscht wird eine Übung nur, wenn sie noch keinen Wert hat.
- Die Reihenfolge (`position`) ändert nur `placeExercise` (im selben oder ins andere Workout) und zählt die Plätze danach lückenlos neu. Neue und wieder aufgenommene Übungen kommen ans Ende ihres Workouts.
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
- Bestwerte werden wie die Serie nie gespeichert, sondern berechnet (`bestBefore` in `src/queries.ts`, Feld `beaten` in `SessionRow`). Ein Wert ist ein neuer Bestwert, wenn er höher ist als alle Werte derselben Übung aus früher begonnenen Trainings und als alle Gewichte von vor der App (`earlier`). Gleichstand zählt nicht, das erste Mal auch nicht. Höher heißt immer besser: Für Übungen mit Gegengewicht, bei denen weniger mehr ist, passt das nicht. Im Repertoire gibt es keine solche Übung.
- Urlaube stehen in der Tabelle `vacations` (Version 5). Es läuft höchstens einer (`endedAt: null`). Er endet von Hand oder mit dem nächsten beendeten Training (`finishWorkout`). Endet er am selben Tag, an dem er begonnen hat, wird er gelöscht, damit die Woche nicht als Urlaubswoche gilt.
- Dehnrunden stehen in der Tabelle `stretchRounds` (Version 6): ein Eintrag je zu Ende gebrachter Runde, mit der wirklich gedehnten Zeit in Sekunden (`seconds`, ohne Einrichten und ohne Übersprungenes). Gespeichert wird erst ab `MIN_ROUND_SECONDS` (60) gedehnten Sekunden, eine abgebrochene Runde nie. Dehnrunden zählen nicht für Serie, Punkte und Wochenziel und stehen weder im Verlauf noch in der Statistik. Die Sicherung nimmt sie mit (Version 4 der Datei).
- Der Dehn-Timer rechnet wie die Stoppuhr aus Zeitpunkten (`endsAt` in `src/screens/Stretching.tsx`), nie mit einem Zähler. Er läuft nur, solange die App zu sehen ist: Verschwindet sie vom Bildschirm, hält er an. Eine laufende Runde steht nicht in der Datenbank und überlebt ein Schließen der App nicht.
- Die Dehnübungen stehen fest in `src/stretching.ts`. In der App ändern lassen sie sich nicht. `feel` nennt die Stelle, an der man die Dehnung spürt. An der Figur leuchtet dieselbe Stelle.
- Atemübungen werden nicht gespeichert und zählen nirgends mit. Das weiß der Besitzer, ein Festhalten wie beim Dehnen ist ihm angeboten (22.12.2026), bestellt ist es nicht. Sie stehen fest in `src/breathing.ts`. Auch hier rechnet die Zeit aus Zeitpunkten, und die Übung hält an, sobald die App vom Bildschirm verschwindet.
- Ob Töne und Meeresrauschen beim Atmen aus sind, steht im `localStorage` (`atmen-toene`, `atmen-meer`), nicht in der Datenbank. Weitere Einstellungen gibt es dort nicht. Die Sicherung nimmt sie nicht mit.
- Wird ein Training gelöscht, bestimmt `deleteSession` das letzte Gewicht der betroffenen Übungen neu aus dem jüngsten verbleibenden Training. Gibt es keines mehr, bleibt das Gewicht stehen.

## Design „Walnut"

Seit dem 21.12.2026 ist „Walnut" das Design der App: ein ruhiges, warm beleuchtetes Privatstudio, aufgebaut wie ein übersichtliches Trainingstagebuch. Die Startseite beantwortet zuerst, welche Einheit ansteht und wie man sie beginnt. **Alles Neue und alles, was überarbeitet wird, folgt Walnut.** Der Name bezeichnet nur den Stil und steht nirgends in der App.

Stand der Umstellung: Alle Bereiche sind umgestellt (21.12.2026). Das frühere Design „Apotheke" mit Source Serif 4, Bernstein und Dunkelmodus gibt es nicht mehr.

### Farben, Schriften, Formen

| Einsatz | Festlegung | Variable |
|---|---|---|
| Fläche | Warmes Elfenbein `#F8EFE6` | `--wn-cream` |
| Text | Dunkles Braun `#32190E` | `--wn-ink` |
| Text sekundär | `#705847` | `--wn-muted` |
| Hauptaktion, aktiver Reiter | Espresso `#482611` | `--wn-espresso` |
| Text im Foto und auf dem Hauptknopf | Helles Elfenbein `#FFFAF3` | `--wn-ivory` |
| Linien | `#D7C6B7` | `--wn-stroke` |
| Platzhalter hinter kleinen Fotos | `#CBBBAD` | `--wn-track` |
| Flamme | Orange `#FF810E`, heller Kern `#FFD35C` | `--wn-fire`, `--wn-core` |
| Geschafftes und Fortschritt | Salbeigrün `#566D50` | `--wn-sage` |
| Diagramm: Linie und Balken mit erreichtem Ziel | `#A1AC8C` | `--wn-sage-mid` |
| Noch offener Teil eines Fortschritts | `#D9DBC7` | `--wn-sage-soft` |
| Gerät in den Figuren, Papierkorb und Griff, Rand von Eingabefeldern | `#937F71` | `--wn-mid` |
| Nicht gewählte Balken im Diagramm | `#B9A799` | `--wn-soft` |
| Hilfslinien im Diagramm | `#E9DDD1` | `--wn-grid` |

- Farben nur über die Variablen in `src/walnut.css`, nie direkt im Code. Das Orange bleibt der Flamme der Serie vorbehalten.
- **Braun ist zum Antippen, Salbeigrün heißt geschafft oder Fortschritt** (Wunsch des Besitzers vom 22.12.2026: weniger eintönig, das Grün dezent mit einbauen). Grün sind: Haken, Wochenziel, die Fortschrittslinien in Workout und Dehnen, der Kreis mit Haken nach dem Training, die Punkte im Kalender, Linien im Diagramm und Wochen mit erreichtem Ziel. Schaltflächen, gewählte Reiter und gewählte Balken bleiben braun.
- Die Körper beim Dehnen haben eigene Farben (`--wn-skin`, `--wn-shirt`, `--wn-shorts` …). `--wn-glow` ist die leuchtende Stelle und kommt nur dort vor.
- Titel: Cormorant Garamond Regular, aufrecht, bei 390 px Breite etwa 59 px, Zeilenhöhe 1, Buchstabenabstand −0,025 em.
- Zwischenüberschriften und Hauptaktion: Cormorant Garamond Bold, 22 bis 25 px.
- Zahlen, kurze Beschreibungen, Eingaben: DM Sans Regular, meist 16 bis 19 px. Gewicht mit Dezimalkomma und Leerzeichen vor kg.
- Abstände: 18 px am Rand, 14 px auf sehr kleinen Displays, 12 bis 18 px vertikal je Abschnitt.
- Form: feine waagerechte Linien, etwa 11 px Radius bei Schaltflächen und kleinen Bildern. Keine Kachelreihen, keine Karten mit Rahmen, keine dekorativen Schatten, keine Emojis. Ein Verlauf nur dort, wo er Schrift auf einem Foto lesbar macht.
- Eine Hauptaktion pro Bildschirm (dunkel gefüllt und breit, in Serifenschrift). Weitere Aktionen sind umrandet oder nur Text. Ausnahme auf Wunsch des Besitzers (21.12.2026): Auf der Startseite stehen die Aktionen der Zeilen „Dehnen" und „Körpergewicht" in einem kleinen, dunkel gefüllten Feld, aber in der kleinen Schrift der Zeile, damit „Training starten" das Auffälligste bleibt.
- Walnut ist ein helles Design. Die App ist überall hell, auch bei dunkel gestelltem iPhone. Einen Dunkelmodus gibt es nicht. Einzige Ausnahme sind die Atemübungen vor dem Schlafen (`.is-night`, vom Besitzer mit dem Entwurf am 22.12.2026 freigegeben). Der Besitzer hat das mit den neuen Bereichen so angenommen (21.12.2026).
- Technik: Alles im neuen Design steht in einem Element mit der Klasse `wn`. Schriften dort einzeln angeben (`font-family`, `font-size`, `font-weight`, `line-height`), nicht als Kurzform `font:`. Die Kurzform setzt die Ziffernform zurück, und Cormorant zeigt dann Ziffern mit Unterlängen.
- `.wn button` gibt jeder Schaltfläche eine Zeile mit Abstand zwischen den Teilen und 44 px Mindesthöhe. Eigene Klassen für Schaltflächen brauchen im CSS deshalb `.wn ` davor, sonst greifen sie nicht.
- Größen mit `cqi` rechnen mit der Breite des Inhalts von `.wn`. Bei Seiten mit Rand sind das 354 px auf einem 390 px breiten Display. Regeln für schmale Displays stehen deshalb als `@media (max-width: 354px)` und nicht als `@container`: Die Container-Abfrage träfe jede Seite mit Rand.

### Startseite

- Das Studiofoto belegt auf üblichen Smartphones knapp die obere Hälfte und reicht bis an beide Außenkanten. Der Name der nächsten Einheit sitzt links unten im Bild. Oben links steht das Datum, rechts die antippbare Flamme mit der Zahl der Trainings in Folge, nur als Zahl ohne Wort (Wunsch des Besitzers, 22.12.2026). Gezählt werden Trainings, nicht Wochen (21.12.2026), die Wochen stehen im Detailfenster. Die Flamme bleibt auch bei null erreichbar.
- Auf dem iPhone reicht das Foto bis unter die Uhrzeit: In `index.html` steht `apple-mobile-web-app-status-bar-style` auf `black-translucent` (Entscheidung des Besitzers, 21.12.2026). Das gilt nur für ein Icon, das danach auf den Homescreen gelegt wurde, siehe „Offene Punkte". Uhrzeit und Akku sind dadurch auf allen Bildschirmen weiß, auf den hellen also kaum zu sehen. Das hat er so gewählt. Jeder Bildschirm hält oben `--wn-top` frei, der Kopf im Workout deckt den Bereich mit Elfenbein ab.
- Bei einem Icon ohne diese Einstellung (wie dem des Besitzers vom 19.12.2026) beginnt die App unter dem Bereich mit Uhrzeit und Akku, und das iPhone tönt diesen Bereich in der Farbe der App. Damit über dem Foto kein heller Streifen steht, gibt die Startseite dort den dunklen Ton `--wn-shade` vor (`DarkStatus` in `src/StatusTone.tsx`), solange das Foto am oberen Rand steht. Überall sonst bleibt der Bereich hell. Der Streifen `.status-dark` malt nichts und gehört trotzdem dazu: Je nach iOS-Version nimmt das iPhone die Farbe aus `theme-color` oder von einem festen Element am oberen Rand. Auf dem iPhone ist das noch nicht bestätigt, siehe „Offene Punkte".
- Oberkörper zeigt das Motiv mit der Hantelbank, Unterkörper die Beinpresse (`src/images/`). Beide Bilder sind nur Stimmung, alle Angaben stehen als Text. Ein zurückhaltender dunkler Verlauf oben und unten sorgt für Kontrast. Fällt das Bild aus, steht Espresso hinter dem Text.
- Ein neues Foto mit `sharp` in WebP umwandeln, quadratisch, etwa 1254 px, unter 250 kB. Beim Bauen bekommt die Datei einen neuen Namen, deshalb zeigt die Homescreen-App danach kein altes Bild aus dem Offline-Speicher.
- Direkt unter dem Foto folgt die breite, dunkle Hauptaktion mit Pfeil. Darunter steht die andere Einheit in einer einzigen antippbaren Zeile mit kleinem Foto, Name, Übungsanzahl und Pfeil. Keine Begrüßung, keine motivierenden Werbetexte.
- Das Wochenziel hat eine lesbare Zahl und je Zieltraining ein schmales Segment. Über dem Ziel bleibt der Balken voll, die tatsächliche Anzahl bleibt ablesbar. Die Serie rechnet weiter `computeStreak`.
- Dehnen und Körpergewicht sind je eine schlichte Zeile (`.wn-weight`): links Name und Angabe, rechts die Aktion als kleines braunes Feld (40 px hoch, Tippfläche 44 px, DM Sans in der normalen Größe, Pfeil oder Plus). Das Feld ist immer braun, auch bei „Noch einmal" und „Ändern". In den Angaben steht vor dem Punkt ein geschütztes Leerzeichen (` `), damit eine zweite Zeile nie mit dem Punkt beginnt. Das Feld nimmt der Angabe etwa 16 px Breite: Auf dem iPhone des Besitzers (402 px breit) brauchen „Zuletzt am Donnerstag · rund 7 Minuten" und Angaben mit Datum zwei Zeilen, auf schmaleren Displays auch andere Wochentage. Unter den beiden Zeilen stehen als Nebenangaben die letzten Trainings und „Daten sichern".
- Die Leiste unten enthält Start, Verlauf, Statistik und Übungen. Der aktive Reiter unterscheidet sich auch durch die Form (gefülltes Zeichen) und kräftigere Schrift, nicht nur durch die Farbe.
- Einzelheiten öffnen sich in einem Detailfenster (`src/Dialog.tsx`), nicht als aufklappende Karte. So ist es bei der Serie und beim Körpergewicht.

### Die übrigen Ansichten

Umgesetzt am 21.12.2026 nach den Entwürfen des Besitzers. Für Statistik und Übungen lag nur je ein Bild vor, keine Beschreibung.

- Die großen Studiofotos bleiben der Startseite vorbehalten. Alle anderen Seiten haben 18 px Rand, oben eine kleine Zeile und den Titel in Serifenschrift (`.wn-page`, `.wn-page-head`, `.wn-title`). Eine Detailansicht beginnt mit dem Weg zurück samt Namen der Übersicht (`.wn-back`).
- Training: Der Kopf mit Name, Stand („2 von 6 erledigt") und Stoppuhr bleibt beim Scrollen stehen, darunter eine durchgehende Fortschrittslinie von 3 px. Es ist höchstens eine Übung offen. Erledigte Zeilen sind zurückgenommen und tragen den salbeigrünen Haken neben dem Namen. Die Schrittweite steht unterstrichen rechts, ein Tipp wechselt sie reihum. Lange Übungsnamen und lange Zahlen werden kleiner gesetzt (`LONG_NAME`, `VERY_LONG_NAME` in `src/screens/Workout.tsx`, im CSS `.is-long` und `.is-xlong`).
- „Workout beenden" öffnet eine Rückfrage am unteren Rand (`Dialog` mit `sheet`). „Weiter trainieren" schließt sie nur: offene Übung, Wert und Scrollstelle bleiben, der Fokus liegt wieder auf „Workout beenden". Dieselbe Form haben die Rückfragen vor dem Löschen und Entfernen.
- Zusammenfassung: Haken im Kreis und Dauer mittig, darunter neue Bestwerte (falls es welche gibt), Wochenziel, Serie, Punkte und die erledigten Übungen. Übungen mit neuem Bestwert stehen nur oben, die übrigen unten unter „Weitere Übungen", so steht jede genau einmal da. Die Zahl springt im selben Moment vom bisherigen auf den neuen Bestwert, in dem sich das Segment der Woche füllt. Im Verlauf steht „Neuer Bestwert" klein unter dem Namen der Übung. Nur die Flamme neben „Serie" ist orange. „Fertig" schließt nur (`onClose`). Gespeichert ist das Training schon mit dem Beenden, ein zweiter Eintrag entsteht nicht.
- Verlauf und Übungen: offene, fein getrennte Listen mit rechts ausgerichteten Werten. In der Liste der Übungen öffnet ein Tipp auf die Zeile das Bearbeiten. Daneben stehen der Papierkorb (mit Rückfrage) und der Griff mit drei Strichen. Verschoben wird durch Ziehen am Griff oder durch Gedrückthalten der Zeile, auch ins andere Workout. Die früheren Pfeile fand der Besitzer verwirrend (22.12.2026), nicht wieder einbauen. Am Griff gehen auch die Pfeiltasten. Jede dieser Flächen ist mindestens 44 × 44 px groß.
- Geht man aus einer Detailansicht zurück, stehen Monat und Scrollstelle der Übersicht wie vorher (`go` in `src/App.tsx`).
- Statistik: Fortschritt steht als Zahl da. Der gewählte Balken oder Punkt ist Espresso, die übrigen Balken `--wn-soft`. Wochen mit erreichtem Ziel sind grün (`--wn-sage-mid`, gewählt `--wn-sage`), Linien ebenfalls. Hilfslinien dünn und durchgezogen (`--wn-grid`), nur die Ziellinie gestrichelt und mit „Ziel" beschriftet. Darunter steht in Worten, was gewählt ist; Antippen wählt einen anderen. Die Flamme steht ausschließlich für die Serie.
- Dehnen: eigener Bildschirm ohne Leiste (`.wn-stretch`). Oben stehen der Stand („Übung 3 von 6") und die Restzeit, darunter die Fortschrittslinie der ganzen Runde. Direkt darunter steht die 3D-Figur über die ganze Breite (Wunsch des Besitzers vom 22.12.2026: „einfach immer dort", „oben", ohne extra Tipp), dann „Dehnt: …" mit einem Punkt in der Farbe der leuchtenden Stelle, Name, Seite, die große Uhr und ein Satz, der zur Figur sagt, was gerade zu tun ist. Unten „Pausieren" als Hauptaktion, darunter „Überspringen" und „Dehnen beenden" als Text. Beim Einrichten steht „Bereit machen" über der Uhr und die Zahl ist gedämpft, beim Dehnen steht „Dehnen" und die Zahl ist dunkel. Nichts springt beim Wechsel: Der Name passt in eine Zeile, Seite, Satz (zwei Zeilen) und „Noch einmal zeigen" behalten immer ihren Platz. Der Bildschirm hat eine feste Höhe (`height: 100dvh`), die Figur nimmt den Platz, den der Rest übrig lässt (`.wn-st-stage`, 290 px auf dem iPhone des Besitzers). Auf sehr niedrigen Displays entfällt die Zeile „Dehnt". Der Abschluss nutzt die Klassen der Zusammenfassung. Die Zeile auf der Startseite ist gebaut wie die fürs Körpergewicht.
- Atmen: Die Auswahl ist eine Liste, unter jeder Übung zeigt ein Balken die Abschnitte eines Atemzugs in ihrer echten Länge. Unter der Liste steht nichts: Den Hinweis zur Sicherheit und den Satz zum Buch wollte der Besitzer am 22.12.2026 weghaben. Die Übung hat denselben Kopf und Fuß wie das Dehnen (`.wn-stretch`), in der Mitte steht der Kreis mit Wort und Zahl. Der Kreis ist eine Welle auf Sand (Wunsch des Besitzers vom 22.12.2026: „irgendeine meeres/wasseranimation", dazu eine Kontur, an der man sieht, wo der Kreis beim Ausatmen stoppt). Zwei feste Linien zeigen das Ziel, beim Ausatmen tritt die innere hervor, beim Einatmen die äußere. Der Saum schlägt nur aus, solange das Wasser läuft, und muss am Ende genau auf der Linie liegen. Beim Halten läuft auf der Linie ein Bogen einmal herum. Hinter der Schrift bleibt das Wasser ruhig und dunkel (`clear` in `src/water.ts`), sonst leidet die Lesbarkeit. Das Wasser bleibt warm-grün, nicht türkis. Kann das Gerät kein WebGL oder ist „Bewegung reduzieren" an, steht dort der einfache Kreis mit denselben Linien. Gezählt wird nur in ganzen Sekunden, beim ruhigen Takt (5,5) führen allein Welle und Linien. „Beenden" schließt ohne Rückfrage, weil nichts verloren geht. Für abends überschreibt `.wn.is-night` die Farbvariablen, der Hintergrund ist derselbe Ton wie in der Statusleiste (`--wn-shade`). Am Ende steht „Geschafft", abends „Gute Nacht".
- Ton beim Atmen: ein leiser Ton bei jedem Wechsel, hoch zum Einatmen, tief zum Ausatmen, sehr leise beim Halten. Anders als beim Dehnen gibt es dafür einen Schalter.
- Meeresrauschen beim Atmen (Wunsch des Besitzers vom 22.12.2026, „optional"): schwillt beim Einatmen an, bricht zu Beginn des Ausatmens und läuft leise aus. Es ist von Anfang an eingeschaltet, hält mit der Übung an und klingt nach dem Ende sechs Sekunden aus. Der Schaum ist ein gleichmäßiges, weiches Zischen: Einzelne aufplatzende Bläschen waren als Knistern zu hören (vom Besitzer gemeldet, 22.12.2026), nicht wieder einbauen. Der Besitzer findet das Rauschen ohne Knistern „deutlich besser", aber es klinge „nicht so richtig" nach Meer (22.12.2026). Mehr gibt der erzeugte Klang nicht her, empfohlen ist eine echte Aufnahme, siehe „Offene Punkte". „Meer" und „Töne" sind Schalter in der Fußzeile, der unterstrichene Stand (an, aus) wechselt mit einem Tipp.
- Ton beim Dehnen: ein Ton, wenn das Dehnen beginnt, zwei fallende am Ende eines Abschnitts, drei steigende am Ende der Runde. Er richtet sich nach dem Stummschalter des iPhones und unterbricht keine Musik. Einen Schalter dafür gibt es beim Dehnen nicht.
- Der Bildschirm bleibt beim Dehnen an, solange die Zeit läuft (`navigator.wakeLock`, in `useAwake`). Kann das Gerät das nicht, geht es ohne weiter.
- Bewusste Abweichungen von den Entwürfen, dem Besitzer gemeldet und von ihm mit den neuen Bereichen angenommen (21.12.2026): Die Wahl „Festgehalten wird" (kg oder Wiederholungen) steht im Formular der eigenen Übung, nicht auf der Seite „Übung hinzufügen". Die Statistik zeigt die Durchschnitte weiter als kleine Zeile. Die Ränder der Eingabefelder sind etwas dunkler als im Entwurf, damit man sie gut sieht.
- Die Oberfläche bleibt deutsch. Präzise Bezeichnungen wie „Training fortsetzen", „Gewicht eintragen" und „Daten sichern". Hilfe nur dort, wo sie für die nächste Handlung nötig ist. Texte kurz, ohne Ausrufezeichen, Knöpfe beginnen mit einem Verb.
- Bilder kann der Besitzer hier nicht erzeugen. Er lässt Entwürfe und Fotos in ChatGPT erstellen, mit Prompts von hier (`docs/walnut-prompts.md`), und lädt das Ergebnis hoch. Eine Vorlage ist ein Bild und keine Datenquelle: Beispielwerte daraus (Datum, Gewichte, Anzahlen) kommen nie in die App.

### Bedienbarkeit

- Echte Schaltflächen, sichtbarer Tastaturfokus, Berührungsflächen mindestens 44 × 44 px, lesbare Kontraste.
- Die sicheren Bereiche des iPhones für Kamera und Gestenleiste beachten (`--wn-top`, `--wn-bottom`).
- Die Leiste darf keine Inhalte dauerhaft verdecken, auch nicht bei großer Schrift oder geringer Höhe. Umbruch und Scrollen zulassen.
- In breiten Browserfenstern bleibt der Inhalt auf 480 px begrenzt und steht mittig.

### Bewegung

- Kurz und ruhig: 0,2 bis 0,45 Sekunden, Kurve `--ease`. Bewegung zeigt, was gerade passiert (aufklappen, abhaken, Bildschirm wechseln). Nichts läuft in Dauerschleife, Ausnahmen sind die Figur auf der offenen Übungskarte, die Figur beim Dehnen und die Welle beim Atmen. Bei „Bewegung reduzieren" wächst der Kreis nicht, er wird kräftiger und blasser.
- Die Abläufe selbst (`@keyframes`) stehen in `src/styles.css` im Abschnitt „Bewegung", ihre Anwendung beim jeweiligen Bildschirm in `src/walnut.css`. Animationen beim Erscheinen laufen mit `backwards`, damit danach nichts an den Elementen hängen bleibt.
- „Bewegung reduzieren": Eine Regel am Ende des Abschnitts stellt alle Dauern auf null. Bewegung im Code fragt vorher `reducedMotion()` aus `src/motion.tsx`.
- Ein Detailfenster erscheint kurz von unten (`rise-in`) und schließt ohne Bewegung. Die Rückfrage am unteren Rand nutzt `prompt-in`. Dieser Ablauf darf nicht `sheet-in` heißen: Daran erkennt `sheetEnd` in `src/App.tsx`, dass das Workout fertig hereingefahren ist.
- Kein Ablauf wartet darauf, dass eine Animation endet. Das Verwerfen eines Workouts läuft über einen Zeitgeber (`SHEET_OUT_MS` in `src/App.tsx`).
- Das Workout liegt als Blatt über den Bereichen: `src/App.tsx` hält den Zustand `sheet` (in, open, out). Solange das Blatt fährt, bleibt der Bildschirm darunter als `.underlay` stehen.
- Im Workout sind Zeile und Karte jeder Übung immer beide da (`.fold`), die zugeklappte Hälfte ist `inert`. Nicht auf „entweder Zeile oder Karte" zurückbauen, sonst springt die Liste wieder.
- Bewegt werden nur `transform` und `opacity`. Eine Höhe, die Bild für Bild wächst, ruckelt auf dem iPhone, auch mit dem Trick über `grid-template-rows` (vom Besitzer gemeldet, 19.12.2026). Ändert sich eine Höhe, springt die Anordnung sofort um, und `Glide` aus `src/motion.tsx` lässt alles Verschobene von seinem alten Platz herübergleiten. Damit das wie Auf- und Zuklappen aussieht, decken die Zeilen im Workout (`.item` mit Hintergrund und `position: relative`), und `.curtain` deckt ab, was unter der Liste liegt.
- Animationen nur prüfen, wenn die Vorschau sichtbar ist. In der ausgeblendeten Vorschau bleiben sie stehen, und die Messwerte stimmen nicht. Dasselbe gilt, wenn das Fenster der Claude-App verdeckt ist: Dann kommt nur etwa ein Bild pro Sekunde, und Bildschirmfotos direkt nach einem Wechsel zeigen einen Zwischenstand.
- In der ausgeblendeten Vorschau läuft auch das Hochzählen (`useCountUp`) nicht. Die Dauer in der Zusammenfassung zeigt dann 00:00, der richtige Wert steht im `aria-label`.

### Figuren zu den Übungen

- Die Figur gehört zur Kennung der Übung (`id`). Eine neue Übung im Repertoire (`src/catalog.ts`) bekommt auch eine Figur in `src/figures.ts`. Eigene Übungen haben keine. Die Körper der Dehnübungen (`src/stretchFigures.ts`, Kennungen mit `dehnen-` am Anfang) gehören nur in den Dehn-Bildschirm.
- Drei Farben: Körper in gedämpftem Braun (`--wn-muted`), Gerät (Bank, Sitz, Seil) dünn in `--wn-mid`, das, was Hände oder Füße bewegen (Stange, Griff, Hantel, Polster), kräftig in Textfarbe (`--wn-ink`).
- Bewegt sind nur die Figur auf der aufgeklappten Übungskarte im Workout und die Figur im Dehn-Bildschirm, solange die Zeit läuft. Überall sonst steht sie still. Bei „Bewegung reduzieren" steht sie immer still.
- Dehnfiguren sind gezeichnete Körper, keine Strichfiguren: Die fand der Besitzer zweimal zu schwach (21. und 22.12.2026). Arm und Bein der abgewandten Seite sind dunkler. Seit dem 22.12.2026 sind sie nur noch der Ersatz für Geräte ohne WebGL 2, zusammen mit den zwei Hinweisen (`tips`). Alles Folgende zum Wippen und zu den Seiten gilt für beide Arten.
- Dehnfiguren wippen nicht. Wird eine Dehnung gehalten (`hold`), geht die Figur beim Einrichten einmal aus der lockeren Haltung hinein und bleibt dort, mit einem leichten Nachgeben im Atemtakt (`GIVE` in `src/StretchFigure.tsx`). Nur Katze-Kuh (`flow`) wechselt durchgehend. Nicht auf ein Hin und Her zwischen Anfang und Ende umbauen: Das sähe nach Wippen aus, und genau das soll man beim Dehnen nicht.
- Links und rechts müssen stimmen: Schaut ein Körper nach rechts, sieht man seine rechte Seite. Die erste Seite einer Übung ist links, deshalb steht die Figur dort seitenverkehrt (`secondSide`).
- 3D-Figur (`src/body/`): Je Übung enthält `haltung-<name>.bin` für einige feste Stellen des Weges (`keys`) die genaue Form der Oberfläche. Ändert sich eine Haltung (`body` oder `keys`), muss `npm run body -- --uebung=<name>` laufen, bei `rig.ts` oder `shape.mjs` der ganze Lauf, sonst passen Netz und Bewegung nicht zusammen. Nur Zeiten, Texte, leuchtende Stelle und Blick lassen sich ohne neuen Lauf ändern. Die Dateien in `src/body/` laufen auch in Node, deshalb importieren sie sich mit der Endung `.ts`.
- Bleistift-Stil (Wahl des Besitzers vom 22.12.2026 aus vier Entwürfen, Fassung D): brauner Strich auf dem Elfenbein der Seite (`--wn-pencil`), Umriss mit einem leicht versetzten zweiten Strich, Schraffur für Schatten, Haare und Hose. Farbig ist allein die gedehnte Stelle. Das Gesicht bleibt frei, ohne Augen, Brauen und Mund (Wunsch des Besitzers vom 22.12.2026: „mehr anonymisieren", „ohne dass es gruselig aussieht"). Damit es wie eine Skizze wirkt und nicht wie eine Maske, läuft von der Stirn Schraffur aus, die Nase ist nur in der Form angedeutet und der Umriss hat Stirn, Wange und Kinn. Nicht wieder ausführlicher machen: Die erste, fotoähnliche Fassung war ihm zu detailliert.
- Gezeichnet wird in drei Durchgängen (`src/body/scene.ts`): Der erste notiert je Bildpunkt Teil, Schraffur und Leuchten, der zweite sucht die Linien, der dritte malt das Blatt mit Papierkorn. Die Striche haften an den Knochen (`CHAINS`, `uHold`) und drehen sich mit ihnen, das Zittern des Umrisses haftet an der Oberfläche. Nicht am Bildschirm festmachen: Dann liefe der Körper durch ein stehendes Muster und es flimmerte.
- `CHAINS` muss zur Reihenfolge der Teile in `scripts/body/shape.mjs` (`PARTS`) passen.
- Die Figur wird mit bis zu drei Bildpunkten je CSS-Pixel gezeichnet. Kommt ein Gerät nicht mit, zeichnet sie von selbst gröber (`SLOW_MS` in `src/StretchStage.tsx`, `coarser` in `scene.ts`).
- Eine weitere Dehnübung braucht eine Haltungsdatei wie `lunge.ts`, einen Eintrag in `motions.ts` (Name = Kennung ohne `dehnen-`) und einen Lauf von `npm run body -- --uebung=<name>`. Hände und Füße dürfen auf dem Weg nirgends durch den Körper gehen: Zwischenschritte von mehreren Seiten ansehen. Biegt sich die Hüfte stark, rutscht das Hemd vorn hoch (Knochen `hem`), sonst schneidet sein Saum in die Beine.
- Die 3D-Figur zählt keine eigene Zeit, sie folgt der Uhr der Runde (`clock`, `at` je Übung): Einrichten = in Stellung gehen, Dehnen = in die Dehnung und halten. In Stellung sein muss sie nach höchstens 4,9 Sekunden, weil die zweite Seite nur 5 Sekunden zum Einrichten hat. Bei einer Pause steht sie still. „Noch einmal zeigen" (`again`) läuft daneben her und kehrt weich zur Uhr zurück. Katze-Kuh wiederholt sich von selbst und hat den Knopf nicht. Die zweite Seite wird gespiegelt gezeichnet (`mirrored`). Der Blick pendelt leicht, bis jemand dreht. Bei „Bewegung reduzieren" steht die Figur in der Dehnung still, Katze-Kuh wechselt dann ohne Bewegung zwischen beiden Haltungen (`still`). Die Leinwand bleibt für die ganze Runde dieselbe, die übrigen Übungen lädt sie nach und nach voraus.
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
   - ✅ Startseite mit Bildkopf, Flamme für die Serie, Detailfenstern und neuer Leiste. Vom Besitzer in der Vorschau abgenommen.
   - ✅ Workout, Zusammenfassung, Verlauf, Statistik und Übungen nach den Entwürfen des Besitzers, dazu das neue Foto der Beinpresse. Vom Besitzer anhand der Bildschirmfotos abgenommen.
   - ✅ Online seit 21.12.2026, vom Besitzer freigegeben. Er hat die App danach auf dem iPhone angesehen und für gut befunden („Ja, alles gut", 21.12.2026).
8. ✅ Dehnen für zu Hause: Zeile auf der Startseite, Runde mit sechs Übungen, Timer mit Ton, Abschluss. Am 21.12.2026 vom Besitzer freigegeben („Ja, so bauen"), gebaut und nach seinem „Ja, online stellen" am selben Tag veröffentlicht. Auf dem iPhone hat er es noch nicht ausprobiert.
   - Zusatz: neu gezeichnete Dehnfiguren, die die Übung vormachen. Gewünscht am 21.12.2026 („können wir Animationen hinzufügen", die Figuren fand der Besitzer „noch nicht so ansprechend"). Gebaut und nach seinem „Ja, online stellen" am selben Tag veröffentlicht. Er kannte dabei nur die Bildschirmfotos, in Bewegung hat er die Figuren noch nicht gesehen.
9. Verbesserungen vom 22.12.2026, vom Besitzer gewünscht: Salbeigrün für Fortschritt und Geschafftes, Übungen per Ziehen sortieren und in der Übersicht entfernen, gezeichnete Körper beim Dehnen. Gebaut und nach seinem „Ja, online stellen" am selben Tag veröffentlicht. Seine Rückmeldung danach: „alles deutliche Verbesserungen", das Grün sei „sehr subtil" und „gut eingesetzt". Die Flamme selbst soll bleiben, wie sie ist.
10. Neue Bestwerte in der Zusammenfassung und im Verlauf, vom Besitzer am 22.12.2026 aus vier Vorschlägen gewählt. Die App soll zurzeit hauptsächlich festhalten („tracken"). Vorschläge fürs nächste Gewicht, Pausentimer und „Sicherung einlesen" hat er dabei nicht bestellt. Zusammen mit der Zahl neben der Flamme nach seinem „Ja, online stellen" am selben Tag veröffentlicht. Auf dem iPhone hat er beides noch nicht bestätigt.
11. Atemübungen (Idee des Besitzers vom 22.12.2026, nach dem Buch „Breath – Atem" von James Nestor, mit pulsierendem Kreis, fürs Training und abends vor dem Schlafen): erst als Entwurf zum Ausprobieren gezeigt, nach seinem „Ja, einbauen" am selben Tag gebaut und nach seinem „Ja, online stellen" veröffentlicht. Auf dem iPhone noch nicht bestätigt, dort offen: ob der Kreis flüssig läuft, die Töne und ob der Bildschirm anbleibt. Seine Rückmeldung am selben Tag: „insgesamt gefällt es mir gut". Danach auf seinen Wunsch gebaut: Welle mit Linie zum Stoppen und Meeresrauschen („Entwickle mal was cooles beeindruckendes"). Beides ist nach seinem „Ja, online stellen" am selben Tag veröffentlicht, seine Rückmeldung: „die Animation ist sehr gut gelungen", nur das Rauschen knisterte. Das Knistern ist beseitigt und nach seinem „Ja, online stellen" am selben Tag veröffentlicht. Ob es für ihn weg ist, hat er noch nicht gesagt. Hier hat das Rauschen niemand gehört, nur gemessen: Es folgt dem Atem und hat keine kurzen Spitzen mehr. Knistert es auf dem iPhone weiter, liegt es an Aussetzern bei der Wiedergabe und nicht am Klang selbst. Dass die Übungen nicht festgehalten werden, weiß er, ein Festhalten wie beim Dehnen ist ihm angeboten. Die Zählzeiten von Box, langem Ausatmen (4-4-6-2) und 4-7-8 sind in einem Buchauszug des Verlags belegt, der ruhige Takt (5,5 Sekunden) nur über Zusammenfassungen.
12. Dehnübungen in 3D (Wunsch des Besitzers vom 22.12.2026: „das maximale Potenzial"): gebaut für den Hüftbeuger. Die erste, fotoähnliche Fassung fand er in der Bewegung gut, die Person aber zu detailliert, auch das Gesicht. Er wollte sie „wie eine sehr gut gezeichnete Figur", nicht comicartig, und wählte aus vier Standbildern den Bleistift („Wir machen D", 22.12.2026). In diesem Stil gebaut, danach auf seinen Wunsch ohne Gesichtszüge („können wir die figur mehr anonymisieren"). Hier am PC geprüft und nach seinem „Ja, online stellen" am selben Tag veröffentlicht. Danach wollte er alle sechs Übungen so und die Figur immer oben im Dehn-Bildschirm, ohne auf „In 3D ansehen" zu tippen (22.12.2026). Gebaut, hier am PC geprüft und nach seinem „Ja, online stellen" am 23.12.2026 veröffentlicht. Auf dem iPhone offen: ob die Figur flüssig läuft, wie schnell sie erscheint und wie viel Akku eine Runde braucht. Am PC erscheint sie nach rund 0,6 Sekunden.
13. Sync mit Supabase

## GitHub

- Repo: https://github.com/GabrielMassimo/training (öffentlich)
- App-Adresse: https://gabrielmassimo.github.io/training/
- Jeder Push auf `main` stellt die App nach etwa einer Minute neu online. Den Stand zeigt https://github.com/GabrielMassimo/training/actions.
- Auf dem iPhone haben Safari und die App auf dem Homescreen getrennte Speicher. Trainiert wird nur in der Homescreen-App.
- Git-Autor ist das GitHub-Konto mit der anonymen noreply-Adresse von GitHub. Das ist nur in diesem Projekt eingestellt, nie die private E-Mail-Adresse verwenden.
- Beim Hochladen (`git push`) öffnet sich bei Bedarf ein Anmeldefenster von GitHub. Dort meldet sich der Besitzer selbst an.

## Offene Punkte

- Meeresrauschen: vorgeschlagen sind vier einzelne Wellen vom Alki Beach („Beach Ocean Waves" von jasinski, https://opengameart.org/content/beach-ocean-waves, Lizenz CC0, zusammen etwa 2 MB). Einzelne Wellen lassen sich auf den Atem legen. Heruntergeladen ist nichts, die Zustimmung des Besitzers steht aus.
- Training des Besitzers: Am 22.12.2026 war sein erstes Training mit der App. Er bleibt bei Ober- und Unterkörper, ohne Push und Pull. Auf seine Frage empfohlen: Oberkörper mit den großen Übungen zuerst (Schrägbankdrücken, Rudern eng, Brustpresse, Latzug), dann die kleinen Muskeln, Hyperextensions ans Ende. Es fehlen Seitheben und eine Bauchübung. In der App geändert ist nichts, auch nicht in `src/seed.ts`.
- Die App heißt vorläufig „Training".
- Die Animationen im neuen Design hat hier niemand in Bewegung geprüft, die Vorschau lief im Hintergrund. Der Besitzer hat die App am 21.12.2026 auf dem iPhone insgesamt für gut befunden, zu den Animationen aber nichts Einzelnes gesagt.
- Statusleiste: Auf dem iPhone des Besitzers steht über dem Datum ein heller Streifen, er mag das nicht (gemeldet am 21.12.2026, mit Bildschirmfoto). Grund: Sein Icon kam am 19.12.2026 auf den Homescreen, damals ohne Einstellung für die Statusleiste. iOS übernimmt `apple-mobile-web-app-status-bar-style` nur beim Hinzufügen zum Homescreen (WebKit-Fehler 260508, seit 2023 offen), die App beginnt bei ihm also unter der Statusleiste. Das Bildschirmfoto zeigt: Der Streifen ist in der Farbe der App getönt und läuft weich in das Foto aus, wie es iOS ab Version 26 macht.
  - Gebaut und nach seinem „Ja, online stellen" am 21.12.2026 veröffentlicht: Die Startseite gibt für den Streifen einen dunklen Ton vor (`DarkStatus`). Seine Rückmeldung vom iPhone steht aus. Hier geprüft ist nur, dass die App die Angaben richtig setzt und zurücknimmt (Startseite, Scrollen, andere Reiter, Detailfenster, Dehnen, Workout). Auf dem iPhone offen: ob es den Ton übernimmt, auch beim Wechsel zwischen den Seiten, ob Uhrzeit und Akku dann weiß werden und wie der Übergang zum Foto aussieht. Übernimmt das iPhone den Ton nur einmal beim Start der App, wäre der Streifen auch auf den hellen Seiten dunkel. Dann zurückbauen oder anders lösen.
  - Der Weg über ein neues Icon ist nicht mehr empfohlen: Mit `black-translucent` legt iOS ab Version 26 nach Berichten anderer Projekte einen Weichzeichner über den oberen Rand der Seite (genannt werden rund 112 px), abschalten lässt er sich nicht. Datum und Flamme lägen darin. Selbst gesehen hat das hier niemand. „Sicherung einlesen" ist für die Statusleiste also nicht nötig und nicht bestellt.
  - Offen ist, ob `black-translucent` in `index.html` bleiben soll. Es wirkt nur bei neu angelegten Icons. Der Besitzer hat es am 21.12.2026 gewählt, ohne den Weichzeichner zu kennen. Erst fragen, wenn der dunkle Ton auf dem iPhone geprüft ist.
  - Das alte Icon nie löschen lassen: Die Trainingsdaten liegen nur dort, und die Sicherungsdatei lässt sich in der App noch nicht einlesen.
- Verschieben per Ziehen: hier mit Maus und nachgestellten Berührungen geprüft, auf dem iPhone noch nicht. Offen ist vor allem, ob das Gedrückthalten einer Zeile dort zuverlässig greift. Der Griff ist der sichere Weg.
- Der Projektordner liegt in OneDrive und hatte am 22.12.2026 kein `.git` mehr, die Ursache ist nicht bekannt. Er wurde wieder mit dem Repo verbunden. Fehlt `.git` erneut: neu anlegen, `origin/main` holen und mit `git reset` (ohne `--hard`) darauf setzen, dann bleiben die Dateien im Ordner unverändert. Danach Autor und noreply-Adresse wieder einstellen.
- Braune Felder auf der Startseite: Die Felder für „Starten" (Dehnen) und „Eintragen" (Körpergewicht) hat der Besitzer am 21.12.2026 gewünscht, anhand eines Bildschirmfotos der Vorschau freigegeben („Ja, online stellen") und sie sind seitdem online. Auf dem iPhone hat er sie noch nicht bestätigt. Zur Nebenwirkung (manche Angaben neben dem Feld brauchen zwei Zeilen) hat er nichts gesagt.
- Serie: Dass eine Woche ab 2 Trainings zählt, war ein Vorschlag. Der Besitzer hat die Zahl noch nicht ausdrücklich bestätigt (Stand 20.12.2026).
- Dehnen: gewünscht am 20.12.2026 (für zu Hause, jeden Abend etwa 5 bis 8 Minuten, der Besitzer steht am Anfang und will beweglicher werden), am 21.12.2026 nach dem Vorschlag freigegeben, gebaut und online gestellt. Noch offen:
  - Der Besitzer hat die Runde noch nicht ausprobiert und zu den Bildschirmfotos nichts Einzelnes gesagt.
  - Die bewegten Strichfiguren vom 21.12.2026 fand der Besitzer am 22.12.2026 „immer noch nicht so stark". Seitdem gibt es gezeichnete Körper mit leuchtender Stelle. Ob sie ihm gefallen, ist offen, ebenso, wie flüssig sie auf dem iPhone laufen. Hier gemessen: rund 0,3 bis 0,6 ms Rechenzeit je Bild am PC.
  - Zwei Abweichungen vom freigegebenen Vorschlag, dem Besitzer gemeldet, Antwort offen: Vor der ersten Übung bleiben 10 statt 5 Sekunden zum Einrichten und vor dem Türrahmen 15, weil man dort erst aufstehen muss. Eine Runde zählt erst ab einer Minute Dehnzeit.
  - Auf dem iPhone nicht geprüft: der Ton und „Bildschirm bleibt an". Laut WebKit funktioniert das Anlassen des Bildschirms in Homescreen-Apps erst mit neuerem iOS (genannt wird 18.4). In der Vorschau hier lehnt der Browser es ab, der Timer läuft dann trotzdem.
  - Bearbeiten der Dehnübungen in der App wäre ein späterer Schritt, bestellt ist er nicht.
- Neue Nutzer starten mit den Übungen und Gewichten des Besitzers (`src/seed.ts`). Für das Teilen mit Freunden wäre ein Start ohne Gewichte sinnvoll, entschieden ist das nicht.
