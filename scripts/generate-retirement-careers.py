"""Recreate the frozen December 2026 synthetic input (Python 3 + NumPy).
No real person-level data. Source quantiles and modeling assumptions are
documented in analysis/aligned-savings-method.md. The original stratified
sample indices are frozen to avoid changing published scores.
"""
import json
import numpy as np
from pathlib import Path

OUT=Path(__file__).parent
N=3200
AGES=np.arange(21,65)
T=len(AGES)
FPL=15960.
FULL_FRA=1.75*FPL
FULL_65=FULL_FRA*(1-24*(5/9)/100)
LIABILITY=443000.
ANNUITY=LIABILITY/FULL_65
AWI=73520.
FEE=.0025
TARGET_RETURN=.023
QUALIFY=7560.
RATES=np.arange(5,12.001,.25)/100
CAPS=[60000,80000,100000,120000]
MATCHES=[0,300,600]
BUFFERS=[1,1.1,1.2]
RETURNS=[.02,.03,.04]
DISCOUNTS=[.02,.023,.03,.04]

# SSA Actuarial Note 2026.3, Table 6, medium worker, divided by 1.223.
PROFILE=np.array([.226,.279,.357,.426,.480,.527,.571,.611,.647,.678,.706,.732,.754,.775,.793,.808,.822,.834,.845,.854,.863,.870,.876,.882,.887,.890,.893,.894,.894,.893,.892,.888,.883,.876,.867,.851,.832,.812,.788,.758,.717,.693,.669,.646])
# SSA Actuarial Note 2025.7 Table A, fraction below each career-average
# wage-indexed earnings threshold, expressed relative to national AWI.
# Endpoints at bottom and top are explicit interpolation assumptions.
EARN_P=np.array([0,.118,.244,.574,.819,1])
EARN_Q=np.array([.06,.25,.45,1,1.6,2.48])
CAREER_P=np.array([0,.05,.10,.25,.50,.75,.90,1])
CAREER_Q=np.array([10,17,22,28.6,36,40,43,44])

def ranks(x):
    p=np.empty(len(x)); p[np.argsort(x)]=(np.arange(len(x))+.5)/len(x)
    return p

def cohort(seed=20261228, growth=.01):
    rng=np.random.default_rng(seed)
    z=rng.normal(size=N)
    earn_rank=ranks(z)
    career_rank=ranks(.45*z+np.sqrt(1-.45**2)*rng.normal(size=N))
    years=np.rint(np.interp(career_rank,CAREER_P,CAREER_Q)).astype(int)
    work=np.zeros((N,T),bool)
    # Irregular careers, with prime-age preference; additional early/late
    # tendency on an individual level to vary timing at fixed length.
    timing=rng.normal(0,0.55,N)
    for i,n in enumerate(years):
        w=np.exp(-.0025*(AGES-43)**2+timing[i]*(AGES-43)/22)
        # Select exactly n active years.
        idx=rng.choice(T,n,replace=False,p=w/w.sum())
        work[i,idx]=True
    shocks=np.empty((N,T)); shocks[:,0]=rng.normal(0,.18,N)
    for t in range(1,T):
        shocks[:,t]=.55*shocks[:,t-1]+rng.normal(0,.15,N)
    raw=PROFILE[None,:]*np.exp(shocks)*work
    # AIME-equivalent career-average earnings use the 35 highest annual
    # wage-indexed values (zeros if <35); use empirical AIME distribution
    # to avoid double-counting short work histories when calibrating income.
    target=np.interp(earn_rank,EARN_P,EARN_Q)*AWI
    actual=np.sort(raw,axis=1)[:,-35:].sum(axis=1)/35
    indexed=raw*(target/actual)[:,None]
    # Define a qualifying year at the recovered $7,560 threshold. Because
    # AIME target is drawn separately, very low early earnings sometimes
    # fall below it. Treat active years as >= threshold only when actually so.
    wages=indexed*(1+growth)**np.arange(T)
    qualifying=(wages>=QUALIFY).sum(axis=1)
    # Recalibrate career count exactly, by using a positive earnings floor
    # for intended qualifying work years, then re-normalize non-floor years
    # to preserve the target AIME when possible. Low AIME observations for
    # which this cannot be satisfied are left at the feasible floor.
    floor=QUALIFY/(1+growth)**np.arange(T)
    for _ in range(5):
        indexed=np.where(work,np.maximum(indexed,floor[None,:]),0)
        a=np.sort(indexed,axis=1)[:,-35:].sum(axis=1)/35
        indexed=np.where(work,np.maximum(indexed*(target/np.maximum(a,1))[:,None],floor[None,:]),0)
    wages=np.where(work,np.maximum(indexed*(1+growth)**np.arange(T),QUALIFY),0)
    qualifying=(wages>=QUALIFY-1e-6).sum(axis=1)
    return wages,qualifying,earn_rank,career_rank


