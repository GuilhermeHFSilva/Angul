#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/backend"

cd "$BACKEND_DIR"

if [ ! -d "node_modules" ]; then
  echo "[start-backend] Instalando dependências do backend NestJS..."
  npm install
fi

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  cp .env.example .env
fi

echo "[start-backend] Compilando TypeScript (strict: true)..."
npm run build

echo "[start-backend] Iniciando servidor NestJS na porta 3000..."
exec npm run start
