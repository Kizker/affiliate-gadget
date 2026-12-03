const { Client } = require('ssh2')
const conn = new Client()

conn.on('ready', () => {
  const curlCmd = `docker exec affiliate-gadget-app node -e '
    const prisma = new (require("@prisma/client").PrismaClient)();
    async function check() {
      const address = await prisma.userAddress.findUnique({ where: { id: "cmwineryk0004o201k7v212cs" } });
      const store = await prisma.store.findUnique({ where: { id: "cmwhur1d20008qp010ocjeqyo" } });
      console.log("Address postal:", address.postalCode, typeof address.postalCode);
      console.log("Store postal:", store.postalCode, typeof store.postalCode);
    }
    check();
  '`

  conn.exec(curlCmd, (err, stream) => {
    if (err) throw err
    stream.on('close', () => conn.end())
    stream.on('data', d => process.stdout.write(d))
    stream.stderr.on('data', d => process.stderr.write(d))
  })
}).connect({ host: process.env.VPS_HOST, port: 22, username: 'root', password: process.env.VPS_PASSWORD })
