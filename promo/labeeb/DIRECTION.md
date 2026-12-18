# Labeeb launch ad: where things are

- **The delivered film:** `labeeb-launch.mp4` (28.8 s, 1080×1920, 30 fps, AAC). Made from `labeeb-ad/`: its board is
  `labeeb-ad/BOARD.md`, the picture `labeeb-ad/film.tsx`, the music and every beat `labeeb-ad/sound.py`, the cuts
  and what changed in each `labeeb-ad/NOTES.md`. Render it again with `sh render-cut.sh N` (the 60 fps film, muxed
  and scanned), and the delivery from the `film-30` composition (see NOTES.md).
- **The first version** (rejected): `labeeb-launch-v1.mp4`, from `labeeb-launch.tsx` and `components/`.
- **Real interface only.** iPhone screens from the project's CI simulator run; the assistant's question and answer
  from the desktop app's capture on the Labeeb website; tab cards from the Android Play capture. Nothing on a screen
  was written for the film.
- **Music:** VCSL Steinway B piano (CC0) and a pad, room and interface sounds made in `sound.py`. No credit needed.
- **Not in git:** the renders (`out/`, every `.mp4`), the piano samples and the mix. To rebuild the sound, run in
  `labeeb-ad/`: `raea make sounds get vcsl/grand-piano-steinway-b`, then `python sound.py` (with the
  video-decompiler environment's Python), which writes `media/sound.wav` again.
