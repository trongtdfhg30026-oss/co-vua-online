-- Giai đoạn 2 (hoàn thiện): lưu trạng thái mất kết nối của từng bên để
-- server khởi động lại không làm mất đếm ngược xử thua.
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS "disconnectedWAt" TIMESTAMPTZ;
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS "disconnectedBAt" TIMESTAMPTZ;
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS "disconnectDeadlineWAt" TIMESTAMPTZ;
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS "disconnectDeadlineBAt" TIMESTAMPTZ;
