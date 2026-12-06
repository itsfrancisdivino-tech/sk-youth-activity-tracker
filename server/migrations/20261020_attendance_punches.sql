-- Separate check-in and check-out timestamps for each youth on each activity day.
ALTER TABLE Attendance
    ADD COLUMN Time_In_At DATETIME NULL,
    ADD COLUMN Time_Out_At DATETIME NULL,
    ADD COLUMN Time_In_Method VARCHAR(30) NULL,
    ADD COLUMN Time_Out_Method VARCHAR(30) NULL,
    ADD COLUMN Correction_Reason TEXT NULL;

-- Preserve existing attendance as a historical check-in where its timestamp is known.
UPDATE Attendance
SET Time_In_At = Timestamp,
    Time_In_Method = COALESCE(Entry_Method, 'Historical')
WHERE Time_In_At IS NULL AND Status IN ('Present', 'Late') AND Timestamp IS NOT NULL;
