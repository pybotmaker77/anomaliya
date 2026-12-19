-- Часть 11 из 24: запускать СТРОГО по порядку
BEGIN;
SELECT set_config('app.server_write','on', true);
SELECT set_config('app.bypass_chat_guard','on', true);
INSERT INTO likes (id, post_id, user_id, created_at, updated_at, is_seed) VALUES
      ('a82fc45e-ec8c-58ad-aeb8-5e48cc89874d','63536d65-df2e-5789-9731-ae6364bcdc3f','f5fb440c-43d4-535a-824b-fdfeb5f7e2fa','2026-12-04T09:37:34+00:00'::timestamptz,'2026-12-04T09:37:34+00:00'::timestamptz,true),
      ('5674c073-b162-5e71-ba8f-86a137d9320e','63536d65-df2e-5789-9731-ae6364bcdc3f','ec91d01f-8541-5515-b37d-6ef1a7ba1db3','2026-12-07T04:37:34+00:00'::timestamptz,'2026-12-07T04:37:34+00:00'::timestamptz,true),
      ('daee9d7b-d473-50e8-82d1-56dd718492b3','63536d65-df2e-5789-9731-ae6364bcdc3f','23bd3676-2fd9-5dae-98f7-6af9304da10d','2026-12-04T10:37:34+00:00'::timestamptz,'2026-12-04T10:37:34+00:00'::timestamptz,true),
      ('5b293a46-33b8-5709-ac08-01f80ee41958','63536d65-df2e-5789-9731-ae6364bcdc3f','8a60fb04-f610-5ab1-9e36-1931718cd140','2026-12-09T20:37:34+00:00'::timestamptz,'2026-12-09T20:37:34+00:00'::timestamptz,true),
      ('9d408c92-5405-5cd3-8632-6f9dff3697ad','63536d65-df2e-5789-9731-ae6364bcdc3f','c3b9f0de-18ad-5f84-b38a-f3acd80ccf52','2026-12-04T21:37:34+00:00'::timestamptz,'2026-12-04T21:37:34+00:00'::timestamptz,true),
      ('e8678038-89e3-5b0f-b4d7-f18fc8632fea','05031d37-794b-511c-8f09-524d906372e3','2a309507-d584-5f4f-9b63-77b4b0aa870d','2026-12-08T10:37:34+00:00'::timestamptz,'2026-12-08T10:37:34+00:00'::timestamptz,true),
      ('4862253e-8ee2-547b-9fa8-cf9b1f8f890f','05031d37-794b-511c-8f09-524d906372e3','ec91d01f-8541-5515-b37d-6ef1a7ba1db3','2026-12-02T11:37:34+00:00'::timestamptz,'2026-12-02T11:37:34+00:00'::timestamptz,true),
      ('208c9836-5d68-5417-89f3-d3fa0d976f33','05031d37-794b-511c-8f09-524d906372e3','8a60fb04-f610-5ab1-9e36-1931718cd140','2026-12-14T18:37:34+00:00'::timestamptz,'2026-12-14T18:37:34+00:00'::timestamptz,true),
      ('10b12bf1-3f83-5fe1-9246-f6c2ef1a3087','05031d37-794b-511c-8f09-524d906372e3','44950d57-9f9f-5288-accb-83de4631533a','2026-12-03T23:37:34+00:00'::timestamptz,'2026-12-03T23:37:34+00:00'::timestamptz,true),
      ('0f3a09d8-254c-5f58-9e52-636f689531a1','05031d37-794b-511c-8f09-524d906372e3','9e6fb879-98a8-55dd-8be7-d25b2c8452ed','2026-12-08T21:37:34+00:00'::timestamptz,'2026-12-08T21:37:34+00:00'::timestamptz,true),
      ('68f092ef-072c-51c6-b43c-166641de7cc2','05031d37-794b-511c-8f09-524d906372e3','0b18bee7-e84a-56e6-82e0-6ae79ca4b288','2026-12-05T13:37:34+00:00'::timestamptz,'2026-12-05T13:37:34+00:00'::timestamptz,true),
      ('140143ce-6308-53f1-9d64-81dd79836014','05031d37-794b-511c-8f09-524d906372e3','1985135f-dbee-5fa1-9e90-3b5ac68ef2e7','2026-12-05T06:37:34+00:00'::timestamptz,'2026-12-05T06:37:34+00:00'::timestamptz,true),
      ('cdd8d439-250a-5f3a-adfe-224c1030a246','05031d37-794b-511c-8f09-524d906372e3','77a2729a-238a-5867-8b33-bdf205afb206','2026-12-06T08:37:34+00:00'::timestamptz,'2026-12-06T08:37:34+00:00'::timestamptz,true),
      ('b4cf43a4-ea3f-572e-8c99-4e30d13d33e6','05031d37-794b-511c-8f09-524d906372e3','85e96799-2e6a-520d-bcec-87c4a00972d3','2026-12-04T02:37:34+00:00'::timestamptz,'2026-12-04T02:37:34+00:00'::timestamptz,true),
      ('c605fa68-3e3d-5901-8bb3-13fcd30e2da5','05031d37-794b-511c-8f09-524d906372e3','c3b9f0de-18ad-5f84-b38a-f3acd80ccf52','2026-12-06T05:37:34+00:00'::timestamptz,'2026-12-06T05:37:34+00:00'::timestamptz,true),
      ('4b1ea247-9a91-5a5c-9ec4-3e7015d817bf','05031d37-794b-511c-8f09-524d906372e3','127cd74b-5519-59bd-b9f5-44899abbd301','2026-12-14T20:37:34+00:00'::timestamptz,'2026-12-14T20:37:34+00:00'::timestamptz,true) ON CONFLICT DO NOTHING;
COMMIT;
