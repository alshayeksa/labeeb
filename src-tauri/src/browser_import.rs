//! Reads bookmarks and browsing history from Google Chrome and Microsoft Edge so the
//! user can bring them into Labeeb. Settings lists the profiles that exist; their
//! bookmarks and history are read only when the user presses Import.
//!
//! Only the profile's `Bookmarks` file and the `urls` table of its `History` database
//! are read. Passwords, cookies, payment data and open sessions are never touched:
//! those are encrypted for the other browser, and Labeeb keeps its own vault.
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::{collections::HashSet, path::{Path, PathBuf}};

/// The most history rows taken from one profile, newest first.
pub const HISTORY_LIMIT: usize = 5000;
const TITLE_CHARS: usize = 256;
const URL_BYTES: usize = 2048;
/// Seconds between 1601-01-01, where Chromium counts from, and 1970-01-01.
const WINDOWS_EPOCH_SECONDS: i64 = 11_644_473_600;

/// One browser profile found on this machine.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Source {
    /// `<browser>:<profile folder>`, passed back to [`read`].
    pub id: String,
    pub browser: &'static str,
    /// The name the user gave the profile, or its folder name.
    pub profile: String,
    pub bookmarks: bool,
    pub history: bool,
}

#[derive(Debug, Default, PartialEq)]
pub struct Imported {
    /// Title and address, in the order the other browser lists them.
    pub bookmarks: Vec<(String, String)>,
    /// Title, address and visit time in Unix seconds, newest first.
    pub history: Vec<(String, String, i64)>,
}

const BROWSERS: [&str; 2] = ["chrome", "edge"];

/// The folder holding a browser's profiles, whether or not it exists.
fn user_data(browser: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let local = PathBuf::from(std::env::var_os("LOCALAPPDATA")?);
        Some(match browser { "chrome" => local.join("Google").join("Chrome"), _ => local.join("Microsoft").join("Edge") }.join("User Data"))
    }
    #[cfg(target_os = "macos")]
    {
        let support = PathBuf::from(std::env::var_os("HOME")?).join("Library").join("Application Support");
        Some(match browser { "chrome" => support.join("Google").join("Chrome"), _ => support.join("Microsoft Edge") })
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let config = PathBuf::from(std::env::var_os("HOME")?).join(".config");
        Some(match browser { "chrome" => config.join("google-chrome"), _ => config.join("microsoft-edge") })
    }
}

/// Profile folders are `Default` and `Profile <n>`; nothing else under the root is one.
fn is_profile_folder(name: &str) -> bool {
    name == "Default" || name.strip_prefix("Profile ").is_some_and(|n| !n.is_empty() && n.len() <= 4 && n.bytes().all(|b| b.is_ascii_digit()))
}

/// Profiles under one browser's root that have something to import.
fn profiles(browser: &'static str, root: &Path) -> Vec<Source> {
    let names = std::fs::read(root.join("Local State")).ok()
        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok());
    let mut found: Vec<Source> = std::fs::read_dir(root).into_iter().flatten().flatten().filter_map(|entry| {
        let folder = entry.file_name().to_str()?.to_owned();
        if !is_profile_folder(&folder) { return None; }
        let path = entry.path();
        let (bookmarks, history) = (path.join("Bookmarks").is_file(), path.join("History").is_file());
        if !bookmarks && !history { return None; }
        let profile = names.as_ref()
            .and_then(|state| state["profile"]["info_cache"][&folder]["name"].as_str())
            .map(|name| name.trim().chars().take(60).collect::<String>())
            .filter(|name| !name.is_empty())
            .unwrap_or_else(|| folder.clone());
        Some(Source { id: format!("{browser}:{folder}"), browser, profile, bookmarks, history })
    }).collect();
    found.sort_by(|a, b| (a.id != format!("{browser}:Default"), &a.id).cmp(&(b.id != format!("{browser}:Default"), &b.id)));
    found
}

/// Every Chrome and Edge profile on this machine that has bookmarks or history.
pub fn sources() -> Vec<Source> {
    BROWSERS.iter().flat_map(|browser| user_data(browser).map(|root| profiles(browser, &root)).unwrap_or_default()).collect()
}

/// A web address worth keeping: http or https, of a sane length, with no sign-in
/// name or password written into it.
fn web_address(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://")) else { return false };
    let host = rest.split(['/', '?', '#']).next().unwrap_or_default();
    url.len() <= URL_BYTES && !host.is_empty() && !host.contains('@') && !url.chars().any(char::is_control)
}

fn title(text: &str, url: &str) -> String {
    let clean: String = text.chars().filter(|c| !c.is_control()).take(TITLE_CHARS).collect();
    let clean = clean.trim();
    if clean.is_empty() { url.chars().take(TITLE_CHARS).collect() } else { clean.to_owned() }
}

