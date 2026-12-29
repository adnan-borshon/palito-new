BEGIN;

ALTER TABLE palito.web_sessions
  ADD COLUMN session_mode VARCHAR(20) NOT NULL DEFAULT 'FIREBASE'
    CHECK (session_mode IN ('FIREBASE', 'SERVER_OTP')),
  ADD COLUMN mfa_verified_at TIMESTAMPTZ(3);

CREATE TABLE palito.otp_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel VARCHAR(16) NOT NULL CHECK (channel IN ('EMAIL', 'TELEGRAM')),
  purpose VARCHAR(32) NOT NULL CHECK (purpose IN ('FARMER_EMAIL_AUTH', 'STAFF_MFA', 'TELEGRAM_AUTH')),
  target VARCHAR(254) NOT NULL CHECK (target ~ '[^[:space:]]'),
  user_id UUID REFERENCES palito.users(id) ON DELETE RESTRICT,
  code_hash CHAR(64) NOT NULL CHECK (code_hash ~ '^[a-f0-9]{64}$'),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0 AND attempt_count <= 5),
  expires_at TIMESTAMPTZ(3) NOT NULL,
  consumed_at TIMESTAMPTZ(3),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (expires_at > created_at)
);
CREATE INDEX otp_challenges_lookup_idx
  ON palito.otp_challenges(channel, purpose, target, created_at DESC);

REVOKE ALL ON palito.otp_challenges FROM palito_runtime;
GRANT SELECT,
  INSERT(id, channel, purpose, target, user_id, code_hash, expires_at),
  UPDATE(attempt_count, consumed_at)
ON palito.otp_challenges TO palito_runtime;

CREATE TABLE palito.staff_totp_factors (
  user_id UUID PRIMARY KEY REFERENCES palito.users(id) ON DELETE RESTRICT,
  secret_encrypted TEXT NOT NULL CHECK (length(secret_encrypted) >= 32),
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACTIVE', 'REVOKED')),
  last_used_step BIGINT,
  verified_at TIMESTAMPTZ(3),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

REVOKE ALL ON palito.staff_totp_factors FROM palito_runtime;
GRANT SELECT,
  INSERT(user_id, secret_encrypted, status),
  UPDATE(secret_encrypted, status, last_used_step, verified_at, updated_at)
ON palito.staff_totp_factors TO palito_runtime;

CREATE TABLE palito.ai_chat_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES palito.users(id) ON DELETE RESTRICT,
  animal_id UUID REFERENCES palito.animals(id) ON DELETE RESTRICT,
  role_context VARCHAR(24) NOT NULL CHECK (role_context IN ('FARMER', 'VET', 'BANK_STAFF', 'INSURER_STAFF', 'ADMIN')),
  locale VARCHAR(2) NOT NULL DEFAULT 'bn' CHECK (locale IN ('bn', 'en')),
  title VARCHAR(160) NOT NULL CHECK (title ~ '[^[:space:]]'),
  last_interaction_id VARCHAR(256),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ai_chat_threads_owner_idx
  ON palito.ai_chat_threads(owner_id, updated_at DESC, id DESC);

REVOKE ALL ON palito.ai_chat_threads FROM palito_runtime;
GRANT SELECT,
  INSERT(owner_id, animal_id, role_context, locale, title, last_interaction_id),
  UPDATE(title, animal_id, locale, last_interaction_id, updated_at)
ON palito.ai_chat_threads TO palito_runtime;

CREATE TABLE palito.ai_chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES palito.ai_chat_threads(id) ON DELETE RESTRICT,
  owner_id UUID NOT NULL REFERENCES palito.users(id) ON DELETE RESTRICT,
  sender VARCHAR(16) NOT NULL CHECK (sender IN ('USER', 'ASSISTANT')),
  content VARCHAR(4000) NOT NULL CHECK (content ~ '[^[:space:]]'),
  urgency VARCHAR(24) CHECK (urgency IS NULL OR urgency IN ('routine', 'consult_vet', 'urgent_vet')),
  media_file_id UUID REFERENCES palito.private_files(id) ON DELETE RESTRICT,
  model VARCHAR(64),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ai_chat_messages_thread_idx
  ON palito.ai_chat_messages(thread_id, created_at ASC, id ASC);
CREATE INDEX ai_chat_messages_quota_idx
  ON palito.ai_chat_messages(owner_id, sender, created_at DESC);

REVOKE ALL ON palito.ai_chat_messages FROM palito_runtime;
GRANT SELECT,
  INSERT(thread_id, owner_id, sender, content, urgency, media_file_id, model)
ON palito.ai_chat_messages TO palito_runtime;

COMMIT;
