//! Drawing for agent control: the inbox (a list of session cards beside the
//! selected session's detail) and the preview pane, which shows the same
//! detail under the project view.
//!
//! The detail is built for "what is going on here?" at a glance: a fixed
//! context header (repo, task, branch and changes, servers, PR, where it
//! runs), then what you asked, Claude's status recap, and its reply —
//! scrollable — or the session's live screen.

use ratatui::layout::Rect;
use ratatui::style::{Color, Modifier, Style};
use ratatui::text::{Line, Span};
use ratatui::widgets::{Block, Paragraph};
use ratatui::Frame;
use unicode_width::UnicodeWidthChar;

use super::control::PreviewMode;
use super::format::{fmt_age, tildify, unix_now};
use super::state::{App, Entry};
use crate::model::Agent;

const DIM: Style = Style::new().fg(Color::DarkGray);

/// The state dot: red needs you, cyan done (hollow once read), yellow
/// working, grey untouched for days or set aside.
fn dot(app: &App, a: &Agent, now: u64) -> Span<'static> {
    let (c, color) = match app.inbox_urgency(a, now) {
        0 => ("●", Color::Red),
        1 => ("●", Color::Cyan),
        2 => ("◐", Color::Yellow),
        _ if a.is_stale(now) || app.is_aside(a) => ("○", Color::DarkGray),
        // finished and read: still done, just not new
        _ => ("○", Color::Cyan),
    };
    Span::styled(c, Style::new().fg(color).add_modifier(Modifier::BOLD))
}

/// `pixgolf #d62d` — the session label without the agent name, unless it
/// isn't Claude Code (then `opencode·marina`).
fn short_label(app: &App, a: &Agent) -> String {
    let label = app.agent_label(a);
    if a.name == "claude" {
        label
            .strip_prefix("claude·")
            .map(String::from)
            .unwrap_or(label)
    } else {
        label
    }
}

/// The one line a card says: what it wants from you, what it's running,
/// or (parked) what it's about.
fn row_text(app: &App, a: &Agent, now: u64) -> String {
    let s = a.summary.as_ref();
    match app.inbox_urgency(a, now) {
        0 => match a.pending_tool() {
            Some(t) => format!("approve: {t}"),
            None => match s.and_then(|s| s.ask()) {
                Some(q) => format!("answer: {q}"),
                None => "is asking you something — p to see it".into(),
            },
        },
        2 => {
            let shells: Vec<&str> = a.shells().map(|c| c.label.as_str()).collect();
            let subs = subagents_running(a);
            match (shells.is_empty(), subs) {
                (false, Some(subs)) => return format!("$ {} · {subs}", shells.join(", ")),
                (true, Some(subs)) => return subs,
                _ => {}
            }
            if !shells.is_empty() {
                format!("$ {}", shells.join(", "))
            } else if let Some(t) = a.pending_tool() {
                t
            } else {
                a.title()
                    .map(String::from)
                    .unwrap_or_else(|| "working".into())
            }
        }
        1 => s
            .and_then(|s| s.ask())
            .or_else(|| s.and_then(|s| s.did()))
            .or_else(|| a.title().map(String::from))
            .unwrap_or_default(),
        _ => a
            .title()
            .map(String::from)
            .or_else(|| s.and_then(|s| s.did()))
            .unwrap_or_default(),
    }
}

/// `2 subagents: Review the PR, Find the flaky test` — what its running
/// subagents are doing, if any are.
fn subagents_running(a: &Agent) -> Option<String> {
    let running: Vec<&str> = a
        .subagents
        .iter()
        .filter(|s| s.running)
        .map(|s| s.task.as_str())
        .collect();
    match running.len() {
        0 => None,
        1 => Some(format!("subagent: {}", running[0])),
        n => Some(format!("{n} subagents: {}", running.join(", "))),
    }
}

