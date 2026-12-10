//! `labeeb-agent`: the command an AI agent runs on Windows to drive Labeeb.
//!
//! The browser itself is a window program, and a shell does not wait for a window
//! program or collect what it prints. This small console program is the same agent
//! command (`labeeb-browser agent ...`) in a form every shell can run and read.
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    std::process::exit(labeeb_core::agent_cli::run(&args));
}
