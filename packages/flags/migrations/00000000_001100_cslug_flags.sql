-- up
create table cslug_flags (
  name text not null,
  scope text not null,
  value jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (name, scope)
);

-- down
drop table cslug_flags;
