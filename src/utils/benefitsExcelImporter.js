import * as XLSX from "xlsx";
import { computeRagSummary } from "./benefitsRagHelper.js";

const DEFAULT_PRIORITY_BY_DRIVER = {
  B1: "Human Capacity",
  B2: "Campus Development",
  B3: "Technology Utilization",
  B4: "Human Capacity",
  B5: "Human Capacity",
  B6: "Human Capacity",
  B7: "Technology Utilization",
  B8: "Human Capacity",
  B9: "Technology Utilization"
};

const normalizeRag = (raw) => {
  const s = String(raw || "").trim();
  if (!s) return "Not Quantified";
  if (/^green\b/i.test(s)) return "Green";
  if (/^amber\b|^yellow\b/i.test(s)) return "Amber";
  if (/^red\b/i.test(s)) return "Red";
  if (/^n\/?a$/i.test(s)) return "N/A";
  if (/not\s*quantified|grey|gray|pending|tbc|tbd/i.test(s)) return "Not Quantified";
  return "Not Quantified";
};

const inferCategory = (sourceStr) => {
  const s = String(sourceStr || "").trim();
  if (/survey|form/i.test(s)) return "Survey";
  if (/financial|cost|budget|dollar/i.test(s)) return "Financial";
  if (/adoption|training|enablement/i.test(s)) return "Adoption";
  return "Technical";
};

const parseNumeric = (val) => {
  if (val === null || val === undefined) return null;
  const cleaned = String(val).replace(/,/g, "").trim();
  if (!cleaned || /^(n\/a|na|pending|tbc|tbd|-)$/i.test(cleaned)) return null;
  const m = cleaned.match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};

const computePctChange = (baseline, current) => {
  if (!baseline || baseline === 0) return 0;
  return Number((((current - baseline) / baseline) * 100).toFixed(1));
};

const findHeaderRowAndCols = (rows) => {
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const row = rows[r] || [];
    const normalized = row.map((c) =>
      String(c || "")
        .trim()
        .toLowerCase()
    );
    const benefitIdIdx = normalized.findIndex((c) => /^benefit\s*id$/.test(c));
    const kpiIdx = normalized.findIndex(
      (c) => c.includes("kpi / survey") || c === "kpi" || c.includes("kpi name")
    );
    const ragIdx = normalized.findIndex((c) => c === "rag status" || c === "rag");
    if (benefitIdIdx !== -1 && (kpiIdx !== -1 || ragIdx !== -1)) {
      const findCol = (patterns) =>
        normalized.findIndex((c) =>
          patterns.some((p) => (p instanceof RegExp ? p.test(c) : c.includes(p)))
        );
      return {
        headerRowIdx: r,
        cols: {
          benefitId: benefitIdIdx,
          benefitName: findCol([/^benefit\s*name$/, "benefit"]),
          kpiName: kpiIdx !== -1 ? kpiIdx : findCol(["kpi", "question"]),
          description: findCol(["description"]),
          source: findCol(["kpi source", "source", "type"]),
          baseline: findCol(["baseline"]),
          actualValue: findCol(["current value", "actual", "current"]),
          variance: findCol(["change", "variance"]),
          thresholdRule: findCol(["target", "floor", "threshold"]),
          finding: findCol(["status / finding", "finding", "notes"]),
          mappingBasis: findCol(["mapping basis", "mapping"]),
          ragStatus: ragIdx !== -1 ? ragIdx : findCol(["rag status", "rag"]),
          ragBasis: findCol(["rag basis"])
        }
      };
    }
  }
  return null;
};

/**
 * Parse a POD-360 04 Benefits Tracker Excel workbook (.xlsx / .xls) into
 * structured per-site scorecard, outcomes, and optional needsAttention data.
 */
