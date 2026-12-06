-- Multi-day activities with one attendance record per youth per activity day.
-- Run once against the SK Tracker database before starting the updated app.
ALTER TABLE Activity ADD COLUMN Activity_End_Date DATE NULL AFTER Activity_Date, ADD COLUMN Schedule_Mode VARCHAR(20) NOT NULL DEFAULT 'same' AFTER End_Time;
UPDATE Activity SET Activity_End_Date = Activity_Date WHERE Activity_End_Date IS NULL;
ALTER TABLE Activity MODIFY Activity_End_Date DATE NOT NULL;
CREATE TABLE ActivityDaySchedule (
    Activity_ID INT NOT NULL,
    Session_Date DATE NOT NULL,
    Start_Time TIME NOT NULL,
    End_Time TIME NOT NULL,
    PRIMARY KEY (Activity_ID, Session_Date),
    CONSTRAINT fk_activity_day_schedule_activity FOREIGN KEY (Activity_ID) REFERENCES Activity(Activity_ID) ON DELETE CASCADE
);
INSERT INTO ActivityDaySchedule (Activity_ID, Session_Date, Start_Time, End_Time) SELECT Activity_ID, Activity_Date, Start_Time, End_Time FROM Activity;
ALTER TABLE Attendance ADD COLUMN Attendance_Date DATE NULL AFTER Activity_ID;
UPDATE Attendance att JOIN Activity a ON a.Activity_ID = att.Activity_ID SET att.Attendance_Date = a.Activity_Date WHERE att.Attendance_Date IS NULL;
ALTER TABLE Attendance MODIFY Attendance_Date DATE NOT NULL;
-- Drop prior unique keys on (Activity_ID, User_ID), replacing with a daily key.
DROP PROCEDURE IF EXISTS migrate_attendance_daily_key;
DELIMITER $$
CREATE PROCEDURE migrate_attendance_daily_key()
BEGIN
    DECLARE done INT DEFAULT FALSE;
    DECLARE idx VARCHAR(64);
    DECLARE cur CURSOR FOR SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Attendance' AND NON_UNIQUE = 0 AND INDEX_NAME <> 'PRIMARY' GROUP BY INDEX_NAME HAVING SUM(COLUMN_NAME = 'Activity_ID') > 0 AND SUM(COLUMN_NAME = 'User_ID') > 0;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;
    OPEN cur;
    drop_loop: LOOP
        FETCH cur INTO idx;
        IF done THEN LEAVE drop_loop; END IF;
        SET @drop_sql = CONCAT('ALTER TABLE Attendance DROP INDEX `', REPLACE(idx, '`', '``'), '`');
        PREPARE stmt FROM @drop_sql;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END LOOP;
    CLOSE cur;
END$$
DELIMITER ;
CALL migrate_attendance_daily_key();
DROP PROCEDURE migrate_attendance_daily_key;
ALTER TABLE Attendance ADD UNIQUE KEY uq_attendance_activity_youth_date (Activity_ID, User_ID, Attendance_Date);
