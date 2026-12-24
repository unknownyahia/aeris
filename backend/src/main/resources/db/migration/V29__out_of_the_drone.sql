-- A battery that has to leave its drone is somebody's work until it is out. So there is one more kind of to-do.
ALTER TABLE work_item DROP CONSTRAINT work_item_kind_check;
ALTER TABLE work_item ADD CONSTRAINT work_item_kind_check
    CHECK (kind IN ('DECISION_NEEDED', 'TAKE_OUT', 'IDENTITY_DISPUTED', 'FILE_BLOCKED', 'SAME_SLIP', 'TEST_DUE', 'OUTCOME_MISSING'));
