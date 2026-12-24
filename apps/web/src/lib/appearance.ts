export const palettes = ['grove', 'mocha', 'fern', 'clay', 'ocean'] as const;
export const defaultPalette = 'grove';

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
