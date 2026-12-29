export type FundingStartAge = 0 | 18

export type EntitlementDesign = 'reform' | 'currentLaw'

export type CurrentLawBaselineMode = 'scheduled' | 'payable'

/** Reference budget balance against which the tax-schedule revenue cap is measured. */
export type RevenueCapBasis = 'totalBalance' | 'primaryBalance' | 'customOverallBalance'

export type SocialSecurityCOLAMode = 'current' | 'chainedCpi' | 'cap' | 'custom'

export type SocialSecurityInitialBenefitMode =
  | 'current'
  | 'flatTransition'
  | 'progressivePriceIndexing'

export type FundingStrategy =
  | 'paygo'
  | 'socialSecurityOnly'
  | 'medicareOnly'
  | 'both'
  | 'socialSecurityFirst'
  | 'savingsFundedSequential'

export interface ModelAssumptions {
  reformYear: number
  endYear: number
  maxModeledAge: number
  benefitPhaseInYears: number
  /** Initial retired-worker benefit formula used in the reform scenario. */
  socialSecurityInitialBenefitMode: SocialSecurityInitialBenefitMode
  /** AIME percentile protected from progressive price indexing, expressed 0–1. */
  socialSecurityPPIProtectedPercentile: number
  flatBenefitFPLMultiple: number
  individualFPL2026: number
  realFPLGrowth: number
  fullRetirementAge: number
  /** Full retirement age used by modular earnings-related reforms; current law remains age 67. */
  socialSecurityReformFRA: number
  /** Optional CPI-indexed cap on a retiree's annual Social Security benefit (2026 dollars). */
  socialSecurityBenefitCap2026: number | null
  /** Post-award COLA rule for the reformed OASI retired-worker stream. */
  socialSecurityCOLAMode: SocialSecurityCOLAMode
  /** Maximum annual COLA when socialSecurityCOLAMode is 'cap'. */
  socialSecurityCOLACap: number
  /** Additive annual percentage-point change from CPI when mode is 'custom'. */
  socialSecurityCOLAAdjustment: number
  /** Optional CRFB-style dollar COLA cap, set by benefit percentile (for example 0.75). */
  socialSecurityDollarCOLACapPercentile: number | null
  /** Full-benefit credited years; shorter records receive proportional flat benefits. */
  vestingYears: number
  /** Minimum qualifying years for any flat benefit. Legacy default zero. */
  minimumQualifyingYears?: number
  retirementCareerModel?: 'representative' | 'synthetic'
  flatBenefitClaimAdjustment?: 'actuarial' | 'statutory'
  socialSecurityClaimAge: number
  qualifyingEarnings2026: number
  averageWorkingYears: number
  averageAnnualEarnings2026: number
  actuarialDiscountRate: number
  medicareFundingMode: 'gdpShare' | 'perPerson'
  medicareSupportGDPShare: number
  nonDefenseDiscretionaryMode: 'cbo' | 'growth'
  currentLawSSBenefit2026: number
  currentLawSSBenefitRealGrowth: number
  fundingStrategy: FundingStrategy
  prefundingStartAge: FundingStartAge
  realEndowmentYield: number
  medicareEligibilityAge: number
  /** Federal contribution, not total insurance premium; beneficiary financing is outside this grant. */
  premiumSupport2026: number
  premiumSupportRealGrowth: number
  legacyMedicareCost2026: number
  legacyMedicareRealGrowth: number
  legacyMedicareHIShare2026: number
  medicareYearA: number
  medicareYearB: number
  cohortSizeMillions2026: number
  cohortSizeGrowth: number
  startingNominalGDPBillions: number
  realGDPGrowth: number
  /** Annual percentage-point deviation from the 2026 Trustees real covered-wage path. */
  realWageGrowthDeviation: number
  inflation: number
  startingDebtGDP: number
  baselineRealMarketRate: number
  startingEffectiveNominalRate: number
  debtSensitivity: number
  debtRatePassThrough: number
  otherOASDIGDP: number
  under65MedicareGDP: number
  nonDefenseDiscretionaryGDP2026: number
  nonDefenseDiscretionaryRealGrowth: number
  otherMandatoryGDP2026: number
  policyHorizonYears: number
  policyHorizonDebtTargetGDP: number
  /** Debt/GDP threshold at which further debt paydown stops. */
  debtPaydownTargetGDP: number
  /** Maximum annual overall surplus devoted to debt paydown, as a share of GDP. */
  debtPaydownSurplusCapGDP: number
  /** Budget reference for limiting (never increasing) scheduled revenue. */
  revenueCapBasis: RevenueCapBasis
  /** Overall budget surplus target (signed GDP share), used for custom basis only. */
  customRevenueCapBalanceGDP: number
  peakDebtCeilingGDP: number
}

export interface BenefitShares {
  legacyShare: number
  flatShare: number
}

export interface SSCohortAudit extends BenefitShares {
  birthYear: number
  /** Nominal individual legacy benefit before blend, cap, and aggregate CBO calibration. */
  legacyBenefitPerPerson: number
  flatBenefitPerPerson: number
  claimAge: number
  claimYear: number
  retirementYear: number
  initialCohortMillions: number
  survivingBeneficiariesMillions: number
  survivalFraction: number
  prefunded: boolean
  prefundedShare: number
  legacyPaygoBillions: number
  flatBenefitBillions: number
  flatPaygoBillions: number
  totalCohortSSSpendingBillions: number
}

export interface SocialSecurityYearResult {
  legacyBillions: number
  flatBenefitBillions: number
  flatPaygoBillions: number
  cohorts: SSCohortAudit[]
}

