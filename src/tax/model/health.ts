import healthData from '../data/health_esi_2025.json';
import nongroupHealthData from '../data/health_nongroup_2025.json';
import baseline2025 from '../data/baseline_2025.json';
import { defaultAssumptions } from '../../model/defaults';
import { universalHealthForYear } from '../../model/universalHealth';
import { acaApplicableRate2026, acaPremiumTaxCredit2026, greaterOfAcaUniversal } from './aca2026';
import { calculateAdultCredit, calculateCurrentLaw, calculateReformWageTax, splitTaxableCompensation } from './household';
import { calculateMacro } from './macro';
import { calculateChildCredit } from './childCredits';
import type { FilingStatus, HouseholdInput, ReformSettings, TaxBreakdown } from './types';

export type HealthRedistributionRule = 'nationalEqual' | 'employerCellEqual' | 'ownContribution';
export type HealthRecipientScope = 'policyholders' | 'coveredWorkers';
/** Attribution for dependents covered by a policy outside their own tax unit. */
export type EsiNonPolicyholderTreatment = 'continueFamilyPolicy' | 'asModeled' | 'exclude';
export type HealthPathway = 'purchaseCredits' | 'advantageForAll';
export type UniversalBenchmark = 'average' | 'secondLowest';

export interface HealthPolicySettings {
  pathway: HealthPathway;
  universalBenchmark: UniversalBenchmark;
  universalPriceCalibration: 'claims2026' | 'acaMedicare2026' | 'legacy';
  /** Share of premiums not paid as medical claims (administration, margins, etc.). */
  universalNonclaimsShare: number;
  /** Opening increase in medical utilization relative to current-law PHC. */
  universalUnder65UtilizationIncrease: number;
  universalSeniorUtilizationIncrease: number;
  /** Change in provider prices relative to the existing all-payer price mix. */
  universalProviderPriceChange: number;
  /** Covered costs already financed by continuing parallel programs (VA, DoD, etc.). */
  universalParallelPayerShare: number;
  /** All-payer Medicaid benefit share for institutional and community LTSS. */
  universalMedicaidLtssShare: number;
  /** Extra share of standalone federal Medicaid for uncovered benefits/administration. */
  universalMedicaidOtherReserveShare: number;
  /** Sensitivity multiplier on premium references derived from existing health cost engines. */
  universalBidMultiplier: number;
  /** Standardized all-age benefit AV sensitivity; under-65 HIPM Silver starts at 70% AV.
   * Senior Medicare-derived 2026 costs are normalized at the default 90% setting. */
  universalTargetActuarialValue: number;
  /** Relative reference price for a second-lowest bid versus mean bid. */
  universalSecondLowestBidFactor: number;
  /** Initial 2026 per-resident member contribution (including children); paid to plans. */
  universalMemberPremiumMonthly2026: number;
  /** Annual real growth in standardized plan costs per enrollee for every age, beyond CPI. */
  universalBidRealGrowth: number;
  /** Annual real growth in member contributions beyond CPI; independent of plan costs. */
  universalMemberPremiumRealGrowth: number;
  universalMedicaidOffset: 'serviceBased' | 'acuteOnly' | 'full';
  /** Supplemental federal payment for essential rural capacity; separate from the bid. */
  universalRuralSupportBillions2026: number;
  adultHealthCredit: number;
  childHealthCredit: number;
  uninsuredTakeUpRate: number;
  employerHealthPassThroughRate: number;
  employerFicaPassThroughRate: number;
  employeePremiumPreTaxShare: number;
  benchmarkPremiumScale: number;
  /** Replace the observed ACA premium tax credit with the flat purchase credit. */
  replaceAcaAptc?: boolean;
  /** Share of ESI policyholders moving to Marketplace coverage (for ACA top-up sensitivity). */
  esiAcaTransitionShare?: number;
  redistributionRule: HealthRedistributionRule;
  recipientScope: HealthRecipientScope;
  /** Continue family coverage is the default. Exclusion is an incidence-only diagnostic. */
  nonPolicyholderTreatment: EsiNonPolicyholderTreatment;
}

export interface HealthSourceLink {
  url: string;
  year?: number;
  dictionaryUrl?: string;
}

export interface HealthSnapshot {
  schemaVersion: number;
  snapshot: string;
  source: {
    asec: HealthSourceLink & {
      sha256: string;
      personFile: string;
      planTierCrosswalk: {
        asecFamily1: string;
        asecSelfPlusOne2: string;
        asecSelfOnly3: string;
      };
    };
    hipm: HealthSourceLink & { sha256: string; dictionaryUrl: string };
    mepsPrivate: HealthSourceLink & { year: number };
    mepsPublic: HealthSourceLink & { year: number };
    bea: HealthSourceLink & { year: number };
    cmsBenchmarkTrend: HealthSourceLink & { year: number };
    incomeYear: number;
    projectionYear: number;
  };
  method: Record<string, string>;
  sample: {
    samplePersons: number;
    hipmMatchedPersons: number;
    hipmMatchRate: number;
    sampleTaxUnits: number;
    healthTaxUnits: number;
    sampleEsiPolicyholders: number;
    rawAllPolicyholderEmployerPoolBillions: number;
    rawTransitionEmployerPoolBillions: number;
  };
  calibration: {
    cashWageScaleToBea2025: number;
    beaGroupHealth2024Billions: number;
    beaPensionInsurance2024Billions: number;
    beaPensionInsurance2025Billions: number;
    projectedBeaGroupHealth2025Billions: number;
    employerContributionScaleToBea: number;
    employeePremiumScaleToMeps2025: number;
    targetEmployeePremium2025Billions: number;
    nonelderlyTransitionEmployerPoolBillions: number;
    weightedPolicyholderWorkersMillions: number;
    weightedCoveredWorkersMillions: number;
    nationalEqualWagePerPolicyholderWorker: number;
    nationalEqualWagePerCoveredWorker: number;
  };
  browserReconciliation: {
    analyticalCells: number;
    weightedHealthTaxUnitsMillions: number;
    weightedEsiCoveredPeopleMillions: number;
    employeePremiumBillions: number;
    employerContributionPoolBillions: number;
    benchmarkPremium2024Billions: number;
    nationalPolicyholderAllocationBillions: number;
    nationalCoveredWorkerAllocationBillions: number;
    cellPolicyholderAllocationBillions: number;
    cellCoveredWorkerAllocationBillions: number;
  };
  distributionColumns: string[];
  distribution: number[][];
}

