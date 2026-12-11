//! The command an AI agent runs to drive the browser.
//!
//! On Windows it is `labeeb-agent.exe`, a console program installed beside the browser;
//! on macOS it is the browser's own program started as `labeeb-browser agent ...`
//! (that form works on Windows too, but shells there do not wait for a window program).
//! It never opens a window: it finds the running browser through `agent.json` in the
//! data folder, sends one request over the local channel, prints the answer and exits.

use serde_json::{json, Value};
use std::{io::{BufRead, BufReader, Read, Write}, path::PathBuf};

pub const GUIDE: &str = include_str!("agent-skill.md");
pub const CHANNEL_FILE: &str = "agent.json";

/// The browser's data folder, the same one the running browser uses.
pub fn data_dir() -> Option<PathBuf> {
    let identifier = env!("LABEEB_IDENTIFIER");
    #[cfg(windows)]
    return std::env::var_os("APPDATA").map(|base| PathBuf::from(base).join(identifier));
    #[cfg(target_os = "macos")]
    return std::env::var_os("HOME").map(|home| PathBuf::from(home).join("Library/Application Support").join(identifier));
    #[cfg(not(any(windows, target_os = "macos")))]
    return std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share").join(identifier));
}

/// How this program is named on a command line, for the guide and the settings page.
pub fn command_line() -> String {
    let Ok(exe) = std::env::current_exe() else { return "labeeb-browser agent".into() };
    // A Store package is started through its alias; its files cannot be run by path.
    if exe.components().any(|c| c.as_os_str().eq_ignore_ascii_case("WindowsApps")) { return "labeeb-agent".into(); }
    let quoted = |path: &std::path::Path, rest: &str| {
        let path = path.to_string_lossy().replace('\\', "/");
        if path.contains(' ') { format!("\"{path}\"{rest}") } else { format!("{path}{rest}") }
    };
    let console = exe.with_file_name("labeeb-agent.exe");
    if cfg!(windows) && console.is_file() { quoted(&console, "") } else { quoted(&exe, " agent") }
}

pub fn guide() -> String {
    let command = command_line();
    let note = if cfg!(windows) && command.starts_with('"') {
        "The program's path is quoted because it contains spaces. In PowerShell, put `&` before it: `& ".to_owned() + &command + " tabs`. In Git Bash and cmd, use it as written."
    } else { "Run it from any shell.".to_owned() };
    GUIDE.replace("{{SHELL_NOTE}}", &note).replace("{{COMMAND}}", &command)
}

/// The skill file an agent host (Claude Code and others) loads.
pub fn skill_file() -> String {
    format!("---\nname: labeeb-browser\ndescription: Browse the web with Labeeb, the user's own browser. Use it to open and operate websites, read pages, fill forms, click buttons, sign in with the user's existing sessions, take screenshots and extract page data. Labeeb must be running with agent control turned on in its settings.\n---\n\n{}", guide())
}

const USAGE: &str = "Usage: <command> [arguments]\n\nCommands: tabs, open, goto, back, forward, reload, select, close, snapshot, text,\nclick, fill, choose, press, scroll, wait, eval, screenshot, skill, help.\n\nThe `skill` command prints the full guide.";
const OFF: &str = "Labeeb agent control is off, or Labeeb is not running. Ask the user to open Labeeb, go to Settings, and turn on \"Allow AI agents to control Labeeb\".";

/// A program built for windows has no console of its own; borrow the one it was
/// started from so that output typed at a prompt is seen. Redirected output is unaffected.
fn attach_console() {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::System::Console::{AttachConsole, ATTACH_PARENT_PROCESS};
        let _ = AttachConsole(ATTACH_PARENT_PROCESS);
    }
}

/// Runs one agent command. Returns the process's exit code.
pub fn run(args: &[String]) -> i32 {
    attach_console();
    let command = args.first().map(String::as_str).unwrap_or("help");
    match command {
        "help" | "--help" | "-h" => { print(USAGE); return 0; }
        "skill" => { print(&guide()); return 0; }
        _ => {}
    }
    let mut arguments: Vec<String> = args[1..].to_vec();
    if arguments.last().map(String::as_str) == Some("-") {
        let mut input = String::new();
        if std::io::stdin().take(1 << 20).read_to_string(&mut input).is_err() { return fail("Could not read standard input."); }
        *arguments.last_mut().unwrap() = input;
    }
    match request(&json!({"command": command, "args": arguments})) {
        Ok(answer) => {
            if answer["ok"].as_bool() == Some(true) {
                match &answer["result"] {
                    Value::String(text) => print(text),
                    other => print(&serde_json::to_string_pretty(other).unwrap_or_default()),
                }
                0
            } else { fail(answer["error"].as_str().unwrap_or("Labeeb did not answer.")) }
        }
        Err(message) => fail(&message),
    }
}

