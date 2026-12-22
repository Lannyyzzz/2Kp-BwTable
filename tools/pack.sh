#!/usr/bin/env bash
# Packt eine oder alle Seiten aus seiten/<name>/ in ein Einzel-ZIP für den
# BwTable-Seiteneditor. Ausgabe in dist/.
#
# Aufruf:
#   tools/pack.sh                 packt alle Seiten nach dist/
#   tools/pack.sh zugang          packt nur seiten/zugang
#
# Die ZIP-Namen entsprechen den bisherigen Paketnamen. Der Dateiname ist für
# BwTable beliebig; maßgeblich sind die Version im Kopfzeilen-Skript und die
# interne Paketkennung der Seite.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
declare -A paketnamen=(
  [abfrage-assistent]="Abfrage-und-Statistik-Assistent-V13-BASIS"
  [anwesenheitsuebersicht]="Anwesenheitsuebersicht-V20-BASIS"
  [anwesenheitsuebersicht-extra]="Anwesenheitsuebersicht-V7-Extra-SDK-1.0.2-BASIS"
  [ausbildungsuebersicht]="Ausbildungsuebersicht-V20-SDK-1.0.2-BASIS"
  [datenschutz]="Datenschutz-V4-BASIS"
  [formularverwaltung]="Formularverwaltung-V18-BASIS"
  [it-ausstattung]="IT-Ausstattung-V4-SDK-1.0.2-BASIS"
  [jahresvorhaben]="Jahresvorhaben-V35-BwTable"
  [kalenderuebersicht]="Kalenderuebersicht-V4-SDK-1.0.2-Ladekarte-BASIS"
  [ktf]="KTF-V5-SDK-1.0.2-BASIS"
  [meine-aufgaben]="Meine-Aufgaben-V4-SDK-1.0.2-BASIS"
  [persoenliches-dashboard]="Persoenliches-Dashboard-V25-BASIS"
  [raumbuchungen]="Raumbuchungen-V4-SDK-1.0.2-Ladekarte-BASIS"
  [schwarzes-brett]="Schwarzes-Brett-V5-SDK-1.0.2-BASIS"
  [verwaltung]="Verwaltung-V21-BASIS"
  [wachplan]="Wachplan-V5-SDK-1.0.2-BASIS"
  [zugang]="Zugang-V5-SDK-1.0.2-BASIS"
)

ziele=("$@")
if [ ${#ziele[@]} -eq 0 ]; then
  ziele=($(printf '%s\n' "${!paketnamen[@]}" | sort))
fi

mkdir -p "$root/dist"

status=0
for ziel in "${ziele[@]}"; do
  ordner="$root/seiten/$ziel"
  if [ ! -d "$ordner" ]; then
    echo "Fehler: seiten/$ziel existiert nicht." >&2
    status=1
    continue
  fi
  if [ ! -f "$ordner/index.html" ]; then
    echo "Fehler: seiten/$ziel/index.html fehlt." >&2
    status=1
    continue
  fi
  name="${paketnamen[$ziel]:-$ziel}"
  ausgabe="$root/dist/$name.zip"
  rm -f "$ausgabe"
  (cd "$ordner" && zip -q -r -X "$ausgabe" .)
  echo "$ausgabe ($(find "$ordner" -type f | wc -l) Dateien)"
done
exit $status
