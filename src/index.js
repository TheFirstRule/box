import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';

async function initApp() {
  if (window.__TAURI__) {
    // Если приложение запущено через Tauri
    await import('@tauri-apps/api');
  }
  
  const root = ReactDOM.createRoot(document.getElementById('root'));
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

initApp();