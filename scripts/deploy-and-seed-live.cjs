const { Client } = require('ssh2')

const conn = new Client()
const config = {
  host: process.env.VPS_HOST || '187.77.112.3',
  port: 22,
  username: 'root',
  password: process.env.VPS_PASSWORD,
  keepaliveInterval: 10000,
  keepaliveCountMax: 60,
  readyTimeout: 300000,
}

if (!config.password) {
  console.error('ERROR: VPS_PASSWORD env variable belum diset.')
  process.exit(1)
}

function runRemoteCommand(command) {
  return new Promise((resolve, reject) => {
    console.log(`\n>>> VPS: ${command}\n`)
    conn.exec(command, (err, stream) => {
      if (err) return reject(err)
      let output = ''
      stream
        .on('close', (code) => {
          if (code !== 0) return reject(new Error(`Exit code ${code}`))
          resolve(output)
        })
        .on('data', (data) => {
          process.stdout.write(data)
          output += data.toString()
        })
        .stderr.on('data', (data) => {
          process.stderr.write(data)
        })
    })
  })
}

async function main() {
  conn.on('ready', async () => {
    console.log('Connected to Hostinger VPS:', config.host)
    try {
      // 1. Pull latest code
      await runRemoteCommand('cd /opt/affiliate-gadget && git fetch origin main && git reset --hard origin/main')

      // 2. Sync Prisma schema
      await runRemoteCommand(`docker run --rm \\
        --network affiliate_gadget_network \\
        -v /opt/affiliate-gadget:/app \\
        -w /app \\
        -e DATABASE_URL="postgresql://agadget:AgProd2026Secure@postgres:5432/affiliate_gadget?schema=public" \\
        node:22-alpine \\
        sh -c "apk add --no-cache openssl && npx prisma@6.19.1 db push --schema=./prisma/schema.prisma --accept-data-loss"`)

      // 3. Build & recreate app + ws-server
      await runRemoteCommand('cd /opt/affiliate-gadget && docker compose build app ws-server')
      await runRemoteCommand('cd /opt/affiliate-gadget && docker compose up -d --force-recreate app ws-server')

      // 4. Restart nginx
      await runRemoteCommand('cd /opt/affiliate-gadget && docker compose restart nginx')

      // 5. Run massive realistic seed inside app container (uses bundled @prisma/client & bcryptjs)
      const forceFlag = process.argv.includes('--force') ? '--force' : ''
      await runRemoteCommand(`docker exec affiliate-gadget-app node /app/prisma/seed-realistic/run.mjs ${forceFlag}`)

      // 6. Flush Redis cache so fresh seeded data loads immediately
      await runRemoteCommand('docker exec affiliate-gadget-redis redis-cli FLUSHALL || true')

      // 7. Verify DB row counts
      await runRemoteCommand(`docker exec -i affiliate-gadget-postgres psql -U agadget -d affiliate_gadget -c "
        SELECT 'users' AS tbl, count(*) FROM users
        UNION ALL SELECT 'stores', count(*) FROM stores
        UNION ALL SELECT 'products', count(*) FROM products
        UNION ALL SELECT 'variants', count(*) FROM product_variants
        UNION ALL SELECT 'etalases', count(*) FROM etalases
        UNION ALL SELECT 'mitras', count(*) FROM mitras
        UNION ALL SELECT 'orders', count(*) FROM orders
        UNION ALL SELECT 'reviews', count(*) FROM reviews
        UNION ALL SELECT 'returns', count(*) FROM return_requests
        UNION ALL SELECT 'complaints', count(*) FROM complaints
        UNION ALL SELECT 'ads', count(*) FROM internal_ads
        UNION ALL SELECT 'vouchers', count(*) FROM vouchers
        UNION ALL SELECT 'chat_rooms', count(*) FROM admin_chat_rooms
        UNION ALL SELECT 'live_streams', count(*) FROM live_streams
        UNION ALL SELECT 'withdrawals', count(*) FROM store_withdrawals;
      "`)

      // 8. Check containers & live endpoints
      await runRemoteCommand('cd /opt/affiliate-gadget && docker compose ps')
      await runRemoteCommand(`sleep 3; for u in "/" "/gadget" "/toko" "/servis" "/resi" "/login" "/api/gadgets" "/api/stores" "/api/mitra/list" "/api/ads?placement=HOMEPAGE_HERO&limit=1" "/api/ads?placement=PROMOTED_LIST&limit=10"; do code=$(curl -s -k -o /dev/null -w "%{http_code}" "https://affiliategadget.id$u"); echo "$code  $u"; done`)
      await runRemoteCommand('cd /opt/affiliate-gadget && docker compose logs --tail=30 app')

      console.log('\nDeploy + Seed Live selesai!')
      conn.end()
      process.exit(0)
    } catch (e) {
      console.error('Deploy/Seed error:', e)
      conn.end()
      process.exit(1)
    }
  })

  conn.on('error', (err) => {
    console.error('SSH error:', err)
    process.exit(1)
  })

  conn.connect(config)
}

main()
