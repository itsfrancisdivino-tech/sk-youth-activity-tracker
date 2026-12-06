-- Optional activity banner image path managed by the application.
ALTER TABLE Activity
    ADD COLUMN Banner_Path VARCHAR(255) NULL AFTER Venue;
