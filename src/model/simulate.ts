import {
  calculateEndowmentPerPerson,
  fundingPlanForAssumptions,
} from './endowment'
import { currentLawRetirementAge } from './defaults'
import {
  defenseDiscretionaryBillions,
  medicaidChipMarketplaceBillions,
  retainedMedicaidBillions,
  nonDefenseDiscretionaryBillions,
  otherMandatoryBillions,
} from './budget'
import { currentLawDeliveryShares } from './currentLaw'
import {
  nominalGDPGrowth,
  nominalRateFromReal,
  realMarketRateTarget,
  updateEffectiveRate,
} from './debt'
import { medicareForYear } from './medicare'
import { socialSecurityForYear } from './socialSecurity'
import { cboDefenseDiscretionaryGDP } from '../data/cboBaseline'
import { discretionaryPolicyBillions } from './otherSpending'
import type {
  AnnualFundingPlan,
  CurrentLawBaselineMode,
  ModelAssumptions,
  PrimaryComponents,
  SimulationResult,
  SimulationYear,
} from './types'

export interface RevenueScheduleContext {
  nominalGDP: number
  totalPrimarySpending: number
  beginningDebt: number
  beginningDebtGDP: number
  netInterest: number
  totalFederalSpending: number
}

export type RevenueSchedule = (
  year: number,
  context: RevenueScheduleContext,
) => number

export interface InitialFiscalState {
  beginningDebtBillions?: number
  effectiveNominalInterestRate?: number
}

/** Optional independent benefit choices for the combined fiscal view. */
export interface BenefitPolicySelection {
  socialSecurityReform: boolean
  medicareReform: boolean
}

export interface FiscalBridge {
  /** Public benefit-floor topups from mandatory private retirement annuities. */
  socialSecurityRetirementPublicTopupBillionsForYear?: (year:number)=>number
  /** Federal 1:1 matching grants for privately held retirement accounts. */
  personalAccountMatchingBillionsForYear?: (year:number)=>number
  /** Savings classified in other mandatory spending, as a share of GDP. */
  savingsScaleForYear?: (year: number) => number
  otherMandatorySavingsGDP: number
  medicaidMarketplaceSavingsGDP?: number
  /** Universal coverage federal outlays, net of members' premiums, in billions. */
  retainUniversalMedicaid?: boolean
  retainedUniversalMedicaidBillionsForYear?: (year: number) => number
  universalHealthPremiumSupportBillionsForYear?: (year: number) => number
  /** Independent policy savings in other mandatory programs, held as a baseline-GDP share. */
  otherMandatoryPolicySavingsGDP?: number
  /** Optional CRFB-calibrated savings against baseline defense outlays, as a share of baseline GDP. */
  defenseDiscretionarySavingsGDPForYear?: (year: number) => number
  /** Optional CRFB-calibrated savings against baseline NDD outlays, as a share of baseline GDP. */
  nonDefenseDiscretionarySavingsGDPForYear?: (year: number) => number
  /** Undefined preserves the comparator spending path; otherwise this is custom annual nominal outlay growth. */
  defenseDiscretionaryNominalGrowth?: number
  /** Undefined preserves the comparator spending path; otherwise this is custom annual nominal outlay growth. */
  nonDefenseDiscretionaryNominalGrowth?: number
}

export function primaryComponentSum(components: PrimaryComponents): number {
  return (
    components.universalHealthPremiumSupport +
    components.legacySocialSecurity +
    components.flatSocialSecurityPaygo +
    components.otherOASDI +
    components.legacySeniorMedicare +
    components.premiumSupportPaygo +
    components.under65Medicare +
    components.medicaidChipMarketplace +
    components.otherMandatory +
    components.defenseDiscretionary +
    components.nonDefenseDiscretionary +
    components.newCohortPrefunding +
    (components.personalAccountMatching??0)
  )
}

