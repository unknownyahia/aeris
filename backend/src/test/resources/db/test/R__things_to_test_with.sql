-- A kind of drone with one place for a battery and four for motors, two types of parts, and three loose parts. Only tests
-- use them. The demo has drones and batteries of its own.
INSERT INTO product_model (id, code, name, active, created_at) VALUES ('0199b3d1-0000-7000-8000-000000000001', 'TEST-DRONE', 'Test drone', true, '2026-12-22T00:00:00Z') ON CONFLICT DO NOTHING;
INSERT INTO product_slot_definition (product_model_id, slot_code, display_name, expected_category, mandatory) VALUES
    ('0199b3d1-0000-7000-8000-000000000001', 'BATTERY_PRIMARY', 'Primary Battery', 'BATTERY', true),
    ('0199b3d1-0000-7000-8000-000000000001', 'MOTOR-01', 'Motor 1', 'MOTOR', false),
    ('0199b3d1-0000-7000-8000-000000000001', 'MOTOR-02', 'Motor 2', 'MOTOR', false),
    ('0199b3d1-0000-7000-8000-000000000001', 'MOTOR-03', 'Motor 3', 'MOTOR', false),
    ('0199b3d1-0000-7000-8000-000000000001', 'MOTOR-04', 'Motor 4', 'MOTOR', false) ON CONFLICT DO NOTHING;
INSERT INTO component_type (id, type_code, name, category, manufacturer) VALUES
    ('0199b3d1-0000-7000-8000-000000000101', 'TEST-BATTERY', 'Test battery', 'BATTERY', 'Nobody'),
    ('0199b3d1-0000-7000-8000-000000000102', 'TEST-MOTOR', 'Test motor', 'MOTOR', 'Nobody') ON CONFLICT DO NOTHING;
INSERT INTO component_instance (id, public_code, component_type_id, serial_number, status, created_at) VALUES
    ('0199b3d1-0000-7000-8000-000000000201', 'BAT-001', '0199b3d1-0000-7000-8000-000000000101', 'BAT-SN-001', 'AVAILABLE', '2026-01-02T00:00:00Z'),
    ('0199b3d1-0000-7000-8000-000000000202', 'BAT-002', '0199b3d1-0000-7000-8000-000000000101', 'BAT-SN-002', 'AVAILABLE', '2026-01-02T00:00:00Z'),
    ('0199b3d1-0000-7000-8000-000000000203', 'MOTOR-001', '0199b3d1-0000-7000-8000-000000000102', 'MOTOR-SN-001', 'AVAILABLE', '2026-01-02T00:00:00Z') ON CONFLICT DO NOTHING;
