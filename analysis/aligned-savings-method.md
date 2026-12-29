# December 2026 aligned wage tax and funded retirement options

The existing version-1 scenario loader accepted extra JSON keys, leaving several
previously proposed savings rules unmodeled. This update implements the rules
and keeps legacy saved scenarios on their previous calculation unless the new
fields are selected. The healthcare claims calibration and service-based
Medicaid offset from PR #60 are included; both earlier choices remain selectable.

## Policy and indexing
The two active saved presets use 7.5% mandatory after-tax account saving on the first
$80,000 of taxable compensation per worker in 2026 (maximum $6,000 per worker),
no government match, and wage brackets of 23.05% through $80,000, 30.55% through
$115,000, and 42.5% above $115,000. The business cash-flow tax is 42.5% too.
Credits: $3,600 earned adult credit with a 23% phase-in, and $3,850 per child,
half universal and half phased in at the specified earnings rate. Brackets
and contribution cap share the same indexing rule; the 7.5-point step at the
first bracket offsets the marginal mandatory contribution ending there,
before lifetime funding limits and credit phase-ins. Saving is not tax revenue.

Reform tax thresholds and mandatory savings caps are CPI-indexed only.
This keeps the cap fixed in real dollars but permits real-wage bracket creep:
it raises the tax burden as incomes grow and reduces the cap relative to wages.
Older saved wage-indexed reform thresholds migrate to CPI with an explicit load
notice; the original JSON is not overwritten. Retired wage-indexed presets remain
available in Git history for provenance. Current-law Social Security benefit
and taxable-payroll calculations and AWI-based earnings histories remain intact.
The historical no-explicit-cap account projection is retained for older saves
only; newly enabled accounts use an explicit CPI-indexed ceiling.

## Career, entitlement and account accounting
The full flat retirement benefit is 175% of individual FPL ($27,930 in 2026),
with a minimum 10 qualifying years and full vesting at 35 years; prorate
between. FRA is 67 and claim age 65, with statutory early-claim reduction.
The earlier JSON included FRA 68 in the operative field but 67 in a separate
unused field. The 40-year flat-benefit transition remains as previously saved.
Pre-enactment retirees have no invented account assets.

Synthetic paths are not longitudinal SSA data. The seeded 3,200-person
sensitivity cohort uses the SSA Actuarial Note 2026.3 Table 6 medium-earner
profile and SSA Actuarial Note 2025.7 Table A earnings-distribution thresholds,
assumed career-length quantiles (10–44 years, median 36), correlation 0.45
between latent earnings rank and career rank, and age-patterned interrupted
work with autocorrelated earnings shocks. A frozen 320-path stratified sample
is stored in the repository. The original calendar growth is removed, then
actual simulator wage growth is applied. Reweight full paths to the specified
mean 33.6 qualifying years. The synthetic distribution starts at 10 years and
is conditional on modeled beneficiaries; it does not estimate the population
with fewer than 10 lifetime years or nonretirees. Histories stop at age 64,
so later claiming does not itself add additional work years. Other work-credit
thresholds can change credited years. Replacement with representative linked
earnings histories is desirable. Regenerate with
`python scripts/generate-retirement-careers.py` (requires NumPy).

Use national BEA opening cash compensation to scale paths, adding the taxable
shares of employer benefit components proportionally; individual actual fringe
benefits are unavailable in the retirement cohort. Macro worker-level tax is
scored separately on paired CPS-labor snapshot earnings scaled to the same
BEA total. The annual savings and balances are from the same path. Account
contributions begin no earlier than reform and stop at claim. The account
target is 110% of the claim-age full guarantee valued at the cohort annuity
factor, with a 2.3% real projection rate to retirement; recheck remaining
funding room annually, never claw back excess. Deposit at year end, accumulate
at 4% assumed real gross return less 0.25 percentage-point annual fees, and
annuitize with the existing cohort survival and valuation convention.
Federal top-ups = scheduled legacy/flat combined retirement benefit minus
private annuity, floored at zero. Match is separate federal expenditure.
No-top-up share is the share of surviving modeled beneficiaries with a
positive promised retirement benefit and no public residual. This is not
the share of the population or all households. Returns are deterministic
scenarios, not probability estimates. Household incidence without a history
cannot calculate lifetime funding room, so it applies the annual cap only.

## Fiscal verification
Run `node scripts/audit-aligned-savings.mjs` for full combined paths, including
3% return sensitivity. Compare debt paths, not just the endpoint: the earlier
simulator did not execute several savings/career/indexation fields, so its
debt trajectory is not a comparable score. Keep the claims-based and older
health cost calibrations distinct. These are modeled fiscal scenarios, not
budget forecasts.
