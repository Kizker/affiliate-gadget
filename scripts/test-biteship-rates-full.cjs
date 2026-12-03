const apiKey = 'biteship_test.eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJuYW1lIjoiQWZmaWxpYXRlIEdhZGdldCBEZXYiLCJ1c2VySWQiOiI2YWIzNGNkNjU2MDI0YmY5N2RiY2IwODIiLCJpYXQiOjE3OTAxMzU5NDB9.faLMD6XxRuDUSJ17LuhMVA54vfkifIyp03DGzGR5VEk'

async function test() {
  const payload = {
    origin_latitude: -4.1300,
    origin_longitude: 104.1700,
    origin_postal_code: 32111,
    destination_latitude: -6.2241,
    destination_longitude: 106.8286,
    destination_postal_code: 12940,
    couriers: 'jne',
    items: [
      {
        name: 'iPhone SE',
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
  for (const item of (data.pricing || [])) {
    console.log({
      courier: item.courier_name,
      service: item.courier_service_name,
      service_code: item.courier_service_code,
      type: item.type,
      price: item.price,
      duration: item.duration,
      shipment_duration_range: item.shipment_duration_range,
      shipment_duration_unit: item.shipment_duration_unit,
      available: item.available_for_instant_waybill_id
    })
  }
}

test()
