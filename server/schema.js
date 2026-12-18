/**
 * Compact structured JSON schema and concise prompt builder for Google Gemini API.
 * Designed for low-latency single-request decoding with complete student-friendly output.
 */

const SKILL_ITEM_SCHEMA = {
  type: 'object',
  required: ['name', 'explanation', 'priority'],
  properties: {
    name: { type: 'string' },
    explanation: {
      type: 'string',
      description: '1 concise plain-English sentence on what this skill is used for.',
    },
    priority: {
      type: 'string',
      enum: ['must_learn_first', 'important', 'optional'],
    },
  },
};

export const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  required: [
    'roleExplanation',
    'technicalSkills',
    'softSkills',
    'qualifications',
    'skillPriority',
    'learningRoadmap',
  ],
  properties: {
    roleExplanation: {
      type: 'object',
      required: [
        'jobTitle',
        'companyName',
        'experienceRequired',
        'simpleSummary',
        'mainResponsibilities',
      ],
      properties: {
        jobTitle: { type: 'string' },
        companyName: { type: 'string', description: 'Company name or "Not specified".' },
        experienceRequired: { type: 'string', description: 'e.g. "0-1 years / Student".' },
        simpleSummary: {
          type: 'string',
          description: '2-3 simple-English sentences explaining the day-to-day role to a student.',
        },
        mainResponsibilities: {
          type: 'array',
          items: { type: 'string' },
          description: '3 to 5 concise plain-English responsibility bullets.',
        },
      },
    },
    technicalSkills: {
      type: 'object',
      required: ['programmingLanguages', 'frameworks', 'databases', 'tools'],
      properties: {
        programmingLanguages: { type: 'array', items: SKILL_ITEM_SCHEMA },
        frameworks: { type: 'array', items: SKILL_ITEM_SCHEMA },
        databases: { type: 'array', items: SKILL_ITEM_SCHEMA },
        tools: { type: 'array', items: SKILL_ITEM_SCHEMA },
      },
    },
    softSkills: {
      type: 'array',
      items: {
        type: 'object',
        required: ['name', 'whyItMatters'],
        properties: {
          name: { type: 'string' },
          whyItMatters: {
            type: 'string',
            description: '1 concise sentence on why this matters in this role.',
          },
        },
      },
    },
    qualifications: {
      type: 'object',
      required: ['education', 'experience', 'certifications', 'otherEligibility'],
      properties: {
        education: { type: 'array', items: { type: 'string' } },
        experience: { type: 'array', items: { type: 'string' } },
        certifications: { type: 'array', items: { type: 'string' } },
        otherEligibility: { type: 'array', items: { type: 'string' } },
      },
    },
    skillPriority: {
      type: 'object',
      required: ['mustLearnFirst', 'important', 'optional'],
      properties: {
        mustLearnFirst: { type: 'array', items: { type: 'string' } },
        important: { type: 'array', items: { type: 'string' } },
        optional: { type: 'array', items: { type: 'string' } },
      },
    },
    learningRoadmap: {
      type: 'array',
      description: '3 to 4 sequential beginner-friendly phases from foundations to portfolio.',
      items: {
        type: 'object',
        required: ['phaseNumber', 'title', 'estimatedDuration', 'goal', 'skills'],
        properties: {
          phaseNumber: { type: 'integer' },
          title: { type: 'string' },
          estimatedDuration: { type: 'string' },
          goal: { type: 'string', description: '1-sentence phase outcome.' },
          skills: {
            type: 'array',
            description: '2 to 4 actionable skills in this phase.',
            items: {
              type: 'object',
              required: [
                'name',
                'category',
                'priority',
                'estimatedDuration',
                'beginnerExplanation',
                'miniProject',
              ],
              properties: {
                name: { type: 'string' },
                category: {
                  type: 'string',
                  description:
                    'Programming Languages | Frameworks & Libraries | Databases | Tools & Platforms | Soft Skills',
                },
                priority: {
                  type: 'string',
                  enum: ['must_learn_first', 'important', 'optional'],
                },
                estimatedDuration: { type: 'string' },
                beginnerExplanation: {
                  type: 'string',
                  description: '1-2 beginner-friendly sentences assuming zero prior mastery.',
                },
                miniProject: {
                  type: 'object',
                  required: ['title', 'description'],
                  properties: {
                    title: { type: 'string' },
                    description: {
                      type: 'string',
                      description: '1-sentence practical hands-on mini-project.',
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};

/**
 * Builds a concise prompt instructing Gemini to decode a job description
 * into structured, beginner-friendly JSON in a single request.
 */
export function buildAnalysisPrompt(jobDescription) {
  return `Decode this job/internship description for a college student into concise, beginner-friendly JSON.

Guidelines:
- Use only skills/requirements present in the text (plus basic beginner prerequisites in the roadmap if needed).
- Write in clear, simple English (1-2 sentences per explanation). Keep output crisp and actionable.
- Group technical skills into programmingLanguages, frameworks, databases, tools ([] if none).
- Keep skillPriority aligned with technical skill priorities (must_learn_first, important, optional).
- Create a learningRoadmap with 3 to 4 phases (Foundations -> Core Stack -> Data/Tools -> Portfolio), each with 2 to 4 actionable skills, durations, and a 1-sentence practical mini-project.

JOB DESCRIPTION:
"""
${jobDescription}
"""`;
}
