(function (root) {
  'use strict';

  const MathLib = (root && root.HWMStudio && root.HWMStudio.Math)
    || (typeof require === 'function' ? require('./hwm_math.js') : null);
  const PBR = (root && root.HWMStudio && root.HWMStudio.PBR)
    || (typeof require === 'function' ? require('./hwm_gl_pbr.js') : null);
  const MeshLoaders = (root && root.HWMStudio && root.HWMStudio.MeshLoaders)
    || (typeof require === 'function' ? require('./hwm_mesh_loaders.js') : null);
  const Scenes5 = (root && root.HWMStudio && root.HWMStudio.Scenes5Scale)
    || (typeof require === 'function' ? require('./hwm_scenes_5scale.js') : null);

  const ASSIMILATE_TEMPLATES = Object.freeze({
    mri_pdff: {
      source_name: 'snuh_3t_dixon_mri.json',
      modality: 'mri',
      metrics: {
        skeletal_muscle_mass_kg: 35.4,
        body_fat_pct: 15.8,
        liver_fat_pdff_pct: 8.6,
        lumbar_l4_l5_disc_height_mm: 10.9,
        bone_density_t_score: 0.45,
      },
    },
    cgm_hrv: {
      source_name: 'wearable_cgm_daily.json',
      modality: 'cgm',
      metrics: {
        fasting_glucose_mg_dl: 94.0,
        postprandial_peak_glucose_mg_dl: 138.0,
        resting_hr_bpm: 56.0,
        hrv_rmssd_ms: 66.0,
        sleep_efficiency: 0.91,
      },
    },
    blood_crp: {
      source_name: 'snuh_blood_panel.json',
      modality: 'blood_lab',
      metrics: {
        fasting_glucose_mg_dl: 91.0,
        hs_crp_mg_l: 0.65,
        egfr_ml_min_173m2: 102.0,
        systolic_bp_mmhg: 116.0,
      },
    },
  });

  function escapeHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function applyLocalWhatIfPreview(basePayload, iv) {
    // Deterministic biophysical preview for offline standalone file:// mode
    const p = JSON.parse(JSON.stringify(basePayload || {}));
    p.intervention = Object.assign({}, p.intervention || {}, iv);
    const sv = p.scale_views || {};
    const ws = (p.world_state && p.world_state.scales) || {};

    const numOr = (v, fb) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
    const ivObj = (iv && typeof iv === 'object') ? iv : {};

    const exMin = numOr(ivObj.exercise_minutes, 0);
    const exInt = numOr(ivObj.exercise_intensity, 0);
    const resBw = numOr(ivObj.resistance_load_bw, 0);
    const sleepH = numOr(ivObj.sleep_hours, 7.5);
    const carbs = numOr(ivObj.carbohydrate_grams, 200);
    const protein = numOr(ivObj.protein_grams, 110);
    const stress = numOr(ivObj.stress_index, 0.25);

    const mass = numOr(sv.L1_surface && sv.L1_surface.body_mass_kg, 72.0);
    const kneeJrf = Number((1.2 + 2.4 * exInt + 1.8 * resBw).toFixed(3));
    const lumbarN = Number((mass * 9.81 * (0.65 + 1.9 * resBw + 0.9 * exInt)).toFixed(1));
    const discMpa = Number(MathLib.clamp(0.45 + lumbarN / 1850.0, 0.35, 4.5).toFixed(3));
    const kneeStrain = Number(MathLib.clamp(4.5 + kneeJrf * 3.1, 3.0, 38.0).toFixed(2));
    const fatigue = Number(MathLib.clamp(0.10 + (exMin / 120.0) * (0.35 * exInt + 0.32 * resBw) - (sleepH - 7.0) * 0.04, 0.04, 0.98).toFixed(4));
    const injuryRisk = Number(MathLib.clamp(0.10 + 0.18 * Math.max(0, discMpa - 1.2) + 0.014 * Math.max(0, kneeStrain - 12.0), 0.05, 0.98).toFixed(4));
    const hr = Number(MathLib.clamp(58.0 + 18.0 * stress + 6.0 * Math.max(0, 7.2 - sleepH) - 4.0 * Math.min(1, exMin / 60.0), 44, 125).toFixed(2));
    const postGlu = Number(MathLib.clamp(108.0 + carbs * 0.16 - exMin * exInt * 0.25 + stress * 16.0, 82, 240).toFixed(2));
    const ampk = Number(MathLib.clamp(0.26 + 0.42 * (exMin / 60.0) * Math.max(0.2, exInt) + 0.12 * Math.max(0, 220 - carbs) / 220, 0.08, 0.98).toFixed(4));
    const mtor = Number(MathLib.clamp(0.28 + 0.32 * Math.min(1.3, protein / 120.0) + 0.24 * Math.min(1.2, resBw) - 0.18 * ampk, 0.08, 0.98).toFixed(4));
    const nfkb = Number(MathLib.clamp(0.16 + 0.34 * stress + Math.max(0, 7.2 - sleepH) * 0.07 - 0.14 * ampk, 0.05, 0.96).toFixed(4));
    const nrf2 = Number(MathLib.clamp(0.36 + 0.28 * Math.min(1, (exMin / 60.0) * exInt) + 0.12 * Math.min(1.1, sleepH / 7.5), 0.12, 0.98).toFixed(4));
    const atp = Number(MathLib.clamp(0.56 + 0.26 * ampk + 0.12 * nrf2 - 0.18 * nfkb, 0.15, 0.99).toFixed(4));
    const ros = Number(MathLib.clamp(0.16 + 0.28 * nfkb + 0.14 * exInt * (exMin / 60.0) + 0.12 * stress - 0.22 * nrf2, 0.05, 0.95).toFixed(4));

    if (sv.L2_musculoskeletal) {
      sv.L2_musculoskeletal.peak_knee_jrf_bw = kneeJrf;
      sv.L2_musculoskeletal.lumbar_l4_l5_compression_n = lumbarN;
      sv.L2_musculoskeletal.muscle_fatigue = fatigue;
      sv.L2_musculoskeletal.muscle_activation = Number(MathLib.clamp(0.15 + 0.65 * exInt + 0.15 * resBw, 0.05, 1.0).toFixed(4));
      if (sv.L2_musculoskeletal.muscle_group_activation && typeof sv.L2_musculoskeletal.muscle_group_activation === 'object') {
        if (!sv.L2_musculoskeletal.muscle_group_fatigue || typeof sv.L2_musculoskeletal.muscle_group_fatigue !== 'object') {
          sv.L2_musculoskeletal.muscle_group_fatigue = {};
        }
        Object.keys(sv.L2_musculoskeletal.muscle_group_activation).forEach((k) => {
          sv.L2_musculoskeletal.muscle_group_activation[k] = sv.L2_musculoskeletal.muscle_activation;
          sv.L2_musculoskeletal.muscle_group_fatigue[k] = fatigue;
        });
      }
    }
    if (sv.L3_organs_fem) {
      sv.L3_organs_fem.heart_rate_bpm = hr;
      sv.L3_organs_fem.respiratory_rate_bpm = Number(MathLib.clamp(12 + 12 * exInt, 10, 42).toFixed(2));
      sv.L3_organs_fem.postprandial_peak_glucose_mg_dl = postGlu;
      sv.L3_organs_fem.l4_l5_disc_von_mises_mpa = discMpa;
      sv.L3_organs_fem.knee_cartilage_peak_strain_pct = kneeStrain;
      sv.L3_organs_fem.structural_injury_risk_index = injuryRisk;
    }
    if (sv.L5_cellular) {
      if (sv.L5_cellular.fluxes) {
        sv.L5_cellular.fluxes.atp_synthesis_rate = atp;
        sv.L5_cellular.fluxes.ros_oxidative_flux = ros;
        sv.L5_cellular.fluxes.glut4_glucose_uptake = Number(MathLib.clamp(0.45 + 0.35 * ampk + 0.18 * exInt, 0.1, 0.99).toFixed(4));
      }
      const pwMap = { mtor, ampk, nfkb, nrf2, glut4: sv.L5_cellular.fluxes ? sv.L5_cellular.fluxes.glut4_glucose_uptake : 0.65 };
      (sv.L5_cellular.pathways || []).forEach((pw) => {
        if (pw && pw.id && pwMap[pw.id] !== undefined) pw.activity = pwMap[pw.id];
      });
    }
    if (ws.musculoskeletal) {
      ws.musculoskeletal.peak_knee_jrf_bw = kneeJrf;
      ws.musculoskeletal.peak_lumbar_l4_l5_compression_n = lumbarN;
      ws.musculoskeletal.muscle_fatigue = fatigue;
    }
    if (ws.tissue_fem) {
      ws.tissue_fem.l4_l5_disc_von_mises_mpa = discMpa;
      ws.tissue_fem.knee_cartilage_peak_strain_pct = kneeStrain;
      ws.tissue_fem.structural_injury_risk_index = injuryRisk;
    }
    if (ws.physiology) {
      ws.physiology.resting_hr_bpm = hr;
      ws.physiology.postprandial_peak_glucose_mg_dl = postGlu;
    }
    if (ws.cellular) {
      ws.cellular.pathway_mtor_activity = mtor;
      ws.cellular.pathway_ampk_activity = ampk;
      ws.cellular.pathway_nfkb_activity = nfkb;
      ws.cellular.pathway_nrf2_activity = nrf2;
      ws.cellular.mitochondrial_atp_flux_index = atp;
      ws.cellular.cellular_ros_index = ros;
    }
    return p;
  }

  function renderSparklineSVG(svgEl, seriesList, opts) {
    if (!svgEl) return;
    const o = opts || {};
    const W = 260, H = 56, pad = 4;
    let minV = o.min !== undefined ? o.min : Infinity;
    let maxV = o.max !== undefined ? o.max : -Infinity;
    seriesList.forEach((s) => {
      (s.values || []).forEach((v) => {
        if (Number.isFinite(v)) {
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      });
    });
    if (!Number.isFinite(minV) || !Number.isFinite(maxV) || maxV - minV < 1e-4) {
      minV = 0; maxV = 1;
    }
    const mapY = (v) => H - pad - ((v - minV) / (maxV - minV)) * (H - pad * 2);

    let html = '';
    if (o.band) {
      const yTop = mapY(Math.min(o.band[1], maxV));
      const yBot = mapY(Math.max(o.band[0], minV));
      html += `<rect x="0" y="${yTop.toFixed(1)}" width="${W}" height="${Math.max(1, yBot - yTop).toFixed(1)}" fill="rgba(16,185,129,0.12)"/>`;
    }
    seriesList.forEach((s) => {
      const vals = s.values || [];
      if (vals.length < 2) return;
      const pts = vals.map((v, i) => {
        const x = pad + (i / (vals.length - 1)) * (W - pad * 2);
        const y = mapY(v);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      html += `<polyline fill="none" stroke="${s.color}" stroke-width="${s.width || 1.8}" stroke-linecap="round" stroke-linejoin="round" points="${pts}"/>`;
    });
    svgEl.innerHTML = html;
  }

  function bootStudioApp() {
    if (typeof document === 'undefined') return null;
    const canvas = document.getElementById('hwm-gl-canvas');
    if (!canvas) return null;

    const cfg = (typeof window !== 'undefined' && window.__HWM_STUDIO_CONFIG__) || { standalone: true, apiBase: '' };
    const isStandalone = Boolean(cfg.standalone);
    const apiBase = String(cfg.apiBase || '').replace(/\/$/, '');

    const { createExplorer } = root.HWMStudio.Explorer;
    const { t,language } = root.HWMStudio.Language;
    const { OVERVIEW, shortName } = root.HWMStudio.AnatomyBook;
    const renderer = new PBR.PBRRenderer(canvas, { lazyPrograms: true });
    const camera = new MathLib.OrbitCamera(Scenes5.CAMERA_PRESETS.L1);
    const scene = new Scenes5.SceneGraph5Scale(renderer, { lazyGeometry: true });

    const state = {
      payload: (typeof window !== 'undefined' && window.__HWM_INITIAL_STATE__) || null,
      activeScale: 1,
      subFocus: null,
      showCallouts: true,
      simTimer: null,
      rafId: null,
      paceTimer: null,
      animationPaused: false,
      isSoftwareRenderer: /swiftshader|llvmpipe|software|mesa/i.test(String(renderer.rendererName || '')),
      lastTs: 0,
      simTime: 0,
    };

    const $ = (id) => document.getElementById(id);
    const toastEl = $('hwm-toast');
    let toastTimeout = null;
    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = t(msg);
      toastEl.classList.remove('hidden');
      if (toastTimeout) clearTimeout(toastTimeout);
      toastTimeout = setTimeout(() => toastEl.classList.add('hidden'), 3200);
    }

    // Preserve the loaded state independently of what-if and local observation previews.
    const loadedPayload=state.payload;
    let baseline=loadedPayload,previewMode='',requestCycle=0;
    function previewStatus(mode){
      previewMode=mode;
      for(const status of document.querySelectorAll('.simulation-status')){
        status.hidden=!mode;
        status.querySelector('span').textContent=t(mode);
      }
      const message=$('waveforms-note');
      if(message)message.hidden=!mode||mode==='Model simulation';
    }
    function resetScenario(){
      requestCycle++;
      if(state.simTimer)clearTimeout(state.simTimer);
      state.payload=baseline;
      previewStatus('');
      syncSlidersFromPayload();
      refreshAllHUD();
    }
    function metricChange(metric,value){
      if(!previewMode)return '';
      const before=baseline?.world_state?.scales?.[metric.scale]?.[metric.key];
      if(!Number.isFinite(value)||!Number.isFinite(before))return '';
      const diff=value-before,dp=Math.abs(value)<10?2:1;
      if(Math.abs(diff)<.5*10**(-dp))return '';
      const unit=metric.unit==='%'?'pp':metric.unit==='0-1'?'':metric.unit;
      const text=(diff>0?'+':'−')+Math.abs(diff).toFixed(dp)+(unit?' '+unit:'')+(language.ko?' 기준값 대비':' vs baseline');
      return '<div class="metric-change">'+escapeHtml(text)+'</div>';
    }
    function previewObservation(data){
      const m=data?.metrics;
      if(!m||typeof m!=='object'||Array.isArray(m)||!state.payload)return 0;
      const preview=JSON.parse(JSON.stringify(state.payload));
      const view=preview.scale_views?.L3_organs_fem;
      const readings=preview.world_state?.scales?.physiology;
      if(!view||!readings)return 0;
      let updates=0;
      for(const [key,target] of [['liver_fat_pdff_pct','liver_fat_pdff_pct'],
        ['fasting_glucose_mg_dl','fasting_glucose_mg_dl'],['resting_hr_bpm','heart_rate_bpm']]){
        if(Number.isFinite(m[key])){
          view[target]=m[key];
          readings[key]=m[key];
          updates++;
        }
      }
      if(updates){
        requestCycle++;
        if(state.simTimer)clearTimeout(state.simTimer);
        state.payload=preview;
        previewStatus('Local observation preview');
        refreshAllHUD();
      }
      return updates;
    }
    document.querySelectorAll('[data-restore-baseline]').forEach(b=>b.addEventListener('click',resetScenario));
    if(isStandalone){
      $('btn-submit-assimilate').textContent='Preview measurements';
      $('btn-export-html').title='Export the original dataset and current view. Local previews and imported files stay in this session.';
      $('hwm-assimilate-modal').querySelector('.modal-desc').textContent='This standalone preview can show resting heart rate, fasting glucose and liver fat. Launch Live Studio to assimilate de-identified measurements into the local store.';
    }

    function updateModeBadges() {
      const modeChip = $('hwm-mode-chip');
      if (modeChip) modeChip.textContent = t(cfg.publicDemo ? 'Public demo · Synthetic data' : isStandalone ? 'Standalone · Local Preview' : 'Live Studio');
      const rendPill = $('hwm-renderer-pill');
      if (rendPill) rendPill.textContent = renderer.webgl2 ? 'WebGL2 PBR' : renderer.ctx2d ? t('Software 3D') : t('WebGL2 unavailable');
    }

    function syncSlidersFromPayload() {
      const iv = (state.payload && state.payload.intervention) || {};
      const bindVal = (id, v, fmt) => {
        const el = $(id);
        const out = $('val-' + id);
        if (el && v !== undefined) el.value = String(v);
        if (out && v !== undefined) out.textContent = fmt ? fmt(Number(v)) : String(v);
      };
      bindVal('sim-exercise-minutes', iv.exercise_minutes, (x) => Math.round(x));
      bindVal('sim-exercise-intensity', iv.exercise_intensity, (x) => x.toFixed(2));
      bindVal('sim-resistance-load', iv.resistance_load_bw, (x) => x.toFixed(2));
      bindVal('sim-sleep-hours', iv.sleep_hours, (x) => x.toFixed(1));
      bindVal('sim-carbs', iv.carbohydrate_grams, (x) => Math.round(x));
      bindVal('sim-protein', iv.protein_grams, (x) => Math.round(x));
      bindVal('sim-stress', iv.stress_index, (x) => x.toFixed(2));
    }

    function syncLayerSlidersUI() {
      const names = ['skin', 'skeleton', 'muscles', 'organs', 'vasculature', 'nervous'];
      names.forEach((n) => {
        const pct = Math.round((scene.targetLayerOpacities[n] || 0) * 100);
        const inp = $('layer-' + n);
        const out = $('val-layer-' + n);
        if (inp) inp.value = String(pct);
        if (out) out.textContent = `${pct}%`;
      });
    }

    function renderInspector() {
      const panel = $('hwm-inspector-panel');
      if (!panel) return;
      const node = scene.nodeById.get(scene.selectedComponentId) || scene.nodes[1];
      if (!node) return;

      const isMri = Boolean(node.badge_override);
      const isCal = node.calibration_status === 'Subject-Calibrated';
      const tierBadgeClass = isMri ? 'badge-mri-mesh' : (isCal ? 'badge-calibrated' : 'badge-abstract');
      const statusBadgeClass = isCal ? 'badge-calibrated' : 'badge-abstract';
      const tierLabel = isMri ? node.badge_override : `${t('Fidelity')} ${node.fidelity_tier}`;

      const ws = (state.payload && state.payload.world_state) || {};
      const scales = ws.scales || {};
      const uq = ws.uncertainty || {};

      let metricsHtml = '';
      (node.metrics || []).forEach((m) => {
        const val = scales[m.scale] && scales[m.scale][m.key];
        const uqKey = `${m.scale}.${m.key}`;
        const bounds = uq[uqKey];
        const valStr = (typeof val === 'number' && Number.isFinite(val))
          ? `${val.toFixed(Math.abs(val) < 10 ? 2 : 1)} ${m.unit}`
          : '--';
        const difference=metricChange(m,val);
        const ciStr = bounds
          && typeof bounds.ci90_low === 'number' && Number.isFinite(bounds.ci90_low)
          && typeof bounds.ci90_high === 'number' && Number.isFinite(bounds.ci90_high)
          ? `${difference&&previewMode!=='Model simulation'?'Baseline ':''}90% CI [${bounds.ci90_low.toFixed(2)}, ${bounds.ci90_high.toFixed(2)}]`
          : '';
        metricsHtml += `
          <div class="metric-row">
            <div class="metric-row-top"><span>${escapeHtml(t(m.label))}</span><strong class="mono">${escapeHtml(valStr)}</strong></div>
            ${difference}
            ${ciStr ? `<div class="metric-ci">${escapeHtml(ciStr)}</div>` : ''}
          </div>
        `;
      });

      const slotShortcut = node.mesh_slot
        ? `<button class="mini-btn accent" id="btn-inspector-slot" data-slot="${escapeHtml(node.mesh_slot)}" type="button">Drop MRI Mesh into ${escapeHtml(node.mesh_slot)}</button>`
        : '';

      panel.innerHTML = `
        <div class="inspector-title">${escapeHtml(shortName(node))}</div>
        <div class="inspector-ko">${escapeHtml(node.label_ko)}</div>
        <div class="inspector-badges">
          <span class="badge ${tierBadgeClass}">${escapeHtml(tierLabel)}</span>
          <span class="badge ${statusBadgeClass}">${escapeHtml(t(node.calibration_status))}</span>
        </div>
        <details class="more-details"><summary>${t('Source & calibration')}</summary><div class="inspector-meta">${t('System')} · ${escapeHtml(node.body_system_id)}<br>${t('Plugin')} · ${escapeHtml(node.plugin_id)}</div>
        ${node.custom_mesh_name ? `<div class="inspector-meta">${t('Local mesh')} · ${escapeHtml(node.custom_mesh_name)}</div>` : ''}
        <div class="upgrade-box"><strong>${t('ALARA guidance')}</strong> ${escapeHtml(node.upgrade_hint)}</div>
        ${slotShortcut}</details>
        <div class="metric-list">${metricsHtml}</div>
      `;

      const slotBtn = $('btn-inspector-slot');
      if (slotBtn) {
        slotBtn.addEventListener('click', () => {
          const sel = $('mesh-slot-select');
          const fi = $('mesh-file-input');
          if (sel) sel.value = node.mesh_slot;
          if (fi) fi.click();
        });
      }
    }

    function renderL5PathwayLegend() {
      const box = $('hwm-l5-pathway-legend');
      const rowsEl = $('hwm-pathway-rows');
      if (!box || !rowsEl) return;
      box.classList.toggle('hidden', state.activeScale !== 5);
      const l5 = state.payload && state.payload.scale_views && state.payload.scale_views.L5_cellular;
      const pathways = (l5 && l5.pathways) || [];
      rowsEl.innerHTML = pathways.map((pw) => {
        const pct = Math.round(MathLib.clamp(pw.activity || 0, 0, 1) * 100);
        const isCal = pw.calibration_status === 'Subject-Calibrated';
        const badgeCls = isCal ? 'badge-calibrated' : 'badge-abstract';
        const compId = 'pathway_' + pw.id;
        return `
          <div class="pathway-row" data-select-comp="${escapeHtml(compId)}">
            <div class="pathway-top">
              <span>${escapeHtml(pw.label)}</span>
              <span class="mono">${pct}%</span>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
            <div class="pathway-top">
              <span class="muted-note">${escapeHtml(pw.polarity)} · ${escapeHtml(pw.fidelity_tier)}</span>
              <span class="badge ${badgeCls}">${escapeHtml(pw.calibration_status)}</span>
            </div>
          </div>
        `;
      }).join('');

      rowsEl.querySelectorAll('[data-select-comp]').forEach((el) => {
        el.addEventListener('click', () => {
          selectComponent(el.getAttribute('data-select-comp'));
        });
      });
    }

    function renderSystemLadder() {
      const el = $('hwm-system-ladder');
      if (!el) return;
      const systems = (state.payload && state.payload.body_systems) || [];
      el.innerHTML = systems.map((s) => {
        const isCal = s.calibration_status === 'Subject-Calibrated';
        const cls = isCal ? 'badge-calibrated' : 'badge-abstract';
        return `
          <div class="system-row" title="${escapeHtml(s.upgrade_hint || '')}">
            <span>${escapeHtml(s.name_en)}</span>
            <span class="badge ${cls}">${escapeHtml(s.current_fidelity)}</span>
          </div>
        `;
      }).join('');
    }

    function renderSparklines() {
      const wf = (state.payload && state.payload.intraday_waveforms) || {};
      const glu = wf.glucose_mg_dl || [];
      const hr = wf.heart_rate_bpm || [];
      const sbp = wf.systolic_bp_mmhg || [];
      const atp = wf.atp_flux || [];

      renderSparklineSVG($('sparkline-glucose'), [{ values: glu, color: '#38BDF8' }], { min: 55, max: 205, band: [70, 180] });
      renderSparklineSVG($('sparkline-cardio'), [{ values: hr, color: '#FB7185' }, { values: sbp, color: '#FBBF24', width: 1.4 }], { min: 45, max: 165 });
      renderSparklineSVG($('sparkline-atp'), [{ values: atp, color: '#FACC15' }], { min: 0.1, max: 1.05 });

      const gEl = $('spark-val-glucose');
      if (gEl && glu.length) gEl.textContent = `${Math.round(Math.min(...glu))}–${Math.round(Math.max(...glu))}`;
      const cEl = $('spark-val-cardio');
      if (cEl && hr.length) cEl.textContent = `${Math.round(hr[0])} bpm / ${Math.round(sbp[0] || 118)}`;
      const aEl = $('spark-val-atp');
      if (aEl && atp.length) aEl.textContent = `${(atp.reduce((a, b) => a + b, 0) / atp.length).toFixed(2)}`;
    }

    function renderParetoList(front) {
      const el = $('hwm-pareto-list');
      if (!el) return;
      const items = Array.isArray(front) ? front.slice(0, 4) : [];
      if (!items.length) {
        el.innerHTML = '<div class="muted-note">Click Optimize to compute safety-constrained Pareto protocols (Resilience vs Aging Pace).</div>';
        return;
      }
      el.innerHTML = items.map((c, idx) => {
        const obj = c.objectives || {};
        const iv = c.protocol || c.intervention || {};
        return `
          <div class="pareto-card" data-pareto-idx="${idx}">
            <div class="pathway-top">
              <strong>Protocol #${idx + 1}</strong>
              <span class="badge badge-calibrated">Res ${Number(obj.whole_body_resilience_score || 0).toFixed(1)}</span>
            </div>
            <div class="muted-note mono">
              Age ${Number(obj.biological_aging_pace || 1).toFixed(3)} · Ex ${Math.round(iv.exercise_minutes || 0)}m · Res ${Number(iv.resistance_load_bw || 0).toFixed(2)}BW · Sleep ${Number(iv.sleep_hours || 7.5).toFixed(1)}h
            </div>
          </div>
        `;
      }).join('');

      el.querySelectorAll('[data-pareto-idx]').forEach((card) => {
        card.addEventListener('click', () => {
          const item = items[Number(card.getAttribute('data-pareto-idx'))];
          const proto = item && (item.protocol || item.intervention);
          if (proto) {
            state.payload.intervention = Object.assign({}, state.payload.intervention || {}, proto);
            syncSlidersFromPayload();
            runWhatIfSimulation();
          }
        });
      });
    }

    function renderLoadedSlots() {
      const el = $('hwm-loaded-slots');
      if (!el) return;
      const entries = Array.from(scene.customMeshes.values());
      el.innerHTML = entries.map((e) => `
        <div class="slot-item">
          <div>
            <strong>${escapeHtml(e.slotId)}</strong>
            <div class="muted-note">${escapeHtml(e.filename)} · ${e.triangleCount} tris</div>
          </div>
          <button class="mini-btn" data-revert-slot="${escapeHtml(e.slotId)}" type="button">Revert</button>
        </div>
      `).join('');

      el.querySelectorAll('[data-revert-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sid = btn.getAttribute('data-revert-slot');
          const reverted=scene.revertSlotMesh(sid, state.payload);
          renderLoadedSlots();
          explorer.changeMesh(reverted,false);
          showToast(`Reverted ${sid} to the model.`);
        });
      });
    }

    function refreshAllHUD() {
      if (!state.payload) return;
      scene.syncHonestyFromPayload(state.payload);

      const subj = state.payload.subject || {};
      const subMeta = $('hwm-subject-meta');
      if (subMeta) {
        subMeta.textContent = `${subj.subject_pseudonym || 'SUBJ-LOCAL000001'} · ${subj.coordinate_frame || 'subject_ras_v1'} · ${subj.clinical_partner || 'SNUH'} · ${subj.observations_count || 0} obs`;
      }

      const safety = state.payload.safety || {};
      const driftPill = $('hwm-drift-pill');
      if (driftPill) driftPill.classList.toggle('hidden', safety.drift_status !== 'RECALIBRATION_REQUIRED');
      const oodPill = $('hwm-ood-pill');
      if (oodPill) {
        const hasOod = Boolean(safety.ood_warning_flag) || (Array.isArray(safety.extrapolation_warnings) && safety.extrapolation_warnings.length > 0);
        oodPill.classList.toggle('hidden', !hasOod);
      }

      const sv = state.payload.scale_views || {};
      const l1 = sv.L1_surface || {};
      const l2 = sv.L2_musculoskeletal || {};
      const l3 = sv.L3_organs_fem || {};
      const kpi = $('hwm-kpi-strip');
      if (kpi) {
        kpi.textContent = `Resilience: ${Number(l1.whole_body_resilience_score || 0).toFixed(1)} · Aging: ${Number(l1.biological_aging_pace || 1).toFixed(3)} · Knee JRF: ${Number(l2.peak_knee_jrf_bw || 0).toFixed(2)} BW · L4-L5: ${Number(l3.l4_l5_disc_von_mises_mpa || 0).toFixed(2)} MPa · HR: ${Number(l3.heart_rate_bpm || 60).toFixed(0)} bpm`;
      }

      renderInspector();
      renderL5PathwayLegend();
      renderSystemLadder();
      renderSparklines();
      if (Array.isArray(state.payload.pareto_frontier) && state.payload.pareto_frontier.length > 0) {
        renderParetoList(state.payload.pareto_frontier);
      }
      renderLoadedSlots();
      explorer.refresh();
    }

    function updateCalloutsDOM() {
      explorer.arrangeLabels();
    }

    function selectComponent(componentId) {
      if (!scene.nodeById.has(componentId)) return;
      scene.selectedComponentId = componentId;
      renderInspector();
      explorer.refresh();
    }

    function setScale(level, immediate) {
      explorer.resetScope();

      const s = MathLib.clamp(level | 0, 1, 5);
      state.activeScale = s;
      state.subFocus = null;
      const preset = Scenes5.CAMERA_PRESETS['L' + s];
      explorer.framePreset(preset, immediate);
      scene.setScale(s, null, Boolean(immediate || state.animationPaused || window.matchMedia('(prefers-reduced-motion: reduce)').matches));
      explorer.defaults(immediate);
      syncLayerSlidersUI();

      document.querySelectorAll('.scale-btn').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.getAttribute('data-scale')) === s);
      });
      const subBar = $('hwm-l3-subfocus');
      if (subBar) subBar.classList.toggle('hidden', s !== 3);
      document.querySelectorAll('[data-subfocus]').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-subfocus') === '');
      });

      const barTxt = $('hwm-scale-bar-text');
      const lblTxt = $('hwm-active-scale-label');
      if (barTxt) barTxt.textContent = preset.scaleBar;
      if (lblTxt) lblTxt.textContent = preset.label;

      const defaultSelect = { 1: 'dermal_shell', 2: 'skeleton_spine', 3: 'organ_heart', 4: 'brain_cortex', 5: 'pathway_mtor' };
      selectComponent(defaultSelect[s]);
      renderL5PathwayLegend();
    }

    function setSubFocus(subFocusId, immediate) {
      explorer.resetScope();

      const key = subFocusId ? `L3_${subFocusId}` : 'L3';
      const preset = Scenes5.CAMERA_PRESETS[key] || Scenes5.CAMERA_PRESETS.L3;
      state.activeScale = 3;
      state.subFocus = subFocusId || null;
      explorer.framePreset(preset, immediate);
      scene.setScale(3, state.subFocus, Boolean(immediate || state.animationPaused || window.matchMedia('(prefers-reduced-motion: reduce)').matches));
      explorer.defaults(immediate);
      syncLayerSlidersUI();

      document.querySelectorAll('.scale-btn').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.getAttribute('data-scale')) === 3);
      });
      const subBar = $('hwm-l3-subfocus');
      if (subBar) subBar.classList.remove('hidden');
      document.querySelectorAll('[data-subfocus]').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-subfocus') === (subFocusId || ''));
      });

      const barTxt = $('hwm-scale-bar-text');
      const lblTxt = $('hwm-active-scale-label');
      if (barTxt) barTxt.textContent = preset.scaleBar;
      if (lblTxt) lblTxt.textContent = preset.label;

      const focusSelect = { heart: 'organ_heart', liver: 'organ_liver', l4_l5_fem: 'fem_l4_l5_disc', knee_fem: 'fem_knee_cartilage' };
      selectComponent(focusSelect[subFocusId] || 'organ_heart');
      renderL5PathwayLegend();
    }

    function readInterventionFromSliders() {
      return {
        exercise_minutes: Number($('sim-exercise-minutes').value),
        exercise_intensity: Number($('sim-exercise-intensity').value),
        resistance_load_bw: Number($('sim-resistance-load').value),
        sleep_hours: Number($('sim-sleep-hours').value),
        carbohydrate_grams: Number($('sim-carbs').value),
        protein_grams: Number($('sim-protein').value),
        stress_index: Number($('sim-stress').value),
      };
    }

    async function runWhatIfSimulation() {
      const cycle=++requestCycle;
      if(state.simTimer)clearTimeout(state.simTimer);
      const iv = readInterventionFromSliders();
      if (isStandalone) {
        if(cycle!==requestCycle)return state.payload;
        state.payload = applyLocalWhatIfPreview(baseline, iv);
        previewStatus('Local what-if preview');
        refreshAllHUD();
        return state.payload;
      }
      try {
        const res = await fetch(`${apiBase}/api/simulate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ days: 7, intervention: iv }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if(cycle!==requestCycle)return state.payload;
        if (data && data.payload) {
          state.payload = data.payload;
          previewStatus('Model simulation');
          refreshAllHUD();
        }
        return state.payload;
      } catch {
        if(cycle!==requestCycle)return state.payload;
        state.payload = applyLocalWhatIfPreview(baseline, iv);
        previewStatus('Local what-if preview');
        refreshAllHUD();
        showToast('Offline preview applied (server unreachable).');
        return state.payload;
      }
    }

    async function runParetoOptimization() {
      const btn = $('btn-run-optimize');
      if (isStandalone) {
        renderParetoList((state.payload && state.payload.pareto_frontier) || []);
        showToast('Standalone export: showing embedded Pareto frontier.');
        return;
      }
      if (btn) btn.textContent = 'Running...';
      try {
        const res = await fetch(`${apiBase}/api/optimize`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ days: 14, budget: 20, seed: 42 }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rep = await res.json();
        const front = rep.pareto_front || [];
        if (state.payload) state.payload.pareto_frontier = front;
        renderParetoList(front);
        showToast(`Pareto optimizer found ${front.length} safety-compliant protocols.`);
      } catch (err) {
        showToast(`Optimization failed: ${err.message}`);
      } finally {
        if (btn) btn.textContent = 'Optimize';
      }
    }

    function loadMeshArrayBuffer(slotId, filename, arrayBuffer) {
      const errEl = $('mesh-error-banner');
      if (errEl) { errEl.classList.add('hidden'); errEl.textContent = ''; }
      try {
        const parsed = MeshLoaders.loadMeshFile(filename, arrayBuffer, null);
        const node = scene.replaceSlotMesh(slotId, parsed, filename);
        renderLoadedSlots();
        explorer.changeMesh(node,true);

        return { ok: true, componentId: node.component_id, triangleCount: parsed.triangleCount, format: parsed.format };
      } catch (err) {
        if (errEl) {
          errEl.textContent = String(err.message || err);
          errEl.classList.remove('hidden');
        }
        return { ok: false, error: String(err.message || err) };
      }
    }

    function drawScene(dt) {
      camera.update(dt);
      const { drawItems, particleSystems } = scene.update(dt, state.simTime, state.payload, {
        layersOnly: explorer.api.isReference(),
      });
      explorer.draw(drawItems, particleSystems, {
        time: state.simTime,
        floorY: 0.0,
        activeScale: state.activeScale,
        loadedMeshes: Array.from(scene.customMeshes.keys()),
      });
    }

    function renderFrameNow(timeSec) {
      if (state.onWorld) return;
      if (timeSec !== undefined) state.simTime = timeSec;
      drawScene(0.016);
      updateCalloutsDOM();
    }

    renderer.onContextRestored = () => {
      scene.rebuildGPUResources();
      renderFrameNow(state.simTime);
    };

    // Bind UI events
    document.querySelectorAll('.scale-btn').forEach((btn) => {
      btn.addEventListener('click', () => setScale(Number(btn.getAttribute('data-scale')), false));
    });
    document.querySelectorAll('[data-subfocus]').forEach((btn) => {
      btn.addEventListener('click', () => setSubFocus(btn.getAttribute('data-subfocus'), false));
    });

    const layerPresets = {
      cardio: OVERVIEW,
      clinical: { skin: 0.58, skeleton: 0.45, muscles: 0.55, organs: 0.45, vasculature: 0.40, nervous: 0.25 },
      xray:     { skin: 0.14, skeleton: 1.00, muscles: 0.10, organs: 0.28, vasculature: 0.55, nervous: 0.45 },
      organs:   { skin: 0.05, skeleton: 0.22, muscles: 0.04, organs: 1.00, vasculature: 1.00, nervous: 0.18 },
    };
    document.querySelectorAll('[data-layer-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = layerPresets[btn.getAttribute('data-layer-preset')];
        if (!p) return;
        Object.keys(p).forEach((k) => scene.setLayerOpacity(k, p[k]));
        syncLayerSlidersUI();
      });
    });

    [
      ['sim-exercise-minutes', (x) => Math.round(x)],
      ['sim-exercise-intensity', (x) => x.toFixed(2)],
      ['sim-resistance-load', (x) => x.toFixed(2)],
      ['sim-sleep-hours', (x) => x.toFixed(1)],
      ['sim-carbs', (x) => Math.round(x)],
      ['sim-protein', (x) => Math.round(x)],
      ['sim-stress', (x) => x.toFixed(2)],
    ].forEach(([id, fmt]) => {
      const inp = $(id);
      if (!inp) return;
      inp.addEventListener('input', () => {
        const out = $('val-' + id);
        if (out) out.textContent = String(fmt(Number(inp.value)));
        if (state.simTimer) clearTimeout(state.simTimer);
        state.simTimer = setTimeout(() => runWhatIfSimulation(), 180);
      });
    });

    const simBtn = $('btn-run-simulate');
    if (simBtn) simBtn.addEventListener('click', () => runWhatIfSimulation());
    const optBtn = $('btn-run-optimize');
    if (optBtn) optBtn.addEventListener('click', () => runParetoOptimization());

    // Assimilation modal wiring
    const modal = $('hwm-assimilate-modal');
    const assimInput = $('assimilate-json');
    const assimFeedback = $('assimilate-feedback');
    if (assimInput) assimInput.value = JSON.stringify(ASSIMILATE_TEMPLATES.mri_pdff, null, 2);

    const openModalBtn = $('btn-open-assimilate');
    if (openModalBtn && modal) {
      openModalBtn.addEventListener('click', () => {
        modal.classList.remove('hidden');
        if (assimFeedback) assimFeedback.classList.add('hidden');
      });
    }
    const closeModalBtn = $('btn-close-assimilate');
    if (closeModalBtn && modal) {
      closeModalBtn.addEventListener('click', () => modal.classList.add('hidden'));
    }
    document.querySelectorAll('[data-assimilate-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tpl = ASSIMILATE_TEMPLATES[btn.getAttribute('data-assimilate-tpl')];
        if (tpl && assimInput) assimInput.value = JSON.stringify(tpl, null, 2);
      });
    });
    const submitAssimBtn = $('btn-submit-assimilate');
    if (submitAssimBtn) {
      submitAssimBtn.addEventListener('click', async () => {
        let bodyObj;
        try {
          bodyObj = JSON.parse(assimInput.value);
        } catch (err) {
          if (assimFeedback) {
            assimFeedback.textContent = `Invalid JSON: ${err.message}`;
            assimFeedback.classList.remove('hidden');
          }
          return;
        }
        if (isStandalone) {
          const applied=previewObservation(bodyObj);
          if(assimFeedback){
            assimFeedback.textContent=applied
              ? 'Previewed '+applied+' supported measurements for this session. Calibration is unchanged.'
              : 'No supported numeric values. Try resting heart rate, fasting glucose or liver fat.';
            assimFeedback.classList.remove('hidden');
          }
          return;
        }
        try {
          const res = await fetch(`${apiBase}/api/assimilate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyObj),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
          if (data.payload) {
            requestCycle++;
            if(state.simTimer)clearTimeout(state.simTimer);
            baseline=state.payload=data.payload;
            previewStatus('');
            refreshAllHUD();
          }
          const obsN = data.report ? data.report.observations_ingested : 0;
          if (assimFeedback) {
            assimFeedback.textContent = `Assimilated ${obsN} observations & upgraded twin fidelity.`;
            assimFeedback.classList.remove('hidden');
          }
          showToast(`Assimilated ${obsN} clinical observations via Kalman update.`);
        } catch (err) {
          if (assimFeedback) {
            assimFeedback.textContent = `Assimilation error: ${err.message}`;
            assimFeedback.classList.remove('hidden');
          }
        }
      });
    }

    // Export HTML button
    const exportBtn = $('btn-export-html');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => {
        if (!isStandalone) {
          window.location.href = `${apiBase}/api/export/html`;
          return;
        }
        const blob = new Blob([explorer.snapshotHtml()], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'hwm_studio_snapshot.html';
        a.click();
        URL.revokeObjectURL(url);
      });
    }

    // Drop-in mesh loader wiring
    const dropzone = $('mesh-dropzone');
    const fileInput = $('mesh-file-input');
    const slotSelect = $('mesh-slot-select');
    async function handleFiles(files) {
      if (!files || !files.length) return;
      const file = files[0];
      const slotId = slotSelect ? slotSelect.value : 'organ_heart';
      const buf = await file.arrayBuffer();
      loadMeshArrayBuffer(slotId, file.name, buf);
    }
    if (dropzone && fileInput) {
      dropzone.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', async (e) => {
        try {
          await handleFiles(e.target.files);
        } finally {
          e.target.value = '';
        }
      });
      dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        handleFiles(e.dataTransfer && e.dataTransfer.files);
      });
    }


    const explorer = createExplorer({
      state, loadedPayload, scene, camera, canvas, renderer, setScale, setSubFocus, selectComponent, setAnimationPaused, animate,
      syncLayerSlidersUI, refreshAllHUD, renderFrameNow, showToast, isStandalone, updateModeBadges, updatePreviewLabels:()=>previewStatus(previewMode),
    });

    // Boot HUD & start render loop
    updateModeBadges();
    syncSlidersFromPayload();
    setScale(1, true);
    refreshAllHUD();
    const initialTime = explorer.init();
    const world = root.HWMStudio.World?.create($('hwm-studio-root'), {
      payload: loadedPayload,
      defaultView: Boolean((renderer.webgl2 || renderer.ctx2d?.putImageData)
        && (cfg.publicDemo || !cfg.studioView || cfg.studioView.world)),
      languagePack: cfg.languagePack,
      language: () => $('language').click(),
      exportHtml: () => $('btn-export-html').click(),
      setActive: explorer.setWorldVisible,
    });
    renderFrameNow(initialTime);

    function scheduleNextFrame(renderMs) {
      if (state.animationPaused || typeof requestAnimationFrame !== 'function') return;
      if (!explorer.needsAnimation())return;
      if (!explorer.inMotion() && (state.isSoftwareRenderer || renderMs > 45)) {
        const delay = Math.max(55, Math.min(300, Math.round(Math.max(renderMs, 22) * 1.1)));
        if (state.paceTimer !== null) clearTimeout(state.paceTimer);
        state.paceTimer = setTimeout(() => {
          state.paceTimer = null;
          if (!state.animationPaused) {
            state.rafId = requestAnimationFrame(animate);
          }
        }, delay);
      } else {
        state.rafId = requestAnimationFrame(animate);
      }
    }

    function animate(ts) {
      state.rafId = null;
      if (state.onWorld || state.animationPaused) return;
      const dt = state.lastTs ? Math.min((ts - state.lastTs) * 0.001, 0.35) : 0.016;
      state.lastTs = ts;
      state.simTime += dt;
      const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      drawScene(dt);
      if (renderer.stats.frameCount % 3 === 0 || camera._fly || state.isSoftwareRenderer || !explorer.needsAnimation()) {
        updateCalloutsDOM();
      }
      const t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      scheduleNextFrame(t1 - t0);
    }
    if (typeof requestAnimationFrame === 'function') {
      scheduleNextFrame(state.isSoftwareRenderer ? 100 : 0);
    }

    function setAnimationPaused(paused) {
      state.animationPaused = Boolean(paused);
      if (state.animationPaused) {
        if (state.rafId !== null && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(state.rafId);
          state.rafId = null;
        }
        if (state.paceTimer !== null) {
          clearTimeout(state.paceTimer);
          state.paceTimer = null;
        }
      } else if (state.rafId === null && state.paceTimer === null && typeof requestAnimationFrame === 'function') {
        state.lastTs = 0;
        scheduleNextFrame(state.isSoftwareRenderer ? 80 : 0);
      }
    }

    // A hybrid dashboard may mount either workspace inside srcdoc. Report
    // the live canvas instead of the suspended five-scale renderer.
    function diagnostics() {
      if (!world?.active()) return renderer.getDiagnostics();
      const d = world.diagnostics();
      return {
        renderer: d.backend, webgl2: d.backend.startsWith('WebGL 2') && !d.contextLost, contextLost: d.contextLost,
        shaderErrors: d.shaderErrors, drawCalls: d.drawCalls, activeScale: 1, loadedMeshes: [],
        triangleCount: d.triangleCount, cutTriangles: 0, particleCount: 0,
        viewport: [d.w, d.h], frameCount: d.frames, workspace: 'world',
      };
    }

    const studioAPI = {
      isWebGL2Ready: () => world?.active() ? diagnostics().webgl2 : Boolean(renderer && renderer.gl && !renderer.contextLost && !renderer.isFallback && renderer.shaderErrors.length === 0),
      getActiveScale: () => world?.active() ? 1 : state.activeScale,
      getSubFocus: () => state.subFocus,
      setScale(...args) {
        world?.overview();
        return setScale(...args);
      },
      setSubFocus(...args) {
        world?.overview();
        return setSubFocus(...args);
      },
      setLayerOpacity: (layer, value) => {
        scene.setLayerOpacity(layer, value);
        syncLayerSlidersUI();
        explorer.refresh();
      },
      selectComponent,
      getSelectedComponent: () => {
        const n = scene.nodeById.get(scene.selectedComponentId);
        if (!n) return null;
        return {
          component_id: n.component_id,
          label_en: n.label_en,
          label_ko: n.label_ko,
          scale_level: n.scale_level,
          body_system_id: n.body_system_id,
          plugin_id: n.plugin_id,
          mesh_slot: n.mesh_slot,
          fidelity_tier: n.fidelity_tier,
          calibration_status: n.calibration_status,
          badge_override: n.badge_override,
          custom_mesh_name: n.custom_mesh_name,
          upgrade_hint: n.upgrade_hint,
        };
      },
      getPayload: () => state.payload,
      runWhatIfSimulation,
      getSceneStats: () => Object.assign({}, scene.getStats(), {
        drawCalls: renderer.stats.drawCalls,
        particleCount: renderer.stats.particleCount,
      }),
      getDiagnostics: diagnostics,
      loadMeshArrayBuffer,
      revertSlotMesh: slotId => {
        const node=scene.revertSlotMesh(slotId, state.payload);
        renderLoadedSlots();
        explorer.changeMesh(node,false);
        return node;
      },
      renderFrameNow: (t) => world?.active() ? world.render() : renderFrameNow(t),
      setAnimationPaused: (value) => world?.active() ? world.pause(value) : explorer.pause(value),
      explorer: explorer.api,
      world,
    };

    if (typeof window !== 'undefined') {
      window.__HWM_STUDIO_API__ = studioAPI;
      window.HWMStudio = window.HWMStudio || {};
      window.HWMStudio.getDiagnostics = diagnostics;
    }
    return studioAPI;
  }

  const API = {
    ASSIMILATE_TEMPLATES,
    applyLocalWhatIfPreview,
    bootStudioApp,
  };

  if (typeof root !== 'undefined' && root) {
    root.HWMStudio = root.HWMStudio || {};
    root.HWMStudio.App = API;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }

  function launch() {
    const opening = document.getElementById('hwm-opening');
    // Pages has its own loader and waits for a synchronous API handoff.
    if (!opening) return bootStudioApp();
    const korean = navigator.language.startsWith('ko');
    const status = opening.querySelector('p');
    status.textContent = korean ? '3D 전신 모델 준비 중' : 'Loading 3D anatomy';
    // Let the local document finish loading before creating WebGL contexts.
    setTimeout(() => {
      try {
        bootStudioApp();
        opening.remove();
      } catch (error) {
        status.textContent = korean
          ? '3D 화면을 열지 못했습니다. 페이지를 다시 열어 주세요.'
          : 'Could not start the 3D view. Reopen the page to try again.';
        throw error;
      }
    }, 0);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', launch, { once: true });
    else launch();
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
