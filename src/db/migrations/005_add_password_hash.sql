ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_hash TEXT;

UPDATE users
SET password_hash = '$2b$12$1B5L5ZBKvZXChJnkPmFJK.Cdz8MDIkISfgLe5rzG0RqEoqSR3bUDy'
WHERE password_hash IS NULL;

ALTER TABLE users
  ALTER COLUMN password_hash SET NOT NULL;