fn print(text: &str) {
    let mut out = std::io::stdout().lock();
    let _ = out.write_all(text.as_bytes());
    let _ = out.write_all(b"\n");
    let _ = out.flush();
}

fn fail(message: &str) -> i32 {
    let _ = writeln!(std::io::stderr(), "labeeb-browser: {message}");
    1
}

/// Shown when the system refuses access: the agent's host is running this command in a
/// sandbox, which cannot see the user's files or reach the user's own programs.
const BLOCKED: &str = "Labeeb could not be reached because this command was denied access, which happens when it runs inside a sandbox. Run it outside the sandbox: ask the user to approve this command, or to allow it in the agent's permission settings.";

/// Tells "nothing is listening" apart from "this process is not allowed to look".
fn unreachable(error: &std::io::Error) -> String {
    if error.kind() == std::io::ErrorKind::PermissionDenied { BLOCKED.into() } else { OFF.into() }
}

fn request(body: &Value) -> Result<Value, String> {
    let file = data_dir().ok_or(OFF)?.join(CHANNEL_FILE);
    let channel: Value = serde_json::from_str(&std::fs::read_to_string(file).map_err(|e| unreachable(&e))?).map_err(|_| OFF)?;
    let (endpoint, token) = (channel["endpoint"].as_str().ok_or(OFF)?, channel["token"].as_str().ok_or(OFF)?);
    let mut body = body.clone();
    body["token"] = json!(token);
    let mut stream = connect(endpoint)?;
    stream.write_all(format!("{body}\n").as_bytes()).and_then(|_| stream.flush()).map_err(|_| OFF)?;
    let mut line = String::new();
    BufReader::new(stream.take(8 << 20)).read_line(&mut line).map_err(|_| "Labeeb closed the connection before answering.")?;
    serde_json::from_str(&line).map_err(|_| "Labeeb closed the connection before answering.".into())
}

#[cfg(windows)]
fn connect(endpoint: &str) -> Result<std::fs::File, String> {
    // Every request is answered by a fresh pipe instance; one may not be ready for a moment.
    for _ in 0..40 {
        match std::fs::OpenOptions::new().read(true).write(true).open(endpoint) {
            Ok(pipe) => return Ok(pipe),
            Err(error) if error.raw_os_error() == Some(231) => std::thread::sleep(std::time::Duration::from_millis(50)),
            Err(error) => return Err(unreachable(&error)),
        }
    }
    Err(OFF.into())
}

#[cfg(unix)]
fn connect(endpoint: &str) -> Result<std::os::unix::net::UnixStream, String> {
    std::os::unix::net::UnixStream::connect(endpoint).map_err(|e| unreachable(&e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_denied_connection_is_reported_as_a_sandbox_not_as_control_being_off() {
        assert_eq!(unreachable(&std::io::Error::from(std::io::ErrorKind::PermissionDenied)), BLOCKED);
        assert_eq!(unreachable(&std::io::Error::from(std::io::ErrorKind::NotFound)), OFF);
        assert!(guide().contains("outside it"));
    }

    #[test]
    fn the_guide_names_the_real_command_and_is_complete() {
        let guide = guide();
        assert!(!guide.contains("{{"));
        assert!(guide.contains(&format!("{} tabs", command_line())));
        assert!(guide.trim_end().ends_with("[labeeb-browser:skill] end of guide"));
        for command in ["tabs", "open", "goto", "back", "forward", "reload", "select", "close", "snapshot", "text", "click", "fill", "choose", "press", "scroll", "wait", "eval", "screenshot", "skill"] {
            assert!(guide.contains(&format!("`{command}")), "{command}");
            assert!(USAGE.contains(command), "{command}");
        }
    }

    #[test]
    fn the_skill_file_has_the_header_agent_hosts_require() {
        let file = skill_file();
        assert!(file.starts_with("---\nname: labeeb-browser\ndescription: "));
        assert!(file.contains("\n---\n\n# Browsing with Labeeb"));
    }
}
