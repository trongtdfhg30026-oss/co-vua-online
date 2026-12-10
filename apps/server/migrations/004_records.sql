-- Biên bản chung: ván cờ tại chỗ (không đăng nhập), lưu để ghi chú,
-- lưu giữ và phân tích. Token xóa chỉ lưu dạng băm SHA-256.
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY,
  white_name TEXT NOT NULL,
  black_name TEXT NOT NULL,
  event TEXT,
  round TEXT,
  board TEXT,
  result TEXT CHECK (result IN ('1-0', '0-1', '1/2-1/2', '*')),
  moves JSONB,
  time_control TEXT,
  game_date TEXT,
  notes TEXT NOT NULL DEFAULT '',
  analysis_summary JSONB,
  delete_token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS records_created_at_idx ON records (created_at DESC);
