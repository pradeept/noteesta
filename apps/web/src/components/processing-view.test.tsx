// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProcessingView } from '@/components/processing-view';
import type { StudyPill } from '@/lib/types';

vi.mock('@/components/wikipedia-fact-card', () => ({
  WikipediaFactCard: () => <div data-testid="wikipedia-fact-card">A little curiosity</div>,
}));

afterEach(cleanup);

const pill = {
  id: 'pill-1',
  title: 'Photosynthesis',
  status: 'processing',
  progress: 42,
  sources: [],
} as unknown as StudyPill;

describe('ProcessingView', () => {
  it('places the Wikipedia fact card after the title and progress indicator', () => {
    const { container } = render(<ProcessingView pill={pill} />);
    const section = container.querySelector('.processing-view');
    const title = screen.getByRole('heading', { level: 1 });
    const progress = container.querySelector('.progress-line');
    const fact = screen.getByTestId('wikipedia-fact-card');

    expect(section).not.toBeNull();
    expect(section!.contains(fact)).toBe(true);
    expect(title.compareDocumentPosition(fact) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(progress).not.toBeNull();
    expect(progress!.compareDocumentPosition(fact) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(screen.getAllByTestId('wikipedia-fact-card')).toHaveLength(1);
  });
});
