import { useEffect, useState } from "react";
import { command } from "./bridge";
import { ArrowDownToLine, Check } from "./icons";
import type { BrowserModel } from "./useBrowser";

type Source = { id: string; browser: "chrome" | "edge"; profile: string; bookmarks: boolean; history: boolean };
const browserNames = { chrome: "Google Chrome", edge: "Microsoft Edge" } as const;

/**
 * Brings bookmarks and browsing history from Chrome and Edge into Labeeb. Showing the
 * card only lists which profiles exist; bookmarks and history are read when the user
 * presses the import button, and passwords and cookies are never read.
 */
export default function BrowserImport({ model: m }: { model: BrowserModel }) {
  const ar = m.locale === "ar";
  const text = (a: string, e: string) => (ar ? a : e);
  const [sources, setSources] = useState<Source[] | null>(m.isNative ? null : []);
  const [chosen, setChosen] = useState("");
  const [bookmarks, setBookmarks] = useState(true);
  const [history, setHistory] = useState(true);
  const [working, setWorking] = useState(false);
  useEffect(() => {
    if (!m.isNative) return;
    let live = true;
    command<Source[]>("browser_import_sources")
      .then(found => { const list = Array.isArray(found) ? found : []; if (live) { setSources(list); setChosen(current => current || list[0]?.id || ""); } })
      .catch(() => { if (live) setSources([]); });
    return () => { live = false; };
  }, [m.isNative]);
  const source = sources?.find(item => item.id === chosen);
  const takeBookmarks = bookmarks && !!source?.bookmarks, takeHistory = history && !!source?.history;
  const run = async () => {
    if (working || !source || (!takeBookmarks && !takeHistory)) return;
    setWorking(true);
    try {
      const [saved, visited] = await command<[number, number]>("browser_import_run", { source: source.id, bookmarks: takeBookmarks, history: takeHistory });
      m.notify(saved + visited === 0
        ? text("لا جديد: كل ما في هذا المتصفح موجود في لبيب.", "Nothing new: everything in that browser is already in Labeeb.")
        : text(`استُورد من ${browserNames[source.browser]}: ${saved} في المفضلة و${visited} في السجل.`, `Imported from ${browserNames[source.browser]}: ${saved} bookmarks and ${visited} history pages.`));
      await m.refresh();
    } catch (error) { m.notify(String(error), true); } finally { setWorking(false); }
  };
  return <section className="settings-card" id="settings-import" tabIndex={-1}>
    <div className="setting-title"><ArrowDownToLine size={20}/><h2>{text("استيراد من Chrome و Edge", "Import from Chrome and Edge")}</h2></div>
    <p>{text("انقل مفضلتك وسجل تصفحك من Google Chrome أو Microsoft Edge إلى لبيب بضغطة واحدة. تُنسخ البيانات إلى لبيب وتبقى كما هي في المتصفح الآخر.", "Bring your bookmarks and browsing history from Google Chrome or Microsoft Edge into Labeeb in one click. The data is copied into Labeeb and stays as it is in the other browser.")}</p>
    {sources === null ? <p className="field-hint">{text("يبحث لبيب عن المتصفحات على هذا الجهاز…", "Looking for browsers on this device…")}</p>
      : sources.length === 0 ? <p className="field-hint">{m.isNative ? text("لم يُعثر على Chrome أو Edge ببيانات تصفح على هذا الجهاز.", "No Chrome or Edge browsing data was found on this device.") : text("الاستيراد متاح في تطبيق لبيب على الحاسوب.", "Import is available in the Labeeb desktop app.")}</p>
      : <>
        <div className="language-options" role="group" aria-label={text("المتصفح الذي تُستورد منه البيانات", "Browser to import from")}>
          {sources.map(item => <button key={item.id} type="button" className={`button ${item.id === chosen ? "primary" : ""}`} aria-pressed={item.id === chosen} disabled={working} onClick={() => setChosen(item.id)}>
            <span dir="ltr">{browserNames[item.browser]}</span>{sources.filter(other => other.browser === item.browser).length > 1 && <span dir="auto"> · {item.profile}</span>}{item.id === chosen && <Check size={15}/>}
          </button>)}
        </div>
        <div className="import-choices">
          <label><input type="checkbox" checked={takeBookmarks} disabled={working || !source?.bookmarks} onChange={event => setBookmarks(event.target.checked)}/>{text("المفضلة", "Bookmarks")}</label>
          <label><input type="checkbox" checked={takeHistory} disabled={working || !source?.history} onChange={event => setHistory(event.target.checked)}/>{text("سجل التصفح (أحدث 5000 صفحة)", "Browsing history (newest 5,000 pages)")}</label>
        </div>
        <button type="button" className="button primary" disabled={working || !source || (!takeBookmarks && !takeHistory)} onClick={() => void run()}>
          <ArrowDownToLine size={16} aria-hidden="true"/>{working ? text("جارٍ الاستيراد…", "Importing…") : text("استيراد الآن", "Import now")}
        </button>
      </>}
    <p className="field-hint">{text("لا يقرأ لبيب كلمات المرور ولا ملفات الارتباط ولا بيانات الدفع من المتصفحات الأخرى؛ ستسجّل دخولك إلى المواقع من جديد داخل لبيب. إعادة الاستيراد لا تكرّر ما سبق استيراده.", "Labeeb does not read passwords, cookies or payment data from other browsers; you sign in to websites again inside Labeeb. Importing again does not duplicate what was already imported.")}</p>
  </section>;
}
