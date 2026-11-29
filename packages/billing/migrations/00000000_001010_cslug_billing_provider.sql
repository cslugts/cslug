-- up
alter table cslug_billing_customers add column provider text not null default 'stripe';
alter table cslug_billing_customers drop constraint cslug_billing_customers_billable_id_key;
alter table cslug_billing_customers drop constraint cslug_billing_customers_provider_id_key;
alter table cslug_billing_customers add constraint cslug_billing_customers_provider_billable_key unique (provider, billable_id);
alter table cslug_billing_customers add constraint cslug_billing_customers_provider_provider_id_key unique (provider, provider_id);

-- down
alter table cslug_billing_customers drop constraint cslug_billing_customers_provider_provider_id_key;
alter table cslug_billing_customers drop constraint cslug_billing_customers_provider_billable_key;
alter table cslug_billing_customers add constraint cslug_billing_customers_provider_id_key unique (provider_id);
alter table cslug_billing_customers add constraint cslug_billing_customers_billable_id_key unique (billable_id);
alter table cslug_billing_customers drop column provider;
