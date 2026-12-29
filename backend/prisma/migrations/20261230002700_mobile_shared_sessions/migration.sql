BEGIN;

ALTER TABLE palito.web_sessions
  DROP CONSTRAINT IF EXISTS web_sessions_session_mode_check;

ALTER TABLE palito.web_sessions
  ADD CONSTRAINT web_sessions_session_mode_check
  CHECK (session_mode IN ('FIREBASE', 'SERVER_OTP', 'MOBILE_STAFF_MFA'));

COMMIT;
