# RevenueCat: integrated (2026-12-09)
Changes go through connectors__revenuecat_setup and connectors__revenuecat_products only, never the RevenueCat REST API.

- rc_project_id: proj9659c877
- apple_app_id: app16cc942612
- play_app_id: app9581c81298
- entitlement_lookup_key: pro
- offering_lookup_key: default
- Packages (package -> product_id, price):
  - $rc_monthly -> prod2fa1c73fa6 (2.99 EUR / P1M, trial: P1W)
  - $rc_annual  -> prodf333402854 (24.99 EUR / P1Y, trial: P1W)
- Dashboard: https://app.revenuecat.com/projects/proj9659c877
- Gating (client-side): free plan = 5 AI imports (url/text/photo); manual entry always free. Paywall at /paywall.
