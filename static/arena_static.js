"use strict";
(function () {
  let _latestFeed = null;
  let _feedFilter = "all";
  let _activePlayer = null;
  const _rowDataByAlias = new Map();

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function fmt(x, n) {
    return Number(x).toFixed(n);
  }

  function tierOf(rank) {
    return rank === 1 ? "gold" : rank === 2 ? "silver" : rank === 3 ? "bronze" : "";
  }

  function renderVoxel(body, cellPx) {
    if (window.EvoReplay && typeof window.EvoReplay.renderVoxelThumb === "function") {
      return window.EvoReplay.renderVoxelThumb(body, { cellPx: cellPx || 7 });
    }
    return el("span", "vox-hidden", "?");
  }

  function closeStaticReplayModal() {
    if (_activePlayer) {
      _activePlayer.destroy();
      _activePlayer = null;
    }
    const modal = document.getElementById("replay-modal");
    if (modal) modal.classList.remove("show");
  }

  async function openStaticReplay(seriesId, titleHint) {
    const modal = document.getElementById("replay-modal");
    const host = document.getElementById("replay-host");
    const title = document.getElementById("replay-title");
    const sub = document.getElementById("replay-sub");
    if (!modal || !host) return;

    if (_activePlayer) {
      _activePlayer.destroy();
      _activePlayer = null;
    }
    title.textContent = titleHint || ("对局回放 · " + seriesId);
    sub.textContent = "加载 60fps 物理轨迹中...";
    host.replaceChildren(el("div", "empty-box", "Loading ReplayV1..."));
    modal.classList.add("show");

    try {
      const url = "./data/replays/" + encodeURIComponent(seriesId) + ".json";
      const r = await fetch(url);
      if (!r.ok) {
        sub.textContent = "加载失败 (" + r.status + ")";
        host.replaceChildren(el("div", "empty-box", "未找到该对局的静态回放文件。"));
        return;
      }
      const data = await r.json();
      title.textContent = (data.a_alias || "A") + "  vs  " + (data.b_alias || "B");
      sub.textContent = "series " + seriesId + " · " + (data.rules_id || "sumo-arena-v1") + " · 60fps Canvas Replay";
      if (window.EvoReplay && typeof window.EvoReplay.mountReplayPlayer === "function") {
        _activePlayer = window.EvoReplay.mountReplayPlayer(host, data);
      } else {
        host.replaceChildren(el("div", "empty-box", "Canvas 回放模块未加载。"));
      }
    } catch (err) {
      sub.textContent = "加载异常";
      host.replaceChildren(el("div", "empty-box", "加载回放失败，请确认通过 HTTP 静态服务访问本站。"));
    }
  }

  function formatDelta(elo) {
    const d = Math.round(Number(elo) - 1500);
    return d > 0 ? ("+" + d) : String(d);
  }

  function eloBarRange(official) {
    let maxDev = 64;
    for (let i = 0; i < official.length; i++) {
      const dev = Math.abs(Number(official[i].elo || 1500) - 1500);
      if (dev > maxDev) maxDev = dev;
    }
    return maxDev * 1.1;
  }

  function buildEloBar(elo, maxDev) {
    const track = el("div", "elo-track");
    track.appendChild(el("div", "elo-center-tick"));
    const dev = Number(elo) - 1500;
    const halfPct = Math.min(48, (Math.abs(dev) / Math.max(1, maxDev)) * 48);
    const fill = el("div", "elo-fill " + (dev >= 0 ? "pos" : "neg"));
    if (dev >= 0) {
      fill.style.left = "50%";
      fill.style.width = Math.max(2, halfPct) + "%";
    } else {
      const w = Math.max(2, halfPct);
      fill.style.left = (50 - w) + "%";
      fill.style.width = w + "%";
    }
    track.appendChild(fill);
    return track;
  }

  function statCard(value, label) {
    const c = el("div", "stat");
    c.appendChild(el("b", null, value));
    c.appendChild(el("span", null, label));
    return c;
  }

  function renderHeaderMeta(data) {
    const ph = document.getElementById("phase-pill");
    const phase = data.phase || data.state || "open";
    if (ph) {
      ph.className = "phase-pill phase-" + phase;
      ph.textContent = "PILOT SNAPSHOT · " + String(phase).toUpperCase();
    }
    const vis = document.getElementById("vis-pills");
    if (vis) {
      vis.replaceChildren();
      vis.appendChild(el("span", "meta-pill", data.reveal_bodies ? "形态：公开" : "形态：隐藏"));
      vis.appendChild(el("span", "meta-pill", data.live_spectate ? "回放：全量开放" : "回放：受限"));
      vis.appendChild(el("span", "meta-pill", "rules: " + (data.rules_id || "sumo-arena-v1")));
    }
  }

  function renderStats(data) {
    const host = document.getElementById("stats");
    if (!host) return;
    const s = data.stats || {};
    host.replaceChildren();
    host.appendChild(statCard(String(s.players || 0), "Pilot Bots"));
    host.appendChild(statCard(String(s.ranked || 0), "Official"));
    host.appendChild(statCard(s.ranked > 0 ? fmt(s.top_elo || 1500, 0) : "—", "Top Elo"));
    const replayCount = s.total_replays != null ? s.total_replays : (s.total_series || 0);
    host.appendChild(statCard(String(replayCount), "Paired Replays"));
  }

  function renderPodium(official) {
    const host = document.getElementById("podium");
    if (!host) return;
    host.replaceChildren();
    const top = official.slice(0, 3);
    if (!top.length) return;
    const visual = [1, 0, 2];
    const cls = { 0: "first", 1: "second", 2: "third" };
    const label = { 0: "冠军", 1: "亚军", 2: "季军" };
    visual.forEach(function (idx) {
      const d = top[idx];
      if (!d) return;
      const pod = el("div", "pod " + cls[idx]);
      pod.dataset.alias = d.alias;
      pod.appendChild(el("div", "glow"));
      pod.appendChild(el("div", "medal", "#" + d.rank + " " + label[idx]));
      const media = el("div", "podvid");
      media.appendChild(renderVoxel(d.body, 11));
      pod.appendChild(media);
      pod.appendChild(el("div", "who", d.alias));
      pod.appendChild(el("div", "id", "W " + d.wins + " · D " + d.draws + " · L " + d.losses));
      pod.appendChild(el("div", "big", fmt(d.elo, 0)));
      const gTxt = d.gauntlet_score != null ? ("Gauntlet " + fmt(d.gauntlet_score, 2) + "/3.0") : "";
      pod.appendChild(el("div", "meta", "peers " + d.peers + "/" + d.target + (gTxt ? (" · " + gTxt) : "")));
      pod.addEventListener("click", function () {
        const latest = _rowDataByAlias.get(pod.dataset.alias);
        if (latest) openPlayerModal(latest);
      });
      host.appendChild(pod);
    });
  }

  function renderBoard(official) {
    const host = document.getElementById("board");
    if (!host) return;
    host.replaceChildren();
    if (!official.length) {
      host.appendChild(el("div", "empty-box", "暂无正式登榜智能体。"));
      return;
    }
    const maxDev = eloBarRange(official);
    official.forEach(function (d) {
      const row = el("div", "row " + tierOf(d.rank));
      row.dataset.alias = d.alias;
      row.appendChild(el("div", "rk", "#" + d.rank));

      const vox = el("div", "vox-slot");
      vox.appendChild(renderVoxel(d.body, 7));
      row.appendChild(vox);

      const who = el("div", "who2");
      const nmLine = el("div", "nm-line");
      nmLine.appendChild(el("span", "nm", d.alias));
      if (d.gauntlet_score != null) {
        nmLine.appendChild(el("span", "pill-gauntlet", "G " + fmt(d.gauntlet_score, 2) + "/3"));
      }
      who.appendChild(nmLine);
      who.appendChild(
        el("div", "sid", "W" + d.wins + "-D" + d.draws + "-L" + d.losses + " · " + d.peers + "/" + d.target + " peers")
      );
      row.appendChild(who);

      const lane = el("div", "lane");
      lane.appendChild(buildEloBar(d.elo, maxDev));
      row.appendChild(lane);

      const end = el("div", "endcol");
      end.appendChild(el("div", "sc", fmt(d.elo, 0)));
      const deltaVal = Math.round(Number(d.elo) - 1500);
      const dCls = deltaVal > 0 ? "delta pos" : deltaVal < 0 ? "delta neg" : "delta";
      end.appendChild(el("div", dCls, formatDelta(d.elo) + " Elo"));
      row.appendChild(end);

      row.addEventListener("click", function () {
        const latest = _rowDataByAlias.get(row.dataset.alias);
        if (latest) openPlayerModal(latest);
      });
      host.appendChild(row);
    });
  }

  function renderCalibrating(cal) {
    const host = document.getElementById("calibrating");
    if (!host) return;
    host.replaceChildren();
    if (!cal.length) {
      host.appendChild(el("div", "empty-box", "全部试点智能体均已完成 3/3 全交叉定级，定级区为空。"));
      return;
    }
    cal.forEach(function (d) {
      const row = el("div", "row");
      row.dataset.alias = d.alias;
      row.appendChild(el("div", "rk", "·"));
      const vox = el("div", "vox-slot");
      vox.appendChild(renderVoxel(d.body, 7));
      row.appendChild(vox);

      const who = el("div", "who2");
      const nmLine = el("div", "nm-line");
      nmLine.appendChild(el("span", "nm", d.alias));
      if (d.gauntlet_score != null) {
        nmLine.appendChild(el("span", "pill-gauntlet", "G " + fmt(d.gauntlet_score, 2) + "/3"));
      }
      who.appendChild(nmLine);
      who.appendChild(el("div", "sid", "定级中 · 已完赛 " + d.peers + " / " + d.target + " 位对手"));
      row.appendChild(who);

      const lane = el("div", "lane");
      const track = el("div", "elo-track");
      const pct = d.target > 0 ? Math.min(100, Math.round((d.peers / d.target) * 100)) : 8;
      const fill = el("div", "elo-fill cal");
      fill.style.left = "0%";
      fill.style.width = Math.max(4, pct) + "%";
      track.appendChild(fill);
      lane.appendChild(track);
      row.appendChild(lane);

      const end = el("div", "endcol");
      end.appendChild(el("span", "badge cal", "Calibrating"));
      row.appendChild(end);

      row.addEventListener("click", function () {
        const latest = _rowDataByAlias.get(row.dataset.alias);
        if (latest) openPlayerModal(latest);
      });
      host.appendChild(row);
    });
  }

  function renderFeedFilters(allSeries) {
    const host = document.getElementById("feed-filters");
    if (!host) return;
    host.replaceChildren();
    const nAll = allSeries.length;
    const nPvp = allSeries.filter(function (x) { return x.kind_pair !== "gauntlet"; }).length;
    const nGau = allSeries.filter(function (x) { return x.kind_pair === "gauntlet"; }).length;
    const defs = [
      { key: "all", label: "全部 (" + nAll + ")" },
      { key: "student", label: "PVP 对抗 (" + nPvp + ")" },
      { key: "gauntlet", label: "GAUNTLET 基线 (" + nGau + ")" },
    ];
    defs.forEach(function (def) {
      const b = el("button", "filter-btn" + (_feedFilter === def.key ? " active" : ""), def.label);
      b.type = "button";
      b.addEventListener("click", function () {
        _feedFilter = def.key;
        renderFeed(_latestFeed);
      });
      host.appendChild(b);
    });
  }

  function renderFeed(feedData) {
    const host = document.getElementById("feed-list");
    if (!host) return;
    const allList = (feedData && feedData.recent_series) || [];
    renderFeedFilters(allList);

    const feedTabBtn = document.querySelector('.tab-btn[data-tab="tab-feed"]');
    if (feedTabBtn && allList.length > 0) {
      feedTabBtn.textContent = "实时战报流 (" + allList.length + ")";
    }

    const list = allList.filter(function (item) {
      if (_feedFilter === "all") return true;
      if (_feedFilter === "gauntlet") return item.kind_pair === "gauntlet";
      return item.kind_pair !== "gauntlet";
    });

    host.replaceChildren();
    if (!list.length) {
      host.appendChild(el("div", "empty-box", "当前筛选条件下暂无对局记录。"));
      return;
    }
    list.forEach(function (item) {
      const row = el("div", "feed-row");
      const isG = item.kind_pair === "gauntlet";
      row.appendChild(el("span", "badge " + (isG ? "gauntlet" : "pvp"), isG ? "GAUNTLET" : "PVP"));

      const pair = el("div", "feed-pair");
      pair.appendChild(el("span", "ca", item.a_alias));
      pair.appendChild(el("span", "vs", "vs"));
      pair.appendChild(el("span", "cb", item.b_alias));
      row.appendChild(pair);

      const pA = Number(item.points4_a);
      const pB = 4 - pA;
      row.appendChild(el("div", "feed-score", pA + " : " + pB));

      const legs = el("div", "feed-legs");
      const l1 = item.leg1 || {};
      const l2 = item.leg2 || {};
      legs.appendChild(
        el("div", null, "L1: " + (l1.winner || "-") + " · " + (l1.reason || "-") + " (" + (l1.steps || 0) + "s)")
      );
      legs.appendChild(
        el("div", null, "L2: " + (l2.winner || "-") + " · " + (l2.reason || "-") + " (" + (l2.steps || 0) + "s)")
      );
      row.appendChild(legs);

      const act = el("div", "feed-act");
      if (item.has_replay) {
        const btn = el("button", "btn btn-ghost btn-sm", "▶ 回放");
        btn.type = "button";
        btn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          openStaticReplay(item.id, item.a_alias + " vs " + item.b_alias);
        });
        act.appendChild(btn);
      } else {
        act.appendChild(el("span", "badge", "无回放"));
      }
      row.appendChild(act);

      if (item.has_replay) {
        row.addEventListener("click", function () {
          openStaticReplay(item.id, item.a_alias + " vs " + item.b_alias);
        });
      }
      host.appendChild(row);
    });
  }

  function renderMatrix(feedData) {
    const host = document.getElementById("matrix-wrap");
    if (!host) return;
    host.replaceChildren();
    const mat = feedData && feedData.h2h_matrix;
    const aliases = (mat && mat.aliases) || [];
    const cells = (mat && mat.cells) || [];
    if (aliases.length < 2) {
      host.appendChild(el("div", "empty-box", "至少需要 2 名活跃选手才可显示 H2H 胜负矩阵。"));
      return;
    }
    const tbl = el("table", "h2h");
    const thead = document.createElement("thead");
    const htr = document.createElement("tr");
    htr.appendChild(el("th", null, "行 \ 列"));
    aliases.forEach(function (al) {
      htr.appendChild(el("th", null, al));
    });
    thead.appendChild(htr);
    tbl.appendChild(thead);

    const tbody = document.createElement("tbody");
    aliases.forEach(function (rowAlias, i) {
      const tr = document.createElement("tr");
      tr.appendChild(el("th", "row-hdr", rowAlias));
      aliases.forEach(function (colAlias, j) {
        if (i === j) {
          tr.appendChild(el("td", "diag", "—"));
          return;
        }
        const cell = cells[i] && cells[i][j];
        if (!cell) {
          tr.appendChild(el("td", "empty", "·"));
          return;
        }
        const p4 = Number(cell.points4);
        const td = el("td", "cell-play p4-" + p4, p4 + "-" + (4 - p4));
        td.dataset.seriesId = cell.series_id;
        td.dataset.pair = rowAlias + " vs " + colAlias;
        td.title = rowAlias + " vs " + colAlias + " (" + p4 + ":" + (4 - p4) + ") · 点击观看 60fps 回放";
        td.addEventListener("click", function () {
          openStaticReplay(cell.series_id, rowAlias + " vs " + colAlias);
        });
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    host.appendChild(tbl);
  }

  function openPlayerModal(d) {
    const modal = document.getElementById("modal");
    if (!modal) return;
    document.getElementById("mname").textContent =
      (d.rank != null ? ("#" + d.rank + "  ") : "") + d.alias;
    document.getElementById("msub").textContent =
      d.rank != null ? "Official · elo-batch-v1" : "Calibrating · 定级中";

    const mvox = document.getElementById("mvox");
    if (mvox) mvox.replaceChildren(renderVoxel(d.body, 22));

    const cs = document.getElementById("mstats");
    cs.replaceChildren();
    function add(lab, val) {
      const s = el("span");
      s.appendChild(document.createTextNode(lab + " "));
      s.appendChild(el("b", null, val));
      cs.appendChild(s);
    }
    add("Elo", d.elo != null ? fmt(d.elo, 1) : "定级中");
    add("Peers", d.peers + "/" + d.target);
    if (d.wins != null) add("W-D-L", d.wins + "-" + d.draws + "-" + d.losses);
    if (d.gauntlet_score != null) add("Gauntlet", fmt(d.gauntlet_score, 2) + "/3.0");

    const pm = document.getElementById("mmatches");
    if (pm) {
      pm.replaceChildren();
      const series = (_latestFeed && _latestFeed.recent_series) || [];
      const mine = series.filter(function (s) {
        return s.a_alias === d.alias || s.b_alias === d.alias;
      }).slice(0, 8);
      if (mine.length) {
        pm.appendChild(el("h4", null, "最近真实物理对战（点击观看 60fps 回放）"));
        mine.forEach(function (s) {
          const item = el("div", "pm-item");
          const pA = Number(s.points4_a);
          const tag = s.kind_pair === "gauntlet" ? "[Gauntlet] " : "[PvP] ";
          item.appendChild(
            el("span", null, tag + s.a_alias + " vs " + s.b_alias + "  (" + pA + ":" + (4 - pA) + ")")
          );
          if (s.has_replay) {
            const btn = el("button", "btn btn-ghost btn-sm", "▶ 回放");
            btn.type = "button";
            btn.addEventListener("click", function () {
              closePlayerModal();
              openStaticReplay(s.id, s.a_alias + " vs " + s.b_alias);
            });
            item.appendChild(btn);
          }
          pm.appendChild(item);
        });
      }
    }
    modal.classList.add("show");
  }

  function closePlayerModal() {
    const m = document.getElementById("modal");
    if (m) m.classList.remove("show");
  }

  async function loadStaticData() {
    try {
      const [boardResp, feedResp] = await Promise.all([
        fetch("./data/board.json"),
        fetch("./data/arena_feed.json"),
      ]);
      if (!boardResp.ok || !feedResp.ok) {
        const host = document.getElementById("board");
        if (host) host.replaceChildren(el("div", "empty-box", "静态数据加载失败，请检查 data/*.json。"));
        return;
      }
      const boardData = await boardResp.json();
      const feedData = await feedResp.json();
      _latestFeed = feedData;

      _rowDataByAlias.clear();
      (boardData.official || []).forEach(function (r) { _rowDataByAlias.set(r.alias, r); });
      (boardData.calibrating || []).forEach(function (r) { _rowDataByAlias.set(r.alias, r); });

      renderHeaderMeta(boardData);
      renderStats(boardData);
      renderPodium(boardData.official || []);
      renderBoard(boardData.official || []);
      renderCalibrating(boardData.calibrating || []);
      renderFeed(feedData);
      renderMatrix(feedData);
    } catch (err) {
      const host = document.getElementById("board");
      if (host) host.replaceChildren(el("div", "empty-box", "加载静态快照失败。"));
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    // Ensure EvoReplay modal entry points always route to static JSON files
    if (window.EvoReplay) {
      window.EvoReplay.openReplayModal = openStaticReplay;
      window.EvoReplay.closeReplayModal = closeStaticReplayModal;
    }

    const modal = document.getElementById("modal");
    const mx = document.getElementById("mx");
    if (modal) {
      modal.addEventListener("click", function (e) {
        if (e.target && e.target.id === "modal") closePlayerModal();
      });
    }
    if (mx) mx.addEventListener("click", closePlayerModal);

    const rmodal = document.getElementById("replay-modal");
    const rx = document.getElementById("replay-x");
    if (rmodal) {
      rmodal.addEventListener("click", function (e) {
        if (e.target && e.target.id === "replay-modal") closeStaticReplayModal();
      });
    }
    if (rx) rx.addEventListener("click", closeStaticReplayModal);

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        closePlayerModal();
        closeStaticReplayModal();
      }
    });

    const tabBtns = Array.from(document.querySelectorAll(".tab-btn"));
    const tabPanes = Array.from(document.querySelectorAll(".tab-pane"));
    tabBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        const target = btn.dataset.tab;
        tabBtns.forEach(function (b) {
          const on = b === btn;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", on ? "true" : "false");
        });
        tabPanes.forEach(function (p) {
          p.classList.toggle("active", p.id === target);
        });
      });
    });

    loadStaticData();
  });
})();
