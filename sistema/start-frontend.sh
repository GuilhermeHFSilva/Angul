#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="$SCRIPT_DIR/tabela-de-vida"

cd "$FRONTEND_DIR"

if [ ! -d "node_modules" ]; then
  echo "[start-frontend] Instalando dependências do frontend Angular..."
  npm install
fi

echo "[start-frontend] Iniciando Angular dev server na porta 4200..."
exec npx ng serve --port 4200
