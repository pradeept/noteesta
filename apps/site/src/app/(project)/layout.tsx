import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { daybookFonts } from '../daybook-fonts';
import '../daybook.css';

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`marketing-page daybook ${daybookFonts}`}>
      <SiteHeader />
      <main className="project-document" id="main-content" tabIndex={-1}>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
