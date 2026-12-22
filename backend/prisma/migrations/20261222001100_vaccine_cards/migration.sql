CREATE TABLE palito.vaccine_entries (
  record_id uuid PRIMARY KEY,
  animal_id uuid NOT NULL,
  vaccine text NOT NULL CHECK (length(btrim(vaccine)) BETWEEN 1 AND 120),
  administered_on date,
  next_due timestamptz,
  CHECK (administered_on IS NOT NULL OR next_due IS NOT NULL),
  FOREIGN KEY (record_id, animal_id) REFERENCES palito.health_records(id, animal_id)
);
CREATE INDEX vaccine_history ON palito.vaccine_entries(animal_id, vaccine, next_due);
GRANT SELECT, INSERT ON palito.vaccine_entries TO palito_runtime;
