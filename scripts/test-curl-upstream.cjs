const { Client } = require('ssh2');

const conn = new Client();
const config = {
  host: process.env.VPS_HOST,
  port: 22,
  username: 'root',
  password: process.env.VPS_PASSWORD,
};

conn.on('ready', () => {
  console.log('Connected to VPS.');
  conn.exec(`curl -sI -H "Host: affiliategadget.id" http://localhost:3000 | head -n 30`, (err, stream) => {
    if (err) throw err;
    stream.on('close', (code) => {
      conn.end();
      process.exit(code || 0);
    }).on('data', (data) => {
      process.stdout.write(data);
    }).stderr.on('data', (data) => {
      process.stderr.write(data);
    });
  });
}).connect(config);
