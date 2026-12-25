import { createRoot } from 'react-dom/client';
import { App } from './App';
import { prepare } from './platform';

void prepare().finally(() => createRoot(document.getElementById('root')!).render(<App />));
