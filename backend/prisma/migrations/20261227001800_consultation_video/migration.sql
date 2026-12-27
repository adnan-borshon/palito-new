BEGIN;

CREATE TABLE palito.consultation_video_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL REFERENCES palito.appointments(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closes_at TIMESTAMPTZ(3) NOT NULL,
  closed_at TIMESTAMPTZ(3),
  CHECK (closes_at > created_at AND (closed_at IS NULL OR closed_at >= created_at))
);
CREATE UNIQUE INDEX consultation_video_rooms_open_appointment
  ON palito.consultation_video_rooms(appointment_id) WHERE closed_at IS NULL;
CREATE INDEX consultation_video_rooms_appointment_id_idx
  ON palito.consultation_video_rooms(appointment_id);

CREATE FUNCTION palito.enqueue_video_room_closure() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF OLD.closed_at IS NOT NULL OR NEW.closed_at IS NULL
    OR (to_jsonb(NEW) - 'closed_at') IS DISTINCT FROM (to_jsonb(OLD) - 'closed_at') THEN
    RAISE EXCEPTION 'A consultation room can only be closed once' USING ERRCODE = '23514';
  END IF;
  INSERT INTO palito.outbox_events(topic, dedupe_key, aggregate_kind, aggregate_id, payload)
  VALUES ('CONSULTATION_VIDEO_CLOSED', 'consultation-video-closed:' || NEW.id,
    'consultation_video_room', NEW.id, '{}'::jsonb);
  RETURN NEW;
END;
$$;

CREATE FUNCTION palito.close_appointment_video_rooms() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_TABLE_NAME = 'care_grants' THEN
    IF NEW.revoked_at IS NULL THEN RETURN NEW; END IF;
    UPDATE palito.consultation_video_rooms SET closed_at = clock_timestamp()
      WHERE appointment_id = NEW.appointment_id AND closed_at IS NULL;
  ELSE
    IF NEW.status IN ('ACCEPTED','IN_PROGRESS') AND NEW.mode = 'video'
      AND NEW.starts_at = OLD.starts_at AND NEW.ends_at = OLD.ends_at THEN RETURN NEW; END IF;
    UPDATE palito.consultation_video_rooms SET closed_at = clock_timestamp()
      WHERE appointment_id = NEW.id AND closed_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER enqueue_video_room_closure AFTER UPDATE ON palito.consultation_video_rooms
FOR EACH ROW EXECUTE FUNCTION palito.enqueue_video_room_closure();
CREATE TRIGGER retain_video_room_history BEFORE DELETE ON palito.consultation_video_rooms
FOR EACH ROW EXECUTE FUNCTION palito.reject_history_change();
CREATE TRIGGER close_video_on_appointment_change
AFTER UPDATE OF status, mode, starts_at, ends_at ON palito.appointments
FOR EACH ROW EXECUTE FUNCTION palito.close_appointment_video_rooms();
CREATE TRIGGER close_video_on_consent_withdrawal AFTER UPDATE OF revoked_at ON palito.care_grants
FOR EACH ROW EXECUTE FUNCTION palito.close_appointment_video_rooms();
REVOKE EXECUTE ON FUNCTION palito.enqueue_video_room_closure(), palito.close_appointment_video_rooms()
FROM PUBLIC, palito_runtime;
GRANT SELECT, INSERT ON palito.consultation_video_rooms TO palito_runtime;
GRANT UPDATE (closed_at) ON palito.consultation_video_rooms TO palito_runtime;

COMMIT;
