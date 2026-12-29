import { useState } from 'react'
import type { HealthPolicySettings } from './tax/model/health'
import { illustrativeNationalSpending2026, type UniversalHealthYear } from './model/universalHealth'
import { serviceBasedMedicaidShares } from './model/budget'

function Numeric({ label, value, onChange, min = 0, max, step = 1, suffix }: {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
}) {
  const [draft, setDraft] = useState('')
  const [focused, setFocused] = useState(false)
  const commit = () => {
    const number = Number(draft)
    if (draft.trim() && Number.isFinite(number) && number >= min &&
      (max === undefined || number <= max)) onChange(number)
    setFocused(false)
  }
  return <label className="game-field">
    <span>{label}</span>
    <span className="game-number">
      <input type="number" aria-label={label} min={min} max={max} step={step}
        value={focused ? draft : value}
        onFocus={() => { setDraft(String(value)); setFocused(true) }}
        onChange={e => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      {suffix && <small>{suffix}</small>}
    </span>
  </label>
}

const billions = (value: number) => '$' + Math.round(value).toLocaleString() + 'B'
const dollars = (value: number) => '$' + Math.round(value).toLocaleString()

export default function UniversalHealthPanel({settings, onChange, opening, retainedMedicaid, increment}: {
  settings: HealthPolicySettings
  onChange: (patch: Partial<HealthPolicySettings>) => void
  opening: UniversalHealthYear | null
  retainedMedicaid: number
  increment: number
}) {
  const claimsBased = settings.universalPriceCalibration === 'claims2026'
  const serviceBased = settings.universalMedicaidOffset === 'serviceBased'
  const retention = serviceBasedMedicaidShares(settings)
  const national = opening && illustrativeNationalSpending2026(opening, settings)
  return <>
    <p>Risk-adjusted, standardized private health plans for all ages. Premium support
      replaces federal Medicare, CHIP and Marketplace coverage outlays. Select how much
      federal Medicaid spending the new coverage displaces.</p>
    <label className="game-field"><span>Federal Medicaid spending offset</span>
      <select value={settings.universalMedicaidOffset} onChange={e => onChange({
        universalMedicaidOffset: e.target.value as HealthPolicySettings['universalMedicaidOffset'],
      })}>
        <option value="serviceBased">Retain LTSS and wraparound by service (recommended)</option>
        <option value="acuteOnly">Historical disability-group and LTSS estimate</option>
        <option value="full">Replace all federal Medicaid spending</option>
      </select>
    </label>
    <label className="game-field"><span>Opening premium calibration</span>
      <select value={settings.universalPriceCalibration} onChange={e => {
        const legacy = e.target.value === 'legacy'
        onChange({universalPriceCalibration: e.target.value as HealthPolicySettings['universalPriceCalibration'],
          universalSecondLowestBidFactor: legacy ? 0.96 : 1})
      }}>
        <option value="claims2026">2026 all-payer medical claims (recommended)</option>
        <option value="acaMedicare2026">2026 ACA and gross Medicare prices (historical)</option>
        <option value="legacy">Legacy HIPM and net Medicare prices</option>
      </select>
    </label>
    <label className="game-field"><span>Premium-support benchmark</span>
      <select value={settings.universalBenchmark} onChange={e => onChange({
        universalBenchmark: e.target.value as HealthPolicySettings['universalBenchmark'],
      })}>
        <option value="secondLowest">Second-lowest qualifying bid</option>
        <option value="average">Average qualifying bid</option>
      </select>
    </label>
    <Numeric label="Monthly member contribution · each resident, including children"
      value={settings.universalMemberPremiumMonthly2026} min={0} max={3000} step={0.1} suffix="$"
      onChange={universalMemberPremiumMonthly2026 => onChange({universalMemberPremiumMonthly2026})} />
    <p>Plan costs for both age groups grow using one real cost-per-enrollee rule after 2026.
      The number and age distribution of enrolled residents are projected separately.
      Member contributions can grow at a different rate, changing the federal share.</p>
    <details className="game-more"><summary>Coverage, cost and competitive-bid assumptions</summary>
      <Numeric label="Standardized benefit actuarial value" value={settings.universalTargetActuarialValue*100}
        min={70} max={100} step={1} suffix="%"
        onChange={n => onChange({universalTargetActuarialValue:n/100})}/>
      {claimsBased && <>
        <Numeric label="Nonclaims share of premiums (admin, margins, etc.)" value={settings.universalNonclaimsShare*100}
          min={0} max={30} suffix="%" onChange={n=>onChange({universalNonclaimsShare:n/100})}/>
        <Numeric label="Additional under-65 utilization" value={settings.universalUnder65UtilizationIncrease*100}
          min={0} max={50} suffix="%" onChange={n=>onChange({universalUnder65UtilizationIncrease:n/100})}/>
        <Numeric label="Additional 65+ utilization" value={settings.universalSeniorUtilizationIncrease*100}
          min={0} max={50} suffix="%" onChange={n=>onChange({universalSeniorUtilizationIncrease:n/100})}/>
        <Numeric label="Provider price change vs current all-payer mix" value={settings.universalProviderPriceChange*100}
          min={-25} max={50} suffix="%" onChange={n=>onChange({universalProviderPriceChange:n/100})}/>
        <Numeric label="Claims paid by continuing parallel programs (e.g. VA, DoD)" value={settings.universalParallelPayerShare*100}
          min={0} max={20} suffix="%" onChange={n=>onChange({universalParallelPayerShare:n/100})}/>
      </>}
      {serviceBased && <>
        <Numeric label="LTSS share of all-payer Medicaid benefits" value={settings.universalMedicaidLtssShare*100}
          min={0} max={60} suffix="%" onChange={n=>onChange({universalMedicaidLtssShare:n/100})}/>
        <Numeric label="Additional noncore benefits and administration (% federal Medicaid)" value={settings.universalMedicaidOtherReserveShare*100}
          min={0} max={20} suffix="%" onChange={n=>onChange({universalMedicaidOtherReserveShare:n/100})}/>
      </>}
      <Numeric label="Bid price multiplier vs projected source costs" value={settings.universalBidMultiplier*100}
        min={50} max={200} suffix="%" onChange={n => onChange({universalBidMultiplier:n/100})}/>
      <Numeric label="Second-lowest bid / average bid" value={settings.universalSecondLowestBidFactor*100}
        min={50} max={100} suffix="%" onChange={n => onChange({universalSecondLowestBidFactor:n/100})}/>
      {settings.universalPriceCalibration === 'legacy' && <Numeric label="HIPM 2024-to-2025 premium scaling" value={settings.benchmarkPremiumScale*100}
        min={0} max={300} suffix="%" onChange={n => onChange({benchmarkPremiumScale:n/100})}/>}
      <label className="game-field"><span>All-age cost-growth scenario</span>
        <select value={[.01,.018,.025,.03].includes(settings.universalBidRealGrowth)
          ? String(settings.universalBidRealGrowth) : 'custom'}
          onChange={e => {if (e.target.value !== 'custom')
            onChange({universalBidRealGrowth:Number(e.target.value)})}}>
          <option value="0.01">Cost containment · 1.0% real</option>
          <option value="0.018">Central · 1.8% real</option>
          <option value="0.025">High growth · 2.5% real</option>
          <option value="0.03">Adverse growth · 3.0% real</option>
          <option value="custom" disabled>Custom rate below</option>
        </select>
      </label>
      <Numeric label="Universal plan annual real cost growth · all ages, per enrollee"
        value={Math.round(settings.universalBidRealGrowth*1000)/10}
        min={-3} max={10} step={0.1} suffix="%"
        onChange={n => onChange({universalBidRealGrowth:n/100})}/>
      <Numeric label="Member contribution annual real growth · beyond CPI"
        value={Math.round(settings.universalMemberPremiumRealGrowth*1000)/10}
        min={-3} max={10} step={0.1} suffix="%"
        onChange={n => onChange({universalMemberPremiumRealGrowth:n/100})}/>
      <Numeric label="Additional rural access support · 2026" value={settings.universalRuralSupportBillions2026}
        min={0} max={500} step={5} suffix="$B"
        onChange={universalRuralSupportBillions2026 => onChange({universalRuralSupportBillions2026})}/>
    </details>
    <details className="game-more"><summary>Employer coverage compensation transition</summary>
      <Numeric label="Employer health contribution converted to wages" value={settings.employerHealthPassThroughRate*100}
        min={0} max={100} suffix="%" onChange={n => onChange({employerHealthPassThroughRate:n/100})}/>
      <Numeric label="Employer FICA converted to wages" value={settings.employerFicaPassThroughRate*100}
        min={0} max={100} suffix="%" onChange={n => onChange({employerFicaPassThroughRate:n/100})}/>
      <Numeric label="Existing employee premium pretax fraction" value={settings.employeePremiumPreTaxShare*100}
        min={0} max={100} suffix="%" onChange={n => onChange({employeePremiumPreTaxShare:n/100})}/>
      <label className="game-field"><span>Employer pool distribution</span>
        <select value={settings.redistributionRule} onChange={e=>onChange({
          redistributionRule:e.target.value as HealthPolicySettings['redistributionRule'],
        })}>
          <option value="nationalEqual">National equal</option>
          <option value="employerCellEqual">Employer cell equal</option>
          <option value="ownContribution">Own employer contribution</option>
        </select>
      </label>
      <label className="game-field"><span>Health wage recipient</span>
        <select value={settings.recipientScope} onChange={e=>onChange({
          recipientScope:e.target.value as HealthPolicySettings['recipientScope'],
        })}>
          <option value="policyholders">ESI policyholders</option>
          <option value="coveredWorkers">Covered workers</option>
        </select>
      </label>
    </details>
    {opening && <dl className="game-ledger">
      <div><dt>All-age insured population</dt><dd>{opening.populationMillions.toFixed(1)}M</dd></div>
      {!claimsBased && <div><dt>Existing HIPM 2024 Silver annual premium · nonelderly</dt>
        <dd>{dollars(opening.sourceSilverAnnualPerPerson2024)}</dd></div>}
      <div><dt>Derived under-65 gross bid / resident / year</dt>
        <dd>{dollars(opening.nonelderlyGrossAnnualPerPerson)}</dd></div>
      <div><dt>Derived 65+ gross bid / resident / year</dt>
        <dd>{dollars(opening.seniorGrossAnnualPerPerson)}</dd></div>
      <div><dt>Average gross all-age bid / month</dt><dd>{dollars(opening.averageBidMonthly)}</dd></div>
      <div><dt>Selected gross benchmark / month</dt><dd>{dollars(opening.benchmarkMonthly)}</dd></div>
      {opening.estimatedAllowedClaimsBillions !== null && <>
        <div><dt>Allowed medical claims (including patient cost sharing)</dt><dd>{billions(opening.estimatedAllowedClaimsBillions)}</dd></div>
        <div><dt>Plan-paid claims</dt><dd>{billions(opening.estimatedPlanPaidClaimsBillions!)}</dd></div>
        <div><dt>Nonclaims premium costs</dt><dd>{billions(opening.estimatedNonclaimsBillions!)}</dd></div>
        <div><dt>Patient cost sharing</dt><dd>{billions(opening.estimatedOutOfPocketBillions)}</dd></div>
      </>}
      <div><dt>Gross plan benchmark premiums</dt><dd>{billions(opening.grossBenchmarkBillions)}</dd></div>
      <div><dt>Resident contributions paid to plans</dt><dd>−{billions(opening.memberContributionsBillions)}</dd></div>
      <div><dt>Federal premium grants plus rural support</dt><dd>{billions(opening.federalOutlayBillions)}</dd></div>
      <div><dt>Federal Medicaid spending retained</dt><dd>{billions(retainedMedicaid)}</dd></div>
      {serviceBased && <>
        <div><dt>↳ LTSS</dt><dd>{billions(retainedMedicaid*retention.ltss/retention.total)}</dd></div>
        <div><dt>↳ Premium and cost-sharing aid reserve</dt><dd>{billions(retainedMedicaid*retention.premiumAid/retention.total)}</dd></div>
        <div><dt>↳ Other noncore benefits and administration</dt><dd>{billions(retainedMedicaid*retention.otherReserve/retention.total)}</dd></div>
      </>}
      <div className="game-total"><dt>Additional federal healthcare spending net of replaced programs</dt>
        <dd>{billions(increment)}</dd></div>
    </dl>}
    {national && <p><strong>Illustrative national health spending: {billions(national.lowBillions)}–{billions(national.highBillions)}</strong> before any incremental rural services. Assumes 80–100% of existing insurer/government overhead is displaced and other care is unchanged. Not a federal funding requirement or a scored NHE projection.</p>}
    <small>{claimsBased
      ? 'The benchmark uses CMS projected 2026 personal health care spending allocated with 2020 age/service profiles. Core medical services include hospital, physician, other professionals, drugs, equipment and estimated medical portions of nursing, home health and other care. Routine dental, custodial LTSS and OTC goods are excluded. Medical utilization, prices, parallel-payer carveout and administration are explicit assumptions; no competitive savings are assumed at multipliers of 100%. These are estimates, not observed universal-plan bids.'
      : 'Historical prices use privately insured HIPM Silver and Medicare spending as proxies for a universal risk pool; they are preserved for comparisons with old scenarios.'}
      {' '}{serviceBased
      ? 'Medicaid retains service-based institutional/community LTSS including managed care, an aid reserve for new premiums/cost sharing, and an adjustable other-benefit reserve. Acute care is not retained solely because a member has a disability.'
      : settings.universalMedicaidOffset === 'acuteOnly'
      ? 'Historical Medicaid retention includes all disability-based spending; it may overlap acute care.'
      : 'Full replacement removes the wraparound without adding LTSS to the benchmark; this is not equivalent to preserving existing LTSS benefits.'}
      {' '}State savings remain outside the federal ledger. Both age groups use the selected common real cost growth.</small>
  </>
}
