BEGIN;

GRANT INSERT ON palito.otp_challenges TO palito_runtime;
GRANT INSERT ON palito.staff_totp_factors TO palito_runtime;
GRANT INSERT ON palito.ai_chat_threads TO palito_runtime;
GRANT INSERT ON palito.ai_chat_messages TO palito_runtime;

COMMIT;
