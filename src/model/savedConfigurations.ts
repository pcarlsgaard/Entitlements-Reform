import { defaultAssumptions } from './defaults'
import { eligiblePopulationMillions } from './demographics'
import { defaultCombinedPolicy } from './combined'
import { defaultHealthPolicySettings } from '../tax/model/health'
import { defaultPersonalAccountSettings } from './personalAccountReform'
import type { CombinedPolicy } from './combined'
import { exampleHouseholds } from './householdScenario'
import type { ExampleHousehold } from './householdScenario'
import { transferProgramIds } from '../tax/model/transfers'
import { SSA_TRUSTEES_LONG_RUN_REAL_COVERED_WAGE_GROWTH } from '../data/trustees2026'
import { defaultOtherSpendingPolicy } from './otherSpending'

export const configurationStorageKey = 'entitlements-reform.configurations.v1'

export interface ScenarioState {
  policy: CombinedPolicy
  householdProfiles: ExampleHousehold[]
  householdYear: number
  householdSelectedId: string
}

export interface SavedConfiguration {
  format: 'entitlements-reform-configuration'
  version: 1
  id: string
  name: string
  savedAt: string
  scenario: ScenarioState
  /** True only for an older save migrated from wage-indexed reform thresholds. */
  migratedToCpi?: true
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function assertShape(reference: unknown, value: unknown, path: string): void {
  if (path === 'policy.tax.progressiveIntermediateStartPerAdult' && value === null) return
  // Legacy saved policies have no flexible schedule. The final band has no ceiling.
  if (path === 'policy.tax.progressiveWageBrackets' && value === null) return
  if (path === 'policy.tax.progressiveWageBrackets[].upperPerAdult' && value === null) return
  if (reference === null) {
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value)))
      throw new Error(`${path} must be a number or null.`)
  } else if (typeof reference === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e9)
      throw new Error(`${path} must be a finite number.`)
  } else if (typeof reference === 'string' || typeof reference === 'boolean') {
    if (typeof value !== typeof reference) throw new Error(`${path} has the wrong type.`)
  } else if (Array.isArray(reference)) {
    if (!Array.isArray(value)) throw new Error(`${path} must be a list.`)
    for (const item of value) assertShape(reference[0] ?? 0, item, `${path}[]`)
  } else if (record(reference)) {
    if (!record(value)) throw new Error(`${path} must be an object.`)
    for (const [key, expected] of Object.entries(reference)) assertShape(expected, value[key], `${path}.${key}`)
  }
}

function oneOf(value: unknown, allowed: readonly string[], path: string): void {
  if (!allowed.includes(value as string)) throw new Error(`${path} is not recognized.`)
}

function within(value: number, low: number, high: number, path: string): void {
  if (value < low || value > high) throw new Error(`${path} is outside the simulator range.`)
}

