import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
try {
  const {parseConfiguration} = await server.ssrLoadModule('/src/model/savedConfigurations.ts')
  const {scoreCombined} = await server.ssrLoadModule('/src/model/combined.ts')
  for (const file of ['aligned-80k-425.json','aligned-80k-425-claims.json','aligned-80k-425-cpi.json','aligned-80k-425-cpi-claims.json']) {
    const {scenario: {policy}} = parseConfiguration(readFileSync(new URL('../configurations/'+file, import.meta.url),'utf8'))
    for (const expectedRealReturn of [policy.personalAccounts.expectedRealReturn, .03]) {
      const p = {...policy,personalAccounts:{...policy.personalAccounts,expectedRealReturn}}
      const result = scoreCombined(p)
      const years = result.combined.years
      const last = years.at(-1)
      const peak = years.reduce((a,b)=>a.debtGDP>b.debtGDP?a:b)
      const acc = result.accountsByYear.get(last.year)
      console.log(JSON.stringify({file,expectedRealReturn,firstDebtGDP:years[0].debtGDP,peakDebtGDP:peak.debtGDP,peakYear:peak.year,lastYear:last.year,lastDebtGDP:last.debtGDP,noTopupShare:acc.noTopupShare,topups2026Billions:acc.federalTopupsBillions/(1+p.assumptions.inflation)**(last.year-p.assumptions.reformYear)}))
    }
  }
} finally { await server.close() }
