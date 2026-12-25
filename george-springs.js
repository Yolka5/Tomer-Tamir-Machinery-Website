/* George Springs page: a canvas coil spring tied to the scroll position,
   a pinned four-beat story and section reveals. One scroll listener,
   one animation loop that only runs while something is still easing. */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { return t * t * (3 - 2 * t); }

  /* Temper colours along the wire: straw, bronze, violet, blue. */
  var TEMPER = [[217, 180, 106], [185, 120, 62], [106, 79, 179], [63, 111, 216]];
  var STEEL = [168, 176, 190];
  function temperAt(t) {
    var x = clamp(t, 0, 1) * (TEMPER.length - 1);
    var i = Math.min(TEMPER.length - 2, Math.floor(x));
    var f = x - i;
    return [mix(TEMPER[i][0], TEMPER[i + 1][0], f), mix(TEMPER[i][1], TEMPER[i + 1][1], f), mix(TEMPER[i][2], TEMPER[i + 1][2], f)];
  }

  /* Light comes from the upper left, slightly in front. */
  var LX = -0.35, LY = -0.72, LZ = -0.6;
  var LL = Math.hypot(LX, LY, LZ); LX /= LL; LY /= LL; LZ /= LL;

  function Coil(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 0; this.h = 0;
    this.segs = [];
    this.resize();
  }

  Coil.prototype.resize = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var r = this.canvas.getBoundingClientRect();
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  /* p: turns, radius, length, wire (fraction of radius), temper 0..1,
     spin, yaw, roll, cx, cy (fractions of the canvas). */
  Coil.prototype.draw = function (p) {
    var ctx = this.ctx, w = this.w, h = this.h;
    ctx.clearRect(0, 0, w, h);
    var unit = Math.min(w, h * 1.35);
    var R = p.radius * unit;
    var L = p.length * w;
    var wire = Math.max(0.8, p.wire * R);
    var turns = p.turns;
    var endT = Math.min(0.9, turns * 0.08); /* closed end coils */
    var active = Math.max(0.1, turns - endT * 2);
    var span = active + endT * 2 * 0.18;
    var steps = Math.ceil(turns * 72);
    var cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    var cr = Math.cos(p.roll), sr = Math.sin(p.roll);
    var focal = unit * 2.6;
    var ox = p.cx * w, oy = p.cy * h;
    var segs = this.segs; segs.length = 0;
    var prev = null;

    for (var k = 0; k <= steps; k++) {
      var u = (k / steps) * turns;
      /* axial position: tight pitch in the end coils, open in the middle */
      var a;
      if (u < endT) a = u * 0.18;
      else if (u > turns - endT) a = endT * 0.18 + active + (u - (turns - endT)) * 0.18;
      else a = endT * 0.18 + (u - endT);
      var x = (a / span - 0.5) * L;
      var th = u * Math.PI * 2 + p.spin;
      var y = R * Math.cos(th), z = R * Math.sin(th);
      var ny = Math.cos(th), nz = Math.sin(th), nx = 0;
      /* yaw around the vertical axis */
      var x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
      var nx1 = nx * cy + nz * sy, nz1 = -nx * sy + nz * cy;
      /* roll in the screen plane */
      var x2 = x1 * cr - y * sr, y2 = x1 * sr + y * cr;
      var nx2 = nx1 * cr - ny * sr, ny2 = nx1 * sr + ny * cr;
      var s = focal / (focal + z1);
      var pt = { x: ox + x2 * s, y: oy + y2 * s, z: z1, s: s, lit: Math.max(0, nx2 * LX + ny2 * LY + nz1 * LZ), t: k / steps };
      if (prev) segs.push([prev, pt]);
      prev = pt;
    }

    segs.sort(function (A, B) { return (B[0].z + B[1].z) - (A[0].z + A[1].z); });

    ctx.lineCap = 'butt';
    for (var i = 0; i < segs.length; i++) {
      var A0 = segs[i][0], B0 = segs[i][1];
      /* stretch each piece a little past its ends so neighbours overlap
         without the scalloped edge that round caps leave */
      var ex = (B0.x - A0.x) * 0.35, ey = (B0.y - A0.y) * 0.35;
      var A = { x: A0.x - ex, y: A0.y - ey, s: A0.s, lit: A0.lit, t: A0.t };
      var B = { x: B0.x + ex, y: B0.y + ey, s: B0.s, lit: B0.lit, t: B0.t };
      var lit = (A.lit + B.lit) * 0.5;
      var t = (A.t + B.t) * 0.5;
      var tc = temperAt(t);
      var base = [mix(STEEL[0], tc[0], p.temper), mix(STEEL[1], tc[1], p.temper), mix(STEEL[2], tc[2], p.temper)];
      var depth = clamp(0.55 + ((A.s + B.s) * 0.5 - 1) * 3, 0.35, 1);
      var shade = (0.16 + 0.84 * lit) * depth;
      var lw = wire * (A.s + B.s) * 0.5;
      ctx.lineCap = 'butt';
      /* a darker full-width pass, then a narrower lit core, reads as a
         round wire instead of a flat ribbon */
      var edge = shade * 0.5;
      ctx.strokeStyle = 'rgb(' + (base[0] * edge | 0) + ',' + (base[1] * edge | 0) + ',' + (base[2] * edge | 0) + ')';
      ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
      ctx.strokeStyle = 'rgb(' + (base[0] * shade | 0) + ',' + (base[1] * shade | 0) + ',' + (base[2] * shade | 0) + ')';
      ctx.lineWidth = lw * 0.66;
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
      var spec = Math.pow(lit, 9) * depth;
      if (spec > 0.04) {
        ctx.strokeStyle = 'rgba(255,255,255,' + (spec * 0.85).toFixed(3) + ')';
        ctx.lineWidth = Math.max(0.6, lw * 0.22);
        ctx.lineCap = 'round';
        var off = lw * 0.2;
        ctx.beginPath(); ctx.moveTo(A0.x - off * 0.5, A0.y - off); ctx.lineTo(B0.x - off * 0.5, B0.y - off); ctx.stroke();
      }
    }
  };

  /* ---------- Opening ---------- */
  var open = document.querySelector('[data-gs-open]');
  var heroCoil = open ? new Coil(open.querySelector('[data-gs-coil]')) : null;
  var nav = document.querySelector('[data-gs-nav]');

  /* ---------- Sequence ---------- */
  var seq = document.querySelector('[data-gs-seq]');
  var seqCoil = seq ? new Coil(seq.querySelector('[data-gs-coil]')) : null;
  var beats = seq ? Array.prototype.slice.call(seq.querySelectorAll('[data-gs-beat]')) : [];
  var lines = seq ? Array.prototype.slice.call(seq.querySelectorAll('[data-gs-line]')) : [];

  /* One look per beat: first order, microsprings, landing gear, own steel. */
  var LOOKS = [
    { turns: 7, radius: 0.15, length: 0.42, wire: 0.13, temper: 0 },
    { turns: 26, radius: 0.07, length: 0.56, wire: 0.065, temper: 0.08 },
    { turns: 5.2, radius: 0.23, length: 0.58, wire: 0.3, temper: 0 },
    { turns: 9, radius: 0.19, length: 0.62, wire: 0.17, temper: 1 }
  ];

  function phone() { return window.innerWidth <= 760; }

  /* Eased state: scroll targets are exact, the drawn values follow with a
     short time constant so the coil glides and settles within ~0.4s. */
  var state = { heroP: 0, seqF: 0, px: 0, py: 0 };
  var goal = { heroP: 0, seqF: 0, px: 0, py: 0 };
  var running = false, lastT = 0;

  function progress(el) {
    var r = el.getBoundingClientRect();
    var travel = r.height - window.innerHeight;
    return travel > 0 ? clamp(-r.top / travel, 0, 1) : 0;
  }

  function readScroll() {
    if (open) goal.heroP = progress(open);
    if (seq) goal.seqF = progress(seq) * beats.length;
    if (nav) nav.classList.toggle('is-solid', window.scrollY > window.innerHeight * 0.6);
  }

  function render() {
    if (heroCoil) {
      var hp = smooth(state.heroP);
      var ph = phone();
      heroCoil.draw({
        turns: 9,
        radius: ph ? 0.2 : 0.15,
        length: mix(ph ? 0.95 : 0.54, ph ? 0.55 : 0.34, hp),
        wire: 0.19,
        temper: mix(0.55, 1, hp),
        spin: hp * Math.PI * 1.4 + state.px * 0.5,
        yaw: (ph ? 0.5 : 0.5) + state.px * 0.18,
        roll: (ph ? -0.42 : -0.24) + state.py * 0.06,
        cx: ph ? 0.5 : 0.6,
        cy: ph ? 0.3 : 0.42
      });
      open.style.setProperty('--gs-out', clamp((state.heroP - 0.15) / 0.6, 0, 1).toFixed(3));
    }
    if (seqCoil) {
      var n = beats.length;
      var f = state.seqF;
      var x = clamp(f - 0.5, 0, n - 1);
      var i = Math.min(n - 2, Math.floor(x));
      var k = smooth(clamp((x - i - 0.25) / 0.5, 0, 1));
      var A = LOOKS[i], B = LOOKS[i + 1];
      var ph2 = phone();
      seqCoil.draw({
        turns: mix(A.turns, B.turns, k),
        radius: mix(A.radius, B.radius, k) * (ph2 ? 1.05 : 1),
        length: mix(A.length, B.length, k) * (ph2 ? 1.2 : 1),
        wire: mix(A.wire, B.wire, k),
        temper: mix(A.temper, B.temper, k),
        spin: f * Math.PI * 0.9,
        yaw: 0.55,
        roll: -0.2,
        cx: 0.5,
        cy: 0.5
      });
      var fc = clamp(f, 0.5, n - 0.5);
      for (var b = 0; b < n; b++) {
        var d = fc - (b + 0.5);
        var a = clamp((0.5 - Math.abs(d)) / 0.12, 0, 1);
        beats[b].style.setProperty('--a', a.toFixed(3));
        beats[b].style.setProperty('--dir', d < 0 ? '1' : '-1');
        beats[b].setAttribute('aria-hidden', a < 0.5 ? 'true' : 'false');
        if (lines[b]) lines[b].style.setProperty('--f', clamp(f - b, 0, 1).toFixed(3));
      }
    }
  }

  function tick(now) {
    var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 1 / 60;
    lastT = now;
    var e = 1 - Math.exp(-dt / 0.12);
    var ep = 1 - Math.exp(-dt / 0.3);
    var moving = false;
    ['heroP', 'seqF'].forEach(function (key) {
      state[key] += (goal[key] - state[key]) * e;
      if (Math.abs(goal[key] - state[key]) > 0.0005) moving = true; else state[key] = goal[key];
    });
    ['px', 'py'].forEach(function (key) {
      state[key] += (goal[key] - state[key]) * ep;
      if (Math.abs(goal[key] - state[key]) > 0.001) moving = true; else state[key] = goal[key];
    });
    render();
    if (moving) requestAnimationFrame(tick);
    else { running = false; lastT = 0; }
  }

  function wake() {
    if (running) return;
    running = true;
    requestAnimationFrame(tick);
  }

  if (reduce) {
    if (heroCoil) state.heroP = goal.heroP = 0.4;
    if (seq) { state.seqF = goal.seqF = beats.length - 0.5; }
    render();
    beats.forEach(function (b) { b.style.setProperty('--a', '1'); b.removeAttribute('aria-hidden'); });
  } else {
    readScroll();
    state.heroP = goal.heroP; state.seqF = goal.seqF;
    render();
    window.addEventListener('scroll', function () { readScroll(); wake(); }, { passive: true });
    if (finePointer && open) {
      open.addEventListener('pointermove', function (ev) {
        goal.px = (ev.clientX / window.innerWidth - 0.5) * 2;
        goal.py = (ev.clientY / window.innerHeight - 0.5) * 2;
        wake();
      });
      open.addEventListener('pointerleave', function () { goal.px = 0; goal.py = 0; wake(); });
    }
  }

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (heroCoil) heroCoil.resize();
      if (seqCoil) seqCoil.resize();
      readScroll();
      render();
    }, 80);
  }, { passive: true });

  /* Upgrade both coils to the real 3D spring when WebGL is there. The 2D
     drawing above stays as the fallback and as the first frame. */
  function note3d(msg) {
    root.setAttribute('data-gs-3d', msg);
    if (/[?&]gsdebug/.test(location.search)) {
      var d = document.createElement('p');
      d.textContent = 'gs3d: ' + msg;
      d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;color:#0f0;font:12px monospace';
      document.body.appendChild(d);
    }
  }
  if (window.WebGLRenderingContext) {
    import('./george-springs-3d.js?v=3').then(function (m) {
      var ph = phone();
      try {
        if (heroCoil) { var h3 = m.createSpring3D(heroCoil.canvas, { phone: ph }); if (h3) heroCoil = h3; }
        if (seqCoil) { var s3 = m.createSpring3D(seqCoil.canvas, { phone: ph }); if (s3) seqCoil = s3; }
        render();
        note3d(h3 ? 'on' : 'no-webgl');
      } catch (err) { note3d('error ' + (err && err.message)); }
    }).catch(function (err) { note3d('import ' + (err && err.message)); });
  } else note3d('no-webgl');

  /* Opening words land once the page is ready. */
  requestAnimationFrame(function () { requestAnimationFrame(function () { root.classList.add('gs-ready'); }); });

  /* Section reveals. */
  var revealEls = document.querySelectorAll('[data-gs-reveal]');
  if (reduce || !('IntersectionObserver' in window)) {
    revealEls.forEach(function (el) { el.classList.add('is-in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.1 });
    revealEls.forEach(function (el) { io.observe(el); });
  }

  /* Pointer glow on pills. */
  if (finePointer) {
    document.querySelectorAll('.gs-pill').forEach(function (pill) {
      pill.addEventListener('pointermove', function (ev) {
        var r = pill.getBoundingClientRect();
        pill.style.setProperty('--mx', ((ev.clientX - r.left) / r.width * 100).toFixed(1) + '%');
      });
    });
  }
})();
