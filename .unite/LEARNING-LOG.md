# Learning log

- `npm ci` fails at `prisma generate` without `DATABASE_URL`, because `prisma.config.ts` reads it at generate time. Set a placeholder in CI and in setup docs.
- The first integration run found a real defect: five simultaneous exports returned [200, 409, 409, 409, 409]. The report number is `count + 1`, which races. No credit was lost, because the transaction rolled back. Logged as PM-91.
- The mutation check found a blind test: the upload-size test sent 2 MB, which the request-size precheck (limit plus 1 MB slack) already refused, so removing the real file-size check changed nothing. Fixed with a 1.05 MB test. Lesson: a size test must sit inside the slack of any earlier check.
- Next.js (Turbopack) will not build through a junction-linked node_modules. A mutation worktree needs its own install.
