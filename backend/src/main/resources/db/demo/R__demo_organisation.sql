-- Made-up organisations with made-up people: a drone operator with one person per role, a repair shop with its owner, and
-- a company that buys used batteries. Demo mode and tests only. They joined 347 days before the first start.
-- The accounts of these people are in the sign-in service, made by "aeris start" (tools/lib/private.mjs).
INSERT INTO organisation (id, name, kind, country_code, demo, created_at) VALUES
    ('0a000000-0000-7000-8000-000000000001', 'Doha Agri Drones', 'OPERATOR', 'QA', true, date_trunc('day', now()) - interval '347 days'),
    ('0a000000-0000-7000-8000-000000000002', 'Al Wakra Drone Repair', 'REPAIR_SHOP', 'QA', true, date_trunc('day', now()) - interval '347 days'),
    ('0a000000-0000-7000-8000-000000000003', 'Sidra Solar Storage', 'OPERATOR', 'QA', true, date_trunc('day', now()) - interval '347 days')
ON CONFLICT DO NOTHING;
INSERT INTO person (id, issuer, subject, display_name, email) VALUES
    ('0a000000-0000-7000-8000-0000000000a1', '${demo_issuer}', '0a000000-0000-4000-8000-0000000000a1', 'Khalid Al-Marri', 'khalid@demo.invalid'),
    ('0a000000-0000-7000-8000-0000000000a2', '${demo_issuer}', '0a000000-0000-4000-8000-0000000000a2', 'Noor Al-Ali', 'noor@demo.invalid'),
    ('0a000000-0000-7000-8000-0000000000a3', '${demo_issuer}', '0a000000-0000-4000-8000-0000000000a3', 'Sami Haddad', 'sami@demo.invalid'),
    ('0a000000-0000-7000-8000-0000000000a4', '${demo_issuer}', '0a000000-0000-4000-8000-0000000000a4', 'Layla Mansour', 'layla@demo.invalid'),
    ('0a000000-0000-7000-8000-0000000000a5', '${demo_issuer}', '0a000000-0000-4000-8000-0000000000a5', 'Omar Farouk', 'omar@demo.invalid'),
    ('0a000000-0000-7000-8000-0000000000a6', '${demo_issuer}', '0a000000-0000-4000-8000-0000000000a6', 'Hana Saleh', 'hana@demo.invalid')
ON CONFLICT DO NOTHING;
INSERT INTO membership (id, organisation_id, person_id, role, granted_at, granted_by)
SELECT m.id::uuid, o.id, m.person::uuid, m.role, o.created_at, CASE WHEN m.role <> 'OWNER' THEN '0a000000-0000-7000-8000-0000000000a1'::uuid END FROM (VALUES
    ('0a000000-0000-7000-8000-0000000001a1', '0a000000-0000-7000-8000-000000000001', '0a000000-0000-7000-8000-0000000000a1', 'OWNER'),
    ('0a000000-0000-7000-8000-0000000001a2', '0a000000-0000-7000-8000-000000000001', '0a000000-0000-7000-8000-0000000000a2', 'FLEET_MANAGER'),
    ('0a000000-0000-7000-8000-0000000001a3', '0a000000-0000-7000-8000-000000000001', '0a000000-0000-7000-8000-0000000000a3', 'TECHNICIAN'),
    ('0a000000-0000-7000-8000-0000000001a4', '0a000000-0000-7000-8000-000000000001', '0a000000-0000-7000-8000-0000000000a4', 'ASSESSOR'),
    ('0a000000-0000-7000-8000-0000000001a5', '0a000000-0000-7000-8000-000000000001', '0a000000-0000-7000-8000-0000000000a5', 'AUDITOR'),
    ('0a000000-0000-7000-8000-0000000001a6', '0a000000-0000-7000-8000-000000000002', '0a000000-0000-7000-8000-0000000000a6', 'OWNER')
) AS m (id, organisation, person, role) JOIN organisation o ON o.id = m.organisation::uuid
ON CONFLICT DO NOTHING;
SELECT give_unowned_assets_to('0a000000-0000-7000-8000-000000000001');
