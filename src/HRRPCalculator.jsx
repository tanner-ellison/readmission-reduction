import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import EVIDENCE_REFS from "./evidenceRefs.json";
import CMS_DATA from "../data/processed/cms_app_data.json";


const CONDITIONS_META = [
  { key: "ami",  label: "AMI",     full: "Acute Myocardial Infarction" },
  { key: "copd", label: "COPD",    full: "Chronic Obstructive Pulmonary Disease" },
  { key: "hf",   label: "HF",      full: "Heart Failure" },
  { key: "pn",   label: "PN",      full: "Pneumonia" },
  { key: "cabg", label: "CABG",    full: "Coronary Artery Bypass Graft" },
  { key: "tka",  label: "THA/TKA", full: "Total Hip / Total Knee Arthroplasty" },
];

const PEER_GROUPS = [
  { group: 1, label: "Quintile 1 (Lowest Dual %)", min: 0, max: 0.0631 },
  { group: 2, label: "Quintile 2",                 min: 0.0631, max: 0.1217 },
  { group: 3, label: "Quintile 3",                 min: 0.1217, max: 0.1945 },
  { group: 4, label: "Quintile 4",                 min: 0.1945, max: 0.3128 },
  { group: 5, label: "Quintile 5 (Highest Dual %)", min: 0.3128, max: 1 },
];

// Peer medians are identical for every hospital within a group — precompute once.
const PEER_GROUP_MEDIANS = {};
CMS_DATA.forEach(h => {
  if (!PEER_GROUP_MEDIANS[h.peerGroup]) PEER_GROUP_MEDIANS[h.peerGroup] = {};
  CONDITIONS_META.forEach(cm => {
    if (PEER_GROUP_MEDIANS[h.peerGroup][cm.key] == null) {
      const cd = h[cm.key];
      if (cd && cd.peerMedian != null) PEER_GROUP_MEDIANS[h.peerGroup][cm.key] = cd.peerMedian;
    }
  });
});

// Histogram bins computed once from CMS_DATA at module load.
// 24 equal-width bins spanning 0–3%, plus a separate no-penalty bucket.
// Penalty bars are scaled to their own max so they stay readable even though
// the no-penalty population dwarfs every individual penalized bin.
const PENALTY_HIST = (() => {
  const N = 24, MAX = 0.03, step = MAX / N;
  const bins = Array.from({ length: N }, (_, i) => ({ min: i * step, max: (i + 1) * step, count: 0 }));
  let noPenaltyCount = 0;
  CMS_DATA.forEach(h => {
    const p = h.penaltyPct || 0;
    if (p <= 0) { noPenaltyCount++; return; }
    bins[Math.min(Math.floor(p / step), N - 1)].count++;
  });
  return { bins, noPenaltyCount, penalizedCount: CMS_DATA.length - noPenaltyCount, total: CMS_DATA.length, step };
})();

// Literature-backed default values for each what-if intervention type.
// CDI/QDI: ERR improvement from better risk-adjustment documentation (ACDIS/AHIMA studies).
// Post-Discharge: ERR improvement from care transitions programs (Coleman, BOOST, AHA/ACC data).
// Costs are annual program costs per condition; all values are user-editable.
const CDI_LIT = {
  ami:  { errPct: 3.5, cost: 35000, note: "ACDIS CDI program studies; AMI comorbidity capture" },
  hf:   { errPct: 5.0, cost: 45000, note: "HF has highest documentation complexity (Charlson index)" },
  pn:   { errPct: 3.5, cost: 35000, note: "AHRQ coding accuracy + ICD-10-CM specificity studies" },
  copd: { errPct: 4.0, cost: 40000, note: "ICD-10-CM respiratory comorbidity documentation" },
  cabg: { errPct: 3.0, cost: 30000, note: "Surgical documentation standardization programs" },
  tka:  { errPct: 2.5, cost: 25000, note: "Orthopedic documentation optimization (AAOS)" },
};
const POSTDC_LIT = {
  ami:  { errPct: 6.5, cost: 55000, note: "Cardiac rehab + transitions (PCORI-funded RCTs)" },
  hf:   { errPct: 9.0, cost: 70000, note: "AHA/ACC HF disease management programs (ACC GWTG)" },
  pn:   { errPct: 5.0, cost: 45000, note: "AHRQ Care Transitions Intervention (Coleman model)" },
  copd: { errPct: 7.5, cost: 60000, note: "ATS/ERS pulmonary rehab + care coordination RCTs" },
  cabg: { errPct: 5.0, cost: 50000, note: "STS QCDR post-discharge follow-up outcomes data" },
  tka:  { errPct: 4.5, cost: 40000, note: "AAOS arthroplasty care coordination protocols" },
};

// Per-condition evidence summaries displayed in the Evidence tab
const EVIDENCE_DATA = {
  hf: {
    label: "Heart Failure", cdiDefault: 5.0, postdcDefault: 9.0,
    cdi: {
      sensitivity: "Very high — 12+ comorbidity categories with major coefficient weights (CKD, anemia, COPD, diabetes, A-fib, malnutrition).",
      mechanism: "Better comorbidity capture raises the expected readmission rate denominator, lowering ERR without changing actual readmissions.",
      keyEvidence: [
        { ref: "cms_hf_measure_spec",    summary: "12 ICD-10 comorbidity categories in risk model; malnutrition is largest single-comorbidity increment (0.8–1.2 pp per patient)." },
        { ref: "acdis_cdi_quality_framework_2022", summary: "Industry surveys: HF-targeted CDI programs achieve 4–8% ERR improvement in high-performing programs." },
        { ref: "chartis_cdi_benchmarking_2020",    summary: "22% of HF claims gain a significant HRRP-relevant comorbidity through CDI abstraction (47 health systems)." },
        { ref: "uasi_hf_risk_adjustment",           summary: "UASI case analysis: capturing malnutrition in HF discharges increased expected readmission probability 0.8–1.2 pp per patient." },
      ],
      confidence: "Moderate-High", rationale: "Default 5.0% is at the lower boundary of reported 4–8% industry range for mature CDI programs.",
    },
    postdc: {
      translationFactor: 0.70,
      keyEvidence: [
        { ref: "feltner_2014_hf_transitions", summary: "47-trial meta-analysis: structured nurse follow-up reduced 30-day HF readmissions 30% (RR 0.70, 95% CI 0.55–0.89)." },
        { ref: "mcalister_2004_hf_meta",      summary: "29-RCT meta-analysis: multidisciplinary HF disease management reduced hospitalizations 25% (RR 0.75)." },
        { ref: "hernandez_2010_hf_followup",  summary: "30,136 Medicare patients: early follow-up within 7 days associated with 10–15 pp lower 30-day readmission rate." },
        { ref: "hf_qi_pmc7186095",            summary: "HF QI project: 14% vs 28% readmission rate (50% relative reduction in high-risk cohort)." },
      ],
      confidence: "High", rationale: "Default 9.0% from ~30% readmission reduction × 0.70 translation × fidelity attenuation. Most-studied condition.",
    },
  },
  copd: {
    label: "COPD", cdiDefault: 4.0, postdcDefault: 7.5,
    cdi: {
      sensitivity: "High — ICD-10 exacerbation severity specificity (J44.0 vs J44.1) and concurrent respiratory failure capture directly affect expected rate.",
      mechanism: "Documenting concurrent acute respiratory failure (J96.01) and exacerbation type where clinically supported closes a ~15% gap in expected readmission probability.",
      keyEvidence: [
        { ref: "acdis_respiratory_cdi_2019", summary: "Exacerbation specification + respiratory failure capture can increase expected readmission probability 2–5 pp per patient." },
        { ref: "uasi_hf_risk_adjustment",    summary: "COPD discharges missing concurrent type II respiratory failure carry ~15% lower expected readmission rates in HRRP model." },
      ],
      confidence: "Moderate", rationale: "Default 4.0% reflects programs targeting ICD-10 specificity at ~65% of the addressable documentation gap.",
    },
    postdc: {
      translationFactor: 0.65,
      keyEvidence: [
        { ref: "laugaland_2012_copd_pathway", summary: "Cluster RCT: COPD care pathway achieved 36% reduction in 30-day readmissions (16.7% vs 26.1%)." },
        { ref: "ospina_2022_copd_cochrane",   summary: "Cochrane 21-trial review: supported discharge OR 0.76 (95% CI 0.60–0.96), ~25% relative reduction." },
        { ref: "chest_2021_copd_review",      summary: "52-study review: COPD transitional care programs (inhaler education, action plans, early follow-up) ~30% weighted mean reduction." },
        { ref: "bhatt_2019_copd_coordinator", summary: "Care coordinator at 10 centers: 37% relative reduction (10.8% vs 17.1%)." },
      ],
      confidence: "Moderate", rationale: "Default 7.5% from ~30–35% readmission reduction × 0.65 translation × fidelity factor. Strong RCT evidence; high patient heterogeneity.",
    },
  },
  pn: {
    label: "Pneumonia", cdiDefault: 3.5, postdcDefault: 5.0,
    cdi: {
      sensitivity: "High breadth (36 comorbidity categories) but lower per-category weight than HF. Malnutrition, aspiration, sepsis, dementia are highest-yield.",
      mechanism: "36 documented ICD-10 categories enter the PN risk model. Programs that systematically target this full set (vs. generalist CDI) achieve the most impact.",
      keyEvidence: [
        { ref: "acdis_pn_cdi_measure",     summary: "36 ICD-10 comorbidity categories in HRRP PN measure; well-implemented programs capture 10–15% additional comorbidities per claim." },
        { ref: "cms_pn_measure_spec",       summary: "Published PN measure spec confirms 36-category list. Key high-weight: malnutrition, sepsis, aspiration, dementia, immunocompromised." },
        { ref: "hcma_cdi_risk_2020",        summary: "In high-ERR PN hospitals, malnutrition and aspiration underdocumented in 18–24% of reviewed charts." },
      ],
      confidence: "Moderate", rationale: "Default 3.5% is moderate — breadth is high but marginal impact per category is lower than HF. Best yield from PN-specific comorbidity targeting.",
    },
    postdc: {
      translationFactor: 0.55,
      keyEvidence: [
        { ref: "phillips_2025_pn_systematic_review", summary: "23-study systematic review (2025): early follow-up OR 0.72; discharge education OR 0.81; pooled 20–25% relative reduction for structured programs." },
        { ref: "coleman_2006",                        summary: "Coleman CTI RCT: 30-day readmission 8.3% vs 11.9% control (30% relative reduction) in mixed population including PN." },
        { ref: "cdc_2024_outpatient_followup",        summary: "CDC meta-analysis (7 studies): outpatient follow-up within 30 days associated with 21% lower readmission risk (OR 0.79)." },
        { ref: "van_walraven_2010_boost",             summary: "Project BOOST (11 hospitals): mixed medical 30-day readmission decreased 13.6% (14.7% → 12.7%)." },
      ],
      confidence: "Moderate", rationale: "Default 5.0% from ~20% readmission reduction × 0.55 translation. Lower factor reflects etiological heterogeneity of PN population.",
    },
  },
  ami: {
    label: "AMI", cdiDefault: 3.5, postdcDefault: 6.5,
    cdi: {
      sensitivity: "Moderate — STEMI vs NSTEMI specificity, LVEF documentation, and cardiogenic shock capture are primary opportunities.",
      mechanism: "LVEF often measured but not discretely coded; cardiogenic shock (R57.0) and concurrent acute HF documentation are highest-weight CDI gaps.",
      keyEvidence: [
        { ref: "acdis_cdi_quality_framework_2022", summary: "Cardiology CDI targeting LVEF, cardiogenic shock, and AMI comorbidities shows risk score improvement in HRRP model." },
        { ref: "hcma_cdi_risk_2020",               summary: "AMI CDI programs show 60–70% of HF yield, consistent with narrower comorbidity model." },
      ],
      confidence: "Moderate", rationale: "Default 3.5% equal to PN — narrower comorbidity list than HF/COPD limits magnitude despite meaningful specificity opportunities.",
    },
    postdc: {
      translationFactor: 0.60,
      keyEvidence: [
        { ref: "ranasinghe_2020_ami_rct",    summary: "AHA-sponsored RCT: structured post-AMI program achieved 31% relative readmission reduction (10.6% vs 15.3%)." },
        { ref: "jencks_2009_rehospitalization", summary: "Medicare analysis: hospitals with structured follow-up had ~3.5 pp lower risk-adjusted AMI readmission rates." },
        { ref: "cdc_2024_outpatient_followup", summary: "CDC meta-analysis: 21% lower readmission risk from early outpatient follow-up (OR 0.79) across conditions including AMI." },
      ],
      confidence: "Moderate", rationale: "Default 6.5% from ~28% readmission reduction × 0.60 × fidelity factor. AMI baseline ERRs tend to be lower, limiting absolute gain.",
    },
  },
  cabg: {
    label: "CABG", cdiDefault: 3.0, postdcDefault: 5.0,
    cdi: {
      sensitivity: "Moderate-low — surgical, more standardized population. Preoperative renal insufficiency staging and cardiac function are highest-weight gaps.",
      mechanism: "STS reporting requirements mean CABG documentation is often more thorough than medical conditions; CDI ceiling is lower. Postoperative complication specificity is primary opportunity.",
      keyEvidence: [
        { ref: "cms_cabg_measure_spec",            summary: "Narrower comorbidity list than medical conditions; renal insufficiency staging and cardiac function are primary CDI targets." },
        { ref: "acdis_cdi_quality_framework_2022", summary: "CABG CDI literature is limited; estimate is derived primarily from CMS model mechanism and STS documentation standards." },
      ],
      confidence: "Low-Moderate", rationale: "Default 3.0% is conservative. CABG documentation often already thorough (STS reporting); narrower comorbidity model limits ceiling.",
    },
    postdc: {
      translationFactor: 0.55,
      keyEvidence: [
        { ref: "khan_2022_cabg_discharge", summary: "Prospective cohort: structured CABG discharge protocol (wound education, early follow-up, nurse hotline) achieved 37% relative readmission reduction (4.6% vs 7.3%)." },
      ],
      confidence: "Moderate", rationale: "Default 5.0% from ~30% readmission reduction × 0.55 × fidelity factor. Smaller literature base; planned surgical patients have lower baseline ERRs.",
    },
  },
  tka: {
    label: "THA/TKA", cdiDefault: 2.5, postdcDefault: 4.5,
    cdi: {
      sensitivity: "Low — most limited comorbidity list of the six conditions. Major systemic conditions (diabetes, COPD, CHF) only; model risk discrimination is lower.",
      mechanism: "Limited comorbidity model means per-category documentation improvement has less impact than in medical conditions.",
      keyEvidence: [
        { ref: "cms_tka_measure_spec",             summary: "Most limited comorbidity list; major systemic conditions only; model risk discrimination lower than medical conditions." },
        { ref: "acdis_cdi_quality_framework_2022", summary: "TKA/THA CDI programs show smallest HRRP ERR yield among the six conditions." },
      ],
      confidence: "Low", rationale: "Default 2.5% is lowest of all conditions. Primary opportunity is concurrent metabolic comorbidities (diabetes with complications, obesity with hypoventilation).",
    },
    postdc: {
      translationFactor: 0.55,
      keyEvidence: [
        { ref: "suen_2022_tka_pathway",   summary: "Multidisciplinary TKA/THA pathway: 30-day readmission trended 4.5% → 3.3% over 3 years (27% relative reduction; limited N)." },
        { ref: "darrith_2019_tka_pathway", summary: "Discharge bundle (standardized criteria, home health, 48h call): 30-day readmission 3.8% vs 5.5% (31% relative reduction)." },
      ],
      confidence: "Low-Moderate", rationale: "Default 4.5% from ~25% readmission reduction × 0.55 × fidelity factor. Lowest baseline readmission rate (~5%) limits absolute improvement room.",
    },
  },
};

