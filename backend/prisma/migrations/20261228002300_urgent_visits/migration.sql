BEGIN;

-- Existing appointments retain their original, ordinary priority.
ALTER TABLE palito.appointments
  ADD COLUMN urgent BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT urgent_visit_slot CHECK (
    NOT urgent OR (mode = 'visit' AND slot_id IS NOT NULL)
  );

CREATE INDEX vet_slots_status_starts_at_id_idx
  ON palito.vet_slots(status, starts_at, id);

COMMIT;
