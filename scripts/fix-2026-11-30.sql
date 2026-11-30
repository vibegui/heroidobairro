-- Merge Brazilian mobiles stored without the 9th digit into their 13-digit key (src/tyxter.ts contactKey).
-- 29/nov: the wa.me first message came as +55DD8XXXXXXX and the rest as +55DD98XXXXXXX, so 7 people were
-- two contacts each, with two Builders Day promos (+10 twice). One more (+556299928732) only ever wrote
-- without the 9: it moves to the new key too, or its next message would be a new contact with a new promo.
--
-- Run AFTER deploying the PR (the new code writes the 13-digit key):
--   bunx wrangler d1 execute builders-day-2026 --remote --file scripts/fix-2026-11-30.sql
-- Idempotent: once merged, no row matches "old" any more. Checked by test/fix-sql.test.ts.
--
-- old(x): +55 DD then 8 digits starting 6-9 (a mobile without the 9th digit)
-- new(x): '+55' || DD || '9' || the 8 digits

CREATE TABLE IF NOT EXISTS wa_ids (contact TEXT PRIMARY KEY, wa_id TEXT NOT NULL);

-- Replies keep going to the id the contact last wrote from (only the ones with no 13-digit twin wrote last from the old id).
INSERT OR IGNORE INTO wa_ids (contact, wa_id)
SELECT '+55' || substr(phone, 4, 2) || '9' || substr(phone, 6), phone FROM contacts
WHERE phone LIKE '+55%' AND length(phone) = 13 AND substr(phone, 6, 1) IN ('6','7','8','9')
  AND NOT EXISTS (SELECT 1 FROM contacts t WHERE t.phone = '+55' || substr(contacts.phone, 4, 2) || '9' || substr(contacts.phone, 6));

-- The duplicate promo: drop the old id's when the 13-digit twin already got one.
DELETE FROM credits
WHERE reason = 'promo_builders_day'
  AND contact LIKE '+55%' AND length(contact) = 13 AND substr(contact, 6, 1) IN ('6','7','8','9')
  AND EXISTS (SELECT 1 FROM credits t WHERE t.reason = 'promo_builders_day' AND t.contact = '+55' || substr(credits.contact, 4, 2) || '9' || substr(credits.contact, 6));

-- A promo that stays moves its ref too (credits_once is unique on (reason, ref): grantPromo uses the new key as ref).
UPDATE credits SET ref = '+55' || substr(contact, 4, 2) || '9' || substr(contact, 6)
WHERE reason = 'promo_builders_day' AND ref = contact
  AND contact LIKE '+55%' AND length(contact) = 13 AND substr(contact, 6, 1) IN ('6','7','8','9');

UPDATE credits SET contact = '+55' || substr(contact, 4, 2) || '9' || substr(contact, 6)
WHERE contact LIKE '+55%' AND length(contact) = 13 AND substr(contact, 6, 1) IN ('6','7','8','9');

UPDATE messages SET contact = '+55' || substr(contact, 4, 2) || '9' || substr(contact, 6)
WHERE contact LIKE '+55%' AND length(contact) = 13 AND substr(contact, 6, 1) IN ('6','7','8','9');

UPDATE payments SET contact = '+55' || substr(contact, 4, 2) || '9' || substr(contact, 6)
WHERE contact LIKE '+55%' AND length(contact) = 13 AND substr(contact, 6, 1) IN ('6','7','8','9');

-- deals: UNIQUE (contact, slug); the twin's deal wins on a clash.
UPDATE OR IGNORE deals SET contact = '+55' || substr(contact, 4, 2) || '9' || substr(contact, 6)
WHERE contact LIKE '+55%' AND length(contact) = 13 AND substr(contact, 6, 1) IN ('6','7','8','9');
DELETE FROM deals WHERE contact LIKE '+55%' AND length(contact) = 13 AND substr(contact, 6, 1) IN ('6','7','8','9');

-- nearby: one row per contact; the twin's (newer) list wins.
UPDATE OR IGNORE nearby SET contact = '+55' || substr(contact, 4, 2) || '9' || substr(contact, 6)
WHERE contact LIKE '+55%' AND length(contact) = 13 AND substr(contact, 6, 1) IN ('6','7','8','9');
DELETE FROM nearby WHERE contact LIKE '+55%' AND length(contact) = 13 AND substr(contact, 6, 1) IN ('6','7','8','9');

-- contacts: keep one row, the newest last_at and whichever name we have.
INSERT INTO contacts (phone, name, last_at)
SELECT '+55' || substr(phone, 4, 2) || '9' || substr(phone, 6), name, last_at FROM contacts
WHERE phone LIKE '+55%' AND length(phone) = 13 AND substr(phone, 6, 1) IN ('6','7','8','9')
ON CONFLICT(phone) DO UPDATE SET name = COALESCE(contacts.name, excluded.name), last_at = MAX(contacts.last_at, excluded.last_at);
DELETE FROM contacts WHERE phone LIKE '+55%' AND length(phone) = 13 AND substr(phone, 6, 1) IN ('6','7','8','9');