interface NongroupHealthSnapshot {
  statusCodes: Record<string, string>;
  statusWeightScales: Record<string, number>;
  distribution: number[][];
}

interface HealthCell {
  primaryCashWage: number;
  secondaryCashWage: number;
  scheduleAdults: number;
  creditAdults: number;
  children: number;
  coveredPeople: number;
  coveredAdults: number;
  employeePremium: number;
  employerContribution: number;
  benchmarkPremium2024: number;
  nationalPolicyholderWage: number;
  nationalCoveredWorkerWage: number;
  cellPolicyholderWage: number;
  cellCoveredWorkerWage: number;
  policyholderWorkers: number;
  coveredWorkers: number;
  planTier: number;
  ageBand: number;
  sector: number;
  employerSize: number;
  incomeDecile: number;
  weight: number;
}

export interface HealthDistributionSummary {
  id: string;
  label: string;
  taxUnitsMillions: number;
  coveredPeopleMillions: number;
  winnerShare: number;
  averageHealthWage: number;
  averageEmployeePremium: number;
  averageBenchmarkPremium: number;
  averageDollarChange: number;
}

export interface HealthAnalysis {
  affectedTaxUnitsMillions: number;
  coveredPeopleMillions: number;
  nonPolicyholderTreatment: EsiNonPolicyholderTreatment;
  /** These counts are from all ESI rows, even when the excluded sample is used. */
  noPolicyholderTaxUnitsMillions: number;
  noPolicyholderWageTaxUnitsMillions: number;
  excludedTaxUnitsMillions: number;
  /** Original model's credits associated with unlinked dependent tax units. */
  unlinkedFamilyCreditPoolBillions: number;
  /** The portion of total health credits reserved for unmatched policyholders. */
  creditsHeldForFamilyPolicyReconciliationBillions: number;
  policyholderWorkersMillions: number;
  coveredWorkersMillions: number;
  employerContributionPoolBillions: number;
  employerPremiumShare: number;
  employeePremiumShare: number;
  allocatedHealthWagesBillions: number;
  employerWageAllocationGapBillions: number;
  averageHealthWagePerRecipient: number;
  employeePremiumBillions: number;
  benchmarkPremiumBillions: number;
  /** Refundable credits for people transitioning from ESI. */
  healthCreditCostBillions: number;
  nongroupNoAptcCostBillions: number;
  nongroupAptcFloorTopUpCostBillions: number;
  /** For reporting only: source ACA credits from 2024, not a 2026 re-estimation. */
  nongroupLegacyAptc2024Billions: number;
  /** Annual incremental ACA credits *above* universal for eligible ESI switchers. */
  esiAcaTransitionTopUpCostBillions: number;
  esiAcaFullTransitionTopUpBillions: number;
  esiAcaEligiblePolicyholderTaxUnitsMillions: number;
  esiAcaPositivePolicyholderTaxUnitsMillions: number;
  /** Sensitivity excluding credits for 100–138% FPL (likely Medicaid in expansion states). */
  esiAcaFullTransitionTopUpExcluding100To138FplBillions: number;
  estimatedExistingAptcSavingsBillions: number;
  uninsuredFullTakeUpCostBillions: number;
  uninsuredInducedEnrollmentCostBillions: number;
  nongroupExtensionCostBillions: number;
  totalHealthCreditCostBillions: number;
  healthCreditFinancingRateIncrease: number;
  healthTransferWageTaxBillions: number;
  currentDisposableResourcesBillions: number;
  reformDisposableResourcesBillions: number;
  aggregateResourceChangeBillions: number;
  winnerTaxUnitShare: number;
  winnerCoveredPeopleShare: number;
  loserCoveredPeopleShare: number;
  medianDollarChange: number;
  p10DollarChange: number;
  p90DollarChange: number;
  meanCurrentMtr: number;
  meanReformMtr: number;
  meanMtrMovement: number;
  meanAbsoluteMtrChange: number;
  mtrWithinTwoPointsShare: number;
  byIncomeDecile: HealthDistributionSummary[];
  byPlanTier: HealthDistributionSummary[];
  byAgeBand: HealthDistributionSummary[];
}

interface CellResult {
  cell: HealthCell;
  currentDisposable: number;
  reformDisposable: number;
  dollarChange: number;
  baseChangeBeforeHealthCredit: number;
  healthCredit: number;
  acaEsiPotentialTopUp: number;
  acaEsiEligible: boolean;
  acaEsiPositive: boolean;
  acaEsiLowIncomeTopUp: number;
  benchmarkPremium: number;
  healthWage: number;
  healthTransferWageTax: number;
  requiredCreditPerPerson: number;
  currentTaxWedge: number;
  reformTaxWedge: number;
  employerCompensation: number;
}

