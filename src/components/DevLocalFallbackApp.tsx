import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { Moon, Sun, ShieldCheck, AlertCircle, ArrowLeft } from 'lucide-react';
import LandingPage from './LandingPage';
import Terms from './Terms';
import Privacy from './Privacy';
import CancellationRefund from './CancellationRefund';

interface DevLocalFallbackAppProps {
  configError: string;
}

function LocalPreviewHome({ configError }: DevLocalFallbackAppProps) {
  const [showSetupCard, setShowSetupCard] = useState(false);
  const [selectedChallenge, setSelectedChallenge] = useState<string | undefined>(undefined);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const hour = new Date().getHours();
      return prefersDark || hour >= 22 || hour < 6;
    }
    return false;
  });

  useEffect(() => {
    document.title = 'Lullaby & Nest | Local Development Preview';
  }, []);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  return (
    <div className="min-h-screen font-sans pb-24 bg-neutral-bg text-neutral-text selection:bg-sage-tint">
      <div className="bg-cream-base border-b border-amber-base/30 px-4 py-2.5 text-xs text-navy-deep">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sage-base shrink-0" />
            <span>
              <strong>Production isolation active:</strong> Cloud auth and database features are paused in development because no non-production Firebase project is configured.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowSetupCard((prev) => !prev)}
            className="underline font-semibold text-navy-medium hover:text-navy-deep"
          >
            {showSetupCard ? 'Hide setup details' : 'View local setup details'}
          </button>
        </div>
      </div>

      <header className="border-b sticky top-0 z-20 shadow-sm bg-neutral-card border-sage-tint">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowSetupCard(false)}
            className="flex items-center gap-2 cursor-pointer"
          >
            <Moon className="w-6 h-6 text-navy-medium" />
            <h1 className="text-xl font-semibold tracking-tight text-navy-deep">Lullaby &amp; Nest</h1>
          </button>
          <button
            type="button"
            onClick={() => setIsDarkMode(!isDarkMode)}
            className="p-2 rounded-full hover:bg-sage-tint transition-colors text-navy-medium flex items-center gap-2 text-sm font-medium"
            title="Toggle 3 AM Dark Mode"
            aria-label="Toggle 3 AM Dark Mode"
          >
            {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            <span className="hidden sm:inline">{isDarkMode ? 'Light Mode' : '3 AM Mode'}</span>
          </button>
        </div>
      </header>

      {showSetupCard ? (
        <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="rounded-2xl shadow-sm border p-6 sm:p-8 bg-neutral-card border-sage-tint space-y-5">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-6 h-6 text-amber-base shrink-0 mt-0.5" />
              <div className="space-y-2">
                <h2 className="text-xl font-semibold text-navy-deep">
                  Non-Production Firebase Project Needed for Cloud Features
                </h2>
                <p className="text-sm text-neutral-muted">
                  Development strictly blocks connecting to the production Firebase project so live parent records stay protected.
                </p>
                {selectedChallenge && (
                  <p className="text-xs text-navy-medium bg-sage-tint/40 border border-sage-tint rounded-lg px-3 py-2">
                    Selected focus: {selectedChallenge}
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-neutral-bg border border-sage-tint p-4 text-xs text-navy-deep space-y-2">
              <p className="font-semibold">To test Auth &amp; Firestore at $0 on a free Firebase Spark project:</p>
              <ol className="list-decimal list-inside space-y-1 text-neutral-muted">
                <li>Create a separate Firebase project on the free Spark plan (no billing required) with the <code>(default)</code> Firestore database.</li>
                <li>Set <code>APP_ENV=development</code> and <code>FIREBASE_PROJECT_ID</code>, <code>FIREBASE_DATABASE_ID=(default)</code>, <code>FIREBASE_API_KEY</code>, <code>FIREBASE_AUTH_DOMAIN</code>, and <code>FIREBASE_APP_ID</code> in your environment secrets.</li>
                <li>Enable Google Sign-In and publish <code>firestore.rules</code> to that dev project.</li>
              </ol>
              <p className="pt-1 text-[11px] text-neutral-muted break-words">
                Active guard reason: {configError}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowSetupCard(false)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-deep hover:bg-navy-medium text-neutral-bg text-sm font-medium transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Landing Page
            </button>
          </div>
        </main>
      ) : (
        <LandingPage
          onStart={(initialProblem) => {
            setSelectedChallenge(initialProblem);
            setShowSetupCard(true);
          }}
        />
      )}

      <footer className="py-8 text-center text-xs text-neutral-muted border-t border-sage-tint/30 mt-auto">
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <span>Educational sleep guidance only — not medical advice.</span>
          <Link to="/privacy-policy" className="underline hover:text-navy-medium">Privacy Policy</Link>
          <Link to="/terms-of-service" className="underline hover:text-navy-medium">Terms</Link>
          <Link to="/cancellation" className="underline hover:text-navy-medium">Refunds</Link>
        </p>
      </footer>
    </div>
  );
}

export default function DevLocalFallbackApp({ configError }: DevLocalFallbackAppProps) {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LocalPreviewHome configError={configError} />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/terms-of-service" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/privacy-policy" element={<Privacy />} />
        <Route path="/cancellation" element={<CancellationRefund />} />
        <Route path="/cancellation-and-refund" element={<CancellationRefund />} />
        <Route path="/cancellation-policy" element={<CancellationRefund />} />
        <Route path="*" element={<LocalPreviewHome configError={configError} />} />
      </Routes>
    </BrowserRouter>
  );
}