/// The detail's SUBAGENTS section: each running one with what it's on,
/// then the recently finished with what they last said.
fn subagent_lines(a: &Agent, now: u64, w: usize) -> Vec<Line<'static>> {
    if a.subagents.is_empty() {
        return Vec::new();
    }
    let running = a.subagents_running();
    let done = a.subagents.len() - running;
    let mut head = vec![format!(" SUBAGENTS")];
    if running > 0 {
        head.push(format!("{running} running"));
    }
    if done > 0 {
        head.push(format!("{done} done lately"));
    }
    let color = if running > 0 {
        Color::Yellow
    } else {
        Color::DarkGray
    };
    let mut out = vec![
        Line::raw(""),
        Line::styled(
            head.join(" · "),
            Style::new().fg(color).add_modifier(Modifier::BOLD),
        ),
    ];
    for s in a.subagents.iter().take(6) {
        let mut text = s.task.clone();
        if let Some(k) = s.kind.as_deref().filter(|k| *k != "general-purpose") {
            text.push_str(&format!(" · {k}"));
        }
        let (mark, style, tail) = if s.running {
            let since = s.started.map(|t| fmt_age(now.saturating_sub(t)));
            let doing = s.doing.clone().unwrap_or_else(|| "thinking".into());
            (
                "◐",
                Style::new().fg(Color::Yellow),
                match since {
                    Some(t) => format!(" · {t} · {doing}"),
                    None => format!(" · {doing}"),
                },
            )
        } else {
            let said = s
                .said
                .as_deref()
                .map(|t| format!(" — {}", first_sentence(t)))
                .unwrap_or_default();
            (
                "✓",
                DIM,
                format!(" · {} ago{said}", fmt_age(now.saturating_sub(s.updated))),
            )
        };
        out.push(Line::styled(
            clip(&format!("   {mark} {text}{tail}"), w.saturating_sub(1)),
            style,
        ));
    }
    if a.subagents.len() > 6 {
        out.push(Line::styled(
            format!("   … and {} more", a.subagents.len() - 6),
            DIM,
        ));
    }
    out
}

pub(crate) fn first_sentence(s: &str) -> String {
    let line = first_line(s);
    match line.find(". ") {
        Some(i) if i > 20 => line[..=i].to_string(),
        _ => line,
    }
}

/// Clip to `w` columns with `…`.
fn clip(s: &str, w: usize) -> String {
    if s.chars().count() <= w {
        s.to_string()
    } else {
        let mut c: String = s.chars().take(w.saturating_sub(1)).collect();
        c.push('…');
        c
    }
}

