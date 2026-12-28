import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerScopedServiceWorker } from './utils/pwaManager';

// Register scoped PWA service worker
registerScopedServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
