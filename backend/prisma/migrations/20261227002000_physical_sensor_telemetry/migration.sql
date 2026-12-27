BEGIN;

ALTER TABLE palito.devices
  ADD COLUMN telemetry_protocol VARCHAR(20) NOT NULL DEFAULT 'sandbox',
  ADD COLUMN pairing_hash CHAR(64),
  ADD COLUMN pairing_expires_at TIMESTAMPTZ(3),
  ADD COLUMN reporting_interval_seconds INTEGER,
  ADD CONSTRAINT devices_telemetry_profile CHECK (
    (telemetry_protocol = 'sandbox' AND pairing_hash IS NULL AND pairing_expires_at IS NULL
      AND reporting_interval_seconds IS NULL) OR
    (telemetry_protocol = 'palito-https-v1' AND reporting_interval_seconds IS NOT NULL
      AND reporting_interval_seconds BETWEEN 60 AND 3600
      AND (pairing_hash IS NULL) = (pairing_expires_at IS NULL)
      AND (pairing_hash IS NULL OR (pairing_hash ~ '^[a-f0-9]{64}$' AND pairing_hash <> secret_hash)))
  );

CREATE UNIQUE INDEX device_bindings_device_id_session_epoch_key ON palito.device_bindings(device_id, session_epoch);
CREATE UNIQUE INDEX physical_devices_secret_unique ON palito.devices(secret_hash) WHERE telemetry_protocol = 'palito-https-v1';
CREATE UNIQUE INDEX physical_devices_pairing_unique ON palito.devices(pairing_hash) WHERE pairing_hash IS NOT NULL;
CREATE INDEX telemetry_readings_binding_id_observed_at_idx ON palito.telemetry_readings(binding_id, observed_at);

CREATE FUNCTION palito.end_physical_sensor_binding() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  UPDATE palito.device_bindings b
  SET status = 'UNBOUND', unbound_at = CURRENT_TIMESTAMP, version = version + 1
  FROM palito.devices d
  WHERE b.animal_id = NEW.id AND b.status = 'ACTIVE' AND b.device_id = d.id
    AND d.telemetry_protocol = 'palito-https-v1';
  RETURN NULL;
END;
$$;

CREATE TRIGGER end_physical_sensor_binding AFTER UPDATE OF owner_id, status ON palito.animals
FOR EACH ROW WHEN (OLD.owner_id IS DISTINCT FROM NEW.owner_id OR (OLD.status = 'ACTIVE' AND NEW.status <> 'ACTIVE'))
EXECUTE FUNCTION palito.end_physical_sensor_binding();

CREATE TRIGGER workspace_revision AFTER INSERT OR UPDATE ON palito.device_bindings
FOR EACH ROW EXECUTE FUNCTION palito.capture_workspace_revisions('care:farmer_id');

COMMIT;