/// The inbox list: one line per session under what-to-do headings, parked
/// and ended sessions folded behind a row each. Records each row for mouse
/// hits, and keeps the selection in view.
pub(crate) fn render_list(frame: &mut Frame, app: &mut App, area: Rect) {
    app.ctl.list_rect = area;
    let now = unix_now();
    let inner_w = area.width.saturating_sub(2) as usize;
    let inner_h = area.height.saturating_sub(2) as usize;
    let selected = app.selected.clone();
    let hi = Style::new().bg(Color::Indexed(236));
    let mut rows: Vec<(Line<'static>, Option<Entry>)> = Vec::new();
    // labels line up in one column, so the states and titles do too
    let label_w = app
        .display
        .iter()
        .filter_map(|e| match e {
            Entry::Agent(pid) => app.snapshot.agents.iter().find(|a| a.pid == *pid),
            _ => None,
        })
        .map(|a| {
            short_label(app, a).chars().count() + if app.tree_mates(a).is_empty() { 0 } else { 3 }
        })
        .max()
        .unwrap_or(0)
        .min(inner_w / 3);
    // one session per line, like a terminal's agents panel:
    // ▌ ● label      state      title ……… age
    let line = |sel: bool,
                dot: Span<'static>,
                label: String,
                label_style: Style,
                state: Span<'static>,
                text: String,
                text_style: Style,
                age: String| {
        let label = format!("{:<label_w$}", clip(&label, label_w));
        let state = Span::styled(format!("{:<11}", state.content), state.style);
        let fixed = 4 + label.chars().count() + 2 + 11 + age.chars().count() + 1;
        // a space before the age, always
        let text = clip(&text, inner_w.saturating_sub(fixed + 1));
        let pad = inner_w.saturating_sub(fixed + text.chars().count());
        let l = Line::from(vec![
            Span::styled(if sel { "▌" } else { " " }, Style::new().fg(Color::Magenta)),
            Span::raw(" "),
            dot,
            Span::raw(" "),
            Span::styled(label, label_style),
            Span::raw("  "),
            state,
            Span::styled(text, text_style),
            Span::raw(" ".repeat(pad)),
            Span::styled(age, DIM),
            Span::raw(" "),
        ]);
        if sel {
            l.patch_style(hi)
        } else {
            l
        }
    };
    let entries = app.display.clone();
    for e in &entries {
        match e {
            Entry::Agent(pid) => {
                let Some(a) = app.snapshot.agents.iter().find(|a| a.pid == *pid) else {
                    continue;
                };
                let urgency = app.inbox_urgency(a, now);
                let age = if a.is_working(now) {
                    "now".to_string()
                } else {
                    match a.settled_at() {
                        0 => String::new(),
                        t => fmt_age(now.saturating_sub(t)),
                    }
                };
                let mates = app.tree_mates(a);
                let mut label = short_label(app, a);
                if !mates.is_empty() {
                    label.push_str(&format!(" ⇄{}", mates.len()));
                }
                // looking at a finished session doesn't change how its row
                // reads: done stays done, and only days untouched goes grey
                let unread = app.is_unread(a, now);
                // set aside (d) reads as idle too: you said it can wait
                let stale = urgency == 3 && (a.is_stale(now) || app.is_aside(a));
                let label_style = if stale {
                    Style::new().fg(Color::Gray)
                } else {
                    Style::new().fg(Color::Magenta).add_modifier(Modifier::BOLD)
                };
                let text_style = match urgency {
                    0 => Style::new().fg(Color::Red),
                    2 => Style::new().fg(Color::Yellow),
                    _ if stale => DIM,
                    _ if unread => Style::new().fg(Color::White).add_modifier(Modifier::BOLD),
                    _ => Style::new().fg(Color::White),
                };
                let state = match urgency {
                    0 => Span::styled(
                        "needs you",
                        Style::new().fg(Color::Red).add_modifier(Modifier::BOLD),
                    ),
                    2 => Span::styled("working", Style::new().fg(Color::Yellow)),
                    _ if stale => Span::styled("idle", DIM),
                    _ if unread => Span::styled(
                        "done",
                        Style::new().fg(Color::Cyan).add_modifier(Modifier::BOLD),
                    ),
                    _ => Span::styled("done", Style::new().fg(Color::Cyan)),
                };
                // what it's asking when it needs you; otherwise its title,
                // which stays put while it works
                let text = match urgency {
                    0 => row_text(app, a, now),
                    _ => a
                        .title()
                        .map(str::to_string)
                        .unwrap_or_else(|| row_text(app, a, now)),
                };
                let sel = selected.as_ref() == Some(e);
                rows.push((
                    line(
                        sel,
                        dot(app, a, now),
                        label,
                        label_style,
                        state,
                        text,
                        text_style,
                        age,
                    ),
                    Some(e.clone()),
                ));
            }
            Entry::Fold(which) => {
                let (name, n, open) = if *which == 0 {
                    let n = app
                        .snapshot
                        .agents
                        .iter()
                        .filter(|a| app.matches_agent(a) && app.inbox_urgency(a, now) >= 3)
                        .count();
                    ("PARKED", n, app.ctl.parked_open)
                } else {
                    ("ENDED", app.snapshot.ended.len(), app.ctl.ended_open)
                };
                if !rows.is_empty() {
                    rows.push((Line::raw(""), None));
                }
                let what = match (*which, open) {
                    (0, true) => "Enter hides · X ends them all".to_string(),
                    (_, true) => "Enter hides".to_string(),
                    (0, false) => "finished, nothing asked · Enter shows · X ends them".to_string(),
                    _ => "Enter shows · Enter on one resumes it".to_string(),
                };
                let sel = selected.as_ref() == Some(e);
                let l = Line::from(vec![
                    Span::styled(if sel { "▌" } else { " " }, Style::new().fg(Color::Magenta)),
                    Span::styled(
                        format!("{} {name} · {n}", if open { "▾" } else { "▸" }),
                        DIM.add_modifier(Modifier::BOLD),
                    ),
                    Span::styled(format!("  {what}"), DIM),
                ]);
                rows.push((if sel { l.patch_style(hi) } else { l }, Some(e.clone())));
            }
            Entry::Ended(id) => {
                let Some(x) = app.snapshot.ended.iter().find(|x| &x.id == id) else {
                    continue;
                };
                let dir = x
                    .cwd
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default();
                let label = if x.agent == "claude" {
                    dir
                } else {
                    format!("{}·{dir}", x.agent)
                };
                let text = x
                    .summary
                    .title
                    .clone()
                    .or_else(|| x.summary.did())
                    .unwrap_or_default();
                let sel = selected.as_ref() == Some(e);
                rows.push((
                    line(
                        sel,
                        Span::styled("◌", DIM),
                        label,
                        Style::new().fg(Color::Gray),
                        Span::styled("ended", DIM),
                        text,
                        DIM,
                        fmt_age(now.saturating_sub(x.at)),
                    ),
                    Some(e.clone()),
                ));
            }
            _ => {}
        }
    }

    // scroll so the selected row is visible
    let sel_row = rows
        .iter()
        .position(|(_, e)| e.is_some() && *e == selected)
        .unwrap_or(0);
    let mut top = app.ctl.list_top.min(rows.len().saturating_sub(1));
    if sel_row < top {
        top = sel_row.saturating_sub(1); // with its heading
    } else if sel_row + 1 > top + inner_h {
        top = (sel_row + 1).saturating_sub(inner_h);
    }
    app.ctl.list_top = top;
    app.ctl.hits = rows
        .iter()
        .enumerate()
        .skip(top)
        .take(inner_h)
        .filter_map(|(i, (_, e))| e.clone().map(|e| (area.y + 1 + (i - top) as u16, e)))
        .collect();
    let lines: Vec<Line> = rows
        .into_iter()
        .skip(top)
        .take(inner_h)
        .map(|(l, _)| l)
        .collect();
    let title = {
        let count = |r: u8| {
            app.snapshot
                .agents
                .iter()
                .filter(|a| app.inbox_urgency(a, now) == r)
                .count()
        };
        let mut parts: Vec<String> = Vec::new();
        for (n, what) in [
            (count(0), "need you"),
            (count(1), "your turn"),
            (count(2), "working"),
        ] {
            if n > 0 {
                parts.push(format!("{n} {what}"));
            }
        }
        if parts.is_empty() {
            parts.push("nothing needs you".into());
        }
        clip(
            &format!(
                " {}▸ INBOX · servers (a) │ {} ",
                if app.demo { "DEMO · " } else { "" },
                parts.join(" · ")
            ),
            inner_w,
        )
    };
    frame.render_widget(
        Paragraph::new(lines).block(Block::bordered().title(title)),
        area,
    );
}

/// The selected session's detail, in `area`: fixed context header, then
/// the conversation (or live screen), scrolled by `ctl.detail_scroll`.
pub(crate) fn render_detail(frame: &mut Frame, app: &mut App, area: Rect) {
    app.ctl.detail_rect = area;
    let inner_w = area.width.saturating_sub(2) as usize;
    let inner_h = area.height.saturating_sub(2) as usize;
    if let Some(e) = app.selected_ended().cloned() {
        render_ended(frame, app, area, &e);
        return;
    }
    let Some(a) = app.selected_agent() else {
        frame.render_widget(
            Paragraph::new(Line::styled(" select a session", DIM)).block(Block::bordered()),
            area,
        );
        return;
    };
    let mode = app.detail_mode(a);
    let head = header_lines(app, a, inner_w, mode);
    let room = inner_h.saturating_sub(head.len());
    let body = match mode {
        PreviewMode::Reply => conversation_lines(a, inner_w),
        PreviewMode::Screen => {
            // a terminal's last row is at the bottom: so is the screen's,
            // with its input box, however few rows it has
            let rows = screen_lines(app, a, inner_w);
            let mut pad = vec![Line::raw(""); room.saturating_sub(rows.len())];
            pad.extend(rows);
            pad
        }
    };
    // the screen sticks to its bottom (the prompt); prose starts at the top
    let max = body.len().saturating_sub(room);
    let offset = app.ctl.detail_scroll.min(max);
    let scroll = match mode {
        PreviewMode::Screen => max.saturating_sub(offset),
        PreviewMode::Reply => offset,
    };
    let more_below = scroll < max;
    let mut lines = head;
    lines.extend(body.into_iter().skip(scroll).take(room));
    let interactive = a.host.as_ref().is_some_and(|h| h.kind.interactive());
    let mut hints = vec!["Enter jump"];
    if interactive {
        hints.push("r reply");
        if !app.ctl.quick.is_empty() {
            hints.push("1-9 quick reply");
        }
        if app.waiting_on_you(a) {
            hints.push("y/n answer");
        }
        hints.push(match mode {
            PreviewMode::Reply => "p screen",
            PreviewMode::Screen => "p conversation",
        });
    }
    if a.git.is_some_and(|g| !g.is_clean()) {
        hints.push("D diff");
    }
    if max > 0 {
        hints.push("[ ] scroll");
    }
    let bottom = format!(
        " {}{} ",
        hints.join(" · "),
        if more_below { " · ↓ more" } else { "" }
    );
    let block = Block::bordered().title_bottom(Line::styled(bottom, DIM));
    frame.render_widget(Paragraph::new(lines).block(block), area);
    // keep the stored offset in range, so scrolling back responds at once
    app.ctl.detail_scroll = offset;
}

/// An exited session: where it was, what it last said, and how to resume.
fn render_ended(frame: &mut Frame, app: &mut App, area: Rect, e: &crate::transcript::Ended) {
    let w = area.width.saturating_sub(2) as usize;
    let inner_h = area.height.saturating_sub(2) as usize;
    let now = unix_now();
    let name = e
        .cwd
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut head = vec![Line::from(vec![
        Span::styled(" ◌ ", DIM),
        Span::styled(
            name,
            Style::new().fg(Color::Gray).add_modifier(Modifier::BOLD),
        ),
        Span::styled(
            format!(
                " · ended {} ago · session {}",
                fmt_age(now.saturating_sub(e.at)),
                crate::launcher::short_id(&e.id, 8)
            ),
            DIM,
        ),
    ])];
    if let Some(t) = &e.summary.title {
        head.push(Line::styled(
            format!(" {}", clip(t, w.saturating_sub(1))),
            Style::new().fg(Color::White).add_modifier(Modifier::BOLD),
        ));
    }
    let mut meta = format!(" {}", tildify(&e.cwd.display().to_string()));
    if let Some(pr) = &e.summary.pr_url {
        let short = pr
            .rsplit_once("/pull/")
            .map(|(_, n)| format!("PR #{n}"))
            .unwrap_or_else(|| pr.clone());
        meta.push_str(&format!(" · {short}"));
    }
    head.push(Line::styled(clip(&meta, w), DIM));
    // no screen to read once it's exited: its last turn, from the transcript
    head.push(Line::styled(
        format!(" ─ its last turn {}", "─".repeat(w.saturating_sub(17))),
        DIM,
    ));
    let body = summary_lines(&e.summary, &e.agent, w, true);
    let room = inner_h.saturating_sub(head.len());
    let max = body.len().saturating_sub(room);
    let offset = app.ctl.detail_scroll.min(max);
    head.extend(body.into_iter().skip(offset).take(room));
    let hint = match crate::launch::here() {
        Some(p) => format!(" Enter resumes it in {} · [ ] scroll ", p.name()),
        None => " Enter shows how to resume it · [ ] scroll ".into(),
    };
    frame.render_widget(
        Paragraph::new(head).block(Block::bordered().title_bottom(Line::styled(hint, DIM))),
        area,
    );
    app.ctl.detail_scroll = offset;
}

/// Who and where, then what's needed of you, what it did, and one line of
/// context — always visible above the full conversation.
/// Above the live screen, only what the screen can't say: where it runs,
/// and the branch and changes; the conversation gets the summary too.
fn header_lines(app: &App, a: &Agent, w: usize, mode: PreviewMode) -> Vec<Line<'static>> {
    let now = unix_now();
    let mut out = Vec::new();
    let urgency = app.inbox_urgency(a, now);
    let state = match urgency {
        0 => Span::styled(
            "needs you",
            Style::new().fg(Color::Red).add_modifier(Modifier::BOLD),
        ),
        2 => Span::styled(a.activity(now), Style::new().fg(Color::Yellow)),
        _ => Span::styled(
            format!("idle {}", fmt_age(now.saturating_sub(a.settled_at()))),
            DIM,
        ),
    };
    let place = a
        .host
        .as_ref()
        .map(|h| h.short())
        .unwrap_or_else(|| "no terminal".into());
    // a full context window degrades answers: nudge toward /clear
    let context = match a.summary.as_ref().and_then(|s| s.context_tokens) {
        Some(n) if n >= 700_000 => Span::styled(
            format!(" · {}k context — time to /clear", n / 1000),
            Style::new().fg(Color::Red),
        ),
        Some(n) if n >= 400_000 => Span::styled(
            format!(" · {}k context", n / 1000),
            Style::new().fg(Color::Yellow),
        ),
        Some(n) => Span::styled(format!(" · {}k context", n / 1000), DIM),
        None => Span::raw(""),
    };
    out.push(Line::from(vec![
        Span::raw(" "),
        dot(app, a, now),
        Span::raw(" "),
        Span::styled(
            short_label(app, a),
            Style::new().fg(Color::Magenta).add_modifier(Modifier::BOLD),
        ),
        Span::styled(" · ", DIM),
        state,
        Span::styled(format!(" · {place}"), DIM),
        context,
    ]));
    let full = mode == PreviewMode::Reply;
    if let Some(t) = a.title().filter(|_| full) {
        out.push(Line::styled(
            format!(" {}", clip(t, w.saturating_sub(1))),
            Style::new().fg(Color::White).add_modifier(Modifier::BOLD),
        ));
    }
    // why it's in this group, and how marina knows
    if full {
        out.push(Line::styled(
            format!(
                " why: {}",
                clip(&app.inbox_reason(a, now), w.saturating_sub(7))
            ),
            DIM,
        ));
    }
    // say up front what marina can't do here, not after a keystroke fails
    let interactive = a.host.as_ref().is_some_and(|h| h.kind.interactive());
    if !interactive && urgency == 1 {
        let place = match &a.host {
            Some(h) => h.describe(),
            None => "a terminal marina can't reach".into(),
        };
        out.push(Line::styled(
            clip(
                &format!(" it's in {place}: marina can't type there — Enter jumps to it"),
                w.saturating_sub(1),
            ),
            Style::new().fg(Color::Yellow),
        ));
    }
    let s = a.summary.as_ref();
    let section =
        |out: &mut Vec<Line<'static>>, title: &str, color: Color, text: &str, style: Style| {
            out.push(Line::raw(""));
            out.push(Line::styled(
                format!(" {title}"),
                Style::new().fg(color).add_modifier(Modifier::BOLD),
            ));
            for l in wrap(text, w.saturating_sub(3)).into_iter().take(5) {
                out.push(Line::styled(format!("   {l}"), style));
            }
        };
    let white = Style::new().fg(Color::White);
    match urgency {
        _ if !full => {}
        0 => {
            let what = match a.pending_tool() {
                Some(t) => format!("It wants to run {t}"),
                None => s
                    .and_then(|s| s.ask())
                    .unwrap_or_else(|| "It's asking you something — p shows its screen".into()),
            };
            let keys = if a.host.as_ref().is_some_and(|h| h.kind.interactive()) {
                "  —  y approve · n reject · r reply"
            } else {
                "  —  Enter to answer it there"
            };
            section(
                &mut out,
                "NEEDS YOU",
                Color::Red,
                &format!("{what}{keys}"),
                white,
            );
        }
        2 => {
            let shells: Vec<String> = a.shells().map(|c| format!("$ {}", c.label)).collect();
            let doing = if shells.is_empty() {
                a.pending_tool().unwrap_or_else(|| "thinking".into())
            } else {
                shells.join(" · ")
            };
            section(&mut out, "WORKING", Color::Yellow, &doing, white);
        }
        _ => {
            if let Some(ask) = s.and_then(|s| s.ask()) {
                section(&mut out, "YOUR TURN", Color::Cyan, &ask, white);
            }
        }
    }
    if let Some(did) = s.and_then(|s| s.did()).filter(|_| full) {
        if Some(&did) != s.and_then(|s| s.ask()).as_ref() {
            section(
                &mut out,
                "WHAT IT DID",
                Color::DarkGray,
                &did,
                Style::new().fg(Color::Gray).add_modifier(Modifier::ITALIC),
            );
        }
    }
    if full {
        out.extend(subagent_lines(a, now, w));
        out.push(Line::raw(""));
    }
    // context, in one line: where, branch and changes, PR, servers, mates
    let mut meta: Vec<Span<'static>> = vec![Span::styled(
        format!(" {}", tildify(&a.cwd.display().to_string())),
        DIM,
    )];
    if let Some(b) = &a.git_branch {
        meta.push(Span::styled(format!(" · {b}"), DIM));
    }
    if let Some(g) = a.git {
        let style = if g.is_clean() {
            Style::new().fg(Color::Green)
        } else {
            Style::new().fg(Color::Yellow)
        };
        meta.push(Span::styled(format!(" · {}", g.describe()), style));
    }
    if let Some(pr) = s.and_then(|s| s.pr_url.as_deref()) {
        let short = pr
            .rsplit_once("/pull/")
            .map(|(_, n)| format!("PR #{n}"))
            .unwrap_or_else(|| pr.to_string());
        meta.push(Span::styled(format!(" · {short}"), DIM));
    }
    let servers: Vec<String> = app
        .agent_servers(a)
        .iter()
        .filter_map(|t| t.ports.first().map(|p| format!(":{p}")))
        .collect();
    if !servers.is_empty() {
        let open = if app.agent_urls(a).is_empty() {
            ""
        } else {
            " (O opens it)"
        };
        meta.push(Span::styled(
            format!(" · serving {}{open}", servers.join(" ")),
            DIM,
        ));
    }
    let mates = app.tree_mates(a);
    if !mates.is_empty() {
        let clash = a.is_working(now) && mates.iter().any(|m| m.is_working(now));
        let names: Vec<String> = mates.iter().map(|m| short_label(app, m)).collect();
        meta.push(Span::styled(
            format!(" · ⇄ same tree as {}", names.join(", ")),
            Style::new().fg(if clash { Color::Red } else { Color::Yellow }),
        ));
    }
    out.push(Line::from(meta));
    if a.host.as_ref().is_some_and(|h| h.kind.interactive()) && !app.ctl.quick.is_empty() {
        out.push(Line::styled(
            format!(" quick: {}", clip(&app.quick_hint(), w.saturating_sub(8))),
            DIM,
        ));
    }
    let rule = if full { "conversation" } else { "its screen" };
    out.push(Line::styled(
        format!(
            " ─ {rule} {}",
            "─".repeat(w.saturating_sub(rule.chars().count() + 4))
        ),
        DIM,
    ));
    out
}

