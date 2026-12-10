/** Folder accent colors. Chosen to stay legible on both YouTube's light and dark backgrounds. */
export const FOLDER_COLORS = [
  '#3ea6ff', // blue
  '#2ba640', // green
  '#f9a825', // amber
  '#ff7043', // orange
  '#e53935', // red
  '#ec407a', // pink
  '#ab47bc', // purple
  '#5c6bc0', // indigo
  '#26a69a', // teal
  '#8d6e63', // brown
  '#78909c', // blue grey
] as const;

export const DEFAULT_FOLDER_COLOR = FOLDER_COLORS[0];

export const isHexColor = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);
