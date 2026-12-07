#!/bin/bash
# ================================================================
# update.sh — Script Cepat Update & Deploy Affiliate Gadget di VPS Hostinger
# Cara pakai: cd /opt/affiliate-gadget && bash update.sh
# ================================================================

set -e

APP_DIR="/opt/affiliate-gadget"
COMPOSE_FILE="docker-compose.yml"

echo "=========================================="
echo "🚀 Memulai Update Deploy di VPS Hostinger..."
echo "=========================================="

cd "$APP_DIR"

# 1. Tarik kode terbaru dari GitHub
echo ""
echo "[1/4] Mengambil kode terbaru dari Git (main)..."
git fetch origin
git checkout main
git pull origin main

# 2. Sinkronisasi Skema Database Prisma (jika ada perubahan skema)
echo ""
echo "[2/4] Sinkronisasi skema database (Prisma db push)..."
DOCKER_NETWORK=$(docker network ls --filter name=affiliate --format '{{.Name}}' | head -1)
if [ -z "$DOCKER_NETWORK" ]; then
    DOCKER_NETWORK="affiliate_gadget_network"
fi

if [ ! -f "$APP_DIR/.env" ]; then
    echo "❌ ERROR: $APP_DIR/.env tidak ditemukan. Batal menjalankan migrasi DB."
    exit 1
fi

docker run --rm \
    --network "$DOCKER_NETWORK" \
    -v "$APP_DIR":/app \
    -w /app \
    --env-file "$APP_DIR/.env" \
    node:22-alpine \
    sh -c "apk add --no-cache openssl && npx prisma@6.19.1 db push --schema=./prisma/schema.prisma --skip-generate" 2>&1 || true

# 3. Rebuild container Next.js app & ws-server dengan kode baru
echo ""
echo "[3/4] Melakukan build container Next.js (app) & WebSocket Server (ws-server)..."
docker compose -f "$COMPOSE_FILE" build app ws-server

# 4. Restart container app, ws-server & reload Nginx
echo ""
echo "[4/4] Memperbarui dan menjalankan container..."
docker compose -f "$COMPOSE_FILE" up -d app ws-server

# Restart Nginx jika container nginx berjalan (untuk mengaktifkan pembaruan konfigurasi bind-mount)
if docker compose -f "$COMPOSE_FILE" ps --services --filter "status=running" | grep -q nginx; then
    echo "  → Restarting Nginx container..."
    docker compose -f "$COMPOSE_FILE" restart nginx
fi

echo ""
echo "=========================================="
echo "✅ UPDATE DEPLOY BERHASIL!"
echo "=========================================="
docker compose -f "$COMPOSE_FILE" ps
echo ""
echo "📋 Log Next.js (app):"
docker compose -f "$COMPOSE_FILE" logs --tail=10 app
echo ""
echo "📋 Log WebSocket Server (ws-server):"
docker compose -f "$COMPOSE_FILE" logs --tail=10 ws-server
