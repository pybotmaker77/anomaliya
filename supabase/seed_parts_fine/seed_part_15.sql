-- Часть 15 из 24: запускать СТРОГО по порядку
BEGIN;
SELECT set_config('app.server_write','on', true);
SELECT set_config('app.bypass_chat_guard','on', true);
INSERT INTO likes (id, post_id, user_id, created_at, updated_at, is_seed) VALUES
      ('4acf5bad-dd53-5c91-9202-248c21a3a410','c70aef04-2bb8-5082-be7d-8a953db6bde9','0b18bee7-e84a-56e6-82e0-6ae79ca4b288','2026-12-08T07:37:34+00:00'::timestamptz,'2026-12-08T07:37:34+00:00'::timestamptz,true),
      ('2e419fdc-3e61-5937-a30b-efb6a94392a3','c70aef04-2bb8-5082-be7d-8a953db6bde9','1eeaaa07-c140-50c2-8092-344779fd5eb1','2026-12-04T10:37:34+00:00'::timestamptz,'2026-12-04T10:37:34+00:00'::timestamptz,true),
      ('bc564812-d6eb-51b9-9028-0d6aa0e1dd66','c70aef04-2bb8-5082-be7d-8a953db6bde9','cebcf23d-96ed-5ee4-9dbe-b507be71c775','2026-12-07T11:37:34+00:00'::timestamptz,'2026-12-07T11:37:34+00:00'::timestamptz,true),
      ('811d43e1-f7d9-5f26-8e24-bcc37b62869c','c70aef04-2bb8-5082-be7d-8a953db6bde9','1985135f-dbee-5fa1-9e90-3b5ac68ef2e7','2026-12-12T20:37:34+00:00'::timestamptz,'2026-12-12T20:37:34+00:00'::timestamptz,true),
      ('0baf00bd-13e1-53a2-afcc-7a9f3dc29e29','c70aef04-2bb8-5082-be7d-8a953db6bde9','85e96799-2e6a-520d-bcec-87c4a00972d3','2026-12-08T00:37:34+00:00'::timestamptz,'2026-12-08T00:37:34+00:00'::timestamptz,true),
      ('35c0fdac-558e-5968-afc5-ab83e8cfad42','c70aef04-2bb8-5082-be7d-8a953db6bde9','dabbb74d-b10d-5154-b362-8d1ceed10f5d','2026-12-03T08:37:34+00:00'::timestamptz,'2026-12-03T08:37:34+00:00'::timestamptz,true),
      ('c9884b66-19ec-5228-a943-61478b20dfc9','c70aef04-2bb8-5082-be7d-8a953db6bde9','2589bd70-bd98-54b2-a35b-dcabb1b5fe4e','2026-12-08T00:37:34+00:00'::timestamptz,'2026-12-08T00:37:34+00:00'::timestamptz,true),
      ('330cb387-80c4-5339-ad87-7583a5d18668','c70aef04-2bb8-5082-be7d-8a953db6bde9','36333fbf-a5ca-5a9b-af5c-5af5d84a40fb','2026-12-10T05:37:34+00:00'::timestamptz,'2026-12-10T05:37:34+00:00'::timestamptz,true),
      ('f3e7bee3-6aaf-53f0-9d8f-7bc62270d5e1','c70aef04-2bb8-5082-be7d-8a953db6bde9','83b0c3fc-b0d0-5565-b905-920efdece899','2026-12-06T05:37:34+00:00'::timestamptz,'2026-12-06T05:37:34+00:00'::timestamptz,true),
      ('20fe62ab-87db-5eb2-8b54-df33663a15b2','c70aef04-2bb8-5082-be7d-8a953db6bde9','0b9dc9e8-5d0f-5fc7-875d-666e1af48336','2026-12-04T13:37:34+00:00'::timestamptz,'2026-12-04T13:37:34+00:00'::timestamptz,true),
      ('c864cac3-ee33-5eec-99b0-f4163b40c231','c70aef04-2bb8-5082-be7d-8a953db6bde9','e2568f47-5bcb-57c1-8328-31e055fe70f3','2026-12-15T01:37:34+00:00'::timestamptz,'2026-12-15T01:37:34+00:00'::timestamptz,true),
      ('708d0b5a-3cfe-5119-91dd-eea70475f14d','c70aef04-2bb8-5082-be7d-8a953db6bde9','08ef7a43-5952-52be-aba8-327cc3984371','2026-12-03T07:37:34+00:00'::timestamptz,'2026-12-03T07:37:34+00:00'::timestamptz,true),
      ('30e1f9c7-da5d-5407-a2d1-0e626543586c','c549538a-758b-5752-a98c-f4727f75974c','c7409267-003f-503e-9f69-0510a58c2f45','2026-12-01T18:37:34+00:00'::timestamptz,'2026-12-01T18:37:34+00:00'::timestamptz,true),
      ('0ce265e5-62dc-5463-a583-879c55157afe','c549538a-758b-5752-a98c-f4727f75974c','aba62750-db3e-5805-b0a8-b8330ea2c180','2026-12-04T07:37:34+00:00'::timestamptz,'2026-12-04T07:37:34+00:00'::timestamptz,true),
      ('baba2eb0-46d7-542d-a32d-a4a6616beff6','c549538a-758b-5752-a98c-f4727f75974c','85e96799-2e6a-520d-bcec-87c4a00972d3','2026-12-09T19:37:34+00:00'::timestamptz,'2026-12-09T19:37:34+00:00'::timestamptz,true),
      ('e6664128-f8e2-5470-a218-a113041eae9b','c549538a-758b-5752-a98c-f4727f75974c','2fee4b74-42a2-5b97-bfe9-a78ee4901605','2026-12-10T15:37:34+00:00'::timestamptz,'2026-12-10T15:37:34+00:00'::timestamptz,true) ON CONFLICT DO NOTHING;
COMMIT;
