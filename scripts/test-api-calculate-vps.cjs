const { Client } = require('ssh2')
const conn = new Client()

conn.on('ready', () => {
  const script = `
    const { calculateShippingOptions } = require('./src/lib/shipping/shipping-engine.ts');
  `
  // Let's test calling curl to /api/shipping/calculate directly on VPS localhost
  const curlCmd = `curl -s -X POST http://localhost:3000/api/shipping/calculate \\
    -H "Content-Type: application/json" \\
    -d '{
      "storeId": "cmwhur1d20008qp010ocjeqyo",
      "addressId": "cmwineryk0004o201k7v212cs",
      "items": [{"name": "iPhone SE", "price": 1985000, "weightGram": 500, "quantity": 1}]
    }'`

  conn.exec(curlCmd, (err, stream) => {
    if (err) throw err
    stream.on('close', () => conn.end())
    stream.on('data', d => process.stdout.write(d))
    stream.stderr.on('data', d => process.stderr.write(d))
  })
}).connect({ host: process.env.VPS_HOST, port: 22, username: 'root', password: process.env.VPS_PASSWORD })
