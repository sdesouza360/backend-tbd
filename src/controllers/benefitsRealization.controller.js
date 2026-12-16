import BenefitsRealization from "../models/benefitsRealization.model.js";
import JSZip from "jszip";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import {
  computeRagSummary,
  createZeroOutcomes,
  hydrateRecordWithRagAndProjects,
  hydrateScorecardKpis
} from "../utils/benefitsRagHelper.js";
import { buildSixTabBenefitsWorkbook } from "../utils/benefitsExcelBuilder.js";
import { parseBenefitsTrackerWorkbook } from "../utils/benefitsExcelImporter.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const escapeRegex = (str) => (str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Resilient document finder with automatic alias & fallback resolution
 * @param {string} orgTarget - Target organization name
 * @param {boolean} lean - Whether to return plain JS object
 * @param {boolean} allowFallback - Fallback to demo orgs (Langara/WTEC) on reads ONLY; MUST be false for mutations
 */
const findBenefitsDoc = async (orgTarget, lean = false, allowFallback = true) => {
  const cleanTarget = (orgTarget || "").trim();
  if (!cleanTarget) {
    if (allowFallback) {
      let fallbackQuery = BenefitsRealization.findOne({
        orgName: { $in: ["Langara College", "WTEC"] }
      });
      if (lean) fallbackQuery = fallbackQuery.lean();
      return await fallbackQuery;
    }
    return null;
  }

  let query = BenefitsRealization.findOne({
    orgName: { $regex: new RegExp(`^${escapeRegex(cleanTarget)}$`, "i") }
  });
  if (lean) query = query.lean();
  let record = await query;

  if (!record && allowFallback) {
    let fallbackQuery = BenefitsRealization.findOne({
      orgName: { $in: ["Langara College", "WTEC"] }
    });
    if (lean) fallbackQuery = fallbackQuery.lean();
    record = await fallbackQuery;
  }
  return record;
};

/**
 * Helper: Strictly enforce tenant isolation for non-SuperAdmin users
 */
const resolveTenantOrg = (req, requestedOrg) => {
  const isSuperAdmin = (req.user?.role || "").toLowerCase() === "superadmin";
  if (isSuperAdmin) {
    return requestedOrg || req.user?.orgName || "Langara College";
  }
  return req.user?.orgName || "Langara College";
};

/**
 * @desc    Get Benefits Realization data for an organization
 * @route   GET /api/v1/benefits
 * @access  Private
 */
export const getBenefitsRealization = async (req, res) => {
  try {
    const orgQuery = resolveTenantOrg(req, req.query.orgName);
    const data = await findBenefitsDoc(orgQuery, true);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: `No Benefits Realization record found for organization '${orgQuery}'`
      });
    }

    return res.status(200).json({
      success: true,
      data: hydrateRecordWithRagAndProjects(data)
    });
  } catch (error) {
    console.error("[BENEFITS GET ERROR]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch Benefits Realization data",
      error: error.message
    });
  }
};

/**
 * @desc    Update active review gate / checkpoint
 * @route   PUT /api/v1/benefits/checkpoint
 * @access  Private (Admin / SuperAdmin)
 */
export const updateActiveCheckpoint = async (req, res) => {
  try {
    // Security check: Guests/invitees and unauthenticated requests cannot mutate steering committee checkpoints
    if (!req.user || req.guest) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only authenticated administrators can update review checkpoints."
      });
    }

    const { orgName, checkpointNumber } = req.body;
    const targetCheckpoint = Number(checkpointNumber);

    if (!targetCheckpoint || targetCheckpoint < 1 || targetCheckpoint > 5) {
      return res.status(400).json({
        success: false,
        message: "Invalid checkpointNumber. Must be between 1 and 5."
      });
    }

    const orgTarget = resolveTenantOrg(req, orgName);
    const record = await findBenefitsDoc(orgTarget, false, false);

    if (!record) {
      return res.status(404).json({
        success: false,
        message: `Benefits Realization record for '${orgTarget}' not found.`
      });
    }

    record.activeCheckpointNumber = targetCheckpoint;

    // Update statuses across checkpoints
    record.checkpoints = record.checkpoints.map((cp) => {
      const num = Number(cp.checkpointNumber);
      if (num < targetCheckpoint) {
        cp.status = "COMPLETED";
      } else if (num === targetCheckpoint) {
        cp.status = "ACTIVE";
      } else {
        cp.status = "UPCOMING";
      }
      return cp;
    });

    await record.save();

    return res.status(200).json({
      success: true,
      message: `Active checkpoint updated to Checkpoint ${targetCheckpoint}`,
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[BENEFITS CHECKPOINT UPDATE ERROR]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update checkpoint",
      error: error.message
    });
  }
};

/**
 * @desc    Update individual scorecard driver (B1 - B9)
 * @route   PUT /api/v1/benefits/scorecard
 * @access  Private (Admin / SuperAdmin)
 */
export const updateScorecardDriver = async (req, res) => {
  try {
    // Security check: Guests/invitees and unauthenticated requests cannot mutate steering committee drivers
    if (!req.user || req.guest) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only authenticated administrators can update scorecard drivers."
      });
    }

    const { orgName, driverId, score, status, evidence } = req.body;

    if (!driverId || score === undefined) {
      return res.status(400).json({
        success: false,
        message: "driverId and score are required."
      });
    }

    const orgTarget = resolveTenantOrg(req, orgName);
    const record = await findBenefitsDoc(orgTarget, false, false);

    if (!record) {
      return res.status(404).json({
        success: false,
        message: `Benefits Realization record for '${orgTarget}' not found.`
      });
    }

    const driverIndex = record.scorecard.findIndex(
      (d) => d.driverId.toUpperCase() === driverId.toUpperCase()
    );

    if (driverIndex === -1) {
      return res.status(404).json({
        success: false,
        message: `Driver ID '${driverId}' not found in scorecard.`
      });
    }

    record.scorecard[driverIndex].score = Number(score);
    if (status) record.scorecard[driverIndex].status = status;
    if (evidence !== undefined) record.scorecard[driverIndex].evidence = evidence;

    // Recalculate overall score based on B1-B9 average
    const totalScore = record.scorecard.reduce((sum, d) => sum + (Number(d.score) || 0), 0);
    const meanScore = Number((totalScore / record.scorecard.length).toFixed(1));
    record.overallScore = meanScore;
    record.realizationPercentage = Math.round((meanScore / (record.targetScore || 5.0)) * 100);

    // Keep active checkpoint score synchronized with recalculated overall score
    const activeCp = record.checkpoints?.find(
      (cp) => Number(cp.checkpointNumber) === Number(record.activeCheckpointNumber)
    );
    if (activeCp) {
      activeCp.score = meanScore;
    }

    // Dynamically recalculate Strategic Priority roll-up totals and averages in programRollup
    if (record.programRollup && Array.isArray(record.programRollup.strategicPriorities)) {
      record.programRollup.strategicPriorities.forEach((sp) => {
        const matched = record.scorecard.filter(
          (d) => (d.strategicPriority || "").toLowerCase() === (sp.priority || "").toLowerCase()
        );
        if (matched.length > 0) {
          const sum = matched.reduce((acc, d) => acc + (Number(d.score) || 0), 0);
          sp.totalScore = Number(sum.toFixed(1));
          sp.maxScore = matched.length * 5.0;
          sp.averageScore = Number((sum / matched.length).toFixed(1));
          sp.benefitCount = matched.length;
        }
      });
    }

    await record.save();

    return res.status(200).json({
      success: true,
      message: `Scorecard driver ${driverId} updated successfully`,
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[BENEFITS SCORECARD UPDATE ERROR]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update scorecard driver",
      error: error.message
    });
  }
};

/**
 * @desc    Update needs attention recommendations or action items
 * @route   PUT /api/v1/benefits/needs-attention
 * @access  Private (Admin / SuperAdmin)
 */
export const updateNeedsAttention = async (req, res) => {
  try {
    // Security check: Guests/invitees and unauthenticated requests cannot mutate steering committee action recommendations
    if (!req.user || req.guest) {
      return res.status(403).json({
        success: false,
        message:
          "Access denied. Only authenticated administrators can update action recommendations."
      });
    }

    const {
      orgName,
      projectId,
      siteId,
      mode = "update",
      id,
      title,
      issue,
      impact,
      category,
      recommendation,
      severity,
      healthStatus
    } = req.body;

    if (mode !== "add" && !id) {
      return res.status(400).json({
        success: false,
        message: "id is required."
      });
    }

    const orgTarget = resolveTenantOrg(req, orgName);
    const record = await findBenefitsDoc(orgTarget, false, false);

    if (!record) {
      return res.status(404).json({
        success: false,
        message: `Benefits Realization record for '${orgTarget}' not found.`
      });
    }

    let targetSite = null;
    let isPrimarySite = true;
    if (projectId && siteId && Array.isArray(record.projects) && record.projects.length > 0) {
      const pIdx = record.projects.findIndex((p) => p.projectId === projectId);
      const proj = pIdx >= 0 ? record.projects[pIdx] : null;
      const sIdx = proj ? (proj.sites || []).findIndex((s) => s.siteId === siteId) : -1;
      if (proj && sIdx >= 0) {
        targetSite = proj.sites[sIdx];
        isPrimarySite = pIdx === 0 && sIdx === 0;
        if (!Array.isArray(targetSite.needsAttention)) {
          targetSite.needsAttention = isPrimarySite
            ? (record.needsAttention || []).map((na) => (na.toObject ? na.toObject() : { ...na }))
            : [];
        }
      }
    }

    const targetList = targetSite ? targetSite.needsAttention : record.needsAttention;

    if (mode === "add") {
      if (!title || !issue) {
        return res.status(400).json({
          success: false,
          message: "title and issue are required to add a focus area."
        });
      }
      const newItem = {
        id: `NA-${Date.now()}`,
        category: category || "SITE FOCUS AREA",
        severity: severity || "Medium",
        healthStatus: healthStatus || "Monitor",
        title: String(title).trim(),
        issue: String(issue).trim(),
        impact: String(impact || "Site benefits realization").trim(),
        recommendation: String(recommendation || "").trim(),
        score: 0
      };
      targetList.push(newItem);
    } else if (mode === "delete") {
      const idx = targetList.findIndex((na) => na.id === id);
      if (idx === -1) {
        return res.status(404).json({
          success: false,
          message: `Needs attention item '${id}' not found.`
        });
      }
      targetList.splice(idx, 1);
    } else {
      const item = targetList.find((na) => na.id === id);
      if (!item) {
        return res.status(404).json({
          success: false,
          message: `Needs attention item '${id}' not found.`
        });
      }

      if (title !== undefined) item.title = title;
      if (issue !== undefined) item.issue = issue;
      if (recommendation !== undefined) item.recommendation = recommendation;
      if (severity !== undefined) item.severity = severity;
      if (healthStatus !== undefined) item.healthStatus = healthStatus;
    }

    if (targetSite) {
      if (isPrimarySite) {
        record.needsAttention = targetSite.needsAttention;
      }
      record.markModified("projects");
    }

    await record.save();

    return res.status(200).json({
      success: true,
      message:
        mode === "add"
          ? "Focus area added successfully"
          : mode === "delete"
            ? "Focus area removed"
            : `Needs attention item ${id} updated`,
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[BENEFITS NEEDS ATTENTION UPDATE ERROR]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update needs attention",
      error: error.message
    });
  }
};

