#!/usr/bin/env bash
# Prüft alle Seitenpakete in seiten/ vor dem Packen (siehe AGENTS.md):
#   1. index.html vorhanden
#   2. lokal referenzierte Assets aus index.html vorhanden
#   3. dynamisch geladene Skripte aus "scripts": [...] in den JS-Dateien vorhanden
#   4. ZIP-Rundtrip: gepacktes Paket enthält genau die Dateien des Ordners
#
# Aufruf: tools/check.sh            (alle Seiten)
#         tools/check.sh zugang     (nur eine Seite)
set -uo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

seiten=("$@")
if [ ${#seiten[@]} -eq 0 ]; then
  seiten=($(cd seiten && ls -d */ | sed 's|/$||' | sort))
fi

fehler=0
for seite in "${seiten[@]}"; do
  ordner="seiten/$seite"
  melde() { printf 'FEHLER %s: %s\n' "$seite" "$*"; fehler=1; }

  if [ ! -f "$ordner/index.html" ]; then
    melde "index.html fehlt."
    continue
  fi

  while IFS= read -r referenz; do
    case "$referenz" in
      ""|http:*|https:*|data:*|mailto:*|javascript:*|\#*) continue ;;
    esac
    [ -f "$ordner/${referenz#./}" ] || melde "Referenz fehlt: $referenz"
  done < <(grep -ohE '(src|href)="[^"]+"' "$ordner/index.html" 2>/dev/null \
    | sed -E 's/^[^=]*="//; s/"$//; s/[?#].*$//' | sort -u)

  while IFS= read -r datei; do
    while IFS= read -r skript; do
      [ -f "$ordner/$skript" ] || melde "Dynamisches Skript fehlt: $skript (in ${datei#"$ordner/"})"
    done < <(grep -oh '"scripts"[[:space:]]*:[[:space:]]*\[[^]]*\]' "$datei" 2>/dev/null \
      | grep -oE '"[^"]+\.(js|css)"' | tr -d '"' | sort -u)
  done < <(find "$ordner" -name '*.js' -not -path '*/vendor/*')

  if ausgabe=$(tools/pack.sh "$seite" 2>&1); then
    archiv=${ausgabe##*$'\n'}
    archiv=${archiv%% *}
    differenz=$(comm -3 \
      <(unzip -Z1 "$archiv" 2>/dev/null | grep -v '/$' | sort) \
      <(cd "$ordner" && find . -type f | sed 's|^\./||' | sort))
    [ -z "$differenz" ] || melde "ZIP-Inhalt weicht vom Ordner ab: $(echo "$differenz" | head -5 | tr '\n' ' ')"
    rm -f "$archiv"
  else
    melde "Paketieren fehlgeschlagen: $ausgabe"
  fi
done

if [ $fehler -eq 0 ]; then
  echo "OK: ${#seiten[@]} Seite(n) geprüft, alle Referenzen aufgelöst, ZIP-Rundtrip vollständig."
else
  echo "Prüfung mit Fehlern abgebrochen." >&2
  exit 1
fi
