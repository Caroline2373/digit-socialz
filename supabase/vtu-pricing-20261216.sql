-- One-time VTU pricing update (run once in Supabase SQL Editor).
-- Sets starter data plans to owner-confirmed ClubKonnect API rates
-- (2026-12-16) and keeps exam PINs OFF. Only the starter plan ids
-- below are touched; any other admin-created plans are untouched.
-- Do not re-run after making your own admin price edits, as it
-- would reset these starter plans to the values below.
update public.vtu_plans set cost_kobo = v.cost_kobo, price_kobo = v.price_kobo, updated_at = now()
from (values
  ('mtn-data-1gb',     41000,  55000),
  ('mtn-data-2gb',     82000, 110000),
  ('mtn-data-5gb',    205000, 275000),
  ('airtel-data-1gb',  47750,  60000),
  ('airtel-data-2gb',  95500, 120000),
  ('glo-data-1gb',     32200,  45000),
  ('glo-data-3gb',     96600, 135000),
  ('9mobile-data-1gb', 49200,  62000)
) as v(id, cost_kobo, price_kobo)
where public.vtu_plans.id = v.id;

-- Exam PINs stay off until the provider endpoint is verified;
-- airtime markup stays 0 (customer pays face value).
update public.vtu_settings
set value = value || '{"exam":false,"airtimeMarkupPercent":0}'::jsonb,
    updated_at = now()
where key = 'services';
