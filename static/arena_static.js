"use strict";
(function () {
  let _latestBoard = null;
  let _latestFeed = null;
  let _feedFilter = "all";
  let _activePlayer = null;
  let _openPlayerAlias = null;
  let _openReplayMeta = null;
  const _rowDataByAlias = new Map();

  function pick(zh, en) {
    return window.SiteI18n ? window.SiteI18n.pick(zh, en) : zh;
  }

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
    _openReplayMeta = null;
    const modal = document.getElementById("replay-modal");
    if (modal) modal.classList.remove("show");
  }

  function refreshReplayHeaderI18n() {
    const modal = document.getElementById("replay-modal");
    if (!modal || !modal.classList.contains("show") || !_openReplayMeta) return;
    const title = document.getElementById("replay-title");
    const sub = document.getElementById("replay-sub");
    if (title) {
      if (_openReplayMeta.loaded) {
        title.textContent = (_openReplayMeta.aAlias || "A") + "  vs  " + (_openReplayMeta.bAlias || "B");
      } else {
        title.textContent = _openReplayMeta.titleHint || (pick("对局回放 · ", "Match Replay · ") + _openReplayMeta.seriesId);
      }
    }
    if (sub) {
      if (_openReplayMeta.loaded) {
        const archSuffix = _openReplayMeta.isCurrent === false
          ? pick(" · 历史已覆盖版本（未计入当前榜）", " · Archived pre-override version (excluded from current board)")
          : "";
        sub.textContent =
          "series " + _openReplayMeta.seriesId + " · " +
          (_openReplayMeta.rulesId || "sumo-arena-v1") +
          pick(" · 60fps 物理画布回放", " · 60fps Canvas Replay") +
          archSuffix;
      } else if (_openReplayMeta.status === "loading") {
        sub.textContent = pick("加载 60fps 物理轨迹中...", "Loading 60fps physics trajectory...");
      } else if (_openReplayMeta.status === "http_error") {
        sub.textContent = pick("加载失败 (", "Load failed (") + _openReplayMeta.httpStatus + ")";
      } else if (_openReplayMeta.status === "error") {
        sub.textContent = pick("加载异常", "Load error");
      }
    }
  }

  async function openStaticReplay(seriesId, titleHint, isCurrent) {
    const modal = document.getElementById("replay-modal");
    const host = document.getElementById("replay-host");
    const title = document.getElementById("replay-title");
    const sub = document.getElementById("replay-sub");
    if (!modal || !host) return;

    if (_activePlayer) {
      _activePlayer.destroy();
      _activePlayer = null;
    }
    _openReplayMeta = {
      seriesId: seriesId,
      titleHint: titleHint || "",
      isCurrent: isCurrent !== false,
      loaded: false,
      status: "loading",
    };
    refreshReplayHeaderI18n();
    host.replaceChildren(el("div", "empty-box", pick("正在加载 ReplayV1...", "Loading ReplayV1...")));
    modal.classList.add("show");

    try {
      const url = "./data/replays/" + encodeURIComponent(seriesId) + ".json";
      const r = await fetch(url);
      if (!r.ok) {
        _openReplayMeta.status = "http_error";
        _openReplayMeta.httpStatus = r.status;
        refreshReplayHeaderI18n();
        host.replaceChildren(
          el("div", "empty-box", pick("未找到该对局的静态回放文件。", "Static replay file not found for this series."))
        );
        return;
      }
      const data = await r.json();
      _openReplayMeta.loaded = true;
      _openReplayMeta.status = "ready";
      _openReplayMeta.aAlias = data.a_alias || "A";
      _openReplayMeta.bAlias = data.b_alias || "B";
      _openReplayMeta.rulesId = data.rules_id || "sumo-arena-v1";
      refreshReplayHeaderI18n();
      if (window.EvoReplay && typeof window.EvoReplay.mountReplayPlayer === "function") {
        _activePlayer = window.EvoReplay.mountReplayPlayer(host, data);
      } else {
        host.replaceChildren(
          el("div", "empty-box", pick("Canvas 回放模块未加载。", "Canvas replay module failed to load."))
        );
      }
    } catch (err) {
      _openReplayMeta.status = "error";
      refreshReplayHeaderI18n();
      host.replaceChildren(
        el(
          "div",
          "empty-box",
          pick(
            "加载回放失败，请确认通过 HTTP 静态服务访问本站。",
            "Failed to load replay. Please serve this static site over HTTP."
          )
        )
      );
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
      vis.appendChild(
        el(
          "span",
          "meta-pill",
          data.reveal_bodies ? pick("形态：公开", "Morphology: Public") : pick("形态：隐藏", "Morphology: Hidden")
        )
      );
      vis.appendChild(
        el(
          "span",
          "meta-pill",
          data.live_spectate ? pick("回放：全量开放", "Replays: Open") : pick("回放：受限", "Replays: Restricted")
        )
      );
      vis.appendChild(el("span", "meta-pill", "rules: " + (data.rules_id || "sumo-arena-v1")));
    }
  }

  function renderStats(data) {
    const host = document.getElementById("stats");
    if (!host) return;
    const s = data.stats || {};
    host.replaceChildren();
    host.appendChild(statCard(String(s.players || 0), pick("试点智能体", "Pilot Bots")));
    host.appendChild(statCard(String(s.ranked || 0), pick("正式登榜", "Official")));
    host.appendChild(statCard(s.ranked > 0 ? fmt(s.top_elo || 1500, 0) : "—", pick("最高 Elo", "Top Elo")));
    const replayCount = s.total_replays != null ? s.total_replays : (s.total_series || 0);
    host.appendChild(statCard(String(replayCount), pick("已采集回放", "Collected Replays")));
  }

  function renderPodium(official) {
    const host = document.getElementById("podium");
    if (!host) return;
    host.replaceChildren();
    const top = official.slice(0, 3);
    if (!top.length) return;
    const visual = [1, 0, 2];
    const cls = { 0: "first", 1: "second", 2: "third" };
    const label = {
      0: pick("冠军", "Champion"),
      1: pick("亚军", "Runner-Up"),
      2: pick("季军", "3rd Place"),
    };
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
      host.appendChild(el("div", "empty-box", pick("暂无正式登榜智能体。", "No officially ranked agents yet.")));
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
      host.appendChild(
        el(
          "div",
          "empty-box",
          pick(
            "全部试点智能体均已完成 3/3 全交叉定级，定级区为空。",
            "All pilot agents have completed 3/3 round-robin calibration; none calibrating."
          )
        )
      );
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
      who.appendChild(
        el(
          "div",
          "sid",
          pick("定级中 · 已完赛 ", "Calibrating · ") +
            d.peers + " / " + d.target +
            pick(" 位对手", " peers played")
        )
      );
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
      end.appendChild(el("span", "badge cal", pick("定级中", "Calibrating")));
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
    const nCurPvp = allSeries.filter(function (x) { return x.is_current !== false && x.kind_pair !== "gauntlet"; }).length;
    const nCurGau = allSeries.filter(function (x) { return x.is_current !== false && x.kind_pair === "gauntlet"; }).length;
    const nArch = allSeries.filter(function (x) { return x.is_current === false; }).length;
    const defs = [
      { key: "all", label: pick("全部 (", "All (") + nAll + ")" },
      { key: "current_pvp", label: pick("当前榜 PvP (", "Current-Board PvP (") + nCurPvp + ")" },
      { key: "current_gauntlet", label: pick("当前 Gauntlet (", "Current Gauntlet (") + nCurGau + ")" },
      { key: "archived", label: pick("历史已覆盖 (", "Archived / Excluded (") + nArch + ")" },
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

  function formatAliasWithVer(alias, isArchived, ver) {
    const span = el("span");
    span.appendChild(document.createTextNode(alias));
    if (isArchived) {
      const vTxt = ver != null ? ("v" + ver + " ") : "";
      span.appendChild(el("span", "ver-tag", vTxt + pick("历史", "old")));
    }
    return span;
  }

  function renderFeed(feedData) {
    const host = document.getElementById("feed-list");
    if (!host) return;
    const allList = (feedData && feedData.recent_series) || [];
    renderFeedFilters(allList);

    if (allList.length > 0) {
      document.querySelectorAll(".feed-count").forEach(function (node) {
        node.textContent = String(allList.length);
      });
    }

    const list = allList.filter(function (item) {
      if (_feedFilter === "all") return true;
      if (_feedFilter === "archived") return item.is_current === false;
      if (_feedFilter === "current_gauntlet") return item.is_current !== false && item.kind_pair === "gauntlet";
      if (_feedFilter === "current_pvp") return item.is_current !== false && item.kind_pair !== "gauntlet";
      return true;
    });

    host.replaceChildren();
    if (!list.length) {
      host.appendChild(
        el("div", "empty-box", pick("当前筛选条件下暂无对局记录。", "No series found for the current filter."))
      );
      return;
    }
    list.forEach(function (item) {
      const isArch = item.is_current === false;
      const row = el("div", "feed-row" + (isArch ? " archived" : ""));
      const isG = item.kind_pair === "gauntlet";

      const badges = el("div", "feed-badges");
      badges.appendChild(el("span", "badge " + (isG ? "gauntlet" : "pvp"), isG ? "GAUNTLET" : "PVP"));
      if (isArch) {
        badges.appendChild(el("span", "badge arch", pick("历史归档", "ARCHIVED")));
      }
      row.appendChild(badges);

      const pair = el("div", "feed-pair");
      const aNode = formatAliasWithVer(item.a_alias, Boolean(item.a_archived), item.a_version);
      aNode.className = "ca";
      const bNode = formatAliasWithVer(item.b_alias, Boolean(item.b_archived), item.b_version);
      bNode.className = "cb";
      pair.appendChild(aNode);
      pair.appendChild(el("span", "vs", "vs"));
      pair.appendChild(bNode);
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
      if (isArch) {
        legs.appendChild(
          el("div", "arch-note", pick("未计入当前榜（已覆盖历史版本）", "Excluded from current board (superseded)"))
        );
      }
      row.appendChild(legs);

      const act = el("div", "feed-act");
      if (item.has_replay) {
        const btn = el("button", "btn btn-ghost btn-sm", pick("▶ 回放", "▶ Replay"));
        btn.type = "button";
        btn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          openStaticReplay(item.id, item.a_alias + " vs " + item.b_alias, !isArch);
        });
        act.appendChild(btn);
      } else {
        act.appendChild(el("span", "badge", pick("无回放", "No Replay")));
      }
      row.appendChild(act);

      if (item.has_replay) {
        row.addEventListener("click", function () {
          openStaticReplay(item.id, item.a_alias + " vs " + item.b_alias, !isArch);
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
      host.appendChild(
        el(
          "div",
          "empty-box",
          pick("至少需要 2 名活跃选手才可显示 H2H 胜负矩阵。", "At least 2 active players are required for the H2H matrix.")
        )
      );
      return;
    }
    const tbl = el("table", "h2h");
    const thead = document.createElement("thead");
    const htr = document.createElement("tr");
    htr.appendChild(el("th", null, pick("行 \\ 列", "Row \\ Col")));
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
        td.title =
          rowAlias + " vs " + colAlias + " (" + p4 + ":" + (4 - p4) + ")" +
          pick(" · 点击观看 60fps 回放", " · Click to watch 60fps replay");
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

  function populatePlayerModal(d) {
    document.getElementById("mname").textContent =
      (d.rank != null ? ("#" + d.rank + "  ") : "") + d.alias;
    document.getElementById("msub").textContent =
      d.rank != null ? "Official · elo-batch-v1" : pick("Calibrating · 定级中", "Calibrating");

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
    add("Elo", d.elo != null ? fmt(d.elo, 1) : pick("定级中", "Calibrating"));
    add("Peers", d.peers + "/" + d.target);
    if (d.wins != null) add("W-D-L", d.wins + "-" + d.draws + "-" + d.losses);
    if (d.gauntlet_score != null) add("Gauntlet", fmt(d.gauntlet_score, 2) + "/3.0");

    const pm = document.getElementById("mmatches");
    if (pm) {
      pm.replaceChildren();
      const series = (_latestFeed && _latestFeed.recent_series) || [];
      const mine = series.filter(function (s) {
        return s.a_alias === d.alias || s.b_alias === d.alias;
      }).sort(function (x, y) {
        const xc = x.is_current === false ? 1 : 0;
        const yc = y.is_current === false ? 1 : 0;
        return xc - yc;
      }).slice(0, 10);
      if (mine.length) {
        pm.appendChild(
          el(
            "h4",
            null,
            pick("相关物理对战回放（当前版本优先；历史归档不计入当前榜）", "Physics Match Replays (Current First; Archived Excluded from Current Board)")
          )
        );
        mine.forEach(function (s) {
          const isArch = s.is_current === false;
          const item = el("div", "pm-item" + (isArch ? " archived" : ""));
          const pA = Number(s.points4_a);
          const tag = s.kind_pair === "gauntlet" ? "[Gauntlet] " : "[PvP] ";
          const archTag = isArch ? pick("[历史归档·不计当前榜] ", "[Archived·Excluded] ") : "";
          const aDisp = s.a_alias + (s.a_archived && s.a_version != null ? ("(v" + s.a_version + ")") : "");
          const bDisp = s.b_alias + (s.b_archived && s.b_version != null ? ("(v" + s.b_version + ")") : "");
          item.appendChild(
            el("span", null, archTag + tag + aDisp + " vs " + bDisp + "  (" + pA + ":" + (4 - pA) + ")")
          );
          if (s.has_replay) {
            const btn = el("button", "btn btn-ghost btn-sm", pick("▶ 回放", "▶ Replay"));
            btn.type = "button";
            btn.addEventListener("click", function () {
              closePlayerModal();
              openStaticReplay(s.id, s.a_alias + " vs " + s.b_alias, !isArch);
            });
            item.appendChild(btn);
          }
          pm.appendChild(item);
        });
      }
    }
  }

  function openPlayerModal(d) {
    const modal = document.getElementById("modal");
    if (!modal) return;
    _openPlayerAlias = d.alias;
    populatePlayerModal(d);
    modal.classList.add("show");
  }

  function closePlayerModal() {
    _openPlayerAlias = null;
    const m = document.getElementById("modal");
    if (m) m.classList.remove("show");
  }

  function renderAllDynamic() {
    if (_latestBoard) {
      renderHeaderMeta(_latestBoard);
      renderStats(_latestBoard);
      renderPodium(_latestBoard.official || []);
      renderBoard(_latestBoard.official || []);
      renderCalibrating(_latestBoard.calibrating || []);
    }
    if (_latestFeed) {
      renderFeed(_latestFeed);
      renderMatrix(_latestFeed);
    }
    // Preserve open Player modal in place
    if (_openPlayerAlias) {
      const m = document.getElementById("modal");
      const latest = _rowDataByAlias.get(_openPlayerAlias);
      if (m && m.classList.contains("show") && latest) {
        populatePlayerModal(latest);
      }
    }
    // Preserve open Replay modal and live Canvas playback state in place
    const rmodal = document.getElementById("replay-modal");
    if (rmodal && rmodal.classList.contains("show")) {
      refreshReplayHeaderI18n();
      if (_activePlayer && typeof _activePlayer.refreshI18n === "function") {
        _activePlayer.refreshI18n();
      }
    }
  }

  async function loadStaticData() {
    try {
      const [boardResp, feedResp] = await Promise.all([
        fetch("./data/board.json"),
        fetch("./data/arena_feed.json"),
      ]);
      if (!boardResp.ok || !feedResp.ok) {
        const host = document.getElementById("board");
        if (host) {
          host.replaceChildren(
            el("div", "empty-box", pick("静态数据加载失败，请检查 data/*.json。", "Failed to load static data. Check data/*.json."))
          );
        }
        return;
      }
      const boardData = await boardResp.json();
      const feedData = await feedResp.json();
      _latestBoard = boardData;
      _latestFeed = feedData;

      _rowDataByAlias.clear();
      (boardData.official || []).forEach(function (r) { _rowDataByAlias.set(r.alias, r); });
      (boardData.calibrating || []).forEach(function (r) { _rowDataByAlias.set(r.alias, r); });

      renderAllDynamic();
    } catch (err) {
      const host = document.getElementById("board");
      if (host) {
        host.replaceChildren(
          el("div", "empty-box", pick("加载静态快照失败。", "Failed to load static snapshot."))
        );
      }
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

    if (window.SiteI18n) {
      window.SiteI18n.onChange(renderAllDynamic);
    }

    loadStaticData();
  });
})();