/** Validate imported or browser-stored data before it reaches the fiscal engine. */
export function parseConfiguration(json: string): SavedConfiguration {
  let raw: unknown
  try { raw = JSON.parse(json) } catch { throw new Error('This is not valid JSON.') }
  if (!record(raw) || raw.format !== 'entitlements-reform-configuration' || raw.version !== 1)
    throw new Error('This is not a supported simulator configuration (version 1).')
  if (typeof raw.id !== 'string' || raw.id.length > 100 || !raw.id ||
      typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 80 ||
      typeof raw.savedAt !== 'string' || !Number.isFinite(Date.parse(raw.savedAt)) || !record(raw.scenario))
    throw new Error('The configuration header is incomplete.')
  const scenario = raw.scenario
  // Additive v1 migration: preserve existing choices; new GDP-pool generosity
  // matches the saved 2026 per-person grant. The original JSON remains untouched.
  if (record(scenario.policy)) {
    if (record(scenario.policy.tax) &&
        scenario.policy.tax.progressiveWageBrackets === undefined)
      scenario.policy.tax.progressiveWageBrackets = null
    if(record(scenario.policy.tax)){
      if(scenario.policy.tax.progressiveWageBracketIndexation==='averageWage'){
        scenario.policy.tax.progressiveWageBracketIndexation='cpi'
        raw.migratedToCpi=true
      }
      for(const key of ['wageTaxFilingBasis','progressiveWageBracketIndexation','matchTopWageRateToBusiness'] as const)
        if(scenario.policy.tax[key]===undefined)scenario.policy.tax[key]=defaultCombinedPolicy.tax[key]
    }
    if (scenario.policy.personalAccounts === undefined) scenario.policy.personalAccounts={...defaultPersonalAccountSettings}
    if(record(scenario.policy.personalAccounts)){
      if(scenario.policy.personalAccounts.coveredEarningsCapIndexation==='averageWage'){
        if(scenario.policy.personalAccounts.coveredEarningsCap2026!=null)raw.migratedToCpi=true
        scenario.policy.personalAccounts.coveredEarningsCapIndexation='cpi'
      }
      for(const [key,value] of Object.entries(defaultPersonalAccountSettings))
        if(scenario.policy.personalAccounts[key]===undefined)scenario.policy.personalAccounts[key]=value
    }
    if(record(scenario.policy.assumptions)){
      for(const key of ['minimumQualifyingYears','retirementCareerModel','flatBenefitClaimAdjustment'] as const)
        if(scenario.policy.assumptions[key]===undefined)scenario.policy.assumptions[key]=defaultAssumptions[key]
    }
    if (record(scenario.policy.health) && scenario.policy.health.nonPolicyholderTreatment === undefined)
      scenario.policy.health.nonPolicyholderTreatment = 'continueFamilyPolicy'
    if (record(scenario.policy.health) && scenario.policy.health.esiAcaTransitionShare === undefined)
      scenario.policy.health.esiAcaTransitionShare = 0
    if (record(scenario.policy.health)) {
      // Existing saved configurations remain on the historical credit pathway.
      const health = scenario.policy.health
      if (health.universalPriceCalibration === undefined && health.pathway === 'advantageForAll') {
        health.universalPriceCalibration = 'legacy'
        if (health.universalSecondLowestBidFactor === undefined) health.universalSecondLowestBidFactor = 0.96
      }
      // Preserve historical Medicaid scoring for old saves; the new service model is opt-in on import.
      if (health.universalMedicaidOffset === undefined) health.universalMedicaidOffset = 'acuteOnly'
      if (health.universalPriceCalibration === undefined) health.universalPriceCalibration = 'acaMedicare2026'
      for (const key of [
        'universalNonclaimsShare', 'universalUnder65UtilizationIncrease', 'universalSeniorUtilizationIncrease',
        'universalProviderPriceChange', 'universalParallelPayerShare', 'universalMedicaidLtssShare',
        'universalMedicaidOtherReserveShare',
        'pathway', 'universalBenchmark', 'universalPriceCalibration', 'universalBidMultiplier', 'universalTargetActuarialValue',
        'universalSecondLowestBidFactor', 'universalMemberPremiumMonthly2026',
        'universalBidRealGrowth', 'universalMemberPremiumRealGrowth',
        'universalRuralSupportBillions2026', 'universalMedicaidOffset',
      ] as const) {
        if (health[key] === undefined) health[key] = defaultHealthPolicySettings[key]
      }
    }
    if (scenario.policy.spendingEnabled === undefined) scenario.policy.spendingEnabled = false
    if (scenario.policy.otherSpending === undefined)
      scenario.policy.otherSpending = structuredClone(defaultOtherSpendingPolicy)
  }
  if (record(scenario.policy) && record(scenario.policy.assumptions)) {
    const a = scenario.policy.assumptions
    const lackedAnyWageControl = a.realWageGrowth === undefined && a.realWageGrowthDeviation === undefined
    if (a.realWageGrowthDeviation === undefined) {
      a.realWageGrowthDeviation = typeof a.realWageGrowth === 'number'
        ? a.realWageGrowth - SSA_TRUSTEES_LONG_RUN_REAL_COVERED_WAGE_GROWTH
        : defaultAssumptions.realWageGrowthDeviation
    }
    delete a.realWageGrowth
    // Briefly deployed financing-policy selector: preserve the user's selected
    // balance reference and surplus allowance, but stop replacing tax receipts.
    if (a.revenueCapBasis === undefined && record(scenario.policy) &&
        record(scenario.policy.revenuePolicy)) {
      const prior = scenario.policy.revenuePolicy
      if (prior.mode === 'primaryBalance' || prior.mode === 'totalBalance') {
        a.revenueCapBasis = prior.mode
        if (typeof prior.additionalRevenueGDP === 'number' &&
            Number.isFinite(prior.additionalRevenueGDP))
          a.debtPaydownSurplusCapGDP = prior.additionalRevenueGDP
      }
    }
    if (record(scenario.policy)) delete scenario.policy.revenuePolicy
    const additions = ['qualifyingEarnings2026', 'averageWorkingYears', 'averageAnnualEarnings2026',
      'actuarialDiscountRate', 'medicareFundingMode', 'realWageGrowthDeviation', 'debtPaydownTargetGDP',
      'debtPaydownSurplusCapGDP', 'revenueCapBasis', 'customRevenueCapBalanceGDP', 'socialSecurityInitialBenefitMode', 'socialSecurityPPIProtectedPercentile',
      'socialSecurityReformFRA', 'socialSecurityCOLAMode', 'socialSecurityCOLACap',
      'socialSecurityCOLAAdjustment', 'socialSecurityDollarCOLACapPercentile'] as const
    for (const key of additions) if (a[key] === undefined) a[key] = defaultAssumptions[key]
    // Pre-split configurations carried the old 0.5% stylized SS award-growth default.
    // Move that untouched legacy default to the 2026 Trustees wage-growth central value.
    if (lackedAnyWageControl && a.currentLawSSBenefitRealGrowth === 0.005)
      a.currentLawSSBenefitRealGrowth = defaultAssumptions.currentLawSSBenefitRealGrowth
    if (a.nonDefenseDiscretionaryMode === undefined) a.nonDefenseDiscretionaryMode =
      a.nonDefenseDiscretionaryGDP2026 === defaultAssumptions.nonDefenseDiscretionaryGDP2026 &&
      a.nonDefenseDiscretionaryRealGrowth === defaultAssumptions.nonDefenseDiscretionaryRealGrowth ? 'cbo' : 'growth'
    if (a.socialSecurityClaimAge === undefined) a.socialSecurityClaimAge = a.fullRetirementAge
    if (a.medicareSupportGDPShare === undefined) {
      const migrated = { ...defaultAssumptions, ...a } as typeof defaultAssumptions
      a.medicareSupportGDPShare = Number(a.premiumSupport2026) *
        eligiblePopulationMillions(2026, migrated.medicareEligibilityAge, migrated) /
        (1000 * migrated.startingNominalGDPBillions)
    }
  }
  if (Array.isArray(scenario.householdProfiles)) for (const item of scenario.householdProfiles) {
    if (!record(item)) continue
    if (item.primaryClaimAge === undefined) item.primaryClaimAge = null
    if (item.spouseClaimAge === undefined) item.spouseClaimAge = null
    if (item.primaryCreditedYears2026 === undefined) item.primaryCreditedYears2026 = Math.max(0, Math.min(35, Number(item.primaryAge2026) - 22))
    if (item.spouseCreditedYears2026 === undefined) item.spouseCreditedYears2026 = Math.max(0, Math.min(35, Number(item.spouseAge2026) - 22))
  }
  assertShape(defaultCombinedPolicy, scenario.policy, 'policy')
  if (!record(scenario.policy)) throw new Error('Missing policy.')
  const policy = scenario.policy as unknown as CombinedPolicy
  oneOf(policy.baselineMode, ['scheduled', 'payable'], 'baseline mode')
  within(policy.personalAccounts.requiredContributionRate,0,0.25,'mandatory account saving rate')
  within(policy.personalAccounts.expectedRealReturn,0,0.12,'expected real account return')
  within(policy.personalAccounts.governmentMatchCap2026,0,25000,'annual matching cap')
  const accounts=policy.personalAccounts
  if(accounts.coveredEarningsCap2026!=null)within(accounts.coveredEarningsCap2026,0,1_000_000,'covered earnings cap')
  oneOf(accounts.coveredEarningsCapIndexation,['cpi'],'covered earnings cap index')
  oneOf(accounts.coveredEarningsBase,['cashWage','taxableCompensation'],'covered earnings base')
  if(accounts.lifetimeFundingTargetMultiple!=null)within(accounts.lifetimeFundingTargetMultiple,1,3,'lifetime funding target')
  within(accounts.lifetimeFundingTargetRealDiscountRate??.023,0,.10,'lifetime funding valuation yield')
  oneOf(accounts.lifetimeFundingTargetBenefitBasis,['fullGuaranteedBenefitAtClaimAge'],'lifetime funding basis')
  if(accounts.lifetimeFundingTargetAnnualReassessment!==true || accounts.excludeExcessAccountIncomeFromClawback!==true)
    throw new Error('The account model requires annual funding reassessment and retained excess private income.')
  oneOf(policy.tax.wageTaxFilingBasis,['joint','individual'],'wage tax filing basis')
  oneOf(policy.tax.progressiveWageBracketIndexation,['cpi'],'wage bracket index')
  oneOf(policy.assumptions.retirementCareerModel,['representative','synthetic'],'retirement career model')
  oneOf(policy.assumptions.flatBenefitClaimAdjustment,['actuarial','statutory'],'flat benefit claim adjustment')
  const minimum=policy.assumptions.minimumQualifyingYears??0
  within(minimum,0,policy.assumptions.vestingYears,'minimum qualifying years')
  if(!Number.isInteger(minimum))throw new Error('Minimum qualifying years must be a whole number.')
  oneOf(policy.assumptions.revenueCapBasis, ['totalBalance','primaryBalance','customOverallBalance'], 'revenue cap basis')
  within(policy.assumptions.customRevenueCapBalanceGDP, -0.10, 0.10, 'custom overall budget balance')
  oneOf(policy.tax.wageTaxMode, ['flat', 'progressive'], 'wage tax mode')
  oneOf(policy.tax.adultCreditMode, ['earned', 'universal'], 'adult credit mode')
  oneOf(policy.tax.adultCreditEarningsBase, ['cash', 'compensation'], 'earnings base')
  oneOf(policy.health.pathway, ['purchaseCredits', 'advantageForAll'], 'health coverage pathway')
  oneOf(policy.health.universalMedicaidOffset, ['serviceBased', 'acuteOnly', 'full'], 'Medicaid spending offset')
  oneOf(policy.health.universalPriceCalibration, ['claims2026', 'acaMedicare2026', 'legacy'], 'universal price calibration')
  oneOf(policy.health.universalBenchmark, ['average', 'secondLowest'], 'universal benchmark')
  within(policy.health.universalNonclaimsShare, 0, 0.30, 'nonclaims share')
  within(policy.health.universalUnder65UtilizationIncrease, 0, 0.50, 'under-65 utilization increase')
  within(policy.health.universalSeniorUtilizationIncrease, 0, 0.50, 'senior utilization increase')
  within(policy.health.universalProviderPriceChange, -0.25, 0.50, 'provider price change')
  within(policy.health.universalParallelPayerShare, 0, 0.20, 'parallel-payer share')
  within(policy.health.universalMedicaidLtssShare, 0, 0.60, 'Medicaid LTSS share')
  within(policy.health.universalMedicaidOtherReserveShare, 0, 0.20, 'Medicaid other reserve')
  within(policy.health.universalBidMultiplier, 0.5, 2, 'gross plan bid multiplier')
  within(policy.health.universalTargetActuarialValue, 0.7, 1, 'standard plan actuarial value')
  within(policy.health.universalSecondLowestBidFactor, 0.5, 1, 'second-lowest bid factor')
  within(policy.health.universalMemberPremiumMonthly2026, 0, 10000, 'monthly member premium')
  within(policy.health.universalBidRealGrowth, -0.03, 0.10, 'all-age real healthcare cost growth')
  within(policy.health.universalMemberPremiumRealGrowth, -0.03, 0.10, 'real member-premium growth')
  within(policy.health.universalRuralSupportBillions2026, 0, 500, 'rural capacity support')
  oneOf(policy.health.redistributionRule, ['nationalEqual', 'employerCellEqual', 'ownContribution'], 'redistribution')
  oneOf(policy.health.recipientScope, ['policyholders', 'coveredWorkers'], 'recipient scope')
  oneOf(policy.health.nonPolicyholderTreatment, ['continueFamilyPolicy', 'asModeled', 'exclude'], 'ESI non-policyholder treatment')
  within(policy.health.esiAcaTransitionShare ?? 0, 0, 1, 'ESI Marketplace transition share')
  oneOf(policy.assumptions.fundingStrategy, ['paygo', 'socialSecurityOnly', 'medicareOnly', 'both', 'socialSecurityFirst', 'savingsFundedSequential'], 'funding strategy')
  if (![0, 18].includes(policy.assumptions.prefundingStartAge) ||
      policy.assumptions.reformYear !== 2026 || policy.assumptions.endYear !== 2095 ||
      policy.assumptions.maxModeledAge !== 110 || policy.assumptions.benefitPhaseInYears < 1 ||
      policy.assumptions.medicareYearB < policy.assumptions.medicareYearA ||
      policy.assumptions.medicareYearA < 2026 || policy.assumptions.medicareYearB > 2095)
    throw new Error('The configuration has incompatible horizon or transition settings.')
  oneOf(policy.assumptions.medicareFundingMode, ['gdpShare', 'perPerson'], 'Medicare funding rule')
  oneOf(policy.assumptions.socialSecurityInitialBenefitMode, ['current', 'flatTransition', 'progressivePriceIndexing'], 'Social Security initial benefit formula')
  oneOf(policy.assumptions.socialSecurityCOLAMode, ['current', 'chainedCpi', 'cap', 'custom'], 'Social Security COLA rule')
  oneOf(policy.assumptions.nonDefenseDiscretionaryMode, ['cbo', 'growth'], 'NDD rule')
  oneOf(policy.otherSpending.defenseMode, ['currentLaw', 'onePercentNominal', 'nominalFreeze', 'customNominal'], 'defense spending rule')
  oneOf(policy.otherSpending.nonDefenseMode, ['currentLaw', 'onePercentNominal', 'nominalFreeze', 'customNominal'], 'nondefense spending rule')
  oneOf(policy.otherSpending.farmSubsidyPolicy, ['currentLaw', 'reverse2025Expansion', 'eliminateAll'], 'farm subsidy rule')
  within(policy.otherSpending.defenseCustomNominalGrowth, -0.10, 0.15, 'custom defense nominal growth')
  within(policy.otherSpending.nonDefenseCustomNominalGrowth, -0.10, 0.15, 'custom nondefense nominal growth')
  for (const key of ['fullRetirementAge', 'socialSecurityReformFRA', 'socialSecurityClaimAge', 'medicareEligibilityAge', 'medicareYearA', 'medicareYearB'] as const)
    if (!Number.isInteger(policy.assumptions[key])) throw new Error(`${key} requires whole years.`)
  within(policy.assumptions.socialSecurityClaimAge, 62, 80, 'claim age')
  within(policy.assumptions.socialSecurityReformFRA, 62, 80, 'Social Security reform FRA')
  within(policy.assumptions.socialSecurityPPIProtectedPercentile, 0.30, 0.90, 'PPI protected percentile')
  within(policy.assumptions.vestingYears, 1, 60, 'full-benefit working years')
  within(policy.assumptions.qualifyingEarnings2026, 1, 100000, 'qualifying earnings')
  within(policy.assumptions.averageWorkingYears, 0, 60, 'representative working years')
  within(policy.assumptions.averageAnnualEarnings2026, 0, 1000000, 'representative earnings')
  within(policy.assumptions.actuarialDiscountRate, 0, 0.10, 'actuarial discount rate')
  within(policy.assumptions.socialSecurityCOLACap, 0, 0.10, 'Social Security COLA cap')
  within(policy.assumptions.socialSecurityCOLAAdjustment, -0.05, 0.05, 'Social Security COLA adjustment')
  if (policy.assumptions.socialSecurityDollarCOLACapPercentile !== null)
    within(policy.assumptions.socialSecurityDollarCOLACapPercentile, 0.50, 0.90, 'dollar COLA cap percentile')
  within(policy.assumptions.medicareSupportGDPShare, 0, 0.15, 'senior support GDP share')
  within(policy.assumptions.fullRetirementAge, 62, 80, 'retirement age')
  within(policy.assumptions.medicareEligibilityAge, 60, 80, 'Medicare eligibility age')
  within(policy.assumptions.benefitPhaseInYears, 1, 70, 'benefit phase-in')
  within(policy.assumptions.realGDPGrowth, -0.02, 0.06, 'real GDP growth')
  within(policy.assumptions.inflation, 0, 0.08, 'inflation')
  within(policy.tax.rate, 0, 0.7, 'tax rate')
  if (policy.tax.progressiveWageBrackets !== null) {
    const bands = policy.tax.progressiveWageBrackets
    if (!Array.isArray(bands) || bands.length < 3 || bands.length > 5)
      throw new Error('The custom wage schedule requires 3–5 brackets.')
    let previousUpper = 0
    let previousRate = 0
    for (const [i, band] of bands.entries()) {
      if (!record(band) || typeof band.rate !== 'number' ||
          !Number.isFinite(band.rate) || band.rate < previousRate || band.rate > 0.7)
        throw new Error('Wage tax rates must increase monotonically and stay within 0–70%.')
      const isLast = i === bands.length - 1
      if (isLast ? band.upperPerAdult !== null
        : typeof band.upperPerAdult !== 'number' ||
          !Number.isFinite(band.upperPerAdult) ||
          band.upperPerAdult <= previousUpper || band.upperPerAdult > 1_000_000)
        throw new Error('Wage bracket thresholds must rise and end with an unlimited band.')
      if (!isLast) previousUpper = band.upperPerAdult as number
      previousRate = band.rate
    }
    if (policy.tax.matchTopWageRateToBusiness && Math.abs(previousRate-policy.tax.rate)>1e-9)
      throw new Error('Linked top wage and business tax rates must match.')
  }
  within(policy.dynamic.phaseInYears, 1, 30, 'labor phase-in')
  within(policy.dynamic.capitalPhaseInYears, 1, 30, 'capital phase-in')
  if (policy.assumptions.socialSecurityBenefitCap2026 !== null)
    within(policy.assumptions.socialSecurityBenefitCap2026, 1000, 200000, 'Social Security cap')
  if (!Array.isArray(scenario.householdProfiles) || scenario.householdProfiles.length !== exampleHouseholds.length)
    throw new Error('The household examples are incomplete.')
  for (const example of exampleHouseholds) {
    const imported = scenario.householdProfiles.find((item: unknown) => record(item) && item.id === example.id)
    assertShape({ ...example, childAges2026: [0], manualAnnualBenefits2026: {} }, imported, example.id)
    const profile = imported as ExampleHousehold
    oneOf(profile.filingStatus, ['single', 'married'], 'filing status')
    oneOf(profile.coverage, ['esi', 'nongroup', 'uninsured', 'public'], 'coverage')
    within(profile.primaryAge2026, 18, 105, 'first adult age')
    within(profile.spouseAge2026, 18, 105, 'spouse age')
    within(profile.primaryWage2026, 0, 1e6, 'first adult wages')
    within(profile.spouseWage2026, 0, 1e6, 'spouse wages')
    for (const claim of [profile.primaryClaimAge, profile.spouseClaimAge]) if (claim !== null) within(claim, 62, 80, 'household claim age')
    within(profile.primaryCreditedYears2026, 0, Math.max(0, profile.primaryAge2026 - 14), 'past work credits')
    within(profile.spouseCreditedYears2026, 0, Math.max(0, profile.spouseAge2026 - 14), 'spouse past work credits')
    within(profile.workThroughAge, 18, 80, 'work stop age')
    if (profile.childAges2026.length > 4 || profile.childAges2026.some(age => !Number.isInteger(age) || age < 0 || age > 17))
      throw new Error('Child ages must be between 0 and 17 (up to four children).')
    if (!record(profile.manualAnnualBenefits2026) || Object.entries(profile.manualAnnualBenefits2026).some(([key, amount]) =>
      !transferProgramIds.includes(key as typeof transferProgramIds[number]) ||
      typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || amount > 1e6))
      throw new Error('A manual transfer amount is invalid.')
  }
  if (typeof scenario.householdYear !== 'number' || !Number.isInteger(scenario.householdYear) ||
      scenario.householdYear < 2026 || scenario.householdYear > 2095 ||
      typeof scenario.householdSelectedId !== 'string' ||
      !exampleHouseholds.some(item => item.id === scenario.householdSelectedId))
    throw new Error('The household selection or year is invalid.')
  if(raw.migratedToCpi!==true)delete raw.migratedToCpi
  // Return a detached snapshot. Future versions can migrate at this boundary.
  return structuredClone(raw) as unknown as SavedConfiguration
}

export function makeConfiguration(name: string, scenario: ScenarioState, id: string = crypto.randomUUID()): SavedConfiguration {
  return parseConfiguration(JSON.stringify({
    format: 'entitlements-reform-configuration', version: 1, id,
    name: name.trim().slice(0, 80), savedAt: new Date().toISOString(), scenario,
  }))
}

export function parseConfigurationLibrary(json: string | null): SavedConfiguration[] {
  if (json === null) return []
  let raw: unknown
  try { raw = JSON.parse(json) } catch { throw new Error('Saved configurations in this browser could not be read.') }
  if (!Array.isArray(raw)) throw new Error('Saved configurations in this browser are invalid.')
  return raw.map(item => parseConfiguration(JSON.stringify(item)))
}
