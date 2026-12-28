import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadCatalog } from './data/catalog';
import { readLists, task } from './data/engine';
import { problemOf } from './data/useLoad';
import './design/tokens.css';
import { startTheme } from './design/theme';
import { Splash } from './screens/Splash';

const element = document.getElementById('root');
if (!element) throw new Error('Missing #root element in index.html');
const root = createRoot(element);

async function start() {
  root.render(<Splash />);
  try {
    await loadCatalog(readLists);
  } catch (error) {
    root.render(<Splash problem={problemOf(error)} onRetry={() => void start()} />);
    return;
  }
  // The rest of the app uses the catalog from its first line.
  const { App } = await import('./App');
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

startTheme();
// The database needs a second to start, so it starts together with the rest.
task(() => Promise.resolve()).catch(() => undefined);
void start();
