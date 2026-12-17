/* Mental Health Signal — front-end logic (vanilla JS) */
(() => {
  'use strict';

  const API_URL = 'https://mindora-n0nb.onrender.com'; 
  const TIMEOUT_MS = 20000;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // Gauge geometry (matches the SVG path: semicircle, radius 90, centre 120,140)
  const CX = 120, CY = 140, R = 90;
  const ARC_LEN = Math.PI * R;
  const TICK_COUNT = 40;      // 41 ticks, a major tick every whole point
  const NEEDLE_LEN = 72;

  const TOP_COUNTRIES = ['India', 'USA', 'Canada', 'Australia', 'UK', 'Germany', 'Mexico', 'Turkey', 'France'];
  const COUNTRY_ALIASES = {
    'us': 'USA', 'u.s.': 'USA', 'u.s.a.': 'USA', 'united states': 'USA', 'united states of america': 'USA',
    'united kingdom': 'UK', 'u.k.': 'UK', 'great britain': 'UK', 'britain': 'UK'
  };
  const STRESS_LEVELS = ['Low', 'Medium', 'High', 'Very High'];

  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- DOM ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const form = $('#predict-form');
  const submitBtn = $('#submit-btn');
  const resultPanel = $('.result-panel');

  const states = {
    idle: $('#state-idle'),
    loading: $('#state-loading'),
    result: $('#state-result'),
    error: $('#state-error')
  };

  const stressGroup = $('#stress_level_group');
  const stressInput = $('#stress_level');
  const segButtons = $$('.seg-btn', stressGroup);

  const gaugeFill = $('#gauge-fill');
  const scoreNumber = $('#score-number');
  const scoreBand = $('#score-band');
  const scoreContext = $('#score-context');
  const errorCopy = $('#error-copy');
  const retryBtn = $('#error-retry-btn');
  const resetBtn = $('#reset-btn');

  /* ---------- Field rules (mirror the Pydantic StudentData model) ---------- */
  const RULES = {
    age:                     { kind: 'int',    min: 10, max: 100, label: 'Age' },
    gender:                  { kind: 'select', label: 'Gender' },
    country:                 { kind: 'text',   label: 'Country' },
    academic_level:          { kind: 'select', label: 'Academic level' },
    most_used_platform:      { kind: 'select', label: 'Platform' },
    purpose_of_use:          { kind: 'select', label: 'Purpose' },
    avg_daily_usage_hours:   { kind: 'float',  min: 0, max: 24, label: 'Screen time' },
    daily_unlocks:           { kind: 'int',    min: 0, label: 'Phone unlocks' },
    study_hours:             { kind: 'float',  min: 0, max: 24, label: 'Study hours' },
    physical_activity_hours: { kind: 'float',  min: 0, max: 24, label: 'Physical activity' },
    sleep_hours_per_night:   { kind: 'float',  min: 0, max: 24, label: 'Sleep' },
    stress_level:            { kind: 'select', label: 'Stress level' }
  };
  const FIELD_ORDER = Object.keys(RULES);

  const fieldEl = name => document.getElementById(name);
  const errorEl = name => $(`.error-msg[data-for="${name}"]`);
  // element that gets the red glow (wrapper for unit inputs and the stress group)
  const visualEl = name => {
    if (name === 'stress_level') return stressGroup;
    const el = fieldEl(name);
    return el.closest('.unit-input') || el.closest('.select-shell') || el;
  };

  /* ---------- Glass select menus ---------- */
  function enhanceSelects() {
    $$('select', form).forEach(select => {
      const shell = document.createElement('div');
      const trigger = document.createElement('button');
      const menu = document.createElement('div');
      const menuId = `${select.id}-menu`;

      shell.className = 'select-shell';
      trigger.type = 'button';
      trigger.className = 'glass-select-trigger';
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.setAttribute('aria-controls', menuId);
      menu.className = 'glass-select-menu';
      menu.id = menuId;
      menu.setAttribute('role', 'listbox');

      select.parentNode.insertBefore(shell, select);
      shell.append(select, trigger, menu);
      select.classList.add('native-select');

      const choices = $$('option', select).filter(option => option.value);
      choices.forEach(option => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'glass-select-option';
        item.setAttribute('role', 'option');
        item.dataset.value = option.value;
        item.textContent = option.textContent;
        item.addEventListener('click', () => {
          select.value = option.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          closeMenu();
          trigger.focus();
        });
        menu.append(item);
      });

      function sync() {
        const selected = select.options[select.selectedIndex];
        trigger.textContent = selected && selected.value ? selected.textContent : 'Select';
        trigger.classList.toggle('is-placeholder', !select.value);
        $$('.glass-select-option', menu).forEach(item => {
          const active = item.dataset.value === select.value;
          item.classList.toggle('is-selected', active);
          item.setAttribute('aria-selected', String(active));
        });
      }

      function closeMenu() {
        shell.classList.remove('is-open');
        trigger.setAttribute('aria-expanded', 'false');
      }

      function openMenu() {
        $$('.select-shell.is-open').forEach(openShell => {
          if (openShell !== shell) openShell.querySelector('.glass-select-trigger').click();
        });
        shell.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
        const active = $('.glass-select-option.is-selected', menu) || $('.glass-select-option', menu);
        if (active) active.focus();
      }

      trigger.addEventListener('click', () => shell.classList.contains('is-open') ? closeMenu() : openMenu());
      trigger.addEventListener('keydown', event => {
        if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
          event.preventDefault();
          openMenu();
        }
        if (event.key === 'Escape') closeMenu();
      });
      menu.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          closeMenu();
          trigger.focus();
        }
      });
      select.addEventListener('change', sync);
      select._syncGlassSelect = sync;
      sync();
    });

    document.addEventListener('click', event => {
      if (!event.target.closest('.select-shell')) {
        $$('.select-shell.is-open').forEach(shell => shell.querySelector('.glass-select-trigger').click());
      }
    });
  }

  function setError(name, message) {
    const err = errorEl(name);
    const vis = visualEl(name);
    if (err) err.textContent = message || '';
    vis.classList.toggle('invalid', Boolean(message));
    const control = name === 'stress_level' ? stressGroup : fieldEl(name);
    if (message) control.setAttribute('aria-invalid', 'true');
    else control.removeAttribute('aria-invalid');
  }

  function validateField(name) {
    const rule = RULES[name];
    const el = fieldEl(name);
    const raw = el.value.trim();

    if (raw === '') {
      return rule.kind === 'select' ? `Choose ${rule.label.toLowerCase()}.` : `Enter ${rule.label.toLowerCase()}.`;
    }

    if (rule.kind === 'select') {
      if (name === 'stress_level') return STRESS_LEVELS.includes(raw) ? '' : 'Choose a stress level.';
      const allowed = $$('option', el).map(o => o.value).filter(Boolean);
      return allowed.includes(raw) ? '' : 'Pick one of the listed options.';
    }

    if (rule.kind === 'text') {
      return raw.length > 60 ? 'Keep this under 60 characters.' : '';
    }

    const num = Number(raw);
    if (!Number.isFinite(num)) return 'Enter a number.';
    if (rule.kind === 'int' && !Number.isInteger(num)) return 'Use a whole number.';
    if (rule.min !== undefined && num < rule.min) return `Must be at least ${rule.min}.`;
    if (rule.max !== undefined && num > rule.max) return `Must be ${rule.max} or less.`;
    return '';
  }

  function validateAll() {
    const errors = {};
    FIELD_ORDER.forEach(name => {
      const msg = validateField(name);
      if (msg) errors[name] = msg;
    });

    // Cross-check: a day only has 24 hours
    if (!errors.study_hours && !errors.physical_activity_hours && !errors.sleep_hours_per_night) {
      const total = Number(fieldEl('study_hours').value)
                  + Number(fieldEl('physical_activity_hours').value)
                  + Number(fieldEl('sleep_hours_per_night').value);
      if (total > 24) errors.sleep_hours_per_night = 'Study, activity and sleep add up to more than 24 hours.';
    }

    FIELD_ORDER.forEach(name => setError(name, errors[name] || ''));
    return errors;
  }

  function focusField(name) {
    const field = fieldEl(name);
    const target = name === 'stress_level' ? segButtons[0] : field.closest('.select-shell')?.querySelector('.glass-select-trigger') || field;
    if (target) {
      target.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      target.focus({ preventScroll: true });
    }
  }

  /* ---------- Country normalising ---------- */
  function normalizeCountry(value) {
    const trimmed = value.trim().replace(/\s+/g, ' ');
    const key = trimmed.toLowerCase();
    if (COUNTRY_ALIASES[key]) return COUNTRY_ALIASES[key];
    const hit = TOP_COUNTRIES.find(c => c.toLowerCase() === key);
    return hit || trimmed;
  }

  /* ---------- Payload ---------- */
  function buildPayload() {
    const num = name => Number(fieldEl(name).value);
    return {
      age: parseInt(fieldEl('age').value, 10),
      gender: fieldEl('gender').value,
      country: normalizeCountry(fieldEl('country').value),
      academic_level: fieldEl('academic_level').value,
      most_used_platform: fieldEl('most_used_platform').value,
      purpose_of_use: fieldEl('purpose_of_use').value,
      avg_daily_usage_hours: num('avg_daily_usage_hours'),
      daily_unlocks: parseInt(fieldEl('daily_unlocks').value, 10),
      study_hours: num('study_hours'),
      physical_activity_hours: num('physical_activity_hours'),
      sleep_hours_per_night: num('sleep_hours_per_night'),
      stress_level: stressInput.value
    };
  }

  /* ---------- Stress segmented control ---------- */
  function positionThumb() {
    const active = segButtons.find(b => b.getAttribute('aria-pressed') === 'true');
    if (!active) {
      stressGroup.removeAttribute('data-active');
      return;
    }
    stressGroup.style.setProperty('--x', `${active.offsetLeft}px`);
    stressGroup.style.setProperty('--w', `${active.offsetWidth}px`);
    stressGroup.setAttribute('data-active', active.dataset.value);
  }

  function selectStress(value) {
    stressInput.value = value;
    segButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === value)));
    positionThumb();
    setError('stress_level', '');
  }

  function clearStress() {
    stressInput.value = '';
    segButtons.forEach(b => b.setAttribute('aria-pressed', 'false'));
    positionThumb();
  }

  stressGroup.setAttribute('role', 'group');
  stressGroup.setAttribute('aria-label', 'Perceived stress level');
  segButtons.forEach(btn => {
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => selectStress(btn.dataset.value));
  });
  window.addEventListener('resize', positionThumb);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(positionThumb);

  /* ---------- Gauge ---------- */
  const tickSets = [];

  function buildTicks() {
    $$('.gauge-ticks').forEach(group => {
      const ticks = [];
      for (let i = 0; i <= TICK_COUNT; i++) {
        const major = i % 4 === 0;
        const angle = Math.PI * (1 - i / TICK_COUNT);
        const r1 = R + 10;
        const r2 = R + (major ? 18 : 14);
        const line = document.createElementNS(SVG_NS, 'line');
        line.setAttribute('class', major ? 'tick major' : 'tick');
        line.setAttribute('x1', (CX + r1 * Math.cos(angle)).toFixed(2));
        line.setAttribute('y1', (CY - r1 * Math.sin(angle)).toFixed(2));
        line.setAttribute('x2', (CX + r2 * Math.cos(angle)).toFixed(2));
        line.setAttribute('y2', (CY - r2 * Math.sin(angle)).toFixed(2));
        group.appendChild(line);
        ticks.push(line);
      }
      [['0', CX - R], ['10', CX + R]].forEach(([txt, x]) => {
        const t = document.createElementNS(SVG_NS, 'text');
        t.setAttribute('class', 'gauge-label');
        t.setAttribute('x', x);
        t.setAttribute('y', CY + 16);
        t.textContent = txt;
        group.appendChild(t);
      });
      if (group.closest('.gauge-result')) tickSets.push(ticks);
    });
  }

  // needle, inserted just before the hub
  const needle = document.createElementNS(SVG_NS, 'line');
  needle.setAttribute('class', 'gauge-needle');
  needle.setAttribute('x1', CX);
  needle.setAttribute('y1', CY);
  $('.gauge-needle-hub').before(needle);

  gaugeFill.style.strokeDasharray = ARC_LEN.toFixed(3);

  let litTicks = -1;
  function paintGauge(fraction) {
    const f = Math.min(1, Math.max(0, fraction));
    gaugeFill.style.strokeDashoffset = (ARC_LEN * (1 - f)).toFixed(3);
    gaugeFill.style.opacity = f > 0.004 ? '1' : '0';

    const angle = Math.PI * (1 - f);
    needle.setAttribute('x2', (CX + NEEDLE_LEN * Math.cos(angle)).toFixed(2));
    needle.setAttribute('y2', (CY - NEEDLE_LEN * Math.sin(angle)).toFixed(2));

    scoreNumber.textContent = (f * 10).toFixed(1);

    const lit = f > 0 ? Math.round(f * TICK_COUNT) : -1;
    if (lit !== litTicks) {
      litTicks = lit;
      tickSets.forEach(set => set.forEach((t, i) => t.classList.toggle('on', i <= lit)));
    }
  }

  let rafId = 0;
  function animateGauge(score) {
    cancelAnimationFrame(rafId);
    const target = score / 10;
    if (prefersReducedMotion()) {
      paintGauge(target);
      return;
    }
    const duration = 1500;
    const start = performance.now();
    const step = now => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      paintGauge(target * eased);
      if (p < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  }

  /* ---------- Bands ---------- */
  function bandFor(score) {
    if (score < 4) return {
      key: 'strained', label: 'Under strain',
      text: 'The model sees a lot of load in these habits. Sleep and stress usually move this score the most, so start there. If things feel heavy, talk to someone you trust.'
    };
    if (score < 6) return {
      key: 'fragile', label: 'Running thin',
      text: 'A mixed picture: some habits are working for you, others are working against you. Look at sleep and daily screen time first.'
    };
    if (score < 7.5) return {
      key: 'steady', label: 'Holding steady',
      text: 'Mostly balanced. Keep what is working and watch the habits that tend to creep up when stress does.'
    };
    return {
      key: 'thriving', label: 'In a good place',
      text: 'Your routine reads as well balanced. Protect your sleep and your movement time when things get busy.'
    };
  }

  /* ---------- UI state ---------- */
  function showState(name) {
    Object.entries(states).forEach(([key, el]) => { el.hidden = key !== name; });
  }

  function setLoading(isLoading) {
    submitBtn.classList.toggle('is-loading', isLoading);
    submitBtn.disabled = isLoading;
    submitBtn.setAttribute('aria-busy', String(isLoading));
  }

  function scrollToResultOnSmallScreens() {
    if (window.matchMedia('(max-width: 960px)').matches) {
      resultPanel.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  }

  let errorKind = 'network';   // 'network' → retry the request, 'validation' → go back to the form

  function showError(message, kind) {
    errorKind = kind;
    errorCopy.textContent = message;
    retryBtn.textContent = kind === 'validation' ? 'Review my answers' : 'Try again';
    showState('error');
  }

  function showResult(score) {
    const clamped = Math.min(10, Math.max(0, score));
    const band = bandFor(clamped);
    scoreBand.textContent = band.label;
    scoreBand.dataset.band = band.key;
    scoreContext.textContent = band.text;
    litTicks = -1;
    paintGauge(0);
    showState('result');
    animateGauge(clamped);
  }

  /* ---------- Submit ---------- */
  let inFlight = false;

  async function submitForm() {
    if (inFlight) return;

    const errors = validateAll();
    const firstBad = FIELD_ORDER.find(n => errors[n]);
    if (firstBad) {
      showState('idle');
      focusField(firstBad);
      return;
    }

    inFlight = true;
    setLoading(true);
    showState('loading');
    scrollToResultOnSmallScreens();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(buildPayload()),
        signal: controller.signal
      });

      let data = null;
      try { data = await response.json(); } catch (_) { /* non-JSON body */ }

      if (!response.ok) {
        if (response.status === 422 && data && Array.isArray(data.detail)) {
          data.detail.forEach(item => {
            const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null;
            if (field && RULES[field]) setError(field, item.msg ? capitalize(item.msg) + '.' : 'This value was not accepted.');
          });
          showError('The server did not accept some of your answers. The fields to fix are highlighted in the form.', 'validation');
        } else {
          showError(`The prediction service returned an error (${response.status}). Check the FastAPI terminal for details, then try again.`, 'network');
        }
        return;
      }

      const score = data ? Number(data.predicted_mental_health_score) : NaN;
      if (!Number.isFinite(score)) {
        showError('The service replied, but without a score. Check that main.py returns predicted_mental_health_score.', 'network');
        return;
      }
      showResult(score);

    } catch (err) {
      if (err && err.name === 'AbortError') {
        showError('The request took too long. Make sure the model has finished loading, then try again.', 'network');
      } else {
        showError('Cannot reach the API at 127.0.0.1:2200. Start it with: uvicorn main:app --port 2200 --reload', 'network');
      }
    } finally {
      clearTimeout(timer);
      inFlight = false;
      setLoading(false);
    }
  }

  function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function resetAll() {
    cancelAnimationFrame(rafId);
    form.reset();
    setTimeout(() => $$('select', form).forEach(select => select._syncGlassSelect?.()), 0);
    clearStress();
    FIELD_ORDER.forEach(n => setError(n, ''));
    litTicks = -1;
    paintGauge(0);
    showState('idle');
    if (window.matchMedia('(max-width: 960px)').matches) {
      form.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
    fieldEl('age').focus({ preventScroll: true });
  }

  /* ---------- Events ---------- */
  form.addEventListener('submit', e => {
    e.preventDefault();
    submitForm();
  });

  FIELD_ORDER.filter(n => n !== 'stress_level').forEach(name => {
    const el = fieldEl(name);
    el.addEventListener('input', () => { if (errorEl(name).textContent) setError(name, ''); });
    el.addEventListener('change', () => { if (errorEl(name).textContent) setError(name, ''); });
    el.addEventListener('blur', () => {
      if (el.value.trim() !== '') setError(name, validateField(name));
    });
  });

  retryBtn.addEventListener('click', () => {
    if (errorKind === 'validation') {
      showState('idle');
      const firstBad = FIELD_ORDER.find(n => errorEl(n).textContent);
      if (firstBad) focusField(firstBad);
    } else {
      submitForm();
    }
  });

  resetBtn.addEventListener('click', resetAll);

  /* ---------- Init ---------- */
  enhanceSelects();
  buildTicks();
  paintGauge(0);
  scoreNumber.textContent = '0.0';
})();
