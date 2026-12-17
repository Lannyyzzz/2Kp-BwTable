'use strict';
globalThis.ktfSchema = {
  "table": "2Kp Personal",
  "locked": [
    "0000",
    "ORx7",
    "CKTk",
    "n036",
    "v41d",
    "9u57",
    "_last_modifier",
    "c4gE",
    "CKTk"
  ],
  "standard": [
    "0000",
    "CKTk",
    "WeWs",
    "q4jn",
    "7KB0",
    "51ii",
    "hs0O",
    "hDWc",
    "tjo6",
    "8hqj",
    "Iyo3",
    "QWNk",
    "6EDQ",
    "Gz2s",
    "7emd",
    "9VSj",
    "e5NE",
    "DSFS",
    "bGQh",
    "uiCI",
    "9u57"
  ],
  "groups": [
    {
      "section": "Stammdaten",
      "id": "stamm",
      "label": "Personal und Kontakt",
      "keys": [
        "wD0u",
        "c4gE",
        "FkuZ",
        "CKTk",
        "tCxs",
        "72Ov",
        "0z7u"
      ]
    },
    {
      "section": "Stammdaten",
      "id": "fahrer",
      "label": "Kraftfahrausbildung",
      "keys": [
        "fqKy",
        "0op2",
        "Hc94",
        "8rb0",
        "Fx6l",
        "bpvW"
      ]
    },
    {
      "section": "IGF",
      "id": "schwimmen",
      "label": "Schwimmen",
      "keys": [
        "hs0O",
        "QWNk",
        "6B39",
        "6EDQ",
        "qw6i"
      ],
      "entryDate": "QWNk"
    },
    {
      "section": "IGF",
      "id": "schiessen",
      "label": "Schießen",
      "keys": [
        "WeWs",
        "Fqal",
        "cnlP",
        "beNm",
        "3Owv",
        "Yx5f",
        "8vnS"
      ],
      "entryDate": "Fqal"
    },
    {
      "section": "IGF",
      "id": "bft",
      "label": "BFT",
      "keys": [
        "q4jn",
        "tjo6",
        "z8r0",
        "F4CL",
        "YGNN",
        "B6cn",
        "b316",
        "8hqj",
        "h80D",
        "Mr1r",
        "EIl5",
        "CDNf",
        "4tEP",
        "6g2n"
      ],
      "entryDate": "tjo6"
    },
    {
      "section": "IGF",
      "id": "marsch",
      "label": "Marsch",
      "keys": [
        "51ii",
        "Iyo3",
        "Ds1H",
        "kOm5",
        "45cN"
      ],
      "entryDate": "Iyo3"
    },
    {
      "section": "IGF",
      "id": "abc",
      "label": "ABC",
      "keys": [
        "7KB0",
        "K4sE",
        "i30R"
      ],
      "entryDate": "K4sE"
    },
    {
      "section": "IGF",
      "id": "san",
      "label": "San / EEH-A",
      "keys": [
        "hDWc",
        "Gz2s",
        "7i39",
        "FCbE",
        "uBGi",
        "wgDB"
      ]
    },
    {
      "section": "IGF",
      "id": "igf-stand",
      "label": "IGF-Gesamtstand",
      "keys": [
        "1E7g",
        "4g6o"
      ]
    },
    {
      "section": "MatBew",
      "id": "helm",
      "label": "Gefechtshelm",
      "keys": [
        "DSFS",
        "2r8o",
        "DBq9"
      ]
    },
    {
      "section": "MatBew",
      "id": "maske",
      "label": "ABC-Maske",
      "keys": [
        "bGQh",
        "Vw3d",
        "C3Nb",
        "mHxM",
        "x4Ka"
      ]
    },
    {
      "section": "MatBew",
      "id": "glaeser",
      "label": "Gläser",
      "keys": [
        "uiCI",
        "L7q3",
        "Wc68"
      ]
    },
    {
      "section": "Stammdaten",
      "id": "wache",
      "label": "Wachausbildung",
      "keys": [
        "X4Km",
        "XBqf",
        "1u3i"
      ]
    },
    {
      "section": "Stammdaten",
      "id": "quali",
      "label": "Qualifikation",
      "keys": [
        "hssF",
        "p7Te",
        "1yEN",
        "jXlA",
        "vt8X",
        "Y5VS"
      ]
    },
    {
      "section": "Stammdaten",
      "id": "see",
      "label": "Voraussetzungen Seefahrt",
      "keys": [
        "2Yse",
        "6euL",
        "xSxL",
        "4TiF",
        "WG01",
        "A3nI",
        "7XOy",
        "GO9O"
      ]
    },
    {
      "section": "Stammdaten",
      "id": "taetig",
      "label": "Übersicht Tätigkeitsabzeichen",
      "keys": [
        "7emd",
        "9VSj",
        "h709",
        "zE2Y",
        "e5NE"
      ]
    }
  ],
  "fields": {
    "0000": {
      "key": "0000",
      "name": "Name",
      "label": "Name",
      "type": "text",
      "source": "Name"
    },
    "ORx7": {
      "key": "ORx7",
      "name": "Name1",
      "label": "Verknüpfung zu 2Kp Personal",
      "type": "link"
    },
    "1E7g": {
      "key": "1E7g",
      "name": "Gesamt IGF Check",
      "label": "Gesamt IGF Check",
      "type": "formula",
      "source": "Gesamt IGF Check"
    },
    "WeWs": {
      "key": "WeWs",
      "name": "Geprüft Schießen",
      "label": "Geprüft Schießen",
      "type": "single-select",
      "options": {
        "270993": "✅ Abgelegt",
        "802631": "☑️ Befreit",
        "765367": "❌ Nicht abgelegt"
      },
      "source": "Geprüft Schießen"
    },
    "Fqal": {
      "key": "Fqal",
      "name": "Datum Schießen P-ES-6 (WÜ)",
      "label": "Datum Schießen P-ES-6 (WÜ)",
      "type": "date",
      "source": "Datum Schießen P-ES-6 (WÜ)"
    },
    "cnlP": {
      "key": "cnlP",
      "name": "Wertung P-ES-6 (WÜ)",
      "label": "Wertung P-ES-6 (WÜ)",
      "type": "single-select",
      "options": {
        "651074": "Gold",
        "197506": "Silber",
        "793530": "Bronze",
        "133920": "Bestanden",
        "505093": "Nicht Bestanden"
      },
      "source": "Wertung P-ES-6 (WÜ)"
    },
    "beNm": {
      "key": "beNm",
      "name": "Datum Schießen G-ES-7 (WÜ)",
      "label": "Datum Schießen G-ES-7 (WÜ)",
      "type": "date",
      "source": "Datum Schießen G-ES-7 (WÜ)"
    },
    "3Owv": {
      "key": "3Owv",
      "name": "Wertung G-ES-7(WÜ)",
      "label": "Wertung G-ES-7(WÜ)",
      "type": "single-select",
      "options": {
        "506829": "Gold",
        "415413": "Silber",
        "321156": "Bronze",
        "801978": "Bestanden"
      },
      "source": "Wertung Schießen G-ES-7 (WÜ)"
    },
    "Yx5f": {
      "key": "Yx5f",
      "name": "Datum Schießen G-S-3",
      "label": "Datum Schießen G-S-3",
      "type": "text",
      "source": "Datum Schießen G-S-3"
    },
    "8vnS": {
      "key": "8vnS",
      "name": "Wertung G-S-3",
      "label": "Wertung G-S-3",
      "type": "single-select",
      "options": {},
      "source": "Wertung G-S-3"
    },
    "q4jn": {
      "key": "q4jn",
      "name": "Geprüft BFT",
      "label": "Geprüft BFT",
      "type": "single-select",
      "options": {
        "69775": "✅ Abgelegt",
        "737878": "☑️ Befreit",
        "715067": "❌ Nicht abgelegt"
      },
      "source": "Geprüft BFT"
    },
    "wD0u": {
      "key": "wD0u",
      "name": "Geschlecht",
      "label": "Geschlecht",
      "type": "single-select",
      "options": {
        "589380": "M",
        "830171": "W",
        "411407": "H"
      },
      "source": "Geschlecht"
    },
    "tjo6": {
      "key": "tjo6",
      "name": "Datum Abnahme BFT",
      "label": "Datum Abnahme BFT",
      "type": "date",
      "source": "Datum Abnahme BFT"
    },
    "c4gE": {
      "key": "c4gE",
      "name": "Alter",
      "label": "Alter",
      "type": "number",
      "source": "Alter dieses Jahr"
    },
    "B6cn": {
      "key": "B6cn",
      "name": "Alterszuschlag",
      "label": "Alterszuschlag",
      "type": "formula",
      "source": "Alterszuschlag"
    },
    "b316": {
      "key": "b316",
      "name": "Gesamtbewertung Punkte",
      "label": "Gesamtbewertung Punkte",
      "type": "formula",
      "source": "Gesamtbewertung Punkte"
    },
    "8hqj": {
      "key": "8hqj",
      "name": "Gesamtnote",
      "label": "Gesamtnote",
      "type": "formula",
      "source": "Gesamtnote"
    },
    "z8r0": {
      "key": "z8r0",
      "name": "11x10m Sprinttest Zeit in s",
      "label": "11x10m Sprinttest Zeit in s",
      "type": "number",
      "source": "Sprinttest"
    },
    "h80D": {
      "key": "h80D",
      "name": "Sprinttest Punkte",
      "label": "Sprinttest Punkte",
      "type": "formula",
      "source": "Sprinttest Punkte"
    },
    "Mr1r": {
      "key": "Mr1r",
      "name": "Sprinttest Note",
      "label": "Sprinttest Note",
      "type": "formula",
      "source": "Sprinttest Note"
    },
    "F4CL": {
      "key": "F4CL",
      "name": "Klimmhang Zeit in s",
      "label": "Klimmhang Zeit in s",
      "type": "number",
      "source": "Klimmhang"
    },
    "EIl5": {
      "key": "EIl5",
      "name": "Klimmhang Punkte",
      "label": "Klimmhang Punkte",
      "type": "formula",
      "source": "Klimmhang Punkte"
    },
    "CDNf": {
      "key": "CDNf",
      "name": "Klimmhang Note",
      "label": "Klimmhang Note",
      "type": "formula",
      "source": "Klimmhang Note"
    },
    "YGNN": {
      "key": "YGNN",
      "name": "1000m Lauf Zeit in s",
      "label": "1000m Lauf Zeit in s",
      "type": "number",
      "source": "1000m Lauf"
    },
    "4tEP": {
      "key": "4tEP",
      "name": "1000m Lauf Punkte",
      "label": "1000m Lauf Punkte",
      "type": "formula",
      "source": "1000m Lauf Punkte"
    },
    "6g2n": {
      "key": "6g2n",
      "name": "1000m Lauf Note",
      "label": "1000m Lauf Note",
      "type": "formula",
      "source": "1000m Lauf Note"
    },
    "7KB0": {
      "key": "7KB0",
      "name": "Geprüft ABC",
      "label": "Geprüft ABC",
      "type": "single-select",
      "options": {
        "406423": "✅ Abgelegt",
        "206565": "☑️ Befreit",
        "729200": "❌ Nicht abgelegt"
      },
      "source": "Geprüft ABC"
    },
    "K4sE": {
      "key": "K4sE",
      "name": "Datum Ausbildung BAS 0-4",
      "label": "Datum Ausbildung BAS 0-4",
      "type": "date",
      "source": "Datum Ausbildung BAS 0-4"
    },
    "i30R": {
      "key": "i30R",
      "name": "Datum Aufsetzen Schutzmaske",
      "label": "Datum Aufsetzen Schutzmaske",
      "type": "date",
      "source": "Datum Aufsetzen Schutzmaske"
    },
    "51ii": {
      "key": "51ii",
      "name": "Geprüft Marsch",
      "label": "Geprüft Marsch",
      "type": "single-select",
      "options": {
        "248851": "✅ Abgelegt",
        "773847": "☑️ Befreit",
        "755476": "❌ Nicht abgelegt"
      },
      "source": "Geprüft Marsch"
    },
    "45cN": {
      "key": "45cN",
      "name": "Letzter Marsch",
      "label": "Letzter Marsch",
      "type": "formula",
      "source": "Letzter Marsch"
    },
    "Iyo3": {
      "key": "Iyo3",
      "name": "Datum Marsch",
      "label": "Datum Marsch",
      "type": "date",
      "source": "Datum Marsch"
    },
    "Ds1H": {
      "key": "Ds1H",
      "name": "Kilometer",
      "label": "Kilometer",
      "type": "single-select",
      "options": {
        "540323": "6",
        "961351": "12"
      },
      "source": "Kilometer"
    },
    "kOm5": {
      "key": "kOm5",
      "name": "Zeit (Minuten)",
      "label": "Marschzeit (Minuten)",
      "type": "number",
      "source": "Zeit (in Min)"
    },
    "hs0O": {
      "key": "hs0O",
      "name": "Geprüft Schwimmen",
      "label": "Geprüft Schwimmen",
      "type": "single-select",
      "options": {
        "724534": "✅ Abgelegt",
        "366172": "☑️ Befreit",
        "197934": "❌ Nicht abgelegt"
      },
      "source": "Geprüft Schwimmen"
    },
    "QWNk": {
      "key": "QWNk",
      "name": "100m Kleiderschwimmen",
      "label": "Datum 100m Kleiderschwimmen",
      "type": "date",
      "source": "Datum 100m"
    },
    "6B39": {
      "key": "6B39",
      "name": "Zeit in s",
      "label": "Zeit 100 m (s)",
      "type": "number",
      "source": "Zeit 100m"
    },
    "6EDQ": {
      "key": "6EDQ",
      "name": "200m Schwimmen",
      "label": "Datum 200m Schwimmen",
      "type": "date",
      "source": "Datum 200m"
    },
    "qw6i": {
      "key": "qw6i",
      "name": "Zeit in s 200m",
      "label": "Zeit 200 m (s)",
      "type": "number",
      "source": "Zeit 200m"
    },
    "hDWc": {
      "key": "hDWc",
      "name": "Geprüft EEH-A",
      "label": "Geprüft EEH-A",
      "type": "single-select",
      "options": {
        "134169": "✅ Abgelegt",
        "336005": "☑️ Befreit",
        "376024": "❌ Nicht abgelegt"
      },
      "source": "Geprüft EEH-A"
    },
    "uBGi": {
      "key": "uBGi",
      "name": "EEH-A Online-Modul Zertifikat (PDF)",
      "source": "EEH-A Zertifikat (PDF)",
      "label": "EEH-A Online-Modul Zertifikat (PDF)",
      "type": "file"
    },
    "FCbE": {
      "key": "FCbE",
      "name": "Online-Modul EEH-A",
      "label": "Online-Modul EEH-A",
      "type": "single-select",
      "options": {
        "336004": "A",
        "685080": "B",
        "402704": "C",
        "936307": "D"
      }
    },
    "Gz2s": {
      "key": "Gz2s",
      "name": "EEH-A gültig bis",
      "label": "EEH-A gültig bis",
      "type": "date",
      "source": "EEH-A gültig bis"
    },
    "7i39": {
      "key": "7i39",
      "name": "EEH-A Datum Praktische Ausbildung",
      "label": "EEH-A Datum Praktische Ausbildung",
      "type": "text"
    },
    "4g6o": {
      "key": "4g6o",
      "name": "Geprüft gesamt IGF",
      "label": "Geprüft gesamt IGF",
      "type": "formula",
      "source": "Geprüft gesamt IGF"
    },
    "9u57": {
      "key": "9u57",
      "name": "Zuletzt bearbeitet",
      "label": "Zuletzt bearbeitet",
      "type": "date",
      "source": "Zuletzt bearbeitet"
    },
    "DSFS": {
      "key": "DSFS",
      "name": "Größe Gefechtshelm",
      "label": "Größe Gefechtshelm",
      "type": "single-select",
      "options": {
        "431225": "XL (Gefechshelm SK)",
        "210495": "55-57 (Gefechtshelm alt)",
        "578163": "L (Gefechshelm SK)",
        "76364": "M (Gefechtshelm SK)"
      },
      "source": "Größe Gefechtshelm"
    },
    "2r8o": {
      "key": "2r8o",
      "name": "IHF Gefechtshelm",
      "label": "IHF Gefechtshelm",
      "type": "date",
      "source": "IHF Gefechtshelm"
    },
    "DBq9": {
      "key": "DBq9",
      "name": "SN (nur letzte 8 Zahlen)",
      "label": "SN (nur letzte 8 Zahlen)",
      "type": "text",
      "source": "SN (nur letzte 8 Ziffern)"
    },
    "bGQh": {
      "key": "bGQh",
      "name": "Größe ABC-Maske",
      "label": "Größe ABC-Maske",
      "type": "single-select",
      "options": {
        "806273": "M",
        "837350": "L",
        "205245": "S"
      },
      "source": "Größe ABC-Maske"
    },
    "Vw3d": {
      "key": "Vw3d",
      "name": "IHF ABC-Maske",
      "label": "IHF ABC-Maske",
      "type": "date",
      "source": "IHF ABC-Maske"
    },
    "C3Nb": {
      "key": "C3Nb",
      "name": "Maskenbrille",
      "label": "Maskenbrille",
      "type": "single-select",
      "options": {
        "12355": "ja",
        "378810": "nein"
      },
      "source": "Maskenbrille"
    },
    "mHxM": {
      "key": "mHxM",
      "name": "Dichtigkeitsprüfung Stufe 2",
      "label": "Dichtigkeitsprüfung Stufe 2",
      "type": "date",
      "source": "Dichtigkeitsprüfung Stufe 2"
    },
    "x4Ka": {
      "key": "x4Ka",
      "name": "Schutzfaktor (Partikel/cm³)",
      "label": "Schutzfaktor (Partikel/cm³)",
      "type": "number",
      "source": "Schutzfaktor (Partikel/cm³)"
    },
    "uiCI": {
      "key": "uiCI",
      "name": "Größe Gläser",
      "label": "Größe Gläser",
      "type": "single-select",
      "options": {
        "102254": "M",
        "460106": "L",
        "525549": "S"
      },
      "source": "Größe Gläser"
    },
    "L7q3": {
      "key": "L7q3",
      "name": "Herstellungsdatum Gläser",
      "label": "Herstellungsdatum Gläser",
      "type": "date",
      "source": "Herstellungsdatum Gläser"
    },
    "Wc68": {
      "key": "Wc68",
      "name": "IHF Gläser",
      "label": "IHF Gläser",
      "type": "formula",
      "source": "IHF Gläser"
    },
    "wgDB": {
      "key": "wgDB",
      "name": "EEH-B (gültig bis)",
      "label": "EEH-B (gültig bis)",
      "type": "date",
      "source": "EEH-B (gültig bis)"
    },
    "fqKy": {
      "key": "fqKy",
      "name": "DFE Klasse",
      "label": "DFE Klasse",
      "type": "multiple-select",
      "options": {
        "392653": "B",
        "262167": "CE",
        "89893": "D"
      },
      "source": "DFE Klasse"
    },
    "0op2": {
      "key": "0op2",
      "name": "Klasse C1E (bis)",
      "label": "Klasse C1E (bis)",
      "type": "date",
      "source": "Klasse C1E (bis)"
    },
    "Hc94": {
      "key": "Hc94",
      "name": "Klasse CE (bis)",
      "label": "Klasse CE (bis)",
      "type": "date",
      "source": "Klasse CE (bis)"
    },
    "8rb0": {
      "key": "8rb0",
      "name": "Letzte WB für Ladungssicherung PKW",
      "label": "Letzte WB für Ladungssicherung PKW",
      "type": "date",
      "source": "Letzte WB für Ladungssicherung PKW"
    },
    "Fx6l": {
      "key": "Fx6l",
      "name": "Letzte WB für Ladungssicherung Transporter (3J/4h)",
      "label": "Letzte WB für Ladungssicherung Transporter (3J/4h)",
      "type": "date",
      "source": "Letzte WB für Ladungssicherung Transporter (3J/4h)"
    },
    "bpvW": {
      "key": "bpvW",
      "name": "Letzte WB für Ladungssicherung LKW (3J/16h)",
      "label": "Letzte WB für Ladungssicherung LKW (3J/16h)",
      "type": "date",
      "source": "Letzte WB für Ladungssicherung LKW (3J/16h)"
    },
    "tCxs": {
      "key": "tCxs",
      "name": "PK (vom Nutzer Selbst einzutragen)",
      "label": "Personenkennziffer (PK)",
      "type": "text",
      "source": "PK"
    },
    "PW9d": {
      "key": "PW9d",
      "name": "A3 1 3 (G20) gültig bis:",
      "label": "A3 1 3 (G20) gültig bis:",
      "type": "text"
    },
    "FkuZ": {
      "key": "FkuZ",
      "name": "E-Mail",
      "label": "E-Mail",
      "type": "email",
      "source": "E-Mail"
    },
    "CKTk": {
      "key": "CKTk",
      "name": "FB",
      "label": "FB",
      "type": "link-formula",
      "source": "Fachbereich"
    },
    "72Ov": {
      "key": "72Ov",
      "name": "Bemerkungen",
      "label": "Bemerkungen",
      "type": "text"
    },
    "p7Te": {
      "key": "p7Te",
      "name": "SSichA",
      "label": "Schiffssicherungsausbildung (SSichA)",
      "type": "multiple-select",
      "options": {
        "56963": "ASG, TrpFhr, LAE",
        "849990": "ASG, LAE",
        "849216": "ASG, TrpFhr",
        "844048": "TrpFhr",
        "941547": "ASG",
        "247192": "SAO",
        "988977": "LAE"
      },
      "source": "SSichA"
    },
    "1yEN": {
      "key": "1yEN",
      "name": "BDV",
      "label": "BDV",
      "type": "single-select",
      "options": {
        "222045": "Nein",
        "650844": "Ja",
        "264794": "Mit ASG",
        "291128": "in Bearbeitung"
      },
      "source": "BDV"
    },
    "jXlA": {
      "key": "jXlA",
      "name": "Gültigkeit BDV",
      "label": "Gültigkeit BDV",
      "type": "date",
      "source": "Gültigkeit BDV"
    },
    "7emd": {
      "key": "7emd",
      "name": "Auszeichnung Seefahrt",
      "label": "Auszeichnung Seefahrt",
      "type": "single-select",
      "options": {
        "617861": "10",
        "391028": "15",
        "739778": "20"
      },
      "source": "Auszeichnung Seefahrt"
    },
    "2Yse": {
      "key": "2Yse",
      "name": "Erste Seefahrt",
      "label": "Erste Seefahrt",
      "type": "date",
      "source": "Erste Seefahrt"
    },
    "6euL": {
      "key": "6euL",
      "name": "Jahre seit erster Seefahrt",
      "label": "Jahre seit erster Seefahrt",
      "type": "formula",
      "source": "Jahre seit erster Seefahrt"
    },
    "xSxL": {
      "key": "xSxL",
      "name": "Auf DP seegehend",
      "label": "Auf DP seegehend",
      "type": "date",
      "source": "Auf DP seegehend"
    },
    "4TiF": {
      "key": "4TiF",
      "name": "Zeit auf DP seegehend",
      "label": "Zeit auf DP seegehend",
      "type": "formula",
      "source": "Zeit auf DP seegehend"
    },
    "WG01": {
      "key": "WG01",
      "name": "Unterbrechung auf DP",
      "label": "Unterbrechung auf DP",
      "type": "text",
      "source": "Unterbrechung auf DP"
    },
    "9VSj": {
      "key": "9VSj",
      "name": "Seefahrtsabzeichen",
      "label": "Seefahrtsabzeichen",
      "type": "multiple-select",
      "options": {
        "115983": "Gold",
        "843991": "Silber",
        "22458": "Bronze"
      },
      "source": "Seefahrtsabzeichen"
    },
    "h709": {
      "key": "h709",
      "name": "Auf DP Führungsdienst",
      "label": "Auf DP Führungsdienst",
      "type": "date",
      "source": "Auf DP Führungsdienst"
    },
    "zE2Y": {
      "key": "zE2Y",
      "name": "Jahre auf DP im Führungsdienst",
      "label": "Jahre auf DP im Führungsdienst",
      "type": "formula",
      "source": "Jahre auf DP im Führungsdienst"
    },
    "e5NE": {
      "key": "e5NE",
      "name": "Führungsdienst",
      "label": "Führungsdienst",
      "type": "single-select",
      "options": {
        "189121": "Gold",
        "160206": "Silber",
        "307377": "Bronze"
      },
      "source": "Führungsdienst"
    },
    "A3nI": {
      "key": "A3nI",
      "name": "Nassausbildung_MRS",
      "label": "Nassausbildung_MRS",
      "type": "date",
      "source": "Nassausbildung MRS"
    },
    "7XOy": {
      "key": "7XOy",
      "name": "ÜBLtr",
      "label": "ÜBLtr",
      "type": "date",
      "source": "ÜBLtr"
    },
    "GO9O": {
      "key": "GO9O",
      "name": "Rettungsschwimmer",
      "label": "Rettungsschwimmer",
      "type": "date",
      "source": "Rettungsschwimmer"
    },
    "X4Km": {
      "key": "X4Km",
      "name": "Wachausb Theorie",
      "label": "Wachausb Theorie",
      "type": "date",
      "source": "Wachausb Theorie"
    },
    "XBqf": {
      "key": "XBqf",
      "name": "Wachausb AGSHP",
      "label": "Wachausb AGSHP",
      "type": "date"
    },
    "hssF": {
      "key": "hssF",
      "name": "nSAK ATN",
      "label": "nSAK ATN",
      "type": "multiple-select",
      "options": {
        "639914": "SchLehr",
        "189393": "SchAusb"
      }
    },
    "1u3i": {
      "key": "1u3i",
      "name": "AGSHP Bediener",
      "label": "AGSHP Bediener",
      "type": "checkbox"
    },
    "0z7u": {
      "key": "0z7u",
      "name": "Kommentar",
      "label": "Kommentar",
      "type": "text"
    },
    "vt8X": {
      "key": "vt8X",
      "name": "Muttersprachen",
      "label": "Muttersprachen",
      "type": "multiple-select",
      "options": {
        "565886": "deutsch",
        "395003": "Russisch, deutsch",
        "691718": "Italienisch, deutsch",
        "458381": "Russisch",
        "323242": "deutsch, Englisch",
        "260675": "Italienisch",
        "12732": "Englisch"
      },
      "source": "Muttersprachen"
    },
    "Y5VS": {
      "key": "Y5VS",
      "name": "Sprachschulausbildung",
      "label": "Sprachschulausbildung",
      "type": "multiple-select",
      "options": {
        "307868": "Französisch, Englisch",
        "263639": "Russisch, Englisch",
        "433297": "Englisch",
        "381239": "Russisch, Französisch, Englisch",
        "842056": "Italienisch",
        "744077": "Spanisch, Russisch, Englisch",
        "489330": "Spanisch",
        "284349": "Serbisch, Russisch, Englisch",
        "721550": "Französisch",
        "9169": "Russisch",
        "21738": "Serbisch"
      },
      "source": "Sprachschulausbildung"
    },
    "294n": {
      "key": "294n",
      "name": "Übersicht",
      "label": "Übersicht",
      "type": "text"
    },
    "_last_modifier": {
      "key": "_last_modifier",
      "name": "Geändert",
      "label": "Geändert",
      "type": "last-modifier"
    },
    "n036": {
      "key": "n036",
      "name": "Zgfhr",
      "label": "Zgfhr",
      "type": "link-formula"
    },
    "v41d": {
      "key": "v41d",
      "name": "mail_ZgFhr",
      "label": "mail_ZgFhr",
      "type": "link-formula"
    }
  }
};
