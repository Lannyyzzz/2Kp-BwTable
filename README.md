# 2Kp-BwTable

BASIS – Buchungs-, Ausbildungs-, Stammdaten- und Informationssystem der 2. Kompanie.
Eine Suite eigenständiger HTML-Einzelseiten für BwTable (SDK 1.0.2), siehe `AGENTS.md` und `START-HIER.md`.

## Struktur

Jede Seite liegt als entpacktes Paket in einem eigenen Ordner unter `seiten/`:

```
seiten/zugang/index.html, zugang.js, …
seiten/verwaltung/…
…
tools/pack.sh
```

Änderungen direkt in den Ordnerdateien vornehmen – nicht in ZIPs.

## Paketieren

`tools/pack.sh` baut aus jedem Seitenordner das Einzel-ZIP für den
BwTable-Seiteneditor (Ausgabe in `dist/`, Namen wie bisher):

```bash
tools/pack.sh            # alle Seiten
tools/pack.sh zugang     # nur eine Seite
```

Hochgeladen wird weiterhin nur die fertige ZIP; der Dateiname ist beliebig,
maßgeblich sind die Version im Kopfzeilen-Skript und die interne Paketkennung.
`dist/` ist nicht Teil des Repositories.

Vor dem Packen Syntax, Auflösung lokaler Dateien und ZIP-Integrität prüfen (siehe `AGENTS.md`).
