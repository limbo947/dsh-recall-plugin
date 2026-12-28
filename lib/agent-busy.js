function normalizeWorkdir(path, win = process.platform === "win32") {
  if (!path) return "";
  const p = String(path);
  return (win ? p.toLowerCase() : p).replace(/[\\/]+$/, "");
}
function createAgentBusy(ctx, rt) {
  return function agentBusy(sessionId, root, roots) {
    let reg = null;
    try {
      reg = ctx.agents;
    } catch (error) {
      return false;
    }
    if (!reg) return false;
    const targets = /* @__PURE__ */ new Set();
    if (root) targets.add(normalizeWorkdir(root));
    if (Array.isArray(roots)) {
      for (const r of roots) if (r) targets.add(normalizeWorkdir(r));
    }
    try {
      if (typeof reg.list === "function") {
        for (const agent of reg.list()) {
          if (!agent || agent.status !== "running") continue;
          if (sessionId && String(agent.id) === String(sessionId)) return true;
          if (!targets.size) continue;
          const sess = agent.session;
          if (!sess) continue;
          let dirs = [];
          if (typeof rt.rootsOfSession === "function") {
            try {
              dirs = rt.rootsOfSession(sess);
            } catch (error) {
              dirs = [];
            }
          }
          if (!dirs.length) {
            const cwd = rt.currentDirOf(sess) || sess.header && sess.header.cwd || null;
            if (cwd) dirs = [cwd];
          }
          for (const dir of dirs) {
            if (dir && targets.has(normalizeWorkdir(dir))) return true;
          }
        }
        return false;
      }
      if (sessionId && typeof reg.get === "function") {
        const agent = reg.get(sessionId);
        return Boolean(agent && agent.status === "running");
      }
    } catch (error) {
    }
    return false;
  };
}
export {
  createAgentBusy,
  normalizeWorkdir
};