function fmt$(n) {
  if (n == null || isNaN(n)) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}
function fmtPct(n, d = 2) {
  if (n == null || isNaN(n)) return "—";
  return (n * 100).toFixed(d) + "%";
}
function fmtNum(n, d = 4) {
  if (n == null || isNaN(n)) return "—";
  return Number(n).toFixed(d);
}

function Tip({ text }) {
  const [show, setShow] = useState(false);
  return (
    <span className="tip-wrap" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      <span className="tip-icon">?</span>
      {show && <span className="tip-box">{text}</span>}
    </span>
  );
}

function PenaltyHistogram({ penaltyRate, penaltyColor }) {
  const { bins, noPenaltyCount, penalizedCount, total, step } = PENALTY_HIST;

  // Layout constants (SVG uses a fixed viewBox, scales to 100% width)
  const W = 600, LABEL_H = 12, BAR_H = 54, AXIS_H = 14, H = LABEL_H + BAR_H + AXIS_H;
  const NO_W = 44, GAP = 8, PEN_W = W - NO_W - GAP;
  const barW = PEN_W / bins.length;

  // Scale penalty bars to their own max so short bars stay visible
  const maxBinCount = Math.max(...bins.map(b => b.count), 1);

  // X position of the indicator line
  const indicatorX = penaltyRate <= 0
    ? NO_W / 2
    : NO_W + GAP + Math.min(penaltyRate / 0.03, 1) * PEN_W;

  // Clamp label so it never clips at edges
  const labelX = Math.min(Math.max(indicatorX, 16), W - 16);

  // How many hospitals have a strictly lower penalty rate
  const below = CMS_DATA.filter(h => (h.penaltyPct || 0) < penaltyRate).length;
  const pctAbove = Math.round(((total - below - 1) / total) * 100); // higher than this facility

  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 10, color: "#6B6B80", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 6 }}>
        Penalty Rate Distribution — {total.toLocaleString()} hospitals nationwide
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", overflow: "visible" }}>

        {/* No-penalty bar — always full height, label shows the count */}
        <rect x={0} y={LABEL_H} width={NO_W} height={BAR_H} fill="#E2E0DC" rx={2} />
        <text x={NO_W / 2} y={LABEL_H + BAR_H / 2 - 3} fontSize={9} fill="#6B6B80" textAnchor="middle">
          {(noPenaltyCount / 1000).toFixed(1)}k
        </text>
        <text x={NO_W / 2} y={LABEL_H + BAR_H / 2 + 7} fontSize={8} fill="#4a5568" textAnchor="middle">
          no penalty
        </text>

        {/* Divider between no-penalty and penalty zone */}
        <line x1={NO_W + GAP / 2} x2={NO_W + GAP / 2} y1={LABEL_H} y2={LABEL_H + BAR_H}
          stroke="#FFFFFF" strokeWidth={GAP} />

        {/* Penalty bins */}
        {bins.map((bin, i) => {
          const x = NO_W + GAP + i * barW;
          const bh = bin.count ? BAR_H * (bin.count / maxBinCount) : 0;
          return (
            <rect key={i} x={x} y={LABEL_H + BAR_H - bh}
              width={Math.max(barW - 0.5, 0.5)} height={bh}
              fill="#EFF6FF" rx={0.5} />
          );
        })}

        {/* Indicator line */}
        <line x1={indicatorX} x2={indicatorX} y1={LABEL_H - 2} y2={LABEL_H + BAR_H + 4}
          stroke={penaltyColor} strokeWidth={1.5} />
        {/* Downward triangle at axis */}
        <polygon
          points={`${indicatorX},${LABEL_H + BAR_H + 4} ${indicatorX - 4},${LABEL_H + BAR_H + 11} ${indicatorX + 4},${LABEL_H + BAR_H + 11}`}
          fill={penaltyColor} />

        {/* Indicator rate label above bars */}
        <text x={labelX} y={LABEL_H - 3} fontSize={8} fill={penaltyColor} textAnchor="middle" fontWeight="600">
          {penaltyRate > 0 ? (penaltyRate * 100).toFixed(2) + "%" : "0%"}
        </text>

        {/* X-axis labels */}
        <text x={NO_W / 2} y={H} fontSize={8} fill="#4a5568" textAnchor="middle">0%</text>
        <text x={NO_W + GAP} y={H} fontSize={8} fill="#4a5568">0%+</text>
        <text x={NO_W + GAP + PEN_W * 0.333} y={H} fontSize={8} fill="#4a5568" textAnchor="middle">1%</text>
        <text x={NO_W + GAP + PEN_W * 0.667} y={H} fontSize={8} fill="#4a5568" textAnchor="middle">2%</text>
        <text x={W} y={H} fontSize={8} fill="#4a5568" textAnchor="end">3%</text>
      </svg>

      <div style={{ fontSize: 9, color: "#6B6B80", marginTop: 2 }}>
        {penaltyRate <= 0
          ? `No penalty — better than all ${penalizedCount.toLocaleString()} penalized hospitals`
          : `Penalty rate higher than ${Math.max(0, 100 - pctAbove)}% of all hospitals nationwide`}
      </div>
    </div>
  );
}

// ── Evidence Tab ─────────────────────────────────────────────────────────
const CONFIDENCE_COLOR = { "High": "#16A34A", "Moderate-High": "#4ADE80", "Moderate": "#D97706", "Low-Moderate": "#EA580C", "Low": "#DC2626" };
const STUDY_TYPE_LABEL = { rct: "RCT", cluster_rct: "Cluster RCT", meta_analysis: "Meta-Analysis", systematic_review: "Systematic Review", observational: "Observational", quasi_experimental: "QI Study", prospective_cohort: "Prospective Cohort", retrospective_cohort: "Retrospective Cohort", professional_framework: "Professional Framework", industry_analysis: "Industry Analysis", regulatory_specification: "Regulatory", regulatory: "Regulatory" };

