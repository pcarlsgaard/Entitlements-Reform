import { currentLawDeliveryShares } from './currentLaw'
import { defaultAssumptions } from './defaults'
import { accountAnnuityFactor, accountBalanceAtClaim, personalAccountYearlyMatch, usesCappedCareerAccounts, cappedAccountSchedule } from './personalAccountReform'
import { flatBenefitReal, legacySocialSecurityBenefitNominal, socialSecurityBenefitShares } from './socialSecurity'
import { annualWorkCredit, flatClaimFactor, currentLawClaimFactor, workCreditFraction } from './claiming'
import { premiumSupportPerPersonNominal } from './medicare'
import { universalHealthForYear } from './universalHealth'
import { nominalGDPBillionsForYear } from './budget'
import { individualNominalEarnings, individualScheduledSocialSecurity } from './individualEarnings'
import type { IndividualWageScenario } from './individualEarnings'
import { projectedTaxableMaximum,nationalAverageWageIndex } from './ssaScaledWorkers'
import { calculateCurrentLaw,splitTaxableCompensation } from '../tax/model/household'
import { calculateTransferAnalysis } from '../tax/model/transfers'
import type { TransferHouseholdInput, TransferProgramId, TransferProgramResult } from '../tax/model/types'
import type { CombinedPolicy } from './combined'
import type { SimulationResult } from './types'

export interface ExampleHousehold {
  id: string
  label: string
  description: string
  filingStatus: 'single' | 'married'
  primaryAge2026: number
  spouseAge2026: number
  childAges2026: number[]
  primaryWage2026: number
  spouseWage2026: number
  primaryClaimAge: number | null
  spouseClaimAge: number | null
  primaryCreditedYears2026: number
  spouseCreditedYears2026: number
  workThroughAge: number
  legacyBenefitMultiplier: number
  coverage: 'esi' | 'nongroup' | 'uninsured' | 'public'
  monthlyShelterCost2026: number
  monthlyDependentCareExpense2026: number
  inKindValuationFactor: number
  receives: Record<TransferProgramId, boolean>
  manualAnnualBenefits2026: Partial<Record<TransferProgramId, number>>
}

const receives = (ids: TransferProgramId[] = []): Record<TransferProgramId, boolean> => ({
  snap: ids.includes('snap'), wic: ids.includes('wic'), schoolMeals: ids.includes('schoolMeals'),
  summerEbt: ids.includes('summerEbt'), tanf: ids.includes('tanf'), liheap: ids.includes('liheap'),
  housing: ids.includes('housing'),
})