export const healthSnapshot = healthData as unknown as HealthSnapshot;
export const nongroupHealthSnapshot = nongroupHealthData as unknown as NongroupHealthSnapshot;
/**
 * Returns the existing 2024 HIPM age/location Silver benchmark, weighted
 * across ESI covered lives and CBO-calibrated nongroup insured lives. The ESI
 * benchmark is already a sum over people covered by the ESI tax unit.
 *
 * This is a MARKET PREMIUM reference, not medical claims, and is intentionally
 * kept separate from the current-law ESI employee/employer contributions.
 * Medicaid/CHIP, uninsured risk, plan AV and bidding dynamics remain explicit
 * coverage-model assumptions rather than invented microdata observations.
 */
export function nonelderlySilverBenchmarkPerPerson2024(): {
  esiCoveredMillions: number
  nongroupCoveredMillions: number
  annualPremiumPerPerson: number
} {
  const esiCoveredMillions = healthSnapshot.browserReconciliation.weightedEsiCoveredPeopleMillions
  const esiBenchmarkBillions = healthSnapshot.browserReconciliation.benchmarkPremium2024Billions
  let nongroupCovered = 0
  let nongroupPremium = 0
  for (const [status, adults, children, benchmark, , weight] of nongroupHealthSnapshot.distribution) {
    if (status !== 1 && status !== 2) continue
    const calibratedWeight = weight! * (nongroupHealthSnapshot.statusWeightScales[String(status)] ?? 1)
    nongroupCovered += (adults! + children!) * calibratedWeight
    nongroupPremium += benchmark! * calibratedWeight
  }
  const nongroupCoveredMillions = nongroupCovered / 1e6
  const totalCoveredMillions = esiCoveredMillions + nongroupCoveredMillions
  return {
    esiCoveredMillions,
    nongroupCoveredMillions,
    annualPremiumPerPerson: totalCoveredMillions > 0
      ? (esiBenchmarkBillions * 1e9 + nongroupPremium) / (totalCoveredMillions * 1e6)
      : 0,
  }
}


export const defaultHealthPolicySettings: HealthPolicySettings = {
  pathway: 'purchaseCredits',
  universalBenchmark: 'secondLowest',
  universalPriceCalibration: 'claims2026',
  universalNonclaimsShare: 0.12,
  universalUnder65UtilizationIncrease: 0.10,
  universalSeniorUtilizationIncrease: 0.02,
  universalProviderPriceChange: 0,
  universalParallelPayerShare: 0.04,
  universalMedicaidLtssShare: 0.30,
  universalMedicaidOtherReserveShare: 0.02,
  universalBidMultiplier: 1,
  universalTargetActuarialValue: 0.90,
  universalSecondLowestBidFactor: 1,
  universalMemberPremiumMonthly2026: 202.90,
  universalBidRealGrowth: 0.018,
  universalMemberPremiumRealGrowth: 0,
  universalMedicaidOffset: 'serviceBased',
  universalRuralSupportBillions2026: 70,  adultHealthCredit: 3250,
  childHealthCredit: 750,
  uninsuredTakeUpRate: 0.15,
  employerHealthPassThroughRate: 1,
  employerFicaPassThroughRate: 1,
  employeePremiumPreTaxShare: 1,
  benchmarkPremiumScale: 1.03,
  replaceAcaAptc: false,
  esiAcaTransitionShare: 0,
  redistributionRule: 'nationalEqual',
  recipientScope: 'policyholders',
  nonPolicyholderTreatment: 'continueFamilyPolicy',
};

const cells: HealthCell[] = healthSnapshot.distribution.map((row) => ({
  primaryCashWage: row[0]!,
  secondaryCashWage: row[1]!,
  scheduleAdults: row[2]!,
  creditAdults: row[3]!,
  children: row[4]!,
  coveredPeople: row[5]!,
  coveredAdults: row[6]!,
  employeePremium: row[7]!,
  employerContribution: row[8]!,
  benchmarkPremium2024: row[9]!,
  nationalPolicyholderWage: row[10]!,
  nationalCoveredWorkerWage: row[11]!,
  cellPolicyholderWage: row[12]!,
  cellCoveredWorkerWage: row[13]!,
  policyholderWorkers: row[14]!,
  coveredWorkers: row[15]!,
  planTier: row[16]!,
  ageBand: row[17]!,
  sector: row[18]!,
  employerSize: row[19]!,
  incomeDecile: row[20]!,
  weight: row[21]!,
}));

