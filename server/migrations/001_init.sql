-- OPENCALL initial schema
-- All timestamps are ISO-8601 UTC strings (TEXT) for portable sorting.

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  display_name  TEXT,
  role          TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student','admin')),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS profiles (
  user_id              TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  country              TEXT,
  age                  INTEGER CHECK (age IS NULL OR (age BETWEEN 10 AND 100)),
  education_level      TEXT CHECK (education_level IS NULL OR education_level IN
                         ('high_school','undergraduate','graduate','phd','other')),
  field_of_study       TEXT,
  interests            TEXT NOT NULL DEFAULT '[]',
  preferred_categories TEXT NOT NULL DEFAULT '[]',
  remote_preference    TEXT NOT NULL DEFAULT 'either' CHECK (remote_preference IN ('remote','in_person','either')),
  languages            TEXT NOT NULL DEFAULT '[]',
  willing_to_travel    INTEGER NOT NULL DEFAULT 0 CHECK (willing_to_travel IN (0,1)),
  financial_constraint TEXT NOT NULL DEFAULT 'unknown' CHECK (financial_constraint IN ('can_pay','need_free','unknown')),
  use_for_matching     INTEGER NOT NULL DEFAULT 1 CHECK (use_for_matching IN (0,1)),
  updated_at           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organizations (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE COLLATE NOCASE,
  slug        TEXT NOT NULL UNIQUE,
  website     TEXT,
  description TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS opportunities (
  id                    TEXT PRIMARY KEY,
  slug                  TEXT NOT NULL UNIQUE,
  title                 TEXT NOT NULL,
  organization_id       TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  organization_name     TEXT NOT NULL,
  category              TEXT NOT NULL CHECK (category IN
                          ('scholarship','internship','hackathon','competition','research',
                           'grant','student_programme','fellowship','education','other')),
  summary               TEXT NOT NULL DEFAULT '',
  description           TEXT NOT NULL DEFAULT '',
  location              TEXT,
  remote                INTEGER NOT NULL DEFAULT 0 CHECK (remote IN (0,1)),
  countries_accepted    TEXT NOT NULL DEFAULT '[]',
  age_min               INTEGER,
  age_max               INTEGER,
  education_levels      TEXT NOT NULL DEFAULT '[]',
  fields_of_study       TEXT NOT NULL DEFAULT '[]',
  requires_travel       INTEGER NOT NULL DEFAULT 0 CHECK (requires_travel IN (0,1)),
  financial_requirement TEXT NOT NULL DEFAULT 'unknown' CHECK (financial_requirement IN
                          ('none','free','paid','varies','unknown')),
  participation_cost    TEXT,
  is_paid               INTEGER,
  benefits              TEXT,
  application_deadline  TEXT,
  deadline_note         TEXT,
  application_url       TEXT,
  application_instructions TEXT,
  required_documents    TEXT NOT NULL DEFAULT '[]',
  source_url            TEXT,
  source_organization   TEXT,
  last_verified_at      TEXT,
  verification_status   TEXT NOT NULL DEFAULT 'needs_review' CHECK (verification_status IN
                          ('verified','needs_review','outdated','source_unavailable')),
  status                TEXT NOT NULL DEFAULT 'draft' CHECK (status IN
                          ('draft','published','rejected','archived')),
  is_sample             INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0,1)),
  featured              INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0,1)),
  created_by            TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_opp_status_deadline ON opportunities(status, application_deadline);
CREATE INDEX IF NOT EXISTS idx_opp_category ON opportunities(category);
CREATE INDEX IF NOT EXISTS idx_opp_created ON opportunities(created_at);
CREATE INDEX IF NOT EXISTS idx_opp_org ON opportunities(organization_id);
CREATE INDEX IF NOT EXISTS idx_opp_verification ON opportunities(verification_status);