export const exampleHouseholds: ExampleHousehold[] = [
  { id: 'single-parent', label: 'Single parent', description: 'Low wages · two children · SNAP and school meals',
    filingStatus: 'single', primaryAge2026: 31, spouseAge2026: 31, primaryClaimAge: null, spouseClaimAge: null, primaryCreditedYears2026: 9, spouseCreditedYears2026: 9, childAges2026: [3, 8], primaryWage2026: 25_000,
    spouseWage2026: 0, workThroughAge: 67, legacyBenefitMultiplier: 0.7, coverage: 'public',
    monthlyShelterCost2026: 1250, monthlyDependentCareExpense2026: 350, inKindValuationFactor: 0.75,
    receives: receives(['snap', 'wic', 'schoolMeals', 'summerEbt', 'liheap']), manualAnnualBenefits2026: { wic: 900, liheap: 600 } },
  { id: 'two-earner', label: 'Two-earner family', description: 'Two wages · two children · employer coverage',
    filingStatus: 'married', primaryAge2026: 38, spouseAge2026: 36, primaryClaimAge: null, spouseClaimAge: null, primaryCreditedYears2026: 16, spouseCreditedYears2026: 14, childAges2026: [2, 9], primaryWage2026: 65_000,
    spouseWage2026: 35_000, workThroughAge: 67, legacyBenefitMultiplier: 1, coverage: 'esi',
    monthlyShelterCost2026: 1600, monthlyDependentCareExpense2026: 500, inKindValuationFactor: 0.75,
    receives: receives(), manualAnnualBenefits2026: {} },
  { id: 'near-retiree', label: 'Near retiree', description: 'Age 64 in 2026 · compare retirement ages',
    filingStatus: 'single', primaryAge2026: 64, spouseAge2026: 64, primaryClaimAge: null, spouseClaimAge: null, primaryCreditedYears2026: 35, spouseCreditedYears2026: 35, childAges2026: [], primaryWage2026: 55_000,
    spouseWage2026: 0, workThroughAge: 67, legacyBenefitMultiplier: 1, coverage: 'nongroup',
    monthlyShelterCost2026: 1400, monthlyDependentCareExpense2026: 0, inKindValuationFactor: 0.75,
    receives: receives(), manualAnnualBenefits2026: {} },
  { id: 'retired-couple', label: 'Retired couple', description: 'Ages 72 and 70 · Social Security and Medicare',
    filingStatus: 'married', primaryAge2026: 72, spouseAge2026: 70, primaryClaimAge: null, spouseClaimAge: null, primaryCreditedYears2026: 35, spouseCreditedYears2026: 35, childAges2026: [], primaryWage2026: 0,
    spouseWage2026: 0, workThroughAge: 67, legacyBenefitMultiplier: 1, coverage: 'public',
    monthlyShelterCost2026: 1200, monthlyDependentCareExpense2026: 0, inKindValuationFactor: 0.75,
    receives: receives(), manualAnnualBenefits2026: {} },
  { id: 'younger-worker', label: 'Young worker', description: 'Age 26 · longer horizon · no children',
    filingStatus: 'single', primaryAge2026: 26, spouseAge2026: 26, primaryClaimAge: null, spouseClaimAge: null, primaryCreditedYears2026: 4, spouseCreditedYears2026: 4, childAges2026: [], primaryWage2026: 42_000,
    spouseWage2026: 0, workThroughAge: 67, legacyBenefitMultiplier: 0.9, coverage: 'uninsured',
    monthlyShelterCost2026: 1100, monthlyDependentCareExpense2026: 0, inKindValuationFactor: 0.75,
    receives: receives(), manualAnnualBenefits2026: {} },
]

function annualSocialSecurity(simulation: SimulationResult, year: number, age: number, factor: number,
  mode: CombinedPolicy['baselineMode'], claimAge: number, credits: number, reform: boolean): number {
  const a = simulation.assumptions
  const birthYear = year - age
  const grandfathered = a.reformYear - birthYear >= 67
  const chosenAge = grandfathered ? 67 : claimAge
  if (age > a.maxModeledAge || age < chosenAge) return 0
  const shares = reform && !grandfathered ? socialSecurityBenefitShares(birthYear + a.fullRetirementAge, a)
    : { legacyShare: 1, flatShare: 0 }
  const inflation = (1 + a.inflation) ** (year - a.reformYear)
  const delivery = currentLawDeliveryShares(year, a, mode).socialSecurity
  const claimYear = birthYear + chosenAge
  const claimAgeForAdjustment = reform && !grandfathered
    ? chosenAge - (a.socialSecurityReformFRA - 67)
    : chosenAge
  const legacy = legacySocialSecurityBenefitNominal(
    birthYear + 67,
    claimYear,
    year,
    a,
    reform ? 'reform' : 'currentLaw',
  ) * currentLawClaimFactor(claimAgeForAdjustment) * shares.legacyShare * factor * delivery
  const flat = flatBenefitReal(year, a) * inflation * shares.flatShare *
    flatClaimFactor(birthYear, chosenAge, a) * workCreditFraction(credits, a)
  const cap = reform && a.socialSecurityBenefitCap2026 !== null ? a.socialSecurityBenefitCap2026 * inflation : Infinity
  return Math.min(legacy + flat, cap)
}

/** Credit for completed earnings years before claiming. Past years are editable;
 * future partial years use CPI-indexed earnings thresholds and projected wages. */
function wageScenario(profile:ExampleHousehold,adult:number):IndividualWageScenario {
  return {
    age2026:adult===0?profile.primaryAge2026:profile.spouseAge2026,
    wage2026:adult===0?profile.primaryWage2026:profile.spouseWage2026,
    creditedYearsBefore2026:adult===0?profile.primaryCreditedYears2026:profile.spouseCreditedYears2026,
    workThroughAge:profile.workThroughAge,
  }
}

