import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './design/tokens.css';
import { startTheme } from './design/theme';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element in index.html');

startTheme();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
