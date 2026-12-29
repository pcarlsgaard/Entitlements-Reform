import { claimsAnchor2026, projectedNHEBillions2026, projectedInsuranceAndGovernmentAdminBillions2026 } from '../data/universalClaims2026'
import { eligiblePopulationMillions } from './demographics'
import { medicareEligiblePopulationMillions, medicareForYear } from './medicare'
import { nonelderlySilverBenchmarkPerPerson2024 } from '../tax/model/health'
import type { ModelAssumptions } from './types'
import type { HealthPolicySettings } from '../tax/model/health'

/**
 * Default opening prices price all-payer covered medical services with explicit
 * utilization, provider-price, actuarial-value and nonclaims-load assumptions.
 * Prior ACA/Medicare and legacy calibration modes remain available.
 *
 * Both age groups use a common CPI plus real growth path after the opening year.
 * Only the historical ACA/Medicare calibration uses a 90%-AV senior proxy.
 *
 * Competitive bids change the price of the reference benchmark, not underlying
 * health spending. Risk-adjustment/reinsurance transfers remain inside insurer
 * payments (no second budget charge). Member premiums go directly to plans,
 * not to Treasury. No prefunding assets are modeled.
 */
export const referencePartBMonthlyPremium2026 = 202.90
export const hipmSilverReferenceActuarialValue = 0.70
const acaSilverBenchmarkGrowth2024To2026 = 625 / 477
const projectedMedicareSpendingPerEnrollee2026 = 18_983

// Derive the source reference ONCE from the app's existing ESI/nongroup
// calibration, rather than using an unrelated nationwide flat premium.
let cachedUnder65Source: ReturnType<typeof nonelderlySilverBenchmarkPerPerson2024> | null = null
function under65Source() {
  // Lazy initialization prevents a module cycle when the ESI incidence
  // engine calls this pricing module for its contribution cap.
  return cachedUnder65Source ?? (cachedUnder65Source = nonelderlySilverBenchmarkPerPerson2024())
}

function legacySeniorGrossPremium(assumptions: ModelAssumptions): number {
  const netBillions = medicareForYear(
    assumptions.reformYear, assumptions, undefined, 'currentLaw',
  ).legacyBillions
  const membersMillions = medicareEligiblePopulationMillions(assumptions.reformYear, assumptions)
  const netPerMember = membersMillions > 0 ? netBillions * 1000 / membersMillions : 0
  return netPerMember + referencePartBMonthlyPremium2026 * 12
}

export interface UniversalHealthYear {
  year: number
  populationMillions: number
  nonelderlyPopulationMillions: number
  seniorPopulationMillions: number
  /** Current HIPM market Silver reference, source year 2024, before AV adjustment. */
  sourceSilverAnnualPerPerson2024: number
  /** Standardized nonelderly bid, in year dollars, using the selected AV. */
  nonelderlyGrossAnnualPerPerson: number
  /** 2026 Medicare-derived senior reference, then same all-age real growth. */
  seniorGrossAnnualPerPerson: number
  /** All-age population-weighted gross reference price, before bidding factor. */
  averageBidMonthly: number
  benchmarkMonthly: number
  memberPremiumMonthly: number
  grossBenchmarkBillions: number
  memberContributionsBillions: number
  publicBenchmarkBillions: number
  /** Exact claim/load decomposition for claims calibration; null for old premium proxies. */
  estimatedPlanPaidClaimsBillions: number | null
  estimatedNonclaimsBillions: number | null
  estimatedAllowedClaimsBillions: number | null
  estimatedOutOfPocketBillions: number
  estimatedCoveredSpendingBillions: number
  ruralSupportBillions: number
  federalOutlayBillions: number
}

