import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server.js';
import {
  InvalidAIResponseError,
  validateAndNormalizeAnalysis,
} from '../server/validator.js';
import {
  analyzeJobDescription,
  extractProviderErrorDetails,
  GeminiServiceError,
  parseJsonSafely,
} from '../server/geminiService.js';

function createSampleValidAIOutput() {
  return {
    roleExplanation: {
      jobTitle: 'Full-Stack Software Engineering Intern',
      companyName: 'NovaCloud Systems',
      experienceRequired: '0-1 years (Student / Fresher)',
      simpleSummary:
        'You will help build web pages users see and backend APIs that fetch and save data.',
      mainResponsibilities: [
        'Build UI components with React.',
        'Create REST APIs with Node.js and Express.',
      ],
    },
    technicalSkills: {
      programmingLanguages: [
        {
          name: 'JavaScript',
          explanation: 'The core programming language for web apps.',
          priority: 'must_learn_first',
        },
      ],
      frameworks: [
        {
          name: 'React',
          explanation: 'A library for building interactive user interfaces.',
          priority: 'must_learn_first',
        },
      ],
      databases: [
        {
          name: 'PostgreSQL',
          explanation: 'A relational database that stores structured data in tables.',
          priority: 'important',
        },
      ],
      tools: [
        {
          name: 'Docker',
          explanation: 'Packages apps into consistent containers.',
          priority: 'optional',
        },
      ],
    },
    softSkills: [
      {
        name: 'Communication',
        whyItMatters: 'Helps you collaborate clearly during team standups and code reviews.',
      },
    ],
    qualifications: {
      education: ['Pursuing B.S. in Computer Science'],
      experience: ['0-1 years'],
      certifications: [],
      otherEligibility: ['Available for summer internship'],
    },
    skillPriority: {
      mustLearnFirst: ['JavaScript', 'React'],
      important: ['PostgreSQL'],
      optional: ['Docker'],
    },
    learningRoadmap: [
      {
        phaseNumber: 1,
        title: 'Core Foundations',
        estimatedDuration: '2 weeks',
        goal: 'Master JavaScript basics before jumping into frameworks.',
        skills: [
          {
            name: 'JavaScript',
            category: 'Programming Languages',
            priority: 'must_learn_first',
            estimatedDuration: '2 weeks',
            beginnerExplanation: 'Learn variables, functions, arrays, and fetch API.',
            miniProject: {
              title: 'Task Tracker App',
              description: 'Build a browser to-do app with localStorage.',
            },
          },
        ],
      },
    ],
  };
}

test('validateAndNormalizeAnalysis accepts valid AI output and generates checklist IDs', () => {
  const normalized = validateAndNormalizeAnalysis(createSampleValidAIOutput());
  assert.equal(normalized.roleExplanation.jobTitle, 'Full-Stack Software Engineering Intern');
  assert.equal(normalized.technicalSkills.programmingLanguages.length, 1);
  assert.equal(normalized.learningRoadmap.length, 1);
  assert.match(normalized.learningRoadmap[0].skills[0].id, /^phase-1-javascript-/);
});

test('validateAndNormalizeAnalysis throws InvalidAIResponseError on missing required sections', () => {
  assert.throws(
    () => validateAndNormalizeAnalysis({ roleExplanation: { jobTitle: 'Intern' } }),
    InvalidAIResponseError
  );
});

test('parseJsonSafely strips markdown fences and throws on invalid JSON', () => {
  const parsed = parseJsonSafely('```json\n{"ok":true}\n```');
  assert.deepEqual(parsed, { ok: true });
  assert.throws(() => parseJsonSafely('not-json'), InvalidAIResponseError);
});

test('analyzeJobDescription invokes Gemini client with structured JSON schema and returns normalized result', async () => {
  let capturedArgs = null;
  const mockClient = {
    models: {
      async generateContent(args) {
        capturedArgs = args;
        return {
          text: JSON.stringify(createSampleValidAIOutput()),
        };
      },
    },
  };

  const result = await analyzeJobDescription(
    'Looking for a Full-Stack Intern familiar with JavaScript, React, and PostgreSQL.',
    { client: mockClient }
  );

  assert.equal(capturedArgs.config.responseMimeType, 'application/json');
  assert.ok(capturedArgs.config.responseJsonSchema);
  assert.equal(result.analysis.roleExplanation.companyName, 'NovaCloud Systems');
  assert.ok(result.metadata.analyzedAt);
});

