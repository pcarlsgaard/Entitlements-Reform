import type { ModelAssumptions } from './types'
import { fundingStrategies } from './fundingStrategy'

export interface AssumptionValidationIssue {
  key: keyof ModelAssumptions
  message: string
}

const numericKeys = [
  'reformYear',
  'endYear',
  'maxModeledAge',
  'benefitPhaseInYears',
  'socialSecurityPPIProtectedPercentile',
  'flatBenefitFPLMultiple',
  'individualFPL2026',
  'realFPLGrowth',
  'fullRetirementAge',
  'socialSecurityReformFRA',
  'socialSecurityCOLACap',
  'socialSecurityCOLAAdjustment',
  'vestingYears', 'socialSecurityClaimAge', 'qualifyingEarnings2026', 'averageWorkingYears',
  'averageAnnualEarnings2026', 'actuarialDiscountRate', 'medicareSupportGDPShare',
  'currentLawSSBenefit2026',
  'currentLawSSBenefitRealGrowth',
  'prefundingStartAge',
  'realEndowmentYield',
  'medicareEligibilityAge',
  'premiumSupport2026',
  'premiumSupportRealGrowth',
  'legacyMedicareCost2026',
  'legacyMedicareRealGrowth',
  'legacyMedicareHIShare2026',
  'medicareYearA',
  'medicareYearB',
  'cohortSizeMillions2026',
  'cohortSizeGrowth',
  'startingNominalGDPBillions',
  'realGDPGrowth',
  'realWageGrowthDeviation',
  'inflation',
  'startingDebtGDP',
  'baselineRealMarketRate',
  'startingEffectiveNominalRate',
  'debtSensitivity',
  'debtRatePassThrough',
  'otherOASDIGDP',
  'under65MedicareGDP',
  'nonDefenseDiscretionaryGDP2026',
  'nonDefenseDiscretionaryRealGrowth',
  'otherMandatoryGDP2026',
  'policyHorizonYears',
  'policyHorizonDebtTargetGDP',
  'debtPaydownTargetGDP',
  'debtPaydownSurplusCapGDP',
  'customRevenueCapBalanceGDP',
  'peakDebtCeilingGDP',
] as const satisfies readonly (keyof ModelAssumptions)[]

