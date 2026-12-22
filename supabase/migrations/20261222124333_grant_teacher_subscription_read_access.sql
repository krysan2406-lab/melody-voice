-- Allow signed-in studio owners to read only the subscription fields shown in the billing UI.
-- Row visibility remains restricted by teacher_subscriptions_select_owner RLS policy.
grant select (
  studio_id,
  plan_key,
  status,
  currency,
  trial_end,
  current_period_end,
  cancel_at_period_end
) on table public.teacher_subscriptions to authenticated;
