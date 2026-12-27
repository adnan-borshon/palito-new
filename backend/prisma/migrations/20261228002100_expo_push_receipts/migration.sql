BEGIN;

ALTER TABLE palito.push_devices
  ADD COLUMN registration_id UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN project_id UUID;
CREATE UNIQUE INDEX push_devices_registration_id_key ON palito.push_devices(registration_id);

ALTER TABLE palito.push_tickets
  ALTER COLUMN ticket DROP NOT NULL,
  ADD COLUMN registration_id UUID,
  ADD COLUMN project_id UUID,
  ADD COLUMN receipt_status VARCHAR(20) NOT NULL DEFAULT 'UNTRACKED',
  ADD COLUMN receipt_error VARCHAR(48),
  ADD COLUMN sent_at TIMESTAMPTZ(3),
  ADD COLUMN next_receipt_at TIMESTAMPTZ(3),
  ADD COLUMN receipt_checked_at TIMESTAMPTZ(3),
  ADD CONSTRAINT push_receipt_state CHECK (
    (receipt_status = 'UNTRACKED' AND ticket IS NOT NULL AND registration_id IS NULL AND project_id IS NULL
      AND sent_at IS NULL AND next_receipt_at IS NULL AND receipt_checked_at IS NULL AND receipt_error IS NULL) OR
    (registration_id IS NOT NULL AND sent_at IS NOT NULL AND (
      (receipt_status = 'PENDING' AND ticket IS NOT NULL AND next_receipt_at IS NOT NULL
        AND receipt_checked_at IS NULL AND receipt_error IS NULL) OR
      (receipt_status IN ('HANDED_OFF', 'EXPIRED') AND ticket IS NOT NULL AND next_receipt_at IS NULL
        AND receipt_checked_at IS NOT NULL AND receipt_error IS NULL) OR
      (receipt_status = 'REJECTED' AND next_receipt_at IS NULL AND receipt_checked_at IS NOT NULL AND receipt_error IS NOT NULL)
    ))
  );

CREATE INDEX push_receipts_due ON palito.push_tickets(project_id, next_receipt_at)
  WHERE receipt_status = 'PENDING';
CREATE INDEX push_receipts_recent ON palito.push_tickets(project_id, sent_at) WHERE sent_at IS NOT NULL;
GRANT UPDATE(receipt_status, receipt_error, next_receipt_at, receipt_checked_at) ON palito.push_tickets TO palito_runtime;

COMMIT;
