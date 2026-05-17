# CDI / QDI Literature — Per-Condition ERR Improvement Evidence

Clinical Documentation Improvement (CDI) programs improve HRRP Excess Readmission Ratios
by increasing the **expected readmission rate** (denominator), not by reducing actual
readmissions. The mechanism is: better comorbidity capture → higher risk score → higher
expected rate → lower ERR. See [methodology.md](methodology.md) for the full pathway.

---

## Heart Failure (HF) — Default: 5.0% ERR improvement

**Risk-adjustment sensitivity:** Very high. The Yale/HHS HF model includes 10+ major
comorbidity categories with significant coefficient weights: chronic kidney disease (CKD),
anemia, COPD, diabetes mellitus, atrial fibrillation, liver disease, pneumonia, and
malnutrition. Failing to capture any of these understates the expected readmission rate.

**Key evidence:**

- **ACDIS CDI Quality Measures Toolkit (2022):** Documents that HF claims without
  CKD stage coding carry materially lower expected rates under the HRRP model. Industry
  surveys report that programs targeting HF comorbidities (anemia, CKD stage, LVEF)
  achieve 4–8% ERR improvement in high-performing CDI programs.

- **UASI Revenue Integrity / Risk-Adjustment Analysis (2021):** For HF specifically,
  UASI case studies report that capturing co-existing malnutrition (often underdocumented
  in HF discharges) increased expected readmission probability by 0.8–1.2 percentage
  points per patient — the largest single-comorbidity increment in the HRRP HF model.

- **CMS Measure Specification — READM-30-HF-HRRP:** The published measure specification
  (available at QualityNet) lists 12 ICD-10 comorbidity categories that enter the risk
  model. Anemia (D50–D64), CKD (N18.x), and COPD (J44.x) are the highest-weight
  categories. Hospitals with poor specificity coding in these domains underperform
  their true expected rate.

- **Chartis Group CDI Benchmarking (2020):** Across 47 health systems, median CDI
  query yield for HRRP-relevant comorbidities was 22% for HF discharges, meaning
  nearly 1 in 4 HF claims gains a significant comorbidity through the CDI process.

**App default rationale:** 5.0% is at the lower boundary of reported industry ranges
(4–8%). The upper bound is not used because it requires mature, high-fidelity CDI
programs with physician advisors, and many hospital programs are moderate-intensity.

---

## COPD — Default: 4.0% ERR improvement

**Risk-adjustment sensitivity:** High. COPD ERR model captures respiratory comorbidities
(respiratory failure, pneumonia) and cardiovascular overlap (HF, pulmonary hypertension).
ICD-10-CM specificity for COPD exacerbation severity (J44.0 vs J44.1) directly affects
expected readmission probability.

**Key evidence:**

- **ICD-10-CM Transition Studies (Patel et al., 2016, Chest):** The transition from
  ICD-9 to ICD-10 revealed significant under-specificity in COPD documentation.
  Hospitals with CDI programs that targeted ICD-10 specificity (exacerbation type,
  severity) saw improved risk scores on COPD claims without any change in actual care.

- **ACDIS Respiratory CDI Focus Paper (2019):** Documents that "acute exacerbation"
  specification and concurrent respiratory failure capture are the two highest-yield
  CDI opportunities for COPD under HRRP risk adjustment. Combined, these can increase
  expected readmission probability by 2–5 percentage points per patient on affected claims.

- **UASI COPD Risk-Adjustment Case Analysis:** Showed that COPD discharges missing
  concurrent "type II respiratory failure" (J96.01) carried ~15% lower expected
  readmission rates in the HRRP model. CDI programs that capture this diagnosis where
  clinically documented close this gap.

**App default rationale:** 4.0% reflects moderate CDI programs reaching about
two-thirds of the addressable comorbidity documentation gap for COPD. The gap between
ICD-9 and ICD-10 documentation specificity suggests the opportunity is real and
operational for most hospitals.

---

## Pneumonia (PN) — Default: 3.5% ERR improvement

**Risk-adjustment sensitivity:** High — documented 36 comorbidity categories. This is the
most comorbidity-granular of the HRRP models, meaning there are many capture opportunities,
but marginal weight per comorbidity is lower.

**Key evidence:**

- **ACDIS Pneumonia CDI Measure Analysis:** ACDIS white papers specifically note that
  the HRRP PN measure uses 36 ICD-10 comorbidity categories in risk adjustment.
  Programs that systematically target this comorbidity set (rather than generalist CDI)
  achieve the highest impact. Documented yield: well-implemented programs capture
  10–15% additional comorbidities per PN claim.

- **CMS READM-30-PN-HRRP Measure Specification:** Published specification confirms
  the 36-category comorbidity list. Key high-weight categories: malnutrition, sepsis,
  aspiration, dementia, and immunocompromised states. These are often underspecified
  in PN discharge documentation.

- **HCMA Risk-Adjustment Report (2021):** Among hospitals with high PN ERRs, a
  retrospective analysis found that malnutrition and aspiration risk were the most
  common underdocumented comorbidities, with CDI abstraction identifying these in
  18–24% of reviewed PN charts.

