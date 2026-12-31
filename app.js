/*!
 * 건설 실무 계산기 — app.js
 * 파일을 더블클릭(file://)해도 바로 동작하는 순수 바닐라 JS.
 * 1) 계산 핵심(Calc)은 UI와 분리되어 있어 콘솔·테스트에서도 호출할 수 있습니다.
 * 2) 아래 UI 코드는 브라우저(document)가 있을 때만 실행됩니다.
 */
(function (root) {
  'use strict';

  /* ============================================================
   * 1. 계산 핵심 (순수 함수 · 단위 테스트 대상)
   * ============================================================ */

  /** 1평 = 400/121 ㎡ ≒ 3.305785 ㎡ */
  var PYEONG_M2 = 3.305785;

  /** KS D 3504:2021 이형철근 공칭 단위중량 (kg/m) — D10 ~ D32 */
  var REBAR = [
    { name: 'D10', kgPerM: 0.560 },
    { name: 'D13', kgPerM: 0.995 },
    { name: 'D16', kgPerM: 1.560 },
    { name: 'D19', kgPerM: 2.250 },
    { name: 'D22', kgPerM: 3.040 },
    { name: 'D25', kgPerM: 3.980 },
    { name: 'D29', kgPerM: 5.040 },
    { name: 'D32', kgPerM: 6.230 }
  ];

  /** 콘크리트 할증률 프리셋 (%) — 철근콘크리트 1% / 무근 2% */
  var CONCRETE_WASTE_PRESETS = { rc: 1, plain: 2 };
  /** 철근 할증률 프리셋 (%) — 이형 3% / 원형 5% */
  var REBAR_WASTE_PRESETS = { deformed: 3, round: 5 };

  var DEFAULT_TRUCK_M3 = 6;     // 레미콘 1대 표준 적재량
  var OVERTIME_RATE = 1.5;      // 연장근로 가산 배율 (간이)
  var HOLIDAY_RATE = 1.5;       // 휴일근로 가산 배율 (간이)

  /** 숫자 변환: 콤마·공백·문자열 허용, 유효하지 않으면 0 */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = parseFloat(String(v).replace(/,/g, '').trim());
    return isFinite(n) ? n : 0;
  }
  function nonNeg(v) {
    var n = num(v);
    return n > 0 ? n : 0;
  }
  function roundTo(v, digits) {
    var p = Math.pow(10, digits);
    return Math.round((v + Number.EPSILON) * p) / p;
  }

  /**
   * 콘크리트 물량·할증·레미콘 대수
   * input: { mode:'dims'|'area', length, width, height, area, thicknessMm, wasteRate(%), truckCapacity(㎥) }
   */
  function calcConcrete(input) {
    input = input || {};
    var mode = input.mode === 'area' ? 'area' : 'dims';
    var volume = 0;
    var dimsText = '';

    if (mode === 'area') {
      var area = nonNeg(input.area);
      var thicknessMm = nonNeg(input.thicknessMm);
      volume = area * (thicknessMm / 1000);
      dimsText = '면적 ' + trimNum(area) + '㎡ × 두께 ' + trimNum(thicknessMm) + 'mm(' + trimNum(thicknessMm / 1000) + 'm)';
    } else {
      var L = nonNeg(input.length);
      var W = nonNeg(input.width);
      var H = nonNeg(input.height);
      volume = L * W * H;
      dimsText = '가로 ' + trimNum(L) + 'm × 세로 ' + trimNum(W) + 'm × 높이 ' + trimNum(H) + 'm';
    }

    var wasteRate = nonNeg(input.wasteRate);
    var truck = nonNeg(input.truckCapacity) || DEFAULT_TRUCK_M3;
    var wasteVol = volume * wasteRate / 100;
    var totalVol = volume + wasteVol;

    var exactTrucks = totalVol / truck;
    var trucks = totalVol > 0 ? Math.ceil(roundTo(exactTrucks, 6)) : 0;
    var lastLoad = trucks > 0 ? totalVol - (trucks - 1) * truck : 0;
    var lastSpare = trucks > 0 ? truck - lastLoad : 0;

    return {
      mode: mode,
      volume: volume,
      wasteRate: wasteRate,
      wasteVol: wasteVol,
      totalVol: totalVol,
      truckCapacity: truck,
      exactTrucks: exactTrucks,
      trucks: trucks,
      lastLoad: lastLoad,
      lastSpare: lastSpare,
      dimsText: dimsText,
      thicknessM: mode === 'area' ? nonNeg(input.thicknessMm) / 1000 : 0
    };
  }

  /** 규격명으로 철근 단위중량 조회 (없으면 D10) */
  function getRebar(spec) {
    for (var i = 0; i < REBAR.length; i++) {
      if (REBAR[i].name === spec) return REBAR[i];
    }
    return REBAR[0];
  }

  /**
   * 철근 총 길이·중량
   * input: { spec:'D16', count:본수, length:1본 길이(m), wasteRate(%) }
   */
  function calcRebar(input) {
    input = input || {};
    var bar = getRebar(input.spec);
    var count = nonNeg(input.count);
    var length = nonNeg(input.length);
    var wasteRate = nonNeg(input.wasteRate);

    var baseLength = count * length;
    var wasteLength = baseLength * wasteRate / 100;
    var totalLengthWithWaste = baseLength + wasteLength;

    var netWeight = baseLength * bar.kgPerM;
    var wasteWeight = netWeight * wasteRate / 100;
    var totalWeight = netWeight + wasteWeight;

    return {
      spec: bar.name,
      kgPerM: bar.kgPerM,
      count: count,
      length: length,
      wasteRate: wasteRate,
      baseLength: baseLength,
      wasteLength: wasteLength,
      totalLengthWithWaste: totalLengthWithWaste,
      netWeight: netWeight,
      wasteWeight: wasteWeight,
      totalWeight: totalWeight,
      netTon: netWeight / 1000,
      totalTon: totalWeight / 1000
    };
  }

  /** 평 → ㎡ */
  function pyeongToM2(pyeong) {
    return nonNeg(pyeong) * PYEONG_M2;
  }
  /** ㎡ → 평 */
  function m2ToPyeong(m2) {
    return nonNeg(m2) / PYEONG_M2;
  }

  /**
   * 개구부 공제 + 측면 마구리 길이(둘레 합)
   * input: { totalArea:전체 면적(㎡), openings:[{name, w, h, qty}] }
   */
  function calcOpenings(input) {
    input = input || {};
    var totalArea = nonNeg(input.totalArea);
    var list = Array.isArray(input.openings) ? input.openings : [];

    var openingsArea = 0;
    var perimeter = 0;
    var openingCount = 0;
    var rows = [];

    for (var i = 0; i < list.length; i++) {
      var o = list[i] || {};
      var qtyRaw = o.qty;
      var qty = (qtyRaw === undefined || qtyRaw === null || qtyRaw === '') ? 1 : nonNeg(qtyRaw);
      var w = nonNeg(o.w);
      var h = nonNeg(o.h);
      var area = w * h * qty;
      var per = 2 * (w + h) * qty;

      openingsArea += area;
      perimeter += per;
      openingCount += qty;
      rows.push({
        name: String(o.name === null || o.name === undefined ? '' : o.name).trim(),
        w: w, h: h, qty: qty, area: area, perimeter: per
      });
    }

    var rawNet = totalArea - openingsArea;
    var exceeds = rawNet < -1e-9;
    var netArea = exceeds ? 0 : rawNet;

    return {
      totalArea: totalArea,
      rows: rows,
      openingsArea: openingsArea,
      netArea: netArea,
      rawNet: rawNet,
      exceeds: exceeds,
      shortage: exceeds ? -rawNet : 0,
      perimeter: perimeter,
      openingCount: openingCount,
      netPyeong: netArea / PYEONG_M2
    };
  }

  /**
   * 일할 급여
   * input: { monthlyPay:월급(원), daysInMonth:해당 월 일수, workedDays:근무일수 }
   */
  function calcProratedSalary(input) {
    input = input || {};
    var monthlyPay = nonNeg(input.monthlyPay);
    var daysInMonth = nonNeg(input.daysInMonth);
    var workedDays = nonNeg(input.workedDays);
    var dailyPay = daysInMonth > 0 ? monthlyPay / daysInMonth : 0;
    var amount = daysInMonth > 0 ? monthlyPay * workedDays / daysInMonth : 0;
    return {
      monthlyPay: monthlyPay,
      daysInMonth: daysInMonth,
      workedDays: workedDays,
      dailyPay: dailyPay,
      amount: amount,
      amountRounded: Math.round(amount),
      dailyPayRounded: Math.round(dailyPay)
    };
  }

  /**
   * 시급·연장·휴일 간이 계산
   * input: { hourlyRate:시급(원), baseHours, overtimeHours, holidayHours }
   */
  function calcHourlyWage(input) {
    input = input || {};
    var rate = nonNeg(input.hourlyRate);
    var baseHours = nonNeg(input.baseHours);
    var overtimeHours = nonNeg(input.overtimeHours);
    var holidayHours = nonNeg(input.holidayHours);

    var basePay = rate * baseHours;
    var overtimePay = rate * OVERTIME_RATE * overtimeHours;
    var holidayPay = rate * HOLIDAY_RATE * holidayHours;
    var totalPay = basePay + overtimePay + holidayPay;

    return {
      hourlyRate: rate,
      baseHours: baseHours,
      overtimeHours: overtimeHours,
      holidayHours: holidayHours,
      overtimeRate: OVERTIME_RATE,
      holidayRate: HOLIDAY_RATE,
      basePay: basePay,
      overtimePay: overtimePay,
      holidayPay: holidayPay,
      totalPay: totalPay,
      basePayRounded: Math.round(basePay),
      overtimePayRounded: Math.round(overtimePay),
      holidayPayRounded: Math.round(holidayPay),
      totalPayRounded: Math.round(totalPay)
    };
  }

  /** 숫자를 불필요한 0 없이 표시 (예: 1.0 → "1", 1000 → "1000") */
  function trimNum(v) {
    var n = Number(v);
    if (!isFinite(n)) return '0';
    return String(Number(n.toFixed(4)));
  }

  var Calc = {
    PYEONG_M2: PYEONG_M2,
    REBAR: REBAR,
    CONCRETE_WASTE_PRESETS: CONCRETE_WASTE_PRESETS,
    REBAR_WASTE_PRESETS: REBAR_WASTE_PRESETS,
    DEFAULT_TRUCK_M3: DEFAULT_TRUCK_M3,
    OVERTIME_RATE: OVERTIME_RATE,
    HOLIDAY_RATE: HOLIDAY_RATE,
    num: num,
    nonNeg: nonNeg,
    roundTo: roundTo,
    trimNum: trimNum,
    calcConcrete: calcConcrete,
    getRebar: getRebar,
    calcRebar: calcRebar,
    pyeongToM2: pyeongToM2,
    m2ToPyeong: m2ToPyeong,
    calcOpenings: calcOpenings,
    calcProratedSalary: calcProratedSalary,
    calcHourlyWage: calcHourlyWage
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Calc;
  root.Calc = Calc;

  /* ============================================================
   * 2. 브라우저 UI
   * ============================================================ */
  if (typeof document === 'undefined') return;

  var KEY_HISTORY = 'site-calc-history-v1';
  var KEY_THEME = 'site-calc-theme-v1';
  var MAX_HISTORY = 30;
  var TABS = ['concrete', 'rebar', 'area', 'wage'];

  var state = {
    concrete: null,
    rebar: null,
    pyeong: { p: 0, m2: 0 },
    area: null,
    pror: null,
    hourly: null
  };

  function $(id) { return document.getElementById(id); }

  function fmt(v, d) {
    var n = Number(v);
    if (!isFinite(n)) n = 0;
    return n.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtWon(v) {
    return fmt(Math.round(Number(v) || 0), 0);
  }
  function trimInput(v, digits) {
    var n = Number(v);
    if (!isFinite(n)) return '';
    return String(Number(n.toFixed(digits === undefined ? 2 : digits)));
  }

  /* ---------- 토스트 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-show'); }, 2400);
  }

  /* ---------- 클립보드 복사 (file:// 대비 fallback 포함) ---------- */
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  function copyText(text) {
    var done = function (ok) {
      toast(ok
        ? '복사되었습니다. 카톡·작업일보에 붙여넣으세요.'
        : '복사가 막혔습니다. 결과를 길게 눌러 직접 선택해 복사하세요.');
      return ok;
    };
    try {
      if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text).then(function () { return done(true); }, function () { return done(legacyCopy(text)); });
      }
    } catch (e) { /* fallback below */ }
    return Promise.resolve(done(legacyCopy(text)));
  }

  /* ---------- 계산 이력 (localStorage) ---------- */
  function loadHistory() {
    try {
      var raw = localStorage.getItem(KEY_HISTORY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function storeHistory(arr) {
    try { localStorage.setItem(KEY_HISTORY, JSON.stringify(arr.slice(0, MAX_HISTORY))); } catch (e) { /* 저장 불가 환경 무시 */ }
  }
  function addHistory(label, text) {
    var list = loadHistory();
    list.unshift({
      id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
      label: label,
      text: text,
      ts: Date.now()
    });
    storeHistory(list);
    renderHistory();
  }
  function removeHistory(id) {
    storeHistory(loadHistory().filter(function (it) { return it.id !== id; }));
    renderHistory();
  }
  function formatWhen(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getMonth() + 1) + '.' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function renderHistory() {
    var ul = $('historyList');
    if (!ul) return;
    var list = loadHistory();
    var empty = $('historyEmpty');
    if (empty) empty.hidden = list.length > 0;
    ul.innerHTML = '';

    list.forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'hist-item';

      var top = document.createElement('div');
      top.className = 'hist-top';

      var badge = document.createElement('span');
      badge.className = 'hist-badge';
      badge.textContent = item.label || '계산';

      var time = document.createElement('time');
      time.className = 'hist-time';
      time.textContent = formatWhen(item.ts);

      var spacer = document.createElement('span');
      spacer.className = 'hist-spacer';

      var btnCopy = document.createElement('button');
      btnCopy.type = 'button';
      btnCopy.className = 'text-btn';
      btnCopy.textContent = '복사';
      btnCopy.setAttribute('aria-label', '이 계산 결과 복사');
      btnCopy.addEventListener('click', function () { copyText(item.text); });

      var btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'text-btn text-btn-danger';
      btnDel.textContent = '삭제';
      btnDel.setAttribute('aria-label', '이 계산 이력 삭제');
      btnDel.addEventListener('click', function () { removeHistory(item.id); });

      top.appendChild(badge);
      top.appendChild(time);
      top.appendChild(spacer);
      top.appendChild(btnCopy);
      top.appendChild(btnDel);

      var pre = document.createElement('pre');
      pre.className = 'hist-text';
      pre.textContent = item.text;

      li.appendChild(top);
      li.appendChild(pre);
      ul.appendChild(li);
    });
  }

  /* ---------- 테마 ---------- */
  function applyTheme(theme) {
    var t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    var btn = $('themeToggle');
    if (btn) {
      btn.textContent = t === 'dark' ? '☀️' : '🌙';
      btn.setAttribute('aria-label', t === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환');
    }
    try { localStorage.setItem(KEY_THEME, t); } catch (e) { /* ignore */ }
  }

  /* ---------- 탭 ---------- */
  function activateTab(name, focusTab) {
    if (TABS.indexOf(name) === -1) name = 'concrete';
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-tab') === name;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
      tabs[i].tabIndex = on ? 0 : -1;
      if (on && focusTab) tabs[i].focus();
    }
    var panels = document.querySelectorAll('.panel');
    for (var j = 0; j < panels.length; j++) {
      panels[j].hidden = panels[j].getAttribute('data-panel') !== name;
    }
    try { window.history.replaceState(null, '', '#' + name); } catch (e) { /* file:// 등에서 무시 */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- 프리셋 칩 활성 표시 ---------- */
  function syncChips(container, attr, value) {
    if (!container) return;
    var chips = container.querySelectorAll('.chip');
    var v = Number(value);
    for (var i = 0; i < chips.length; i++) {
      var match = Math.abs(Number(chips[i].getAttribute(attr)) - v) < 1e-9;
      chips[i].classList.toggle('is-active', match);
      chips[i].setAttribute('aria-pressed', match ? 'true' : 'false');
    }
  }

  /* ============================================================
   * 3. 콘크리트 계산기
   * ============================================================ */
  var concMode = 'dims';

  function getConcreteResult() {
    return Calc.calcConcrete({
      mode: concMode,
      length: $('concL').value,
      width: $('concW').value,
      height: $('concH').value,
      area: $('concArea').value,
      thicknessMm: $('concThick').value,
      wasteRate: $('concWaste').value,
      truckCapacity: $('concTruck').value
    });
  }

  function renderConcrete() {
    if (!$('concTotal')) return;
    var r = getConcreteResult();
    state.concrete = r;

    $('concTotal').textContent = fmt(r.totalVol, 2);
    $('concNet').textContent = fmt(r.volume, 2);
    $('concWastePct').textContent = trimNum(r.wasteRate);
    $('concWasteVol').textContent = fmt(r.wasteVol, 2);
    $('concTrucks').textContent = trimNum(r.trucks);
    $('concLast').textContent = fmt(r.lastLoad, 2);
    $('concSpare').textContent = fmt(r.lastSpare, 2);

    if (r.totalVol > 0) {
      $('concLine').textContent = fmt(r.totalVol, 2) + '㎥ ÷ ' + trimNum(r.truckCapacity) + '㎥ = '
        + fmt(r.exactTrucks, 2) + '대 → 올림 ' + trimNum(r.trucks) + '대';
    } else {
      $('concLine').textContent = '치수를 입력하면 총 물량과 레미콘 대수를 계산합니다.';
    }

    var hint = $('concAreaHint');
    if (hint) {
      hint.textContent = '두께 ' + trimNum(Calc.nonNeg($('concThick').value)) + 'mm = ' + trimNum(r.thicknessM) + 'm';
    }
    syncChips(document.querySelector('[aria-label="할증률 프리셋"]'), 'data-conc-waste', r.wasteRate);
  }

  function concreteText() {
    var r = state.concrete || getConcreteResult();
    var lines = ['[콘크리트 물량]', r.dimsText];
    lines.push('정미량 ' + fmt(r.volume, 2) + '㎥ + 할증 ' + trimNum(r.wasteRate) + '% '
      + fmt(r.wasteVol, 2) + '㎥ = 총 ' + fmt(r.totalVol, 2) + '㎥');
    if (r.trucks > 0) {
      lines.push('레미콘 ' + trimNum(r.truckCapacity) + '㎥/대 → ' + trimNum(r.trucks) + '대 (마지막 차 '
        + fmt(r.lastLoad, 2) + '㎥, 여유 ' + fmt(r.lastSpare, 2) + '㎥)');
    } else {
      lines.push('레미콘 대수: 0대');
    }
    return lines.join('\n');
  }

  function bindConcrete() {
    var panel = $('panel-concrete');
    if (!panel) return;
    panel.addEventListener('input', function (e) {
      if (e.target && e.target.classList && e.target.classList.contains('chip')) return;
      renderConcrete();
    });
    panel.addEventListener('change', renderConcrete);

    var segBtns = panel.querySelectorAll('.seg-btn');
    for (var i = 0; i < segBtns.length; i++) {
      segBtns[i].addEventListener('click', function () {
        concMode = this.getAttribute('data-mode') === 'area' ? 'area' : 'dims';
        for (var k = 0; k < segBtns.length; k++) {
          var on = segBtns[k] === this;
          segBtns[k].classList.toggle('is-active', on);
          segBtns[k].setAttribute('aria-pressed', on ? 'true' : 'false');
        }
        $('concDims').hidden = concMode !== 'dims';
        $('concAreaWrap').hidden = concMode !== 'area';
        $('concAreaHint').hidden = concMode !== 'area';
        renderConcrete();
      });
    }

    var chips = panel.querySelectorAll('[data-conc-waste]');
    for (var c = 0; c < chips.length; c++) {
      chips[c].addEventListener('click', function () {
        $('concWaste').value = this.getAttribute('data-conc-waste');
        renderConcrete();
      });
    }

    $('copyConcrete').addEventListener('click', function () {
      renderConcrete();
      if (!state.concrete || state.concrete.totalVol <= 0) { toast('치수를 먼저 입력하세요.'); return; }
      var text = concreteText();
      var btn = this;
      copyText(text).then(function (ok) {
        if (ok) { addHistory('콘크리트', text); flashButton(btn, '✓ 복사됨'); }
      });
    });
    $('saveConcrete').addEventListener('click', function () {
      renderConcrete();
      if (!state.concrete || state.concrete.totalVol <= 0) { toast('치수를 먼저 입력하세요.'); return; }
      addHistory('콘크리트', concreteText());
      toast('계산 이력에 저장했습니다.');
    });
  }

  /* ============================================================
   * 4. 철근 계산기
   * ============================================================ */
  function buildRebarOptions() {
    var sel = $('rebarSpec');
    var body = $('rebarTableBody');
    if (!sel) return;
    sel.innerHTML = '';
    for (var i = 0; i < Calc.REBAR.length; i++) {
      var b = Calc.REBAR[i];
      var opt = document.createElement('option');
      opt.value = b.name;
      opt.textContent = b.name + ' · ' + b.kgPerM.toFixed(3) + ' kg/m';
      if (b.name === 'D16') opt.selected = true;
      sel.appendChild(opt);

      if (body) {
        var tr = document.createElement('tr');
        var td1 = document.createElement('th');
        td1.scope = 'row';
        td1.textContent = b.name;
        var td2 = document.createElement('td');
        td2.textContent = b.kgPerM.toFixed(3);
        var td3 = document.createElement('td');
        td3.textContent = (b.kgPerM * 8).toFixed(2);
        tr.appendChild(td1);
        tr.appendChild(td2);
        tr.appendChild(td3);
        body.appendChild(tr);
      }
    }
  }

  function getRebarResult() {
    return Calc.calcRebar({
      spec: $('rebarSpec').value,
      count: $('rebarCount').value,
      length: $('rebarLength').value,
      wasteRate: $('rebarWaste').value
    });
  }

  function renderRebar() {
    if (!$('rebarTotalKg')) return;
    var r = getRebarResult();
    state.rebar = r;

    $('rebarTotalKg').textContent = fmt(r.totalWeight, 2);
    $('rebarTotalTon').textContent = fmt(r.totalTon, 3);
    $('rebarSpecOut').textContent = r.spec;
    $('rebarKgM').textContent = r.kgPerM.toFixed(3);
    $('rebarBaseLen').textContent = fmt(r.baseLength, 2);
    $('rebarWasteLen').textContent = fmt(r.totalLengthWithWaste, 2);
    $('rebarNetKg').textContent = fmt(r.netWeight, 2);
    $('rebarWasteKg').textContent = fmt(r.wasteWeight, 2);

    syncChips(document.querySelector('[aria-label="철근 할증률 프리셋"]'), 'data-rebar-waste', r.wasteRate);
  }

  function rebarText() {
    var r = state.rebar || getRebarResult();
    return [
      '[철근 중량] ' + r.spec + ' · ' + r.kgPerM.toFixed(3) + 'kg/m',
      trimNum(r.count) + '본 × ' + trimNum(r.length) + 'm = ' + fmt(r.baseLength, 2) + 'm',
      '할증 ' + trimNum(r.wasteRate) + '% → 총 길이 ' + fmt(r.totalLengthWithWaste, 2) + 'm',
      '순중량 ' + fmt(r.netWeight, 2) + 'kg → 할증 포함 ' + fmt(r.totalWeight, 2) + 'kg (' + fmt(r.totalTon, 3) + 'ton)'
    ].join('\n');
  }

  function bindRebar() {
    var panel = $('panel-rebar');
    if (!panel) return;
    panel.addEventListener('input', function (e) {
      if (e.target && e.target.classList && e.target.classList.contains('chip')) return;
      renderRebar();
    });
    panel.addEventListener('change', renderRebar);

    var chips = panel.querySelectorAll('[data-rebar-waste]');
    for (var c = 0; c < chips.length; c++) {
      chips[c].addEventListener('click', function () {
        $('rebarWaste').value = this.getAttribute('data-rebar-waste');
        renderRebar();
      });
    }

    $('copyRebar').addEventListener('click', function () {
      renderRebar();
      if (!state.rebar || state.rebar.totalWeight <= 0) { toast('본수와 길이를 먼저 입력하세요.'); return; }
      var text = rebarText();
      var btn = this;
      copyText(text).then(function (ok) {
        if (ok) { addHistory('철근', text); flashButton(btn, '✓ 복사됨'); }
      });
    });
    $('saveRebar').addEventListener('click', function () {
      renderRebar();
      if (!state.rebar || state.rebar.totalWeight <= 0) { toast('본수와 길이를 먼저 입력하세요.'); return; }
      addHistory('철근', rebarText());
      toast('계산 이력에 저장했습니다.');
    });
  }

  /* ============================================================
   * 5. 평 ↔ ㎡ & 개구부 공제
   * ============================================================ */
  var pyeongLock = false;

  function renderPyeongFrom(field) {
    if (pyeongLock) return;
    pyeongLock = true;

    var p = Calc.nonNeg($('pyeongIn').value);
    var m2 = Calc.nonNeg($('m2In').value);

    if (field === 'm2') {
      var pVal = Calc.m2ToPyeong(m2);
      $('pyeongIn').value = trimInput(pVal, 2);
      state.pyeong = { p: pVal, m2: m2 };
    } else {
      var m2Val = Calc.pyeongToM2(p);
      $('m2In').value = trimInput(m2Val, 2);
      state.pyeong = { p: p, m2: m2Val };
    }

    pyeongLock = false;
  }

  function pyeongText() {
    var p = state.pyeong.p || 0;
    var m2 = state.pyeong.m2 || 0;
    return [
      '[평 ↔ ㎡] ' + fmt(p, 2) + '평 = ' + fmt(m2, 2) + '㎡ · ' + fmt(m2, 2) + '㎡ = ' + fmt(Calc.m2ToPyeong(m2), 2) + '평',
      '(1평 = 3.305785㎡)'
    ].join('\n');
  }

  function addOpeningRow(data) {
    var list = $('openingList');
    if (!list) return;
    data = data || {};

    var row = document.createElement('div');
    row.className = 'opening-row';

    var top = document.createElement('div');
    top.className = 'opening-top';

    var nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'op-name';
    nameInput.setAttribute('list', 'openingNames');
    nameInput.setAttribute('placeholder', 'DA / PS / 창호');
    nameInput.setAttribute('aria-label', '개구부 이름');
    nameInput.setAttribute('autocomplete', 'off');
    nameInput.value = data.name || '';

    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'op-del';
    del.setAttribute('aria-label', '이 개구부 삭제');
    del.textContent = '✕';
    del.addEventListener('click', function () {
      row.remove();
      renderArea();
    });

    top.appendChild(nameInput);
    top.appendChild(del);

    var grid = document.createElement('div');
    grid.className = 'opening-grid';

    var defs = [
      { label: '가로 (m)', cls: 'op-w', val: data.w, placeholder: '0', mode: 'decimal', step: 'any' },
      { label: '세로 (m)', cls: 'op-h', val: data.h, placeholder: '0', mode: 'decimal', step: 'any' },
      { label: '수량', cls: 'op-qty', val: data.qty === undefined ? 1 : data.qty, placeholder: '1', mode: 'numeric', step: '1' }
    ];
    for (var i = 0; i < defs.length; i++) {
      var lab = document.createElement('label');
      lab.textContent = defs[i].label;
      var inp = document.createElement('input');
      inp.type = 'number';
      inp.className = defs[i].cls;
      inp.setAttribute('inputmode', defs[i].mode);
      inp.setAttribute('step', defs[i].step);
      inp.setAttribute('min', '0');
      inp.setAttribute('placeholder', defs[i].placeholder);
      inp.value = (defs[i].val === undefined || defs[i].val === null) ? '' : defs[i].val;
      inp.addEventListener('input', renderArea);
      lab.appendChild(inp);
      grid.appendChild(lab);
    }

    var sum = document.createElement('p');
    sum.className = 'opening-sum';
    sum.textContent = '면적 0.00㎡ · 둘레 0.00m';

    row.appendChild(top);
    row.appendChild(grid);
    row.appendChild(sum);
    list.appendChild(row);
    renderArea();
  }

  function readOpenings() {
    var rows = document.querySelectorAll('#openingList .opening-row');
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      out.push({
        name: r.querySelector('.op-name').value,
        w: r.querySelector('.op-w').value,
        h: r.querySelector('.op-h').value,
        qty: r.querySelector('.op-qty').value
      });
    }
    return out;
  }

  function renderArea() {
    if (!$('areaNet')) return;
    var total = Calc.nonNeg($('totalArea').value);
    var r = Calc.calcOpenings({ totalArea: total, openings: readOpenings() });
    state.area = r;

    $('openingSum').textContent = fmt(r.openingsArea, 2) + '㎡';
    var rowEls = document.querySelectorAll('#openingList .opening-row');
    for (var i = 0; i < rowEls.length && i < r.rows.length; i++) {
      var o = r.rows[i];
      rowEls[i].querySelector('.opening-sum').textContent =
        '면적 ' + fmt(o.area, 2) + '㎡ · 둘레 ' + fmt(o.perimeter, 2) + 'm';
    }

    $('areaNet').textContent = fmt(r.netArea, 2);
    $('areaNetPyeong').textContent = fmt(r.netPyeong, 2);
    $('areaTotal').textContent = fmt(r.totalArea, 2);
    $('areaOpen').textContent = fmt(r.openingsArea, 2);
    $('areaCount').textContent = trimNum(r.openingCount);
    $('areaPerim').textContent = fmt(r.perimeter, 2);
    $('areaWarn').hidden = !r.exceeds;
  }

  function areaText() {
    var r = state.area;
    if (!r) return '';
    var lines = ['[개구부 공제] 전체 ' + fmt(r.totalArea, 2) + '㎡'];
    var parts = [];
    for (var i = 0; i < r.rows.length; i++) {
      var o = r.rows[i];
      if (o.area <= 0) continue;
      parts.push((o.name || '개구부') + ' ' + trimNum(o.w) + '×' + trimNum(o.h) + '×' + trimNum(o.qty));
    }
    lines.push('개구부 ' + fmt(r.openingsArea, 2) + '㎡ (' + trimNum(r.openingCount) + '개소) → 순면적 '
      + fmt(r.netArea, 2) + '㎡ (' + fmt(r.netPyeong, 2) + '평)');
    lines.push('측면 마구리 둘레 합 ' + fmt(r.perimeter, 2) + 'm');
    if (parts.length) lines.push('구성: ' + parts.join(', '));
    if (r.exceeds) lines.push('⚠️ 개구부 면적이 전체 면적보다 ' + fmt(r.shortage, 2) + '㎡ 큽니다.');
    return lines.join('\n');
  }

  function bindArea() {
    var panel = $('panel-area');
    if (!panel) return;

    $('pyeongIn').addEventListener('input', function () { renderPyeongFrom('pyeong'); });
    $('m2In').addEventListener('input', function () { renderPyeongFrom('m2'); });
    $('totalArea').addEventListener('input', renderArea);
    $('totalArea').addEventListener('change', renderArea);

    $('addOpening').addEventListener('click', function () {
      addOpeningRow({ name: '', w: '', h: '', qty: 1 });
      var rows = document.querySelectorAll('#openingList .opening-row');
      if (rows.length) {
        var last = rows[rows.length - 1];
        last.scrollIntoView({ behavior: 'smooth', block: 'center' });
        var firstInput = last.querySelector('.op-name');
        if (firstInput) firstInput.focus();
      }
    });

    $('copyPyeong').addEventListener('click', function () {
      renderPyeongFrom('pyeong');
      if (!(state.pyeong.p > 0 || state.pyeong.m2 > 0)) { toast('평 또는 ㎡ 값을 먼저 입력하세요.'); return; }
      var text = pyeongText();
      var btn = this;
      copyText(text).then(function (ok) {
        if (ok) { addHistory('평↔㎡', text); flashButton(btn, '✓ 복사됨'); }
      });
    });

    $('copyArea').addEventListener('click', function () {
      renderArea();
      if (!state.area || state.area.totalArea <= 0) { toast('전체 면적을 먼저 입력하세요.'); return; }
      var text = areaText();
      var btn = this;
      copyText(text).then(function (ok) {
        if (ok) { addHistory('면적', text); flashButton(btn, '✓ 복사됨'); }
      });
    });
    $('saveArea').addEventListener('click', function () {
      renderArea();
      if (!state.area || state.area.totalArea <= 0) { toast('전체 면적을 먼저 입력하세요.'); return; }
      addHistory('면적', areaText());
      toast('계산 이력에 저장했습니다.');
    });
  }

  /* ============================================================
   * 6. 일할 급여 · 시급 계산기
   * ============================================================ */
  function renderWage() {
    if (!$('prorAmount')) return;

    var monthly = Calc.nonNeg($('wageMonthly').value);
    var dim = Calc.nonNeg($('wageDays').value);
    var worked = Calc.nonNeg($('wageWorked').value);
    var r = Calc.calcProratedSalary({ monthlyPay: monthly, daysInMonth: dim, workedDays: worked });
    state.pror = r;

    $('prorAmount').textContent = fmtWon(r.amountRounded);
    $('prorDaily').textContent = fmtWon(r.dailyPayRounded);
    $('prorFormula').textContent = dim > 0
      ? fmt(monthly, 0) + ' × ' + trimNum(worked) + ' ÷ ' + trimNum(dim)
      : '해당 월 일수를 입력하세요';

    syncChips(document.querySelector('[aria-label="해당 월 일수 선택"]'), 'data-days', dim);

    var h = Calc.calcHourlyWage({
      hourlyRate: $('hourRate').value,
      baseHours: $('hourBase').value,
      overtimeHours: $('hourOT').value,
      holidayHours: $('hourHoliday').value
    });
    state.hourly = h;

    $('hourTotal').textContent = fmtWon(h.totalPayRounded);
    $('hourBaseH').textContent = trimNum(h.baseHours);
    $('hourOTH').textContent = trimNum(h.overtimeHours);
    $('hourHH').textContent = trimNum(h.holidayHours);
    $('hourBasePay').textContent = fmtWon(h.basePay);
    $('hourOTPay').textContent = fmtWon(h.overtimePay);
    $('hourHolidayPay').textContent = fmtWon(h.holidayPay);
  }

  function prorText() {
    var r = state.pror;
    if (!r) return '';
    return [
      '[일할 급여] 월급 ' + fmt(r.monthlyPay, 0) + '원',
      fmt(r.monthlyPay, 0) + '원 × ' + trimNum(r.workedDays) + '일 ÷ ' + trimNum(r.daysInMonth) + '일 = '
        + fmt(r.amountRounded, 0) + '원 (일급 ' + fmt(r.dailyPayRounded, 0) + '원, 원 단위 반올림)'
    ].join('\n');
  }

  function hourlyText() {
    var h = state.hourly;
    if (!h) return '';
    return [
      '[시급 간이 계산] 시급 ' + fmt(h.hourlyRate, 0) + '원',
      '기본 ' + trimNum(h.baseHours) + 'h ' + fmt(h.basePayRounded, 0) + '원'
        + ' + 연장 ' + trimNum(h.overtimeHours) + 'h(×' + h.overtimeRate + ') ' + fmt(h.overtimePayRounded, 0) + '원'
        + ' + 휴일 ' + trimNum(h.holidayHours) + 'h(×' + h.holidayRate + ') ' + fmt(h.holidayPayRounded, 0) + '원'
        + ' = 합계 ' + fmt(h.totalPayRounded, 0) + '원',
      '※ 세전·참고용 (세금·4대보험·주휴수당 등 미반영)'
    ].join('\n');
  }

  function bindWage() {
    var panel = $('panel-wage');
    if (!panel) return;
    panel.addEventListener('input', function (e) {
      if (e.target && e.target.classList && e.target.classList.contains('chip')) return;
      renderWage();
    });
    panel.addEventListener('change', renderWage);

    var dayChips = panel.querySelectorAll('[data-days]');
    for (var i = 0; i < dayChips.length; i++) {
      dayChips[i].addEventListener('click', function () {
        $('wageDays').value = this.getAttribute('data-days');
        renderWage();
      });
    }

    $('copyPror').addEventListener('click', function () {
      renderWage();
      if (!state.pror || state.pror.amount <= 0) { toast('월급·일수·근무일수를 먼저 입력하세요.'); return; }
      var text = prorText();
      var btn = this;
      copyText(text).then(function (ok) {
        if (ok) { addHistory('일할 급여', text); flashButton(btn, '✓ 복사됨'); }
      });
    });
    $('savePror').addEventListener('click', function () {
      renderWage();
      if (!state.pror || state.pror.amount <= 0) { toast('월급·일수·근무일수를 먼저 입력하세요.'); return; }
      addHistory('일할 급여', prorText());
      toast('계산 이력에 저장했습니다.');
    });

    $('copyHourly').addEventListener('click', function () {
      renderWage();
      if (!state.hourly || state.hourly.totalPay <= 0) { toast('시급과 시간을 먼저 입력하세요.'); return; }
      var text = hourlyText();
      var btn = this;
      copyText(text).then(function (ok) {
        if (ok) { addHistory('시급', text); flashButton(btn, '✓ 복사됨'); }
      });
    });
    $('saveHourly').addEventListener('click', function () {
      renderWage();
      if (!state.hourly || state.hourly.totalPay <= 0) { toast('시급과 시간을 먼저 입력하세요.'); return; }
      addHistory('시급', hourlyText());
      toast('계산 이력에 저장했습니다.');
    });
  }

  /* ---------- 버튼 잠깐 피드백 ---------- */
  function flashButton(btn, tempLabel) {
    if (!btn) return;
    if (!btn.getAttribute('data-orig-label')) btn.setAttribute('data-orig-label', btn.textContent);
    btn.textContent = tempLabel;
    setTimeout(function () {
      btn.textContent = btn.getAttribute('data-orig-label');
    }, 1500);
  }

  /* ============================================================
   * 7. 초기화
   * ============================================================ */
  function init() {
    // 테마
    var curTheme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    applyTheme(curTheme);
    $('themeToggle').addEventListener('click', function () {
      var now = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      applyTheme(now === 'dark' ? 'light' : 'dark');
    });

    // 탭
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () { activateTab(this.getAttribute('data-tab'), false); });
      tabs[i].addEventListener('keydown', function (e) {
        var idx = TABS.indexOf(this.getAttribute('data-tab'));
        var next = null;
        if (e.key === 'ArrowRight') next = TABS[(idx + 1) % TABS.length];
        else if (e.key === 'ArrowLeft') next = TABS[(idx - 1 + TABS.length) % TABS.length];
        else if (e.key === 'Home') next = TABS[0];
        else if (e.key === 'End') next = TABS[TABS.length - 1];
        if (next) { e.preventDefault(); activateTab(next, true); }
      });
    }

    buildRebarOptions();
    bindConcrete();
    bindRebar();
    bindArea();
    bindWage();

    // 개구부 기본 예시 2개 (DA, PS)
    addOpeningRow({ name: 'DA', w: 1.0, h: 2.1, qty: 2 });
    addOpeningRow({ name: 'PS', w: 0.9, h: 0.9, qty: 1 });

    renderConcrete();
    renderRebar();
    renderPyeongFrom('pyeong');
    renderArea();
    renderWage();
    renderHistory();

    $('clearHistory').addEventListener('click', function () {
      if (!loadHistory().length) { toast('지울 이력이 없습니다.'); return; }
      if (window.confirm('저장된 계산 이력을 모두 지울까요?')) {
        storeHistory([]);
        renderHistory();
        toast('계산 이력을 모두 지웠습니다.');
      }
    });

    // URL 해시(#rebar 등)로 특정 탭 바로 열기
    var hash = (window.location.hash || '').replace('#', '');
    if (TABS.indexOf(hash) !== -1 && hash !== 'concrete') activateTab(hash, false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})(typeof window !== 'undefined' ? window : globalThis);
