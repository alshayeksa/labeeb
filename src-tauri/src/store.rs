use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::cell::Cell;
use std::path::Path;
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: i64,
    pub title: String,
    pub url: String,
    pub visited_at: i64,
}
pub struct Store {
    db: Connection,
    revision: Cell<u64>,
    private: bool,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Session {
    pub tabs: Vec<SessionTab>,
    pub active: usize,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SessionTab {
    pub title: String,
    pub url: String,
    pub zoom: f64,
}
impl Session {
    pub fn validated(self) -> Self {
        let mut result = Self::default();
        for (index, mut tab) in self.tabs.into_iter().take(24).enumerate() {
            if tab.url.len() > 8192 || !url::Url::parse(&tab.url).is_ok_and(|u| crate::policy::native_url_allowed(&u)) { continue; }
            tab.title = tab.title.chars().take(256).collect();
            if !tab.zoom.is_finite() || !(0.25..=5.0).contains(&tab.zoom) { tab.zoom = 1.0; }
            if index == self.active { result.active = result.tabs.len(); }
            result.tabs.push(tab);
        }
        result
    }
}
const SCHEMA_VERSION: i64 = 1;
impl Store {
    pub fn open(path: &Path) -> Result<Self, String> {
        let db = Connection::open(path).map_err(|e| e.to_string())?;
        Self::initialize(db, false)
    }
    /// Private windows never open the user's database or record visits/sessions.
    pub fn private() -> Result<Self, String> {
        Self::initialize(Connection::open_in_memory().map_err(|e| e.to_string())?, true)
    }
    fn initialize(db: Connection, private: bool) -> Result<Self, String> {
        db.execute_batch("PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY,title TEXT NOT NULL,url TEXT NOT NULL,visited_at INTEGER NOT NULL DEFAULT(unixepoch()));CREATE INDEX IF NOT EXISTS history_time ON history(visited_at);CREATE TABLE IF NOT EXISTS bookmarks(id INTEGER PRIMARY KEY,title TEXT NOT NULL,url TEXT NOT NULL UNIQUE,visited_at INTEGER NOT NULL DEFAULT(unixepoch()));CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);").map_err(|e|e.to_string())?;
        // Schema versioning: the statements above are version 1. A later version adds its
        // steps here, each guarded by `version < N`, and never lowers a newer file's version.
        let version: i64 = db.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(|e| e.to_string())?;
        if version < SCHEMA_VERSION { db.execute_batch(&format!("PRAGMA user_version={SCHEMA_VERSION};")).map_err(|e| e.to_string())?; }
        Ok(Self { db, revision: Cell::new(1), private })
    }
    pub fn library_revision(&self) -> u64 { self.revision.get() }
    fn changed(&self) { self.revision.set(self.revision.get().wrapping_add(1)); }
    pub fn save_session(&self, session: &Session) -> Result<(), String> {
        if self.private { return Ok(()); }
        let value = serde_json::to_string(session).map_err(|e| e.to_string())?;
        self.db.execute("INSERT INTO settings(key,value) VALUES('session',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [value]).map_err(|e| e.to_string())?;
        Ok(())
    }
    pub fn session(&self) -> Session {
        self.db.query_row("SELECT value FROM settings WHERE key='session'", [], |r| r.get::<_, String>(0))
            .ok().and_then(|s| serde_json::from_str::<Session>(&s).ok()).unwrap_or_default().validated()
    }
    pub fn visit(&self, title: &str, url: &str) -> Result<(), String> {
        if self.private || url == "about:blank" {
            return Ok(());
        }
        self.db
            .execute(
                "INSERT INTO history(title,url) VALUES(?1,?2)",
                params![title, url],
            )
            .map_err(|e| e.to_string())?;
        self.db.execute("DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY visited_at DESC,id DESC LIMIT 10000)",[]).map_err(|e|e.to_string())?;
        self.changed();
        Ok(())
    }
    pub fn entries(&self, bookmarks: bool) -> Result<Vec<Entry>, String> {
        let mut s = self
            .db
            .prepare(if bookmarks {
                "SELECT id,title,url,visited_at FROM bookmarks ORDER BY id DESC"
            } else {
                "SELECT id,title,url,visited_at FROM history ORDER BY visited_at DESC,id DESC"
            })
            .map_err(|e| e.to_string())?;
        let rows = s
            .query_map([], |r| {
                Ok(Entry {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    url: r.get(2)?,
                    visited_at: r.get(3)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }
    pub fn bookmark(&self, title: &str, url: &str) -> Result<(), String> {
        self.db.execute("INSERT INTO bookmarks(title,url) VALUES(?1,?2) ON CONFLICT(url) DO UPDATE SET title=excluded.title",params![title,url]).map_err(|e|e.to_string())?;
        self.changed();
        Ok(())
    }
    /// Adds bookmarks and visits read from another browser in one transaction and
    /// returns how many of each were new. A bookmark already saved keeps its title,
    /// and a visit already imported is not added twice, so importing again is safe.
    pub fn import(&self, bookmarks: &[(String, String)], history: &[(String, String, i64)]) -> Result<(usize, usize), String> {
        let tx = self.db.unchecked_transaction().map_err(|e| e.to_string())?;
        let (mut saved, mut visited) = (0, 0);
        {
            let mut add = tx.prepare("INSERT OR IGNORE INTO bookmarks(title,url) VALUES(?1,?2)").map_err(|e| e.to_string())?;
            // The list is newest-last in the other browser; Labeeb shows the highest id first.
            for (title, url) in bookmarks.iter().rev() { saved += add.execute(params![title, url]).map_err(|e| e.to_string())?; }
            let mut add = tx.prepare("INSERT INTO history(title,url,visited_at) SELECT ?1,?2,?3 WHERE NOT EXISTS(SELECT 1 FROM history WHERE url=?2 AND visited_at=?3)").map_err(|e| e.to_string())?;
            for (title, url, time) in history.iter().rev() { visited += add.execute(params![title, url, time]).map_err(|e| e.to_string())?; }
            tx.execute("DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY visited_at DESC,id DESC LIMIT 10000)", []).map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        if saved + visited > 0 { self.changed(); }
        Ok((saved, visited))
    }
    pub fn remove_bookmark(&self, id: i64) -> Result<(), String> {
        self.db
            .execute("DELETE FROM bookmarks WHERE id=?1", [id])
            .map_err(|e| e.to_string())?;
        self.changed();
        Ok(())
    }
    pub fn clear_history(&self) -> Result<(), String> {
        self.db
            .execute("DELETE FROM history", [])
            .map_err(|e| e.to_string())?;
        self.changed();
        Ok(())
    }
    /// A free-form preference stored beside the locale, or None when unset.
    pub fn setting(&self, key: &str) -> Option<String> {
        self.db.query_row("SELECT value FROM settings WHERE key=?1", [key], |r| r.get(0)).ok()
    }
    pub fn set_setting(&self, key: &str, value: &str) -> Result<(), String> {
        self.db.execute("INSERT INTO settings(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", params![key, value]).map_err(|e| e.to_string())?;
        Ok(())
    }
    pub fn locale(&self) -> String {
        self.db
            .query_row("SELECT value FROM settings WHERE key='locale'", [], |r| {
                r.get(0)
            })
            .unwrap_or_else(|_| "ar".into())
    }
    pub fn set_locale(&self, value: &str) -> Result<(), String> {
        if !["ar", "en"].contains(&value) {
            return Err("Invalid locale".into());
        }
        self.db.execute("INSERT INTO settings(key,value) VALUES('locale',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[value]).map_err(|e|e.to_string())?;
        Ok(())
    }
}
#[cfg(test)]
mod tests {
    #[test]
    fn private_store_never_records_visits_or_session_and_is_isolated() {
        let normal = tempfile::tempdir().unwrap();
        let path = normal.path().join("browser.sqlite");
        let regular = super::Store::open(&path).unwrap();
        regular.visit("Normal", "https://normal.example/").unwrap();
        regular.save_session(&super::Session { tabs: vec![super::SessionTab { title:"Normal".into(), url:"https://normal.example/".into(), zoom:1.0 }], active:0 }).unwrap();
        {
            let private = super::Store::private().unwrap();
            private.visit("Sensitive", "https://private.example/secret").unwrap();
            private.save_session(&super::Session { tabs: vec![super::SessionTab { title:"Sensitive".into(), url:"https://private.example/secret".into(), zoom:1.0 }], active:0 }).unwrap();
            private.set_locale("en").unwrap();
            assert!(private.entries(false).unwrap().is_empty());
            assert!(private.session().tabs.is_empty());
            assert_eq!(private.db.path(), Some(""));
        }
        let next = super::Store::private().unwrap();
        assert!(next.session().tabs.is_empty());
        assert_eq!(next.locale(), "ar");
        let regular = super::Store::open(&path).unwrap();
        assert_eq!(regular.entries(false).unwrap().len(), 1);
        assert_eq!(regular.session().tabs[0].url, "https://normal.example/");
    }
    use super::*;
    #[test]
    fn importing_adds_only_what_is_new_and_keeps_history_in_time_order() {
        let s = Store::open(Path::new(":memory:")).unwrap();
        s.bookmark("Mine", "https://example.com/").unwrap();
        s.visit("Today", "https://today.example/").unwrap();
        let start = s.library_revision();
        let bookmarks = vec![("First".to_owned(), "https://first.example/".to_owned()), ("Theirs".to_owned(), "https://example.com/".to_owned())];
        let history = vec![("New".to_owned(), "https://new.example/".to_owned(), 1_700_000_000), ("Old".to_owned(), "https://old.example/".to_owned(), 1_600_000_000)];
        assert_eq!(s.import(&bookmarks, &history).unwrap(), (1, 2));
        assert_ne!(s.library_revision(), start);
        let saved = s.entries(true).unwrap();
        assert_eq!(saved.iter().map(|e| e.title.as_str()).collect::<Vec<_>>(), ["First", "Mine"]);
        let visits = s.entries(false).unwrap();
        assert_eq!(visits.iter().map(|e| e.title.as_str()).collect::<Vec<_>>(), ["Today", "New", "Old"]);
        assert_eq!(visits[2].visited_at, 1_600_000_000);
        let again = s.library_revision();
        assert_eq!(s.import(&bookmarks, &history).unwrap(), (0, 0));
        assert_eq!(s.library_revision(), again);
        assert_eq!(s.entries(false).unwrap().len(), 3);
    }
    #[test]
    fn a_full_history_drops_the_oldest_visit_not_the_users_latest() {
        let s = Store::open(Path::new(":memory:")).unwrap();
        s.visit("Mine", "https://mine.example/").unwrap();
        let old: Vec<_> = (0..10_000).map(|i| (format!("Old {i}"), format!("https://old.example/{i}"), 1_500_000_000 + i)).collect();
        assert_eq!(s.import(&[], &old).unwrap(), (0, 10_000));
        let visits = s.entries(false).unwrap();
        assert_eq!(visits.len(), 10_000);
        assert_eq!(visits[0].title, "Mine");
        assert!(!visits.iter().any(|e| e.title == "Old 0"), "the oldest imported page made room");
        s.visit("Next", "https://next.example/").unwrap();
        let visits = s.entries(false).unwrap();
        assert_eq!(visits.len(), 10_000);
        assert!(visits.iter().any(|e| e.title == "Mine") && visits.iter().any(|e| e.title == "Next"));
        assert!(!visits.iter().any(|e| e.title == "Old 1"));
    }
    #[test]
    fn session_restores_order_active_tab_and_zoom_without_changing_library_revision() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("session.sqlite");
        let s = Store::open(&path).unwrap();
        let revision = s.library_revision();
        s.save_session(&Session { active:1, tabs:vec![
            SessionTab {title:"First".into(),url:"https://example.com/".into(),zoom:1.0},
            SessionTab {title:"Second".into(),url:"https://example.org/".into(),zoom:1.25},
        ]}).unwrap();
        assert_eq!(s.library_revision(), revision);
        drop(s);
        let s = Store::open(&path).unwrap(); let session = s.session();
        assert_eq!(session.tabs.len(), 2); assert_eq!(session.active, 1);
        assert_eq!(session.tabs[1].zoom, 1.25);
        assert_eq!(session.tabs[0].url, "https://example.com/");
        s.save_session(&Session::default()).unwrap(); assert!(s.session().tabs.is_empty());
    }
    #[test]
    fn corrupt_or_unsafe_session_entries_do_not_restore() {
        let s = Store::open(Path::new(":memory:")).unwrap();
        s.db.execute("INSERT INTO settings(key,value) VALUES('session','broken')", []).unwrap();
        assert!(s.session().tabs.is_empty());
        let make = |url: &str| SessionTab {title:"x".repeat(300),url:url.into(),zoom:9.0};
        let session = Session {active:2,tabs:vec![make("javascript:alert(1)"),make("https://user:secret@example.com"),make("https://example.com/")]}.validated();
        assert_eq!(session.tabs.len(), 1); assert_eq!(session.active, 0);
        assert_eq!(session.tabs[0].title.len(), 256); assert_eq!(session.tabs[0].zoom, 1.0);
        assert_eq!(Session {active:50,tabs:(0..100).map(|_| make("about:blank")).collect()}.validated().tabs.len(), 24);
    }
    #[test]
    fn library_revision_invalidates_on_each_library_mutation() {
        let s = Store::open(Path::new(":memory:")).unwrap(); let start = s.library_revision();
        s.visit("blank", "about:blank").unwrap(); assert_eq!(s.library_revision(), start);
        s.visit("page", "https://example.com").unwrap();
        s.bookmark("page", "https://example.com").unwrap();
        s.remove_bookmark(s.entries(true).unwrap()[0].id).unwrap();
        s.clear_history().unwrap(); assert_eq!(s.library_revision(), start + 4);
    }
    #[test]
    fn persistence() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("test.sqlite");
        {
            let s = Store::open(&p).unwrap();
            s.bookmark("'); DROP TABLE bookmarks;--", "https://example.com")
                .unwrap();
            s.visit("عربي", "https://example.com").unwrap();
            s.set_locale("en").unwrap();
        }
        let s = Store::open(&p).unwrap();
        assert_eq!(s.entries(true).unwrap().len(), 1);
        assert_eq!(s.entries(false).unwrap()[0].title, "عربي");
        assert_eq!(s.locale(), "en");
        s.clear_history().unwrap();
        assert!(s.entries(false).unwrap().is_empty());
    }
    #[test]
    fn duplicate() {
        let s = Store::open(Path::new(":memory:")).unwrap();
        s.bookmark("a", "https://example.com").unwrap();
        s.bookmark("b", "https://example.com").unwrap();
        assert_eq!(s.entries(true).unwrap().len(), 1);
    }
}
