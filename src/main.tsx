import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import App from './App.tsx';
import ShareablePlanView from './components/ShareablePlanView.tsx';
import AdminExport from './components/AdminExport.tsx';
import Dashboard from './components/Dashboard.tsx';
import Terms from './components/Terms.tsx';
import Privacy from './components/Privacy.tsx';
import ContactSupport from './components/ContactSupport.tsx';
import CancellationRefund from './components/CancellationRefund.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/plan/:id" element={<ShareablePlanView />} />
        <Route path="/admin" element={<AdminExport />} />
        <Route path="/dashboard" element={<Dashboard />} />
        
        {/* Support & Contact Routes */}
        <Route path="/support" element={<ContactSupport />} />
        <Route path="/contact" element={<ContactSupport />} />

        {/* Terms of Service Routes */}
        <Route path="/terms" element={<Terms />} />
        <Route path="/terms-of-service" element={<Terms />} />

        {/* Privacy Policy Routes */}
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/privacy-policy" element={<Privacy />} />

        {/* Cancellation & Refund Policy Routes */}
        <Route path="/cancellation" element={<CancellationRefund />} />
        <Route path="/cancellation-and-refund" element={<CancellationRefund />} />
        <Route path="/cancellation-policy" element={<CancellationRefund />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
