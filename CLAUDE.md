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
| Icons | lucide-react, Strichstärke 1,5 |
| Schrift | Source Serif 4 (mitgeliefert, funktioniert offline) + Systemschrift |
| Offline und Homescreen | vite-plugin-pwa (Einstellungen in `vite.config.ts`) |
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
- `src/StreakCard.tsx` – Karte „Serie" auf dem Startbildschirm: Wochen und Trainings in Folge, Punkte, aufgeklappt die Regeln und der Schalter für den Urlaub
- `src/BodyWeightCard.tsx` – Karte „Körpergewicht" auf dem Startbildschirm: letzter Wert, Eintragen, Hinweis nach einer Woche
- `src/WeightInput.tsx` – Eingabefeld für ein Gewicht, gemeinsam für Workout und Körpergewicht
- `src/motion.tsx` – Helfer für Bewegung: Zahl rollt bei einer Änderung (`useRoll`), Zahl zählt hoch (`useCountUp`), Haken zeichnet sich (`DrawnCheck`), Elemente gleiten an ihren neuen Platz (`Glide`), Abfrage von „Bewegung reduzieren" (`reducedMotion`)
- `src/TabBar.tsx` – Leiste am unteren Rand (Start, Verlauf, Statistik, Übungen). Während eines Workouts und in der Zusammenfassung ist sie ausgeblendet.
- `src/charts.tsx` – Diagramme (Balken, Linie, kleine Verlaufslinie), selbst gebaut ohne Zusatzbibliothek
- `src/figures.ts` – Strichfiguren zu den 32 Übungen des Repertoires: pro Übung eine Funktion, die aus dem Stand der Bewegung (0 bis 1) die Linien berechnet
- `src/ExerciseFigure.tsx` – zeichnet eine Figur, still oder bewegt
- `src/screens/` – die Bildschirme (Start, Verlauf, Statistik, Übungen, Workout, Zusammenfassung)
- `src/styles.css` – das gesamte Design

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

## Design „Apotheke"

Ruhig, schlicht, hochwertig. Im Zweifel weniger.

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
- Serifenschrift für Überschriften, Übungsnamen und Zahlen. Systemschrift für alles andere.
- Zwei Schriftstärken: 400 und 500.
- Ein Hauptknopf pro Bildschirm. Keine Verläufe, keine Schatten, keine Emojis.
- Tippflächen mindestens 44 px. Hell- und Dunkelmodus folgen dem iPhone.
- Texte kurz, ohne Ausrufezeichen, Knöpfe beginnen mit einem Verb.
- Diagramme: eine Datenfarbe (Bernstein). Der gewählte Balken oder Punkt ist kräftig, der Rest zurückgenommen. Darunter steht in Worten, was gewählt ist; Antippen wählt einen anderen. Bernstein und Grün nie als zwei Datenfarben nebeneinander, sie sind sich zu ähnlich (nachgemessen). Hilfslinien dünn und durchgezogen, nur die Ziellinie gestrichelt.

### Bewegung

- Kurz und ruhig: 0,2 bis 0,45 Sekunden, Kurve `--ease`. Bewegung zeigt, was gerade passiert (aufklappen, abhaken, Bildschirm wechseln). Nichts läuft in Dauerschleife, einzige Ausnahme ist die Figur auf der offenen Übungskarte.
- Die Animationen stehen in `src/styles.css`, die Abläufe im Abschnitt „Bewegung". Animationen beim Erscheinen laufen mit `backwards`, damit danach nichts an den Elementen hängen bleibt.
- „Bewegung reduzieren": Eine Regel am Ende des Abschnitts stellt alle Dauern auf null. Bewegung im Code fragt vorher `reducedMotion()` aus `src/motion.tsx`.
- Kein Ablauf wartet darauf, dass eine Animation endet. Das Verwerfen eines Workouts läuft über einen Zeitgeber (`SHEET_OUT_MS` in `src/App.tsx`).
- Das Workout liegt als Blatt über den Bereichen: `src/App.tsx` hält den Zustand `sheet` (in, open, out). Solange das Blatt fährt, bleibt der Bildschirm darunter als `.underlay` stehen.
- Im Workout sind Zeile und Karte jeder Übung immer beide da (`.fold`), die zugeklappte Hälfte ist `inert`. Nicht auf „entweder Zeile oder Karte" zurückbauen, sonst springt die Liste wieder.
- Bewegt werden nur `transform` und `opacity`. Eine Höhe, die Bild für Bild wächst, ruckelt auf dem iPhone, auch mit dem Trick über `grid-template-rows` (vom Besitzer gemeldet, 19.12.2026). Ändert sich eine Höhe, springt die Anordnung sofort um, und `Glide` aus `src/motion.tsx` lässt alles Verschobene von seinem alten Platz herübergleiten. Damit das wie Auf- und Zuklappen aussieht, decken die Zeilen im Workout (`.item` mit Hintergrund und `position: relative`), und `.curtain` deckt ab, was unter der Liste liegt.
- Animationen nur prüfen, wenn die Vorschau sichtbar ist. In der ausgeblendeten Vorschau bleiben sie stehen, und die Messwerte stimmen nicht.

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
7. Sync mit Supabase

## GitHub

- Repo: https://github.com/GabrielMassimo/training (öffentlich)
- App-Adresse: https://gabrielmassimo.github.io/training/
- Jeder Push auf `main` stellt die App nach etwa einer Minute neu online. Den Stand zeigt https://github.com/GabrielMassimo/training/actions.
- Auf dem iPhone haben Safari und die App auf dem Homescreen getrennte Speicher. Trainiert wird nur in der Homescreen-App.
- Git-Autor ist das GitHub-Konto mit der anonymen noreply-Adresse von GitHub. Das ist nur in diesem Projekt eingestellt, nie die private E-Mail-Adresse verwenden.
- Beim Hochladen (`git push`) öffnet sich bei Bedarf ein Anmeldefenster von GitHub. Dort meldet sich der Besitzer selbst an.

## Offene Punkte

- Die App heißt vorläufig „Training".
- Serie: Dass eine Woche ab 2 Trainings zählt, war ein Vorschlag. Der Besitzer hat die Zahl noch nicht ausdrücklich bestätigt (Stand 20.12.2026).
- Dehnen (gewünscht am 20.12.2026, noch nicht gebaut): einmal am Tag 5 bis 7 Minuten einfache Dehnübungen für zu Hause, getrennt von den Gym-Workouts, als eigene Karte auf dem Startbildschirm, mit Timer. Eine Übungsliste ist vorgeschlagen, der Besitzer wollte später darüber sprechen.
- Neue Nutzer starten mit den Übungen und Gewichten des Besitzers (`src/seed.ts`). Für das Teilen mit Freunden wäre ein Start ohne Gewichte sinnvoll, entschieden ist das nicht.
