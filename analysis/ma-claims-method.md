# Medicare Advantage for All: 2026 all-payer benchmark
The new default calibration for newly configured universal policies is claims2026. Previously exported configurations retain their recorded price and Medicaid calibration. For an apples-to-apples comparison, run:

```sh
node scripts/audit-ma-claims.mjs path/to/universal-reform-config.json
```

## Medical spending
CMS OACT June 2026 NHE Exhibit 5 gives projected nominal 2026 spending by service. Allocate each service across age groups using CMS 2020 spend/person and 2026 SSA-age populations. For postacute nursing and home health, use Medicare and (home health) PHI payer shares to approximate covered medical services and their age distributions. For mixed other health services, use the 2020 Medicare/PHI share. Exclude custodial LTSS, routine dental, and OTC goods. These mixed-category splits are proxies, not actual claims adjudications.

Apply the assumptions in the health tab to 2026 age-specific allowed spending: subtract claims financed by continuing parallel payers (no savings to their budgets), adjust provider prices and utilization, multiply by plan actuarial value, and divide by the claims share of premiums. After 2026, the per-enrollee common growth setting applies to both age groups. Member and public premiums finance these costs together. Bidding multipliers are not another source of savings; risk transfers remain internal. Old prices remain available.

## Medicaid
Use a service-based retained spending share rather than retaining every benefit of disabled enrollees. CMS TAF's 2023 LTSS measure includes managed care and gives a roughly 25% all-payer share using MACPAC total spending as a denominator; the FY2025 direct-service share divided by the FY2023 TAF FFS share suggests roughly 35%. This is an illustrative range from differing accounting sources, not a measured confidence interval. Default 30%, with regular rather than expansion FMAP. The 3% historical Medicare premiums/coinsurance share is repurposed as a new premium and cost-sharing aid reserve, and another 2% of federal Medicaid funds excluded benefits and administration. No assumed state savings enter the federal ledger. The new wraparound is not an eligibility or household aid microsimulation.

## National spending bridge
This diagnostic estimates a range using current projected NHE plus change in allowed claims and new nonclaims costs, less 80–100% of projected existing insurer and government administration. Services outside the policy are held fixed. Rural support is listed separately because it may or may not increase actual resource use. This is an illustrative sensitivity, not an official macroeconomic NHE projection. Premium payments and Medicaid retention are funding sources and must not be added again.

## Limitations
The age/service mix is 2020, the source prices are current-law blended payer prices (not a rate schedule), and VA/DoD coordination is represented by an editable fraction. The model does not simulate fine-grained age, health status, selection, provider capacity, or household Medicaid aid. New utilization, price changes, insurer nonclaims costs, and Medicaid wraparound are assumptions rather than official scores. Future spending remains driven by the existing common cost-growth and population formulas.
