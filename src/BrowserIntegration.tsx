import { useState } from "react";
import { command } from "./bridge";
import BrowserImport from "./BrowserImport";
import { Bot, Check, Globe2 } from "./icons";
import type { BrowserModel } from "./useBrowser";

/**
 * Settings for the two ways Labeeb meets the rest of the system: being the browser that
 * opens links, and being driven by an AI agent through the browsing skill.
 */
export default function BrowserIntegration({ model: m }: { model: BrowserModel }) {
  const ar = m.locale === "ar";
  const text = (a: string, e: string) => (ar ? a : e);
  const standard = m.snapshot.settings.defaultBrowser;
  const agent = m.snapshot.settings.agent;
  const [working, setWorking] = useState(false);
  const installSkill = async (target: "claude" | "codex" | "choose") => {
    if (working) return;
    setWorking(true);
    try {
      const path = await command<string | null>("agent_skill_install", { target });
      if (path) m.notify(text(`حُفظت مهارة التصفح في: ${path}`, `The browsing skill was saved to: ${path}`));
    } catch (error) { m.notify(String(error), true); } finally { setWorking(false); }
  };
  return <>
    {standard?.supported && <section className="settings-card">
      <div className="setting-title"><Globe2 size={20}/><h2>{text("المتصفح الافتراضي", "Default browser")}</h2>
        <span className={`status-pill ${standard.isDefault ? "online" : ""}`}>{standard.isDefault ? text("لبيب هو الافتراضي", "Labeeb is the default") : text("ليس الافتراضي", "Not the default")}</span>
      </div>
      <p>{text("اجعل لبيب المتصفح الذي تُفتح به الروابط من البريد والمستندات وبقية البرامج. يسجّل لبيب نفسه في النظام ثم يفتح لك صفحة التطبيقات الافتراضية لتختاره؛ النظام لا يسمح لأي برنامج بتغيير هذا الاختيار دون تأكيدك.", "Make Labeeb the browser that opens links from mail, documents and other programs. Labeeb registers itself with the system, then opens the default apps page for you to choose it; the system lets no program change this choice without your confirmation.")}</p>
      <button type="button" className={`button ${standard.isDefault ? "" : "primary"}`} disabled={m.busy || !m.isNative}
        onClick={() => void m.run("default_browser_set", undefined, text("سُجّل لبيب في النظام. اختر «Labeeb» في صفحة الإعدادات التي فُتحت.", "Labeeb is registered. Choose “Labeeb” in the settings page that just opened."))}>
        {standard.isDefault && <Check size={16} aria-hidden="true"/>}
        {standard.isDefault ? text("فتح إعدادات التطبيقات الافتراضية", "Open default apps settings") : text("اجعل لبيب المتصفح الافتراضي", "Make Labeeb the default browser")}
      </button>
    </section>}
    {agent && <section className="settings-card" id="settings-agent" tabIndex={-1}>
      <div className="setting-title"><Bot size={20}/><h2>{text("مهارة التصفح للوكلاء الأذكياء", "Browsing skill for AI agents")}</h2>
        <span className={`status-pill ${agent.enabled ? "online" : ""}`}>{agent.enabled ? text("التحكم مفعّل", "Control on") : text("التحكم متوقف", "Control off")}</span>
      </div>
      <p>{text("أضف مهارة لبيب إلى نموذج الذكاء الاصطناعي الذي تستخدمه (مثل Claude Code أو Codex من OpenAI) ليتصفح بها: يفتح الصفحات، يقرأ محتواها، يضغط الأزرار ويملأ النماذج داخل لبيب، مستخدمًا المواقع التي سجّلت دخولك فيها.", "Add Labeeb’s skill to the AI model you use (such as Claude Code or OpenAI’s Codex) so it can browse with it: open pages, read them, click buttons and fill forms inside Labeeb, using the sites you are signed in to.")}</p>
      <button type="button" className={`button ${agent.enabled ? "primary" : ""}`} role="switch" aria-checked={agent.enabled} disabled={m.busy || !m.isNative}
        aria-label={text("السماح للوكلاء الأذكياء بالتحكم في لبيب", "Allow AI agents to control Labeeb")}
        onClick={() => void m.run("agent_set_enabled", { enabled: !agent.enabled }, agent.enabled ? text("أُوقف تحكم الوكلاء في المتصفح.", "Agent control of the browser was stopped.") : text("فُعّل تحكم الوكلاء. يظهر رمز الوكيل على أي تبويب يتحكم به.", "Agent control is on. A tab driven by an agent shows the agent mark."))}>
        {agent.enabled && <Check size={16} aria-hidden="true"/>}
        {text("السماح للوكلاء الأذكياء بالتحكم في لبيب", "Allow AI agents to control Labeeb")}
        <span aria-hidden="true"> — {agent.enabled ? text("مفعّل", "On") : text("متوقف", "Off")}</span>
      </button>
      <p className="field-hint">{text("التحكم متوقف افتراضيًا. عند تفعيله يستطيع أي برنامج يعمل بحسابك على هذا الجهاز أن يقود تبويبات لبيب ويقرأ صفحاتها، فلا تفعّله إلا وأنت تستخدم وكيلًا تثق به. لا يصل الوكيل إلى خزنة كلمات المرور ولا إلى إعدادات لبيب، ويظهر رمز الوكيل على التبويب الذي يتحكم به مع زر إيقاف في شريط الأدوات.", "Control is off by default. While it is on, any program running under your account on this device can drive Labeeb’s tabs and read their pages, so turn it on only while you use an agent you trust. The agent cannot reach the password vault or Labeeb’s settings, and a tab it drives shows the agent mark with a stop button in the toolbar.")}</p>
      <div className="button-row">
        <button type="button" className="button" disabled={working || !m.isNative} onClick={() => void installSkill("claude")}>{text("تثبيت المهارة في Claude", "Install the skill for Claude")}</button>
        <button type="button" className="button" disabled={working || !m.isNative} onClick={() => void installSkill("codex")}>{text("تثبيت المهارة في Codex", "Install the skill for Codex")}</button>
        <button type="button" className="button" disabled={working || !m.isNative} onClick={() => void installSkill("choose")}>{text("حفظ المهارة في مجلد آخر…", "Save the skill to another folder…")}</button>
      </div>
      <p className="field-hint">{text("بعد التثبيت أعد تشغيل الوكيل ثم اطلب منه بلغتك: «افتح هذا الموقع في لبيب واقرأه لي». في Codex يمكنك أيضًا كتابة ‎$labeeb-browser‎ لاختيار المهارة، أو ‎/skills‎ لعرض المهارات. تعمل المهارة مع الوكلاء الذين يعملون على جهازك، لا مع محادثة ChatGPT في المتصفح.", "After installing, restart the agent and ask in your own words: “open this site in Labeeb and read it to me”. In Codex you can also type $labeeb-browser to pick the skill, or /skills to list skills. The skill works with agents that run on your device, not with ChatGPT chat in a browser.")}</p>
      {agent.command && <>
        <p className="field-hint">{text("المهارة تشرح للنموذج هذا الأمر؛ ويمكنك تجربته بنفسك من الطرفية:", "The skill teaches the model this command; you can also try it yourself in a terminal:")}</p>
        <pre className="agent-command" dir="ltr" lang="en">{agent.command} tabs</pre>
      </>}
    </section>}
    <BrowserImport model={m}/>
  </>;
}
