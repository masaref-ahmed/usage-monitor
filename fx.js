/* fx.js — DOM/animation layer for متابعة (manager + employee UI)
 *
 * Bundled libraries in ui-libs.js (all MIT, all free, no accounts):
 *   - Motion            motiondivision/motion      (animate / spring / stagger / cubicBezier / inView)
 *   - NumberFlow        barvian/number-flow        (<number-flow> custom element, digit roll)
 *   - bezier-easing     gre/bezier-easing          (custom curves)
 *
 * Component patterns ported to vanilla from (all MIT):
 *   - Magic UI      magicuidesign/magicui   → Shine Border, spotlight/blur-fade entrances
 *   - React Bits    DavidHDev/react-bits    → Spotlight card, Click Spark
 *   - Animate UI    imskyleen/animate-ui    → sliding tab indicator
 *   - Affect UI     flohoeller/affectui     → spring press / squash feedback
 *   - Liquid Glass  rdev/liquid-glass-react → glass surfaces (CSS in fx.css)
 *   - dnd-kit       clauderic/dnd-kit       → sortable drag lift + shift-on-move
 */
(function (w) {
  'use strict';
  var FX = w.FX || {};
  var doc = w.document;
  var REDUCE = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var EASE = FX.BezierEasing ? FX.BezierEasing(0.22, 1, 0.36, 1) : 'ease-out';
  var EASE_IN = FX.BezierEasing ? FX.BezierEasing(0.4, 0, 1, 1) : 'ease-in';
  var SPRING = { type: 'spring', stiffness: 320, damping: 30, mass: 0.9 };
  var SPRING_SOFT = { type: 'spring', stiffness: 190, damping: 26, mass: 1 };

  function animate(el, kf, opts) {
    if (!FX.animate || !el) return null;
    try { return FX.animate(el, kf, opts || {}); } catch (e) { return null; }
  }
  function has(el, sel) { return !!(el && el.matches && el.matches(sel)); }
  function each(root, sel, fn) {
    if (!root) return;
    var list = root.querySelectorAll ? root.querySelectorAll(sel) : [];
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  }

  /* ------------------------------------------------------------------ *
   * morph: patch an existing DOM tree from an HTML string, keeping node
   * identity (so running animations, focus and scroll survive re-render)
   * ------------------------------------------------------------------ */
  function keyOf(el) { return el.getAttribute ? el.getAttribute('data-k') : null; }

  function meaningful(nodes) {
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.nodeType === 1) out.push(n);
      else if (n.nodeType === 3 && n.nodeValue.trim()) out.push(n);
    }
    return out;
  }

  function patchChildren(oldParent, newParent, added) {
    var olds = meaningful(oldParent.childNodes);
    var news = meaningful(newParent.childNodes);
    var byKey = {}, seen = [], result = [];

    for (var i = 0; i < olds.length; i++) {
      var k = olds[i].nodeType === 1 ? keyOf(olds[i]) : null;
      if (k) byKey[k] = olds[i];
    }

    for (var j = 0; j < news.length; j++) {
      var nn = news[j];
      var nk = nn.nodeType === 1 ? keyOf(nn) : null;
      var match = null;
      if (nk && byKey[nk] && seen.indexOf(byKey[nk]) < 0) {
        match = byKey[nk];
      } else if (!nk) {
        var cand = olds[j];
        if (cand && seen.indexOf(cand) < 0 && cand.nodeType === nn.nodeType &&
            (nn.nodeType === 3 || (cand.tagName === nn.tagName && !keyOf(cand)))) match = cand;
      }
      var node;
      if (match) {
        seen.push(match);
        node = match;
        if (nn.nodeType === 3) {
          if (node.nodeValue !== nn.nodeValue) node.nodeValue = nn.nodeValue;
        } else {
          patchEl(node, nn, added);
        }
      } else {
        node = doc.importNode(nn, true);
        if (node.nodeType === 1) added.push(node);
      }
      result.push(node);
    }

    // put result nodes in the right order
    var cur = oldParent.firstChild;
    for (var r = 0; r < result.length; r++) {
      while (cur && cur.nodeType === 3 && !cur.nodeValue.trim()) cur = cur.nextSibling;
      if (cur === result[r]) { cur = cur.nextSibling; continue; }
      oldParent.insertBefore(result[r], cur);
    }
    // drop leftovers
    for (var o = 0; o < olds.length; o++) {
      if (seen.indexOf(olds[o]) < 0 && olds[o].parentNode === oldParent) oldParent.removeChild(olds[o]);
    }
  }

  function patchEl(oldEl, newEl, added) {
    var tag = oldEl.tagName;

    // NumberFlow: drive the value, never the inner nodes
    if (tag === 'NUMBER-FLOW') {
      var v = parseFloat(newEl.getAttribute('value'));
      if (!isNaN(v) && oldEl.__nfv !== v) {
        oldEl.__nfv = v;
        if (oldEl.update) oldEl.update(v); else oldEl.setAttribute('value', String(v));
      }
      copyAttrs(oldEl, newEl, ['value']);
      return;
    }

    copyAttrs(oldEl, newEl, tag === 'INPUT' || tag === 'TEXTAREA' ? ['value'] : []);

    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'VIDEO' || tag === 'CANVAS') return;

    patchChildren(oldEl, newEl, added);
  }

  function copyAttrs(oldEl, newEl, skip) {
    var i, a;
    for (i = 0; i < newEl.attributes.length; i++) {
      a = newEl.attributes[i];
      if (skip.indexOf(a.name) >= 0) continue;
      if (a.name === 'style') {
        // keep JS-set inline styles (transforms, widths, spotlight vars) unless the
        // template itself declares a style attribute
        if (oldEl.getAttribute('style') !== a.value) oldEl.setAttribute('style', a.value);
        continue;
      }
      if (oldEl.getAttribute(a.name) !== a.value) oldEl.setAttribute(a.name, a.value);
    }
    var drop = [];
    for (i = 0; i < oldEl.attributes.length; i++) {
      a = oldEl.attributes[i];
      if (a.name === 'style') continue;
      if (!newEl.hasAttribute(a.name) && skip.indexOf(a.name) < 0) drop.push(a.name);
    }
    for (i = 0; i < drop.length; i++) oldEl.removeAttribute(drop[i]);
  }

  /* ------------------------------------------------------------------ *
   * post-render pass: entrances, bars, numbers, image fades
   * ------------------------------------------------------------------ */
  function enter(el, delay) {
    if (REDUCE) { el.classList.remove('fx-enter'); return; }
    el.classList.remove('fx-enter');
    el.style.opacity = '';
    animate(el, { opacity: [0, 1], transform: ['translateY(10px) scale(.986)', 'translateY(0) scale(1)'] },
      { duration: .46, delay: delay || 0, easing: EASE });
  }

  function dynamics(root, added) {
    // bars: width springs to data-w
    each(root, '[data-w]', function (bar) {
      var target = bar.getAttribute('data-w');
      if (bar.__w === target) return;
      var first = bar.__w === undefined;
      bar.__w = target;
      if (first || REDUCE) { bar.style.width = target; return; }
      animate(bar, { width: [bar.style.width || '0%', target] }, { duration: .7, easing: EASE });
    });

    // number-flow values (fresh nodes need an update once connected)
    each(root, 'number-flow', function (nf) {
      var v = parseFloat(nf.getAttribute('value'));
      if (typeof nf.update !== 'function') {
        // old WebView: no custom elements -> show the number as plain text
        var span = doc.createElement('span');
        span.className = 'nf-plain';
        span.textContent = isNaN(v) ? '' : String(v);
        if (nf.parentNode) nf.parentNode.replaceChild(span, nf);
        return;
      }
      if (!isNaN(v) && nf.__nfv === undefined) {
        nf.__nfv = v;
        nf.update(v);
      }
    });

    // images that just got a source
    each(root, 'img[data-fade]', function (img) {
      if (img.__src === img.getAttribute('src')) return;
      var first = img.__src === undefined;
      img.__src = img.getAttribute('src');
      if (!first && !REDUCE) {
        img.classList.remove('fx-fade-img');
        void img.offsetWidth;
        img.classList.add('fx-fade-img');
      }
    });

    // staggered entrance for freshly added cards
    if (added && added.length) {
      var cards = added.filter(function (el) { return el.nodeType === 1 && has(el, '[data-in], .fx-in'); });
      cards.forEach(function (el, i) {
        var target = has(el, '.fx-in') ? el : el.querySelector('.fx-in');
        if (target) enter(target, Math.min(i * 0.055, 0.26));
      });
    }
  }

  function render(root, html) {
    var added = [];
    var tpl = doc.createElement('template');
    tpl.innerHTML = html;
    patchChildren(root, tpl.content, added);
    dynamics(root, added);
    return added;
  }

  /* ------------------------------------------------------------------ *
   * spotlight cards: pointer-follow highlight (Magic UI / React Bits)
   * ------------------------------------------------------------------ */
  function spotlight(root) {
    each(root, '.fx-spot', function (el) {
      if (el.__spot) return;
      el.__spot = 1;
      var move = function (e) {
        var r = el.getBoundingClientRect();
        el.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        el.style.setProperty('--my', (e.clientY - r.top) + 'px');
        el.classList.add('fx-spot-on');
      };
      el.addEventListener('pointermove', move, { passive: true });
      el.addEventListener('pointerleave', function () { el.classList.remove('fx-spot-on'); });
      el.addEventListener('pointerdown', move, { passive: true });
    });
  }

  /* ------------------------------------------------------------------ *
   * spring press feedback (Affect UI)
   * ------------------------------------------------------------------ */
  function press(root) {
    var SEL = '.btn, .tbtn, .opt, .fx-press';
    root.addEventListener('pointerdown', function (e) {
      var el = e.target.closest && e.target.closest(SEL);
      if (!el || REDUCE) return;
      animate(el, { transform: 'scale(.955)' }, { duration: .16, easing: EASE });
    }, { passive: true });
    var up = function (e) {
      var el = e.target.closest && e.target.closest(SEL);
      if (!el || REDUCE) return;
      animate(el, { transform: 'scale(1)' }, SPRING);
    };
    root.addEventListener('pointerup', up, { passive: true });
    root.addEventListener('pointercancel', up, { passive: true });
  }

  /* ------------------------------------------------------------------ *
   * click spark (React Bits ClickSpark)
   * ------------------------------------------------------------------ */
  function spark(root, color) {
    if (REDUCE) return;
    var cv = doc.createElement('canvas');
    cv.className = 'fx-spark';
    doc.body.appendChild(cv);
    var ctx = cv.getContext('2d');
    var parts = [], raf = null, dpr = Math.min(w.devicePixelRatio || 1, 2);
    function size() {
      cv.width = Math.floor(w.innerWidth * dpr);
      cv.height = Math.floor(w.innerHeight * dpr);
    }
    size();
    w.addEventListener('resize', size);
    function tick() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      parts = parts.filter(function (p) { return p.life > 0; });
      parts.forEach(function (p) {
        p.life -= 1;
        p.x += p.vx; p.y += p.vy; p.vy += 0.22; p.vx *= 0.985;
        ctx.globalAlpha = Math.max(0, p.life / p.max);
        ctx.strokeStyle = color || getComputedStyle(doc.documentElement).getPropertyValue('--accent').trim() || '#C8F751';
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        ctx.moveTo(p.x * dpr, p.y * dpr);
        ctx.lineTo((p.x - p.vx * 2.4) * dpr, (p.y - p.vy * 2.4) * dpr);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
      if (parts.length) raf = requestAnimationFrame(tick);
      else { raf = null; ctx.clearRect(0, 0, cv.width, cv.height); }
    }
    root.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('.btn, .tbtn')) return;
      for (var i = 0; i < 9; i++) {
        var a = (Math.PI * 2 * i) / 9 + Math.random() * .5;
        var sp = 2.4 + Math.random() * 2.6;
        parts.push({ x: e.clientX, y: e.clientY, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1, life: 26, max: 26 });
      }
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
  }

  /* ------------------------------------------------------------------ *
   * sliding tab indicator (Animate UI)
   * ------------------------------------------------------------------ */
  function tabs(container, activeIndex, dur) {
    if (!container) return;
    var kids = container.children;
    var el = kids[activeIndex];
    if (!el) return;
    var ind = container.querySelector('.fx-ind');
    if (!ind) {
      ind = doc.createElement('div');
      ind.className = 'fx-ind';
      container.insertBefore(ind, container.firstChild);
    }
    var w0 = el.offsetWidth, x0 = el.offsetLeft;
    if (ind.__init && !REDUCE) {
      animate(ind, { width: [ind.__w + 'px', w0 + 'px'], transform: ['translateX(' + ind.__x + 'px)', 'translateX(' + x0 + 'px)'] },
        { duration: dur || .42, easing: EASE });
    } else {
      ind.style.width = w0 + 'px';
      ind.style.transform = 'translateX(' + x0 + 'px)';
    }
    ind.__w = w0; ind.__x = x0; ind.__init = 1;
  }

  /* ------------------------------------------------------------------ *
   * bottom sheet: spring slide (motion)
   * ------------------------------------------------------------------ */
  function sheet(sheetEl, open) {
    if (!sheetEl) return;
    var panel = sheetEl.querySelector('.sheetin');
    if (open) {
      sheetEl.classList.add('on');
      if (REDUCE) return;
      animate(sheetEl, { opacity: [0, 1] }, { duration: .22, easing: EASE });
      animate(panel, { transform: ['translateY(100%)', 'translateY(0)'] }, SPRING_SOFT);
    } else {
      if (REDUCE) { sheetEl.classList.remove('on'); return; }
      animate(panel, { transform: ['translateY(0)', 'translateY(100%)'] }, { duration: .24, easing: EASE_IN });
      animate(sheetEl, { opacity: [1, 0] }, { duration: .24, delay: .05, easing: EASE_IN })
        .then(function () { sheetEl.classList.remove('on'); });
    }
  }

  /* ------------------------------------------------------------------ *
   * sortable list (dnd-kit pattern): long-press or grip, lift, shift,
   * drop with FLIP settle. onOrder(keys) receives data-k order.
   * ------------------------------------------------------------------ */
  function sortable(container, opts) {
    if (!container || container.__sortable) return;
    container.__sortable = 1;
    opts = opts || {};
    var itemSel = opts.item || '.fx-item';
    var gripSel = opts.grip || '.fx-grip';
    var press = opts.longPress === undefined ? 170 : opts.longPress;
    var st = null;

    function items() {
      return Array.prototype.slice.call(container.querySelectorAll(itemSel));
    }

    container.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      var item = e.target.closest && e.target.closest(itemSel);
      if (!item || !container.contains(item)) return;
      if (e.target.closest('input, textarea, select, a')) return;
      var onGrip = !!(e.target.closest && e.target.closest(gripSel));
      if (!onGrip && e.target.closest('button')) return;
      var list = items();
      var idx = list.indexOf(item);
      if (idx < 0) return;
      st = { item: item, list: list, idx: idx, startY: e.clientY, startX: e.clientX, y: 0, active: false,
             pid: e.pointerId, onGrip: onGrip, timer: null };

      var begin = function () {
        if (!st || st.active) return;
        st.active = true;
        doc.body.classList.add('fx-sorting');
        item.classList.add('fx-dragging');
        var rects = list.map(function (el) { return el.getBoundingClientRect(); });
        st.rects = rects;
        st.gaps = rects.map(function (r, i) { return i ? r.top - rects[i - 1].bottom : 0; });
        st.heights = rects.map(function (r, i) { return r.height + (i ? st.gaps[i] : 0); });
        if (navigator.vibrate) { try { navigator.vibrate(8); } catch (err) {} }
      };

      if (onGrip) begin();
      else st.timer = setTimeout(begin, press);

      // capture the pointer so moves keep coming to us
      try { item.setPointerCapture(e.pointerId); } catch (err) {}
      if (!st.active) e.preventDefault && e.preventDefault();
    }, { passive: false });

    container.addEventListener('pointermove', function (e) {
      if (!st) return;
      if (!st.active) {
        if (Math.abs(e.clientY - st.startY) > 12 || Math.abs(e.clientX - st.startX) > 12) {
          clearTimeout(st.timer); st = null;
        }
        return;
      }
      e.preventDefault && e.preventDefault();
      var dy = e.clientY - st.startY;
      st.y = dy;
      st.item.style.transform = 'translateY(' + dy + 'px) scale(1.015)';
      // where would it land?
      var mid = st.rects[st.idx].top + st.rects[st.idx].height / 2 + dy;
      var target = st.idx;
      for (var i = 0; i < st.list.length; i++) {
        if (i === st.idx) continue;
        var r = st.rects[i];
        if (i > st.idx && mid > r.top + r.height / 2) target = Math.max(target, i);
        if (i < st.idx && mid < r.top + r.height / 2) target = Math.min(target, i);
      }
      if (target !== st.target) {
        st.target = target;
        var shift = st.heights[st.idx];
        st.list.forEach(function (el, i) {
          if (i === st.idx) return;
          var d = 0;
          if (st.idx < target && i > st.idx && i <= target) d = -shift;
          else if (st.idx > target && i >= target && i < st.idx) d = shift;
          animate(el, { transform: 'translateY(' + d + 'px)' }, { duration: .22, easing: EASE });
        });
      }
    }, { passive: false });

    function finish(cancel) {
      if (!st) return;
      clearTimeout(st.timer);
      var s = st; st = null;
      doc.body.classList.remove('fx-sorting');
      s.item.classList.remove('fx-dragging');
      s.list.forEach(function (el) {
        if (el !== s.item) animate(el, { transform: 'translateY(0px)' }, SPRING);
      });
      var target = cancel ? s.idx : (s.target === undefined ? s.idx : s.target);
      var dy = s.y;
      animate(s.item, { transform: 'translateY(' + (cancel ? 0 : dy) + 'px) scale(1)' }, { duration: .01 });
      if (target !== s.idx) {
        var before = s.list[target];
        if (s.idx < target) container.insertBefore(s.item, before.nextSibling);
        else container.insertBefore(s.item, before);
      }
      animate(s.item, { transform: 'translateY(0px) scale(1)' }, SPRING).then(function () {
        s.item.style.transform = '';
      });
      if (target !== s.idx && opts.onOrder) {
        opts.onOrder(items().map(function (el) { return el.getAttribute('data-k'); }));
      }
    }
    container.addEventListener('pointerup', function () { finish(false); });
    container.addEventListener('pointercancel', function () { finish(true); });
    container.addEventListener('lostpointercapture', function () { finish(false); });
  }

  w.UFX = {
    render: render, morph: render, enter: enter, spotlight: spotlight, press: press, spark: spark,
    tabs: tabs, sheet: sheet, sortable: sortable, animate: animate, REDUCE: REDUCE,
    EASE: EASE, SPRING: SPRING, SPRING_SOFT: SPRING_SOFT, NumberFlow: FX.NumberFlow
  };
})(window);
