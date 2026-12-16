/**
 * KPI-Level RAG Engine & Multi-Project / Multi-Site Roll-Up Helper
 * Aligned verbatim with Suzanna's 6-tab Executive Benefits Scorecard (all 6 workbook bugs fixed):
 *  - Fixed #REF! Storage Reduction (3.90 -> 3.31 GB, -15.1%, Amber) under B3 & B9
 *  - Fixed #NAME? on B9 Cost Savings ("Dollar Savings Not Quantified")
 *  - Cleaned stray "*:<>?/\|" characters on Folder Architecture title
 *  - Added Purview Retention & Sensitivity Labelling (0% labelled, 205 files, Red) under B2
 *  - Unquantified & N/A KPIs displayed separately as Grey and EXCLUDED from Green/Amber/Red %
 *  - Site Auto-RAG: >= 75% Green -> "Green", 50%–74% -> "Amber", < 50% -> "Red" (+ Benefits Owner Override)
 */

export const DEFAULT_TECHNICAL_AUDIT_ROWS = [
  {
    key: "folders",
    metric: "Improved Folder Architecture (Total Folders)",
    baseline: 541,
    current: 44,
    variance: "-91.9%",
    target: "Significant reduction (>= 80%)",
    finding: "Navigation hierarchy collapsed from 8 levels to 2; zero path length errors."
  },
  {
    key: "depth",
    metric: "Maximum Folder Depth",
    baseline: 8,
    current: 2,
    variance: "-75.0%",
    target: "<= 3 levels",
    finding: "Achieved optimal flat modern SharePoint structure."
  },
  {
    key: "rot",
    metric: "ROT Files (Redundant, Obsolete, Trivial)",
    baseline: 2175,
    current: 1300,
    variance: "-40.2%",
    target: "50% reduction",
    finding: "1,300 files remain in shared storage; secondary archiving phase in progress."
  },
  {
    key: "versionTokens",
    metric: "Version-Token Filenames ('v2/final/draft')",
    baseline: 468,
    current: 607,
    variance: "+29.7%",
    target: "0% growth",
    finding:
      "Habitual naming under watch; OneDrive sync coaching clinics scheduled to stop manual uploads."
  },
  {
    key: "duplicates",
    metric: "Duplicate File Sprawl",
    baseline: 117,
    current: 49,
    variance: "-58.1%",
    target: "Substantial reduction (>= 50%)",
    finding: "Duplicate information footprint reduced by more than half."
  },
  {
    key: "genericNames",
    metric: "Generic / Ambiguous Filenames",
    baseline: 347,
    current: 41,
    variance: "-88.2%",
    target: "< 50 files",
    finding: "High findability; document titles now conform to naming standard."
  },
  {
    key: "everyoneGrants",
    metric: "'Everyone' Open Sharing Grants (SP Only)",
    baseline: 0,
    current: 0,
    variance: "0 grants",
    target: "0 grants",
    finding: "Strict boundary maintained; zero unintended external access grants."
  },
  {
    key: "brokenInheritance",
    metric: "Folders with Broken Inheritance (SP Only)",
    baseline: 0,
    current: 0,
    variance: "0 exceptions",
    target: "0 exceptions",
    finding: "Clean site-level permission inheritance preventing privilege drift."
  },
  {
    key: "storage",
    metric: "Storage Footprint Reduction (GB)",
    baseline: "3.90 GB",
    current: "3.31 GB",
    variance: "-15.1%",
    target: "20% reduction",
    finding: "Storage reduced by 0.59 GB (-15.1%); secondary cleanup ongoing toward 20% target."
  },
  {
    key: "purview",
    metric: "Purview Retention & Sensitivity Labelling",
    baseline: "0%",
    current: "0% (205 unlabelled)",
    variance: "0% labelled",
    target: ">= 90% labelled",
    finding:
      "205 potentially sensitive files remain unlabelled; Project 1 Purview auto-labelling pilot active."
  },
  {
    key: "metadataAdded",
    metric: "New Metadata Added to Files (SP Only)",
    baseline: 0,
    current: 0,
    variance: "Baseline tracked",
    target: "Metadata taxonomy adopted",
    finding: "Site owner rated metadata confidence 5.0/5; ongoing library tagging monitored."
  }
];

