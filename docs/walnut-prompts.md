# Prompts für ChatGPT: die übrigen Seiten im Design „Walnut"

Die Startseite ist umgesetzt. Für die anderen Seiten braucht es je einen Entwurf als Bild. Die Prompts unten beschreiben genau, was auf der jeweiligen Seite heute schon steht, damit der Entwurf nichts dazuerfindet.

## So gehst du vor

1. Öffne in ChatGPT die Unterhaltung, in der die Walnut-Vorlage entstanden ist.
2. Schicke zuerst einmal den **Vorspann**.
3. Schicke danach die Prompts einzeln, am besten in der Reihenfolge unten. Die Trainingsansicht ist die wichtigste, weil du sie im Studio vor dir hast.
4. Lade das Ergebnis hier hoch und schreib dazu, welche Seite es ist. Ein Bild reicht. Ein ZIP wie bei der Startseite (Bild, kurze Beschreibung, CSS-Werte) ist noch besser.

Du musst nicht alle auf einmal machen. Jede Seite lässt sich einzeln umstellen.

## Vorspann (einmal senden)

```text
Wir setzen das Design „Walnut" meiner Trainings-App fort. Die Startseite ist nach deinem Entwurf
umgesetzt. Jetzt brauche ich Entwürfe für die übrigen Seiten. Ich schicke dir für jede Seite eine
eigene Nachricht mit dem genauen Inhalt.

Für alle Entwürfe gilt:

- Gleiche Gestaltung wie die Startseite: Fläche warmes Elfenbein #F8EFE6, Text dunkles Braun #32190E,
  sekundärer Text #705847, Hauptaktion Espresso #482611 mit heller Schrift #FFFAF3, Linien #D7C6B7,
  offene Segmente #CBBBAD.
- Titel in Cormorant Garamond Regular, Zwischenüberschriften und Hauptaktion in Cormorant Garamond
  Bold, Zahlen, Beschreibungen und Eingaben in DM Sans Regular.
- Feine waagerechte Linien statt Karten. Etwa 11 px Radius bei Schaltflächen. Keine Kachelreihen,
  keine Schatten, keine Emojis.
- Das Orange der Flamme (#FF810E) gehört allein der Serie. Sonst kommt es nirgends vor.
- Die großen Studiofotos bleiben der Startseite vorbehalten. Diese Seiten kommen ohne Foto aus.
- Nur heller Modus. Alle Texte auf Deutsch, mit richtigen Umlauten.
- Zeige ausschließlich die Elemente, die ich aufzähle. Keine neuen Funktionen: keine Suche, kein
  Profil, keine Kalorien, keine Freunde, keine Werbung, keine Begrüßung.
- Eine Hauptaktion pro Seite (dunkel gefüllt). Alles andere ist umrandet oder nur Text.
- Tippflächen mindestens 44 px hoch.
- Seiten mit Leiste zeigen unten dieselbe Leiste wie die Startseite: Start, Verlauf, Statistik,
  Übungen. Der aktive Reiter hat ein gefülltes Zeichen und kräftigere Schrift.

Format: je Seite ein Bild im Hochformat. Ein einzelner iPhone-Bildschirm mit 390 × 844 Punkten,
gerade von vorn, ohne Hand, ohne Schräge, ohne Schatten um das Gerät. Die Schrift muss scharf und
lesbar sein. Wenn ich zwei Zustände nenne, zeige sie als zwei Handys nebeneinander.

Wenn du kannst, liefere wie bei der Startseite ein ZIP mit dem Bild als referenz.png, einer kurzen
Beschreibung und den CSS-Werten der neuen Bausteine. Sonst genügt das Bild.
```

## 1. Training (läuft gerade)

