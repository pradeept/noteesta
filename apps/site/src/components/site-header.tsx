import Link from 'next/link';

export function SiteHeader() {
  return (
    <>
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
          <Link href="/#how-it-works">How it works</Link>
          <Link href="/#tools">Study tools</Link>
          <Link href="/#faq">FAQ</Link>
        </nav>
        <Link className="primary" href="/app">
          Try sample →
        </Link>
      </header>
    </>
  );
}
