const apiKey = 'biteship_test.eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJuYW1lIjoiQWZmaWxpYXRlIEdhZGdldCBEZXYiLCJ1c2VySWQiOiI2YWIzNGNkNjU2MDI0YmY5N2RiY2IwODIiLCJpYXQiOjE3OTAxMzU5NDB9.faLMD6XxRuDUSJ17LuhMVA54vfkifIyp03DGzGR5VEk'

async function testReal() {
  const payload = {
    origin_latitude: -4.13,
    origin_longitude: 104.17,
    origin_postal_code: 32111,
    destination_latitude: -6.235042852315011,
    destination_longitude: 106.8215697687292,
    destination_postal_code: 12950,
    couriers: 'jne',
    items: [
      {
        name: 'IPHONE SE 2016 5SE 16GB 32GB 64GB',
        value: 1985000,
        weight: 500,
        quantity: 1
      }
    ]
  }

  const res = await fetch('https://api.biteship.com/v1/rates/couriers', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  })

  const data = await res.json()
  console.log('Result for store Andri Cell -> Affiliate Gadget (Jaksel):')
  console.log(data)
}

testReal()
