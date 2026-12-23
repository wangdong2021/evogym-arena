"use strict";
(function () {
  function mk(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /**
   * Pure-DOM voxel morphology badge renderer.
   * Renders a 2D integer grid (values 0..4) using CSS grid cells.
   */
  function renderVoxelThumb(body, opts) {
    const o = opts || {};
    const cellPx = o.cellPx || 7;
    if (!Array.isArray(body) || body.length === 0 || !Array.isArray(body[0])) {
      const ph = mk("span", "vox-hidden", "?");
      ph.title = "形态暂未公开";
      return ph;
    }
    const rows = body.length;
    const cols = body[0].length;
    const wrap = mk("div", "vox-thumb");
    wrap.style.gridTemplateColumns = "repeat(" + cols + ", " + cellPx + "px)";
    wrap.style.gridTemplateRows = "repeat(" + rows + ", " + cellPx + "px)";
    let nVox = 0;
    let nAct = 0;
    for (let r = 0; r < rows; r++) {
      const row = body[r] || [];
      for (let c = 0; c < cols; c++) {
        const v = Number(row[c] || 0);
        const safeV = v >= 0 && v <= 4 ? v : 0;
        if (safeV > 0) nVox++;
        if (safeV === 3 || safeV === 4) nAct++;
        const cell = mk("div", "vox-cell v" + safeV);
        cell.style.width = cellPx + "px";
        cell.style.height = cellPx + "px";
        wrap.appendChild(cell);
      }
    }
    wrap.title = rows + "x" + cols + " · " + nVox + " vox · " + nAct + " act";
    return wrap;
  }

  function reasonLabel(reason) {
    const map = {
      touchdown: "触地出局 (touchdown)",
      center_dominance: "中心占优 (center_dominance)",
      double_touch: "同帧双触平局 (double_touch)",
      time_limit: "超时平局 (time_limit)",
      forfeit: "违规判负 (forfeit)",
      unstable: "物理发散 (unstable)",
    };
    return map[reason] || String(reason || "finished");
  }

  function convexHull(pts) {
    if (!pts || pts.length <= 2) return pts || [];
    const sorted = pts.slice().sort(function (a, b) {
      return a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1];
    });
    function cross(o, a, b) {
      return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    }
    const lower = [];
    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
        lower.pop();
      }
      lower.push(p);
    }
    const upper = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
      const p = sorted[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
        upper.pop();
      }
      upper.push(p);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper);
  }

  function lerpPoints(p0, p1, alpha) {
    if (!p0 || !p1 || p0.length !== p1.length) return p0 || [];
    if (alpha <= 0) return p0;
    if (alpha >= 1) return p1;
    const out = new Array(p0.length);
    for (let i = 0; i < p0.length; i++) {
      out[i] = [
        p0[i][0] + (p1[i][0] - p0[i][0]) * alpha,
        p0[i][1] + (p1[i][1] - p0[i][1]) * alpha,
      ];
    }
    return out;
  }

  function computeDropTimes(frames, nSegs) {
    const dropT = new Array(nSegs).fill(null);
    let prevK = 0;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      const k = Number(f.k || 0);
      if (k > prevK) {
        for (let s = prevK; s < k; s++) {
          if (s >= 0 && s < nSegs && dropT[s] == null) dropT[s] = Number(f.t || 0);
          const mirror = nSegs - 1 - s;
          if (mirror >= 0 && mirror < nSegs && dropT[mirror] == null) dropT[mirror] = Number(f.t || 0);
        }
        prevK = k;
      }
    }
    return dropT;
  }

  /**
   * Mount interactive 60fps <canvas> SumoArena-v1 replay player into `container`.
   */
  function mountReplayPlayer(container, replayData) {
    container.replaceChildren();
    const cfg = replayData.cfg || {};
    const nSegs = Number(cfg.n_segments || 28);
    const segW = Number(cfg.seg_width || 1);
    const platH = Number(cfg.platform_height || 4);
    const groundH = Number(cfg.ground_height || 2);
    const margin = Number(cfg.ground_margin || 10);
    const keepCenter = Number(cfg.keep_center || 6);
    const maxSteps = Number(cfg.max_steps || 400);
    const worldW = margin * 2 + nSegs * segW;
    const worldH = 18.0;
    const platTopY = groundH + platH;
    const touchdownY = groundH + 0.5;
    const centerX = margin + (nSegs * segW) / 2;
    const keepLeft = Math.floor((nSegs - keepCenter) / 2);
    const keepRight = nSegs - keepLeft - 1;

    const legs = Array.isArray(replayData.legs) ? replayData.legs : [];
    const aAlias = replayData.a_alias || "Agent A";
    const bAlias = replayData.b_alias || "Agent B";

    const shell = mk("div", "replay-shell");

    // Top bar: fighters & leg switcher
    const topBar = mk("div", "replay-top");
    const fighters = mk("div", "replay-fighters");
    const tagA = mk("span", "fighter-tag fa");
    tagA.appendChild(renderVoxelThumb(replayData.a_body, { cellPx: 4 }));
    tagA.appendChild(mk("span", null, aAlias));
    const tagB = mk("span", "fighter-tag fb");
    tagB.appendChild(renderVoxelThumb(replayData.b_body, { cellPx: 4 }));
    tagB.appendChild(mk("span", null, bAlias));
    fighters.appendChild(tagA);
    fighters.appendChild(mk("span", null, "VS"));
    fighters.appendChild(tagB);
    topBar.appendChild(fighters);

    const legBar = mk("div", "replay-legs");
    const legBtns = [];
    legs.forEach(function (lg, idx) {
      const sideText = lg.left_role === "a" ? "A左 / B右" : "B左 / A右";
      const winText = lg.winner === "a" ? "A胜" : lg.winner === "b" ? "B胜" : "平";
      const btn = mk("button", "leg-btn", "Leg " + (idx + 1) + " · " + sideText + " · " + winText);
      btn.type = "button";
      btn.addEventListener("click", function () {
        selectLeg(idx, true);
      });
      legBtns.push(btn);
      legBar.appendChild(btn);
    });
    topBar.appendChild(legBar);
    shell.appendChild(topBar);

    // Canvas stage
    const stage = mk("div", "canvas-stage");
    const canvas = document.createElement("canvas");
    stage.appendChild(canvas);
    shell.appendChild(stage);

    // Controls bar
    const controls = mk("div", "replay-controls");
    const playBtn = mk("button", "btn btn-sm", "❚❚ 暂停");
    playBtn.type = "button";
    const resetBtn = mk("button", "btn btn-ghost btn-sm", "↺ 重播");
    resetBtn.type = "button";
    const scrubber = document.createElement("input");
    scrubber.type = "range";
    scrubber.className = "replay-scrubber";
    scrubber.min = "0";
    scrubber.max = String(maxSteps);
    scrubber.step = "0.25";
    scrubber.value = "0";
    const stepLabel = mk("span", null, "t=0 / " + maxSteps);
    stepLabel.style.minWidth = "96px";
    stepLabel.style.textAlign = "right";

    const speedGroup = mk("div", "speed-group");
    const speeds = [0.5, 1, 2];
    const speedBtns = [];
    let speed = 1;
    speeds.forEach(function (sp) {
      const sb = mk("button", "spd-btn" + (sp === 1 ? " active" : ""), sp + "x");
      sb.type = "button";
      sb.addEventListener("click", function () {
        speed = sp;
        speedBtns.forEach(function (b, bi) {
          b.classList.toggle("active", speeds[bi] === speed);
        });
      });
      speedBtns.push(sb);
      speedGroup.appendChild(sb);
    });

    controls.appendChild(playBtn);
    controls.appendChild(resetBtn);
    controls.appendChild(scrubber);
    controls.appendChild(stepLabel);
    controls.appendChild(speedGroup);
    shell.appendChild(controls);
    container.appendChild(shell);

    let activeLegIdx = 0;
    let curLeg = legs[0] || null;
    let curFrames = [];
    let dropTimes = [];
    let legMaxT = 0;
    let simT = 0;
    let playing = true;
    let rafId = null;
    let lastTs = 0;
    const BASE_STEPS_PER_SEC = 45; // crisp 60fps interpolated playback

    function updatePlayBtn() {
      playBtn.textContent = playing ? "❚❚ 暂停" : "▶ 播放";
    }

    function selectLeg(idx, autoPlay) {
      activeLegIdx = Math.max(0, Math.min(idx, legs.length - 1));
      curLeg = legs[activeLegIdx] || null;
      curFrames = curLeg && Array.isArray(curLeg.frames) ? curLeg.frames : [];
      dropTimes = computeDropTimes(curFrames, nSegs);
      legMaxT = curFrames.length ? Number(curFrames[curFrames.length - 1].t || 0) : Number((curLeg && curLeg.steps) || 0);
      scrubber.max = String(Math.max(1, legMaxT));
      simT = 0;
      scrubber.value = "0";
      playing = Boolean(autoPlay);
      updatePlayBtn();
      legBtns.forEach(function (b, bi) {
        b.classList.toggle("active", bi === activeLegIdx);
      });
      draw(simT);
    }

    playBtn.addEventListener("click", function () {
      if (!playing && simT >= legMaxT) simT = 0;
      playing = !playing;
      updatePlayBtn();
    });

    resetBtn.addEventListener("click", function () {
      simT = 0;
      playing = true;
      updatePlayBtn();
      draw(simT);
    });

    scrubber.addEventListener("input", function () {
      simT = Number(scrubber.value || 0);
      playing = false;
      updatePlayBtn();
      draw(simT);
    });

    function sampleFrame(t) {
      if (!curFrames.length) return { t: 0, k: 0, l_xy: [], r_xy: [] };
      if (t <= curFrames[0].t) return curFrames[0];
      const last = curFrames[curFrames.length - 1];
      if (t >= last.t) return last;
      let lo = 0;
      let hi = curFrames.length - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (curFrames[mid].t <= t) lo = mid;
        else hi = mid;
      }
      const f0 = curFrames[lo];
      const f1 = curFrames[hi];
      const span = Math.max(1e-6, f1.t - f0.t);
      const alpha = Math.max(0, Math.min(1, (t - f0.t) / span));
      return {
        t: t,
        k: f0.k,
        l_xy: lerpPoints(f0.l_xy, f1.l_xy, alpha),
        r_xy: lerpPoints(f0.r_xy, f1.r_xy, alpha),
      };
    }

    function drawRobot(ctx, pts, colorHex, fillRgba, label, toX, toY) {
      if (!pts || !pts.length) return;
      // 1. Translucent convex hull fill
      const hull = convexHull(pts);
      if (hull.length >= 3) {
        ctx.beginPath();
        ctx.moveTo(toX(hull[0][0]), toY(hull[0][1]));
        for (let i = 1; i < hull.length; i++) {
          ctx.lineTo(toX(hull[i][0]), toY(hull[i][1]));
        }
        ctx.closePath();
        ctx.fillStyle = fillRgba;
        ctx.fill();
        ctx.strokeStyle = colorHex;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      // 2. Internal soft-body lattice edges (connect nearby point masses < 1.55 world units)
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const dx = pts[i][0] - pts[j][0];
          const dy = pts[i][1] - pts[j][1];
          const d2 = dx * dx + dy * dy;
          if (d2 > 0.04 && d2 < 2.35) {
            ctx.moveTo(toX(pts[i][0]), toY(pts[i][1]));
            ctx.lineTo(toX(pts[j][0]), toY(pts[j][1]));
          }
        }
      }
      ctx.strokeStyle = colorHex;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // 3. Point-mass glowing nodes + CoM
      let sx = 0;
      let sy = 0;
      let maxY = -1e9;
      ctx.fillStyle = colorHex;
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0];
        const py = pts[i][1];
        sx += px;
        sy += py;
        if (py > maxY) maxY = py;
        ctx.beginPath();
        ctx.arc(toX(px), toY(py), 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const cx = sx / pts.length;
      const cy = sy / pts.length;
      ctx.beginPath();
      ctx.arc(toX(cx), toY(cy), 4.2, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Floating alias label above robot
      const lx = toX(cx);
      const ly = Math.max(18, toY(maxY) - 10);
      ctx.font = "700 11px ui-monospace, Menlo, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = colorHex;
      ctx.fillText(label, lx, ly);
    }

    function draw(tVal) {
      const rect = stage.getBoundingClientRect();
      const cssW = Math.max(320, Math.floor(rect.width || 900));
      const cssH = Math.max(140, Math.floor(rect.height || 337));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
        canvas.width = Math.floor(cssW * dpr);
        canvas.height = Math.floor(cssH * dpr);
      }
      const ctx = canvas.getContext("2d");
      ctx.save();
      ctx.scale(dpr, dpr);

      const scaleX = cssW / worldW;
      const scaleY = cssH / worldH;
      const toX = function (wx) { return wx * scaleX; };
      const toY = function (wy) { return cssH - wy * scaleY; };

      // 1. Dark cyber background + subtle coordinate grid
      ctx.fillStyle = "#050a12";
      ctx.fillRect(0, 0, cssW, cssH);

      ctx.strokeStyle = "rgba(29, 46, 68, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 0; gx <= worldW; gx += 2) {
        const px = toX(gx);
        ctx.moveTo(px, 0);
        ctx.lineTo(px, cssH);
      }
      for (let gy = 0; gy <= worldH; gy += 2) {
        const py = toY(gy);
        ctx.moveTo(0, py);
        ctx.lineTo(cssW, py);
      }
      ctx.stroke();

      // Center axis x=24
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = "rgba(46, 230, 214, 0.28)";
      ctx.beginPath();
      ctx.moveTo(toX(centerX), 0);
      ctx.lineTo(toX(centerX), toY(groundH));
      ctx.stroke();
      ctx.restore();

      // 2. Catch ground [0, 48], y in [0, 2]
      ctx.fillStyle = "#0f1a2a";
      ctx.fillRect(0, toY(groundH), cssW, groundH * scaleY);
      ctx.strokeStyle = "#29405e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, toY(groundH));
      ctx.lineTo(cssW, toY(groundH));
      ctx.stroke();

      // 3. Touchdown danger line y = 2.5
      ctx.save();
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = "rgba(255, 77, 141, 0.72)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, toY(touchdownY));
      ctx.lineTo(cssW, toY(touchdownY));
      ctx.stroke();
      ctx.font = "700 10px ui-monospace, Menlo, Consolas, monospace";
      ctx.fillStyle = "rgba(255, 77, 141, 0.85)";
      ctx.textAlign = "left";
      ctx.fillText("TOUCHDOWN y=" + touchdownY.toFixed(1), 8, toY(touchdownY) - 4);
      ctx.restore();

      // 4. 28-segment elevated dais with real-time animated drop
      const fr = sampleFrame(tVal);
      const activeK = Number(fr.k || 0);
      for (let i = 0; i < nSegs; i++) {
        const sx = margin + i * segW;
        const dtDrop = dropTimes[i];
        let yOffset = 0;
        let alpha = 1;
        let dropping = false;
        if (dtDrop != null && tVal >= dtDrop) {
          const age = tVal - dtDrop;
          // Smooth accelerated fall animation over 18 steps
          yOffset = Math.min(platH + 4, 0.045 * age * age + 0.16 * age);
          alpha = Math.max(0.08, 1 - age / 20);
          dropping = true;
        } else if (i < activeK || i >= nSegs - activeK) {
          continue;
        }
        const topY = platTopY - yOffset;
        if (topY <= 0) continue;
        const isCore = i >= keepLeft && i <= keepRight;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = dropping
          ? "rgba(255, 159, 67, 0.35)"
          : isCore
          ? "rgba(255, 210, 74, 0.16)"
          : "rgba(33, 56, 86, 0.78)";
        ctx.fillRect(toX(sx) + 0.5, toY(topY), Math.max(1, segW * scaleX - 1), platH * scaleY);
        // Glowing top rail
        ctx.fillStyle = dropping ? "#ff9f43" : isCore ? "#ffd24a" : "#39a8ff";
        ctx.fillRect(toX(sx) + 0.5, toY(topY), Math.max(1, segW * scaleX - 1), 3);
        ctx.restore();
      }

      // 5. Soft-body robots (a = Cyan, b = Pink regardless of left/right seat)
      const leftIsA = !curLeg || curLeg.left_role === "a";
      const leftColor = leftIsA ? "#2ee6d6" : "#ff4d8d";
      const leftFill = leftIsA ? "rgba(46, 230, 214, 0.22)" : "rgba(255, 77, 141, 0.22)";
      const leftLabel = (leftIsA ? aAlias : bAlias) + " (L)";
      const rightColor = leftIsA ? "#ff4d8d" : "#2ee6d6";
      const rightFill = leftIsA ? "rgba(255, 77, 141, 0.22)" : "rgba(46, 230, 214, 0.22)";
      const rightLabel = (leftIsA ? bAlias : aAlias) + " (R)";

      drawRobot(ctx, fr.l_xy, leftColor, leftFill, leftLabel, toX, toY);
      drawRobot(ctx, fr.r_xy, rightColor, rightFill, rightLabel, toX, toY);

      // 6. Top HUD status readout
      const remainW = Math.max(keepCenter, nSegs - 2 * activeK);
      ctx.font = "700 11px ui-monospace, Menlo, Consolas, monospace";
      ctx.fillStyle = "rgba(232, 238, 246, 0.85)";
      ctx.textAlign = "left";
      ctx.fillText("LEG " + (activeLegIdx + 1) + "/" + Math.max(1, legs.length), 10, 18);
      ctx.textAlign = "center";
      ctx.fillText("STEP " + Math.round(tVal) + " / " + maxSteps + "  ·  DAIS " + remainW + "u", cssW / 2, 18);
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(135, 155, 181, 0.85)";
      ctx.fillText(replayData.rules_id || "sumo-arena-v1", cssW - 10, 18);

      // 7. Final-frame victory HUD banner
      if (curLeg && tVal >= Math.max(0, legMaxT - 0.05)) {
        const bw = Math.min(cssW - 36, 460);
        const bh = 74;
        const bx = (cssW - bw) / 2;
        const by = 34;
        ctx.fillStyle = "rgba(6, 12, 22, 0.88)";
        ctx.fillRect(bx, by, bw, bh);
        const winColor =
          curLeg.winner === "a" ? "#2ee6d6" : curLeg.winner === "b" ? "#ff4d8d" : "#ffd24a";
        ctx.strokeStyle = winColor;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(bx, by, bw, bh);

        const winTitle =
          curLeg.winner === "a"
            ? "WINNER: " + aAlias
            : curLeg.winner === "b"
            ? "WINNER: " + bAlias
            : "DRAW · 平局";
        ctx.textAlign = "center";
        ctx.fillStyle = winColor;
        ctx.font = "700 15px ui-monospace, Menlo, Consolas, monospace";
        ctx.fillText(winTitle, cssW / 2, by + 24);

        ctx.fillStyle = "#e8eef6";
        ctx.font = "600 11px ui-monospace, Menlo, Consolas, monospace";
        ctx.fillText(
          reasonLabel(curLeg.reason) + " · " + curLeg.steps + " steps",
          cssW / 2,
          by + 44
        );

        const dL = curLeg.d_left != null ? Number(curLeg.d_left).toFixed(2) : "-";
        const dR = curLeg.d_right != null ? Number(curLeg.d_right).toFixed(2) : "-";
        ctx.fillStyle = "#879bb5";
        ctx.font = "400 10.5px ui-monospace, Menlo, Consolas, monospace";
        ctx.fillText("center dist  L=" + dL + "u  vs  R=" + dR + "u", cssW / 2, by + 62);
      }

      ctx.restore();
      stepLabel.textContent = "t=" + Math.round(tVal) + " / " + legMaxT;
    }

    function tick(ts) {
      rafId = requestAnimationFrame(tick);
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;
      if (playing && curFrames.length > 0) {
        simT += dt * BASE_STEPS_PER_SEC * speed;
        if (simT >= legMaxT) {
          simT = legMaxT;
          playing = false;
          updatePlayBtn();
        }
        scrubber.value = String(simT);
        draw(simT);
      }
    }

    if (legs.length > 0) {
      selectLeg(0, true);
    } else {
      stage.appendChild(mk("div", "empty-box", "回放帧数据为空"));
    }
    rafId = requestAnimationFrame(tick);

    return {
      destroy: function () {
        if (rafId != null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      },
      setLeg: function (idx) {
        selectLeg(idx, true);
      },
      play: function () {
        playing = true;
        updatePlayBtn();
      },
      pause: function () {
        playing = false;
        updatePlayBtn();
      },
    };
  }

  // Reusable modal host for replay playback across /board and /me
  let _activePlayer = null;

  function closeReplayModal() {
    if (_activePlayer) {
      _activePlayer.destroy();
      _activePlayer = null;
    }
    const m = document.getElementById("replay-modal");
    if (m) m.classList.remove("show");
  }

  async function openReplayModal(seriesId, titleHint) {
    const modal = document.getElementById("replay-modal");
    const host = document.getElementById("replay-host");
    const title = document.getElementById("replay-title");
    const sub = document.getElementById("replay-sub");
    if (!modal || !host) return;

    if (_activePlayer) {
      _activePlayer.destroy();
      _activePlayer = null;
    }
    title.textContent = titleHint || "对局回放 · " + seriesId;
    sub.textContent = "加载 60fps 物理轨迹中...";
    host.replaceChildren(mk("div", "empty-box", "Loading ReplayV1..."));
    modal.classList.add("show");

    try {
      const r = await fetch("/api/replay/" + encodeURIComponent(seriesId) + ".json", {
        cache: "no-store",
      });
      if (r.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (r.status === 403) {
        sub.textContent = "访问受限 (403)";
        host.replaceChildren(
          mk("div", "empty-box", "当前阶段暂未开放该对局回放（需开启实时观战/形态公开，或等待封榜）。")
        );
        return;
      }
      if (!r.ok) {
        sub.textContent = "加载失败 (" + r.status + ")";
        host.replaceChildren(mk("div", "empty-box", "未找到该对局的回放文件。"));
        return;
      }
      const data = await r.json();
      title.textContent = (data.a_alias || "A") + "  vs  " + (data.b_alias || "B");
      sub.textContent = "series " + seriesId + " · " + (data.rules_id || "sumo-arena-v1");
      _activePlayer = mountReplayPlayer(host, data);
    } catch (err) {
      sub.textContent = "网络异常";
      host.replaceChildren(mk("div", "empty-box", "加载回放失败，请稍后重试。"));
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    const rm = document.getElementById("replay-modal");
    const rx = document.getElementById("replay-x");
    if (rm) {
      rm.addEventListener("click", function (e) {
        if (e.target && e.target.id === "replay-modal") closeReplayModal();
      });
    }
    if (rx) rx.addEventListener("click", closeReplayModal);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeReplayModal();
    });
  });

  window.EvoReplay = {
    renderVoxelThumb: renderVoxelThumb,
    mountReplayPlayer: mountReplayPlayer,
    openReplayModal: openReplayModal,
    closeReplayModal: closeReplayModal,
    reasonLabel: reasonLabel,
  };
})();
