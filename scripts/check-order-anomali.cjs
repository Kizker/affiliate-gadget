const { Client } = require('ssh2')

const conn = new Client()

const config = {
  host: process.env.VPS_HOST,
  port: 22,
  username: 'root',
  password: process.env.VPS_PASSWORD,
}

conn.on('ready', () => {
  const query = `
    SELECT o.id, o."orderNumber", o.status AS order_status, r.id AS return_id, r.status AS return_status, r.type, r."returnTrackingNumber", r."storeResponse"
    FROM orders o
    LEFT JOIN return_requests r ON r."orderId" = o.id
    WHERE o."orderNumber" = 'SPR-20261123-0054B18D';
  `
  const b64 = Buffer.from(query).toString('base64')
  const cmd = `echo "${b64}" | base64 -d | docker exec -i affiliate-gadget-postgres psql -U agadget -d affiliate_gadget`

  conn.exec(cmd, (err, stream) => {
    let out = ''
    stream.on('data', d => out += d.toString())
    stream.stderr.on('data', d => console.error('STDERR:', d.toString()))
    stream.on('close', () => {
      console.log('ORDER SPR-20261123-0054B18D:\n', out)
      conn.end()
    })
  })
}).connect(config)
