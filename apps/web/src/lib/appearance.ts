export const palettes = ['mocha', 'grove', 'fern', 'clay', 'ocean'] as const;
export const defaultPalette = palettes[0];

export function saveAppearance(key: 'palette' | 'theme' | 'readerBackground', value: string) {
  document.documentElement.dataset[key] = value;
  try {
    localStorage.setItem(
      `noteesta-${key === 'readerBackground' ? 'reader-background' : key}`,
      value,
    );
  } catch {
    // The current document still reflects the choice when storage is blocked.
  }
}
