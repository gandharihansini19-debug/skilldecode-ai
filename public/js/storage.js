const STORAGE_KEY = 'skilldecode_ai_state_v1';

const DEFAULT_STATE = {
  analyses: [],
  activeId: null,
};

/**
 * Loads saved analyses and checklist progress from localStorage safely.
 */
export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.analyses)) {
      return { ...DEFAULT_STATE };
    }
    return {
      analyses: parsed.analyses,
      activeId: parsed.activeId || (parsed.analyses[0]?.id ?? null),
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function createAnalysisRecord({ jobDescription, analysis, metadata }) {
  const id = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    createdAt: metadata?.analyzedAt || new Date().toISOString(),
    model: metadata?.model || 'gemini-3.1-flash-lite',
    sourceExcerpt: jobDescription.slice(0, 140),
    analysis,
    completedSkillIds: [],
  };
}

export function getRoadmapSkills(analysis) {
  if (!analysis || !Array.isArray(analysis.learningRoadmap)) return [];
  const items = [];
  for (const phase of analysis.learningRoadmap) {
    if (!Array.isArray(phase.skills)) continue;
    for (const skill of phase.skills) {
      items.push({
        ...skill,
        phaseNumber: phase.phaseNumber,
        phaseTitle: phase.title,
      });
    }
  }
  return items;
}

export function countExtractedSkills(analysis) {
  if (!analysis) return 0;
  const tech = analysis.technicalSkills || {};
  const techCount =
    (tech.programmingLanguages?.length || 0) +
    (tech.frameworks?.length || 0) +
    (tech.databases?.length || 0) +
    (tech.tools?.length || 0);
  const softCount = analysis.softSkills?.length || 0;
  return techCount + softCount;
}

export function getChecklistProgress(record) {
  if (!record) return { completed: 0, total: 0, percent: 0 };
  const skills = getRoadmapSkills(record.analysis);
  const total = skills.length;
  const completedSet = new Set(record.completedSkillIds || []);
  const completed = skills.filter((s) => completedSet.has(s.id)).length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { completed, total, percent };
}

export function computeDashboardMetrics(state) {
  const totalAnalyses = state.analyses.length;
  let totalSkillsIdentified = 0;
  let completedTasks = 0;
  let totalTasks = 0;

  for (const record of state.analyses) {
    totalSkillsIdentified += countExtractedSkills(record.analysis);
    const prog = getChecklistProgress(record);
    completedTasks += prog.completed;
    totalTasks += prog.total;
  }

  return {
    totalAnalyses,
    totalSkillsIdentified,
    completedTasks,
    totalTasks,
  };
}
