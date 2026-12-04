import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

export const prisma = new PrismaClient()

function mulberry32(a) {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20261205)
export const rnd = () => rand()
export const int = (a, b) => Math.floor(rnd() * (b - a + 1)) + a
export const pick = (arr) => arr[Math.floor(rnd() * arr.length)]
export const chance = (p) => rnd() < p
export const sample = (arr, n) => {
  const c = [...arr]
  const out = []
  while (out.length < n && c.length) out.push(c.splice(Math.floor(rnd() * c.length), 1)[0])
  return out
}
export const weighted = (pairs) => {
  const total = pairs.reduce((s, [, w]) => s + w, 0)
  let r = rnd() * total
  for (const [v, w] of pairs) {
    r -= w
    if (r <= 0) return v
  }
  return pairs[pairs.length - 1][0]
}

export const NOW = new Date()
export const daysAgo = (d, spreadHours = 0) =>
  new Date(NOW.getTime() - d * 86400000 - (spreadHours ? int(0, spreadHours * 3600) * 1000 : 0))
export const addMs = (date, ms) => new Date(date.getTime() + ms)
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
export const round1000 = (n) => Math.round(n / 1000) * 1000

export async function insert(model, rows, size = 400) {
  if (!rows.length) return 0
  let n = 0
  for (let i = 0; i < rows.length; i += size) {
    const r = await prisma[model].createMany({ data: rows.slice(i, i + size), skipDuplicates: true })
    n += r.count
  }
  console.log(`  + ${model}: ${n}/${rows.length}`)
  return n
}

export const hash = {
  customer: await bcrypt.hash('customer123', 10),
  admin: await bcrypt.hash('admin123', 10),
}

export const ctx = {}
