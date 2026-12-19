-- Часть 9 из 24: запускать СТРОГО по порядку
BEGIN;
SELECT set_config('app.server_write','on', true);
SELECT set_config('app.bypass_chat_guard','on', true);
INSERT INTO likes (id, post_id, user_id, created_at, updated_at, is_seed) VALUES
      ('0fafb3d3-5d97-56fb-848f-554a1f1836a0','596f5ff5-4b34-51a2-8849-70d5ae488724','6db532d6-0f75-5c21-871c-0deb8291b60e','2026-12-04T06:37:34+00:00'::timestamptz,'2026-12-04T06:37:34+00:00'::timestamptz,true),
      ('c3fae236-583c-5197-9052-42e6a57010d2','596f5ff5-4b34-51a2-8849-70d5ae488724','ed376ff9-0d43-5ab7-9187-bc6b49dded1d','2026-12-15T01:37:34+00:00'::timestamptz,'2026-12-15T01:37:34+00:00'::timestamptz,true),
      ('47fd4838-0d88-5c71-88fa-d7fe93a4365e','596f5ff5-4b34-51a2-8849-70d5ae488724','de3d9035-248b-5cde-9706-ba2dca7f01b4','2026-12-04T01:37:34+00:00'::timestamptz,'2026-12-04T01:37:34+00:00'::timestamptz,true),
      ('6f8722c9-1675-509e-8765-a8f7eebe3597','596f5ff5-4b34-51a2-8849-70d5ae488724','cf1446a8-bf80-5295-9034-911792ade526','2026-12-04T05:37:34+00:00'::timestamptz,'2026-12-04T05:37:34+00:00'::timestamptz,true),
      ('427096f1-721d-5d2d-8e69-63a0fe44f0c1','a52f1229-a117-5d40-8208-c3e446163029','b98c5162-3b87-54dc-8232-ac9243fa86c8','2026-12-03T18:37:34+00:00'::timestamptz,'2026-12-03T18:37:34+00:00'::timestamptz,true),
      ('c5daaf5c-c4c1-50fd-bed5-c862575731f9','a52f1229-a117-5d40-8208-c3e446163029','0860a250-b6fb-5672-91e5-a55c0dc54c04','2026-12-08T01:37:34+00:00'::timestamptz,'2026-12-08T01:37:34+00:00'::timestamptz,true),
      ('bfba0bfe-049b-552e-9942-2e27c4b74721','a52f1229-a117-5d40-8208-c3e446163029','6ecf8947-5080-5afd-aaff-164e659fd118','2026-12-04T14:37:34+00:00'::timestamptz,'2026-12-04T14:37:34+00:00'::timestamptz,true),
      ('640c5adf-5f96-56ff-be4a-c94ed5a68da6','a52f1229-a117-5d40-8208-c3e446163029','1985135f-dbee-5fa1-9e90-3b5ac68ef2e7','2026-12-12T17:37:34+00:00'::timestamptz,'2026-12-12T17:37:34+00:00'::timestamptz,true),
      ('ac2489be-ed33-5a0b-b1eb-33f61f175f70','a52f1229-a117-5d40-8208-c3e446163029','88a08fea-eb48-56c1-9ca7-5bf313f07053','2026-12-12T10:37:34+00:00'::timestamptz,'2026-12-12T10:37:34+00:00'::timestamptz,true),
      ('18f98ecd-b7d1-5d52-a0ca-4354ffddd7da','a52f1229-a117-5d40-8208-c3e446163029','c7409267-003f-503e-9f69-0510a58c2f45','2026-12-07T01:37:34+00:00'::timestamptz,'2026-12-07T01:37:34+00:00'::timestamptz,true),
      ('fac87ecd-9d8f-5b0a-8c80-c209f8de5dc8','a52f1229-a117-5d40-8208-c3e446163029','2589bd70-bd98-54b2-a35b-dcabb1b5fe4e','2026-12-02T14:37:34+00:00'::timestamptz,'2026-12-02T14:37:34+00:00'::timestamptz,true),
      ('b2b8fd48-e0c9-5dd8-9d30-40e35e087343','a52f1229-a117-5d40-8208-c3e446163029','239c590c-b800-5f56-91dd-bd76c834019b','2026-12-14T00:37:34+00:00'::timestamptz,'2026-12-14T00:37:34+00:00'::timestamptz,true),
      ('2d172605-7c69-5712-88de-5ed111434ca1','a52f1229-a117-5d40-8208-c3e446163029','d9057835-ab60-51e5-8b78-aa488bb7f96e','2026-12-03T22:37:34+00:00'::timestamptz,'2026-12-03T22:37:34+00:00'::timestamptz,true),
      ('f3bbad13-017f-58bd-bb06-04353aa1d32f','a52f1229-a117-5d40-8208-c3e446163029','e2568f47-5bcb-57c1-8328-31e055fe70f3','2026-12-06T17:37:34+00:00'::timestamptz,'2026-12-06T17:37:34+00:00'::timestamptz,true),
      ('da7fc147-cfd0-5523-a68d-ab69602121d7','a52f1229-a117-5d40-8208-c3e446163029','c7294f2b-2adf-5216-a66a-fcc0d2d157e5','2026-12-04T04:37:34+00:00'::timestamptz,'2026-12-04T04:37:34+00:00'::timestamptz,true),
      ('87242753-8757-566d-884e-4420bacad2d9','a52f1229-a117-5d40-8208-c3e446163029','20a33d51-ea93-59f3-818b-d5c926662148','2026-12-11T11:37:34+00:00'::timestamptz,'2026-12-11T11:37:34+00:00'::timestamptz,true) ON CONFLICT DO NOTHING;
COMMIT;
