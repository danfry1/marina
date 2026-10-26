//! A session's screen as its terminal drew it: SGR colour and style escapes
//! (from `tmux capture-pane -e` and the like) turned into ratatui spans.
//! Other escapes (cursor moves, OSC hyperlinks) are dropped.

use ratatui::style::{Color, Modifier, Style};
use ratatui::text::{Line, Span};

/// The text of an escaped screen row, without its escapes.
pub(crate) fn strip(row: &str) -> String {
    parse(row).into_iter().map(|(_, t)| t).collect()
}

/// An escaped screen row as styled spans.
pub(crate) fn line(row: &str) -> Line<'static> {
    Line::from(
        parse(row)
            .into_iter()
            .map(|(s, t)| Span::styled(t, s))
            .collect::<Vec<_>>(),
    )
}

/// Runs of text with the style they were drawn in.
fn parse(row: &str) -> Vec<(Style, String)> {
    let mut out: Vec<(Style, String)> = Vec::new();
    let mut style = Style::new();
    let mut cur = String::new();
    let mut chars = row.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\x1b' => match chars.next() {
                // CSI: parameters, then a final byte; only `m` styles text
                Some('[') => {
                    let mut params = String::new();
                    for p in chars.by_ref() {
                        if ('\x40'..='\x7e').contains(&p) {
                            if p == 'm' {
                                if !cur.is_empty() {
                                    out.push((style, std::mem::take(&mut cur)));
                                }
                                style = sgr(style, &params);
                            }
                            break;
                        }
                        params.push(p);
                    }
                }
                // OSC (hyperlinks, titles): up to BEL or ESC \
                Some(']') => {
                    while let Some(p) = chars.next() {
                        if p == '\x07' {
                            break;
                        }
                        if p == '\x1b' {
                            chars.next_if_eq(&'\\');
                            break;
                        }
                    }
                }
                _ => {}
            },
            '\t' => cur.push_str("    "),
            c if c.is_control() => {}
            c => cur.push(c),
        }
    }
    if !cur.is_empty() {
        out.push((style, cur));
    }
    out
}

/// `style` after one SGR sequence's parameters (`1;38;5;208`).
fn sgr(mut style: Style, params: &str) -> Style {
    // `38:2::r:g:b` is the same colour as `38;2;r;g;b`
    let codes: Vec<u16> = params
        .split([';', ':'])
        .filter(|p| !p.is_empty())
        .map(|p| p.parse().unwrap_or(0))
        .collect();
    if codes.is_empty() {
        return Style::new();
    }
    let mut i = 0;
    while i < codes.len() {
        let c = codes[i];
        match c {
            0 => style = Style::new(),
            1 => style = style.add_modifier(Modifier::BOLD),
            2 => style = style.add_modifier(Modifier::DIM),
            3 => style = style.add_modifier(Modifier::ITALIC),
            4 => style = style.add_modifier(Modifier::UNDERLINED),
            7 => style = style.add_modifier(Modifier::REVERSED),
            9 => style = style.add_modifier(Modifier::CROSSED_OUT),
            22 => style = style.remove_modifier(Modifier::BOLD | Modifier::DIM),
            23 => style = style.remove_modifier(Modifier::ITALIC),
            24 => style = style.remove_modifier(Modifier::UNDERLINED),
            27 => style = style.remove_modifier(Modifier::REVERSED),
            29 => style = style.remove_modifier(Modifier::CROSSED_OUT),
            30..=37 => style = style.fg(basic(c - 30)),
            90..=97 => style = style.fg(basic(c - 90 + 8)),
            40..=47 => style = style.bg(basic(c - 40)),
            100..=107 => style = style.bg(basic(c - 100 + 8)),
            39 => style.fg = Some(Color::Reset),
            49 => style.bg = Some(Color::Reset),
            38 | 48 => {
                let color = match codes.get(i + 1) {
                    Some(5) => {
                        let n = codes.get(i + 2).copied().unwrap_or(0);
                        i += 2;
                        Some(Color::Indexed(n.min(255) as u8))
                    }
                    Some(2) => {
                        let ch = |k: usize| codes.get(i + k).copied().unwrap_or(0).min(255) as u8;
                        let rgb = Color::Rgb(ch(2), ch(3), ch(4));
                        i += 4;
                        Some(rgb)
                    }
                    _ => None,
                };
                if let Some(col) = color {
                    style = if c == 38 {
                        style.fg(col)
                    } else {
                        style.bg(col)
                    };
                }
            }
            _ => {}
        }
        i += 1;
    }
    style
}

fn basic(n: u16) -> Color {
    match n {
        0 => Color::Black,
        1 => Color::Red,
        2 => Color::Green,
        3 => Color::Yellow,
        4 => Color::Blue,
        5 => Color::Magenta,
        6 => Color::Cyan,
        7 => Color::Gray,
        8 => Color::DarkGray,
        9 => Color::LightRed,
        10 => Color::LightGreen,
        11 => Color::LightYellow,
        12 => Color::LightBlue,
        13 => Color::LightMagenta,
        14 => Color::LightCyan,
        _ => Color::White,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn colours_become_styles_and_other_escapes_vanish() {
        let row = "\x1b[1;38;5;208m⏺\x1b[0m Done \x1b]8;;https://x\x1b\\link\x1b]8;;\x1b\\ \x1b[38;2;1;2;3mrgb\x1b[39m.\x1b[K";
        assert_eq!(strip(row), "⏺ Done link rgb.");
        let l = line(row);
        assert_eq!(l.spans[0].content, "⏺");
        assert_eq!(l.spans[0].style.fg, Some(Color::Indexed(208)));
        assert!(l.spans[0].style.add_modifier.contains(Modifier::BOLD));
        assert_eq!(l.spans[1].style, Style::new());
        let rgb = l.spans.iter().find(|s| s.content == "rgb").unwrap();
        assert_eq!(rgb.style.fg, Some(Color::Rgb(1, 2, 3)));
        assert_eq!(strip("plain"), "plain");
    }
}
