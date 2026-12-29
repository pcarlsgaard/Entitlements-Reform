import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
const server=await createServer({ server:{middlewareMode:true},appType:'custom'})
try {
  const { parseConfiguration }=await server.ssrLoadModule('/src/model/savedConfigurations.ts')
  const { scoreCombined }=await server.ssrLoadModule('/src/model/combined.ts')
  const { universalHealthForYear, illustrativeNationalSpending2026 }=await server.ssrLoadModule('/src/model/universalHealth.ts')
  const { retainedMedicaidBillions, serviceBasedMedicaidShares }=await server.ssrLoadModule('/src/model/budget.ts')
  const { claimsAnchor2026 }=await server.ssrLoadModule('/src/data/universalClaims2026.ts')
  if (!process.argv[2]) throw new Error('Usage: node scripts/audit-ma-claims.mjs path/to/universal-reform-config.json')
  const input=parseConfiguration(readFileSync(process.argv[2],'utf8')).scenario.policy
  if (input.health.pathway !== 'advantageForAll' || !input.taxEnabled) throw new Error('Select an active Advantage for All scenario.')
  const original={...input,health:{...input.health,universalPriceCalibration:'acaMedicare2026',universalMedicaidOffset:'acuteOnly'}}
  const revised={...original.health, universalPriceCalibration:'claims2026', universalMedicaidOffset:'serviceBased'}
  const fullOld=scoreCombined(original)
  const fullNew=scoreCombined({...original,health:revised})
  const gdp=original.assumptions.startingNominalGDPBillions
  const b=fullOld.baseline.years[0]
  const baseline=b.legacySeniorMedicare+b.premiumSupportPaygo+b.under65Medicare+b.medicaidChipMarketplace
  const netBroadBaseShare=fullOld.tax.taxableBase/fullOld.tax.gdp
  const originalFederal=fullOld.universal2026.federalOutlayBillions+fullOld.combined.years[0].medicaidChipMarketplace
  const run=health=>{
    const y=universalHealthForYear(2026,original.assumptions,health)
    const retained=retainedMedicaidBillions(2026,original.assumptions,health)
    const federal=y.federalOutlayBillions+retained
    return {...y,nationalSpending:illustrativeNationalSpending2026(y,health),retained,federal,federalGDP:federal/gdp,increment:federal-baseline,
      incrementalFlatRate: (federal-originalFederal)/(gdp*netBroadBaseShare)}
  }
  const scenarios={original:run(original.health),revised:run(revised),
    noCarveout:run({...revised,universalParallelPayerShare:0}),
    high:run({...revised,universalParallelPayerShare:0,universalNonclaimsShare:.15,universalUnder65UtilizationIncrease:.15,universalSeniorUtilizationIncrease:.05,universalProviderPriceChange:.05,universalMedicaidLtssShare:.35}),
    low:run({...revised,universalNonclaimsShare:.10,universalUnder65UtilizationIncrease:.05,universalSeniorUtilizationIncrease:0,universalMedicaidLtssShare:.25}),
    noPremium:run({...revised,universalMemberPremiumMonthly2026:0}),
    noPremiumNoCostShare:run({...revised,universalMemberPremiumMonthly2026:0,universalTargetActuarialValue:1}),
    noPremiumHighUtilization:run({...revised,universalMemberPremiumMonthly2026:0,universalTargetActuarialValue:1,universalUnder65UtilizationIncrease:.15,universalSeniorUtilizationIncrease:.06}),
  }
  const rows=[0,9,20,30,69].map(i=>{const a=fullOld.combined.years[i],b=fullNew.combined.years[i];return {year:a.year,oldHealth:(a.universalHealthPremiumSupport+a.medicaidChipMarketplace)/a.nominalGDP,newHealth:(b.universalHealthPremiumSupport+b.medicaidChipMarketplace)/b.nominalGDP,oldDebt:a.endingDebtGDP,newDebt:b.endingDebtGDP}})
  const horizon=original.assumptions.policyHorizonYears
  const discount=(1+original.assumptions.actuarialDiscountRate)*(1+original.assumptions.inflation)
  let pvDelta=0,pvBase=0
  for(let i=0;i<horizon;i++) {
    const a=fullOld.combined.years[i], b=fullNew.combined.years[i]
    pvDelta+=(b.universalHealthPremiumSupport+b.medicaidChipMarketplace-a.universalHealthPremiumSupport-a.medicaidChipMarketplace)/discount**i
    pvBase+=a.nominalGDP*netBroadBaseShare/discount**i
  }
  console.log(JSON.stringify({gdp,baseline,netBroadBaseShare,claimsAnchor2026,retainedShares:serviceBasedMedicaidShares(revised),scenarios,rows,pvIncrementalRate:pvDelta/pvBase},null,2))
} finally {await server.close()}
