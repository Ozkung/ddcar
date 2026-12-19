# Business services and integration tests

## Structure

Routes retain HTTP handling and session handling. Job transitions, stock movements and loyalty operations live under `src/features`. Feature components live alongside their feature services. Shared transaction handling retries PostgreSQL serialization conflicts.

Job status labels remain compatible with existing clients. The database checks allowed job and stock status values. A job number counter is maintained per date. Monetary columns use PostgreSQL decimal values with two fractional digits. HTTP responses continue to expose numeric prices.

## Migration

Run `npx prisma migrate deploy` against the intended database after taking a backup. The migration rounds existing prices to two decimal places and seeds counters from existing numeric job numbers. Existing unsupported job statuses or duplicate earn transactions will cause the migration to fail. Review and reconcile such records before deployment.

## Tests

Ordinary `npm test` runs unit tests and skips the PostgreSQL integration suite unless `TEST_DATABASE_URL` is set.

Use a dedicated PostgreSQL test database. Apply migrations to that database and set `TEST_DATABASE_URL` to its connection URL. Then run `npm run test:integration`. The suite creates and removes its own shop fixtures. Daily job counters are retained in the test database.

The suite covers job completion and cancellation, job transfer, concurrent redemption and point transfers, and stock transfer reservations and receipt.
