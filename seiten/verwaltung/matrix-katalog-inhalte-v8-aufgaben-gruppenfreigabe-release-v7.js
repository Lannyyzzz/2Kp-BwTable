'use strict';

const catalogDescriptions={
  Anwesenheitsübersicht:{
    seite:'Öffnet die **Anwesenheitsübersicht**.',
    status:'Schaltet **Heutiger Status pro Person** und **Heute abwesend** frei.',
    zeitstrahl:'Öffnet den **Zeitstrahl** mit Abwesenheiten. Freigegebene Vorhaben und Buchungen können dort eingeblendet werden.',
    kapazitaetsuebersicht:'Zeigt in der **Kapazitätsübersicht**, wie viele Personen heute anwesend sind.',
    kapazitaetspruefung:'Öffnet die **Kapazitätsprüfung**. Wähle einen Zeitraum und prüfe, welche Personen ganz oder teilweise verfügbar sind.',
    'anwesenheit-buchen':'Öffnet **Heutige Anwesenheit buchen**. Für wen gebucht werden darf, ergibt sich aus dem zugewiesenen Personenkreis.',
    'abwesenheiten-bearbeiten':'Sammelfreigabe für **Abwesenheit pflegen**, **Abwesenheit stornieren** und **Abwesenheit korrigieren**.',
    druck:'Öffnet über die **Gesamtkachel** der **Kapazitätsübersicht** die Vollzähligkeitsliste. Die Liste lässt sich drucken und als PDF speichern.',
    'abwesenheit-korrigieren':'Erlaubt **Korrektur speichern** bei einer Abwesenheit im **Zeitstrahl**.',
    'abwesenheit-pflegen':'Erlaubt das Eintragen dienstlicher oder persönlicher Abwesenheiten unter **Abwesenheit pflegen**.',
    'abwesenheit-stornieren-eigen':'Erlaubt, eigene Abwesenheiten unter **Abwesenheit stornieren** zu stornieren.',
    'abwesenheit-stornieren-zug':'Erlaubt **Abwesenheit stornieren** für die eigene Person und die Personen, bei denen man als Zugführer eingetragen ist.',
    'anwesenheit-heute-druck':'Erlaubt den A4-Druck der gefilterten Namensliste in **Anwesenheit heute**. Im Druckdialog kann die Liste als PDF gespeichert werden.'
  },
  Ausbildungsübersicht:{
    seite:'Öffnet die **Ausbildungsübersicht**.',
    intern:'Öffnet die **interne Ansicht**. Welche Reiter und Aktionen sichtbar sind, ergibt sich aus den zusätzlich vergebenen Funktionen.',
    araa:'Sammelfreigabe für **Planung erstellen**, **Feinplanung Ausbildung**, **Anfragenübersicht**, **Prüfungsergebnisse**, **Module und Unterrichte** und **Ausbildungsabschluss**.',
    kalender:'Schaltet **Kalender** und **Jahresübersicht** frei.',
    ausbildungen:'Öffnet **Kommende Ausbildungen** mit Buchungen und der zugehörigen Feinplanung. Sichtbare Buchungen hängen von den vergebenen Filtern ab.',
    personal:'Sammelfreigabe für **Ausbildungsstand**, **Teilnehmer-Zeitstrahl** und **Offene Punkte**.',
    anfragen:'Erlaubt **Ausbildungsanfrage erstellen**. Interne Teilnehmer brauchen eine Sichtfreigabe und eine Buchungsfreigabe für den jeweiligen Personenkreis. Externe Namen werden mit Komma getrennt eingetragen.',
    ausbildungskalender:'Zeigt Ausbildungen und ihre Termine im **Kalender**.',
    jahresansicht:'Zeigt die Ausbildungen in der **Jahresübersicht** nach Monat.',
    qualifikationen:'Öffnet **Ausbildungsstand** mit **Nach Soldat**, **Offene Pflichtausbildungen**, **Planungsbedarf** und **Statistik Einsatzbereitschaft**.',
    teilnehmeruebersicht:'Öffnet den **Teilnehmer-Zeitstrahl**. Dort lassen sich Personen gruppieren und ihre Ausbildungstermine anzeigen.',
    ausbildungskonflikte:'Öffnet **Offene Punkte** mit erkannten Konflikten in der Ausbildungsplanung. Konflikthinweise bei der Personenauswahl haben die eigene Freigabe **Konflikthinweise anzeigen**.',
    'buchung-bearbeiten':'Öffnet **Buchung bearbeiten**. Berechtigte Nutzer können vorhandene Buchungen auswählen und die in **Buchungen** schreibbaren Daten ändern.',
    buchungsplanung:'Öffnet **Planung erstellen** für interne Buchungen. Die Antragstellerdaten werden aus **2Kp Personal** übernommen. Die Aktion **Teilnehmer direkt buchen** nutzt zusätzlich die Personenkreise für Anfragen.',
    feinplanung:'Öffnet **Feinplanung Ausbildung** zum Einplanen und Korrigieren von Unterricht, Räumen, Ausbildern und sonstigen Blöcken.',
    'ausbildungsanfragen-verwalten':'Öffnet die **Anfragenübersicht**. Dort lassen sich **Ausbildungsanfragen** filtern, genehmigen oder ablehnen.',
    pruefungen:'Öffnet **Prüfungsergebnisse** zum Anzeigen und Pflegen der Ergebnisse.',
    curriculum:'Öffnet **Module und Unterrichte**. Hier lassen sich Beschreibungen und Voraussetzungen pflegen. Neue Module und Unterrichte haben eigene Freigaben.',
    ausbildungsabschluss:'Öffnet **Ausbildungsabschluss** und zeigt offene Aufgaben zur gewählten Ausbildung.',
    'durchfuehrung-bestaetigen':'Erlaubt in **Ausbildungsabschluss** die Aktion **Durchführung bestätigen** für einen Unterricht, einen Ausbildungstag oder ein Modul. Abgewählte Personen werden aus dem zugehörigen Unterricht in **Feinplanung** entfernt.',
    'feinplanung-teilnehmer':'Erlaubt unter **Feinplanung Ausbildung**, Teilnehmer eines Unterrichts oder Blocks zu ändern. Beim Entfernen einer Person werden ihre eindeutig verknüpften Einträge zu diesem Unterricht in **Ausbildungen** storniert.',
    'dateien-hochladen':'Erlaubt, Dateien an Buchungen und gespeicherte Unterrichtsblöcke anzuhängen. Benötigt **Feinplanung Ausbildung** und die freigegebene Dateispalte **Dateien**.',
    'planung-einfach':'Erlaubt in **Planung erstellen** die Buchungsart **Planung** für Vorhaben, auch ohne Modul.',
    'kommende-planung-anzeigen':'Zeigt die Buchungsart **Planung** in **Kommende Ausbildungen**. Der Listenfilter kann sie ausblenden.',
    'buchung-teilnehmer-extern':'Erlaubt, **Teilnehmer extern** an einer vorhandenen Buchung zu bearbeiten. Die Namen werden mit Komma getrennt.',
    'curriculum-modul-anlegen':'Erlaubt unter **Module und Unterrichte** die Aktion zum Anlegen eines Moduls.',
    'curriculum-unterricht-anlegen':'Erlaubt unter **Module und Unterrichte** die Aktion zum Anlegen eines Unterrichts.',
    'meine-unterrichte':'Öffnet **Meine Unterrichte** mit den kommenden Terminen, bei denen das eigene Konto als Ausbilder eingetragen ist.',
    'teilnehmerliste-pdf':'Erlaubt den PDF-Download der **Teilnehmerliste** einer Ausbildung.',
    'pruefung-pdf':'Erlaubt PDF-Ausgaben aus **Prüfungsergebnisse**.',
    'wochenplan-pdf':'Erlaubt die Ausgabe des **Wochenplans** mit ISO-Kalenderwoche als PDF.',
    'planung-extern':'Öffnet **Extern – Planung erstellen**. Das Formular erfasst die Antragstellerdaten und legt eine Buchung mit Status **Extern** an.',
    'externe-planung-sehen':'Zeigt Buchungen mit Status **Extern** in den freigegebenen Ansichten **Kalender** und **Kommende Ausbildungen**.',
    'externe-planung-genehmigen':'Erlaubt in **Anfragenübersicht → Externe Planungsanfragen** die Aktion **Annehmen**. Die Buchung wechselt auf **in Planung**. Benötigt zusätzlich die **Anfragenübersicht**.',
    'anfrage-konflikte-anzeigen':'Zeigt bei der Personenauswahl für Anfragen und Planungen, ob ein Termin mit einer anderen Buchung oder Abwesenheit zusammenfällt.',
    'stornierte-planung-loeschen':'Erlaubt nach **Planung stornieren** und einer gesonderten Bestätigung das endgültige Löschen. Direktes Löschen unabhängig vom Status gibt es in **Verwaltung → Datensätze löschen**.'
  },
  Raummanagement:{
    seite:'Öffnet **Raummanagement** mit Startseite und den zugänglichen Kalenderansichten.',
    intern:'Öffnet die **interne Ansicht** mit den zusätzlich freigegebenen Arbeitsbereichen.',
    anfragen:'Öffnet **Raumbuchung beantragen** zum Senden einer Raumanfrage.',
    verwaltung:'Sammelfreigabe für **Raumanfragen**, **Raumpflege** und **Raum buchen**.',
    kapazitaet:'Öffnet die **Kapazitätsprüfung**. Sie sucht freie Räume nach Zeitraum, Sitzplätzen und Ausstattung.',
    'raumanfragen-verwalten':'Öffnet **Raumanfragen**, damit eingereichte Anfragen bearbeitet werden können.',
    raumpflege:'Öffnet **Raumpflege** zum Bearbeiten von Raumdaten und zum zeitweisen Sperren eines Raums.',
    'raum-direkt-buchen':'Erlaubt in **Raum buchen** eine direkte Buchung. Eine wöchentliche Serie lässt sich vor dem Speichern prüfen.',
    'raumliste-druck':'Erlaubt die Raumliste und den **Tagesplan** zu drucken.'
  },
  'IT - Ausstattung':{
    seite:'Öffnet **IT-Ausstattung** mit den für das Konto freigegebenen Ansichten.',
    grundriss:'Öffnet **Startseite · Grundriss**. Ein Klick auf eine Raumnummer öffnet die dort erfassten Geräte. Dazu gehören die **Kellerräume** 57-009 und 57-015 unter **Halle 81**.',
    suche:'Öffnet **Suche** mit Inventar und Filtern. Eine vorhandene **Bemerkung** steht am Ende der Gerätezeile.',
    'meine-it':'Öffnet **Mein Bereich → Meine IT**. Dort erscheinen die Geräte, die der angemeldeten Person zugeordnet sind.',
    'geraete-bearbeiten':'Sammelfreigabe für **Gerät anlegen** und **Gerät ändern**.',
    'geraete-anlegen':'Erlaubt in **Suche** die Aktion **Gerät anlegen**.',
    'geraete-aendern':'Erlaubt, vorhandene Geräte zu bearbeiten. In **Suche** am Gerät unter **Übergabebelege** oder **Prüfberichte** die Aktion **Datei hinzufügen** und danach **Hochladen** verwenden.'
  },
  Kalenderübersicht:{
    seite:'Öffnet die **Kalenderübersicht** mit dem **Zeitstrahl**. Die Kalenderwoche steht jeweils am Montag.',
    'kalender-monatsansicht':'Schaltet den **Monatskalender** in der **Kalenderübersicht** frei.',
    'kalender-quellenwahl':'Erlaubt, die Kalenderquellen einzeln ein- und auszublenden.'
  },
  Dashboard:{
    seite:'Öffnet das **Persönliche Dashboard**. Die einzelnen Reiter verwenden die Freigaben der jeweiligen Fachseite.'
  },
  'Schwarzes Brett':{
    seite:'Öffnet **Schwarzes Brett**.',
    'schwarzes-brett':'Zeigt im Reiter **Informationen** die veröffentlichten Beiträge.',
    'fuer-mich':'Zeigt unter **Für mich relevant** persönliche Beiträge, Beiträge für die eigene Gruppe und offene Meldepflichten.',
    'melden-bei':'Öffnet **Melden bei** mit Meldestelle und meldepflichtigen Personen. Für **Mich aus der Meldeliste austragen** ist die eigene Freigabe erforderlich.',
    'meldeliste-selbst-austragen':'Zeigt unter **Melden bei** die Aktion **Mich aus der Meldeliste austragen**, solange die angemeldete Person selbst auf der Liste steht.',
    eintragung:'Öffnet **Eintragung** zusammen mit einer freigegebenen Schreibfunktion. Berechtigte können einzelne Meldepflichtige in **Korrektur und Änderung** entfernen.',
    'brett-erstellen':'**Beiträge erstellen** – erlaubt ohne separate Freigabe für **Eintragung**, Beiträge für ausgewählte Personen oder Gruppen mit **Wichtig** und optionalen Anhängen zu veröffentlichen.',
    'meldeliste-erstellen':'Erlaubt unter **Eintragung**, eine **Meldeliste** mit einer Meldestelle anzulegen.',
    'personen-zuweisen':'Erlaubt unter **Eintragung**, Personen zu einer vorhandenen **Meldeliste** hinzuzufügen.',
    'korrektur-aenderung':'Öffnet **Korrektur und Änderung** mit den zusätzlich freigegebenen Aktionen für Beiträge und Meldelisten.',
    'beitrag-bearbeiten':'Erlaubt in **Korrektur und Änderung**, veröffentlichte Beiträge und ihre Anhänge zu bearbeiten.',
    'beitrag-loeschen':'Erlaubt in **Korrektur und Änderung**, einen veröffentlichten **Beitrag** nach Bestätigung endgültig zu löschen.',
    'meldeliste-loeschen':'Erlaubt in **Korrektur und Änderung**, eine veröffentlichte **Meldeliste** nach Bestätigung endgültig zu löschen.'
  },
  'Meine Aufgaben':{
    'eigene-aufgaben':'Zeigt zugewiesene Aufgaben auf der **Startseite** und unter **Rückmeldung**. Aufgaben können als Kacheln oder Tabelle angezeigt und nach Meldeschluss gefiltert werden.',
    rueckmelden:'Erlaubt im **Aufgabendetail**, Nachrichten mit Rückmeldestatus und optionalen Dateien zu senden.',
    'aufgaben-anlegen':'Öffnet **Aufgaben anlegen**. Empfänger lassen sich einzeln oder nach Fachbereich und Teileinheit zuweisen. Eigene Aufgaben können abgeschlossen oder wieder geöffnet werden.',
    ruecklaeufer:'Zeigt selbst erteilte Aufgaben unter **Meine Aufgaben**, im **Persönlichen Dashboard** und unter **Rückmeldung**. Neue Antworten und Dateien sind grün markiert. Der Auftraggeber kann die Aufgabe **Abschließen** oder **Wieder öffnen**.'
  },
  Verwaltung:{
    seite:'Öffnet **Verwaltung** mit den für das Konto freigegebenen Reitern.',
    'zugriffsmatrix-verwalten':'Öffnet **Zugriffsmatrix**, **Funktionskatalog** und **Auswertung**. Einer Person können mehrere Rollen per Checkbox zugeordnet werden. Die Rollenrechte und Einzelrechte ergänzen sich.',
    'feedback-eingang':'Öffnet **Feedback-Eingang** mit Filtern nach Status, Art und Seite.',
    'feedback-status':'Erlaubt, den Bearbeitungsstatus im **Feedback-Eingang** zu ändern.',
    'feedback-senden':'Öffnet den Dialog **Feedback geben**. Dort lassen sich im erweiterten Bereich eine Ansicht und eine Funktion auswählen.',
    'todo-ansehen':'Öffnet **To-do** mit offenen und abgeschlossenen Verwaltungsaufgaben.',
    'todo-anlegen':'Erlaubt, in **To-do** eine Verwaltungsaufgabe anzulegen.',
    'todo-status':'Erlaubt in **To-do**, eine Aufgabe abzuschließen oder wieder auf **Neu** zu setzen.',
    'todo-bearbeiten':'Erlaubt in **To-do**, Titel und Notiz einer Aufgabe zu ändern.',
    'todo-loeschen':'Erlaubt in **To-do**, eine Verwaltungsaufgabe nach Bestätigung endgültig zu löschen.',
    'ausbilder-zuordnen':'Öffnet **Ausbilder zuordnen** für Module und Unterrichte. Änderungen am Modul werden an seine Unterrichte übernommen.',
    'zugehoerigkeit-zuordnen':'Öffnet **Zugehörigkeit zuordnen** für **Reachback**, **Training** und **ARAA**.',
    'personen-loeschen':'Zeigt in **Datensätze löschen** seit mindestens fünf Jahren inaktive Personen und prüft vor der Bestätigung ihre Verknüpfungen.',
    'datensaetze-loeschen':'Öffnet **Datensätze löschen**. Dort lassen sich **ANW-Einträge** eines Zeitraums oder ausgewählte verknüpfte Zeilen in **Buchungen**, **Feinplanung** und **Ausbildungen** prüfen und nach Bestätigung direkt löschen.'
  },
  KTF:{
    seite:'Öffnet **KTF**.',
    'ktf-einsehen':'Öffnet **Stammdaten**, **IGF**, **MatBew** und **Abzeichen** für die freigegebenen Personen. Verfügbar sind **Tabellenansichten** und die **Persönliche Ansicht**.',
    'ktf-bearbeiten':'Erlaubt **Sammelpflege** und **IGF-Tabellenpflege** im freigegebenen Personenkreis. **Stammdaten** und **MatBew → Persönliche Pflege** können nur für den verknüpften eigenen Datensatz geschrieben werden. Benötigt **KTF-Daten einsehen**.',
    'ktf-alle-personen':'Erweitert den Personenkreis auf alle in BwTable lesbaren KTF-Datensätze.',
    'ktf-persoenlich-erweitert':'Erlaubt in der **Persönlichen Ansicht** das Umschalten auf die erweiterte Darstellung.',
    'feedback-senden':'Öffnet **Feedback geben** auf der KTF-Seite.'
  }
};

