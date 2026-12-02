/* PulseNotes AI - docs/app.js */
/* Viswesh & Team, Dept of CSE */
(function () {
  'use strict';

  /* ---------- Constants ---------- */
  var KEY_STORE = 'pn_groq_key';
  var PREF_STORE = 'pn_prefs';
  var HIST_STORE = 'pn_history';
  var API_URL = 'https://api.groq.com/openai/v1/chat/completions';
  var MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
  var MAX_HISTORY = 8;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  /* ---------- Element map (all ids exist in index.html) ---------- */
  function $(id) { return document.getElementById(id); }
  var el = {
    apiKey: $('apiKey'),
    toggleKeyBtn: $('toggleKeyBtn'),
    saveKeyBtn: $('saveKeyBtn'),
    testKeyBtn: $('testKeyBtn'),
    clearKeyBtn: $('clearKeyBtn'),
    keyStatus: $('keyStatus'),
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

  var state = { current: null };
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
     1. API KEY
     ===================================================== */
  function refreshKeyBadge() {
    var has = !!lsGet(KEY_STORE);
    el.keyStatus.textContent = has ? 'Key saved \u2713' : 'Not saved';
    el.keyStatus.className = 'badge ' + (has ? 'badge-on' : 'badge-off');
  }

  function looksLikeKey(v) { return /^gsk_[A-Za-z0-9_\-]{10,}$/.test(v); }

  function saveKey() {
    var v = el.apiKey.value.trim();
    if (!looksLikeKey(v)) {
      setKeyMsg('That does not look like a Groq key. It should start with gsk_', 'error');
      return false;
    }
    if (!lsSet(KEY_STORE, v)) {
      setKeyMsg('Could not save. Browser storage may be blocked.', 'error');
      return false;
    }
    refreshKeyBadge();
    setKeyMsg('Key saved in this browser only.', 'ok');
    return true;
  }

  function getKey() {
    var typed = el.apiKey.value.trim();
    if (typed && looksLikeKey(typed)) {
      if (typed !== lsGet(KEY_STORE)) { lsSet(KEY_STORE, typed); refreshKeyBadge(); }
      return typed;
    }
    return lsGet(KEY_STORE) || '';
  }

  function toggleKey() {
    var hidden = el.apiKey.type === 'password';
    el.apiKey.type = hidden ? 'text' : 'password';
    el.toggleKeyBtn.textContent = hidden ? 'Hide' : 'Show';
  }

  function removeKey() {
    lsRemove(KEY_STORE);
    el.apiKey.value = '';
    refreshKeyBadge();
    setKeyMsg('Key removed from this browser.', '');
  }

  function friendlyError(err) {
    if (err && err.status === 401) return 'Invalid API key. Check it at console.groq.com/keys';
    if (err && err.status === 403) return 'Access denied for this key.';
    if (err && err.status === 429) return 'Groq rate limit reached. Wait a minute and try again.';
    return (err && err.message) ? err.message : 'Something went wrong.';
  }

  async function callGroq(key, body) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 120000);
    try {
      var res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok) {
        var msg = (data && data.error && data.error.message) ? data.error.message : ('HTTP ' + res.status);
        var err = new Error(msg);
        err.status = res.status;
        throw err;
      }
      var choice = data && data.choices && data.choices[0];
      return (choice && choice.message && choice.message.content) ? choice.message.content : '';
    } catch (e) {
      if (e && e.name === 'AbortError') {
        var t = new Error('Request timed out. Try again.');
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

  async function testKey() {
    var key = getKey();
    if (!key) {
      setKeyMsg('Paste your gsk_ key first, then tap Test.', 'error');
      return;
    }
    el.testKeyBtn.disabled = true;
    setKeyMsg('Testing key...', 'busy');
    try {
      await callGroq(key, {
        model: MODELS[1],
        messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
        temperature: 0,
        max_tokens: 64,
        reasoning_effort: 'low'
      });
      lsSet(KEY_STORE, key);
      refreshKeyBadge();
      setKeyMsg('Key works \u2713 and is saved in this browser.', 'ok');
    } catch (err) {
      setKeyMsg('Test failed: ' + friendlyError(err), 'error');
    } finally {
      el.testKeyBtn.disabled = false;
    }
  }

  /* =====================================================
     2. PREFERENCES (font, ink, paper, length, name)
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
     3. PROMPT + GENERATION
     ===================================================== */
  function buildMessages(topic, subject, count) {
    var blueprint5 = [
      'PAGE 1: Concept Overview, Intuition & Key Definitions (plain-language intuition first, then 6-8 key definitions with bold terms).',
      'PAGE 2: Core Theory, Laws & Step-by-Step Derivation (number the derivation steps; put every important formula on its own line starting with "> ").',
      'PAGE 3: 2 Detailed Worked Numerical or Code Examples (full steps with numbers; use a fenced code block for code examples).',
      'PAGE 4: Hand-Drawn Style Block Diagram (exactly one inline <svg>) followed by a Markdown Comparison Table and a 2-line caption.',
      'PAGE 5: Common Exam Mistakes, 4 Viva Q&As and a 10-Point Rapid Recap (numbered 1 to 10).'
    ];
    var blueprint3 = [
      'PAGE 1: Concept Overview, Intuition & Key Definitions (plain-language intuition first, then 6 key definitions with bold terms).',
      'PAGE 2: Core Theory, Laws & Derivation (important formulas on their own line starting with "> ") plus 1 short worked example with numbers.',
      'PAGE 3: Hand-Drawn Style Block Diagram (exactly one compact inline <svg>), a small Markdown Comparison Table, 4 common exam mistakes, 3 viva Q&As and an 8-point rapid recap.'
    ];
    var blueprint = (count === 3 ? blueprint3 : blueprint5).join('\n');
    var words = count === 3 ? '380-440' : '360-420';

    var system = [
      'You are an expert university tutor who writes exam-ready handwritten-style study notes.',
      'Be technically accurate. Every numerical example must be computed correctly, step by step.',
      'Write like a top student\'s notebook: short lines, crisp phrases, standard abbreviations.'
    ].join(' ');

    var user = [
      'Write ' + count + ' pages of notes on the topic below.',
      '',
      'TOPIC: ' + topic,
      subject ? ('SUBJECT: ' + subject) : 'SUBJECT: (not given, infer from the topic)',
      '',
      'PAGE BLUEPRINT (follow exactly):',
      blueprint,
      '',
      'LENGTH: about ' + words + ' words per page, except the diagram page which is lighter because the diagram and table take space.',
      '',
      'FORMAT RULES:',
      '- Output ONLY the notes. No introduction, no closing remarks.',
      '- Separate pages with a line containing exactly ---PAGE--- (and nothing else on that line).',
      '- Begin every page with a heading line starting with "# ". Use "## " for sub-headings.',
      '- Allowed Markdown: # headings, **bold** key terms, - bullets, 1. numbered lists, > formula lines, ``` code fences, and | tables |.',
      '- Put each important formula on its own line starting with "> ". Write formulas in plain text with unicode symbols (\u00B2, \u221A, \u222B, \u03A3, \u03C0, \u2192). Never use LaTeX or $ signs.',
      '- No emojis. No HTML anywhere except the single <svg> on the diagram page.',
      '',
      'SVG RULES (diagram page only):',
      '- One <svg viewBox="0 0 640 320"> with 4 to 7 labeled boxes joined by arrows.',
      '- Use only these elements: svg, g, line, path, rect, circle, ellipse, polygon, polyline, text, tspan.',
      '- Every shape uses stroke="#1e3a8a" stroke-width="2" fill="none". Boxes use rect with rx="6".',
      '- Draw arrowheads as two short lines. Do NOT use marker, defs, style, image, script, url(...) or any CSS.',
      '- text elements: font-size="15" text-anchor="middle", no fill attribute, and all text must stay inside the viewBox.',
      '- Do not wrap the svg in a code fence.'
    ].join('\n');

    return [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ];
  }

  function splitPages(text, count) {
    var clean = String(text || '').replace(/\r/g, '').trim();
    var parts = clean.split(/^[ \t]*-{2,}[ \t]*PAGE(?:[ \t]*\d+)?[ \t]*-{2,}[ \t]*$/im);
    var pages = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (p) pages.push(p);
    }
    return pages.slice(0, count);
  }

  async function generate(ev) {
    ev.preventDefault();
    var topic = el.topic.value.trim();
    if (!topic) {
      setStatus('Please enter a topic first.', 'error');
      el.topic.focus();
      return;
    }
    var key = getKey();
    if (!key) {
      setStatus('Add and save your Groq API key first (top of the page).', 'error');
      el.apiKey.focus();
      return;
    }

    var subject = el.subject.value.trim();
    var count = parseInt(el.lengthSelect.value, 10) === 3 ? 3 : 5;
    var messages = buildMessages(topic, subject, count);
    var text = '';
    var lastErr = null;
    var usedModel = '';

    el.generateBtn.disabled = true;
    savePrefs();

    for (var k = 0; k < MODELS.length; k++) {
      setStatus('Writing ' + count + ' pages with ' + MODELS[k] + '... this can take up to a minute.', 'busy');
      try {
        text = await callGroq(key, {
          model: MODELS[k],
          messages: messages,
          temperature: 0.35,
          max_tokens: 5800,
          reasoning_effort: 'low'
        });
        if (!text || text.trim().length < 200) throw new Error('The model returned an empty reply.');
        usedModel = MODELS[k];
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        text = '';
        if (err && (err.status === 401 || err.status === 403)) break;
      }
    }

    el.generateBtn.disabled = false;

    if (lastErr || !text) {
      setStatus('Failed: ' + friendlyError(lastErr), 'error');
      return;
    }

    var pages = splitPages(text, count);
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
      model: usedModel
    };

    showNote(note);
    saveToHistory(note);
    renderHistory();

    if (pages.length < count) {
      setStatus('Got ' + pages.length + ' of ' + count + ' pages. Tap Generate again for the full set.', 'error');
    } else {
      setStatus('Done: ' + pages.length + ' pages ready. Tap Save as A4 PDF.', 'ok');
    }
    el.notebook.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* =====================================================
     4. SAFE MARKDOWN + SVG SANITIZER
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
  var RE_SVGSLOT = /^\s*@@SVG(\d+)@@\s*$/;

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
        RE_UL.test(l) || RE_OL.test(l) || RE_SVGSLOT.test(l)) return true;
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

      m = line.match(RE_SVGSLOT);
      if (m) {
        out.push('<div data-svg-slot="' + m[1] + '"></div>');
        i++;
        continue;
      }

      m = line.match(RE_HEAD);
      if (m) {
        var lv = m[1].length;
        out.push('<h' + lv + '>' + inline(m[2]) + '</h' + lv + '>');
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

  /* --- SVG sanitizing (DOMParser + whitelist) --- */
  var ALLOWED_TAGS = {
    svg: 1, g: 1, line: 1, path: 1, rect: 1, circle: 1, ellipse: 1,
    polygon: 1, polyline: 1, text: 1, tspan: 1
  };
  var ALLOWED_ATTRS = {};
  ('viewbox width height x y x1 y1 x2 y2 cx cy r rx ry d points fill stroke stroke-width ' +
   'stroke-linecap stroke-linejoin stroke-dasharray transform text-anchor font-size ' +
   'font-weight font-style opacity fill-opacity stroke-opacity dominant-baseline dx dy xmlns')
    .split(' ').forEach(function (a) { ALLOWED_ATTRS[a] = 1; });

  function cleanAttrs(node) {
    var attrs = Array.prototype.slice.call(node.attributes);
    attrs.forEach(function (a) {
      var name = a.name.toLowerCase();
      var bad = !ALLOWED_ATTRS[name] || /javascript:|data:|<|url\(|expression\(/i.test(a.value);
      if (bad) node.removeAttribute(a.name);
    });
  }

  function cleanNode(node) {
    var kids = Array.prototype.slice.call(node.childNodes);
    kids.forEach(function (ch) {
      if (ch.nodeType === 1) {
        if (!ALLOWED_TAGS[ch.localName.toLowerCase()]) {
          node.removeChild(ch);
          return;
        }
        cleanAttrs(ch);
        cleanNode(ch);
      } else if (ch.nodeType !== 3 && ch.nodeType !== 4) {
        node.removeChild(ch);
      }
    });
  }

  function sanitizeSvg(src) {
    try {
      var s = String(src || '');
      s = s.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, '&amp;');
      if (!/<svg[^>]*\sxmlns=/i.test(s)) {
        s = s.replace(/<svg/i, '<svg xmlns="' + SVG_NS + '"');
      }
      var doc = new DOMParser().parseFromString(s, 'image/svg+xml');
      if (doc.getElementsByTagName('parsererror').length) return null;
      var root = doc.documentElement;
      if (!root || root.localName.toLowerCase() !== 'svg') return null;
      cleanAttrs(root);
      cleanNode(root);
      root.removeAttribute('width');
      root.removeAttribute('height');
      if (!root.getAttribute('viewBox')) root.setAttribute('viewBox', '0 0 640 320');
      root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      return document.importNode(root, true);
    } catch (e) {
      return null;
    }
  }

  function extractSvgs(md) {
    var svgs = [];
    var t = md.replace(/```[a-z]*\s*(<svg[\s\S]*?<\/svg>)\s*```/gi, '$1');
    t = t.replace(/<svg[\s\S]*?<\/svg>/gi, function (m) {
      svgs.push(m);
      return '\n@@SVG' + (svgs.length - 1) + '@@\n';
    });
    if (/<svg/i.test(t)) t = t.replace(/<svg[\s\S]*$/i, '(diagram was cut off)');
    return { md: t, svgs: svgs };
  }

  /* =====================================================
     5. NOTEBOOK RENDERING
     ===================================================== */
  function renderNotebook(note) {
    el.pages.textContent = '';
    var name = el.studentName.value.trim();
    var total = note.pages.length;

    note.pages.forEach(function (md, idx) {
      var ex = extractSvgs(md);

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
      content.innerHTML = renderMarkdown(ex.md);

      var slots = content.querySelectorAll('[data-svg-slot]');
      for (var s = 0; s < slots.length; s++) {
        var slot = slots[s];
        var n = parseInt(slot.getAttribute('data-svg-slot'), 10);
        var svg = sanitizeSvg(ex.svgs[n]);
        if (svg) {
          slot.parentNode.replaceChild(svg, slot);
        } else {
          slot.textContent = '(diagram could not be drawn)';
        }
      }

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
     6. COPY + PRINT
     ===================================================== */
  function plainText(note) {
    var parts = note.pages.map(function (p) {
      return p.replace(/```[a-z]*\s*<svg[\s\S]*?<\/svg>\s*```/gi, '')
              .replace(/<svg[\s\S]*?<\/svg>/gi, '[diagram]');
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
     7. HISTORY (last 8)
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
     8. URL PARAMS (?topic=...&subject=...)
     ===================================================== */
  function readUrlParams() {
    try {
      var params = new URLSearchParams(window.location.search);
      var t = (params.get('topic') || '').trim();
      var s = (params.get('subject') || '').trim();
      if (t) el.topic.value = t.slice(0, 200);
      if (s) el.subject.value = s.slice(0, 120);
      if (t) setStatus('Topic filled from the link. Tap Generate Notes.', 'ok');
    } catch (e) { /* ignore */ }
  }

  /* =====================================================
     9. WIRING
     ===================================================== */
  function onLookChange() {
    applyLook();
    savePrefs();
  }

  function init() {
    var savedKey = lsGet(KEY_STORE);
    if (savedKey) el.apiKey.value = savedKey;
    refreshKeyBadge();

    loadPrefs();
    readUrlParams();
    renderHistory();

    el.toggleKeyBtn.addEventListener('click', toggleKey);
    el.saveKeyBtn.addEventListener('click', saveKey);
    el.testKeyBtn.addEventListener('click', testKey);
    el.clearKeyBtn.addEventListener('click', removeKey);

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