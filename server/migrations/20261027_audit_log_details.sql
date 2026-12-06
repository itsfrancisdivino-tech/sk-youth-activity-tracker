-- Add human-readable targets and structured, non-secret audit context.
-- Run once against the SK Tracker database before deploying this version.
ALTER TABLE AuditLog
    ADD COLUMN Target_Label VARCHAR(255) NULL AFTER Entity_ID,
    ADD COLUMN Details JSON NULL AFTER Target_Label;