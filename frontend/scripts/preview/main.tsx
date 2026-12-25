import { createRoot } from 'react-dom/client';
import { isPage, Screen } from '@/components/pages';
import { Shell } from '@/components/shell/Shell';
import { usePath } from '@/lib/nav';
import { prepare } from './platform';

function App() {
  const [, page, id] = usePath().split('/');
  return <Shell><Screen page={isPage(page) ? page : 'home'} id={id} /></Shell>;
}
void prepare().finally(() => createRoot(document.getElementById('root')!).render(<App />));
