import { SAMPLE_JOB_DESCRIPTIONS } from './samples.js';
import { renderSkillDistributionChart } from './charts.js';
import {
  loadState,
  saveState,
  createAnalysisRecord,
  getRoadmapSkills,
  countExtractedSkills,
  getChecklistProgress,
  computeDashboardMetrics,
} from './storage.js';

const VIEW_META = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Overview & recent job decodes',
  },
  analyze: {
    title: 'Analyze Job Description',
    subtitle: 'Paste any job or internship posting for Gemini AI decoding',
  },
  results: {
    title: 'Analysis Results',
    subtitle: 'Role explanation, technical & soft skills, qualifications, and priorities',
  },
  roadmap: {
    title: 'Learning Roadmap',
    subtitle: 'Beginner-friendly step-by-step phases with practical mini-projects',
  },
  checklist: {
    title: 'Learning Checklist',
    subtitle: 'Track completed skills and monitor your progress',
  },
};

const LOADING_STAGES = [
  { percent: 18, text: 'Sending job description securely to Gemini AI...' },
  { percent: 44, text: 'Decoding role summary, responsibilities & qualifications...' },
  { percent: 72, text: 'Extracting technical & soft skills by priority...' },
  { percent: 90, text: 'Building your 3-4 phase beginner learning roadmap...' },
];

const CLIENT_REQUEST_TIMEOUT_MS = 35000;

const PRIORITY_LABELS = {
  must_learn_first: { text: 'Must Learn First', cls: 'tag-must' },
  important: { text: 'Important', cls: 'tag-important' },
  optional: { text: 'Optional', cls: 'tag-optional' },
};

let appState = loadState();
let currentView = 'dashboard';
let checklistFilter = 'all';
let loadingTimerId = null;
let elapsedTimerId = null;
let isAnalyzing = false;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getActiveRecord() {
  if (!appState.activeId) return null;
  return appState.analyses.find((a) => a.id === appState.activeId) || null;
}

function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 2800);
}

function formatShortDate(iso) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return 'Recent';
  }
}

/* ==================== NAVIGATION ==================== */
function switchView(viewName) {
  if (!VIEW_META[viewName]) return;
  currentView = viewName;

  document.querySelectorAll('.view').forEach((el) => {
    el.classList.toggle('active', el.id === `view-${viewName}`);
  });

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  document.getElementById('topbar-title').textContent = VIEW_META[viewName].title;
  document.getElementById('topbar-subtitle').textContent = VIEW_META[viewName].subtitle;

  closeMobileSidebar();

  if (viewName === 'dashboard') renderDashboard();
  if (viewName === 'results') renderResults();
  if (viewName === 'roadmap') renderRoadmap();
  if (viewName === 'checklist') renderChecklist();
}

function openMobileSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-backdrop').classList.add('visible');
}

function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-backdrop').classList.remove('visible');
}

/* ==================== API HEALTH ==================== */
async function checkBackendHealth() {
  const dot = document.getElementById('api-status-dot');
  const label = document.getElementById('api-status-text');
  const sub = document.getElementById('api-status-sub');

  try {
    const res = await fetch('/api/health');
    if (!res.ok) throw new Error('Health check failed');
    const data = await res.json();

    if (data.apiConfigured) {
      dot.className = 'status-dot online';
      label.textContent = 'Gemini AI Ready';
      sub.textContent = `Model: ${data.model || 'gemini-3.1-flash-lite'}`;
    } else {
      dot.className = 'status-dot warn';
      label.textContent = 'API Key Required';
      sub.textContent = 'Set GEMINI_API_KEY in .env';
    }
  } catch {
    dot.className = 'status-dot warn';
    label.textContent = 'Server Offline';
    sub.textContent = 'Unable to reach SkillDecode AI backend';
  }
}

