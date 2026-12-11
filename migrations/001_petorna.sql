PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS establishments (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, message_sender_name TEXT NOT NULL DEFAULT 'Petorna',
  phone TEXT, default_return_interval_days INTEGER NOT NULL DEFAULT 30 CHECK(default_return_interval_days BETWEEN 7 AND 180),
  due_soon_days INTEGER NOT NULL DEFAULT 7 CHECK(due_soon_days BETWEEN 1 AND 30),
  preferred_message_tone TEXT NOT NULL DEFAULT 'warm' CHECK(preferred_message_tone IN ('warm','short','professional')),
  onboarding_complete INTEGER NOT NULL DEFAULT 0 CHECK(onboarding_complete IN (0,1)),
  access_mode TEXT NOT NULL DEFAULT 'pilot' CHECK(access_mode IN ('pilot','active','suspended')),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL, recovery_token_hash TEXT, recovery_expires_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  establishment_id TEXT NOT NULL REFERENCES establishments(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('owner','staff')), created_at TEXT NOT NULL,
  UNIQUE(user_id, establishment_id)
);
CREATE TABLE IF NOT EXISTS tutors (
  id TEXT PRIMARY KEY, establishment_id TEXT NOT NULL REFERENCES establishments(id) ON DELETE CASCADE,
  name TEXT NOT NULL, phone TEXT, notes TEXT,
  contact_preference TEXT NOT NULL DEFAULT 'unknown' CHECK(contact_preference IN ('allowed','unknown','do_not_contact')),
  archived_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(id, establishment_id)
);
CREATE TABLE IF NOT EXISTS pets (
  id TEXT PRIMARY KEY, establishment_id TEXT NOT NULL REFERENCES establishments(id) ON DELETE CASCADE,
  tutor_id TEXT NOT NULL, name TEXT NOT NULL, species TEXT NOT NULL DEFAULT 'dog',
  size TEXT, usual_service TEXT NOT NULL DEFAULT 'Banho',
  return_interval_days INTEGER NOT NULL DEFAULT 30 CHECK(return_interval_days BETWEEN 7 AND 180),
  operational_notes TEXT, archived_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(id, establishment_id),
  FOREIGN KEY(tutor_id, establishment_id) REFERENCES tutors(id, establishment_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY, establishment_id TEXT NOT NULL REFERENCES establishments(id) ON DELETE CASCADE,
  pet_id TEXT NOT NULL, scheduled_at TEXT NOT NULL, service_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','cancelled','no_show','completed')),
  notes TEXT, idempotency_key TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(id, establishment_id), UNIQUE(establishment_id,idempotency_key),
  FOREIGN KEY(pet_id, establishment_id) REFERENCES pets(id, establishment_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS completed_services (
  id TEXT PRIMARY KEY, establishment_id TEXT NOT NULL REFERENCES establishments(id) ON DELETE CASCADE,
  pet_id TEXT NOT NULL, service_date TEXT NOT NULL, service_type TEXT NOT NULL,
  amount_cents INTEGER CHECK(amount_cents IS NULL OR amount_cents >= 0),
  custom_next_return_date TEXT, notes TEXT, source_booking_id TEXT UNIQUE,
  idempotency_key TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(id, establishment_id), UNIQUE(establishment_id,idempotency_key),
  FOREIGN KEY(pet_id, establishment_id) REFERENCES pets(id, establishment_id) ON DELETE RESTRICT,
  FOREIGN KEY(source_booking_id, establishment_id) REFERENCES bookings(id, establishment_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS outreach_attempts (
  id TEXT PRIMARY KEY, establishment_id TEXT NOT NULL REFERENCES establishments(id) ON DELETE CASCADE,
  tutor_id TEXT NOT NULL, pet_id TEXT NOT NULL, return_cycle_service_id TEXT NOT NULL,
  contacted_at TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'whatsapp' CHECK(channel IN ('whatsapp','phone','in_person','other')),
  confirmed INTEGER NOT NULL DEFAULT 0 CHECK(confirmed IN (0,1)),
  outcome TEXT NOT NULL DEFAULT 'awaiting_reply' CHECK(outcome IN ('awaiting_reply','replied','follow_up_later','declined','booked','do_not_contact')),
  follow_up_date TEXT, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  FOREIGN KEY(tutor_id, establishment_id) REFERENCES tutors(id, establishment_id) ON DELETE RESTRICT,
  FOREIGN KEY(pet_id, establishment_id) REFERENCES pets(id, establishment_id) ON DELETE RESTRICT,
  FOREIGN KEY(return_cycle_service_id, establishment_id) REFERENCES completed_services(id, establishment_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS ai_usage (
  id TEXT PRIMARY KEY, establishment_id TEXT NOT NULL REFERENCES establishments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, action_type TEXT NOT NULL,
  usage_units INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY, establishment_id TEXT NOT NULL UNIQUE REFERENCES establishments(id) ON DELETE CASCADE,
  provider TEXT NOT NULL, provider_customer_id TEXT, provider_subscription_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'pilot', current_period_end TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_tutors_establishment_active ON tutors(establishment_id, archived_at);
CREATE INDEX IF NOT EXISTS idx_pets_establishment_active ON pets(establishment_id, archived_at);
CREATE INDEX IF NOT EXISTS idx_services_pet_date ON completed_services(establishment_id, pet_id, service_date DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_pet_status_date ON bookings(establishment_id, pet_id, status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_outreach_cycle_date ON outreach_attempts(establishment_id, pet_id, return_cycle_service_id, contacted_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_quota ON ai_usage(establishment_id, created_at);
CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_expiry ON sessions(user_id,expires_at);
CREATE TABLE IF NOT EXISTS ai_memory(
 establishment_id TEXT NOT NULL REFERENCES establishments(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 updated_at TEXT NOT NULL, data_json TEXT NOT NULL,
 PRIMARY KEY(establishment_id,user_id)
);
