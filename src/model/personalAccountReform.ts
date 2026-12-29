/** Mandatory, individually owned retirement accounts with a public benefit floor.
 * Contributions are private savings, never Treasury deposits or tax receipts.
 * The match is one federal dollar per private contribution dollar, up to a
 * CPI-indexed annual per-worker cap set in 2026 dollars.
 * Stylized income-group proxies retain the exact aggregate benefit totals.
 */
import { ssaTaxablePayrollGDP2026 } from '../data/ssaTaxablePayrollGDP2026'
import { currentLawRetirementAge } from './defaults'
import { nominalGDPGrowth } from './debt'
import { populationMillions, projectedSurvival } from './demographics'
import { socialSecurityForYear,flatBenefitNominal } from './socialSecurity'
import { flatClaimFactor,workCreditFraction,cohortWorkCreditFraction } from './claiming'
import { careerPaths,careerWeights,careerCashWage2026,careerCredits } from './retirementCareers'
import { nationalAverageWageIndex,projectedTaxableMaximum } from './ssaScaledWorkers'
import baseline from '../tax/data/baseline_2025.json'
import type { ReformSettings } from '../tax/model/types'
import { relativeBenefitAtPercentile } from './socialSecurityDistribution'
import { currentLawDeliveryShares } from './currentLaw'
import type { CurrentLawBaselineMode, ModelAssumptions } from './types'

export interface PersonalAccountSettings {
  enabled: boolean
  /** Fraction of individual covered earnings, not total household income. */
  requiredContributionRate: number
  /** Gross real asset return during accumulation. */
  expectedRealReturn: number
  /** Federal 1:1 match up to this many 2026 dollars per worker per year. Zero disables the match. */
  governmentMatchCap2026: number
  /** Optional wage-indexed earnings ceiling; null retains the historical account rule. */
  coveredEarningsCap2026?:number|null
  coveredEarningsCapIndexation?:'averageWage'|'cpi'
  coveredEarningsBase?:'cashWage'|'taxableCompensation'
  lifetimeFundingTargetMultiple?:number|null
  lifetimeFundingTargetRealDiscountRate?:number
  lifetimeFundingTargetBenefitBasis?:'fullGuaranteedBenefitAtClaimAge'
  lifetimeFundingTargetAnnualReassessment?:boolean
  excludeExcessAccountIncomeFromClawback?:boolean
}

export const defaultPersonalAccountSettings: PersonalAccountSettings = {
  enabled: false, requiredContributionRate: .065, expectedRealReturn: .04, governmentMatchCap2026: 0,
  coveredEarningsCap2026:null,coveredEarningsCapIndexation:'averageWage',coveredEarningsBase:'cashWage',
  lifetimeFundingTargetMultiple:null,lifetimeFundingTargetRealDiscountRate:.023,
  lifetimeFundingTargetBenefitBasis:'fullGuaranteedBenefitAtClaimAge',
  lifetimeFundingTargetAnnualReassessment:true,excludeExcessAccountIncomeFromClawback:true,
}
export const accountFees = .0025
export const realAnnuityYield = .023
export const incomeGroups = [
  { name: 'p10', share: .1, wage: .25, benefitRank: .1 },
  { name: 'p25', share: .2, wage: .55, benefitRank: .25 },
  { name: 'p50', share: .4, wage: 1, benefitRank: .5 },
  { name: 'p75', share: .2, wage: 1.65, benefitRank: .75 },
  { name: 'p90', share: .1, wage: 2.45, benefitRank: .9 },
] as const
const meanWage = incomeGroups.reduce((s,g)=>s+g.share*g.wage,0)
const benefitIndices = incomeGroups.map(g=>relativeBenefitAtPercentile(g.benefitRank))
const meanBenefit = incomeGroups.reduce((s,g,i)=>s+g.share*benefitIndices[i]!,0)
const wageIndex = incomeGroups.map(g=>g.wage/meanWage)
const benefitIndex = benefitIndices.map(v=>v/meanBenefit)
const weight = (age:number)=> age<18||age>=currentLawRetirementAge?0: age<25?.6:age<55?1:age<62?.8:.55

