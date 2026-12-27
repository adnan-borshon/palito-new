BEGIN;

ALTER TABLE palito.private_files
  ADD COLUMN object_key VARCHAR(80),
  ADD COLUMN object_store CHAR(64);

-- Preserve previously published SQL files and replace only the original byte representation check.
DO $$
DECLARE bytes_constraint text;
BEGIN
  SELECT conname INTO STRICT bytes_constraint
  FROM pg_constraint
  WHERE conrelid = 'palito.private_files'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%octet_length(bytes)%';
  EXECUTE format('ALTER TABLE palito.private_files DROP CONSTRAINT %I', bytes_constraint);
END;
$$;

ALTER TABLE palito.private_files ADD CONSTRAINT private_files_content_location CHECK (
  (object_key IS NULL AND object_store IS NULL AND (
    (status = 'PENDING' AND bytes IS NULL AND sha256 IS NULL) OR
    (status IN ('QUARANTINED', 'READY') AND bytes IS NOT NULL AND octet_length(bytes) <= 4194304
      AND sha256 IS NOT NULL AND sha256 ~ '^[a-f0-9]{64}$')
  )) OR
  (status = 'READY' AND bytes IS NULL AND sha256 IS NOT NULL AND sha256 ~ '^[a-f0-9]{64}$'
    AND object_key IS NOT NULL AND object_key = 'palito/private/v1/' || id::text || '.png'
    AND object_store IS NOT NULL AND object_store ~ '^[a-f0-9]{64}$')
);

CREATE INDEX private_files_inline_backfill ON palito.private_files(created_at, id)
WHERE status = 'READY' AND object_key IS NULL;

CREATE OR REPLACE FUNCTION palito.check_private_file_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.animal_id,NEW.uploader_id,NEW.owner_at_upload_id,NEW.purpose,NEW.content_type,NEW.declared_bytes,NEW.expires_at,NEW.created_at)
   IS DISTINCT FROM
   (OLD.id,OLD.animal_id,OLD.uploader_id,OLD.owner_at_upload_id,OLD.purpose,OLD.content_type,OLD.declared_bytes,OLD.expires_at,OLD.created_at)
 OR NOT (
   (OLD.status='PENDING' AND NEW.status='QUARANTINED') OR
   (OLD.status='QUARANTINED' AND NEW.status='READY' AND NEW.bytes IS NOT DISTINCT FROM OLD.bytes
     AND NEW.sha256 IS NOT DISTINCT FROM OLD.sha256 AND NEW.object_key IS NULL) OR
   (OLD.status='READY' AND NEW.status='READY' AND OLD.bytes IS NOT NULL AND OLD.object_key IS NULL
     AND NEW.bytes IS NULL AND NEW.object_key IS NOT NULL AND NEW.sha256 IS NOT DISTINCT FROM OLD.sha256)
 ) THEN
   RAISE EXCEPTION 'Private file identity and finalized content are immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;

COMMIT;