const catalogLabels={
  'wachplan-ansehen':'Startseite ansehen','wachdienst-zuweisen':'Freie Plätze besetzen','wachdienst-aendern':'Besetzung ändern',
  'wachbedarf-ansehen':'Bedarf ansehen','wachbedarf-anlegen':'Bedarf anlegen','wachbedarf-entfernen':'Bedarf entfernen',
  'wachantraege-ansehen':'Anträge ansehen','wachantraege-entscheiden':'Anträge bearbeiten',
  'offene-wachdienste':'Dienste ansehen','wachantrag-stellen':'Dienst beantragen',
  seite:'Seite öffnen',intern:'Interne Ansicht',araa:'ARAA-Ansicht und Arbeitsbereiche',
  ausbildungen:'Kommende Ausbildungen',ausbildungskalender:'Kalender',jahresansicht:'Jahresübersicht',
  qualifikationen:'Ausbildungsstand',teilnehmeruebersicht:'Teilnehmer-Zeitstrahl',ausbildungskonflikte:'Offene Punkte',
  'buchung-bearbeiten':'Buchung bearbeiten',
  buchungsplanung:'Planung erstellen','planung-extern':'Extern – Planung erstellen',feinplanung:'Feinplanung Ausbildung',
  'ausbildungsanfragen-verwalten':'Anfragenübersicht',anfragen:'Anfrage erstellen',
  'anfrage-konflikte-anzeigen':'Konflikthinweise anzeigen','buchung-teilnehmer-extern':'Externe Teilnehmer bearbeiten',
  pruefungen:'Prüfungsergebnisse',curriculum:'Module und Unterrichte','meine-unterrichte':'Meine Unterrichte',
  grundriss:'Startseite · Grundriss','geraete-aendern':'Gerät ändern und Dateien anhängen','meine-it':'Mein Bereich · Meine IT',
  'ktf-einsehen':'KTF-Daten einsehen','ktf-bearbeiten':'KTF-Daten pflegen','ktf-alle-personen':'Alle lesbaren KTF-Personen',
  'ktf-persoenlich-erweitert':'Erweiterte persönliche Ansicht','anwesenheit-gesamt':'Gesamtsumme der Anwesenheit',
  'meldeliste-selbst-austragen':'Mich aus der Meldeliste austragen','zugriffsmatrix-verwalten':'Zugriffsmatrix verwalten'
};
const catalogPageLabels={Zugriffe:'Verwaltung',Dashboard:'Persönliches Dashboard','IT - Ausstattung':'IT-Ausstattung'};
const catalogExtras={
  Anwesenheitsübersicht:[
    ['Zeitstrahl','Vorhaben und Buchungen einblenden','Unter **Zeitstrahl** können freigegebene Vorhaben und Buchungen ein- oder ausgeblendet werden.','zeitstrahl'],
    ['Kapazitätsprüfung','Personen und Zeiträume prüfen','Unter **Kapazitätsprüfung** lassen sich Personen oder Gruppen suchen. Der Zeitraum kann von einem Vorhaben übernommen werden.','kapazitaetspruefung']
  ],
  Ausbildungsübersicht:[
    ['Kommende Ausbildungen','Teilnehmer anfragen','Kommagetrennte **Teilnehmer extern** erscheinen einzeln in **Ausbildungsanfragen**. Bei internen Teilnehmern wird die vorhandene **Einheit** übernommen.','anfragen'],
    ['Kommende Ausbildungen','Teilnehmer direkt buchen','Erlaubt, freigegebene interne Personen direkt zu buchen. Für die Auswahl gelten der sichtbare und der buchbare Personenkreis.','buchungsplanung'],
    ['Anfragenübersicht','Externe Planungsanfragen und Ausbildungsanfragen','Die **Anfragenübersicht** zeigt oben **Externe Planungsanfragen** und darunter **Ausbildungsanfragen** mit Filtern und Aktionen.','ausbildungsanfragen-verwalten'],
    ['Feinplanung Ausbildung','Planung abschließen und Termin korrigieren','Bei **Planung abschließen** und bei **Termin korrigieren** werden **Wochenplan** und **Kalenderdatei (ICS)** erzeugt und an der Buchung aktualisiert.','feinplanung'],
    ['Feinplanung Ausbildung','Teilnehmer eines Unterrichts entfernen','Unter **Unterricht bearbeiten** die Person abwählen. Die eindeutig verknüpften persönlichen Einträge für diesen Unterricht werden in **Ausbildungen** storniert.','feinplanung-teilnehmer'],
    ['Module und Unterrichte','Beschreibung und Voraussetzungen','In **Module und Unterrichte** lassen sich die Felder **Beschreibung** und **Voraussetzungen** pflegen, wenn sie in der Datenbasis verfügbar sind.','curriculum']
  ],
  Raummanagement:[
    ['Zeitstrahl und Monatsplan','Startseite und Monatsplan','Die **Startseite** zeigt Raumbuchungen im Zeitstrahl. Im **Monatsplan** öffnet die Auswahl eines Tages die Buchungsmöglichkeiten.','seite'],
    ['Raum buchen','Buchungsassistent und Korrektur','Der **Buchungsassistent** zeigt freie Zeitfenster und passende Räume. Mit **Raumbuchung bearbeiten** lassen sich vorhandene Direktbuchungen korrigieren.','raum-direkt-buchen']
  ],
  'IT - Ausstattung':[
    ['Startseite · Grundriss','Kellerräume 57-009 und 57-015','Unter **Halle 81** stehen die **Kellerräume** 57-009 und 57-015 sowie ein Reserveplatz. Die Räume öffnen die vorhandenen Gerätedatensätze.','grundriss'],
    ['Suche','Bemerkungen und AR-Brillen','**Bemerkung** steht in der Gerätezeile am Ende. Die Gerätegruppe **AR-Brille** trägt ein Brillensymbol.','suche'],
    ['Suche','Übergabebelege und Prüfberichte','In **Suche** erst die Gerätegruppe und dann das Gerät öffnen. Unter **Übergabebelege** und **Prüfberichte** lassen sich vorhandene Dateien ansehen oder weitere Dateien anfügen.','geraete-aendern']
  ],
  Dashboard:[
    ['Persönliches Dashboard','Ausbildungsprofil','Zeigt das eigene **Ausbildungsprofil** mit den lesbaren Ausbildungsdaten.',''],
    ['Persönliches Dashboard','Meine Aufgaben und Schwarzes Brett','Zeigt die für das Konto freigegebenen persönlichen **Aufgaben** und **Beiträge**.',''],
    ['Persönliches Dashboard','Mein Zeitstrahl, IT-Ausstattung und Anfragen','Öffnet den eigenen **Zeitstrahl**, die zugeordneten **IT-Geräte** und die verfügbaren **Anfragen**.','']
  ],
  Verwaltung:[
    ['Datensätze löschen','Personen löschen','**Person prüfen** zeigt persönliche Zeilen zum Löschen und gemeinsam genutzte Zeilen zum Entknüpfen.','personen-loeschen'],
    ['Datensätze löschen','ANW-Einträge im Zeitraum löschen','**ANW im Zeitraum prüfen** zeigt die vollständig im Zeitraum liegenden Zeilen je Person. Die Personengruppen lassen sich in der Vorschau aufklappen.','datensaetze-loeschen'],
    ['Datensätze löschen','Verknüpfte Buchungen, Feinplanung und Ausbildungen löschen','**Verknüpfungen prüfen** zeigt die zusammenhängenden Zeilen mit aufklappbaren Verknüpfungen. **Endgültig löschen** entfernt die bestätigte Auswahl unabhängig vom Status.','datensaetze-loeschen']
  ],
  KTF:[
    ['Stammdaten','Personal und Kontakt','**Personal und Kontakt** zeigt Dienstgrad, Nachname, Vorname und Kontaktdaten. Im eigenen Datensatz lassen sich **Bemerkungen** und **Kommentar** bearbeiten.','ktf-einsehen'],
    ['Stammdaten','Wachausbildung, Qualifikation und Kraftfahrausbildung','Die drei Themen stehen in **Tabellenansichten** und in der **Sammelpflege** zur Verfügung. Die Pflege unter Stammdaten betrifft den eigenen Datensatz.','ktf-bearbeiten'],
    ['Stammdaten','Voraussetzungen Seefahrt und Tätigkeitsabzeichen','Zeigt die vorhandenen Seefahrt- und Abzeichendaten. Berechnete Zeiten sind schreibgeschützt.','ktf-einsehen'],
    ['IGF','Tabellenansicht · 2. Kompanie','**Tabellenansichten** startet in IGF mit **2. Kompanie**. Schräg stehende Überschriften sparen Platz. Jede sichtbare Person hat eine Zeile.','ktf-einsehen'],
    ['IGF','IGF-Stand und fehlende Nachweise','Die **Startseite** zeigt, wie viele Personen den **Gesamt-IGF-Check** erfüllt haben. Ein Klick zeigt die Namen. Die Liste daneben nennt je Person die fehlenden Nachweise.','ktf-einsehen'],
    ['IGF','Basis-Fitness-Test (BFT)','In den **Tabellenansichten** sind die BFT-Werte nach **Ausdauerlauf**, **Klimmhang** und **11 × 10 m Sprint** gegliedert. Ergebnisse lassen sich auch über die **Sammelpflege** erfassen.','ktf-einsehen'],
    ['IGF','IGF-Werte direkt bearbeiten','In **IGF** kann man bearbeitbare Zellen öffnen und Änderungen speichern. Formeln bleiben schreibgeschützt.','ktf-bearbeiten'],
    ['IGF','Mehrere Personen und Themen erfassen','In **Sammelpflege** Personen per Suche und Tab auswählen und mehrere Themen per Drag-and-drop oder Klick hinzufügen.','ktf-bearbeiten'],
    ['MatBew','Helm, ABC-Maske und Gläser','Die drei **Tabellenansichten** zeigen Materialdaten im freigegebenen Personenkreis.','ktf-einsehen'],
    ['MatBew','Persönliche Pflege','**Persönliche Pflege** zeigt drei Materialkarten des verknüpften eigenen Datensatzes. **Änderungen gemeinsam speichern** übernimmt die Eingaben. Berechnete Werte bleiben schreibgeschützt.','ktf-bearbeiten'],
    ['Abzeichen','Abzeichen einer Person speichern','Unter **Abzeichen einer Person** lassen sich vorhandene Stufen für **Seefahrendes Personal** und **Führungsdienst** pflegen und speichern.','ktf-bearbeiten'],
    ['Abzeichen','Höhere Stufe prüfen','Vergleicht die eingetragene Stufe im Reiter **Abzeichen** mit der rechnerisch erreichbaren Stufe anhand der ersten Seefahrt oder des Dienstpostenbeginns.','ktf-einsehen']
  ],
  Datenschutz:[
    ['Datenschutzhinweise','Datenschutzseite öffnen','Die eigenständige Seite **Datenschutzhinweise** ist verlinkt, zum Beispiel unter **Extern – Planung erstellen** und **Ausbildungsanfrage erstellen**.','']
  ],
  'Auf mehreren Seiten':[
    ['Navigation und Bedienung','Einheitliche Kopfzeile','Oben stehen **Seitentitel**, **Version**, **angemeldetes Konto** und alle **aktiven Rollen**. Die Schaltflächen **Startseite**, **Aktualisieren** und **Feedback** stehen in dieser Reihenfolge rechts und auf schmalen Bildschirmen unter dem Konto.',''],
    ['Navigation und Bedienung','Feedback mit Ansicht und Funktion','In **Feedback geben** können unter **Erweiterte Einstellungen** die **Ansicht** und **Funktion** gewählt werden. Die Auswahl wird dem Feedbacktext vorangestellt.',''],
    ['Kalender und Datumsfelder','Kalenderwoche und einheitliche Datumseingabe','Die **Kalenderwoche** steht in den Kalenderansichten am Montag. **Beginn**, **Ende** und **Meldeschluss** nutzen den Browser-Kalender. In der Ausbildungsplanung übernimmt ein leeres **Ende** das Beginndatum.','']
  ]
};