export interface PersonalAccountReformYear {
  year: number
  privateContributionBillions: number
  governmentMatchingBillions: number
  scheduledBenefitsBillions: number
  federalTopupsBillions: number
  privateBenefitOffsetBillions: number
  privateExcessBillions: number
  /** Share of people with a positive guaranteed benefit who require no public top-up. */
  noTopupShare?:number
  eligibleBeneficiariesMillions?:number
}

const annuityFactorCache=new Map<string,number>()
export function accountAnnuityFactor(birthYear:number,claimAge:number,a:ModelAssumptions):number {
  if(claimAge<18||claimAge>a.maxModeledAge)return 0
  const key=[birthYear,claimAge,a.maxModeledAge].join(':')
  const cached=annuityFactorCache.get(key);if(cached!==undefined)return cached
  let sum=0
  for(let age=claimAge;age<=a.maxModeledAge;age++)
    sum+=projectedSurvival(claimAge,age,birthYear)/(1+realAnnuityYield)**(age-claimAge)
  annuityFactorCache.set(key,sum);return sum
}

/** Identical account valuation convention for cohort and household panels:
 * end-of-year nominal contributions, real return net of fees, then CPI annuity. */
export function accountBalanceAtClaim(
  birthYear:number, claimAge:number, a:ModelAssumptions, p:PersonalAccountSettings,
  annualNominalDeposits:(year:number,age:number)=>number,
):number {
  if(!p.enabled)return 0
  const claimYear=birthYear+claimAge
  let balance=0
  const firstYear=Math.max(a.reformYear,birthYear+18)
  for(let year=firstYear;year<claimYear;year++){
    const age=year-birthYear
    const deposit=annualNominalDeposits(year,age)
    balance=(balance+Math.max(0,deposit))*(1+a.inflation)*(1+p.expectedRealReturn)*(1-accountFees)
  }
  return balance
}

export function personalAccountYearlyMatch(privateContribution:number,year:number,
  a:ModelAssumptions,p:PersonalAccountSettings):number{
  return p.enabled?Math.min(Math.max(0,privateContribution),
    p.governmentMatchCap2026*(1+a.inflation)**(year-a.reformYear)):0
}

export function usesCappedCareerAccounts(p:PersonalAccountSettings):boolean{
  return p.coveredEarningsCap2026!=null || p.lifetimeFundingTargetMultiple!=null || p.coveredEarningsBase==='taxableCompensation'
}
export function annualCoveredEarningsCap(year:number,a:ModelAssumptions,p:PersonalAccountSettings):number{
  if(p.coveredEarningsCap2026==null)return projectedTaxableMaximum(year,a)
  const index=p.coveredEarningsCapIndexation==='cpi'?(1+a.inflation)**(year-a.reformYear)
    :nationalAverageWageIndex(year,a)/nationalAverageWageIndex(a.reformYear,a)
  return Math.max(0,p.coveredEarningsCap2026*index)
}
export function requiredPrivateDeposit(earnings:number,year:number,a:ModelAssumptions,p:PersonalAccountSettings):number{
  return p.enabled?Math.max(0,p.requiredContributionRate)*Math.min(Math.max(0,earnings),annualCoveredEarningsCap(year,a,p)):0
}
export function fullFundingLiability(birthYear:number,claimAge:number,a:ModelAssumptions):number{
  const claimYear=birthYear+claimAge
  // Full (35-year) age-adjusted flat guarantee, not the projected partial
  // entitlement or blended legacy transition benefit.
  return flatBenefitNominal(claimYear,claimYear,a)*flatClaimFactor(birthYear,claimAge,a)
    *accountAnnuityFactor(birthYear,claimAge,a)
}
export interface AccountDepositYear{year:number;privateDeposit:number;match:number;balance:number}
export interface AccountDepositSchedule{balanceAtClaim:number;deposits:AccountDepositYear[]}
/** End-of-year deposits, no pre-enactment assets. Cap projected balance
 * using the conservative valuation yield rather than the investment return.
 * Truncate private contributions first, then match; retest annually. */
