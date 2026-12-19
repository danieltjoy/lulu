import React, { useState, useEffect } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import { Download, Loader2, Lock, LogIn, LogOut, ArrowLeft, ShieldAlert } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { Link } from 'react-router-dom';
import { buildLeadsCsv } from '../utils/sleepValidation';
import { handleFirestoreError, OperationType } from '../utils/firebaseError';
import {
  executeQueryWithIndexFallback,
  isOrderedFirestoreQueriesEnabled,
} from '../utils/firestoreQueryConfig';

const ADMIN_EMAIL = 'daniel.tjoy@gmail.com';

export default function AdminExport() {
  const { user, loading: authLoading, signingIn, authError, loginWithGoogle, logout } = useAuth();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    document.title = "Admin Export | Lullaby & Nest";
  }, []);

  const isAuthorizedAdmin = Boolean(user && user.email === ADMIN_EMAIL && user.emailVerified);

  const exportLeads = async () => {
    if (!isAuthorizedAdmin) {
      setMessage('Administrator authentication required.');
      return;
    }

    setLoading(true);
    setMessage('');
    try {
      const leadsCol = collection(db, 'leads');
      const leadsSnap = await executeQueryWithIndexFallback(
        () => getDocs(query(leadsCol, orderBy('createdAt', 'desc'), limit(500))),
        () => getDocs(query(leadsCol, limit(500))),
        isOrderedFirestoreQueriesEnabled()
      );
      const leads: any[] = [];
      leadsSnap.forEach((docSnap) => {
        leads.push({ id: docSnap.id, ...docSnap.data() });
      });

      if (leads.length === 0) {
        setMessage('No leads found.');
        setLoading(false);
        return;
      }

      const csvContent = buildLeadsCsv(leads);

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', `leads_export_${new Date().toISOString().split('T')[0]}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setMessage(`Exported ${leads.length} lead(s) successfully.`);
    } catch (error: any) {
      try {
        handleFirestoreError(error, OperationType.LIST, 'leads');
      } catch {
        setMessage('Error exporting leads. Verify you are signed in with the administrator account.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-neutral-bg flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-sage-base" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-bg text-neutral-text p-8 flex flex-col items-center justify-center">
      <div className="max-w-md w-full bg-neutral-card p-8 rounded-2xl shadow-sm border border-sage-tint space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-medium hover:text-navy-deep">
            <ArrowLeft className="w-4 h-4" /> Back to Home
          </Link>
          {user && (
            <button onClick={logout} className="inline-flex items-center gap-1 text-xs text-neutral-muted hover:text-navy-deep">
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Lock className="w-5 h-5 text-sage-base" />
          <h1 className="text-2xl font-bold text-navy-deep">Admin Export</h1>
        </div>

        {!user ? (
          <div className="space-y-4">
            <p className="text-sm text-neutral-muted">
              Sign in with the authorized administrator Google account to export collected parent leads.
            </p>
            <button
              type="button"
              disabled={signingIn}
              onClick={loginWithGoogle}
              className="w-full flex items-center justify-center gap-2 bg-navy-deep hover:bg-navy-medium text-neutral-bg py-3 px-4 rounded-xl font-medium transition-colors disabled:opacity-60"
            >
              <LogIn className="w-5 h-5" />
              {signingIn ? 'Signing in...' : 'Sign In as Administrator'}
            </button>
            {authError && (
              <p role="alert" className="text-xs text-amber-base font-medium">
                {authError}
              </p>
            )}
          </div>
        ) : !isAuthorizedAdmin ? (
          <div className="p-4 rounded-xl bg-cream-base border border-amber-base/40 space-y-2 text-sm text-navy-deep">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="w-5 h-5 text-amber-base shrink-0" />
              <span>Access Restricted</span>
            </div>
            <p className="text-xs text-neutral-muted">
              Signed in as <strong>{user.email}</strong>, which does not have administrator permissions for lead exports.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-neutral-muted">
              Signed in as <strong>{user.email}</strong>. Download up to 500 collected leads as a CSV spreadsheet.
            </p>
            <button
              onClick={exportLeads}
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-sage-base hover:bg-sage-base/90 text-white py-3 px-4 rounded-xl font-medium transition-colors disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
              {loading ? 'Exporting...' : 'Export Leads to CSV'}
            </button>
          </div>
        )}

        {message && (
          <p className="text-center text-sm font-medium text-navy-medium">
            {message}
          </p>
        )}
      </div>
    </div>
  );
}
