# Cuts

| cut | what changed | scan |
|---|---|---|
| 1 | the board built whole: trouble, the hint and the name, reading mode on the iPhone screens, the assistant, privacy, the mark | 0 to fix; 14.2 s of holds; -14.4 LUFS, -2.5 dBTP |
| 2 | a held frame creeps (camera, the name, the end card breathe) | 10.3 s of holds |
| 3 | the name leaves before the page returns; the question comes sooner; the page comes back into the final stack; the answer framed without cutting words | 12.2 s of holds (reading time on the answer and the reading view, kept on purpose) |
| 4 | the answer at 1.1x so no line touches the frame; the API note 54 px | same |
| 5 | a faint plain grain from noise images dithers the near-black ground (raea check found blocky darks in every encode before it) | 0 to fix, 0 to check; raea check passes on TikTok and Instagram |

Delivered: `film-30` (every other frame of the 60 fps film), raea `--quality master`, with `media/sound.wav` as AAC,
as `../labeeb-launch.mp4`. `vd export` cannot finish here: raea 0.1.17's goal check crashes after every render on
Windows (`child_process.spawn`), so `../render-cut.sh N` renders, muxes and scans instead.

Note on holds: from cut 5 the per-frame noise hides still stretches from the scan and from raea's frozen check, so
cut 4's count (about 12 s, under the name, on the reading view, on the answer, and the 3 s end hold) still describes
the picture. Those rests are chosen: the camera creeps and the name and end card breathe through them.

| 6 | words kept 140 px from the right edge (Reels' buttons); the star rests under the words, not through them; the band behind the words solid; the subtitle and the API note on long enough to read | raea check with the manifest: 0 errors on TikTok and Instagram |
