# BASIS · Änderungen am 17. und 18. Dezember 2026

**Stand 18. Dezember · Testfassung für BwTable.** Das Gesamtpaket enthält die 17 vollständigen Seitenprojekte einschließlich der optionalen Anwesenheitsvariante. Für die Installation das äußere Archiv entpacken und die gewünschten Seiten-ZIPs einzeln ersetzen. Das Änderungspaket enthält die geänderten und neuen Einzeldateien für den technischen Vergleich. In beiden Paketen dokumentiert Dateivergleich.csv auch entfallene Dateien je Tagesstand.

## Gesamtpaket V16
- Jahresvorhaben V34 zeigt gleich hohe Vorhabenskarten mit Leitung und Durchführung.
- Formularverwaltung V17 enthält die Signaturfelder aus V16 und editierbare Dashboard-Filter im Seriendruck. Die Chipkartensignatur erfolgt in Acrobat. Kein neues Tabellenschema gegenüber Gesamtpaket V15.
- Alle anderen Seitenpakete bleiben unverändert.

## 18. Dezember · Ankündigungen

- In Verwaltung V20 öffnet „Ankündigungen“ den Editor für neue Einträge, Entwürfe und Änderungen. Wer die Verwaltungsseite öffnen darf, erhält den Bedienknopf. Es gibt kein zusätzliches Funktionsrecht. Die Datenfreigaben von BwTable bleiben maßgeblich.
- Titel, Version und Inhalt werden von Hand gepflegt. Die Vorschau unterstützt Überschriften mit ##, **Fettdruck**, *Kursivschrift*, Absätze und Listen mit Bindestrich. HTML wird als Text behandelt. Die Darstellung deckt diese Formatierungen ab, nicht sämtliche Funktionen eines Rich-Text-Editors.
- „Veröffentlicht“ gibt den Eintrag frei. Bei erstmaliger Veröffentlichung im Editor wird das Tagesdatum gesetzt. Es gibt kein Ablaufdatum. Beim direkten Bearbeiten in der Tabelle das Datum selbst eintragen. Das Datum sortiert die Meldungen und plant keine zeitversetzte Veröffentlichung.
- Im Dashboard und in beiden Varianten der Anwesenheitsübersicht erscheint jede noch offene Meldung einzeln, die älteste zuerst. Bei gleichem Datum entscheidet die Zeilen-ID. Jede Meldung zeigt ihren Platz in der Folge.
- „Schließen“ ohne Haken lässt die Meldung beim nächsten Aufruf wieder erscheinen. „Nicht mehr anzeigen“ und „Schließen“ ergänzen die Verbindung zur eigenen Person. Diese gilt auf allen drei Seiten. Ohne zugeordnete Person bleibt das Ausblenden deaktiviert. Bei einer fehlenden Speicherbestätigung erscheint eine Warnung.
- Beim Bearbeiten einer Meldung bleiben bisherige Ausblendungen erhalten. Für eine neue Version, die wieder alle sehen sollen, einen neuen Eintrag anlegen.

## Einrichtung der Tabelle

1. Ankuendigungen.csv mit UTF-8 und Semikolon als **Ankündigungen** importieren. Der Beispielentwurf enthält keine Personendaten. Die CSV liefert Spalten und eine Musterzeile. Feldtypen, Verknüpfungen und Rechte in BwTable einrichten.
2. Die Spalten exakt wie unten konfigurieren. Den Beispielentwurf anschließend ersetzen oder entfernen.
3. In Verwaltung das Lesen, Anlegen und Bearbeiten von Ankündigungen freigeben. Auf Dashboard und Anwesenheitsseiten das Lesen der erforderlichen Felder und das Hinzufügen der eigenen Personenverknüpfung ermöglichen. Keine pauschalen Bearbeitungsrechte auf die Texte vergeben. Vor dem Einsatz prüfen, welche Verknüpfungen andere Konten sehen oder ändern können. Das Skript setzt nur die eigene ID. Die serverseitige Begrenzung ist in der Zielumgebung zu prüfen.

