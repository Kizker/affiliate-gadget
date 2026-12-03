const { Client } = require('ssh2')
const conn = new Client()

conn.on('ready', () => {
  conn.exec(`grep -i "BITESHIP" /opt/affiliate-gadget/.env`, (err, stream) => {
    if (err) throw err
    stream.on('close', () => conn.end())
    stream.on('data', d => process.stdout.write(d))
    stream.stderr.on('data', d => process.stderr.write(d))
  })
}).connect({ host: process.env.VPS_HOST, port: 22, username: 'root', password: process.env.VPS_PASSWORD })
