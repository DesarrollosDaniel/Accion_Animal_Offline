begin;

do $$
begin
  if current_database() not in ('accion_animal_dev', 'accion_animal_produ') then
    raise exception 'Use an Accion Animal local database';
  end if;
end;
$$;

create table aa_local.sessions (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  user_id uuid not null references aa_local.login_credentials(user_id) on delete cascade,
  role aa_local.app_role not null,
  expires_at timestamptz not null,
  verified_at timestamptz not null default now()
);
create index sessions_user_id_idx on aa_local.sessions (user_id);
create index sessions_expires_at_idx on aa_local.sessions (expires_at);

alter table aa_local.sessions owner to aa_local_migrator;
revoke all on aa_local.sessions from public;
grant select, insert, update, delete on aa_local.sessions to aa_local_app;

commit;
