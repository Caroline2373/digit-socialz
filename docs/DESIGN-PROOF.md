# Digit Socialz design proof workflow

For every design release, record the live `designVersion` from `/api/health`,
then check a fresh tab at 320, 360, 390 and 412 px in dark and light themes.
Check guest home, signed-in home, shop, product, bag, checkout, wallet,
purchases, Data & airtime, Boost, support, account, login, register and admin.
Confirm: no horizontal scroll or clipped text, bottom nav identical and never
covering content or the support button, one primary action per screen, money flows show plain titles only (no step indicator), and status/receipt references
are visible. Run `npm run audit:design` before publishing. Screenshots are
before/after evidence; code checks alone are not a phone test.
