/* Weitere Quellen konfigurieren, sobald die Tabellen angelegt sind.
 * Diese Datei wird nach dem Dashboard geladen. Ohne Konfiguration bleibt sie leer.
 * Die Spaltennamen/Schlüssel im Beispiel an die tatsächliche Tabelle anpassen.
 * Lesezugriff auf die jeweilige Quelltabelle in der HTML-Seite freigeben.
 *
window.TrainingCalendar.registerTableSource({
  id:'kompanie-termine', label:'Kompanietermine', tableName:'Vorhaben',
  mapRow:row => ({
    id:row._id, title:row.Bezeichnung, start:row.Beginn, end:row.Ende,
    category:'Kompanie', status:row.Status, color:'#687a54',
    personIds:(row.Teilnehmer || []).map(person => typeof person==='string' ? person : person.row_id || person._id)
  })
});
 * Kategorien: Kompanie, ARAA, Projekt 424, Bataillon, Ausbildung ARAA.
 * Daten werden nach Aktualisieren erneut gelesen. getEvents-Quellen wie in der
 * Anwesenheitsübersicht sind über registerInitiativeSource ebenfalls möglich.
 */
