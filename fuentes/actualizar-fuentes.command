#!/bin/bash
# Prepara las fuentes de esta carpeta para el editor de carteles (Mac / Linux).
cd "$(dirname "$0")" || exit 1
n=0
{
  echo "// Archivo generado por actualizar-fuentes. No lo edites a mano."
  echo "window.AVALON_FUENTES = {"
  for f in *; do
    [ -f "$f" ] || continue
    ext=$(echo "${f##*.}" | tr 'A-Z' 'a-z')
    case "$ext" in ttf|otf|woff|woff2) ;; *) continue ;; esac
    name=$(echo "${f%.*}" | sed -E 's/[-_]+/ /g' | tr -d "\"'\\\\" | sed -E 's/^ +| +$//g')
    printf '  "%s": "data:font/%s;base64,%s",\n' "$name" "$ext" "$(base64 < "$f" | tr -d '\n')"
    echo "  + $name" >&2
    n=$((n+1))
  done
  echo "};"
} > fuentes.js
echo "" >&2
echo "Listo: fuentes preparadas. Vuelve al editor y recarga la pagina." >&2
