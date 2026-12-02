/* PulseNotes AI - docs/app.js */
/* Viswesh & Team, Dept of CSE */
(function () {
  'use strict';

  /* ---------- Constants ---------- */
  var GROQ_STORE = 'pn_groq_key';
  var GEMINI_STORE = 'pn_gemini_key';
  var PREF_STORE = 'pn_prefs';
  var HIST_STORE = 'pn_history';
  var GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
  var GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
  var GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
  var GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
  var MAX_HISTORY = 8;
  var KEY_ICON = '\uD83D\uDD11';

  /* ---------- Element map (all ids exist in index.html) ---------- */
  function $(id) { return document.getElementById(id); }
  var el = {
    keysBtn: $('keysBtn'),
    keysStatus: $('keysStatus'),
    keyMsg: $('keyMsg'),
    noteForm: $('noteForm'),
    topic: $('topic'),
    subject: $('subject'),
    studentName: $('studentName'),
    lengthSelect: $('lengthSelect'),
    fontSelect: $('fontSelect'),
    inkSelect: $('inkSelect'),
    paperSelect: $('paperSelect'),
    generateBtn: $('generateBtn'),
    statusMsg: $('statusMsg'),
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

  var state = { current: null, busy: false };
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
  function setKeyMsg(text, type) { setMsg(el.keyMsg, 'hint', text, type); }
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
     1. API KEYS (localStorage only, never in source)
     ===================================================== */
  function looksGroq(v) { return /^gsk_[A-Za-z0-9_\-]{10,}$/.test(v); }
  function looksGemini(v) { return !looksGroq(v) && /^[A-Za-z0-9_\-.]{20,}$/.test(v); }

  function getKeys() {
    return { groq: lsGet(GROQ_STORE) || '', gemini: lsGet(GEMINI_STORE) || '' };
  }

  function refreshKeys() {
    var k = getKeys();
    var label = 'No keys';
    if (k.groq && k.gemini) label = 'Groq + Gemini \u2713';
    else if (k.groq) label = 'Groq \u2713';
    else if (k.gemini) label = 'Gemini \u2713';
    el.keysStatus.textContent = label;
    el.keysStatus.className = 'badge ' + ((k.groq || k.gemini) ? 'badge-on' : 'badge-off');
  }

  function promptForKey(label, store, validate, hint) {
    var cur = lsGet(store);
    var msg = label + ' API key (' + hint + ')\n' +
      (cur ? 'A key is already saved. Leave empty to keep it, or type CLEAR to remove it.'
           : 'Leave empty to skip.');
    var v = window.prompt(msg, '');
    if (v === null) return 'cancel';
    v = v.trim();
    if (!v) return 'keep';
    if (v.toUpperCase() === 'CLEAR') { lsRemove(store); return 'cleared'; }
    if (!validate(v)) return 'invalid';
    if (!lsSet(store, v)) return 'invalid';
    return 'saved';
  }

  function manageKeys() {
    var g = promptForKey('Groq', GROQ_STORE, looksGroq, 'starts with gsk_');
    var m = 'cancel';
    if (g !== 'cancel') {
      m = promptForKey('Gemini', GEMINI_STORE, looksGemini, 'from Google AI Studio');
    }
    refreshKeys();
    var k = getKeys();
    if (g === 'invalid' || m === 'invalid') {
      setKeyMsg('One key did not look right and was not saved. Please try again.', 'error');
    } else if (k.groq && k.gemini) {
      setKeyMsg('Both keys saved. Dual-brain mode is on: two AIs write, then one clean set of notes is made.', 'ok');
    } else if (k.groq || k.gemini) {
      setKeyMsg('One key saved. Add the other one later to turn on dual-brain mode.', 'ok');
    } else {
      setKeyMsg('No key saved. Tap ' + KEY_ICON + ' API Keys to add one.', '');
    }
  }

  function promptAnyKey() {
    var v = window.prompt('Paste your Groq key (gsk_...) or your Gemini key. It is saved only in this browser. You can add the second key later with the ' + KEY_ICON + ' API Keys button.', '');
    if (!v) return false;
    v = v.trim();
    if (looksGroq(v)) {
      lsSet(GROQ_STORE, v);
    } else if (looksGemini(v)) {
      lsSet(GEMINI_STORE, v);
    } else {
      setKeyMsg('That does not look like a valid key.', 'error');
      return false;
    }
    refreshKeys();
    setKeyMsg('Key saved in this browser only.', 'ok');
    return true;
  }

  /* =====================================================
     2. NETWORK + ERRORS
     ===================================================== */
  function makeErr(msg, status) {
    var e = new Error(msg);
    e.status = status;
    return e;
  }

  function isKeyError(e) {
    if (!e) return false;
    if (e.status === 401) return true;
    return /api key not valid|invalid api key|api_key_invalid|incorrect api key/i.test(String(e.message || ''));
  }

  function friendlyError(err) {
    if (!err) return 'Something went wrong.';
    if (isKeyError(err)) return 'API key rejected. Tap ' + KEY_ICON + ' API Keys and check it.';
    if (err.status === 429) return 'Rate limit reached. Wait a minute and try again.';
    return err.message || 'Something went wrong.';
  }

  async function postJson(url, headers, body, timeoutMs) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 150000);
    try {
      var res = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok) {
        var msg = (data && data.error && data.error.message) ? data.error.message : ('HTTP ' + res.status);
        throw makeErr(msg, res.status);
      }
      return data;
    } catch (e) {
      if (e && e.name === 'AbortError') throw makeErr('Request timed out.', 0);
      if (e && typeof e.status === 'undefined') throw makeErr('Network error. Check your internet connection.', 0);
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  async function runGroq(key, system, user, maxTokens) {
    var lastErr = null;
    for (var i = 0; i < GROQ_MODELS.length; i++) {
      try {
        var data = await postJson(GROQ_URL, {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + key
        }, {
          model: GROQ_MODELS[i],
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user }
          ],
          temperature: 0.35,
          max_tokens: maxTokens,
          reasoning_effort: 'low'
        });
        var ch = data && data.choices && data.choices[0];
        var text = (ch && ch.message && ch.message.content) ? ch.message.content : '';
        if (!text || text.trim().length < 150) throw makeErr('The AI returned an empty reply.', 0);
        return text;
      } catch (e) {
        lastErr = e;
        if (isKeyError(e)) break;
      }
    }
    throw lastErr || makeErr('No reply from the AI.', 0);
  }

  async function runGemini(key, system, user, maxTokens) {
    var lastErr = null;
    for (var i = 0; i < GEMINI_MODELS.length; i++) {
      try {
        var data = await postJson(GEMINI_BASE + GEMINI_MODELS[i] + ':generateContent', {
          'Content-Type': 'application/json',
          'x-goog-api-key': key
        }, {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: maxTokens,
            thinkingConfig: { thinkingBudget: 0 }
          }
        });
        var cand = data && data.candidates && data.candidates[0];
        var parts = (cand && cand.content && cand.content.parts) ? cand.content.parts : [];
        var text = parts.map(function (p) { return (p && !p.thought && p.text) ? p.text : ''; }).join('');
        if (!text || text.trim().length < 150) throw makeErr('The AI returned an empty reply.', 0);
        return text;
      } catch (e) {
        lastErr = e;
        if (isKeyError(e)) break;
      }
    }
    throw lastErr || makeErr('No reply from the AI.', 0);
  }

  /* =====================================================
     3. PREFERENCES (font, ink, paper, length, name)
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
      length: el.lengthSelect.value,
      student: el.studentName.value.trim()
    }));
  }

  function loadPrefs() {
    var p = lsGetJSON(PREF_STORE, {});
    if (p.font) setSelect(el.fontSelect, p.font);
    if (p.ink) setSelect(el.inkSelect, p.ink);
    if (p.paper) setSelect(el.paperSelect, p.paper);
    if (p.length) setSelect(el.lengthSelect, String(p.length));
    if (p.student) el.studentName.value = p.student;
    applyLook();
    syncSampleHeader();
  }

  function syncSampleHeader() {
    var heads = el.pages.querySelectorAll('.ph-name');
    var name = el.studentName.value.trim();
    for (var i = 0; i < heads.length; i++) {
      heads[i].textContent = name || (state.current ? '' : 'Your Name / Roll No');
    }
  }

  /* =====================================================
     4. PROMPTS
     ===================================================== */
  function buildSystem() {
    return 'You are an expert tutor who writes simple, exam-ready study notes like a top student. ' +
      'Use plain, beginner-friendly English. Be technically accurate: every formula and every numerical example must be correct, step by step. ' +
      'Never mention being an AI.';
  }

  function buildJudgeSystem() {
    return 'You are a strict senior examiner and expert tutor. You merge two sets of notes on the same topic into ONE accurate, simple set of notes. ' +
      'You never mention that there were two sets, drafts, versions, AI tools, Groq or Gemini.';
  }

  function pagesText(spec) {
    return spec.minPages === spec.maxPages
      ? (spec.minPages + ' pages')
      : (spec.minPages + ' or ' + spec.maxPages + ' pages (use ' + spec.minPages + ' for a small topic, ' + spec.maxPages + ' for a bigger one)');
  }

  function formatRules(spec) {
    return [
      'FORMAT RULES (follow strictly):',
      '- Output ONLY the notes. No introduction, no closing remarks, no mention of AI or models.',
      '- Use simple, plain, beginner-friendly English. Short paragraphs of 2 to 4 lines and clean bullet points starting with "- ". Avoid heavy jargon and long derivations; explain any technical word in simple terms.',
      '- Write about 180 to 230 words per content page so each page fits one A4 notebook page.',
      '- Separate pages with a line containing exactly ---PAGE--- (nothing else on that line). Do not put it before the first page or after the last page.',
      spec.first
        ? '- Line 1 of page 1 must be a "# " title with the topic name (short and clean). No other "#" line anywhere.'
        : '- Do NOT write any "#" heading and do not repeat a title.',
      '- Never use "##" or "###" headings, numbered section titles such as "1. Introduction", or a "Conclusion" heading. Never write page numbers such as "Page 1" or "1/4".',
      '- Start each section with a bold inline label on its own line: **Definition:**, **Simple Explanation:**, **Key Points:**, **Example 1:**, **Important Formula:** (use the ones that fit; similar short labels like **Remember:** are fine).',
      '- Put each key formula on its own line starting with "> " in plain text using Unicode symbols (\u00B2, \u221A, \u222B, \u03A3, \u03C0, \u2192). Never use LaTeX or $ signs.',
      '- Do NOT create <svg> diagrams, graphs, charts or any HTML. No emojis.',
      '- Add ONE small 2-column comparison table (Markdown | format, maximum 4 or 5 short rows) ONLY if the topic compares two things (for example "vs" or "difference between"). Otherwise use no tables.',
      '- For programming topics only, include one short beginner-friendly code snippet (maximum 10 lines) in a ``` fenced block.'
    ];
  }

  function examRules() {
    return [
      'LAST PAGE RULE (strict): the very last page is the exam page. It has ZERO theory paragraphs and ONLY these four sections, each starting with its bold label on its own line, in this order:',
      '**Important Short Answer Questions:** then exactly 5 short questions, numbered 1 to 5, one line each.',
      '**Important Long / Essay Questions:** then exactly 4 university-style essay questions, numbered 1 to 4.',
      '**Exam Bits (MCQs & Fill in the Blanks):** then exactly 8 objective bits numbered 1 to 8, mixing 4-option MCQs (write the options inline as (a) ... (b) ... (c) ... (d) ... on the same line) and fill-in-the-blanks (use ______).',
      '**Bits Answer Key:** then ONE compact line with the answers 1 to 8, for example: 1-b, 2-c, 3-heap, 4-a, ...',
      'Keep every question short so the whole exam page fits on ONE A4 page.'
    ];
  }

  function structureText(spec) {
    var tail = spec.last
      ? 'The LAST page is the exam page; every page before it is a content page.'
      : 'Every page in this part is a content page. Do NOT write the exam page yet.';
    if (spec.first && spec.last) {
      return 'STRUCTURE: Start with **Definition:**, **Simple Explanation:** and **Key Points:**, then core ideas, types or steps and important formulas, then 1 or 2 simple worked examples (**Example 1:**, **Example 2:**) and a few quick memory tips. ' + tail;
    }
    if (spec.first) {
      return 'STRUCTURE: This part is the theory part: **Definition:**, **Simple Explanation:**, **Key Points:**, core ideas, types or steps and important formulas. Do NOT write the worked examples or the exam page yet. ' + tail;
    }
    return 'STRUCTURE: Continue the notes with simple worked examples (**Example 1:**, **Example 2:** and so on), real-life uses, common mistakes and quick memory tips. ' + tail;
  }

  function continuityText(spec) {
    if (spec.first || !spec.tail) return [];
    return [
      '',
      'CONTINUITY: These pages continue notes that are already written. Here is the end of the previous pages. Do NOT repeat anything from it, do NOT write a title, and continue smoothly from this point:',
      '"""',
      spec.tail,
      '"""'
    ];
  }

  function buildDraftPrompt(spec) {
    var L = [];
    L.push('Write exactly ' + pagesText(spec) + ' of study notes' +
      (spec.partCount > 1 ? ' (this is part ' + spec.partNo + ' of ' + spec.partCount + ' of one longer set of notes)' : '') + '.');
    L.push('');
    L.push('TOPIC: ' + spec.topic);
    L.push('SUBJECT: ' + (spec.subject || '(not given, infer it from the topic)'));
    L = L.concat(continuityText(spec));
    L.push('');
    L.push(structureText(spec));
    L.push('');
    L = L.concat(formatRules(spec));
    if (spec.last) { L.push(''); L = L.concat(examRules()); }
    return L.join('\n');
  }

  function buildJudgePrompt(spec, drafts) {
    var L = [];
    L.push('Below are two independently written sets of notes on the same topic. Produce ONE final set of notes.');
    L.push('');
    L.push('YOUR TASKS:');
    L.push('1. Check every fact, formula and calculation. Fix any mistake.');
    L.push('2. Keep the clearest, simplest explanations and the best examples from both sets. Remove repetition.');
    L.push('3. Output ONE single unified set of notes in the exact format below. Never show the two sets side by side. Never mention that there were two sets, drafts, versions, AI tools, Groq or Gemini.');
    L.push('4. The final output must contain exactly ' + pagesText(spec) + '.');
    L.push('');
    L.push('TOPIC: ' + spec.topic);
    L.push('SUBJECT: ' + (spec.subject || '(not given, infer it from the topic)'));
    L = L.concat(continuityText(spec));
    L.push('');
    L.push(structureText(spec));
    L.push('');
    L = L.concat(formatRules(spec));
    if (spec.last) { L.push(''); L = L.concat(examRules()); }
    L.push('');
    for (var i = 0; i < drafts.length; i++) {
      L.push('=== NOTES SET ' + (i + 1) + ' START ===');
      L.push(drafts[i].text);
      L.push('=== NOTES SET ' + (i + 1) + ' END ===');
      L.push('');
    }
    L.push('Now output ONLY the final merged notes.');
    return L.join('\n');
  }

  /* =====================================================
     5. TEXT CLEANING + PAGE SPLITTING
     ===================================================== */
  function stripHtml(s) {
    return String(s || '')
      .replace(/<svg[\s\S]*?<\/svg>/gi, '')
      .replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1>/gi, '')
      .replace(/<svg[\s\S]*$/i, '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/?(?:svg|g|path|rect|circle|ellipse|line|polygon|polyline|text|tspan|defs|marker|script|style|iframe|object|embed|img|a|div|span|p|b|i|u|em|strong|sub|sup|table|thead|tbody|tr|td|th|ul|ol|li|html|head|body|h[1-6])\b[^>]*>/gi, '');
  }

  function splitPages(text) {
    var clean = stripHtml(text).replace(/\r/g, '').trim();
    if (/^```(?:markdown|md|text)?\s*\n/i.test(clean) && /\n```\s*$/.test(clean)) {
      clean = clean.replace(/^```(?:markdown|md|text)?\s*\n/i, '').replace(/\n```\s*$/, '');
    }
    var parts = clean.split(/^[ \t]*-{2,}[ \t]*PAGE(?:[ \t]*\d+)?[ \t]*-{2,}[ \t]*$/im);
    var pages = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (p) pages.push(p);
    }
    return pages;
  }

  function fitPages(pages, spec) {
    if (pages.length > spec.maxPages) {
      if (spec.last) pages = pages.slice(0, spec.maxPages - 1).concat(pages[pages.length - 1]);
      else pages = pages.slice(0, spec.maxPages);
    }
    return pages;
  }

  function bestDraft(drafts) {
    var best = drafts[0];
    var bestN = splitPages(best.text).length;
    for (var i = 1; i < drafts.length; i++) {
      var n = splitPages(drafts[i].text).length;
      if (n > bestN) { best = drafts[i]; bestN = n; }
    }
    return best;
  }

  function tailOf(pages) {
    var t = pages.join('\n').replace(/\s+$/, '');
    if (t.length > 1400) {
      t = t.slice(-1400);
      var nl = t.indexOf('\n');
      if (nl > -1 && nl < 300) t = t.slice(nl + 1);
    }
    return t;
  }

  var RE_FENCE = /^\s*```/;
  var RE_HEAD = /^\s*(#{1,6})\s+(.*?)\s*#*\s*$/;
  var RE_HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
  var RE_QUOTE = /^\s*>/;
  var RE_UL = /^\s*([-*\u2022])\s+/;
  var RE_OL = /^\s*\d+[.)]\s+/;
  var RE_PAGENUM = /^(?:\*\*)?\(?\s*(?:page\s*\d+(?:\s*(?:\/|of)\s*\d+)?|\d+\s*\/\s*\d+|-\s*\d+\s*-)\s*\)?(?:\*\*)?$/i;

  function normalizePage(md, idx, topic) {
    var lines = String(md).replace(/\r/g, '').split('\n');
    var out = [];
    var titleDone = false;
    var inCode = false;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (RE_FENCE.test(line)) { inCode = !inCode; out.push(line); continue; }
      if (inCode) { out.push(line); continue; }
      var t = line.trim();
      if (RE_PAGENUM.test(t)) continue;
      if (RE_HR.test(line)) continue;
      var m = line.match(RE_HEAD);
      if (m) {
        var text = m[2].replace(/\*\*/g, '').trim();
        if (!text) continue;
        if (idx === 0 && !titleDone) {
          out.push('# ' + text);
          titleDone = true;
        } else {
          out.push('**' + text.replace(/[:\uFF1A]\s*$/, '') + ':**');
        }
        continue;
      }
      out.push(line);
    }
    if (idx === 0 && !titleDone) out.unshift('# ' + topic);
    return out.join('\n').trim();
  }

  /* =====================================================
     6. DUAL-BRAIN GENERATION
     ===================================================== */
  async function runJudge(keys, system, user) {
    var lastErr = null;
    var order = [];
    if (keys.groq) order.push('groq');
    if (keys.gemini) order.push('gemini');
    for (var i = 0; i < order.length; i++) {
      try {
        var text = order[i] === 'groq'
          ? await runGroq(keys.groq, system, user, 6500)
          : await runGemini(keys.gemini, system, user, 8192);
        if (text && text.trim().length > 150) return text;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || makeErr('Merging failed.', 0);
  }

  async function writeBatch(keys, spec, info) {
    var prefix = spec.partCount > 1 ? ('Part ' + spec.partNo + ' of ' + spec.partCount + ': ') : '';
    var dual = !!(keys.groq && keys.gemini);
    setStatus(prefix + (dual ? 'two AI brains are writing your notes... this can take a minute or two.' : 'writing your notes... this can take a minute.'), 'busy');

    var system = buildSystem();
    var user = buildDraftPrompt(spec);
    var names = [];
    var jobs = [];
    if (keys.groq) { names.push('Groq'); jobs.push(runGroq(keys.groq, system, user, 5800)); }
    if (keys.gemini) { names.push('Gemini'); jobs.push(runGemini(keys.gemini, system, user, 8192)); }

    var results = await Promise.allSettled(jobs);
    var drafts = [];
    var firstErr = null;
    results.forEach(function (r, i) {
      if (r.status === 'fulfilled') {
        drafts.push({ name: names[i], text: r.value });
      } else {
        info.failed[names[i]] = true;
        if (isKeyError(r.reason)) info.badKey[names[i]] = true;
        if (!firstErr) firstErr = r.reason;
      }
    });

    if (!drafts.length) throw firstErr || makeErr('No reply from the AI.', 0);
    if (drafts.length === 1) return drafts[0].text;

    setStatus(prefix + 'checking facts and merging into one clean set...', 'busy');
    try {
      var judged = await runJudge(keys, buildJudgeSystem(), buildJudgePrompt(spec, drafts));
      var judgedPages = splitPages(judged).length;
      var best = bestDraft(drafts);
      if (judgedPages < spec.minPages && splitPages(best.text).length >= spec.minPages) return best.text;
      return judged;
    } catch (e) {
      return bestDraft(drafts).text;
    }
  }

  function makePlan(val) {
    if (val === 'auto') return { min: 3, max: 4, batches: [{ min: 3, max: 4 }] };
    var n = parseInt(val, 10);
    if (!(n >= 3)) n = 3;
    if (n > 10) n = 10;
    if (n <= 5) return { min: n, max: n, batches: [{ min: n, max: n }] };
    var p1 = Math.ceil(n / 2);
    var p2 = n - p1;
    return { min: n, max: n, batches: [{ min: p1, max: p1 }, { min: p2, max: p2 }] };
  }

  async function buildAllPages(keys, plan, topic, subject, info) {
    var all = [];
    for (var b = 0; b < plan.batches.length; b++) {
      var spec = {
        topic: topic,
        subject: subject,
        partNo: b + 1,
        partCount: plan.batches.length,
        first: b === 0,
        last: b === plan.batches.length - 1,
        minPages: plan.batches[b].min,
        maxPages: plan.batches[b].max,
        tail: b > 0 ? tailOf(all) : ''
      };
      var text = await writeBatch(keys, spec, info);
      var pages = fitPages(splitPages(text), spec);
      if (!pages.length) throw makeErr('The AI reply could not be read. Please tap Generate again.', 0);
      all = all.concat(pages);
    }
    return all;
  }

  async function generate(ev) {
    ev.preventDefault();
    if (state.busy) return;

    var topic = el.topic.value.trim();
    if (!topic) {
      setStatus('Please enter a topic first.', 'error');
      el.topic.focus();
      return;
    }

    var keys = getKeys();
    if (!keys.groq && !keys.gemini) {
      promptAnyKey();
      keys = getKeys();
      if (!keys.groq && !keys.gemini) {
        setStatus('Add an API key first: tap ' + KEY_ICON + ' API Keys.', 'error');
        return;
      }
    }

    var subject = el.subject.value.trim();
    var plan = makePlan(el.lengthSelect.value);
    var info = { failed: {}, badKey: {} };

    state.busy = true;
    el.generateBtn.disabled = true;
    savePrefs();

    var pages = [];
    var err = null;
    try {
      pages = await buildAllPages(keys, plan, topic, subject, info);
    } catch (e) {
      err = e;
    }

    state.busy = false;
    el.generateBtn.disabled = false;

    var bad = [];
    if (info.badKey.Groq) bad.push('Groq');
    if (info.badKey.Gemini) bad.push('Gemini');
    if (bad.length) {
      setKeyMsg('Your ' + bad.join(' and ') + ' key was rejected. Tap ' + KEY_ICON + ' API Keys to update it.', 'error');
    }

    if (err || !pages.length) {
      setStatus('Failed: ' + friendlyError(err), 'error');
      return;
    }

    pages = pages.map(function (p, i) { return normalizePage(p, i, topic); });

    var note = {
      id: Date.now().toString(36),
      ts: Date.now(),
      topic: topic,
      subject: subject,
      count: pages.length,
      pages: pages
    };

    showNote(note);
    saveToHistory(note);
    renderHistory();

    var problems = [];
    if (pages.length < plan.min) problems.push('Got ' + pages.length + ' of ' + plan.min + ' pages.');
    if (!/Bits Answer Key/i.test(pages[pages.length - 1])) problems.push('The last exam page may be incomplete.');

    var failedNames = [];
    if (info.failed.Groq) failedNames.push('Groq');
    if (info.failed.Gemini) failedNames.push('Gemini');
    var extra = failedNames.length ? (' (' + failedNames.join(' & ') + ' was unavailable, so the other AI handled it.)') : '';

    if (problems.length) {
      setStatus(problems.join(' ') + ' Tap Generate again if needed.' + extra, 'error');
    } else {
      setStatus('Done: ' + pages.length + ' pages ready. Tap Save as A4 PDF.' + extra, 'ok');
    }
    el.notebook.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* =====================================================
     7. SAFE MARKDOWN RENDERING (everything is escaped)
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
    t = t.replace(/(^|[^*\w])\*([A-Za-z][^*]*?)\*/g, '$1<em>$2</em>');
    return t;
  }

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

  function renderMarkdown(md) {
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
        var lv = Math.min(m[1].length, 4);
        out.push('<h' + lv + '>' + inline(m[2]) + '</h' + lv + '>');
        i++;
        continue;
      }

      if (RE_HR.test(line)) { i++; continue; }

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
      var ptext = para.join(' ');
      var isLabel = /^\*\*[^*]+:\*\*/.test(ptext) &&
        !/^\*\*(?:Important (?:Short|Long)|Exam Bits|Bits Answer)/i.test(ptext);
      if (isLabel && out.length && out[out.length - 1].indexOf('<h1>') !== 0) out.push('<hr>');
      out.push('<p>' + inline(ptext) + '</p>');
    }
    return out.join('');
  }

  /* =====================================================
     8. NOTEBOOK RENDERING
     ===================================================== */
  function renderNotebook(note) {
    el.pages.textContent = '';
    var name = el.studentName.value.trim();
    var total = note.pages.length;

    note.pages.forEach(function (md, idx) {
      var section = document.createElement('section');
      section.className = 'notebook-page';

      var head = document.createElement('div');
      head.className = 'page-head';
      var phName = document.createElement('span');
      phName.className = 'ph-name';
      phName.textContent = name;
      var phSubject = document.createElement('span');
      phSubject.className = 'ph-subject';
      phSubject.textContent = note.subject || note.topic;
      head.appendChild(phName);
      head.appendChild(phSubject);

      var content = document.createElement('div');
      content.className = 'page-content';
      content.innerHTML = renderMarkdown(stripHtml(md));

      var num = document.createElement('div');
      num.className = 'page-num';
      num.textContent = 'Page ' + (idx + 1) + ' / ' + total;

      section.appendChild(head);
      section.appendChild(content);
      section.appendChild(num);
      el.pages.appendChild(section);
    });
  }

  function showNote(note) {
    state.current = note;
    renderNotebook(note);
    el.actionBar.hidden = false;
  }

  /* =====================================================
     9. COPY + PRINT
     ===================================================== */
  function plainText(note) {
    var parts = note.pages.map(function (p) {
      return stripHtml(p)
        .replace(/\*\*/g, '')
        .replace(/^#\s+/gm, '')
        .replace(/^>\s?/gm, '');
    });
    return note.topic + (note.subject ? ' (' + note.subject + ')' : '') + '\n\n' + parts.join('\n\n----------\n\n');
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
     10. HISTORY (last 8)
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
     11. URL PARAMS (?groq=&gemini=&topic=&subject=)
     ===================================================== */
  function readUrlParams() {
    try {
      var params = new URLSearchParams(window.location.search);
      var g = (params.get('groq') || '').trim();
      var m = (params.get('gemini') || '').trim();
      var t = (params.get('topic') || '').trim();
      var s = (params.get('subject') || '').trim();
      var hadKey = params.has('groq') || params.has('gemini');

      if (g && looksGroq(g)) lsSet(GROQ_STORE, g);
      if (m && looksGemini(m)) lsSet(GEMINI_STORE, m);
      if (t) el.topic.value = t.slice(0, 200);
      if (s) el.subject.value = s.slice(0, 120);

      if (hadKey) {
        params.delete('groq');
        params.delete('gemini');
        var qs = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
        setKeyMsg('Key saved from the link and removed from the address bar.', 'ok');
      }
      if (t) setStatus('Topic filled from the link. Tap Generate Notes.', 'ok');
    } catch (e) { /* ignore */ }
  }

  /* =====================================================
     12. WIRING
     ===================================================== */
  function onLookChange() {
    applyLook();
    savePrefs();
  }

  function init() {
    loadPrefs();
    readUrlParams();
    refreshKeys();
    renderHistory();

    el.keysBtn.addEventListener('click', manageKeys);

    el.fontSelect.addEventListener('change', onLookChange);
    el.inkSelect.addEventListener('change', onLookChange);
    el.paperSelect.addEventListener('change', onLookChange);
    el.lengthSelect.addEventListener('change', savePrefs);

    el.studentName.addEventListener('input', function () {
      savePrefs();
      syncSampleHeader();
    });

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