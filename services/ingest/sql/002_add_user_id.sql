-- Migration: Add user_id column for persistent visitor tracking.
-- Run this if upgrading from a schema that didn't have user_id.
-- For fresh installs, 001_events.sql already includes user_id.

ALTER TABLE sehmat_events ADD COLUMN IF NOT EXISTS user_id String DEFAULT '' AFTER session_id;
