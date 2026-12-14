/*!
 * LeavePlan — 화면 로직
 * 의존성 없음. engine.js(LeaveEngine), i18n.js(I18N) 뒤에 로드한다.
 */
(function () {
  'use strict';

  var E = window.LeaveEngine;
  var DICT = window.I18N;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var DEFAULTS = {
    tab: 'single',
    lang: 'ko',
    theme: 'auto',
    single: { wage: 300, months: 12, prior: 0, single: false },
    couple: { momWage: 300, momMonths: 6, momPrior: 0, dadWage: 400, dadMonths: 6, dadPrior: 0, total: 12 },
    reduce: { wage: 300, before: 40, after: 30, company: '' },
    plan: {
      momWage: 300, momLeave: 12, momPrior: 0, momReduce: 6, momAfter: 30,
      dadWage: 400, dadLeave: 0, dadPrior: 0, momStart: 1, dadStart: 7
    }
  };

  var state = clone(DEFAULTS);

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function t(key) {
    var d = DICT[state.lang] || DICT.ko;
    return d[key] !== undefined ? d[key] : (DICT.ko[key] !== undefined ? DICT.ko[key] : key);
  }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  // {name} 자리에 값을 넣어 문장을 만든다.
  function tf(key, vars) {
    var s = t(key);
    Object.keys(vars || {}).forEach(function (k) {
      s = s.split('{' + k + '}').join(String(vars[k]));
    });
    return s;
  }
  function priorBadge(prior, cumStart, cumEnd) {
    return tf('prior.badge', { n: prior, a: cumStart, b: cumEnd });
  }
  function monthCellLabel(row) {
    var cum = row.cumMonth || row.month;
    if (cum === row.month) return esc(String(row.month));
    return esc(tf('table.cumOnly', { cum: cum })) + ' <span class="month-note">' +
      esc(tf('table.thisOnly', { cur: row.month })) + '</span>';
  }

  /* ── 방문 통계 (GA4) ────────────────────────────────
     입력값(임금·개월)은 절대 보내지 않는다. 어떤 화면을 열었고
     어떤 버튼을 눌렀는지 같은 분류값만 보낸다. */
  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (err) {}
  }

  var calcTimer = null;
  function trackCalc(via) {
    if (calcTimer) clearTimeout(calcTimer);
    calcTimer = setTimeout(function () {
      track('calc_run', { tab: state.tab, via: via || 'input' });
    }, 1500);
  }

  /* ── 숫자 표기 ─────────────────────────────────────── */

  function group(n) { return E.group(n); }

  function money(won) {
    var n = Math.round(won);
    if (state.lang === 'en') return '₩' + group(n);
    return group(n) + '원';
  }
  function manText(won, digits) {
    var d = digits === undefined ? 1 : digits;
    var v = won / 10000;
    var r = Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
    if (state.lang === 'en') {
      // 영어: ₩ + 백만 단위
      var m = won / 1000000;
      var mm = Math.round(m * 10) / 10;
      return '₩' + (mm % 1 === 0 ? group(mm) : mm.toFixed(1)) + 'M';
    }
    return E.formatMan(won, d);
  }
  function manUnit() { return state.lang === 'en' ? '' : '만 원'; }
  function pct(v, digits) {
    var d = digits === undefined ? 0 : digits;
    return (v * 100).toFixed(d).replace(/\.0$/, '') + '%';
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ── i18n 적용 ─────────────────────────────────────── */

  function applyI18n() {
    var lang = state.lang;
    document.documentElement.lang = lang;
    $$('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      var d = DICT[lang] || {};
      var v = d[key] !== undefined ? d[key] : DICT.ko[key];
      if (v !== undefined) el.textContent = v;
    });
    $$('[data-i18n-aria]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-aria');
      var d = DICT[lang] || {};
      var v = d[key] !== undefined ? d[key] : DICT.ko[key];
      if (v !== undefined) el.setAttribute('aria-label', v);
    });
    var guideKo = $('#guide-ko'), guideEn = $('#guide-en');
    if (guideKo) guideKo.hidden = lang !== 'ko';
    if (guideEn) guideEn.hidden = lang !== 'en';
    var faqKo = $('#faq-ko'), faqEn = $('#faq-en');
    if (faqKo) faqKo.hidden = lang !== 'ko';
    if (faqEn) faqEn.hidden = lang !== 'en';
    var langBtn = $('#lang-toggle');
    if (langBtn) {
      langBtn.textContent = lang === 'ko' ? 'EN' : '한국어';
      langBtn.setAttribute('aria-label', lang === 'ko' ? 'Switch to English' : '한국어로 보기');
    }
    var themeBtn = $('#theme-toggle');
    if (themeBtn) {
      themeBtn.setAttribute('aria-label', t('nav.theme'));
      themeBtn.title = t('nav.theme');
      themeBtn.textContent = state.theme === 'dark' ? '☾' : (state.theme === 'light' ? '☀' : '◐');
    }
    // 금액 입력 단위(만 원) 등 폼 내 단위 스팬
    $$('.input-suffix[data-i18n="common.man"]').forEach(function (el) {
      el.textContent = lang === 'ko' ? '만 원' : '×10k';
    });
  }

  /* ── 폼 ↔ 상태 ─────────────────────────────────────── */

  function readForms() {
    state.single = {
      wage: num($('#s-wage').value),
      months: num($('#s-months').value),
      prior: num($('#s-prior').value),
      single: $('#s-single').checked
    };
    state.couple = {
      momWage: num($('#c-mom-wage').value),
      momMonths: num($('#c-mom-months').value),
      momPrior: num($('#c-mom-prior').value),
      dadWage: num($('#c-dad-wage').value),
      dadMonths: num($('#c-dad-months').value),
      dadPrior: num($('#c-dad-prior').value),
      total: num($('#c-total-months').value)
    };
    state.reduce = {
      wage: num($('#r-wage').value),
      before: num($('#r-before').value),
      after: num($('#r-after').value),
      company: $('#r-company').value === '' ? '' : num($('#r-company').value)
    };
    state.plan = {
      momWage: num($('#p-mom-wage').value),
      momLeave: num($('#p-mom-leave').value),
      momPrior: num($('#p-mom-prior').value),
      momReduce: num($('#p-mom-reduce').value),
      momAfter: num($('#p-mom-after').value),
      dadWage: num($('#p-dad-wage').value),
      dadLeave: num($('#p-dad-leave').value),
      dadPrior: num($('#p-dad-prior').value),
      momStart: num($('#p-mom-start').value),
      dadStart: num($('#p-dad-start').value)
    };
  }

  function writeForms() {
    $('#s-wage').value = state.single.wage;
    $('#s-months').value = state.single.months;
    $('#s-prior').value = state.single.prior;
    $('#s-single').checked = !!state.single.single;

    $('#c-mom-wage').value = state.couple.momWage;
    $('#c-mom-months').value = state.couple.momMonths;
    $('#c-mom-prior').value = state.couple.momPrior;
    $('#c-dad-wage').value = state.couple.dadWage;
    $('#c-dad-months').value = state.couple.dadMonths;
    $('#c-dad-prior').value = state.couple.dadPrior;
    $('#c-total-months').value = state.couple.total;

    $('#r-wage').value = state.reduce.wage;
    $('#r-before').value = state.reduce.before;
    $('#r-after').value = state.reduce.after;
    $('#r-company').value = state.reduce.company;

    $('#p-mom-wage').value = state.plan.momWage;
    $('#p-mom-leave').value = state.plan.momLeave;
    $('#p-mom-prior').value = state.plan.momPrior;
    $('#p-mom-reduce').value = state.plan.momReduce;
    $('#p-mom-after').value = state.plan.momAfter;
    $('#p-dad-wage').value = state.plan.dadWage;
    $('#p-dad-leave').value = state.plan.dadLeave;
    $('#p-dad-prior').value = state.plan.dadPrior;
    $('#p-mom-start').value = state.plan.momStart;
    $('#p-dad-start').value = state.plan.dadStart;
  }

  /* ── 공통 UI 조각 ─────────────────────────────────── */

  function kpi(label, value, sub, hero) {
    return '<div class="kpi' + (hero ? ' hero-kpi' : '') + '">' +
      '<div class="kpi-label">' + esc(label) + '</div>' +
      '<div class="kpi-value">' + value + '</div>' +
      (sub ? '<div class="kpi-sub">' + sub + '</div>' : '') +
      '</div>';
  }
  function flag(kind, html) {
    return '<div class="flag flag-' + kind + '"><span>' + html + '</span></div>';
  }
  function amountCell(won) {
    if (!won) return state.lang === 'en' ? '₩0' : '0원';
    if (state.lang === 'en') return money(won);
    return E.formatMan(won, 1).replace(/\.0$/, '') + '만';
  }

  /* ── SVG 차트 ─────────────────────────────────────── */

  function chart(rows) {
    // rows: [{label, total, leave, company, gov}]
    if (!rows.length) return '';
    var W = 760, H = 240, padL = 48, padR = 10, padT = 12, padB = 28;
    var n = rows.length;
    var max = 0;
    rows.forEach(function (r) { if (r.total > max) max = r.total; });
    if (max <= 0) max = 1;
    var step = niceStep(max / 4);
    var top = Math.ceil(max / step) * step;
    var innerW = W - padL - padR;
    var innerH = H - padT - padB;
    var slot = innerW / n;
    var bw = Math.max(4, Math.min(38, slot * 0.68));

    var parts = [];
    parts.push('<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(t('chart.legend')) + '">');

    var lines = Math.max(1, Math.round(top / step));
    for (var g = 0; g <= lines; g++) {
      var val = step * g;
      var y = padT + innerH - (val / top) * innerH;
      parts.push('<line class="grid-line" x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '"></line>');
      parts.push('<text class="axis-label" x="' + (padL - 8) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end">' + axisTick(val) + '</text>');
    }

    var every = n > 20 ? Math.ceil(n / 12) : 1;
    rows.forEach(function (r, i) {
      var x = padL + slot * i + (slot - bw) / 2;
      var yBase = padT + innerH;
      parts.push('<g><title>' + esc((i + 1) + t('common.month') + ' · ' + money(r.total)) + '</title>');
      var segs = [
        { v: r.company, cls: 'bar-company' },
        { v: r.gov, cls: 'bar-gov' },
        { v: r.leave, cls: 'bar-leave' }
      ];
      var acc = 0;
      segs.forEach(function (s) {
        if (!s.v) return;
        var sh = (s.v / top) * innerH;
        var y = yBase - acc - sh;
        parts.push('<rect class="' + s.cls + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0.6, sh).toFixed(1) + '" rx="1.5"></rect>');
        acc += sh;
      });
      parts.push('</g>');
      if (i % every === 0 || i === n - 1) {
        parts.push('<text class="month-label" x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle">' + (i + 1) + '</text>');
      }
    });

    parts.push('</svg>');
    return parts.join('');
  }

  function niceStep(raw) {
    var mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    var norm = (raw || 1) / mag;
    var s = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
    return s * mag;
  }
  function axisTick(won) {
    if (state.lang === 'en') {
      var m = won / 1000000;
      return (m >= 1 ? (Math.round(m * 10) / 10) : m.toFixed(1)) + 'M';
    }
    return group(won / 10000) + '만';
  }

  /* ── ① 한 사람 ────────────────────────────────────── */

  function renderSingle() {
    var out = $('#single-out');
    var s = state.single;
    if (!(s.wage >= 1)) { out.innerHTML = flag('error', esc(t('common.invalidWage'))); return; }
    if (!(s.months >= 1)) { out.innerHTML = flag('error', esc(t('common.invalidMonths'))); return; }
    var months = Math.min(18, Math.round(s.months));
    var prior = Math.min(17, Math.max(0, Math.round(s.prior)));
    var plan = E.leavePlan({
      wageWon: s.wage * 10000,
      months: months,
      priorMonths: prior,
      isSingleParent: s.single
    });

    var hasFloor = plan.rows.some(function (r) { return r.cappedBy === 'floor'; });
    var hasCap = plan.rows.some(function (r) { return r.cappedBy === 'cap'; });

    var html = '';
    html += resultTools('single');
    html += '<div class="kpis">';
    html += kpi(t('common.totalAmount'), manText(plan.totalWon) + '<small>' + manUnit() + '</small>', money(plan.totalWon), true);
    html += kpi(t('common.perMonthAvg'), manText(plan.avgWon) + '<small>' + manUnit() + '</small>', '');
    html += kpi(t('common.replacement'), pct(plan.replacement, 1), '');
    html += '</div>';

    if (s.months > 18) html += flag('warn', esc(t('common.monthsClamped')));
    if (prior + Math.round(s.months) > 18) {
      html += flag('warn', esc(tf('common.priorClamped', { n: plan.months })));
    }
    if (prior > 0) html += flag('info', esc(priorBadge(prior, plan.cumStart, plan.cumEnd)));
    if (s.single) html += flag('info', esc(t('single.limitNote')));
    if (hasFloor) html += flag('info', esc(t('single.tipFloor')));
    if (hasCap) html += flag('info', esc(t('single.tipCap')));

    html += '<div class="card chart-box">';
    html += '<h3>' + esc(t('single.chartTitle')) + '</h3>';
    html += chart(plan.rows.map(function (r) {
      return { total: r.amountWon, leave: r.amountWon, company: 0, gov: 0 };
    }));
    html += '</div>';

    html += '<div class="card">';
    html += '<h3>' + esc(t('single.tableTitle')) + '</h3>';
    html += '<div class="table-wrap"><table><thead><tr>';
    html += '<th scope="col">' + esc(t('table.month')) + '</th>';
    html += '<th scope="col">' + esc(t('table.rate')) + '</th>';
    html += '<th scope="col">' + esc(t('table.base')) + '</th>';
    html += '<th scope="col">' + esc(t('table.cap')) + '</th>';
    html += '<th scope="col">' + esc(t('table.amount')) + '</th>';
    html += '</tr></thead><tbody>';
    plan.rows.forEach(function (r) {
      var cls = r.special ? ' class="row-special"' : '';
      html += '<tr' + cls + '>';
      html += '<td>' + monthCellLabel(r) + (r.special ? ' <span class="tag">' + esc(t('table.special')) + '</span>' : '') + '</td>';
      html += '<td>' + pct(r.rate) + '</td>';
      html += '<td class="num">' + amountCell(r.baseWon) + '</td>';
      html += '<td class="num">' + amountCell(r.capWon) + '</td>';
      html += '<td class="num"><strong>' + amountCell(r.amountWon) + '</strong></td>';
      html += '</tr>';
    });
    html += '</tbody><tfoot class="tfoot"><tr><td colspan="4">' + esc(t('common.totalAmount')) + '</td><td class="num">' + amountCell(plan.totalWon) + '</td></tr></tfoot>';
    html += '</table></div>';
    html += '<p class="help">' + esc(t('common.estimateNote')) + '</p>';
    html += '</div>';

    out.innerHTML = html;
  }

  /* ── ② 부부 ──────────────────────────────────────── */

  function parentTable(plan, title) {
    var html = '<div class="card">';
    html += '<h3>' + esc(title) + '</h3>';
    if (plan.priorMonths > 0) {
      html += '<p class="card-sub">' + esc(priorBadge(plan.priorMonths, plan.cumStart, plan.cumEnd)) + '</p>';
    }
    if (!plan.rows.length) {
      html += '<p class="help">' + esc(t('couple.flagNoLeave')) + '</p></div>';
      return html;
    }
    html += '<div class="table-wrap"><table><thead><tr>';
    html += '<th scope="col">' + esc(t('table.month')) + '</th>';
    html += '<th scope="col">' + esc(t('table.cap')) + '</th>';
    html += '<th scope="col">' + esc(t('table.amount')) + '</th>';
    html += '</tr></thead><tbody>';
    plan.rows.forEach(function (r) {
      html += '<tr' + (r.special ? ' class="row-special"' : '') + '>';
      html += '<td>' + monthCellLabel(r) + (r.special ? ' <span class="tag">' + esc(t('table.special')) + '</span>' : '') + '</td>';
      html += '<td class="num">' + amountCell(r.capWon) + '</td>';
      html += '<td class="num">' + amountCell(r.amountWon) + '</td>';
      html += '</tr>';
    });
    html += '</tbody><tfoot class="tfoot"><tr><td colspan="2">' + esc(t('common.totalAmount')) + '</td><td class="num">' + amountCell(plan.totalWon) + '</td></tr></tfoot>';
    html += '</table></div></div>';
    return html;
  }

  function renderCouple() {
    var out = $('#couple-out');
    var c = state.couple;
    if (!(c.momWage >= 1) || !(c.dadWage >= 1)) {
      out.innerHTML = flag('error', esc(t('common.invalidWage')));
      return;
    }
    var plan = E.couplePlan({
      mom: { wageWon: c.momWage * 10000, months: c.momMonths, priorMonths: c.momPrior },
      dad: { wageWon: c.dadWage * 10000, months: c.dadMonths, priorMonths: c.dadPrior }
    });

    var html = '';
    html += resultTools('couple');
    html += '<div class="kpis">';
    html += kpi(t('couple.householdTotal'), manText(plan.householdTotalWon) + '<small>' + manUnit() + '</small>', money(plan.householdTotalWon), true);
    html += kpi(t('couple.momTotal'), manText(plan.mom.totalWon) + '<small>' + manUnit() + '</small>',
      (c.momPrior > 0 ? t('table.cumulative') + ' ' : '') + (c.momPrior + c.momMonths) + t('common.monthsUnit'));
    html += kpi(t('couple.dadTotal'), manText(plan.dad.totalWon) + '<small>' + manUnit() + '</small>',
      (c.dadPrior > 0 ? t('table.cumulative') + ' ' : '') + (c.dadPrior + c.dadMonths) + t('common.monthsUnit'));
    html += '</div>';

    if (plan.flags.noLeave) html += flag('warn', esc(t('couple.flagNoLeave')));
    if (plan.commonMonths > 0) {
      html += flag('info', esc(t('couple.common')) + ': <strong>' + plan.commonMonths + t('common.monthsUnit') + '</strong> — ' + esc(t('couple.commonHelp')));
    }
    if (plan.flags.extensionEligible) html += flag('info', esc(t('couple.flagExt')));
    if (plan.flags.invalidExtension) html += flag('warn', esc(t('couple.flagInvalid')));

    html += parentTable(plan.mom, t('couple.mom'));
    html += parentTable(plan.dad, t('couple.dad'));

    // 배분 최적화
    var total = Math.round(c.total);
    html += '<div class="card">';
    html += '<h3>' + esc(t('couple.compareTitle')) + '</h3>';
    html += '<p class="card-sub">' + esc(t('couple.compareDesc')) + '</p>';

    if (!(total >= 1)) {
      html += flag('warn', esc(t('couple.infeasible')));
    } else {
      var res = E.bestSplits({
        totalMonths: total,
        momWageWon: c.momWage * 10000,
        dadWageWon: c.dadWage * 10000,
        momPriorMonths: c.momPrior,
        dadPriorMonths: c.dadPrior
      });
      if (!res.sorted.length) {
        html += flag('warn', esc(t('couple.infeasible')));
      } else {
        html += '<div class="split-grid">';
        res.best.forEach(function (b, i) {
          html += '<div class="split' + (i === 0 ? ' best' : '') + '">';
          html += '<div class="split-label">' + (i === 0 ? esc(t('couple.bestTitle')) : '#' + (i + 1)) + '</div>';
          html += '<div class="split-months">' + b.momMonths + ' / ' + b.dadMonths + '</div>';
          html += '<div class="split-amount">' + amountCell(b.householdWon) + '</div>';
          html += '<div class="split-detail">' + esc(t('couple.momMonthsShort')) + ' ' + amountCell(b.momWon) + ' · ' + esc(t('couple.dadMonthsShort')) + ' ' + amountCell(b.dadWon) + '</div>';
          html += '</div>';
        });
        html += '</div>';
        if (res.worst.length) {
          html += '<p class="help" style="margin-top:12px">' + esc(t('couple.worstTitle')) + ': ';
          html += res.worst.map(function (w) {
            return w.momMonths + '/' + w.dadMonths + ' (' + amountCell(w.householdWon) + ')';
          }).join(' · ');
          html += ' · ' + esc(t('couple.spread')) + ' <strong>' + amountCell(res.spreadWon) + '</strong></p>';
        }
      }
    }
    html += '<p class="help" style="margin-top:12px">' + esc(t('couple.caveat')) + '</p>';
    html += '</div>';

    out.innerHTML = html;
  }

  /* ── ③ 단축근무 ──────────────────────────────────── */

  function renderReduce() {
    var out = $('#reduce-out');
    var r = state.reduce;
    if (!(r.wage >= 1)) { out.innerHTML = flag('error', esc(t('common.invalidWage'))); return; }

    var plan = E.reductionPlan({
      wageWon: r.wage * 10000,
      beforeHours: r.before,
      afterHours: r.after,
      companyPayWon: r.company === '' ? undefined : r.company * 10000
    });

    if (!plan.valid) {
      var msg = plan.errors.indexOf('afterRange') >= 0 ? t('reduce.errRange') : t('reduce.errAfter');
      out.innerHTML = flag('error', esc(msg));
      return;
    }

    var html = '';
    html += resultTools('reduce');
    html += '<div class="kpis">';
    html += kpi(t('reduce.govTitle'), manText(plan.govWon) + '<small>' + manUnit() + '</small>', money(plan.govWon), true);
    html += kpi(t('reduce.companyTitle'), manText(plan.companyWon) + '<small>' + manUnit() + '</small>', '');
    html += kpi(t('reduce.totalTitle'), manText(plan.totalWon) + '<small>' + manUnit() + '</small>', money(plan.totalWon));
    html += kpi(t('reduce.ratioTitle'), pct(plan.ratio, 1), '');
    html += '</div>';

    if (plan.capped) html += flag('warn', esc(t('reduce.deducted')));

    html += '<div class="card">';
    html += '<h3>' + esc(t('reduce.govTitle')) + '</h3>';
    html += '<div class="table-wrap"><table><thead><tr>';
    html += '<th scope="col">' + esc(t('table.kind')) + '</th>';
    html += '<th scope="col">' + esc(t('common.hours')) + '</th>';
    html += '<th scope="col">' + esc(t('table.amount')) + '</th>';
    html += '</tr></thead><tbody>';
    html += '<tr><td>' + esc(t('reduce.firstPart')) + '</td><td class="num">' + plan.firstHours + '</td><td class="num">' + amountCell(plan.firstPartWon) + '</td></tr>';
    html += '<tr><td>' + esc(t('reduce.restPart')) + '</td><td class="num">' + plan.restHours + '</td><td class="num">' + amountCell(plan.restPartWon) + '</td></tr>';
    html += '</tbody><tfoot class="tfoot"><tr><td colspan="2">' + esc(t('common.totalAmount')) + '</td><td class="num">' + amountCell(plan.govWon) + '</td></tr></tfoot>';
    html += '</table></div>';
    html += '<p class="help">' + esc(t('reduce.basis')) + '</p>';
    html += '<p class="help">' + esc(t('reduce.maxNote')) + '</p>';
    html += '</div>';

    out.innerHTML = html;
  }

  /* ── ④ 휴직 → 단축 플랜 ──────────────────────────── */

  function renderPlan() {
    var out = $('#plan-out');
    var p = state.plan;
    if (!(p.momWage >= 1) || !(p.dadWage >= 1)) {
      out.innerHTML = flag('error', esc(t('common.invalidWage')));
      return;
    }
    if (p.momReduce > 0 && (p.momAfter < 15 || p.momAfter > 35)) {
      out.innerHTML = flag('error', esc(t('reduce.errRange')));
      return;
    }

    var calc = planCalc();
    var tl = calc.timeline;

    var html = '';
    html += resultTools('plan');
    if (p.momPrior + p.momLeave > 18) {
      html += flag('warn', esc(tf('plan.priorClampedMom', { n: E.leavePlan({ wageWon: p.momWage * 10000, months: p.momLeave, priorMonths: p.momPrior }).months })));
    }
    if (p.dadPrior + p.dadLeave > 18) {
      html += flag('warn', esc(tf('plan.priorClampedDad', { n: E.leavePlan({ wageWon: p.dadWage * 10000, months: p.dadLeave, priorMonths: p.dadPrior }).months })));
    }
    html += '<div class="kpis">';
    html += kpi(t('plan.totalIncome'), manText(tl.totalHouseholdWon) + '<small>' + manUnit() + '</small>', money(tl.totalHouseholdWon), true);
    html += kpi(t('plan.baseline'), manText(tl.baselineWon) + '<small>' + manUnit() + '</small>', '');
    html += kpi(t('plan.gap'), manText(tl.gapWon) + '<small>' + manUnit() + '</small>', '');
    html += kpi(t('plan.minMonth'), manText(tl.minWon) + '<small>' + manUnit() + '</small>', '');
    html += '</div>';

    var priorFlags = [];
    if (p.momPrior > 0) priorFlags.push(t('plan.mom') + ' ' + priorBadge(p.momPrior, calc.momLeavePlan.cumStart, calc.momLeavePlan.cumEnd));
    if (p.dadPrior > 0) priorFlags.push(t('plan.dad') + ' ' + priorBadge(p.dadPrior, calc.dadLeavePlan.cumStart, calc.dadLeavePlan.cumEnd));
    if (priorFlags.length) html += flag('info', esc(priorFlags.join(' · ')));

    html += '<div class="card chart-box">';
    html += '<h3>' + esc(t('plan.chartTitle')) + '</h3>';
    html += '<div class="chart-legend">';
    html += '<span><i class="swatch swatch-leave"></i>' + esc(t('chart.leave')) + '</span>';
    html += '<span><i class="swatch swatch-company"></i>' + esc(t('chart.company')) + '</span>';
    html += '<span><i class="swatch swatch-gov"></i>' + esc(t('chart.gov')) + '</span>';
    html += '</div>';
    html += chart(tl.rows.map(function (row) {
      var leave = (row.mom.phase === 'leave' ? row.mom.govWon : 0) + (row.dad.phase === 'leave' ? row.dad.govWon : 0);
      var gov = (row.mom.phase === 'reduce' ? row.mom.govWon : 0) + (row.dad.phase === 'reduce' ? row.dad.govWon : 0);
      var company = row.mom.companyWon + row.dad.companyWon;
      return { total: leave + gov + company, leave: leave, gov: gov, company: company };
    }));
    html += '</div>';

    html += '<div class="card">';
    html += '<h3>' + esc(t('plan.tableTitle')) + '</h3>';
    html += '<div class="table-wrap"><table><thead><tr>';
    html += '<th scope="col">' + esc(t('table.month')) + '</th>';
    html += '<th scope="col">' + esc(t('plan.mom')) + '</th>';
    html += '<th scope="col">' + esc(t('plan.dad')) + '</th>';
    html += '<th scope="col">' + esc(t('plan.household')) + '</th>';
    html += '</tr></thead><tbody>';
    tl.rows.forEach(function (row) {
      html += '<tr>';
      html += '<td>' + row.month + '</td>';
      html += '<td class="num">' + phaseCell(row.mom) + '</td>';
      html += '<td class="num">' + phaseCell(row.dad) + '</td>';
      html += '<td class="num"><strong>' + amountCell(row.householdWon) + '</strong></td>';
      html += '</tr>';
    });
    html += '</tbody></table></div>';
    html += '<p class="help">' + esc(t('plan.note')) + '</p>';
    html += '<p class="help">' + esc(t('common.estimateNote')) + '</p>';
    html += '</div>';

    out.innerHTML = html;
  }

  function phaseCell(x) {
    var label = x.phase === 'leave' ? t('plan.phaseLeave') : (x.phase === 'reduce' ? t('plan.phaseReduce') : t('plan.phaseWork'));
    var total = x.companyWon + x.govWon;
    var tagCls = x.phase === 'leave' ? '' : ' tag-muted';
    var extra = '';
    if (x.phase === 'leave' && x.cumMonth && x.cumMonth !== x.monthIndex) {
      extra = ' <span class="month-note">' + esc(tf('table.cumShort', { cum: x.cumMonth })) + '</span>';
    }
    return '<span class="tag' + tagCls + '">' + esc(label) + '</span> ' + amountCell(total) + extra;
  }

  /* ── 렌더 ─────────────────────────────────────────── */

  function render() {
    if (state.tab === 'single') renderSingle();
    else if (state.tab === 'couple') renderCouple();
    else if (state.tab === 'reduce') renderReduce();
    else renderPlan();
    drawCard(state.tab);
  }

  /* ── 탭 ───────────────────────────────────────────── */

  var booted = false;
  function selectTab(name, focus) {
    if (!name) return;
    state.tab = name;
    if (booted) track('tab_view', { tab: name });
    $$('.tab').forEach(function (btn) {
      var on = btn.getAttribute('data-tab') === name;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
      if (on && focus) btn.focus();
    });
    $$('.panel').forEach(function (p) {
      p.hidden = p.id !== 'panel-' + name;
    });
    render();
  }

  /* ── 공유 링크 ─────────────────────────────────────── */

  function encodeState() {
    var payload = {
      v: 1, tab: state.tab, lang: state.lang,
      single: state.single, couple: state.couple, reduce: state.reduce, plan: state.plan
    };
    var json = JSON.stringify(payload);
    try {
      return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (err) { return ''; }
  }

  function decodeState(hash) {
    try {
      var b64 = hash.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var json = decodeURIComponent(escape(atob(b64)));
      var obj = JSON.parse(json);
      if (!obj || obj.v !== 1) return null;
      var merged = clone(DEFAULTS);
      if (obj.tab) merged.tab = obj.tab;
      if (obj.lang) merged.lang = obj.lang;
      ['single', 'couple', 'reduce', 'plan'].forEach(function (k) {
        if (obj[k] && typeof obj[k] === 'object') {
          Object.keys(merged[k]).forEach(function (f) {
            if (obj[k][f] !== undefined && obj[k][f] !== null && obj[k][f] !== '') merged[k][f] = obj[k][f];
          });
        }
      });
      return merged;
    } catch (err) { return null; }
  }

  function shareUrl() {
    var base = location.origin && location.origin !== 'null'
      ? location.origin + location.pathname
      : location.href.split('#')[0];
    return base + '#s=' + encodeState();
  }

  function copyLink() {
    var url = shareUrl();
    var done = function () {
      var st = $('#share-status');
      if (st) st.textContent = t('common.copyDone');
      flash(t('common.copyDone'));
      track('share_link_click', { tab: state.tab, lang: state.lang });
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { legacyCopy(url, done); });
    } else {
      legacyCopy(url, done);
    }
  }
  function legacyCopy(text, cb) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); cb(); } catch (err) { prompt(t('common.copyFail'), text); }
    document.body.removeChild(ta);
  }
  var flashTimer = null;
  function flash(msg) {
    var st = $('#share-status');
    if (!st) return;
    st.textContent = msg;
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { st.textContent = ''; }, 2600);
  }

  /* ── 결과 요약 복사 ───────────────────────────────── */
  /* 카톡·맘카페·부부 대화에 그대로 붙여넣을 수 있는 요약.
     개인 입력값은 화면에만 쓰고 GA4로는 보내지 않는다(탭 이름만). */

  function manWon(won, digits) {
    var d = digits === undefined ? 1 : digits;
    if (state.lang === 'en') return money(won);
    return E.formatMan(won, d).replace(/\.0$/, '') + '만 원';
  }
  function monthLabel(rowOrMonth) {
    var row = typeof rowOrMonth === 'number' ? { month: rowOrMonth } : (rowOrMonth || {});
    var cum = row.cumMonth || row.month;
    if (cum && cum !== row.month) return tf('table.cumFormat', { cum: cum, cur: row.month });
    return state.lang === 'en' ? 'Month ' + row.month : row.month + '개월차';
  }
  function moLabel(n) { return state.lang === 'en' ? n + ' months' : n + '개월'; }
  function hrLabel(n) { return state.lang === 'en' ? n + ' hrs' : n + '시간'; }
  function lowestRow(rows, key) {
    var best = rows[0];
    rows.forEach(function (r) { if (r[key] < best[key]) best = r; });
    return best;
  }
  function summaryLine(label, value) { return '· ' + label + ': ' + value; }

  function resultTools(tab) {
    var copyBtn = '<button class="btn btn-primary btn-sm" type="button" data-action="copy-summary" data-tab="' + tab + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<rect x="9" y="9" width="11" height="11" rx="2"></rect><path d="M5 15V5a2 2 0 0 1 2-2h8"></path></svg>' +
      '<span>' + esc(t('copy.summary')) + '</span></button>';
    var saveBtn = '<button class="btn btn-ghost btn-sm" type="button" data-action="save-card" data-tab="' + tab + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<rect x="3" y="3" width="18" height="18" rx="3"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle>' +
      '<path d="M21 15l-4.5-4.5L7 20"></path></svg>' +
      '<span>' + esc(t('card.save')) + '</span></button>';
    var shareBtn = '';
    if (shareOk) {
      shareBtn = '<button class="btn btn-ghost btn-sm" type="button" data-action="share-card" data-tab="' + tab + '">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
        '<circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle>' +
        '<circle cx="18" cy="19" r="3"></circle><path d="M8.6 10.6l6.8-4.2M8.6 13.4l6.8 4.2"></path></svg>' +
        '<span>' + esc(t('card.share')) + '</span></button>';
    }
    return '<div class="result-tools">' + copyBtn + saveBtn + shareBtn +
      '<span class="result-tools-hint">' + esc(t('copy.summaryHint')) + '</span>' +
      '</div>' +
      '<figure class="result-card">' +
      '<canvas id="card-canvas-' + tab + '" width="1080" height="1350" role="img" aria-label="' + esc(t('card.title')) + '"></canvas>' +
      '<figcaption>' + esc(t('card.hint')) + '</figcaption>' +
      '</figure>';
  }

  function planCalc() {
    var p = state.plan;
    // 두 사람이 함께 쓰는 개월만큼 6+6 상한을 반영한다(분할 사용이면 누적 개월 기준).
    var momPrior = Math.min(17, Math.max(0, Math.round(p.momPrior || 0)));
    var dadPrior = Math.min(17, Math.max(0, Math.round(p.dadPrior || 0)));
    var momTotal = momPrior + p.momLeave;
    var dadTotal = dadPrior + p.dadLeave;
    var commonMonths = (momTotal > 0 && dadTotal > 0)
      ? Math.min(momTotal, dadTotal, 6) : 0;
    var momLeavePlan = E.leavePlan({ wageWon: p.momWage * 10000, months: p.momLeave, priorMonths: momPrior, use666: true, commonMonths: commonMonths });
    var dadLeavePlan = E.leavePlan({ wageWon: p.dadWage * 10000, months: p.dadLeave, priorMonths: dadPrior, use666: true, commonMonths: commonMonths });
    var tl = E.householdTimeline({
      mom: {
        wageWon: p.momWage * 10000,
        leaveMonths: p.momLeave,
        priorMonths: momPrior,
        leaveRows: momLeavePlan.rows,
        startMonth: p.momStart || 1,
        reduction: p.momReduce > 0 ? { afterHours: p.momAfter, beforeHours: 40, months: p.momReduce } : null
      },
      dad: {
        wageWon: p.dadWage * 10000,
        leaveMonths: p.dadLeave,
        priorMonths: dadPrior,
        leaveRows: dadLeavePlan.rows,
        startMonth: p.dadStart || 1,
        reduction: null
      }
    });
    return { momLeavePlan: momLeavePlan, dadLeavePlan: dadLeavePlan, timeline: tl };
  }

  function summaryText(tab) {
    tab = tab || state.tab;
    var lines = [];

    if (tab === 'single') {
      var s = state.single;
      if (!(s.wage >= 1) || !(s.months >= 1)) return '';
      var months = Math.min(18, Math.round(s.months));
      var prior = Math.min(17, Math.max(0, Math.round(s.prior)));
      var plan = E.leavePlan({ wageWon: s.wage * 10000, months: months, priorMonths: prior, isSingleParent: s.single });
      var low = lowestRow(plan.rows, 'amountWon');
      lines.push(t('summary.singleTitle'));
      lines.push(summaryLine(t('summary.cond'),
        t('summary.wage') + ' ' + manWon(s.wage * 10000, 0) + ' · ' + moLabel(plan.months) +
        ' · ' + (s.single ? t('summary.singleParent') : t('summary.notSingleParent')) +
        (prior > 0 ? ' (' + priorBadge(prior, plan.cumStart, plan.cumEnd) + ')' : '')));
      lines.push(summaryLine(t('common.totalAmount'), manWon(plan.totalWon) + ' (' + money(plan.totalWon) + ')'));
      lines.push(summaryLine(t('common.perMonthAvg'),
        manWon(plan.avgWon) + ' · ' + t('common.replacement') + ' ' + pct(plan.replacement, 1)));
      lines.push(summaryLine(t('summary.minMonth'), monthLabel(low) + ' ' + manWon(low.amountWon)));
    } else if (tab === 'couple') {
      var c = state.couple;
      if (!(c.momWage >= 1) || !(c.dadWage >= 1)) return '';
      var cplan = E.couplePlan({
        mom: { wageWon: c.momWage * 10000, months: c.momMonths, priorMonths: c.momPrior },
        dad: { wageWon: c.dadWage * 10000, months: c.dadMonths, priorMonths: c.dadPrior }
      });
      lines.push(t('summary.coupleTitle'));
      lines.push(summaryLine(t('summary.cond'),
        t('couple.momMonthsShort') + ' ' + manWon(c.momWage * 10000, 0) + ' · ' + moLabel(Math.round(c.momMonths)) +
        ' / ' + t('couple.dadMonthsShort') + ' ' + manWon(c.dadWage * 10000, 0) + ' · ' + moLabel(Math.round(c.dadMonths))));
      if (c.momPrior > 0 || c.dadPrior > 0) {
        var priorParts = [];
        if (c.momPrior > 0) priorParts.push(t('couple.momMonthsShort') + ' ' + priorBadge(c.momPrior, cplan.mom.cumStart, cplan.mom.cumEnd));
        if (c.dadPrior > 0) priorParts.push(t('couple.dadMonthsShort') + ' ' + priorBadge(c.dadPrior, cplan.dad.cumStart, cplan.dad.cumEnd));
        lines.push(summaryLine(t('summary.prior'), priorParts.join(' / ')));
      }
      lines.push(summaryLine(t('couple.householdTotal'),
        manWon(cplan.householdTotalWon) + ' (' + money(cplan.householdTotalWon) + ')'));
      lines.push(summaryLine(t('couple.momTotal') + ' / ' + t('couple.dadTotal'),
        manWon(cplan.mom.totalWon) + ' / ' + manWon(cplan.dad.totalWon)));
      if (cplan.commonMonths > 0) {
        lines.push(summaryLine(t('couple.common'), moLabel(cplan.commonMonths)));
      }
      var total = Math.round(c.total);
      if (total >= 1) {
        var res = E.bestSplits({
          totalMonths: total,
          momWageWon: c.momWage * 10000,
          dadWageWon: c.dadWage * 10000,
          momPriorMonths: c.momPrior,
          dadPriorMonths: c.dadPrior
        });
        if (res.sorted.length) {
          var best = res.sorted[0];
          lines.push(summaryLine(t('couple.bestTitle'),
            t('couple.momMonthsShort') + ' ' + best.momMonths + ' / ' + t('couple.dadMonthsShort') + ' ' + best.dadMonths +
            ' → ' + manWon(best.householdWon)));
          if (res.spreadWon > 0) lines.push(summaryLine(t('couple.spread'), manWon(res.spreadWon)));
        }
      }
    } else if (tab === 'reduce') {
      var r = state.reduce;
      if (!(r.wage >= 1)) return '';
      var rplan = E.reductionPlan({
        wageWon: r.wage * 10000,
        beforeHours: r.before,
        afterHours: r.after,
        companyPayWon: r.company === '' ? undefined : r.company * 10000
      });
      if (!rplan.valid) return '';
      lines.push(t('summary.reduceTitle'));
      lines.push(summaryLine(t('summary.cond'),
        t('summary.wage') + ' ' + manWon(r.wage * 10000, 0) + ' · ' + r.before + '→' + hrLabel(r.after) +
        (rplan.capped ? ' · ' + t('reduce.deducted') : '')));
      lines.push(summaryLine(t('reduce.govTitle'), manWon(rplan.govWon) + ' (' + money(rplan.govWon) + ') / ' + t('common.month')));
      lines.push(summaryLine(t('reduce.companyTitle'), manWon(rplan.companyWon)));
      lines.push(summaryLine(t('reduce.totalTitle'), manWon(rplan.totalWon) + ' · ' + t('reduce.ratioTitle') + ' ' + pct(rplan.ratio, 1)));
    } else {
      var p = state.plan;
      if (!(p.momWage >= 1) || !(p.dadWage >= 1)) return '';
      if (p.momReduce > 0 && (p.momAfter < 15 || p.momAfter > 35)) return '';
      var calc = planCalc();
      var tl = calc.timeline;
      var lowRow = lowestRow(tl.rows, 'householdWon');
      lines.push(t('summary.planTitle'));
      lines.push(summaryLine(t('summary.cond'),
        t('plan.mom') + ' ' + manWon(p.momWage * 10000, 0) + ' · ' + t('plan.momLeave') + ' ' + moLabel(p.momLeave) +
        (p.momPrior > 0 ? ' (' + priorBadge(p.momPrior, calc.momLeavePlan.cumStart, calc.momLeavePlan.cumEnd) + ')' : '') +
        (p.momReduce > 0 ? ' + ' + t('plan.phaseReduce') + ' ' + moLabel(p.momReduce) + ' (' + hrLabel(p.momAfter) + ')' : '') +
        ' / ' + t('plan.dad') + ' ' + manWon(p.dadWage * 10000, 0) + ' · ' + t('plan.dadLeave') + ' ' + moLabel(p.dadLeave) +
        (p.dadPrior > 0 ? ' (' + priorBadge(p.dadPrior, calc.dadLeavePlan.cumStart, calc.dadLeavePlan.cumEnd) + ')' : '')));
      lines.push(summaryLine(t('plan.totalIncome'), manWon(tl.totalHouseholdWon) + ' (' + money(tl.totalHouseholdWon) + ')'));
      lines.push(summaryLine(t('plan.baseline') + ' / ' + t('plan.gap'),
        manWon(tl.baselineWon) + ' / ' + manWon(tl.gapWon)));
      lines.push(summaryLine(t('plan.minMonth'), monthLabel(lowRow) + ' ' + manWon(tl.minWon)));
    }

    if (!lines.length) return '';
    lines.push(summaryLine(t('summary.link'), shareUrl()));
    lines.push(t('summary.note'));
    return lines.join('\n');
  }

  var copyTimer = null;
  function showCopied(tab) {
    var btn = $('[data-action="copy-summary"][data-tab="' + tab + '"]');
    if (btn) {
      var label = btn.querySelector('span');
      if (label) {
        if (!label.getAttribute('data-label')) label.setAttribute('data-label', label.textContent);
        label.textContent = t('copy.summaryDone');
        btn.classList.add('is-copied');
        if (copyTimer) clearTimeout(copyTimer);
        copyTimer = setTimeout(function () {
          label.textContent = label.getAttribute('data-label') || t('copy.summary');
          btn.classList.remove('is-copied');
        }, 2400);
      }
    }
    flash(t('copy.summaryDone'));
  }

  function copySummary(tab) {
    tab = tab || state.tab;
    var text = summaryText(tab);
    if (!text) return;
    var done = function () {
      showCopied(tab);
      track('copy_summary_click', { tab: tab });
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text, done); });
    } else {
      legacyCopy(text, done);
    }
  }

  /* ── 결과 이미지 카드 (Canvas) ──────────────────────
     입력값(임금·개월)은 브라우저 밖으로 나가지 않는다. 캔버스로만 그린다. */
  var CARD_FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
  var shareOk = (function () {
    try {
      if (!navigator || !navigator.canShare || typeof File !== 'function' || typeof Blob !== 'function') return false;
      var probe = new File([new Blob([new Uint8Array(1)])], 'x.png', { type: 'image/png' });
      return !!navigator.canShare({ files: [probe] });
    } catch (err) { return false; }
  })();

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fitFont(ctx, text, max, size, weight) {
    var s = size;
    var w = weight || '700';
    do {
      ctx.font = w + ' ' + s + 'px ' + CARD_FONT;
      s -= 1;
    } while (ctx.measureText(text).width > max && s > 15);
  }

  function fillFit(ctx, text, x, y, max, size, weight) {
    fitFont(ctx, text, max, size || 19, weight || '600');
    ctx.fillText(text, x, y);
  }

  function cardCtx(tab) {
    var cv = $('#card-canvas-' + tab);
    if (!cv || !cv.getContext) return null;
    var ctx = cv.getContext('2d');
    return ctx ? { cv: cv, ctx: ctx } : null;
  }

  function cardHead(ctx) {
    var W = 1080, H = 1350;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#fbf9f6';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#e6f2ee';
    ctx.beginPath(); ctx.arc(950, 90, 250, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1c6e5a';
    roundRect(ctx, 64, 64, 68, 68, 18); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 34px ' + CARD_FONT;
    var chipW = ctx.measureText('리').width;
    ctx.fillText('리', 64 + (68 - chipW) / 2, 64 + 47);
    ctx.fillStyle = '#1f2430';
    ctx.font = '800 34px ' + CARD_FONT;
    ctx.fillText(t('brand.name'), 152, 108);
    ctx.fillStyle = '#5f6775';
    fillFit(ctx, t('tab.' + state.tab) + ' · ' + t('card.basis'), 152, 138, 840, 19, '600');
  }

  function cardModel(tab) {
    tab = tab || state.tab;
    var m = { kicker: t('tab.' + tab), tiles: [], rows: [], sectionTitle: '' };

    if (tab === 'single') {
      var s = state.single;
      if (!(s.wage >= 1) || !(s.months >= 1)) return null;
      var months = Math.min(18, Math.round(s.months));
      var prior = Math.min(17, Math.max(0, Math.round(s.prior)));
      var plan = E.leavePlan({ wageWon: s.wage * 10000, months: months, priorMonths: prior, isSingleParent: s.single });
      var low = lowestRow(plan.rows, 'amountWon');
      m.headlineLabel = t('common.totalAmount');
      m.headlineValue = money(plan.totalWon);
      m.sub = t('summary.wage') + ' ' + manWon(s.wage * 10000, 0) + ' · ' + moLabel(plan.months) + ' · ' +
        (s.single ? t('summary.singleParent') : t('summary.notSingleParent'));
      m.tiles = [
        [t('common.perMonthAvg'), manWon(plan.avgWon), t('common.replacement') + ' ' + pct(plan.replacement, 1)],
        [t('summary.minMonth'), manWon(low.amountWon), monthLabel(low)],
        [t('summary.wage'), manWon(s.wage * 10000, 0), prior > 0 ? t('summary.prior') + ' ' + moLabel(prior) : t('common.months') + ' ' + moLabel(plan.months)]
      ];
      m.sectionTitle = t('single.tableTitle');
      m.rows = plan.rows.slice(0, 6).map(function (r) {
        return [monthLabel(r), manWon(r.amountWon)];
      });
      if (plan.rows.length > 6) m.rows.push([t('common.totalAmount'), manWon(plan.totalWon)]);
      return m;
    }

    if (tab === 'couple') {
      var c = state.couple;
      if (!(c.momWage >= 1) || !(c.dadWage >= 1)) return null;
      var cp = E.couplePlan({
        mom: { wageWon: c.momWage * 10000, months: c.momMonths, priorMonths: c.momPrior },
        dad: { wageWon: c.dadWage * 10000, months: c.dadMonths, priorMonths: c.dadPrior }
      });
      m.headlineLabel = t('couple.householdTotal');
      m.headlineValue = money(cp.householdTotalWon);
      m.sub = t('couple.mom') + ' ' + manWon(c.momWage * 10000, 0) + ' · ' + moLabel(Math.round(c.momMonths)) +
        ' / ' + t('couple.dad') + ' ' + manWon(c.dadWage * 10000, 0) + ' · ' + moLabel(Math.round(c.dadMonths));
      m.tiles = [
        [t('couple.momTotal'), manWon(cp.mom.totalWon), moLabel(Math.round(c.momMonths))],
        [t('couple.dadTotal'), manWon(cp.dad.totalWon), moLabel(Math.round(c.dadMonths))],
        [t('couple.common'), moLabel(cp.commonMonths), '']
      ];
      m.sectionTitle = t('couple.compareTitle');
      var totalMonths = Math.round(c.total);
      if (totalMonths >= 1) {
        var res = E.bestSplits({
          totalMonths: totalMonths, momWageWon: c.momWage * 10000, dadWageWon: c.dadWage * 10000,
          momPriorMonths: c.momPrior, dadPriorMonths: c.dadPrior
        });
        m.rows = res.best.slice(0, 4).map(function (b) {
          return [t('couple.momMonthsShort') + ' ' + b.momMonths + t('common.monthsUnit') + ' / ' +
            t('couple.dadMonthsShort') + ' ' + b.dadMonths + t('common.monthsUnit'),
            manWon(b.householdWon)];
        });
        if (res.spreadWon > 0) m.rows.push([t('couple.spread'), manWon(res.spreadWon)]);
      }
      return m;
    }

    if (tab === 'reduce') {
      var r = state.reduce;
      if (!(r.wage >= 1)) return null;
      var rp = E.reductionPlan({
        wageWon: r.wage * 10000, beforeHours: r.before, afterHours: r.after,
        companyPayWon: r.company === '' ? undefined : r.company * 10000
      });
      if (!rp.valid) return null;
      m.headlineLabel = t('reduce.totalTitle');
      m.headlineValue = money(rp.totalWon);
      m.sub = t('summary.wage') + ' ' + manWon(r.wage * 10000, 0) + ' · ' + r.before + '→' + hrLabel(r.after) +
        ' · ' + t('reduce.ratioTitle') + ' ' + pct(rp.ratio, 1);
      m.tiles = [
        [t('reduce.govTitle'), manWon(rp.govWon), ''],
        [t('reduce.companyTitle'), manWon(rp.companyWon), ''],
        [t('reduce.ratioTitle'), pct(rp.ratio, 1), t('reduce.totalTitle')]
      ];
      m.sectionTitle = t('reduce.govTitle');
      m.rows = [
        [t('reduce.firstPart'), manWon(rp.firstPartWon)],
        [t('reduce.restPart'), manWon(rp.restPartWon)],
        [t('common.totalAmount'), manWon(rp.govWon)],
        [t('reduce.companyTitle'), manWon(rp.companyWon)]
      ];
      return m;
    }

    var p = state.plan;
    if (!(p.momWage >= 1) || !(p.dadWage >= 1)) return null;
    if (p.momReduce > 0 && (p.momAfter < 15 || p.momAfter > 35)) return null;
    var calc = planCalc();
    var tl = calc.timeline;
    var lowRow = lowestRow(tl.rows, 'householdWon');
    m.headlineLabel = t('plan.totalIncome');
    m.headlineValue = money(tl.totalHouseholdWon);
    var momPart = t('plan.mom') + ' ' + manWon(p.momWage * 10000, 0) + ' ' + moLabel(p.momLeave) +
      (p.momReduce > 0 ? ' + ' + t('plan.phaseReduce') + ' ' + moLabel(p.momReduce) : '');
    var dadPart = p.dadLeave > 0
      ? t('plan.dad') + ' ' + manWon(p.dadWage * 10000, 0) + ' ' + moLabel(p.dadLeave) : '';
    m.sub = dadPart ? momPart + ' / ' + dadPart : momPart;
    m.tiles = [
      [t('plan.baseline'), manWon(tl.baselineWon), ''],
      [t('plan.gap'), manWon(tl.gapWon), tl.baselineWon > 0 ? pct(tl.gapWon / tl.baselineWon, 0) : ''],
      [t('plan.minMonth'), manWon(tl.minWon), monthLabel(lowRow)]
    ];
    m.sectionTitle = t('plan.tableTitle');
    m.rows = tl.rows.slice(0, 6).map(function (row) {
      return [monthLabel(row.month), manWon(row.householdWon)];
    });
    if (tl.rows.length > 6) m.rows.push([t('plan.totalIncome'), manWon(tl.totalHouseholdWon)]);
    return m;
  }

  function drawCard(tab) {
    tab = tab || state.tab;
    var box = cardCtx(tab);
    if (!box) return;
    var ctx = box.ctx;
    cardHead(ctx);
    var m = cardModel(tab);
    if (!m) {
      ctx.fillStyle = '#5f6775';
      ctx.font = '700 30px ' + CARD_FONT;
      ctx.fillText(t('card.title') + ' — ' + t('common.invalidWage'), 64, 260);
      return;
    }

    ctx.fillStyle = '#5f6775';
    fillFit(ctx, m.headlineLabel, 64, 226, 950, 26, '700');
    ctx.fillStyle = '#0e4237';
    fitFont(ctx, m.headlineValue, 950, 64, '800');
    ctx.fillText(m.headlineValue, 64, 300);
    ctx.fillStyle = '#4a515e';
    fillFit(ctx, m.sub, 64, 348, 950, 23, '500');

    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 64, 388, 952, 236, 24); ctx.fill();
    ctx.strokeStyle = '#e6e0d7'; ctx.lineWidth = 2;
    roundRect(ctx, 64, 388, 952, 236, 24); ctx.stroke();
    m.tiles.forEach(function (tile, i) {
      var x = 100 + i * 312;
      ctx.fillStyle = '#6b7468';
      fillFit(ctx, tile[0], x, 438, 280, 20, '700');
      ctx.fillStyle = i === 2 ? '#b4622a' : '#1f2430';
      fitFont(ctx, tile[1], 280, 38, '800');
      ctx.fillText(tile[1], x, 496);
      ctx.fillStyle = '#6b7468';
      fillFit(ctx, tile[2] || '', x, 542, 280, 19, '500');
    });

    ctx.fillStyle = '#1f2430';
    fillFit(ctx, m.sectionTitle, 64, 700, 950, 29, '800');

    m.rows.forEach(function (row, i) {
      var y = 752 + i * 48;
      ctx.fillStyle = '#5f6775';
      fillFit(ctx, row[0], 64, y, 640, 23, '500');
      ctx.textAlign = 'right';
      ctx.fillStyle = '#1f2430';
      fitFont(ctx, row[1], 300, 24, '800');
      ctx.fillText(row[1], 1016, y);
      ctx.textAlign = 'left';
    });

    ctx.strokeStyle = '#e6e0d7';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(64, 1130); ctx.lineTo(1016, 1130); ctx.stroke();
    ctx.fillStyle = '#4a515e';
    ctx.font = '600 21px ' + CARD_FONT;
    ctx.fillText(t('card.basis') + ' · ' + t('brand.tagline'), 64, 1172);
    ctx.fillStyle = '#5f6775';
    fillFit(ctx, t('card.note'), 64, 1208, 950, 19, '500');
    ctx.fillStyle = '#9b9a95';
    ctx.font = '500 19px ' + CARD_FONT;
    ctx.fillText('jkjh4214-art.github.io/leaveplan', 64, 1246);
  }

  function cardFileName(tab) {
    tab = tab || state.tab;
    var names = { single: '한사람', couple: '부부', reduce: '단축근무', plan: '휴직단축' };
    return '리브플랜-' + (names[tab] || '결과') + '.png';
  }

  function saveCardImage(tab) {
    var box = cardCtx(tab);
    if (!box) return;
    var name = cardFileName(tab);
    var done = function () { flash(t('card.saved')); track('save_card_click', { tab: tab }); };
    var fail = function () { flash(t('card.blocked')); };
    if (box.cv.toBlob) {
      box.cv.toBlob(function (blob) {
        if (!blob) { fail(); return; }
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        done();
      }, 'image/png');
      return;
    }
    try {
      var data = box.cv.toDataURL('image/png');
      var a2 = document.createElement('a');
      a2.href = data;
      a2.download = name;
      document.body.appendChild(a2);
      a2.click();
      document.body.removeChild(a2);
      done();
    } catch (err) { fail(); }
  }

  function shareCardImage(tab) {
    var box = cardCtx(tab);
    if (!box || !box.cv.toBlob) return;
    box.cv.toBlob(function (blob) {
      if (!blob) return;
      var file = new File([blob], cardFileName(tab), { type: 'image/png' });
      if (!navigator.canShare || !navigator.canShare({ files: [file] })) { saveCardImage(tab); return; }
      var text = summaryText(tab);
      navigator.share({
        files: [file],
        title: t('brand.name') + ' — ' + t('tab.' + tab),
        text: text || t('brand.tagline')
      }).then(function () { track('share_card_click', { tab: tab }); }, function () {});
    }, 'image/png');
  }

  /* ── 테마 ─────────────────────────────────────────── */

  function applyTheme() {
    var root = document.documentElement;
    if (state.theme === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', state.theme);
    try { localStorage.setItem('lp-theme', state.theme); } catch (err) {}
  }

  /* ── 초기화 ───────────────────────────────────────── */

  function init() {
    // 저장된 테마
    try {
      var savedTheme = localStorage.getItem('lp-theme');
      if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'auto') state.theme = savedTheme;
    } catch (err) {}

    // URL 상태 복원 (?lang=en, #s=...)
    var params = new URLSearchParams(location.search);
    if (params.get('lang') === 'en') state.lang = 'en';
    if (location.hash.indexOf('#s=') === 0) {
      var restored = decodeState(location.hash.slice(3));
      if (restored) state = restored;
    }

    applyTheme();
    applyI18n();
    writeForms();
    selectTab(state.tab);
    booted = true;
    track('app_ready', { lang: state.lang, tab: state.tab, restored: location.hash.indexOf('#s=') === 0 ? 'yes' : 'no' });

    // 탭
    $$('.tab').forEach(function (btn) {
      btn.addEventListener('click', function () { selectTab(btn.getAttribute('data-tab')); });
      btn.addEventListener('keydown', function (ev) {
        var tabs = $$('.tab');
        var i = tabs.indexOf(btn);
        var next = null;
        if (ev.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
        if (ev.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
        if (ev.key === 'Home') next = tabs[0];
        if (ev.key === 'End') next = tabs[tabs.length - 1];
        if (next) { ev.preventDefault(); selectTab(next.getAttribute('data-tab'), true); }
      });
    });

    // 입력
    ['#form-single', '#form-couple', '#form-reduce', '#form-plan'].forEach(function (sel) {
      var form = $(sel);
      if (!form) return;
      form.addEventListener('input', function () { readForms(); render(); trackCalc('input'); });
      form.addEventListener('change', function () { readForms(); render(); trackCalc('change'); });
      form.addEventListener('reset', function () {
        setTimeout(function () { readForms(); render(); trackCalc('reset'); }, 0);
      });
      // Enter 로 폼이 제출되어 페이지가 새로고침되는 것을 막는다.
      form.addEventListener('submit', function (ev) { ev.preventDefault(); });
    });

    // 빠른 선택 칩
    $$('.chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var target = $(chip.getAttribute('data-set'));
        if (!target) return;
        target.value = chip.getAttribute('data-value');
        readForms(); render(); trackCalc('chip');
      });
    });

    // 액션 버튼
    document.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-action');
      if (action === 'copy-link') copyLink();
      if (action === 'copy-summary') copySummary(btn.getAttribute('data-tab') || state.tab);
      if (action === 'save-card') saveCardImage(btn.getAttribute('data-tab') || state.tab);
      if (action === 'share-card') shareCardImage(btn.getAttribute('data-tab') || state.tab);
      if (action === 'print') { track('print_click', { tab: state.tab }); window.print(); }
    });

    // 자주 묻는 질문 펼침
    $$('#faq details').forEach(function (d) {
      d.addEventListener('toggle', function () {
        if (d.open) track('faq_open', { q: d.querySelector('summary') ? d.querySelector('summary').textContent.trim().slice(0, 40) : '' });
      });
    });

    // 계산 근거(가이드) 열람
    if ('IntersectionObserver' in window) {
      var guide = $('#guide');
      if (guide) {
        var fired = false;
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting && !fired) { fired = true; track('guide_view', {}); io.disconnect(); }
          });
        }, { threshold: 0.3 });
        io.observe(guide);
      }
    }

    // 언어
    var langBtn = $('#lang-toggle');
    if (langBtn) {
      langBtn.addEventListener('click', function () {
        state.lang = state.lang === 'ko' ? 'en' : 'ko';
        applyI18n();
        render();
        track('lang_toggle', { lang: state.lang });
        try {
          var url = new URL(location.href);
          if (state.lang === 'en') url.searchParams.set('lang', 'en');
          else url.searchParams.delete('lang');
          history.replaceState(null, '', url.toString());
        } catch (err) {}
      });
    }

    // 테마
    var themeBtn = $('#theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        state.theme = state.theme === 'auto' ? 'light' : (state.theme === 'light' ? 'dark' : 'auto');
        applyTheme();
        applyI18n();
        track('theme_toggle', { theme: state.theme });
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // 테스트 하네스에서만 노출 (일반 방문자에게는 아무 것도 붙지 않는다)
  if (window.__LEAVEPLAN_TEST__) {
    window.LeavePlanApp = {
      state: state,
      render: render,
      selectTab: selectTab,
      read: readForms,
      applyI18n: applyI18n,
      summary: summaryText,
      copySummary: copySummary
    };
  }
})();