export function validateModelAssumptions(
  assumptions: ModelAssumptions,
): AssumptionValidationIssue[] {
  const issues: AssumptionValidationIssue[] = []
  const add = (key: keyof ModelAssumptions, message: string) =>
    issues.push({ key, message })

  for (const key of numericKeys) {
    if (!Number.isFinite(assumptions[key])) add(key, 'Enter a finite number.')
  }
  if (issues.length > 0) return issues
  for (const key of ['fullRetirementAge', 'socialSecurityReformFRA', 'socialSecurityClaimAge', 'medicareEligibilityAge'] as const)
    if (!Number.isInteger(assumptions[key])) add(key, 'Use whole years.')
  if (assumptions.socialSecurityClaimAge < 62 || assumptions.socialSecurityClaimAge > 80) add('socialSecurityClaimAge', 'Claiming age must be 62–80.')
  if (assumptions.qualifyingEarnings2026 <= 0) add('qualifyingEarnings2026', 'Qualifying earnings must be positive.')
  if (assumptions.vestingYears <= 0) add('vestingYears', 'Full-benefit years must be positive.')
  if(!Number.isInteger(assumptions.minimumQualifyingYears??0)||(assumptions.minimumQualifyingYears??0)<0||(assumptions.minimumQualifyingYears??0)>assumptions.vestingYears)
    add('minimumQualifyingYears','Minimum qualifying years must be a whole number no greater than full-benefit years.')
  if(!['representative','synthetic'].includes(assumptions.retirementCareerModel??'representative'))add('retirementCareerModel','Unrecognized career model.')
  if(!['actuarial','statutory'].includes(assumptions.flatBenefitClaimAdjustment??'actuarial'))add('flatBenefitClaimAdjustment','Unrecognized flat benefit claim adjustment.')
  if (assumptions.actuarialDiscountRate < 0 || assumptions.actuarialDiscountRate > 0.1) add('actuarialDiscountRate', 'Use a real discount rate from 0% to 10%.')
  if (assumptions.medicareSupportGDPShare < 0 || assumptions.medicareSupportGDPShare > 0.15) add('medicareSupportGDPShare', 'Support pool must be 0%–15% of GDP.')
  if (!['gdpShare', 'perPerson'].includes(assumptions.medicareFundingMode)) add('medicareFundingMode', 'Choose a recognized support rule.')
  if (!['current', 'flatTransition', 'progressivePriceIndexing'].includes(assumptions.socialSecurityInitialBenefitMode))
    add('socialSecurityInitialBenefitMode', 'Choose a recognized Social Security initial benefit formula.')
  if (assumptions.socialSecurityPPIProtectedPercentile < 0.30 || assumptions.socialSecurityPPIProtectedPercentile > 0.90)
    add('socialSecurityPPIProtectedPercentile', 'Use a protected percentile from 30% to 90%.')
  if (!['current', 'chainedCpi', 'cap', 'custom'].includes(assumptions.socialSecurityCOLAMode))
    add('socialSecurityCOLAMode', 'Choose a recognized Social Security COLA rule.')
  if (assumptions.socialSecurityCOLACap < 0 || assumptions.socialSecurityCOLACap > 0.10)
    add('socialSecurityCOLACap', 'Use a COLA cap from 0% to 10%.')
  if (assumptions.socialSecurityCOLAAdjustment < -0.05 || assumptions.socialSecurityCOLAAdjustment > 0.05)
    add('socialSecurityCOLAAdjustment', 'Use a COLA adjustment from -5 to +5 percentage points.')
  if (assumptions.socialSecurityDollarCOLACapPercentile !== null &&
    (assumptions.socialSecurityDollarCOLACapPercentile < 0.50 || assumptions.socialSecurityDollarCOLACapPercentile > 0.90))
    add('socialSecurityDollarCOLACapPercentile', 'Use a dollar COLA cap percentile from 50% to 90%.')
  if (!['cbo', 'growth'].includes(assumptions.nonDefenseDiscretionaryMode)) add('nonDefenseDiscretionaryMode', 'Choose a recognized spending path.')

  if (!fundingStrategies.includes(assumptions.fundingStrategy)) {
    add('fundingStrategy', 'Select a recognized financing strategy.')
  }

  if (assumptions.endYear <= assumptions.reformYear) {
    add('endYear', 'The simulation end year must follow the reform year.')
  }
  if (
    !Number.isInteger(assumptions.policyHorizonYears) ||
    assumptions.policyHorizonYears < 2 ||
    assumptions.reformYear + assumptions.policyHorizonYears - 1 >
      assumptions.endYear
  ) {
    add(
      'policyHorizonYears',
      'The policy horizon must be a whole number of years within the simulation.',
    )
  }
  if (assumptions.benefitPhaseInYears <= 0) {
    add('benefitPhaseInYears', 'The phase-in must be at least one year.')
  }
  if (assumptions.socialSecurityBenefitCap2026 !== null &&
    (!Number.isFinite(assumptions.socialSecurityBenefitCap2026) || assumptions.socialSecurityBenefitCap2026 <= 0)) {
    add('socialSecurityBenefitCap2026', 'The annual benefit cap must be positive.')
  }
  if (assumptions.socialSecurityReformFRA < 62 || assumptions.socialSecurityReformFRA > 80) {
    add('socialSecurityReformFRA', 'Social Security reform FRA must be 62–80.')
  }
  if (assumptions.fullRetirementAge < 0 || assumptions.fullRetirementAge >= assumptions.maxModeledAge) {
    add('fullRetirementAge', 'Retirement age must be below the maximum modeled age.')
  }
  if (assumptions.medicareEligibilityAge < 0 || assumptions.medicareEligibilityAge >= assumptions.maxModeledAge) {
    add('medicareEligibilityAge', 'Medicare eligibility age must be below the maximum modeled age.')
  }
  if (assumptions.medicareYearA < assumptions.reformYear) {
    add('medicareYearA', 'Year A cannot precede the reform year.')
  }
  if (assumptions.medicareYearB < assumptions.medicareYearA) {
    add('medicareYearB', 'Year B must be the same as or later than Year A.')
  }
  if (assumptions.medicareYearB > assumptions.endYear) {
    add('medicareYearB', 'Year B must fall within the simulation horizon.')
  }
  if (assumptions.realEndowmentYield <= -1) {
    add('realEndowmentYield', 'The real endowment yield must be greater than -100%.')
  }
  if (assumptions.realGDPGrowth <= -1) {
    add('realGDPGrowth', 'Real GDP growth must be greater than -100%.')
  }
  if (assumptions.realWageGrowthDeviation <= -0.1 || assumptions.realWageGrowthDeviation >= 0.1) {
    add('realWageGrowthDeviation', 'Use a real-wage deviation between -10 and +10 percentage points.')
  }
  if (assumptions.inflation <= -1) {
    add('inflation', 'Inflation must be greater than -100%.')
  }
  if (assumptions.cohortSizeGrowth <= -1) {
    add('cohortSizeGrowth', 'Cohort-size growth must be greater than -100%.')
  }
  if (assumptions.currentLawSSBenefitRealGrowth <= -1) {
    add(
      'currentLawSSBenefitRealGrowth',
      'Current-law Social Security benefit growth must be greater than -100%.',
    )
  }
  if (assumptions.premiumSupportRealGrowth <= -1) {
    add('premiumSupportRealGrowth', 'Real premium-support growth must be greater than -100%.')
  }
  if (assumptions.legacyMedicareRealGrowth <= -1) {
    add(
      'legacyMedicareRealGrowth',
      'Legacy Medicare cost growth must be greater than -100%.',
    )
  }
  if (
    assumptions.legacyMedicareHIShare2026 < 0 ||
    assumptions.legacyMedicareHIShare2026 > 1
  ) {
    add(
      'legacyMedicareHIShare2026',
      'The Medicare Part A share must be between 0% and 100%.',
    )
  }
  if (assumptions.nonDefenseDiscretionaryRealGrowth <= -1) {
    add(
      'nonDefenseDiscretionaryRealGrowth',
      'Real nondefense discretionary growth must be greater than -100%.',
    )
  }
  if (assumptions.debtRatePassThrough < 0 || assumptions.debtRatePassThrough > 1) {
    add('debtRatePassThrough', 'Refinancing speed must be between 0% and 100%.')
  }
  if (assumptions.flatBenefitFPLMultiple < 0) {
    add('flatBenefitFPLMultiple', 'The flat benefit cannot be negative.')
  }
  if (assumptions.premiumSupport2026 < 0) {
    add('premiumSupport2026', 'Premium support cannot be negative.')
  }
  if (assumptions.startingNominalGDPBillions <= 0) {
    add('startingNominalGDPBillions', 'Starting nominal GDP must be positive.')
  }
  if (assumptions.startingDebtGDP < 0) {
    add('startingDebtGDP', 'Starting debt cannot be negative.')
  }
  if (assumptions.policyHorizonDebtTargetGDP < 0) {
    add(
      'policyHorizonDebtTargetGDP',
      'The policy-horizon debt target cannot be negative.',
    )
  }
  if (assumptions.debtPaydownTargetGDP < 0 || assumptions.debtPaydownTargetGDP > assumptions.startingDebtGDP) {
    add(
      'debtPaydownTargetGDP',
      'The long-run debt target must be between 0% and the starting debt ratio.',
    )
  }
  if (!['totalBalance', 'primaryBalance', 'customOverallBalance'].includes(assumptions.revenueCapBasis)) {
    add('revenueCapBasis', 'Choose total, primary, or custom budget balance.')
  }
  if (assumptions.customRevenueCapBalanceGDP < -0.10 || assumptions.customRevenueCapBalanceGDP > 0.10) {
    add('customRevenueCapBalanceGDP', 'Custom overall balance must be between -10% and +10% of GDP.')
  }
  if (assumptions.debtPaydownSurplusCapGDP < 0 || assumptions.debtPaydownSurplusCapGDP > 0.10) {
    add(
      'debtPaydownSurplusCapGDP',
      'The debt-paydown surplus cap must be between 0% and 10% of GDP.',
    )
  }
  if (assumptions.peakDebtCeilingGDP < assumptions.startingDebtGDP) {
    add(
      'peakDebtCeilingGDP',
      'The peak-debt ceiling cannot be below starting debt.',
    )
  }
  if (
    assumptions.policyHorizonDebtTargetGDP >
    assumptions.peakDebtCeilingGDP
  ) {
    add(
      'policyHorizonDebtTargetGDP',
      'The endpoint debt target cannot exceed the peak-debt ceiling.',
    )
  }
  if (assumptions.otherOASDIGDP < 0)
    add('otherOASDIGDP', 'The other-OASDI share cannot be negative.')
  if (assumptions.under65MedicareGDP < 0)
    add('under65MedicareGDP', 'The under-65 Medicare share cannot be negative.')
  if (assumptions.nonDefenseDiscretionaryGDP2026 < 0)
    add(
      'nonDefenseDiscretionaryGDP2026',
      'The nondefense discretionary share cannot be negative.',
    )
  if (assumptions.otherMandatoryGDP2026 < 0)
    add(
      'otherMandatoryGDP2026',
      'The other-mandatory share cannot be negative.',
    )

  return issues
}
