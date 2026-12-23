# Herkunft der Aufnahmen

Alle Aufnahmen stehen auf freesound.org unter CC0 1.0 (gemeinfrei, http://creativecommons.org/publicdomain/zero/1.0/).
Eine Namensnennung ist nicht nötig. Geladen wurden am 23.12.2026 die frei abrufbaren Vorschau-Dateien.

| Datei | Verwendung | Aufnahme | Ausschnitt |
|---|---|---|---|
| `welle-1.m4a` | Ausatmen | cesar-gutierrez-99, „Surf, waves and sea foam from Naplo beach, Lima", https://freesound.org/people/cesar-gutierrez-99/sounds/843570/ | 1,75 bis 10,65 s |
| `welle-2.m4a` | Ausatmen | dieselbe | 41,65 bis 49,1 s |
| `welle-3.m4a` | Ausatmen | Pinknz5, „Raumati Beach Ocean Waves", https://freesound.org/people/Pinknz5/sounds/405440/ | 2,1 bis 12,6 s |
| `anlauf-1.m4a` | Einatmen | wie `welle-1` | 37,0 bis 44,1 s |
| `anlauf-2.m4a` | Einatmen | Boscoricardo17, „Sea shore at night-BRV", https://freesound.org/people/Boscoricardo17/sounds/585326/ | 48,7 bis 56,3 s |
| `ruhe.m4a` | Halten | Chris.sonido.peru, „Sea shore, waves with water texture", https://freesound.org/people/Chris.sonido.peru/sounds/855795/ | 43,8 bis 55,5 s |

Bearbeitet: Rumpeln unter 50 Hz entfernt, linker und rechter Kanal gleich laut, Höhen bei den Aufnahmen aus Naplo
um 5 dB zurückgenommen, `anlauf-2` oberhalb von 6 kHz und `ruhe` oberhalb von 3,2 kHz abgerundet. Der langsame
Pegelverlauf ist ausgeglichen: Wie laut es wann ist, bestimmt allein `src/breathSound.ts`, passend zur Länge des Atemzugs.
Einzelne kurze Schläge in `anlauf-1` und `welle-2` sind zurückgenommen, `welle-3` ist in den ersten Sekunden heller
und `anlauf-2` 2 dB lauter, damit alle Wellen am Lautsprecher gleich klingen. Gespeichert als AAC mit 160 kbit/s. Am Anfang und am Ende bleiben 0,1 Sekunden ungenutzt (`EDGE`).