catalogDescriptions.Wachplan={"seite": "Öffnet die HTML-Seite Wachplan.", "wachplan-ansehen": "Zeigt die nach Kalenderwochen gruppierte Startseite des Wachplans.", "wachbedarf-ansehen": "Zeigt die geplanten Tage und Dienstplätze im Reiter Bedarf planen.", "wachbedarf-anlegen": "Ergänzt benötigte Dienstplätze für einzelne Tage oder ganze Kalenderwochen.", "wachbedarf-entfernen": "Storniert einen geplanten Dienstplatz und blendet ihn aus Wachplan und offenen Diensten aus.", "wachdienst-zuweisen": "Besetzt einen freien Dienstplatz über die Tageskarte auf der Startseite.", "wachdienst-aendern": "Ändert oder entfernt die Person eines besetzten Dienstplatzes.", "wachantraege-ansehen": "Zeigt eingegangene Wachanträge und deren Bearbeitungsstatus.", "wachantraege-entscheiden": "Erlaubt, Wachanträge zu genehmigen oder abzulehnen. Bei einer Genehmigung wird der Platz besetzt."};
Object.assign(catalogDescriptions.Dashboard,{"offene-wachdienste": "Öffnet im persönlichen Dashboard den Reiter Dienste mit eigenen Einteilungen und freien Plätzen.", "wachantrag-stellen": "Erlaubt, im Dashboard unter Dienste einen freien Dienstplatz zu beantragen."});

