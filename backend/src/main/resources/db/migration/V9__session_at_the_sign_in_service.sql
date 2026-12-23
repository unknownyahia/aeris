-- Each session of the website knows its session at the sign-in service, so signing out there
-- ends exactly this one, and the phone in the pocket stays signed in.
ALTER TABLE web.session ADD COLUMN sign_in_session varchar(255);
CREATE INDEX ix_session_at_service ON web.session (issuer, sign_in_session);
