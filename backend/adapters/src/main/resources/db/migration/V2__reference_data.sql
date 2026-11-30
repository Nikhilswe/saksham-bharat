-- Departments and routing rules for local testing and the Delhi pilot (rules-first routing).
-- The pilot city's real department list replaces these through a later migration.
insert into departments (id, name, portal) values
    ('mcd-electrical',   'Municipal Corporation — Electrical',   'cpgrams'),
    ('jal-board',        'Jal Board',                            'cpgrams'),
    ('mcd-sanitation',   'Municipal Corporation — Sanitation',   'cpgrams'),
    ('pwd-roads',        'Public Works Department — Roads',      'cpgrams'),
    ('mcd-horticulture', 'Municipal Corporation — Horticulture', 'cpgrams'),
    ('mcd-general',      'Municipal Corporation — General',      'cpgrams');

insert into routing_rules (city, category, department_id) values
    ('delhi', 'streetlight',     'mcd-electrical'),
    ('delhi', 'electricity',     'mcd-electrical'),
    ('delhi', 'water_supply',    'jal-board'),
    ('delhi', 'sewage_drainage', 'jal-board'),
    ('delhi', 'garbage',         'mcd-sanitation'),
    ('delhi', 'public_toilets',  'mcd-sanitation'),
    ('delhi', 'roads',           'pwd-roads'),
    ('delhi', 'parks_trees',     'mcd-horticulture'),
    ('delhi', 'stray_animals',   'mcd-general'),
    ('delhi', 'encroachment',    'mcd-general'),
    ('delhi', 'noise',           'mcd-general'),
    ('delhi', 'other',           'mcd-general');
