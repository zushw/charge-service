-- Only the `local` profile loads this folder: one client for trying the API by hand.
insert into api_client (id, name, api_key_hash, created_at)
values ('00000000-0000-0000-0000-000000000001', 'local', encode(sha256(convert_to('local-dev-key', 'UTF8')), 'hex'), now())
on conflict do nothing;