/// You asked / Status / Claude: the transcript summary as sections.
fn conversation_lines(a: &Agent, w: usize) -> Vec<Line<'static>> {
    let Some(s) = &a.summary else {
        let interactive = a.host.as_ref().is_some_and(|h| h.kind.interactive());
        return vec![Line::styled(
            if interactive {
                " no transcript for this session — p shows its screen"
            } else {
                " no transcript for this session (marina reads Claude Code's)"
            },
            DIM,
        )];
    };
    // the recap is in the header ("what it did")
    summary_lines(s, &a.name, w, false)
}

/// A transcript summary drawn the way the agent's own TUI shows a turn —
/// what you asked after its prompt mark, its recap, its reply after its
/// bullet — so it reads like the screen, not like a form.
fn summary_lines(
    s: &crate::transcript::Summary,
    agent: &str,
    w: usize,
    with_recap: bool,
) -> Vec<Line<'static>> {
    let (you, bullet) = match agent {
        "codex" => ("›", "•"),
        "opencode" => ("┃", " "),
        _ => (">", "⏺"),
    };
    let w = w.saturating_sub(3);
    let mut out = Vec::new();
    // first row after its mark, the rest under it, as the TUI wraps
    let mark =
        |out: &mut Vec<Line<'static>>, m: &str, style: Style, rows: Vec<Vec<Span<'static>>>| {
            for (n, row) in rows.into_iter().enumerate() {
                let lead = if n == 0 {
                    format!(" {m} ")
                } else {
                    "   ".into()
                };
                let mut spans = vec![Span::styled(lead, style)];
                spans.extend(row);
                out.push(Line::from(spans));
            }
        };
    let grey = Style::new().fg(Color::Gray);
    if let Some(p) = &s.last_prompt {
        let rows = wrap(p, w)
            .into_iter()
            .take(6)
            .map(|l| vec![Span::styled(l, grey)])
            .collect();
        mark(&mut out, you, grey, rows);
        out.push(Line::raw(""));
    }
    let reply = s.last_reply.as_deref().unwrap_or("(nothing yet)");
    let rows = wrap(reply, w).iter().map(|l| md_spans(l)).collect();
    mark(&mut out, bullet, Style::new().fg(Color::White), rows);
    if let Some(r) = s.recap.as_ref().filter(|_| with_recap) {
        out.push(Line::raw(""));
        let italic = DIM.add_modifier(Modifier::ITALIC);
        let rows = wrap(&format!("recap: {}", plain(r)), w)
            .into_iter()
            .map(|l| vec![Span::styled(l, italic)])
            .collect();
        mark(&mut out, "※", DIM, rows);
    }
    out
}

