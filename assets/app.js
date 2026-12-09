/* 潜空间 LATENT — 交互脚本 */

(function () {
  "use strict";

  var reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* ---------- 入场动画 ---------- */
  var revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.06 }
    );
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add("in"); });
  }

  /* ---------- 二次损失曲面工具 ---------- */
  var A = 1.0, B = 0.9, C = 6.0;

  function grad(x, y) {
    return [A * x + B * y, B * x + C * y];
  }

  function loss(x, y) {
    return 0.5 * (A * x * x + 2 * B * x * y + C * y * y);
  }

  function eigen() {
    var tr = A + C;
    var det = A * C - B * B;
    var disc = Math.sqrt(Math.max((tr * tr) / 4 - det, 0));
    return {
      l1: tr / 2 + disc,
      l2: tr / 2 - disc,
      theta: 0.5 * Math.atan2(2 * B, A - C)
    };
  }

  var EIG = eigen();

  /**
   * 绘制等高线
   */
  function drawSurface(ctx, w, h, domain, opt) {
    opt = opt || {};
    var cx = w / 2, cy = h / 2;
    var s = Math.min(w, h) / (2 * domain);

    // 底纹
    var bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, w * 0.72);
    bg.addColorStop(0, "rgba(36,91,71,0.05)");
    bg.addColorStop(0.5, "rgba(11,13,11,0)");
    bg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 坐标轴
    ctx.save();
    ctx.strokeStyle = "rgba(36,60,52,0.12)";
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 6]);
    ctx.beginPath();
    ctx.moveTo(0, cy); ctx.lineTo(w, cy);
    ctx.moveTo(cx, 0); ctx.lineTo(cx, h);
    ctx.stroke();
    ctx.restore();

    // 等高线（椭圆族）
    var levels = [];
    var maxR = domain * 1.45;
    var lMax = 0.5 * EIG.l2 * maxR * maxR;
    var n = 34;
    for (var i = 1; i <= n; i++) {
      levels.push(0.015 * Math.pow(lMax / 0.015, i / n));
    }

    var ct = Math.cos(EIG.theta), st = Math.sin(EIG.theta);
    levels.forEach(function (L, idx) {
      var r1 = Math.sqrt((2 * L) / EIG.l1);
      var r2 = Math.sqrt((2 * L) / EIG.l2);
      var strong = idx % 5 === 0;
      ctx.beginPath();
      for (var k = 0; k <= 90; k++) {
        var t = (k / 90) * Math.PI * 2;
        var u = r1 * Math.cos(t);
        var v = r2 * Math.sin(t);
        var X = u * ct - v * st;
        var Y = u * st + v * ct;
        var px = cx + X * s;
        var py = cy - Y * s;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = strong ? "rgba(36,60,52,0.26)" : "rgba(36,60,52,0.10)";
      ctx.lineWidth = strong ? 1 : 0.75;
      ctx.stroke();
    });

    // 极小值点
    ctx.strokeStyle = "rgba(36,91,71,0.6)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy); ctx.lineTo(cx + 5, cy);
    ctx.moveTo(cx, cy - 5); ctx.lineTo(cx, cy + 5);
    ctx.stroke();

    return { cx: cx, cy: cy, s: s };
  }

  function px(geom, x) { return geom.cx + x * geom.s; }
  function py(geom, y) { return geom.cy - y * geom.s; }

  /* ---------- 首屏图形 ---------- */
  var heroCanvas = document.getElementById("heroCanvas");
  if (heroCanvas) {
    var heroCtx = null, heroW = 0, heroH = 0, heroGeom = null;
    var heroBG = document.createElement("canvas");
    var heroStart = [-2.7, 2.05];
    var heroPts = [];
    var heroPt = heroStart.slice();
    var heroVel = [0, 0];
    var heroT = 0, heroPause = 0;
    var heroMode = "momentum";
    var heroLr = { momentum: 0.115, sgd: 0.2, adam: 0.35 };
    var heroAdamT = 0, heroM = [0, 0], heroS = [0, 0];
    var heroAnnot = {
      momentum: "η = 0.115   β = 0.9",
      sgd: "η = 0.20   no momentum",
      adam: "η = 0.35   β₁ = 0.9  β₂ = 0.999"
    };
    var heroCaptions = {
      momentum: "图 1 · Momentum：沿长轴加速，横向摆动被抑制",
      sgd: "图 1 · SGD：陡峭方向来回震荡，平坦方向几乎不动",
      adam: "图 1 · AdamW：二阶矩归一化，直接走向极小值"
    };
    var heroAria = {
      momentum: "二次损失曲面上带动量的梯度下降轨迹示意图",
      sgd: "二次损失曲面上朴素梯度下降轨迹示意图，在陡峭方向来回震荡",
      adam: "二次损失曲面上 AdamW 轨迹示意图，直接收敛到极小值"
    };

    function heroResize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var rect = heroCanvas.getBoundingClientRect();
      var w = Math.max(rect.width, 200);
      var h = Math.max(rect.height, 200);
      heroCanvas.width = Math.round(w * dpr);
      heroCanvas.height = Math.round(h * dpr);
      heroCtx = heroCanvas.getContext("2d");
      heroCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      heroW = w;
      heroH = h;

      heroBG.width = heroCanvas.width;
      heroBG.height = heroCanvas.height;
      var bctx = heroBG.getContext("2d");
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bctx.clearRect(0, 0, w, h);
      heroGeom = drawSurface(bctx, w, h, 3.3);
      if (heroPts.length) heroDraw();
    }

    function heroReset() {
      heroPts = [heroStart.slice()];
      heroPt = heroStart.slice();
      heroVel = [0, 0];
      heroM = [0, 0];
      heroS = [0, 0];
      heroAdamT = 0;
      heroT = 0;
      heroPause = 0;
    }

    function heroStep() {
      if (heroPause > 0) {
        heroPause--;
        return;
      }
      heroT++;
      var g = grad(heroPt[0], heroPt[1]);
      var lr = heroLr[heroMode];
      if (heroMode === "sgd") {
        heroPt = [heroPt[0] - lr * g[0], heroPt[1] - lr * g[1]];
      } else if (heroMode === "momentum") {
        heroVel[0] = 0.9 * heroVel[0] + g[0];
        heroVel[1] = 0.9 * heroVel[1] + g[1];
        heroPt = [heroPt[0] - lr * heroVel[0], heroPt[1] - lr * heroVel[1]];
      } else {
        heroAdamT++;
        heroM[0] = 0.9 * heroM[0] + 0.1 * g[0];
        heroM[1] = 0.9 * heroM[1] + 0.1 * g[1];
        heroS[0] = 0.999 * heroS[0] + 0.001 * g[0] * g[0];
        heroS[1] = 0.999 * heroS[1] + 0.001 * g[1] * g[1];
        var mh0 = heroM[0] / (1 - Math.pow(0.9, heroAdamT));
        var mh1 = heroM[1] / (1 - Math.pow(0.9, heroAdamT));
        var vh0 = heroS[0] / (1 - Math.pow(0.999, heroAdamT));
        var vh1 = heroS[1] / (1 - Math.pow(0.999, heroAdamT));
        heroPt = [
          heroPt[0] - (lr * mh0) / (Math.sqrt(vh0) + 1e-8),
          heroPt[1] - (lr * mh1) / (Math.sqrt(vh1) + 1e-8)
        ];
      }
      heroPts.push(heroPt.slice());
      if (heroPts.length > 46 || Math.hypot(heroPt[0], heroPt[1]) > 5) {
        heroPause = 70;
        heroPts = [];
        heroPt = heroStart.slice();
        heroVel = [0, 0];
        heroM = [0, 0];
        heroS = [0, 0];
        heroAdamT = 0;
      }
    }

    function heroDraw() {
      if (!heroCtx) return;
      heroCtx.clearRect(0, 0, heroW, heroH);
      heroCtx.drawImage(heroBG, 0, 0, heroW, heroH);

      heroCtx.save();
      heroCtx.lineWidth = 1.6;
      heroCtx.lineJoin = "round";
      heroCtx.strokeStyle = "rgba(36,91,71,0.85)";
      heroCtx.beginPath();
      heroCtx.moveTo(px(heroGeom, heroStart[0]), py(heroGeom, heroStart[1]));
      heroPts.forEach(function (p) {
        heroCtx.lineTo(px(heroGeom, p[0]), py(heroGeom, p[1]));
      });
      heroCtx.stroke();

      // 头部光点
      var hp = heroPts.length ? heroPts[heroPts.length - 1] : heroStart;
      var hx = px(heroGeom, hp[0]), hy = py(heroGeom, hp[1]);
      var glow = heroCtx.createRadialGradient(hx, hy, 1, hx, hy, 20);
      glow.addColorStop(0, "rgba(36,91,71,0.6)");
      glow.addColorStop(1, "rgba(36,91,71,0)");
      heroCtx.fillStyle = glow;
      heroCtx.beginPath();
      heroCtx.arc(hx, hy, 20, 0, Math.PI * 2);
      heroCtx.fill();

      heroCtx.fillStyle = "#245b47";
      heroCtx.beginPath();
      heroCtx.arc(hx, hy, 3.2, 0, Math.PI * 2);
      heroCtx.fill();

      // 起点
      heroCtx.strokeStyle = "rgba(36,60,52,0.45)";
      heroCtx.lineWidth = 1;
      heroCtx.beginPath();
      heroCtx.arc(px(heroGeom, heroStart[0]), py(heroGeom, heroStart[1]), 3, 0, Math.PI * 2);
      heroCtx.stroke();
      heroCtx.restore();

      // 标注
      heroCtx.save();
      heroCtx.font = "9px 'JetBrains Mono', monospace";
      heroCtx.fillStyle = "rgba(99,112,103,0.9)";
      heroCtx.fillText(heroAnnot[heroMode], 12, heroH - 12);
      heroCtx.textAlign = "right";
      heroCtx.fillText("L(θ) ↓", heroW - 12, heroH - 12);
      heroCtx.restore();
    }

    var heroVisible = true;
    var heroTimer = 0;
    var heroPlaying = false;

    function heroTick() {
      if (!heroPlaying) return;
      heroTimer = window.setTimeout(heroTick, 46);
      if (document.hidden || !heroVisible) return;
      heroStep();
      heroDraw();
    }

    heroResize();
    for (var hi = 0; hi < 34; hi++) heroStep();
    heroDraw();

    var plotPlay = document.getElementById("plotPlay");
    if (plotPlay) {
      if (reduceMotion) {
        plotPlay.hidden = true;
      }
      plotPlay.addEventListener("click", function () {
        heroPlaying = !heroPlaying;
        plotPlay.textContent = heroPlaying ? "暂停" : "播放";
        plotPlay.setAttribute("aria-pressed", heroPlaying ? "true" : "false");
        if (!heroPlaying) {
          window.clearTimeout(heroTimer);
          return;
        }
        if (heroPts.length > 150) {
          heroReset();
        }
        heroTick();
      });
    }

    var heroOptBtns = document.querySelectorAll(".plot-opts [data-opt]");
    var plotCaption = document.getElementById("plotCaption");
    Array.prototype.forEach.call(heroOptBtns, function (btn) {
      btn.addEventListener("click", function () {
        var mode = btn.getAttribute("data-opt");
        if (!heroLr[mode]) return;
        heroMode = mode;
        Array.prototype.forEach.call(heroOptBtns, function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        var wasPlaying = heroPlaying;
        window.clearTimeout(heroTimer);
        heroReset();
        for (var i = 0; i < 34; i++) heroStep();
        heroDraw();
        if (plotCaption) plotCaption.textContent = heroCaptions[mode];
        heroCanvas.setAttribute("aria-label", heroAria[mode]);
        if (wasPlaying) heroTick();
      });
    });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        heroVisible = entries[0].isIntersecting;
      }, { threshold: 0 }).observe(heroCanvas);
    }

    var heroRO;
    if ("ResizeObserver" in window) {
      heroRO = new ResizeObserver(function () { heroResize(); });
      heroRO.observe(heroCanvas);
    } else {
      window.addEventListener("resize", heroResize);
    }
  }

  /* ---------- 实验室：优化器竞速 ---------- */
  var labCanvas = document.getElementById("labCanvas");
  if (labCanvas) {
    var labCtx = null, labW = 0, labH = 0, labGeom = null;
    var labBG = document.createElement("canvas");
    var labVisible = true;
    var START = [-2.9, 2.1];
    var DOMAIN = 3.4;
    var running = true;
    var lr = 0.15;
    var racers = [];
    var steps = 0;
    var rafId = 0;
    var lastStepAt = 0;
    var readout = document.getElementById("labReadout");
    var lrOut = document.getElementById("lrValue");
    var lrInput = document.getElementById("lrRange");
    var playBtn = document.getElementById("playBtn");
    var resetBtn = document.getElementById("resetBtn");

    function makeRacer(kind, color, label) {
      var r = {
        kind: kind,
        color: color,
        label: label,
        p: START.slice(),
        path: [START.slice()],
        v: [0, 0],
        m: [0, 0],
        s: [0, 0],
        t: 0,
        diverged: false,
        done: false
      };
      return r;
    }

    function resetRacers() {
      racers = [
        makeRacer("sgd", "#7a8076", "SGD"),
        makeRacer("momentum", "#a0502d", "Momentum"),
        makeRacer("adam", "#245b47", "Adam")
      ];
      steps = 0;
      updateReadout();
      drawLab();
    }

    function stepRacer(r) {
      if (r.done || r.diverged) return;
      var g = grad(r.p[0], r.p[1]);
      if (r.kind === "sgd") {
        r.p = [r.p[0] - lr * g[0], r.p[1] - lr * g[1]];
      } else if (r.kind === "momentum") {
        r.v[0] = 0.9 * r.v[0] + g[0];
        r.v[1] = 0.9 * r.v[1] + g[1];
        r.p = [r.p[0] - lr * r.v[0], r.p[1] - lr * r.v[1]];
      } else {
        r.t++;
        r.m[0] = 0.9 * r.m[0] + 0.1 * g[0];
        r.m[1] = 0.9 * r.m[1] + 0.1 * g[1];
        r.s[0] = 0.999 * r.s[0] + 0.001 * g[0] * g[0];
        r.s[1] = 0.999 * r.s[1] + 0.001 * g[1] * g[1];
        var mh0 = r.m[0] / (1 - Math.pow(0.9, r.t));
        var mh1 = r.m[1] / (1 - Math.pow(0.9, r.t));
        var vh0 = r.s[0] / (1 - Math.pow(0.999, r.t));
        var vh1 = r.s[1] / (1 - Math.pow(0.999, r.t));
        r.p = [
          r.p[0] - (lr * mh0) / (Math.sqrt(vh0) + 1e-8),
          r.p[1] - (lr * mh1) / (Math.sqrt(vh1) + 1e-8)
        ];
      }
      if (!isFinite(r.p[0]) || !isFinite(r.p[1]) || Math.hypot(r.p[0], r.p[1]) > 6) {
        r.diverged = true;
        return;
      }
      r.path.push([r.p[0], r.p[1]]);
      if (Math.hypot(r.p[0], r.p[1]) < 1e-3) r.done = true;
    }

    function labResize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var rect = labCanvas.getBoundingClientRect();
      var w = Math.max(rect.width, 200);
      var h = Math.max(rect.height, 200);
      labCanvas.width = Math.round(w * dpr);
      labCanvas.height = Math.round(h * dpr);
      labCtx = labCanvas.getContext("2d");
      labCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      labW = w;
      labH = h;

      labBG.width = labCanvas.width;
      labBG.height = labCanvas.height;
      var bctx = labBG.getContext("2d");
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bctx.clearRect(0, 0, w, h);
      labGeom = drawSurface(bctx, w, h, DOMAIN);

      drawLab();
    }

    function drawLab() {
      if (!labCtx) return;
      labCtx.clearRect(0, 0, labW, labH);
      labCtx.drawImage(labBG, 0, 0, labW, labH);

      // 起点
      labCtx.strokeStyle = "rgba(36,60,52,0.45)";
      labCtx.lineWidth = 1;
      labCtx.beginPath();
      labCtx.arc(px(labGeom, START[0]), py(labGeom, START[1]), 4, 0, Math.PI * 2);
      labCtx.stroke();

      racers.forEach(function (r) {
        if (r.path.length > 1) {
          labCtx.beginPath();
          labCtx.lineWidth = 1.7;
          labCtx.lineJoin = "round";
          labCtx.lineCap = "round";
          labCtx.strokeStyle = r.diverged ? "rgba(36,60,52,0.25)" : r.color;
          r.path.forEach(function (p, i) {
            var X = px(labGeom, p[0]), Y = py(labGeom, p[1]);
            if (i === 0) labCtx.moveTo(X, Y); else labCtx.lineTo(X, Y);
          });
          labCtx.stroke();
        }

        if (!r.diverged) {
          var head = r.path[r.path.length - 1];
          var hx = px(labGeom, head[0]), hy = py(labGeom, head[1]);
          labCtx.fillStyle = r.color;
          labCtx.beginPath();
          labCtx.arc(hx, hy, 3.4, 0, Math.PI * 2);
          labCtx.fill();
        }
      });

      // 图例文字
      labCtx.save();
      labCtx.font = "9px 'JetBrains Mono', monospace";
      labCtx.fillStyle = "rgba(99,112,103,0.9)";
      labCtx.fillText("f(θ) = ½·(θ₁² + 2·0.9·θ₁θ₂ + 6·θ₂²)", 12, 18);
      labCtx.textAlign = "right";
      labCtx.fillText("STEP " + String(steps).padStart(3, "0"), labW - 12, 18);
      labCtx.restore();
    }

    function updateReadout() {
      if (!readout) return;
      var rows = racers.map(function (r) {
        var status = r.diverged ? "发散" : r.done ? "已收敛" : "L=" + loss(r.p[0], r.p[1]).toFixed(4);
        return r.label + " · " + status;
      });
      readout.innerHTML =
        "步数 <b>" + steps + "</b> · 学习率 <b>" + lr.toFixed(3) + "</b><br>" +
        rows.join("<br>");
    }

    function tick(ts) {
      rafId = requestAnimationFrame(tick);
      if (!running || document.hidden || !labVisible) return;
      if (ts - lastStepAt < 55) return;
      lastStepAt = ts;
      if (steps >= 240) {
        running = false;
        if (playBtn) playBtn.textContent = "继续";
        updateReadout();
        return;
      }
      racers.forEach(stepRacer);
      steps++;
      drawLab();
      updateReadout();
    }

    resetRacers();
    labResize();

    if (reduceMotion) {
      for (var ls = 0; ls < 240; ls++) racers.forEach(stepRacer);
      steps = 240;
      running = false;
      if (playBtn) playBtn.textContent = "继续";
      drawLab();
      updateReadout();
    }

    rafId = requestAnimationFrame(tick);

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        labVisible = entries[0].isIntersecting;
        if (labVisible && running) lastStepAt = 0;
      }, { threshold: 0 }).observe(labCanvas);
    }

    if ("ResizeObserver" in window) {
      new ResizeObserver(function () { labResize(); }).observe(labCanvas);
    } else {
      window.addEventListener("resize", labResize);
    }

    if (lrInput) {
      lrInput.addEventListener("input", function () {
        lr = parseFloat(lrInput.value);
        if (lrOut) lrOut.textContent = lr.toFixed(3);
        resetRacers();
        steps = 0;
        running = true;
        if (playBtn) playBtn.textContent = "暂停";
        lastStepAt = 0;
      });
    }

    if (playBtn) {
      playBtn.addEventListener("click", function () {
        if (steps >= 240) {
          resetRacers();
          steps = 0;
        }
        running = !running;
        playBtn.textContent = running ? "暂停" : "继续";
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        resetRacers();
        steps = 0;
        running = true;
        if (playBtn) playBtn.textContent = "暂停";
        lastStepAt = 0;
      });
    }
  }

  /* ---------- 训练吞吐计算器 ---------- */
  var calc = document.getElementById("calc");
  if (calc) {
    var pN = document.getElementById("cParams");
    var pD = document.getElementById("cTokens");
    var pG = document.getElementById("cGpus");
    var pP = document.getElementById("cPeak");
    var pM = document.getElementById("cMfu");
    var outTime = document.getElementById("outTime");
    var outTimeUnit = document.getElementById("outTimeUnit");
    var outFlops = document.getElementById("outFlops");
    var outRatio = document.getElementById("outRatio");
    var outGpuHours = document.getElementById("outGpuHours");

    function fmt(n, digits) {
      var d = digits === undefined ? 2 : digits;
      if (!isFinite(n)) return "—";
      if (n === 0) return "0";
      var abs = Math.abs(n);
      if (abs >= 1e21) return (n / 1e21).toFixed(d) + " Z";
      if (abs >= 1e18) return (n / 1e18).toFixed(d) + " E";
      if (abs >= 1e15) return (n / 1e15).toFixed(d) + " P";
      if (abs >= 1e12) return (n / 1e12).toFixed(d) + " T";
      if (abs >= 1e9) return (n / 1e9).toFixed(d) + " G";
      if (abs >= 1e6) return (n / 1e6).toFixed(d) + " M";
      return n.toFixed(d);
    }

    function compute() {
      var N = Math.max(parseFloat(pN.value) || 0, 0.0001);
      var D = Math.max(parseFloat(pD.value) || 0, 0.0001);
      var G = Math.max(parseFloat(pG.value) || 0, 1);
      var peak = Math.max(parseFloat(pP.value) || 0, 1);
      var mfu = Math.min(Math.max(parseFloat(pM.value) || 0, 1), 100) / 100;

      var flops = 6 * N * 1e9 * D * 1e9;
      var eff = G * peak * 1e12 * mfu;
      var seconds = flops / eff;
      var hours = seconds / 3600;
      var gpuHours = (G * hours) / 1;

      var value, unit;
      if (hours < 1) { value = hours * 60; unit = "分钟"; }
      else if (hours < 72) { value = hours; unit = "小时"; }
      else if (hours < 8760) { value = hours / 24; unit = "天"; }
      else { value = hours / 8760; unit = "年"; }

      outTime.textContent = value < 10 ? value.toFixed(1) : Math.round(value).toString();
      outTimeUnit.textContent = unit;
      outFlops.textContent = fmt(flops, 2) + " FLOPs";
      outGpuHours.textContent = fmt(gpuHours, 0) + " GPU·h";
      var ratio = D / N;
      outRatio.innerHTML =
        ratio.toFixed(1) +
        (ratio >= 15 && ratio <= 25 ? " ✓ Chinchilla 区间" : ratio < 15 ? " · 偏小，可能欠训练" : " · 偏大，可能过训练");
    }

    [pN, pD, pG, pP, pM].forEach(function (el) {
      if (el) el.addEventListener("input", compute);
    });
    compute();
  }

  /* ---------- 算法库筛选 ---------- */
  var chips = document.querySelectorAll(".chip[data-filter]");
  if (chips.length) {
    var entries = document.querySelectorAll(".entry[data-cat]");
    var groups = document.querySelectorAll(".group[data-group]");
    var statusEl = document.querySelector(".filter-status");

    function applyFilter(key) {
      var shown = 0;
      entries.forEach(function (en) {
        var cats = (en.getAttribute("data-cat") || "").split(" ");
        var visible = key === "all" || cats.indexOf(key) > -1;
        en.style.display = visible ? "" : "none";
        if (visible) shown++;
      });
      groups.forEach(function (g) {
        var visible = g.querySelectorAll('.entry[data-cat]:not([style*="none"])').length;
        g.style.display = visible ? "" : "none";
        var count = g.querySelector(".gcount");
        if (count) count.textContent = visible < 10 ? "0" + visible : String(visible);
      });
      if (statusEl) {
        statusEl.innerHTML = shown
          ? "显示 <b>" + shown + "</b> 条"
          : "没有符合条件的条目，试试其他分类";
      }
    }

    chips.forEach(function (c) {
      c.addEventListener("click", function () {
        chips.forEach(function (x) {
          x.classList.remove("on");
          x.setAttribute("aria-pressed", "false");
        });
        c.classList.add("on");
        c.setAttribute("aria-pressed", "true");
        applyFilter(c.getAttribute("data-filter"));
      });
    });
  }

  /* ---------- 侧边目录高亮 ---------- */
  var asideLinks = document.querySelectorAll(".algo-aside a[href^='#']");
  if (asideLinks.length && "IntersectionObserver" in window) {
    var map = {};
    asideLinks.forEach(function (a) {
      var id = a.getAttribute("href").slice(1);
      var target = document.getElementById(id);
      if (target) map[id] = a;
    });
    var gio = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting && map[e.target.id]) {
            asideLinks.forEach(function (x) { x.classList.remove("on"); });
            map[e.target.id].classList.add("on");
          }
        });
      },
      { rootMargin: "-15% 0px -70% 0px" }
    );
    Object.keys(map).forEach(function (id) {
      gio.observe(document.getElementById(id));
    });
  }
  /* ---------- 跑马灯暂停 ---------- */
  var tickerToggle = document.getElementById("tickerToggle");
  if (tickerToggle) {
    tickerToggle.addEventListener("click", function () {
      var box = tickerToggle.parentNode;
      var paused = box.classList.toggle("paused");
      tickerToggle.textContent = paused ? "继续" : "暂停";
      tickerToggle.setAttribute("aria-pressed", paused ? "true" : "false");
    });
  }

  /* ---------- 显存估算器 ---------- */
  var memCalc = document.getElementById("memCalc");
  if (memCalc) {
    var memState = { p: 7, method: "full", prec: "bf16" };
    var memTotal = document.getElementById("memTotal");
    var memNote = document.getElementById("memNote");
    var memBar = document.getElementById("memBar");
    var memOut = {
      weight: document.getElementById("memWeight"),
      grad: document.getElementById("memGrad"),
      opt: document.getElementById("memOpt"),
      act: document.getElementById("memAct")
    };
    var memSeg = {
      weight: memBar.querySelector('[data-seg="weight"]'),
      grad: memBar.querySelector('[data-seg="grad"]'),
      opt: memBar.querySelector('[data-seg="opt"]'),
      act: memBar.querySelector('[data-seg="act"]')
    };

    function memFmt(v) {
      return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + " GB";
    }

    function memValues() {
      var P = memState.p;
      var full = memState.method === "full";
      var trainable = full ? 1 : 0.003;
      var weight = P * (memState.method === "qlora" ? 0.5 : 2);
      var grad = P * 2 * trainable;
      var opt = P * 12 * trainable;
      var act = P * (full ? 4.57 : 2.3);
      return { weight: weight, grad: grad, opt: opt, act: act, total: weight + grad + opt + act };
    }

    var memShown = null;
    var memRaf = 0;

    function memPaint(v) {
      ["weight", "grad", "opt", "act"].forEach(function (k) {
        memOut[k].textContent = memFmt(v[k]);
      });
      var fits = v.total <= 80;
      memTotal.innerHTML = "合计 <b>" + memFmt(v.total) + "</b> · " +
        (fits ? "单卡 80GB 可容纳，余 " + memFmt(80 - v.total)
              : "单卡 80GB 放不下，需 " + Math.ceil(v.total / 80) + " 张");
      memBar.setAttribute("aria-label",
        "显存构成：权重 " + memFmt(v.weight) + "，梯度 " + memFmt(v.grad) +
        "，优化器状态 " + memFmt(v.opt) + "，激活 " + memFmt(v.act) + "，合计 " + memFmt(v.total));
    }

    function memBars(v) {
      ["weight", "grad", "opt", "act"].forEach(function (k) {
        memSeg[k].style.width = Math.max((v[k] / v.total) * 100, v[k] > 0 ? 0.6 : 0).toFixed(2) + "%";
      });
    }

    function memEase(t) {
      return 1 - Math.pow(1 - t, 3);
    }

    function memUpdate(instant) {
      var target = memValues();
      memNote.hidden = memState.prec !== "fp16";

      window.cancelAnimationFrame(memRaf);
      if (!memShown) {
        memShown = { weight: 0, grad: 0, opt: 0, act: 0, total: 0 };
      }
      if (instant) {
        memShown = target;
        memBars(target);
        memPaint(target);
        return;
      }

      var from = {
        weight: memShown.weight,
        grad: memShown.grad,
        opt: memShown.opt,
        act: memShown.act,
        total: memShown.total
      };
      var dur = reduceMotion ? 200 : 450;
      var t0 = window.performance && performance.now ? performance.now() : Date.now();

      function frame(now) {
        var t = Math.min((now - t0) / dur, 1);
        var k = memEase(t);
        var cur = {};
        ["weight", "grad", "opt", "act", "total"].forEach(function (key) {
          cur[key] = from[key] + (target[key] - from[key]) * k;
        });
        memShown = cur;
        memBars(cur);
        memPaint(cur);
        if (t < 1) memRaf = window.requestAnimationFrame(frame);
      }

      memRaf = window.requestAnimationFrame(frame);
    }

    memCalc.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button[data-param],button[data-method],button[data-prec]") : null;
      if (!btn) return;
      Array.prototype.forEach.call(btn.parentNode.querySelectorAll("button"), function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      if (btn.hasAttribute("data-param")) memState.p = parseInt(btn.getAttribute("data-param"), 10);
      if (btn.hasAttribute("data-method")) memState.method = btn.getAttribute("data-method");
      if (btn.hasAttribute("data-prec")) memState.prec = btn.getAttribute("data-prec");
      memUpdate();
    });

    memUpdate(true);
  }

  /* ---------- 公式复制 ---------- */
  function copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { copyFallback(text, done); });
      return;
    }
    copyFallback(text, done);
  }

  function copyFallback(text, done) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); done(); } catch (e) { /* 忽略 */ }
    document.body.removeChild(ta);
  }

  Array.prototype.forEach.call(document.querySelectorAll(".algo-formula[data-tex]"), function (node) {
    node.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      copyText(node.getAttribute("data-tex"), function () {
        node.classList.add("copied");
        window.clearTimeout(node._copyTimer);
        node._copyTimer = window.setTimeout(function () {
          node.classList.remove("copied");
        }, 1600);
      });
    });
  });

  /* ---------- 全站检索 ---------- */
  var searchData = [
    { t: "学习路径：从数学到集群", k: "首页", u: "index.html#roadmap", w: "roadmap 入门 路线 数学 机器学习 深度学习 大模型" },
    { t: "算法库总览（23 条）", k: "索引", u: "algorithms.html", w: "索引 公式 算法 列表" },
    { t: "训练手册总览", k: "手册", u: "training.html", w: "训练 流程 微调 预训练" },
    { t: "交互实验室：三种优化器对比", k: "实验", u: "lab.html", w: "实验 可视化 轨迹 学习率 收敛" },
    { t: "更新日志", k: "首页", u: "index.html#changelog", w: "更新 版本 变更 history" },

    { t: "随机梯度下降 SGD", k: "OPT-01", u: "algorithms.html#sgd", w: "优化器 梯度 学习率 一阶" },
    { t: "动量法 Momentum / NAG", k: "OPT-02", u: "algorithms.html#momentum", w: "优化器 动量 平滑 加速" },
    { t: "AdamW", k: "OPT-03", u: "algorithms.html#adamw", w: "优化器 自适应 二阶矩 权重衰减" },
    { t: "Lion 优化器", k: "OPT-04", u: "algorithms.html#lion", w: "优化器 符号 动量 显存" },
    { t: "多层感知机 MLP", k: "ARC-01", u: "algorithms.html#mlp", w: "架构 全连接 前馈 非线性" },
    { t: "卷积网络 CNN", k: "ARC-02", u: "algorithms.html#cnn", w: "架构 卷积 感受野 权值共享" },
    { t: "循环网络 RNN / LSTM / GRU", k: "ARC-03", u: "algorithms.html#rnn", w: "架构 序列 隐状态 门控" },
    { t: "缩放点积注意力", k: "ARC-04", u: "algorithms.html#attention", w: "架构 attention softmax qkv 注意力" },
    { t: "Transformer 块", k: "ARC-05", u: "algorithms.html#transformer", w: "架构 残差 归一化 位置编码" },
    { t: "混合专家 MoE", k: "ARC-06", u: "algorithms.html#moe", w: "架构 稀疏 路由 专家" },
    { t: "扩散模型 Diffusion", k: "ARC-07", u: "algorithms.html#diffusion", w: "生成 去噪 采样 ddpm" },
    { t: "均方误差 MSE", k: "LOS-01", u: "algorithms.html#mse", w: "损失 回归 l2 高斯" },
    { t: "交叉熵与困惑度", k: "LOS-02", u: "algorithms.html#ce", w: "损失 分类 语言模型 ppl" },
    { t: "对比损失 InfoNCE", k: "LOS-03", u: "algorithms.html#infonce", w: "损失 表征 检索 负样本 温度" },
    { t: "直接偏好优化 DPO", k: "LOS-04", u: "algorithms.html#dpo", w: "对齐 偏好 强化学习 rlhf" },
    { t: "批归一化 BatchNorm", k: "NRM-01", u: "algorithms.html#batchnorm", w: "归一化 批次 统计量" },
    { t: "层归一化 LayerNorm / RMSNorm", k: "NRM-02", u: "algorithms.html#layernorm", w: "归一化 大模型 预归一化" },
    { t: "随机失活 Dropout", k: "NRM-03", u: "algorithms.html#dropout", w: "正则 过拟合 集成" },
    { t: "权重衰减 Weight Decay", k: "NRM-04", u: "algorithms.html#weight-decay", w: "正则 l2 解耦" },
    { t: "低秩适配 LoRA", k: "EFF-01", u: "algorithms.html#lora", w: "微调 peft 低秩 显存" },
    { t: "QLoRA 量化微调", k: "EFF-02", u: "algorithms.html#qlora", w: "微调 4bit 量化 nf4 单卡" },
    { t: "梯度检查点", k: "EFF-03", u: "algorithms.html#checkpointing", w: "显存 重计算 训练" },
    { t: "混合精度 AMP / BF16", k: "EFF-04", u: "algorithms.html#amp", w: "精度 fp16 bf16 吞吐 loss scale" },

    { t: "训练六阶段流程", k: "训练", u: "training.html#pipeline", w: "数据 预训练 sft 对齐 评估 部署" },
    { t: "超参数速查表", k: "训练", u: "training.html#hyperparams", w: "学习率 warmup 批大小 权重衰减" },
    { t: "LoRA 微调代码示例", k: "训练", u: "training.html#lora", w: "代码 python peft transformers 微调" },
    { t: "并行策略 DP / TP / PP / ZeRO", k: "训练", u: "training.html#parallel", w: "分布式 并行 通信 显存" },
    { t: "训练耗时计算器", k: "训练", u: "training.html#calculator", w: "估算 flops gpu 时间 成本" },
    { t: "训练故障排查", k: "训练", u: "training.html#troubleshoot", w: "nan 不收敛 oom 过拟合 排错" },
    { t: "笔记：KV Cache 显存", k: "笔记", u: "index.html#notes", w: "推理 显存 并发 注意力 缓存" },
    { t: "笔记：Adam 与 SGD 的差距", k: "笔记", u: "index.html#notes", w: "优化器 梯度尺度 训练稳定性" }
  ];

  var searchUI = null;

  function normalizeText(s) {
    return (s || "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  function buildSearch() {
    if (searchUI) return searchUI;
    var modal = document.createElement("div");
    modal.className = "search-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", "搜索全站内容");
    modal.innerHTML =
      '<div class="search-panel">' +
      '<input class="search-input" type="search" placeholder="搜索算法、训练流程、术语…" aria-label="搜索关键词" autocomplete="off">' +
      '<ul class="search-results"></ul>' +
      '<div class="search-hint"><span>↑↓ 选择 · ↵ 打开 · Esc 关闭</span><span>本地索引</span></div>' +
      "</div>";
    document.body.appendChild(modal);

    var input = modal.querySelector(".search-input");
    var list = modal.querySelector(".search-results");
    modal.querySelector(".search-hint span:last-child").textContent =
      "本地索引 · " + searchData.length + " 条";

    searchUI = { modal: modal, input: input, list: list, items: [], active: 0 };

    input.addEventListener("input", function () { renderSearch(input.value); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        moveActive(e.key === "ArrowDown" ? 1 : -1);
      } else if (e.key === "Enter") {
        e.preventDefault();
        var on = list.querySelector("a.on");
        if (on) window.location.href = on.getAttribute("href");
      }
    });
    modal.addEventListener("click", function (e) {
      if (e.target === modal) closeSearch();
    });
    renderSearch("");
    return searchUI;
  }

  function renderSearch(value) {
    var q = normalizeText(value);
    var hits = searchData.filter(function (item) {
      return !q || normalizeText(item.t + " " + item.w + " " + item.k).indexOf(q) > -1;
    }).slice(0, 12);

    var list = searchUI.list;
    list.innerHTML = "";
    searchUI.items = [];
    searchUI.active = 0;

    if (!hits.length) {
      var empty = document.createElement("li");
      empty.className = "search-empty";
      empty.textContent = "没有匹配的条目，试试更短的关键词。";
      list.appendChild(empty);
      return;
    }

    hits.forEach(function (item, i) {
      var li = document.createElement("li");
      var a = document.createElement("a");
      a.href = item.u;
      if (i === 0) a.className = "on";
      var title = document.createElement("span");
      title.textContent = item.t;
      var kind = document.createElement("span");
      kind.className = "k";
      kind.textContent = item.k;
      a.appendChild(title);
      a.appendChild(kind);
      li.appendChild(a);
      list.appendChild(li);
    });

    searchUI.items = Array.prototype.slice.call(list.querySelectorAll("a"));
  }

  function moveActive(delta) {
    if (!searchUI || !searchUI.items.length) return;
    var next = (searchUI.active + delta + searchUI.items.length) % searchUI.items.length;
    searchUI.items[searchUI.active].classList.remove("on");
    searchUI.items[next].classList.add("on");
    searchUI.active = next;
    searchUI.items[next].scrollIntoView({ block: "nearest" });
  }

  function openSearch() {
    var ui = buildSearch();
    ui.modal.classList.add("open");
    ui.input.focus();
    ui.input.select();
  }

  function closeSearch() {
    if (!searchUI) return;
    searchUI.modal.classList.remove("open");
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-search-open]"), function (btn) {
    btn.addEventListener("click", openSearch);
  });

  document.addEventListener("keydown", function (e) {
    var combo = (e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K");
    if (combo) {
      e.preventDefault();
      openSearch();
      return;
    }
    if (e.key === "Escape" && searchUI && searchUI.modal.classList.contains("open")) {
      closeSearch();
    }
  });
})();
