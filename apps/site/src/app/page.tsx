import Link from 'next/link';
import localFont from 'next/font/local';
import { NotebookSample, EvidenceButton } from '@/components/notebook-sample';
import './daybook.css';
import { SiteFooter } from '@/components/site-footer';
import { IntroVideo } from '@/components/intro-video';
import { Changelog } from '@/components/changelog';
import { lectureCitation, slidesCitation, oxygenNote } from '@/lib/fixtures';
import { publicPageMetadata, siteDescription, siteTitle } from '@/lib/seo';
import { siteUrl } from '@/lib/site-url';

const repository = 'https://github.com/pradeept/noteesta';

export const metadata = publicPageMetadata(siteTitle, siteDescription, '/');

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${siteUrl}/#website`,
      name: 'Noteesta',
      url: siteUrl,
      description: siteDescription,
      inLanguage: 'en',
    },
    {
      '@type': ['SoftwareApplication', 'SoftwareSourceCode'],
      '@id': `${siteUrl}/#application`,
      name: 'Noteesta',
      url: siteUrl,
      description: siteDescription,
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web',
      isAccessibleForFree: true,
      codeRepository: repository,
      featureList: [
        'Source-linked notes from YouTube videos, PDFs, recordings, and handwritten notes',
        'Flashcards, quizzes, and study roadmaps',
        'Interactive visuals and optional 3D models',
        'Self-hosting with Ollama or personal provider keys',
      ],
    },
  ],
};

const body = localFont({
  variable: '--day-body',
  src: [
    { path: './fonts/dm-sans/dm-sans-latin-400-normal.woff2', weight: '400' },
    { path: './fonts/dm-sans/dm-sans-latin-700-normal.woff2', weight: '700' },
  ],
});
const display = localFont({
  variable: '--day-display',
  src: [
    { path: './fonts/fraunces/fraunces-latin-700-normal.woff2', weight: '700' },
    { path: './fonts/fraunces/fraunces-latin-700-italic.woff2', weight: '700', style: 'italic' },
  ],
});
const hand = localFont({
  variable: '--day-hand',
  src: './fonts/caveat/caveat-latin-700-normal.woff2',
  weight: '700',
});

const steps = [
  ['Gather your materials', 'Add a recording, a PDF or a photo of the diagram you drew in class.'],
  [
    'Make a Study Pill',
    'Choose the sources for one lesson. Add visuals or flashcards when you want them.',
  ],
  [
    'Check your recall',
    'Read the notes, follow citations and take a quiz on the topics you picked.',
  ],
];
const questions = [
  [
    'What’s a Study Pill?',
    'One lesson built from the sources you choose, with editable notes, references and optional study activities.',
  ],
  [
    'Can I use a YouTube lecture?',
    'Yes. Noteesta supports YouTube links and public web pages as well as documents, images, audio and video files.',
  ],
  [
    'Can I run Noteesta myself?',
    'Yes. You can self-host Noteesta with Ollama or use your own provider keys.',
  ],
  [
    'What can I try here?',
    'The sample uses bundled biology materials. You can explore it without an account.',
  ],
];

function ProductTour() {
  return (
    <section className="tour" id="intro-video" aria-label="Product tour">
      <div>
        <IntroVideo />
      </div>
      <div>
        <h3>See Noteesta in action</h3>
        <div className="marketing-video-caption">
          <p id="video-description">
            See notes, source references, visuals, and practice in a sample Study Pill.
          </p>
          <details className="marketing-video-transcript">
            <summary>Read the video description</summary>
            <p>
              Instrumental electronic music accompanies a tour of the interactive sample. PDF
              slides, a lecture recording, and handwritten notes come together through the sample
              upload and preparation animation, then a completed Study Pill appears.
            </p>
            <p>
              Note chapters open, a source reference reveals its excerpt, and an energy-flow visual
              connects the light reactions to the Calvin cycle. The chloroplast model rotates before
              a flashcard reveals its answer. The film closes with “Make sense of what you study”
              and an invitation to explore the sample at noteesta.com.
            </p>
          </details>
        </div>
        <Changelog />
      </div>
    </section>
  );
}