| Spalte | Typ |
|---|---|
| Titel | Text, erste Spalte |
| Version | Text |
| Inhalt | Formatierter Langtext |
| Veröffentlicht | Checkbox |
| Veröffentlichungsdatum | Datum ohne Uhrzeit |
| Nicht mehr anzeigen | Mehrfachverknüpfung zu 2Kp Personal |

## 18. Dezember · Dashboard und Formularverwaltung

- Dashboard V25 enthält den Übergabetest aus V24. Im Arbeitsbereich nach dem Speichern der Bearbeitung eine Abfrage filtern. Markierte Zeilen schränken die Treffer zusätzlich ein. „Seriendruck vorbereiten ↗“ öffnet die Formularverwaltung V15 in einem neuen Tab. Der seitenübergreifende Button ist petrolblau mit weißem Text und Pfeil. Lokale Aktionen behalten ihre bisherigen Farben.
- In der Tabelle Links genau eine Zeile mit Seitenname „Formularverwaltung“ und gültigem HTTPS-Ziel in URL-Link einrichten. Dashboard benötigt Leserechte. Beide Seiten müssen denselben Browser-Ursprung und Speicherbereich nutzen. Pop-ups zulassen, Dashboard offen lassen und nur eine Übergabe gleichzeitig starten. Die nächste neu gestartete Formularverwaltung im selben Speicherbereich kann die Übergabe innerhalb von 60 Sekunden empfangen.
- Erst nach dem Dashboard-Hinweis mit der Anzahl der Zeilen die gewünschte Vorlage über „Öffnen“ wählen. Fehlt der Hinweis, keine Übernahme annehmen. Die Zielseite lädt die freigegebene Abfrage erneut, prüft die Zeilen und ordnet sie lesbaren Personen zu. Mehrere Zeilen können zu einer Person gehören. Fehlende Treffer oder unklare Zuordnungen erfordern Kontrolle.
- Suchbegriff und Bedingungen werden als Zusammenfassung übernommen. Zusätzliche Filter verfeinern die Auswahl. Die ursprüngliche Auswahl im Dashboard ändern und erneut übertragen. Personen und Filter stehen nicht in der Zieladresse.
- Dashboard und Formularverwaltung verwenden Versionskennungen für lokale Ressourcen. Bei direkten index.html-Aufrufen wird die HTML-Version erneut abgefragt und bei einer neueren Kennung ein Neuladen angeboten. Ältere Seiten ohne Prüfung und eingebettete BwTable-Adressen können weiterhin aus dem Cache kommen. Die Prüfung ist auf diese beiden Pilotseiten begrenzt. Gespeicherte Filter und sonstige Browserdaten werden nicht gelöscht.

- Formularverwaltung V15 ergänzt im Seriendruck das Feld „Abfrage suchen“. Es durchsucht die Namen freigegebener Abfragen nach einem oder mehreren Wortteilen. Die Reihenfolge und Großschreibung spielen keine Rolle. Die aktive Abfrage bleibt sichtbar. Eingabe löschen zeigt wieder alle Optionen. Erst die Wahl einer anderen Abfrage ersetzt die Auswahl.
- Konfiguration/Gestaltung.md dokumentiert die bestehenden Gestaltungsentscheidungen. Die Seiten laden kein neues gemeinsames Stylesheet.

## 17. Dezember · Zusammenfassung der Tagesstände

