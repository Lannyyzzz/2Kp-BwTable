# Vorbereitete Datenquelle „Vorhaben“

Die Oberfläche erwartet für eine spätere Vorhaben-Tabelle folgende normalisierte Felder:

| Feld | Typ | Zweck |
| --- | --- | --- |
| `id` | Text | Eindeutige Zeilen-ID |
| `title` | Text | Bezeichnung des Vorhabens |
| `category` | Einzelauswahl | `Kompanie`, `ARAA`, `Projekt 424` oder `Bataillon` |
| `start` | Datum | Beginn im Format `JJJJ-MM-TT` |
| `end` | Datum | Ende im Format `JJJJ-MM-TT` |
| `description` | Langer Text, optional | Zusatzinformationen im Detailfenster |
| `color` | Farbe, optional | Individuelle Balkenfarbe; sonst Farbe der Ebene |

Empfohlene zusätzliche Tabellenspalten sind `Status`, `Verantwortlich`, `Teilnehmende Personalgruppen` und `ZeilenURL`.

Eine zukünftige Tabellenanbindung registriert eine Quelle über
`window.AttendanceCalendar.registerInitiativeSource({ id, label, getEvents })`.
`getEvents()` liefert ein Array im oben beschriebenen Format. Nach einer späteren
Aktualisierung der Daten kann die Anzeige mit
`window.AttendanceCalendar.refreshInitiatives()` neu aufgebaut werden.

Bis eine solche Tabelle angebunden ist, bleiben die vorbereiteten Vorhaben-Zeilen
im Zeitstrahl leer und die Terminauswahl in der Kapazitätsprüfung zeigt an, dass
noch keine Vorhaben verfügbar sind.

## Jahresvorhaben

- „Vorhaben“ und „Einschiffungslisten“ je HTML-Seite für „Anzeigen“ freigeben.
- Vorhaben liest Bezeichnung, Kategorie, Beginn und Ende.
- Einschiffungslisten liest Anzeige, Teilnahme, Besetzung von und Besetzung bis.
- Bei fehlenden Teilzeiträumen gilt für Einsätze der Zeitraum aus Vorhaben.
- „Ferien“ und „Kompanievorhaben“ erscheinen nur im Zeitstrahl.
