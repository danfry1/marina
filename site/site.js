// The page's small interactions: copy buttons, tabs, the quick-reply card and
// the harbour. The inbox demo is demo.js.
(function () {
  "use strict";

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // Copy buttons copy exactly the commands shown, without the prompts
  var status = document.getElementById("copy-status");
  document.querySelectorAll(".copy").forEach(function (b) {
    var timer;
    b.addEventListener("click", function () {
      var pre = b.parentNode.querySelector("pre").cloneNode(true);
      pre.querySelectorAll(".p").forEach(function (p) { p.remove(); });
      navigator.clipboard.writeText(pre.textContent.trim()).then(function () {
        b.classList.add("done");
        status.textContent = "Copied";
        clearTimeout(timer);
        timer = setTimeout(function () { b.classList.remove("done"); status.textContent = ""; }, 1600);
      });
    });
  });

  // Tabs, each list on its own, with arrow keys between them
  document.querySelectorAll('[role="tablist"]').forEach(function (list) {
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    function select(tab) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute("aria-selected", on);
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      });
      tab.focus({ preventScroll: true });
    }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { select(t); });
      t.addEventListener("keydown", function (e) {
        var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (d) { e.preventDefault(); select(tabs[(i + d + tabs.length) % tabs.length]); }
      });
    });
  });

  // Plays an element's entrance once, when it first comes into view
  function onView(el, fn, ratio) {
    if (!el) return;
    if (!("IntersectionObserver" in window)) { fn(); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); fn(); } });
    }, { threshold: ratio || 0.4 });
    io.observe(el);
  }

  // ---- The quick-reply card: a finished session, and a reply from marina ---

  var pcScreen = document.getElementById("pc-screen");
  var pcState = document.getElementById("pc-state");
  var done =
    '<span class="ok">⏺</span> <b>Bash</b>(pnpm test checkout)\n  <span class="dim">⎿  48 passed</span>\n\n' +
    '⏺ Migration applied and the checkout tests pass (48). Ready for review.\n';
  var box = '\n<span class="dim">' + "─".repeat(44) + '</span>\n> \n<span class="dim">' + "─".repeat(44) + "</span>";
  var replies = {
    commit: { say: "commit it", run: 'git commit -m "Saved cards behind the payments flag"', out: "[saved-cards 3f9c2e1] 9 files changed",
      then: "Committed as 3f9c2e1 on saved-cards. Want me to push it?" },
    push: { say: "push it", run: "git push -u origin saved-cards", out: "branch 'saved-cards' set up to track 'origin/saved-cards'",
      then: "Pushed. Want me to open a PR?" },
    test: { say: "run the tests", run: "pnpm test", out: "214 passed", then: "All 214 tests pass." },
  };
  var pcTimers = [];
  function pcShow(html, state) { pcScreen.innerHTML = html; pcState.textContent = state; }
  function quickReply(name) {
    var r = replies[name];
    pcTimers.forEach(clearTimeout);
    document.querySelectorAll("[data-pc]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.pc === name); });
    var asked = done + '\n<span class="dim">&gt; ' + esc(r.say) + "</span>\n\n";
    var ran = asked + '<span class="ok">⏺</span> <b>Bash</b>(' + esc(r.run) + ")\n";
    var steps = [
      [0, asked + '<span class="warn">✻ Thinking…</span> <span class="dim">(esc to interrupt)</span>', "working"],
      [900, ran + '  <span class="dim">⎿  Running…</span>', "working"],
      [2000, ran + '  <span class="dim">⎿  ' + esc(r.out) + "</span>\n\n⏺ " + esc(r.then) + "\n" + box, "your turn"],
    ];
    if (reduced) steps = [steps[2]];
    steps.forEach(function (s) { pcTimers.push(setTimeout(function () { pcShow(s[1], s[2]); }, reduced ? 0 : s[0])); });
  }
  document.querySelectorAll("[data-pc]").forEach(function (b) {
    b.addEventListener("click", function () { quickReply(b.dataset.pc); });
  });
  pcShow(done + box, "your turn");

  // ---- The harbour: servers berthed at their ports -------------------------

  var ships = [
    { port: 3000, project: "checkout", cmd: "next dev", via: "claude·checkout", cpu: "1.2%", mem: "380MB", up: "2h", branch: "saved-cards", pid: 48213 },
    { port: 5432, project: "checkout", cmd: "postgres", via: "docker", cpu: "0.1%", mem: "64MB", up: "6d", container: "checkout-db-1" },
    { port: 8080, project: "api", cmd: "cargo run", via: "codex·api", cpu: "0.4%", mem: "42MB", up: "40m", lan: true },
    { port: 5173, project: "web", cmd: "vite", via: "claude·web", cpu: "0.8%", mem: "210MB", up: "5h" },
    { port: 4321, project: "docs", cmd: "astro dev", via: "claude·ended", cpu: "0.2%", mem: "120MB", up: "1d", orphan: true },
    { port: 6006, project: "search", cmd: "storybook", via: "codex·search", cpu: "164%", mem: "2.9GB", up: "3d", heavy: true },
  ];
  var berths = document.getElementById("berths");
  var out = document.getElementById("harbour-out");
  ships.forEach(function (s, i) {
    var flag = s.heavy ? '<span class="flag">⚠ 164% cpu</span>'
      : s.orphan ? '<span class="flag">session ended</span>' : "";
    var b = document.createElement("div");
    b.className = "berth" + (s.orphan ? " adrift" : "");
    b.innerHTML =
      '<span class="num">:' + s.port + '</span><span class="rope" aria-hidden="true"></span>' +
      '<div class="boat' + (s.heavy ? " heavy" : "") + (s.lan ? " lan" : "") + '" style="--i:' + i + '">' +
      '<div class="proj">' + esc(s.project) + '</div><div class="cmdl">' + esc(s.cmd) + "</div>" +
      '<span class="via' + (s.via === "docker" ? " docker" : "") + '">' + esc(s.via) + "</span><br>" + flag + "</div>" +
      '<span class="empty">free</span>';
    s.el = b;
    berths.appendChild(b);
  });

  function pad(s, n) { s = String(s); return s.length >= n ? s + " " : s + " ".repeat(n - s.length); }
  function here() { return ships.filter(function (s) { return !s.gone; }); }
  function line(cmd, lines) {
    var html = '<span class="p">$</span> <span class="o">' + esc(cmd) + "</span>\n" + lines.join("\n");
    out.innerHTML = (out.innerHTML ? out.innerHTML + "\n" : "") + html;
    out.scrollTop = out.scrollHeight;
  }
  function flash(s) {
    s.el.classList.remove("hit"); void s.el.offsetWidth; s.el.classList.add("hit");
    setTimeout(function () { s.el.classList.remove("hit"); }, 1600);
  }
  function sink(s) { s.gone = true; s.el.classList.add("gone"); }
  var runs = {
    ls: function () {
      var rows = here();
      if (!rows.length) return line("marina ls", ["no dev targets running"]);
      line("marina ls", ['<span class="o">' + pad("PROJECT", 9) + pad("COMMAND", 10) + pad("PORT", 8) + pad("CPU", 6) + pad("MEM", 7) + "VIA</span>"]
        .concat(rows.map(function (s) {
          var t = pad(s.project, 9) + pad(s.cmd, 10) + pad(":" + s.port + (s.lan ? "!" : ""), 8) + pad(s.cpu, 6) + pad(s.mem, 7) + s.via;
          return s.heavy ? '<span class="r">' + esc(t) + "</span>" : esc(t);
        })));
    },
    who: function () {
      var s = ships[0];
      flash(s);
      line("marina who 3000", [esc(":3000  checkout · next dev · pid " + s.pid + " · up 2h · saved-cards · ~/dev/checkout")]);
    },
    orphaned: function () {
      var lost = here().filter(function (s) { return s.orphan; });
      if (!lost.length) return line("marina kill --orphaned", ["no dev targets match"]);
      line("marina kill --orphaned", lost.map(function (s) { return "killing " + s.project + " :" + s.port + " (3 pids)"; }));
      lost.forEach(sink);
    },
    free: function () {
      var s = ships[5];
      if (s.gone) return line("marina free 6006", [":6006  free"]);
      line("marina free 6006", [":6006  freed — stopped search · storybook"]);
      sink(s);
    },
    reset: function () {
      ships.forEach(function (s) { s.gone = false; s.el.classList.remove("gone"); });
      out.innerHTML = "";
      runs.ls();
    },
  };
  document.querySelectorAll("[data-run]").forEach(function (b) {
    b.addEventListener("click", function () { runs[b.dataset.run](); });
  });
  onView(berths, function () { runs.ls(); }, 0.3);

})();
