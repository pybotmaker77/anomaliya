-- Часть 17 из 24: запускать СТРОГО по порядку
BEGIN;
SELECT set_config('app.server_write','on', true);
SELECT set_config('app.bypass_chat_guard','on', true);
INSERT INTO likes (id, post_id, user_id, created_at, updated_at, is_seed) VALUES
      ('3381f75d-a565-51a5-8ee0-cf75fceed5e4','3e8650c3-6210-554a-915c-388ee92c3c58','2589bd70-bd98-54b2-a35b-dcabb1b5fe4e','2026-12-06T16:37:34+00:00'::timestamptz,'2026-12-06T16:37:34+00:00'::timestamptz,true),
      ('eb8eb055-1f59-5fc6-9ff9-1d41d29beb40','3e8650c3-6210-554a-915c-388ee92c3c58','6fa28fa6-7da9-5477-adf7-1ff6e6edd740','2026-12-15T09:37:34+00:00'::timestamptz,'2026-12-15T09:37:34+00:00'::timestamptz,true),
      ('01069466-89ab-5c28-bdb6-bd36448c797e','3e8650c3-6210-554a-915c-388ee92c3c58','de3d9035-248b-5cde-9706-ba2dca7f01b4','2026-12-12T10:37:34+00:00'::timestamptz,'2026-12-12T10:37:34+00:00'::timestamptz,true),
      ('7752a69d-6891-5057-8830-680beeb05dfd','3e8650c3-6210-554a-915c-388ee92c3c58','88a08fea-eb48-56c1-9ca7-5bf313f07053','2026-12-05T18:37:34+00:00'::timestamptz,'2026-12-05T18:37:34+00:00'::timestamptz,true),
      ('1e77561b-923d-598f-9827-ef22f4bf020e','3e8650c3-6210-554a-915c-388ee92c3c58','fd1c73ec-a8d2-5074-9c65-6eb63531559b','2026-12-05T10:37:34+00:00'::timestamptz,'2026-12-05T10:37:34+00:00'::timestamptz,true),
      ('f07893da-7394-5d13-b69f-c5809df4dd35','3e8650c3-6210-554a-915c-388ee92c3c58','a603b221-b191-5b15-9cc2-9281cbf1387c','2026-12-11T21:37:34+00:00'::timestamptz,'2026-12-11T21:37:34+00:00'::timestamptz,true),
      ('d05d3971-1c70-591f-ac98-691a5e095365','3e8650c3-6210-554a-915c-388ee92c3c58','dd879f4c-bf6f-588b-b5e8-84795260a319','2026-12-06T20:37:34+00:00'::timestamptz,'2026-12-06T20:37:34+00:00'::timestamptz,true),
      ('dda548d6-002d-5e91-a59d-f41314db0000','3e8650c3-6210-554a-915c-388ee92c3c58','20a33d51-ea93-59f3-818b-d5c926662148','2026-12-12T20:37:34+00:00'::timestamptz,'2026-12-12T20:37:34+00:00'::timestamptz,true),
      ('a4630e3e-4b15-5078-9b5f-0f6861ef7bc9','3e8650c3-6210-554a-915c-388ee92c3c58','a8de923c-b7f6-58ce-ac83-d61abc33027e','2026-12-08T08:37:34+00:00'::timestamptz,'2026-12-08T08:37:34+00:00'::timestamptz,true),
      ('6a23095a-a6b9-5390-aef9-0f8260e28561','3e8650c3-6210-554a-915c-388ee92c3c58','127cd74b-5519-59bd-b9f5-44899abbd301','2026-12-07T13:37:34+00:00'::timestamptz,'2026-12-07T13:37:34+00:00'::timestamptz,true),
      ('ebc9f1d6-d3c3-57da-964a-8faf9dd22891','8db9e3b5-ff22-563b-9742-7fc3bd66bfd4','23bd3676-2fd9-5dae-98f7-6af9304da10d','2026-12-05T18:37:34+00:00'::timestamptz,'2026-12-05T18:37:34+00:00'::timestamptz,true),
      ('89a4ec4e-0878-5a56-b69d-bbef0203a0b4','8db9e3b5-ff22-563b-9742-7fc3bd66bfd4','f9952d2e-79f6-596a-9f2d-5d8dd05a4715','2026-12-14T01:37:34+00:00'::timestamptz,'2026-12-14T01:37:34+00:00'::timestamptz,true),
      ('30963864-5e1d-525e-a49f-e3639da0d2ac','8db9e3b5-ff22-563b-9742-7fc3bd66bfd4','5d29612a-f1b1-5cda-87a3-46613302e84f','2026-12-11T19:37:34+00:00'::timestamptz,'2026-12-11T19:37:34+00:00'::timestamptz,true),
      ('da3bbdcd-41e7-5ea8-b500-ae192a84b42b','8db9e3b5-ff22-563b-9742-7fc3bd66bfd4','b51b518e-a016-5874-b54e-096bf62d9ae5','2026-12-10T17:37:34+00:00'::timestamptz,'2026-12-10T17:37:34+00:00'::timestamptz,true),
      ('979156d3-7401-5841-afe4-068bca7240e4','8db9e3b5-ff22-563b-9742-7fc3bd66bfd4','cebcf23d-96ed-5ee4-9dbe-b507be71c775','2026-12-04T03:37:34+00:00'::timestamptz,'2026-12-04T03:37:34+00:00'::timestamptz,true),
      ('d84988c7-b0ae-5350-94d3-c0c6a4b50fa8','8db9e3b5-ff22-563b-9742-7fc3bd66bfd4','0b9dc9e8-5d0f-5fc7-875d-666e1af48336','2026-12-13T13:37:34+00:00'::timestamptz,'2026-12-13T13:37:34+00:00'::timestamptz,true) ON CONFLICT DO NOTHING;
COMMIT;
