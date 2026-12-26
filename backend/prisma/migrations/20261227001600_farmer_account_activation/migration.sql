-- Reserve existing farmer IDs before their Firebase identity is established.
ALTER TABLE palito.users ALTER COLUMN firebase_uid DROP NOT NULL;
ALTER TABLE palito.users ADD CONSTRAINT unlinked_user_fields CHECK (
  firebase_uid IS NOT NULL OR (
    status IN ('PENDING', 'SUSPENDED', 'ARCHIVED')
    AND phone_e164 IS NOT NULL AND email_normalized IS NULL
  )
);

CREATE FUNCTION palito.protect_linked_firebase_uid() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF OLD.firebase_uid IS NOT NULL AND NEW.firebase_uid IS DISTINCT FROM OLD.firebase_uid THEN
    RAISE EXCEPTION 'A linked Firebase identity cannot be reassigned' USING ERRCODE = '23514';
  END IF;
  IF OLD.firebase_uid IS NULL AND NEW.firebase_uid IS NOT NULL
    AND (OLD.status <> 'PENDING' OR NEW.status <> 'ACTIVE' OR NEW.phone_e164 IS DISTINCT FROM OLD.phone_e164) THEN
    RAISE EXCEPTION 'Activation requires the pending account and its registered phone' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER protect_linked_firebase_uid BEFORE UPDATE OF firebase_uid ON palito.users
FOR EACH ROW EXECUTE FUNCTION palito.protect_linked_firebase_uid();

CREATE TABLE palito.farmer_activations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES palito.users(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  phone_e164 VARCHAR(16) NOT NULL CHECK (phone_e164 ~ '^[+]8801[3-9][0-9]{8}$'),
  case_reference VARCHAR(64) NOT NULL CHECK (case_reference ~ '^[A-Za-z0-9._-]{3,64}$'),
  requested_by_id UUID NOT NULL REFERENCES palito.users(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  approved_by_id UUID REFERENCES palito.users(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  code_hash CHAR(64) UNIQUE CHECK (code_hash ~ '^[a-f0-9]{64}$'),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ(3),
  expires_at TIMESTAMPTZ(3) NOT NULL,
  consumed_at TIMESTAMPTZ(3),
  cancelled_at TIMESTAMPTZ(3),
  CHECK (user_id <> requested_by_id AND user_id <> approved_by_id AND requested_by_id <> approved_by_id),
  CHECK ((approved_at IS NULL AND code_hash IS NULL AND approved_by_id IS NULL)
    OR (approved_at IS NOT NULL AND code_hash IS NOT NULL AND approved_by_id IS NOT NULL)),
  CHECK (expires_at > created_at AND (approved_at IS NULL OR approved_at >= created_at)),
  CHECK (consumed_at IS NULL OR (cancelled_at IS NULL AND approved_at IS NOT NULL
    AND consumed_at >= approved_at AND consumed_at < expires_at)),
  CHECK (cancelled_at IS NULL OR cancelled_at >= created_at)
);
CREATE INDEX farmer_activations_history ON palito.farmer_activations(created_at DESC, id DESC);
CREATE UNIQUE INDEX farmer_one_open_activation ON palito.farmer_activations(user_id)
WHERE consumed_at IS NULL AND cancelled_at IS NULL;

GRANT SELECT, INSERT ON palito.farmer_activations TO palito_runtime;
GRANT UPDATE (approved_by_id, code_hash, approved_at, expires_at, consumed_at, cancelled_at)
ON palito.farmer_activations TO palito_runtime;

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE ON palito.farmer_activations
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('operations:*');