export const DEFAULT_SURVEY_QUESTIONS = [
  {
    id: "SQ-1",
    domain: "Site ownership",
    question: "I feel confident managing access and permissions for the SharePoint site.",
    benefitLink: "B2; B8",
    siteOwnerScore: 4,
    siteMemberScore: "-",
    meanScore: 4.0,
    floorStatus: "On Target",
    source: "MS Forms"
  },
  {
    id: "SQ-2",
    domain: "Site ownership",
    question: "I feel confident maintaining the site's document organization and metadata.",
    benefitLink: "B7; B8",
    siteOwnerScore: 5,
    siteMemberScore: "-",
    meanScore: 5.0,
    floorStatus: "Above Target",
    source: "MS Forms"
  },
  {
    id: "SQ-3",
    domain: "Support confidence",
    question: "I know where to go for help when I cannot resolve a SharePoint issue myself.",
    benefitLink: "B3; B8",
    siteOwnerScore: 4,
    siteMemberScore: "-",
    meanScore: 4.0,
    floorStatus: "On Target",
    source: "MS Forms"
  },
  {
    id: "SQ-4",
    domain: "Findability",
    question: "It is easier to find the documents and information I need.",
    benefitLink: "B5",
    siteOwnerScore: 3,
    siteMemberScore: 4,
    meanScore: 3.5,
    floorStatus: "Above Floor (3.0)",
    source: "MS Forms"
  },
  {
    id: "SQ-5",
    domain: "Storage clarity",
    question: "It is clear to me where documents should be stored.",
    benefitLink: "B7; B8",
    siteOwnerScore: 5,
    siteMemberScore: 4,
    meanScore: 4.5,
    floorStatus: "Above Target",
    source: "MS Forms"
  },
  {
    id: "SQ-6",
    domain: "Organization",
    question: "Documents are better organized than they were before.",
    benefitLink: "B7",
    siteOwnerScore: 3,
    siteMemberScore: 4,
    meanScore: 3.5,
    floorStatus: "Above Floor (3.0)",
    source: "MS Forms"
  },
  {
    id: "SQ-7",
    domain: "Metadata effectiveness",
    question: "Using metadata makes it easier to organize and find documents.",
    benefitLink: "B5; B7",
    siteOwnerScore: 4,
    siteMemberScore: 4,
    meanScore: 4.0,
    floorStatus: "On Target",
    source: "MS Forms"
  },
  {
    id: "SQ-8",
    domain: "Version control",
    question: "It is easier to identify and work with the correct version of a document.",
    benefitLink: "B1; B5",
    siteOwnerScore: 5,
    siteMemberScore: 4,
    meanScore: 4.5,
    floorStatus: "Above Target",
    source: "MS Forms"
  },
  {
    id: "SQ-9",
    domain: "Collaboration",
    question: "It is easier to share and collaborate on documents with others.",
    benefitLink: "B1; B6",
    siteOwnerScore: 4,
    siteMemberScore: 4,
    meanScore: 4.0,
    floorStatus: "On Target",
    source: "MS Forms"
  },
  {
    id: "SQ-10",
    domain: "Secure access",
    question: "I am confident that sensitive information is only accessible to the right people.",
    benefitLink: "B2",
    siteOwnerScore: 5,
    siteMemberScore: 4,
    meanScore: 4.5,
    floorStatus: "Above Target",
    source: "MS Forms"
  },
  {
    id: "SQ-11",
    domain: "Remote work",
    question:
      "The new SharePoint site has made my day-to-day work easier both in-office and while working off-site.",
    benefitLink: "B4; B6",
    siteOwnerScore: 3,
    siteMemberScore: 4,
    meanScore: 3.5,
    floorStatus: "Above Floor (3.0)",
    source: "MS Forms"
  },
  {
    id: "SQ-12",
    domain: "Communications",
    question: "I received the information I needed at the right time during the transition.",
    benefitLink: "B8",
    siteOwnerScore: 4,
    siteMemberScore: 4,
    meanScore: 4.0,
    floorStatus: "On Target",
    source: "MS Forms"
  },
  {
    id: "SQ-13",
    domain: "Training",
    question: "The training prepared me to use the new SharePoint site effectively.",
    benefitLink: "B8",
    siteOwnerScore: 5,
    siteMemberScore: 4,
    meanScore: 4.5,
    floorStatus: "Above Target",
    source: "MS Forms"
  },
  {
    id: "SQ-14",
    domain: "Support",
    question: "I knew where to go for help or support when I needed it.",
    benefitLink: "B3; B8",
    siteOwnerScore: 5,
    siteMemberScore: 4,
    meanScore: 4.5,
    floorStatus: "Above Target",
    source: "MS Forms"
  },
  {
    id: "SQ-15",
    domain: "Engagement",
    question: "I had opportunities to provide input during the design through to transition.",
    benefitLink: "B8",
    siteOwnerScore: 5,
    siteMemberScore: 4,
    meanScore: 4.5,
    floorStatus: "Above Target",
    source: "MS Forms"
  },
  {
    id: "SQ-16",
    domain: "Client needs",
    question: "The project team understood our department's needs and concerns.",
    benefitLink: "B8",
    siteOwnerScore: 5,
    siteMemberScore: 4,
    meanScore: 4.5,
    floorStatus: "Above Target",
    source: "MS Forms"
  }
];

