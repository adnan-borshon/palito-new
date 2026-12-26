-- Coalesce changes to each audience once per transaction. The API can read
-- committed revisions, and only these triggers may write revision data.
CREATE TABLE palito.workspace_revisions (
  topic VARCHAR(32) NOT NULL,
  subject VARCHAR(64) NOT NULL,
  revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
  PRIMARY KEY (topic, subject)
);

CREATE TABLE palito.pending_workspace_revisions (
  transaction_id VARCHAR(24) NOT NULL,
  topic VARCHAR(32) NOT NULL,
  subject VARCHAR(64) NOT NULL,
  PRIMARY KEY (transaction_id, topic, subject)
);

GRANT SELECT ON palito.workspace_revisions TO palito_runtime;

CREATE FUNCTION palito.flush_workspace_revisions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
BEGIN
  -- Take revision locks in a consistent order at commit, after domain writes.
  WITH pending AS (
    DELETE FROM palito.pending_workspace_revisions
    WHERE transaction_id = NEW.transaction_id
    RETURNING topic, subject
  )
  INSERT INTO palito.workspace_revisions AS target (topic, subject)
  SELECT topic, subject FROM pending ORDER BY topic, subject
  ON CONFLICT (topic, subject) DO UPDATE SET revision = target.revision + 1;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER flush_workspace_revisions
AFTER INSERT ON palito.pending_workspace_revisions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION palito.flush_workspace_revisions();

