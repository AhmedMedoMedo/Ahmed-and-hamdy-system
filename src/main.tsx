import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initPWAInstallCapture } from './hooks/usePWAInstall';
import { registerScopedServiceWorker } from './utils/pwaManager';

// Capture beforeinstallprompt early before any route/login gate mounts
initPWAInstallCapture();

// Register scoped PWA service worker
registerScopedServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
