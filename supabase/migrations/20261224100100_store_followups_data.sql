-- Correos masivos ya enviados a los 36 vendedores: el de fiestas (2026-12-22) y
-- el de disculpa (2026-12-23). Cuentan para no escribirles otra vez antes de
-- 10 días, pero no como recordatorio. Solo tiendas que existan.
insert into public.store_followups (tenant_id, kind, mode, run_date, created_at)
select t.id, 'campana', 'enviado', (c.sent at time zone 'America/Mexico_City')::date, c.sent
  from public.tenants t
 cross join (values (timestamptz '2026-12-22 10:13:24-06'), (timestamptz '2026-12-23 19:00:38-06')) as c(sent)
 where t.id = any (array[
  '001b1126-644b-4f59-ad28-02d1b0da0dbb',
  '02910a5e-6b71-45fd-bad4-826d403f377b',
  '301f21ae-0376-478e-a05b-9f28f492a07d',
  '3631f2bb-44fc-4901-8ddd-ac93077cf8e7',
  '3e312c04-e70d-4f21-81bf-4bb7c2d64aa6',
  '46b2c950-bcc3-4050-934d-8aa742f4ea23',
  '550350ff-976f-432c-933b-d7e68b471054',
  '58e62efd-f504-402a-b110-4afa5a346e4b',
  '58ec6f86-c936-4d64-b15f-bf22d616a8b8',
  '5aa94c6a-bf22-4b9f-ad3d-f7fbb2cf552b',
  '5ccd5bfc-a6f2-4ef0-8f18-3ef0d129b1a7',
  '6081604e-f4b5-4657-a754-9eb25c1bd8b4',
  '60d2938c-401b-4510-a900-9431e663f073',
  '64fece2d-0408-4b71-8236-8f9577988850',
  '66eecb1a-c6db-4c6f-9328-83078c05e546',
  '69800122-bc7e-4d34-94dd-8ec4f56048c6',
  '791f1d51-6688-4422-a96f-d311a1c28bbc',
  '80612d4a-7f88-4044-abe1-2a8c74eb7c09',
  '88a03d5d-4ca4-410b-894f-0767408451ae',
  '8c4439fc-7ad5-4345-b9bc-78cd988bd8b7',
  '9195ce08-9594-43f6-83d7-4ad66a4c2d33',
  '97edd0cf-2365-4b6f-8d65-c51e79ba94d4',
  '9ed25c52-e1d5-4a0f-a861-8cf31b78e691',
  '9fc207cf-364f-4922-b310-c746df4a5bcd',
  'a15dee14-0d4b-4cac-96a9-9c152a2a13f1',
  'a2d034ea-a13d-40d6-846f-1212d015a273',
  'a5a2c2e5-0dfb-43b7-a657-5a013cacccb8',
  'a8e31bd9-a8a2-4e72-a9e6-20ea1bd17013',
  'b5697f9b-f5e8-4feb-ae28-acc59a8a5791',
  'c1cb0620-a45f-4f33-8a5f-d8f5956d69a6',
  'c292ede3-f008-4e18-9da2-f5bdbeb096bf',
  'c592c997-298f-4c1a-bcf2-9af32277069a',
  'cb9e6c8a-d8e4-40c0-8fd3-86b9a5874538',
  'cfa4d999-e71d-4446-bbce-0548d794d868',
  'dbd9c831-5b1a-423d-b17b-3a376154443e',
  'f6a42631-b1e5-408f-9048-c1d289b63398'
 ]::uuid[])
   and not exists (select 1 from public.store_followups f
                    where f.tenant_id = t.id and f.kind = 'campana' and f.created_at = c.sent);
