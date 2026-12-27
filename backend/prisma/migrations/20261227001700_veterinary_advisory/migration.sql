BEGIN;

CREATE TABLE palito.vet_advisory_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES palito.users(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  animal_id UUID NOT NULL REFERENCES palito.animals(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  media_file_id UUID REFERENCES palito.private_files(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  modality VARCHAR(16) NOT NULL,
  locale VARCHAR(4) NOT NULL,
  consent_version VARCHAR(32) NOT NULL,
  model_id VARCHAR(60) NOT NULL,
  observations VARCHAR(2000),
  status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
  guidance_text VARCHAR(2000),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (modality IN ('TEXT', 'VOICE', 'PHOTO') AND locale IN ('bn', 'en')),
  CHECK ((modality = 'PHOTO') = (media_file_id IS NOT NULL)),
  CHECK (consent_version = 'openai-advisory-v1'),
  CHECK ((status = 'QUEUED' AND observations IS NOT NULL AND length(btrim(observations)) > 0 AND guidance_text IS NULL)
    OR (status = 'COMPLETED' AND observations IS NULL AND guidance_text IS NOT NULL AND length(btrim(guidance_text)) > 0)
    OR (status = 'UNAVAILABLE' AND observations IS NULL AND guidance_text IS NULL))
);
CREATE INDEX vet_advisory_requests_farmer_id_created_at_id_idx
  ON palito.vet_advisory_requests(farmer_id, created_at, id);

CREATE FUNCTION palito.protect_vet_advisory_result() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF OLD.status <> 'QUEUED' OR NEW.status = 'QUEUED'
    OR (to_jsonb(NEW) - ARRAY['status','observations','guidance_text'])
      IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','observations','guidance_text']) THEN
    RAISE EXCEPTION 'Veterinary advisory history is immutable after completion' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER protect_vet_advisory_result BEFORE UPDATE ON palito.vet_advisory_requests
FOR EACH ROW EXECUTE FUNCTION palito.protect_vet_advisory_result();
CREATE TRIGGER preserve_vet_advisory_history BEFORE DELETE ON palito.vet_advisory_requests
FOR EACH ROW EXECUTE FUNCTION palito.reject_history_change();
CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE ON palito.vet_advisory_requests
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:farmer_id');
REVOKE EXECUTE ON FUNCTION palito.protect_vet_advisory_result() FROM PUBLIC, palito_runtime;
GRANT SELECT, INSERT ON palito.vet_advisory_requests TO palito_runtime;
GRANT UPDATE (observations, status, guidance_text) ON palito.vet_advisory_requests TO palito_runtime;

COMMIT;
