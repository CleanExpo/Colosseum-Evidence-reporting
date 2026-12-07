// Creates a demo workspace you can sign in to straight away. Safe to run more than once.
//   pnpm db:seed
// Override the login with SEED_EMAIL and SEED_PASSWORD. Never run this against production.
import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../lib/generated/prisma/client'
import { seedSample } from '../lib/sample-seed'

const email = (process.env.SEED_EMAIL || 'demo@colosseum.local').toLowerCase()
const password = process.env.SEED_PASSWORD || 'colosseum-demo-2026'

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed a production database')
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
  try {
    const existing = await db.user.findUnique({ where: { email } })
    if (existing) { console.log(`Demo account already exists: ${email}`); return }
    await db.$transaction(async tx => {
      const org = await tx.organisation.create({ data: { name: 'Demo Restorations Pty Ltd', state: 'NSW', credits: 5 } })
      await tx.user.create({ data: { email, passwordHash: await bcrypt.hash(password, 12), name: 'Demo Technician', jobTitle: 'Senior technician', organisationId: org.id } })
      await tx.creditLedger.create({ data: { organisationId: org.id, kind: 'purchase', label: 'Seed credits', credits: 5 } })
      await seedSample(tx, org.id)
    })
    console.log(`Seeded demo workspace. Sign in with ${email} / ${password}`)
  } finally {
    await db.$disconnect()
  }
}

main().catch(error => { console.error(error); process.exit(1) })