- **Dashboard** – Deutsche Datumsdarstellung im Arbeitsbereich. Uhrzeiten abweichend von Mitternacht bleiben sichtbar. Schwebende Gruppenmenüs, einzeilige Tabellenzellen mit Volltextanzeige und nebeneinander angeordnete Eintragungslisten je Meldestelle. Eigene Einträge sind grün mit Haken gekennzeichnet.
- **Abfrage- und Statistik-Assistent** – Diagramme aus gespeicherten Abfragen, Darstellung und Interaktion, Detailfreigaben, Export und Layout. Statistikrechte in der Verwaltung. Filtergruppen mit UND und ODER, umkehrbare Kriterien und Gruppenausschluss. Verknüpfungsfelder mit fester Anzeigespalte, zusätzlichen Spalten und Zeilendetails im Assistenten und Arbeitsbereich. Die Auswahl wird lokal je Konto, Seite und gespeicherter Tabelle gehalten.
- **Verwaltung und weitere Seiten** – Rollenvorschau für Administratoren, Rückkehr zur eigenen Ansicht und Systemdiagnose mit lokalen Seitenberichten und JSON-Import. Vorschau ändert die angemeldete Person und serverseitige Berechtigungen nicht.
- **Anwesenheit** – Einzeln freigegebene Teileinheiten ergänzen die persönliche Auswahl und Zählung in beiden Varianten. Erweiterte Vorhabenkategorien und Zuordnung über Art im regulären Zeitstrahl.
- **Ausbildung** – Dynamische Auswahl nach Art und additive Sichtbarkeit je Rolle. Die zwischenzeitliche Modulfilterung wurde durch die Freigabe nach Art ersetzt. Module und Unterricht mit Art zum Lesen freigeben. Hinweise für externe Planungsanfragen und zur achtstelligen Nummer mit 11 am Anfang.
- **Jahresvorhaben** – Integrierte Planung, Zeitstrahl über den Karten, eigene Zeilen je Kategorie, Handlungsbedarf und Besetzungsdaten in Personendetails. Rechte jv-zeitstrahl und jv-handlungsbedarf prüfen. Kein separates Projekt Planungsassistent mehr erforderlich.
- **Formularverwaltung** – Formularpakete und Einzel-PDFs. Die übrigen Seitenstände und gemeinsamen Änderungen sind in der nachstehenden Versionstabelle und im Dateivergleich erfasst.

## Versionsvergleich

| Projekt | 16.12. Hafenplanung | 17.12. Abend | 18.12. |
|---|---:|---:|---:|
| Abfrage | 6 | 13 | 13 |
| Anwesenheitsuebersicht | 14 | 18 | 19 |
| Anwesenheitsuebersicht-Extra | 2 | 6 | 7 |
| Ausbildungsuebersicht | 12 | 19 | 19 |
| Datenschutz | 2 | 4 | 4 |
| Formularverwaltung | 7 | 13 | 15 |
| IT-Ausstattung | 2 | 4 | 4 |
| Jahresvorhaben | 26 | 33 | 33 |
| KTF | 3 | 5 | 5 |
| Kalenderuebersicht | 2 | 4 | 4 |
| Meine-Aufgaben | 2 | 4 | 4 |
| Persoenliches-Dashboard | 10 | 23 | 25 |
| Raumbuchungen | 2 | 4 | 4 |
| Schwarzes-Brett | 3 | 5 | 5 |
| Verwaltung | 11 | 19 | 20 |
| Wachplan | 3 | 5 | 5 |
| Zugang | 3 | 5 | 5 |

## Prüfung vor der Freigabe

Lokal geprüft wurden die JavaScript-Syntax der geänderten Skripte, lokale HTML-Verweise und die Archivintegrität. Mit simulierten Daten wurden die Übertragung und Filterung, 105 Tabellenzeilen, fünf offene Meldungen, Reihenfolge, zwei Personen, wiederholtes Ausblenden und verweigerte Schreibzugriffe geprüft. Es gab keinen vollständigen Browser- oder Live-Test in BwTable.

In einer Testkopie zwei Meldungen veröffentlichen. Die erste mit Haken und die zweite ohne Haken schließen. Beim Wechsel zur Anwesenheitsübersicht darf nur die zweite wiederkehren. Mit einem zweiten Konto beide Meldungen prüfen. Danach den Seriendruck mit einer bekannten gefilterten Auswahl prüfen und die Personen vor der Ausgabe abgleichen.
