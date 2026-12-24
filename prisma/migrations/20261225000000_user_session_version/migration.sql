-- Bumped whenever credentials change, so JWTs minted before the change stop
-- resolving to a live session.
ALTER TABLE "User" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
