// Zeitersparnis-Rechner (content/werkzeugkasten/zeitersparnis-rechner/). Vanilla JS, no build step.
// The ranges live in the server-rendered table (data-worst/normal/best on each hours input), so
// crawlers and this script read the same numbers. The maths is a pure function (calc) so
// seo/test_zeitersparnis_rechner.js can check it in node without a browser.
(function () {
  var WEEKS = 44;       // working weeks per year, an assumption shown on the page
  var PROJECT_EUR = 5000; // net: Use-Case-Design 1.500 + KI-Infrastruktur 1.000 + Umsetzung 2.500
  var CASES = ['worst', 'normal', 'best'];

  // rows: [{name, hours, worst, normal, best}] (hours per week per person, shares in percent)
  function calc(rows, staff, rate) {
    var top = null;
    var topEur = 0;
    rows.forEach(function (r) {
      var eur = r.hours * (r.normal / 100) * staff * WEEKS * rate;
      if (eur > topEur) { topEur = eur; top = r; }
    });
    var out = { top: top ? top.name : null, cases: {} };
    CASES.forEach(function (c) {
      var hpw = rows.reduce(function (s, r) { return s + r.hours * (r[c] / 100); }, 0);
      var hyear = hpw * staff * WEEKS;
      var months = null;
      if (top) {
        var topYear = top.hours * (top[c] / 100) * staff * WEEKS * rate;
        months = topYear > 0 ? PROJECT_EUR / (topYear / 12) : null;
      }
      out.cases[c] = { hpw: hpw, hyear: hyear, eur: hyear * rate, months: months };
    });
    return out;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { calc: calc, WEEKS: WEEKS, PROJECT_EUR: PROJECT_EUR };
  if (typeof document === 'undefined') return;

  var root = document.querySelector('[data-calc]');
  if (!root) return;
  var sliders = Array.prototype.slice.call(root.querySelectorAll('[data-calc-hours]'));
  var staffEl = root.querySelector('[data-calc-staff]');
  var rateEl = root.querySelector('[data-calc-rate]');
  var weekbar = root.querySelector('[data-calc-weekbar]');
  var weektotal = root.querySelector('[data-calc-weektotal]');
  var submit = root.querySelector('[data-calc-submit]');
  var dialog = document.querySelector('[data-calc-dialog]');
  var nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  var nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
  var nfh = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

  function num(el, min, max) {
    // A task group (role=group div) carries its hours in the checked radio's value.
    var checked = el.tagName !== 'INPUT' ? el.querySelector('input:checked') : null;
    var v = parseFloat(String(checked ? checked.value : el.value).replace(',', '.'));
    if (!isFinite(v)) return 0;
    return Math.min(max, Math.max(min, v));
  }
  function rows() {
    return sliders.map(function (el) {
      return {
        name: el.getAttribute('data-name'),
        hours: num(el, 0, 40),
        worst: parseFloat(el.getAttribute('data-worst')),
        normal: parseFloat(el.getAttribute('data-normal')),
        best: parseFloat(el.getAttribute('data-best'))
      };
    });
  }

  // Slider fill and value label. Native range inputs have no filled track, so --p drives a gradient in CSS.
  function paint(el, text) {
    var min = parseFloat(el.min), max = parseFloat(el.max);
    el.style.setProperty('--p', ((el.value - min) / (max - min) * 100) + '%');
    var out = root.querySelector('output[for="' + el.id + '"]');
    if (out) out.textContent = text;
  }

  // The week as one stacked bar, one segment per task; the row dots (same colour classes) are the legend.
  function update() {
    var total = 0;
    var segs = [];
    sliders.forEach(function (el, i) {
      var h = num(el, 0, 40);
      total += h;
      var lvl = el.querySelector('[data-lvl], .calc-lvl');
      if (lvl) lvl.textContent = h <= 0 ? 'Keine' : h <= 1 ? 'Niedrig' : h <= 3 ? 'Mittel' : 'Hoch';
      segs.push({ h: h, cls: 'calc-c' + (i + 1), name: el.getAttribute('data-name') });
    });
    paint(staffEl, String(Math.floor(num(staffEl, 1, 100))));
    paint(rateEl, nf0.format(num(rateEl, 0, 1000)) + ' €');
    weekbar.textContent = '';
    if (total > 0) {
      segs.forEach(function (sg) {
        if (sg.h <= 0) return;
        var span = document.createElement('span');
        span.className = 'calc-seg ' + sg.cls;
        span.style.flexGrow = String(sg.h);
        span.title = sg.name + ': ' + nfh.format(sg.h) + ' h';
        weekbar.appendChild(span);
      });
      weektotal.textContent = 'Zusammen ca. ' + nfh.format(total) + ' Stunden pro Woche und Person';
    } else {
      weektotal.textContent = 'Noch keine Stunden eingetragen.';
    }
    submit.disabled = total <= 0;
  }

  function show() {
    var staff = Math.floor(num(staffEl, 1, 100));
    var rate = num(rateEl, 0, 1000);
    var res = calc(rows(), staff, rate);
    var maxEur = Math.max(res.cases.best.eur, 1);
    CASES.forEach(function (c) {
      var o = res.cases[c];
      var bar = dialog.querySelector('[data-bar="' + c + '"]');
      if (bar) bar.style.setProperty('--w', (o.eur / maxEur * 100) + '%');
    });
    Array.prototype.forEach.call(dialog.querySelectorAll('[data-out]'), function (el) {
      var m = /^(hpw|hyear|eur|months)-(worst|normal|best)/.exec(el.getAttribute('data-out'));
      var o = res.cases[m[2]];
      el.textContent = m[1] === 'hpw' ? nf1.format(o.hpw) + ' h'
        : m[1] === 'hyear' ? nf0.format(o.hyear) + ' h'
        : m[1] === 'eur' ? nf0.format(o.eur) + ' €'
        : (o.months === null ? 'nicht berechenbar' : nf1.format(o.months) + ' Monate');
    });
    var top = dialog.querySelector('[data-calc-top]');
    if (top) top.textContent = res.top || '–';
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
  }
  function close() {
    if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open');
  }

  // Info tooltips: hover and keyboard focus are pure CSS; a tap (touch has no hover) toggles .is-open here.
  root.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.calc-i') : null;
    Array.prototype.forEach.call(root.querySelectorAll('.calc-info.is-open'), function (n) { if (!b || n !== b.parentNode) n.classList.remove('is-open'); });
    if (b) b.parentNode.classList.toggle('is-open');
  });
  root.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') Array.prototype.forEach.call(root.querySelectorAll('.calc-info.is-open'), function (n) { n.classList.remove('is-open'); });
  });
  // Re-clicking the chosen bar resets the task to "Keine" (radios can't be unchecked natively).
  root.addEventListener('click', function (e) {
    var inp = e.target.matches && e.target.matches('.calc-meter input') ? e.target : null;
    if (!inp || inp.value === '0') return;
    if (inp.getAttribute('data-was') === '1') { var none = inp.closest('.calc-meter').querySelector('input[value="0"]'); none.checked = true; update(); }
  });
  root.addEventListener('pointerdown', function (e) {
    Array.prototype.forEach.call(root.querySelectorAll('.calc-meter input'), function (i) { i.removeAttribute('data-was'); if (i.checked) i.setAttribute('data-was', '1'); });
  });
  root.addEventListener('input', update);
  submit.addEventListener('click', show);
  Array.prototype.forEach.call(dialog.querySelectorAll('[data-calc-close]'), function (b) { b.addEventListener('click', close); });
  // A click on the backdrop lands on the <dialog> element itself, not on its inner body.
  dialog.addEventListener('click', function (e) { if (e.target === dialog) close(); });
  update();
})();