```text
Entwurf für die Trainingsansicht. Sie liegt als eigener Bildschirm über der App, ohne Leiste unten.
Wichtig ist, dass man im Studio auf einen Blick sieht: welche Übung, welches Gewicht, was als
Nächstes zu tun ist.

Kopf, bleibt beim Scrollen oben stehen:
- kleine Zeile „Unterkörper"
- „2 von 6 erledigt"
- rechts die Stoppuhr „24:18" als große Zahl
- darunter eine feine Linie, die zu einem Drittel gefüllt ist (Fortschritt)

Darunter die Liste der sechs Übungen: Beinpresse, Beinstrecker, Beinbeuger, Adduktoren, Abduktoren,
Wadenheben. Genau eine Übung ist aufgeklappt, die anderen sind einzeilig.

Zugeklappte Zeile:
- links eine kleine Strichfigur der Übung (schlichte Linienzeichnung, etwa 40 px)
- Name der Übung in Serifenschrift
- rechts der Wert, zum Beispiel „89,5 kg"
- erledigte Übungen (Beinpresse, Beinstrecker) tragen einen Haken und sind etwas zurückgenommen

Aufgeklappte Übung (Beinbeuger):
- Name groß in Serifenschrift
- eine größere Strichfigur der Bewegung (Linienzeichnung, etwa 120 px hoch, in der App bewegt sie sich)
- eine Zeile: links „Zuletzt 40 kg", rechts die Schrittweite „2,5 kg" als kleine antippbare Angabe
  (ein Tipp wechselt zwischen 0,5 · 1 · 2,5 · 5 kg)
- Gewicht einstellen: runder Minus-Knopf, in der Mitte groß „42,5" mit kleinem „kg", runder Plus-Knopf
- Abschnitt „Darauf achten" mit drei kurzen Tipps, darunter klein „Einstellung 6"
- Hauptaktion über die ganze Breite: „Erledigt"

Ganz unten, zurückhaltend als Text: „Workout beenden".

Zweiter Zustand daneben: nach einem Tipp auf „Workout beenden" steht unten eine Abfrage mit dem
Titel „Workout beenden?", der Zeile „2 von 6 Übungen erledigt" und drei Aktionen untereinander:
„Beenden und speichern" (Hauptaktion), „Weiter trainieren" (umrandet), „Workout verwerfen" (Text).
```

## 2. Zusammenfassung nach dem Training

```text
Entwurf für die Zusammenfassung direkt nach dem Training. Eigener Bildschirm ohne Leiste unten.
Ruhig und stolz, ohne Konfetti.

Von oben nach unten:
- ein schlichter Haken im Kreis
- kleine Zeile „Unterkörper · Sonntag, 20. Dezember"
- Titel „Geschafft"
- sehr große Zahl „43:12", darunter klein „Trainingsdauer"
- Abschnitt „Diese Woche" mit „3 von 3" rechts und drei schmalen, gefüllten Segmenten
- Zeile „Serie" mit „4 Wochen · 11 Trainings" rechts. Hier darf die kleine Flamme stehen.
- Zeile „Punkte" mit „+26 · 258 gesamt" rechts
- Liste der erledigten Übungen, je Zeile der Name links und der Wert rechts:
  Beinpresse 89,5 kg, Beinstrecker 45 kg, Beinbeuger 42,5 kg, Adduktoren 50 kg
- unten über die ganze Breite die Hauptaktion „Fertig"
```

## 3. Verlauf

```text
Entwurf für den Reiter „Verlauf". Unten die Leiste, „Verlauf" ist aktiv.

Erster Zustand, die Übersicht:
- kleine Zeile „16 Trainings", darunter der Titel „Verlauf"
- Monatskalender: Überschrift „Dezember 2026", darunter klein „8 Trainings", rechts zwei Pfeile für
  den Monat davor und danach
- Wochentage Mo Di Mi Do Fr Sa So, darunter die Tage des Monats
- an Trainingstagen ein kleiner Punkt unter der Zahl: gefüllt für Oberkörper, Ring für Unterkörper
- der heutige Tag ist fein umrandet
- kleine Legende: gefüllter Punkt „Oberkörper", Ring „Unterkörper"
- darunter die Liste, nach Monaten gegliedert. Je Zeile: „Sa., 19. Dez." in Serifenschrift, darunter
  klein „Oberkörper · 10 Übungen", rechts „59 Min." und ein Pfeil

Zweiter Zustand daneben, ein einzelnes Training:
- oben links ein Pfeil zurück mit dem Wort „Verlauf"
- kleine Zeile „Unterkörper", Titel „Donnerstag, 17. Dezember 2026"
- darunter klein „Start 18:05 Uhr · Dauer 43 Min."
- Liste der Übungen, Name links, Wert rechts
- ganz unten zurückhaltend als Text: „Training löschen"
```

## 4. Statistik

