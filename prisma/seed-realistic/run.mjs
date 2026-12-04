import { prisma, ctx } from './lib.mjs'
import { core, products } from './01-core.mjs'
import { people, partners } from './02-people.mjs'
import { vouchers, orders } from './03-orders.mjs'
import { feedback } from './04-feedback.mjs'
import { engagement, finance } from './05-engagement.mjs'

const marker = await prisma.user.findUnique({ where: { id: 'sd_c_1' } })
if (marker && !process.argv.includes('--force')) {
  console.log('Seed realistis sudah pernah dijalankan (marker sd_c_1 ada). Lewati. Pakai --force untuk paksa.')
  await prisma.$disconnect()
  process.exit(0)
}
const t0 = Date.now()
await core()
await products()
await people()
await partners()
await vouchers()
await orders()
await feedback()
await engagement()
await finance()
console.log(`\nSELESAI dalam ${((Date.now() - t0) / 1000).toFixed(1)} detik`)
await prisma.$disconnect()