CREATE VIRTUAL TABLE IF NOT EXISTS opportunities_fts USING fts5(
  title, organization_name, summary, description,
  content='opportunities', content_rowid='rowid', tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS opportunities_ai AFTER INSERT ON opportunities BEGIN
  INSERT INTO opportunities_fts(rowid, title, organization_name, summary, description)
  VALUES (new.rowid, new.title, new.organization_name, new.summary, new.description);
END;
CREATE TRIGGER IF NOT EXISTS opportunities_ad AFTER DELETE ON opportunities BEGIN
  INSERT INTO opportunities_fts(opportunities_fts, rowid, title, organization_name, summary, description)
  VALUES ('delete', old.rowid, old.title, old.organization_name, old.summary, old.description);
END;
CREATE TRIGGER IF NOT EXISTS opportunities_au AFTER UPDATE ON opportunities BEGIN
  INSERT INTO opportunities_fts(opportunities_fts, rowid, title, organization_name, summary, description)
  VALUES ('delete', old.rowid, old.title, old.organization_name, old.summary, old.description);
  INSERT INTO opportunities_fts(rowid, title, organization_name, summary, description)
  VALUES (new.rowid, new.title, new.organization_name, new.summary, new.description);
END;

-- Structured, auditable eligibility requirements. The engine evaluates these
-- deterministically; nothing here is inferred at request time.
CREATE TABLE IF NOT EXISTS requirements (
  id             TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL CHECK (kind IN
                   ('age','country','education','field_of_study','location','remote',
                    'financial','language','other')),
  mandatory      INTEGER NOT NULL DEFAULT 1 CHECK (mandatory IN (0,1)),
  operator       TEXT NOT NULL,
  value_json     TEXT NOT NULL DEFAULT 'null',
  label          TEXT NOT NULL,
  ambiguous      INTEGER NOT NULL DEFAULT 0 CHECK (ambiguous IN (0,1)),
  ambiguity_note TEXT,
  evidence_quote TEXT,
  evidence_url   TEXT,
  sort_order     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_req_opp ON requirements(opportunity_id);

CREATE TABLE IF NOT EXISTS evidence (
  id             TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  field          TEXT NOT NULL,
  quote          TEXT NOT NULL,
  source_url     TEXT,
  confidence     TEXT NOT NULL DEFAULT 'medium' CHECK (confidence IN ('high','medium','low')),
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_evidence_opp ON evidence(opportunity_id, field);

CREATE TABLE IF NOT EXISTS saved_opportunities (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  notes          TEXT,
  folder         TEXT NOT NULL DEFAULT 'General',
  created_at     TEXT NOT NULL,
  UNIQUE (user_id, opportunity_id)
);
CREATE INDEX IF NOT EXISTS idx_saved_user ON saved_opportunities(user_id, created_at);

CREATE TABLE IF NOT EXISTS applications (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opportunity_id    TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  status            TEXT NOT NULL DEFAULT 'interested' CHECK (status IN
                      ('interested','preparing','ready','submitted','accepted','rejected','withdrawn')),
  notes             TEXT,
  personal_deadline TEXT,
  submitted_at      TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  UNIQUE (user_id, opportunity_id)
);
CREATE INDEX IF NOT EXISTS idx_apps_user ON applications(user_id, status);

CREATE TABLE IF NOT EXISTS application_events (
  id             TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  from_status    TEXT,
  to_status      TEXT NOT NULL,
  note           TEXT,
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_app_events ON application_events(application_id, created_at);

CREATE TABLE IF NOT EXISTS reports (
  id             TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  user_id        TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason         TEXT NOT NULL CHECK (reason IN
                   ('deadline','eligibility','link','amount','outdated','other')),
  message        TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  resolution     TEXT,
  created_at     TEXT NOT NULL,
  resolved_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at);

CREATE TABLE IF NOT EXISTS extraction_jobs (
  id             TEXT PRIMARY KEY,
  user_id        TEXT REFERENCES users(id) ON DELETE SET NULL,
  input_type     TEXT NOT NULL CHECK (input_type IN ('url','text','pdf','file','manual')),
  source_url     TEXT,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN
                   ('pending','running','completed','failed','published','discarded')),
  input_excerpt  TEXT,
  fields_json    TEXT NOT NULL DEFAULT '{}',
  missing_json   TEXT NOT NULL DEFAULT '[]',
  warnings_json  TEXT NOT NULL DEFAULT '[]',
  engine         TEXT NOT NULL DEFAULT 'rules',
  error          TEXT,
  opportunity_id TEXT REFERENCES opportunities(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON extraction_jobs(status, created_at);

CREATE TABLE IF NOT EXISTS verification_history (
  id             TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  previous_status TEXT,
  status         TEXT NOT NULL,
  http_status    INTEGER,
  detail         TEXT,
  checked_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_verif_opp ON verification_history(opportunity_id, checked_at);

CREATE TABLE IF NOT EXISTS notifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('deadline','system','application','recommendation')),
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  link       TEXT,
  read_at    TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, created_at);

-- Explicit user consent for deadline reminders. No notifications are ever
-- sent unless the user opts in (checked in the reminder scheduler).
CREATE TABLE IF NOT EXISTS reminder_preferences (
  user_id          TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_reminders  INTEGER NOT NULL DEFAULT 0 CHECK (email_reminders IN (0,1)),
  in_app_reminders INTEGER NOT NULL DEFAULT 1 CHECK (in_app_reminders IN (0,1)),
  days_before      TEXT NOT NULL DEFAULT '[14,7,3,1]',
  updated_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          TEXT PRIMARY KEY,
  actor_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  target_type TEXT,
  target_id   TEXT,
  detail      TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
