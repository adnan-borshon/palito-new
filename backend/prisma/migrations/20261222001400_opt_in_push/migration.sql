BEGIN;
CREATE TABLE palito.push_devices(
 token text PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES palito.users(id),
 spoken boolean NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_recipient ON palito.push_devices(user_id);
CREATE TABLE palito.push_tickets(
 event_id uuid NOT NULL REFERENCES palito.outbox_events(id),
 device_hash text NOT NULL,
 ticket text NOT NULL,
 PRIMARY KEY(event_id,device_hash)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON palito.push_devices TO palito_runtime;
GRANT SELECT,INSERT ON palito.push_tickets TO palito_runtime;
COMMIT;