Object.assign(catalogLabels, {
  abfragen:'Abfragen erstellen und ausführen',
  'personal-quelle-hafenplanung':'Datenquelle · Hafenplanung',
  'personal-quelle-einschiffungslisten':'Datenquelle · Einschiffungsliste',
  'personal-quelle-2kp-personal':'Datenquelle · 2Kp Personal',
  'personal-quelle-personaluebersicht':'Datenquelle · Personalübersicht_alt',
  'personal-quelle-feinplanung':'Datenquelle · Feinplanung',
  'personal-quelle-ausbildungen':'Datenquelle · Ausbildungen',
  'personal-quelle-buchungen':'Datenquelle · Buchungen',
  'personal-vorlagengruppe-allgemein':'Vorlagengruppe · Allgemein',
  'personal-vorlagengruppe-personal':'Vorlagengruppe · Personal',
  'personal-vorlagengruppe-ausbildung':'Vorlagengruppe · Ausbildung',
  'personal-vorlagengruppe-ktf':'Vorlagengruppe · KTF',
  'personal-vorlagengruppe-material':'Vorlagengruppe · Material',
  'personal-export':'Abfrageergebnis exportieren',
  'personal-bearbeiten':'Ergebnisdaten bearbeiten',
  'personal-vorlagen-laden':'Abfragevorlagen laden',
  'personal-vorlagen-speichern':'Abfragevorlagen speichern',
  'personal-vorlagen-aktualisieren':'Abfragevorlagen aktualisieren'
});
catalogExtras['Abfrage-Assistent'] = [
  ['Abfragen', 'Startfilter und Listenbedingungen', 'Bei **Start** lässt sich optional eine **Einheit** für das gesamte Ergebnis festlegen. Mit **ist einer von** oder **ist keiner von** kann eine Bedingung mehrere Werte prüfen.', 'abfragen'],
  ['Abfragen', 'Erweiterbare Logikgatter', 'Über **Bedingung hinzufügen** erhalten **UND**, **ODER** und **XOR** weitere Eingänge. Ein Klick ohne aktive Verbindung schaltet am Eingang **NICHT**. Karten lassen sich einzeln auf- und zuklappen.', 'abfragen'],
  ['Abfragen', 'Personal_Vorlagen', 'Die Mehrfachauswahl **Zugriffsberechtigt** bestimmt, welche Vorlagengruppen eine Vorlage öffnen dürfen. Zum Ausführen der Abfrage ist auch die Freigabe der darin verwendeten Datenquelle erforderlich.', 'personal-vorlagen-laden']
];