CREATE FUNCTION palito.queue_workspace_revision(p_topic text, p_subject text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog
AS $$
  INSERT INTO palito.pending_workspace_revisions (transaction_id, topic, subject)
  SELECT pg_current_xact_id()::text, p_topic, p_subject
  WHERE p_subject IS NOT NULL
  ON CONFLICT DO NOTHING
$$;

CREATE FUNCTION palito.capture_workspace_revisions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
DECLARE
  before_row jsonb;
  after_row jsonb;
  row_data jsonb;
  spec text;
  topic_name text;
  source_name text;
  owner_user text;
  org_id text;
  other_user text;
  location_key text;
  district_key text;
BEGIN
  IF TG_OP <> 'INSERT' THEN before_row := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN after_row := to_jsonb(NEW); END IF;
  IF before_row IS NOT DISTINCT FROM after_row THEN RETURN NULL; END IF;

  -- Include the old and new audiences on moves and permission changes.
  FOREACH row_data IN ARRAY ARRAY[before_row, after_row] LOOP
    IF row_data IS NULL THEN CONTINUE; END IF;
    FOREACH spec IN ARRAY TG_ARGV LOOP
      topic_name := split_part(spec, ':', 1);
      source_name := split_part(spec, ':', 2);
      CASE source_name
        WHEN '*' THEN
          PERFORM palito.queue_workspace_revision(topic_name, '*');
        WHEN '@animal' THEN
          SELECT owner_id::text INTO owner_user FROM palito.animals WHERE id = (row_data->>'animal_id')::uuid;
          PERFORM palito.queue_workspace_revision(topic_name, owner_user);
        WHEN '@appointment' THEN
          SELECT vet_id::text INTO other_user FROM palito.appointments WHERE id = (row_data->>'appointment_id')::uuid;
          PERFORM palito.queue_workspace_revision(topic_name, other_user);
        WHEN '@loan' THEN
          SELECT farmer_id::text, bank_organization_id::text INTO owner_user, org_id
          FROM palito.loans WHERE id = (row_data->>'loan_id')::uuid;
          PERFORM palito.queue_workspace_revision('finance', owner_user);
          PERFORM palito.queue_workspace_revision('bank', org_id);
        WHEN '@wallet' THEN
          SELECT owner_user_id::text INTO owner_user FROM palito.ledger_accounts WHERE id = (row_data->>'account_id')::uuid;
          PERFORM palito.queue_workspace_revision('finance', owner_user);
        WHEN '@warning' THEN
          SELECT vet_id::text, area, CASE WHEN district_wide THEN district END
          INTO owner_user, location_key, district_key
          FROM palito.outbreaks WHERE id = (row_data->>'outbreak_id')::uuid;
          PERFORM palito.queue_workspace_revision('care', owner_user);
          PERFORM palito.queue_workspace_revision('area-warning', location_key);
          PERFORM palito.queue_workspace_revision('district-warning', district_key);
        WHEN '@project' THEN
          SELECT farmer_id::text, investor_id::text, CASE WHEN stage = 'open' THEN district END
          INTO owner_user, other_user, district_key
          FROM palito.projects WHERE id = (row_data->>'project_id')::uuid;
          PERFORM palito.queue_workspace_revision('care', owner_user);
          PERFORM palito.queue_workspace_revision('care', other_user);
          PERFORM palito.queue_workspace_revision('partnership-district', district_key);
        WHEN '@open-project' THEN
          IF row_data->>'stage' = 'open' THEN
            PERFORM palito.queue_workspace_revision('partnership-district', row_data->>'district');
          END IF;
        WHEN '@active-product' THEN
          IF row_data->>'status' = 'ACTIVE' THEN
            PERFORM palito.queue_workspace_revision('catalog', '*');
          END IF;
        WHEN '@published' THEN
          IF row_data->>'status' = 'PUBLISHED' THEN
            PERFORM palito.queue_workspace_revision('education', '*');
          END IF;
        ELSE
          PERFORM palito.queue_workspace_revision(topic_name, row_data->>source_name);
      END CASE;
    END LOOP;
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION palito.flush_workspace_revisions() FROM PUBLIC, palito_runtime;
REVOKE EXECUTE ON FUNCTION palito.queue_workspace_revision(text, text) FROM PUBLIC, palito_runtime;
REVOKE EXECUTE ON FUNCTION palito.capture_workspace_revisions() FROM PUBLIC, palito_runtime;

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.farms
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:owner_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.animals
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:owner_id', 'finance:owner_id', 'operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.appointments
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:farmer_id', 'care:vet_id', 'operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.care_grants
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:farmer_id', 'care:@appointment');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.health_records
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:@animal', 'care:vet_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.prescriptions
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:@animal', 'care:vet_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.calves
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:@animal');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.growth_measurements
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:@animal');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.vaccine_entries
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:@animal');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.care_reminders
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:owner_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.reminder_adherence_events
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:owner_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.notifications
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:recipient_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.notification_preferences
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:user_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.local_areas
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:user_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.outbreak_revisions
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:@warning');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.investors
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:user_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.projects
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:farmer_id', 'care:investor_id', 'care:@open-project');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.project_interest
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:investor_id', 'care:@project');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.project_updates
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:@project');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.vet_profiles
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:vet_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.vet_slots
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:vet_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.vet_credentials
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:user_id', 'operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.device_alerts
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:farmer_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.ai_requests
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:farmer_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.orders
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:farmer_id', 'operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.cart_items
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:farmer_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.products
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('catalog:@active-product', 'operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.educational_contents
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:@published', 'operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.valuations
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('finance:owner_at_assessment_id', 'bank:organization_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.loans
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('finance:farmer_id', 'bank:bank_organization_id', 'operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.loan_installments
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('finance:@loan');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.collateral_reservations
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('finance:farmer_id', 'bank:bank_organization_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.insurance_policies
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('finance:farmer_id', 'insurer:insurer_organization_id', 'operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.insurance_claims
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('finance:farmer_id', 'insurer:insurer_organization_id', 'operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.payment_intents
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('finance:actor_id');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.ledger_entries
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('finance:@wallet');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.users
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:id', 'finance:id', 'operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.memberships
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:user_id', 'finance:user_id', 'operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.organizations
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.audit_events
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.outbox_events
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.recovery_requests
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('operations:*');

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE OR DELETE ON palito.identity_audit
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('operations:*');
