# Spieltest-Plan: 30 Minuten Kapitel 1 bis 2

Ziel: Eine echte Person spielt Kindlehold, ohne dass jemand eingreift. Wir wollen sehen, wo
Spieler hängen bleiben, was unklar ist und wo das Spiel zu leicht oder zu schwer ist. Der Bot
(`npm run balance`) misst Wirtschaft und Kampf, aber nicht Verständlichkeit, Frust oder Spaß.
Das kann nur ein Mensch. Keine neuen Features: Der Test sammelt Beobachtungen, repariert wird
danach in eigenen Paketen.

Jason ist die Testperson. Wer beobachtet und mitschreibt, steht im Protokoll (siehe unten).
Wenn Jason allein spielt, schreibt er die Notizen selbst, möglichst erst in den Pausen.

## 1. Vorbereitung (10 Minuten, vor der Session)

- [ ] Stand prüfen: Credits im Spiel zeigen den Commit (`__KH_BUILD__`). Er gehört auf den
      Protokollkopf. Live: https://kindlehold.js-automata.work
- [ ] Browser und Gerät notieren (Safari/Chrome, Mac/Windows, GPU). Die Grafik läuft in der
      Entwicklung nur auf Software-Rendering, echte Bildraten sind unbekannt
      (`docs/KNOWN_ISSUES.md`).
- [ ] Qualität auf **Medium** lassen, Bildrate nicht begrenzen (Standard).
- [ ] **Frischer Zustand:** privates Fenster oder `localStorage` für die Seite löschen, damit
      Tutorial und Tipps („Tip“-Karten, `settings.seenTips`) wirklich zum ersten Mal erscheinen.
- [ ] Schwierigkeit **Normal**. Hard erst bei einer zweiten Session, Story nur, wenn Normal
      abgebrochen wurde (siehe Abbruchkriterien).
- [ ] Bildschirmaufnahme starten (mit Ton, wenn möglich). Sie ersetzt Gedächtnis.
- [ ] Kein Vorwissen mitgeben. Jason bekommt nur: „Spiel Kapitel 1, dann Kapitel 2. Sag laut,
      was du denkst.“ Kein Hinweis auf Tasten, Tutorial oder Hilfe.
- [ ] Zettel oder `docs/spieltest-plan.md` (Abschnitt 6) zum Mitschreiben bereitlegen.

## 2. Ablauf der 30 Minuten

Die Zeiten sind Richtwerte in echter Uhrzeit. Spielzeit läuft je nach Tempo-Menü schneller.
Pause oder Wechsel ins Menü zählt nicht mit, aber vermerken.

| Echte Zeit | Was | Worauf zusätzlich achten |
|---|---|---|
| 0:00 – 0:03 | Hauptmenü → Campaign → Kapitel 1 starten, Flug über das Tal (überspringbar) | Findet Jason „Campaign“ ohne Suchen? Überspringt er den Flug oder schaut er zu? |
| 0:03 – 0:08 | Tutorial und Ziel „Rekindle the hearth“, Holzfäller und Hof | Versteht er die Kamera (rechte Maustaste ziehen, Mausrad)? Erste Klicks aufs Baumenü |
| 0:08 – 0:15 | Ziele „Room to grow“ und „Stone and iron“: Hütten, Steinbruch, Mine | Erstes „Tip“, Wirtschaftsfenster (O), Hunger, fehlende Träger oder Arbeiter |
| 0:15 – 0:20 | „Take up arms“: Kaserne, 6 Soldaten, Überfall-Warnung | Erste Warnung, Minikarte, Reaktion auf den ersten Überfall |
| 0:20 – 0:23 | Überfall abwehren, danach Angriff aufs Furtlager („Break the toll“) | Gruppen (Strg+1), Rechtsklick-Angriff, Heldenfähigkeiten von Maren |
| 0:23 – 0:25 | Kapitel 1 gewonnen: Endbildschirm, weiter zu Kapitel 2 | Liest er den Endbildschirm? Ist klar, wie es weitergeht? |
| 0:25 – 0:30 | Kapitel 2 „The Greyfen Question“: Stadt versorgen, Millbrook besuchen | Erste Diplomatie-Entscheidung (Geschenk oder Gewalt), Stadt wächst schneller (mehr Startwaren) |

Hinweis: Kapitel 1 dauert für den Bot rund 26 Minuten Spielzeit auf Normal (`docs/KNOWN_ISSUES.md`).
Ein Mensch wird in 30 echten Minuten Kapitel 1 vermutlich nur mit höherem Tempo oder gar nicht
ganz schaffen, Kapitel 2 mit Sicherheit nicht. Das ist **kein Fehler des Tests**. Wichtig ist, wie
weit Jason kommt und warum. Nicht antreiben, nicht abkürzen.

