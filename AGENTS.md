# AGENTS.md · BwTable BASIS V4

Arbeite vom hier enthaltenen Stand aus. `START-HIER.md` nennt die Einzelpakete. Jede Seite ist ein eigenständiges HTML-Projekt in BwTable. Ihr Einstieg ist `index.html`. JavaScript, CSS, SDK, Bilder und Bibliotheken sind lokal gebündelt. Die sichtbare Versionsnummer entspricht dem jeweiligen Einzelpaket. Dateinamen mit älteren Nummern können aktive interne Referenzen sein.

## Architektur und Regeln

- Die HTML-Seiten laufen eingebettet in BwTable mit **BwTable-SDK 1.0.2**. Sie nutzen die Rechte des angemeldeten Kontos und die Datenfreigaben der jeweiligen HTML-Seite.
- Konten werden über **2Kp Personal → Benutzername** zugeordnet. Rollen und Zusatzrechte kommen aus **Zugriffsmatrix** und **Rechte_Rollen**. Die effektiven Funktionsfreigaben auswerten. Datenfreigaben und Funktionsrechte greifen zusammen.
- BASIS-Kopfzeile, Wappen, Startseiten-Link, Feedback und SDK-Diagnose gehören zum bestehenden Aufbau. Die Versionsanzeige ist auf die Rolle Administrator beschränkt.
- Für Schemaänderungen Tabellenname, Feldname, stabilen Schlüssel, Feldtyp und Auswahlwerte anhand aktueller Metadaten prüfen. Vorhandene Lesepfade und Schreiboperationen mit bestehenden Datenformaten berücksichtigen.
- Den Einstieg, seine Skript-Reihenfolge und referenzierte lokale Assets mitprüfen. Bei neu benannten Dateien alle Referenzen konsistent aktualisieren. Vor dem Packen Syntax, Auflösung lokaler Dateien und ZIP-Integrität prüfen.

## Wichtige aktuelle Seiten

- **Abfrage-Assistent und Dashboard-Arbeitsbereich:** Vorlagenpflege im Abfrage-Assistenten, Laufzeitansichten im Dashboard. Dashboard-Zugriff und -Bearbeitung werden über Dashboard-Rollen vergeben. Die Vorlage verknüpft Rollen in **Personal_Vorlagen → Zugrifffuer**. Modus und ggf. erlaubte Spaltenschlüssel stehen im JSON der vorhandenen **Datei**-Spalte unter **roleAccess**. Die drei Modi sind **view**, **edit** und **partial**. Ältere Vorlagen ohne Modus bleiben im Dashboard schreibgeschützt. Formelspalten bleiben in beiden Anwendungen gesperrt. Beim Öffnen und vor dem Speichern die effektiven Freigaben berücksichtigen.
- **Persönliches Dashboard:** Die Übersicht ist der Einstieg. Der Loader priorisiert die geöffnete Ansicht. Die Übersicht und ihre Hilfsfunktionen für Aufgaben und Anfragen liegen in `dashboard-uebersicht-karten-basis.js`. Persönliche KTF-Daten werden über den eigenen Datensatz in **KTF_Personalübersicht** eingeblendet. Der Datenzugriff läuft über die Dashboard-Seite. Materialpflege hat ein eigenes Funktionsrecht im Dashboard. **Persönliche Daten** enthält Übersicht, Kontaktdaten, Ausbildungspassdaten, Ausbildungsprofil, IGF-Daten und Materialdaten.
- **Ausbildungsübersicht:** Die interne Paketkennung V130 wird beim Start abgeglichen. Die sichtbare Version folgt dem Einzelpaket. Die SDK-Datei und die statischen Hilfsskripte sind Teil des Einzelpakets.
- **Formularverwaltung:** `form-access.js` prüft den Zugang vor dem Laden der Vorlagen. `forms.mjs`, `data.js` und `pdf-engine.js` verarbeiten Vorlagen, Zuordnungen und PDFs. Der SharePoint-Ordnerlink steht in `sharepoint-config.mjs`. Archivierung erfolgt über den ausgewählten synchronisierten Ordner. Der Mail-Export erstellt einen lokalen EML-Entwurf. Vorlagen können über **Formulare → Rechte_Rollen** freigegeben und nach Rolle gefiltert werden.
- **Anwesenheit und Verwaltung:** Reachback und Training besitzen getrennte Sammelfreigaben mit gruppengebundener Anzeige und gruppengebundenen Buchungsaktionen. Beide Anwesenheitsvarianten halten die Prüfungen im Auswahl- und Schreibpfad synchron. Verwaltung stellt die Funktionskennungen für Dashboard, Formularverwaltung und Anwesenheit im Katalog bereit.
- **KTF:** Die Seitennummer folgt dem Einzelpaket. Die eigenständige KTF-Seite enthält ihre bisherige persönliche Ansicht. **Zugang** ist als eigenständige Seite enthalten.

## Stand vom 16. Dezember 2026

START-HIER.md dokumentiert das Einzelpaket und dessen Quelle pro Seite. Planungsassistent, Anwesenheitsübersicht, Dashboard und Verwaltung stammen aus der Teilnehmerplanung vom 16. Dezember. Die Anwesenheitsübersicht Extra ist eine separate Variante und stammt aus dem letzten Gesamtpaket.

## BASIS V4

KTF und die persönliche Ansicht im Dashboard lesen KTF-Felder in 2Kp Personal. Personal_Vorlagen verwendet Seiten als Mehrfachauswahl und optional den Link Favorisiert von. Die Löschvorschau in Verwaltung verwendet Metadaten der HTML-Seite und die Tabellennamen des jüngsten Exports. Bei einer Schemaänderung zuerst die Namenszuordnung und den Umfang der Löschvorschau überprüfen.

## 18.12.2026
Seitenübergreifende Aktionsbuttons in Petrol #33656c mit weißem Text und ↗. Lokale Aktionen bleiben grün. Konfiguration/Gestaltung.md dokumentiert den Bestand. Keine globale Stiländerung. Neue Paketstände in index.html und Versionskennung fortschreiben.
