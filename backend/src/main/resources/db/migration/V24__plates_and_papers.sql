-- The type plate and a printed data sheet are sources like any other, and they have no web address. Whoever had
-- to paste one could only invent it. It is an empty text and not NULL, because the program before this one cannot read NULL here.
ALTER TABLE battery_model_source DROP CONSTRAINT battery_model_source_source_url_check;
ALTER TABLE battery_model_source ADD CONSTRAINT battery_model_source_source_url_check CHECK (source_url = '' OR source_url ~ '^https?://');
