// Auftragsbestätigung-Vorlage (content/werkzeugkasten/auftragsbestaetigung-vorlage/). Vanilla JS, no build step.
// The visitor types straight into the sheet (.ab-sheet); this script sizes the inline fields, mirrors the few
// repeated values (sender name and address), adds or removes positions and computes the totals. Nothing is
// stored or sent. The maths and the e-mail text are pure functions so seo/test_auftragsbestaetigung_vorlage.js
// can check them in node.
(function () {
  var MAX_ITEMS = 8; // the printed sheet is sized for 8 positions on one A4 page

  // Number as typed -> NaN if it isn't one. German "1.234,56" and "1.250" (dot groups of three = thousands),
  // "12,5", "12.5", and English "1,250.00" all read the way the visitor meant them.
  function parse(v) {
    var s = String(v == null ? '' : v).trim().replace(/\s|€/g, '');
    var c = s.lastIndexOf(','), d = s.lastIndexOf('.');
    if (c > d) s = s.replace(/\./g, '').replace(',', '.');
    else if (c >= 0) s = s.replace(/,/g, '');
    else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : NaN;
  }
  function num(v) { var n = parse(v); return isNaN(n) ? 0 : n; }
  function cents(n) { return Math.round(n * 100) / 100; }

  // items: [{desc, qty, unit, price}] as typed; empty rows are dropped
  function totals(items, vatRate) {
    var lines = items.filter(function (it) { return (it.desc || '').trim() || num(it.qty) || num(it.price); })
      .map(function (it) { return { desc: (it.desc || '').trim(), qty: num(it.qty), unit: (it.unit || '').trim(), price: num(it.price), total: cents(num(it.qty) * num(it.price)) }; });
    var net = cents(lines.reduce(function (s, l) { return s + l.total; }, 0));
    var vat = cents(net * num(vatRate) / 100);
    return { lines: lines, net: net, vat: vat, gross: cents(net + vat) };
  }

  function money(n) { return n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function eur(n) { return money(n) + ' €'; }
  function qtyText(n) { return n.toLocaleString('de-DE', { maximumFractionDigits: 3 }); }
  function or(v, ph) { v = (v || '').trim(); return v || ph; }
  function oneLine(v) { return (v || '').trim().replace(/\s*\n+\s*/g, ', '); }

  // d: field values keyed like data-ab-in; t: result of totals()
  function emailText(d, t) {
    var out = [];
    out.push('Betreff: Auftragsbestätigung Nr. ' + or(d.abNumber, '[Nr.]') + ' zu Ihrer Bestellung vom ' + or(d.orderDate, '[Datum]'));
    out.push('');
    out.push('Guten Tag ' + or(d.salutation, or(d.customerContact, '[Ansprechperson]')) + ',');
    out.push('');
    out.push('vielen Dank für Ihren Auftrag. Hiermit bestätigen wir Ihre Bestellung vom ' + or(d.orderDate, '[Datum]') +
      (d.orderRef && d.orderRef.trim() ? ' (Ihre Nr. ' + d.orderRef.trim() + ')' : '') +
      ' auf Grundlage unseres Angebots Nr. ' + or(d.offerNumber, '[Nr.]') + ' zu den dort genannten Preisen und Bedingungen.');
    if (t.lines.length) {
      out.push('');
      t.lines.forEach(function (l, i) {
        out.push((i + 1) + '. ' + or(l.desc, '[Leistung]') + ': ' + qtyText(l.qty) + (l.unit ? ' ' + l.unit : '') + ' × ' + eur(l.price) + ' = ' + eur(l.total));
      });
      out.push('Summe netto ' + eur(t.net) + ', zzgl. ' + num(d.vat) + ' % USt. ' + eur(t.vat) + ', gesamt ' + eur(t.gross));
    }
    out.push('');
    out.push('Lieferung / Leistung: ' + or(d.delivery, '[Liefertermin oder Leistungszeitraum]'));
    out.push('Zahlung: ' + or(d.payment, '[Zahlungsbedingungen]'));
    if (d.deviations && d.deviations.trim()) {
      out.push('');
      out.push('Abweichungen von Ihrer Bestellung: ' + d.deviations.trim());
      out.push('Bitte bestätigen Sie uns diese Änderungen kurz. Ohne Ihre Zustimmung gelten sie nicht.');
    }
    if (d.notes && d.notes.trim()) { out.push(''); out.push(d.notes.trim()); }
    out.push('');
    out.push('Bitte prüfen Sie die Angaben und geben Sie uns innerhalb von drei Werktagen Bescheid, falls etwas nicht stimmt. Dies ist keine Rechnung.');
    out.push('');
    out.push('Mit freundlichen Grüßen');
    out.push(or(d.senderContact, '[Name]'));
    out.push([or(d.senderName, '[Firma]'), or(oneLine(d.senderAddress), '[Anschrift]'), or(d.senderRegister, '[Registergericht, HRB, Geschäftsführung]'), 'USt-IdNr. ' + or(d.senderVat, '[USt-IdNr.]')].join(' · '));
    return out.join('\n');
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { totals: totals, emailText: emailText, num: num, parse: parse, eur: eur };
    return;
  }

  var root = document.querySelector('[data-ab]');
  if (!root) return;
  var $ = function (sel, el) { return (el || document).querySelector(sel); };
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };

  var sheet = $('[data-ab-sheet]', root);
  var rowsEl = $('[data-ab-rows]', root);
  var addBtn = $('[data-ab-add]', root);
  var copyBtn = $('[data-ab-copy]', root);
  var status = $('[data-ab-status]', root);
  var resetBtn = $('[data-ab-reset]', root);
  var rememberBox = $('[data-ab-remember]', root);
  var vatHint = $('[data-ab-vathint]', root);
  var outs = $$('[data-ab-out]', root);
  outs.forEach(function (el) { el.setAttribute('data-ph', el.textContent); });
  // The first row keeps its placeholders as the template for new rows; rows 2+ stay unmarked in the blank Muster.
  var rowTemplate = $('[data-ab-item]', rowsEl).cloneNode(true);
  var blankRows = rowsEl.innerHTML; // for "Leeren"
  var SENDER = ['senderName', 'senderAddress', 'senderContact', 'senderRegister', 'senderVat'];
  var OPTIONAL = ['orderRef', 'deviations', 'notes', 'customerContact', 'vat'];
  var STORE_KEY = 'ab-vorlage-absender';
  var store = null;
  try { localStorage.setItem(STORE_KEY + '-test', '1'); localStorage.removeItem(STORE_KEY + '-test'); store = localStorage; } catch (e) { /* private mode or blocked: no remember option */ }
  function field(key) { return $('[data-ab-in="' + key + '"]', root); }

  var SIZES_ITSELF = window.CSS && CSS.supports && CSS.supports('field-sizing', 'content');
  // Inline fields grow with their text. field-sizing: content does it in Chromium; size/height is the fallback.
  function fit(el) {
    if (el.tagName === 'INPUT' && !el.classList.contains('ab-block')) {
      el.size = Math.max((el.value || el.placeholder || '').length, 3);
    } else if (el.tagName === 'TEXTAREA' && !SIZES_ITSELF) {
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + 'px';
    }
  }

  function data() {
    var d = {};
    $$('[data-ab-in]', root).forEach(function (el) { d[el.getAttribute('data-ab-in')] = el.value; });
    d.items = $$('[data-ab-item]', rowsEl).map(function (row) {
      var it = {};
      $$('[data-ab-col]', row).forEach(function (el) { it[el.getAttribute('data-ab-col')] = el.value; });
      return it;
    });
    return d;
  }

  function render() {
    var d = data();
    var t = totals(d.items, d.vat);
    outs.forEach(function (el) {
      var v = oneLine(d[el.getAttribute('data-ab-out')]);
      el.textContent = v || el.getAttribute('data-ph');
      el.classList.toggle('is-empty', !v);
    });
    var rows = $$('[data-ab-item]', rowsEl);
    // Position numbers come from a CSS counter, so rows hidden in the printout renumber the rest.
    rows.forEach(function (row, i) {
      var it = d.items[i];
      var filled = (it.desc || '').trim() || num(it.qty) || num(it.price);
      row.classList.toggle('is-blank', !filled);
      $('[data-ab-line]', row).textContent = filled ? eur(cents(num(it.qty) * num(it.price))) : '';
      $('[data-ab-rm]', row).hidden = rows.length < 2;
    });
    [['[data-ab-net]', t.net], ['[data-ab-vatamount]', t.vat], ['[data-ab-gross]', t.gross]].forEach(function (p) {
      var el = $(p[0], root);
      el.textContent = t.lines.length ? eur(p[1]) : '';
      el.classList.toggle('is-blank', !t.lines.length);
    });
    vatHint.hidden = d.vat !== '0';
    // Optional blocks drop out of the printout once the visitor has started filling in the sheet;
    // in the blank Muster they stay, so the PDF shows every field.
    $$('[data-ab-optional]', root).forEach(function (el) { el.classList.toggle('is-empty', !(d[el.getAttribute('data-ab-optional')] || '').trim()); });
    var any = $$('.ab-in', sheet).some(function (el) { return el.tagName !== 'SELECT' && el.value.trim(); });
    sheet.classList.toggle('is-filled', !!any);
    addBtn.hidden = rows.length >= MAX_ITEMS;
  }

  addBtn.addEventListener('click', function () {
    if ($$('[data-ab-item]', rowsEl).length >= MAX_ITEMS) return;
    var row = rowTemplate.cloneNode(true);
    rowsEl.appendChild(row);
    $$('.ab-in', row).forEach(fit);
    $('input', row).focus();
    render();
  });
  rowsEl.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-ab-rm]');
    if (!btn) return;
    var row = btn.closest('[data-ab-item]');
    var next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    render();
    if (next) $('input', next).focus();
  });

  // Anything typed besides remembered sender details counts as work that a reload would lose.
  function dirty() {
    var keep = rememberBox.checked ? SENDER : [];
    return $$('.ab-in', sheet).some(function (el) {
      return el.tagName !== 'SELECT' && el.value.trim() && keep.indexOf(el.getAttribute('data-ab-in')) < 0;
    });
  }
  window.addEventListener('beforeunload', function (e) { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

  resetBtn.hidden = false;
  resetBtn.addEventListener('click', function () {
    if (dirty() && !window.confirm('Alle Eingaben in der Vorlage löschen?')) return;
    rowsEl.innerHTML = blankRows;
    $$('[data-ab-in]', root).forEach(function (el) {
      var key = el.getAttribute('data-ab-in');
      if (rememberBox.checked && SENDER.indexOf(key) >= 0) return;
      el.value = el.tagName === 'SELECT' ? '19' : '';
    });
    status.textContent = '';
    $$('.ab-in', sheet).forEach(fit);
    render();
  });

  // Opt-in: sender details stay in this browser's localStorage, nothing else is stored.
  function saveSender() {
    var v = {};
    SENDER.forEach(function (k) { v[k] = field(k).value; });
    try { store.setItem(STORE_KEY, JSON.stringify(v)); } catch (e) { /* quota or blocked: keep working without */ }
  }
  if (store) {
    rememberBox.closest('label').hidden = false;
    var saved = null;
    try { saved = JSON.parse(store.getItem(STORE_KEY) || 'null'); } catch (e) { saved = null; }
    if (saved) {
      rememberBox.checked = true;
      SENDER.forEach(function (k) { if (typeof saved[k] === 'string') field(k).value = saved[k]; });
    }
    rememberBox.addEventListener('change', function () {
      if (rememberBox.checked) saveSender(); else store.removeItem(STORE_KEY);
    });
  }

  // Today's date when the visitor reaches the empty date field (not preset: the blank page is the Muster PDF).
  field('abDate').addEventListener('focus', function () {
    if (this.value) return;
    this.value = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    fit(this); this.select(); render();
  });

  // Quantities and prices are shown back the way they were read ("1250" -> "1.250,00"); text that isn't a
  // number is flagged instead of silently counting as 0.
  root.addEventListener('focusout', function (e) {
    var el = e.target, col = el.getAttribute && el.getAttribute('data-ab-col');
    if (col !== 'qty' && col !== 'price') return;
    var v = el.value.trim();
    if (!v) { el.removeAttribute('aria-invalid'); return; }
    var n = parse(v);
    if (isNaN(n)) {
      el.setAttribute('aria-invalid', 'true');
      var pos = $$('[data-ab-item]', rowsEl).indexOf(el.closest('[data-ab-item]')) + 1;
      status.textContent = 'Position ' + pos + ': „' + v + '“ ist keine Zahl und zählt als 0. Bitte korrigieren.';
      return;
    }
    el.removeAttribute('aria-invalid');
    el.value = col === 'price' ? money(n) : qtyText(n);
    fit(el); render();
  });

  // Before printing a filled-in sheet, say once which required fields are still empty.
  var warned = false;
  root.addEventListener('click', function (e) {
    if (!e.target.closest('[data-tool-print]') || warned || !sheet.classList.contains('is-filled')) return;
    var missing = $$('[data-ab-in]', sheet).filter(function (el) {
      return OPTIONAL.indexOf(el.getAttribute('data-ab-in')) < 0 && !el.value.trim();
    });
    var d = data();
    if (!totals(d.items, d.vat).lines.length) missing.unshift($('[data-ab-col="desc"]', rowsEl));
    if (!missing.length) return;
    warned = true;
    e.stopPropagation(); // capture phase: the print handler on the button doesn't run this time
    var names = missing.map(function (el) { return el.getAttribute('data-ab-col') ? 'Positionen' : el.getAttribute('aria-label'); });
    status.textContent = 'Noch leer: ' + names.slice(0, 4).join(', ') + (names.length > 4 ? ' und ' + (names.length - 4) + ' weitere' : '') +
      '. Klick nochmal auf „Als PDF speichern“, um trotzdem zu speichern.';
    missing[0].focus();
  }, true);

  // A filled-in printout shows no "[TT.MM.JJJJ]" stand-ins. Taken out rather than made transparent, which would still
  // leave them in the PDF's text layer. The blank Muster keeps them.
  window.addEventListener('beforeprint', function () {
    if (!sheet.classList.contains('is-filled')) return;
    $$('.ab-in[placeholder]:not([data-ph-print])', sheet).forEach(function (el) { // beforeprint can fire twice
      if (el.value) return;
      el.setAttribute('data-ph-print', el.placeholder);
      el.placeholder = '';
    });
  });
  window.addEventListener('afterprint', function () {
    $$('[data-ph-print]', sheet).forEach(function (el) {
      el.placeholder = el.getAttribute('data-ph-print');
      el.removeAttribute('data-ph-print');
    });
  });

  copyBtn.hidden = !(navigator.clipboard && navigator.clipboard.writeText);
  copyBtn.addEventListener('click', function () {
    var d = data();
    navigator.clipboard.writeText(emailText(d, totals(d.items, d.vat))).then(function () {
      status.textContent = 'E-Mail-Text kopiert. Füge ihn in deine Mail ein und häng das PDF an.';
    }, function () {
      status.textContent = 'Kopieren hat nicht geklappt. Dein Browser hat den Zugriff auf die Zwischenablage blockiert.';
    });
  });

  // One-row textareas wrap long text on paper but take no line breaks.
  root.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.hasAttribute('data-ab-oneline')) e.preventDefault(); });
  root.addEventListener('input', function (e) {
    warned = false;
    if (e.target.classList.contains('ab-in')) fit(e.target);
    if (e.target.getAttribute('aria-invalid') && !isNaN(parse(e.target.value))) e.target.removeAttribute('aria-invalid');
    if (store && rememberBox.checked && SENDER.indexOf(e.target.getAttribute('data-ab-in')) >= 0) saveSender();
    render();
  });
  root.addEventListener('change', render);
  $$('.ab-in', sheet).forEach(fit);
  render();
})();
