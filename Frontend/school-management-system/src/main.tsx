import './utils/safeStorage';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './styles/themes.css';
import App from './App.tsx';
import { installVitePreloadErrorHandler } from './utils/lazyRetry';

installVitePreloadErrorHandler();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
