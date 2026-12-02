/* PulseNotes AI - docs/app.js (v5: Simple, Easy Exam Notes + Dual-Brain Groq & Gemini Synthesis) */
/* Viswesh & Team, Dept of CSE */
(function () {
  'use strict';

  /* ---------- Constants ---------- */
  var GROQ_KEY_STORE = 'pn_groq_key';
  var GEMINI_KEY_STORE = 'pn_gemini_key';
  var PREF_STORE = 'pn_prefs';
  var HIST_STORE = 'pn_history';

  var GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
  var GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];

  var GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
  var GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];

  var MAX_HISTORY = 8;

  /* ---------- Element map ---------- */
  function $(id) { return document.getElementById(id); }
  var el = {
    formCard: $('formCard'),
    noteForm: $('noteForm'),
    topic: $('topic'),
    subject: $('subject'),
    lengthSelect: $('lengthSelect'),
    fontSelect: $('fontSelect'),
    inkSelect: $('inkSelect'),
    paperSelect: $('paperSelect'),
    generateBtn: $('generateBtn'),
    statusMsg: $('statusMsg'),
    scopeBox: $('scopeBox'),
    historyList: $('historyList'),
    historyEmpty: $('historyEmpty'),
    clearHistoryBtn: $('clearHistoryBtn'),
    actionBar: $('actionBar'),
    copyBtn: $('copyBtn'),
    printBtn: $('printBtn'),
    actionMsg: $('actionMsg'),
    notebook: $('notebook'),
    pages: $('pages')
  };

  var state = { current: null, keyStatusEl: null };
  var flashTimer = null;

  /* ---------- localStorage helpers ---------- */
  function lsGet(k) {
    try { return window.localStorage.getItem(k); } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; }
  }
  function lsRemove(k) {
    try { window.localStorage.removeItem(k); } catch (e) { /* ignore */ }
  }
  function lsGetJSON(k, fallback) {
    var raw = lsGet(k);
    if (!raw) return fallback;
    try { var v = JSON.parse(raw); return v === null ? fallback : v; } catch (e) { return fallback; }
  }

  /* ---------- Small UI helpers ---------- */
  function setMsg(node, base, text, type) {
    node.className = base + (type ? ' ' + type : '');
    node.textContent = text;
  }
  function setStatus(text, type) { setMsg(el.statusMsg, 'status', text, type); }
  function showScope(text) {
    if (!text) { el.scopeBox.hidden = true; el.scopeBox.textContent = ''; return; }
    el.scopeBox.textContent = text;
    el.scopeBox.hidden = false;
  }
  function flash(text) {
    el.actionMsg.textContent = text;
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { el.actionMsg.textContent = ''; }, 2600);
  }
  function setSelect(sel, val) {
    for (var i = 0; i < sel.options.length; i++) {
      if (sel.options[i].value === val) { sel.value = val; return; }
    }
  }

  /* =====================================================
     1. DUAL API KEY MANAGEMENT (GROQ + GOOGLE GEMINI)
     ===================================================== */
  function getKeys() {
    return {
      groq: String(lsGet(GROQ_KEY_STORE) || '').trim(),
      gemini: String(lsGet(GEMINI_KEY_STORE) || '').trim()
    };
  }

  function updateKeyStatusUI() {
    if (!state.keyStatusEl) return;
    var k = getKeys();
    var g1 = k.groq ? 'Groq \u2713' : 'Groq \u2717';
    var g2 = k.gemini ? 'Gemini \u2713' : 'Gemini \u2717';
    state.keyStatusEl.textContent = 'Brains: ' + g1 + ' \u00B7 ' + g2;
    state.keyStatusEl.className = 'hint ' + ((k.groq || k.gemini) ? 'ok' : '');
  }

  function promptForKeys(forceReset) {
    var cur = getKeys();
    if (forceReset && (cur.groq || cur.gemini)) {
      var wipe = window.confirm('Clear existing saved API keys before entering new ones?\n\nOK = Clear & re-enter | Cancel = Keep existing & update');
      if (wipe) {
        lsRemove(GROQ_KEY_STORE);
        lsRemove(GEMINI_KEY_STORE);
        cur = { groq: '', gemini: '' };
      }
    }

    var gIn = window.prompt(
      'Brain 1/2 — Paste your Groq API key (starts with gsk_).\n' +
      (cur.groq ? '(Leave blank to keep your saved Groq key)' : '(Leave blank to skip Groq)')
    );
    if (gIn !== null) {
      var gTrim = gIn.trim();
      if (gTrim) lsSet(GROQ_KEY_STORE, gTrim);
    }

    var mIn = window.prompt(
      'Brain 2/2 — Paste your Google Gemini API key (starts with AIza).\n' +
      (cur.gemini ? '(Leave blank to keep your saved Gemini key)' : '(Leave blank to skip Gemini)')
    );
    if (mIn !== null) {
      var mTrim = mIn.trim();
      if (mTrim) lsSet(GEMINI_KEY_STORE, mTrim);
    }

    updateKeyStatusUI();
    return getKeys();
  }

  function mountKeyControls() {
    if (!el.formCard) return;
    var bar = document.createElement('div');
    bar.className = 'card-head';
    bar.style.marginTop = '8px';
    bar.style.marginBottom = '4px';

    var info = document.createElement('span');
    info.className = 'hint';
    info.style.margin = '0';
    state.keyStatusEl = info;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-ghost btn-small';
    btn.textContent = '\uD83D\uDD11 API Keys';
    btn.addEventListener('click', function () {
      var updated = promptForKeys(true);
      if (updated.groq && updated.gemini) {
        setStatus('Both Groq and Gemini keys saved! Dual-Brain Simple Notes ready.', 'ok');
      } else if (updated.groq || updated.gemini) {
        setStatus('1 API key saved. Add the second key anytime for Dual-Brain synthesis.', 'ok');
      }
    });

    bar.appendChild(info);
    bar.appendChild(btn);

    var titleEl = $('formTitle');
    if (titleEl && titleEl.parentNode === el.formCard) {
      titleEl.insertAdjacentElement('afterend', bar);
    } else {
      el.formCard.insertBefore(bar, el.noteForm);
    }
    updateKeyStatusUI();
  }

  function friendlyError(err) {
    if (err && (err.status === 401 || err.status === 403)) {
      return 'Invalid or expired API key. Tap "\uD83D\uDD11 API Keys" to update your key.';
    }
    if (err && err.status === 429) return 'API rate limit reached. Wait a minute and try again.';
    return (err && err.message) ? err.message : 'Something went wrong.';
  }

  /* =====================================================
     2. GROQ & GOOGLE GEMINI API CLIENTS
     ===================================================== */
  async function fetchJsonWithTimeout(url, options, ms) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, ms || 120000);
    try {
      var opts = Object.assign({}, options, { signal: ctrl.signal });
      var res = await fetch(url, opts);
      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok) {
        var msg = (data && data.error && data.error.message) ? data.error.message : ('HTTP ' + res.status);
        var err = new Error(msg);
        err.status = res.status;
        throw err;
      }
      return data;
    } catch (e) {
      if (e && e.name === 'AbortError') {
        var t = new Error('Request timed out.');
        t.status = 0;
        throw t;
      }
      if (e && e.status === undefined) {
        var n = new Error('Network error. Check your internet connection.');
        n.status = 0;
        throw n;
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  async function callGroq(key, messages, maxTokens, temp) {
    var lastErr = null;
    for (var k = 0; k < GROQ_MODELS.length; k++) {
      try {
        var data = await fetchJsonWithTimeout(GROQ_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + key
          },
          body: JSON.stringify({
            model: GROQ_MODELS[k],
            messages: messages,
            temperature: temp,
            max_tokens: maxTokens,
            reasoning_effort: 'low'
          })
        }, 120000);
        var choice = data && data.choices && data.choices[0];
        var txt = (choice && choice.message && choice.message.content) ? choice.message.content : '';
        if (!txt || txt.trim().length < 60) throw new Error('Groq returned an empty reply.');
        return { text: txt.trim(), source: 'Groq (' + GROQ_MODELS[k] + ')' };
      } catch (err) {
        lastErr = err;
        if (err && (err.status === 401 || err.status === 403)) throw err;
      }
    }
    throw lastErr || new Error('Groq unavailable.');
  }

  async function callGemini(key, messages, maxTokens, temp) {
    var sysParts = [];
    var userParts = [];
    for (var i = 0; i < messages.length; i++) {
      if (messages[i].role === 'system') sysParts.push(messages[i].content);
      else userParts.push(messages[i].content);
    }

    var lastErr = null;
    for (var m = 0; m < GEMINI_MODELS.length; m++) {
      try {
        var url = GEMINI_BASE + encodeURIComponent(GEMINI_MODELS[m]) + ':generateContent?key=' + encodeURIComponent(key);
        var payload = {
          contents: [{ role: 'user', parts: [{ text: userParts.join('\n\n') }] }],
          generationConfig: {
            temperature: temp,
            maxOutputTokens: maxTokens
          }
        };
        if (sysParts.length) {
          payload.systemInstruction = { parts: [{ text: sysParts.join('\n') }] };
        }

        var data = await fetchJsonWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }, 120000);

        var cand = data && data.candidates && data.candidates[0];
        var parts = (cand && cand.content && cand.content.parts) || [];
        var txt = parts.map(function (p) { return p.text || ''; }).join('');
        if (!txt || txt.trim().length < 60) throw new Error('Gemini returned an empty reply.');
        return { text: txt.trim(), source: 'Gemini (' + GEMINI_MODELS[m] + ')' };
      } catch (err) {
        lastErr = err;
        if (err && (err.status === 401 || err.status === 403)) throw err;
      }
    }
    throw lastErr || new Error('Gemini unavailable.');
  }

  /* =====================================================
     3. DUAL-BRAIN PARALLEL RUNNER + SIMPLE SINGLE-ANSWER MERGER
     ===================================================== */
  function buildMergeMessages(topic, subject, expectedPages, draftA, draftB) {
    var sys = [
      'You are a friendly, clear exam-prep tutor.',
      'You are given two independent drafts (Draft A from Groq and Draft B from Google Gemini) on the exact same topic.',
      'Combine the clearest, easiest-to-understand explanations from both into ONE simple, beginner-friendly final set of notes.',
      'Remove heavy academic jargon, long complex derivations, and unnecessary clutter.'
    ].join(' ');

    var usr = [
      'TOPIC: ' + topic,
      subject ? ('SUBJECT: ' + subject) : '',
      'TARGET PAGE COUNT: Exactly ' + expectedPages + ' pages separated by ---PAGE---.',
      '',
      'SIMPLE MERGE RULES:',
      '- Pick the simplest, clearest **Definition:**, easiest **Key Points**, clearest **Example**s, and best exam questions/bits from Draft A and Draft B.',
      '- Keep sentences short, direct, and easy for a student to memorize before an exam.',
      '- Output ONLY ONE unified set of notes—NEVER side-by-side, NEVER mention Draft A, Draft B, Groq, or Gemini.',
      '- NEVER output any <svg> diagrams or complex charts.',
      '- Keep formatting strictly clean:',
      '  * Separate pages with a line containing exactly ---PAGE---.',
      '  * NO page numbers ("Page 1", "1/3") anywhere.',
      '  * NO section headings ("## ", "### ", "1. Introduction", "Conclusion"). Use bold inline labels (**Definition:**, **Simple Explanation:**, **Key Points:**, **Example 1:**, **Important Formula:**).',
      '  * Put any key formula on a "> " line using plain text + unicode symbols (\u00B2, \u221A, \u222B, \u03A3, \u03C0, \u2192). No $ signs.',
      '  * Keep the very last page strictly for Important Questions & Exam Bits + Answer Key only.',
      '',
      '=== DRAFT A (GROQ) ===',
      draftA,
      '',
      '=== DRAFT B (GOOGLE GEMINI) ===',
      draftB
    ].join('\n');

    return [{ role: 'system', content: sys }, { role: 'user', content: usr }];
  }

  async function generateDualBrainBatch(keys, topic, subject, expectedPages, messages, maxTokens) {
    var tasks = [];
    if (keys.groq) tasks.push(callGroq(keys.groq, messages, maxTokens, 0.35));
    if (keys.gemini) tasks.push(callGemini(keys.gemini, messages, maxTokens, 0.35));

    var results = await Promise.allSettled(tasks);
    var fulfilled = [];
    var errors = [];
    for (var i = 0; i < results.length; i++) {
      if (results[i].status === 'fulfilled') fulfilled.push(results[i].value);
      else errors.push(results[i].reason);
    }

    if (!fulfilled.length) {
      throw errors[0] || new Error('Both AI brains failed to respond.');
    }

    if (fulfilled.length === 1) {
      return {
        text: fulfilled[0].text,
        modeLabel: fulfilled[0].source + ' (Simple Mode)'
      };
    }

    setStatus('Both brains answered! Simplifying & merging Groq + Gemini into 1 easy answer...', 'busy');
    var mergeMsgs = buildMergeMessages(topic, subject, expectedPages, fulfilled[0].text, fulfilled[1].text);

    if (keys.gemini) {
      try {
        var mergedG = await callGemini(keys.gemini, mergeMsgs, maxTokens + 600, 0.2);
        return {
          text: mergedG.text,
          modeLabel: 'Dual-Brain Simple Notes (Groq + Gemini \u2192 1 Easy Answer)'
        };
      } catch (e1) { /* fallback below */ }
    }
    if (keys.groq) {
      try {
        var mergedQ = await callGroq(keys.groq, mergeMsgs, maxTokens, 0.2);
        return {
          text: mergedQ.text,
          modeLabel: 'Dual-Brain Simple Notes (Groq + Gemini \u2192 1 Easy Answer)'
        };
      } catch (e2) { /* fallback below */ }
    }

    var best = fulfilled[0].text.length <= fulfilled[1].text.length ? fulfilled[0] : fulfilled[1];
    return {
      text: best.text,
      modeLabel: 'Dual-Brain Simple Pick (' + best.source + ')'
    };
  }

  /* =====================================================
     4. PREFERENCES (font, ink, paper, length)
     ===================================================== */
  function applyLook() {
    el.notebook.setAttribute('data-font', el.fontSelect.value);
    el.notebook.setAttribute('data-ink', el.inkSelect.value);
    el.notebook.setAttribute('data-paper', el.paperSelect.value);
  }

  function savePrefs() {
    lsSet(PREF_STORE, JSON.stringify({
      font: el.fontSelect.value,
      ink: el.inkSelect.value,
      paper: el.paperSelect.value,
      length: el.lengthSelect.value
    }));
  }

  function loadPrefs() {
    var p = lsGetJSON(PREF_STORE, {});
    if (p.font) setSelect(el.fontSelect, p.font);
    if (p.ink) setSelect(el.inkSelect, p.ink);
    if (p.paper) setSelect(el.paperSelect, p.paper);
    if (p.length) setSelect(el.lengthSelect, String(p.length));
    applyLook();
  }

  /* =====================================================
     5. SIMPLE TOPIC PLANNER (COMPACT & LIGHTWEIGHT)
     ===================================================== */
  function decideSimplePlan(topic, chosenVal) {
    var lower = topic.toLowerCase();
    var isComparison = /\b(vs|versus|difference|compare|comparison|types of)\b/.test(lower);
    var isCoding = /\b(program|code|algorithm|c\+\+|python|java|array|pointer|loop|function|sort|search|linked list|stack|queue)\b/.test(lower);

    var p = 3;
    if (chosenVal !== 'auto') {
      p = Math.max(2, Math.min(10, parseInt(chosenVal, 10) || 3));
    } else {
      // Keep auto mode crisp and simple: 2-3 pages for normal topics, 4 pages for broader ones
      p = topic.length > 42 || /\b(and|&|types|classification|applications)\b/.test(lower) ? 4 : 3;
    }

    var extraHint = isComparison
      ? 'Include ONE tiny, simple 2-column comparison table (max 4-5 short rows) if helpful.'
      : isCoding
        ? 'Include ONE short, beginner-friendly code snippet (max 10 lines) if helpful.'
        : 'Use plain paragraphs and simple bullet points ONLY—no tables and no diagrams.';

    return {
      pages: p,
      extraHint: extraHint,
      summary: 'Simple Notes Mode (' + p + ' Pages): Easy definitions, bullet points & simple examples on Pages 1–' +
        (p - 1) + '; Important Questions & Bits on Page ' + p + '.'
    };
  }

  function simpleFormatRules(plan) {
    return [
      'STRICT SIMPLE NOTES FORMAT RULES:',
      '- Write in simple, plain, beginner-friendly English. Avoid heavy jargon, long complex derivations, and walls of dense text.',
      '- Keep paragraphs short (2 to 4 lines max) and use clear bullet points so any student can read and remember fast.',
      '- Output ONLY the notes content. No intro chatter, no closing remarks.',
      '- Separate pages with a line containing exactly ---PAGE--- (and nothing else on that line).',
      '- DO NOT write any page numbers anywhere (no "Page 1", no "1/3", no page footers).',
      '- DO NOT write section headings (no "## ", no "### ", no "1. Introduction", no "Theory", no "Conclusion").',
      '- Use short bold inline labels: **Definition:**, **Simple Explanation:**, **Key Points:**, **How It Works:**, **Example 1:**, **Example 2:**, **Important Formula:**.',
      '- Put any key formula on its own line starting with "> ". Write formulas in plain text with unicode symbols (\u00B2, \u221A, \u222B, \u03A3, \u03C0, \u2192). Never use LaTeX or $ signs.',
      '- NEVER draw any <svg> diagrams, graphs, or charts. ' + plan.extraHint,
      '- Allowed Markdown: single "# " title ONLY on line 1 of Page 1, **bold** terms, - bullets, 1. numbered steps, > formula lines, and (only if comparing two things) a small | table |.',
      '- No emojis.'
    ].join('\n');
  }

  function finalPageInstructions() {
    return [
      'FINAL PAGE RULE (STRICT — IMPORTANT QUESTIONS & BITS ONLY):',
      'The very last page must contain ZERO theory paragraphs, ZERO tables, and ZERO section headings (# / ##).',
      'Write ONLY exam revision items using bold inline labels:',
      '1. **Important Short Answer Questions:** (list 5 short exam questions numbered 1 to 5)',
      '2. **Important Long / Essay Questions:** (list 4 university exam questions numbered 1 to 4)',
      '3. **Exam Bits (MCQs & Fill in the Blanks):** (list 8 simple objective bits numbered 1 to 8, mixing 4-option MCQs and fill-in-the-blank bits)',
      '4. **Bits Answer Key:** (compact one-line answers 1 to 8 at the bottom of that last page).'
    ].join('\n');
  }

  function buildSingleBatchMessages(topic, subject, plan) {
    var totalPages = plan.pages;
    var theoryCount = totalPages - 1;
    var system = [
      'You are a friendly teacher writing simple, crystal-clear, easy-to-memorize handwritten exam notes.',
      'Keep everything straightforward, beginner-friendly, and free of unnecessary depth.'
    ].join(' ');

    var user = [
      'Write exactly ' + totalPages + ' simple pages on:',
      'TOPIC: ' + topic,
      subject ? ('SUBJECT: ' + subject) : '',
      '',
      'PAGE PLAN:',
      '- Start Page 1 with "# ' + topic + '" on line 1, followed immediately by a short **Definition:** (2–3 simple lines) and **Simple Explanation:**.',
      '- Pages 1 to ' + theoryCount + ' (' + theoryCount + ' pages): Easy-to-understand explanation, bulleted **Key Points:**, key formula (if any, on a "> " line), and 1–2 short, easy **Example**s. Keep each page light and spacious (~260–310 words per page, NOT dense).',
      '- Page ' + totalPages + ' (THE LAST PAGE): ' + finalPageInstructions(),
      '',
      simpleFormatRules(plan)
    ].filter(Boolean).join('\n');

    return [{ role: 'system', content: system }, { role: 'user', content: user }];
  }

  function buildSplitBatch1Messages(topic, subject, p1Count, plan) {
    var system = [
      'You are a friendly teacher writing simple, crystal-clear, easy-to-memorize handwritten exam notes.',
      'Keep explanations light, plain, and easy to understand without heavy jargon.'
    ].join(' ');

    var user = [
      'Write the first ' + p1Count + ' simple pages (Part 1 of ' + plan.pages + ' pages) on:',
      'TOPIC: ' + topic,
      subject ? ('SUBJECT: ' + subject) : '',
      '',
      'PART 1 PLAN (Pages 1 to ' + p1Count + '):',
      '- Start Page 1 with "# ' + topic + '" on line 1, followed by a simple **Definition:**, **Simple Explanation:**, and clear bulleted **Key Points:**.',
      '- Write ~260–310 words per page across all ' + p1Count + ' pages separated by ---PAGE---.',
      '- Do NOT write Important Questions or Bits yet (those go on the final page in Part 2).',
      '',
      simpleFormatRules(plan)
    ].filter(Boolean).join('\n');

    return [{ role: 'system', content: system }, { role: 'user', content: user }];
  }

  function buildSplitBatch2Messages(topic, subject, p1Count, plan, part1Tail) {
    var totalPages = plan.pages;
    var remTheory = (totalPages - 1) - p1Count;
    var system = [
      'You are a friendly teacher continuing simple, easy-to-read exam notes.',
      'Keep examples short, clear, and beginner-friendly.'
    ].join(' ');

    var user = [
      'Continue the simple notes on "' + topic + '"' + (subject ? ' (' + subject + ')' : '') + '.',
      'The previous page ended with this text (continue smoothly without repeating it):',
      '"""',
      part1Tail,
      '"""',
      '',
      'WRITE EXACTLY ' + (remTheory + 1) + ' MORE PAGES separated by ---PAGE---:',
      remTheory > 0
        ? ('- First ' + remTheory + ' page(s): Continue with simple **Key Points:**, real-life uses, and 1–2 short, easy **Example**s (~260–310 words per page). Do NOT start with a "# " title.')
        : '',
      '- Final 1 page (Page ' + totalPages + '): ' + finalPageInstructions(),
      '',
      simpleFormatRules(plan)
    ].filter(Boolean).join('\n');

    return [{ role: 'system', content: system }, { role: 'user', content: user }];
  }

  function splitPages(text, maxCount) {
    var clean = String(text || '').replace(/\r/g, '').trim();
    // Strip any accidental SVG blocks if a model ever outputs one
    clean = clean.replace(/```[a-z]*\s*<svg[\s\S]*?<\/svg>\s*```/gi, '')
                 .replace(/<svg[\s\S]*?<\/svg>/gi, '');
    var parts = clean.split(/^[ \t]*-{2,}[ \t]*PAGE(?:[ \t]*\d+)?[ \t]*-{2,}[ \t]*$/im);
    var pages = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      p = p.replace(/^(?:#{1,3}\s*)?Page\s+\d+(?:\s*\/\s*\d+)?\s*:?\s*\n+/i, '').trim();
      if (p) pages.push(p);
    }
    return maxCount ? pages.slice(0, maxCount) : pages;
  }

  async function generate(ev) {
    ev.preventDefault();
    var topic = el.topic.value.trim();
    if (!topic) {
      setStatus('Please enter a topic first.', 'error');
      el.topic.focus();
      return;
    }

    var keys = getKeys();
    if (!keys.groq && !keys.gemini) {
      keys = promptForKeys(false);
    }
    if (!keys.groq && !keys.gemini) {
      setStatus('No API key saved. Tap "\uD83D\uDD11 API Keys" above to paste your Groq and/or Gemini API key.', 'error');
      return;
    }

    var subject = el.subject.value.trim();
    var chosenVal = el.lengthSelect.value;
    var plan = decideSimplePlan(topic, chosenVal);
    var targetPages = plan.pages;
    var pages = [];
    var modeUsed = '';
    var scopeNote = '';

    el.generateBtn.disabled = true;
    showScope('');
    savePrefs();

    try {
      var brainTag = (keys.groq && keys.gemini) ? 'Groq + Gemini' : (keys.groq ? 'Groq' : 'Gemini');

      if (targetPages <= 5) {
        setStatus('Asking ' + brainTag + ' for ' + targetPages + ' simple, easy-to-read pages...', 'busy');
        var res = await generateDualBrainBatch(
          keys, topic, subject, targetPages,
          buildSingleBatchMessages(topic, subject, plan), 4500
        );
        modeUsed = res.modeLabel;
        pages = splitPages(res.text, targetPages);
      } else {
        var p1Count = Math.ceil((targetPages - 1) / 2);
        var remCount = targetPages - p1Count;

        setStatus('Part 1 (Pages 1–' + p1Count + ' of ' + targetPages + '): Asking ' + brainTag + ' for simple notes...', 'busy');
        var r1 = await generateDualBrainBatch(
          keys, topic, subject, p1Count,
          buildSplitBatch1Messages(topic, subject, p1Count, plan), 4500
        );
        modeUsed = r1.modeLabel;
        var pages1 = splitPages(r1.text, p1Count);
        var tail = (pages1[pages1.length - 1] || r1.text).slice(-400);

        setStatus('Part 2 (Pages ' + (p1Count + 1) + '–' + targetPages + '): Asking ' + brainTag + ' for examples & Questions/Bits...', 'busy');
        var r2 = await generateDualBrainBatch(
          keys, topic, subject, remCount,
          buildSplitBatch2Messages(topic, subject, p1Count, plan, tail), 4500
        );
        var pages2 = splitPages(r2.text, remCount);

        pages = pages1.concat(pages2).slice(0, targetPages);
      }

      scopeNote = modeUsed + ' \u00B7 ' + plan.summary;
      showScope(scopeNote);
    } catch (err) {
      el.generateBtn.disabled = false;
      setStatus('Failed: ' + friendlyError(err), 'error');
      return;
    }

    el.generateBtn.disabled = false;

    if (!pages.length) {
      setStatus('The model reply could not be read. Please tap Generate again.', 'error');
      return;
    }

    var note = {
      id: Date.now().toString(36),
      ts: Date.now(),
      topic: topic,
      subject: subject,
      count: pages.length,
      pages: pages,
      scopeNote: scopeNote,
      model: modeUsed
    };

    showNote(note);
    saveToHistory(note);
    renderHistory();

    setStatus('Done: ' + pages.length + ' simple pages ready (Page ' + pages.length + ' has Important Questions & Bits). Tap Save as A4 PDF.', 'ok');
    el.notebook.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* =====================================================
     6. SAFE MARKDOWN RENDERER
     ===================================================== */
  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inline(s) {
    var t = esc(s);
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>');
    return t;
  }

  var RE_FENCE = /^\s*```/;
  var RE_HEAD = /^\s*(#{1,4})\s+(.*?)\s*#*\s*$/;
  var RE_HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
  var RE_QUOTE = /^\s*>/;
  var RE_UL = /^\s*([-*\u2022])\s+/;
  var RE_OL = /^\s*\d+[.)]\s+/;

  function isTableSep(l) {
    return l.indexOf('|') > -1 && l.indexOf('-') > -1 &&
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  }

  function splitRow(l) {
    var t = l.trim();
    if (t.charAt(0) === '|') t = t.slice(1);
    if (t.charAt(t.length - 1) === '|') t = t.slice(0, -1);
    return t.split('|').map(function (c) { return c.trim(); });
  }

  function isBlockStart(lines, i) {
    var l = lines[i];
    if (RE_FENCE.test(l) || RE_HEAD.test(l) || RE_HR.test(l) || RE_QUOTE.test(l) ||
        RE_UL.test(l) || RE_OL.test(l)) return true;
    if (l.indexOf('|') > -1 && i + 1 < lines.length && isTableSep(lines[i + 1])) return true;
    return false;
  }

  function renderMarkdown(md, isFirstPage) {
    var lines = md.split('\n');
    var out = [];
    var i = 0;
    var m;

    while (i < lines.length) {
      var line = lines[i];

      if (/^\s*$/.test(line)) { i++; continue; }

      if (RE_FENCE.test(line)) {
        var code = [];
        i++;
        while (i < lines.length && !RE_FENCE.test(lines[i])) { code.push(lines[i]); i++; }
        i++;
        out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>');
        continue;
      }

      m = line.match(RE_HEAD);
      if (m) {
        if (isFirstPage && m[1].length === 1 && out.length === 0) {
          out.push('<h1>' + inline(m[2]) + '</h1>');
        } else {
          out.push('<p><strong>' + inline(m[2]) + ':</strong></p>');
        }
        i++;
        continue;
      }

      if (RE_HR.test(line)) { out.push('<hr>'); i++; continue; }

      if (RE_QUOTE.test(line)) {
        var q = [];
        while (i < lines.length && RE_QUOTE.test(lines[i])) {
          q.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        var qh = '';
        for (var qi = 0; qi < q.length; qi++) {
          if (q[qi].trim()) qh += '<p>' + inline(q[qi]) + '</p>';
        }
        out.push('<blockquote>' + qh + '</blockquote>');
        continue;
      }

      if (line.indexOf('|') > -1 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        var head = splitRow(line);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf('|') > -1 && !/^\s*$/.test(lines[i])) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        var th = '<table><thead><tr>';
        for (var h = 0; h < head.length; h++) th += '<th>' + inline(head[h]) + '</th>';
        th += '</tr></thead><tbody>';
        for (var r = 0; r < rows.length; r++) {
          th += '<tr>';
          for (var c = 0; c < head.length; c++) th += '<td>' + inline(rows[r][c] || '') + '</td>';
          th += '</tr>';
        }
        th += '</tbody></table>';
        out.push(th);
        continue;
      }

      if (RE_UL.test(line) || RE_OL.test(line)) {
        var ordered = RE_OL.test(line) && !RE_UL.test(line);
        var re = ordered ? RE_OL : RE_UL;
        var items = [];
        while (i < lines.length && re.test(lines[i])) {
          items.push(lines[i].replace(re, ''));
          i++;
        }
        var lh = ordered ? '<ol>' : '<ul>';
        for (var li = 0; li < items.length; li++) lh += '<li>' + inline(items[li]) + '</li>';
        lh += ordered ? '</ol>' : '</ul>';
        out.push(lh);
        continue;
      }

      var para = [line.trim()];
      i++;
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !isBlockStart(lines, i)) {
        para.push(lines[i].trim());
        i++;
      }
      out.push('<p>' + inline(para.join(' ')) + '</p>');
    }
    return out.join('');
  }

  /* =====================================================
     7. NOTEBOOK RENDERING
     ===================================================== */
  function renderNotebook(note) {
    el.pages.textContent = '';

    note.pages.forEach(function (md, idx) {
      var section = document.createElement('section');
      section.className = 'notebook-page';

      var content = document.createElement('div');
      content.className = 'page-content';
      content.innerHTML = renderMarkdown(md, idx === 0);

      section.appendChild(content);
      el.pages.appendChild(section);
    });
  }

  function showNote(note) {
    state.current = note;
    renderNotebook(note);
    if (note.scopeNote) showScope(note.scopeNote);
    el.actionBar.hidden = false;
  }

  /* =====================================================
     8. COPY + PRINT
     ===================================================== */
  function plainText(note) {
    return note.topic + (note.subject ? ' (' + note.subject + ')' : '') + '\n\n' + note.pages.join('\n\n----------\n\n');
  }

  async function copyText() {
    if (!state.current) { flash('Generate notes first.'); return; }
    var text = plainText(state.current);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        flash('Copied \u2713');
        return;
      }
      throw new Error('no clipboard');
    } catch (e) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '0';
        ta.style.left = '0';
        ta.style.fontSize = '16px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        flash(ok ? 'Copied \u2713' : 'Copy failed. Long-press the notes to select.');
      } catch (e2) {
        flash('Copy failed. Long-press the notes to select.');
      }
    }
  }

  var originalTitle = document.title;
  function restoreTitle() { document.title = originalTitle; }

  function doPrint() {
    if (!state.current) { flash('Generate notes first.'); return; }
    document.title = 'PulseNotes - ' + state.current.topic.slice(0, 60);
    window.print();
    setTimeout(restoreTitle, 1500);
  }

  /* =====================================================
     9. HISTORY (last 8)
     ===================================================== */
  function loadHistory() {
    var h = lsGetJSON(HIST_STORE, []);
    return Array.isArray(h) ? h : [];
  }

  function writeHistory(list) {
    var copy = list.slice();
    while (copy.length) {
      if (lsSet(HIST_STORE, JSON.stringify(copy))) return;
      copy.pop();
    }
    lsRemove(HIST_STORE);
  }

  function saveToHistory(note) {
    var list = loadHistory().filter(function (n) {
      return !(n.topic && n.topic.toLowerCase() === note.topic.toLowerCase() &&
               (n.subject || '') === (note.subject || ''));
    });
    list.unshift(note);
    writeHistory(list.slice(0, MAX_HISTORY));
  }

  function renderHistory() {
    var list = loadHistory();
    el.historyList.textContent = '';
    el.historyEmpty.hidden = list.length > 0;

    list.forEach(function (n) {
      var li = document.createElement('li');
      li.className = 'history-item';

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'history-open';
      btn.setAttribute('data-id', n.id);

      var title = document.createElement('span');
      title.className = 'history-title';
      title.textContent = n.topic;

      var meta = document.createElement('span');
      meta.className = 'history-meta';
      var when = '';
      try {
        when = new Date(n.ts).toLocaleString(undefined, {
          day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
        });
      } catch (e) { when = ''; }
      meta.textContent = (n.subject ? n.subject + ' \u00B7 ' : '') + n.count + ' pages \u00B7 ' + when;

      btn.appendChild(title);
      btn.appendChild(meta);
      li.appendChild(btn);
      el.historyList.appendChild(li);
    });
  }

  function openFromHistory(id) {
    var note = null;
    var list = loadHistory();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { note = list[i]; break; }
    }
    if (!note || !Array.isArray(note.pages)) return;
    el.topic.value = note.topic || '';
    el.subject.value = note.subject || '';
    showNote(note);
    setStatus('Opened saved notes (works offline).', 'ok');
    el.notebook.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function clearHistory() {
    if (!loadHistory().length) return;
    if (!window.confirm('Clear all recent notes from this browser?')) return;
    lsRemove(HIST_STORE);
    renderHistory();
  }

  /* =====================================================
     10. URL PARAMS (?groq=...&gemini=...&topic=...&subject=...)
     ===================================================== */
  function readUrlParams() {
    try {
      var url = new URL(window.location.href);
      var g = (url.searchParams.get('groq') || url.searchParams.get('key') || '').trim();
      var m = (url.searchParams.get('gemini') || '').trim();
      var t = (url.searchParams.get('topic') || '').trim();
      var s = (url.searchParams.get('subject') || '').trim();
      var changed = false;

      if (g) { lsSet(GROQ_KEY_STORE, g); url.searchParams.delete('groq'); url.searchParams.delete('key'); changed = true; }
      if (m) { lsSet(GEMINI_KEY_STORE, m); url.searchParams.delete('gemini'); changed = true; }
      if (changed) {
        window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
        updateKeyStatusUI();
      }
      if (t) el.topic.value = t.slice(0, 200);
      if (s) el.subject.value = s.slice(0, 120);
      if (t) setStatus('Topic filled from link. Tap Generate Textbook Notes.', 'ok');
    } catch (e) { /* ignore */ }
  }

  /* =====================================================
     11. WIRING
     ===================================================== */
  function onLookChange() {
    applyLook();
    savePrefs();
  }

  function init() {
    mountKeyControls();
    loadPrefs();
    readUrlParams();
    renderHistory();

    el.fontSelect.addEventListener('change', onLookChange);
    el.inkSelect.addEventListener('change', onLookChange);
    el.paperSelect.addEventListener('change', onLookChange);
    el.lengthSelect.addEventListener('change', savePrefs);

    el.noteForm.addEventListener('submit', generate);

    el.copyBtn.addEventListener('click', copyText);
    el.printBtn.addEventListener('click', doPrint);
    window.addEventListener('afterprint', restoreTitle);

    el.historyList.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.history-open') : null;
      if (btn) openFromHistory(btn.getAttribute('data-id'));
    });
    el.clearHistoryBtn.addEventListener('click', clearHistory);
  }

  init();
})();
