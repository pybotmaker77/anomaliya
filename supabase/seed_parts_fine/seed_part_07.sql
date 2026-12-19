-- Часть 7 из 24: запускать СТРОГО по порядку
BEGIN;
SELECT set_config('app.server_write','on', true);
SELECT set_config('app.bypass_chat_guard','on', true);
INSERT INTO likes (id, post_id, user_id, created_at, updated_at, is_seed) VALUES
      ('dd0b7a2e-f83b-555f-bbe1-cfa9f6411c32','a0100c17-aa25-52da-806f-4feca266fb47','08ef7a43-5952-52be-aba8-327cc3984371','2026-12-08T10:37:34+00:00'::timestamptz,'2026-12-08T10:37:34+00:00'::timestamptz,true),
      ('eb1165ba-a742-51a8-b6f7-5fddbf4d33b6','a0100c17-aa25-52da-806f-4feca266fb47','4a39398c-686f-5563-9438-51738623e655','2026-12-12T18:37:34+00:00'::timestamptz,'2026-12-12T18:37:34+00:00'::timestamptz,true),
      ('a9623ea7-e310-58af-a01e-b9239a506852','a0100c17-aa25-52da-806f-4feca266fb47','ec91d01f-8541-5515-b37d-6ef1a7ba1db3','2026-12-11T08:37:34+00:00'::timestamptz,'2026-12-11T08:37:34+00:00'::timestamptz,true),
      ('53ccc48c-9aa2-5458-90aa-8288f09f8ab6','a0100c17-aa25-52da-806f-4feca266fb47','77a2729a-238a-5867-8b33-bdf205afb206','2026-12-07T18:37:34+00:00'::timestamptz,'2026-12-07T18:37:34+00:00'::timestamptz,true),
      ('b888d813-ba4e-55be-838f-69cc84623f50','a0100c17-aa25-52da-806f-4feca266fb47','fcea71f8-19a7-5e1d-a89b-a52e7c096d49','2026-12-13T01:37:34+00:00'::timestamptz,'2026-12-13T01:37:34+00:00'::timestamptz,true),
      ('c04eaa77-22aa-525b-944c-69f4261ca3a9','a0100c17-aa25-52da-806f-4feca266fb47','c3b9f0de-18ad-5f84-b38a-f3acd80ccf52','2026-12-10T21:37:34+00:00'::timestamptz,'2026-12-10T21:37:34+00:00'::timestamptz,true),
      ('98d30d54-2ded-5f2b-8ac4-27e79bde6c67','a0100c17-aa25-52da-806f-4feca266fb47','88a08fea-eb48-56c1-9ca7-5bf313f07053','2026-12-03T18:37:34+00:00'::timestamptz,'2026-12-03T18:37:34+00:00'::timestamptz,true),
      ('07212613-276e-588a-8568-ea3986a87d65','a0100c17-aa25-52da-806f-4feca266fb47','112bc12d-455b-5151-b7c0-57b761bcdfde','2026-12-15T10:37:34+00:00'::timestamptz,'2026-12-15T10:37:34+00:00'::timestamptz,true),
      ('a4d6d72b-6c44-5dbc-a2d9-708acb58b80d','a0100c17-aa25-52da-806f-4feca266fb47','20a33d51-ea93-59f3-818b-d5c926662148','2026-12-03T04:37:34+00:00'::timestamptz,'2026-12-03T04:37:34+00:00'::timestamptz,true),
      ('ad194a11-ffaa-5f3e-9c2f-aadc3aac17f4','a0100c17-aa25-52da-806f-4feca266fb47','239c590c-b800-5f56-91dd-bd76c834019b','2026-12-08T22:37:34+00:00'::timestamptz,'2026-12-08T22:37:34+00:00'::timestamptz,true),
      ('e397e9f7-95d5-5463-9d03-e8f529423617','ecc7e6a3-c57f-5852-9f64-7aa652778806','0524b167-e186-548d-bee8-c5c24a451bf9','2026-12-02T19:37:34+00:00'::timestamptz,'2026-12-02T19:37:34+00:00'::timestamptz,true),
      ('0ba03666-f63a-5b73-97b1-88b93c7d2a0c','ecc7e6a3-c57f-5852-9f64-7aa652778806','ed376ff9-0d43-5ab7-9187-bc6b49dded1d','2026-12-10T00:37:34+00:00'::timestamptz,'2026-12-10T00:37:34+00:00'::timestamptz,true),
      ('cee1101e-613a-5e76-9535-f3557b1721b0','ecc7e6a3-c57f-5852-9f64-7aa652778806','9e6fb879-98a8-55dd-8be7-d25b2c8452ed','2026-12-05T11:37:34+00:00'::timestamptz,'2026-12-05T11:37:34+00:00'::timestamptz,true),
      ('c7ee4aa6-2296-54cb-96e2-79fba3138c32','ecc7e6a3-c57f-5852-9f64-7aa652778806','f5fb440c-43d4-535a-824b-fdfeb5f7e2fa','2026-12-02T06:37:34+00:00'::timestamptz,'2026-12-02T06:37:34+00:00'::timestamptz,true),
      ('20d2be1b-e030-5982-b68f-2443416a504d','ecc7e6a3-c57f-5852-9f64-7aa652778806','ad423dcc-0dc9-5ff1-9d14-473c55dd9461','2026-12-02T08:37:34+00:00'::timestamptz,'2026-12-02T08:37:34+00:00'::timestamptz,true),
      ('5ebfb430-3d73-58d7-a3ac-f4fa84106300','ecc7e6a3-c57f-5852-9f64-7aa652778806','cf1446a8-bf80-5295-9034-911792ade526','2026-12-15T07:37:34+00:00'::timestamptz,'2026-12-15T07:37:34+00:00'::timestamptz,true) ON CONFLICT DO NOTHING;
COMMIT;