export function simulate(
  assumptions: ModelAssumptions,
  revenueSchedule: RevenueSchedule,
  initialState: InitialFiscalState = {},
  currentLawBaselineMode?: CurrentLawBaselineMode,
  selection?: BenefitPolicySelection,
  fiscalBridge?: FiscalBridge,
  /** Optional policy-induced GDP level path, relative to the baseline economy. */
  gdpLevelFactorForYear?: (year: number) => number,
): SimulationResult {
  if (selection ? !selection.socialSecurityReform : Boolean(currentLawBaselineMode)) {
    assumptions = { ...assumptions, fullRetirementAge: currentLawRetirementAge, socialSecurityClaimAge: currentLawRetirementAge, socialSecurityBenefitCap2026: null }
  }
  if (selection && assumptions.fundingStrategy !== 'paygo' &&
    (!selection.socialSecurityReform || !selection.medicareReform)) {
    throw new Error('Independent benefit switches require PAYGO financing.')
  }
  if (assumptions.socialSecurityBenefitCap2026 !== null &&
    assumptions.fundingStrategy !== 'paygo' && selection?.socialSecurityReform) {
    throw new Error('The retiree benefit cap requires PAYGO financing.')
  }
  const years: SimulationYear[] = []
  const socialSecurityByYear = new Map()
  const medicareByYear = new Map()
  const fundingPlan = (selection
    ? !selection.socialSecurityReform && !selection.medicareReform
    : Boolean(currentLawBaselineMode))
    ? null
    : fundingPlanForAssumptions(assumptions, gdpLevelFactorForYear)
  const gdpGrowth = nominalGDPGrowth(assumptions)
  let baselineNominalGDP = assumptions.startingNominalGDPBillions
  let beginningDebt = Math.max(
    0,
    initialState.beginningDebtBillions ??
      assumptions.startingDebtGDP * baselineNominalGDP,
  )
  let previousEffectiveRate =
    initialState.effectiveNominalInterestRate ??
    assumptions.startingEffectiveNominalRate
 
  for (
    let year = assumptions.reformYear;
    year <= assumptions.endYear;
    year += 1
  ) {
    const gdpLevelFactor = gdpLevelFactorForYear?.(year) ?? 1
    if (!Number.isFinite(gdpLevelFactor) || gdpLevelFactor <= 0) {
      throw new Error('Policy GDP factor must be finite and positive.')
    }
    const nominalGDP = baselineNominalGDP * gdpLevelFactor
    const socialSecurity = (selection ? !selection.socialSecurityReform : Boolean(currentLawBaselineMode))
      ? socialSecurityForYear(year, assumptions, 'currentLaw')
      : socialSecurityForYear(
          year,
          assumptions,
          'reform',
          (retirementYear) => {
            const fundingYear =
              retirementYear -
              (assumptions.fullRetirementAge -
                assumptions.prefundingStartAge)
            return (
              fundingPlan?.get(fundingYear)
                ?.socialSecurityPrefundedShare ?? 0
            )
          },
        )
    const medicare = (selection ? !selection.medicareReform : Boolean(currentLawBaselineMode))
      ? medicareForYear(year, assumptions, undefined, 'currentLaw')
      : medicareForYear(year, assumptions, (eligibilityYear) => {
          const fundingYear =
            eligibilityYear -
            (assumptions.medicareEligibilityAge -
              assumptions.prefundingStartAge)
          return fundingPlan?.get(fundingYear)?.medicarePrefundedShare ?? 0
        })
    // GDP-linked support shares the policy-induced GDP change; other benefits do not.
    if (assumptions.medicareFundingMode === 'gdpShare' && gdpLevelFactor !== 1) {
      medicare.premiumSupportPaygoBillions *= gdpLevelFactor
      medicare.cohorts = medicare.cohorts.map(c => ({ ...c,
        premiumSupportPaygoBillions: c.premiumSupportPaygoBillions * gdpLevelFactor }))
    }
    let funding: AnnualFundingPlan
    if (!fundingPlan) {
      funding = {
        year,
        fullSocialSecurityPrefundingCost: 0,
        socialSecurityPrefunding: 0,
        socialSecurityPrefundedShare: 0,
        fullMedicarePrefundingCost: 0,
        medicarePrefunding: 0,
        totalPrefunding: 0,
        avoidedSocialSecurityPaygo: 0,
        socialSecurityPrefundingDividend: 0,
        medicarePrefundedShare: 0,
        availableReformSavings: 0,
        unusedReformSavings: 0,
      }
    } else {
      const plannedFunding = fundingPlan?.get(year)
      if (!plannedFunding) throw new Error(`Missing funding plan for ${year}.`)
      funding = plannedFunding
    }
    const deliveryShares = currentLawDeliveryShares(
      year,
      assumptions,
      currentLawBaselineMode ?? 'scheduled',
    )
    socialSecurityByYear.set(year, socialSecurity)
    medicareByYear.set(year, medicare)

    const universal = fiscalBridge?.universalHealthPremiumSupportBillionsForYear !== undefined
    const components: PrimaryComponents = {
      universalHealthPremiumSupport: fiscalBridge?.universalHealthPremiumSupportBillionsForYear?.(year) ?? 0,
      legacySocialSecurity:
        fiscalBridge?.socialSecurityRetirementPublicTopupBillionsForYear?.(year) ??
          socialSecurity.legacyBillions * deliveryShares.socialSecurity,
      flatSocialSecurityPaygo: fiscalBridge?.socialSecurityRetirementPublicTopupBillionsForYear ? 0 : socialSecurity.flatPaygoBillions,
      otherOASDI: assumptions.otherOASDIGDP * baselineNominalGDP,
      legacySeniorMedicare: universal ? 0 : medicare.legacyBillions * deliveryShares.seniorMedicare,
      premiumSupportPaygo: universal ? 0 : medicare.premiumSupportPaygoBillions,
      under65Medicare: universal ? 0 : assumptions.under65MedicareGDP * baselineNominalGDP,
      medicaidChipMarketplace: universal
        ? (fiscalBridge.retainedUniversalMedicaidBillionsForYear?.(year) ??
            (fiscalBridge.retainUniversalMedicaid ? retainedMedicaidBillions(year, assumptions) : 0))
        : medicaidChipMarketplaceBillions(
        year, assumptions,
      ) - (fiscalBridge?.medicaidMarketplaceSavingsGDP ?? 0) * baselineNominalGDP * (fiscalBridge?.savingsScaleForYear?.(year) ?? 1),
      otherMandatory: otherMandatoryBillions(year, assumptions) -
        (fiscalBridge?.otherMandatorySavingsGDP ?? 0) * baselineNominalGDP * (fiscalBridge?.savingsScaleForYear?.(year) ?? 1) -
        (fiscalBridge?.otherMandatoryPolicySavingsGDP ?? 0) * baselineNominalGDP,
      defenseDiscretionary:
        fiscalBridge?.defenseDiscretionaryNominalGrowth !== undefined
          ? discretionaryPolicyBillions(
              year,
              cboDefenseDiscretionaryGDP(assumptions.reformYear),
              fiscalBridge.defenseDiscretionaryNominalGrowth,
              assumptions,
            )
          : Math.max(
              0,
              defenseDiscretionaryBillions(year, assumptions) -
                (fiscalBridge?.defenseDiscretionarySavingsGDPForYear?.(year) ?? 0) * baselineNominalGDP,
            ),
      nonDefenseDiscretionary:
        fiscalBridge?.nonDefenseDiscretionaryNominalGrowth !== undefined
          ? discretionaryPolicyBillions(
              year,
              assumptions.nonDefenseDiscretionaryGDP2026,
              fiscalBridge.nonDefenseDiscretionaryNominalGrowth,
              assumptions,
            )
          : Math.max(
              0,
              nonDefenseDiscretionaryBillions(year, assumptions) -
                (fiscalBridge?.nonDefenseDiscretionarySavingsGDPForYear?.(year) ?? 0) * baselineNominalGDP,
            ),
      newCohortPrefunding: funding.totalPrefunding,
      personalAccountMatching: fiscalBridge?.personalAccountMatchingBillionsForYear?.(year)??0,
    }
    const totalPrimarySpending = primaryComponentSum(components)
    const beginningDebtGDP = beginningDebt / nominalGDP
    const realTargetInterestRate = realMarketRateTarget(
      beginningDebtGDP,
      assumptions,
    )
    const nominalTargetInterestRate = nominalRateFromReal(
      realTargetInterestRate,
      assumptions.inflation,
    )
    const effectiveNominalInterestRate =
      year === assumptions.reformYear
        ? previousEffectiveRate
        : updateEffectiveRate(
            previousEffectiveRate,
            nominalTargetInterestRate,
            assumptions.debtRatePassThrough,
          )
    const netInterest = effectiveNominalInterestRate * beginningDebt
    const totalFederalSpending = totalPrimarySpending + netInterest
    const scheduledRevenueRate = revenueSchedule(year, {
      nominalGDP,
      totalPrimarySpending,
      beginningDebt,
      beginningDebtGDP,
      netInterest,
      totalFederalSpending,
    })
    const scheduledRevenue = scheduledRevenueRate * nominalGDP
    // The tax schedule always determines receipts. This is a ceiling on its
    // receipts, NOT a revenue target/floor: a schedule producing less revenue
    // than the cap is collected unchanged.
    const referenceReceipts =
      assumptions.revenueCapBasis === 'primaryBalance' ? totalPrimarySpending :
      assumptions.revenueCapBasis === 'customOverallBalance'
        ? totalFederalSpending + assumptions.customRevenueCapBalanceGDP * nominalGDP
        : totalFederalSpending
    const permittedReceipts = Math.max(0,
      referenceReceipts + assumptions.debtPaydownSurplusCapGDP * nominalGDP)
    // Preserve the existing separate debt/GDP paydown stop. Even when the
    // revenue cap would permit a surplus, no extra receipts retire debt after
    // the paydown target, and a single year cannot overshoot the target.
    const beginningDebtGDPAtTarget =
      beginningDebtGDP <= assumptions.debtPaydownTargetGDP + 1e-12
    const debtTarget = assumptions.debtPaydownTargetGDP * nominalGDP
    const receiptsToDebtTarget = beginningDebt + totalFederalSpending - debtTarget
    const paydownCeiling = beginningDebtGDPAtTarget
      ? totalFederalSpending
      : Math.max(0, receiptsToDebtTarget)
    const revenue = Math.min(scheduledRevenue, permittedReceipts, paydownCeiling)
    const revenueAdjusted = Math.abs(revenue - scheduledRevenue) > 1e-9
    const revenueRate = revenueAdjusted ? revenue / nominalGDP : scheduledRevenueRate
    const primaryBalance = revenue - totalPrimarySpending
    const primaryDeficit = -primaryBalance
    const overallDeficit = primaryDeficit + netInterest
    const rawEndingDebt = beginningDebt + overallDeficit
    const endingDebt = Math.max(0, rawEndingDebt)
    const endingDebtGDP = endingDebt / nominalGDP

    years.push({
      year,
      nominalGDP,
      socialSecurityPrefunding: funding.socialSecurityPrefunding,
      fullSocialSecurityPrefundingCost:
        funding.fullSocialSecurityPrefundingCost,
      socialSecurityPrefundedShare:
        funding.socialSecurityPrefundedShare,
      medicarePrefunding: funding.medicarePrefunding,
      fullMedicarePrefundingCost: funding.fullMedicarePrefundingCost,
      avoidedSocialSecurityPaygo: funding.avoidedSocialSecurityPaygo,
      socialSecurityPrefundingDividend:
        funding.socialSecurityPrefundingDividend,
      medicarePrefundedShare: funding.medicarePrefundedShare,
      availableReformSavings: funding.availableReformSavings,
      unusedReformSavings: funding.unusedReformSavings,
      ...components,
      totalPrimarySpending,
      revenue,
      revenueRate,
      scheduledRevenueRate,
      primaryBalance,
      primaryDeficit,
      realTargetInterestRate,
      nominalTargetInterestRate,
      effectiveNominalInterestRate,
      netInterest,
      totalFederalSpending,
      overallDeficit,
      beginningDebt,
      endingDebt,
      beginningDebtGDP,
      endingDebtGDP,
      debtGDP: beginningDebtGDP,
    })

    beginningDebt = endingDebt
    previousEffectiveRate = effectiveNominalInterestRate
    baselineNominalGDP *= 1 + gdpGrowth
  }

  return {
    assumptions,
    years,
    socialSecurityByYear,
    medicareByYear,
    endowment2026: calculateEndowmentPerPerson(assumptions, assumptions.reformYear, gdpLevelFactorForYear),
    cumulativePrefundingBillions: years.reduce(
      (sum, row) => sum + row.newCohortPrefunding,
      0,
    ),
    cumulativeSocialSecurityPrefundingBillions: years.reduce(
      (sum, row) => sum + row.socialSecurityPrefunding,
      0,
    ),
    cumulativeMedicarePrefundingBillions: years.reduce(
      (sum, row) => sum + row.medicarePrefunding,
      0,
    ),
  }
}

export function simulateConstantRevenue(
  assumptions: ModelAssumptions,
  revenueRate: number,
): SimulationResult {
  return simulate(assumptions, () => revenueRate)
}

export function simulateCurrentLawConstantRevenue(
  assumptions: ModelAssumptions,
  mode: CurrentLawBaselineMode,
  revenueRate: number,
): SimulationResult {
  return simulate(assumptions, () => revenueRate, {}, mode)
}

export function simulateCurrentLaw(
  assumptions: ModelAssumptions,
  mode: CurrentLawBaselineMode,
  revenueSchedule: RevenueSchedule,
): SimulationResult {
  return simulate(assumptions, revenueSchedule, {}, mode)
}