/** Override the representative Social Security proxy with individual AIME/PIA.
 * The existing legacy multiplier remains an optional manual sensitivity.
 * Already-retired workers with no 2026 wage retain their known-award proxy.
 */
function individualLegacyFactor(
  worker:IndividualWageScenario,claimAge:number,paymentYear:number,
  simulation:SimulationResult,manualMultiplier:number,
):number {
  if(worker.age2026>=67 || worker.wage2026<=0 || claimAge<62)return manualMultiplier
  const a=simulation.assumptions,birthYear=2026-worker.age2026
  const baseline=legacySocialSecurityBenefitNominal(
    birthYear+67,birthYear+claimAge,paymentYear,a,'currentLaw')*
    currentLawClaimFactor(claimAge)
  if(baseline<=0)return manualMultiplier
  const statutory=individualScheduledSocialSecurity(worker,claimAge,paymentYear,a)
    .scheduledAnnualNominal
  return manualMultiplier*statutory/baseline
}

export function householdWorkCredits(profile: ExampleHousehold, adult: number, claimAge: number, policy: CombinedPolicy): number {
  const worker=wageScenario(profile,adult)
  let credits = worker.creditedYearsBefore2026
  for (let age = worker.age2026; age < claimAge && age <= profile.workThroughAge; age++) {
    const year=2026+age-worker.age2026
    const nominal=individualNominalEarnings(worker,year,policy.assumptions)
    const real=nominal/(1+policy.assumptions.inflation)**(year-2026)
    credits += annualWorkCredit(real, policy.assumptions.qualifyingEarnings2026)
  }
  return credits
}

function annualMedicarePayment(simulation: SimulationResult, year: number, age: number,
  mode: CombinedPolicy['baselineMode']): number {
  const assumptions = simulation.assumptions
  if (age < assumptions.medicareEligibilityAge || age > assumptions.maxModeledAge) return 0
  const cohort = simulation.medicareByYear.get(year)?.cohorts.find(row =>
    row.eligibilityYear === year - (age - assumptions.medicareEligibilityAge))
  if (!cohort || cohort.survivingBeneficiariesMillions <= 0) return 0
  const legacy = cohort.legacyBillions * 1000 / cohort.survivingBeneficiariesMillions *
    currentLawDeliveryShares(year, assumptions, mode).seniorMedicare
  // Prefunded support is still a benefit payment, though it is absent from PAYGO spending.
  const gdpFactor = (simulation.years.find(row => row.year === year)?.nominalGDP ?? nominalGDPBillionsForYear(year, assumptions)) /
    nominalGDPBillionsForYear(year, assumptions)
  const support = cohort.premiumSupportShare * premiumSupportPerPersonNominal(year, assumptions, gdpFactor)
  return legacy + support
}

export interface HouseholdYearScore {
  year: number
  ages: number[]
  childAges: number[]
  annualWages: number
  currentCash: number
  reformCash: number
  cashChange: number
  taxCashChange: number
  cashTransferChange: number
  socialSecurityChange: number
  mandatoryAccountSaving: number
  federalAccountMatch: number
  privateAccountRetirementIncome: number
  publicRetirementTopup: number
  baselineSocialSecurity: number
  reformSocialSecurity: number
  inKindTransferChange: number
  baselineInKindTransferValue: number
  reformInKindTransferValue: number
  healthCreditGross: number
  /** Display-only premium; kept out of cash comparisons without baseline premiums. */
  universalMemberContributionAnnual: number
  universalFederalBenchmarkAnnual: number
  baselineMedicarePayment: number
  reformMedicarePayment: number
  medicarePaymentChange: number
  programs: TransferProgramResult[]
  adults: { age: number; baselineSS: number; reformSS: number; scheduledReformSS: number;
    privateAccountAnnuity: number; publicTopup: number; annualContribution: number;
    governmentMatch: number; accountBalanceAtClaim: number; accountClaimYear:number;
    baselineMedicare: number; reformMedicare: number }[]
}