/// Flattens the folders of a Chromium `Bookmarks` file into one list without repeats.
pub fn bookmarks(json: &[u8]) -> Result<Vec<(String, String)>, String> {
    let file: serde_json::Value = serde_json::from_slice(json).map_err(|_| "The bookmarks file could not be read")?;
    let mut seen = HashSet::new();
    let mut list = Vec::new();
    // Walk with an explicit stack: a hostile or damaged file cannot overflow the call stack.
    let mut pending: Vec<&serde_json::Value> = ["synced", "other", "bookmark_bar"].iter().filter_map(|root| file["roots"].get(root)).collect();
    while let Some(node) = pending.pop() {
        if let Some(children) = node["children"].as_array() { pending.extend(children.iter().rev()); }
        let Some(url) = node["url"].as_str() else { continue };
        if node["type"].as_str() == Some("url") && web_address(url) && seen.insert(url.to_owned()) {
            list.push((title(node["name"].as_str().unwrap_or_default(), url), url.to_owned()));
        }
    }
    Ok(list)
}

/// Chromium stores times as microseconds since 1601; Labeeb keeps Unix seconds.
pub fn unix_seconds(chromium_microseconds: i64) -> i64 {
    chromium_microseconds / 1_000_000 - WINDOWS_EPOCH_SECONDS
}

/// The newest visited pages in a Chromium `History` database, one row per address.
pub fn history(database: &Path) -> Result<Vec<(String, String, i64)>, String> {
    let db = Connection::open_with_flags(database, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|_| "The history file could not be opened")?;
    let mut query = db.prepare("SELECT url,title,last_visit_time FROM urls WHERE hidden=0 AND last_visit_time>0 ORDER BY last_visit_time DESC LIMIT ?1")
        .map_err(|_| "The history file is not in the expected format")?;
    let rows = query.query_map([(HISTORY_LIMIT * 2) as i64], |row| Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?, row.get::<_, i64>(2)?)))
        .map_err(|_| "The history file could not be read")?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(i64::MAX, |d| d.as_secs() as i64);
    let mut list = Vec::new();
    for row in rows {
        let Ok((url, name, time)) = row else { continue };
        let visited = unix_seconds(time);
        if !web_address(&url) || visited <= 0 || visited > now { continue; }
        list.push((title(name.as_deref().unwrap_or_default(), &url), url, visited));
        if list.len() == HISTORY_LIMIT { break; }
    }
    Ok(list)
}

/// The profile folder for a source id, checked against what [`sources`] would list.
fn profile_folder(id: &str) -> Result<PathBuf, String> {
    let (browser, folder) = id.split_once(':').ok_or("Unknown browser profile")?;
    if !BROWSERS.contains(&browser) || !is_profile_folder(folder) { return Err("Unknown browser profile".into()); }
    let path = user_data(browser).ok_or("Unknown browser profile")?.join(folder);
    if path.is_dir() { Ok(path) } else { Err("That browser profile is no longer on this device".into()) }
}

/// Reads what was asked for from one profile. `scratch` is a private folder for a
/// temporary copy of the history database, which the other browser keeps locked while it runs.
pub fn read(id: &str, want_bookmarks: bool, want_history: bool, scratch: &Path) -> Result<Imported, String> {
    read_profile(&profile_folder(id)?, want_bookmarks, want_history, scratch)
}

fn read_profile(profile: &Path, want_bookmarks: bool, want_history: bool, scratch: &Path) -> Result<Imported, String> {
    let mut imported = Imported::default();
    if want_bookmarks && profile.join("Bookmarks").is_file() {
        imported.bookmarks = bookmarks(&std::fs::read(profile.join("Bookmarks")).map_err(|_| "The bookmarks file could not be read")?)?;
    }
    if want_history && profile.join("History").is_file() {
        std::fs::create_dir_all(scratch).map_err(|_| "Could not prepare the import")?;
        let copy = scratch.join(format!("history-{}.db", uuid::Uuid::new_v4().simple()));
        let result = std::fs::copy(profile.join("History"), &copy)
            .map_err(|_| "The history file is in use; close the other browser and try again".to_owned())
            .and_then(|_| history(&copy));
        let _ = std::fs::remove_file(&copy);
        imported.history = result?;
    }
    Ok(imported)
}

#[cfg(test)]
mod tests {
    use super::*;