const evidence = {
  Light: {
    title: lectureCitation.sourceName,
    locator: lectureCitation.locator,
    excerpt: lectureCitation.excerpt,
  },
  Water: {
    title: 'Study note',
    locator: 'What to remember',
    excerpt: oxygenNote.replaceAll('**', ''),
  },
  Carbon: {
    title: slidesCitation.sourceName,
    locator: slidesCitation.locator,
    excerpt: slidesCitation.excerpt,
  },
};

function StudyTools() {
  return (
    <section className="wrap section" id="tools">
      <span className="tag">Study tools / Sample lesson</span>
      <h2>Inside your notebook</h2>
      <div className="pair feature">
        <div>
          <h3>Read it in your words</h3>
          <p>
            Edit a note while the lecture is fresh. Use the references to check what your lecturer
            actually said.
          </p>
          <Link className="primary" href="/app">
            Explore the sample →
          </Link>
        </div>
        <div className="panel">
          <span className="tag">{lectureCitation.sourceName}</span>
          <h3>Catching light</h3>
          Light reactions in the thylakoid membrane supply ATP and NADPH to the Calvin cycle.{' '}
          <EvidenceButton topic="Light" evidence={evidence.Light} />
        </div>
      </div>
      <div className="pair feature">
        <div>
          <h3>Ask a follow-up</h3>
          <p>
            Ask about one detail and open the passage behind the answer. Try the question about
            oxygen.
          </p>
        </div>
        <div className="panel">
          <span className="tag">Example conversation</span>
          <details open>
            <summary>Where does the oxygen come from?</summary>
            <div className="answer">
              Plants split water during the light reactions, releasing oxygen.{' '}
              <EvidenceButton topic="Water" evidence={evidence.Water} />
            </div>
          </details>
        </div>
      </div>
      <div className="pair feature">
        <div>
          <h3>Catch a mix-up</h3>
          <p>
            Test yourself before the quiz. If you mix up the steps, follow the reference back to
            your slides.
          </p>
        </div>
        <div className="panel">
          <span className="tag">Recall card</span>
          <h3>What does the Calvin cycle produce?</h3>
          <details>
            <summary>Reveal answer</summary>
            <div>
              G3P, a building block for sugars.{' '}
              <EvidenceButton topic="Carbon" evidence={evidence.Carbon} />
            </div>
          </details>
        </div>
      </div>
      <ProductTour />
    </section>
  );
}

export default function Home() {
  return (
    <div className={`marketing-page daybook ${body.variable} ${display.variable} ${hand.variable}`}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, '\\u003c'),
        }}
      />
      <a className="marketing-skip" href="#main-content">
        Skip to content
      </a>
      <header className="wrap">
        <Link className="marketing-wordmark" href="/" aria-label="Noteesta home">
          <span className="marketing-mark" aria-hidden="true">
            n
          </span>
          <span>noteesta</span>
        </Link>
        <nav aria-label="Main navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#tools">Study tools</a>
          <a href="#faq">FAQ</a>
        </nav>
        <Link className="primary" href="/app">
          Try sample →
        </Link>
      </header>
      <main id="main-content" tabIndex={-1}>
        <section className="hero section wrap" aria-labelledby="hero-title">
          <div>
            <span className="tag">Open-source study notebook</span>
            <h1 id="hero-title">
              Messy lecture.
              <br />
              <em>Clear notes.</em>
            </h1>
            <p className="lead">
              Turn your slides, recordings and scribbles into a Study Pill you can edit, question
              and quiz yourself on.
            </p>
            <div className="row">
              <Link className="primary" href="/app">
                Explore the notebook →
              </Link>
              <small>Sample · No sign-in</small>
            </div>
          </div>
          <NotebookSample evidence={evidence} />
        </section>
        <section className="band section" id="how-it-works">
          <div className="wrap">
            <span className="tag">How it works</span>
            <h2>From class to study time</h2>
            <ol className="steps">
              {steps.map(([title, description], i) => (
                <li key={title} className="panel">
                  <span className="number" aria-hidden="true">
                    0{i + 1}
                  </span>
                  <h3>{title}</h3>
                  {description}
                </li>
              ))}
            </ol>
          </div>
        </section>
        <StudyTools />
        <section className="wrap section pair" id="faq">
          <h2>Questions?</h2>
          <div>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="band section close">
          <div className="wrap">
            <h2>Ready to turn the page?</h2>
            <Link className="primary" href="/app">
              Try the sample Study Pill →
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter showDockerSetup />
    </div>
  );
}
