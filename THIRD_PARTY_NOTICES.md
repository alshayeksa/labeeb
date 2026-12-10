# Third-party notices

Project source: Apache-2.0 (LICENSE). This is an initial inventory; review the exact locked dependency graph and preserve all required notices before public distribution.

- Tauri: Apache-2.0 OR MIT. Retain exact locked package notices.
- React, TypeScript, Vite and frontend dependencies: retain licenses from exact locked packages.
- Tajawal: SIL OFL 1.1, `licenses/Tajawal-OFL.txt`. Do not claim trademark ownership.
- WebView2/Windows runtime and WKWebView/macOS frameworks: vendor terms, not relicensed by this project.


Labeeb logo: user-approved artwork supplied for this project; platform icon files were generated with Tauri icon tooling.


## Optional video download tools
The independent Rust downloader launches yt-dlp, FFmpeg and Node on demand. The standard installer does not bundle these executables. See licenses/video-tools/README.md and accompanying upstream notices.

# Markdown rendering

The assistant uses react-markdown (MIT) and remark-gfm (MIT). License texts for installed production frontend dependencies are retained in `licenses/Frontend-dependencies.txt`.

## Windows title bar
The Snap Layouts overlay for the shell's own maximize button (`src-tauri/src/snap_layout.rs`) is adapted from tauri-plugin-frame: MIT, © 2024 Siddharth, © 2024 clarifei, `licenses/tauri-plugin-frame-MIT.txt`. The plugin itself is not a dependency.