/* ==================== HEADER & SIDEBAR INDICATORS ==================== */
function syncGlobalChrome() {
  const active = getActiveRecord();
  const navResultsDot = document.getElementById('nav-results-dot');
  const navChecklistBadge = document.getElementById('nav-checklist-badge');
  const switcherWrap = document.getElementById('active-job-switcher');
  const selector = document.getElementById('analysis-selector');

  if (active) {
    navResultsDot.classList.remove('hidden');
    const prog = getChecklistProgress(active);
    navChecklistBadge.textContent = `${prog.percent}%`;
    navChecklistBadge.classList.remove('hidden');
  } else {
    navResultsDot.classList.add('hidden');
    navChecklistBadge.classList.add('hidden');
  }

  if (appState.analyses.length > 0) {
    switcherWrap.classList.remove('hidden');
    selector.innerHTML = appState.analyses
      .map((rec) => {
        const title = rec.analysis?.roleExplanation?.jobTitle || 'Decoded Job';
        const company = rec.analysis?.roleExplanation?.companyName;
        const label =
          company && company !== 'Not specified' ? `${title} — ${company}` : title;
        const selected = rec.id === appState.activeId ? 'selected' : '';
        return `<option value="${escapeHtml(rec.id)}" ${selected}>${escapeHtml(label)}</option>`;
      })
      .join('');
  } else {
    switcherWrap.classList.add('hidden');
    selector.innerHTML = '';
  }
}