function EvidenceTab() {
  const [openCond, setOpenCond] = useState(null);
  const [showRefs, setShowRefs]   = useState(false);
  const [refFilter, setRefFilter] = useState("");

  const refMap = Object.fromEntries(EVIDENCE_REFS.map(r => [r.id, r]));

  const condOrder = ["hf","copd","ami","pn","cabg","tka"];

  const filteredRefs = refFilter
    ? EVIDENCE_REFS.filter(r =>
        r.title.toLowerCase().includes(refFilter.toLowerCase()) ||
        (r.authors || []).join(" ").toLowerCase().includes(refFilter.toLowerCase()) ||
        (r.conditions || []).includes(refFilter.toLowerCase()) ||
        (r.intervention || "").includes(refFilter.toLowerCase()) ||
        r.id.includes(refFilter.toLowerCase())
      )
    : EVIDENCE_REFS;

  return (
    <div>
      {/* ── Methodology overview ── */}
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="card-title">How What-If Estimates Are Derived</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 10 }}>
          <div style={{ background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 6, padding: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#E91E8C", marginBottom: 6 }}>CDI / QDI — Denominator Effect</div>
            <div style={{ fontSize: 10, color: "#6B6B80", lineHeight: 1.7 }}>
              Better comorbidity capture raises the <em>expected</em> readmission rate (denominator of ERR) without changing actual readmissions.
              CMS risk models assign higher expected probability to patients with more documented comorbidities.
              As the expected rate rises, ERR = predicted / expected <strong style={{ color: "#1A1A2A" }}>decreases</strong>.
            </div>
            <div style={{ marginTop: 8, fontSize: 10, color: "#6B6B80" }}>
              <span style={{ color: "#E91E8C" }}>Formula:</span> ERR ↓ because Expected Rate ↑, Predicted Rate unchanged
            </div>
          </div>
          <div style={{ background: "#F7F6F4", border: "1px solid #BBF7D0", borderRadius: 6, padding: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#059669", marginBottom: 6 }}>Post-Discharge — Numerator Effect</div>
            <div style={{ fontSize: 10, color: "#6B6B80", lineHeight: 1.7 }}>
              Fewer actual readmissions reduce the <em>predicted</em> rate (numerator of ERR) over the 3-year performance window.
              The hierarchical model's predicted rate decreases as the hospital's readmission history improves.
              With expected rate unchanged, ERR = predicted / expected <strong style={{ color: "#1A1A2A" }}>decreases</strong>.
            </div>
            <div style={{ marginTop: 8, fontSize: 10, color: "#6B6B80" }}>
              <span style={{ color: "#059669" }}>Translation:</span> Published readmission reduction % × condition-specific factor (0.55–0.70) = ERR improvement %
            </div>
          </div>
        </div>
        <div style={{ fontSize: 10, color: "#6B6B80", borderTop: "1px solid #E2E0DC", paddingTop: 8 }}>
          <strong style={{ color: "#555566" }}>Uncertainty:</strong> All defaults carry ±40–60% uncertainty. A high-fidelity program may achieve the upper bound; a low-intensity program may achieve less. All inputs are editable in the Inputs tab.
        </div>
      </div>

      {/* ── Estimate summary table ── */}
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="card-title">Default Estimate Summary</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
          <thead>
            <tr style={{ color: "#6B6B80", borderBottom: "1px solid #E2E0DC" }}>
              <th style={{ textAlign: "left", padding: "4px 8px" }}>Condition</th>
              <th style={{ textAlign: "center", padding: "4px 8px" }}><span className="wi-badge wi-cdi">CDI</span> ERR Δ</th>
              <th style={{ textAlign: "center", padding: "4px 8px" }}>CDI Confidence</th>
              <th style={{ textAlign: "center", padding: "4px 8px" }}><span className="wi-badge wi-post">POST-DC</span> ERR Δ</th>
              <th style={{ textAlign: "center", padding: "4px 8px" }}>Post-DC Confidence</th>
            </tr>
          </thead>
          <tbody>
            {condOrder.map(ck => {
              const ev = EVIDENCE_DATA[ck];
              return (
                <tr key={ck} style={{ borderBottom: "1px solid #0d1b2e", cursor: "pointer" }}
                    onClick={() => setOpenCond(openCond === ck ? null : ck)}>
                  <td style={{ padding: "6px 8px", color: "#1A1A2A", fontWeight: 600 }}>{ev.label}</td>
                  <td style={{ textAlign: "center", padding: "6px 8px", color: "#E91E8C", fontWeight: 700 }}>{ev.cdiDefault}%</td>
                  <td style={{ textAlign: "center", padding: "6px 8px" }}>
                    <span style={{ color: CONFIDENCE_COLOR[ev.cdi.confidence] || "#D97706", fontSize: 10 }}>{ev.cdi.confidence}</span>
                  </td>
                  <td style={{ textAlign: "center", padding: "6px 8px", color: "#059669", fontWeight: 700 }}>{ev.postdcDefault}%</td>
                  <td style={{ textAlign: "center", padding: "6px 8px" }}>
                    <span style={{ color: CONFIDENCE_COLOR[ev.postdc.confidence] || "#D97706", fontSize: 10 }}>{ev.postdc.confidence}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div style={{ fontSize: 9, color: "#6B6B80", marginTop: 6 }}>Click a row to expand per-condition evidence detail below.</div>
      </div>

      {/* ── Per-condition evidence panels ── */}
      {condOrder.map(ck => {
        const ev = EVIDENCE_DATA[ck];
        const isOpen = openCond === ck;
        return (
          <div key={ck} style={{ marginBottom: 6, border: "1px solid #E2E0DC", borderRadius: 6, overflow: "hidden" }}>
            <button
              onClick={() => setOpenCond(isOpen ? null : ck)}
              style={{ width: "100%", background: isOpen ? "#F7F6F4" : "#F7F6F4", border: "none", padding: "10px 14px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", color: "#1A1A2A" }}>
              <span style={{ fontWeight: 700, fontSize: 12 }}>{ev.label}</span>
              <span style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 10 }}>
                <span><span className="wi-badge wi-cdi">CDI</span> <strong style={{ color: "#E91E8C" }}>{ev.cdiDefault}%</strong></span>
                <span><span className="wi-badge wi-post">POST-DC</span> <strong style={{ color: "#059669" }}>{ev.postdcDefault}%</strong></span>
                <span style={{ color: "#6B6B80" }}>{isOpen ? "▲" : "▼"}</span>
              </span>
            </button>
            {isOpen && (
              <div style={{ padding: "12px 14px", background: "#F7F6F4" }}>
                {/* CDI section */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#E91E8C", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="wi-badge wi-cdi">CDI / QDI</span>
                    Default: {ev.cdiDefault}% ERR improvement
                    <span style={{ marginLeft: "auto", fontSize: 10, color: CONFIDENCE_COLOR[ev.cdi.confidence] || "#D97706" }}>Confidence: {ev.cdi.confidence}</span>
                  </div>
                  <div style={{ fontSize: 10, color: "#6B6B80", lineHeight: 1.6, marginBottom: 8 }}>
                    <strong style={{ color: "#555566" }}>Model sensitivity:</strong> {ev.cdi.sensitivity}
                  </div>
                  <div style={{ fontSize: 10, color: "#6B6B80", lineHeight: 1.6, marginBottom: 8 }}>
                    <strong style={{ color: "#555566" }}>Mechanism:</strong> {ev.cdi.mechanism}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {ev.cdi.keyEvidence.map(e => {
                      const r = refMap[e.ref];
                      return (
                        <div key={e.ref} style={{ background: "#FFFFFF", border: "1px solid #E2E0DC", borderRadius: 4, padding: "7px 10px" }}>
                          <div style={{ fontSize: 10, color: "#1A1A2A", marginBottom: 2 }}>{e.summary}</div>
                          {r && (
                            <div style={{ fontSize: 9, color: "#6B6B80" }}>
                              {r.authors && r.authors.length > 0 ? `${r.authors[0].split(",")[0]} et al.` : r.authors?.[0] || ""}{r.year ? ` (${r.year})` : ""}
                              {r.journal ? ` — ${r.journal}` : ""}
                              {r.pmid ? <span style={{ marginLeft: 6, background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 3, padding: "0 4px", color: "#E91E8C" }}>PMID {r.pmid}</span> : null}
                              {r.study_type ? <span style={{ marginLeft: 6, color: "#6B6B80" }}>[{STUDY_TYPE_LABEL[r.study_type] || r.study_type}]</span> : null}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: 9, color: "#6B6B80", marginTop: 6, fontStyle: "italic" }}>{ev.cdi.rationale}</div>
                </div>

                {/* Post-discharge section */}
                <div style={{ borderTop: "1px solid #E2E0DC", paddingTop: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#059669", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="wi-badge wi-post">POST-DC</span>
                    Default: {ev.postdcDefault}% ERR improvement
                    <span style={{ marginLeft: "auto", fontSize: 10, color: CONFIDENCE_COLOR[ev.postdc.confidence] || "#D97706" }}>Confidence: {ev.postdc.confidence}</span>
                  </div>
                  <div style={{ fontSize: 10, color: "#6B6B80", lineHeight: 1.6, marginBottom: 8 }}>
                    <strong style={{ color: "#555566" }}>Translation factor:</strong> {ev.postdc.translationFactor} × published readmission reduction % = ERR improvement %
                    <span style={{ marginLeft: 8, color: "#6B6B80" }}>(accounts for regression-to-mean and risk-adjustment overlap)</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {ev.postdc.keyEvidence.map(e => {
                      const r = refMap[e.ref];
                      return (
                        <div key={e.ref} style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 4, padding: "7px 10px" }}>
                          <div style={{ fontSize: 10, color: "#1A1A2A", marginBottom: 2 }}>{e.summary}</div>
                          {r && (
                            <div style={{ fontSize: 9, color: "#6B6B80" }}>
                              {r.authors && r.authors.length > 0 ? `${r.authors[0].split(",")[0]} et al.` : r.authors?.[0] || ""}{r.year ? ` (${r.year})` : ""}
                              {r.journal ? ` — ${r.journal}` : ""}
                              {r.pmid ? <span style={{ marginLeft: 6, background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 3, padding: "0 4px", color: "#059669" }}>PMID {r.pmid}</span> : null}
                              {r.study_type ? <span style={{ marginLeft: 6, color: "#6B6B80" }}>[{STUDY_TYPE_LABEL[r.study_type] || r.study_type}]</span> : null}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: 9, color: "#6B6B80", marginTop: 6, fontStyle: "italic" }}>{ev.postdc.rationale}</div>
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* ── References ── */}
      <div className="card" style={{ marginTop: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: showRefs ? 10 : 0 }}>
          <div className="card-title" style={{ margin: 0 }}>References ({EVIDENCE_REFS.length})</div>
          <button onClick={() => setShowRefs(s => !s)}
            style={{ background: "none", border: "1px solid #E2E0DC", borderRadius: 4, color: "#E91E8C", fontSize: 10, padding: "3px 10px", cursor: "pointer" }}>
            {showRefs ? "Hide" : "Show All"}
          </button>
        </div>
        {showRefs && (
          <>
            <input
              placeholder="Filter by keyword, condition, or author…"
              value={refFilter}
              onChange={e => setRefFilter(e.target.value)}
              style={{ width: "100%", boxSizing: "border-box", background: "#F7F6F4", border: "1px solid #E2E0DC", borderRadius: 4, color: "#1A1A2A", fontSize: 10, padding: "5px 8px", marginBottom: 8 }}
            />
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {filteredRefs.map(r => (
                <div key={r.id} style={{ background: "#F7F6F4", border: "1px solid #E2E0DC", borderRadius: 4, padding: "8px 10px" }}>
                  <div style={{ fontSize: 10, fontWeight: 600, color: "#1A1A2A", marginBottom: 2 }}>{r.title}</div>
                  <div style={{ fontSize: 9, color: "#6B6B80", marginBottom: 3 }}>
                    {r.authors?.slice(0,3).join(", ")}{r.authors?.length > 3 ? " et al." : ""}{r.year ? ` (${r.year})` : ""}{r.journal ? ` — ${r.journal}` : ""}
                  </div>
                  <div style={{ fontSize: 9, color: "#6B6B80", lineHeight: 1.5, marginBottom: 4 }}>{r.finding}</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    {r.study_type && <span style={{ background: "#F7F6F4", border: "1px solid #E2E0DC", borderRadius: 3, padding: "1px 5px", color: "#555566", fontSize: 8 }}>{STUDY_TYPE_LABEL[r.study_type] || r.study_type}</span>}
                    {(r.conditions || []).map(c => <span key={c} style={{ background: "#FFFFFF", border: "1px solid #BFDBFE", borderRadius: 3, padding: "1px 5px", color: "#E91E8C", fontSize: 8, textTransform: "uppercase" }}>{c}</span>)}
                    {r.intervention && <span style={{ background: r.intervention === "cdi" ? "#EFF6FF" : "#F0FDF4", border: `1px solid ${r.intervention === "cdi" ? "#BFDBFE" : "#BBF7D0"}`, borderRadius: 3, padding: "1px 5px", color: r.intervention === "cdi" ? "#E91E8C" : "#059669", fontSize: 8 }}>{r.intervention === "cdi" ? "CDI" : r.intervention === "post_discharge" ? "Post-DC" : r.intervention}</span>}
                    {r.readmission_reduction_pct != null && <span style={{ color: "#D97706", fontSize: 9 }}>↓ {r.readmission_reduction_pct}% readmissions</span>}
                    {r.pmid && <span style={{ background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 3, padding: "1px 5px", color: "#E91E8C", fontSize: 8 }}>PMID {r.pmid}</span>}
                    {r.doi && <a href={`https://doi.org/${r.doi}`} target="_blank" rel="noreferrer" style={{ color: "#E91E8C", fontSize: 8 }}>DOI ↗</a>}
                    {r.url && !r.doi && <a href={r.url} target="_blank" rel="noreferrer" style={{ color: "#E91E8C", fontSize: 8 }}>Link ↗</a>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function HRRPCalculator() {
  // ── Facility selector state ──────────────────────────────────────────────
  const [search, setSearch] = useState("");
  const [selectedHosp, setSelectedHosp] = useState(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchRef = useRef(null);

  // ── Calculator inputs (editable after prepopulation) ────────────────────
  const [totalDrgPayments, setTotalDrgPayments] = useState("");
  const [neutralityModifier, setNeutralityModifier] = useState("1.0");
  const [dualProportion, setDualProportion] = useState("");
  const [manualPeerGroup, setManualPeerGroup] = useState(null);

  const [conditions, setConditions] = useState(() =>
    CONDITIONS_META.reduce((a, c) => ({
      ...a,
      [c.key]: { err: "", peerMedian: "", discharges: "", drgRatio: "", included: true, source: "manual" }
    }), {})
  );

  // ── What-if intervention state ───────────────────────────────────────────
  const [whatIfOpen, setWhatIfOpen] = useState({});
  const [whatIf, setWhatIf] = useState(() =>
    Object.fromEntries(CONDITIONS_META.map(cm => [cm.key, {
      cdi:    { enabled: false, errPct: CDI_LIT[cm.key].errPct,    cost: CDI_LIT[cm.key].cost },
      postdc: { enabled: false, errPct: POSTDC_LIT[cm.key].errPct, cost: POSTDC_LIT[cm.key].cost },
    }]))
  );

  // ── Tab state ────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState("inputs");

  // ── Fuzzy search filtered hospitals ─────────────────────────────────────
  const filtered = useMemo(() => {
    if (!search || search.length < 2) return [];
    const q = search.toLowerCase();
    return CMS_DATA.filter(h =>
      (h.name || "").toLowerCase().includes(q) ||
      h.ccn.includes(q) ||
      (h.state && h.state.toLowerCase() === q)
    ).slice(0, 50);
  }, [search]);

  // ── Prepopulate from CMS data ────────────────────────────────────────────
  const loadHospital = useCallback((hosp) => {
    setSelectedHosp(hosp);
    setSearch(hosp.name);
    setShowDropdown(false);

    // Total DRG payments: use estimated from CASETA42 * 8500
    // If penaltyPct and PAF known, we could also back-calculate, but est is fine
    setTotalDrgPayments(hosp.estTotalDrg ? Math.round(hosp.estTotalDrg).toString() : "");
    setNeutralityModifier(hosp.neutralityModifier != null ? hosp.neutralityModifier.toString() : "1.0");
    setDualProportion(hosp.dualProportion != null ? hosp.dualProportion.toString() : "");
    setManualPeerGroup(hosp.peerGroup || null);

    const newConds = {};
    CONDITIONS_META.forEach(cm => {
      const cd = hosp[cm.key];
      const hasData = cd && cd.err != null;
      const meetsThreshold = cd && cd.discharges != null && cd.discharges >= 25;
      newConds[cm.key] = {
        err: hasData ? cd.err.toString() : "",
        peerMedian: hasData && cd.peerMedian != null ? cd.peerMedian.toString() : "",
        discharges: cd && cd.discharges != null ? cd.discharges.toString() : "",
        drgRatio: cd && cd.drgRatio != null ? cd.drgRatio.toString() : "",
        included: meetsThreshold && hasData && cd.penaltyIndicator === "Y",
        source: "cms",
      };
    });
    setConditions(newConds);
  }, []);

  // ── Peer group derivation ─────────────────────────────────────────────────
  const derivedPeerGroup = useMemo(() => {
    const dp = parseFloat(dualProportion);
    if (isNaN(dp)) return null;
    return PEER_GROUPS.find(pg => dp >= pg.min && dp < pg.max) || PEER_GROUPS[4];
  }, [dualProportion]);

  const effectivePeerGroup = manualPeerGroup
    ? PEER_GROUPS.find(pg => pg.group === manualPeerGroup) || derivedPeerGroup
    : derivedPeerGroup;

  // When the effective peer group changes, update peerMedian for any condition
  // that still carries its original CMS value (source === "cms").
  useEffect(() => {
    const groupNum = effectivePeerGroup?.group;
    if (!groupNum) return;
    const medians = PEER_GROUP_MEDIANS[groupNum];
    if (!medians) return;
    setConditions(prev => {
      let changed = false;
      const next = { ...prev };
      CONDITIONS_META.forEach(cm => {
        if (prev[cm.key].source === "cms" && medians[cm.key] != null) {
          const newVal = medians[cm.key].toString();
          if (prev[cm.key].peerMedian !== newVal) {
            next[cm.key] = { ...prev[cm.key], peerMedian: newVal };
            changed = true;
          }
        }
      });
      return changed ? next : prev;
    });
  }, [effectivePeerGroup?.group]);

  // ── Core calculation ─────────────────────────────────────────────────────
  const calc = useMemo(() => {
    const totalPay = parseFloat(totalDrgPayments) || 0;
    const nm = parseFloat(neutralityModifier) || 1;

    let aggregateExcessRatio = 0;
    const condDetail = CONDITIONS_META.map(cm => {
      const inp = conditions[cm.key];
      if (!inp.included) return { ...cm, skip: true, excess: 0, condExcessRatio: 0 };

      const err      = parseFloat(inp.err);
      const peerMed  = parseFloat(inp.peerMedian);
      const drgRatio = parseFloat(inp.drgRatio);

      if (isNaN(err) || isNaN(peerMed) || isNaN(drgRatio)) {
        return { ...cm, skip: true, excess: 0, condExcessRatio: 0, incomplete: true };
      }

      const clampedErr   = Math.max(err, 1.0);
      const excessFactor = clampedErr - peerMed;
      const condExcessRatio = excessFactor > 0 ? drgRatio * excessFactor * nm : 0;
      const condExcessDollars = condExcessRatio * totalPay;
      aggregateExcessRatio += condExcessRatio;

      return {
        ...cm,
        err: clampedErr,
        inputErr: err,
        peerMed,
        drgRatio,
        excessFactor,
        condExcessRatio,
        condExcessDollars,
        skip: false,
      };
    });

    const rawPAF = 1 - aggregateExcessRatio;
    const paf = Math.max(rawPAF, 0.97);
    const penaltyRate = 1 - paf;
    const penaltyDollars = penaltyRate * totalPay;

    return {
      totalPay, nm, aggregateExcessRatio, rawPAF, paf,
      penaltyRate, penaltyDollars, condDetail,
      capped: rawPAF < 0.97,
    };
  }, [totalDrgPayments, neutralityModifier, conditions]);

  // Recalculates the full penalty with all enabled what-if interventions applied.
  const whatIfCalc = useMemo(() => {
    const anyEnabled = CONDITIONS_META.some(cm => whatIf[cm.key].cdi.enabled || whatIf[cm.key].postdc.enabled);
    if (!anyEnabled) return null;
    const totalPay = parseFloat(totalDrgPayments) || 0;
    const nm = parseFloat(neutralityModifier) || 1;
    let aggExcess = 0, totalCost = 0;
    CONDITIONS_META.forEach(cm => {
      const inp = conditions[cm.key];
      const wi = whatIf[cm.key];
      if (!inp.included) return;
      let err = parseFloat(inp.err);
      const peerMed = parseFloat(inp.peerMedian);
      const drgRatio = parseFloat(inp.drgRatio);
      if (isNaN(err) || isNaN(peerMed) || isNaN(drgRatio)) return;
      if (wi.cdi.enabled)    { err *= (1 - wi.cdi.errPct / 100);    totalCost += wi.cdi.cost; }
      if (wi.postdc.enabled) { err *= (1 - wi.postdc.errPct / 100); totalCost += wi.postdc.cost; }
      const excess = Math.max(Math.max(err, 1.0) - peerMed, 0);
      aggExcess += drgRatio * excess * nm;
    });
    const paf = Math.max(1 - aggExcess, 0.97);
    const penaltyRate = 1 - paf;
    const penaltyDollars = penaltyRate * totalPay;
    const penaltyReduction = calc.penaltyDollars - penaltyDollars;
    return { paf, penaltyRate, penaltyDollars, penaltyReduction, totalCost, netRoi: penaltyReduction - totalCost };
  }, [whatIf, conditions, neutralityModifier, totalDrgPayments, calc.penaltyDollars]);

  function updateCond(key, field, value) {
    setConditions(prev => ({ ...prev, [key]: { ...prev[key], [field]: value, source: "manual" } }));
  }

  function updateWhatIf(condKey, type, field, value) {
    setWhatIf(prev => ({
      ...prev,
      [condKey]: { ...prev[condKey], [type]: { ...prev[condKey][type], [field]: value } },
    }));
  }

  function optimizeROI() {
    const totalPay = parseFloat(totalDrgPayments) || 0;
    if (!totalPay) return;
    const nm = parseFloat(neutralityModifier) || 1;
    const KEYS = CONDITIONS_META.map(cm => cm.key);
    let bestROI = 0, bestMask = 0;
    // Enumerate all 2^12 = 4096 combinations (cdi + postdc for each of 6 conditions)
    for (let mask = 1; mask < 4096; mask++) {
      let aggExcess = 0, cost = 0;
      KEYS.forEach((key, ki) => {
        const inp = conditions[key];
        const wi = whatIf[key];
        if (!inp.included) return;
        let err = parseFloat(inp.err);
        const peerMed = parseFloat(inp.peerMedian);
        const drgRatio = parseFloat(inp.drgRatio);
        if (isNaN(err) || isNaN(peerMed) || isNaN(drgRatio)) return;
        if (mask & (1 << (ki * 2)))     { err *= (1 - wi.cdi.errPct / 100);    cost += wi.cdi.cost; }
        if (mask & (1 << (ki * 2 + 1))) { err *= (1 - wi.postdc.errPct / 100); cost += wi.postdc.cost; }
        aggExcess += drgRatio * Math.max(Math.max(err, 1.0) - peerMed, 0) * nm;
      });
      const penalty = (1 - Math.max(1 - aggExcess, 0.97)) * totalPay;
      const roi = (calc.penaltyDollars - penalty) - cost;
      if (roi > bestROI) { bestROI = roi; bestMask = mask; }
    }
    if (bestMask > 0) {
      setWhatIf(prev => {
        const next = { ...prev };
        KEYS.forEach((key, ki) => {
          next[key] = {
            ...prev[key],
            cdi:    { ...prev[key].cdi,    enabled: !!(bestMask & (1 << (ki * 2))) },
            postdc: { ...prev[key].postdc, enabled: !!(bestMask & (1 << (ki * 2 + 1))) },
          };
        });
        return next;
      });
      setWhatIfOpen(prev => {
        const next = { ...prev };
        KEYS.forEach((key, ki) => {
          if ((bestMask & (1 << (ki * 2))) || (bestMask & (1 << (ki * 2 + 1)))) next[key] = true;
        });
        return next;
      });
    }
  }

  const penaltyColor = calc.penaltyRate === 0 ? "#16A34A"
    : calc.penaltyRate >= 0.02 ? "#DC2626"
    : calc.penaltyRate >= 0.01 ? "#D97706"
    : "#E91E8C";

  const cmsPenalty = selectedHosp && selectedHosp.penaltyPct != null && selectedHosp.estTotalDrg
    ? selectedHosp.penaltyPct * selectedHosp.estTotalDrg
    : null;

  return (
    <div style={{ fontFamily: "'Inter', system-ui, sans-serif", background: "#F0EFED", minHeight: "100vh", color: "#1A1A2A" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #F0EFED; }
        input[type=number], input[type=text] {
          background: #FFFFFF; border: 1px solid #D8D6D2; color: #1A1A2A;
          padding: 6px 10px; border-radius: 6px; font-family: inherit; font-size: 12px;
          width: 100%; outline: none; transition: border 0.15s;
        }
        input:focus { border-color: #E91E8C; box-shadow: 0 0 0 3px rgba(233,30,140,0.1); }
        input:disabled { opacity: 0.4; cursor: not-allowed; background: #F7F6F4; }
        label { font-size: 10px; color: #6B6B80; text-transform: uppercase; letter-spacing: 0.08em; display: block; margin-bottom: 4px; font-weight: 600; }
        .tab { background: none; border: none; color: #6B6B80; font-family: inherit; font-size: 12px; font-weight: 500; padding: 8px 16px; cursor: pointer; border-bottom: 2px solid transparent; transition: all 0.15s; }
        .tab.active { color: #E91E8C; border-bottom-color: #E91E8C; }
        .tab:hover:not(.active) { color: #1A1A2A; }
        .card { background: #FFFFFF; border: 1px solid #E2E0DC; border-radius: 10px; padding: 18px; margin-bottom: 14px; box-shadow: 0 1px 4px rgba(0,0,0,0.06); }
        .card-title { font-size: 10px; color: #E91E8C; text-transform: uppercase; letter-spacing: 0.14em; margin-bottom: 14px; font-weight: 700; }
        .g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .g3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; }
        .rrow { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px solid #F0EFED; font-size: 12px; }
        .rrow:last-child { border-bottom: none; }
        .rlabel { color: #6B6B80; }
        .rval { color: #1A1A2A; font-weight: 600; }
        .badge { display: inline-block; padding: 2px 7px; border-radius: 3px; font-size: 10px; font-weight: 700; }
        .formula-block { background: #F7F6F4; border: 1px solid #E2E0DC; border-radius: 6px; padding: 13px; font-size: 11px; color: #555566; margin-top: 8px; line-height: 1.9; }
        .formula-block em { color: #E91E8C; font-style: normal; font-weight: 600; }
        .step-num { width: 22px; height: 22px; border-radius: 50%; background: #FFF0F7; border: 1px solid #F5BEDD; display: inline-flex; align-items: center; justify-content: center; font-size: 10px; color: #E91E8C; font-weight: 700; margin-right: 10px; flex-shrink: 0; margin-top: 2px; }
        .step-row { display: flex; align-items: flex-start; margin-bottom: 18px; }
        .step-label { font-size: 12px; color: #1A1A2A; font-weight: 700; margin-bottom: 4px; }
        .step-detail { font-size: 11px; color: #6B6B80; line-height: 1.7; }
        .step-value { font-size: 13px; color: #E91E8C; font-weight: 700; margin-top: 5px; }
        .cond-hdr { font-size: 9px; color: #E91E8C; text-transform: uppercase; letter-spacing: 0.1em; font-weight: 700; }
        .toggle { position: relative; display: inline-block; width: 34px; height: 17px; }
        .toggle input { opacity: 0; width: 0; height: 0; }
        .slider { position: absolute; cursor: pointer; inset: 0; background: #D8D6D2; border-radius: 17px; transition: 0.2s; }
        .slider:before { position: absolute; content: ""; height: 11px; width: 11px; left: 3px; bottom: 3px; background: #FFFFFF; border-radius: 50%; transition: 0.2s; box-shadow: 0 1px 3px rgba(0,0,0,0.2); }
        input:checked + .slider { background: #E91E8C; }
        input:checked + .slider:before { background: #FFFFFF; transform: translateX(17px); }
        .tip-wrap { position: relative; display: inline-block; margin-left: 5px; cursor: help; vertical-align: middle; }
        .tip-icon { display: inline-block; width: 13px; height: 13px; border-radius: 50%; background: #F0EFED; border: 1px solid #D8D6D2; text-align: center; line-height: 13px; font-size: 9px; color: #6B6B80; font-weight: 600; }
        .tip-box { position: absolute; bottom: 18px; left: 50%; transform: translateX(-50%); background: #1A1A2A; border-radius: 6px; padding: 8px 11px; font-size: 10px; color: #F0EFED; width: 210px; line-height: 1.6; z-index: 200; pointer-events: none; }
        .warn { background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 5px; padding: 9px 13px; font-size: 11px; color: #92400E; margin-top: 10px; }
        .wi-badge { display: inline-block; padding: 2px 7px; border-radius: 3px; font-size: 9px; font-weight: 700; letter-spacing: 0.05em; }
        .wi-cdi  { background: #EFF6FF; border: 1px solid #BFDBFE; color: #1D4ED8; }
        .wi-post { background: #F0FDF4; border: 1px solid #BBF7D0; color: #166534; }
        .wi-panel { background: #F7F6F4; border-top: 1px solid #E2E0DC; border-bottom: 1px solid #E2E0DC; padding: 10px 0 12px 0; margin-bottom: 2px; }
        .wi-card { background: #FFFFFF; border: 1px solid #E2E0DC; border-radius: 6px; padding: 10px 12px; flex: 1; min-width: 210px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
        .cms-badge { background: #F0FDF4; border: 1px solid #86EFAC; color: #166534; font-size: 9px; padding: 1px 6px; border-radius: 3px; font-weight: 700; }
        .est-badge { background: #EFF6FF; border: 1px solid #BFDBFE; color: #1D4ED8; font-size: 9px; padding: 1px 6px; border-radius: 3px; font-weight: 700; }
        .search-wrap { position: relative; }
        .search-input { background: #FFFFFF; border: 1px solid #D8D6D2; color: #1A1A2A; padding: 10px 14px; border-radius: 8px; font-family: inherit; font-size: 13px; width: 100%; outline: none; transition: border 0.15s; }
        .search-input:focus { border-color: #E91E8C; box-shadow: 0 0 0 3px rgba(233,30,140,0.1); }
        .dropdown { position: absolute; top: 100%; left: 0; right: 0; background: #FFFFFF; border: 1px solid #D8D6D2; border-radius: 8px; margin-top: 4px; max-height: 280px; overflow-y: auto; z-index: 300; box-shadow: 0 4px 16px rgba(0,0,0,0.12); }
        .dd-item { padding: 9px 14px; cursor: pointer; font-size: 12px; border-bottom: 1px solid #F0EFED; transition: background 0.1s; }
        .dd-item:hover { background: #FFF0F7; }
        .dd-item:last-child { border-bottom: none; }
        .dd-name { color: #1A1A2A; font-weight: 600; }
        .dd-sub { color: #6B6B80; font-size: 10px; margin-top: 1px; }
        .cond-grid { display: grid; grid-template-columns: 130px 90px 90px 90px 90px 60px; gap: 8px; align-items: center; padding: 10px 0; border-bottom: 1px solid #F0EFED; }
        .cond-header-grid { display: grid; grid-template-columns: 130px 90px 90px 90px 90px 60px; gap: 8px; padding: 0 0 8px; border-bottom: 1px solid #E2E0DC; }
        .penalty-big { font-size: 44px; font-weight: 700; letter-spacing: -1px; line-height: 1; }
        .pill { display: inline-block; padding: 2px 8px; border-radius: 20px; font-size: 10px; font-weight: 700; }
        @media(max-width:720px) {
          .cond-grid, .cond-header-grid { grid-template-columns: 1fr; }
          .g2, .g3 { grid-template-columns: 1fr; }
          .penalty-big { font-size: 32px; }
        }
      `}</style>

      {/* ── Header ── */}
      <div style={{ background: "#FFFFFF", borderBottom: "1px solid #E2E0DC", padding: "16px 20px", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
        <div style={{ maxWidth: 960, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
              <svg width="22" height="22" viewBox="0 0 40 40" fill="none">
                <path d="M20 4L4 14v12l16 10 16-10V14L20 4z" fill="#E91E8C" opacity="0.15"/>
                <path d="M20 4L4 14l16 10 16-10L20 4z" fill="#E91E8C"/>
                <path d="M4 14v12l16 10V24L4 14z" fill="#C2186F"/>
                <path d="M36 14v12L20 36V24l16-10z" fill="#E91E8C" opacity="0.7"/>
              </svg>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#1A1A2A", letterSpacing: "-0.2px" }}>tendo</span>
              <span style={{ width: 1, height: 16, background: "#E2E0DC" }} />
              <span style={{ fontSize: 10, color: "#6B6B80", textTransform: "uppercase", letterSpacing: "0.12em", fontWeight: 600 }}>HRRP Penalty Calculator</span>
            </div>
            <h1 style={{ fontSize: 18, fontWeight: 700, color: "#1A1A2A", letterSpacing: "-0.3px" }}>Hospital Readmissions Reduction Program</h1>
            <p style={{ fontSize: 11, color: "#6B6B80", marginTop: 2 }}>FY 2026 · 2,946 Facilities · 42 CFR §§ 412.152 & 412.154 · Performance Period Jul 2021–Jun 2024</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ background: "#FFF0F7", border: "1px solid #F5BEDD", color: "#E91E8C", fontSize: 9, fontWeight: 700, padding: "3px 8px", borderRadius: 4, textTransform: "uppercase", letterSpacing: "0.1em" }}>CMS</span>
            <span style={{ background: "#F0EFED", border: "1px solid #E2E0DC", color: "#6B6B80", fontSize: 9, fontWeight: 700, padding: "3px 8px", borderRadius: 4, textTransform: "uppercase", letterSpacing: "0.1em" }}>FY 2026</span>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 960, margin: "0 auto", padding: "20px 16px" }}>

        {/* ── Facility Search ── */}
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-title">Select Facility</div>
          <div className="search-wrap" ref={searchRef}>
            <input
              className="search-input"
              type="text"
              placeholder="Search by hospital name, CCN, or state abbreviation…"
              value={search}
              onChange={e => { setSearch(e.target.value); setShowDropdown(true); if (!e.target.value) { setSelectedHosp(null); }}}
              onFocus={() => setShowDropdown(true)}
              onBlur={() => setTimeout(() => setShowDropdown(false), 180)}
            />
            {showDropdown && filtered.length > 0 && (
              <div className="dropdown">
                {filtered.map(h => (
                  <div key={h.ccn} className="dd-item" onMouseDown={() => loadHospital(h)}>
                    <div className="dd-name">{h.name}</div>
                    <div className="dd-sub">CCN: {h.ccn} · {h.state} · PAF: {h.paf != null ? h.paf.toFixed(4) : "N/A"} · Penalty: {h.penaltyPct != null ? fmtPct(h.penaltyPct) : "N/A"}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
          {selectedHosp && (
            <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 14, background: "#F7F6F4", border: "1px solid #E2E0DC", borderRadius: 6, padding: "12px 14px", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: "#1A1A2A" }}>{selectedHosp.name}</div>
                <div style={{ fontSize: 10, color: "#6B6B80", marginTop: 2 }}>CCN: {selectedHosp.ccn} · {selectedHosp.state} · Peer Group {selectedHosp.peerGroup}</div>
              </div>
              <div style={{ marginLeft: "auto", textAlign: "right" }}>
                <div style={{ fontSize: 10, color: "#6B6B80" }}>CMS-Published PAF</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: "#16A34A" }}>{selectedHosp.paf != null ? selectedHosp.paf.toFixed(4) : "N/A"}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 10, color: "#6B6B80" }}>Published Penalty %</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: selectedHosp.penaltyPct > 0.01 ? "#DC2626" : "#D97706" }}>{selectedHosp.penaltyPct != null ? fmtPct(selectedHosp.penaltyPct) : "N/A"}</div>
              </div>
              {cmsPenalty != null && (
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 10, color: "#6B6B80" }}>Est. Penalty $</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: "#DC2626" }}>{fmt$(cmsPenalty)}</div>
                </div>
              )}
            </div>
          )}
          {!selectedHosp && search.length < 2 && (
            <div style={{ fontSize: 11, color: "#6B6B80", marginTop: 10 }}>
              Type at least 2 characters to search {CMS_DATA.length.toLocaleString()} IPPS hospitals · Inputs will auto-populate with CMS FY 2026 data
            </div>
          )}
        </div>

        {/* ── Live penalty banner ── */}
        <div style={{ background: "#FFFFFF", border: `1px solid ${penaltyColor}44`, borderRadius: 10, padding: "18px 22px", marginBottom: 18, display: "flex", flexWrap: "wrap", gap: 20, alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 10, color: "#6B6B80", textTransform: "uppercase", letterSpacing: "0.12em", marginBottom: 5 }}>Calculated Annual Penalty</div>
            <div className="penalty-big" style={{ color: penaltyColor }}>{fmt$(calc.penaltyDollars)}</div>
            {selectedHosp && cmsPenalty != null && (
              <div style={{ fontSize: 10, color: "#6B6B80", marginTop: 4 }}>
                vs CMS estimate: {fmt$(cmsPenalty)}
                {" "}
                <span style={{ color: Math.abs(calc.penaltyDollars - cmsPenalty) / (cmsPenalty || 1) < 0.05 ? "#16A34A" : "#D97706" }}>
                  ({Math.abs(calc.penaltyDollars - cmsPenalty) / (cmsPenalty || 1) < 0.05 ? "✓ within 5%" : "⚠ differs"})
                </span>
              </div>
            )}
          </div>
          <div style={{ flex: 1, display: "flex", flexWrap: "wrap", gap: 18 }}>
            <div>
              <div style={{ fontSize: 10, color: "#6B6B80", marginBottom: 3 }}>Payment Adj. Factor</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: "#1A1A2A" }}>{fmtNum(calc.paf, 4)}</div>
              {selectedHosp && <div style={{ fontSize: 9, color: "#16A34A" }}>CMS: {selectedHosp.paf != null ? selectedHosp.paf.toFixed(4) : "—"}</div>}
            </div>
            <div>
              <div style={{ fontSize: 10, color: "#6B6B80", marginBottom: 3 }}>Penalty Rate</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: penaltyColor }}>{fmtPct(calc.penaltyRate, 2)}</div>
              {calc.capped && <div style={{ fontSize: 9, color: "#D97706" }}>⚠ Capped at 3% max</div>}
            </div>
            <div>
              <div style={{ fontSize: 10, color: "#6B6B80", marginBottom: 3 }}>Peer Group</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: "#1A1A2A" }}>
                {effectivePeerGroup ? `Group ${effectivePeerGroup.group}` : "—"}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: "#6B6B80", marginBottom: 3 }}>Conditions Penalized</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: "#1A1A2A" }}>
                {calc.condDetail.filter(c => !c.skip && c.condExcessRatio > 0).length} / {calc.condDetail.filter(c => !c.skip).length}
              </div>
            </div>
          </div>
        </div>

        {/* ── Penalty distribution histogram ── */}
        <PenaltyHistogram penaltyRate={calc.penaltyRate} penaltyColor={penaltyColor} />

        {/* ── Tabs ── */}
        <div style={{ borderBottom: "1px solid #E2E0DC", marginBottom: 16, display: "flex" }}>
          {[["inputs","📋 Inputs"],["walkthrough","🔢 Step-by-Step"],["formulas","📐 Formulas"],["evidence","📚 Evidence"]].map(([k,l]) => (
            <button key={k} className={`tab ${activeTab===k?"active":""}`} onClick={() => setActiveTab(k)}>{l}</button>
          ))}
        </div>

        {/* ══════════════════════════ INPUTS TAB ══════════════════════════ */}
        {activeTab === "inputs" && (
          <div>
            <div className="card">
              <div className="card-title">Hospital-Level Parameters</div>
              <div className="g3">
                <div>
                  <label>Total Base Operating DRG Payments ($)
                    <Tip text="Sum of all base operating DRG payments for ALL Medicare FFS discharges in the application FY. Estimated from IPPS impact file (CASETA42 × $8,500 avg national rate)." />
                  </label>
                  <input type="number" value={totalDrgPayments} onChange={e => setTotalDrgPayments(e.target.value)} placeholder="e.g. 32,000,000" />
                  {selectedHosp && <div style={{ fontSize: 9, color: "#6B6B80", marginTop: 3 }}>
                    <span className="est-badge">ESTIMATED</span> from IPPS CASETA42 × $8,500
                  </div>}
                </div>
                <div>
                  <label>Neutrality Modifier <Tip text="CMS-published value equating peer-group to non-peer-group methodology savings. From HRRP Supplemental File." /></label>
                  <input type="number" step="0.0001" value={neutralityModifier} onChange={e => setNeutralityModifier(e.target.value)} />
                  {selectedHosp && <div style={{ fontSize: 9, color: "#16A34A", marginTop: 3 }}><span className="cms-badge">CMS</span> HRRP Supplemental File</div>}
                </div>
                <div>
                  <label>Dual-Eligible Proportion <Tip text="From HRRP Supplemental File. Used to assign peer group." /></label>
                  <input type="number" step="0.0001" value={dualProportion} onChange={e => { setDualProportion(e.target.value); setManualPeerGroup(null); }} placeholder="e.g. 0.1819" />
                  {selectedHosp && <div style={{ fontSize: 9, color: "#16A34A", marginTop: 3 }}><span className="cms-badge">CMS</span> HRRP Supplemental File</div>}
                </div>
              </div>
              <div style={{ marginTop: 12, display: "flex", gap: 8, alignItems: "center" }}>
                <div style={{ fontSize: 10, color: "#6B6B80" }}>Peer Group Override: <Tip text="CMS assigns peer groups by dual-eligible proportion. A hospital may warrant an override if CMS corrected a miscoded dual proportion after the supplemental file was published, if the hospital is appealing its peer group assignment, or if you are modeling a scenario under a different dual proportion than what CMS recorded." /></div>
                {[1,2,3,4,5].map(n => (
                  <button key={n} onClick={() => setManualPeerGroup(manualPeerGroup===n ? null : n)}
                    style={{ background: (manualPeerGroup || effectivePeerGroup?.group) === n ? "#EFF6FF" : "#FFFFFF", border: `1px solid ${(manualPeerGroup || effectivePeerGroup?.group) === n ? "#E91E8C" : "#D8D6D2"}`, color: (manualPeerGroup || effectivePeerGroup?.group) === n ? "#E91E8C" : "#6B6B80", padding: "3px 10px", borderRadius: 4, cursor: "pointer", fontSize: 11, fontFamily: "inherit" }}>
                    {n}
                  </button>
                ))}
                {effectivePeerGroup && <span style={{ fontSize: 10, color: "#6B6B80" }}>→ {effectivePeerGroup.label}</span>}
              </div>
            </div>

            <div className="card">
              <div className="card-title">Condition-Level Inputs — 6 HRRP Measures</div>
              <div className="cond-header-grid">
                <div className="cond-hdr">Condition</div>
                <div className="cond-hdr">ERR <Tip text="Excess Readmission Ratio. From HRRP Supplemental or CSV." /></div>
                <div className="cond-hdr">Peer Median <Tip text="Peer-group median ERR for this condition. Same for all hospitals in the same peer group." /></div>
                <div className="cond-hdr">DRG Ratio <Tip text="Condition DRG payments ÷ total DRG payments. Used directly in the PAF formula instead of admissions × avg DRG." /></div>
                <div className="cond-hdr">Discharges <Tip text="# index admissions. Minimum 25 required to contribute to penalty." /></div>
                <div className="cond-hdr">Include</div>
              </div>
              {CONDITIONS_META.map(cm => {
                const inp = conditions[cm.key];
                const isCms = inp.source === "cms";
                const dis = parseFloat(inp.discharges);
                const belowThreshold = !isNaN(dis) && dis < 25;
                const isOpen = !!whatIfOpen[cm.key];
                const wi = whatIf[cm.key];
                // Approximate per-intervention marginal penalty impact (linear; exact below the 3% cap)
                const errVal   = parseFloat(inp.err) || 0;
                const peerMed  = parseFloat(inp.peerMedian) || 0;
                const drgRatio = parseFloat(inp.drgRatio) || 0;
                const nmVal    = parseFloat(neutralityModifier) || 1;
                const totalPay = parseFloat(totalDrgPayments) || 0;
                const baseContrib = drgRatio * Math.max(Math.max(errVal, 1.0) - peerMed, 0) * nmVal * totalPay;
                const impactOf = (type, extra = 0) => {
                  if (!inp.included || !errVal || !peerMed || !drgRatio || !totalPay) return null;
                  let e = errVal;
                  if (type === "cdi" || extra === "cdi")    e *= (1 - wi.cdi.errPct / 100);
                  if (type === "postdc" || extra === "postdc") e *= (1 - wi.postdc.errPct / 100);
                  return baseContrib - drgRatio * Math.max(Math.max(e, 1.0) - peerMed, 0) * nmVal * totalPay;
                };
                return (
                  <div key={cm.key}>
                    <div className="cond-grid" style={{ borderBottom: isOpen ? "none" : undefined }}>
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: inp.included ? "#1A1A2A" : "#4a5568" }}>{cm.label}</div>
                        <div style={{ fontSize: 9, color: "#6B6B80" }}>{cm.full}</div>
                        {isCms && <span className="cms-badge" style={{ marginTop: 2, display: "inline-block" }}>CMS</span>}
                        <button
                          onClick={() => setWhatIfOpen(p => ({ ...p, [cm.key]: !p[cm.key] }))}
                          style={{ marginTop: 5, display: "inline-block", fontSize: 9, background: isOpen ? "#EFF6FF" : "transparent", border: `1px solid ${isOpen ? "#BFDBFE" : "#E2E0DC"}`, color: isOpen ? "#E91E8C" : "#4a5568", borderRadius: 3, padding: "2px 7px", cursor: "pointer", fontFamily: "inherit" }}
                        >
                          {isOpen ? "▲ what-if" : "▼ what-if"}
                        </button>
                      </div>
                      <input type="number" step="0.0001" value={inp.err} onChange={e => updateCond(cm.key, "err", e.target.value)} placeholder="e.g. 1.023" disabled={!inp.included} />
                      <input type="number" step="0.0001" value={inp.peerMedian} onChange={e => updateCond(cm.key, "peerMedian", e.target.value)} placeholder="e.g. 0.992" disabled={!inp.included} />
                      <input type="number" step="0.000001" value={inp.drgRatio} onChange={e => updateCond(cm.key, "drgRatio", e.target.value)} placeholder="e.g. 0.0384" disabled={!inp.included} />
                      <input type="number" value={inp.discharges} onChange={e => updateCond(cm.key, "discharges", e.target.value)} placeholder="e.g. 653" disabled={!inp.included} />
                      <label className="toggle">
                        <input type="checkbox" checked={inp.included} onChange={e => updateCond(cm.key, "included", e.target.checked)} />
                        <span className="slider" />
                      </label>
                    </div>
                    {isOpen && (
                      <div className="wi-panel">
                        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                          {[
                            { ivKey: "cdi",    label: "CDI / QDI",             badge: "CDI",     badgeCls: "wi-cdi",  lit: CDI_LIT[cm.key]    },
                            { ivKey: "postdc", label: "Post-Discharge",         badge: "POST-DC", badgeCls: "wi-post", lit: POSTDC_LIT[cm.key] },
                          ].map(({ ivKey, label, badge, badgeCls, lit }) => {
                            const iv = wi[ivKey];
                            const impact = impactOf(ivKey);
                            const roi = impact !== null ? impact - iv.cost : null;
                            return (
                              <div key={ivKey} className="wi-card">
                                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                                  <span className={`wi-badge ${badgeCls}`}>{badge}</span>
                                  <span style={{ fontSize: 11, fontWeight: 700, color: "#1A1A2A" }}>{label}</span>
                                  <label className="toggle" style={{ marginLeft: "auto" }}>
                                    <input type="checkbox" checked={iv.enabled} onChange={e => updateWhatIf(cm.key, ivKey, "enabled", e.target.checked)} />
                                    <span className="slider" />
                                  </label>
                                </div>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 8 }}>
                                  <div>
                                    <div style={{ fontSize: 9, color: "#6B6B80", marginBottom: 3 }}>ERR improvement %
                                      <Tip text="Expected reduction in Excess Readmission Ratio from this intervention, based on published literature. Adjust to reflect your facility's anticipated program effectiveness." />
                                    </div>
                                    <input type="number" step="0.1" min="0" max="30" value={iv.errPct}
                                      onChange={e => updateWhatIf(cm.key, ivKey, "errPct", parseFloat(e.target.value) || 0)} />
                                  </div>
                                  <div>
                                    <div style={{ fontSize: 9, color: "#6B6B80", marginBottom: 3 }}>Annual cost ($)
                                      <Tip text="Estimated annual program cost for this condition-specific intervention. CDI costs reflect specialist FTE + overhead; Post-DC reflects care coordinator + program resources." />
                                    </div>
                                    <input type="number" step="1000" min="0" value={iv.cost}
                                      onChange={e => updateWhatIf(cm.key, ivKey, "cost", parseFloat(e.target.value) || 0)} />
                                  </div>
                                </div>
                                {impact !== null ? (
                                  <div style={{ background: "#F7F6F4", borderRadius: 4, padding: "7px 9px", marginBottom: 7 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, marginBottom: 3 }}>
                                      <span style={{ color: "#6B6B80" }}>Est. penalty reduction</span>
                                      <span style={{ color: impact > 0 ? "#16A34A" : "#6B6B80", fontWeight: 700 }}>{fmt$(impact)}</span>
                                    </div>
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10 }}>
                                      <span style={{ color: "#6B6B80" }}>Net ROI</span>
                                      <span style={{ color: roi > 0 ? "#16A34A" : "#DC2626", fontWeight: 700 }}>
                                        {roi >= 0 ? "+" : ""}{fmt$(roi)}
                                      </span>
                                    </div>
                                  </div>
                                ) : (
                                  <div style={{ fontSize: 9, color: "#4a5568", marginBottom: 7 }}>
                                    Enter ERR, peer median, DRG ratio, and total DRG payments to see impact.
                                  </div>
                                )}
                                <div style={{ fontSize: 8, color: "#4a5568", lineHeight: 1.5 }}>
                                  Lit: {lit.note}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              <div className="warn">
                ⚠ Toggle off any condition where the hospital has &lt;25 eligible discharges or CMS returned "." (not applicable).
                Conditions pre-populated from CMS data are auto-toggled based on CMS penalty indicator.
              </div>
            </div>

            {/* ── What-If Scenario Summary ── */}
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: whatIfCalc ? 16 : 8 }}>
                <div>
                  <div className="card-title" style={{ marginBottom: 2 }}>What-If Scenario ROI</div>
                  <div style={{ fontSize: 10, color: "#6B6B80" }}>Model CDI/QDI and post-discharge interventions per condition.</div>
                </div>
                <button
                  onClick={optimizeROI}
                  disabled={!parseFloat(totalDrgPayments)}
                  style={{ background: parseFloat(totalDrgPayments) ? "#EFF6FF" : "#111827", border: `1px solid ${parseFloat(totalDrgPayments) ? "#E91E8C" : "#E2E0DC"}`, color: parseFloat(totalDrgPayments) ? "#E91E8C" : "#4a5568", padding: "7px 16px", borderRadius: 5, cursor: parseFloat(totalDrgPayments) ? "pointer" : "not-allowed", fontSize: 11, fontFamily: "inherit", fontWeight: 700, whiteSpace: "nowrap" }}
                >
                  ⚡ Optimize ROI
                </button>
              </div>

              {!whatIfCalc && (
                <div style={{ fontSize: 11, color: "#4a5568", lineHeight: 1.7 }}>
                  No interventions active. Click <strong style={{ color: "#E91E8C" }}>⚡ Optimize ROI</strong> to auto-select
                  the highest-return combination across all conditions, or expand a condition above using <strong style={{ color: "#E91E8C" }}>▼ what-if</strong> to toggle individually.
                  {!parseFloat(totalDrgPayments) && <div style={{ color: "#D97706", marginTop: 6 }}>⚠ Enter Total Base DRG Payments above to enable optimization.</div>}
                </div>
              )}

              {whatIfCalc && (
                <div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginBottom: 14 }}>
                    {[
                      ["Current Penalty",      fmt$(calc.penaltyDollars),         penaltyColor],
                      ["Projected Penalty",    fmt$(whatIfCalc.penaltyDollars),   whatIfCalc.penaltyRate === 0 ? "#16A34A" : whatIfCalc.penaltyRate >= 0.02 ? "#DC2626" : "#D97706"],
                      ["Penalty Reduction",    fmt$(whatIfCalc.penaltyReduction), whatIfCalc.penaltyReduction >= 0 ? "#16A34A" : "#DC2626"],
                      ["Intervention Cost",    fmt$(whatIfCalc.totalCost),        "#1A1A2A"],
                    ].map(([label, val, color]) => (
                      <div key={label} style={{ background: "#FFFFFF", border: "1px solid #E2E0DC", borderRadius: 6, padding: "10px 12px" }}>
                        <div style={{ fontSize: 9, color: "#6B6B80", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>{label}</div>
                        <div style={{ fontSize: 18, fontWeight: 700, color }}>{val}</div>
                      </div>
                    ))}
                  </div>

                  <div style={{ background: "#F7F6F4", border: `1px solid ${whatIfCalc.netRoi >= 0 ? "#166534" : "#FECACA"}`, borderRadius: 6, padding: "10px 16px", marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontSize: 10, color: "#6B6B80", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 2 }}>Net ROI</div>
                      <div style={{ fontSize: 9, color: "#4a5568" }}>Penalty reduction − intervention costs</div>
                    </div>
                    <div style={{ fontSize: 28, fontWeight: 700, color: whatIfCalc.netRoi >= 0 ? "#16A34A" : "#DC2626" }}>
                      {whatIfCalc.netRoi >= 0 ? "+" : ""}{fmt$(whatIfCalc.netRoi)}
                    </div>
                  </div>

                  <div style={{ fontSize: 10, color: "#6B6B80", marginBottom: 8 }}>Active interventions:</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {CONDITIONS_META.flatMap(cm => {
                      const wi = whatIf[cm.key];
                      const items = [];
                      if (wi.cdi.enabled)    items.push(<span key={`${cm.key}-cdi`}    className="wi-badge wi-cdi"  style={{ fontSize: 10 }}>{cm.label} CDI — {fmt$(wi.cdi.cost)}/yr</span>);
                      if (wi.postdc.enabled) items.push(<span key={`${cm.key}-postdc`} className="wi-badge wi-post" style={{ fontSize: 10 }}>{cm.label} Post-DC — {fmt$(wi.postdc.cost)}/yr</span>);
                      return items;
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ══════════════════════════ WALKTHROUGH TAB ══════════════════════════ */}
        {activeTab === "walkthrough" && (
          <div className="card">
            <div className="card-title">Step-by-Step Calculation</div>
            {selectedHosp && (
              <div style={{ background: "#F7F6F4", border: "1px solid #E2E0DC", borderRadius: 6, padding: "10px 14px", marginBottom: 18, fontSize: 11, color: "#6B6B80" }}>
                Hospital: <span style={{ color: "#1A1A2A", fontWeight: 700 }}>{selectedHosp.name}</span> · CCN: {selectedHosp.ccn} · CMS PAF: <span style={{ color: "#16A34A" }}>{selectedHosp.paf?.toFixed(4)}</span>
              </div>
            )}

            <div className="step-row">
              <div className="step-num">1</div>
              <div>
                <div className="step-label">Dual-Eligible Proportion → Peer Group</div>
                <div className="step-detail">Dual proportion: <span style={{ color: "#E91E8C" }}>{dualProportion || "?"}</span> → <span style={{ color: "#E91E8C" }}>{effectivePeerGroup ? `Peer Group ${effectivePeerGroup.group}` : "Not set"}</span></div>
                <div className="step-value">Neutrality Modifier: {neutralityModifier || "?"}</div>
              </div>
            </div>

            <div className="step-row">
              <div className="step-num">2</div>
              <div style={{ flex: 1 }}>
                <div className="step-label">Per-Condition Excess Ratio</div>
                <div className="step-detail" style={{ marginBottom: 8 }}>
                  Formula: <em style={{ color: "#E91E8C" }}>DRG_Ratio × max(ERR − Peer_Median, 0) × NeutralityModifier</em>
                </div>
                {calc.condDetail.map(c => (
                  <div key={c.key} style={{ background: "#F7F6F4", border: "1px solid #131f30", borderRadius: 5, padding: "9px 12px", marginBottom: 7 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: c.skip ? "#3d4f6b" : "#1A1A2A" }}>{c.label} — {c.full}</span>
                      {c.skip
                        ? <span className="badge" style={{ background: "#EDEDEB", color: "#3d4f6b" }}>{c.incomplete ? "MISSING DATA" : "EXCLUDED"}</span>
                        : <span style={{ fontSize: 13, fontWeight: 700, color: c.condExcessRatio > 0 ? "#DC2626" : "#16A34A" }}>{(c.condExcessRatio * 100).toFixed(4)}%</span>
                      }
                    </div>
                    {!c.skip && (
                      <div style={{ fontSize: 10, color: "#6B6B80", marginTop: 5 }}>
                        ERR: <span style={{ color: "#1A1A2A" }}>{fmtNum(c.err)}</span>
                        {" "} − Peer Median: <span style={{ color: "#1A1A2A" }}>{fmtNum(c.peerMed)}</span>
                        {" "} = Excess: <span style={{ color: c.excessFactor > 0 ? "#DC2626" : "#16A34A" }}>{fmtNum(c.excessFactor)}</span>
                        <br />
                        DRG Ratio: <span style={{ color: "#1A1A2A" }}>{fmtNum(c.drgRatio, 6)}</span>
                        {" "} × NM: <span style={{ color: "#1A1A2A" }}>{fmtNum(calc.nm)}</span>
                        {" "} = <span style={{ color: c.condExcessRatio > 0 ? "#DC2626" : "#16A34A" }}>{(c.condExcessRatio * 100).toFixed(6)}%</span>
                        {calc.totalPay > 0 && <><br />Dollar impact: <span style={{ color: c.condExcessRatio > 0 ? "#DC2626" : "#16A34A" }}>{fmt$(c.condExcessDollars)}</span></>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="step-row">
              <div className="step-num">3</div>
              <div>
                <div className="step-label">Sum Aggregate Excess Ratio</div>
                <div className="step-detail">Sum of all condition excess ratios:</div>
                <div className="step-value">{(calc.aggregateExcessRatio * 100).toFixed(6)}% = {fmt$(calc.aggregateExcessRatio * calc.totalPay)}</div>
              </div>
            </div>

            <div className="step-row">
              <div className="step-num">4</div>
              <div>
                <div className="step-label">Payment Adjustment Factor</div>
                <div className="step-detail">PAF = max(1 − {(calc.aggregateExcessRatio * 100).toFixed(6)}%, 0.97)</div>
                <div className="step-detail">= max({fmtNum(calc.rawPAF, 6)}, 0.97)</div>
                {calc.capped && <div style={{ color: "#D97706", fontSize: 11, marginTop: 3 }}>⚠ Raw PAF {fmtNum(calc.rawPAF, 6)} &lt; 0.97 — capped at floor</div>}
                <div className="step-value">PAF = {fmtNum(calc.paf, 4)}</div>
                {selectedHosp && <div style={{ fontSize: 10, color: "#16A34A" }}>CMS Published: {selectedHosp.paf?.toFixed(4)} {Math.abs(calc.paf - (selectedHosp.paf || 0)) < 0.001 ? "✓ Match" : "⚠ Differs"}</div>}
              </div>
            </div>

            <div className="step-row">
              <div className="step-num">5</div>
              <div>
                <div className="step-label">Total Annual Penalty Dollars</div>
                <div className="step-detail">(1 − {fmtNum(calc.paf, 4)}) × {fmt$(calc.totalPay)}</div>
                <div className="step-detail">= {fmtPct(calc.penaltyRate, 4)} × {fmt$(calc.totalPay)}</div>
                <div style={{ fontSize: 24, fontWeight: 700, color: penaltyColor, marginTop: 8 }}>{fmt$(calc.penaltyDollars)}</div>
              </div>
            </div>

            <div style={{ background: "#F7F6F4", border: "1px solid #E2E0DC", borderRadius: 6, padding: 14 }}>
              {[
                ["Total Base DRG Payments", fmt$(calc.totalPay)],
                ["Aggregate Excess Ratio", (calc.aggregateExcessRatio * 100).toFixed(6) + "%"],
                ["Raw PAF", fmtNum(calc.rawPAF, 6)],
                ["Final PAF (floored at 0.97)", fmtNum(calc.paf, 4)],
                ["Penalty %", fmtPct(calc.penaltyRate, 4)],
                ["Estimated Penalty $", fmt$(calc.penaltyDollars)],
              ].map(([l, v]) => (
                <div className="rrow" key={l}><span className="rlabel">{l}</span><span className="rval">{v}</span></div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════════════════════ FORMULAS TAB ══════════════════════════ */}
        {activeTab === "formulas" && (
          <div className="card">
            <div className="card-title">Regulatory Formulas — 42 CFR §§ 412.152 & 412.154</div>

            {[
              ["1. Aggregate Payments for Excess Readmissions (per 42 CFR § 412.152)",
               `<em>AggExcessRatio</em> = NeutralityModifier × Σ [ DRGRatio_c × max(ERR_c − PeerMedian_c, 0) ]

DRGRatio_c  = Total base DRG payments for condition c ÷ Total base DRG payments (all conditions)
ERR_c       = max(RiskAdj_Actual_c / RiskAdj_Expected_c, 1.0)  [floored at 1.0 per statute]
PeerMedian_c = Median ERR for condition c within the hospital's peer group`],
              ["2. Payment Adjustment Factor (42 CFR § 412.154(c))",
               `<em>PAF</em> = max( 1 − AggExcessRatio, 0.97 )

Floor = 0.97  →  maximum penalty capped at 3%
PAF = 1.0     →  no penalty (no excess readmissions)`],
              ["3. Per-Discharge Payment Adjustment",
               `<em>AdjPayment_i</em> = BaseDRGPayment_i × PAF
<em>Penalty_i</em>     = BaseDRGPayment_i × (1 − PAF)

Applied to EVERY Medicare FFS base operating DRG discharge during the full FY`],
              ["4. Total Annual Penalty Estimate",
               `<em>PenaltyDollars</em> = (1 − PAF) × TotalBaseDRGPayments

TotalBaseDRGPayments = Wage-adjusted DRG operating payment + new technology add-ons
Excludes: IME, DSH, outlier, low-volume payments`],
            ].map(([title, body]) => (
              <div key={title} style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#1A1A2A" }}>{title}</div>
                <div className="formula-block" dangerouslySetInnerHTML={{ __html: body.replace(/\n/g, "<br/>") }} />
              </div>
            ))}

            <div style={{ background: "#F7F6F4", border: "1px solid #E2E0DC", borderRadius: 6, padding: 13, fontSize: 10, color: "#6B6B80", lineHeight: 1.9, marginTop: 8 }}>
              <strong style={{ color: "#E91E8C" }}>Data Sources in This Tool:</strong><br />
              <span className="cms-badge">CMS</span> ERR, Peer Median ERR, DRG Ratio, Neutrality Modifier, Dual Proportion, Peer Group, PAF — from <em>FY2026_HRRP_Supplemental_File.xlsx</em><br />
              <span className="cms-badge">CMS</span> Facility names, states — from <em>FY_2026_Hospital_Readmissions_Reduction_Program_Hospital.csv</em><br />
              <span className="est-badge">EST</span> Total Base DRG Payments — estimated from IPPS Impact File (CASETA42 × $8,500 avg national rate)<br /><br />
              <strong style={{ color: "#E91E8C" }}>Key Notes:</strong><br />
              · Performance period: July 1, 2021 – June 30, 2024<br />
              · Application year: October 1, 2025 – September 30, 2026<br />
              · Peer grouping per 21st Century Cures Act (FY 2019+)<br />
              · Minimum 25 index admissions per condition for inclusion<br />
              · Penalty applies to ALL Medicare FFS base DRG payments, not just the 6 conditions
            </div>
          </div>
        )}

        {/* ══════════════════════════ EVIDENCE TAB ══════════════════════════ */}
        {activeTab === "evidence" && <EvidenceTab />}
      </div>
    </div>
  );
}
