import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { getEnvError } from './lib/supabase';
import { theme, ui } from './lib/theme';

const envError = getEnvError();

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);

if (envError) {
  // Понятная ошибка вместо белого экрана: админка не поднимется без env Supabase.
  root.render(
    <div style={{ ...ui.page, fontFamily: theme.font, maxWidth: 640, paddingTop: 64 }}>
      <h1 style={ui.h1}>АномалиЯ · админка не настроена</h1>
      <div style={ui.error}>{envError}</div>
      <p style={ui.muted}>После заполнения переменных перезапустите `pnpm --filter @anomaliya/admin dev`.</p>
    </div>,
  );
} else {
  root.render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </React.StrictMode>,
  );
}
