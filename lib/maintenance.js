const GC_RETRY_BACKOFF_MS = 18e5;
const GC_TIMEOUT_MS = 18e5;
function selectOverLimitVictims(snapshots, limit) {
  if (!limit || limit <= 0) return /* @__PURE__ */ new Map();
  const byRoot = /* @__PURE__ */ new Map();
  for (const [id, s] of snapshots.entries()) {
    if (!s || !s.root) continue;
    const list = byRoot.get(s.root);
    if (list) list.push({ id, time: s.time });
    else byRoot.set(s.root, [{ id, time: s.time }]);
  }
  const victims = /* @__PURE__ */ new Map();
  for (const [root, list] of byRoot) {
    if (list.length <= limit) continue;
    const excess = list.length - limit;
    list.sort((a, b) => (a.time || 0) - (b.time || 0));
    victims.set(root, list.slice(0, excess));
  }
  return victims;
}
function selectExpiredVictims(snapshots, retentionDays, now) {
  if (!retentionDays || retentionDays <= 0) return /* @__PURE__ */ new Map();
  const cutoff = (typeof now === "number" ? now : Date.now()) - retentionDays * 864e5;
  const byRoot = /* @__PURE__ */ new Map();
  for (const [id, s] of snapshots.entries()) {
    if (!s || !s.root) continue;
    if (s.time > 0 && s.time >= cutoff) continue;
    if (!byRoot.has(s.root)) byRoot.set(s.root, []);
    byRoot.get(s.root).push({ id, time: s.time });
  }
  return byRoot;
}
function createMaintenance(ctx, rt, snaps, config, deps = {}) {
  const sessions = ctx.sessions;
  const state = rt.state;
  const S = rt.scripts;
  function snapRoots(snap, fallbackRoot) {
    if (!snap) return [fallbackRoot];
    if (Array.isArray(snap.roots) && snap.roots.length) return snap.roots;
    return snap.root ? [snap.root] : [fallbackRoot];
  }
  async function readyStores(groups) {
    const out = [];
    for (const [sroot, ids] of groups) {
      let store = state.stores.get(sroot) || null;
      if (!store) {
        try {
          store = await rt.resolveStore(sroot);
        } catch (error) {
          store = null;
        }
      }
      if (!store || !state.gitExe) return null;
      if (!await snaps.guardStoreFormat(store)) return null;
      out.push({ root: sroot, store, ids });
    }
    return out;
  }
  async function purgeStores(stores, idsToDelete, saveRoots, sessionId) {
    if (!state.gitExe) throw new Error("git \u4E0D\u53EF\u7528");
    for (const s of stores) {
      for (let i = 0; i < s.ids.length; i += 100) {
        await rt.runShell(S.purgeTagsScript(s.store, state.gitExe, s.ids.slice(i, i + 100).map((id) => "snap-" + id)), { timeoutMs: 12e4, stdoutMaxBytes: 4096 });
      }
    }
    for (const id of idsToDelete) state.snapshots.delete(id);
    for (const root of saveRoots) await snaps.saveIndex(root, sessionId);
  }
  async function purgeSession(sessionId) {
    const byRoot = /* @__PURE__ */ new Map();
    for (const [id, s] of state.snapshots.entries()) {
      if (!s || s.sessionId !== sessionId) continue;
      const list = byRoot.get(s.root);
      if (list) list.push(id);
      else byRoot.set(s.root, [id]);
    }
    let purged = 0;
    for (const [root, ids] of byRoot) {
      const storeTags = /* @__PURE__ */ new Map();
      for (const id of ids) {
        for (const sroot of snapRoots(state.snapshots.get(id), root)) {
          const arr = storeTags.get(sroot);
          if (arr) {
            if (arr.indexOf(id) < 0) arr.push(id);
          } else storeTags.set(sroot, [id]);
        }
      }
      const stores = await readyStores(storeTags);
      if (!stores) continue;
      try {
        await purgeStores(stores, ids, stores.map((s) => s.root), sessionId);
        purged += ids.length;
      } catch (error) {
        rt.recordError("recall purge session failed: " + String(error));
      }
    }
    if (purged > 0) console.error("recall purged snapshots of deleted session:", sessionId, purged);
    return purged;
  }
  async function sweepDeletedSessions() {
    const ids = /* @__PURE__ */ new Set();
    for (const s of state.snapshots.values()) {
      if (s && s.sessionId) ids.add(s.sessionId);
    }
    if (!ids.size) return;
    const query = ctx.get("sessionQuery");
    if (!query || typeof query.listSessions !== "function") return;
    let diskIds;
    try {
      diskIds = new Set((await query.listSessions() || []).map((r) => r && r.header && r.header.id).filter((v) => Boolean(v)));
    } catch (error) {
      return;
    }
    for (const id of ids) {
      if (sessions.get(id)) continue;
      if (diskIds.has(id)) continue;
      await purgeSession(id);
    }
  }
  async function enforceLimits() {
    const victimsMap = selectOverLimitVictims(state.snapshots, config.maxSnapshotsPerWorkspace);
    if (!victimsMap.size) return 0;
    let dropped = 0;
    for (const [root, victims] of victimsMap) {
      const storeTags = /* @__PURE__ */ new Map();
      for (const v of victims) {
        for (const sroot of snapRoots(state.snapshots.get(v.id), root)) {
          const arr = storeTags.get(sroot);
          if (arr) {
            if (arr.indexOf(v.id) < 0) arr.push(v.id);
          } else storeTags.set(sroot, [v.id]);
        }
      }
      const stores = await readyStores(storeTags);
      if (!stores) continue;
      try {
        await purgeStores(stores, victims.map((v) => v.id), stores.map((s) => s.root), null);
        dropped += victims.length;
        console.error("recall enforceLimits dropped " + victims.length + " oldest snapshots for: " + root + " (max " + config.maxSnapshotsPerWorkspace + ")");
      } catch (error) {
        rt.recordError("recall enforceLimits failed for " + root + ": " + String(error));
      }
    }
    return dropped;
  }
  async function enforceRetention() {
    const victimsMap = selectExpiredVictims(state.snapshots, config.retentionDays, Date.now());
    if (!victimsMap.size) return 0;
    let dropped = 0;
    for (const [root, victims] of victimsMap) {
      const storeTags = /* @__PURE__ */ new Map();
      for (const v of victims) {
        for (const sroot of snapRoots(state.snapshots.get(v.id), root)) {
          const arr = storeTags.get(sroot);
          if (arr) {
            if (arr.indexOf(v.id) < 0) arr.push(v.id);
          } else storeTags.set(sroot, [v.id]);
        }
      }
      const stores = await readyStores(storeTags);
      if (!stores) continue;
      try {
        await purgeStores(stores, victims.map((v) => v.id), stores.map((s) => s.root), null);
        dropped += victims.length;
        console.error("recall enforceRetention dropped " + victims.length + " expired snapshots for: " + root + " (retention " + config.retentionDays + "d)");
      } catch (error) {
        rt.recordError("recall enforceRetention failed for " + root + ": " + String(error));
      }
    }
    return dropped;
  }
  async function runGc(sessionId, force) {
    const root = await rt.resolveRoot(sessionId);
    if (!root) return false;
    const store = state.stores.get(root);
    if (!store || !state.gitExe) return false;
    const now = Date.now();
    const last = state.gcLastAt.get(store.git) || 0;
    const count = (state.gcCount.get(store.git) || 0) + 1;
    state.gcCount.set(store.git, count);
    if (!force && count < config.gcSnaps && now - last < config.gcHours * 36e5) return false;
    state.gcCount.set(store.git, 0);
    let ok = false;
    try {
      await sweepDeletedSessions();
      await enforceLimits();
      await enforceRetention();
      await rt.runShell(S.gcScript(store, state.gitExe), { timeoutMs: GC_TIMEOUT_MS, stdoutMaxBytes: 4096 });
      ok = true;
    } catch (error) {
      rt.recordError("recall maintenance failed: " + String(error));
    }
    state.gcLastAt.set(store.git, ok ? Date.now() : Date.now() - config.gcHours * 36e5 + GC_RETRY_BACKOFF_MS);
    const extras = [];
    if (state.gitExe && typeof rt.resolveRoots === "function") {
      try {
        for (const r of await rt.resolveRoots(sessionId)) {
          if (!r || r === root) continue;
          const st = state.stores.get(r);
          if (st && st.git && st.git !== store.git) extras.push(st);
        }
      } catch (error) {
      }
    }
    for (const extra of extras) {
      try {
        await rt.runShell(S.gcScript(extra, state.gitExe), { timeoutMs: GC_TIMEOUT_MS, stdoutMaxBytes: 4096 });
        state.gcLastAt.set(extra.git, Date.now());
      } catch (error) {
        rt.recordError("recall gc failed for " + extra.git + ": " + String(error));
        state.gcLastAt.set(extra.git, Date.now() - config.gcHours * 36e5 + GC_RETRY_BACKOFF_MS);
      }
      state.gcCount.set(extra.git, 0);
    }
    return true;
  }
  async function dumpDiskStores() {
    if (typeof deps.dumpStores !== "function") return /* @__PURE__ */ new Map();
    try {
      return await deps.dumpStores();
    } catch (error) {
      rt.recordError("recall disk store dump failed: " + String(error));
      return /* @__PURE__ */ new Map();
    }
  }
  function mergeStores(disk) {
    const byGit = /* @__PURE__ */ new Map();
    for (const store of state.stores.values()) {
      if (store && store.git) byGit.set(store.git, store);
    }
    for (const dir of disk.keys()) {
      if (!dir) continue;
      const store = rt.storeFromDir(dir, false);
      if (store && store.git && !byGit.has(store.git)) byGit.set(store.git, store);
    }
    return Array.from(byGit.values());
  }
  function memorySnapshotCount(dir, root) {
    let n = 0;
    for (const snap of state.snapshots.values()) {
      if (!snap) continue;
      const owner = state.stores.get(snap.root);
      const covers = Array.isArray(snap.roots) && root !== null && snap.roots.indexOf(root) >= 0;
      if (owner && owner.dir === dir || root && (snap.root === root || covers)) n++;
    }
    return n;
  }
  async function reapEmptyStores(disk) {
    if (!state.gitExe) return 0;
    let removed = 0;
    for (const [dir, info] of disk) {
      if (!dir || !info) continue;
      const emptyIndex = Array.isArray(info.entries) && info.entries.length === 0;
      const neverCaptured = info.entries === null && info.indexState === "absent";
      if (!emptyIndex && !neverCaptured) continue;
      if (memorySnapshotCount(dir, info.root) > 0) continue;
      const store = rt.storeFromDir(dir, false);
      try {
        const tags = S.stripBom(await rt.runShell(S.listTagsScript(store, state.gitExe), { timeoutMs: 6e4, stdoutMaxBytes: 4096 }));
        if (String(tags).trim()) continue;
        await rt.runShell(S.legacyRmScript(dir), { timeoutMs: 12e4, stdoutMaxBytes: 4096 });
        for (const [root, st] of state.stores.entries()) {
          if (st && st.dir === dir) state.stores.delete(root);
        }
        state.gcLastAt.delete(store.git);
        state.gcCount.delete(store.git);
        if (info.root) state.indexLoaded.delete(info.root);
        console.error("recall reaped empty store:", dir);
        removed++;
      } catch (error) {
        rt.recordError("recall reap store failed for " + dir + ": " + String(error));
      }
    }
    return removed;
  }
  async function runGcAll() {
    if (!state.gitExe) return false;
    const disk = await dumpDiskStores();
    const stores = mergeStores(disk);
    if (!stores.length) return false;
    try {
      await sweepDeletedSessions();
    } catch (error) {
      rt.recordError("recall sweep failed: " + String(error));
    }
    try {
      await enforceLimits();
    } catch (error) {
      rt.recordError("recall enforceLimits failed: " + String(error));
    }
    try {
      await enforceRetention();
    } catch (error) {
      rt.recordError("recall enforceRetention failed: " + String(error));
    }
    let done = 0;
    for (const store of stores) {
      try {
        await rt.runShell(S.gcScript(store, state.gitExe), { timeoutMs: GC_TIMEOUT_MS, stdoutMaxBytes: 4096 });
        done++;
        state.gcLastAt.set(store.git, Date.now());
      } catch (error) {
        rt.recordError("recall gc failed for " + (store && store.git) + ": " + String(error));
        state.gcLastAt.set(store.git, Date.now() - config.gcHours * 36e5 + GC_RETRY_BACKOFF_MS);
      }
      state.gcCount.set(store.git, 0);
    }
    await reapEmptyStores(disk);
    return true;
  }
  async function maybeMaintain(sessionId) {
    await runGc(sessionId, false);
  }
  return { maybeMaintain, runGc, runGcAll, enforceLimits, enforceRetention, sweepDeletedSessions };
}
export {
  createMaintenance,
  selectExpiredVictims,
  selectOverLimitVictims
};
