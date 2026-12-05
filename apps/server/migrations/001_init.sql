-- Schema Giai đoạn 2. Các bảng giống hệt thiết kế trong ARCHITECTURE.md
-- (bảng Game, GameMove, ChatMessage). Xem GHI CHÚ ở README của server về
-- việc dùng pg + SQL migration thay cho Prisma trong môi trường này.
CREATE TABLE IF NOT EXISTS "Game" (
  id TEXT PRIMARY KEY,
  "whiteGuestId" TEXT,
  "blackGuestId" TEXT,
  "creatorGuestId" TEXT NOT NULL,
  "whiteTokenHash" TEXT,
  "blackTokenHash" TEXT,
  "creatorTokenHash" TEXT NOT NULL,
  "timeControl" TEXT NOT NULL,
  "incrementSeconds" INTEGER NOT NULL,
  status TEXT NOT NULL,
  result TEXT,
  reason TEXT,
  fen TEXT NOT NULL,
  pgn TEXT NOT NULL DEFAULT '',
  "currentPly" INTEGER NOT NULL DEFAULT 0,
  "whiteClockMs" INTEGER NOT NULL,
  "blackClockMs" INTEGER NOT NULL,
  "lastTickAt" TIMESTAMPTZ NOT NULL,
  "firstMoveDeadlineAt" TIMESTAMPTZ,
  "clockStartedAt" TIMESTAMPTZ,
  "startedAt" TIMESTAMPTZ,
  "endedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "GameMove" (
  id SERIAL PRIMARY KEY,
  "gameId" TEXT NOT NULL REFERENCES "Game"(id) ON DELETE CASCADE,
  ply INTEGER NOT NULL,
  san TEXT NOT NULL,
  uci TEXT NOT NULL,
  "fenAfter" TEXT NOT NULL,
  "clockWhiteMs" INTEGER NOT NULL,
  "clockBlackMs" INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("gameId", ply)
);

CREATE TABLE IF NOT EXISTS "ChatMessage" (
  id SERIAL PRIMARY KEY,
  "gameId" TEXT NOT NULL REFERENCES "Game"(id) ON DELETE CASCADE,
  "senderGuestId" TEXT NOT NULL,
  "senderColor" TEXT NOT NULL,
  text TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "GameMove_gameId_idx" ON "GameMove" ("gameId", ply);
CREATE INDEX IF NOT EXISTS "ChatMessage_gameId_idx" ON "ChatMessage" ("gameId", id);
CREATE INDEX IF NOT EXISTS "Game_status_idx" ON "Game" (status);