/* ==================== DASHBOARD VIEW ==================== */
function renderDashboard() {
  const metrics = computeDashboardMetrics(appState);

  document.getElementById('stat-total-analyses').textContent = String(metrics.totalAnalyses);
  document.getElementById('stat-total-skills').textContent = String(metrics.totalSkillsIdentified);
  document.getElementById('stat-completed-tasks').textContent = String(metrics.completedTasks);
  document.getElementById('stat-completed-hint').textContent =
    metrics.totalTasks > 0
      ? `${metrics.completedTasks} of ${metrics.totalTasks} roadmap tasks done`
      : 'Across all saved roadmaps';

  const listEl = document.getElementById('recent-analyses-list');
  if (appState.analyses.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state-card" style="margin: 8px auto; padding: 34px 20px;">
        <h3>No Job Descriptions Decoded Yet</h3>
        <p>Click "Analyze Job Description" or try a sample posting to generate your first skill breakdown and learning roadmap.</p>
        <button class="btn btn-primary btn-sm" id="empty-dash-analyze-btn">Start Your First Analysis</button>
      </div>
    `;
    document.getElementById('empty-dash-analyze-btn')?.addEventListener('click', () => {
      switchView('analyze');
    });
    return;
  }

  listEl.innerHTML = appState.analyses
    .map((rec) => {
      const role = rec.analysis?.roleExplanation || {};
      const skillCount = countExtractedSkills(rec.analysis);
      const prog = getChecklistProgress(rec);
      const isCurrent = rec.id === appState.activeId;

      return `
        <article class="recent-item" data-record-id="${escapeHtml(rec.id)}">
          <div class="recent-info">
            <h4>${escapeHtml(role.jobTitle || 'Untitled Role')}</h4>
            <div class="recent-meta">
              <span>${escapeHtml(role.companyName || 'Company not specified')}</span>
              <span>&bull; ${skillCount} skills identified</span>
              <span>&bull; ${formatShortDate(rec.createdAt)}</span>
              ${isCurrent ? '<span style="color:#7dd3fc;font-weight:600;">&bull; Active</span>' : ''}
            </div>
          </div>
          <div class="recent-right">
            <div class="mini-progress">
              <div class="mini-progress-label">${prog.completed}/${prog.total} done (${prog.percent}%)</div>
              <div class="mini-progress-track">
                <div class="mini-progress-fill" style="width:${prog.percent}%"></div>
              </div>
            </div>
            <button class="btn btn-secondary btn-sm open-analysis-btn" data-id="${escapeHtml(rec.id)}">Open</button>
            <button class="btn btn-ghost btn-sm delete-analysis-btn" data-id="${escapeHtml(rec.id)}" aria-label="Delete analysis">Delete</button>
          </div>
        </article>
      `;
    })
    .join('');

  listEl.querySelectorAll('.open-analysis-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.activeId = btn.dataset.id;
      saveState(appState);
      syncGlobalChrome();
      switchView('results');
    });
  });

  listEl.querySelectorAll('.delete-analysis-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      appState.analyses = appState.analyses.filter((item) => item.id !== id);
      if (appState.activeId === id) {
        appState.activeId = appState.analyses[0]?.id ?? null;
      }
      saveState(appState);
      syncGlobalChrome();
      renderDashboard();
      showToast('Analysis removed.');
    });
  });
}

/* ==================== ANALYZE VIEW ==================== */
function showAnalyzeError(title, message) {
  const box = document.getElementById('analyze-error');
  document.getElementById('analyze-error-title').textContent = title;
  document.getElementById('analyze-error-message').textContent = message;
  box.classList.remove('hidden');
}

function hideAnalyzeError() {
  document.getElementById('analyze-error').classList.add('hidden');
}

function updateLoadingProgress(stageIndex) {
  const stage = LOADING_STAGES[Math.min(stageIndex, LOADING_STAGES.length - 1)];
  const stepText = document.getElementById('loading-step-text');
  const progressBar = document.getElementById('loading-progress-bar');
  const percentText = document.getElementById('loading-percent');

  stepText.textContent = stage.text;
  progressBar.style.width = `${stage.percent}%`;
  percentText.textContent = `${stage.percent}%`;

  document.querySelectorAll('#loading-stages .stage-pill').forEach((pill, i) => {
    pill.classList.toggle('done', i < stageIndex);
    pill.classList.toggle('active', i === stageIndex);
  });
}

function setLoadingState(isLoading) {
  const loadingPanel = document.getElementById('analyze-loading');
  const submitBtn = document.getElementById('submit-analyze-btn');
  const submitLabel = submitBtn.querySelector('span');
  const clearBtn = document.getElementById('clear-jd-btn');
  const sampleBtn = document.getElementById('load-sample-btn');
  const textarea = document.getElementById('jd-input');
  const elapsedEl = document.getElementById('loading-elapsed');

  submitBtn.disabled = isLoading;
  clearBtn.disabled = isLoading;
  sampleBtn.disabled = isLoading;
  textarea.disabled = isLoading;
  document.querySelectorAll('.chip-btn[data-sample]').forEach((btn) => {
    btn.disabled = isLoading;
  });

  if (submitLabel) {
    submitLabel.textContent = isLoading ? 'Analyzing...' : 'Analyze with Gemini AI';
  }

  clearInterval(loadingTimerId);
  clearInterval(elapsedTimerId);

  if (isLoading) {
    loadingPanel.classList.remove('hidden');
    let stageIdx = 0;
    const startedAt = Date.now();
    elapsedEl.textContent = 'Elapsed: 0.0s';
    updateLoadingProgress(0);

    loadingTimerId = setInterval(() => {
      if (stageIdx < LOADING_STAGES.length - 1) {
        stageIdx += 1;
        updateLoadingProgress(stageIdx);
      }
    }, 1500);

    elapsedTimerId = setInterval(() => {
      const secs = ((Date.now() - startedAt) / 1000).toFixed(1);
      elapsedEl.textContent = `Elapsed: ${secs}s`;
    }, 200);
  } else {
    loadingPanel.classList.add('hidden');
  }
}

function updateCharCounter() {
  const textarea = document.getElementById('jd-input');
  const counter = document.getElementById('jd-char-count');
  const len = textarea.value.trim().length;
  counter.textContent = `${len.toLocaleString()} characters`;
}

function loadSampleDescription(key = 'fullstack') {
  const sample = SAMPLE_JOB_DESCRIPTIONS[key] || SAMPLE_JOB_DESCRIPTIONS.fullstack;
  const textarea = document.getElementById('jd-input');
  textarea.value = sample;
  updateCharCounter();
  hideAnalyzeError();
  showToast('Sample job description loaded.');
}

async function handleAnalyzeSubmit(event) {
  event.preventDefault();
  if (isAnalyzing) return;
  hideAnalyzeError();

  const textarea = document.getElementById('jd-input');
  const jobDescription = textarea.value.trim();

  if (!jobDescription) {
    showAnalyzeError(
      'Job description is empty',
      'Please paste a job or internship description, or click "Load Sample Job Description" to test.'
    );
    textarea.focus();
    return;
  }

  if (jobDescription.length < 30) {
    showAnalyzeError(
      'Description is too short',
      'Please paste a complete job description (at least 30 characters) so Gemini AI can extract skills accurately.'
    );
    textarea.focus();
    return;
  }

  isAnalyzing = true;
  setLoadingState(true);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), CLIENT_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobDescription }),
      signal: controller.signal,
    });

    let payload = null;
    let rawText = '';
    try {
      rawText = await response.text();
      payload = rawText ? JSON.parse(rawText) : null;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const errorTitles = {
        MISSING_API_KEY: 'Gemini API key not configured',
        GEMINI_AUTH_ERROR: 'Gemini API key authentication failed',
        GEMINI_MODEL_NOT_FOUND: 'Gemini model unavailable (404)',
        GEMINI_RATE_LIMIT: 'Gemini API rate limit reached',
        GEMINI_TIMEOUT: 'AI analysis timed out',
        GEMINI_BAD_REQUEST: 'Invalid request to Gemini API',
        GEMINI_UPSTREAM_ERROR: 'Gemini service temporarily unavailable',
        INVALID_AI_RESPONSE: 'AI returned an unexpected format',
        NETWORK_ERROR: 'Network error connecting to Gemini',
      };
      const errorTitle =
        errorTitles[payload?.code] ||
        `Analysis could not be completed (HTTP ${response.status})`;
      const errorMsg =
        payload?.error ||
        (rawText && rawText.length < 300 ? rawText : '') ||
        `Server returned HTTP ${response.status}. Check the backend terminal logs and try again.`;
      showAnalyzeError(errorTitle, errorMsg);
      return;
    }

    if (!payload?.analysis) {
      showAnalyzeError(
        'Unexpected response format',
        'The server returned an empty analysis payload. Please try again.'
      );
      return;
    }

    document.getElementById('loading-progress-bar').style.width = '100%';
    document.getElementById('loading-percent').textContent = '100%';

    const record = createAnalysisRecord({
      jobDescription,
      analysis: payload.analysis,
      metadata: payload.metadata,
    });

    appState.analyses.unshift(record);
    appState.activeId = record.id;
    saveState(appState);
    syncGlobalChrome();
    const durationSec = payload.metadata?.durationMs
      ? ` in ${(payload.metadata.durationMs / 1000).toFixed(1)}s`
      : '';
    showToast(`Job description decoded${durationSec}!`);
    switchView('results');
  } catch (err) {
    if (err?.name === 'AbortError') {
      showAnalyzeError(
        'Request timed out',
        'The analysis took longer than expected and was canceled. Please try again.'
      );
    } else {
      showAnalyzeError(
        'Network connection error',
        'Could not reach the SkillDecode AI backend server. Make sure the Node server is running and try again.'
      );
    }
  } finally {
    clearTimeout(timeoutId);
    isAnalyzing = false;
    setLoadingState(false);
  }
}

/* ==================== RESULTS VIEW ==================== */
function renderPriorityTags(containerId, items, tagClass) {
  const container = document.getElementById(containerId);
  if (!items || items.length === 0) {
    container.innerHTML = '<span style="font-size:0.82rem;color:var(--text-muted);">None listed</span>';
    return;
  }
  container.innerHTML = items
    .map((name) => `<span class="skill-tag ${tagClass}">${escapeHtml(name)}</span>`)
    .join('');
}

function renderResults() {
  const record = getActiveRecord();
  const emptyEl = document.getElementById('results-empty');
  const contentEl = document.getElementById('results-content');

  if (!record) {
    emptyEl.classList.remove('hidden');
    contentEl.classList.add('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  contentEl.classList.remove('hidden');

  const { analysis } = record;
  const role = analysis.roleExplanation;

  document.getElementById('print-meta-line').textContent =
    `${role.jobTitle} • ${role.companyName} • Generated ${formatShortDate(record.createdAt)}`;
  document.getElementById('res-company-badge').textContent =
    role.companyName && role.companyName !== 'Not specified'
      ? `Company: ${role.companyName}`
      : 'Company: Not specified';
  document.getElementById('res-exp-badge').textContent = `Experience: ${role.experienceRequired}`;
  document.getElementById('res-job-title').textContent = role.jobTitle;
  document.getElementById('res-simple-summary').textContent = role.simpleSummary;

  document.getElementById('res-responsibilities').innerHTML = (role.mainResponsibilities || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join('');

  renderSkillDistributionChart(document.getElementById('skill-chart-container'), analysis);

  const prio = analysis.skillPriority || {};
  renderPriorityTags('prio-must-tags', prio.mustLearnFirst, 'tag-must');
  renderPriorityTags('prio-imp-tags', prio.important, 'tag-important');
  renderPriorityTags('prio-opt-tags', prio.optional, 'tag-optional');

  const techCategories = [
    { key: 'programmingLanguages', label: 'Programming Languages' },
    { key: 'frameworks', label: 'Frameworks & Libraries' },
    { key: 'databases', label: 'Databases' },
    { key: 'tools', label: 'Tools & Platforms' },
  ];

  const techGrid = document.getElementById('res-tech-grid');
  techGrid.innerHTML = techCategories
    .map((cat) => {
      const skills = analysis.technicalSkills?.[cat.key] || [];
      const body =
        skills.length === 0
          ? '<p style="font-size:0.84rem;color:var(--text-muted);">No skills explicitly mentioned in this category.</p>'
          : `<div class="tech-skill-list">${skills
              .map((sk) => {
                const prioInfo = PRIORITY_LABELS[sk.priority] || PRIORITY_LABELS.important;
                return `
                  <div class="tech-skill-item">
                    <div class="tech-skill-top">
                      <span class="tech-skill-name">${escapeHtml(sk.name)}</span>
                      <span class="skill-tag ${prioInfo.cls}">${prioInfo.text}</span>
                    </div>
                    <p class="tech-skill-exp">${escapeHtml(sk.explanation)}</p>
                  </div>
                `;
              })
              .join('')}</div>`;

      return `
        <div class="tech-category-card">
          <div class="tech-category-title">
            <span>${cat.label}</span>
            <span class="mini-chip">${skills.length}</span>
          </div>
          ${body}
        </div>
      `;
    })
    .join('');

  const softContainer = document.getElementById('res-soft-skills');
  const softSkills = analysis.softSkills || [];
  softContainer.innerHTML =
    softSkills.length === 0
      ? '<p style="color:var(--text-muted);font-size:0.88rem;">No explicit soft skills highlighted.</p>'
      : softSkills
          .map(
            (s) => `
          <div class="soft-skill-item">
            <h4>${escapeHtml(s.name)}</h4>
            <p>${escapeHtml(s.whyItMatters)}</p>
          </div>`
          )
          .join('');

  const qual = analysis.qualifications || {};
  const qualSections = [
    { title: 'Education Requirements', items: qual.education },
    { title: 'Experience Requirements', items: qual.experience },
    { title: 'Certifications', items: qual.certifications },
    { title: 'Other Eligibility', items: qual.otherEligibility },
  ];

  document.getElementById('res-qualifications').innerHTML = qualSections
    .map((sec) => {
      const list =
        sec.items && sec.items.length > 0
          ? `<ul>${sec.items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`
          : '<p style="font-size:0.82rem;color:var(--text-muted);margin-top:4px;">Not explicitly specified</p>';
      return `
        <div class="qual-box">
          <h4>${sec.title}</h4>
          ${list}
        </div>
      `;
    })
    .join('');
}

/* ==================== ROADMAP VIEW ==================== */
function toggleSkillCompletion(skillId) {
  const record = getActiveRecord();
  if (!record) return;

  const set = new Set(record.completedSkillIds || []);
  if (set.has(skillId)) {
    set.delete(skillId);
  } else {
    set.add(skillId);
  }
  record.completedSkillIds = Array.from(set);
  saveState(appState);
  syncGlobalChrome();
}

function renderRoadmap() {
  const record = getActiveRecord();
  const emptyEl = document.getElementById('roadmap-empty');
  const contentEl = document.getElementById('roadmap-content');

  if (!record) {
    emptyEl.classList.remove('hidden');
    contentEl.classList.add('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  contentEl.classList.remove('hidden');

  const { analysis } = record;
  const phases = analysis.learningRoadmap || [];
  const totalSkills = getRoadmapSkills(analysis).length;
  const completedSet = new Set(record.completedSkillIds || []);

  document.getElementById('roadmap-job-title').textContent =
    `${analysis.roleExplanation.jobTitle} — Learning Path`;
  document.getElementById('roadmap-meta').textContent =
    `${phases.length} structured phases • ${totalSkills} beginner-friendly skills & mini-projects`;

  const phasesEl = document.getElementById('roadmap-phases');
  phasesEl.innerHTML = phases
    .map((phase) => {
      const cardsHtml = (phase.skills || [])
        .map((skill) => {
          const isDone = completedSet.has(skill.id);
          const prioInfo = PRIORITY_LABELS[skill.priority] || PRIORITY_LABELS.important;
          const projectHtml = skill.miniProject
            ? `
              <div class="mini-project-box">
                <strong>Mini-Project: ${escapeHtml(skill.miniProject.title)}</strong>
                <p>${escapeHtml(skill.miniProject.description)}</p>
              </div>`
            : '';

          return `
            <div class="roadmap-skill-card ${isDone ? 'is-done' : ''}">
              <div class="roadmap-skill-head">
                <h4>${escapeHtml(skill.name)}</h4>
                <span class="skill-tag ${prioInfo.cls}">${prioInfo.text}</span>
              </div>
              <div class="roadmap-meta-tags">
                <span class="mini-chip">${escapeHtml(skill.category)}</span>
                <span class="mini-chip">Est. ${escapeHtml(skill.estimatedDuration)}</span>
                ${isDone ? '<span class="mini-chip" style="color:#34d399;">Completed</span>' : ''}
              </div>
              <p class="tech-skill-exp">${escapeHtml(skill.beginnerExplanation)}</p>
              ${projectHtml}
            </div>
          `;
        })
        .join('');

      return `
        <article class="phase-card">
          <div class="phase-header">
            <div>
              <span class="phase-num">Phase ${phase.phaseNumber}</span>
              <h3>${escapeHtml(phase.title)}</h3>
              <p class="panel-subtitle">${escapeHtml(phase.goal)}</p>
            </div>
            <span class="phase-duration">${escapeHtml(phase.estimatedDuration)}</span>
          </div>
          <div class="phase-skills-grid">${cardsHtml}</div>
        </article>
      `;
    })
    .join('');
}

/* ==================== CHECKLIST VIEW ==================== */
function renderChecklist() {
  const record = getActiveRecord();
  const emptyEl = document.getElementById('checklist-empty');
  const contentEl = document.getElementById('checklist-content');

  if (!record) {
    emptyEl.classList.remove('hidden');
    contentEl.classList.add('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  contentEl.classList.remove('hidden');

  const skills = getRoadmapSkills(record.analysis);
  const completedSet = new Set(record.completedSkillIds || []);
  const prog = getChecklistProgress(record);

  document.getElementById('checklist-job-title').textContent =
    record.analysis.roleExplanation.jobTitle;
  document.getElementById('checklist-count-label').textContent =
    `${prog.completed} of ${prog.total} skills completed`;
  document.getElementById('checklist-progress-fill').style.width = `${prog.percent}%`;
  document.getElementById('checklist-percent-text').textContent = `${prog.percent}%`;

  const circle = document.getElementById('checklist-ring-circle');
  const circumference = 2 * Math.PI * 42;
  circle.style.strokeDashoffset = String(circumference - (prog.percent / 100) * circumference);

  const filtered = skills.filter((sk) => {
    const isDone = completedSet.has(sk.id);
    if (checklistFilter === 'completed') return isDone;
    if (checklistFilter === 'pending') return !isDone;
    if (checklistFilter === 'must_learn_first') return sk.priority === 'must_learn_first';
    return true;
  });

  const container = document.getElementById('checklist-items-container');
  if (filtered.length === 0) {
    container.innerHTML =
      '<p style="color:var(--text-secondary);padding:16px 0;">No skills match the selected filter.</p>';
    return;
  }

  container.innerHTML = filtered
    .map((sk) => {
      const checked = completedSet.has(sk.id);
      const prioInfo = PRIORITY_LABELS[sk.priority] || PRIORITY_LABELS.important;
      return `
        <label class="checklist-row ${checked ? 'checked' : ''}">
          <input
            type="checkbox"
            class="checklist-checkbox"
            data-skill-id="${escapeHtml(sk.id)}"
            ${checked ? 'checked' : ''}
          />
          <div class="checklist-row-body">
            <div class="checklist-row-top">
              <span class="checklist-skill-title">${escapeHtml(sk.name)}</span>
              <span class="skill-tag ${prioInfo.cls}">${prioInfo.text}</span>
              <span class="mini-chip">Phase ${sk.phaseNumber}</span>
              <span class="mini-chip">${escapeHtml(sk.estimatedDuration)}</span>
            </div>
            <p class="checklist-skill-desc">${escapeHtml(sk.beginnerExplanation)}</p>
          </div>
        </label>
      `;
    })
    .join('');

  container.querySelectorAll('.checklist-checkbox').forEach((checkbox) => {
    checkbox.addEventListener('change', () => {
      toggleSkillCompletion(checkbox.dataset.skillId);
      renderChecklist();
    });
  });
}

/* ==================== EVENT WIRING ==================== */
function bindEvents() {
  // Sidebar nav
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Generic data-goto buttons
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.goto));
  });

  // Mobile drawer
  document.getElementById('open-sidebar-btn').addEventListener('click', openMobileSidebar);
  document.getElementById('close-sidebar-btn').addEventListener('click', closeMobileSidebar);
  document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

  // Dashboard & topbar CTAs
  document.getElementById('topbar-analyze-btn').addEventListener('click', () => switchView('analyze'));
  document.getElementById('hero-analyze-btn').addEventListener('click', () => switchView('analyze'));
  document.getElementById('dashboard-new-btn').addEventListener('click', () => switchView('analyze'));
  document.getElementById('hero-sample-btn').addEventListener('click', () => {
    switchView('analyze');
    loadSampleDescription('fullstack');
  });

  // Active job switcher
  document.getElementById('analysis-selector').addEventListener('change', (e) => {
    appState.activeId = e.target.value;
    saveState(appState);
    syncGlobalChrome();
    if (currentView === 'results') renderResults();
    if (currentView === 'roadmap') renderRoadmap();
    if (currentView === 'checklist') renderChecklist();
    if (currentView === 'dashboard') renderDashboard();
  });

  // Analyze view controls
  document.getElementById('jd-input').addEventListener('input', () => {
    updateCharCounter();
    hideAnalyzeError();
  });

  document.getElementById('load-sample-btn').addEventListener('click', () => {
    loadSampleDescription('fullstack');
  });

  document.querySelectorAll('.chip-btn[data-sample]').forEach((chip) => {
    chip.addEventListener('click', () => loadSampleDescription(chip.dataset.sample));
  });

  document.getElementById('clear-jd-btn').addEventListener('click', () => {
    document.getElementById('jd-input').value = '';
    updateCharCounter();
    hideAnalyzeError();
  });

  document.getElementById('analyze-form').addEventListener('submit', handleAnalyzeSubmit);

  // Results action buttons
  document.getElementById('res-print-btn').addEventListener('click', () => window.print());
  document.getElementById('res-roadmap-btn').addEventListener('click', () => switchView('roadmap'));
  document.getElementById('res-analyze-another-btn').addEventListener('click', () => {
    document.getElementById('jd-input').value = '';
    updateCharCounter();
    hideAnalyzeError();
    switchView('analyze');
  });

  // Roadmap action button
  document.getElementById('roadmap-checklist-btn').addEventListener('click', () =>
    switchView('checklist')
  );

  // Checklist filters & reset
  document.querySelectorAll('.filter-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      checklistFilter = pill.dataset.filter;
      document.querySelectorAll('.filter-pill').forEach((p) =>
        p.classList.toggle('active', p === pill)
      );
      renderChecklist();
    });
  });

  document.getElementById('reset-checklist-btn').addEventListener('click', () => {
    const record = getActiveRecord();
    if (!record) return;
    record.completedSkillIds = [];
    saveState(appState);
    syncGlobalChrome();
    renderChecklist();
    showToast('Checklist progress reset.');
  });
}

function init() {
  bindEvents();
  syncGlobalChrome();
  renderDashboard();
  updateCharCounter();
  checkBackendHealth();
}

init();
