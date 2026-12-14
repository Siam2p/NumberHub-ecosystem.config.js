import React from 'react';
import { createRoot } from 'react-dom/client';
import { LayoutDashboard } from 'lucide-react';
import './styles.css';

function App() {
  return (
    <main className="shell">
      <LayoutDashboard size={32} aria-hidden="true" />
      <p className="eyebrow">NumberHub</p>
      <h1>Administration dashboard</h1>
      <p className="muted">The dashboard foundation is ready for the authenticated admin modules.</p>
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

