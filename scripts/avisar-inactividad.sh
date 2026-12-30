#!/usr/bin/env bash
# GitHub apaga los horarios automáticos de un repositorio público tras 60 días sin actividad.
# Este script abre un issue (que llega por correo al dueño) cuando se acerca esa fecha.
set -euo pipefail

readonly LIMITE_DIAS=60
readonly AVISO_DIAS=45
readonly TITULO='El sync diario de precios está por apagarse'

ultimo_commit=$(git log -1 --format=%ct)
dias=$((($(date +%s) - ultimo_commit) / 86400))
echo "Días desde el último cambio en el repositorio: ${dias}"

if ((dias < AVISO_DIAS)); then
  exit 0
fi

abiertos=$(gh issue list --state open --limit 200 --json title --jq '.[].title')
if grep -Fxq "$TITULO" <<<"$abiertos"; then
  echo 'El aviso ya está abierto.'
  exit 0
fi

gh issue create --title "$TITULO" --body "Este repositorio lleva ${dias} días sin cambios. GitHub apaga los horarios automáticos a los ${LIMITE_DIAS} días y los precios de la web dejarían de actualizarse.

**Para evitarlo:** sube cualquier cambio a \`main\`.

**Si ya se apagó:** abre Actions > «Sincronizar Precios Xbox MX» y pulsa **Enable workflow**.

Después cierra este issue para recibir el siguiente aviso."
