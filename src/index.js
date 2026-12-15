import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode><App /></React.StrictMode>
);

if ('serviceWorker' in navigator && window.isSecureContext) {
  const manifestLink = document.querySelector('link[rel="manifest"]');
  if (manifestLink) {
    const manifestUrl = new URL(manifestLink.href);
    const workerUrl = new URL('service-worker.js', manifestUrl);
    const scope = new URL('./', manifestUrl).pathname;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(workerUrl, { scope }).catch(() => {});
    }, { once: true });
  }
}
