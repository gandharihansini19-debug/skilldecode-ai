/**
 * Renders a crisp, accessible SVG Donut Chart for technical skill category distribution
 * alongside priority breakdown bars.
 */

const CATEGORY_META = [
  { key: 'programmingLanguages', label: 'Languages', color: '#6366f1' },
  { key: 'frameworks', label: 'Frameworks', color: '#8b5cf6' },
  { key: 'databases', label: 'Databases', color: '#38bdf8' },
  { key: 'tools', label: 'Tools', color: '#10b981' },
];

export function renderSkillDistributionChart(container, analysis) {
  if (!container || !analysis) return;

  const tech = analysis.technicalSkills || {};
  const counts = CATEGORY_META.map((cat) => ({
    ...cat,
    count: Array.isArray(tech[cat.key]) ? tech[cat.key].length : 0,
  }));

  const softCount = Array.isArray(analysis.softSkills) ? analysis.softSkills.length : 0;
  const allSegments = [
    ...counts,
    { key: 'softSkills', label: 'Soft Skills', color: '#f59e0b', count: softCount },
  ];

  const total = allSegments.reduce((sum, seg) => sum + seg.count, 0);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let cumulativeOffset = 0;

  const circlesSvg =
    total === 0
      ? `<circle cx="75" cy="75" r="${radius}" fill="none" stroke="rgba(148,163,184,0.2)" stroke-width="18" />`
      : allSegments
          .filter((s) => s.count > 0)
          .map((seg) => {
            const fraction = seg.count / total;
            const dashLength = fraction * circumference;
            const gap = circumference - dashLength;
            const circle = `<circle
              cx="75"
              cy="75"
              r="${radius}"
              fill="none"
              stroke="${seg.color}"
              stroke-width="18"
              stroke-dasharray="${dashLength.toFixed(2)} ${gap.toFixed(2)}"
              stroke-dashoffset="${(-cumulativeOffset).toFixed(2)}"
              transform="rotate(-90 75 75)"
            >
              <title>${seg.label}: ${seg.count}</title>
            </circle>`;
            cumulativeOffset += dashLength;
            return circle;
          })
          .join('');

  const legendHtml = allSegments
    .map(
      (seg) => `
      <div class="legend-row">
        <span class="legend-swatch" style="background:${seg.color}"></span>
        <span>${seg.label}</span>
        <span class="legend-count">${seg.count}</span>
      </div>`
    )
    .join('');

  const prio = analysis.skillPriority || {};
  const mustCount = prio.mustLearnFirst?.length || 0;
  const impCount = prio.important?.length || 0;
  const optCount = prio.optional?.length || 0;
  const prioTotal = Math.max(mustCount + impCount + optCount, 1);

  container.innerHTML = `
    <div class="chart-layout">
      <div class="donut-wrap">
        <svg viewBox="0 0 150 150" width="155" height="155" role="img" aria-label="Skill distribution chart showing ${total} total skills">
          <circle cx="75" cy="75" r="${radius}" fill="none" stroke="rgba(148,163,184,0.12)" stroke-width="18" />
          ${circlesSvg}
        </svg>
        <div class="donut-center">
          <strong>${total}</strong>
          <span>Total Skills</span>
        </div>
      </div>
      <div class="chart-legend">${legendHtml}</div>
    </div>

    <div class="priority-mini-bars">
      <div class="prio-bar-row">
        <span>Must Learn First</span>
        <div class="prio-track"><div class="prio-fill" style="width:${Math.round((mustCount / prioTotal) * 100)}%; background:#f43f5e"></div></div>
        <span>${mustCount}</span>
      </div>
      <div class="prio-bar-row">
        <span>Important</span>
        <div class="prio-track"><div class="prio-fill" style="width:${Math.round((impCount / prioTotal) * 100)}%; background:#f59e0b"></div></div>
        <span>${impCount}</span>
      </div>
      <div class="prio-bar-row">
        <span>Optional / Bonus</span>
        <div class="prio-track"><div class="prio-fill" style="width:${Math.round((optCount / prioTotal) * 100)}%; background:#38bdf8"></div></div>
        <span>${optCount}</span>
      </div>
    </div>
  `;
}
