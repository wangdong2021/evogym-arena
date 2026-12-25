"use strict";
(function () {
  const DATA = Array.isArray(window.__SPRING_DATA__) ? window.__SPRING_DATA__ : [];
  const byId = Object.create(null);
  DATA.forEach(function (d) { byId[d.code] = d; });

  let sortKey = "dist";
  let _openDemoCode = null;
  let _boardAnimatedOnce = false;

  function pick(zh, en) {
    return window.SiteI18n ? window.SiteI18n.pick(zh, en) : zh;
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function displayLabel(d) {
    if (d.ref) return pick("助教基线 baseline", "TA Baseline");
    return d.label;
  }

  function displayBonus(d) {
    if (d.ref) return pick("基线", "Baseline");
    return d.bonus;
  }

  function buildRoboGrid(body, cell, cls) {
    const rows = body.length;
    const cols = body[0].length;
    const wrap = el("div", cls || "rb");
    wrap.style.gridTemplateColumns = "repeat(" + cols + "," + cell + "px)";
    wrap.style.gridTemplateRows = "repeat(" + rows + "," + cell + "px)";
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cellEl = el("i", "v" + body[r][c]);
        cellEl.style.width = cell + "px";
        cellEl.style.height = cell + "px";
        wrap.appendChild(cellEl);
      }
    }
    return wrap;
  }

  function maxScale() {
    let mx = 9.9;
    for (let i = 0; i < DATA.length; i++) {
      if (DATA[i].dist > mx) mx = DATA[i].dist;
    }
    return mx + 0.8;
  }

  function renderStats() {
    const host = document.getElementById("stats");
    const cnt = document.getElementById("cnt");
    if (!host) return;
    const studs = DATA.filter(function (d) { return !d.ref; });
    const sorted = studs.slice().sort(function (a, b) { return b.dist - a.dist; });
    const goals = studs.filter(function (d) { return d.goal; }).length;
    const best = sorted.length ? (sorted[0].dist.toFixed(2) + "m") : "—";

    const cards = [
      { val: String(studs.length), lab: pick("参赛机器人", "Robots") },
      { val: best, lab: pick("最远距离", "Best Distance") },
      { val: String(goals), lab: pick("通关 (>9.9m)", "Cleared (>9.9m)") },
      { val: "50m", lab: pick("赛道长度", "Track Length") },
    ];
    host.replaceChildren();
    cards.forEach(function (item) {
      const card = el("div", "stat");
      card.appendChild(el("b", null, item.val));
      card.appendChild(el("span", null, item.lab));
      host.appendChild(card);
    });
    if (cnt) cnt.textContent = String(studs.length);
  }

  function renderPodium() {
    const host = document.getElementById("podium");
    if (!host) return;
    const top = DATA.filter(function (d) { return !d.ref; })
      .sort(function (a, b) { return b.dist - a.dist; })
      .slice(0, 3);
    const order = [1, 0, 2];
    const cls = ["first", "second", "third"];
    const md = [pick("#1 冠军", "#1 Champion"), "#2", "#3"];

    host.replaceChildren();
    order.forEach(function (idx) {
      const d = top[idx];
      if (!d) return;
      const pod = el("div", "pod " + cls[idx]);
      pod.addEventListener("click", function () { openDemo(d.code); });
      pod.appendChild(el("div", "glow"));
      pod.appendChild(el("div", "medal", md[idx]));

      const podvid = el("div", "podvid");
      const podrobo = el("div", "podrobo");
      podrobo.appendChild(buildRoboGrid(d.body, idx === 0 ? 15 : 12, "rb"));
      podvid.appendChild(podrobo);

      const vid = document.createElement("video");
      vid.src = "demos/" + d.code + ".mp4";
      vid.autoplay = true;
      vid.muted = true;
      vid.loop = true;
      vid.playsInline = true;
      vid.addEventListener("error", function () { vid.remove(); });
      podvid.appendChild(vid);
      pod.appendChild(podvid);

      pod.appendChild(el("div", "who", displayLabel(d)));
      pod.appendChild(el("div", "id", d.shape + " · " + d.nact + " act"));

      const big = el("div", "big");
      big.appendChild(document.createTextNode(d.dist.toFixed(2)));
      big.appendChild(el("small", null, "m"));
      pod.appendChild(big);

      const metaText = pick(
        "官方 " + d.official.toFixed(2) + " · " + d.steps + "步通关 · " + displayBonus(d),
        "Official " + d.official.toFixed(2) + " · Cleared in " + d.steps + " steps · " + displayBonus(d)
      );
      pod.appendChild(el("div", "meta", metaText));
      host.appendChild(pod);
    });
  }

  function renderBoard(immediate) {
    const host = document.getElementById("board");
    if (!host) return;
    const arr = DATA.slice().sort(function (a, b) {
      return sortKey === "dist" ? (b.dist - a.dist) : (b.official - a.official);
    });
    const sc = maxScale();
    const gp = (9.9 / sc) * 100;
    host.replaceChildren();

    let rk = 0;
    arr.forEach(function (d) {
      const dp = (d.dist / sc) * 100;
      const num = d.ref ? pick("基线", "REF") : String(++rk);

      const row = el("div", "row " + d.tier);
      row.appendChild(el("div", "rk", num));

      const robowrap = el("div", "robowrap");
      robowrap.appendChild(buildRoboGrid(d.body, 8, "robo"));
      row.appendChild(robowrap);

      const who = el("div", "who2");
      const nm = el("div", "nm");
      nm.appendChild(document.createTextNode(displayLabel(d)));
      if (d.goal) {
        nm.appendChild(el("span", "gchip", pick("通关", "Cleared")));
      }
      who.appendChild(nm);
      who.appendChild(el("div", "sid", d.shape + " · " + d.nact + " act"));
      row.appendChild(who);

      const lane = el("div", "lane");
      lane.appendChild(el("div", "ground"));
      const finish = el("div", "finish");
      finish.style.left = gp + "%";
      lane.appendChild(finish);

      const trail = el("div", "trail");
      trail.dataset.w = String(dp);
      lane.appendChild(trail);

      const bot = el("div", "bot");
      bot.dataset.l = String(dp);
      bot.appendChild(el("div", "d", d.dist.toFixed(2) + "m"));
      const miniRb = buildRoboGrid(d.body, 4, "rb");
      bot.appendChild(miniRb);
      lane.appendChild(bot);
      row.appendChild(lane);

      if (immediate) {
        trail.style.transition = "none";
        bot.style.transition = "none";
        trail.style.width = dp + "%";
        bot.style.left = dp + "%";
        miniRb.classList.add("bobbing");
      }

      const endcol = el("div", "endcol");
      const ofc = el("div", "ofc");
      ofc.appendChild(document.createTextNode(pick("官方 ", "Official ")));
      ofc.appendChild(el("b", null, d.official.toFixed(2)));
      endcol.appendChild(ofc);
      endcol.appendChild(el("div", "badge " + d.tier, displayBonus(d)));
      row.appendChild(endcol);

      const playBtn = el("button", "playbtn", "▶");
      playBtn.type = "button";
      const playTitle = pick("播放 rollout demo", "Play rollout demo");
      playBtn.title = playTitle;
      playBtn.setAttribute("aria-label", playTitle + " " + displayLabel(d));
      playBtn.addEventListener("click", function () { openDemo(d.code); });
      row.appendChild(playBtn);

      host.appendChild(row);
    });

    if (!immediate) {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          const rows = host.querySelectorAll(".row");
          rows.forEach(function (row, i) {
            const t = row.querySelector(".trail");
            const b = row.querySelector(".bot");
            setTimeout(function () {
              if (t) t.style.width = t.dataset.w + "%";
              if (b) {
                b.style.left = b.dataset.l + "%";
                const rb = b.querySelector(".rb");
                if (rb) rb.classList.add("bobbing");
              }
            }, 60 + i * 42);
          });
        });
      });
    }
    _boardAnimatedOnce = true;
  }

  function populateDemoMeta(d) {
    const mname = document.getElementById("mname");
    const msub = document.getElementById("msub");
    const mstats = document.getElementById("mstats");
    if (mname) {
      mname.textContent = (d.rank ? ("#" + d.rank + "  ") : "") + displayLabel(d);
    }
    if (msub) {
      msub.textContent = pick("形态 ", "Morphology ") + d.shape + " · " + d.nact + " actuators";
    }
    if (mstats) {
      mstats.replaceChildren();
      function addStat(label, val) {
        const span = el("span");
        span.appendChild(document.createTextNode(label + " "));
        span.appendChild(el("b", null, val));
        mstats.appendChild(span);
      }
      addStat(pick("赛道距离", "Track Distance"), d.dist.toFixed(3) + " m");
      addStat(pick("官方 reward", "Official Reward"), d.official.toFixed(2));
      addStat(
        d.goal ? pick("通关步数", "Steps to Goal") : pick("步数", "Steps"),
        String(d.steps)
      );
      addStat(pick("leaderboard", "Leaderboard"), displayBonus(d));
    }
    const nodemo = document.querySelector("#mvideowrap .nodemo");
    if (nodemo) {
      if (nodemo.dataset.reason === "codec") {
        nodemo.replaceChildren(
          document.createTextNode(
            pick(
              "当前浏览器缺少 H.264 解码器，请使用 Chrome / Edge / Safari 播放，或 ",
              "Current browser lacks H.264 decoding — open in Chrome/Edge/Safari, or "
            )
          )
        );
        const link = el("a", null, pick("下载 MP4 回放", "download MP4 demo"));
        link.href = "demos/" + d.code + ".mp4";
        link.style.color = "var(--cyan)";
        link.style.textDecoration = "underline";
        nodemo.appendChild(link);
      } else {
        nodemo.textContent = pick("（该 rollout 暂无 demo）", "(No demo video available for this rollout)");
      }
    }
  }

  function openDemo(code) {
    const d = byId[code];
    if (!d) return;
    _openDemoCode = code;
    populateDemoMeta(d);

    const wrap = document.getElementById("mvideowrap");
    if (wrap) {
      wrap.replaceChildren();
      const vid = document.createElement("video");
      vid.src = "demos/" + d.code + ".mp4";
      vid.autoplay = true;
      vid.muted = true;
      vid.loop = true;
      vid.controls = true;
      vid.playsInline = true;
      vid.addEventListener("error", function () {
        const lacksH264 = vid.canPlayType && vid.canPlayType('video/mp4; codecs="avc1.42E01E"') === "";
        const box = el("div", "nodemo");
        box.dataset.reason = lacksH264 ? "codec" : "missing";
        wrap.replaceChildren(box);
        populateDemoMeta(d);
      });
      wrap.appendChild(vid);
    }
    const modal = document.getElementById("modal");
    if (modal) modal.classList.add("show");
  }

  function closeDemo() {
    _openDemoCode = null;
    const modal = document.getElementById("modal");
    if (modal) modal.classList.remove("show");
    const wrap = document.getElementById("mvideowrap");
    if (wrap) wrap.replaceChildren();
  }

  function rerenderForLang() {
    renderStats();
    renderPodium();
    renderBoard(_boardAnimatedOnce);
    if (_openDemoCode) {
      const modal = document.getElementById("modal");
      const d = byId[_openDemoCode];
      if (modal && modal.classList.contains("show") && d) {
        populateDemoMeta(d);
      }
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    const modal = document.getElementById("modal");
    const mx = document.getElementById("mx");
    if (modal) {
      modal.addEventListener("click", function (ev) {
        if (ev.target === modal) closeDemo();
      });
    }
    if (mx) mx.addEventListener("click", closeDemo);

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeDemo();
    });

    const sortBtns = Array.from(document.querySelectorAll("[data-sort]"));
    sortBtns.forEach(function (b) {
      b.addEventListener("click", function () {
        sortBtns.forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on");
        sortKey = b.dataset.sort;
        renderBoard(false);
      });
    });

    if (window.SiteI18n) {
      window.SiteI18n.onChange(rerenderForLang);
    }

    renderStats();
    renderPodium();
    renderBoard(false);
  });
})();