Object.assign(catalogLabels, {
  "eintragungslisten-ansehen": "Eintragungslisten ansehen",
  "eintragungslisten-selbst": "Mich ein- und austragen",
  "eintragungslisten-namen": "Vollständige Namensliste sehen",
  "eintragungslisten-pdf": "Eintragungsliste als PDF drucken",
  "eintragungslisten-erstellen": "Eintragungsliste erstellen",
  "eintragungslisten-hinzufuegen": "Andere Personen eintragen",
  "eintragungslisten-entfernen": "Andere Personen austragen",
  "eintragungslisten-loeschen": "Eintragungsliste löschen"
});
Object.assign(catalogDescriptions["Schwarzes Brett"], {
  "eintragungslisten-ansehen": "Zeigt **Eintragungslisten** unter **Schwarzes Brett → Listen** und im Dashboard unter **Listen**. Die Kachel zeigt die Teilnehmerzahl und den eigenen Eintrag.",
  "eintragungslisten-selbst": "Erlaubt **Mich eintragen** und **Mich austragen** im Schwarzen Brett und im Dashboard für das eigene Personalprofil. Benötigt **Eintragungslisten ansehen**.",
  "eintragungslisten-namen": "Zeigt die vollständige **Namensliste**. Unter **Schwarzes Brett → Listen** ist sie beim Öffnen aufgeklappt. Die verknüpfte **Meldestelle** sieht die Namen ihrer Listen ebenfalls. Benötigt **Eintragungslisten ansehen**.",
  "eintragungslisten-pdf": "Öffnet den **PDF-Druck** über den Pfeil auf einer Liste unter **Schwarzes Brett → Listen**. Erfordert Zugriff auf die Namensliste.",
  "eintragungslisten-erstellen": "Legt unter **Eintragung** eine leere Liste in **Informationen** mit Art **Meldung** und Status **Eintragung offen** an.",
  "eintragungslisten-hinzufuegen": "Erlaubt unter **Eintragung → Personen zu Eintragungsliste hinzufügen**, ausgewählte Personen einzutragen.",
  "eintragungslisten-entfernen": "Erlaubt unter **Korrektur und Änderung → Personen aus Eintragungsliste entfernen**, ausgewählte Personen auszutragen. Erfordert Zugriff auf die Namensliste.",
  "eintragungslisten-loeschen": "Erlaubt unter **Korrektur und Änderung → Eintragungsliste löschen**, die Liste in **Informationen** nach Bestätigung endgültig zu löschen."
});