export function universalHealthForYear(
  year: number, assumptions: ModelAssumptions, settings: HealthPolicySettings,
): UniversalHealthYear {
  const source = under65Source()
  const elapsed = year - assumptions.reformYear
  const cpi = (1 + assumptions.inflation) ** elapsed
  // One plan-cost growth assumption for the entire population. Age mix is
  // still modeled through annual enrollee population counts.
  const realCostGrowth = (1 + settings.universalBidRealGrowth) ** elapsed
  const memberPremiumGrowth = (1 + settings.universalMemberPremiumRealGrowth) ** elapsed
  const nonelderlyPopulationMillions = eligiblePopulationMillions(year, 0, assumptions) -
    eligiblePopulationMillions(year, 65, assumptions)
  const seniorPopulationMillions = eligiblePopulationMillions(year, 65, assumptions)
  const populationMillions = nonelderlyPopulationMillions + seniorPopulationMillions

  const legacy = settings.universalPriceCalibration === 'legacy'
  const silverPriceGrowth = legacy
    ? Math.max(0, settings.benchmarkPremiumScale) * (1 + assumptions.inflation)
    : acaSilverBenchmarkGrowth2024To2026
  const nonelderlySilver2026 = source.annualPremiumPerPerson * silverPriceGrowth
  const avFactor = settings.universalTargetActuarialValue / hipmSilverReferenceActuarialValue
  const claimsBased = settings.universalPriceCalibration === 'claims2026'
  const claimsGrossFactor = settings.universalTargetActuarialValue /
    (1 - settings.universalNonclaimsShare) *
    (1 + settings.universalProviderPriceChange) * (1 - settings.universalParallelPayerShare)
  const commonGrowth = settings.universalBidMultiplier * cpi * realCostGrowth
  const nonelderlyGrossAnnualPerPerson = (claimsBased
    ? claimsAnchor2026.under65PerPerson * (1 + settings.universalUnder65UtilizationIncrease) * claimsGrossFactor
    : nonelderlySilver2026 * avFactor) * commonGrowth

  const seniorGross2026 = legacy
    ? legacySeniorGrossPremium(assumptions)
    : projectedMedicareSpendingPerEnrollee2026
  // There is no observed traditional-Medicare AV comparable to HIPM Silver;
  // the 90% standard is explicitly a sensitivity reference, not a claim that
  // the original Medicare benefits are exactly 90% actuarial value.
  const seniorAvSensitivity = settings.universalTargetActuarialValue / 0.90
  const seniorGrossAnnualPerPerson = (claimsBased
    ? claimsAnchor2026.seniorPerPerson * (1 + settings.universalSeniorUtilizationIncrease) * claimsGrossFactor
    : seniorGross2026 * seniorAvSensitivity) * commonGrowth

  const grossReferenceBillions = (
    nonelderlyPopulationMillions * nonelderlyGrossAnnualPerPerson +
    seniorPopulationMillions * seniorGrossAnnualPerPerson
  ) / 1000
  const benchmarkFactor = settings.universalBenchmark === 'secondLowest'
    ? settings.universalSecondLowestBidFactor : 1
  const grossBenchmarkBillions = grossReferenceBillions * benchmarkFactor
  const averageBidMonthly = populationMillions > 0
    ? grossReferenceBillions * 1000 / (populationMillions * 12) : 0
  const benchmarkMonthly = averageBidMonthly * benchmarkFactor
  const memberPremiumMonthly = Math.min(
    benchmarkMonthly, settings.universalMemberPremiumMonthly2026 * cpi * memberPremiumGrowth,
  )
  const memberContributionsBillions = populationMillions * memberPremiumMonthly * 12 / 1000
  const publicBenchmarkBillions = grossBenchmarkBillions - memberContributionsBillions
  // Bid sensitivity scales both claims and nonclaims components proportionally;
  // it is not an additional federal saving. The old calibration has no
  // separately observed claims/load decomposition and preserves its proxy.
  const estimatedNonclaimsBillions = claimsBased
    ? grossBenchmarkBillions * settings.universalNonclaimsShare : null
  const estimatedPlanPaidClaimsBillions = claimsBased
    ? grossBenchmarkBillions - estimatedNonclaimsBillions! : null
  const estimatedAllowedClaimsBillions = claimsBased
    ? estimatedPlanPaidClaimsBillions! / settings.universalTargetActuarialValue : null
  const estimatedOutOfPocketBillions = (estimatedPlanPaidClaimsBillions ?? grossBenchmarkBillions) *
    (1 - settings.universalTargetActuarialValue) / settings.universalTargetActuarialValue
  const estimatedCoveredSpendingBillions = grossBenchmarkBillions + estimatedOutOfPocketBillions
  const ruralSupportBillions = settings.universalRuralSupportBillions2026 * cpi * realCostGrowth
  return {
    year, populationMillions, nonelderlyPopulationMillions, seniorPopulationMillions,
    sourceSilverAnnualPerPerson2024: source.annualPremiumPerPerson,
    nonelderlyGrossAnnualPerPerson, seniorGrossAnnualPerPerson,
    averageBidMonthly, benchmarkMonthly, memberPremiumMonthly,
    grossBenchmarkBillions, memberContributionsBillions, publicBenchmarkBillions,
    estimatedPlanPaidClaimsBillions, estimatedNonclaimsBillions, estimatedAllowedClaimsBillions,
    estimatedOutOfPocketBillions, estimatedCoveredSpendingBillions,
    ruralSupportBillions, federalOutlayBillions: publicBenchmarkBillions + ruralSupportBillions,
  }
}

/** Illustrative national-spending bridge, not a fiscal or actuarial score.
 * Assume 80–100% of baseline insurance/government administration is displaced.
 * Keep excluded services and parallel-funded care at current-law levels.
 * Retained Medicaid, member premiums and state contributions are financing,
 * not additional national medical expenditures. Rural supplement is shown
 * separately because it may finance existing rather than additional services.
 */
export function illustrativeNationalSpending2026(opening: UniversalHealthYear, settings: HealthPolicySettings) {
  if (opening.year !== 2026 || opening.estimatedAllowedClaimsBillions === null ||
      opening.estimatedNonclaimsBillions === null) return null
  const existingReplacedMedicalBillions = (claimsAnchor2026.under65PerPerson * opening.nonelderlyPopulationMillions +
    claimsAnchor2026.seniorPerPerson * opening.seniorPopulationMillions) / 1000 *
    (1 - settings.universalParallelPayerShare)
  const medicalChangeBillions = opening.estimatedAllowedClaimsBillions - existingReplacedMedicalBillions
  const grossBeforeAdminOffset = projectedNHEBillions2026 + medicalChangeBillions + opening.estimatedNonclaimsBillions
  return {
    existingReplacedMedicalBillions, medicalChangeBillions,
    lowBillions: grossBeforeAdminOffset - projectedInsuranceAndGovernmentAdminBillions2026,
    highBillions: grossBeforeAdminOffset - .8 * projectedInsuranceAndGovernmentAdminBillions2026,
    ruralSupportBillions: opening.ruralSupportBillions,
  }
}
