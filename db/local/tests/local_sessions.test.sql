begin;

do $$
begin
  if current_database() <> 'accion_animal_dev' then raise exception 'Use accion_animal_dev'; end if;
  if exists (select 1 from pg_class c, lateral aclexplode(c.relacl) a
    where c.oid = 'aa_local.sessions'::regclass and a.grantee = 0) then
    raise exception 'Sessions must not be public';
  end if;
end;
$$;

set local role aa_local_app;
insert into aa_local.profiles (id, display_name, role)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Prueba temporal', 'reception');
insert into aa_local.login_credentials (user_id, email, password_salt, password_hash)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'temporal@example.test', repeat('a',32), repeat('b',128));
insert into aa_local.sessions (token_hash, user_id, role, expires_at)
values (decode(repeat('ab', 32), 'hex'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'reception', 'infinity');

do $$
begin
  if not exists (select 1 from aa_local.sessions where token_hash = decode(repeat('ab', 32), 'hex')
    and expires_at = 'infinity'::timestamptz) then
    raise exception 'Session was not persisted';
  end if;
  update aa_local.sessions set verified_at = now() where token_hash = decode(repeat('ab', 32), 'hex');
  delete from aa_local.login_credentials where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if exists (select 1 from aa_local.sessions where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then
    raise exception 'Deleting credentials did not revoke sessions';
  end if;
end;
$$;

select 'Local session permissions and revocation passed' as result;
rollback;
