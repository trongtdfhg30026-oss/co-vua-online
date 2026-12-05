-- Giai đoạn 3: tài khoản, rating Glicko-2 theo thể thức, phiên đăng nhập.
CREATE TABLE IF NOT EXISTS "User" (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "User_username_format_ck"
    CHECK (username ~ '^[a-zA-Z0-9_]{3,20}$')
);

CREATE TABLE IF NOT EXISTS "Rating" (
  user_id TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  rating DOUBLE PRECISION NOT NULL,
  rd DOUBLE PRECISION NOT NULL,
  vol DOUBLE PRECISION NOT NULL,
  games_played INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, category),
  CONSTRAINT "Rating_category_ck"
    CHECK (category IN ('bullet', 'blitz', 'rapid'))
);

CREATE TABLE IF NOT EXISTS "Session" (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS white_user_id TEXT REFERENCES "User"(id);
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS black_user_id TEXT REFERENCES "User"(id);
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS rated BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS white_rating_before DOUBLE PRECISION;
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS white_rating_after DOUBLE PRECISION;
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS black_rating_before DOUBLE PRECISION;
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS black_rating_after DOUBLE PRECISION;

CREATE INDEX IF NOT EXISTS "Session_user_id_idx" ON "Session" (user_id, expires_at);
CREATE INDEX IF NOT EXISTS "Game_white_user_id_idx" ON "Game" (white_user_id, "createdAt");
CREATE INDEX IF NOT EXISTS "Game_black_user_id_idx" ON "Game" (black_user_id, "createdAt");