/**
 * @desc    Update governance configuration (scoring methodology, thresholds, RAG colors, Benefits Map priorities)
 * @route   PUT /api/v1/benefits/governance-config
 * @access  Private (SuperAdmin or Authorized Client Admin for their own tenant)
 */
export const updateGovernanceConfig = async (req, res) => {
  try {
    const userRole = (req.user?.role || "").toLowerCase();
    const isSuperAdmin = userRole === "superadmin";
    const isClientAdmin = userRole === "admin";

    if (!isSuperAdmin && !isClientAdmin) {
      return res.status(403).json({
        success: false,
        message:
          "Access denied. Only SuperAdmin or authorized Client Admin can configure governance rules."
      });
    }

    const { orgName, governanceConfig, driverPriorities } = req.body;
    if (!governanceConfig && !driverPriorities) {
      return res.status(400).json({
        success: false,
        message: "governanceConfig or driverPriorities object is required."
      });
    }

    // Tenant isolation: Client Admins can only mutate their own organization
    const orgTarget = isSuperAdmin
      ? orgName || req.user?.orgName || "Langara College"
      : req.user?.orgName || "Langara College";

    const record = await findBenefitsDoc(orgTarget, false, false);

    if (!record) {
      return res.status(404).json({
        success: false,
        message: `Benefits Realization record for '${orgTarget}' not found.`
      });
    }

    if (governanceConfig) {
      record.governanceConfig = {
        ...(record.governanceConfig?.toObject?.() || {}),
        ...governanceConfig
      };

      // If thresholds include driverScore, evaluate all driver statuses dynamically (except B9 if Dollar Savings Not Quantified)
      if (Array.isArray(governanceConfig.thresholds)) {
        const driverThresh = governanceConfig.thresholds.find((t) => t.key === "driverScore");
        if (driverThresh && Array.isArray(record.scorecard)) {
          record.scorecard.forEach((d) => {
            if (d.driverId === "B9" && d.status === "Dollar Savings Not Quantified") return;
            const sc = Number(d.score) || 0;
            if (sc >= (driverThresh.greenMin || 4.0)) {
              d.status = "On Track";
            } else if (sc >= (driverThresh.amberMin || 3.5)) {
              d.status = "Monitor";
            } else {
              d.status = "Needs Attention";
            }
          });
        }
      }
    }

    // Allow editing Benefits Map Strategic Priority relationships (B1-B9 -> Human Capacity / Technology Utilization / Campus Development)
    if (
      driverPriorities &&
      typeof driverPriorities === "object" &&
      Array.isArray(record.scorecard)
    ) {
      record.scorecard.forEach((d) => {
        if (driverPriorities[d.driverId]) {
          d.strategicPriority = driverPriorities[d.driverId];
        }
      });

      // Recalculate Strategic Priority Roll-Ups
      if (record.programRollup && Array.isArray(record.programRollup.strategicPriorities)) {
        record.programRollup.strategicPriorities.forEach((sp) => {
          const matched = record.scorecard.filter(
            (d) => (d.strategicPriority || "").toLowerCase() === (sp.priority || "").toLowerCase()
          );
          const sum = matched.reduce((acc, d) => acc + (Number(d.score) || 0), 0);
          sp.totalScore = Number(sum.toFixed(1));
          sp.maxScore = matched.length * 5.0;
          sp.averageScore = matched.length > 0 ? Number((sum / matched.length).toFixed(1)) : 0;
          sp.benefitCount = matched.length;
          sp.driverIds = matched.map((m) => m.driverId);
        });
      }
    }

    await record.save();

    return res.status(200).json({
      success: true,
      message: "Governance configuration, thresholds, and Benefits Map updated successfully.",
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[BENEFITS GOVERNANCE CONFIG UPDATE ERROR]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update governance configuration",
      error: error.message
    });
  }
};

/**
 * @desc    Update Hygiene & Outcomes (including Staff Training Completion manual entry)
 * @route   PUT /api/v1/benefits/outcomes
 * @access  Private (Admin / SuperAdmin)
 */