    const BOOKMARKS: &str = r#"{"roots":{
      "bookmark_bar":{"type":"folder","name":"Bar","children":[
        {"type":"url","name":"Example","url":"https://example.com/"},
        {"type":"folder","name":"Work","children":[
          {"type":"url","name":"  ","url":"https://work.example/a"},
          {"type":"url","name":"Script","url":"javascript:alert(1)"},
          {"type":"url","name":"Signed in","url":"https://user:secret@example.com/"},
          {"type":"url","name":"Again","url":"https://example.com/"}]}]},
      "other":{"type":"folder","name":"Other","children":[{"type":"url","name":"عربي","url":"http://ar.example/"}]},
      "synced":{"type":"folder","name":"Mobile","children":[{"type":"url","name":"Local","url":"file:///C:/secret.txt"}]}}}"#;

    fn chromium_time(unix: i64) -> i64 { (unix + WINDOWS_EPOCH_SECONDS) * 1_000_000 }

    fn history_database(path: &Path) {
        let db = Connection::open(path).unwrap();
        db.execute_batch("CREATE TABLE urls(id INTEGER PRIMARY KEY,url LONGVARCHAR,title LONGVARCHAR,visit_count INTEGER DEFAULT 0,typed_count INTEGER DEFAULT 0,last_visit_time INTEGER NOT NULL,hidden INTEGER DEFAULT 0)").unwrap();
        for (url, title, time, hidden) in [
            ("https://old.example/", Some("Old"), chromium_time(1_600_000_000), 0),
            ("https://new.example/", Some("New"), chromium_time(1_700_000_000), 0),
            ("https://untitled.example/", None, chromium_time(1_650_000_000), 0),
            ("https://hidden.example/", Some("Hidden"), chromium_time(1_690_000_000), 1),
            ("chrome://settings/", Some("Settings"), chromium_time(1_690_000_001), 0),
            ("https://never.example/", Some("Never"), 0, 0),
            ("https://future.example/", Some("Future"), chromium_time(9_000_000_000), 0),
        ] { db.execute("INSERT INTO urls(url,title,last_visit_time,hidden) VALUES(?1,?2,?3,?4)", rusqlite::params![url, title, time, hidden]).unwrap(); }
    }

    #[test]
    fn bookmarks_are_flattened_filtered_and_unique() {
        assert_eq!(bookmarks(BOOKMARKS.as_bytes()).unwrap(), vec![
            ("Example".to_owned(), "https://example.com/".to_owned()),
            ("https://work.example/a".to_owned(), "https://work.example/a".to_owned()),
            ("عربي".to_owned(), "http://ar.example/".to_owned()),
        ]);
        assert!(bookmarks(b"not json").is_err());
        assert_eq!(bookmarks(b"{}").unwrap(), vec![]);
    }

    #[test]
    fn chromium_time_is_microseconds_since_1601() {
        assert_eq!(unix_seconds(13_350_000_000_000_000), 1_705_526_400);
        assert_eq!(unix_seconds(chromium_time(1_700_000_000)), 1_700_000_000);
    }

    #[test]
    fn history_keeps_real_visits_newest_first() {
        let folder = std::env::temp_dir().join(format!("labeeb-import-{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(&folder).unwrap();
        history_database(&folder.join("History"));
        assert_eq!(history(&folder.join("History")).unwrap(), vec![
            ("New".to_owned(), "https://new.example/".to_owned(), 1_700_000_000),
            ("https://untitled.example/".to_owned(), "https://untitled.example/".to_owned(), 1_650_000_000),
            ("Old".to_owned(), "https://old.example/".to_owned(), 1_600_000_000),
        ]);
        std::fs::write(folder.join("broken"), b"not a database").unwrap();
        assert!(history(&folder.join("broken")).is_err());
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn profiles_are_found_with_their_names_and_read_through_a_copy() {
        let root = std::env::temp_dir().join(format!("labeeb-import-{}", uuid::Uuid::new_v4().simple()));
        for folder in ["Default", "Profile 2", "Profile x", "System Profile", "Profile 7"] { std::fs::create_dir_all(root.join(folder)).unwrap(); }
        std::fs::write(root.join("Local State"), r#"{"profile":{"info_cache":{"Default":{"name":"شايع"},"Profile 2":{"name":" "}}}}"#).unwrap();
        std::fs::write(root.join("Default").join("Bookmarks"), BOOKMARKS).unwrap();
        history_database(&root.join("Default").join("History"));
        history_database(&root.join("Profile 2").join("History"));
        std::fs::write(root.join("Profile x").join("Bookmarks"), BOOKMARKS).unwrap();
        std::fs::write(root.join("System Profile").join("Bookmarks"), BOOKMARKS).unwrap();
        assert_eq!(profiles("edge", &root), vec![
            Source { id: "edge:Default".into(), browser: "edge", profile: "شايع".into(), bookmarks: true, history: true },
            Source { id: "edge:Profile 2".into(), browser: "edge", profile: "Profile 2".into(), bookmarks: false, history: true },
        ]);
        let scratch = root.join("scratch");
        let all = read_profile(&root.join("Default"), true, true, &scratch).unwrap();
        assert_eq!((all.bookmarks.len(), all.history.len()), (3, 3));
        assert_eq!(std::fs::read_dir(&scratch).unwrap().count(), 0, "the copy is removed");
        let only = read_profile(&root.join("Default"), false, true, &scratch).unwrap();
        assert!(only.bookmarks.is_empty() && only.history.len() == 3);
        assert_eq!(read_profile(&root.join("Profile 2"), true, false, &scratch).unwrap(), Imported::default());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn source_ids_cannot_point_outside_the_profiles() {
        for id in ["", "chrome", "firefox:Default", "chrome:..", "chrome:Default/..", "edge:Profile 1\\..", "chrome:Profile ", "edge:Profile 12345"] {
            assert!(profile_folder(id).is_err(), "{id}");
        }
    }
}
