/** Synthetic careers, not linked worker data. The full generated histories
 * are sampled systematically within earnings-rank deciles and career lengths.
 * Award and accumulation use the same history. The mean career input reweights
 * entire paths rather than turning part-year workers into full-career workers. */
import data from '../data/syntheticRetirementCareers.json'
import type { ModelAssumptions } from './types'

export interface CareerPath { years:number; rank:number; cashWages:readonly number[] }
export const careerPaths:readonly CareerPath[]=data.distribution.map(row=>{
  const [years,rank,cashWages]=row as [number,number,number[]]
  return {years,rank,cashWages}
})
const cache=new Map<number,readonly number[]>()
export function careerWeights(meanYears:number):readonly number[]{
  const target=Math.max(Math.min(...careerPaths.map(c=>c.years)),Math.min(Math.max(...careerPaths.map(c=>c.years)),meanYears))
  const remembered=cache.get(target); if(remembered)return remembered
  function weights(k:number){
    const v=careerPaths.map(c=>Math.exp(k*(c.years-33.6)))
    const sum=v.reduce((a,b)=>a+b,0)
    return v.map(x=>x/sum)
  }
  let lo=-4,hi=4
  for(let i=0;i<55;i++){
    const mid=(lo+hi)/2,w=weights(mid)
    const m=w.reduce((sum,x,j)=>sum+x*careerPaths[j]!.years,0)
    if(m<target)lo=mid;else hi=mid
  }
  const w=weights((lo+hi)/2);cache.set(target,w);return w
}
export function careerCashWage2026(path:CareerPath,age:number):number{
  return path.cashWages[age-21]??0
}
/** These samples were constructed as qualifying years at the $7,560
 * threshold. Preserve that count at the anchor; other qualifying thresholds
 * change work credits. No fictitious earnings beyond the sampled ages. */
export function careerCredits(path:CareerPath,claimAge:number,a:ModelAssumptions):number{
  let credits=0
  for(let age=21;age<Math.min(65,claimAge);age++){
    const cash=careerCashWage2026(path,age)
    if(cash>0)credits+=Math.min(1,Math.max(cash,7560)/Math.max(1,a.qualifyingEarnings2026))
  }
  return credits
}