(catalogExtras['Schwarzes Brett'] ??= []).push(
  ['Listen', 'Eintragungslisten in Informationen', 'Offene Listen verwenden in **Informationen** die Art **Meldung** und den Status **Eintragung offen**. **Melden bei** ist die Meldestelle und **Meldepflichtige** enthält die Einträge.', 'eintragungslisten-ansehen']
);
catalogExtras.Dashboard.push(
  ['Listen', 'Eigene Eintragungen und weitere Listen', 'Zeigt oben **Ich bin eingetragen** und darunter **Ich bin nicht eingetragen**. Beide Blöcke sind nach **Meldestelle** gruppiert und nutzen die Listenrechte vom **Schwarzen Brett**.', '']
);

catalogDescriptions.Formularverwaltung = {
  seite: 'Öffnet **Formularverwaltung → Vorlagen**.',
  'vorlagen-loeschen': 'Entfernt eine PDF-Vorlage über **Löschen**.',
  'vorlagen-pflegen': 'Erlaubt **Neue PDF-Vorlage** und **Felder zuordnen**. Benötigt die Schreib- und Uploadfreigabe in der Tabelle Formulare.',
  seriendruck: 'Öffnet **Seriendruck**, ermöglicht Datensatzauswahl, Vorschau und PDF-Download. Die Quelltabellen müssen lesbar sein.'
};
Object.assign(catalogLabels, {
  'sammelfreigabe-reachback': 'Reachback · Anwesenheit und Abwesenheit',
  'sammelfreigabe-training': 'Training · Anwesenheit und Abwesenheit',
  'verwaltung-vollzugriff': 'Alle Verwaltungsfunktionen',
  'vorlagen-pflegen': 'PDF-Vorlagen und Zuordnungen pflegen',
  'vorlagen-loeschen': 'PDF-Vorlagen löschen',
  seriendruck: 'Seriendruck ausführen'
});