const mkSurveyKpi = (kpiId, name, description, actualValue, finding, ragStatus) => ({
  kpiId,
  name,
  description,
  category: "Survey",
  source: "Survey Results",
  baseline: "n/a",
  actualValue,
  variance: "n/a",
  thresholdRule: "Floor 3.0 / Target 4.0",
  finding,
  mappingBasis: "Survey 'Benefit Link' column",
  ragBasis: "Section 5 - Survey Question Mean: Green >= 4.0, Amber 3.0-3.9, Red < 3.0",
  ragStatus
});

export const DEFAULT_DRIVER_KPIS = {
  B1: [
    {
      kpiId: "B1-K1",
      name: "ROT Files (Redundant, Obsolete, Trivial)",
      description:
        "Cutting ROT by 40.2% (2,175 to 1,300) removes clutter so teams spend less time searching and more time collaborating. The 50% target is not yet met, so the gain is real but partial.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "2,175",
      actualValue: "1,300",
      variance: "-40.2%",
      thresholdRule: "50% reduction",
      finding: "1,300 files remain in shared storage; secondary archiving phase in progress.",
      mappingBasis: "Cited in Benefits Scorecard evidence",
      ragBasis: "Row target (50% reduction): Green = met, Amber = improving, Red = no progress",
      ragStatus: "Amber"
    },
    mkSurveyKpi(
      "B1-K2",
      "It is easier to identify and work with the correct version of a document.",
      "A 4.5/5 score shows staff now work from one trusted file, cutting rework and the risk of acting on outdated content.",
      "4.5",
      "Above Target",
      "Green"
    ),
    mkSurveyKpi(
      "B1-K3",
      "It is easier to share and collaborate on documents with others.",
      "A 4.0/5 score (on target) shows the platform is removing the friction of emailing attachments and reconciling edits.",
      "4.0",
      "On Target",
      "Green"
    ),
    {
      kpiId: "B1-K4",
      name: "Version-Token Filenames ('v2/final/draft')",
      description:
        "Growth from 468 to 607 (+29.7%) recreates multiple-copy confusion; OneDrive sync coaching is planned to stop manual uploads.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "468",
      actualValue: "607",
      variance: "+29.7%",
      thresholdRule: "0% growth",
      finding: "Habitual naming under watch; OneDrive sync coaching clinics scheduled.",
      mappingBasis: "Inferred: version control (Benefits Map B1 KPI)",
      ragBasis: "Row target (0% growth): Green = no growth, Red = growth",
      ragStatus: "Red"
    },
    {
      kpiId: "B1-K5",
      name: "Duplicate File Sprawl",
      description:
        "A 58.1% reduction (117 to 49) shrinks competing-version risk and shows work is converging on one shared copy.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "117",
      actualValue: "49",
      variance: "-58.1%",
      thresholdRule: "Reduction >= 50%",
      finding: "Duplicate information footprint reduced by more than half.",
      mappingBasis: "Benefits Map B1 KPI: reduction in duplicate copies",
      ragBasis: "Section 5 - Duplicate File Hygiene: Green >= 50%, Amber 25-49%, Red < 25%",
      ragStatus: "Green"
    }
  ],
  B2: [
    {
      kpiId: "B2-K1",
      name: "'Everyone' Open Sharing Grants (SP Only)",
      description:
        "Zero open sharing grants shows the access boundary is intact, protecting confidentiality from day one.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "0",
      actualValue: "0",
      variance: "0 grants",
      thresholdRule: "0 grants",
      finding: "Strict boundary maintained; zero unintended external access grants.",
      mappingBasis: "Cited in Benefits Scorecard evidence",
      ragBasis: "Section 5 - Open Access Grants: Green = 0, Amber 1-5, Red > 5",
      ragStatus: "Green"
    },
    {
      kpiId: "B2-K2",
      name: "Folders with Broken Inheritance (SP Only)",
      description:
        "Zero exceptions means access is inherited cleanly from the site, simple to audit and free of privilege drift.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "0",
      actualValue: "0",
      variance: "0 exceptions",
      thresholdRule: "0 exceptions",
      finding: "Clean site-level permission inheritance preventing privilege drift.",
      mappingBasis: "Benefits Map B2 KPI: excess-grant exceptions",
      ragBasis: "Open Access Grant thresholds applied: 0 = Green, 1-5 = Amber, > 5 = Red",
      ragStatus: "Green"
    },
    {
      kpiId: "B2-K3",
      name: "Purview Retention & Sensitivity Labelling",
      description:
        "205 potentially sensitive files remain unlabelled (0% labelled); Project 1 Purview auto-labelling pilot is active to close BC FIPPA compliance gap.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "0%",
      actualValue: "0% (205 files)",
      variance: "0% labelled",
      thresholdRule: ">= 90% labelled",
      finding: "Project 1 piloting Purview retain-only auto-labelling across PRM libraries.",
      mappingBasis: "Needs Attention NA-1 & Section 5 Purview Labelling",
      ragBasis: "Section 5 - Purview Labelling: Green >= 90%, Amber 50-89%, Red < 50%",
      ragStatus: "Red"
    },
    mkSurveyKpi(
      "B2-K4",
      "I feel confident managing access and permissions for the SharePoint site.",
      "A 4.0/5 score shows the site owner can manage permissions correctly, lowering human error risk.",
      "4.0",
      "On Target",
      "Green"
    ),
    mkSurveyKpi(
      "B2-K5",
      "I am confident that sensitive information is only accessible to the right people.",
      "A 4.5/5 score indicates staff trust the security model (read alongside the unlabelled-documents gap).",
      "4.5",
      "Above Target",
      "Green"
    )
  ],
  B3: [
    {
      kpiId: "B3-K1",
      name: "Storage Footprint Reduction (GB)",
      description:
        "A 15.1% reduction (3.90 to 3.31 GB) shows simplification is under way, though short of the 20% target so cleanup continues.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "3.90 GB",
      actualValue: "3.31 GB",
      variance: "-15.1%",
      thresholdRule: "20% reduction",
      finding: "Storage reduced by 0.59 GB (-15.1%); secondary cleanup ongoing toward 20% target.",
      mappingBasis: "Cited in Benefits Scorecard evidence",
      ragBasis: "Row target (20% reduction): Green = met, Amber = improving, Red = no progress",
      ragStatus: "Amber"
    },
    mkSurveyKpi(
      "B3-K2",
      "I know where to go for help when I cannot resolve a SharePoint issue myself.",
      "A 4.0/5 score shows the site owner knows the support path, reducing misdirected IT tickets.",
      "4.0",
      "On Target",
      "Green"
    ),
    mkSurveyKpi(
      "B3-K3",
      "I knew where to go for help or support when I needed it.",
      "A 4.5/5 score shows support channels were visible when needed, reducing unplanned demand on Langara IT.",
      "4.5",
      "Above Target",
      "Green"
    ),
    {
      kpiId: "B3-K4",
      name: "Improved Folder Architecture (Total Folders)",
      description:
        "Collapsing 541 folders (8 levels) to 44 folders (-91.9%, 2 levels) with zero path errors cuts ongoing maintenance load.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "541",
      actualValue: "44",
      variance: "-91.9%",
      thresholdRule: "Reduction >= 80%",
      finding: "Navigation hierarchy collapsed from 8 levels to 2; zero path length errors.",
      mappingBasis: "Audit finding: zero path length errors (Scorecard B3 evidence)",
      ragBasis: "Section 5 - Folder Architecture Hygiene: Green >= 80%, Amber 50-79%, Red < 50%",
      ragStatus: "Green"
    }
  ],
  B4: [
    mkSurveyKpi(
      "B4-K1",
      "The new SharePoint site has made my day-to-day work easier both in-office and while working off-site.",
      "A 3.5/5 score (above floor, below 4.0 target) shows the benefit is partly realized; manual uploads instead of OneDrive sync are the likely limiter.",
      "3.5",
      "Above Floor (3.0)",
      "Amber"
    )
  ],
  B5: [
    {
      kpiId: "B5-K1",
      name: "Version-Token Filenames ('v2/final/draft')",
      description:
        "Rise in version-token filenames (+29.7%) undermines the single source of truth that reliable decisions depend on.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "468",
      actualValue: "607",
      variance: "+29.7%",
      thresholdRule: "0% growth",
      finding: "Habitual naming under watch; OneDrive sync coaching clinics scheduled.",
      mappingBasis: "Inferred: OneDrive sync coaching / manual uploads",
      ragBasis: "Row target (0% growth): Green = no growth, Red = growth",
      ragStatus: "Red"
    },
    {
      kpiId: "B5-K2",
      name: "Improved Folder Architecture (Total Folders)",
      description:
        "With 541 folders cut to 44, information sits in fewer predictable places so decision makers reach evidence faster.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "541",
      actualValue: "44",
      variance: "-91.9%",
      thresholdRule: "Reduction >= 80%",
      finding: "Navigation hierarchy collapsed from 8 levels to 2; zero path length errors.",
      mappingBasis: "Cited in Benefits Scorecard evidence",
      ragBasis: "Section 5 - Folder Architecture Hygiene: Green >= 80%, Amber 50-79%, Red < 50%",
      ragStatus: "Green"
    },
    {
      kpiId: "B5-K3",
      name: "Maximum Folder Depth",
      description:
        "Reducing depth from 8 to 2 levels (target <= 3) makes records quick to locate and shortens time from question to evidence.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "8",
      actualValue: "2",
      variance: "-75.0%",
      thresholdRule: "<= 3 levels",
      finding: "Achieved optimal flat modern SharePoint structure.",
      mappingBasis: "Cited in Benefits Scorecard evidence",
      ragBasis: "Row target (<= 3 levels): Green = met, Amber = improving, Red = no progress",
      ragStatus: "Green"
    },
    {
      kpiId: "B5-K4",
      name: "Duplicate File Sprawl",
      description:
        "A 58.1% reduction means more analysis and decisions draw on one authoritative copy.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "117",
      actualValue: "49",
      variance: "-58.1%",
      thresholdRule: "Reduction >= 50%",
      finding: "Duplicate information footprint reduced by more than half.",
      mappingBasis: "Cited in Benefits Scorecard evidence",
      ragBasis: "Section 5 - Duplicate File Hygiene: Green >= 50%, Amber 25-49%, Red < 25%",
      ragStatus: "Green"
    },
    mkSurveyKpi(
      "B5-K5",
      "It is easier to find the documents and information I need.",
      "A 3.5/5 score is above floor but below target, so findability has improved but is not yet fully delivering.",
      "3.5",
      "Above Floor (3.0)",
      "Amber"
    ),
    mkSurveyKpi(
      "B5-K6",
      "Using metadata makes it easier to organize and find documents.",
      "A 4.0/5 score is on target; site owner confirmed metadata made finding access-to-information records much easier.",
      "4.0",
      "On Target",
      "Green"
    ),
    mkSurveyKpi(
      "B5-K7",
      "It is easier to identify and work with the correct version of a document.",
      "A 4.5/5 score shows staff trust the content they are working from.",
      "4.5",
      "Above Target",
      "Green"
    )
  ],
  B6: [
    mkSurveyKpi(
      "B6-K1",
      "It is easier to share and collaborate on documents with others.",
      "A 4.0/5 score shows hand-offs and reviews in a shared space are simpler, removing email-attachment loops.",
      "4.0",
      "On Target",
      "Green"
    ),
    mkSurveyKpi(
      "B6-K2",
      "The new SharePoint site has made my day-to-day work easier both in-office and while working off-site.",
      "A 3.5/5 score says daily work is easier but not yet at target; workflow transition is still under way.",
      "3.5",
      "Above Floor (3.0)",
      "Amber"
    )
  ],
  B7: [
    {
      kpiId: "B7-K1",
      name: "Generic / Ambiguous Filenames",
      description:
        "Generic filenames fell 88.2% (347 to 41, inside the < 50 target), showing the naming standard is being applied.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "347",
      actualValue: "41",
      variance: "-88.2%",
      thresholdRule: "< 50 files",
      finding: "High findability; document titles now conform to naming standard.",
      mappingBasis: "Cited in Benefits Scorecard evidence",
      ragBasis: "Row target (< 50 files): Green = met, Amber = improving, Red = no progress",
      ragStatus: "Green"
    },
    mkSurveyKpi(
      "B7-K2",
      "I feel confident maintaining the site's document organization and metadata.",
      "A 5.0/5 score shows the site owner can sustain the organization and metadata standard after handover.",
      "5.0",
      "Above Target",
      "Green"
    ),
    mkSurveyKpi(
      "B7-K3",
      "It is clear to me where documents should be stored.",
      "A 4.5/5 score shows staff understand the filing rules, stopping drift back to ad hoc structures.",
      "4.5",
      "Above Target",
      "Green"
    ),
    mkSurveyKpi(
      "B7-K4",
      "Documents are better organized than they were before.",
      "At 3.5/5 users see improvement, but consistency is not yet at target so standards need reinforcing.",
      "3.5",
      "Above Floor (3.0)",
      "Amber"
    ),
    {
      kpiId: "B7-K5",
      name: "Maximum Folder Depth",
      description:
        "Reaching 2 levels (from 8) shows the <= 3 levels convention is applied consistently across libraries.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "8",
      actualValue: "2",
      variance: "-75.0%",
      thresholdRule: "<= 3 levels",
      finding: "Achieved optimal flat modern SharePoint structure.",
      mappingBasis: "Inferred: IA / path conventions (Benefits Map B7 KPI)",
      ragBasis: "Row target (<= 3 levels): Green = met, Amber = improving, Red = no progress",
      ragStatus: "Green"
    },
    mkSurveyKpi(
      "B7-K6",
      "Using metadata makes it easier to organize and find documents.",
      "A 4.0/5 score (on target) shows staff apply and benefit from consistent tagging instead of personal folder schemes.",
      "4.0",
      "On Target",
      "Green"
    )
  ],
  B8: [
    mkSurveyKpi(
      "B8-K1",
      "I received the information I needed at the right time during the transition.",
      "A 4.0/5 score shows transition communications arrived when users needed them.",
      "4.0",
      "On Target",
      "Green"
    ),
    mkSurveyKpi(
      "B8-K2",
      "The training prepared me to use the new SharePoint site effectively.",
      "A 4.5/5 score shows training turned into practical capability on the new site.",
      "4.5",
      "Above Target",
      "Green"
    ),
    mkSurveyKpi(
      "B8-K3",
      "I had opportunities to provide input during the design through to transition.",
      "A 4.5/5 score shows users had a voice in design, building ownership and commitment.",
      "4.5",
      "Above Target",
      "Green"
    ),
    mkSurveyKpi(
      "B8-K4",
      "The project team understood our department's needs and concerns.",
      "A 4.5/5 score shows design reflected real PRM needs so use is likely to stick.",
      "4.5",
      "Above Target",
      "Green"
    ),
    mkSurveyKpi(
      "B8-K5",
      "I feel confident managing access and permissions for the SharePoint site.",
      "A 4.0/5 score shows the owner can run the site independently.",
      "4.0",
      "On Target",
      "Green"
    ),
    mkSurveyKpi(
      "B8-K6",
      "I feel confident maintaining the site's document organization and metadata.",
      "A 5.0/5 score shows the owner is fully self-sufficient in maintaining the site.",
      "5.0",
      "Above Target",
      "Green"
    ),
    mkSurveyKpi(
      "B8-K7",
      "I know where to go for help when I cannot resolve a SharePoint issue myself.",
      "Knowing the help path keeps users on the platform instead of reverting to workarounds.",
      "4.0",
      "On Target",
      "Green"
    ),
    mkSurveyKpi(
      "B8-K8",
      "It is clear to me where documents should be stored.",
      "Clarity on storage choices removes the N drive / OneDrive / SharePoint confusion barrier.",
      "4.5",
      "Above Target",
      "Green"
    ),
    mkSurveyKpi(
      "B8-K9",
      "I knew where to go for help or support when I needed it.",
      "A 4.5/5 score shows support was easy to reach during transition.",
      "4.5",
      "Above Target",
      "Green"
    )
  ],
  B9: [
    {
      kpiId: "B9-K1",
      name: "Annual legacy storage / infrastructure / support savings ($), net of ongoing costs",
      description:
        "Direct financial measure of cost benefit; not yet quantified, so shown as Grey (Excluded) until quantified in Q3–Q4.",
      category: "Financial",
      source: "Benefits Map & StratAlignment",
      baseline: "-",
      actualValue: "Not quantified",
      variance: "-",
      thresholdRule: "Quantified $ savings",
      finding: "Dollar Savings Not Quantified",
      mappingBasis: "Benefits Map B9 KPI: annual savings ($)",
      ragBasis: "Excluded from Green/Amber/Red % until dollar savings are quantified",
      ragStatus: "Not Quantified"
    },
    {
      kpiId: "B9-K2",
      name: "Storage Footprint Reduction (GB)",
      description:
        "A 15.1% reduction (3.90 to 3.31 GB) is a leading indicator of lower hosting and support cost, progressing toward the 20% target.",
      category: "Technical",
      source: "Technical M365 Audit",
      baseline: "3.90 GB",
      actualValue: "3.31 GB",
      variance: "-15.1%",
      thresholdRule: "20% reduction",
      finding: "Storage reduced by 0.59 GB (-15.1%); secondary cleanup ongoing toward 20% target.",
      mappingBasis: "Cited in Benefits Scorecard evidence",
      ragBasis: "Row target (20% reduction): Green = met, Amber = improving, Red = no progress",
      ragStatus: "Amber"
    }
  ]
};

