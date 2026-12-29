import {describe,it,expect} from 'vitest'
import saved from '../configurations/aligned-80k-425-cpi.json'
import claims from '../configurations/aligned-80k-425-cpi-claims.json'
import {parseConfiguration} from '../src/model/savedConfigurations'
import {calculateMacro} from '../src/tax/model/macro'
import {calculateReformWageTax} from '../src/tax/model/household'
import {indexedTaxSettings} from '../src/model/taxProjection'
import {annualCoveredEarningsCap,requiredPrivateDeposit,cappedAccountSchedule,fullFundingLiability,projectAccountReform} from '../src/model/personalAccountReform'
import {careerPaths,careerWeights} from '../src/model/retirementCareers'
import {workCreditFraction,cohortWorkCreditFraction} from '../src/model/claiming'
const config=parseConfiguration(JSON.stringify(saved))
const p=config.scenario.policy,a=p.assumptions,s=p.personalAccounts,t=p.tax
describe('Aligned 2026 cap policy',()=>{
 it('validates preferred and claims-based configurations, exact worker cap and rate link',()=>{
  expect(t.rate).toBe(.425)
  expect(t.progressiveWageBrackets!.at(-1)!.rate).toBe(t.rate)
  expect(s.requiredContributionRate).toBe(.075)
  expect(s.coveredEarningsCap2026).toBe(80000)
  expect(t.progressiveWageBrackets![0]!.upperPerAdult).toBe(s.coveredEarningsCap2026)
  expect(t.progressiveWageBrackets![1]!.rate-t.progressiveWageBrackets![0]!.rate).toBeCloseTo(.075,12)
  expect(parseConfiguration(JSON.stringify(claims)).scenario.policy.health.universalPriceCalibration).toBe('claims2026')
  for(const alternative of [saved,claims]){
    const x=parseConfiguration(JSON.stringify(alternative)).scenario.policy
    expect(x.personalAccounts.coveredEarningsCapIndexation).toBe('cpi')
    expect(x.tax.progressiveWageBracketIndexation).toBe('cpi')
  }
  const mismatched={...saved,scenario:{...saved.scenario,policy:{...saved.scenario.policy,tax:{...saved.scenario.policy.tax,rate:.45}}}}
  expect(()=>parseConfiguration(JSON.stringify(mismatched))).toThrow('Linked top wage and business tax rates must match.')
 })
 it('migrates previous wage-indexed files to CPI with an explicit migration notice',()=>{
  const old=JSON.parse(JSON.stringify(saved))
  old.scenario.policy.tax.progressiveWageBracketIndexation='averageWage'
  old.scenario.policy.personalAccounts.coveredEarningsCapIndexation='averageWage'
  const revised=parseConfiguration(JSON.stringify(old))
  expect(revised.migratedToCpi).toBe(true)
  expect(revised.scenario.policy).toEqual(p)
  expect(parseConfiguration(JSON.stringify(saved)).migratedToCpi).toBeUndefined()
  expect(annualCoveredEarningsCap(2070,a,revised.scenario.policy.personalAccounts)/(1+a.inflation)**44).toBeCloseTo(80000,7)
  // No dependence on the real wage trajectory for the CPI-indexed cap.
  expect(annualCoveredEarningsCap(2070,{...a,realWageGrowthDeviation:.02},s)).toBeCloseTo(annualCoveredEarningsCap(2070,a,s),8)
  old.scenario.policy.tax.progressiveWageBracketIndexation='unknown'
  expect(()=>parseConfiguration(JSON.stringify(old))).toThrow('wage bracket index is not recognized')
 })
 it('individual tax varies with earnings split; credits remain at tax-unit level',()=>{
  const one=calculateReformWageTax(150000,'married',t,150000)
  const two=calculateReformWageTax(150000,'married',t,75000)
  expect(one).toBeCloseTo(80000*.2305+35000*.3055+35000*.425,8)
  expect(two).toBeCloseTo(150000*.2305,8)
  expect(one).toBeGreaterThan(two)
  const pooled={...t,wageTaxFilingBasis:'joint' as const}
  expect(calculateReformWageTax(150000,'married',pooled,150000)).toBeCloseTo(two,8)
 })
 it('matches the separate national static screen and preserves the annual cap wedge',()=>{
  expect(calculateMacro(t).netRevenue).toBeCloseTo(6642.989,1)
  expect(requiredPrivateDeposit(100000,2026,a,s)).toBe(6000)
  const wedge=(w:number)=>calculateReformWageTax(w,'single',t)+requiredPrivateDeposit(w,2026,a,s)
  expect(wedge(80000)-wedge(79999)).toBeCloseTo(wedge(80001)-wedge(80000),8)
  expect(indexedTaxSettings(t,1.6).progressiveWageBrackets![0]!.upperPerAdult).toBeCloseTo(80000/1.6,8)
  expect(annualCoveredEarningsCap(2050,a,s)).toBeCloseTo(80000*(1+a.inflation)**24,6)
 })
 it('honors end-of-year funding room; no match, no historical assets, no contribution after claim',()=>{
  const out=cappedAccountSchedule(2005,65,a,s,()=>1e6)
  const target=fullFundingLiability(2005,65,a)*s.lifetimeFundingTargetMultiple!
  expect(out.deposits[0]!.year).toBe(2026)
  expect(out.deposits.at(-1)!.year).toBe(2069)
  expect(out.deposits.some(d=>d.privateDeposit===0)).toBe(true)
  for(const d of out.deposits){
    expect(d.privateDeposit).toBeLessThanOrEqual(annualCoveredEarningsCap(d.year,a,s)*s.requiredContributionRate+1e-8)
    expect(d.match).toBe(0)
    if(d.privateDeposit>0)expect(d.balance).toBeLessThanOrEqual(target/((1+a.inflation)*(1+s.lifetimeFundingTargetRealDiscountRate!))**(2070-d.year-1)+1e-6)
  }
  const open=cappedAccountSchedule(2005,65,a,{...s,lifetimeFundingTargetMultiple:null},()=>1e6)
  expect(open.balanceAtClaim).toBeGreaterThan(out.balanceAtClaim)
  // Fully funded workers keep excess; no clawbacks or invented pre-2026 assets.
  expect(cappedAccountSchedule(1960,65,a,s,()=>1e6).balanceAtClaim).toBe(0)
 })
 it('uses realistic working-career variance and the minimum vesting gate',()=>{
  const w=careerWeights(a.averageWorkingYears)
  expect(w.reduce((x,y)=>x+y,0)).toBeCloseTo(1,9)
  expect(w.reduce((sum,v,i)=>sum+v*careerPaths[i]!.years,0)).toBeCloseTo(33.6,8)
  expect(workCreditFraction(9,a)).toBe(0)
  expect(workCreditFraction(10,a)).toBeCloseTo(10/35)
  expect(workCreditFraction(35,a)).toBe(1)
  expect(cohortWorkCreditFraction(a,65)).toBeLessThan(33.6/35)
 })
 it('capped national trajectories reconcile and a lower return increases residual top-ups',()=>{
  const rows=projectAccountReform(a,s,'scheduled',t)
  const downside=projectAccountReform(a,{...s,expectedRealReturn:.03},'scheduled',t)
  expect(rows.length).toBe(70)
  expect(rows[0]!.privateBenefitOffsetBillions).toBeCloseTo(0,7)
  expect(rows[0]!.privateContributionBillions).toBeGreaterThan(0)
  for(const r of rows){
    expect(r.federalTopupsBillions+r.privateBenefitOffsetBillions).toBeCloseTo(r.scheduledBenefitsBillions,6)
    expect(r.governmentMatchingBillions).toBe(0)
    expect(r.noTopupShare).toBeGreaterThanOrEqual(0)
    expect(r.noTopupShare).toBeLessThanOrEqual(1)
  }
  expect(downside.at(-1)!.federalTopupsBillions).toBeGreaterThan(rows.at(-1)!.federalTopupsBillions)
  console.log('2095 topped up',rows.at(-1)!.federalTopupsBillions/(1+a.inflation)**69,'real B; no top-up',rows.at(-1)!.noTopupShare,'3% return',downside.at(-1)!.federalTopupsBillions/(1+a.inflation)**69,downside.at(-1)!.noTopupShare)
 },120000)
})