```text
Entwurf für den Reiter „Statistik". Unten die Leiste, „Statistik" ist aktiv. Diagramme haben eine
einzige Datenfarbe (Espresso). Der gewählte Balken oder Punkt ist kräftig, die anderen sind heller.
Hilfslinien sind dünn. Unter jedem Diagramm steht in Worten, was gewählt ist.

Erster Zustand, die Übersicht:
- Titel „Statistik"
- Abschnitt „Trainings pro Woche": acht Balken für acht Wochen, eine gestrichelte Ziellinie bei 3
  mit der Beschriftung „Ziel", der letzte Balken ist gewählt. Darunter „Diese Woche: 2 Trainings".
- Abschnitt „Trainingsdauer": zwölf Balken für die letzten zwölf Trainings, einer ist gewählt.
  Darunter „Sa., 19. Dez.: 59 Min."
- Zeile „Körpergewicht": links der Name, in der Mitte eine kleine Verlaufslinie, rechts „78,3 kg"
  und ein Pfeil
- Abschnitt „Übungen Oberkörper": Liste, je Zeile der Name in Serifenschrift, eine kleine
  Verlaufslinie, rechts der aktuelle Wert und darunter klein die Veränderung, zum Beispiel
  „Rudern eng · 47,5 kg · +10 kg" und „Butterfly · 30 kg · +3 kg"

Zweiter Zustand daneben, der Verlauf einer Übung:
- oben links ein Pfeil zurück mit dem Wort „Statistik"
- kleine Zeile „Oberkörper", Titel „Rudern eng", darunter klein „6 Trainings seit 2. Dez."
- große Zahl „47,5 kg", darunter klein „+10 kg seit Beginn"
- Liniendiagramm mit Punkten. Ganz links zwei offene Ringe für Werte von vor der App, danach
  gefüllte Punkte je Training. Ein Punkt ist gewählt und kräftig. Darunter „15. Dez.: 47,5 kg".
- Abschnitt „Alle Werte": Liste mit Datum links und Wert rechts
```

## 5. Übungen

```text
Entwurf für den Reiter „Übungen". Unten die Leiste, „Übungen" ist aktiv. Hier ordne ich meine
Übungen, bearbeite sie und füge neue hinzu.

Erster Zustand, die Übersicht:
- Titel „Übungen"
- Abschnitt „Oberkörper", darunter die Liste. Je Zeile: links eine kleine Strichfigur der Übung,
  der Name in Serifenschrift, darunter klein „Zuletzt 47,5 kg". Ein Tipp auf die Zeile öffnet das
  Bearbeiten. Rechts zwei kleine Pfeile zum Verschieben nach oben und unten.
  Beispiele: Hyperextensions, Rudern eng, Reverse Butterfly, Butterfly, Schrägbankdrücken
- am Ende des Abschnitts eine Zeile „Übung hinzufügen" mit Pluszeichen
- Abschnitt „Unterkörper" genauso: Beinpresse, Beinstrecker, Beinbeuger

Zweiter Zustand daneben, eine Übung bearbeiten:
- oben links ein Pfeil zurück mit dem Wort „Übungen"
- kleine Zeile „Übung bearbeiten", Titel „Rudern eng"
- Feld „Name"
- Auswahl „Workout" mit zwei Möglichkeiten: Oberkörper, Unterkörper. Eine ist gewählt.
- Abschnitt „Darauf achten" mit drei Textfeldern: Tipp 1, Tipp 2, Tipp 3
- Feld „Geräte-Einstellung"
- Hauptaktion „Speichern"
- ganz unten zurückhaltend als Text: „Übung entfernen"

Dritter Zustand, falls Platz ist: „Übung hinzufügen". Oben eine Zeile „Eigene Übung" (dort gibt es
zusätzlich die Auswahl „Festgehalten wird": Gewicht in kg oder Wiederholungen), darunter das
Repertoire nach Körperbereich gegliedert (Brust, Rücken, Schultern, Arme, Beine, Rumpf). Je Zeile
eine kleine Strichfigur, der Name und ein Pluszeichen. Bei Übungen mit dem eigenen Körpergewicht
steht klein „mit Wiederholungen".
```

## Was ich zusätzlich gut gebrauchen kann

```text
Zwei Fragen zu den Entwürfen:

1. Die Strichfiguren der Übungen sind in der App Linienzeichnungen in drei Farben: Körper, Gerät,
   und das, was Hände oder Füße bewegen. Welche drei Walnut-Farben schlägst du dafür vor, ohne das
   Orange der Flamme zu verwenden?
2. Erledigte Übungen tragen einen Haken. Soll er in Espresso stehen oder in einem gedeckten Grün?
   Zeig mir beides klein nebeneinander.
```

## Neues Foto für den Unterkörper

Das Foto der Beinpresse auf der Startseite gefällt noch nicht. Mit diesem Prompt entsteht ein neues. Wenn dich etwas Bestimmtes stört, schreib es dazu. Das Bild kann als PNG, JPG oder WebP kommen, es wird hier umgewandelt.