export const computeRagSummary = (kpis = [], overrideRag = "Auto") => {
  let green = 0;
  let amber = 0;
  let red = 0;
  let notQuantified = 0;
  let na = 0;

  kpis.forEach((k) => {
    const s = (k?.ragStatus || "").trim();
    if (s === "Green") green++;
    else if (s === "Amber") amber++;
    else if (s === "Red") red++;
    else if (s === "N/A") na++;
    else notQuantified++;
  });

  const quantifiedTotal = green + amber + red;
  const greenPct = quantifiedTotal > 0 ? Math.round((green / quantifiedTotal) * 100) : 0;

  let autoRag = "Not Quantified";
  if (quantifiedTotal > 0) {
    if (greenPct >= 75) autoRag = "Green";
    else if (greenPct >= 50) autoRag = "Amber";
    else autoRag = "Red";
  }

  const effectiveRag = overrideRag && overrideRag !== "Auto" ? overrideRag : autoRag;

  return {
    green,
    amber,
    red,
    notQuantified,
    na,
    quantifiedTotal,
    totalKpis: kpis.length,
    greenPct,
    autoRag,
    overrideRag: overrideRag || "Auto",
    effectiveRag
  };
};

export const hydrateScorecardKpis = (scorecard = []) => {
  return (scorecard || []).map((drv) => {
    const plain = drv?.toObject ? drv.toObject() : { ...drv };
    if (!Array.isArray(plain.kpis) || plain.kpis.length === 0) {
      plain.kpis = (DEFAULT_DRIVER_KPIS[plain.driverId] || []).map((k) => ({ ...k }));
    }
    return plain;
  });
};

