const { Client } = require('ssh2')
const conn = new Client()

conn.on('ready', () => {
  const curlCmd = `docker exec affiliate-gadget-app node -e '
    const apiKey = process.env.BITESHIP_API_KEY;
    console.log("App apiKey:", apiKey ? apiKey.slice(0, 15) + "..." : "EMPTY");
    fetch("https://api.biteship.com/v1/rates/couriers", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        origin_latitude: -4.13, origin_longitude: 104.17, origin_postal_code: 32111,
        destination_latitude: -6.235, destination_longitude: 106.82, destination_postal_code: 12950,
        couriers: "jne,gojek",
        items: [{ name: "HP", value: 1000000, weight: 500, quantity: 1 }]
      })
    }).then(r => r.json()).then(d => console.log("Pricing:", d.pricing ? d.pricing.length : d));
  '`

  conn.exec(curlCmd, (err, stream) => {
    if (err) throw err
    stream.on('close', () => conn.end())
    stream.on('data', d => process.stdout.write(d))
    stream.stderr.on('data', d => process.stderr.write(d))
  })
}).connect({ host: process.env.VPS_HOST, port: 22, username: 'root', password: process.env.VPS_PASSWORD })