catalogDescriptions.Zugang={
  seite:'Öffnet **Zugang**.',
  'zugang-anlegen':'Erlaubt **Person anlegen** in **2Kp Personal**.',
  'feedback-senden':'Öffnet **Feedback geben**.'
};
catalogExtras.Dashboard.push(
  ['Persönliche Daten','Eigene Daten und IGF','Bündelt **Kontaktdaten**, **Ausbildungspassdaten**, **IGF-Daten** und **Materialdaten**. Für KTF-Daten gelten die **KTF-Freigaben**.',''],
  ['Arbeitsbereich','Freigegebene Abfragen','Zeigt die in **Zugrifffuer** an die Rolle verknüpften Tabellenreiter. Für die Ergebnisdaten gelten die **Datenquellenfreigaben**.','']
);

catalogExtras['Abfrage-Assistent'].push(['Statistiken','Veröffentlichung','Nur freigegebene Gruppenwerte mit Stand speichern. Live-Werte benötigen zusätzlich Abfrage- und Quellenrechte.'],['Datenabfragen','Diagramm erstellen','Eine gespeicherte Abfrage liefert Spalten und Verknüpfungen.']);

(catalogExtras.Verwaltung??=[]).push(['Systemdiagnose','Seitenberichte','Nur Administratoren. Vergleicht ausgewaehlte Spalten und liest lokale Diagnoseberichte ein.']);