/// The session's screen as its terminal drew it, long rows wrapped to `w`.
fn screen_lines(app: &App, a: &Agent, w: usize) -> Vec<Line<'static>> {
    let interactive = a.host.as_ref().is_some_and(|h| h.kind.interactive());
    if let Some(why) = app.screen_error(a.pid) {
        return vec![Line::styled(format!(" {why}"), DIM)];
    }
    match app.screen_of(a.pid) {
        Some(rows) if !rows.is_empty() => rows
            .iter()
            .flat_map(|r| fit(super::ansi::line(r), w.saturating_sub(1)))
            .map(|mut l| {
                l.spans.insert(0, Span::raw(" "));
                l
            })
            .collect(),
        Some(_) => vec![Line::styled(" (the screen is empty)", DIM)],
        None if interactive => vec![Line::styled(" reading the screen…", DIM)],
        None => vec![Line::styled(
            format!(
                " marina can read the screen of {} sessions only — this is a {}",
                crate::hosts::TYPABLE,
                a.host
                    .as_ref()
                    .map(|h| h.describe())
                    .unwrap_or_else(|| "session with no terminal".into())
            ),
            DIM,
        )],
    }
}

/// A screen row in rows of at most `w` columns, broken at its last space
/// that fits. Rules and box edges (`────`) are cut, not wrapped.
fn fit(line: Line<'static>, w: usize) -> Vec<Line<'static>> {
    let mut cells: Vec<(char, Style)> = line
        .spans
        .iter()
        .flat_map(|s| s.content.chars().map(move |c| (c, s.style)))
        .collect();
    while cells.last().is_some_and(|(c, _)| c.is_whitespace()) {
        cells.pop();
    }
    let width = |c: char| c.width().unwrap_or(0);
    let mut total: usize = cells.iter().map(|&(c, _)| width(c)).sum();
    // right-aligned text (a status at the far edge) stays right-aligned in
    // a narrower pane: drop the padding before it rather than wrap it
    let lead = cells.iter().take_while(|(c, _)| *c == ' ').count();
    if w > 0 && total > w && lead >= total - w {
        cells.drain(..total - w);
        total = w;
    }
    let drawing = |c: char| c.is_whitespace() || ('\u{2500}'..='\u{259f}').contains(&c);
    if w == 0 || total <= w || cells.iter().all(|&(c, _)| drawing(c)) {
        return vec![runs(&cells)];
    }
    let mut out = Vec::new();
    let mut rest = &cells[..];
    while !rest.is_empty() {
        let (mut end, mut used) = (0, 0);
        while end < rest.len() && used + width(rest[end].0) <= w {
            used += width(rest[end].0);
            end += 1;
        }
        if end < rest.len() {
            if let Some(sp) = rest[..end].iter().rposition(|&(c, _)| c == ' ') {
                if sp > 0 {
                    end = sp;
                }
            }
        }
        let end = end.max(1);
        out.push(runs(&rest[..end]));
        rest = &rest[end..];
        while rest.first().is_some_and(|&(c, _)| c == ' ') {
            rest = &rest[1..];
        }
    }
    out
}

/// Styled characters back into spans, one per run of a style.
fn runs(cells: &[(char, Style)]) -> Line<'static> {
    let mut spans: Vec<Span<'static>> = Vec::new();
    for &(c, style) in cells {
        match spans.last_mut() {
            Some(s) if s.style == style => s.content.to_mut().push(c),
            _ => spans.push(Span::styled(c.to_string(), style)),
        }
    }
    Line::from(spans)
}

