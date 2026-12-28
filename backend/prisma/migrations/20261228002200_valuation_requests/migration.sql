BEGIN;

CREATE TABLE palito.valuation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  animal_id UUID NOT NULL REFERENCES palito.animals(id) ON DELETE RESTRICT,
  farmer_id UUID NOT NULL REFERENCES palito.users(id) ON DELETE RESTRICT,
  bank_id UUID NOT NULL,
  bank_kind palito."OrganizationKind" NOT NULL DEFAULT 'BANK' CHECK (bank_kind = 'BANK'),
  status VARCHAR(16) NOT NULL DEFAULT 'OPEN',
  valuation_id UUID UNIQUE REFERENCES palito.valuations(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at TIMESTAMPTZ(3),
  CONSTRAINT valuation_requests_bank_id_bank_kind_fkey FOREIGN KEY (bank_id, bank_kind)
    REFERENCES palito.organizations(id, kind) ON DELETE RESTRICT,
  CHECK (
    (status = 'OPEN' AND closed_at IS NULL AND valuation_id IS NULL) OR
    (status = 'WITHDRAWN' AND closed_at IS NOT NULL AND valuation_id IS NULL) OR
    (status = 'ASSESSED' AND closed_at IS NOT NULL AND valuation_id IS NOT NULL)
  )
);
CREATE UNIQUE INDEX valuation_requests_one_open ON palito.valuation_requests(animal_id, bank_id)
  WHERE status = 'OPEN';
CREATE INDEX valuation_requests_bank_id_created_at_id_idx ON palito.valuation_requests(bank_id, created_at, id);
CREATE INDEX valuation_requests_farmer_id_created_at_id_idx ON palito.valuation_requests(farmer_id, created_at, id);

CREATE FUNCTION palito.check_valuation_request() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'OPEN' OR NOT EXISTS (
      SELECT 1 FROM palito.animals WHERE id = NEW.animal_id AND owner_id = NEW.farmer_id AND status = 'ACTIVE' FOR UPDATE
    ) THEN RAISE EXCEPTION 'Invalid valuation request owner or animal' USING ERRCODE = '23514'; END IF;
  ELSIF OLD.status <> 'OPEN' OR NEW.status = 'OPEN' THEN
    RAISE EXCEPTION 'Valuation request already closed or invalid transition' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'ASSESSED' AND NOT EXISTS (
    SELECT 1 FROM palito.valuations WHERE id = NEW.valuation_id AND organization_id = NEW.bank_id
      AND animal_id = NEW.animal_id AND owner_at_assessment_id = NEW.farmer_id
  ) THEN RAISE EXCEPTION 'Valuation does not match the request' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER check_valuation_request BEFORE INSERT OR UPDATE ON palito.valuation_requests
FOR EACH ROW EXECUTE FUNCTION palito.check_valuation_request();

CREATE FUNCTION palito.withdraw_valuation_requests() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  UPDATE palito.valuation_requests SET status = 'WITHDRAWN', closed_at = CURRENT_TIMESTAMP
  WHERE animal_id = NEW.id AND status = 'OPEN';
  RETURN NULL;
END;
$$;
CREATE TRIGGER withdraw_valuation_requests AFTER UPDATE OF owner_id, status ON palito.animals
FOR EACH ROW WHEN (OLD.owner_id IS DISTINCT FROM NEW.owner_id OR NEW.status <> 'ACTIVE')
EXECUTE FUNCTION palito.withdraw_valuation_requests();
CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE ON palito.valuation_requests
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('finance:farmer_id', 'bank:bank_id');

GRANT SELECT, INSERT(animal_id, farmer_id, bank_id), UPDATE(status, closed_at, valuation_id)
ON palito.valuation_requests TO palito_runtime;

COMMIT;