export function cappedAccountSchedule(birthYear:number,claimAge:number,a:ModelAssumptions,p:PersonalAccountSettings,
  earnings:(year:number,age:number)=>number):AccountDepositSchedule{
  const deposits:AccountDepositYear[]=[]
  if(!p.enabled)return {balanceAtClaim:0,deposits}
  const claimYear=birthYear+claimAge
  const target=p.lifetimeFundingTargetMultiple==null?Infinity:
    fullFundingLiability(birthYear,claimAge,a)*p.lifetimeFundingTargetMultiple
  const nominalValuation=(1+a.inflation)*(1+(p.lifetimeFundingTargetRealDiscountRate??.023))
  const returnFactor=(1+a.inflation)*(1+p.expectedRealReturn-accountFees)
  let balance=0
  for(let year=Math.max(a.reformYear,birthYear+18);year<claimYear;year++){
    balance*=returnFactor
    const room=Math.max(0,target/nominalValuation**(claimYear-year-1)-balance)
    const privateDeposit=Math.min(room,requiredPrivateDeposit(earnings(year,year-birthYear),year,a,p))
    const match=Math.min(Math.max(0,room-privateDeposit),personalAccountYearlyMatch(privateDeposit,year,a,p))
    balance+=privateDeposit+match
    deposits.push({year,privateDeposit,match,balance})
  }
  return {balanceAtClaim:balance,deposits}
}

/** New policy path: sampled non-continuous careers, separately owned accounts,
 * wage-indexed comprehensive earnings cap and annual funding-target check.
 * Reconcile opening cash wages to BEA aggregate and use the same annual AWI
 * as the wage bracket thresholds. Retain the native cohort benefit blend. */
