-- up
create table cslug_social_accounts (
  id uuid primary key,
  user_id text not null,
  provider text not null,
  provider_id text not null,
  email text,
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  scopes text not null default '', -- space-separated
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_id),
  unique (user_id, provider)
);

-- down
drop table cslug_social_accounts;
