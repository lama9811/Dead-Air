import './ui/theme.css';
import { registerSW } from 'virtual:pwa-register';
import { mountApp } from './ui/app';

mountApp(document.getElementById('app')!);

// Cache everything on the first visit so the app opens with airplane mode on (R4.1).
registerSW({ immediate: true });
