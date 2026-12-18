// Where things are on the real captures, in each capture's own pixels. Change these with the files in media/app/.

/** the iPhone screens (media/app/screen-page, -menu, -reader.png): simulator captures from the project's CI, cropped
 * below the status bar and scaled from 1206 to 1080 wide */
export const SCREEN = {
  h: 2181,
  /** the menu's "وضع القراءة" row (its icon), which the star presses, on screen-menu.png */
  reader: { x: 931, y: 749 },
  /** the menu sheet's top edge on screen-menu.png; above it is the page, dimmed */
  sheetTop: 262,
  /** how much the menu dims the page behind it (measured: 234 becomes 122) */
  dim: 0.48,
};

/** the tab cards: the Android tabs capture (screen-tabs.png, 1080 x 1730), used only for the cards themselves */
export const TABS_H = 1730;

/** the tab cards on screen-tabs.png */
export const TAB_CARDS = [
  { x: 551, y: 231, w: 476, h: 604 },
  { x: 54, y: 231, w: 476, h: 604 },
  { x: 551, y: 877, w: 476, h: 604 },
  { x: 54, y: 877, w: 476, h: 604 },
  { x: 551, y: 231, w: 476, h: 604 },
];

/** the assistant panel (media/app/assistant-panel.png, the desktop app's capture on the Labeeb website, cropped to the
 * panel, scaled 1.7 and with the empty space under the answer taken out) */
export const ASSIST = {
  w: 1013, h: 1242,
  bubble: { top: 196, bottom: 400 },
  answer: { top: 400, bottom: 1070 },
  input: { top: 1070 },
  send: { x: 85, y: 1138 },
};
