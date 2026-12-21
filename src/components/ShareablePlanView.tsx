import React, { useEffect, useState } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Clock,
  Loader2,
  Moon,
  Baby,
  Lock,
  LogIn,
  ShieldCheck,
  Printer,
  Download,
} from 'lucide-react';
import { handleFirestoreError, OperationType } from '../utils/firebaseError';
import { parseSleepReport } from '../utils/sleepValidation';
import { containsUnsafeSleepAdvice } from '../utils/adaptiveSafety';
import {
  extractShareTokenFromLocation,
  hasAnyShareTokenAttempt,
} from '../utils/planSharing';
import { fetchSharedPlanByToken } from '../services/planSharingService';
import { useAuth } from '../hooks/useAuth';
import PlanSharePanel from './PlanSharePanel';

type ViewMode = 'loading' | 'shared' | 'owner' | 'auth_required' | 'error';

export default function ShareablePlanView() {
  const { id, token: routeTokenParam } = useParams<{ id?: string; token?: string }>();
  const location = useLocation();
  const { user, loading: authLoading, signingIn, authError, loginWithGoogle } = useAuth();

  const [viewMode, setViewMode] = useState<ViewMode>('loading');
  const [content, setContent] = useState<string | null>(null);
  const [rawOwnerContent, setRawOwnerContent] = useState<string>('');
  const [planMeta, setPlanMeta] = useState<{
    id?: string;
    profileId?: string;
    mode?: 'baseline' | 'adaptive_checkin';
    planVersion?: number;
    toddlerName?: string;
    expiresAtMs?: number;
    sleepScore?: number | null;
  }>({});
  const [displayLabel, setDisplayLabel] = useState<string>('Sleep Plan');
  const [error, setError] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    if (viewMode === 'shared') {
      document.title = 'Shared Sleep Summary | Lullaby & Nest';
    } else if (planMeta.toddlerName) {
      document.title = `${planMeta.toddlerName}'s Personalized Sleep Plan | Lullaby & Nest`;
    } else {
      document.title = 'Personalized Sleep Plan | Lullaby & Nest';
    }
  }, [viewMode, planMeta.toddlerName]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setPdfError(null);
      const tokenAttempt = hasAnyShareTokenAttempt(
        location.search,
        location.hash,
        routeTokenParam
      );
      const shareToken = extractShareTokenFromLocation(
        location.search,
        location.hash,
        routeTokenParam
      );

      // 1. Public read-only share flow: NEVER touch private `/plans/{planId}`.
      if (tokenAttempt) {
        if (!shareToken) {
          if (!cancelled) {
            setError('This share link is invalid, expired, or has been revoked.');
            setViewMode('error');
          }
          return;
        }
        setViewMode('loading');
        const res = await fetchSharedPlanByToken(shareToken);
        if (cancelled) return;
        if (!res.ok) {
          setError('message' in res ? res.message : 'This share link is invalid, expired, or has been revoked.');
          setViewMode('error');
          return;
        }
        const combined = res.data.sharedContent;
        if (containsUnsafeSleepAdvice(combined)) {
          setError(
            'This shared sleep summary did not pass our updated pediatric safety check and has been withheld.'
          );
          setViewMode('error');
          return;
        }
        setContent(combined);
        setDisplayLabel(res.data.childLabel);
        setPlanMeta({
          mode: res.data.mode,
          planVersion: res.data.planVersion,
          expiresAtMs: res.data.expiresAtMs,
          sleepScore: res.data.sleepScore,
        });
        setViewMode('shared');
        return;
      }

      // 2. Private owner flow (`/plan/:id` with no share token).
      if (!id || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
        if (!cancelled) {
          setError('This sleep plan link is invalid.');
          setViewMode('error');
        }
        return;
      }

      if (authLoading) {
        if (!cancelled) setViewMode('loading');
        return;
      }

      // Do not query private `/plans/{id}` when unauthenticated.
      if (!user) {
        if (!cancelled) {
          setError(null);
          setViewMode('auth_required');
        }
        return;
      }

      setViewMode('loading');
      try {
        const planRef = doc(db, 'plans', id);
        const planSnap = await getDoc(planRef);
        if (cancelled) return;

        if (!planSnap.exists()) {
          setError('This sleep plan could not be found.');
          setViewMode('error');
          return;
        }

        const data = planSnap.data();
        const raw = data.content || '';
        const parsed = parseSleepReport(raw, true);
        const combined = parsed.hasPremiumSplit
          ? `${parsed.freeSection.trim()}\n\n${parsed.premiumSection.trim()}`
          : raw;

        if (containsUnsafeSleepAdvice(combined)) {
          setError(
            'This saved sleep plan did not pass our updated pediatric safety check and has been withheld. Please generate a fresh sleep plan instead.'
          );
          setViewMode('error');
          return;
        }

        setRawOwnerContent(raw);
        setContent(combined);
        setDisplayLabel(
          data.toddlerName ? `${data.toddlerName}'s Plan` : 'Sleep Plan'
        );
        setPlanMeta({
          id: planSnap.id,
          profileId: data.profileId,
          mode: data.mode === 'adaptive_checkin' ? 'adaptive_checkin' : 'baseline',
          planVersion: typeof data.planVersion === 'number' ? data.planVersion : 1,
          toddlerName: data.toddlerName || 'Toddler',
          sleepScore: parsed.sleepScore,
        });
        setViewMode('owner');
      } catch (err: any) {
        if (cancelled) return;
        const code = String(err?.code || '');
        if (code === 'permission-denied' || code.endsWith('/permission-denied')) {
          setError(
            'You do not have permission to view this private sleep plan. Sign in as the plan owner or request an active share link.'
          );
          setViewMode('error');
          return;
        }
        try {
          handleFirestoreError(err, OperationType.GET, `plans/${id}`);
        } catch {
          setError(
            'Failed to load the sleep plan. Please check your connection and try again.'
          );
          setViewMode('error');
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [id, routeTokenParam, location.search, location.hash, user, authLoading]);

  const handleDownloadPdf = async () => {
    setPdfError(null);
    const element = document.getElementById('plan-view-pdf-content');
    if (!element) {
      setPdfError('Could not prepare PDF export for this plan.');
      return;
    }
    try {
      const { generatePDF } = await import('../utils/pdfGenerator');
      const safeName =
        viewMode === 'shared'
          ? 'Shared_Sleep_Summary.pdf'
          : `${planMeta.toddlerName || 'Toddler'}_Sleep_Plan.pdf`;
      await generatePDF(element, safeName);
    } catch {
      setPdfError('Failed to generate PDF. Please use Print instead.');
    }
  };

  const MarkdownComponents = {
    input: ({ node, ...props }: any) => {
      if (props.type === 'checkbox') {
        return (
          <input
            type="checkbox"
            className="w-5 h-5 mt-1 text-sage-base rounded border-sage-light focus:ring-sage-base cursor-pointer"
            defaultChecked={props.checked}
            disabled={true}
          />
        );
      }
      return <input {...props} />;
    },
    li: ({ node, ...props }: any) => {
      if (props.className && props.className.includes('task-list-item')) {
        return <li className="flex items-start gap-3 my-2 list-none" {...props} />;
      }
      return <li {...props} />;
    },
  };

  if (viewMode === 'loading') {
    return (
      <div className="min-h-screen font-sans bg-neutral-bg flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-sage-base" />
      </div>
    );
  }

  if (viewMode === 'auth_required') {
    return (
      <div className="min-h-screen font-sans bg-neutral-bg flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-neutral-card border border-sage-tint rounded-3xl p-8 text-center space-y-5 shadow-sm">
          <div className="w-12 h-12 rounded-full bg-sage-tint flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6 text-navy-deep" />
          </div>
          <h2 className="text-2xl font-bold text-navy-deep font-playfair">
            This Sleep Plan Is Private
          </h2>
          <p className="text-sm text-neutral-muted leading-relaxed">
            For your family&apos;s privacy, saved sleep plans are accessible only to the signed-in parent account or via an active, expiring read-only share link.
          </p>
          {authError && (
            <p role="alert" className="text-xs text-amber-base font-medium">
              {authError}
            </p>
          )}
          <div className="flex flex-col gap-3 pt-1">
            <button
              type="button"
              disabled={signingIn}
              onClick={loginWithGoogle}
              className="w-full inline-flex items-center justify-center gap-2 bg-navy-deep hover:bg-navy-medium text-white px-6 py-3 rounded-full font-medium transition-colors disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              {signingIn ? 'Signing in...' : 'Sign In as Plan Owner'}
            </button>
            <Link
              to="/"
              className="text-xs font-medium text-navy-medium hover:underline"
            >
              Create a New Sleep Plan
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (viewMode === 'error' || !content) {
    return (
      <div className="min-h-screen font-sans bg-neutral-bg flex flex-col items-center justify-center p-4">
        <Moon className="w-16 h-16 text-sage-base mb-6" />
        <h2 className="text-2xl font-bold text-navy-deep text-center mb-2">
          Unable to Open Plan
        </h2>
        <p className="text-neutral-muted text-center max-w-sm mb-8">
          {error || 'Could not find the requested plan.'}
        </p>
        <Link
          to="/"
          className="bg-navy-deep text-white px-6 py-3 rounded-full font-medium hover:bg-navy-medium transition-colors"
        >
          Create a New Plan
        </Link>
      </div>
    );
  }

  const expiryText =
    viewMode === 'shared' && planMeta.expiresAtMs
      ? new Date(planMeta.expiresAtMs).toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      : null;

  return (
    <div className="min-h-screen font-sans bg-neutral-bg text-neutral-text pb-24">
      <header className="border-b sticky top-0 z-20 shadow-sm bg-neutral-card border-sage-tint print:hidden">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2">
            <Moon className="w-6 h-6 text-navy-medium" />
            <h1 className="text-xl font-semibold tracking-tight text-navy-deep">
              Lullaby &amp; Nest ✨
            </h1>
          </Link>
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-navy-medium bg-sage-tint px-3 py-1.5 rounded-full">
              {viewMode === 'shared' ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <Baby className="w-3.5 h-3.5" />
              )}
              {displayLabel}
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-navy-deep bg-sage-light/40 hover:bg-sage-light px-3 py-1.5 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 text-xs font-medium bg-sage-base hover:bg-sage-base/90 text-white px-3 py-1.5 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {viewMode === 'shared' && (
          <div className="p-4 rounded-2xl border border-sage-tint bg-sage-tint/30 text-xs text-navy-deep flex items-start gap-2.5 print:hidden">
            <ShieldCheck className="w-4 h-4 text-sage-base shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">Read-Only Shared Summary</p>
              <p className="text-neutral-muted">
                Personal identifiers and full premium plan sections are excluded from shared links.
                {expiryText ? ` This link expires on ${expiryText}.` : ''}
              </p>
            </div>
          </div>
        )}

        {pdfError && (
          <p role="alert" className="text-xs text-amber-base font-medium print:hidden">
            {pdfError}
          </p>
        )}

        <div
          id="plan-view-pdf-content"
          className="bg-neutral-card rounded-3xl shadow-sm border border-sage-tint overflow-hidden"
        >
          <div className="bg-sage-tint px-8 py-6 border-b border-sage-light/50 flex items-center justify-between">
            <h2 className="text-xl font-semibold flex items-center gap-2 text-navy-deep">
              <Clock className="w-6 h-6 text-sage-base" />
              {viewMode === 'shared'
                ? `${displayLabel} (Read-Only)`
                : `Custom Sleep Plan for ${planMeta.toddlerName || 'Toddler'}`}
            </h2>
          </div>
          <div className="p-8 sm:p-10 markdown-body">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MarkdownComponents}>
              {content}
            </ReactMarkdown>
          </div>
        </div>

        {viewMode === 'owner' && user && planMeta.id && rawOwnerContent && (
          <PlanSharePanel
            userId={user.uid}
            plan={{
              id: planMeta.id,
              content: rawOwnerContent,
              toddlerName: planMeta.toddlerName,
              profileId: planMeta.profileId,
              mode: planMeta.mode,
              planVersion: planMeta.planVersion,
            }}
          />
        )}
      </main>

      <footer className="py-8 text-center text-xs text-neutral-muted border-t border-sage-tint/30 mt-12 print:hidden">
        <p>Generated by Lullaby &amp; Nest ✨</p>
        <Link to="/" className="text-navy-medium underline mt-2 inline-block">
          Get your own custom sleep plan
        </Link>
      </footer>
    </div>
  );
}
