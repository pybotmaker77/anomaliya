-- Часть 13 из 24: запускать СТРОГО по порядку
BEGIN;
SELECT set_config('app.server_write','on', true);
SELECT set_config('app.bypass_chat_guard','on', true);
INSERT INTO likes (id, post_id, user_id, created_at, updated_at, is_seed) VALUES
      ('92447c0c-61fa-57cd-9dcb-8b99f2fcfacc','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','dd879f4c-bf6f-588b-b5e8-84795260a319','2026-12-10T13:37:34+00:00'::timestamptz,'2026-12-10T13:37:34+00:00'::timestamptz,true),
      ('d56361b3-b18a-537f-ad30-4d9e44fd81a4','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','b98c5162-3b87-54dc-8232-ac9243fa86c8','2026-12-02T12:37:34+00:00'::timestamptz,'2026-12-02T12:37:34+00:00'::timestamptz,true),
      ('c8c64a3b-4d1d-5c57-b2c8-1b809d10a123','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','dabbb74d-b10d-5154-b362-8d1ceed10f5d','2026-12-08T11:37:34+00:00'::timestamptz,'2026-12-08T11:37:34+00:00'::timestamptz,true),
      ('9e13eeb5-9697-5e2c-9739-bd86184a2515','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','5d29612a-f1b1-5cda-87a3-46613302e84f','2026-12-12T10:37:34+00:00'::timestamptz,'2026-12-12T10:37:34+00:00'::timestamptz,true),
      ('93581449-1957-5eb6-ba93-c9d37d6a1f01','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','2589bd70-bd98-54b2-a35b-dcabb1b5fe4e','2026-12-03T12:37:34+00:00'::timestamptz,'2026-12-03T12:37:34+00:00'::timestamptz,true),
      ('c2f927c1-b717-5fda-936d-5bd22cdd2f64','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','23bd3676-2fd9-5dae-98f7-6af9304da10d','2026-12-11T13:37:34+00:00'::timestamptz,'2026-12-11T13:37:34+00:00'::timestamptz,true),
      ('4b227a34-dc1a-537b-b3b2-bad9188f1be4','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','59325295-f079-5011-9457-c4c32ba5ee1c','2026-12-14T00:37:34+00:00'::timestamptz,'2026-12-14T00:37:34+00:00'::timestamptz,true),
      ('758220c5-2d86-5723-950f-58d527e14dcb','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','fd1c73ec-a8d2-5074-9c65-6eb63531559b','2026-12-05T00:37:34+00:00'::timestamptz,'2026-12-05T00:37:34+00:00'::timestamptz,true),
      ('9c76b65f-57ff-5033-818a-e7d8c358d612','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','6ecf8947-5080-5afd-aaff-164e659fd118','2026-12-12T02:37:34+00:00'::timestamptz,'2026-12-12T02:37:34+00:00'::timestamptz,true),
      ('72678574-0b33-5268-9f3b-6fa29f247639','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','ec91d01f-8541-5515-b37d-6ef1a7ba1db3','2026-12-15T01:37:34+00:00'::timestamptz,'2026-12-15T01:37:34+00:00'::timestamptz,true),
      ('f40ef505-b2b1-5026-9541-b339c45c818b','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','0860a250-b6fb-5672-91e5-a55c0dc54c04','2026-12-08T16:37:34+00:00'::timestamptz,'2026-12-08T16:37:34+00:00'::timestamptz,true),
      ('5872ee12-122a-5130-aeb7-c9cbc5176541','043d1b5b-a803-5fde-82c2-ad410e9c7cc7','c7409267-003f-503e-9f69-0510a58c2f45','2026-12-15T01:37:34+00:00'::timestamptz,'2026-12-15T01:37:34+00:00'::timestamptz,true),
      ('764908fb-35cf-5c00-97c1-a2cf11200b5f','4c6784bf-43d9-56ef-b4dc-434a84f4666a','b98c5162-3b87-54dc-8232-ac9243fa86c8','2026-12-13T23:37:34+00:00'::timestamptz,'2026-12-13T23:37:34+00:00'::timestamptz,true),
      ('f55a5af4-100b-5bd4-ae2b-5a9177b7e988','4c6784bf-43d9-56ef-b4dc-434a84f4666a','de3d9035-248b-5cde-9706-ba2dca7f01b4','2026-12-05T11:37:34+00:00'::timestamptz,'2026-12-05T11:37:34+00:00'::timestamptz,true),
      ('c1479958-f3fb-51e3-a751-4ecaa19bf7f5','4c6784bf-43d9-56ef-b4dc-434a84f4666a','d9057835-ab60-51e5-8b78-aa488bb7f96e','2026-12-06T22:37:34+00:00'::timestamptz,'2026-12-06T22:37:34+00:00'::timestamptz,true),
      ('7c019063-69cd-571f-b491-886c8355863f','4c6784bf-43d9-56ef-b4dc-434a84f4666a','2a309507-d584-5f4f-9b63-77b4b0aa870d','2026-12-04T11:37:34+00:00'::timestamptz,'2026-12-04T11:37:34+00:00'::timestamptz,true) ON CONFLICT DO NOTHING;
COMMIT;