```text
Ich brauche ein neues Foto für die Einheit „Unterkörper" auf der Startseite. Es ersetzt das
bisherige Bild der Beinpresse und soll zum Oberkörper-Motiv mit der Hantelbank passen, als wären
beide im selben Studio am selben Abend aufgenommen.

Raum und Licht wie beim Oberkörper-Motiv:
- derselbe Raum: Wand aus Walnussholz mit warmem Lichtband an der Decke, große Fenster links mit
  einem Olivenbaum davor, polierter Steinboden
- tiefstehende Abendsonne, lange Lichtstreifen auf Wand und Boden, warme Goldtöne
- ruhig und hochwertig, wie ein privates Studio. Keine Menschen, keine Schrift, keine Logos,
  keine Spiegel

Motiv:
- eine elegante Beinpresse mit cognacfarbenem Lederpolster und dunklem, mattem Metall
- sie steht klein im Raum, ähnlich groß wie die Hantelbank im Oberkörper-Motiv. Keine Nahaufnahme.
  Die Maschine füllt höchstens die Hälfte der Bildbreite.
- sie steht in der Bildmitte oder leicht rechts davon, auf mittlerer Höhe

Aufbau, damit der Text der App darüber passt:
- das obere Fünftel ist ruhig und eher dunkel (dort stehen Datum und Serie in heller Schrift)
- unten links ist eine ruhige, dunklere Fläche ohne Einzelheiten (dort steht groß „Unterkörper")
- ein waagerechter Streifen über die Bildmitte soll für sich allein gut aussehen, er dient als
  kleines Vorschaubild

Format: quadratisch, mindestens 1254 × 1254 Pixel, fotorealistisch, ohne Rahmen und ohne Text.
```

## Neues Bild für die Startseite (Dezember 2026)

Seit dem 24.12.2026 überholt: Oben auf der Startseite steht der Baum, vom Foto ist nur noch ein flacher Streifen zu sehen. Vor dem Benutzen neu schreiben.

Das heutige Foto wirkt zu sehr nach Fitnessstudio. Gesucht ist ein Mittelding: ein stiller Raum mit Blick in die Natur und nur einem einzigen Gerät. Schick beide Prompts in derselben Unterhaltung, damit die Bilder zusammenpassen. Lade die Ergebnisse ohne Text und ohne Rahmen hier hoch.

### Oberkörper

```text
Erstelle ein fotorealistisches, quadratisches Bild (mindestens 1254 × 1254 Pixel) für die
Startseite meiner ruhigen, hochwertigen Trainings-App.

Motiv: ein stiller, fast leerer Raum in einem Haus am Hang. Warmes Nussbaumholz an Boden und
Wand, eine breite Fensterfront. Draußen sanfte, bewaldete Hügelketten, die hintereinander im
Morgendunst verschwinden, in vier bis fünf Ebenen. Im Raum steht nur eine schlichte, niedrige
Bank mit hellem Lederbezug, daneben am Boden ein einziges Paar kleiner Hanteln. Sonst nichts.

Stimmung: früher Morgen, ruhig, aufgeräumt, wie ein Bild aus einem Architekturmagazin. Man möchte
dort in Ruhe trainieren. Kein Fitnessstudio, kein Leistungssport, keine Werbung.

Licht und Farben: weiches, diffuses Licht von links durchs Fenster, sanfte Schatten. Gedämpfte
Farben: Nussbraun, Sand, Elfenbein, etwas Salbeigrün in den Hügeln. Kein kräftiges Orange, keine
harten Lichtstreifen, wenig Glanz.

Aufbau, wichtig für die Schrift in der App:
- Kamera auf Augenhöhe, gerade, ruhiger Blick, viel freie Fläche.
- Die Hügel liegen in der oberen Bildhälfte, die Bank steht rechts, knapp unter der Mitte.
- Das untere linke Viertel ist ruhiger, dunkler Holzboden ohne Gegenstände. Dort steht später
  ein großer heller Titel.
- Der obere Rand ist ruhig und etwas dunkler. Dort stehen Datum und Uhrzeit.
- Das unterste Siebtel darf nichts Wichtiges zeigen, es geht in die App über.

Nicht im Bild: Menschen, Text, Logos, Uhren, Spiegel, Hantelregale, Maschinen, Bildschirme,
Neonlicht, asiatische Dekoration, schneebedeckte Einzelberge.
```

### Unterkörper

```text
Erstelle das passende zweite Bild: derselbe Raum, dasselbe Holz, dasselbe Fenster, dieselben
Hügel, dasselbe Format und dieselben Farben. Es soll aussehen wie am selben Morgen aufgenommen,
nur eine Stunde später: Der Dunst ist lichter, das Licht etwas wärmer.

Die Kamera schaut aus einem anderen Winkel in den Raum. Statt der Bank liegt rechts, knapp unter
der Mitte, eine schlichte helle Matte, daneben steht eine einzige Kugelhantel aus dunklem Metall.
Sonst ist der Raum leer.

Alle anderen Vorgaben gelten weiter: unten links ruhiger dunkler Holzboden für den Titel, oben
ruhig und etwas dunkler, im untersten Siebtel nichts Wichtiges. Keine Menschen, kein Text, keine
Logos, keine Maschinen, keine Regale.
```
