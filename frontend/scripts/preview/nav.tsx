/** Hash router for the preview: "/quiz/abc" is "#quiz-abc". claude.ai reserves some names, "settings" among them. */
import { useSyncExternalStore, type AnchorHTMLAttributes } from 'react';
import { isPage } from '../../src/components/pages';

const toHash = (p: string) => (p === '/' ? '#home' : p === '/settings' ? '#my-settings' : `#${p.slice(1).replace('/', '-')}`);
let last = '/';
/** Hashes that name no screen, such as the skip link's, leave the current screen as it is. */
function path(): string {
  const h = location.hash.slice(1), [page, ...rest] = h.split('-');
  if (!h || h === 'home') last = '/';
  else if (h === 'my-settings') last = '/settings';
  else if (isPage(page)) last = `/${page}${rest.length ? `/${rest.join('-')}` : ''}`;
  return last;
}
const subscribe = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };
export const usePath = (): string => useSyncExternalStore(subscribe, path);
export const Link = ({ href, ...p }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <a href={toHash(href)} {...p} />;
const go = (p: string, replace?: boolean): void => { if (replace) location.replace(toHash(p)); else { location.hash = toHash(p); scrollTo(0, 0); } };
export const useGo = () => go;
