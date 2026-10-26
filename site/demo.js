// A small marina in the browser: `marina demo`'s made-up sessions (src/demo.rs),
// in the inbox and the servers view, with the keys that matter (j/k, g/G,
// Enter, y/n, r, 1-4, p, d, X, a, K, R, O, ?). It copies how marina looks and
// behaves; it doesn't run marina, and nothing it does leaves the page.
(function () {
  "use strict";

  var screen = document.getElementById("demo-screen");
  var term = document.getElementById("demo");
  var keys = document.getElementById("demo-keys");
  var notes = document.getElementById("demo-notes");
  if (!screen || !term) return;

  var touchOnly = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function now() { return Math.floor(Date.now() / 1000); }
  function age(s) {
    s = Math.max(0, s);
    return s < 60 ? s + "s" : s < 3600 ? Math.floor(s / 60) + "m" : s < 86400 ? Math.floor(s / 3600) + "h" : Math.floor(s / 86400) + "d";
  }
  function sp(cls, text) { return '<span class="' + cls + '">' + esc(text) + "</span>"; }

  // ---- The scenario (src/demo.rs) ------------------------------------------

  function git(changed, untracked, ins, del) { return { changed: changed, untracked: untracked, ins: ins, del: del }; }
  function step(after, st, o) { o = o || {}; o.after = after; o.st = st; return o; }

  var S, base;
  function scenario() {
    var t = now();
    function sess(o) {
      var s = {
        agent: "claude", branch: "main", host: "tmux", tool: null, shell: null, pr: null,
        git: git(0, 0, 0, 0), st: "idle", at: t, read: false, aside: false, tokens: 60000,
        subs: [], next: [], ports: [], hist: [],
        onYes: [step(0, "working"), step(4, "idle", { says: "Done — that went through cleanly." })],
        onNo: [step(0, "idle", { says: "Okay, I've left it. What should I do instead?" })],
        onReply: [],
      };
      for (var k in o) s[k] = o[k];
      s.id = s.agent + "·" + s.project;
      return s;
    }
    return [
      sess({ project: "checkout", branch: "saved-cards", title: "Saved cards at checkout",
        prompt: "Add saved cards to checkout, behind the payments flag",
        reply: "Migration applied and the checkout tests pass (48). Ready for review.",
        at: t - 40, git: git(9, 3, 301, 40), tokens: 92000, ports: [3000],
        hist: [["Read", "src/checkout/PaymentStep.tsx", "Read 182 lines"], ["Update", "prisma/schema.prisma", "Updated with 14 additions"],
          ["Update", "src/checkout/SavedCards.tsx", "Created with 96 lines"], ["Bash", "pnpm prisma migrate dev --name saved_cards", "Applied 1 migration"],
          ["Bash", "pnpm test checkout", "48 passed"]],
        onReply: [step(0, "working", { shell: "git commit -m \"Saved cards behind the payments flag\"" }),
          step(4, "idle", { says: "Committed as 3f9c2e1 on saved-cards. Want me to push it?", git: git(0, 0, 0, 0) })] }),
      sess({ agent: "codex", project: "api", branch: "rate-limit", title: "Rate limiting for the public API",
        prompt: "Add rate limiting to the public endpoints",
        reply: "There are two ways to key the limit. Should it apply per user, or per API key?",
        st: "blocked", at: t - 180, git: git(3, 1, 88, 4), ports: [8080],
        hist: [["Explored", "src/routes/ · src/middleware/", "3 files"], ["Edited", "src/middleware/limit.rs", "+88 −4"]],
        onReply: [step(0, "working"), step(4, "working", { shell: "cargo test rate_limit" }),
          step(5, "idle", { says: "Done: the limit is per API key, 100 requests a minute, with tests.", git: git(5, 1, 162, 9) })] }),
      sess({ project: "web", title: "Fix the flaky date tests",
        prompt: "The date tests fail around midnight UTC — find out why and fix it",
        reply: "", st: "working", shell: "pnpm vitest run", git: git(2, 0, 19, 7), ports: [5173],
        hist: [["Task", "Read the date utils", "Done (4 tool uses)"], ["Update", "src/lib/dates.test.ts", "Updated with 7 additions and 5 removals"]],
        subs: [{ task: "Find tests that build dates in local time", kind: "Explore", ends: 9 },
          { task: "Check the CI logs for midnight failures", kind: "general-purpose", ends: 6 },
          { task: "Read the date utils", kind: "Explore", ends: 0 }],
        next: [step(12, "idle", { says: "Fixed: the tests built dates in local time. All 214 pass now. Want me to open a PR?" })] }),
      sess({ agent: "opencode", project: "mobile", branch: "settings-v2", title: "Settings screen redesign",
        prompt: "Redesign the settings screen to match the new Figma",
        reply: "", st: "working", git: git(4, 1, 140, 66),
        hist: [["Read", "design/settings.fig.json", ""], ["Write", "src/screens/settings/Row.tsx", ""]],
        next: [step(17, "idle", { says: "The new settings screen is in, with dark mode. Screenshots are in the PR.", pr: 88 })] }),
      sess({ project: "infra", host: "ghostty", title: "Staging database upgrade",
        prompt: "Upgrade staging Postgres to 17",
        reply: "The plan looks right: one database replaced, nothing destroyed.",
        st: "blocked", tool: "Bash: terraform apply -target=module.staging_db", at: t - 360,
        hist: [["Bash", "terraform plan -target=module.staging_db", "Plan: 1 to add, 0 to change, 1 to destroy"]] }),
      sess({ project: "docs", title: "Quickstart rewrite", prompt: "Rewrite the quickstart for the new CLI",
        reply: "Rewrote the quickstart and fixed 12 broken links. The PR is open.", pr: 212, at: t - 540,
        hist: [["Update", "docs/quickstart.md", "Updated with 41 additions and 63 removals"], ["Bash", "gh pr create --fill", "https://github.com/acme/docs/pull/212"]] }),
      sess({ project: "landing", title: "Pricing page copy", prompt: "Tighten the pricing page copy",
        reply: "Shortened every plan description and committed it.", read: true, at: t - 7200 }),
      sess({ agent: "codex", project: "search", title: "Try a vector index",
        prompt: "Spike: would pgvector beat the current search?",
        reply: "pgvector was 3x faster on the sample set; notes are in SPIKE.md.", read: true, at: t - 3 * 86400, ports: [6006] }),
    ];
  }
  function servers(t) {
    return [
      { project: "checkout", cmd: "next dev", port: 3000, cpu: 1.2, mem: 380, up: t - 7200, by: "claude·checkout" },
      { project: "checkout", cmd: "postgres", port: 5432, cpu: 0.1, mem: 64, up: t - 6 * 86400, by: "docker", tag: "checkout-db-1" },
      { project: "api", cmd: "cargo run", port: 8080, cpu: 0.4, mem: 42, up: t - 2400, by: "codex·api" },
      { project: "web", cmd: "vite", port: 5173, cpu: 0.8, mem: 210, up: t - 5 * 3600, by: "claude·web" },
      { project: "search", cmd: "storybook", port: 6006, cpu: 164, mem: 2970, up: t - 3 * 86400, by: "codex·search" },
    ];
  }

  function init() {
    base = now();
    S = {
      sessions: scenario(),
      ended: [{ id: "claude·billing", agent: "claude", project: "billing", title: "Invoice PDF export",
        prompt: "Export invoices as PDF", reply: "PDF export works for single invoices; batches are next.",
        at: base - 5 * 3600, sid: "0e9c2b7a" }],
      servers: servers(base),
      view: "inbox", sel: "s:claude·checkout", order: null, lastKey: 0,
      endedOpen: false, preview: "screen",
      reply: null, help: false, notice: null, armed: null, ssel: 0, sort: "port",
      touched: S ? S.touched : false, hint: false,
    };
    S.order = sortOrder();
  }

  // ---- What each session says ----------------------------------------------

  function label(s) { return s.agent === "claude" ? s.project : s.agent + "·" + s.project; }
  function sentences(r) { return (r || "").match(/[^.?!]+[.?!]+/g) || (r ? [r] : []); }
  function ask(s) {
    var q = sentences(s.reply).filter(function (x) { return /\?$/.test(x.trim()); });
    return q.length ? q[q.length - 1].trim() : null;
  }
  function did(s) {
    var d = sentences(s.reply).filter(function (x) { return !/\?$/.test(x.trim()); });
    return d.length ? d[0].trim() : null;
  }
  // 0 needs you, 1 done and unread (or asking), 2 working, 3 done and read
  function section(s) {
    if (s.st === "blocked") return 0;
    if (s.st === "working") return 2;
    if (s.aside) return 3;
    return !s.read || ask(s) ? 1 : 3;
  }
  function interactive(s) { return s.host === "tmux"; }
  function place(s) { return s.host === "tmux" ? "tmux·ghostty" : "ghostty"; }
  function subsRunning(s) {
    return s.subs.filter(function (x) { return now() < base + x.ends; });
  }
  function rowText(s) {
    switch (section(s)) {
      case 0: return s.tool ? "approve: " + s.tool : "answer: " + (ask(s) || "is asking you something — p to see it");
      case 2:
        var subs = subsRunning(s), sub = subs.length === 1 ? "subagent: " + subs[0].task
          : subs.length ? subs.length + " subagents: " + subs.map(function (x) { return x.task; }).join(", ") : null;
        if (s.shell) return "$ " + s.shell + (sub ? " · " + sub : "");
        return sub || s.tool || s.title;
      case 1: return ask(s) || did(s) || s.title;
      default: return s.title;
    }
  }
  function gitText(g) {
    if (!g.changed && !g.untracked) return "clean";
    var p = [];
    if (g.changed) p.push(g.changed + " file" + (g.changed === 1 ? "" : "s") + " +" + g.ins + " −" + g.del);
    if (g.untracked) p.push(g.untracked + " untracked");
    return p.join(" · ");
  }
  function why(s) {
    switch (section(s)) {
      case 0: return "waiting on an approval or a question — it reported this itself";
      case 2: return "a turn is under way — it reported this itself";
      case 1: return ask(s) ? "its last reply asks you something" : "it finished, and you haven't looked yet";
      default: return s.aside ? "set aside until it does something new" : "finished, and nothing is asked of you";
    }
  }

  // ---- The clock: scripted steps play out on their own ---------------------

  function apply(s, st, quiet) {
    var was = s.st;
    if (s.shell && s.shell !== st.shell) s.hist = s.hist.concat([[s.agent === "codex" ? "Ran" : "Bash", s.shell, "Done"]]);
    s.st = st.st; s.at = now(); s.tool = st.tool || null; s.shell = st.shell || null;
    if (st.says) { s.reply = st.says; s.read = false; }
    if (st.pr) s.pr = st.pr;
    if (st.git) s.git = st.git;
    s.aside = false;
    if (quiet) return;
    if (s.st === "blocked") {
      tell(s.id + " needs you: " + (s.tool ? "wants to run " + s.tool : ask(s)), "red");
      desktop(s.id + " needs you", s.tool ? "wants to run " + s.tool : ask(s));
      S.order = sortOrder();
    } else if (s.st === "idle" && was !== "idle") {
      var q = ask(s);
      tell(s.id + " finished" + (q ? " · your turn: " + q : ": " + did(s)), "cyan");
      desktop(q ? s.id + " · your turn" : s.id + " finished", q || did(s));
      fresh[s.id] = true;
      S.order = sortOrder();
    }
  }
  function play(s, steps) {
    steps = steps.slice();
    if (steps.length) apply(s, steps.shift(), true);
    s.next = steps;
  }
  function advance() {
    var t = now();
    S.sessions.forEach(function (s) {
      while (s.next.length && t >= s.at + s.next[0].after) apply(s, s.next.shift());
    });
  }
  var fresh = {};

  // a steady order, like a terminal's agents panel: by project, so a row
  // only moves when a session starts or exits
  function sortOrder() {
    var list = S.sessions.slice().sort(function (a, b) {
      return a.project < b.project ? -1 : a.project > b.project ? 1 : a.id < b.id ? -1 : 1;
    });
    return list.map(function (s) { return { id: s.id }; });
  }

  // ---- Notices: the status line, and desktop notifications -----------------

  var noticeTimer;
  function tell(text, cls) {
    S.notice = { text: text, cls: cls || "yellow" };
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () { S.notice = null; render(); }, 7000);
  }
  function desktop(title, body) {
    if (!notes) return;
    var n = document.createElement("div");
    n.className = "note";
    n.innerHTML = "<b>" + esc(title) + "</b><span>" + esc(body || "") + "</span>";
    notes.appendChild(n);
    while (notes.children.length > 2) notes.removeChild(notes.firstChild);
    setTimeout(function () {
      n.classList.add("out");
      setTimeout(function () { n.remove(); }, reduced ? 0 : 320);
    }, 5200);
  }

  // ---- The list: what's selectable, in order -------------------------------

  function find(id) { return S.sessions.filter(function (s) { return s.id === id; })[0]; }
  function entries() {
    var out = [], order = S.order.filter(function (o) { return find(o.id); });
    order.forEach(function (o) { out.push({ key: "s:" + o.id }); });
    out.push({ key: "fold:ended" });
    if (S.endedOpen) S.ended.forEach(function (e) { out.push({ key: "e:" + e.id }); });
    return out;
  }
  function selected() {
    return S.sel && S.sel.indexOf("s:") === 0 ? find(S.sel.slice(2)) : null;
  }
  function move(d) {
    var e = entries(), i = e.map(function (x) { return x.key; }).indexOf(S.sel);
    if (i < 0) i = 0; else i = Math.max(0, Math.min(e.length - 1, i + d));
    select(e[i].key);
  }
  function select(key) {
    if (S.sel !== key) { S.sel = key; S.armed = null; }
    var s = selected();
    if (s) setTimeout(function () { if (selected() === s) s.read = true; }, 1200);
  }

  // ---- Keys ----------------------------------------------------------------

  var quick = ["commit it", "push it", "run the tests", "continue"];

  function handle(k) {
    S.lastKey = Date.now();
    if (S.help) { if (k === "Escape" || k === "?" || k === "q") { S.help = false; render(); return true; } return true; }
    if (S.reply) return replyKey(k);
    if (S.view === "servers") return serverKey(k);
    var s = selected();
    switch (k) {
      case "j": case "ArrowDown": move(1); break;
      case "k": case "ArrowUp": move(-1); break;
      case "g": case "Home": move(-99); break;
      case "G": case "End": move(99); break;
      case "a": S.view = "servers"; S.armed = null; break;
      case "?": S.help = true; break;
      case "Escape": S.preview = "screen"; S.armed = null; S.notice = null; break;
      case "p":
        if (s && interactive(s)) S.preview = S.preview === "reply" ? "screen" : "reply";
        else if (s) tell("marina can show the screen of tmux, herdr, iTerm2, WezTerm, Zellij and kitty sessions only");
        break;
      case "Enter": enter(s); break;
      case "y": answer(s, "yes"); break;
      case "n": answer(s, "no"); break;
      case "r": openReply(s, touchOnly ? (s && s.project === "api" ? "per API key" : "continue") : ""); break;
      case "1": case "2": case "3": case "4": openReply(s, quick[+k - 1]); break;
      case "d":
        if (!s) break;
        s.aside = !s.aside;
        tell(s.aside ? label(s) + " set aside until it does something new" : label(s) + " is back in the inbox");
        S.order = sortOrder();
        break;
      case "X": end(s); break;
      case "D":
        if (s) tell(s.git.changed ? "demo: D shows the uncommitted diff — " + gitText(s.git) : label(s) + "'s tree is clean: no diff");
        break;
      case "O": case "Y":
        if (s) tell(s.ports.length ? "demo: " + (k === "O" ? "would open" : "would copy") + " http://localhost:" + s.ports[0] : label(s) + " hasn't started a web server");
        break;
      case "L": if (s) tell("demo: L lands its work — " + s.branch + ", " + gitText(s.git) + "; p opens a PR, m fast-forwards main"); break;
      case "N": tell("demo: N starts a session here, in a new tmux window (Tab: in its own git worktree)"); break;
      case "q": tell("q quits marina — on this page, there's nowhere to go"); break;
      default: return false;
    }
    render();
    return true;
  }

  function enter(s) {
    if (S.sel === "fold:ended") { S.endedOpen = !S.endedOpen; return; }
    if (S.sel && S.sel.indexOf("e:") === 0) { resume(S.sel.slice(2)); return; }
    if (!s) return;
    tell(interactive(s) ? "demo: would switch to its tmux window and raise Ghostty" : "demo: would raise the Ghostty window in ~/dev/" + s.project);
  }

  function answer(s, how) {
    if (!s) return;
    if (s.st !== "blocked") { tell(how === "yes" ? "nothing to approve: " + label(s) + " isn't asking" : "no dialog is open — n sends Esc only to a waiting session"); return; }
    if (!interactive(s)) { tell(label(s) + " is in Ghostty: marina can't type there — Enter jumps to it"); return; }
    if (!s.tool && how === "yes") { tell(label(s) + " asked a question — r replies"); return; }
    tell(how === "yes" ? "approved: " + (s.tool || "") + " → " + s.id : "rejected — sent Esc to " + s.id, how === "yes" ? "green" : "yellow");
    if (how === "yes" && s.tool) {
      var tk = s.tool.split(": ");
      s.hist = s.hist.concat([[tk[0], tk.slice(1).join(": "), "Done"]]);
    }
    play(s, how === "yes" ? s.onYes : s.onNo);
  }

  function openReply(s, text) {
    if (!s) return;
    if (!interactive(s)) { tell(label(s) + " is in Ghostty: marina can't type there — Enter jumps to it"); return; }
    S.reply = { id: s.id, text: text || "" };
  }
  function replyKey(k) {
    var r = S.reply;
    if (k === "Escape") S.reply = null;
    else if (k === "Enter") {
      var s = find(r.id);
      S.reply = null;
      if (s && r.text.trim()) {
        s.earlier = (s.earlier || []).concat([{ prompt: s.prompt, hist: s.hist, reply: s.reply }]);
        s.hist = [];
        s.prompt = r.text.trim();
        tell("sent to " + s.id + ": " + s.prompt, "green");
        var script = s.onReply.length ? s.onReply : [step(0, "working"), step(6, "idle", { says: "Done. Nothing else is pending." })];
        s.onReply = [];
        play(s, script);
      }
    } else if (k === "Backspace") r.text = r.text.slice(0, -1);
    else if (k.length === 1 && r.text.length < 64) r.text += k;
    else return k === "Tab";
    render();
    return true;
  }

  function end(s) {
    var key = S.sel;
    if (!s) return;
    if (!interactive(s)) { tell(label(s) + " is in Ghostty: marina can't type there — Enter jumps to it"); return; }
    if (S.armed !== key) {
      var warn = [];
      if (s.git.changed || s.git.untracked) warn.push(gitText(s.git));
      if (s.ports.length) warn.push("leaves :" + s.ports.join(" :") + " running");
      if (subsRunning(s).length) warn.push("its subagents are still working");
      S.armed = key;
      tell("X again ends " + s.id + (warn.length ? " — " + warn.join(" · ") : ""), "red");
      return;
    }
    S.armed = null;
    gone(s);
    tell("ended " + s.id + " (/exit) — it's under ENDED, and Enter there resumes it" + (s.ports.length ? " · :" + s.ports[0] + " is now an orphan" : ""));
  }
  function gone(s) {
    var e = entries().map(function (x) { return x.key; }), i = e.indexOf("s:" + s.id);
    S.sessions.splice(S.sessions.indexOf(s), 1);
    S.ended.unshift({ id: s.id, agent: s.agent, project: s.project, title: s.title, prompt: s.prompt, reply: s.reply, at: now(), sid: "5e55" + Math.floor(Math.random() * 65536).toString(16) });
    S.servers.forEach(function (t) { if (t.by === s.id) t.by = s.agent + "·ended"; });
    S.order = sortOrder();
    var next = entries().map(function (x) { return x.key; });
    S.sel = next[Math.min(Math.max(0, i), next.length - 1)];
  }
  function resume(id) {
    var e = S.ended.filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    S.ended.splice(S.ended.indexOf(e), 1);
    var s = {
      id: e.id, agent: e.agent, project: e.project, branch: "main", host: "tmux", title: e.title,
      prompt: "(resumed)", reply: e.reply, tool: null, shell: null, pr: null, git: git(0, 0, 0, 0),
      st: "working", at: now(), read: true, aside: false, tokens: 41000, subs: [], ports: [],
      next: [step(6, "idle", { says: "Picked up where I left off. Batch export is next — shall I start on it?" })],
      onYes: [step(0, "working"), step(4, "idle", { says: "Done — that went through cleanly." })],
      onNo: [step(0, "idle", { says: "Okay, I've left it. What should I do instead?" })], onReply: [],
    };
    S.sessions.push(s);
    S.servers.forEach(function (t) { if (t.by === e.agent + "·ended" && t.project === e.project) t.by = e.id; });
    S.order = sortOrder();
    S.sel = "s:" + s.id;
    tell("demo: resumed in a new tmux window — " + (e.agent === "codex" ? "codex resume " : "claude --resume ") + e.sid, "green");
  }

  // servers view
  function sortedServers() {
    var by = { port: function (a, b) { return a.port - b.port; }, cpu: function (a, b) { return b.cpu - a.cpu; }, mem: function (a, b) { return b.mem - a.mem; } }[S.sort];
    return S.servers.slice().sort(by);
  }
  function serverKey(k) {
    var rows = sortedServers(), t = rows[S.ssel];
    switch (k) {
      case "j": case "ArrowDown": S.ssel = Math.min(rows.length - 1, S.ssel + 1); break;
      case "k": case "ArrowUp": S.ssel = Math.max(0, S.ssel - 1); break;
      case "g": S.ssel = 0; break;
      case "G": S.ssel = rows.length - 1; break;
      case "a": case "Escape": S.view = "inbox"; break;
      case "?": S.help = true; break;
      case "s": S.sort = { port: "cpu", cpu: "mem", mem: "port" }[S.sort]; S.ssel = 0; break;
      case "K":
        if (!t || t.dying) break;
        t.dying = true;
        tell(t.tag ? "stopping container " + t.tag : "killing " + t.project + " :" + t.port + " — SIGTERM, then SIGKILL if it hangs on", "red");
        setTimeout(function () {
          S.servers.splice(S.servers.indexOf(t), 1);
          S.ssel = Math.min(S.ssel, Math.max(0, S.servers.length - 1));
          tell(t.project + " · " + t.cmd + " (:" + t.port + ") stopped");
          render();
        }, 1100);
        break;
      case "R":
        if (!t) break;
        t.up = now(); t.born = Date.now();
        tell("restarted " + t.project + " · " + t.cmd + " — output in ~/.local/state/marina/logs/", "green");
        break;
      case "O": case "Y": if (t) tell("demo: " + (k === "O" ? "would open" : "would copy") + (t.cmd === "postgres" ? " postgres://localhost:" : " http://localhost:") + t.port); break;
      case "T": if (t) tell("demo: T tails " + t.project + "'s logs in a pane below"); break;
      case "q": tell("q quits marina — on this page, there's nowhere to go"); break;
      default: return false;
    }
    render();
    return true;
  }

  // ---- Drawing -------------------------------------------------------------

  function box(title, body, foot, cls) {
    return '<div class="box ' + (cls || "") + '"><div class="box-title"><span>' + title + "</span></div>" +
      '<div class="box-body">' + body + "</div>" + (foot ? '<div class="box-foot"><span>' + foot + "</span></div>" : "") + "</div>";
  }
  function ln(html, cls) { return '<div class="ln ' + (cls || "") + '">' + (html || "") + "</div>"; }
  function dotOf(sec) {
    return sec === 0 ? sp("red", "●") : sec === 1 ? sp("cyan", "●") : sec === 2 ? sp("yellow", "◐") : sp("dim", "○");
  }

  function listHtml() {
    var t = now(), html = "";
    var lw = Math.max.apply(null, S.sessions.map(function (x) { return label(x).length; }).concat([8]));
    function row(sel, attrs, dot, lbl, st, text, ageText) {
      return '<div class="row' + (sel ? " sel" : "") + '"' + attrs + '><span class="bar">' + (sel ? "▌" : " ") + "</span>" + dot +
        '<span class="lbl" style="width:' + lw + 'ch">' + lbl + '</span><span class="st">' + st + "</span>" +
        '<span class="txt">' + text + '</span><span class="age">' + ageText + "</span></div>";
    }
    entries().forEach(function (e) {
      var sel = e.key === S.sel, attrs = ' data-key="' + esc(e.key) + '"';
      if (e.key.indexOf("s:") === 0) {
        var s = find(e.key.slice(2)), live = section(s), idle = live === 3 && (s.aside || t - s.at > 86400);
        // looking at a finished session doesn't change how its row reads
        var st = live === 0 ? "<b>" + sp("red", "needs you") + "</b>" : live === 2 ? sp("yellow", "working")
          : idle ? sp("dim", "idle") : s.read ? sp("cyan", "done") : "<b>" + sp("cyan", "done") + "</b>";
        var text = live === 0 ? rowText(s) : s.title;
        var tc = live === 0 ? "red" : live === 2 ? "yellow" : idle ? "dim" : "white";
        var body = !s.read && live === 1 ? "<b>" + sp(tc, text) + "</b>" : sp(tc, text);
        var dot = live === 0 ? sp("red", "●") : live === 2 ? sp("yellow", "◐") : idle ? sp("dim", "○") : s.read ? sp("cyan", "○") : sp("cyan", "●");
        html += row(sel, attrs, dot, idle ? sp("gray", label(s)) : "<b>" + sp("mag", label(s)) + "</b>", st, body,
          s.st === "working" ? "now" : age(t - s.at));
      } else if (e.key.indexOf("fold:") === 0) {
        var open = S.endedOpen;
        html += ln("");
        html += '<div class="row' + (sel ? " sel" : "") + '"' + attrs + '><span class="bar">' + (sel ? "▌" : " ") + "</span>" +
          '<span class="txt dim"><b>' + (open ? "▾ " : "▸ ") + "ENDED · " + S.ended.length + "</b>  " + esc(open ? "Enter hides" : "Enter shows · Enter on one resumes it") + "</span></div>";
      } else {
        var x = S.ended.filter(function (y) { return "e:" + y.id === e.key; })[0];
        if (!x) return;
        html += row(sel, attrs, sp("dim", "◌"), sp("gray", x.agent === "claude" ? x.project : x.agent + "·" + x.project), sp("dim", "ended"),
          sp("dim", x.title), age(t - x.at));
      }
    });
    return html;
  }


  function counts() {
    var c = [0, 0, 0];
    S.sessions.forEach(function (s) { var k = section(s); if (k < 3) c[k]++; });
    var p = [];
    if (c[0]) p.push(c[0] + " need" + (c[0] === 1 ? "s" : "") + " you");
    if (c[1]) p.push(c[1] + " your turn");
    if (c[2]) p.push(c[2] + " working");
    return p.length ? p.join(" · ") : "nothing needs you";
  }

  function wrapLines(text, cls) { return ln(sp(cls, text), "wrap"); }
  function head(title, cls) { return ln("<b>" + sp(cls, " " + title) + "</b>"); }

  function detailHtml() {
    if (S.sel && S.sel.indexOf("e:") === 0) {
      var e = S.ended.filter(function (y) { return "e:" + y.id === S.sel; })[0];
      if (!e) return "";
      return ln(sp("dim", " ◌ ") + "<b>" + sp("gray", e.project) + "</b>" + sp("dim", " · ended " + age(now() - e.at) + " ago · session " + e.sid)) +
        ln("<b>" + sp("white", " " + e.title) + "</b>") +
        ln(sp("dim", " ~/dev/" + e.project)) + ln(sp("dim", " ─ its last turn " + "─".repeat(90)), "clip") +
        turnHtml(e.agent, e.prompt, e.reply);
    }
    if (S.sel && S.sel.indexOf("fold:") === 0) {
      return ln(sp("dim", " Sessions that exited in the last two days. Enter on one resumes it where you work."), "wrap");
    }
    var s = selected();
    if (!s) return ln(sp("dim", " select a session"));
    var sec = section(s), t = now();
    var state = sec === 0 ? "<b>" + sp("red", "needs you") + "</b>" : sec === 2 ? sp("yellow", s.shell ? "running " + s.shell : "working") : sp("dim", "idle " + age(t - s.at));
    var h = ln(" " + dotOf(sec) + " <b>" + sp("mag", label(s)) + "</b>" + sp("dim", " · ") + state + sp("dim", " · " + place(s) + " · " + Math.round(s.tokens / 1000) + "k context"));
    var g = gitText(s.git);
    var meta = sp("dim", " ~/dev/" + s.project + " · " + s.branch) + sp(g === "clean" ? "green" : "yellow", " · " + g);
    if (s.pr) meta += sp("dim", " · PR #" + s.pr);
    if (s.ports.length) meta += sp("dim", " · serving :" + s.ports.join(" :") + " (O opens it)");
    if (S.preview === "screen" && interactive(s)) {
      return h + ln(meta) + ln(sp("dim", " ─ its screen " + "─".repeat(90)), "clip") + screenHtml(s);
    }
    h += ln("<b>" + sp("white", " " + s.title) + "</b>");
    h += ln(sp("dim", " why: " + why(s)));
    if (!interactive(s)) h += ln(sp("yellow", " it's in Ghostty: marina can't read or type there — Enter jumps to it"));
    if (sec === 0) {
      var what = s.tool ? "It wants to run " + s.tool : ask(s);
      var keys = interactive(s) ? "  —  y approve · n reject · r reply" : "  —  Enter to answer it there";
      h += ln("") + head("NEEDS YOU", "red") + wrapLines(what + keys, "white");
    } else if (sec === 2) {
      h += ln("") + head("WORKING", "yellow") + wrapLines(s.shell ? "$ " + s.shell : s.tool || "thinking", "white");
    } else if (ask(s)) {
      h += ln("") + head("YOUR TURN", "cyan") + wrapLines(ask(s), "white");
    }
    var d = s.st !== "working" && did(s);
    if (d && d !== ask(s)) h += ln("") + head("WHAT IT DID", "dim") + wrapLines(d, "gray it");
    if (s.subs.length) {
      var run = subsRunning(s).length, done = s.subs.length - run;
      var parts = [" SUBAGENTS"]; if (run) parts.push(run + " running"); if (done) parts.push(done + " done lately");
      h += ln("") + head(parts.join(" · ").trim(), run ? "yellow" : "dim");
      s.subs.forEach(function (x) {
        var r = t < base + x.ends;
        h += ln(r ? sp("yellow", "   ◐ " + x.task + (x.kind !== "general-purpose" ? " · " + x.kind : "") + " · Grep: new Date")
          : sp("dim", "   ✓ " + x.task + (x.kind !== "general-purpose" ? " · " + x.kind : "") + " — Found it: three tests build dates in local time."));
      });
    }
    h += ln("") + ln(meta);
    if (interactive(s)) h += ln(sp("dim", " quick: 1 commit it · 2 push it · 3 run the tests · 4 continue"));
    h += ln(sp("dim", " ─ conversation " + "─".repeat(90)), "clip");
    h += turnHtml(s.agent, s.prompt, s.st === "working" ? "(nothing yet)" : s.reply);
    return h;
  }

  // A saved turn, drawn the way the agent's own TUI shows one: what you
  // asked after its prompt mark, the reply after its bullet.
  function turnHtml(agent, prompt, reply) {
    var codex = agent === "codex";
    return '<div class="screen top">' + ln(sp("sc-you", (codex ? "› " : "> ") + prompt), "scw") + ln("") +
      ln((codex ? sp("sc-dot", "• ") : "⏺ ") + esc(reply), "scw") + "</div>";
  }

  // The session's screen, drawn as its agent's own TUI draws it: what you
  // asked, what it did, then a dialog, a spinner or the input box.
  function screenHtml(s) {
    var R = [];
    function row(html, cls) { R.push(ln(html, cls)); }
    if (s.agent !== "opencode" && s.earlier) {
      s.earlier.forEach(function (e) { turn(e.prompt, e.hist, e.reply); row(""); });
    }
    function turn(prompt, hist, reply) {
      var codex = s.agent === "codex";
      row(sp("sc-you", (codex ? "› " : "> ") + prompt), "scw");
      row("");
      hist.forEach(function (x) {
        if (codex) { row(sp("sc-dot", "• ") + "<b>" + esc(x[0]) + "</b> " + esc(x[1])); if (x[2]) row(sp("dim", "  └ " + x[2])); }
        else { row(sp("sc-ok", "⏺ ") + "<b>" + esc(x[0]) + "</b>" + esc("(" + x[1] + ")")); if (x[2]) row(sp("dim", "  ⎿  " + x[2])); }
      });
      if (reply) { if (hist.length) row(""); row((codex ? sp("sc-dot", "• ") : "⏺ ") + esc(reply), "scw"); }
    }
    var said = s.st === "working" ? "" : s.reply;
    var kind = (s.tool || "").split(": ")[0], arg = (s.tool || "").split(": ").slice(1).join(": ");
    if (s.agent === "codex") {
      row(sp("sc-you", "› " + s.prompt), "scw");
      row("");
      s.hist.forEach(function (x) {
        row(sp("sc-dot", "• ") + "<b>" + esc(x[0]) + "</b> " + esc(x[1]));
        if (x[2]) row(sp("dim", "  └ " + x[2]));
      });
      if (s.st === "working") {
        if (s.shell) { row(sp("sc-dot", "• ") + "<b>Running</b> " + esc(s.shell)); }
        row(""); row(sp("sc-shine", "• Working") + sp("dim", " (esc to interrupt)"));
      } else {
        row(""); row(sp("sc-dot", "• ") + esc(said), "scw");
      }
      row(""); row(sp("sc-box", "▌ ") + sp("dim", "Ask Codex to do anything"));
      row(sp("dim", "  ⏎ send   ⌃J newline   ⌃T transcript"));
    } else if (s.agent === "opencode") {
      row(sp("sc-bar", "┃ ") + esc(s.prompt), "scw");
      row("");
      s.hist.forEach(function (x) { row(sp("dim", "  ← ") + esc(x[0] + " " + x[1])); });
      if (s.st === "blocked" && s.tool) {
        row(""); row("  " + esc(said), "scw"); row("");
        row(sp("sc-warn", "  △ Permission required"));
        row("  " + sp("dim", "← ") + esc(kind + " " + arg));
        row(""); row("  " + sp("sc-pick", " Allow once ") + "  " + sp("dim", "Allow always") + "  " + sp("dim", "Reject"));
        return '<div class="screen">' + R.join("") + "</div>";
      }
      if (s.st === "working") { row(""); row(sp("sc-shine", "  ⬝⬝■■■⬝⬝") + sp("dim", " working · esc interrupt")); }
      else { row(""); row("  " + esc(said), "scw"); }
      row(""); row(sp("sc-bar", "┃ ") + sp("dim", "Ask anything…"));
    } else {
      row(sp("sc-you", "> " + s.prompt), "scw");
      row("");
      s.hist.forEach(function (x) {
        row(sp("sc-ok", "⏺ ") + "<b>" + esc(x[0]) + "</b>" + esc("(" + x[1] + ")"));
        if (x[2]) row(sp("dim", "  ⎿  " + x[2]));
      });
      if (s.st === "working") {
        if (s.shell) { row(sp("sc-ok", "⏺ ") + "<b>Bash</b>" + esc("(" + s.shell + ")")); row(sp("dim", "  ⎿  Running…")); }
        row(""); row(sp("sc-shine", "✻ " + (s.shell ? "Running" : "Thinking") + "…") + sp("dim", " (esc to interrupt)"));
      } else if (s.st === "blocked" && s.tool) {
        if (said) { row(""); row("⏺ " + esc(said), "scw"); }
        row(""); row(sp("sc-perm", "╌".repeat(90)), "clip");
        row(" <b>" + sp("sc-perm", kind === "Bash" ? "Bash command" : kind + " file") + "</b>");
        row(""); row("   " + esc(arg)); row("");
        row(" Do you want to proceed?");
        row(sp("sc-perm", " ❯ 1. Yes"));
        row("   2. Yes, and don't ask again this session");
        row("   3. No, and tell Claude what to do differently");
        return '<div class="screen">' + R.join("") + "</div>";
      } else {
        row(""); row("⏺ " + esc(said), "scw");
      }
      row(""); row(sp("dim", "─".repeat(90)), "clip");
      row("> "); row(sp("dim", "─".repeat(90)), "clip");
      row(sp("dim", "  ? for shortcuts"));
    }
    return '<div class="screen">' + R.join("") + "</div>";
  }

  function detailFoot() {
    var s = selected();
    if (S.sel && S.sel.indexOf("e:") === 0) return " Enter resumes it in tmux · [ ] scroll ";
    if (!s) return "";
    var h = ["Enter jump"];
    if (interactive(s)) {
      h.push("r reply", "1-9 quick reply");
      if (s.st === "blocked") h.push("y/n answer");
      h.push(S.preview === "reply" ? "p screen" : "p conversation");
    }
    if (s.git.changed) h.push("D diff");
    return " " + h.join(" · ") + " ";
  }

  function statusHtml() {
    var s = selected(), l1 = "", l2;
    if (S.view === "servers") {
      var t = sortedServers()[S.ssel];
      l1 = t ? "<b>" + esc(t.project + " · " + t.cmd) + "</b>" + esc(" · :" + t.port + " · " + t.cpu.toFixed(1) + "% · " + mem(t.mem)) + sp("dim", " · started by " + t.by) : "";
      l2 = sp("dim", "j/k move · K kill · R restart · O open · s sort · a inbox · ? help");
    } else {
      if (s) {
        var sec = section(s);
        l1 = '<span class="it">' + esc(s.title) + "</span>" + esc(" · " + (sec === 0 ? "needs you" : sec === 2 ? "working" : "done") + " · " + gitText(s.git)) +
          sp("dim", " · Enter jumps (" + place(s) + ")") + sp("mag", " · " + s.agent);
      }
      l2 = sp("dim", "j/k move · r reply · 1-4 quick reply · " + (S.preview === "reply" ? "p screen" : "p conversation") + " · d park · X end · a servers · ? help");
    }
    if (S.notice) l2 = sp(S.notice.cls, S.notice.text);
    if (S.reply) {
      var r = S.reply;
      l2 = "<b>" + sp("mag", "reply to " + r.id + " ▸ ") + "</b>" + '<span class="reply-box">' + esc(r.text) + '<span class="caret">&nbsp;</span></span>' + sp("dim", "  Enter sends · Esc cancels");
    }
    return '<div class="status">' + ln(l1) + ln(l2) + "</div>";
  }

  function mem(mb) { return mb >= 1024 ? (mb / 1024).toFixed(1) + "GB" : mb + "MB"; }

  function serversHtml() {
    var rows = sortedServers(), t = now();
    var heavy = rows.filter(function (r) { return r.cpu >= 90 || r.mem >= 2048; }).length;
    var title = " DEMO · ▸ SERVERS · inbox (a) │ " + rows.length + " targets" + (heavy ? " · " + sp("red", "⚠ " + heavy + " heavy") : "") + " · sort:" + S.sort + " ";
    var hcell = function (n, c, on) { return '<div class="th ' + (c || "") + '">' + n + (on ? " ▾" : "") + "</div>"; };
    var body = '<div class="tbl">' + hcell("PROJECT") + hcell("COMMAND") + hcell("PORT", "", S.sort === "port") + hcell("CPU", "", S.sort === "cpu") +
      hcell("MEM", "", S.sort === "mem") + hcell("UP", "c-up") + hcell("VIA", "c-via") + hcell("BRANCH", "c-br");
    rows.forEach(function (r, i) {
      var hot = r.cpu >= 90 || r.mem >= 2048, orphan = /·ended$/.test(r.by);
      var sess = find(r.by), br = sess ? sess.branch : "—";
      var cls = "tr" + (i === S.ssel ? " sel" : "") + (r.dying ? " dying" : "") + (r.born && Date.now() - r.born < 1300 ? " born" : "");
      body += '<div class="' + cls + '" data-srow="' + i + '">' +
        "<div>" + (i === S.ssel ? sp("mag", "▌") : " ") + esc(r.project) + "</div>" +
        "<div>" + esc(r.cmd) + (r.tag ? sp("dim", " ·" + r.tag) : "") + "</div>" +
        "<div>:" + r.port + "</div>" +
        "<div" + (hot ? ' class="red"' : "") + ">" + r.cpu.toFixed(1) + "%</div>" +
        "<div" + (hot ? ' class="red"' : "") + ">" + mem(r.mem) + "</div>" +
        '<div class="c-up">' + age(t - r.up) + "</div>" +
        '<div class="c-via ' + (orphan ? "yellow" : r.by === "docker" ? "dim" : "mag") + '">' + esc(r.by) + "</div>" +
        '<div class="c-br dim">' + esc(br) + "</div></div>";
    });
    body += "</div>";
    var orphans = rows.filter(function (r) { return /·ended$/.test(r.by); }).length;
    if (orphans) body += ln("") + ln(sp("yellow", " ⚠ " + orphans + " left running by a session that ended — marina kill --orphaned"));
    if (heavy && !orphans) body += ln("") + ln(sp("red", " ⚠ storybook is using 164% cpu and 2.9GB — select it and K"));
    if (!rows.length) body = ln(sp("dim", " no dev targets running"));
    return box(title, body, "", "full");
  }

  function helpHtml() {
    var rows = S.view === "servers"
      ? [["j / k", "move"], ["K", "kill (SIGTERM, then SIGKILL)"], ["R", "restart, output to a log"], ["O · Y", "open · copy its URL"], ["s", "sort: port · cpu · mem"], ["a", "back to the inbox"]]
      : [["j / k", "move · g / G top · bottom"], ["y · n", "approve · reject"], ["r · 1-4", "reply · quick reply"], ["p", "screen ↔ conversation"], ["Enter", "jump to it · fold · resume"],
        ["d", "set aside: idle until it does something new"], ["X X", "end it"], ["D · L", "its diff · land its work"], ["a", "the servers view"]];
    return '<div class="help"><div class="help-box">' + ln("<b>" + sp("cyan", "marina — keys") + "</b>") + ln("") +
      rows.map(function (r) { return '<div class="help-row">' + sp("mag", r[0]) + sp("white", r[1]) + "</div>"; }).join("") +
      ln("") + ln(sp("dim", "Esc or ? closes · the real thing has more")) + "</div></div>";
  }

  function render() {
    var html;
    // a selection folded away moves to its fold
    var keys = entries().map(function (x) { return x.key; });
    if (keys.indexOf(S.sel) < 0) S.sel = S.sel && S.sel.indexOf("e:") === 0 ? "fold:ended" : keys[0];
    if (S.view === "servers") {
      html = '<div class="panes" style="grid-template-columns:1fr;grid-template-rows:1fr">' + serversHtml() + "</div>";
    } else {
      var title = " DEMO · ▸ INBOX · servers (a) │ " + counts() + " ";
      html = '<div class="panes">' + box(title, listHtml()) + box("", detailHtml(), detailFoot()) + "</div>";
    }
    html += statusHtml();
    if (S.help) html += helpHtml();
    if (S.hint) {
      html += '<div class="invite-hint"><b>Your turn.</b> ' + (touchOnly
        ? "Tap the keys below: r replies, 1 says “commit it”, a shows the servers."
        : "Press <kbd>j</kbd> <kbd>k</kbd> to move, <kbd>r</kbd> to reply, <kbd>1</kbd> for “commit it”, <kbd>a</kbd> for servers.") + "</div>";
    }
    screen.innerHTML = html;
    fresh = {};
  }

  // ---- Input ---------------------------------------------------------------

  function flashKey(k) {
    var b = document.querySelector('.keycaps [data-key="' + (k === " " ? " " : k) + '"]');
    if (!b) return;
    b.classList.remove("hit"); void b.offsetWidth; b.classList.add("hit");
  }
  function touch() {
    if (S.touched) return;
    S.touched = true; S.hint = false;
    term.classList.remove("invite");
    render();
  }
  term.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    touch();
    if (handle(e.key)) { e.preventDefault(); flashKey(e.key); }
  });
  // Clicking a row selects it; clicking it again is Enter
  term.addEventListener("pointerdown", function (e) {
    touch();
    var row = e.target.closest("[data-key]"), srow = e.target.closest("[data-srow]");
    if (row && term.contains(row)) {
      S.lastKey = Date.now();
      if (S.sel === row.dataset.key) handle("Enter"); else { select(row.dataset.key); render(); }
    } else if (srow) { S.ssel = +srow.dataset.srow; render(); }
  });

  // Keys come in through a hidden text box (see .demo-keys), so browser
  // extensions with vim keys leave them alone, except on touch screens,
  // where focusing it would open the on-screen keyboard.
  function focusDemo() { (keys && !touchOnly ? keys : term).focus({ preventScroll: true }); }
  function focused() { return term.contains(document.activeElement); }
  term.addEventListener("click", focusDemo);
  term.addEventListener("focus", function () { if (keys && !touchOnly) keys.focus({ preventScroll: true }); });
  term.addEventListener("focusin", function () { term.classList.add("live"); });
  term.addEventListener("focusout", function () { setTimeout(function () { if (!focused()) term.classList.remove("live"); }, 0); });
  if (keys) keys.addEventListener("input", function () { keys.value = ""; });

  // While the demo is on screen, its keys work from anywhere on the page
  // (not Space or Enter, which the page needs), so you can just start typing.
  var pageKeys = "jkgGynrpdXa?1234DLOK";
  var onScreen = false;
  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!onScreen || focused() || term.contains(e.target)) return;
    var el = document.activeElement;
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(el.tagName))) return;
    if (e.key.length !== 1 || pageKeys.indexOf(e.key) < 0) return;
    e.preventDefault();
    focusDemo();
    touch();
    handle(e.key);
    flashKey(e.key);
  });
  document.querySelectorAll(".keycaps [data-key]").forEach(function (b) {
    // Pressing a key with a mouse or finger leaves focus on the demo, so it
    // stays live (and keeps its keys) through the press.
    b.addEventListener("pointerdown", function (e) { if (focused()) e.preventDefault(); });
    b.addEventListener("click", function () {
      touch();
      handle(b.dataset.key);
      flashKey(b.dataset.key);
      if (!touchOnly) focusDemo();
    });
  });

  // ---- Showing that it's playable -------------------------------------------
  // The first time the demo is on screen it has the finished checkout
  // session commit its work, then moves to the next finished one, with the
  // keycaps going down, then hands over. Any input stops it.

  var script = [["1", 1600], ["Enter", 1100], ["j", 3200]];
  var shown = false;
  function attract() {
    if (shown || S.touched) return;
    shown = true;
    init();
    render();
    if (reduced) { invite(); return; }
    var i = 0;
    (function next() {
      if (S.touched) return;
      if (i >= script.length) { setTimeout(invite, 1500); return; }
      var k = script[i][0], wait = script[i][1];
      i++;
      setTimeout(function () {
        if (S.touched) return;
        handle(k);
        if (k.length > 1 || !S.reply || k === "r" || /^[1-9]$/.test(k)) flashKey(k);
        next();
      }, wait);
    })();
  }
  function invite() {
    if (S.touched) return;
    S.hint = true;
    term.classList.add("invite");
    render();
  }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        onScreen = e.intersectionRatio >= 0.4;
        if (e.intersectionRatio >= 0.6) setTimeout(attract, 500);
      });
    }, { threshold: [0, 0.4, 0.6] }).observe(term);
  }

  // ---- Time ------------------------------------------------------------------

  setInterval(function () {
    advance();
    if (!document.hidden) render();
  }, 1000);

  init();
  render();
})();
