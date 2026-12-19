const { spawnSync } = require('node:child_process')

if (!process.env.TEST_DATABASE_URL) {
  console.error('Set TEST_DATABASE_URL to a dedicated migrated PostgreSQL database.')
  process.exit(1)
}

const result = spawnSync(process.execPath, [
  require.resolve('jest/bin/jest'), '--runInBand', 'src/features/__tests__/business.integration.test.ts', ...process.argv.slice(2),
], { stdio: 'inherit', env: process.env })
process.exit(result.status ?? 1)
