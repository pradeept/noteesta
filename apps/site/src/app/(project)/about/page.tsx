import Image from 'next/image';
import { publicPageMetadata } from '@/lib/seo';

const repository = 'https://github.com/pradeept/noteesta';
export const metadata = publicPageMetadata(
  'About Noteesta',
  'How Noteesta started with exam prep for my sisters, and how you can contribute to this open-source study workspace.',
  '/about',
);

type Contributor = { id: number; login: string; type: string };

async function getContributors(): Promise<Contributor[]> {
  try {
    const response = await fetch(
      'https://api.github.com/repos/pradeept/noteesta/contributors?per_page=100',
      {
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(3000),
      },
    );
    if (!response.ok) return [];
    const contributors: Contributor[] = await response.json();
    return contributors.filter(({ type }) => type === 'User');
  } catch {
    return [];
  }
}

export default async function About() {
  const contributors = await getContributors();
  return (
    <>
      <h1>
        About <em>Noteesta</em>
      </h1>
      <p>I started Noteesta to help my sisters study for their exams.</p>
      <p>
        What began as a small project for them grew into something I wanted to share. I hope it
        makes studying a little easier for you, too.
      </p>
      <p>
        Noteesta is an open-source alternative to Turbo AI and NotebookLM. It brings your notes,
        recordings, and reading materials together. You can choose your AI model and host Noteesta
        yourself.
      </p>
      <h2>Made better together</h2>
      <p>
        If you spot a typo, find a bug, or have an idea for making Noteesta easier to use, I’d love
        to hear from you. If this is your first time contributing to open source, you’re welcome
        here.
      </p>
      <p className="project-links">
        <a href={`${repository}/issues`}>Contribute on GitHub</a>
        <a href={`${repository}/blob/main/CONTRIBUTING.md`}>Read the contributing guide</a>
      </p>
      <h2>Thank you to our contributors</h2>
      <p>Every suggestion, fix, and pull request helps someone study.</p>
      {contributors.length > 0 && (
        <ul className="contributors" aria-label="GitHub contributors">
          {contributors.map(({ id, login }) => (
            <li key={id}>
              <a href={`https://github.com/${login}`} title={`@${login}`}>
                <Image
                  unoptimized
                  src={`https://avatars.githubusercontent.com/u/${id}?s=88`}
                  alt={`@${login}`}
                  width={44}
                  height={44}
                />
              </a>
            </li>
          ))}
        </ul>
      )}
      <a href={`${repository}/graphs/contributors`}>See all contributors on GitHub</a>
      <p className="signature">
        <strong>Pradeep Tarakar</strong>
        Creator of Noteesta · <a href="https://pradeept.dev">pradeept.dev</a>
      </p>
    </>
  );
}
