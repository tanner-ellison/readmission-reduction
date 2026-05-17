# Methodology: Translating Readmission Reduction to ERR Improvement

## Background: How the HRRP ERR Is Calculated

Under 42 CFR §§ 412.152 and 412.154, CMS calculates a hospital's **Excess Readmission
Ratio (ERR)** for each condition as:

```
ERR = Predicted Readmission Rate / Expected Readmission Rate
```

- **Predicted rate** — risk-adjusted estimate of what THIS hospital would achieve given
  its patient mix and historical performance, calculated using a hierarchical logistic
  regression model over a 3-year performance period.
- **Expected rate** — what an average hospital would achieve given the same patient case
  mix (based on patient comorbidities, demographics, and principal diagnosis).

A hospital with ERR > 1.0 is readmitting more than expected and faces a penalty.
A hospital with ERR ≤ 1.0 is performing at or below expectation.

---

## Pathway 1: CDI / QDI → ERR Improvement (Denominator Effect)

Clinical Documentation Improvement programs do **not** directly reduce readmissions.
Instead, they improve the **denominator** of the ERR formula:

1. Better ICD-10-CM code capture documents more comorbidities on each claim.
2. CMS risk-adjustment models (e.g., Yale/HHS hierarchical models) assign higher
   expected readmission probability to patients with more documented comorbid conditions.
3. As a result, the **Expected Readmission Rate** increases for the same patient population.
4. With the predicted rate unchanged (actual readmissions unchanged), **ERR decreases**.

### Conversion Factor for CDI

Since CDI improves only the denominator, the ERR change depends on how sensitive the
risk model is to comorbidity capture for each condition.

CMS uses condition-specific comorbidity category weights. For the pneumonia measure,
ACDIS documented that 36 comorbid categories affect risk adjustment, and a subset
of those drives 90% of the adjustment impact. HF has the broadest comorbidity
capture sensitivity (chronic kidney disease, anemia, COPD, diabetes, etc. all carry
significant coefficient weights in the HF model).

**Conservative estimate approach used in this app:**

| Condition | Risk model comorbidity sensitivity | CDI default |
|-----------|-----------------------------------|-------------|
| HF   | Very high (10+ major categories)  | 5.0% |
| COPD | High (respiratory + cardiac)      | 4.0% |
| PN   | High (36 documented categories)   | 3.5% |
| AMI  | Moderate                          | 3.5% |
| CABG | Moderate (surgical, narrower)     | 3.0% |
| TKA  | Low (orthopedic, minimal comorbidity model sensitivity) | 2.5% |

These represent achievable ERR improvement under a well-implemented CDI program
targeting HRRP-relevant comorbidities for that condition. They do not represent
the maximum documented in any single study.

### CDI Direct Evidence Limitations

No published RCTs exist specifically measuring CDI's effect on HRRP ERR. The evidence
comes from:
- ACDIS professional practice surveys and case analyses
- CMS measure specification documentation on comorbidity weights
- Industry analyses (UASI, Chartis, HCMA) on risk-adjustment optimization
- Theoretical framework from CMS's published Yale/HHS model specifications

---

## Pathway 2: Post-Discharge Care Transitions → ERR Improvement (Numerator Effect)

Post-discharge interventions (care transitions, disease management, follow-up programs)
reduce **actual readmissions**, which reduces the **predicted rate** over the 3-year
performance period:

1. Fewer actual readmissions within 30 days.
2. The hierarchical model's predicted rate for the hospital decreases in subsequent years.
3. With expected rate unchanged (risk adjustment is still based on comorbidities),
   **ERR decreases**.

### Conversion Factor for Post-Discharge

The key translation challenge: published studies report **absolute or relative readmission
rate reductions** for specific populations, not ERR changes. The ERR change is
approximately proportional to the readmission rate change, but two factors attenuate
the translation:

**Factor 1 — Regression to the mean.** Hospitals with high ERRs tend to be starting
from a poor baseline, and some improvement is expected naturally. The net program
effect is smaller than the observed reduction in high-penalty hospitals.

**Factor 2 — Risk adjustment overlap.** If the intervention particularly helps
high-risk patients, the risk model may partially capture this as a change in
expected rate, further muting the ERR improvement.

**Conservative translation factor used:** 0.55–0.75 × published readmission reduction.

For example, the Coleman CTI RCT reported a 30% readmission reduction. Applying a 0.65
translation factor yields ~19.5% ERR improvement — but this is for a mixed population.
For HRRP-specific populations with stricter inclusion criteria, the estimates are
further moderated to 4.5–9.0%.

### Rationale for Condition-Specific Variation

| Condition | Translation factor | Rationale |
|-----------|--------------------|-----------|
| HF   | High (~0.70) | Strongest RCT evidence; most programs designed specifically for HF |
| COPD | Moderate-High (~0.65) | Good RCT evidence (care pathway trials); some heterogeneity |
| AMI  | Moderate (~0.60) | Cardiac rehab evidence robust but population is lower baseline ERR |
| PN   | Moderate (~0.55) | Mixed evidence; pneumonia readmissions are heterogeneous |
| CABG | Moderate (~0.55) | Smaller literature base; expedited discharge data most relevant |
| TKA  | Moderate (~0.55) | Lowest baseline readmission rate; least room for improvement |

---

## Uncertainty and Sensitivity

The default estimates should be treated as **central-case estimates with ±40–60%
uncertainty**. A hospital that:

- Has a very high baseline ERR may see larger absolute improvement
- Has a small, well-managed patient population may see smaller improvement
- Implements a high-fidelity program (Coleman model with certified coaches) may
  achieve the upper bound of the literature ranges
- Implements a low-intensity program may achieve less than the default

All inputs are editable in the app. The optimizer finds the maximum-ROI combination
given whatever values the user sets.

---

## References Supporting This Methodology

See [references.json](references.json) for full citations.

Key methodological references:
- CMS HRRP measure specifications (Yale/HHS hierarchical logistic regression model)
- ACDIS Position Paper: "Risk-based CDI: A holistic approach to record review" (2022)
- Phillips et al. (2025) systematic review, *J Hosp Med* — interventions to reduce
  pneumonia readmissions
- Hernandez et al. (2010) JAMA — heart failure readmission and post-discharge programs
- CDC meta-analysis (2024) — outpatient follow-up visits and 30-day readmissions
