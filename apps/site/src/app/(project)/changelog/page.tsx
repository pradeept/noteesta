import { readFile } from 'node:fs/promises';
import path from 'node:path';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { publicPageMetadata } from '@/lib/seo';

const description = 'Updates, improvements, and fixes to Noteesta.';
export const metadata = publicPageMetadata('Changelog · Noteesta', description, '/changelog');

function ChangelogTitle({ children }: { children?: React.ReactNode }) {
  return (
    <>
      <h1>{children}</h1>
      <p>{description}</p>
    </>
  );
}

export default async function Changelog() {
  const markdown = await readFile(path.join(process.cwd(), 'content/changelog.md'), 'utf8');
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{ h1: ChangelogTitle }}>
      {markdown}
    </ReactMarkdown>
  );
}