export interface MedicareCohortAudit {
  eligibilityYear: number
  premiumSupportShare: number
  legacyShare: number
  initialCohortMillions: number
  survivingBeneficiariesMillions: number
  prefundedShare: number
  legacyBillions: number
  premiumSupportPaygoBillions: number
}

export interface MedicareYearResult {
  legacyBillions: number
  premiumSupportPaygoBillions: number
  cohorts: MedicareCohortAudit[]
}

export interface EndowmentPerPerson {
  socialSecurityPV: number
  medicarePV: number
  totalPV: number
}

export interface AnnualFundingPlan {
  year: number
  fullSocialSecurityPrefundingCost: number
  socialSecurityPrefunding: number
  socialSecurityPrefundedShare: number
  fullMedicarePrefundingCost: number
  medicarePrefunding: number
  totalPrefunding: number
  avoidedSocialSecurityPaygo: number
  socialSecurityPrefundingDividend: number
  medicarePrefundedShare: number
  availableReformSavings: number
  unusedReformSavings: number
}

export interface PrimaryComponents {
  /** Net federal premium support for all ages; replaces Medicare and Medicaid/Marketplace. */
  universalHealthPremiumSupport: number
  /** Government matching grants in individually owned retirement accounts. */
  personalAccountMatching?:number
  legacySocialSecurity: number
  flatSocialSecurityPaygo: number
  otherOASDI: number
  legacySeniorMedicare: number
  premiumSupportPaygo: number
  under65Medicare: number
  medicaidChipMarketplace: number
  otherMandatory: number
  defenseDiscretionary: number
  nonDefenseDiscretionary: number
  newCohortPrefunding: number
}

export interface SimulationYear extends PrimaryComponents {
  year: number
  nominalGDP: number
  socialSecurityPrefunding: number
  fullSocialSecurityPrefundingCost: number
  socialSecurityPrefundedShare: number
  medicarePrefunding: number
  fullMedicarePrefundingCost: number
  avoidedSocialSecurityPaygo: number
  socialSecurityPrefundingDividend: number
  medicarePrefundedShare: number
  availableReformSavings: number
  unusedReformSavings: number
  totalPrimarySpending: number
  revenue: number
  revenueRate: number
  /** Uncapped revenue rate implied by statutory tax and legacy receipts. */
  scheduledRevenueRate: number
  primaryBalance: number
  primaryDeficit: number
  realTargetInterestRate: number
  nominalTargetInterestRate: number
  effectiveNominalInterestRate: number
  netInterest: number
  totalFederalSpending: number
  overallDeficit: number
  beginningDebt: number
  endingDebt: number
  beginningDebtGDP: number
  endingDebtGDP: number
  debtGDP: number
}

export interface SimulationResult {
  assumptions: ModelAssumptions
  years: SimulationYear[]
  socialSecurityByYear: Map<number, SocialSecurityYearResult>
  medicareByYear: Map<number, MedicareYearResult>
  endowment2026: EndowmentPerPerson
  cumulativePrefundingBillions: number
  cumulativeSocialSecurityPrefundingBillions: number
  cumulativeMedicarePrefundingBillions: number
}

export interface SolverDiagnostics {
  converged: boolean
  iterations: number
  rate: number
  peakDebtGDP: number
  peakYear: number
  terminalDebtGDP: number
  terminalAnnualDebtChange: number
  terminalNetInterestGDP: number
  effectiveInterestRateAtPeak: number
  terminalEffectiveInterestRate: number
}

export interface PermanentRateSolution extends SolverDiagnostics {
  simulation: SimulationResult
}

export interface AnnualRevenuePathSolution {
  converged: boolean
  policyHorizonEndYear: number
  endpointDebtTargetGDP: number
  endpointDebtGDP: number
  startingRevenueRate: number
  openingFiscalAdjustmentGDP: number
  revenueDeclineYear: number | null
  nonIncreasing: boolean
  peakRevenueRate: number
  peakRevenueYear: number
  minimumRevenueRate: number
  minimumRevenueYear: number
  endpointRevenueRate: number
  peakDebtGDP: number
  peakDebtYear: number
  simulation: SimulationResult
}

export interface ScenarioResult {
  label: string
  assumptions: ModelAssumptions
  permanent: PermanentRateSolution
  revenuePath: AnnualRevenuePathSolution
  matureSystemYear: number
  transitionRunoffYears: {
    ninetyPercent: number
    ninetyFivePercent: number
    ninetyNinePercent: number
  }
  maturePrimarySpendingGDP: number
  matureNetInterestGDP: number
  matureTotalSpendingGDP: number
  endowment: EndowmentPerPerson
  firstPositiveSocialSecurityDividendYear: number | null
  firstMedicarePrefundingYear: number | null
  firstMedicarePrefundedEligibilityYear: number | null
  firstFullMedicarePrefundingYear: number | null
}

export interface PolicyHorizonResult {
  years: 30 | 50 | 70
  endYear: number
  baselines: Record<CurrentLawBaselineMode, PermanentRateSolution>
  scenarios: Record<FundingStrategy, PermanentRateSolution>
}

export interface CurrentLawBaselineResult {
  mode: CurrentLawBaselineMode
  label: string
  assumptions: ModelAssumptions
  permanent: PermanentRateSolution
  revenuePath: AnnualRevenuePathSolution
}

export interface ScenarioComparison {
  scenarios: Record<FundingStrategy, ScenarioResult>
  baselines: Record<CurrentLawBaselineMode, CurrentLawBaselineResult>
  paygo: ScenarioResult
  prefunded: ScenarioResult
  prefundingTransitionFinancingEffect: {
    permanentRateDifference: number
    peakRevenueRateDifference: number
    minimumRevenueRateDifference: number
  }
}
