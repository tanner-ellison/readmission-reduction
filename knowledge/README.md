# HRRP What-If Knowledge Base

This directory contains the evidence base for the ERR improvement estimates used in the
what-if scenario calculator. Each estimate represents an expected reduction in a hospital's
**Excess Readmission Ratio (ERR)** if the named intervention is implemented, based on
published peer-reviewed literature and industry program outcome data.

## Files

| File | Contents |
|------|----------|
| [methodology.md](methodology.md) | How published readmission reduction % translates to ERR improvement %; limitations; conversion assumptions |
| [cdi_literature.md](cdi_literature.md) | Evidence for CDI/QDI programs, per condition |
| [post_discharge_literature.md](post_discharge_literature.md) | Evidence for post-discharge care transition programs, per condition |
| [references.json](references.json) | Machine-readable bibliography (structured for ML/pipeline use) |

## Estimate Summary

### CDI / QDI — ERR improvement defaults

| Condition | Default % | Confidence | Primary basis |
|-----------|-----------|------------|---------------|
| AMI  | 3.5% | Moderate | ACDIS CDI quality framework; HRRP risk-adjustment mechanism |
| HF   | 5.0% | Moderate-High | High Charlson comorbidity capture sensitivity; ACDIS survey data |
| PN   | 3.5% | Moderate | ACDIS pneumonia CDI measure analysis; 36-category comorbidity model |
| COPD | 4.0% | Moderate | ICD-10-CM respiratory specificity studies; UASI risk-adjustment analysis |
| CABG | 3.0% | Low-Moderate | Surgical documentation standardization; limited direct RCT evidence |
| TKA  | 2.5% | Low | Lowest comorbidity complexity; AAOS documentation protocols |

### Post-Discharge Care Transitions — ERR improvement defaults

| Condition | Default % | Confidence | Primary basis |
|-----------|-----------|------------|---------------|
| AMI  | 6.5% | Moderate | AHA *Circulation* 2020 RCT (~31% relative readmission reduction) |
| HF   | 9.0% | High | Multiple RCTs, meta-analyses; disease management programs |
| PN   | 5.0% | Moderate | Coleman CTI RCT (30% readmission reduction at 30d); 2025 systematic review |
| COPD | 7.5% | Moderate | Care pathway cluster RCT (37% relative reduction); CHEST 2021 review |
| CABG | 5.0% | Moderate | Annals Thoracic Surgery discharge protocol RCT; expedited discharge data |
| TKA  | 4.5% | Low-Moderate | J Arthroplasty 2022; multidisciplinary pathway studies |

## Important Caveats

1. **ERR ≠ raw readmission rate.** All estimates are converted from readmission reduction
   studies using the methodology in [methodology.md](methodology.md). The conversion
   factor is condition-specific and introduces uncertainty.

2. **Population heterogeneity.** Intervention effectiveness varies widely by hospital size,
   baseline readmission rate, patient demographics, and program fidelity. Reported ranges
   in the literature are wide (e.g., 5–50% for care transitions programs).

3. **Defaults are conservative.** App defaults use the lower half of literature ranges to
   avoid over-promising ROI. Users should adjust upward if they have evidence of
   above-average program effectiveness at their institution.

4. **CDI literature is thin.** Direct RCT evidence for CDI → ERR improvement is sparse.
   The CDI estimates are based on the HRRP risk-adjustment mechanism and
   professional organization frameworks, not efficacy trials.

5. **Interaction effects.** Implementing both CDI and post-discharge interventions may
   yield less-than-additive ERR improvement in the high-penalty range (PAF near 0.97 cap).
   The optimizer accounts for this via full penalty recalculation.
