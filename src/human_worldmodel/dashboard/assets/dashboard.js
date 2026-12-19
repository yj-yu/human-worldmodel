/* human-worldmodel Live Twin Dashboard Runtime (Zero-CDN, Zero-innerHTML, Classic IIFE + CommonJS) */
(function (root) {
  'use strict';

  const TRAJECTORY_METRICS = [
    { key: 'whole_body_resilience_score', label: 'Resilience', unit: 'pts', decimals: 1, ci90Key: 'resilience_ci90' },
    { key: 'biological_aging_pace', label: 'Biological Aging Pace', unit: 'x', decimals: 3, ci90Key: 'aging_pace_ci90' },
    { key: 'fasting_glucose_mg_dl', label: 'Fasting Glucose', unit: 'mg/dL', decimals: 1, ci90Key: 'glucose_ci90' },
    { key: 'postprandial_peak_glucose_mg_dl', label: 'Postprandial Glucose', unit: 'mg/dL', decimals: 1, ci90Key: 'postprandial_ci90' },
    { key: 'hrv_rmssd_ms', label: 'HRV RMSSD', unit: 'ms', decimals: 1, ci90Key: 'hrv_ci90' },
    { key: 'resting_hr_bpm', label: 'Resting HR', unit: 'bpm', decimals: 1, ci90Key: 'resting_hr_ci90' },
    { key: 'l4_l5_disc_von_mises_mpa', label: 'L4-L5 von Mises Stress', unit: 'MPa', decimals: 2, ci90Key: 'l4_l5_ci90' },
    { key: 'peak_knee_jrf_bw', label: 'Knee JRF', unit: 'BW', decimals: 2, ci90Key: 'knee_jrf_ci90' },
    { key: 'cns_fatigue_index', label: 'CNS Fatigue', unit: 'idx', decimals: 3, ci90Key: 'cns_fatigue_ci90' },
    { key: 'systemic_inflammation_index', label: 'Systemic Inflammation', unit: 'idx', decimals: 3, ci90Key: 'inflammation_ci90' },
  ];

  const DEFAULT_RECALIBRATION_CHECKLIST = [
    '1. Verify sensor calibration, measurement artifacts, and wear compliance',
    '2. Check missing intervention or confounder logs (infection, acute stress, medications, travel)',
    '3. Run online Bayesian/Kalman parameter recalibration on recent observations',
    '4. If structural shift (injury or rapid body-composition change) is suspected, schedule non-radiation anatomical/clinical review',
  ];

  const SCENARIO_PALETTE = [
    '#38BDF8',
    '#FCD34D',
    '#A78BFA',
    '#F472B6',
    '#2DD4BF',
    '#FB923C',
  ];

  const FIXED_SCENARIO_COLORS = {
    sedentary_short_sleep: '#FB7185',
    structured_training_recovery: '#34D399',
  };

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function formatNum(v, decimals) {
    const d = typeof decimals === 'number' ? decimals : 2;
    if (!isFiniteNum(v)) return '--';
    return Number(v).toFixed(d);
  }

  function truncateHash(sha, len) {
    const n = typeof len === 'number' && len > 0 ? len : 12;
    if (typeof sha !== 'string' || !sha) return '--';
    if (sha.length <= n) return sha;
    return sha.slice(0, n) + '…';
  }

  function getScenarioColor(name, idx) {
    if (Object.prototype.hasOwnProperty.call(FIXED_SCENARIO_COLORS, name)) {
      return FIXED_SCENARIO_COLORS[name];
    }
    const i = typeof idx === 'number' && idx >= 0 ? idx : 0;
    return SCENARIO_PALETTE[i % SCENARIO_PALETTE.length];
  }

  function computeInjuryColor(risk) {
    if (!isFiniteNum(risk)) return '#94A3B8';
    if (risk < 0.25) return '#34D399';
    if (risk <= 0.38) return '#FCD34D';
    return '#FB7185';
  }

  function computeAxisDomain(values, padRatio) {
    const pad = typeof padRatio === 'number' ? padRatio : 0.08;
    const nums = [];
    for (let i = 0; i < values.length; i += 1) {
      if (isFiniteNum(values[i])) nums.push(values[i]);
    }
    if (nums.length === 0) {
      return { min: 0, max: 1 };
    }
    let minV = nums[0];
    let maxV = nums[0];
    for (let i = 1; i < nums.length; i += 1) {
      if (nums[i] < minV) minV = nums[i];
      if (nums[i] > maxV) maxV = nums[i];
    }
    const span = maxV - minV;
    if (!Number.isFinite(span)) {
      return { min: minV, max: maxV };
    }
    if (span < 1e-6) {
      const delta = Math.max(Math.abs(minV) * 0.1, 0.5);
      const lo = minV - delta;
      const hi = maxV + delta;
      return {
        min: Number.isFinite(lo) ? lo : minV,
        max: Number.isFinite(hi) ? hi : maxV,
      };
    }
    const padAmount = span * pad;
    const lo = minV - padAmount;
    const hi = maxV + padAmount;
    return {
      min: Number.isFinite(lo) ? lo : minV,
      max: Number.isFinite(hi) ? hi : maxV,
    };
  }

  function buildTrajectoryPlotModel(trajectories, metricSpec, enabledMap, dims) {
    const width = (dims && dims.width) || 840;
    const height = (dims && dims.height) || 320;
    const padLeft = 64;
    const padRight = 24;
    const padTop = 20;
    const padBottom = 42;
    const plotW = Math.max(10, width - padLeft - padRight);
    const plotH = Math.max(10, height - padTop - padBottom);

    const names = trajectories && typeof trajectories === 'object' ? Object.keys(trajectories) : [];
    const activeNames = names.filter(function (name) {
      if (!enabledMap) return true;
      return enabledMap[name] !== false;
    });

    let maxLen = 0;
    const domainValues = [];
    for (let i = 0; i < activeNames.length; i += 1) {
      const rows = Array.isArray(trajectories[activeNames[i]]) ? trajectories[activeNames[i]] : [];
      if (rows.length > maxLen) maxLen = rows.length;
      for (let j = 0; j < rows.length; j += 1) {
        const row = rows[j] || {};
        const val = row[metricSpec.key];
        if (isFiniteNum(val)) domainValues.push(val);
        const ci = metricSpec.ci90Key ? row[metricSpec.ci90Key] : null;
        if (Array.isArray(ci) && ci.length === 2 && isFiniteNum(ci[0]) && isFiniteNum(ci[1])) {
          domainValues.push(ci[0], ci[1]);
        }
      }
    }

    const domain = computeAxisDomain(domainValues, 0.08);
    const spanY = Math.max(1e-9, domain.max - domain.min);
    const xCount = Math.max(1, maxLen);

    function xFor(idx) {
      if (xCount <= 1) return padLeft + plotW * 0.5;
      return padLeft + (idx / (xCount - 1)) * plotW;
    }

    function yFor(v) {
      return padTop + (1 - (v - domain.min) / spanY) * plotH;
    }

    const series = [];
    for (let i = 0; i < activeNames.length; i += 1) {
      const name = activeNames[i];
      const color = getScenarioColor(name, names.indexOf(name));
      const rows = Array.isArray(trajectories[name]) ? trajectories[name] : [];
      const points = [];
      const pointsByDay = Object.create(null);
      const upperPts = [];
      const lowerPts = [];
      const pathParts = [];

      for (let j = 0; j < rows.length; j += 1) {
        const row = rows[j] || {};
        const val = row[metricSpec.key];
        if (!isFiniteNum(val)) continue;
        const px = Number(xFor(j).toFixed(2));
        const py = Number(yFor(val).toFixed(2));
        const ci = metricSpec.ci90Key ? row[metricSpec.ci90Key] : null;
        let ciBounds = null;
        if (Array.isArray(ci) && ci.length === 2 && isFiniteNum(ci[0]) && isFiniteNum(ci[1])) {
          ciBounds = [ci[0], ci[1]];
          upperPts.push(px + ',' + Number(yFor(ci[1]).toFixed(2)));
          lowerPts.unshift(px + ',' + Number(yFor(ci[0]).toFixed(2)));
        }
        const ptObj = {
          dayIndex: j,
          stepIndex: isFiniteNum(row.step_index) ? row.step_index : j + 1,
          x: px,
          y: py,
          value: val,
          ci90: ciBounds,
        };
        points.push(ptObj);
        pointsByDay[j] = ptObj;
        pathParts.push((pathParts.length === 0 ? 'M ' : 'L ') + px + ' ' + py);
      }

      const ribbonPoints = upperPts.length >= 2 ? upperPts.concat(lowerPts).join(' ') : '';
      series.push({
        name: name,
        color: color,
        pathD: pathParts.join(' '),
        ribbonPoints: ribbonPoints,
        points: points,
        pointsByDay: pointsByDay,
      });
    }

    const yTicks = [];
    const tickCount = 5;
    for (let t = 0; t < tickCount; t += 1) {
      const frac = t / (tickCount - 1);
      const val = domain.min + (1 - frac) * spanY;
      yTicks.push({
        value: val,
        y: Number((padTop + frac * plotH).toFixed(2)),
      });
    }

    return {
      width: width,
      height: height,
      padLeft: padLeft,
      padRight: padRight,
      padTop: padTop,
      padBottom: padBottom,
      plotW: plotW,
      plotH: plotH,
      maxLen: maxLen,
      domain: domain,
      yTicks: yTicks,
      series: series,
      xFor: xFor,
      yFor: yFor,
    };
  }

  function buildWaveformPlotModel(waveforms, seriesSpecs, fixedDomain, dims) {
    const width = (dims && dims.width) || 380;
    const height = (dims && dims.height) || 135;
    const padLeft = 36;
    const padRight = 10;
    const padTop = 12;
    const padBottom = 22;
    const plotW = Math.max(10, width - padLeft - padRight);
    const plotH = Math.max(10, height - padTop - padBottom);

    const hours = waveforms && Array.isArray(waveforms.hours) ? waveforms.hours : [];
    const allVals = [];
    for (let s = 0; s < seriesSpecs.length; s += 1) {
      const arr = waveforms && Array.isArray(waveforms[seriesSpecs[s].key]) ? waveforms[seriesSpecs[s].key] : [];
      for (let i = 0; i < arr.length; i += 1) {
        if (isFiniteNum(arr[i])) allVals.push(arr[i]);
      }
    }
    const domain = fixedDomain ? { min: fixedDomain[0], max: fixedDomain[1] } : computeAxisDomain(allVals, 0.12);
    const spanY = Math.max(1e-9, domain.max - domain.min);

    function yFor(v) {
      return padTop + (1 - (v - domain.min) / spanY) * plotH;
    }

    const renderedSeries = [];
    for (let s = 0; s < seriesSpecs.length; s += 1) {
      const spec = seriesSpecs[s];
      const arr = waveforms && Array.isArray(waveforms[spec.key]) ? waveforms[spec.key] : [];
      const count = arr.length;
      const parts = [];
      let minV = Infinity;
      let maxV = -Infinity;
      let sumV = 0;
      let validCount = 0;

      for (let i = 0; i < count; i += 1) {
        const val = arr[i];
        if (!isFiniteNum(val)) continue;
        const x = count <= 1 ? padLeft + plotW * 0.5 : padLeft + (i / (count - 1)) * plotW;
        const y = yFor(val);
        parts.push((parts.length === 0 ? 'M ' : 'L ') + x.toFixed(2) + ' ' + y.toFixed(2));
        if (val < minV) minV = val;
        if (val > maxV) maxV = val;
        sumV += val;
        validCount += 1;
      }

      renderedSeries.push({
        key: spec.key,
        label: spec.label,
        color: spec.color,
        pathD: parts.join(' '),
        min: validCount ? minV : null,
        max: validCount ? maxV : null,
        mean: validCount ? sumV / validCount : null,
      });
    }

    return {
      width: width,
      height: height,
      padLeft: padLeft,
      padRight: padRight,
      padTop: padTop,
      padBottom: padBottom,
      plotW: plotW,
      plotH: plotH,
      hoursCount: hours.length,
      domain: domain,
      yFor: yFor,
      series: renderedSeries,
    };
  }

  function buildParetoPlotModel(paretoFront, paretoReport, dims) {
    const width = (dims && dims.width) || 640;
    const height = (dims && dims.height) || 320;
    const padLeft = 62;
    const padRight = 24;
    const padTop = 24;
    const padBottom = 46;
    const plotW = Math.max(10, width - padLeft - padRight);
    const plotH = Math.max(10, height - padTop - padBottom);

    const list = Array.isArray(paretoFront) ? paretoFront : [];
    const xs = [];
    const ys = [];
    for (let i = 0; i < list.length; i += 1) {
      const sol = list[i] || {};
      const obj = sol.objectives || {};
      if (isFiniteNum(obj.whole_body_resilience_score)) xs.push(obj.whole_body_resilience_score);
      if (isFiniteNum(obj.biological_aging_pace)) ys.push(obj.biological_aging_pace);
    }

    const xDomain = computeAxisDomain(xs, 0.12);
    const yDomain = computeAxisDomain(ys, 0.12);
    const xSpan = Math.max(1e-9, xDomain.max - xDomain.min);
    const ySpan = Math.max(1e-9, yDomain.max - yDomain.min);

    const recObj = paretoReport && paretoReport.recommended_balanced && paretoReport.recommended_balanced.objectives
      ? paretoReport.recommended_balanced.objectives
      : null;

    let recommendedIndex = list.length > 0 ? 0 : -1;
    const points = [];
    for (let i = 0; i < list.length; i += 1) {
      const sol = list[i] || {};
      const obj = sol.objectives || {};
      const sm = sol.safety_metrics || {};
      const res = isFiniteNum(obj.whole_body_resilience_score) ? obj.whole_body_resilience_score : 0;
      const aging = isFiniteNum(obj.biological_aging_pace) ? obj.biological_aging_pace : 1;
      const injury = isFiniteNum(obj.structural_injury_risk_index)
        ? obj.structural_injury_risk_index
        : (isFiniteNum(sm.structural_injury_risk_index) ? sm.structural_injury_risk_index : 0);
      const feasible = sol.feasible !== false;
      const ood = Boolean(sol.ood_warning || sm.ood_warning);

      if (
        recObj &&
        isFiniteNum(recObj.whole_body_resilience_score) &&
        isFiniteNum(recObj.biological_aging_pace) &&
        Math.abs(recObj.whole_body_resilience_score - res) < 1e-4 &&
        Math.abs(recObj.biological_aging_pace - aging) < 1e-4
      ) {
        recommendedIndex = i;
      }

      const cx = Number((padLeft + ((res - xDomain.min) / xSpan) * plotW).toFixed(2));
      const cy = Number((padTop + (1 - (aging - yDomain.min) / ySpan) * plotH).toFixed(2));

      points.push({
        index: i,
        cx: cx,
        cy: cy,
        resilience: res,
        agingPace: aging,
        injuryRisk: injury,
        color: computeInjuryColor(injury),
        feasible: feasible,
        ood: ood,
        solution: sol,
      });
    }

    return {
      width: width,
      height: height,
      padLeft: padLeft,
      padRight: padRight,
      padTop: padTop,
      padBottom: padBottom,
      plotW: plotW,
      plotH: plotH,
      xDomain: xDomain,
      yDomain: yDomain,
      recommendedIndex: recommendedIndex,
      points: points,
    };
  }

  /* Strictly Zero-innerHTML DOM Helpers */
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      const keys = Object.keys(attrs);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        const v = attrs[k];
        if (v === undefined || v === null) continue;
        if (k === 'className') {
          node.className = String(v);
        } else if (k === 'text') {
          node.textContent = String(v);
        } else if (k === 'style' && typeof v === 'object') {
          const skeys = Object.keys(v);
          for (let j = 0; j < skeys.length; j += 1) {
            node.style[skeys[j]] = v[skeys[j]];
          }
        } else if (k === 'checked') {
          node.checked = Boolean(v);
        } else if (k === 'value') {
          node.value = String(v);
        } else if (!k.startsWith('on')) {
          node.setAttribute(k, String(v));
        }
      }
    }
    if (Array.isArray(children)) {
      for (let i = 0; i < children.length; i += 1) {
        const ch = children[i];
        if (ch === undefined || ch === null) continue;
        if (typeof ch === 'string' || typeof ch === 'number') {
          node.appendChild(document.createTextNode(String(ch)));
        } else {
          node.appendChild(ch);
        }
      }
    } else if (typeof children === 'string' || typeof children === 'number') {
      node.appendChild(document.createTextNode(String(children)));
    } else if (children) {
      node.appendChild(children);
    }
    return node;
  }

  function svgNode(svgNS, tag, attrs, text) {
    const node = document.createElementNS(svgNS, tag);
    if (attrs && typeof attrs === 'object') {
      const keys = Object.keys(attrs);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        const v = attrs[k];
        if (v !== undefined && v !== null) {
          node.setAttribute(k, String(v));
        }
      }
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function clearEl(node) {
    if (!node) return;
    if (typeof node.replaceChildren === 'function') {
      node.replaceChildren();
    } else {
      while (node.firstChild) node.removeChild(node.firstChild);
    }
  }

  function fidelityIndex(tier) {
    if (typeof tier !== 'string') return 0;
    const m = /^L([0-5])$/i.exec(tier.trim());
    return m ? Number(m[1]) : 0;
  }

  function makeCalibrationBadge(status) {
    const isCal = String(status || '').indexOf('Subject-Calibrated') !== -1;
    return el('span', {
      className: isCal ? 'badge-calibrated' : 'badge-abstract',
      text: isCal ? 'Subject-Calibrated' : 'Abstract / Surrogate',
    });
  }

  function bootDashboardApp() {
    if (typeof document === 'undefined') return null;

    const config = root.__HWM_STUDIO_CONFIG__ || { mode: '2d', standalone: true, hasStudio3d: false };
    const payload = root.__HWM_INITIAL_STATE__ || {};
    root.__HWM_DASHBOARD_STATE__ = payload;

    const mode = config.mode === 'hybrid' ? 'hybrid' : '2d';
    const hasStudio3d = Boolean(config.hasStudio3d && typeof config.studio3dHtml === 'string' && config.studio3dHtml.length > 0);
    let activeTab = '2d';
    let studioMounted = false;
    let selectedMetricKey = TRAJECTORY_METRICS[0].key;
    let selectedDayIndex = -1;
    let selectedParetoIdx = 0;

    const trajectories = payload.trajectories && typeof payload.trajectories === 'object' ? payload.trajectories : {};
    const scenarioNames = Object.keys(trajectories);
    const enabledScenarios = {};
    for (let i = 0; i < scenarioNames.length; i += 1) {
      enabledScenarios[scenarioNames[i]] = true;
    }

    const tabBarEl = document.getElementById('hwm-tab-bar');
    const tab2dEl = document.getElementById('hwm-tab-2d');
    const tab3dEl = document.getElementById('hwm-tab-3d');
    const btn2dEl = document.getElementById('tab-btn-2d');
    const btn3dEl = document.getElementById('tab-btn-3d');
    const frameEl = document.getElementById('hwm-studio3d-frame');

    // Configure topbar status & tab visibility
    const subject = payload.subject || {};
    const safety = payload.safety || {};
    const vvuq = payload.vvuq || {};
    const driftAlerts = Array.isArray(safety.drift_alerts) ? safety.drift_alerts : [];
    const escalations = Array.isArray(safety.clinical_escalations) ? safety.clinical_escalations : [];
    const oodWarnings = Array.isArray(safety.extrapolation_warnings) ? safety.extrapolation_warnings : [];
    const driftActive = safety.drift_status === 'RECALIBRATION_REQUIRED' || driftAlerts.length > 0;
    const escalationActive = escalations.length > 0;
    const oodActive = Boolean(safety.ood_warning_flag) || oodWarnings.length > 0;

    const subjectMetaEl = document.getElementById('hwm-dash-subject-meta');
    if (subjectMetaEl) {
      subjectMetaEl.textContent =
        (subject.subject_pseudonym || 'SUBJ-LOCAL000001') +
        ' · ' + (subject.coordinate_frame || 'subject_ras_v1') +
        ' · ' + (subject.clinical_partner || 'SNUH') +
        ' · ' + String(subject.observations_count || 0) + ' obs' +
        (payload.generated_at ? ' · ' + String(payload.generated_at).slice(0, 19) + 'Z' : '');
    }

    const modePillEl = document.getElementById('hwm-dash-mode-pill');
    if (modePillEl) {
      modePillEl.textContent = mode === 'hybrid' ? 'Hybrid 2D + 3D' : '2D Standalone';
    }

    const driftPillEl = document.getElementById('hwm-dash-drift-pill');
    if (driftPillEl) {
      driftPillEl.textContent = driftActive ? 'RECALIBRATION_REQUIRED' : 'DRIFT: OK';
      driftPillEl.className = 'status-pill ' + (driftActive ? 'pill-rose' : 'pill-emerald');
    }

    if (tabBarEl) {
      tabBarEl.classList.toggle('hidden', !hasStudio3d);
    }

    function switchTab(tabName) {
      if (tabName !== '2d' && tabName !== '3d') return;
      if (tabName === '3d' && !hasStudio3d) return;
      activeTab = tabName;
      const is3d = tabName === '3d';
      if (tab2dEl) tab2dEl.classList.toggle('hidden', is3d);
      if (tab3dEl) tab3dEl.classList.toggle('hidden', !is3d);
      document.body.classList.toggle('mode-3d-active', is3d);
      if (btn2dEl) {
        btn2dEl.classList.toggle('active', !is3d);
        btn2dEl.setAttribute('aria-selected', String(!is3d));
      }
      if (btn3dEl) {
        btn3dEl.classList.toggle('active', is3d);
        btn3dEl.setAttribute('aria-selected', String(is3d));
      }

      if (is3d) {
        if (!studioMounted && frameEl && config.studio3dHtml) {
          void frameEl.offsetHeight;
          frameEl.srcdoc = config.studio3dHtml;
          studioMounted = true;
        } else if (studioMounted && frameEl) {
          try {
            const api = frameEl.contentWindow && frameEl.contentWindow.__HWM_STUDIO_API__;
            if (api) {
              if (typeof api.setAnimationPaused === 'function') api.setAnimationPaused(false);
              if (typeof api.renderFrameNow === 'function') api.renderFrameNow();
            }
          } catch (_) {
            // Safe fallback if iframe is still booting
          }
        }
      } else if (studioMounted && frameEl) {
        try {
          const api = frameEl.contentWindow && frameEl.contentWindow.__HWM_STUDIO_API__;
          if (api && typeof api.setAnimationPaused === 'function') {
            api.setAnimationPaused(true);
          }
        } catch (_) {
          // Safe fallback
        }
      }
    }

    if (btn2dEl) btn2dEl.addEventListener('click', function () { switchTab('2d'); });
    if (btn3dEl) btn3dEl.addEventListener('click', function () { switchTab('3d'); });

    /* ---------------- PANEL 1: Safety, Alerts & Executive KPIs ---------------- */
    const nondiagEl = document.getElementById('hwm-nondiag-text');
    if (nondiagEl) nondiagEl.textContent = safety.non_diagnostic_notice || 'Non-diagnostic research digital twin advisory only.';
    const alaraEl = document.getElementById('hwm-alara-text');
    if (alaraEl) alaraEl.textContent = safety.alara_notice || 'ALARA Zero-Ionizing Priority.';

    const driftBannerEl = document.getElementById('hwm-drift-banner');
    if (driftBannerEl) {
      driftBannerEl.classList.toggle('hidden', !driftActive);
      if (driftActive) {
        const chipsEl = document.getElementById('hwm-drift-metrics');
        const listEl = document.getElementById('hwm-drift-checklist');
        clearEl(chipsEl);
        clearEl(listEl);
        for (let i = 0; i < driftAlerts.length; i += 1) {
          const a = driftAlerts[i] || {};
          const summary =
            (a.metric || 'metric') +
            ' · ' + String(a.consecutive_exceedances || 3) + ' escapes' +
            (isFiniteNum(a.rolling_14d_mae) ? ' · 14d MAE ' + formatNum(a.rolling_14d_mae, 2) : '') +
            (isFiniteNum(a.ci95_half_width) ? ' · CI95±' + formatNum(a.ci95_half_width, 2) : '');
          chipsEl.appendChild(el('span', { className: 'chip', text: summary }));
        }
        const steps =
          (driftAlerts[0] && Array.isArray(driftAlerts[0].recalibration_checklist) && driftAlerts[0].recalibration_checklist.length
            ? driftAlerts[0].recalibration_checklist
            : (Array.isArray(safety.recalibration_checklist) && safety.recalibration_checklist.length
              ? safety.recalibration_checklist
              : DEFAULT_RECALIBRATION_CHECKLIST));
        for (let i = 0; i < steps.length; i += 1) {
          listEl.appendChild(el('li', { text: steps[i] }));
        }
      }
    }

    const escBannerEl = document.getElementById('hwm-escalation-banner');
    if (escBannerEl) {
      escBannerEl.classList.toggle('hidden', !escalationActive);
      if (escalationActive) {
        const listEl = document.getElementById('hwm-escalation-list');
        clearEl(listEl);
        for (let i = 0; i < escalations.length; i += 1) {
          const e = escalations[i] || {};
          const line =
            '[' + String(e.severity || 'URGENT') + '] ' +
            String(e.condition || e.metric || 'Clinical outlier') + ' — ' +
            String(e.metric || '') + '=' + formatNum(e.value, 2) +
            (e.unit ? ' ' + e.unit : '') +
            (e.threshold ? ' (threshold: ' + e.threshold + ')' : '') +
            (e.action ? ' · ' + e.action : '');
          listEl.appendChild(el('div', { className: 'escalation-item', text: line }));
        }
      }
    }

    const oodBannerEl = document.getElementById('hwm-ood-banner');
    if (oodBannerEl) {
      oodBannerEl.classList.toggle('hidden', !oodActive);
      if (oodActive) {
        const titleEl = document.getElementById('hwm-ood-title');
        if (titleEl && isFiniteNum(safety.ood_distance)) {
          titleEl.textContent = 'Intervention or State Outside Validated Domain (OOD distance: ' + formatNum(safety.ood_distance, 3) + ')';
        }
        const reasonsEl = document.getElementById('hwm-ood-reasons');
        clearEl(reasonsEl);
        for (let i = 0; i < oodWarnings.length; i += 1) {
          reasonsEl.appendChild(el('span', { className: 'chip', text: oodWarnings[i] }));
        }
      }
    }

    const ws = payload.world_state || {};
    const scales = ws.scales || {};
    const phys = scales.physiology || {};
    const fem = scales.tissue_fem || {};
    const unc = ws.uncertainty || {};

    function formatWsCi90(uncKey, dec) {
      const u = unc[uncKey];
      if (u && isFiniteNum(u.ci90_low) && isFiniteNum(u.ci90_high)) {
        return '90% CI [' + formatNum(u.ci90_low, dec) + ', ' + formatNum(u.ci90_high, dec) + ']';
      }
      return 'Point estimate';
    }

    const kpiStripEl = document.getElementById('hwm-kpi-strip');
    if (kpiStripEl) {
      clearEl(kpiStripEl);
      const kpis = [
        { label: 'Whole-Body Resilience', val: formatNum(phys.whole_body_resilience_score, 1), unit: 'pts', ci: formatWsCi90('physiology.whole_body_resilience_score', 1) },
        { label: 'Biological Aging Pace', val: formatNum(phys.biological_aging_pace, 3), unit: 'x', ci: formatWsCi90('physiology.biological_aging_pace', 3) },
        { label: 'Fasting Glucose', val: formatNum(phys.fasting_glucose_mg_dl, 1), unit: 'mg/dL', ci: formatWsCi90('physiology.fasting_glucose_mg_dl', 1) },
        { label: 'HRV RMSSD', val: formatNum(phys.hrv_rmssd_ms, 1), unit: 'ms', ci: formatWsCi90('physiology.hrv_rmssd_ms', 1) },
        { label: 'L4-L5 Disc Stress', val: formatNum(fem.l4_l5_disc_von_mises_mpa, 2), unit: 'MPa', ci: formatWsCi90('tissue_fem.l4_l5_disc_von_mises_mpa', 2) },
        {
          label: 'Structural Injury Risk',
          val: formatNum(fem.structural_injury_risk_index, 3),
          unit: 'idx',
          ci: (isFiniteNum(fem.structural_injury_risk_index) && fem.structural_injury_risk_index < 0.45)
            ? 'Guard OK (< 0.45 cap)'
            : 'Safety Guard Caution (>= 0.45)',
        },
      ];
      for (let i = 0; i < kpis.length; i += 1) {
        const k = kpis[i];
        kpiStripEl.appendChild(
          el('div', { className: 'kpi-card' }, [
            el('div', { className: 'kpi-label', text: k.label }),
            el('div', { className: 'kpi-value' }, [
              k.val,
              el('span', { className: 'kpi-unit', text: k.unit }),
            ]),
            el('div', { className: 'kpi-ci', text: k.ci }),
          ])
        );
      }
    }

    /* ---------------- PANEL 2: 10-System Fidelity Ladder & ALARA Recs ---------------- */
    const bodySystems = Array.isArray(payload.body_systems) ? payload.body_systems : [];
    const fidelityTbody = document.getElementById('hwm-fidelity-tbody');
    if (fidelityTbody) {
      clearEl(fidelityTbody);
      for (let i = 0; i < bodySystems.length; i += 1) {
        const sys = bodySystems[i] || {};
        const curIdx = fidelityIndex(sys.current_fidelity || 'L0');
        const bars = el('div', { className: 'ladder-bars' });
        for (let lv = 0; lv <= 5; lv += 1) {
          let cls = 'ladder-seg';
          if (lv <= curIdx) cls += curIdx === 0 ? ' filled-l0' : ' filled';
          bars.appendChild(el('span', { className: cls, text: 'L' + String(lv) }));
        }
        const targets =
          'Now ' + String(sys.current_fidelity || 'L0') +
          ' · Y1 ' + String(sys.target_fidelity_y1 || 'L1') +
          ' · Y4 ' + String(sys.target_fidelity_y4 || 'L3') +
          ' · Y10 ' + String(sys.target_fidelity_y10 || 'L5');

        const evMods = Array.isArray(sys.evidence_modalities) ? sys.evidence_modalities : [];
        const modWrap = el('div', { className: 'modality-list' });
        if (evMods.length === 0) {
          modWrap.appendChild(el('span', { className: 'muted', text: 'Population Prior (L0)' }));
        } else {
          for (let m = 0; m < evMods.length; m += 1) {
            modWrap.appendChild(el('span', { className: 'mod-chip', text: evMods[m] }));
          }
        }

        fidelityTbody.appendChild(
          el('tr', null, [
            el('td', null, [
              el('div', { className: 'sys-name', text: sys.name_en || sys.system_id || '' }),
              el('div', { className: 'sys-ko', text: sys.name_ko || '' }),
            ]),
            el('td', null, [
              el('div', { className: 'ladder-wrap' }, [
                bars,
                el('div', { className: 'ladder-targets', text: targets }),
              ]),
            ]),
            el('td', null, makeCalibrationBadge(sys.calibration_status)),
            el('td', null, modWrap),
            el('td', { className: 'muted', text: sys.upgrade_hint || '--' }),
          ])
        );
      }
    }

    const alaraRecsEl = document.getElementById('hwm-alara-recs');
    const nextRecs = Array.isArray(safety.next_measurement_recommendations) ? safety.next_measurement_recommendations : [];
    if (alaraRecsEl) {
      clearEl(alaraRecsEl);
      if (nextRecs.length === 0) {
        alaraRecsEl.appendChild(el('div', { className: 'muted', text: 'No pending ALARA recommendations.' }));
      } else {
        for (let i = 0; i < nextRecs.length; i += 1) {
          const r = nextRecs[i] || {};
          const rad = isFiniteNum(r.radiation_msv) ? r.radiation_msv : 0;
          const radText = rad <= 0 ? '0.000 mSv · Non-Ionizing' : formatNum(rad, 3) + ' mSv · Clinician-Judged Low-Dose';
          const radCls = rad <= 0 ? 'status-pill pill-emerald' : 'status-pill pill-amber';
          const infoText =
            (isFiniteNum(r.information_gain_nats) ? '+' + formatNum(r.information_gain_nats, 2) + ' nats' : '') +
            (isFiniteNum(r.normalized_variance_reduction) ? ' · -' + formatNum(r.normalized_variance_reduction * 100, 1) + '% var' : '');
          const targetsWrap = el('div', { className: 'modality-list' });
          const tMetrics = Array.isArray(r.target_metrics) ? r.target_metrics : [];
          for (let j = 0; j < tMetrics.length; j += 1) {
            targetsWrap.appendChild(el('span', { className: 'mod-chip', text: tMetrics[j] }));
          }
          alaraRecsEl.appendChild(
            el('div', { className: 'alara-card' }, [
              el('div', { className: 'alara-card-head' }, [
                el('span', { className: 'alara-name', text: r.display_name || r.modality || '' }),
                el('span', { className: radCls, text: radText }),
              ]),
              el('div', { className: 'alara-metrics', text: infoText }),
              targetsWrap,
              el('p', { className: 'alara-rationale', text: r.rationale || '' }),
            ])
          );
        }
      }
    }

    /* ---------------- PANEL 3: Trajectory Explorer & 24h Waveforms ---------------- */
    const metricPillsEl = document.getElementById('hwm-traj-metric-pills');
    const scenarioTogglesEl = document.getElementById('hwm-traj-scenario-toggles');
    const trajSvgEl = document.getElementById('hwm-trajectory-svg');
    const trajTooltipEl = document.getElementById('hwm-traj-tooltip');
    const trajSummaryTbody = document.getElementById('hwm-traj-summary-tbody');

    let lastTrajSeriesCount = 0;
    let lastCi90RibbonsCount = 0;

    function getMetricSpec(key) {
      for (let i = 0; i < TRAJECTORY_METRICS.length; i += 1) {
        if (TRAJECTORY_METRICS[i].key === key) return TRAJECTORY_METRICS[i];
      }
      return TRAJECTORY_METRICS[0];
    }

    function updateTrajTooltip(plotModel, spec, dayIdx) {
      if (!trajTooltipEl) return;
      if (dayIdx < 0 || plotModel.series.length === 0) {
        trajTooltipEl.textContent = 'Hover or click any day column to inspect exact values and 90% CI bounds.';
        return;
      }
      const parts = ['Day ' + String(dayIdx + 1) + ' (' + spec.label + ' ' + spec.unit + '):'];
      for (let i = 0; i < plotModel.series.length; i += 1) {
        const s = plotModel.series[i];
        let pt = s.pointsByDay ? s.pointsByDay[dayIdx] : null;
        if (!pt && Array.isArray(s.points)) {
          for (let k = 0; k < s.points.length; k += 1) {
            if (s.points[k] && s.points[k].dayIndex === dayIdx) {
              pt = s.points[k];
              break;
            }
          }
        }
        if (!pt) continue;
        let seg = s.name + '=' + formatNum(pt.value, spec.decimals);
        if (pt.ci90) {
          seg += ' [' + formatNum(pt.ci90[0], spec.decimals) + ', ' + formatNum(pt.ci90[1], spec.decimals) + ']';
        }
        parts.push(seg);
      }
      trajTooltipEl.textContent = parts.join('  |  ');
    }

    function renderTrajectoryChart() {
      const spec = getMetricSpec(selectedMetricKey);
      if (metricPillsEl) {
        const buttons = metricPillsEl.querySelectorAll('button[data-metric-key]');
        for (let i = 0; i < buttons.length; i += 1) {
          const active = buttons[i].getAttribute('data-metric-key') === spec.key;
          buttons[i].classList.toggle('active', active);
          buttons[i].setAttribute('aria-pressed', String(active));
        }
      }

      const model = buildTrajectoryPlotModel(trajectories, spec, enabledScenarios, { width: 840, height: 320 });
      lastTrajSeriesCount = model.series.length;
      lastCi90RibbonsCount = 0;

      if (trajSvgEl) {
        const svgNS = trajSvgEl.namespaceURI;
        clearEl(trajSvgEl);

        // Background grid + Y-axis labels
        for (let t = 0; t < model.yTicks.length; t += 1) {
          const tk = model.yTicks[t];
          trajSvgEl.appendChild(
            svgNode(svgNS, 'line', {
              x1: model.padLeft,
              y1: tk.y,
              x2: model.width - model.padRight,
              y2: tk.y,
              stroke: 'rgba(148,163,184,0.16)',
              'stroke-width': '1',
            })
          );
          trajSvgEl.appendChild(
            svgNode(
              svgNS,
              'text',
              {
                x: model.padLeft - 8,
                y: tk.y + 4,
                fill: '#94A3B8',
                'font-size': '10.5',
                'text-anchor': 'end',
                'font-family': 'ui-monospace, monospace',
              },
              formatNum(tk.value, spec.decimals)
            )
          );
        }

        // Unit label
        trajSvgEl.appendChild(
          svgNode(
            svgNS,
            'text',
            {
              x: model.padLeft,
              y: 13,
              fill: '#38BDF8',
              'font-size': '11',
              'font-weight': '700',
            },
            spec.label + ' (' + spec.unit + ')'
          )
        );

        // X-axis Day labels
        const stepEvery = model.maxLen > 16 ? Math.ceil(model.maxLen / 10) : 1;
        for (let d = 0; d < model.maxLen; d += 1) {
          if (d % stepEvery !== 0 && d !== model.maxLen - 1) continue;
          const lx = model.xFor(d);
          trajSvgEl.appendChild(
            svgNode(
              svgNS,
              'text',
              {
                x: lx.toFixed(1),
                y: model.height - 14,
                fill: '#94A3B8',
                'font-size': '10.5',
                'text-anchor': 'middle',
                'font-family': 'ui-monospace, monospace',
              },
              'D' + String(d + 1)
            )
          );
        }

        // Shaded 90% CI Ribbons
        for (let i = 0; i < model.series.length; i += 1) {
          const s = model.series[i];
          if (s.ribbonPoints) {
            lastCi90RibbonsCount += 1;
            trajSvgEl.appendChild(
              svgNode(svgNS, 'polygon', {
                class: 'ci90-ribbon',
                'data-scenario': s.name,
                fill: s.color,
                'fill-opacity': '0.16',
                stroke: 'none',
                points: s.ribbonPoints,
              })
            );
          }
        }

        // Lines & point markers
        for (let i = 0; i < model.series.length; i += 1) {
          const s = model.series[i];
          if (s.pathD) {
            trajSvgEl.appendChild(
              svgNode(svgNS, 'path', {
                class: 'traj-line',
                'data-scenario': s.name,
                fill: 'none',
                stroke: s.color,
                'stroke-width': '2.4',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
                d: s.pathD,
              })
            );
          }
          for (let j = 0; j < s.points.length; j += 1) {
            const pt = s.points[j];
            trajSvgEl.appendChild(
              svgNode(svgNS, 'circle', {
                cx: pt.x,
                cy: pt.y,
                r: pt.dayIndex === selectedDayIndex ? '5.2' : '3.4',
                'data-scenario': s.name,
                'data-day-index': String(pt.dayIndex),
                fill: s.color,
                stroke: '#060A12',
                'stroke-width': '1.2',
              })
            );
          }
        }

        // Interactive vertical hover / click bands
        const crosshair = svgNode(svgNS, 'line', {
          x1: model.padLeft,
          y1: model.padTop,
          x2: model.padLeft,
          y2: model.padTop + model.plotH,
          stroke: 'rgba(56,189,248,0.45)',
          'stroke-width': '1',
          'stroke-dasharray': '3 3',
          visibility: selectedDayIndex >= 0 ? 'visible' : 'hidden',
        });
        if (selectedDayIndex >= 0 && selectedDayIndex < model.maxLen) {
          const cx = model.xFor(selectedDayIndex).toFixed(2);
          crosshair.setAttribute('x1', cx);
          crosshair.setAttribute('x2', cx);
        }
        trajSvgEl.appendChild(crosshair);

        const colW = model.maxLen > 1 ? model.plotW / (model.maxLen - 1) : model.plotW;
        for (let d = 0; d < model.maxLen; d += 1) {
          const cx = model.xFor(d);
          const rx = Math.max(model.padLeft, cx - colW * 0.5);
          const rw = Math.min(model.width - model.padRight - rx, colW);
          const hit = svgNode(svgNS, 'rect', {
            x: rx.toFixed(2),
            y: model.padTop,
            width: Math.max(4, rw).toFixed(2),
            height: model.plotH,
            fill: 'transparent',
            'data-day-idx': String(d),
            style: 'cursor: pointer',
          });
          (function (dayIdx, lineX) {
            hit.addEventListener('mouseenter', function () {
              crosshair.setAttribute('x1', lineX.toFixed(2));
              crosshair.setAttribute('x2', lineX.toFixed(2));
              crosshair.setAttribute('visibility', 'visible');
              updateTrajTooltip(model, spec, dayIdx);
            });
            hit.addEventListener('click', function () {
              selectedDayIndex = dayIdx;
              renderTrajectoryChart();
            });
          })(d, cx);
          trajSvgEl.appendChild(hit);
        }
      }

      if (selectedDayIndex >= 0 && selectedDayIndex < model.maxLen) {
        updateTrajTooltip(model, spec, selectedDayIndex);
      } else {
        updateTrajTooltip(model, spec, model.maxLen - 1);
      }

      // Comparison summary table
      if (trajSummaryTbody) {
        clearEl(trajSummaryTbody);
        for (let i = 0; i < model.series.length; i += 1) {
          const s = model.series[i];
          if (s.points.length === 0) continue;
          const first = s.points[0];
          const last = s.points[s.points.length - 1];
          let minV = first.value;
          let maxV = first.value;
          for (let j = 1; j < s.points.length; j += 1) {
            if (s.points[j].value < minV) minV = s.points[j].value;
            if (s.points[j].value > maxV) maxV = s.points[j].value;
          }
          const delta = last.value - first.value;
          const ciStr = last.ci90
            ? '[' + formatNum(last.ci90[0], spec.decimals) + ', ' + formatNum(last.ci90[1], spec.decimals) + ']'
            : '--';
          trajSummaryTbody.appendChild(
            el('tr', null, [
              el('td', { className: 'mono' }, [
                el('span', { className: 'swatch', style: { backgroundColor: s.color, marginRight: '6px' } }),
                s.name,
              ]),
              el('td', { className: 'mono', text: formatNum(first.value, spec.decimals) }),
              el('td', { className: 'mono', text: formatNum(last.value, spec.decimals) }),
              el('td', { className: 'mono', text: (delta >= 0 ? '+' : '') + formatNum(delta, spec.decimals) }),
              el('td', { className: 'mono', text: formatNum(minV, spec.decimals) + ' – ' + formatNum(maxV, spec.decimals) }),
              el('td', { className: 'mono', text: ciStr }),
            ])
          );
        }
      }
    }

    if (metricPillsEl) {
      clearEl(metricPillsEl);
      for (let i = 0; i < TRAJECTORY_METRICS.length; i += 1) {
        const m = TRAJECTORY_METRICS[i];
        const btn = el('button', {
          type: 'button',
          className: 'metric-pill' + (m.key === selectedMetricKey ? ' active' : ''),
          'data-metric-key': m.key,
          text: m.label,
        });
        btn.addEventListener('click', function () {
          selectedMetricKey = m.key;
          renderTrajectoryChart();
        });
        metricPillsEl.appendChild(btn);
      }
    }

    if (scenarioTogglesEl) {
      clearEl(scenarioTogglesEl);
      for (let i = 0; i < scenarioNames.length; i += 1) {
        const sname = scenarioNames[i];
        const color = getScenarioColor(sname, i);
        const cb = el('input', { type: 'checkbox', checked: true, 'data-scenario-toggle': sname });
        cb.addEventListener('change', function () {
          enabledScenarios[sname] = cb.checked;
          renderTrajectoryChart();
        });
        scenarioTogglesEl.appendChild(
          el('label', { className: 'scenario-toggle' }, [
            cb,
            el('span', { className: 'swatch', style: { backgroundColor: color } }),
            sname,
          ])
        );
      }
    }

    renderTrajectoryChart();

    /* 24-Hour Intra-Day Waveforms */
    function renderWaveformSvg(svgId, metaId, seriesSpecs, fixedDomain, tirBand) {
      const svgEl = document.getElementById(svgId);
      const metaEl = document.getElementById(metaId);
      if (!svgEl) return;
      const svgNS = svgEl.namespaceURI;
      clearEl(svgEl);

      const wfModel = buildWaveformPlotModel(payload.intraday_waveforms || {}, seriesSpecs, fixedDomain, { width: 380, height: 135 });

      // Optional TIR target band (e.g. 70-180 mg/dL)
      if (tirBand && tirBand.length === 2) {
        const yTop = Math.max(wfModel.padTop, Math.min(wfModel.padTop + wfModel.plotH, wfModel.yFor(tirBand[1])));
        const yBot = Math.max(wfModel.padTop, Math.min(wfModel.padTop + wfModel.plotH, wfModel.yFor(tirBand[0])));
        if (yBot > yTop) {
          svgEl.appendChild(
            svgNode(svgNS, 'rect', {
              x: wfModel.padLeft,
              y: yTop.toFixed(2),
              width: wfModel.plotW,
              height: (yBot - yTop).toFixed(2),
              fill: 'rgba(52, 211, 153, 0.12)',
            })
          );
        }
      }

      // Top / bottom horizontal guide lines & labels
      const ticks = [wfModel.domain.max, (wfModel.domain.min + wfModel.domain.max) * 0.5, wfModel.domain.min];
      for (let t = 0; t < ticks.length; t += 1) {
        const ty = wfModel.yFor(ticks[t]);
        svgEl.appendChild(
          svgNode(svgNS, 'line', {
            x1: wfModel.padLeft,
            y1: ty.toFixed(1),
            x2: wfModel.width - wfModel.padRight,
            y2: ty.toFixed(1),
            stroke: 'rgba(148,163,184,0.14)',
            'stroke-width': '1',
          })
        );
        svgEl.appendChild(
          svgNode(
            svgNS,
            'text',
            {
              x: wfModel.padLeft - 5,
              y: (ty + 3).toFixed(1),
              fill: '#64748B',
              'font-size': '9',
              'text-anchor': 'end',
              'font-family': 'ui-monospace, monospace',
            },
            formatNum(ticks[t], fixedDomain ? 1 : 0)
          )
        );
      }

      // Hour ticks 0h / 6h / 12h / 18h / 23h
      const hourLabels = [0, 6, 12, 18, 23];
      for (let h = 0; h < hourLabels.length; h += 1) {
        const hx = wfModel.padLeft + (hourLabels[h] / 23) * wfModel.plotW;
        svgEl.appendChild(
          svgNode(
            svgNS,
            'text',
            {
              x: hx.toFixed(1),
              y: wfModel.height - 6,
              fill: '#64748B',
              'font-size': '9',
              'text-anchor': 'middle',
              'font-family': 'ui-monospace, monospace',
            },
            String(hourLabels[h]) + 'h'
          )
        );
      }

      const metaParts = [];
      for (let s = 0; s < wfModel.series.length; s += 1) {
        const ser = wfModel.series[s];
        if (ser.pathD) {
          svgEl.appendChild(
            svgNode(svgNS, 'path', {
              fill: 'none',
              stroke: ser.color,
              'stroke-width': '2',
              'stroke-linecap': 'round',
              'stroke-linejoin': 'round',
              d: ser.pathD,
            })
          );
        }
        if (ser.max !== null) {
          metaParts.push(ser.label + ' ' + formatNum(ser.min, fixedDomain ? 2 : 0) + '–' + formatNum(ser.max, fixedDomain ? 2 : 0));
        }
      }
      if (metaEl) metaEl.textContent = metaParts.join(' · ') || '--';
    }

    renderWaveformSvg(
      'hwm-wf-glucose',
      'hwm-wf-glucose-meta',
      [{ key: 'glucose_mg_dl', label: 'Gluc', color: '#38BDF8' }],
      null,
      [70, 180]
    );
    renderWaveformSvg(
      'hwm-wf-cardio',
      'hwm-wf-cardio-meta',
      [
        { key: 'heart_rate_bpm', label: 'HR', color: '#FB7185' },
        { key: 'systolic_bp_mmhg', label: 'SBP', color: '#FCD34D' },
      ],
      null,
      null
    );
    renderWaveformSvg(
      'hwm-wf-bio',
      'hwm-wf-bio-meta',
      [
        { key: 'sleep_process_s', label: 'S', color: '#A78BFA' },
        { key: 'muscle_activation', label: 'Act', color: '#38BDF8' },
        { key: 'atp_flux', label: 'ATP', color: '#FCD34D' },
      ],
      [0, 1.05],
      null
    );

    /* ---------------- PANEL 4: VVUQ Scorecard & Drift Protocol ---------------- */
    const vvuqKpisEl = document.getElementById('hwm-vvuq-kpis');
    if (vvuqKpisEl) {
      clearEl(vvuqKpisEl);
      const vk = [
        { label: 'Residuals', val: String(vvuq.residuals_count || 0), hint: 'Logged pairs' },
        { label: 'MAE', val: formatNum(vvuq.mae, 3), hint: 'Mean abs err' },
        { label: 'RMSE', val: formatNum(vvuq.rmse, 3), hint: 'Root mean sq' },
        { label: 'MARD (%)', val: isFiniteNum(vvuq.mard_pct) ? formatNum(vvuq.mard_pct, 1) + '%' : '--', hint: 'Target < 10%' },
        { label: '90% CI Cov', val: isFiniteNum(vvuq.ci90_coverage_pct) ? formatNum(vvuq.ci90_coverage_pct, 1) + '%' : '--', hint: 'Target >= 85%' },
      ];
      for (let i = 0; i < vk.length; i += 1) {
        vvuqKpisEl.appendChild(
          el('div', { className: 'vvuq-kpi' }, [
            el('div', { className: 'vvuq-kpi-label', text: vk[i].label }),
            el('div', { className: 'vvuq-kpi-val', text: vk[i].val }),
            el('div', { className: 'vvuq-kpi-hint', text: vk[i].hint }),
          ])
        );
      }
    }

    const vvuqResidualsTbody = document.getElementById('hwm-vvuq-residuals-tbody');
    const residualsList = Array.isArray(vvuq.residuals) ? vvuq.residuals : [];
    if (vvuqResidualsTbody) {
      clearEl(vvuqResidualsTbody);
      if (residualsList.length === 0) {
        vvuqResidualsTbody.appendChild(
          el('tr', null, [
            el('td', {
              colspan: '8',
              className: 'muted',
              text: 'No prospective/retrospective VVUQ residuals recorded yet — assimilate longitudinal observations via hwm ingest to populate scorecard.',
            }),
          ])
        );
      } else {
        for (let i = 0; i < residualsList.length; i += 1) {
          const r = residualsList[i] || {};
          const ci90Text = isFiniteNum(r.ci90_low) && isFiniteNum(r.ci90_high)
            ? '[' + formatNum(r.ci90_low, 1) + ', ' + formatNum(r.ci90_high, 1) + ']'
            : '--';
          const badge90 = r.within_ci90 === true
            ? el('span', { className: 'status-pill pill-emerald', text: 'PASS' })
            : (r.within_ci90 === false
              ? el('span', { className: 'status-pill pill-rose', text: 'ESCAPE' })
              : el('span', { className: 'muted', text: '—' }));
          const badge95 = r.within_ci95 === true
            ? el('span', { className: 'status-pill pill-emerald', text: 'PASS' })
            : (r.within_ci95 === false
              ? el('span', { className: 'status-pill pill-rose', text: 'ESCAPE' })
              : el('span', { className: 'muted', text: '—' }));
          vvuqResidualsTbody.appendChild(
            el('tr', null, [
              el('td', { className: 'mono', text: String(r.observed_at || '').slice(0, 19) }),
              el('td', { className: 'mono', text: r.metric || '' }),
              el('td', { className: 'mono', text: formatNum(r.predicted, 2) }),
              el('td', { className: 'mono', text: formatNum(r.actual, 2) }),
              el('td', { className: 'mono', text: formatNum(r.abs_error, 2) }),
              el('td', { className: 'mono', text: ci90Text }),
              el('td', null, badge90),
              el('td', null, badge95),
            ])
          );
        }
      }
    }

    const recalCardEl = document.getElementById('hwm-recal-protocol');
    const recalBadgeEl = document.getElementById('hwm-recal-badge');
    const recalStepsEl = document.getElementById('hwm-recal-steps');
    if (recalCardEl) recalCardEl.classList.toggle('recal-active', driftActive);
    if (recalBadgeEl) {
      recalBadgeEl.textContent = driftActive ? 'RECALIBRATION_REQUIRED' : 'MONITORING (OK)';
      recalBadgeEl.className = 'status-pill ' + (driftActive ? 'pill-rose' : 'pill-emerald');
    }
    if (recalStepsEl) {
      clearEl(recalStepsEl);
      const steps = Array.isArray(vvuq.recalibration_checklist) && vvuq.recalibration_checklist.length
        ? vvuq.recalibration_checklist
        : DEFAULT_RECALIBRATION_CHECKLIST;
      for (let i = 0; i < steps.length; i += 1) {
        recalStepsEl.appendChild(el('li', { text: steps[i] }));
      }
    }

    /* ---------------- PANEL 5: AI Evolution Slots & Arena ---------------- */
    const evoSlots = Array.isArray(payload.evolution_slots) ? payload.evolution_slots : [];
    const arenaSummaryEl = document.getElementById('hwm-arena-summary');
    const benchMeta = payload.evolution_benchmark || null;
    if (arenaSummaryEl) {
      clearEl(arenaSummaryEl);
      if (benchMeta && benchMeta.summary) {
        arenaSummaryEl.classList.remove('hidden');
        const sm = benchMeta.summary;
        const cards = [
          { k: 'Benchmarked Slots', v: String(sm.total_slots || 0) },
          { k: 'Promoted', v: String(sm.promoted_count || 0) },
          { k: 'Retained', v: String(sm.retained_count !== undefined ? sm.retained_count : (sm.rejected_count || 0)) },
          { k: 'Safety Vetoes', v: String(sm.safety_veto_count || 0) },
          { k: 'Meeting Target', v: String(sm.slots_meeting_target !== undefined ? sm.slots_meeting_target : (sm.meeting_target_count || 0)) },
          { k: 'Repro Hash', v: truncateHash(benchMeta.reproducibility_hash || '', 12) },
        ];
        for (let i = 0; i < cards.length; i += 1) {
          arenaSummaryEl.appendChild(
            el('div', { className: 'vvuq-kpi' }, [
              el('div', { className: 'vvuq-kpi-label', text: cards[i].k }),
              el('div', { className: 'vvuq-kpi-val', text: cards[i].v }),
            ])
          );
        }
      } else {
        arenaSummaryEl.classList.add('hidden');
      }
    }

    const evoTbody = document.getElementById('hwm-evolution-tbody');
    if (evoTbody) {
      clearEl(evoTbody);
      for (let i = 0; i < evoSlots.length; i += 1) {
        const slot = evoSlots[i] || {};
        const candidates = Array.isArray(slot.future_candidates) ? slot.future_candidates.join(', ') : '';
        let arenaCell;
        if (slot.benchmark && typeof slot.benchmark === 'object') {
          const b = slot.benchmark;
          let verdictText = 'RETAINED';
          let verdictCls = 'status-pill pill-slate';
          if (b.safety_veto || b.challenger_passed_safety === false) {
            verdictText = 'SAFETY VETO';
            verdictCls = 'status-pill pill-rose';
          } else if (b.promoted) {
            verdictText = 'PROMOTED';
            verdictCls = 'status-pill pill-emerald';
          }
          const deltaStr = isFiniteNum(b.champion_value) && isFiniteNum(b.challenger_value)
            ? formatNum(b.champion_value, 3) + ' -> ' + formatNum(b.challenger_value, 3) +
              ' (Δ ' + (b.challenger_value - b.champion_value >= 0 ? '+' : '') + formatNum(b.challenger_value - b.champion_value, 3) + ')'
            : '--';
          arenaCell = el('td', null, [
            el('span', { className: verdictCls, text: verdictText }),
            el('div', { className: 'mono', text: deltaStr }),
            el('div', { className: 'muted', text: b.decision_reason || '' }),
          ]);
        } else {
          arenaCell = el('td', { className: 'muted', text: 'Awaiting hwm evolution benchmark --out arena.json' });
        }

        evoTbody.appendChild(
          el('tr', null, [
            el('td', null, [
              el('div', { className: 'mono sys-name', text: slot.slot_id || '' }),
              el('div', { className: 'sys-ko', text: slot.capability || '' }),
            ]),
            el('td', null, [
              el('div', { className: 'sys-name', text: slot.active_model || '' }),
              el('div', { className: 'muted', text: candidates }),
            ]),
            el('td', null, [
              el('div', { className: 'mono', text: slot.plugin_id || '' }),
              el('span', { className: 'mod-chip', text: (slot.fidelity || 'L0') + ' · ' + (slot.backend_mode || '') }),
            ]),
            el('td', null, [
              el('div', { className: 'mono', text: slot.benchmark_metric || '' }),
              el('div', { className: 'muted', text: slot.target_threshold || '' }),
            ]),
            arenaCell,
          ])
        );
      }
    }

    /* ---------------- PANEL 6: Pareto Frontier Scatter & Inspector ---------------- */
    const paretoFront = Array.isArray(payload.pareto_frontier) ? payload.pareto_frontier : [];
    const paretoReport = payload.pareto_report || null;
    const paretoEmptyEl = document.getElementById('hwm-pareto-empty');
    const paretoContentEl = document.getElementById('hwm-pareto-content');
    const paretoSvgEl = document.getElementById('hwm-pareto-svg');
    const paretoInspEl = document.getElementById('hwm-pareto-inspector');

    const paretoModel = buildParetoPlotModel(paretoFront, paretoReport, { width: 640, height: 320 });
    selectedParetoIdx = paretoModel.recommendedIndex >= 0 ? paretoModel.recommendedIndex : 0;

    function renderParetoInspector(idx) {
      if (!paretoInspEl) return;
      clearEl(paretoInspEl);
      if (paretoModel.points.length === 0) return;
      const clamped = Math.max(0, Math.min(paretoModel.points.length - 1, idx));
      const pt = paretoModel.points[clamped];
      const sol = pt.solution || {};
      const proto = sol.protocol || {};
      const sm = sol.safety_metrics || {};
      const viols = Array.isArray(sol.constraint_violations) ? sol.constraint_violations : [];

      const header = el('div', { className: 'recal-head' }, [
        el('strong', { text: 'Selected Protocol #' + String(clamped + 1) + ' (Rank ' + String(sol.rank || 1) + ')' }),
        el('span', {
          className: 'status-pill ' + (pt.feasible ? 'pill-emerald' : 'pill-rose'),
          text: pt.feasible ? 'FEASIBLE · SAFE' : 'INFEASIBLE',
        }),
      ]);
      paretoInspEl.appendChild(header);

      const kvItems = [
        { k: 'Resilience', v: formatNum(pt.resilience, 2) + ' pts' },
        { k: 'Aging Pace', v: formatNum(pt.agingPace, 4) + 'x' },
        { k: 'Injury Risk', v: formatNum(pt.injuryRisk, 3) },
        { k: 'Exercise', v: formatNum(proto.exercise_minutes, 0) + ' min' },
        { k: 'Intensity', v: formatNum(proto.exercise_intensity, 2) },
        { k: 'Resistance', v: formatNum(proto.resistance_load_bw, 2) + ' BW' },
        { k: 'Sleep', v: formatNum(proto.sleep_hours, 1) + ' hr' },
        { k: 'Carbs / Prot', v: formatNum(proto.carbohydrate_grams, 0) + 'g / ' + formatNum(proto.protein_grams, 0) + 'g' },
        { k: 'Stress', v: formatNum(proto.stress_index, 2) },
        { k: 'L4-L5 MPa', v: formatNum(sm.l4_l5_disc_von_mises_mpa, 2) },
        { k: 'Postprandial', v: formatNum(sm.postprandial_peak_glucose_mg_dl, 1) + ' mg/dL' },
        { k: 'Systolic BP', v: formatNum(sm.systolic_bp_mmhg, 1) + ' mmHg' },
      ];
      const grid = el('div', { className: 'inspector-grid' });
      for (let i = 0; i < kvItems.length; i += 1) {
        grid.appendChild(
          el('div', { className: 'insp-kv' }, [
            el('div', { className: 'insp-k', text: kvItems[i].k }),
            el('div', { className: 'insp-v', text: kvItems[i].v }),
          ])
        );
      }
      paretoInspEl.appendChild(grid);
      if (viols.length > 0) {
        paretoInspEl.appendChild(el('p', { className: 'alert-note', text: 'Constraint Violations: ' + viols.join(', ') }));
      }
    }

    function renderParetoChart() {
      if (paretoFront.length === 0) {
        if (paretoEmptyEl) paretoEmptyEl.classList.remove('hidden');
        if (paretoContentEl) paretoContentEl.classList.add('hidden');
        return;
      }
      if (paretoEmptyEl) paretoEmptyEl.classList.add('hidden');
      if (paretoContentEl) paretoContentEl.classList.remove('hidden');
      if (!paretoSvgEl) return;

      const svgNS = paretoSvgEl.namespaceURI;
      clearEl(paretoSvgEl);

      // Axes & Grid
      const gridSteps = 4;
      for (let g = 0; g <= gridSteps; g += 1) {
        const frac = g / gridSteps;
        const gy = paretoModel.padTop + frac * paretoModel.plotH;
        const gx = paretoModel.padLeft + frac * paretoModel.plotW;
        const yVal = paretoModel.yDomain.max - frac * (paretoModel.yDomain.max - paretoModel.yDomain.min);
        const xVal = paretoModel.xDomain.min + frac * (paretoModel.xDomain.max - paretoModel.xDomain.min);

        paretoSvgEl.appendChild(
          svgNode(svgNS, 'line', {
            x1: paretoModel.padLeft,
            y1: gy.toFixed(1),
            x2: paretoModel.width - paretoModel.padRight,
            y2: gy.toFixed(1),
            stroke: 'rgba(148,163,184,0.14)',
            'stroke-width': '1',
          })
        );
        paretoSvgEl.appendChild(
          svgNode(
            svgNS,
            'text',
            {
              x: paretoModel.padLeft - 8,
              y: (gy + 3).toFixed(1),
              fill: '#94A3B8',
              'font-size': '10',
              'text-anchor': 'end',
              'font-family': 'ui-monospace, monospace',
            },
            formatNum(yVal, 3)
          )
        );
        paretoSvgEl.appendChild(
          svgNode(
            svgNS,
            'text',
            {
              x: gx.toFixed(1),
              y: paretoModel.height - 24,
              fill: '#94A3B8',
              'font-size': '10',
              'text-anchor': 'middle',
              'font-family': 'ui-monospace, monospace',
            },
            formatNum(xVal, 1)
          )
        );
      }

      paretoSvgEl.appendChild(
        svgNode(
          svgNS,
          'text',
          {
            x: paretoModel.padLeft + paretoModel.plotW * 0.5,
            y: paretoModel.height - 6,
            fill: '#94A3B8',
            'font-size': '10.5',
            'text-anchor': 'middle',
          },
          'Whole-Body Resilience Score (Higher -> Better)'
        )
      );
      paretoSvgEl.appendChild(
        svgNode(
          svgNS,
          'text',
          {
            x: paretoModel.width - paretoModel.padRight,
            y: 14,
            fill: '#34D399',
            'font-size': '10',
            'text-anchor': 'end',
          },
          'Optimal: High Resilience, Low Aging Pace ↘'
        )
      );

      for (let i = 0; i < paretoModel.points.length; i += 1) {
        const pt = paretoModel.points[i];
        if (i === selectedParetoIdx) {
          paretoSvgEl.appendChild(
            svgNode(svgNS, 'circle', {
              cx: pt.cx,
              cy: pt.cy,
              r: '11',
              fill: 'none',
              stroke: '#38BDF8',
              'stroke-width': '2.2',
            })
          );
        }
        if (!pt.feasible || pt.ood) {
          paretoSvgEl.appendChild(
            svgNode(svgNS, 'circle', {
              cx: pt.cx,
              cy: pt.cy,
              r: '9.5',
              fill: 'none',
              stroke: '#FB7185',
              'stroke-width': '1.6',
              'stroke-dasharray': '3 2',
            })
          );
        }
        const circle = svgNode(svgNS, 'circle', {
          class: 'pareto-point',
          cx: pt.cx,
          cy: pt.cy,
          r: '6.8',
          fill: pt.color,
          stroke: '#060A12',
          'stroke-width': '1.5',
          tabindex: '0',
          role: 'button',
          'data-pareto-idx': String(i),
          'aria-label': 'Protocol ' + String(i + 1) + ': Resilience ' + formatNum(pt.resilience, 1) + ', Aging ' + formatNum(pt.agingPace, 3),
          style: 'cursor: pointer',
        });
        (function (idx) {
          circle.addEventListener('click', function () {
            selectParetoIndex(idx);
          });
          circle.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              selectParetoIndex(idx);
            }
          });
        })(i);
        paretoSvgEl.appendChild(circle);
      }

      renderParetoInspector(selectedParetoIdx);
    }

    function selectParetoIndex(idx) {
      if (paretoModel.points.length === 0) return;
      selectedParetoIdx = Math.max(0, Math.min(paretoModel.points.length - 1, Number(idx) || 0));
      renderParetoChart();
    }

    renderParetoChart();

    /* ---------------- PANEL 7: Posterior Parameters & Zero-PHI Lineage ---------------- */
    const kalmanSummary = payload.kalman_summary || {};
    const kalmanMetaEl = document.getElementById('hwm-kalman-meta');
    if (kalmanMetaEl) {
      kalmanMetaEl.textContent =
        'Kalman/Bayesian Assimilator: ' +
        String(kalmanSummary.update_count || 0) + ' updates · ' +
        String(kalmanSummary.parameter_count || (payload.posterior_parameters || []).length) + ' tracked parameters' +
        (kalmanSummary.last_observed_at ? ' · Last obs ' + String(kalmanSummary.last_observed_at).slice(0, 19) : '');
    }

    const posteriorParams = Array.isArray(payload.posterior_parameters) ? payload.posterior_parameters : [];
    const pluginsList = Array.isArray(payload.plugins) ? payload.plugins : [];
    const pluginFilterEl = document.getElementById('hwm-plugin-filter');

    if (pluginFilterEl) {
      for (let i = 0; i < pluginsList.length; i += 1) {
        const pid = pluginsList[i] && pluginsList[i].plugin_id;
        if (pid) {
          pluginFilterEl.appendChild(el('option', { value: pid, text: pid }));
        }
      }
    }

    function renderPosteriorTables(filterPluginId) {
      const kTbody = document.getElementById('hwm-kalman-tbody');
      if (kTbody) {
        clearEl(kTbody);
        const filteredK = filterPluginId === 'all'
          ? posteriorParams
          : posteriorParams.filter(function (row) { return row.plugin_id === filterPluginId; });
        if (filteredK.length === 0) {
          kTbody.appendChild(el('tr', null, [el('td', { colspan: '8', className: 'muted', text: 'No Kalman parameters matched filter.' })]));
        } else {
          for (let i = 0; i < filteredK.length; i += 1) {
            const p = filteredK[i] || {};
            const ciStr = Array.isArray(p.ci90) && p.ci90.length === 2
              ? '[' + formatNum(p.ci90[0], 2) + ', ' + formatNum(p.ci90[1], 2) + ']'
              : '--';
            kTbody.appendChild(
              el('tr', null, [
                el('td', { className: 'mono', text: p.metric || '' }),
                el('td', { className: 'mono muted', text: p.scale || '' }),
                el('td', { className: 'mono', text: p.plugin_id || '' }),
                el('td', { className: 'mono', text: formatNum(p.mean, 3) }),
                el('td', { className: 'mono', text: '±' + formatNum(p.epistemic_std, 3) }),
                el('td', { className: 'mono', text: '±' + formatNum(p.aleatoric_std, 3) }),
                el('td', { className: 'mono', text: ciStr }),
                el('td', { className: 'mono', text: isFiniteNum(p.epistemic_fraction) ? formatNum(p.epistemic_fraction * 100, 1) + '%' : '--' }),
              ])
            );
          }
        }
      }

      const pTbody = document.getElementById('hwm-params-tbody');
      if (pTbody) {
        clearEl(pTbody);
        const filteredP = filterPluginId === 'all'
          ? pluginsList
          : pluginsList.filter(function (row) { return row.plugin_id === filterPluginId; });
        for (let i = 0; i < filteredP.length; i += 1) {
          const pl = filteredP[i] || {};
          const paramsObj = pl.params || {};
          const stdsObj = pl.param_stds || {};
          const pkeys = Object.keys(paramsObj);
          const pWrap = el('div', { className: 'param-chips' });
          if (pkeys.length === 0) {
            pWrap.appendChild(el('span', { className: 'muted', text: 'Default prior' }));
          } else {
            for (let k = 0; k < pkeys.length; k += 1) {
              const key = pkeys[k];
              const mv = paramsObj[key];
              const sv = stdsObj[key];
              const txt = isFiniteNum(mv)
                ? key + ': ' + formatNum(mv, 3) + (isFiniteNum(sv) ? ' ± ' + formatNum(sv, 3) : '')
                : key + ': ' + String(mv);
              pWrap.appendChild(el('span', { className: 'param-chip', text: txt }));
            }
          }

          const evWrap = el('div', { className: 'modality-list' });
          const evs = Array.isArray(pl.evidence_modalities) ? pl.evidence_modalities : [];
          if (evs.length === 0) {
            evWrap.appendChild(el('span', { className: 'muted', text: 'None' }));
          } else {
            for (let m = 0; m < evs.length; m += 1) {
              evWrap.appendChild(el('span', { className: 'mod-chip', text: evs[m] }));
            }
          }

          pTbody.appendChild(
            el('tr', null, [
              el('td', null, [
                el('div', { className: 'mono sys-name', text: pl.plugin_id || '' }),
                el('div', { className: 'sys-ko', text: (pl.scale || '') + ' · order ' + String(pl.execution_order || 0) }),
              ]),
              el('td', null, [
                el('div', { className: 'mono', text: pl.fidelity || 'L0' }),
                makeCalibrationBadge(pl.calibration_status),
              ]),
              el('td', { className: 'mono muted', text: pl.backend_mode || '' }),
              el('td', null, evWrap),
              el('td', null, pWrap),
            ])
          );
        }
      }
    }

    renderPosteriorTables('all');
    if (pluginFilterEl) {
      pluginFilterEl.addEventListener('change', function () {
        renderPosteriorTables(pluginFilterEl.value);
      });
    }

    // Zero-PHI Lineage table
    const lineage = payload.lineage || {};
    const sources = Array.isArray(lineage.ingested_sources) ? lineage.ingested_sources : [];
    const lineageTbody = document.getElementById('hwm-lineage-tbody');
    if (lineageTbody) {
      clearEl(lineageTbody);
      if (sources.length === 0) {
        lineageTbody.appendChild(
          el('tr', null, [
            el('td', { colspan: '6', className: 'muted', text: 'No external clinical/sensor sources ingested yet (Population Prior L0 baseline).' }),
          ])
        );
      } else {
        for (let i = 0; i < sources.length; i += 1) {
          const s = sources[i] || {};
          lineageTbody.appendChild(
            el('tr', null, [
              el('td', { className: 'mono', text: s.source || 'inline_payload' }),
              el('td', { className: 'mono', title: s.sha256 || '', text: truncateHash(s.sha256 || '', 12) }),
              el('td', { className: 'mono', text: s.adapter || 'generic' }),
              el('td', { className: 'mono', text: s.modality || '--' }),
              el('td', { className: 'mono', text: String(s.observations || 0) }),
              el('td', { className: 'mono muted', text: String(s.ingested_at || '').slice(0, 19) }),
            ])
          );
        }
      }
    }

    // Registered 3D Meshes table
    const meshes = Array.isArray(payload.anatomical_meshes) ? payload.anatomical_meshes : [];
    const meshesSection = document.getElementById('hwm-meshes-section');
    const meshesTbody = document.getElementById('hwm-meshes-tbody');
    if (meshesSection && meshesTbody) {
      if (meshes.length > 0) {
        meshesSection.classList.remove('hidden');
        clearEl(meshesTbody);
        for (let i = 0; i < meshes.length; i += 1) {
          const m = meshes[i] || {};
          meshesTbody.appendChild(
            el('tr', null, [
              el('td', { className: 'mono', text: m.organ_id || '' }),
              el('td', { className: 'mono', text: m.filename || '' }),
              el('td', { className: 'mono', text: m.fmt || m.format || '' }),
              el('td', { className: 'mono', text: m.modality || '' }),
              el('td', { className: 'mono', text: formatNum(m.volume_ml, 1) }),
              el('td', { className: 'mono', text: m.fidelity || 'L2' }),
              el('td', { className: 'mono', title: m.sha256 || '', text: truncateHash(m.sha256 || '', 12) }),
            ])
          );
        }
      } else {
        meshesSection.classList.add('hidden');
      }
    }

    const publicApi = {
      getMode: function () { return mode; },
      getActiveTab: function () { return activeTab; },
      switchTab: switchTab,
      isStudio3DMounted: function () { return studioMounted; },
      getStudio3DAPI: function () {
        if (!studioMounted || !frameEl) return null;
        try {
          return (frameEl.contentWindow && frameEl.contentWindow.__HWM_STUDIO_API__) || null;
        } catch (_) {
          return null;
        }
      },
      getPayload: function () { return payload; },
      selectTrajectoryMetric: function (metricKey) {
        selectedMetricKey = getMetricSpec(metricKey).key;
        renderTrajectoryChart();
      },
      toggleScenario: function (name, enabled) {
        if (!Object.prototype.hasOwnProperty.call(enabledScenarios, name)) return;
        enabledScenarios[name] = Boolean(enabled);
        if (scenarioTogglesEl) {
          const cbs = scenarioTogglesEl.querySelectorAll('input[data-scenario-toggle]');
          for (let i = 0; i < cbs.length; i += 1) {
            if (cbs[i].getAttribute('data-scenario-toggle') === name) {
              cbs[i].checked = Boolean(enabled);
            }
          }
        }
        renderTrajectoryChart();
      },
      selectParetoIndex: selectParetoIndex,
      getRenderedStats: function () {
        return {
          mode: mode,
          activeTab: activeTab,
          studioMounted: studioMounted,
          bodySystemsCount: bodySystems.length,
          evolutionSlotsCount: evoSlots.length,
          trajectorySeriesCount: lastTrajSeriesCount,
          ci90RibbonsCount: lastCi90RibbonsCount,
          paretoPointsCount: paretoModel.points.length,
          lineageSourcesCount: sources.length,
          posteriorParamsCount: posteriorParams.length,
          driftBannerVisible: driftActive,
          escalationBannerVisible: escalationActive,
          oodBannerVisible: oodActive,
        };
      },
    };

    root.__HWM_DASHBOARD_API__ = publicApi;
    return publicApi;
  }

  const API = {
    TRAJECTORY_METRICS: TRAJECTORY_METRICS,
    DEFAULT_RECALIBRATION_CHECKLIST: DEFAULT_RECALIBRATION_CHECKLIST,
    SCENARIO_PALETTE: SCENARIO_PALETTE,
    computeAxisDomain: computeAxisDomain,
    buildTrajectoryPlotModel: buildTrajectoryPlotModel,
    buildWaveformPlotModel: buildWaveformPlotModel,
    buildParetoPlotModel: buildParetoPlotModel,
    computeInjuryColor: computeInjuryColor,
    truncateHash: truncateHash,
    formatNum: formatNum,
    bootDashboardApp: bootDashboardApp,
  };

  if (typeof root !== 'undefined' && root) {
    root.HWMDashboard = API;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootDashboardApp);
    } else {
      bootDashboardApp();
    }
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