fn first_line(s: &str) -> String {
    plain(
        s.lines()
            .map(str::trim)
            .find(|l| !l.is_empty())
            .unwrap_or(""),
    )
}

/// Markdown emphasis and code marks dropped: for one-line summaries.
pub(crate) fn plain(s: &str) -> String {
    s.replace("**", "")
        .replace('`', "")
        .trim_start_matches('#')
        .trim()
        .to_string()
}

/// One line of an agent's markdown as styled spans: `**bold**`, `` `code` ``,
/// and `#` headings; everything else as is.
pub(crate) fn md_spans(line: &str) -> Vec<Span<'static>> {
    let heading = line.trim_start().starts_with('#');
    let line = if heading {
        line.trim_start().trim_start_matches('#').trim_start()
    } else {
        line
    };
    let base = if heading {
        Style::new().add_modifier(Modifier::BOLD)
    } else {
        Style::new()
    };
    let mut spans = Vec::new();
    let (mut bold, mut code) = (false, false);
    let mut cur = String::new();
    let mut rest = line;
    let flush = |cur: &mut String, spans: &mut Vec<Span<'static>>, bold: bool, code: bool| {
        if cur.is_empty() {
            return;
        }
        let mut st = base;
        if bold {
            st = st.add_modifier(Modifier::BOLD);
        }
        if code {
            st = st.fg(Color::Cyan);
        }
        spans.push(Span::styled(std::mem::take(cur), st));
    };
    while let Some(c) = rest.chars().next() {
        if !code && rest.starts_with("**") {
            flush(&mut cur, &mut spans, bold, code);
            bold = !bold;
            rest = &rest[2..];
        } else if c == '`' {
            flush(&mut cur, &mut spans, bold, code);
            code = !code;
            rest = &rest[1..];
        } else {
            cur.push(c);
            rest = &rest[c.len_utf8()..];
        }
    }
    flush(&mut cur, &mut spans, bold, code);
    spans
}