Zwischen den Kapiteln: `F5` Schnellspeichern ist erlaubt, `F9` laden nur nach einem Absturz oder
bewusst als Test (dann vermerken).

## 3. Was Jason beobachten (und laut sagen) soll

Nur beobachten und aufschreiben, nicht bewerten, wie es „sein sollte“.

**Verständlichkeit**
- Wo war unklar, was als Nächstes zu tun ist? (Zielliste, Hinweise, Berater Osric, Tutorial)
- Welche Begriffe wurden nicht verstanden? (Taler, Motivation, Hearthhands, Träger, Vorrang)
- Hat er F1 (Steuerung), O (Wirtschaft) oder den Bevölkerungs-Tooltip von selbst gefunden?
- Wurden Tipps gelesen, weggeklickt oder ignoriert? Halfen sie?

**Wirtschaft und Tempo**
- Gab es Leerlauf („ich warte nur“)? Wie lange und worauf?
- Gab es Engpässe, die er nicht erklären konnte? (Werkstatt steht, Hunger, Holz fehlt)
- Hat er Straßen, Lagerhaus, Eselstall oder Vorrang überhaupt benutzt?
- Zu leicht? Wo hat er sich gelangweilt oder dachte „das geht ja von selbst“? Das ist für uns
  wichtig (CLAUDE.md: das Spiel darf nicht zu leicht werden).
- Zu schwer? Wo kam Frust auf?

**Kampf**
- Hat er den ersten Überfall kommen sehen (Warnung, Minikarte)? Reichte die Vorbereitung?
- Funktionieren Auswahl, Marschbefehl, Angriff, Gruppen so, wie er es erwartet?
- Verluste: Hat er verstanden, warum Soldaten fielen?

**Gefühl und Technik**
- Bildrate, Ruckeln, Flackern, Wartezeiten beim Laden, Ton (zu laut, ausgefallen, Dauerton).
- Kamera: zu schnell, zu langsam, verirrt?
- Lesbarkeit: Schrift, Symbole, Farben, Fenster, die sich überlappen.
- Momente, in denen er gelächelt hat oder „cool“ sagte. Die wollen wir behalten.

**Am Ende drei Fragen (je ein Satz)**
1. Was war der frustrierendste Moment?
2. Was war der beste Moment?
3. Würdest du weiterspielen? Wenn nein, warum nicht?

## 4. Abbruchkriterien

Die Session wird beendet, notiert und nicht „durchgezogen“, wenn:

| Kriterium | Aktion |
|---|---|
| **Absturz oder weißer/schwarzer Bildschirm**, Seite lässt sich nicht mehr bedienen | Seite nicht neu laden, bevor F3-Log und Konsole (F12) gesichert sind. Danach neu starten und weiterspielen, falls möglich |
| **Dauerton oder ohrenbetäubender Ton** | Sofort stumm schalten, vermerken (Vorgeschichte: `docs/KNOWN_ISSUES.md`, „Fixed“) |
| **Blocker:** Ziel nicht erfüllbar, Befehl wird dauerhaft abgelehnt, Kapitel kann nicht weitergehen | Bug-Vorlage ausfüllen, Spielstand sichern (F5, Download falls möglich), Session beenden |
| **Bildrate unter ~15 fps über mehr als 2 Minuten** auf Medium | F3-Log herunterladen („Download log“), Qualität auf Low versuchen, Ergebnis notieren, dann entscheiden |
| **Jason steckt 5 Minuten am selben Punkt fest** und findet allein nicht weiter | Hinweis geben, **genau vermerken**, was er brauchte (Zeit, Stelle, Hinweis). Das ist ein Befund, kein Versagen |
| **Frust:** Jason will aufhören | Abbrechen, die drei Schlussfragen stellen, Ort und Zeit des Abbruchs notieren |
| **Niederlage** (Hearth Goes Dark) | Nicht sofort neu starten: erst notieren, was zur Niederlage führte. Ein Neustart ist erlaubt, wenn noch mehr als 10 Minuten bleiben |
| **30 Minuten sind um** | Nicht verlängern. Stand speichern, Fragen aus Abschnitt 3 stellen |

Wenn die Session wegen eines Blockers abbricht, gilt sie als **teilweise gelaufen**. Alles bis dahin
bleibt gültig und wird ausgewertet.

## 5. Daten sichern (direkt nach der Session)

- [ ] **F3-Log** herunterladen („Download log“, Performance-Protokoll alle 30 s) und in den Ordner
      zur Session legen.