function projectCappedCareerAccounts(a:ModelAssumptions,p:PersonalAccountSettings,mode:CurrentLawBaselineMode,tax?:ReformSettings):PersonalAccountReformYear[]{
  a={...a,retirementCareerModel:'synthetic'}
  const weights=careerWeights(a.averageWorkingYears)
  const b=baseline.compensationComponents
  const baseCashBillions=b.cashWagesAndSalaries*a.startingNominalGDPBillions/baseline.gdp
  let openingCash=0
  for(let age=21;age<65;age++){
    const pop=populationMillions(a.reformYear,age,a)
    for(let i=0;i<careerPaths.length;i++)openingCash+=pop*weights[i]!*Math.max(0,careerCashWage2026(careerPaths[i]!,age))/1000
  }
  const cashScale=openingCash>0?baseCashBillions/openingCash:1
  const share=(x:number|undefined)=>1-Math.min(1,Math.max(0,x??0))
  const taxableRatio=p.coveredEarningsBase==='taxableCompensation'?
    share(tax?.cashWageExemptionShare)+
    (b.employerGovernmentSocialInsurance*share(tax?.employerSocialInsuranceExemptionShare)
     +b.employerHealthInsurance*share(tax?.employerHealthInsuranceExemptionShare)
     +b.employerPensionAndOtherInsurance*share(tax?.employerPensionOtherInsuranceExemptionShare))/b.cashWagesAndSalaries:1
  const nominalWageFactor=new Map<number,number>()
  for(let y=a.reformYear;y<=a.endYear+80;y++)nominalWageFactor.set(y,nationalAverageWageIndex(y,a)/nationalAverageWageIndex(a.reformYear,a))
  const baseYearWage=(i:number,age:number)=>careerCashWage2026(careerPaths[i]!,age)*cashScale
  const incomeBenefitWeights=careerPaths.map(c=>relativeBenefitAtPercentile(c.rank))
  const benefitNormalizer=weights.reduce((sum,w,i)=>sum+w*incomeBenefitWeights[i]!,0)
  const rows:PersonalAccountReformYear[]=Array.from({length:a.endYear-a.reformYear+1},(_,i)=>({
    year:a.reformYear+i,privateContributionBillions:0,governmentMatchingBillions:0,
    scheduledBenefitsBillions:0,federalTopupsBillions:0,privateBenefitOffsetBillions:0,privateExcessBillions:0,
    noTopupShare:0,eligibleBeneficiariesMillions:0,
  }))
  const awardMap=new Map<number,number[]>()
  // One balance path per birth cohort/working history; sum annual deposits
  // from the same paths used to value the eventual annuities.
  const claimAge=a.socialSecurityClaimAge
  for(let birth=a.reformYear-claimAge+1;birth<=a.endYear-21;birth++){
    const claimYear=birth+claimAge
    const awards:number[]=Array(careerPaths.length).fill(0)
    const factor=accountAnnuityFactor(birth,claimAge,a)
    const popByYear=new Map<number,number>()
    for(let y=Math.max(a.reformYear,birth+21);y<=Math.min(a.endYear,claimYear-1);y++)
      popByYear.set(y,populationMillions(y,y-birth,a))
    for(let i=0;i<careerPaths.length;i++){
      const path=cappedAccountSchedule(birth,claimAge,a,p,(y,age)=>{
        const cash=baseYearWage(i,age)
        if(cash<=0)return 0
        return Math.max(cash*nominalWageFactor.get(y)!,a.qualifyingEarnings2026*(1+a.inflation)**(y-a.reformYear))*taxableRatio
      })
      awards[i]=factor>0?path.balanceAtClaim/factor:0
      for(const d of path.deposits){
        const row=rows[d.year-a.reformYear];if(!row)continue
        const people=(popByYear.get(d.year)??0)*weights[i]!
        row.privateContributionBillions+=people*d.privateDeposit/1000
        row.governmentMatchingBillions+=people*d.match/1000
      }
    }
    awardMap.set(birth,awards)
  }
  const fractionByAge=new Map<number,number[]>()
  for(const row of rows){
    const year=row.year
    const delivery=currentLawDeliveryShares(year,a,mode).socialSecurity
    let eligible=0,noTopup=0
    for(const cohort of socialSecurityForYear(year,a,'reform').cohorts){
      let fractions=fractionByAge.get(cohort.claimAge)
      if(!fractions){
        fractions=careerPaths.map(c=>workCreditFraction(careerCredits(c,cohort.claimAge,a),a))
        fractionByAge.set(cohort.claimAge,fractions)
      }
      const avg=cohortWorkCreditFraction(a,cohort.claimAge)
      const awards=cohort.claimYear<=a.reformYear?undefined:awardMap.get(cohort.birthYear)
      const cola=(1+a.inflation)**Math.max(0,year-cohort.claimYear)
      for(let i=0;i<careerPaths.length;i++){
        const w=weights[i]!
        const people=cohort.survivingBeneficiariesMillions*w
        const promised=(cohort.legacyPaygoBillions*delivery*incomeBenefitWeights[i]!/Math.max(1e-9,benefitNormalizer)
          +(avg>0?cohort.flatBenefitBillions*fractions[i]!/avg:0))*w
        const paid=people*(awards?.[i]??0)*cola/1000
        const topup=Math.max(0,promised-paid)
        row.scheduledBenefitsBillions+=promised
        row.federalTopupsBillions+=topup
        row.privateBenefitOffsetBillions+=Math.min(promised,paid)
        row.privateExcessBillions+=Math.max(0,paid-promised)
        if(promised>1e-12){eligible+=people;if(topup<=1e-12)noTopup+=people}
      }
    }
    row.eligibleBeneficiariesMillions=eligible
    row.noTopupShare=eligible>0?noTopup/eligible:0
  }
  return rows
}

