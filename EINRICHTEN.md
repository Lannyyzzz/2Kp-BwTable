# Einrichtung für BwTable BASIS

## 2Kp Personal für KTF

Diese acht Spalten verwendet KTF. Im Export fehlt ein eindeutiges Gegenstück. Die Namen in der ersten Spalte sind die Namen für **2Kp Personal**.

| Spaltenname | Datentyp | Wertevorrat oder Format | Bereich |
| --- | --- | --- | --- |
| EEH-A Zertifikat (PDF) | Datei | PDF | IGF → San / EEH-A |
| Online-Modul EEH-A | Einfachauswahl | A, B, C, D | IGF → San / EEH-A |
| EEH-A Datum Praktische Ausbildung | Datum | Datum ohne Uhrzeit | IGF → San / EEH-A |
| Bemerkungen | Text | Freitext | Stammdaten → Personal und Kontakt |
| Kommentar | Text | Freitext | Stammdaten → Personal und Kontakt |
| Wachausb AGSHP | Datum | Datum ohne Uhrzeit | Stammdaten → Wachausbildung |
| AGSHP Bediener | Checkbox | Aktiv oder inaktiv | Stammdaten → Wachausbildung |
| nSAK ATN | Mehrfachauswahl | SchLehr, SchAusb | Stammdaten → Qualifikation |

- Der Wertevorrat der beiden Auswahlfelder stammt aus **KTF_Personalübersicht**. Das Datum der praktischen EEH-A-Ausbildung war dort ein Textfeld. Bei einer Übernahme vorhandener Altwerte übertrage die Datumswerte in die neue Datumsspalte.
- **Bemerkungen PersFw** und **Zusatz ATN** sind vorhandene Felder mit abweichender Bezeichnung oder Auswahlart. Prüfe bei Bedarf fachlich, ob du Werte daraus in die oben genannten Felder übernehmen möchtest.
- Gib **KTF** und **Dashboard** die nötigen Lesezugriffe auf die verwendeten Felder in **2Kp Personal**. Schreibzugriff nur für Felder erteilen, die dort gepflegt werden sollen. KTF zeigt vorhandene Felder nach der Freigabe an. Das Paket ändert weder Tabellenspalten noch Altdaten.

## Personal_Vorlagen

| Spalte | Datentyp | Einstellung |
| --- | --- | --- |
| Favorisiert von | Verknüpfung zu **2Kp Personal** | Mehrere Personen pro Vorlage zulassen. Abfrage-Assistent und Dashboard brauchen Zugriff zum Lesen, Hinzufügen und Entfernen der Verknüpfung. |
| Seiten | Mehrfachauswahl | Bereits vorhanden. Die angebotenen Checkboxen verwenden die in BwTable hinterlegten Optionen. Zum Speichern der Vorlagen muss der Abfrage-Assistent dieses Feld schreiben dürfen. |

Abfragen ohne **Seiten**-Zuordnung erscheinen im Dashboard unter **Ohne Seite**. Der Zugriff auf eine Abfrage richtet sich weiterhin nach den mit ihr verknüpften Rollen.

Wenn bestehende Favoriten übernommen werden sollen, übertrage vor Freigabe der neuen Spalte pro Vorlage die Nutzer aus **Personal_Favoriten** in **Favorisiert von**. Solange die neue Spalte für die Seite nicht sichtbar ist, kann die bisherige Tabelle weiterverwendet werden. Sind beide sichtbar, verwendet die Seite die neue Spalte.

## Verwaltung

- Für **Datensätze löschen → Personen löschen** müssen **Datensätze löschen** und **Personen löschen** freigegeben sein. Die Seite braucht Leserechte auf die Tabellen und Personen-Verknüpfungen des Exports einschließlich **2Kp Personal → inaktiv**. Für die Ausführung braucht sie Löschrechte auf persönliche Datensätze sowie das Recht, einzelne Verknüpfungen zu entfernen.
- Die Vorschau arbeitet mit den Tabellen des bereitgestellten Exports. Bei später neu angelegten Tabellen muss die Liste aktualisiert werden. Neue erkennbare direkte Links in vorhandenen Tabellen werden mitgeprüft, wenn die HTML-Seite deren Metadaten lesen kann. Verweise in Text, Formeln oder Anhängen sind keine BwTable-Verknüpfungen.
- Bei Stammlisten wie **IT-Ausstattung**, **Dienstposten**, **Rollen**, **Module** und **Personal_Vorlagen** wird nur der Personenlink entfernt. Persönliche Zeilen ohne weitere verknüpfte Person werden gelöscht. Die Person selbst wird am Ende gelöscht. Bei einem Fehler kann BwTable bereits ausgeführte Einzeländerungen behalten. Die Vorschau zeigt nach einer erneuten Prüfung den aktuellen Stand.

