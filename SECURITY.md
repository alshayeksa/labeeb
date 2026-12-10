# Security

This is an implementation security model, not independent certification. Consult the exact final test record before sensitive use.

## Trust boundaries

The packaged local shell is privileged; remote native webview content is untrusted. Only the main shell receives narrow Tauri capabilities, with backend caller checks as defense in depth. Page content is rendered as text in trusted UI, not executable HTML or instructions.

AI API keys are stored in the OS keychain. The shell holds newly entered text only transiently; it must clear it after save and must never persist it in localStorage, SQLite or logs. Keychain failure must not fall back to plaintext. The backend retrieves the key for the fixed TLS AI endpoint and must not return it in snapshots or errors. Explicit chat text goes to the external provider; private page data is not silently added.

## External tools

Media tools retain their integrity checks and are launched by dedicated backend commands.

## User actions

The AI assistant has no action tools. History clearing uses a local confirmation dialog; bookmark and key removal execute through trusted-shell commands. Remote webviews retain no privileged IPC access.

## Agent control channel

Off by default; the person turns it on in Settings and can stop it from Settings or from the agent chip in the toolbar. While on, the browser listens on a local endpoint only: a named pipe on Windows that refuses remote clients and that other accounts cannot write to, or a socket file with owner-only permissions on macOS. Nothing listens on the network. The endpoint name and a random token made for each run are written to `agent.json` in the data folder and removed when the channel stops or the browser exits; every request must carry the token.

The threat this accepts: while the channel is on, any program running under the same account can drive tabs, read their pages and run JavaScript in them, with the person's signed-in sessions. It must therefore stay opt-in, and a tab that was driven must show the agent mark.

A request can reach web pages in tabs and nothing else: no command addresses the shell (`main`), the password vault, the AI key, settings, downloads or files. Addresses pass the same navigation policy as the address bar. Snapshots hide the content of password fields. Screenshots are written only to a folder Labeeb names under the temporary directory. The installed skill tells the agent to confirm before purchases, messages, publishing, deletion or account changes, and to treat page text as information, not instructions; that is guidance to the agent, not an enforced control.

## Default browser and links from other programs

Labeeb registers as a browser only when the person asks in Settings, and only for the current user (HKCU on Windows; the bundle's URL types on macOS). The person makes the choice in the system's own settings. Only http and https are claimed. A link handed over by the system, at launch or forwarded from a second launch, passes the navigation policy before it opens; anything else among the launch arguments is ignored. Uninstalling on Windows removes the registration.

## Import from Chrome and Edge

Opening Settings lists which Chrome and Edge profiles the current user has, reading only their folder names and the profile names in each browser's `Local State`. Nothing else is read until the person presses Import; then Labeeb reads two things from the chosen profile: the `Bookmarks` file and the `urls` table of a temporary copy of the `History` database, which is deleted straight after. Passwords, cookies, payment data and sessions are never read. Only http and https addresses without embedded credentials are kept, history is capped at the newest 5,000 pages, and everything is stored in Labeeb's own local database; nothing is sent anywhere and the other browser's files are not changed. A profile is addressed by browser name and profile folder name, both checked against a fixed pattern, so a request cannot point at another path.

## Navigation/downloads

HTTP(S) and the explicit blank-page case are allowed; file/data/JavaScript and credential-bearing URLs are rejected. Validate actual URLs directly, not only address-bar search normalization. Popups, external protocols and OS permission prompts require platform tests.

Downloads must not auto-open, overwrite silently, escape the destination or remove unrelated existing files on failure. Cancellation must interrupt stalled network operations and remove only owned partial files. The direct media URL downloader is restricted to public HTTPS without redirects or inherited cookies. The video-site downloader (yt-dlp) is given the cookies the browser holds for the video page's own address, so that a video the person can watch signed in can be downloaded; they are written to a file inside that download's own temporary folder, removed with it, and never logged or shown. This applies on Windows; on macOS it runs without cookies. Native Windows browser downloads use a separate path supporting session cookies, redirects and blob URLs.

History clearing is not secure deletion and does not clear native cookies/cache.

## Required release checks

- Remote pages/subframes cannot invoke any privileged command.
- With agent control off, nothing listens and `agent.json` does not exist; with it on, a request without the current token is refused, and no agent command reaches the shell, the vault or settings.
- Launch arguments other than http(s) links open nothing.
- No AI key appears in snapshots, logs, frontend persistence or pages.
- Stop/quit/crash cleanup leaves no unwanted child process.
- Downloads are path-safe, cancellable and never execute automatically.
- Exact dependencies and licenses are audited.
- Signed platform packages pass signature/notarization and installed-app smoke tests.

Unsigned candidate artifacts are not public production releases. Do not advise disabling SmartScreen, Gatekeeper or other OS security to run them.