export function projectAccountReform(a:ModelAssumptions,p:PersonalAccountSettings,
  baselineMode:CurrentLawBaselineMode,tax?:ReformSettings):PersonalAccountReformYear[]{
  if(!p.enabled)return []
  if(p.requiredContributionRate<0||p.requiredContributionRate>1 ||
    p.expectedRealReturn<=-1||p.expectedRealReturn>1 ||
    p.governmentMatchCap2026<0||p.governmentMatchCap2026>100000)
    throw new RangeError('Invalid personal account settings')
  if(usesCappedCareerAccounts(p)||a.retirementCareerModel==='synthetic')return projectCappedCareerAccounts(a,p,baselineMode,tax)
  const population=new Map<number,number>()
  const workers=(year:number)=>{
    const known=population.get(year);if(known!==undefined)return known
    let count=0
    for(let age=18;age<currentLawRetirementAge;age++)count+=populationMillions(year,age,a)*weight(age)
    population.set(year,count)
    return count
  }
  const averageEarnings=(year:number)=>workers(year)>0
    ? a.startingNominalGDPBillions*(1+nominalGDPGrowth(a))**(year-a.reformYear)
        *(ssaTaxablePayrollGDP2026[year]??.342)*1000/workers(year)
    :0
  const annualContrib=(year:number,age:number,group:number)=>
    averageEarnings(year)*wageIndex[group]!*weight(age)*p.requiredContributionRate
  const annuity=new Map<string,number>()
  function annualPayout(birthYear:number,claimAge:number,group:number):number{
    const key=`${birthYear}:${claimAge}:${group}`
    const cached=annuity.get(key);if(cached!==undefined)return cached
    const balance=accountBalanceAtClaim(birthYear,claimAge,a,p,(year,age)=>{
      // No pretended pre-enactment assets; no contribution after 67.
      const privateDeposit=annualContrib(year,age,group)
      return privateDeposit+personalAccountYearlyMatch(privateDeposit,year,a,p)
    })
    const factor=accountAnnuityFactor(birthYear,claimAge,a)
    const amount=factor>0?balance/factor:0
    annuity.set(key,amount)
    return amount
  }
  const rows:PersonalAccountReformYear[]=[]
  for(let year=a.reformYear;year<=a.endYear;year++){
    let privateContributionBillions=0,governmentMatchingBillions=0
    for(let age=18;age<currentLawRetirementAge;age++){
      const people=populationMillions(year,age,a)
      for(let i=0;i<incomeGroups.length;i++){
        const privateDeposit=annualContrib(year,age,i)
        privateContributionBillions+=people*incomeGroups[i]!.share*privateDeposit/1000
        governmentMatchingBillions+=people*incomeGroups[i]!.share*
          personalAccountYearlyMatch(privateDeposit,year,a,p)/1000
      }
    }
    const ss=socialSecurityForYear(year,a,'reform')
    const delivery=currentLawDeliveryShares(year,a,baselineMode).socialSecurity
    let scheduledBenefitsBillions=0,federalTopupsBillions=0,privateBenefitOffsetBillions=0,privateExcessBillions=0
    for(const cohort of ss.cohorts){
      const claimAge=cohort.claimAge
      const beforeStart=cohort.claimYear<=a.reformYear
      for(let i=0;i<incomeGroups.length;i++){
        const share=incomeGroups[i]!.share
        const promised=(cohort.legacyPaygoBillions*delivery*benefitIndex[i]!+
          cohort.flatBenefitBillions)*share
        const privateAnnual=beforeStart?0:annualPayout(cohort.birthYear,claimAge,i)
        const paid=cohort.survivingBeneficiariesMillions*share*
          privateAnnual*(1+a.inflation)**Math.max(0,year-cohort.claimYear)/1000
        scheduledBenefitsBillions+=promised
        federalTopupsBillions+=Math.max(0,promised-paid)
        privateBenefitOffsetBillions+=Math.min(promised,paid)
        privateExcessBillions+=Math.max(0,paid-promised)
      }
    }
    rows.push({year,privateContributionBillions,governmentMatchingBillions,
      scheduledBenefitsBillions,federalTopupsBillions,privateBenefitOffsetBillions,privateExcessBillions})
  }
  return rows
}