- [ ] Bildschirmaufnahme speichern, Dateiname `YYYY-MM-DD_jason_kapitelN`.
- [ ] Browser-Konsole (F12 → Console) bei Fehlern kopieren oder Screenshot.
- [ ] Spielstand: im Pausenmenü speichern, falls ein Bug reproduziert werden soll.
- [ ] Protokollkopf und Bug-Liste (unten) ausfüllen, solange die Erinnerung frisch ist (innerhalb
      von 30 Minuten).
- [ ] Ergebnisse als Issue oder PR-Kommentar festhalten. Nichts nachträglich schönen.

## 6. Protokollkopf (pro Session ausfüllen)

```
Datum:
Tester: Jason
Beobachter (falls vorhanden):
Commit (Credits im Spiel):
Browser / Version:
Gerät / GPU:
Qualität / Bildrate begrenzt:     Medium / nein
Schwierigkeit:                    Normal
Tutorial/Tipps frisch:            ja / nein
Erreichter Stand nach 30 min:     Kapitel _  Ziel „_____“  Spielzeit _:__
Ende der Session:                 planmäßig / Abbruch wegen: ______
Siege / Niederlagen:
Fps-Eindruck (F3-Log liegt bei):  ja / nein
```

## 7. Vorlage zum Festhalten von Bugs

Pro Befund eine Kopie. Kurz und konkret: lieber Beobachtung als Vermutung („Mine steht, Anzeige
sagt ‚no workers‘“ statt „Arbeiterlogik kaputt“).

```
### Bug #__  (laufende Nummer in der Session)

Titel (ein Satz):
Echte Zeit / Spielzeit:          __:__ / __:__      Kapitel _, Ziel „______“
Schwere:                         Blocker | Hoch | Mittel | Klein | Schönheit
Art:                             Fehler | Unklar | Zu leicht | Zu schwer | Technik/Leistung | Ton | Optik

Was ich tun wollte:
Was ich getan habe (Schritte):
  1.
  2.
  3.
Was passiert ist:
Was ich erwartet habe:
Reproduzierbar:                  immer | manchmal | einmal | unbekannt
Zustand zur Zeit des Fehlers:    Bevölkerung __, Tageszeit/Jahreszeit __, Tempo __
Beleg:                           Video-Zeitstempel __:__ | Screenshot | Konsole | F3-Log | Spielstand
Umgehung (falls gefunden):
Notiz des Beobachters:
```

**Schwere:**
- **Blocker:** Kapitel nicht weiterspielbar, Absturz, Datenverlust.
- **Hoch:** Spielt sich falsch oder täuscht (z. B. Ziel erfüllt, aber nicht gezählt), große Verwirrung.
- **Mittel:** Stört den Fluss, hat aber Umgehung.
- **Klein:** Ärgerlich, Text, Anordnung, seltene Optikfehler.
- **Schönheit:** Wunsch oder Geschmack, kein Fehler.

**Sonderart „Zu leicht / Zu schwer“:** Immer mit Zahl oder Zeit belegen (z. B. „Überfall um 17:30
ohne Verlust abgewehrt, 8 Soldaten“). So können wir mit `npm run balance` und
`scripts/balance-seeds.mjs` gegenprüfen, statt nach Gefühl zu drehen.

## 8. Auswertung (nach der Session)

1. Alle Bugs nach Schwere sortieren, Doppelte zusammenführen.
2. Pro Blocker/Hoch prüfen: Lässt es sich mit Spielstand oder Seed im Test nachstellen? Wenn ja,
   erst ein fehlschlagender Test, dann Korrektur in einem eigenen Paket.
3. Befunde „Unklar“ sammeln: Sie zeigen, wo Tutorial, Tipps oder Zieltexte nachgeschärft werden
   müssen (Quellen: `src/ui/tutorial.js`, `src/ui/tips.js`, Ziele in `src/missions/scenarios/`).
4. Befunde „Zu leicht / Zu schwer“ gegen die Bot-Messwerte halten (Normal: Kapitel 1 rund
   26 Minuten, `docs/KNOWN_ISSUES.md`). Änderungen nur nach Messung, mit ausdrücklichem Hinweis, wie
   sehr sie die Spieldynamik verschieben (CLAUDE.md).
5. Neue, bestätigte Bugs in `docs/KNOWN_ISSUES.md` eintragen, solange sie offen sind.
6. Entscheidung, ob eine zweite Session sinnvoll ist (andere Person, Hard, oder Kapitel 3 und
   folgende).

## Annahmen dieses Plans

- „Jason“ ist die Testperson der Session. Wenn Jason beobachtet statt spielt, gelten die
  Abschnitte 1 bis 3 entsprechend für die spielende Person.
- Gespielt wird die Live-Version oder ein lokaler Build (`npm run dev`, mit `?debug=1` nur für
  Entwickler, **nicht** für den Test: Debug und Verify schalten Tipps ab).
- Der Plan verändert keinen Spielcode.
