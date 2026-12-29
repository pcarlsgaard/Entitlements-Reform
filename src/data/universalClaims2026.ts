// National all-payer personal health care spending, not gross insurance premiums.
// CMS OACT June 2026, Exhibit 5 (2026 projected, billions); CMS age/sex
// tables 2020 via CHCF National Health Spending Almanac 2026, pp. 41, 51, 53–54.
// Keep these empirical inputs separate from the assumed benefit scope.
import ssa from './ssaProjections.json'

const ageGroups = [[0, 19], [19, 45], [45, 65], [65, 85], [85, 101]] as const
const projectedPopulation = ageGroups.map(([start, end]) =>
  ssa.population[0]!.slice(start, end).reduce((sum, n) => sum + n, 0) / 1e6)
// Reconstruct 2020 populations (millions) from published PHC totals / per-capita.
const population2020 = [324.2, 760, 1039.8, 1003.5, 239.4]
  .map((billions, i) => billions * 1000 / [4217, 6669, 12577, 20503, 35995][i]!)

const perCapita = (amountsMillions: readonly number[]) =>
  amountsMillions.map((amount, i) => amount / population2020[i]!)

interface ClaimService {
  name: string
  totalBillions2026: number
  // Covered portion of service category before actuarial value is applied.
  scope: number
  ageProfile: readonly number[]
}
export const projectedPHCBillions2026 = 5152.2
export const projectedNHEBillions2026 = 6017.4
// All-payer nonmedical insurance expenses and government administration, Exhibit 5.
export const projectedInsuranceAndGovernmentAdminBillions2026 = 376.9 + 72.9

export const claimServices2026: readonly ClaimService[] = [
  { name: 'Hospital', totalBillions2026: 1870.5, scope: 1, ageProfile: [1535,2649,5138,7317,9774] },
  { name: 'Physician and clinical', totalBillions2026: 1244.5, scope: 1, ageProfile: [1188,1838,3001,4769,5421] },
  { name: 'Other professional', totalBillions2026: 199.6, scope: 1, ageProfile: [177,252,423,714,827] },
  { name: 'Retail prescriptions', totalBillions2026: 561.5, scope: 1, ageProfile: [255,622,1663,2201,2238] },
  { name: 'Durable equipment', totalBillions2026: 96.8, scope: 1, ageProfile: [64,104,188,377,665] },
  // Medicare-paid nursing facilities serve as the post-acute/SNF proxy.
  // The 2024 national payer share determines scope, and the Medicare-specific
  // 2020 age mix allocates that slice (not the predominantly older LTSS mix).
  { name: 'Post-acute skilled nursing proxy', totalBillions2026: 247.5,
    scope: 47.3 / 219.9, ageProfile: perCapita([0,418,4298,23937,11180]) },
  // Medicare + private-insurance paid home health approximates medically
  // oriented home care; Medicaid home care stays primarily in LTSS wraparound.
  { name: 'Medical home health proxy', totalBillions2026: 201.7,
    scope: (55.7 + 37.3) / 169.4,
    ageProfile: perCapita([1838,3593,9640,29647,14618]) },
  // Mixed residential/personal/other care: include only the 2020 Medicare
  // and PHI payer share as a proxy for medically oriented care. Exclude
  // routine dental and OTC/nondurable goods from the core benchmark.
  { name: 'Other medical services proxy', totalBillions2026: 374.8,
    scope: (4.430 + 13.552) / [344,649,794,744,1237].reduce((sum, p, i) => sum + p * population2020[i]! / 1000, 0),
    ageProfile: perCapita([1201,6139,5183,3999,1459]) },
]

export const claimsAnchor2026 = (() => {
  const rows = claimServices2026.map(service => {
    const weights = service.ageProfile.map((p, i) => p * projectedPopulation[i]!)
    const seniorShare = (weights[3]! + weights[4]!) / weights.reduce((a,b)=>a+b,0)
    const total = service.totalBillions2026 * service.scope
    return {name:service.name, nonelderlyBillions:total*(1-seniorShare), seniorBillions:total*seniorShare}
  })
  const under65 = rows.reduce((s,r)=>s+r.nonelderlyBillions,0)
  const senior = rows.reduce((s,r)=>s+r.seniorBillions,0)
  const under65Pop = projectedPopulation.slice(0,3).reduce((a,b)=>a+b,0)
  const seniorPop = projectedPopulation.slice(3).reduce((a,b)=>a+b,0)
  return { rows, under65, senior,
    under65PerPerson: under65 * 1000 / under65Pop,
    seniorPerPerson: senior * 1000 / seniorPop }
})()
