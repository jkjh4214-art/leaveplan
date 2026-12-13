/*!
 * LeavePlan — 육아휴직·육아기 근로시간 단축 계산 엔진
 * 기준: 2026년 대한민국 법령 (2026-12-13 대조)
 *
 * 근거 법령
 *  - 고용보험법 시행령 제95조      : 육아휴직 급여 지급률·상한·하한
 *  - 고용보험법 시행령 제95조의3   : 6+6 부모육아휴직제, 한부모 특례
 *  - 고용보험법 시행령 제104조의2  : 육아기 근로시간 단축 급여 (2026-01-01 상한 인상)
 *  - 남녀고용평등법 제19조·제19조의2 : 휴직 1년(+6개월), 단축 대상·기간
 *  - 소득세법 제12조 제3호 마목     : 육아휴직·단축 급여 비과세
 *
 * 이 파일은 브라우저(window.LeaveEngine)와 Node(require) 양쪽에서 동작한다.
 * 모든 금액은 '원' 단위 정수로 다룬다. (표시 단계에서 만원으로 변환)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LeaveEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAN = 10000; // 1만 원

  var RULES = {
    basisDate: '2026-12-13',
    year: 2026,
    leave: {
      // 1~6개월차 상한 (만 원)
      generalCaps: [250, 250, 250, 200, 200, 200],
      singleCaps: [300, 300, 300, 200, 200, 200],
      capAfter6: 160,
      cap666: [250, 250, 300, 350, 400, 450],
      rateEarly: 1.0,
      rateLate: 0.8,
      floor: 70,
      maxMonths: 12,
      extendedMaxMonths: 18,
      extensionEachMin: 3
    },
    reduction: {
      capFirst10: 250,
      capRest: 160,
      floor: 50,
      rateFirst10: 1.0,
      rateRest: 0.8,
      minHours: 15,
      maxHours: 35,
      firstHours: 10
    }
  };

  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[,\s원]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) {
    return Math.min(Math.max(v, lo), hi);
  }

  function clampInt(v, lo, hi) {
    return Math.round(clamp(num(v), lo, hi));
  }

  /* ────────────────────────────── 육아휴직 급여 ────────────────────────────── */

  /**
   * 한 사람의 육아휴직 급여 월별 계산
   * @param {object} opts
   *   wageWon      월 통상임금(원)
   *   months       이번에 사용할 개월 수 (0~18)
   *   priorMonths  같은 자녀에게 이미 사용한 개월 수 (0~17, 기본 0)
   *   isSingleParent 한부모 여부
   *   use666       6+6 특례 적용 여부
   *   commonMonths 부모가 공통으로 사용한 개월 수 (0~6)
   *
   * 분할 사용(고용보험법 시행령 제95조 제2항): 같은 자녀에 대한 육아휴직은
   * 각 사용기간을 합산해 급여 구간을 정한다. 그래서 이번 회차 i개월째의
   * 구간은 '이번 개월(i)'이 아니라 '누적 개월(priorMonths + i)'로 정해진다.
   *   예) 기존 3개월 + 이번 9개월 → 누적 4~12개월차(4~6개월차 상한 200만 원 3개월,
   *       7개월차 이후 상한 160만 원 6개월)
   */
  function leavePlan(opts) {
    opts = opts || {};
    var wage = Math.max(0, Math.round(num(opts.wageWon)));
    var prior = clampInt(opts.priorMonths || 0, 0, RULES.leave.extendedMaxMonths - 1);
    // 같은 자녀 기준 누적 18개월을 넘길 수 없다.
    var months = clampInt(opts.months, 0, RULES.leave.extendedMaxMonths - prior);
    var isSingle = !!opts.isSingleParent;
    var common = clampInt(opts.commonMonths || 0, 0, 6);
    var use666 = !!opts.use666 && common > 0 && !isSingle;
    var floorWon = RULES.leave.floor * MAN;

    var rows = [];
    var total = 0;

    for (var i = 1; i <= months; i++) {
      var cum = prior + i;          // 같은 자녀 기준 누적 개월차
      var early = cum <= 6;
      var rate = early ? RULES.leave.rateEarly : RULES.leave.rateLate;
      var capMan;
      var special = false;

      if (early) {
        if (isSingle) {
          capMan = RULES.leave.singleCaps[cum - 1];
        } else if (use666 && cum <= common) {
          capMan = RULES.leave.cap666[cum - 1];
          special = true;
        } else {
          capMan = RULES.leave.generalCaps[cum - 1];
        }
      } else {
        capMan = RULES.leave.capAfter6;
      }

      var capWon = capMan * MAN;
      var baseWon = Math.round(wage * rate);
      var amountWon = Math.floor(clamp(baseWon, floorWon, capWon));

      total += amountWon;
      rows.push({
        month: i,
        cumMonth: cum,
        rate: rate,
        baseWon: baseWon,
        capWon: capWon,
        floorWon: floorWon,
        amountWon: amountWon,
        special: special,
        cappedBy: baseWon > capWon ? 'cap' : (baseWon < floorWon ? 'floor' : 'wage')
      });
    }

    return {
      wageWon: wage,
      months: months,
      priorMonths: prior,
      cumStart: months ? prior + 1 : 0,
      cumEnd: prior + months,
      totalMonths: prior + months,
      isSingleParent: isSingle,
      commonMonths: common,
      use666: use666,
      rows: rows,
      totalWon: total,
      avgWon: months ? Math.round(total / months) : 0,
      replacement: (wage > 0 && months > 0) ? total / (wage * months) : 0
    };
  }

  /**
   * 부부 합산 계산 (6+6 자동 판정)
   */
  function couplePlan(opts) {
    opts = opts || {};
    var mom = opts.mom || {};
    var dad = opts.dad || {};
    var momPrior = clampInt(mom.priorMonths || 0, 0, RULES.leave.extendedMaxMonths - 1);
    var dadPrior = clampInt(dad.priorMonths || 0, 0, RULES.leave.extendedMaxMonths - 1);
    var momMonths = clampInt(mom.months, 0, RULES.leave.extendedMaxMonths - momPrior);
    var dadMonths = clampInt(dad.months, 0, RULES.leave.extendedMaxMonths - dadPrior);
    var momTotal = momPrior + momMonths;
    var dadTotal = dadPrior + dadMonths;

    // 6+6 특례는 두 사람이 '공통으로 사용한 개월 수'까지만, 최대 6개월.
    // 분할 사용이면 각자의 누적 개월 수로 공통 개월을 센다.
    var common = (momTotal > 0 && dadTotal > 0) ? Math.min(momTotal, dadTotal, 6) : 0;

    var momPlan = leavePlan({
      wageWon: mom.wageWon,
      months: momMonths,
      priorMonths: momPrior,
      use666: true,
      commonMonths: common
    });
    var dadPlan = leavePlan({
      wageWon: dad.wageWon,
      months: dadMonths,
      priorMonths: dadPrior,
      use666: true,
      commonMonths: common
    });

    var bothThree = momTotal >= RULES.leave.extensionEachMin && dadTotal >= RULES.leave.extensionEachMin;
    var overTwelve = momTotal > RULES.leave.maxMonths || dadTotal > RULES.leave.maxMonths;

    return {
      commonMonths: common,
      mom: momPlan,
      dad: dadPlan,
      prior: { mom: momPrior, dad: dadPrior },
      householdTotalWon: momPlan.totalWon + dadPlan.totalWon,
      flags: {
        // 부모가 각각 3개월 이상이면 각자 1년 6개월까지 사용 가능
        extensionEligible: bothThree,
        overTwelve: overTwelve,
        // 12개월 초과분은 두 사람 모두 3개월 이상일 때만 인정
        invalidExtension: overTwelve && !bothThree,
        noLeave: momMonths === 0 && dadMonths === 0
      }
    };
  }

  /**
   * 정해진 총 개월 수를 부부가 어떻게 나눌 때 가구 합계가 가장 큰지 탐색
   * @returns {{best: Array, worst: Array, all: Array}}
   */
  function bestSplits(opts) {
    opts = opts || {};
    var total = clampInt(opts.totalMonths, 0, 36);
    var momWage = Math.max(0, Math.round(num(opts.momWageWon)));
    var dadWage = Math.max(0, Math.round(num(opts.dadWageWon)));
    var momPrior = clampInt(opts.momPriorMonths || 0, 0, RULES.leave.extendedMaxMonths - 1);
    var dadPrior = clampInt(opts.dadPriorMonths || 0, 0, RULES.leave.extendedMaxMonths - 1);
    var all = [];

    for (var momMonths = 0; momMonths <= total; momMonths++) {
      var dadMonths = total - momMonths;
      var momTotal = momPrior + momMonths;
      var dadTotal = dadPrior + dadMonths;
      if (momTotal > RULES.leave.extendedMaxMonths || dadTotal > RULES.leave.extendedMaxMonths) continue;

      var bothThree = momTotal >= 3 && dadTotal >= 3;
      var maxEach = bothThree ? RULES.leave.extendedMaxMonths : RULES.leave.maxMonths;
      if (momTotal > maxEach || dadTotal > maxEach) continue;

      var plan = couplePlan({
        mom: { wageWon: momWage, months: momMonths, priorMonths: momPrior },
        dad: { wageWon: dadWage, months: dadMonths, priorMonths: dadPrior }
      });

      all.push({
        momMonths: momMonths,
        dadMonths: dadMonths,
        momWon: plan.mom.totalWon,
        dadWon: plan.dad.totalWon,
        householdWon: plan.householdTotalWon,
        commonMonths: plan.commonMonths
      });
    }

    var sorted = all.slice().sort(function (a, b) {
      return b.householdWon - a.householdWon;
    });

    return {
      all: all,
      sorted: sorted,
      best: sorted.slice(0, 3),
      worst: sorted.slice(-3).reverse(),
      spreadWon: sorted.length ? sorted[0].householdWon - sorted[sorted.length - 1].householdWon : 0
    };
  }

  /* ───────────────────────── 육아기 근로시간 단축 급여 ───────────────────────── */

  /**
   * @param {object} opts
   *   wageWon      월 통상임금(원)
   *   beforeHours  단축 전 주 소정근로시간
   *   afterHours   단축 후 주 소정근로시간 (15~35, 단축 전보다 작아야 함)
   *   companyPayWon 단축 후 회사 지급 임금(원, 선택). 없으면 통상임금 × 시간비율로 추정
   */
  function reductionPlan(opts) {
    opts = opts || {};
    var R = RULES.reduction;
    var wage = Math.max(0, Math.round(num(opts.wageWon)));
    var before = num(opts.beforeHours);
    var after = num(opts.afterHours);
    var out = {
      valid: true,
      errors: [],
      warnings: [],
      wageWon: wage,
      beforeHours: before,
      afterHours: after,
      reducedHours: 0,
      firstHours: 0,
      restHours: 0,
      firstPartWon: 0,
      restPartWon: 0,
      govWon: 0,
      companyWon: 0,
      totalWon: 0,
      ratio: 0,
      capped: false,
      excessWon: 0
    };

    if (!(before > 0)) {
      out.valid = false;
      out.errors.push('beforeHours');
      return out;
    }
    if (!(after > 0) || after >= before) {
      out.valid = false;
      out.errors.push('afterHours');
      return out;
    }
    if (after < R.minHours || after > R.maxHours) {
      out.valid = false;
      out.errors.push('afterRange');
      return out;
    }

    var reduced = before - after;
    var firstH = Math.min(reduced, R.firstHours);
    var restH = Math.max(0, reduced - R.firstHours);

    var firstBase = clamp(wage * R.rateFirst10, R.floor * MAN, R.capFirst10 * MAN);
    var restBase = clamp(wage * R.rateRest, R.floor * MAN, R.capRest * MAN);

    // 원 미만 버림: 두 구간을 각각 계산한 뒤 버린다(고용센터 지급액과 1원 단위 차이 가능)
    var firstPart = Math.floor(firstBase * firstH / before);
    var restPart = Math.floor(restBase * restH / before);
    var gov = firstPart + restPart;

    var company = (opts.companyPayWon !== undefined && opts.companyPayWon !== null && opts.companyPayWon !== '')
      ? Math.max(0, Math.round(num(opts.companyPayWon)))
      : Math.floor(wage * after / before);

    // 회사 지급 금품 + 급여가 월 통상임금을 넘으면 초과분을 급여에서 차감 (시행령 제104조의4)
    var excess = company + gov - wage;
    if (excess > 0) {
      out.capped = true;
      out.excessWon = excess;
      gov = Math.max(0, gov - excess);
      out.warnings.push('deducted');
    }
    if (after < R.minHours) out.warnings.push('shortHours');

    out.reducedHours = reduced;
    out.firstHours = firstH;
    out.restHours = restH;
    out.firstPartWon = firstPart;
    out.restPartWon = restPart;
    out.govWon = gov;
    out.companyWon = company;
    out.totalWon = gov + company;
    out.ratio = wage > 0 ? (gov + company) / wage : 0;
    return out;
  }

  /* ─────────────────────────── 가구 월별 현금흐름(휴직→단축) ─────────────────────────── */

  /**
   * @param {object} opts
   *   mom / dad: { wageWon, leaveRows(선택), leaveMonths, startMonth(1부터), reduction:{afterHours, months, beforeHours} }
   *   horizon: 표시할 개월 수 (없으면 자동)
   */
  function householdTimeline(opts) {
    opts = opts || {};
    var mom = opts.mom || {};
    var dad = opts.dad || {};
    var horizon = opts.horizon ? clampInt(opts.horizon, 1, 60) : 0;

    function prep(p) {
      var wage = Math.max(0, Math.round(num(p.wageWon)));
      var prior = clampInt(p.priorMonths || 0, 0, RULES.leave.extendedMaxMonths - 1);
      var leaveMonths = clampInt(p.leaveMonths, 0, RULES.leave.extendedMaxMonths - prior);
      var rows = p.leaveRows && p.leaveRows.length
        ? p.leaveRows
        : leavePlan({ wageWon: wage, months: leaveMonths, priorMonths: prior, use666: !!p.use666, commonMonths: p.commonMonths || 0 }).rows;
      var red = null;
      if (p.reduction && p.reduction.months > 0) {
        var rp = reductionPlan({
          wageWon: wage,
          beforeHours: p.reduction.beforeHours || 40,
          afterHours: p.reduction.afterHours,
          companyPayWon: p.reduction.companyPayWon
        });
        if (rp.valid) {
          red = {
            months: clampInt(p.reduction.months, 0, 36),
            afterHours: rp.afterHours,
            perMonth: rp
          };
        }
      }
      return {
        wageWon: wage,
        start: Math.max(1, Math.round(num(p.startMonth) || 1)),
        leaveRows: rows,
        reduction: red
      };
    }

    var M = prep(mom);
    var D = prep(dad);

    function endMonth(p) {
      var leaveEnd = p.start - 1 + p.leaveRows.length;
      var redEnd = p.reduction ? leaveEnd + p.reduction.months : leaveEnd;
      return Math.max(leaveEnd, redEnd);
    }

    var last = horizon || Math.max(endMonth(M), endMonth(D), 1);

    function income(p, m) {
      if (m < p.start) return { phase: 'work', companyWon: p.wageWon, govWon: 0 };
      var li = m - p.start;
      if (li < p.leaveRows.length) {
        return {
          phase: 'leave',
          companyWon: 0,
          govWon: p.leaveRows[li].amountWon,
          monthIndex: li + 1,
          cumMonth: p.leaveRows[li].cumMonth || li + 1
        };
      }
      var ri = li - p.leaveRows.length;
      if (p.reduction && ri < p.reduction.months) {
        return {
          phase: 'reduce',
          companyWon: p.reduction.perMonth.companyWon,
          govWon: p.reduction.perMonth.govWon,
          afterHours: p.reduction.afterHours
        };
      }
      return { phase: 'work', companyWon: p.wageWon, govWon: 0 };
    }

    var rows = [];
    for (var m = 1; m <= last; m++) {
      var mi = income(M, m);
      var di = income(D, m);
      rows.push({
        month: m,
        mom: mi,
        dad: di,
        householdWon: mi.companyWon + mi.govWon + di.companyWon + di.govWon
      });
    }

    var totalHousehold = rows.reduce(function (s, r) { return s + r.householdWon; }, 0);
    var baseline = (M.wageWon + D.wageWon) * last;

    return {
      rows: rows,
      months: last,
      totalHouseholdWon: totalHousehold,
      baselineWon: baseline,
      gapWon: baseline - totalHousehold,
      minWon: rows.length ? Math.min.apply(null, rows.map(function (r) { return r.householdWon; })) : 0
    };
  }

  /* ────────────────────────────── 유틸리티 ────────────────────────────── */

  // Intl 없이도 같은 표기가 나오도록 직접 천단위 구분을 넣는다.
  function group(n) {
    var s = String(Math.round(n));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatMan(won, digits) {
    var d = digits === undefined ? 1 : digits;
    var man = won / MAN;
    var rounded = Math.round(man * Math.pow(10, d)) / Math.pow(10, d);
    var parts = String(rounded).split('.');
    return group(Number(parts[0])) + (parts[1] ? '.' + parts[1] : '');
  }

  function formatWon(won) {
    return group(won);
  }

  return {
    RULES: RULES,
    MAN: MAN,
    leavePlan: leavePlan,
    couplePlan: couplePlan,
    bestSplits: bestSplits,
    reductionPlan: reductionPlan,
    householdTimeline: householdTimeline,
    formatMan: formatMan,
    formatWon: formatWon,
    group: group
  };
});
