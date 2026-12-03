const { Client } = require('ssh2')
const conn = new Client()

conn.on('ready', () => {
  const query = `
    SELECT id, "recipientName", city, province, "fullAddress", "postalCode", latitude, longitude
    FROM user_addresses
    LIMIT 5;
  `
  const cmd = `docker exec affiliate-gadget-postgres psql -U agadget -d affiliate_gadget -c '${query}'`
  conn.exec(cmd, (err, stream) => {
    if (err) throw err
    stream.on('close', () => conn.end())
    stream.on('data', d => process.stdout.write(d))
    stream.stderr.on('data', d => process.stderr.write(d))
  })
}).connect({ host: process.env.VPS_HOST, port: 22, username: 'root', password: process.env.VPS_PASSWORD })