export function lastHouseholdYear(profile: ExampleHousehold, policy: CombinedPolicy): number {
  const oldestAge = Math.max(profile.primaryAge2026,
    profile.filingStatus === 'married' ? profile.spouseAge2026 : profile.primaryAge2026)
  return Math.min(policy.assumptions.reformYear + 69,
    policy.assumptions.reformYear + policy.assumptions.maxModeledAge - oldestAge)
}

/** Annual illustration; tax and transfer parameters are held in 2026-dollar units. */
export function scoreExampleHousehold(profile: ExampleHousehold, year: number, policy: CombinedPolicy,
  baseline: SimulationResult, combined: SimulationResult): HouseholdYearScore | null {
  if (!Number.isInteger(year) || year < policy.assumptions.reformYear || year > policy.assumptions.reformYear + 69) return null
  const elapsed = year - policy.assumptions.reformYear
  const universalActive = policy.taxEnabled && policy.health.pathway === 'advantageForAll'
  const universalYear = universalActive
    ? universalHealthForYear(year, policy.assumptions, policy.health) : null
  const ages = [profile.primaryAge2026, ...(profile.filingStatus === 'married' ? [profile.spouseAge2026] : [])].map(age => age + elapsed)
  if (ages.some(age => age > policy.assumptions.maxModeledAge)) return null
  const childAges = profile.childAges2026.map(age => age + elapsed).filter(age => age < 18)
  const inflationFactor = (1 + policy.assumptions.inflation) ** elapsed
  const workerProfiles=[wageScenario(profile,0),wageScenario(profile,1)]
  const wages=workerProfiles.map(worker=>
    individualNominalEarnings(worker,year,policy.assumptions)/inflationFactor)
  const householdInput: TransferHouseholdInput = {
    household: { filingStatus: profile.filingStatus, cashWage: wages[0]!, secondaryCashWage: wages[1]!,
      children: childAges.length, childrenUnder6: childAges.filter(age => age < 6).length },
    employerFicaPassThroughRate: policy.health.employerFicaPassThroughRate,
    preschoolChildren: childAges.filter(age => age < 6).length,
    schoolAgeChildren: childAges.filter(age => age >= 6).length,
    monthlyShelterCost: profile.monthlyShelterCost2026,
    monthlyDependentCareExpense: childAges.length ? profile.monthlyDependentCareExpense2026 : 0,
    inKindValuationFactor: profile.inKindValuationFactor,
    receives: profile.receives,
    manualAnnualBenefits: profile.manualAnnualBenefits2026,
  }
  // Example household amounts are expressed in 2026 purchasing power.
  // AWI-indexed tax thresholds grow by the real AWI, credits remain CPI-indexed.
  const realAWI=nationalAverageWageIndex(year,policy.assumptions)/nationalAverageWageIndex(2026,policy.assumptions)/inflationFactor
  const t=policy.tax
  const householdTax=t.progressiveWageBracketIndexation==='averageWage'?{...t,
    progressiveWageBrackets:t.progressiveWageBrackets?.map(b=>({...b,upperPerAdult:b.upperPerAdult==null?null:b.upperPerAdult*realAWI})),
    progressiveZeroBracketPerAdult:t.progressiveZeroBracketPerAdult*realAWI,
    progressiveIntermediateStartPerAdult:t.progressiveIntermediateStartPerAdult==null?null:t.progressiveIntermediateStartPerAdult*realAWI,
    progressiveTopBracketPerAdult:t.progressiveTopBracketPerAdult*realAWI}:t
  const analysis = calculateTransferAnalysis(householdInput, householdTax, policy.transfers)
  const taxCashChange = policy.taxEnabled ?
    (analysis.reformRetained.annual - analysis.currentLaw.annual) * inflationFactor : 0
  const cashTransfers = analysis.programs.filter(row => row.program.kind !== 'in_kind')
  const inKindTransfers = analysis.programs.filter(row => row.program.kind === 'in_kind')
  const replaced = (row: TransferProgramResult) => policy.taxEnabled && policy.transfers.replacedPrograms[row.program.id]
  const baselineCashTransfers = cashTransfers.reduce((total, row) => total + row.annualGovernmentBenefit, 0) * inflationFactor
  const cashTransferLoss = cashTransfers.reduce((total, row) => total + (replaced(row) ? row.annualGovernmentBenefit : 0), 0) * inflationFactor
  const cashTransferChange = cashTransferLoss ? -cashTransferLoss : 0
  const baselineInKindTransferValue = inKindTransfers.reduce((total, row) => total + row.resourceEquivalentValue, 0) * inflationFactor
  const inKindTransferLoss = inKindTransfers.reduce((total, row) => total + (replaced(row) ? row.resourceEquivalentValue : 0), 0) * inflationFactor
  const inKindTransferChange = inKindTransferLoss ? -inKindTransferLoss : 0

  const privatePolicy = policy.personalAccounts
  const annualCashWage=(worker:number,at:number)=>
    individualNominalEarnings(workerProfiles[worker]!,at,policy.assumptions)
  const contributionFor=(worker:number,at:number,age:number)=>{
    if(!privatePolicy.enabled||age<18)return 0
    return Math.min(projectedTaxableMaximum(at,policy.assumptions),
      annualCashWage(worker,at))*privatePolicy.requiredContributionRate
  }
  const capped=usesCappedCareerAccounts(privatePolicy)
  // The example tax ledger models cash and passed-through FICA; it does not
  // impute unseen employer pension or health premiums. Apply the same base
  // to its private savings. The national audit includes those benefits.
  const accountEarnings=(worker:number,at:number)=>{
    const cash=annualCashWage(worker,at)
    if(privatePolicy.coveredEarningsBase!=='taxableCompensation'||!policy.taxEnabled)return cash
    const cpi=(1+policy.assumptions.inflation)**(at-2026)
    const p=annualCashWage(0,at)/cpi,s=profile.filingStatus==='married'?annualCashWage(1,at)/cpi:0
    const fica=policy.tax.replacedTaxes.payroll?calculateCurrentLaw({filingStatus:profile.filingStatus,children:0,cashWage:p,secondaryCashWage:s}).employerPayrollTax*policy.health.employerFicaPassThroughRate:0
    return splitTaxableCompensation(p,s,fica,0,0,policy.tax)[worker]!*cpi
  }
  const adults = ages.map((age, index) => {
    const chosen = index === 0 ? profile.primaryClaimAge : profile.spouseClaimAge
    const claim = chosen ?? combined.assumptions.socialSecurityClaimAge
    const credits = householdWorkCredits(profile, index, claim, policy)
    const birthYear=policy.assumptions.reformYear-(index===0?profile.primaryAge2026:profile.spouseAge2026)
    const schedule=capped?cappedAccountSchedule(birthYear,claim,policy.assumptions,privatePolicy,(at)=>accountEarnings(index,at)):null
    const accountBalance=schedule?schedule.balanceAtClaim:privatePolicy.enabled
      ? accountBalanceAtClaim(birthYear,claim,policy.assumptions,privatePolicy,(at,workingAge)=>{
          const personal=contributionFor(index,at,workingAge)
          return personal+personalAccountYearlyMatch(personal,at,policy.assumptions,privatePolicy)
        }) : 0
    const annuityFactor=accountAnnuityFactor(birthYear,claim,policy.assumptions)
    const privateAnnuity=privatePolicy.enabled && age>=claim && annuityFactor>0
      ? accountBalance/annuityFactor*(1+policy.assumptions.inflation)**(age-claim):0
    const adjustedReformFactor=individualLegacyFactor(workerProfiles[index]!,claim,year,
      combined,profile.legacyBenefitMultiplier)
    const scheduledReformSS=annualSocialSecurity(combined, year, age, adjustedReformFactor,
      policy.baselineMode, claim, credits, policy.benefits.socialSecurityReform)
    const deposit=schedule?.deposits.find(d=>d.year===year)
    const workingPersonal=schedule?(deposit?.privateDeposit??0):age<claim ? contributionFor(index,year,age):0
    const baselineClaim=chosen??67
    const adjustedBaselineFactor=individualLegacyFactor(workerProfiles[index]!,baselineClaim,year,
      baseline,profile.legacyBenefitMultiplier)
    return {
      age,
      baselineSS: annualSocialSecurity(baseline, year, age, adjustedBaselineFactor, policy.baselineMode,
        baselineClaim, credits, false),
      reformSS: privatePolicy.enabled ? Math.max(scheduledReformSS,privateAnnuity):scheduledReformSS,
      scheduledReformSS,
      privateAccountAnnuity:privateAnnuity,
      publicTopup:privatePolicy.enabled?Math.max(0,scheduledReformSS-privateAnnuity):scheduledReformSS,
      annualContribution:workingPersonal,
      governmentMatch:schedule?(deposit?.match??0):personalAccountYearlyMatch(workingPersonal,year,policy.assumptions,privatePolicy),
      accountBalanceAtClaim:accountBalance,
      accountClaimYear:birthYear+claim,
      baselineMedicare: annualMedicarePayment(baseline, year, age, policy.baselineMode),
      reformMedicare: universalActive ? 0 : annualMedicarePayment(combined, year, age, policy.baselineMode),
    }
  })
  const baselineSocialSecurity = adults.reduce((sum, adult) => sum + adult.baselineSS, 0)
  const reformSocialSecurity = adults.reduce((sum, adult) => sum + adult.reformSS, 0)
  const baselineMedicarePayment = adults.reduce((sum, adult) => sum + adult.baselineMedicare, 0)
  const reformMedicarePayment = adults.reduce((sum, adult) => sum + adult.reformMedicare, 0)
  const socialSecurityChange = reformSocialSecurity - baselineSocialSecurity
  const mandatoryAccountSaving=adults.reduce((sum,adult)=>sum+adult.annualContribution,0)
  const federalAccountMatch=adults.reduce((sum,adult)=>sum+adult.governmentMatch,0)
  const privateAccountRetirementIncome=adults.reduce((sum,adult)=>sum+adult.privateAccountAnnuity,0)
  const publicRetirementTopup=adults.reduce((sum,adult)=>sum+adult.publicTopup,0)
  const baselineAfterTaxWages = (analysis.currentGrossResources - analysis.currentPreCreditTaxLiability +
    analysis.currentTaxCredits) * inflationFactor
  const currentCash = baselineAfterTaxWages + baselineCashTransfers + baselineSocialSecurity
  const cashChange = taxCashChange + cashTransferChange + socialSecurityChange - mandatoryAccountSaving
  // Imported health snapshot scores under-65 coverage; do not credit someone
  // who already receives Medicare under an earlier policy eligibility age.
  const healthUpperAge = Math.min(defaultAssumptions.medicareEligibilityAge,
    combined.assumptions.medicareEligibilityAge)
  const eligiblePeople = [...ages, ...childAges].filter(age => age < healthUpperAge)
  const healthTakeUp = profile.coverage === 'public' ? 0 : profile.coverage === 'uninsured' ?
    policy.health.uninsuredTakeUpRate : 1
  const healthCreditGross = policy.taxEnabled && !universalActive ? healthTakeUp * (
    ages.filter(age => age < healthUpperAge).length * policy.health.adultHealthCredit +
    childAges.length * policy.health.childHealthCredit) * inflationFactor : 0
  const universalCoveredCount = ages.length + childAges.length
  const universalMemberContributionAnnual = universalYear
    ? universalCoveredCount * universalYear.memberPremiumMonthly * 12 : 0
  const universalFederalBenchmarkAnnual = universalYear
    ? universalCoveredCount * (universalYear.benchmarkMonthly - universalYear.memberPremiumMonthly) * 12 : 0
  return {
    universalMemberContributionAnnual, universalFederalBenchmarkAnnual,
    year, ages, childAges, annualWages: (wages[0]! + wages[1]!) * inflationFactor,
    currentCash, reformCash: currentCash + cashChange, cashChange, taxCashChange, cashTransferChange,
    socialSecurityChange, mandatoryAccountSaving, federalAccountMatch,privateAccountRetirementIncome,
    publicRetirementTopup, baselineSocialSecurity, reformSocialSecurity,
    inKindTransferChange, baselineInKindTransferValue,
    reformInKindTransferValue: baselineInKindTransferValue + inKindTransferChange,
    healthCreditGross: eligiblePeople.length ? healthCreditGross : 0,
    baselineMedicarePayment, reformMedicarePayment,
    medicarePaymentChange: reformMedicarePayment - baselineMedicarePayment,
    programs: analysis.programs, adults,
  }
}
