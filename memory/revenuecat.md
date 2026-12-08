# RevenueCat: integrated (2026-12-09)
Changes go through connectors__revenuecat_setup and connectors__revenuecat_products only, never the RevenueCat REST API.

- rc_project_id: proj9659c877
- apple_app_id: app16cc942612
- play_app_id: app9581c81298
- entitlement_lookup_key: pro
- offering_lookup_key: default
- Packages (package -> product_id, price):
  - $rc_monthly -> prod2fa1c73fa6 ($9.99 / P1M, trial: none)
  - $rc_annual  -> prodf333402854 ($79.99 / P1Y, trial: none)
- Dashboard: https://app.revenuecat.com/projects/proj9659c877
- Gating (client-side): free plan = 5 AI imports (url/text/photo); manual entry always free. Paywall at /paywall.
