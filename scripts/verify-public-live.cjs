const https = require('https');

const urls = [
  'https://affiliategadget.id/',
  'https://affiliategadget.id/gadget',
  'https://affiliategadget.id/toko',
  'https://affiliategadget.id/servis',
  'https://affiliategadget.id/resi',
  'https://affiliategadget.id/login'
];

async function checkUrl(url) {
  return new Promise((resolve) => {
    https.get(url, (res) => {
      resolve({ url, status: res.statusCode });
    }).on('error', (err) => {
      resolve({ url, error: err.message });
    });
  });
}

(async () => {
  for (const u of urls) {
    const res = await checkUrl(u);
    console.log(res);
  }
})();