export const updateOutcomes = async (req, res) => {
  try {
    const userRole = (req.user?.role || "").toLowerCase();
    const isSuperAdmin = userRole === "superadmin";
    if (!isSuperAdmin && userRole !== "admin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }

    const {
      orgName,
      projectId,
      siteId,
      trainedStaff,
      totalStaff,
      activeFiles,
      folderCount,
      duplicateFiles,
      genericNames,
      maxDepthBaseline,
      maxDepthCurrent,
      everyoneGrants,
      folderExceptions
    } = req.body;
    const orgTarget = isSuperAdmin
      ? orgName || req.user?.orgName || "Langara College"
      : req.user?.orgName || "Langara College";

    const record = await findBenefitsDoc(orgTarget, false, false);
    if (!record) {
      return res
        .status(404)
        .json({ success: false, message: `Record for '${orgTarget}' not found.` });
    }

    let targetSite = null;
    let isPrimarySite = true;
    if (projectId && siteId && Array.isArray(record.projects) && record.projects.length > 0) {
      const pIdx = record.projects.findIndex((p) => p.projectId === projectId);
      const proj = pIdx >= 0 ? record.projects[pIdx] : null;
      const sIdx = proj ? (proj.sites || []).findIndex((s) => s.siteId === siteId) : -1;
      if (proj && sIdx >= 0) {
        targetSite = proj.sites[sIdx];
        isPrimarySite = pIdx === 0 && sIdx === 0;
        if (!targetSite.outcomes) {
          targetSite.outcomes = isPrimarySite
            ? record.outcomes?.toObject
              ? record.outcomes.toObject()
              : { ...(record.outcomes || {}) }
            : createZeroOutcomes();
        }
      }
    }

    const targetOutcomes = targetSite ? targetSite.outcomes : record.outcomes;

    if (trainedStaff !== undefined) targetOutcomes.trainedStaff = Number(trainedStaff);
    if (totalStaff !== undefined) targetOutcomes.totalStaff = Number(totalStaff);
    if (activeFiles !== undefined) targetOutcomes.activeFiles = Number(activeFiles);
    if (folderCount !== undefined) targetOutcomes.folderCount = folderCount;
    if (duplicateFiles !== undefined) targetOutcomes.duplicateFiles = duplicateFiles;
    if (genericNames !== undefined) targetOutcomes.genericNames = genericNames;
    if (maxDepthBaseline !== undefined) targetOutcomes.maxDepthBaseline = Number(maxDepthBaseline);
    if (maxDepthCurrent !== undefined) targetOutcomes.maxDepthCurrent = Number(maxDepthCurrent);
    if (everyoneGrants !== undefined) targetOutcomes.everyoneGrants = Number(everyoneGrants);
    if (folderExceptions !== undefined) targetOutcomes.folderExceptions = Number(folderExceptions);

    // Sync B8 evidence text if trainedStaff/totalStaff changed
    const targetScorecard = targetSite ? targetSite.scorecard : record.scorecard;
    const b8 = targetScorecard?.find((d) => d.driverId === "B8");
    if (b8 && targetOutcomes.totalStaff > 0) {
      const pct = Math.round((targetOutcomes.trainedStaff / targetOutcomes.totalStaff) * 100);
      const deptLabel = targetSite?.departmentCode || "PRM";
      b8.evidence = `Training completion: ${pct}% (${targetOutcomes.trainedStaff}/${targetOutcomes.totalStaff} ${deptLabel} staff).`;
    }

    if (targetSite) {
      if (isPrimarySite) {
        record.outcomes = targetSite.outcomes;
      }
      record.markModified("projects");
    }

    await record.save();
    return res.status(200).json({
      success: true,
      message: "Outcomes & Staff Training metrics updated successfully.",
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[BENEFITS OUTCOMES UPDATE ERROR]", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update outcomes", error: error.message });
  }
};

/**
 * @desc    Update Benefits Checkpoints Tracker (dates, Benefits Owner, alert emails)
 * @route   PUT /api/v1/benefits/checkpoints-tracker
 * @access  Private (Admin / SuperAdmin)
 */
export const updateCheckpointsTracker = async (req, res) => {
  try {
    const userRole = (req.user?.role || "").toLowerCase();
    const isSuperAdmin = userRole === "superadmin";
    if (!isSuperAdmin && userRole !== "admin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }

    const { orgName, checkpoints } = req.body;
    if (!Array.isArray(checkpoints)) {
      return res.status(400).json({ success: false, message: "checkpoints array is required." });
    }

    const orgTarget = isSuperAdmin
      ? orgName || req.user?.orgName || "Langara College"
      : req.user?.orgName || "Langara College";

    const record = await findBenefitsDoc(orgTarget, false, false);
    if (!record) {
      return res
        .status(404)
        .json({ success: false, message: `Record for '${orgTarget}' not found.` });
    }

    // Enforce chronological order: Checkpoint 1 <= Checkpoint 2 <= ... <= Checkpoint 5
    const sortedCps = [...checkpoints].sort(
      (a, b) => Number(a.checkpointNumber) - Number(b.checkpointNumber)
    );
    let prevValidDate = null;
    let prevCpLabel = "";
    for (const cp of sortedCps) {
      if (cp.dueDate) {
        const raw = String(cp.dueDate).split("T")[0];
        const d = new Date(`${raw}T12:00:00Z`);
        if (!Number.isNaN(d.getTime())) {
          if (prevValidDate && d.getTime() < prevValidDate.getTime()) {
            return res.status(400).json({
              success: false,
              message: `Checkpoint ${cp.checkpointNumber} (${cp.name || ""}) date cannot be earlier than ${prevCpLabel}. Checkpoints must follow chronological order (CP1 → CP2 → CP3 → CP4 → CP5).`
            });
          }
          prevValidDate = d;
          prevCpLabel = `Checkpoint ${cp.checkpointNumber}`;
        }
      }
    }

    record.checkpoints = checkpoints.map((cp) => ({
      checkpointNumber: Number(cp.checkpointNumber),
      name: cp.name,
      targetDate: cp.targetDate || "",
      dueDate: cp.dueDate ? new Date(cp.dueDate) : null,
      ownerName: cp.ownerName || "",
      ownerEmail: cp.ownerEmail || "",
      alertEmail: cp.alertEmail || "sdesouza@langara.ca",
      alertSent: Boolean(cp.alertSent),
      score: Number(cp.score) || 0,
      status: cp.status || "UPCOMING",
      notes: cp.notes || ""
    }));

    await record.save();
    return res.status(200).json({
      success: true,
      message: "Benefits Checkpoint Tracker & 2-day alert schedule saved.",
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[CHECKPOINTS TRACKER UPDATE ERROR]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update checkpoints tracker",
      error: error.message
    });
  }
};

/**
 * @desc    Manage Change Management Survey Questions & Import External (MS Forms) Results
 * @route   PUT /api/v1/benefits/surveys
 * @access  Private (Admin / SuperAdmin)
 */
export const updateSurveyQuestions = async (req, res) => {
  try {
    const userRole = (req.user?.role || "").toLowerCase();
    const isSuperAdmin = userRole === "superadmin";
    if (!isSuperAdmin && userRole !== "admin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }

    const { orgName, surveyQuestions } = req.body;
    if (!Array.isArray(surveyQuestions)) {
      return res
        .status(400)
        .json({ success: false, message: "surveyQuestions array is required." });
    }

    const orgTarget = isSuperAdmin
      ? orgName || req.user?.orgName || "Langara College"
      : req.user?.orgName || "Langara College";

    const record = await findBenefitsDoc(orgTarget, false, false);
    if (!record) {
      return res
        .status(404)
        .json({ success: false, message: `Record for '${orgTarget}' not found.` });
    }

    record.surveyQuestions = surveyQuestions.map((sq, idx) => {
      const mean = Number(sq.meanScore) || 4.0;
      const floorStatus =
        mean >= 4.0 ? "Above Target" : mean >= 3.0 ? "Above Floor" : "Below Floor";
      return {
        id: sq.id || `SQ-${idx + 1}`,
        domain: sq.domain || "General",
        question: sq.question || "",
        benefitLink: sq.benefitLink || "B8",
        siteOwnerScore: sq.siteOwnerScore ?? "-",
        siteMemberScore: sq.siteMemberScore ?? "-",
        meanScore: mean,
        floorStatus: sq.floorStatus || floorStatus,
        source: sq.source === "Internal" ? "Internal" : "MS Forms"
      };
    });

    await record.save();
    return res.status(200).json({
      success: true,
      message: "Change Management survey questions & results updated successfully.",
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[SURVEYS UPDATE ERROR]", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update survey questions", error: error.message });
  }
};

/**
 * @desc    Update Editable Program Executive Summary Slide (Progress to Full Realization)
 * @route   PUT /api/v1/benefits/program-rollup
 * @access  Private (Admin / SuperAdmin)
 */
export const updateProgramRollup = async (req, res) => {
  try {
    const userRole = (req.user?.role || "").toLowerCase();
    const isSuperAdmin = userRole === "superadmin";
    if (!isSuperAdmin && userRole !== "admin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }

    const { orgName, programRollup, scorecardScores } = req.body;
    if (!programRollup || typeof programRollup !== "object") {
      return res.status(400).json({ success: false, message: "programRollup object is required." });
    }

    const orgTarget = isSuperAdmin
      ? orgName || req.user?.orgName || "Langara College"
      : req.user?.orgName || "Langara College";

    const record = await findBenefitsDoc(orgTarget, false, false);
    if (!record) {
      return res
        .status(404)
        .json({ success: false, message: `Record for '${orgTarget}' not found.` });
    }

    const existing = record.programRollup?.toObject
      ? record.programRollup.toObject()
      : record.programRollup || {};

    const stringFields = [
      "programTitle",
      "programSubtitle",
      "summaryLabel",
      "reportingDate",
      "executiveNarrative",
      "investmentLabel",
      "investmentValue",
      "investmentSubtext",
      "deliveryLabel",
      "deliveryValue",
      "deliverySubtext",
      "forecastLabel",
      "forecastValue",
      "forecastSubtext",
      "realizationSectionTitle",
      "earlyEvidenceTitle",
      "nextOpportunityTitle",
      "nextOpportunityText",
      "footerNote",
      "programManager",
      "programSponsor",
      "startDate",
      "endDate",
      "projectProgress",
      "newSitesInOperation"
    ];

    const updated = { ...existing };
    stringFields.forEach((field) => {
      if (typeof programRollup[field] === "string") {
        updated[field] = programRollup[field];
      }
    });

    if (programRollup.approxTeamsRemaining !== undefined) {
      updated.approxTeamsRemaining = Number(programRollup.approxTeamsRemaining) || 0;
    }

    if (Array.isArray(programRollup.earlyEvidence)) {
      updated.earlyEvidence = programRollup.earlyEvidence.slice(0, 4).map((ev) => ({
        title: String(ev?.title || ""),
        description: String(ev?.description || "")
      }));
    }

    if (Array.isArray(programRollup.budget)) {
      updated.budget = programRollup.budget.map((b) => ({
        fundType: String(b?.fundType || ""),
        baseline: String(b?.baseline || ""),
        ytd: String(b?.ytd || ""),
        etc: String(b?.etc || ""),
        eac: String(b?.eac || ""),
        variance: String(b?.variance || "")
      }));
    }

    // Optional atomic update of B1–B9 driver scores + live overall recalculation
    if (scorecardScores && typeof scorecardScores === "object" && Array.isArray(record.scorecard)) {
      let scoreSum = 0;
      let scoreCount = 0;
      record.scorecard.forEach((drv) => {
        const raw = scorecardScores[drv.driverId];
        if (raw !== undefined && raw !== null && !Number.isNaN(Number(raw))) {
          const clamped = Math.max(0, Math.min(5, Math.round(Number(raw) * 10) / 10));
          drv.score = clamped;
        }
        scoreSum += Number(drv.score) || 0;
        scoreCount += 1;
      });
      if (scoreCount > 0) {
        const newMean = Math.round((scoreSum / scoreCount) * 10) / 10;
        record.overallScore = newMean;
        record.realizationPercentage = Math.round((newMean / (record.targetScore || 5.0)) * 100);
        // Keep active checkpoint score aligned
        const activeCp = record.checkpoints?.find(
          (cp) => cp.checkpointNumber === record.activeCheckpoint
        );
        if (activeCp) activeCp.score = newMean;
      }
      record.markModified("scorecard");
    }

    record.programRollup = updated;
    record.markModified("programRollup");
    await record.save();

    return res.status(200).json({
      success: true,
      message: "Program Dashboard figures & slide content saved.",
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[PROGRAM ROLLUP UPDATE ERROR]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update Program Executive Summary",
      error: error.message
    });
  }
};

/**
 * @desc    Update KPI-level RAG items (+/- add/remove/edit/N/A) & Benefits Owner Site RAG Override
 * @route   PUT /api/v1/benefits/kpis
 * @access  Private (Admin / SuperAdmin)
 */
export const updateSiteKpis = async (req, res) => {
  try {
    const userRole = (req.user?.role || "").toLowerCase();
    const isSuperAdmin = userRole === "superadmin";
    if (!isSuperAdmin && userRole !== "admin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }

    const { orgName, projectId, siteId, scorecard, overrideRag, overrideReason } = req.body;
    const orgTarget = resolveTenantOrg(req, orgName);
    const record = await findBenefitsDoc(orgTarget, false, false);
    if (!record) {
      return res
        .status(404)
        .json({ success: false, message: `Record for '${orgTarget}' not found.` });
    }

    // Ensure projects array is hydrated before mutating
    const hydrated = hydrateRecordWithRagAndProjects(record);
    if (!Array.isArray(record.projects) || record.projects.length === 0) {
      record.projects = hydrated.projects.map(({ siteRagCounts, ...p }) => ({
        ...p,
        sites: (p.sites || []).map(({ ragSummary, ...s }) => s)
      }));
    }

    const sanitizeScorecard = (sc = []) =>
      (sc || []).map((drv) => ({
        driverId: String(drv.driverId || ""),
        name: String(drv.name || ""),
        score: Number(drv.score) || 0,
        target: Number(drv.target) || 5.0,
        status: drv.status || "On Track",
        strategicPriority: drv.strategicPriority || "Human Capacity",
        measurableKpis: String(drv.measurableKpis || ""),
        evidence: String(drv.evidence || ""),
        kpis: Array.isArray(drv.kpis)
          ? drv.kpis.map((k, idx) => ({
              kpiId: String(k.kpiId || `${drv.driverId}-K${idx + 1}`),
              name: String(k.name || "Untitled KPI"),
              description: String(k.description || ""),
              category: ["Technical", "Survey", "Financial", "Adoption"].includes(k.category)
                ? k.category
                : "Technical",
              source: String(k.source || "Technical M365 Audit"),
              baseline: String(k.baseline || "n/a"),
              actualValue: String(k.actualValue || ""),
              variance: String(k.variance || "n/a"),
              thresholdRule: String(k.thresholdRule || ""),
              finding: String(k.finding || ""),
              mappingBasis: String(k.mappingBasis || ""),
              ragBasis: String(k.ragBasis || ""),
              ragStatus: ["Green", "Amber", "Red", "Not Quantified", "N/A"].includes(k.ragStatus)
                ? k.ragStatus
                : "Not Quantified"
            }))
          : []
      }));

    const validOverride = ["Auto", "Green", "Amber", "Red"].includes(overrideRag)
      ? overrideRag
      : undefined;

    const targetProjId = projectId || "P1";
    const targetSiteId = siteId || "P1-S1";
    const proj = record.projects.find((p) => p.projectId === targetProjId) || record.projects[0];
    const site = proj?.sites?.find((s) => s.siteId === targetSiteId) || proj?.sites?.[0];

    if (site) {
      if (Array.isArray(scorecard)) {
        site.scorecard = sanitizeScorecard(scorecard);
      }
      if (validOverride) {
        site.overrideRag = validOverride;
      }
      if (typeof overrideReason === "string") {
        site.overrideReason = overrideReason;
      }
    }

    // Keep top-level scorecard & override synced when updating the primary site (P1-S1)
    if (
      !siteId ||
      targetSiteId === "P1-S1" ||
      (proj?.projectId === "P1" && site?.siteId === proj?.sites?.[0]?.siteId)
    ) {
      if (Array.isArray(scorecard)) {
        record.scorecard = sanitizeScorecard(scorecard);
        record.markModified("scorecard");
      }
      if (validOverride) {
        record.siteOverrideRag = validOverride;
      }
      if (typeof overrideReason === "string") {
        record.siteOverrideReason = overrideReason;
      }
    }

    record.markModified("projects");
    await record.save();

    return res.status(200).json({
      success: true,
      message: "Site KPIs & RAG status saved successfully.",
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[SITE KPIS UPDATE ERROR]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update site KPIs",
      error: error.message
    });
  }
};

/**
 * @desc    Add a new Project Wave or Department Site (inheriting standard B1-B9 KPI template)
 * @route   POST /api/v1/benefits/projects
 * @access  Private (Admin / SuperAdmin)
 */
export const addProjectOrSite = async (req, res) => {
  try {
    const userRole = (req.user?.role || "").toLowerCase();
    const isSuperAdmin = userRole === "superadmin";
    if (!isSuperAdmin && userRole !== "admin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }

    const {
      orgName,
      mode = "site",
      projectId,
      projectName,
      siteName,
      departmentCode,
      goLiveDate,
      benefitsOwner
    } = req.body;

    const orgTarget = resolveTenantOrg(req, orgName);
    const record = await findBenefitsDoc(orgTarget, false, false);
    if (!record) {
      return res
        .status(404)
        .json({ success: false, message: `Record for '${orgTarget}' not found.` });
    }

    const hydrated = hydrateRecordWithRagAndProjects(record);
    if (!Array.isArray(record.projects) || record.projects.length === 0) {
      record.projects = hydrated.projects.map(({ siteRagCounts, ...p }) => ({
        ...p,
        sites: (p.sites || []).map(({ ragSummary, ...s }) => s)
      }));
    }

    // Clone standard org B1-B9 KPI template with clean initial values for new sites (preserving Survey vs Technical source)
    const templateScorecard = hydrateScorecardKpis(record.scorecard || []).map((drv) => ({
      ...drv,
      score: 0,
      status: "Progressing",
      evidence: "Pending site baseline assessment",
      kpis: (drv.kpis || []).map((k, idx) => ({
        kpiId: `${drv.driverId}-K${idx + 1}`,
        name: k.name,
        description: k.description || "",
        category: k.category || "Technical",
        source: k.source || (k.category === "Survey" ? "Survey Results" : "Technical M365 Audit"),
        baseline: "n/a",
        actualValue: "Pending",
        variance: "n/a",
        thresholdRule: k.thresholdRule || "",
        finding: "",
        mappingBasis: k.mappingBasis || "",
        ragBasis: k.ragBasis || "",
        ragStatus: "Not Quantified"
      }))
    }));

    const buildNewSite = (pId, nextIdx) => ({
      siteId: `${pId}-S${nextIdx}`,
      siteName: String(siteName || `Department Site ${nextIdx}`).trim(),
      departmentCode: String(departmentCode || `DEPT-${nextIdx}`)
        .trim()
        .toUpperCase(),
      goLiveDate: String(goLiveDate || "TBD").trim(),
      benefitsOwner: String(benefitsOwner || "TBD").trim(),
      overrideRag: "Auto",
      overrideReason: "",
      scorecard: templateScorecard,
      outcomes: createZeroOutcomes(),
      needsAttention: []
    });

    if (mode === "project") {
      const nextProjNum = record.projects.length + 1;
      const newProjId = `P${nextProjNum}`;
      const newProject = {
        projectId: newProjId,
        projectName: String(projectName || `Project ${nextProjNum}`).trim(),
        status: "Active",
        sites: siteName ? [buildNewSite(newProjId, 1)] : []
      };
      record.projects.push(newProject);
    } else {
      const targetProj =
        record.projects.find((p) => p.projectId === projectId) || record.projects[0];
      const nextSiteNum = (targetProj.sites?.length || 0) + 1;
      targetProj.sites = targetProj.sites || [];
      targetProj.sites.push(buildNewSite(targetProj.projectId, nextSiteNum));
    }

    record.markModified("projects");
    await record.save();

    return res.status(201).json({
      success: true,
      message: mode === "project" ? "New Project added." : "New Department Site added.",
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[ADD PROJECT/SITE ERROR]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to add project or site",
      error: error.message
    });
  }
};

/**
 * @desc    Delete a Department Site from a Project
 * @route   DELETE /api/v1/benefits/projects/:projectId/sites/:siteId
 * @access  Private (Admin / SuperAdmin)
 */
export const deleteProjectSite = async (req, res) => {
  try {
    const userRole = (req.user?.role || "").toLowerCase();
    const isSuperAdmin = userRole === "superadmin";
    if (!isSuperAdmin && userRole !== "admin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }

    const { projectId, siteId } = req.params;
    const orgTarget = resolveTenantOrg(req, req.query.orgName);
    const record = await findBenefitsDoc(orgTarget, false, false);
    if (!record) {
      return res
        .status(404)
        .json({ success: false, message: `Record for '${orgTarget}' not found.` });
    }

    const proj = (record.projects || []).find((p) => p.projectId === projectId);
    if (!proj) {
      return res.status(404).json({ success: false, message: "Project not found." });
    }

    if (projectId === "P1" && siteId === "P1-S1") {
      return res
        .status(400)
        .json({ success: false, message: "Primary baseline site (PRM) cannot be deleted." });
    }

    proj.sites = (proj.sites || []).filter((s) => s.siteId !== siteId);
    record.markModified("projects");
    await record.save();

    return res.status(200).json({
      success: true,
      message: "Site removed.",
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[DELETE SITE ERROR]", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete site",
      error: error.message
    });
  }
};

/**
 * @desc    Export Benefits Realization data as visually stunning Excel workbook (.xlsx)
 * @route   GET /api/v1/benefits/export-excel
 * @access  Private (flexibleProtect)
 */
export const exportBenefitsExcel = async (req, res) => {
  try {
    const orgQuery = resolveTenantOrg(req, req.query.orgName);
    const rawData = await findBenefitsDoc(orgQuery, true);

    if (!rawData) {
      return res.status(404).json({ message: "Benefits record not found" });
    }
    const data = hydrateRecordWithRagAndProjects(rawData);

    // Support site-specific Excel export when projectId/siteId are provided
    let exportData = data;
    const { projectId, siteId } = req.query;
    if (projectId || siteId) {
      const targetProj = (data.projects || []).find((p) => !projectId || p.projectId === projectId);
      const targetSite = (targetProj?.sites || []).find((s) => !siteId || s.siteId === siteId);
      if (targetSite) {
        const siteScorecard = targetSite.scorecard || data.scorecard;
        exportData = {
          ...data,
          projectName: targetProj?.projectName || "Project 1 — Admin Group 1",
          businessUnit: targetSite.siteName || data.businessUnit,
          goLiveDate: targetSite.goLiveDate || data.goLiveDate,
          scorecard: siteScorecard,
          outcomes: targetSite.outcomes || data.outcomes,
          needsAttention: Array.isArray(targetSite.needsAttention)
            ? targetSite.needsAttention
            : data.needsAttention,
          ragSummary: targetSite.ragSummary || data.ragSummary,
          siteOverrideRag: targetSite.overrideRag || "Auto",
          siteOverrideReason: targetSite.overrideReason || ""
        };
      }
    }

    const buffer = await buildSixTabBenefitsWorkbook(exportData);

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${data.orgName.replace(/\s+/g, "_")}_Benefits_Realization_Scorecard.xlsx"`
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    return res.send(Buffer.from(buffer));
  } catch (error) {
    console.error("[BENEFITS EXPORT ERROR]", error);
    return res.status(500).json({ message: "Failed to export Excel report", error: error.message });
  }
};

/**
 * @desc    Import 04 Benefits Tracker Excel (.xlsx / .xls) to update a site's KPIs, RAG, outcomes & focus areas
 * @route   POST /api/v1/benefits/import-excel
 * @access  Private (Admin / SuperAdmin)
 */
export const importBenefitsExcel = async (req, res) => {
  try {
    const userRole = (req.user?.role || "").toLowerCase();
    const isSuperAdmin = userRole === "superadmin";
    if (!isSuperAdmin && userRole !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only Admins or SuperAdmins can import Benefits Tracker workbooks."
      });
    }

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: "Please upload a valid .xlsx or .xls Benefits Tracker Excel file."
      });
    }

    const { orgName, projectId, siteId, dryRun } = req.body || {};
    const orgTarget = resolveTenantOrg(req, orgName);
    const record = await findBenefitsDoc(orgTarget, false, false);

    if (!record) {
      return res.status(404).json({
        success: false,
        message: `Benefits Realization record for '${orgTarget}' not found.`
      });
    }

    const hydrated = hydrateRecordWithRagAndProjects(record);
    if (!Array.isArray(record.projects) || record.projects.length === 0) {
      record.projects = hydrated.projects.map(({ siteRagCounts, ...p }) => ({
        ...p,
        sites: (p.sites || []).map(({ ragSummary, ...s }) => s)
      }));
    }

    const pIdx = projectId
      ? record.projects.findIndex((p) => p.projectId === projectId)
      : 0;
    const targetProj = record.projects[pIdx >= 0 ? pIdx : 0];
    if (!targetProj || !Array.isArray(targetProj.sites) || targetProj.sites.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Target project/site not found."
      });
    }

    const sIdx = siteId
      ? targetProj.sites.findIndex((s) => s.siteId === siteId)
      : 0;
    const targetSite = targetProj.sites[sIdx >= 0 ? sIdx : 0];
    const isPrimarySite = (pIdx >= 0 ? pIdx : 0) === 0 && (sIdx >= 0 ? sIdx : 0) === 0;

    const parsed = parseBenefitsTrackerWorkbook(
      req.file.buffer,
      targetSite.scorecard || record.scorecard || []
    );

    if (String(dryRun).toLowerCase() === "true") {
      return res.status(200).json({
        success: true,
        dryRun: true,
        siteName: targetSite.siteName,
        projectName: targetProj.projectName,
        sheetUsed: parsed.sheetUsed,
        summary: parsed.summary
      });
    }

    targetSite.scorecard = parsed.scorecard;

    if (parsed.outcomesPatch && Object.keys(parsed.outcomesPatch).length > 0) {
      const baseOutcomes = targetSite.outcomes?.toObject
        ? targetSite.outcomes.toObject()
        : targetSite.outcomes
          ? { ...targetSite.outcomes }
          : createZeroOutcomes();
      targetSite.outcomes = {
        ...baseOutcomes,
        ...parsed.outcomesPatch
      };
    }

    if (Array.isArray(parsed.needsAttention) && parsed.needsAttention.length > 0) {
      targetSite.needsAttention = parsed.needsAttention;
    }

    if (isPrimarySite) {
      record.scorecard = targetSite.scorecard;
      if (targetSite.outcomes) record.outcomes = targetSite.outcomes;
      if (Array.isArray(targetSite.needsAttention)) {
        record.needsAttention = targetSite.needsAttention;
      }
    }

    record.markModified("projects");
    await record.save();

    return res.status(200).json({
      success: true,
      message: `Imported ${parsed.summary.kpisCount} KPIs across ${parsed.summary.benefitsCount} benefits into ${targetSite.siteName}.`,
      summary: parsed.summary,
      data: hydrateRecordWithRagAndProjects(record)
    });
  } catch (error) {
    console.error("[BENEFITS IMPORT EXCEL ERROR]", error);
    return res.status(400).json({
      success: false,
      message: error.message || "Failed to import Benefits Tracker Excel file."
    });
  }
};

