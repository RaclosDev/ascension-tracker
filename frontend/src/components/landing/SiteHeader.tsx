import type { MouseEvent, ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Wordmark from './Wordmark';

// Header shared by the landing and /login: brand on the left, whatever the page needs on the right.
// On the landing, the brand goes back up to the top (and drops the #section from the address).
export default function SiteHeader({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const toTop = (event: MouseEvent<HTMLAnchorElement>) => {
    if (location.pathname !== '/') return;
    event.preventDefault();
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // The landing scrolls inside its own box (the app shell keeps the body still).
    const scroller = event.currentTarget.closest('.landing') ?? document.scrollingElement;
    scroller?.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
    if (window.location.hash)
      navigate({ pathname: '/', search: location.search }, { replace: true });
  };
  return (
    <header className="fam-container fam-header">
      <Link to="/" className="fam-brand" aria-label="Ascension, inicio" onClick={toTop}>
        <Wordmark />
      </Link>
      <div className="fam-header__end">{children}</div>
    </header>
  );
}
