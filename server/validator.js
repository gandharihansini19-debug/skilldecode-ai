/**
 * Validates and normalizes the structured JSON payload returned by Gemini.
 */

export class InvalidAIResponseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InvalidAIResponseError';
  }
}

const VALID_PRIORITIES = new Set(['must_learn_first', 'important', 'optional']);

function cleanString(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function cleanStringArray(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((item) => cleanString(item))
    .filter((item) => item.length > 0);
}

function normalizePriority(priority) {
  const normalized = cleanString(priority).toLowerCase().replace(/[\s-]+/g, '_');
  if (VALID_PRIORITIES.has(normalized)) return normalized;
  if (normalized.includes('must') || normalized.includes('first') || normalized.includes('core')) {
    return 'must_learn_first';
  }
  if (normalized.includes('opt') || normalized.includes('nice') || normalized.includes('add')) {
    return 'optional';
  }
  return 'important';
}

function normalizeSkillItems(items) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const result = [];

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const name = cleanString(item.name);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    result.push({
      name,
      explanation: cleanString(
        item.explanation,
        `Core skill used in this role: ${name}.`
      ),
      priority: normalizePriority(item.priority),
    });
  }
  return result;
}

function slugify(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'skill';
}

/**
 * Validates and normalizes parsed AI JSON output.
 * Throws InvalidAIResponseError if essential fields are missing or malformed.
 */
export function validateAndNormalizeAnalysis(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InvalidAIResponseError('AI response was not a JSON object.');
  }

  const role = raw.roleExplanation;
  if (!role || typeof role !== 'object') {
    throw new InvalidAIResponseError('AI response is missing roleExplanation.');
  }

  const jobTitle = cleanString(role.jobTitle);
  const simpleSummary = cleanString(role.simpleSummary);
  if (!jobTitle || !simpleSummary) {
    throw new InvalidAIResponseError(
      'AI response is missing required role explanation details (jobTitle or simpleSummary).'
    );
  }

  const normalizedRole = {
    jobTitle,
    companyName: cleanString(role.companyName, 'Not specified'),
    experienceRequired: cleanString(role.experienceRequired, 'Not specified'),
    simpleSummary,
    mainResponsibilities: cleanStringArray(role.mainResponsibilities),
  };

  if (normalizedRole.mainResponsibilities.length === 0) {
    normalizedRole.mainResponsibilities = ['Review the role summary above for core day-to-day expectations.'];
  }

  const tech = raw.technicalSkills || {};
  const normalizedTech = {
    programmingLanguages: normalizeSkillItems(tech.programmingLanguages),
    frameworks: normalizeSkillItems(tech.frameworks),
    databases: normalizeSkillItems(tech.databases),
    tools: normalizeSkillItems(tech.tools),
  };

  const allTechSkills = [
    ...normalizedTech.programmingLanguages,
    ...normalizedTech.frameworks,
    ...normalizedTech.databases,
    ...normalizedTech.tools,
  ];

  const normalizedSoft = Array.isArray(raw.softSkills)
    ? raw.softSkills
        .filter((s) => s && typeof s === 'object' && cleanString(s.name))
        .map((s) => ({
          name: cleanString(s.name),
          whyItMatters: cleanString(
            s.whyItMatters,
            'Helps you collaborate effectively and succeed on the team.'
          ),
        }))
    : [];

  const qual = raw.qualifications || {};
  const normalizedQualifications = {
    education: cleanStringArray(qual.education),
    experience: cleanStringArray(qual.experience),
    certifications: cleanStringArray(qual.certifications),
    otherEligibility: cleanStringArray(qual.otherEligibility),
  };

  // Reconcile skillPriority lists from AI output and technical skills
  const rawPriority = raw.skillPriority || {};
  const mustSet = new Set(cleanStringArray(rawPriority.mustLearnFirst));
  const impSet = new Set(cleanStringArray(rawPriority.important));
  const optSet = new Set(cleanStringArray(rawPriority.optional));

  for (const skill of allTechSkills) {
    const alreadyCategorized =
      mustSet.has(skill.name) || impSet.has(skill.name) || optSet.has(skill.name);
    if (!alreadyCategorized) {
      if (skill.priority === 'must_learn_first') mustSet.add(skill.name);
      else if (skill.priority === 'optional') optSet.add(skill.name);
      else impSet.add(skill.name);
    }
  }

  const normalizedPriority = {
    mustLearnFirst: Array.from(mustSet),
    important: Array.from(impSet),
    optional: Array.from(optSet),
  };

  if (!Array.isArray(raw.learningRoadmap) || raw.learningRoadmap.length === 0) {
    throw new InvalidAIResponseError('AI response is missing a learningRoadmap.');
  }

  let skillIndex = 0;
  const normalizedRoadmap = raw.learningRoadmap
    .filter((phase) => phase && typeof phase === 'object')
    .map((phase, idx) => {
      const phaseNum = Number.isInteger(phase.phaseNumber) ? phase.phaseNumber : idx + 1;
      const skills = Array.isArray(phase.skills)
        ? phase.skills
            .filter((sk) => sk && typeof sk === 'object' && cleanString(sk.name))
            .map((sk) => {
              skillIndex += 1;
              const name = cleanString(sk.name);
              const projectObj = sk.miniProject && typeof sk.miniProject === 'object' ? sk.miniProject : null;
              const projectTitle = projectObj ? cleanString(projectObj.title) : '';
              const projectDesc = projectObj ? cleanString(projectObj.description) : '';

              return {
                id: `phase-${phaseNum}-${slugify(name)}-${skillIndex}`,
                name,
                category: cleanString(sk.category, 'Core Skill'),
                priority: normalizePriority(sk.priority),
                estimatedDuration: cleanString(sk.estimatedDuration, '1 week'),
                beginnerExplanation: cleanString(
                  sk.beginnerExplanation,
                  `Learn the fundamentals of ${name} step by step.`
                ),
                miniProject:
                  projectTitle || projectDesc
                    ? {
                        title: projectTitle || `${name} Practice Mini-Project`,
                        description:
                          projectDesc || `Build a small starter project applying ${name} basics.`,
                      }
                    : null,
              };
            })
        : [];

      return {
        phaseNumber: phaseNum,
        title: cleanString(phase.title, `Phase ${phaseNum}`),
        estimatedDuration: cleanString(phase.estimatedDuration, '1-2 weeks'),
        goal: cleanString(phase.goal, 'Build confidence with foundational concepts and hands-on practice.'),
        skills,
      };
    })
    .filter((phase) => phase.skills.length > 0)
    .slice(0, 4)
    .map((phase, idx) => ({
      ...phase,
      phaseNumber: idx + 1,
    }));

  if (normalizedRoadmap.length === 0) {
    throw new InvalidAIResponseError('AI response learningRoadmap contained no valid skills.');
  }

  return {
    roleExplanation: normalizedRole,
    technicalSkills: normalizedTech,
    softSkills: normalizedSoft,
    qualifications: normalizedQualifications,
    skillPriority: normalizedPriority,
    learningRoadmap: normalizedRoadmap,
  };
}
