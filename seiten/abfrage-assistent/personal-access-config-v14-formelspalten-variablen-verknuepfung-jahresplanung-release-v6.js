window.bwAccessConfig = {
  "page": "Abfrage-Assistent",
  "pageAliases": ["Personal"],
  "rowLinks": {},
  "querySources": {
  "2Kp Personal": {
    "grant": "personal-quelle-2kp-personal",
    "columns": [
      "Name",
      "Vorname",
      "DGrad",
      "Fachbereich"
    ],
    "editable": true
  },
  "SU_Buchung": {
    "grant": "personal-quelle-su-buchung",
    "columns": [],
    "editable": true
  },
  "IT-Ausstattung": {
    "grant": "personal-quelle-it-ausstattung",
    "columns": [],
    "editable": true
  },
  "Rollen": {
    "grant": "personal-quelle-rollen",
    "columns": [],
    "editable": true
  },
  "SLP": {
    "grant": "personal-quelle-slp",
    "columns": [],
    "editable": true
  },
  "Begründende Unterlage": {
    "grant": "personal-quelle-begruendende-unterlage",
    "columns": [],
    "editable": true
  },
  "Dienstposten": {
    "grant": "personal-quelle-dienstposten",
    "columns": [],
    "editable": true
  },
  "Laufbahnausbildung": {
    "grant": "personal-quelle-laufbahnausbildung",
    "columns": [],
    "editable": true
  },
  "Vorhaben": {
    "grant": "personal-quelle-jahresplanung-vorhaben",
    "label": "Jahresplanung · Vorhaben",
    "columns": [
      "Bezeichnung",
      "Einheit",
      "Beginn",
      "Ende",
      "Kategorie"
    ],
    "editable": false,
    "linkedEditable": true
  },
  "Einschiffungslisten": {
    "grant": "personal-quelle-einschiffungslisten",
    "label": "Einschiffungsliste",
    "columns": [
      "Bereich",
      "Name",
      "Vorname",
      "DGrad",
      "Art",
      "Besetzung von",
      "Besetzung bis"
    ],
    "editable": false,
    "linkedEditable": true
  },
  "Hafenplanung": {
    "grant": "personal-quelle-hafenplanung",
    "columns": [
      "Name",
      "Hafen beginn",
      "Hafen ende",
      "Vorhaben"
    ],
    "editable": true
  }
},
  "templateGroups": {
    "Allgemein": "personal-vorlagengruppe-allgemein",
    "Personal": "personal-vorlagengruppe-personal",
    "Ausbildung": "personal-vorlagengruppe-ausbildung",
    "KTF": "personal-vorlagengruppe-ktf",
    "Material": "personal-vorlagengruppe-material"
  },
  "features": {
    "seite": {
      "selectors": []
    },
    "abfragen": {"selectors": []},
    "personal-export": {"selectors": []},
    "personal-bearbeiten": {"selectors": []},
    "personal-vorlagen-laden": {"selectors": []},
    "personal-vorlagen-speichern": {"selectors": []},
    "personal-vorlagen-aktualisieren": {"selectors": []},
    "feedback-senden": {"selectors": []}
  },
  "defaults": {},
  "link": "Nutzer",
  "schema": {
    "2Kp Personal": {
      "Benutzername": [
        "681e",
        {}
      ],
      "ZgFhr": [
        "sexJ",
        {}
      ],
      "Name": [
        "0000",
        {}
      ],
      "Vorname": [
        "j3t1",
        {}
      ]
    },
    "Zugriffsmatrix": {
      "Seite": [
        "6A9Q",
        {
          "808059": "Anwesenheitsübersicht",
          "459484": "Ausbildungsübersicht",
          "985451": "Raummanagement",
          "872061": "IT - Ausstattung",
          "662548": "Dashboard",
          "421575": "Schwarzes Brett",
          "741223": "Meine Aufgaben",
          "510145": "KTF",
          "738476": "Personal",
          "375319": "GeZi"
        }
      ],
      "Nutzer": [
        "VY71",
        {}
      ],
      "Rollen": [
        "0CeQ",
        {}
      ],
      "Rechte": [
        "hy4N",
        {}
      ],
      "Name": [
        "0000",
        {}
      ]
    },
    "Rechte_Rollen": {
      "Bezeichung": [
        "0000",
        {}
      ],
      "Art": [
        "WLpb",
        {
          "250632": "Recht",
          "994578": "Rolle"
        }
      ],
      "Seite": [
        "6y47",
        {
          "1252": "Anwesenheitsübersicht",
          "640194": "Ausbildungsübersicht",
          "763747": "IT - Ausstattung",
          "48091": "Raummanagement",
          "953257": "Zugriffe",
          "437317": "Dashboard",
          "7033": "Schwarzes Brett",
          "52709": "Meine Aufgaben",
          "742652": "KTF",
          "767068": "Personal",
          "91119": "GeZi"
        }
      ],
      "Funktionen": [
        "02dX",
        {}
      ]
    }
  },
  "scripts": [
    "bw-roster-xlsx-v1.js",
    "personal-schema-v7-jahresplanung-release-v5.js", "personal-query-v5-variablen-verknuepfung-release-v5.js",
    "query-template-access-rollenauswahl-arbeitsrechte.js", "personal-v12-formelspalten-variablen-verknuepfung-jahresplanung-release-v6.js"
  ],
  "aliases": {},
  "gate": {}
};

Object.assign(window.bwAccessConfig.features,{"statistik-ansehen": {"selectors": []}, "statistik-diagramme": {"selectors": []}, "statistik-layout": {"selectors": []}, "statistik-freigeben": {"selectors": []}, "statistik-loeschen": {"selectors": []}});
