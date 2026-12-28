BEGIN;

CREATE TABLE palito.support_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES palito.users(id) ON DELETE RESTRICT,
  message VARCHAR(2000) NOT NULL CHECK (message ~ '[^[:space:]]'),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responder_id UUID REFERENCES palito.users(id) ON DELETE RESTRICT,
  reply VARCHAR(2000),
  answered_at TIMESTAMPTZ(3),
  CHECK (
    (reply IS NULL AND responder_id IS NULL AND answered_at IS NULL) OR
    (reply IS NOT NULL AND reply ~ '[^[:space:]]' AND responder_id IS NOT NULL
      AND responder_id <> requester_id AND answered_at IS NOT NULL AND answered_at >= created_at)
  )
);
CREATE INDEX support_requests_requester_id_created_at_id_idx
  ON palito.support_requests(requester_id, created_at, id);
CREATE INDEX support_requests_pending ON palito.support_requests(created_at, id)
  WHERE answered_at IS NULL;

CREATE FUNCTION palito.guard_support_reply() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF OLD.answered_at IS NOT NULL OR NEW.answered_at IS NULL THEN
    RAISE EXCEPTION 'A support reply is final' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_support_reply BEFORE UPDATE ON palito.support_requests
FOR EACH ROW EXECUTE FUNCTION palito.guard_support_reply();
CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE ON palito.support_requests
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:requester_id', 'operations:*');

REVOKE ALL ON palito.support_requests FROM palito_runtime;
GRANT SELECT, INSERT(requester_id, message), UPDATE(responder_id, reply, answered_at)
ON palito.support_requests TO palito_runtime;

COMMIT;
