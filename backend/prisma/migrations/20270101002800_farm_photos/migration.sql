BEGIN;

CREATE TABLE palito.farm_photos (
  farm_id UUID PRIMARY KEY REFERENCES palito.farms(id) ON DELETE RESTRICT,
  owner_id UUID NOT NULL REFERENCES palito.users(id) ON DELETE RESTRICT,
  content_type VARCHAR(20) NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg')),
  sha256 CHAR(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  bytes BYTEA NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 4194304),
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

REVOKE ALL ON palito.farm_photos FROM palito_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON palito.farm_photos TO palito_runtime;

COMMIT;