SAMPLE=[2355, 3074, 525, 2826, 2704, 2653, 704, 1710, 1625, 269, 2610, 2335, 1943, 331, 967, 1983, 1647, 1522, 3185, 2105, 896, 1926, 2753, 1642, 1661, 848, 1316, 205, 197, 1453, 2367, 2311, 2972, 1425, 538, 1355, 1576, 2522, 1479, 32, 154, 1830, 54, 578, 2654, 2979, 2910, 2699, 170, 760, 2663, 61, 333, 3003, 1177, 2180, 2040, 1020, 295, 2659, 902, 1929, 1133, 1673, 2589, 1587, 2385, 36, 563, 2083, 1878, 572, 2661, 992, 2940, 2798, 2193, 296, 1239, 125, 1254, 2750, 2059, 941, 1575, 579, 695, 1967, 533, 3149, 1600, 2506, 2616, 742, 969, 1192, 152, 3071, 1696, 1295, 515, 469, 1564, 2156, 2667, 2857, 324, 3026, 2472, 2864, 846, 187, 1832, 2437, 106, 2149, 2113, 1436, 2500, 2412, 2998, 2973, 2376, 2467, 532, 2587, 1318, 37, 1211, 1990, 377, 1462, 2559, 2542, 1171, 1506, 3119, 453, 771, 2401, 3002, 803, 711, 3178, 1016, 664, 418, 1191, 1795, 408, 1528, 1197, 1244, 2323, 3097, 1580, 2664, 492, 278, 782, 2823, 1676, 1336, 2452, 362, 737, 1731, 1511, 828, 1570, 407, 1819, 2075, 509, 198, 2656, 2150, 1806, 977, 2868, 1450, 1665, 726, 1517, 1269, 192, 1298, 1746, 2984, 2681, 283, 1241, 732, 2031, 487, 841, 2603, 2640, 2273, 2853, 1132, 2793, 1382, 971, 3095, 1143, 1887, 2997, 2137, 2732, 1510, 2313, 773, 354, 1584, 2348, 2608, 121, 2784, 1089, 1543, 447, 626, 2471, 1483, 624, 2305, 1908, 169, 2214, 2768, 2705, 2136, 2726, 90, 1637, 246, 1170, 1226, 2258, 1369, 2520, 988, 3020, 3140, 912, 1823, 251, 1030, 1252, 856, 2453, 544, 3151, 2576, 1149, 889, 3124, 582, 2492, 666, 776, 2251, 1093, 1306, 2025, 310, 2671, 88, 1790, 1047, 1071, 2561, 2128, 775, 542, 2461, 1798, 2505, 1263, 2651, 1455, 431, 3137, 1443, 1768, 1073, 110, 280, 682, 2567, 764, 496, 2349, 3143, 2649, 255, 1627, 927, 2089, 2370, 2338, 506, 3033, 2181, 3175, 719, 861, 1496, 1449, 432, 29, 2790, 2605, 176, 2024, 402, 2033, 1797, 1464]
if __name__ == '__main__':
    wages, years, rank, _ = cohort()
    distribution = []
    for i in SAMPLE:
        # Match the two-decimal original sensitivity CSV.
        cash = [round(float(f'{w:.2f}') / 1.01**t) for t, w in enumerate(wages[i])]
        distribution.append([int(years[i]), float(f'{rank[i]:.2f}'), cash])
    result = {
        'description': 'Stratified 320-path sample of December 2026 synthetic cohort, not individual SSA records. Age 21–64 cash wages in 2026 AWI units; original 1% real calendar growth removed. Zero means inactive. All paths intended to have at least ten qualifying years by age 65. Equal weights before mean-career recalibration.',
        'sampleSize': len(SAMPLE),
        'sourceMean': float(years.mean()),
        'sampleMean': sum(x[0] for x in distribution) / len(SAMPLE),
        'distribution': distribution,
    }
    target = OUT.parent / 'src/data/syntheticRetirementCareers.json'
    target.write_text(json.dumps(result, separators=(',', ':')) + '\n')
