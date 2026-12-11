# Learning log

- `npm ci` fails at `prisma generate` without `DATABASE_URL`, because `prisma.config.ts` reads it at generate time. Set a placeholder in CI and in setup docs.
- The first integration run found a real defect: five simultaneous exports returned [200, 409, 409, 409, 409]. The report number is `count + 1`, which races. No credit was lost, because the transaction rolled back. Logged as PM-91.