function clampShare(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function currentCredits(tax: TaxBreakdown): number {
  return tax.nonrefundableCtc + tax.refundableCtc + tax.eitc;
}

function filingStatus(cell: HealthCell): FilingStatus {
  return cell.scheduleAdults === 2 ? 'married' : 'single';
}

function inputAtWages(cell: HealthCell, primaryWage: number, secondaryWage: number): HouseholdInput {
  const status = filingStatus(cell);
  return {
    filingStatus: status,
    children: cell.children,
    cashWage: Math.max(0, primaryWage),
    secondaryCashWage: status === 'married' ? Math.max(0, secondaryWage) : 0,
  };
}

function splitWagesAfterReduction(primary: number, secondary: number, reduction: number): [number, number] {
  const total = primary + secondary;
  if (total <= 0) return [0, 0];
  const remainingShare = Math.max(0, total - reduction) / total;
  return [primary * remainingShare, secondary * remainingShare];
}

function selectedHealthWage(cell: HealthCell, policy: HealthPolicySettings): number {
  if (policy.redistributionRule === 'ownContribution') return cell.employerContribution;
  if (policy.redistributionRule === 'employerCellEqual') {
    return policy.recipientScope === 'policyholders'
      ? cell.cellPolicyholderWage : cell.cellCoveredWorkerWage;
  }
  return policy.recipientScope === 'policyholders'
    ? cell.nationalPolicyholderWage : cell.nationalCoveredWorkerWage;
}

function taxableReformWage(
  cashWage: number,
  employerFicaPassThrough: number,
  employerHealthWage: number,
  settings: ReformSettings,
): number {
  return cashWage * (1 - clampShare(settings.cashWageExemptionShare))
    + employerFicaPassThrough * (1 - clampShare(settings.employerSocialInsuranceExemptionShare))
    + employerHealthWage * (1 - clampShare(settings.employerHealthInsuranceExemptionShare));
}

function calculateCell(
  cell: HealthCell,
  settings: ReformSettings,
  policy: HealthPolicySettings,
  primaryWageDelta = 0,
  derivedUniversalBenchmarkMonthly = 0,
): CellResult {
  const wageScale = healthSnapshot.calibration.cashWageScaleToBea2025;
  const primaryWage = Math.max(0, cell.primaryCashWage * wageScale + primaryWageDelta);
  const secondaryWage = cell.secondaryCashWage * wageScale;
  const cashWage = primaryWage + secondaryWage;
  const employeePremium = cell.employeePremium;
  const pretaxPremium = Math.min(cashWage, employeePremium * clampShare(policy.employeePremiumPreTaxShare));
  const [currentPrimaryWage, currentSecondaryWage] = splitWagesAfterReduction(
    primaryWage, secondaryWage, pretaxPremium,
  );
  const currentTax = calculateCurrentLaw(inputAtWages(cell, currentPrimaryWage, currentSecondaryWage));
  const currentDisposable = cashWage
    - currentTax.incomeTaxBeforeCredits
    - currentTax.employeePayrollTax
    + currentCredits(currentTax)
    - employeePremium;

  const payrollIsReplaced = settings.replacedTaxes.payroll;
  const employerFicaPassThrough = payrollIsReplaced
    ? currentTax.employerPayrollTax * clampShare(policy.employerFicaPassThroughRate)
    : 0;
  const universal = policy.pathway === 'advantageForAll';
  const healthWage = selectedHealthWage(cell, policy) * clampShare(policy.employerHealthPassThroughRate);
  // Employer-paid coverage remains compensation when the employer keeps paying the insurer.
  // It is counted once, whether delivered as ESI or converted into cash wages.
  const retainedEmployerCoverage = universal ? 0 : cell.employerContribution
    * (1 - clampShare(policy.employerHealthPassThroughRate));
  const taxableHealthCompensation = healthWage + retainedEmployerCoverage;
  const reformPrimaryWage = primaryWage + employerFicaPassThrough + healthWage;
  const reformCurrentTax = calculateCurrentLaw(inputAtWages(cell, reformPrimaryWage, secondaryWage));
  const reformGrossResources = cashWage + employerFicaPassThrough + taxableHealthCompensation;
  const taxableWage = taxableReformWage(cashWage, employerFicaPassThrough, taxableHealthCompensation, settings);
  const taxableWageWithoutHealth = taxableReformWage(cashWage, employerFicaPassThrough, 0, settings);
  const healthPrimaryShare=cell.policyholderWorkers>=2 && secondaryWage>0 ? .5 : 1;
  const primaryTaxable=splitTaxableCompensation(primaryWage,secondaryWage,employerFicaPassThrough,taxableHealthCompensation,0,settings,healthPrimaryShare,currentPrimaryWage,currentSecondaryWage)[0];
  const reformWageTax = calculateReformWageTax(taxableWage, filingStatus(cell), settings,primaryTaxable);
  const reformWageTaxWithoutHealth = calculateReformWageTax(
    taxableWageWithoutHealth, filingStatus(cell), settings,splitTaxableCompensation(primaryWage,secondaryWage,employerFicaPassThrough,0,0,settings,healthPrimaryShare,currentPrimaryWage,currentSecondaryWage)[0],
  );
  const retainedPreCreditTax = (settings.replacedTaxes.individualIncome ? 0 : reformCurrentTax.incomeTaxBeforeCredits)
    + (payrollIsReplaced ? 0 : reformCurrentTax.employeePayrollTax);
  const retainedCredits = settings.replacedTaxes.individualIncome ? 0 : currentCredits(reformCurrentTax);
  const adultCredit = calculateAdultCredit(
    settings.adultCreditEarningsBase === 'cash'
      ? cashWage + employerFicaPassThrough + healthWage : reformGrossResources,
    cell.creditAdults, settings,
  );
  const childCredit = calculateChildCredit(reformGrossResources,cell.children,0,settings);
  // The ESI snapshot is a tax-unit sample, not a national insurance roster.
  // Bill once on the in-unit policyholder's covered contract; outside-tax-unit
  // dependents are not separately billed. Other populations are scored in the
  // all-person fiscal model, not imputed to these ESI records.
  const memberCount = cell.policyholderWorkers > 0 ? cell.coveredPeople : 0;
  const universalBenchmarkMonthly = derivedUniversalBenchmarkMonthly;
  const benchmarkPremium = universal
    ? memberCount * Math.max(0, universalBenchmarkMonthly) * 12
    : cell.benchmarkPremium2024 * Math.max(0, policy.benchmarkPremiumScale);
  const universalMemberPremium = universal
    ? Math.min(benchmarkPremium, memberCount * Math.max(0, policy.universalMemberPremiumMonthly2026) * 12)
    : 0;
  const universalHealthCredit = universal ? 0 : Math.min(
    benchmarkPremium,
    Math.max(0, policy.adultHealthCredit) * cell.coveredAdults
      + Math.max(0, policy.childHealthCredit) * Math.max(0, cell.coveredPeople - cell.coveredAdults),
  );
  // This is a scenario for actual ESI-to-Marketplace transitions, NOT a claim
  // that every current policyholder is eligible for ACA PTC while employed.
  // The underlying snapshot has tax-unit wages rather than full household MAGI
  // and no state/Medicaid or employer-affordability eligibility flags.
  const incomeProxy = (cashWage + employerFicaPassThrough + healthWage)
    * (31_902 / baseline2025.gdp);
  const familySize = Math.max(1, cell.scheduleAdults + cell.children);
  // The two +/-$500 rows are MTR derivatives; when ACA transition is off,
  // there is no need to recalculate hypothetical eligibility for them.
  const needAca = !universal && cell.policyholderWorkers > 0
    && (primaryWageDelta === 0 || clampShare(policy.esiAcaTransitionShare ?? 0) > 0);
  const acaRate = needAca
    ? acaApplicableRate2026(incomeProxy, familySize) : null;
  const acaCredit = acaRate === null ? 0
    : acaPremiumTaxCredit2026(incomeProxy, familySize, benchmarkPremium);
  const greaterOf = greaterOfAcaUniversal(acaCredit, universalHealthCredit, benchmarkPremium);
  const acaEsiPotentialTopUp = cell.policyholderWorkers > 0 ? greaterOf.topUpOverUniversal : 0;
  const acaEsiLowIncomeTopUp = acaRate !== null
    && incomeProxy / (15_650 + 5_500 * (familySize - 1)) < 1.38
    ? acaEsiPotentialTopUp : 0;
  const healthCredit = universal ? 0 : universalHealthCredit
    + acaEsiPotentialTopUp * clampShare(policy.esiAcaTransitionShare ?? 0);
  const reformDisposableBeforeHealthCredit = reformGrossResources
    - reformWageTax
    - retainedPreCreditTax
    + retainedCredits
    + adultCredit
    + childCredit
    - (universal ? universalMemberPremium : benchmarkPremium);
  const reformDisposable = reformDisposableBeforeHealthCredit + healthCredit;
  const baseChangeBeforeHealthCredit = reformDisposableBeforeHealthCredit - currentDisposable;
  const requiredHealthCredit = Math.max(0, -baseChangeBeforeHealthCredit);
  const requiredCreditPerPerson = cell.coveredPeople <= 0 || requiredHealthCredit > benchmarkPremium
    ? Number.POSITIVE_INFINITY
    : requiredHealthCredit / cell.coveredPeople;
  const currentTaxWedge = currentTax.incomeTaxBeforeCredits
    + currentTax.employeePayrollTax + currentTax.employerPayrollTax - currentCredits(currentTax);
  const retainedTaxWedge = (settings.replacedTaxes.individualIncome ? 0 : reformCurrentTax.incomeTaxBeforeCredits)
    + (payrollIsReplaced ? 0 : reformCurrentTax.employeePayrollTax + reformCurrentTax.employerPayrollTax)
    - retainedCredits;
  const reformTaxWedge = reformWageTax + retainedTaxWedge - adultCredit - childCredit - healthCredit;

  return {
    cell,
    currentDisposable,
    reformDisposable,
    dollarChange: reformDisposable - currentDisposable,
    baseChangeBeforeHealthCredit,
    healthCredit,
    acaEsiPotentialTopUp,
    acaEsiEligible: acaRate !== null,
    acaEsiPositive: acaCredit > 0,
    acaEsiLowIncomeTopUp,
    benchmarkPremium,
    healthWage,
    healthTransferWageTax: reformWageTax - reformWageTaxWithoutHealth,
    requiredCreditPerPerson,
    currentTaxWedge,
    reformTaxWedge,
    employerCompensation: cashWage + currentTax.employerPayrollTax,
  };
}

interface NongroupCreditCosts {
  noAptc: number;
  aptcFloorTopUp: number;
  existingAptc: number;
  uninsuredFullTakeUp: number;
  uninsuredInducedEnrollment: number;
}

function calculateNongroupCreditCosts(policy: HealthPolicySettings): NongroupCreditCosts {
  let noAptc = 0;
  let aptcFloorTopUp = 0;
  let existingAptc = 0;
  let uninsuredFullTakeUp = 0;
  for (const row of nongroupHealthSnapshot.distribution) {
    const [status, adults, children, benchmark2024, currentAptc2024, weight] = row as [number, number, number, number, number, number];
    const benchmark = benchmark2024 * Math.max(0, policy.benchmarkPremiumScale);
    const proposed = Math.min(
      benchmark,
      adults * Math.max(0, policy.adultHealthCredit)
        + children * Math.max(0, policy.childHealthCredit),
    );
    const statusScale = nongroupHealthSnapshot.statusWeightScales[String(status)] ?? 1;
    if (status === 1) noAptc += proposed * weight * statusScale;
    if (status === 2) {
      // Source-year APTC must not exceed the benchmark price: a floor to the
      // universal credit can never result in more than one gross premium.
      const baselineCredit = Math.min(benchmark,
        Math.max(0, currentAptc2024) * Math.max(0, policy.benchmarkPremiumScale));
      existingAptc += baselineCredit * weight * statusScale;
      aptcFloorTopUp += (policy.replaceAcaAptc ? proposed : Math.max(0, proposed - baselineCredit))
        * weight * statusScale;
    }
    if (status === 3) uninsuredFullTakeUp += proposed * weight;
  }
  const uninsuredInducedEnrollment = uninsuredFullTakeUp * clampShare(policy.uninsuredTakeUpRate);
  return {
    noAptc: noAptc / 1e9,
    aptcFloorTopUp: aptcFloorTopUp / 1e9,
    existingAptc: existingAptc / 1e9,
    uninsuredFullTakeUp: uninsuredFullTakeUp / 1e9,
    uninsuredInducedEnrollment: uninsuredInducedEnrollment / 1e9,
  };
}

function weightedQuantile(
  rows: CellResult[],
  value: (row: CellResult) => number,
  weight: (row: CellResult) => number,
  quantile: number,
): number {
  const ordered = rows
    .map((row) => ({ value: value(row), weight: Math.max(0, weight(row)) }))
    .filter((row) => row.weight > 0)
    .sort((a, b) => a.value - b.value);
  const total = ordered.reduce((sum, row) => sum + row.weight, 0);
  const target = total * Math.max(0, Math.min(1, quantile));
  let cumulative = 0;
  for (const row of ordered) {
    cumulative += row.weight;
    if (cumulative >= target) return row.value;
  }
  return ordered.at(-1)?.value ?? 0;
}

interface GroupAccumulator {
  id: string;
  label: string;
  taxUnits: number;
  coveredPeople: number;
  winningCoveredPeople: number;
  healthWages: number;
  employeePremiums: number;
  benchmarkPremiums: number;
  dollarChange: number;
}

function grouped(
  rows: CellResult[],
  selector: (cell: HealthCell) => [string, string],
): HealthDistributionSummary[] {
  const groups = new Map<string, GroupAccumulator>();
  for (const row of rows) {
    const [id, label] = selector(row.cell);
    const current = groups.get(id) ?? {
      id, label, taxUnits: 0, coveredPeople: 0, winningCoveredPeople: 0,
      healthWages: 0, employeePremiums: 0, benchmarkPremiums: 0, dollarChange: 0,
    };
    const weight = row.cell.weight;
    const coveredWeight = weight * row.cell.coveredPeople;
    current.taxUnits += weight;
    current.coveredPeople += coveredWeight;
    current.winningCoveredPeople += row.dollarChange >= 0 ? coveredWeight : 0;
    current.healthWages += weight * row.healthWage;
    current.employeePremiums += weight * row.cell.employeePremium;
    current.benchmarkPremiums += weight * row.benchmarkPremium;
    current.dollarChange += weight * row.dollarChange;
    groups.set(id, current);
  }
  return [...groups.values()].map((group) => ({
    id: group.id,
    label: group.label,
    taxUnitsMillions: group.taxUnits / 1e6,
    coveredPeopleMillions: group.coveredPeople / 1e6,
    winnerShare: group.coveredPeople > 0 ? group.winningCoveredPeople / group.coveredPeople : 0,
    averageHealthWage: group.taxUnits > 0 ? group.healthWages / group.taxUnits : 0,
    averageEmployeePremium: group.taxUnits > 0 ? group.employeePremiums / group.taxUnits : 0,
    averageBenchmarkPremium: group.taxUnits > 0 ? group.benchmarkPremiums / group.taxUnits : 0,
    averageDollarChange: group.taxUnits > 0 ? group.dollarChange / group.taxUnits : 0,
  }));
}

const planTierLabels: Record<number, string> = {
  0: 'Outside-household ESI / no in-unit policyholder',
  1: 'Self-only ESI',
  2: 'Employee plus one',
  3: 'Family ESI',
};

const ageBandLabels: Record<number, string> = {
  0: 'No in-unit policyholder',
  1: 'Policyholder under 30',
  2: 'Policyholder age 30–39',
  3: 'Policyholder age 40–49',
  4: 'Policyholder age 50–59',
  5: 'Policyholder age 60–64',
};

/**
 * Null-contract assumption: ESI dependents without a policyholder in their
 * tax unit remain on an outside family contract. Do not give their separate
 * tax unit a premium, health credit, employer ESI compensation or employee
 * premium. Covered people remain in the population count.
 *
 * This dataset lacks an outside-policy identifier. The associated credit pool
 * is reserved fiscally rather than treated as federal savings; it has NOT been
 * allocated to any specific policyholder record.
 */
function continuationCell(cell: HealthCell): HealthCell {
  if (cell.policyholderWorkers > 0) return cell;
  return {
    ...cell,
    employeePremium: 0,
    employerContribution: 0,
    benchmarkPremium2024: 0,
    nationalPolicyholderWage: 0,
    nationalCoveredWorkerWage: 0,
    cellPolicyholderWage: 0,
    cellCoveredWorkerWage: 0,
  };
}

function healthPurchaseCredit(cell: HealthCell, policy: HealthPolicySettings): number {
  const benchmark = cell.benchmarkPremium2024 * Math.max(0, policy.benchmarkPremiumScale);
  return Math.min(
    benchmark,
    Math.max(0, policy.adultHealthCredit) * cell.coveredAdults
      + Math.max(0, policy.childHealthCredit) * Math.max(0, cell.coveredPeople - cell.coveredAdults),
  );
}

export function calculateHealthAnalysis(
  settings: ReformSettings,
  policy: HealthPolicySettings,
): HealthAnalysis {
  const mode = policy.nonPolicyholderTreatment ?? 'continueFamilyPolicy';
  const unlinked = cells.filter(cell => cell.policyholderWorkers === 0);
  const noPolicyholderTaxUnitsMillions = unlinked.reduce((sum, cell) => sum + cell.weight, 0) / 1e6;
  const noPolicyholderWageTaxUnitsMillions = unlinked.reduce((sum, cell) =>
    sum + (cell.primaryCashWage + cell.secondaryCashWage > 0 ? cell.weight : 0), 0) / 1e6;
  const unlinkedFamilyCreditPoolBillions = policy.pathway === 'advantageForAll' ? 0 : unlinked.reduce((sum, cell) =>
    sum + cell.weight * healthPurchaseCredit(cell, policy), 0) / 1e9;
  // Excluding records affects the incidence sample only, not the budget.
  const includedCells = mode === 'exclude'
    ? cells.filter(cell => cell.policyholderWorkers > 0)
    : mode === 'continueFamilyPolicy' ? cells.map(continuationCell) : cells;
  const universalMonthly = policy.pathway === 'advantageForAll'
    ? universalHealthForYear(2026, defaultAssumptions, policy).benchmarkMonthly : 0;
  const rows = includedCells.map((cell) => calculateCell(cell, settings, policy, 0, universalMonthly));
  const downRows = includedCells.map((cell) => calculateCell(cell, settings, policy, -500, universalMonthly));
  const upRows = includedCells.map((cell) => calculateCell(cell, settings, policy, 500, universalMonthly));
  const macro = calculateMacro(settings);
  let taxUnits = 0;
  let coveredPeople = 0;
  let winningTaxUnits = 0;
  let winningCoveredPeople = 0;
  let healthWages = 0;
  let employeePremiums = 0;
  let benchmarkPremiums = 0;
  let healthCredits = 0;
  let esiAcaPotentialTopUps = 0;
  let esiAcaEligibleTaxUnits = 0;
  let esiAcaPositiveTaxUnits = 0;
  let esiAcaLowIncomePotentialTopUps = 0;
  let healthTransferWageTax = 0;
  let currentResources = 0;
  let reformResources = 0;
  let currentMtrWeighted = 0;
  let reformMtrWeighted = 0;
  let mtrMovementWeighted = 0;
  let absoluteMtrMovementWeighted = 0;
  let mtrPreservedCoveredPeople = 0;
  for (const [index, row] of rows.entries()) {
    const weight = row.cell.weight;
    const coveredWeight = weight * row.cell.coveredPeople;
    taxUnits += weight;
    coveredPeople += coveredWeight;
    winningTaxUnits += row.dollarChange >= 0 ? weight : 0;
    winningCoveredPeople += row.dollarChange >= 0 ? coveredWeight : 0;
    healthWages += weight * row.healthWage;
    employeePremiums += weight * row.cell.employeePremium;
    benchmarkPremiums += weight * row.benchmarkPremium;
    healthCredits += weight * row.healthCredit;
    esiAcaPotentialTopUps += weight * row.acaEsiPotentialTopUp;
    esiAcaEligibleTaxUnits += weight * Number(row.acaEsiEligible);
    esiAcaPositiveTaxUnits += weight * Number(row.acaEsiPositive);
    esiAcaLowIncomePotentialTopUps += weight * row.acaEsiLowIncomeTopUp;
    healthTransferWageTax += weight * row.healthTransferWageTax;
    currentResources += weight * row.currentDisposable;
    reformResources += weight * row.reformDisposable;
    const down = downRows[index]!;
    const up = upRows[index]!;
    const denominator = up.employerCompensation - down.employerCompensation;
    const currentMtr = denominator > 0 ? (up.currentTaxWedge - down.currentTaxWedge) / denominator : 0;
    const reformMtr = denominator > 0 ? (up.reformTaxWedge - down.reformTaxWedge) / denominator : 0;
    const movement = reformMtr - currentMtr;
    currentMtrWeighted += currentMtr * coveredWeight;
    reformMtrWeighted += reformMtr * coveredWeight;
    mtrMovementWeighted += movement * coveredWeight;
    absoluteMtrMovementWeighted += Math.abs(movement) * coveredWeight;
    mtrPreservedCoveredPeople += Math.abs(movement) <= 0.02 ? coveredWeight : 0;
  }
  const recipientCountMillions = policy.redistributionRule === 'ownContribution'
    ? healthSnapshot.calibration.weightedPolicyholderWorkersMillions
    : policy.recipientScope === 'policyholders'
    ? healthSnapshot.calibration.weightedPolicyholderWorkersMillions
    : healthSnapshot.calibration.weightedCoveredWorkersMillions;
  const employerContributionPoolBillions =
    healthSnapshot.browserReconciliation.employerContributionPoolBillions;
  const employeePremiumBillions = employeePremiums / 1e9;
  const totalCurrentPremiumBillions = employerContributionPoolBillions + employeePremiumBillions;
  // The outside-family credit budget is not assumed to vanish just because
  // the insured person files separately. Until contract matching is possible,
  // hold these credits in the federal ledger without assigning them to a
  // specific policyholder tax unit. That is conservative for solvency.
  const creditsHeldForFamilyPolicyReconciliationBillions = mode === 'asModeled'
    ? 0 : unlinkedFamilyCreditPoolBillions;
  const healthCreditCostBillions = healthCredits / 1e9
    + creditsHeldForFamilyPolicyReconciliationBillions;
  const nongroup = policy.pathway === 'advantageForAll'
    ? { noAptc:0, aptcFloorTopUp:0, existingAptc:0, uninsuredFullTakeUp:0, uninsuredInducedEnrollment:0 }
    : calculateNongroupCreditCosts(policy);
  const nongroupExtensionCostBillions = nongroup.noAptc
    + nongroup.aptcFloorTopUp + nongroup.uninsuredInducedEnrollment;
  const totalHealthCreditCostBillions = healthCreditCostBillions + nongroupExtensionCostBillions;

  return {
    nonPolicyholderTreatment: mode,
    noPolicyholderTaxUnitsMillions,
    noPolicyholderWageTaxUnitsMillions,
    excludedTaxUnitsMillions: mode === 'exclude' ? noPolicyholderTaxUnitsMillions : 0,
    unlinkedFamilyCreditPoolBillions,
    creditsHeldForFamilyPolicyReconciliationBillions,
    affectedTaxUnitsMillions: taxUnits / 1e6,
    coveredPeopleMillions: coveredPeople / 1e6,
    policyholderWorkersMillions: healthSnapshot.calibration.weightedPolicyholderWorkersMillions,
    coveredWorkersMillions: healthSnapshot.calibration.weightedCoveredWorkersMillions,
    employerContributionPoolBillions,
    employerPremiumShare: totalCurrentPremiumBillions > 0
      ? employerContributionPoolBillions / totalCurrentPremiumBillions : 0,
    employeePremiumShare: totalCurrentPremiumBillions > 0
      ? employeePremiumBillions / totalCurrentPremiumBillions : 0,
    allocatedHealthWagesBillions: healthWages / 1e9,
    employerWageAllocationGapBillions:
      (healthWages / 1e9) - healthSnapshot.browserReconciliation.employerContributionPoolBillions
        * clampShare(policy.employerHealthPassThroughRate),
    averageHealthWagePerRecipient: recipientCountMillions > 0
      ? healthWages / (recipientCountMillions * 1e6) : 0,
    employeePremiumBillions,
    benchmarkPremiumBillions: benchmarkPremiums / 1e9,
    healthCreditCostBillions,
    nongroupNoAptcCostBillions: nongroup.noAptc,
    nongroupAptcFloorTopUpCostBillions: nongroup.aptcFloorTopUp,
    nongroupLegacyAptc2024Billions: nongroup.existingAptc,
    esiAcaTransitionTopUpCostBillions:
      (esiAcaPotentialTopUps / 1e9) * clampShare(policy.esiAcaTransitionShare ?? 0),
    esiAcaFullTransitionTopUpBillions: esiAcaPotentialTopUps / 1e9,
    esiAcaEligiblePolicyholderTaxUnitsMillions: esiAcaEligibleTaxUnits / 1e6,
    esiAcaPositivePolicyholderTaxUnitsMillions: esiAcaPositiveTaxUnits / 1e6,
    esiAcaFullTransitionTopUpExcluding100To138FplBillions:
      (esiAcaPotentialTopUps - esiAcaLowIncomePotentialTopUps) / 1e9,
    estimatedExistingAptcSavingsBillions: policy.pathway === 'advantageForAll' ? 0 : (policy.replaceAcaAptc ? nongroup.existingAptc : 0),
    uninsuredFullTakeUpCostBillions: nongroup.uninsuredFullTakeUp,
    uninsuredInducedEnrollmentCostBillions: nongroup.uninsuredInducedEnrollment,
    nongroupExtensionCostBillions,
    totalHealthCreditCostBillions,
    healthCreditFinancingRateIncrease: macro.rateAdjustedBase > 0
      ? totalHealthCreditCostBillions / macro.rateAdjustedBase : 0,
    healthTransferWageTaxBillions: healthTransferWageTax / 1e9,
    currentDisposableResourcesBillions: currentResources / 1e9,
    reformDisposableResourcesBillions: reformResources / 1e9,
    aggregateResourceChangeBillions: (reformResources - currentResources) / 1e9,
    winnerTaxUnitShare: taxUnits > 0 ? winningTaxUnits / taxUnits : 0,
    winnerCoveredPeopleShare: coveredPeople > 0 ? winningCoveredPeople / coveredPeople : 0,
    loserCoveredPeopleShare: coveredPeople > 0 ? 1 - winningCoveredPeople / coveredPeople : 0,
    medianDollarChange: weightedQuantile(rows, (row) => row.dollarChange, (row) => row.cell.weight * row.cell.coveredPeople, 0.5),
    p10DollarChange: weightedQuantile(rows, (row) => row.dollarChange, (row) => row.cell.weight * row.cell.coveredPeople, 0.1),
    p90DollarChange: weightedQuantile(rows, (row) => row.dollarChange, (row) => row.cell.weight * row.cell.coveredPeople, 0.9),
    meanCurrentMtr: coveredPeople > 0 ? currentMtrWeighted / coveredPeople : 0,
    meanReformMtr: coveredPeople > 0 ? reformMtrWeighted / coveredPeople : 0,
    meanMtrMovement: coveredPeople > 0 ? mtrMovementWeighted / coveredPeople : 0,
    meanAbsoluteMtrChange: coveredPeople > 0 ? absoluteMtrMovementWeighted / coveredPeople : 0,
    mtrWithinTwoPointsShare: coveredPeople > 0 ? mtrPreservedCoveredPeople / coveredPeople : 0,
    byIncomeDecile: grouped(rows, (cell) => [String(cell.incomeDecile), `ESI cash-wage decile ${cell.incomeDecile}`])
      .sort((a, b) => Number(a.id) - Number(b.id)),
    byPlanTier: grouped(rows, (cell) => [String(cell.planTier), planTierLabels[cell.planTier] ?? 'Other ESI'])
      .sort((a, b) => Number(a.id) - Number(b.id)),
    byAgeBand: grouped(rows, (cell) => [String(cell.ageBand), ageBandLabels[cell.ageBand] ?? 'Other age'])
      .sort((a, b) => Number(a.id) - Number(b.id)),
  };
}
