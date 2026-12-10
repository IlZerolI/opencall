-- Recently viewed opportunities (per user, privacy-scoped, cascades on delete)
CREATE TABLE IF NOT EXISTS opportunity_views (
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  viewed_at      TEXT NOT NULL,
  PRIMARY KEY (user_id, opportunity_id)
);
CREATE INDEX IF NOT EXISTS idx_views_user ON opportunity_views(user_id, viewed_at DESC);
