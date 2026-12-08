const fs = require('fs')
const { Client } = require('ssh2')

const conn = new Client()

const config = {
  host: process.env.VPS_HOST,
  port: parseInt(process.env.VPS_PORT || '22', 10),
  username: process.env.VPS_USER || 'deploy',
  ...(process.env.VPS_SSH_KEY_PATH
    ? { privateKey: fs.readFileSync(process.env.VPS_SSH_KEY_PATH) }
    : process.env.VPS_SSH_KEY
      ? { privateKey: process.env.VPS_SSH_KEY }
      : { password: process.env.VPS_PASSWORD }),
  keepaliveInterval: 10000,
  keepaliveCountMax: 30,
  readyTimeout: 300000,
}

function runRemoteCommand(command) {
  return new Promise((resolve, reject) => {
    console.log(`\n>>> Executing on VPS: ${command}\n`)
    conn.exec(command, (err, stream) => {
      if (err) return reject(err)
      let output = ''
      stream
        .on('close', (code, signal) => {
          if (code !== 0) {
            console.error(`Command failed with code ${code}`)
            return reject(new Error(`Exit code ${code}`))
          }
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
    console.log('Connected to Hostinger VPS successfully.')
    try {
      // 1. Pull latest code from GitHub
      await runRemoteCommand('cd /opt/affiliate-gadget && git fetch origin main && git reset --hard origin/main')

      // 1.5. Synchronize Prisma Database Schema (loads DATABASE_URL from VPS .env, never hardcoded)
      await runRemoteCommand(`docker run --rm \\
        --network affiliate_gadget_network \\
        -v /opt/affiliate-gadget:/app \\
        -w /app \\
        --env-file /opt/affiliate-gadget/.env \\
        node:22-alpine \\
        sh -c "apk add --no-cache openssl && npx prisma@6.19.1 db push --schema=./prisma/schema.prisma"`)

      // 2. Build app container and ws-server
      await runRemoteCommand('cd /opt/affiliate-gadget && docker compose build app ws-server')
      await runRemoteCommand('cd /opt/affiliate-gadget && docker compose up -d --force-recreate app ws-server')

      // 3. Purge Nginx proxy cache & restart nginx to prevent stale HTML pointing to old Next.js chunks
      await runRemoteCommand('cd /opt/affiliate-gadget && docker compose exec -T nginx sh -c "rm -rf /var/cache/nginx/*" || true')
      await runRemoteCommand('cd /opt/affiliate-gadget && docker compose restart nginx')

      // 4. Inspect container status
      await runRemoteCommand('cd /opt/affiliate-gadget && docker compose ps')

      // 5. Test HTTP response (with full TLS verification)
      const httpCode = await runRemoteCommand('sleep 3 && curl -s -o /dev/null -w "%{http_code}" https://affiliategadget.id || true')
      console.log(`\nLive HTTPS Response Code: ${httpCode.trim()}`)

      console.log('\nDeployment completed successfully!')
      conn.end()
      process.exit(0)
    } catch (e) {
      console.error('Deployment error:', e)
      conn.end()
      process.exit(1)
    }
  })

  conn.on('error', (err) => {
    console.error('SSH connection error:', err)
    process.exit(1)
  })

  conn.connect(config)
}

main()