/// Word-wrap `text` to `width` columns (by chars; good enough for prose).
pub(crate) fn wrap(text: &str, width: usize) -> Vec<String> {
    let width = width.max(10);
    let mut out = Vec::new();
    for para in text.lines() {
        let mut line = String::new();
        for word in para.split_whitespace() {
            let need = line.chars().count() + usize::from(!line.is_empty()) + word.chars().count();
            if need > width && !line.is_empty() {
                out.push(std::mem::take(&mut line));
            }
            if !line.is_empty() {
                line.push(' ');
            }
            line.push_str(word);
        }
        // keep indentation-free blank lines between paragraphs
        out.push(line);
    }
    while out.last().is_some_and(|l| l.is_empty()) {
        out.pop();
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wraps_prose_and_keeps_paragraph_breaks() {
        let w = wrap("one two three four five six\n\nseven", 12);
        assert_eq!(w, vec!["one two", "three four", "five six", "", "seven"]);
        assert_eq!(wrap("", 20), Vec::<String>::new());
        assert_eq!(first_line("\n  **hello** `x`\nworld"), "hello x");
    }

    #[test]
    fn long_screen_rows_wrap_and_rules_are_cut() {
        let text = |l: &Line| {
            l.spans
                .iter()
                .map(|s| s.content.as_ref())
                .collect::<String>()
        };
        let rows = fit(Line::raw("⏺ Migration applied and the tests pass   "), 16);
        let rows: Vec<String> = rows.iter().map(text).collect();
        assert_eq!(rows, vec!["⏺ Migration", "applied and the", "tests pass"]);
        assert_eq!(fit(Line::raw("─".repeat(40)), 16).len(), 1);
        let right = fit(Line::raw(format!("{}✔ Updated", " ".repeat(30))), 16);
        assert_eq!(right.len(), 1);
        assert_eq!(text(&right[0]), "       ✔ Updated");
        let styled = fit(
            super::super::ansi::line("\x1b[31mred red red\x1b[0m plain"),
            8,
        );
        assert_eq!(styled[0].spans[0].style.fg, Some(Color::Red));
        assert_eq!(text(&styled[2]), "plain");
    }

    #[test]
    fn markdown_marks_become_styles() {
        let s = md_spans("a **bold** and `code`");
        let text: Vec<&str> = s.iter().map(|s| s.content.as_ref()).collect();
        assert_eq!(text, vec!["a ", "bold", " and ", "code"]);
        assert!(s[1].style.add_modifier.contains(Modifier::BOLD));
        assert_eq!(s[3].style.fg, Some(Color::Cyan));
        let h = md_spans("## Plan");
        assert_eq!(h[0].content, "Plan");
        assert!(h[0].style.add_modifier.contains(Modifier::BOLD));
    }
}
