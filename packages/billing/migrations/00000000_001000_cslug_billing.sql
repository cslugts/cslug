-- up
create table cslug_billing_customers (
  id uuid primary key,
  billable_id text not null unique,
  provider_id text not null unique,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table cslug_billing_subscriptions (
  id uuid primary key,
  customer_id uuid not null references cslug_billing_customers (id) on delete cascade,
  name text not null default 'default',
  provider_id text not null unique,
  status text not null,
  price_id text,
  quantity integer,
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cslug_billing_subscriptions_customer_idx on cslug_billing_subscriptions (customer_id, name);

create table cslug_billing_subscription_items (
  id uuid primary key,
  subscription_id uuid not null references cslug_billing_subscriptions (id) on delete cascade,
  provider_id text not null unique,
  price_id text not null,
  product_id text,
  quantity integer
);
create index cslug_billing_subscription_items_subscription_idx on cslug_billing_subscription_items (subscription_id);

-- down
drop table cslug_billing_subscription_items;
drop table cslug_billing_subscriptions;
drop table cslug_billing_customers;