export const parseBenefitsTrackerWorkbook = (buffer, existingScorecard = []) => {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const sheetNames = wb.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error("The uploaded Excel file has no worksheets.");
  }

  // Locate Benefits Scorecard sheet
  let scorecardSheetName =
    sheetNames.find((n) => /benefits\s*scorecard/i.test(n)) ||
    sheetNames.find((n) => /scorecard/i.test(n)) ||
    null;

  let scorecardRows = [];
  let headerInfo = null;

  if (scorecardSheetName) {
    scorecardRows = XLSX.utils.sheet_to_json(wb.Sheets[scorecardSheetName], {
      header: 1,
      defval: ""
    });
    headerInfo = findHeaderRowAndCols(scorecardRows);
  }

  // Fallback: scan all sheets if named sheet wasn't found
  if (!headerInfo) {
    for (const name of sheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "" });
      const info = findHeaderRowAndCols(rows);
      if (info) {
        scorecardSheetName = name;
        scorecardRows = rows;
        headerInfo = info;
        break;
      }
    }
  }

  if (!headerInfo) {
    throw new Error(
      "Could not find a 'Benefits Scorecard' table with 'Benefit ID', 'KPI / Survey Question', and 'RAG Status' columns. Please use the exported POD-360 Benefits Tracker Excel template."
    );
  }

  // Build priority lookup from existing scorecard + optional Benefits Map sheet
  const priorityMap = { ...DEFAULT_PRIORITY_BY_DRIVER };
  (existingScorecard || []).forEach((drv) => {
    if (drv?.driverId && drv?.strategicPriority) {
      priorityMap[String(drv.driverId).toUpperCase()] = drv.strategicPriority;
    }
  });

  const mapSheetName = sheetNames.find((n) => /benefits\s*map|strat/i.test(n));
  if (mapSheetName) {
    const mapRows = XLSX.utils.sheet_to_json(wb.Sheets[mapSheetName], { header: 1, defval: "" });
    let lastPriority = "";
    for (const row of mapRows) {
      const c0 = String(row[0] || "").trim();
      const c1 = String(row[1] || "").trim();
      if (/human capacity|technology utilization|campus development/i.test(c0)) {
        lastPriority = c0;
      }
      const m = c1.match(/^(B\d+)\b/i);
      if (m && lastPriority) {
        priorityMap[m[1].toUpperCase()] = lastPriority;
      }
    }
  }

  const { headerRowIdx, cols } = headerInfo;
  const driverOrder = [];
  const driversById = new Map();

  for (let r = headerRowIdx + 1; r < scorecardRows.length; r++) {
    const row = scorecardRows[r] || [];
    const rawBenefitId = String(row[cols.benefitId] || "").trim();
    if (!/^B\d+$/i.test(rawBenefitId)) continue;

    const driverId = rawBenefitId.toUpperCase();
    const benefitName = cols.benefitName >= 0 ? String(row[cols.benefitName] || "").trim() : "";
    const kpiName = cols.kpiName >= 0 ? String(row[cols.kpiName] || "").trim() : "";
    if (!kpiName) continue;

    if (!driversById.has(driverId)) {
      const existingDrv = (existingScorecard || []).find(
        (d) => String(d.driverId).toUpperCase() === driverId
      );
      driverOrder.push(driverId);
      driversById.set(driverId, {
        driverId,
        name: benefitName || existingDrv?.name || `Benefit ${driverId}`,
        score: existingDrv?.score || 0,
        target: existingDrv?.target || 5.0,
        status: existingDrv?.status || "Progressing",
        strategicPriority: priorityMap[driverId] || "Human Capacity",
        measurableKpis: existingDrv?.measurableKpis || "",
        evidence: existingDrv?.evidence || "",
        kpis: []
      });
    }

    const drv = driversById.get(driverId);
    const sourceVal =
      cols.source >= 0 ? String(row[cols.source] || "").trim() : "Technical M365 Audit";
    const ragStatus = normalizeRag(cols.ragStatus >= 0 ? row[cols.ragStatus] : "");

    drv.kpis.push({
      kpiId: `${driverId}-K${drv.kpis.length + 1}`,
      name: kpiName,
      description: cols.description >= 0 ? String(row[cols.description] || "").trim() : "",
      category: inferCategory(sourceVal),
      source: sourceVal || "Technical M365 Audit",
      baseline: cols.baseline >= 0 ? String(row[cols.baseline] ?? "n/a").trim() || "n/a" : "n/a",
      actualValue: cols.actualValue >= 0 ? String(row[cols.actualValue] ?? "").trim() : "",
      variance: cols.variance >= 0 ? String(row[cols.variance] ?? "n/a").trim() || "n/a" : "n/a",
      thresholdRule: cols.thresholdRule >= 0 ? String(row[cols.thresholdRule] || "").trim() : "",
      finding: cols.finding >= 0 ? String(row[cols.finding] || "").trim() : "",
      mappingBasis: cols.mappingBasis >= 0 ? String(row[cols.mappingBasis] || "").trim() : "",
      ragBasis: cols.ragBasis >= 0 ? String(row[cols.ragBasis] || "").trim() : "",
      ragStatus
    });
  }

  const scorecard = driverOrder.map((id) => driversById.get(id));
  if (scorecard.length === 0) {
    throw new Error(
      "No valid Benefit KPI rows (B1–B9+) were found in the 'Benefits Scorecard' sheet."
    );
  }

  // Derive Key Outcomes automatically from Technical KPIs if numeric baseline/actual exist
  const allKpis = scorecard.flatMap((d) => d.kpis || []);
  const outcomesPatch = {};

  for (const k of allKpis) {
    const nm = (k.name || "").toLowerCase();
    const bNum = parseNumeric(k.baseline);
    const cNum = parseNumeric(k.actualValue);
    if (nm.includes("total folders") || nm.includes("folder architecture")) {
      if (bNum !== null && cNum !== null) {
        outcomesPatch.folderCount = {
          baseline: bNum,
          current: cNum,
          percentChange: computePctChange(bNum, cNum)
        };
      }
    } else if (nm.includes("duplicate file")) {
      if (bNum !== null && cNum !== null) {
        outcomesPatch.duplicateFiles = {
          baseline: bNum,
          current: cNum,
          percentChange: computePctChange(bNum, cNum)
        };
      }
    } else if (nm.includes("generic") && nm.includes("filename")) {
      if (bNum !== null && cNum !== null) {
        outcomesPatch.genericNames = {
          baseline: bNum,
          current: cNum,
          percentChange: computePctChange(bNum, cNum)
        };
      }
    } else if (nm.includes("maximum folder depth") || nm.includes("max folder depth")) {
      if (bNum !== null && cNum !== null) {
        outcomesPatch.maxDepthBaseline = bNum;
        outcomesPatch.maxDepthCurrent = cNum;
      }
    } else if (nm.includes("everyone") && nm.includes("grant")) {
      if (cNum !== null) outcomesPatch.everyoneGrants = cNum;
    } else if (nm.includes("broken inheritance")) {
      if (cNum !== null) outcomesPatch.folderExceptions = cNum;
    }
  }

  // Optional: parse Needs Attention tab if present and has valid rows
  let needsAttention = null;
  const naSheetName = sheetNames.find((n) => /needs\s*attention/i.test(n));
  if (naSheetName) {
    const naRows = XLSX.utils.sheet_to_json(wb.Sheets[naSheetName], { header: 1, defval: "" });
    let naHdrIdx = -1;
    for (let r = 0; r < Math.min(naRows.length, 15); r++) {
      const joined = (naRows[r] || []).map((c) => String(c || "").toLowerCase()).join("|");
      if (joined.includes("observed issue") || joined.includes("focus category")) {
        naHdrIdx = r;
        break;
      }
    }
    if (naHdrIdx !== -1) {
      const parsedNa = [];
      for (let r = naHdrIdx + 1; r < naRows.length; r++) {
        const row = naRows[r] || [];
        const id = String(row[0] || "").trim();
        const catOrTitle = String(row[1] || "").trim();
        const severityRaw = String(row[2] || "Medium").trim();
        const healthStatus = String(row[3] || "Monitor").trim();
        const issue = String(row[4] || "").trim();
        const impact = String(row[5] || "").trim();
        const recommendation = String(row[6] || "").trim();
        if (!catOrTitle || !issue) continue;
        const severity =
          ["Critical", "High", "Medium", "Low"].find(
            (s) => s.toLowerCase() === severityRaw.toLowerCase()
          ) || "Medium";
        parsedNa.push({
          id: id || `NA-${parsedNa.length + 1}`,
          category: catOrTitle,
          title: catOrTitle,
          severity,
          healthStatus,
          issue,
          impact: impact || "Site benefits realization",
          recommendation,
          score: 0
        });
      }
      if (parsedNa.length > 0) {
        needsAttention = parsedNa;
      }
    }
  }

  const ragSummary = computeRagSummary(allKpis, "Auto");

  return {
    sheetUsed: scorecardSheetName,
    scorecard,
    outcomesPatch,
    needsAttention,
    summary: {
      benefitsCount: scorecard.length,
      kpisCount: allKpis.length,
      green: ragSummary.green,
      amber: ragSummary.amber,
      red: ragSummary.red,
      grey: ragSummary.notQuantified + ragSummary.na,
      greenPct: ragSummary.greenPct,
      autoRag: ragSummary.autoRag,
      outcomesUpdated: Object.keys(outcomesPatch).length > 0,
      focusAreasCount: needsAttention ? needsAttention.length : 0
    }
  };
};
