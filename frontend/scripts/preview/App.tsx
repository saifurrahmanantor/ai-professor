import { isPage, Screen } from '@/components/pages';
import { Shell } from '@/components/shell/Shell';
import { usePath } from '@/lib/nav';

export function App() {
  const [, page, id] = usePath().split('/');
  return <Shell><Screen page={isPage(page) ? page : 'home'} id={id} /></Shell>;
}