test('analyzeJobDescription maps 401/404/429 Gemini errors cleanly and redacts API keys', async () => {
  const mockUnauthorizedClient = {
    models: {
      async generateContent() {
        const err = new Error('API key invalid');
        err.status = 401;
        throw err;
      },
    },
  };

  await assert.rejects(
    () => analyzeJobDescription('Sample valid job description text for testing.', { client: mockUnauthorizedClient }),
    (err) => err instanceof GeminiServiceError && err.statusCode === 401
  );

  const mockNotFoundClient = {
    models: {
      async generateContent() {
        const err = new Error(
          JSON.stringify({
            error: {
              code: 404,
              message: 'This model models/gemini-2.5-flash is no longer available.',
              status: 'NOT_FOUND',
            },
          })
        );
        err.status = 404;
        throw err;
      },
    },
  };

  await assert.rejects(
    () => analyzeJobDescription('Sample valid job description text for testing.', { client: mockNotFoundClient }),
    (err) =>
      err instanceof GeminiServiceError &&
      err.statusCode === 404 &&
      err.code === 'GEMINI_MODEL_NOT_FOUND' &&
      err.message.includes('no longer available')
  );

  const extracted = extractProviderErrorDetails(
    new Error('Bad key AIzaSySecretKeyShouldNotLeak12345 in request')
  );
  assert.equal(extracted.message.includes('AIzaSy'), false);
  assert.match(extracted.message, /\[REDACTED_API_KEY\]/);
});

test('Express API endpoints validate input, handle mock AI analysis, and serve frontend HTML', async () => {
  const app = createApp({
    analyzeFn: async () => ({
      analysis: validateAndNormalizeAnalysis(createSampleValidAIOutput()),
      metadata: {
        model: 'gemini-3.1-flash-lite',
        durationMs: 1200,
        analyzedAt: '2026-12-18T10:00:00.000Z',
      },
    }),
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health endpoint
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'ok');
    assert.equal(typeof healthJson.apiConfigured, 'boolean');

    // 2. Empty input validation
    const emptyRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobDescription: '   ' }),
    });
    assert.equal(emptyRes.status, 400);
    const emptyJson = await emptyRes.json();
    assert.equal(emptyJson.code, 'EMPTY_INPUT');

    // 3. Short input validation
    const shortRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobDescription: 'Too short' }),
    });
    assert.equal(shortRes.status, 400);
    const shortJson = await shortRes.json();
    assert.equal(shortJson.code, 'INPUT_TOO_SHORT');

    // 4. Successful analysis
    const okRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobDescription:
          'We are seeking a Software Engineering Intern with JavaScript, React, and PostgreSQL experience.',
      }),
    });
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.analysis.roleExplanation.jobTitle, 'Full-Stack Software Engineering Intern');

    // 5. Frontend index.html served
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const htmlText = await htmlRes.text();
    assert.match(htmlText, /SkillDecode AI/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('validateAndNormalizeAnalysis caps learningRoadmap to at most 4 phases', () => {
  const sample = createSampleValidAIOutput();
  sample.learningRoadmap = Array.from({ length: 6 }, (_, i) => ({
    phaseNumber: i + 1,
    title: `Phase ${i + 1}`,
    estimatedDuration: '1 week',
    goal: `Goal ${i + 1}`,
    skills: [
      {
        name: `Skill ${i + 1}`,
        category: 'Programming Languages',
        priority: 'important',
        estimatedDuration: '1 week',
        beginnerExplanation: 'Learn basics.',
        miniProject: { title: 'Demo', description: 'Build a demo.' },
      },
    ],
  }));

  const normalized = validateAndNormalizeAnalysis(sample);
  assert.equal(normalized.learningRoadmap.length, 4);
  assert.deepEqual(
    normalized.learningRoadmap.map((p) => p.phaseNumber),
    [1, 2, 3, 4]
  );
});

test('analyzeJobDescription times out cleanly with 504 GEMINI_TIMEOUT', async () => {
  const slowClient = {
    models: {
      generateContent(_args) {
        return new Promise(() => {
          // Intentionally unresolved to trigger timeout
        });
      },
    },
  };

  await assert.rejects(
    () =>
      analyzeJobDescription('Sample valid job description text for timeout test.', {
        client: slowClient,
        timeoutMs: 30,
      }),
    (err) =>
      err instanceof GeminiServiceError &&
      err.statusCode === 504 &&
      err.code === 'GEMINI_TIMEOUT'
  );
});