export const createZeroOutcomes = () => ({
  folderCount: { baseline: 0, current: 0, percentChange: 0 },
  duplicateFiles: { baseline: 0, current: 0, percentChange: 0 },
  genericNames: { baseline: 0, current: 0, percentChange: 0 },
  maxDepthBaseline: 0,
  maxDepthCurrent: 0,
  everyoneGrants: 0,
  folderExceptions: 0,
  trainedStaff: 0,
  totalStaff: 0,
  activeFiles: 0
});

export const hydrateRecordWithRagAndProjects = (doc) => {
  if (!doc) return doc;
  const obj = doc?.toObject ? doc.toObject() : { ...doc };
  obj.scorecard = hydrateScorecardKpis(obj.scorecard || []);
  const primaryOutcomes = {
    maxDepthBaseline: 8,
    maxDepthCurrent: 2,
    ...(obj.outcomes || {})
  };
  const primaryNeedsAttention = Array.isArray(obj.needsAttention) ? obj.needsAttention : [];

  if (!Array.isArray(obj.projects) || obj.projects.length === 0) {
    obj.projects = [
      {
        projectId: "P1",
        projectName: "Project 1 — Admin Group 1",
        status: "Active",
        sites: [
          {
            siteId: "P1-S1",
            siteName: "Privacy & Records Management (PRM)",
            departmentCode: obj.businessUnit || "PRM",
            goLiveDate: obj.goLiveDate || "June 2, 2026",
            benefitsOwner: "Joanne Rajotte",
            overrideRag: obj.siteOverrideRag || "Auto",
            overrideReason: obj.siteOverrideReason || "",
            scorecard: obj.scorecard,
            outcomes: primaryOutcomes,
            needsAttention: primaryNeedsAttention
          }
        ]
      }
    ];
  } else {
    obj.projects = obj.projects.map((p, pIdx) => ({
      ...p,
      sites: (p.sites || []).map((s, sIdx) => {
        const isPrimarySite = pIdx === 0 && sIdx === 0;
        const hasSiteOutcomes = s.outcomes && typeof s.outcomes === "object";
        const hasSiteNeedsAttention = Array.isArray(s.needsAttention);
        return {
          ...s,
          scorecard: hydrateScorecardKpis(s.scorecard || obj.scorecard),
          outcomes: hasSiteOutcomes
            ? s.outcomes
            : isPrimarySite
              ? primaryOutcomes
              : createZeroOutcomes(),
          needsAttention: hasSiteNeedsAttention
            ? s.needsAttention
            : isPrimarySite
              ? primaryNeedsAttention
              : []
        };
      })
    }));
  }

  const allKpis = obj.scorecard.flatMap((d) => d.kpis || []);
  obj.ragSummary = computeRagSummary(allKpis, obj.siteOverrideRag || "Auto");

  const priorityNames = ["Human Capacity", "Technology Utilization", "Campus Development"];
  obj.priorityRagSummary = priorityNames.map((prio) => {
    const matchedDrivers = obj.scorecard.filter(
      (d) => (d.strategicPriority || "").trim().toLowerCase() === prio.toLowerCase()
    );
    const prioKpis = matchedDrivers.flatMap((d) => d.kpis || []);
    return {
      priority: prio,
      driverIds: matchedDrivers.map((d) => d.driverId),
      ...computeRagSummary(prioKpis, "Auto")
    };
  });

  let totalGreenSites = 0;
  let totalAmberSites = 0;
  let totalRedSites = 0;
  let totalSites = 0;

  obj.projects = obj.projects.map((proj) => {
    let pGreen = 0;
    let pAmber = 0;
    let pRed = 0;
    const sitesWithRag = (proj.sites || []).map((site) => {
      const sKpis = (site.scorecard || []).flatMap((d) => d.kpis || []);
      const sRag = computeRagSummary(sKpis, site.overrideRag || "Auto");
      if (sRag.effectiveRag === "Green") pGreen++;
      else if (sRag.effectiveRag === "Amber") pAmber++;
      else if (sRag.effectiveRag === "Red") pRed++;
      return { ...site, ragSummary: sRag };
    });
    totalGreenSites += pGreen;
    totalAmberSites += pAmber;
    totalRedSites += pRed;
    totalSites += sitesWithRag.length;
    return {
      ...proj,
      sites: sitesWithRag,
      siteRagCounts: {
        green: pGreen,
        amber: pAmber,
        red: pRed,
        total: sitesWithRag.length
      }
    };
  });

  obj.programSiteRagCounts = {
    green: totalGreenSites,
    amber: totalAmberSites,
    red: totalRedSites,
    total: totalSites
  };

  return obj;
};
