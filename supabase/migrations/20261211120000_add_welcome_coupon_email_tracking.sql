alter table public.website_newsletter_subscribers
  add column if not exists welcome_coupon_email_status text not null default 'pending'
    check (welcome_coupon_email_status in ('pending', 'sending', 'sent', 'failed')),
  add column if not exists welcome_coupon_email_claimed_at timestamptz,
  add column if not exists welcome_coupon_email_sent_at timestamptz;

create index if not exists website_newsletter_subscribers_welcome_email_claim_idx
  on public.website_newsletter_subscribers (company_id, welcome_coupon_email_status, welcome_coupon_email_claimed_at);

comment on column public.website_newsletter_subscribers.welcome_coupon_email_status
  is 'Delivery state for the one-time WELCOME10 email.';
comment on column public.website_newsletter_subscribers.welcome_coupon_email_claimed_at
  is 'Claim timestamp used to prevent concurrent duplicate welcome email sends.';
comment on column public.website_newsletter_subscribers.welcome_coupon_email_sent_at
  is 'Timestamp when Resend accepted the WELCOME10 welcome email.';