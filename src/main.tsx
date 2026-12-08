import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-sc';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/app';
import { registerServiceWorker } from './app/pwa/register-service-worker';
import { syncDeviceTier } from './shared/lib/device-tier';

syncDeviceTier();
registerServiceWorker();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