## Weitere Freigaben

- **Anwesenheitsübersicht** benötigt Leserechte auf **Buchungen** und **Vorhaben** samt Beginn und Ende für die **Kapazitätsprüfung**. Datierte Buchungen werden dort unabhängig vom Status aufgelistet. Die Zeitstrahlfilter bleiben unabhängig davon.
- **Ausbildungsübersicht** verwendet die Funktionsfreigaben **Personen sehen** und **Personen buchen** für Ausbildungsanfragen. Mit **Alle freigegebenen Personen** steht der gesamte für die Seite lesbare Personalbestand zur Auswahl. Die Datenbankspalte heißt weiterhin **Teilnehmer extern**.
- **Jahresvorhaben** benötigt für die Prüfung der Hafenaufenthalte Lesezugriff auf Beginn und Ende in **Vorhaben**. Die bisherigen Spalten in **Hafenplanung** werden weiterverwendet.

## Planungsassistent und Teilnehmerverknüpfung

Die Tabelle **Planungsvorlagen** enthält **Name** (Text), **Kategorie** (Einfachauswahl) und **Vorlagendaten** (Langtext). **Vorhaben → Planungsdaten** ist Langtext. Beginn und Ende verwenden Datum mit Uhrzeit. Der Seitenwert **Planungsassistent** wird in **Zugriffsmatrix** und **Rechte_Rollen** verwendet.

- In **Planungsvorlagen** liest der Assistent die Einfachauswahl **Kategorie**. Die Auswahl **Zusatz ATN** verwendet die Optionen aus **2Kp Personal → Zusatz ATN**. Pro Funktion können mehrere erforderliche ATN markiert werden. Bei der Personenauswahl müssen alle markierten ATN vorliegen.
- **Vorhaben → Teilnehmer_Planung** ist die Mehrfachverknüpfung zu **2Kp Personal**. Im Planungsassistenten muss sie lesbar und beschreibbar sein. Dashboard und Anwesenheitsübersicht benötigen Lesezugriff auf Vorhaben einschließlich Bezeichnung, Beginn, Ende, Teilnehmer_Planung und Planungsdaten.
- Die öffentliche Ansicht zeigt Bezeichnung, Beginn, Ende, Funktionsplätze und Teilnehmer. Ihre bisherige Freigabe und die Exportfreigabe bleiben getrennt. Über **Planungen bearbeiten** freigegebene Personen können Planungen anlegen, bearbeiten und nach Bestätigung löschen. Beim Löschen werden Planungsdaten und Teilnehmerlinks entfernt. Die Vorhabenzeile bleibt erhalten.
- Zusätzlich kann eingetragenes Funktionspersonal mit Seitenzugang genau die eigene Vorhabenplanung bearbeiten. Die Regel steht im Funktionskatalog. Reine Teilnehmer erhalten dadurch keine Bearbeitung. Die HTML-Seite prüft die gespeicherte Zuordnung vor dem Speichern. Die Tabellenfreigabe in BwTable muss den nötigen Schreibzugriff erteilen. Eine serverseitige Freigabe auf einzelne Vorhaben lässt sich aus einer HTML-Seite allein nicht durchsetzen.

## Erster Test in BwTable

1. Eine bestehende Planung mit einem Testteilnehmer speichern. Beim nächsten Speichern werden die Teilnehmer aus alten Planungen in **Teilnehmer_Planung** übernommen. Bis dahin verwenden die Terminansichten bei leeren Links die alten Planungsdaten.
2. Mit dem Testkonto in **Meine nächsten 14 Tage**, **Mein Zeitstrahl** und in den persönlichen Zeilen der Anwesenheitsübersicht nach dem Termin suchen. Für weiter entfernte Termine den betreffenden Zeitraum im Zeitstrahl wählen.
3. Als Administrator die **Vorhaben-Diagnose** aufrufen. Sie zeigt geladene Vorhaben, befüllte Teilnehmerlinks, eigene Links und Zuordnungen im sichtbaren Zeitraum. In der Anwesenheitsübersicht muss der persönliche Zeitstrahl sichtbar sein.
4. Eine dafür angelegte Testplanung löschen. Die Vorhabenzeile bleibt erhalten, die Planung und ihre Teilnehmerlinks verschwinden.