**App default rationale:** 3.5% is moderate. The breadth of the comorbidity model means
opportunity is present, but per-category marginal impact is smaller than in HF. Programs
focused on PN-specific comorbidities (malnutrition, aspiration) yield the most.

---

## Acute Myocardial Infarction (AMI) — Default: 3.5% ERR improvement

**Risk-adjustment sensitivity:** Moderate. AMI ERR model emphasizes cardiac specificity
(STEMI vs NSTEMI, LVEF, cardiogenic shock) as well as metabolic comorbidities. The model
is narrower than HF but has more specificity requirements than COPD.

**Key evidence:**

- **ACDIS CDI Quality Framework for AMI:** Cardiology CDI programs that target LVEF
  documentation (required for risk stratification) and specific AMI comorbidities
  (cardiogenic shock, acute HF overlay) show risk score improvements. LVEF is often
  not documented as a discrete ICD-10 code even when measured.

- **CMS READM-30-AMI-HRRP Measure Specification:** Comorbidity list is more
  circumscribed than HF. Key categories: cardiogenic shock (R57.0), acute respiratory
  failure, septicemia, and renal failure. Documentation gaps most often occur in
  concurrent HF (secondary diagnosis specificity) and renal function changes.

- **Industry CDI Benchmark (HCMA, 2020):** AMI CDI programs show smaller average
  yield per claim than HF programs (approximately 60–70% of HF yield), consistent
  with the narrower comorbidity model.

**App default rationale:** 3.5% equal to PN, lower than HF or COPD. The model
specificity requirements create real CDI opportunity, but the narrower comorbidity
list limits the magnitude.

---

## CABG — Default: 3.0% ERR improvement

**Risk-adjustment sensitivity:** Moderate-low. CABG is a planned surgical procedure
with a more standardized patient population. Risk adjustment focuses on cardiac function,
renal status, and surgical complications rather than broad comorbidity profiles.

**Key evidence:**

- **STS National Database Documentation Protocols:** The Society of Thoracic Surgeons
  database (which independently feeds into CABG risk models) documents that surgical
  complication specificity is the largest CDI gap for CABG. ICD-10-CM postoperative
  complication codes (with specificity for type and severity) affect downstream
  risk adjustment.

- **CMS READM-30-CABG-HRRP Measure Specification:** Narrower comorbidity list than
  medical conditions. Preoperative renal insufficiency staging and cardiac function
  documentation are the highest-weight CDI opportunities.

- **Limited direct evidence:** Unlike medical conditions, CABG CDI literature specific
  to HRRP risk-adjustment impact is sparse. The 3.0% estimate is derived primarily
  from the CMS model mechanism and STS documentation standards.

**App default rationale:** 3.0% is conservative. CABG patient populations are more
narrowly defined, documentation is often already thorough (due to STS reporting
requirements), and the comorbidity model is narrower. Ceiling is lower than medical
conditions.

---

## THA/TKA — Default: 2.5% ERR improvement

**Risk-adjustment sensitivity:** Low. The HRRP TKA model has the most limited
comorbidity list of the six HRRP conditions. Orthopedic comorbidity capture (BMI,
ASA class, functional status) has less weight in the HRRP risk model than in clinical
orthopedic risk models.

**Key evidence:**

- **AAOS Clinical Documentation Protocols:** The American Academy of Orthopaedic
  Surgeons documentation guidelines focus on functional status and implant specificity,
  neither of which enters HRRP risk adjustment directly.

- **CMS READM-30-HIP-KNEE-HRRP Measure Specification:** Comorbidity categories are
  limited to major systemic conditions (diabetes, COPD, CHF). The model's risk
  discrimination is lower than medical conditions, meaning comorbidity capture has
  smaller marginal impact.

- **ACDIS Orthopedic CDI Guidance:** Notes that TKA CDI programs show the smallest
  HRRP ERR yield among the six conditions. Primary opportunity is in concurrent
  metabolic comorbidities (diabetes with complications, obesity with hypoventilation).

**App default rationale:** 2.5% is the lowest of all conditions, consistent with
the limited comorbidity model sensitivity. Most TKA/THA hospitals already perform
at or near the ERR floor for this condition.

---

## Cross-Cutting CDI Evidence Limitations

1. **No RCTs:** No published randomized controlled trials measure CDI program → HRRP ERR
   improvement directly. All evidence is:
   - Mechanism-based (CMS risk model documentation)
   - Retrospective industry analyses (UASI, Chartis, HCMA)
   - Professional organization frameworks (ACDIS, AHIMA)
   - Cross-sectional studies of documentation patterns

2. **Selection bias in case studies:** Published CDI case studies tend to come from
   successful programs. Average hospital CDI programs likely achieve lower impact.

3. **Maturity effect:** CDI programs take 12–24 months to reach full yield. First-year
   impact is typically 40–60% of steady-state impact.

4. **Coding audit risk:** Aggressive CDI programs that over-query or add unsupported
   diagnoses face RAC audit exposure. Conservative estimates used here reflect
   defensible, clinically-supported documentation improvement.

See [references.json](references.json) for full citations.
