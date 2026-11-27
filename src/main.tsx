import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AccessProvider} from './components/AccessProvider.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <AccessProvider>
      <App />
    </AccessProvider>
  </ErrorBoundary>
);