/**
 * Helper: Safely escape XML characters
 */
const escapeXml = (str) =>
  (str || "")
    .toString()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

/**
 * @desc    Export dynamic 11-slide PowerPoint presentation (.pptx) injected with live MongoDB values
 * @route   GET /api/v1/benefits/export-pptx
 * @access  Private (flexibleProtect)
 */
export const exportBenefitsPptx = async (req, res) => {
  try {
    const orgQuery = resolveTenantOrg(req, req.query.orgName);
    const deckType = (req.query.type || "prm").toString().toLowerCase();
    const rawData = await findBenefitsDoc(orgQuery, true);

    if (!rawData) {
      return res.status(404).json({ message: "Benefits realization data not found" });
    }
    let data = hydrateRecordWithRagAndProjects(rawData);

    // Support site-specific PPTX export when projectId/siteId are provided (keeping programSiteRagCounts program-wide)
    const { projectId: reqProjId, siteId: reqSiteId } = req.query;
    if (reqProjId || reqSiteId) {
      const tProj = (data.projects || []).find((p) => !reqProjId || p.projectId === reqProjId);
      const tSite = (tProj?.sites || []).find((s) => !reqSiteId || s.siteId === reqSiteId);
      if (tSite) {
        const siteSc = tSite.scorecard || data.scorecard;
        const prios = ["Human Capacity", "Technology Utilization", "Campus Development"];
        const sitePrioSummary = prios.map((prio) => {
          const matched = siteSc.filter((d) => (d.strategicPriority || "Human Capacity") === prio);
          const pRag = computeRagSummary(
            matched.flatMap((d) => d.kpis || []),
            "Auto"
          );
          return { priority: prio, driverIds: matched.map((d) => d.driverId), ...pRag };
        });
        data = {
          ...data,
          businessUnit: tSite.siteName || data.businessUnit,
          scorecard: siteSc,
          ragSummary: tSite.ragSummary || data.ragSummary,
          priorityRagSummary: sitePrioSummary,
          siteOverrideRag: tSite.overrideRag || "Auto"
        };
      }
    }

    const overallScore = (Number(data.overallScore) || 3.9).toFixed(1);
    const targetScore = (Number(data.targetScore) || 5.0).toFixed(1);
    const realizationPct = Math.round(Number(data.realizationPercentage) || 78);

    // If type=program, export the 2-slide Program Benefits Roll-up Dashboard PPTX
    if (deckType === "program") {
      const progTemplatePath = path.resolve(
        __dirname,
        "../templates/Langara_Program_Benefits_Template.pptx"
      );
      if (!fs.existsSync(progTemplatePath)) {
        return res.status(500).json({ message: "Program Benefits template not found on server" });
      }
      const progBuffer = fs.readFileSync(progTemplatePath);
      const progZip = await JSZip.loadAsync(progBuffer);

      // Slide 1 of Program Benefits Dashboard: Redesigned Executive Storytelling Summary
      let progSlide1 = await progZip.file("ppt/slides/slide1.xml")?.async("string");
      if (progSlide1) {
        const pr = data.programRollup || {};

        // Helper for exact single-run text replacement
        const replaceText = (orig, nextVal) => {
          if (typeof nextVal === "string" && nextVal.length > 0 && nextVal !== orig) {
            progSlide1 = progSlide1.replace(escapeXml(orig), escapeXml(nextVal));
          }
        };

        // 1. Header & Narrative
        replaceText("Langara Collaboration Platform (LCP) Program", pr.programTitle);
        replaceText("Turning technology investment into organizational value", pr.programSubtitle);
        const metaLine = `${pr.summaryLabel || "Executive Benefits Summary"}  |  Reporting date: ${pr.reportingDate || "November 27, 2026"}`;
        replaceText("Executive Benefits Summary  |  Reporting date: November 27, 2026", metaLine);
        replaceText(
          "The LCP Program is beginning to translate digital investment into measurable organizational value through improved collaboration, stronger information management, better technology utilization, and operational efficiencies across new department sites.",
          pr.executiveNarrative
        );

        // 2. Three KPI Cards
        replaceText("Investment to date", pr.investmentLabel);
        replaceText("$612,433", pr.investmentValue);
        replaceText("FY27 actual spend against $1.49M baseline budget", pr.investmentSubtext);

        replaceText("Delivery progress", pr.deliveryLabel);
        replaceText("5 of 9", pr.deliveryValue);
        replaceText("New sites in operation | Project 1 of 7", pr.deliverySubtext);

        replaceText("Forecast position", pr.forecastLabel);
        replaceText("8%", pr.forecastValue);
        replaceText("Favorable variance to FY27 baseline budget", pr.forecastSubtext);

        // 3. Section Divider
        replaceText(
          "LCP Program – Progress to Full Realization (KPI-Level RAG)",
          pr.realizationSectionTitle
        );

        // 4. Four KPI-Level RAG Distribution Cards (Green / Amber / Red counts + Grey Excluded — NO out-of-5 averages!)
        const pRagList = data.priorityRagSummary || [];
        const pH = pRagList.find((p) => p.priority === "Human Capacity") || {
          green: 6,
          amber: 3,
          red: 0,
          notQuantified: 0,
          na: 0,
          greenPct: 67
        };
        const pT = pRagList.find((p) => p.priority === "Technology Utilization") || {
          green: 7,
          amber: 0,
          red: 1,
          notQuantified: 0,
          na: 0,
          greenPct: 88
        };
        const pC = pRagList.find((p) => p.priority === "Campus Development") || {
          green: 4,
          amber: 0,
          red: 0,
          notQuantified: 1,
          na: 0,
          greenPct: 100
        };
        const oRag = data.ragSummary || {
          green: 17,
          amber: 3,
          red: 1,
          notQuantified: 1,
          na: 0,
          greenPct: 81,
          effectiveRag: "Green"
        };
        const siteCounts = data.programSiteRagCounts || { green: 1, amber: 0, red: 0, total: 1 };

        // Replace live percentages inside the 4 RAG donut rings
        progSlide1 = progSlide1
          .replace("<a:t>67%</a:t>", `<a:t>${pH.greenPct}%</a:t>`)
          .replace("<a:t>88%</a:t>", `<a:t>${pT.greenPct}%</a:t>`)
          .replace("<a:t>100%</a:t>", `<a:t>${pC.greenPct}%</a:t>`)
          .replace("<a:t>81%</a:t>", `<a:t>${oRag.greenPct}%</a:t>`);

        // Replace live G/A/R count lines per card
        progSlide1 = progSlide1
          .replace("<a:t>●  6 Green</a:t>", `<a:t>●  ${pH.green} Green</a:t>`)
          .replace("<a:t>●  3 Amber</a:t>", `<a:t>●  ${pH.amber} Amber</a:t>`)
          .replace("<a:t>●  0 Red</a:t>", `<a:t>●  ${pH.red} Red</a:t>`)
          .replace("<a:t>●  7 Green</a:t>", `<a:t>●  ${pT.green} Green</a:t>`)
          .replace("<a:t>●  0 Amber</a:t>", `<a:t>●  ${pT.amber} Amber</a:t>`)
          .replace("<a:t>●  1 Red</a:t>", `<a:t>●  ${pT.red} Red</a:t>`)
          .replace("<a:t>●  4 Green</a:t>", `<a:t>●  ${pC.green} Green</a:t>`)
          .replace("<a:t>●  0 Amber</a:t>", `<a:t>●  ${pC.amber} Amber</a:t>`)
          .replace("<a:t>●  0 Red</a:t>", `<a:t>●  ${pC.red} Red</a:t>`)
          .replace("<a:t>●  17 Green</a:t>", `<a:t>●  ${oRag.green} Green</a:t>`)
          .replace("<a:t>●  3 Amber</a:t>", `<a:t>●  ${oRag.amber} Amber</a:t>`)
          .replace("<a:t>●  1 Red</a:t>", `<a:t>●  ${oRag.red} Red</a:t>`);

        // Replace Grey (Excluded) & Site Roll-up notes
        const hGrey = (pH.notQuantified || 0) + (pH.na || 0);
        const tGrey = (pT.notQuantified || 0) + (pT.na || 0);
        const cGrey = (pC.notQuantified || 0) + (pC.na || 0);
        const oGrey = (oRag.notQuantified || 0) + (oRag.na || 0);
        progSlide1 = progSlide1
          .replace("<a:t>0 Grey (Excluded)</a:t>", `<a:t>${hGrey} Grey (Excluded)</a:t>`)
          .replace("<a:t>0 Grey (Excluded)</a:t>", `<a:t>${tGrey} Grey (Excluded)</a:t>`)
          .replace("<a:t>1 Grey (Excluded)</a:t>", `<a:t>${cGrey} Grey (Excluded)</a:t>`)
          .replace(
            "<a:t>Site RAG: GREEN (1 Grey Excl.)</a:t>",
            `<a:t>Site RAG: ${escapeXml((oRag.effectiveRag || "Green").toUpperCase())} (${oGrey} Grey Excl.)</a:t>`
          )
          .replace(
            "<a:t>1 Site: 1G • 0A • 0R</a:t>",
            `<a:t>${siteCounts.total} ${siteCounts.total === 1 ? "Site" : "Sites"}: ${siteCounts.green}G • ${siteCounts.amber}A • ${siteCounts.red}R</a:t>`
          );

        // 5. Early Evidence of Organizational Value (4 cards)
        replaceText("Early Evidence of Organizational Value", pr.earlyEvidenceTitle);
        const defaultEvidence = [
          {
            title: "Folders reduced 541 to 44 (-91.9%)",
            description: "to simplify navigation and information access"
          },
          {
            title: "Duplicate files reduced by 58.1%",
            description: "to strengthen a single source of truth"
          },
          {
            title: "Storage reduced by 15.1%",
            description: "for more efficient use of digital resources"
          },
          {
            title: "100% staff training completion",
            description: "in the PRM pilot, indicating strong early adoption readiness"
          }
        ];
        const liveEvidence = Array.isArray(pr.earlyEvidence) ? pr.earlyEvidence : [];
        defaultEvidence.forEach((defEv, idx) => {
          const liveEv = liveEvidence[idx];
          if (liveEv) {
            replaceText(defEv.title, liveEv.title);
            replaceText(defEv.description, liveEv.description);
          }
        });

        // 6. Next Value Opportunity & Footer
        replaceText("Next Value Opportunity", pr.nextOpportunityTitle);
        replaceText(
          "Scale adoption across remaining departments, strengthen information governance, and validate productivity and financial benefits as the program matures.",
          pr.nextOpportunityText
        );
        replaceText(
          "Early operational evidence shown; unquantified financial KPIs shown as Grey and excluded from RAG %.",
          pr.footerNote
        );
        const footerRight = `Program Sponsor: ${pr.programSponsor || "Justin Yau"}   |   Program Manager: ${pr.programManager || "Seynabou Diack"}`;
        replaceText(
          "Program Sponsor: Justin Yau   |   Program Manager: Seynabou Diack",
          footerRight
        );

        progZip.file("ppt/slides/slide1.xml", progSlide1);

        // 7. Update native PowerPoint 3-Slice RAG Donut Charts (chart1..chart4: Green, Amber, Red)
        const chartUpdates = [
          { file: "ppt/charts/chart1.xml", vals: [pH.green, pH.amber, pH.red] },
          { file: "ppt/charts/chart2.xml", vals: [pT.green, pT.amber, pT.red] },
          { file: "ppt/charts/chart3.xml", vals: [pC.green, pC.amber, pC.red] },
          { file: "ppt/charts/chart4.xml", vals: [oRag.green, oRag.amber, oRag.red] }
        ];
        for (const cu of chartUpdates) {
          let cXml = await progZip.file(cu.file)?.async("string");
          if (cXml) {
            const [g, a, r] = cu.vals;
            const safeVals = g + a + r > 0 ? [g, a, r] : [1, 0, 0];
            cXml = cXml.replace(/<c:val>[\s\S]*?<\/c:val>/, (valBlock) => {
              let ptIdx = 0;
              return valBlock.replace(/<c:pt idx="\d+"><c:v>[^<]+<\/c:v><\/c:pt>/g, (m) => {
                if (ptIdx < 3) {
                  const rep = `<c:pt idx="${ptIdx}"><c:v>${safeVals[ptIdx]}</c:v></c:pt>`;
                  ptIdx++;
                  return rep;
                }
                return m;
              });
            });
            progZip.file(cu.file, cXml);
          }
        }
      }

      let progSlide2 = await progZip.file("ppt/slides/slide2.xml")?.async("string");
      if (progSlide2) {
        const s2SiteRag =
          data.ragSummary ||
          computeRagSummary(
            (data.scorecard || []).flatMap((d) => d.kpis || []),
            data.siteOverrideRag || "Auto"
          );
        const s2Grey = (s2SiteRag.notQuantified || 0) + (s2SiteRag.na || 0);
        const s2Eff = String(s2SiteRag.effectiveRag || "Green").toUpperCase();
        const s2Subtitle = `Site-Level KPI RAG Scorecard (Drivers B1 – B9)  •  ${s2SiteRag.green}G • ${s2SiteRag.amber}A • ${s2SiteRag.red}R • ${s2Grey} Grey  •  Site RAG: ${s2Eff} (${s2SiteRag.greenPct}% Green)`;
        progSlide2 = progSlide2.replace(
          "Site-Level KPI RAG Scorecard (Drivers B1 – B9)  •  30G • 7A • 3R • 1 Grey  •  Site RAG: GREEN (75% Green)",
          escapeXml(s2Subtitle)
        );

        const templateDrivers = [
          {
            id: "B1",
            rag: "3G • 1A • 1R",
            pct: "60%",
            status: "AMBER",
            ev: "227 active cloud files; 4.5/5 version control survey; 40.2% ROT reduction (2,175 -> 1,300 files)."
          },
          {
            id: "B2",
            rag: "4G • 0A • 1R",
            pct: "80%",
            status: "GREEN",
            ev: "4.5/5 restricted access confidence; 0 'Everyone' grants; 0% Purview labels (205 files unlabelled)."
          },
          {
            id: "B3",
            rag: "3G • 1A • 0R",
            pct: "75%",
            status: "GREEN",
            ev: "4.5/5 support awareness; 15.1% storage reduction (3.90 -> 3.31 GB); 0 path length errors."
          },
          {
            id: "B4",
            rag: "0G • 1A • 0R",
            pct: "0%",
            status: "RED",
            ev: "3.5/5 off-site work ease; OneDrive sync coaching required to replace manual file uploads."
          },
          {
            id: "B5",
            rag: "5G • 1A • 1R",
            pct: "71%",
            status: "AMBER",
            ev: "Single source of truth; folder depth 8 -> 2 (-75%), folders 541 -> 44 (-91.9%), duplicates -58.1%."
          },
          {
            id: "B6",
            rag: "1G • 1A • 0R",
            pct: "50%",
            status: "AMBER",
            ev: "4.0/5 collaboration ease; workflow transition underway across PRM libraries."
          },
          {
            id: "B7",
            rag: "5G • 1A • 0R",
            pct: "83%",
            status: "GREEN",
            ev: "5.0/5 metadata confidence; generic filenames reduced 347 -> 41 (-88.2%)."
          },
          {
            id: "B8",
            rag: "9G • 0A • 0R",
            pct: "100%",
            status: "GREEN",
            ev: "4.5/5 training satisfaction, 4.5/5 team responsiveness; 100% staff training completion (2/2 PRM staff)."
          },
          {
            id: "B9",
            rag: "0G • 1A • 1 Grey",
            pct: "0%",
            status: "AMBER",
            ev: "15.1% storage reduction (3.90 -> 3.31 GB); dollar savings Not Quantified (Grey, excluded from %)."
          }
        ];

        if (Array.isArray(data.scorecard)) {
          templateDrivers.forEach((td) => {
            const liveDriver = data.scorecard.find((d) => d.driverId === td.id);
            if (!liveDriver) return;
            const dRag = computeRagSummary(liveDriver.kpis || [], "Auto");
            const dGrey = (dRag.notQuantified || 0) + (dRag.na || 0);
            const liveRagStr =
              dGrey > 0 && dRag.red === 0
                ? `${dRag.green}G • ${dRag.amber}A • ${dGrey} Grey`
                : dGrey > 0
                  ? `${dRag.green}G • ${dRag.amber}A • ${dRag.red}R • ${dGrey} Grey`
                  : `${dRag.green}G • ${dRag.amber}A • ${dRag.red}R`;
            const livePctStr = `${dRag.greenPct}%`;
            const liveStatusStr = String(dRag.effectiveRag || td.status).toUpperCase();

            const idTag = `<a:t>${td.id}</a:t>`;
            const idPos = progSlide2.indexOf(idTag);
            if (idPos !== -1) {
              const nextRowPos = progSlide2.indexOf("</a:tr>", idPos);
              if (nextRowPos !== -1) {
                let rowXml = progSlide2.substring(idPos, nextRowPos);
                rowXml = rowXml
                  .replace(`<a:t>${td.rag}</a:t>`, `<a:t>${escapeXml(liveRagStr)}</a:t>`)
                  .replace(`<a:t>${td.pct}</a:t>`, `<a:t>${escapeXml(livePctStr)}</a:t>`)
                  .replace(`<a:t>${td.status}</a:t>`, `<a:t>${escapeXml(liveStatusStr)}</a:t>`);
                if (liveDriver.evidence && liveDriver.evidence !== td.ev) {
                  rowXml = rowXml.replace(escapeXml(td.ev), escapeXml(liveDriver.evidence));
                }
                progSlide2 =
                  progSlide2.substring(0, idPos) + rowXml + progSlide2.substring(nextRowPos);
              }
            }
          });
        }

        // Update bottom SITE summary row
        const sitePos = progSlide2.indexOf("<a:t>SITE</a:t>");
        if (sitePos !== -1) {
          const endSiteRow = progSlide2.indexOf("</a:tr>", sitePos);
          if (endSiteRow !== -1) {
            let siteRowXml = progSlide2.substring(sitePos, endSiteRow);
            siteRowXml = siteRowXml
              .replace(
                "<a:t>30G • 7A • 3R</a:t>",
                `<a:t>${s2SiteRag.green}G • ${s2SiteRag.amber}A • ${s2SiteRag.red}R</a:t>`
              )
              .replace("<a:t>75%</a:t>", `<a:t>${s2SiteRag.greenPct}%</a:t>`)
              .replace("<a:t>GREEN</a:t>", `<a:t>${escapeXml(s2Eff)}</a:t>`);
            progSlide2 =
              progSlide2.substring(0, sitePos) + siteRowXml + progSlide2.substring(endSiteRow);
          }
        }
        progZip.file("ppt/slides/slide2.xml", progSlide2);
      }

      // Slide 3 of Program Roll-Up Deck: Strategic Alignment Benefits Map & FY27 Program Budget
      let progSlide3 = await progZip.file("ppt/slides/slide3.xml")?.async("string");
      if (progSlide3) {
        const pr = data.programRollup || {};
        const repS3 = (orig, val) => {
          if (typeof val === "string" && val.length > 0 && val !== orig) {
            progSlide3 = progSlide3.replace(escapeXml(orig), escapeXml(val));
          }
        };

        repS3(
          "Reporting Date: November 27, 2026",
          `Reporting Date: ${pr.reportingDate || "November 27, 2026"}`
        );
        repS3("Project 1 of 7", `Project ${pr.projectProgress || "1 of 7"}`);
        repS3("5 of 9 in Project 1", pr.newSitesInOperation || "5 of 9 in Project 1");
        repS3(
          "Approx. 20 Teams  |  Apr 1, 2025 - Jan 31, 2028",
          `Approx. ${pr.approxTeamsRemaining ?? 20} Teams  |  ${pr.startDate || "Apr 1, 2025"} - ${pr.endDate || "Jan 31, 2028"}`
        );
        repS3(
          "Program Sponsor: Justin Yau   |   Program Manager: Seynabou Diack",
          `Program Sponsor: ${pr.programSponsor || "Justin Yau"}   |   Program Manager: ${pr.programManager || "Seynabou Diack"}`
        );

        // Update B1-B9 Benefits Map KPI RAG counts & strategic priorities per row
        const s3Drivers = [
          {
            id: "B1",
            label: "B1  Improved collaboration and productivity",
            rag: "3G • 1A • 1R",
            prio: "Human Capacity"
          },
          {
            id: "B4",
            label: "B4  Enable remote work and mobility",
            rag: "0G • 1A • 0R",
            prio: "Human Capacity"
          },
          {
            id: "B6",
            label: "B6  Streamlined processes",
            rag: "1G • 1A • 0R",
            prio: "Human Capacity"
          },
          { id: "B8", label: "B8  Improved adoption", rag: "9G • 0A • 0R", prio: "Human Capacity" },
          {
            id: "B2",
            label: "B2  Enhanced data security and compliance",
            rag: "4G • 0A • 1R",
            prio: "Technology Utilization"
          },
          {
            id: "B5",
            label: "B5  Improved decision-making &amp; BI",
            rag: "5G • 1A • 1R",
            prio: "Technology Utilization"
          },
          {
            id: "B7",
            label: "B7  Standardization",
            rag: "5G • 1A • 0R",
            prio: "Technology Utilization"
          },
          {
            id: "B3",
            label: "B3  Simplified IT management",
            rag: "3G • 1A • 0R",
            prio: "Campus Development"
          },
          {
            id: "B9",
            label: "B9  Cost savings",
            rag: "0G • 1A • 1 Grey",
            prio: "Campus Development"
          }
        ];
        if (Array.isArray(data.scorecard)) {
          s3Drivers.forEach((td) => {
            const live = data.scorecard.find((d) => d.driverId === td.id);
            if (!live) return;
            const pos = progSlide3.indexOf(td.label);
            if (pos === -1) return;
            const rowStart = progSlide3.lastIndexOf("<a:tr", pos);
            const rowEnd = progSlide3.indexOf("</a:tr>", pos);
            if (rowStart === -1 || rowEnd === -1) return;
            let rowXml = progSlide3.substring(rowStart, rowEnd);
            const drvRag = computeRagSummary(live.kpis || [], "Auto");
            const greyCount = (drvRag.notQuantified || 0) + (drvRag.na || 0);
            const liveRagText =
              greyCount > 0 && drvRag.red === 0
                ? `${drvRag.green}G • ${drvRag.amber}A • ${greyCount} Grey`
                : greyCount > 0
                  ? `${drvRag.green}G • ${drvRag.amber}A • ${drvRag.red}R • ${greyCount} Grey`
                  : `${drvRag.green}G • ${drvRag.amber}A • ${drvRag.red}R`;
            rowXml = rowXml.replace(`<a:t>${td.rag}</a:t>`, `<a:t>${escapeXml(liveRagText)}</a:t>`);
            if (live.strategicPriority && live.strategicPriority !== td.prio) {
              rowXml = rowXml.replace(
                `<a:t>${td.prio}</a:t>`,
                `<a:t>${escapeXml(live.strategicPriority)}</a:t>`
              );
            }
            progSlide3 = progSlide3.substring(0, rowStart) + rowXml + progSlide3.substring(rowEnd);
          });
        }

        // Update FY27 Budget rows dynamically
        const defBudget = [
          {
            fundType: "Operating (FY27)",
            baseline: "$9,352",
            ytd: "$7,862",
            etc: "$1,490",
            eac: "$9,352",
            variance: "0%"
          },
          {
            fundType: "Capital (FY27)",
            baseline: "$1,481,566",
            ytd: "$604,571",
            etc: "$763,194",
            eac: "$1,367,765",
            variance: "8%"
          },
          {
            fundType: "TOTAL",
            baseline: "$1,490,918",
            ytd: "$612,433",
            etc: "$764,684",
            eac: "$1,377,117",
            variance: "8%"
          }
        ];
        const liveBudget = Array.isArray(pr.budget) ? pr.budget : [];
        defBudget.forEach((db, idx) => {
          const lb = liveBudget[idx];
          if (!lb) return;
          const pos = progSlide3.indexOf(`<a:t>${db.fundType}</a:t>`);
          if (pos === -1) return;
          const rowStart = progSlide3.lastIndexOf("<a:tr", pos);
          const rowEnd = progSlide3.indexOf("</a:tr>", pos);
          if (rowStart === -1 || rowEnd === -1) return;
          let rowXml = progSlide3.substring(rowStart, rowEnd);
          ["fundType", "baseline", "ytd", "etc", "eac", "variance"].forEach((k) => {
            if (lb[k] && lb[k] !== db[k]) {
              rowXml = rowXml.replace(
                `<a:t>${escapeXml(db[k])}</a:t>`,
                `<a:t>${escapeXml(lb[k])}</a:t>`
              );
            }
          });
          progSlide3 = progSlide3.substring(0, rowStart) + rowXml + progSlide3.substring(rowEnd);
        });

        progZip.file("ppt/slides/slide3.xml", progSlide3);
      }

      const progOut = await progZip.generateAsync({
        type: "nodebuffer",
        compression: "DEFLATE",
        compressionOptions: { level: 6 }
      });

      const safeOrg = (data.orgName || "Langara_LCP").replace(/\s+/g, "_");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${safeOrg}_Program_Benefits_Dashboard.pptx"`
      );
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation"
      );
      return res.send(progOut);
    }

    const templatePath = path.resolve(__dirname, "../templates/Langara_PRM_Master_Template.pptx");
    if (!fs.existsSync(templatePath)) {
      return res.status(500).json({ message: "Master PowerPoint template not found on server" });
    }

    const templateBuffer = fs.readFileSync(templatePath);
    const zip = await JSZip.loadAsync(templateBuffer);

    // 1. SLIDE 4: Executive Realization Dashboard (Overall Score, 4 Pillars, Outcomes)
    let slide4Xml = await zip.file("ppt/slides/slide4.xml")?.async("string");
    if (slide4Xml) {
      slide4Xml = slide4Xml
        .replace(/<a:t>3\.9<\/a:t>/g, `<a:t>${escapeXml(overallScore)}</a:t>`)
        .replace(
          /<a:t>\/ 5\.0 \(78%\)<\/a:t>/g,
          `<a:t>/ ${escapeXml(targetScore)} (${realizationPct}%)</a:t>`
        );

      // Update 4 Pillars statuses if modified in DB
      if (Array.isArray(data.pillars)) {
        const deliv = data.pillars.find((p) => p.name?.toLowerCase().includes("delivery"));
        const adopt = data.pillars.find((p) => p.name?.toLowerCase().includes("adoption"));
        const benef = data.pillars.find((p) => p.name?.toLowerCase().includes("benefit"));
        const risk = data.pillars.find((p) => p.name?.toLowerCase().includes("risk"));

        if (benef?.status) {
          slide4Xml = slide4Xml.replace(
            /<a:t>Progressing<\/a:t>/,
            `<a:t>${escapeXml(benef.status)}</a:t>`
          );
        }
        if (risk?.status) {
          slide4Xml = slide4Xml.replace(
            /<a:t>Monitor<\/a:t>/,
            `<a:t>${escapeXml(risk.status)}</a:t>`
          );
        }
        if (deliv?.status && deliv.status !== "On Track") {
          slide4Xml = slide4Xml.replace(
            /<a:t>On Track<\/a:t>/,
            `<a:t>${escapeXml(deliv.status)}</a:t>`
          );
        }
        if (adopt?.status && adopt.status !== "On Track") {
          // Replace second occurrence if adoption changed
          let count = 0;
          slide4Xml = slide4Xml.replace(/<a:t>On Track<\/a:t>/g, (match) => {
            count++;
            return count === 2 ? `<a:t>${escapeXml(adopt.status)}</a:t>` : match;
          });
        }
      }

      // Update Outcomes if modified in DB
      if (data.outcomes?.folderCount) {
        const fc = data.outcomes.folderCount;
        const pct = Math.abs(Number(fc.percentChange) || 91.9).toFixed(1);
        slide4Xml = slide4Xml
          .replace(/•  91\.9% Fewer Folders/g, `•  ${pct}% Fewer Folders`)
          .replace(/541 reduced to 44/g, `${fc.baseline ?? 541} reduced to ${fc.current ?? 44}`);
      }
      if (data.outcomes?.duplicateFiles) {
        const df = data.outcomes.duplicateFiles;
        const pct = Math.abs(Number(df.percentChange) || 58.1).toFixed(1);
        slide4Xml = slide4Xml
          .replace(/•  58\.1% Fewer Duplicate Files/g, `•  ${pct}% Fewer Duplicate Files`)
          .replace(/117 reduced to 49/g, `${df.baseline ?? 117} reduced to ${df.current ?? 49}`)
          .replace(/117  ➔  49/g, `${df.baseline ?? 117}  ➔  ${df.current ?? 49}`)
          .replace(/-58\.1%/g, `-${pct}%`);
      }
      if (data.outcomes?.genericNames) {
        const gn = data.outcomes.genericNames;
        const pct = Math.abs(Number(gn.percentChange) || 88.2).toFixed(1);
        slide4Xml = slide4Xml
          .replace(/347  ➔  41/g, `${gn.baseline ?? 347}  ➔  ${gn.current ?? 41}`)
          .replace(/-88\.2%/g, `-${pct}%`);
      }

      zip.file("ppt/slides/slide4.xml", slide4Xml);
    }

    // 2. SLIDE 5: Strategic Benefits Scorecard Table (Drivers B1 - B9 + Mean Row)
    let slide5Xml = await zip.file("ppt/slides/slide5.xml")?.async("string");
    if (slide5Xml) {
      slide5Xml = slide5Xml
        .replace(
          /Mean Score: 3\.9 \/ 5\.0/g,
          `Mean Score: ${escapeXml(overallScore)} / ${escapeXml(targetScore)}`
        )
        .replace(/<a:t>78% INDEX<\/a:t>/g, `<a:t>${realizationPct}% INDEX</a:t>`);

      // Original baseline driver map from template
      const templateDrivers = [
        {
          id: "B1",
          score: "4.2",
          status: "On Track",
          ev: "227 active cloud files; 4.5/5 version control survey, 40.2% ROT reduction (2,175 ➔ 1,300 files)."
        },
        {
          id: "B2",
          score: "3.8",
          status: "Monitor",
          ev: "4.5/5 restricted access confidence; 0 'Everyone' grants; 0% Purview labels (205 files unlabelled)."
        },
        {
          id: "B3",
          score: "4.0",
          status: "On Track",
          ev: "4.5/5 support awareness; 15.1% storage reduction (3.90 ➔ 3.31 GB); 0 path length errors."
        },
        {
          id: "B4",
          score: "3.6",
          status: "Monitor",
          ev: "3.5/5 off-site work ease; OneDrive sync coaching required to replace manual file uploads."
        },
        {
          id: "B5",
          score: "4.1",
          status: "On Track",
          ev: "Single source of truth; folder depth 8 ➔ 2 (-75%), folders 541 ➔ 44 (-91.9%), duplicate files -58.1%."
        },
        {
          id: "B6",
          score: "3.7",
          status: "Progressing",
          ev: "4.0/5 collaboration ease; workflow transition underway across PRM libraries."
        },
        {
          id: "B7",
          score: "3.5",
          status: "On Track",
          ev: "5.0/5 metadata confidence; generic filenames reduced 347 ➔ 41 (-88.2%)."
        },
        {
          id: "B8",
          score: "4.5",
          status: "On Track",
          ev: "4.5/5 training satisfaction, 4.5/5 team responsiveness; 100% staff training completion (2/2 PRM staff)."
        },
        {
          id: "B9",
          score: "3.9",
          status: "Dollar Savings ",
          ev: "15.1% storage reduction (3.90 ➔ 3.31 GB)"
        }
      ];

      if (Array.isArray(data.scorecard)) {
        templateDrivers.forEach((td) => {
          const liveDriver = data.scorecard.find((d) => d.driverId === td.id);
          if (liveDriver) {
            const liveScore = (Number(liveDriver.score) || Number(td.score)).toFixed(1);
            if (liveDriver.evidence && liveDriver.evidence !== td.ev) {
              slide5Xml = slide5Xml.replace(escapeXml(td.ev), escapeXml(liveDriver.evidence));
              slide5Xml = slide5Xml.replace(td.ev, escapeXml(liveDriver.evidence));
            }
            // Match driver cell row context in XML
            const idTag = `<a:t>${td.id}</a:t>`;
            const idPos = slide5Xml.indexOf(idTag);
            if (idPos !== -1) {
              const nextRowPos = slide5Xml.indexOf("</a:tr>", idPos);
              if (nextRowPos !== -1) {
                let rowXml = slide5Xml.substring(idPos, nextRowPos);
                rowXml = rowXml.replace(
                  `<a:t>${td.score}</a:t>`,
                  `<a:t>${escapeXml(liveScore)}</a:t>`
                );
                if (td.id !== "B9" && liveDriver.status) {
                  rowXml = rowXml.replace(
                    `<a:t>${td.status}</a:t>`,
                    `<a:t>${escapeXml(liveDriver.status)}</a:t>`
                  );
                }
                slide5Xml =
                  slide5Xml.substring(0, idPos) + rowXml + slide5Xml.substring(nextRowPos);
              }
            }
          }
        });
      }

      // Update MEAN row score
      const meanPos = slide5Xml.indexOf("<a:t>MEAN</a:t>");
      if (meanPos !== -1) {
        const endMeanRow = slide5Xml.indexOf("</a:tr>", meanPos);
        if (endMeanRow !== -1) {
          let meanRowXml = slide5Xml.substring(meanPos, endMeanRow);
          meanRowXml = meanRowXml.replace(
            "<a:t>3.9</a:t>",
            `<a:t>${escapeXml(overallScore)}</a:t>`
          );
          slide5Xml =
            slide5Xml.substring(0, meanPos) + meanRowXml + slide5Xml.substring(endMeanRow);
        }
      }

      zip.file("ppt/slides/slide5.xml", slide5Xml);
    }

    // 3. SLIDE 7 & SLIDE 8: Recommendations & Needs Attention Remediation
    let slide7Xml = await zip.file("ppt/slides/slide7.xml")?.async("string");
    let slide8Xml = await zip.file("ppt/slides/slide8.xml")?.async("string");

    if (Array.isArray(data.needsAttention) && data.needsAttention.length > 0) {
      const na1 = data.needsAttention[0];
      const na2 = data.needsAttention[1];

      const origNa1Rec =
        "LCP Project 1 is piloting Purview auto-labelling and security classifications across selected PRM libraries using retain-only labels, with no automated deletion or disposition. Retention schedules are being gathered through the LCP program requirements.";
      const origNa2Rec =
        "Deliver targeted 15-minute coaching clinics on OneDrive sync vs. manual uploads.";

      if (na1?.recommendation && slide7Xml) {
        slide7Xml = slide7Xml.replace(origNa1Rec, escapeXml(na1.recommendation));
        zip.file("ppt/slides/slide7.xml", slide7Xml);
      }

      if (slide8Xml) {
        if (na1?.recommendation) {
          slide8Xml = slide8Xml.replace(origNa1Rec, escapeXml(na1.recommendation));
        }
        if (na1?.issue) {
          slide8Xml = slide8Xml.replace(
            "0% retention labels applied. 205 potentially sensitive administrative and student files remain unlabeled in SharePoint document libraries.",
            escapeXml(na1.issue)
          );
        }
        if (na2?.recommendation) {
          slide8Xml = slide8Xml.replace(origNa2Rec, escapeXml(na2.recommendation));
        }
        zip.file("ppt/slides/slide8.xml", slide8Xml);
      }
    }

    // 4. SLIDE 9: Benefit Checkpoints Roadmap — Stage-Gate Governance
    let slide9Xml = await zip.file("ppt/slides/slide9.xml")?.async("string");
    if (slide9Xml) {
      slide9Xml = slide9Xml.replace(
        /<a:t>3\.9 \/ 5\.0<\/a:t>/g,
        `<a:t>${escapeXml(overallScore)} / ${escapeXml(targetScore)}</a:t>`
      );
      zip.file("ppt/slides/slide9.xml", slide9Xml);
    }

    // 5. SLIDE 10: APPENDIX — Native Editable RAG Thresholds Table (Injected Dynamically from Config Worksheet)
    let slide10Xml = await zip.file("ppt/slides/slide10.xml")?.async("string");
    if (slide10Xml && Array.isArray(data.governanceConfig?.thresholds)) {
      const defaultAppendixRows = [
        {
          key: "driverScore",
          title: "Driver Performance (/5.0)",
          g: "Score >= 4.0",
          a: "Score 3.5 - 3.9",
          r: "Score < 3.5"
        },
        {
          key: "surveyMean",
          title: "Survey Question Mean (/5.0)",
          g: "Mean >= 4.0 (Above Target)",
          a: "Mean 3.0 - 3.9 (Above Floor)",
          r: "Mean < 3.0 (Below Floor)"
        },
        {
          key: "folderReduction",
          title: "Folder Architecture Hygiene",
          g: "Reduction >= 80%",
          a: "Reduction 50% - 79%",
          r: "Reduction < 50%"
        },
        {
          key: "duplicateReduction",
          title: "Duplicate File Hygiene",
          g: "Reduction >= 50%",
          a: "Reduction 25% - 49%",
          r: "Reduction < 25%"
        },
        {
          key: "sharingGrants",
          title: "Open Access ('Everyone') Grants",
          g: "0 Grants (Zero Trust)",
          a: "1 - 5 Grants with review",
          r: "> 5 Unapproved Grants"
        },
        {
          key: "staffTraining",
          title: "Staff Training Enablement",
          g: "100% Completed",
          a: "80% - 99% Completed",
          r: "< 80% Completed"
        },
        {
          key: "purviewLabelling",
          title: "Purview Retention & Labelling",
          g: ">= 90% Labelled",
          a: "50% - 89% Labelled",
          r: "< 50% Labelled"
        }
      ];

      defaultAppendixRows.forEach((def, idx) => {
        const live =
          data.governanceConfig.thresholds.find((t) => t.key === def.key) ||
          data.governanceConfig.thresholds[idx];
        if (live) {
          if (live.title)
            slide10Xml = slide10Xml.replace(escapeXml(def.title), escapeXml(live.title));
          if (live.greenCondition)
            slide10Xml = slide10Xml.replace(escapeXml(def.g), escapeXml(live.greenCondition));
          if (live.amberCondition)
            slide10Xml = slide10Xml.replace(escapeXml(def.a), escapeXml(live.amberCondition));
          if (live.redCondition)
            slide10Xml = slide10Xml.replace(escapeXml(def.r), escapeXml(live.redCondition));
        }
      });
      zip.file("ppt/slides/slide10.xml", slide10Xml);
    }

    const outBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 }
    });

    const safeOrg = (data.orgName || "Langara_PRM").replace(/\s+/g, "_");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeOrg}_Executive_Scorecard.pptx"`
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    );
    return res.send(outBuffer);
  } catch (error) {
    console.error("[BENEFITS PPTX EXPORT ERROR]", error);
    return res
      .status(500)
      .json({ message: "Failed to export PowerPoint presentation", error: error.message });
  }
};
