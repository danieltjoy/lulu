import React, { useState, useEffect, useMemo } from 'react';
import { Moon, Sun, Baby, User, AlertCircle, Loader2, Mail, Phone, ChevronRight, ChevronLeft, Lock, LayoutDashboard, LogIn, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import LandingPage from './components/LandingPage';
import ReportView from './components/ReportView';
import { useQuizForm } from './hooks/useQuizForm';
import { useReportGeneration } from './hooks/useReportGeneration';
import { useAuth } from './hooks/useAuth';
import { Link, useSearchParams } from 'react-router-dom';
import { validateSleepPlanPayload } from './utils/sleepValidation';
import { AssessmentRecord, ChildProfileRecord } from './utils/sleepProfileAnalytics';
import {
  buildLivingContextForChild,
  fetchChildProfiles,
  fetchSleepLogsPage,
  fetchUserAssessments,
} from './services/sleepProfileService';
import {
  fetchRecommendationHistory,
  fetchSleepReviews,
} from './services/adaptiveReviewService';

export default function App() {
  const [searchParams] = useSearchParams();
  const childIdParam = searchParams.get('childId');

  const [showLanding, setShowLanding] = useState(!childIdParam);
  const [validationError, setValidationError] = useState<string | null>(null);
  const { formData, setFormData, handleChange, currentStep, nextStep, prevStep, totalSteps } = useQuizForm();
  const { loading, loadingMessageIndex, result, error, planId, linkedProfileId, generateReport, clearError } = useReportGeneration();
  const { user, signingIn, authError, clearAuthError, loginWithGoogle } = useAuth();

  const [profiles, setProfiles] = useState<ChildProfileRecord[]>([]);
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string>(childIdParam || '');

  const activeProfiles = useMemo(
    () => profiles.filter((p) => p.status !== 'archived' && p.id),
    [profiles]
  );

  const selectedProfile = useMemo(
    () => activeProfiles.find((p) => p.id === selectedProfileId) || null,
    [activeProfiles, selectedProfileId]
  );

  useEffect(() => {
    if (!user) {
      setProfiles([]);
      setAssessments([]);
      return;
    }
    let cancelled = false;
    Promise.all([fetchChildProfiles(user.uid), fetchUserAssessments(user.uid)])
      .then(([fetchedProfiles, fetchedAssessments]) => {
        if (cancelled) return;
        setProfiles(fetchedProfiles);
        setAssessments(fetchedAssessments);
        if (childIdParam && fetchedProfiles.some((p) => p.id === childIdParam)) {
          setSelectedProfileId(childIdParam);
          setShowLanding(false);
        }
      })
      .catch(() => {
        // Non-blocking fallback for assessment flow
      });
    return () => {
      cancelled = true;
    };
  }, [user, childIdParam]);

  // Pre-fill quiz fields when parent selects an existing child profile
  useEffect(() => {
    if (!selectedProfile) return;
    setFormData((prev) => ({
      ...prev,
      motherName: selectedProfile.motherName || user?.displayName || prev.motherName,
      toddlerName: selectedProfile.toddlerName || prev.toddlerName,
      gender: selectedProfile.gender || prev.gender,
      age: String(Math.min(48, Math.max(12, selectedProfile.ageMonths || 24))),
      wakeTime: selectedProfile.baselineWakeTime || prev.wakeTime,
      bedtime: selectedProfile.baselineBedtime || prev.bedtime,
      naps:
        typeof selectedProfile.baselineNaps === 'number'
          ? String(Math.min(3, Math.max(0, selectedProfile.baselineNaps)))
          : prev.naps || '1',
      resettleMethod: selectedProfile.nightResettleMethod || prev.resettleMethod,
      problem: selectedProfile.primaryChallenge || prev.problem,
      parentStyle: selectedProfile.preferredStyle || prev.parentStyle,
      email: user?.email || prev.email,
    }));
  }, [selectedProfile, user, setFormData]);

  const handleStart = (initialProblem?: string) => {
    if (initialProblem) {
      setFormData((prev) => ({ ...prev, problem: initialProblem }));
    }
    setShowLanding(false);
  };

  useEffect(() => {
    document.title = "Lullaby & Nest | Pediatric Sleep Coaching Plan";
  }, []);

  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const hour = new Date().getHours();
      const isNightTime = hour >= 22 || hour < 6;
      return prefersDark || isNightTime;
    }
    return false;
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const submitAssessment = async () => {
    setValidationError(null);
    const check = validateSleepPlanPayload({
      ...formData,
      age: Number(formData.age),
      naps: Number(formData.naps),
      nightWakings: Number(formData.nightWakings),
    });
    if (!check.ok) {
      setValidationError('error' in check ? check.error : 'Please complete all required sleep assessment fields.');
      return;
    }

    let livingContext;
    if (user && selectedProfile?.id) {
      const childAssessments = assessments.filter((a) => a.profileId === selectedProfile.id);
      const initialAssessment =
        childAssessments.find((a) => a.source === 'initial_assessment') ||
        childAssessments[childAssessments.length - 1] ||
        null;
      const latestAssessment = childAssessments[0] || null;
      try {
        const [logPage, childReviews, childRecommendations] = await Promise.all([
          fetchSleepLogsPage(user.uid, selectedProfile.id, { pageSize: 90 }),
          fetchSleepReviews(user.uid, selectedProfile.id, 20).catch(() => []),
          fetchRecommendationHistory(user.uid, selectedProfile.id, 50).catch(() => []),
        ]);
        livingContext = buildLivingContextForChild(selectedProfile, logPage.logs, latestAssessment, {
          hasMoreUnfetchedLogs: logPage.hasMore,
          initialAssessment,
          latestAssessment,
          reviews: childReviews,
          recommendations: childRecommendations,
        });
      } catch {
        livingContext = buildLivingContextForChild(selectedProfile, [], latestAssessment, {
          hasMoreUnfetchedLogs: 'unknown',
          initialAssessment,
          latestAssessment,
        });
      }
    }

    await generateReport(formData, formData.toddlerName, {
      profile: selectedProfile,
      livingContext,
      assessmentSource: selectedProfile ? 'child_reassessment' : 'initial_assessment',
      nextPlanVersion: selectedProfile ? 2 : 1,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    if (currentStep < totalSteps) {
      nextStep();
      return;
    }
    await submitAssessment();
  };

  if (showLanding) {
    return (
      <div className="min-h-screen font-sans pb-24 bg-neutral-bg text-neutral-text selection:bg-sage-tint">
        <header className="border-b sticky top-0 z-20 print:hidden shadow-sm bg-neutral-card border-sage-tint">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Moon className="w-6 h-6 text-navy-medium" />
              <h1 className="text-xl font-semibold tracking-tight text-navy-deep">Lullaby &amp; Nest ✨</h1>
            </div>
            <div className="flex items-center gap-3 sm:gap-4">
              {user ? (
                <Link 
                  to="/dashboard"
                  className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-navy-medium hover:text-navy-deep"
                >
                  <LayoutDashboard className="w-4 h-4" /> My Children &amp; Plans
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={loginWithGoogle}
                  className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-navy-medium hover:text-navy-deep disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" /> {signingIn ? 'Signing in...' : 'Login'}
                </button>
              )}
              <button
                onClick={() => setIsDarkMode(!isDarkMode)}
                className="p-2 rounded-full hover:bg-sage-tint transition-colors text-navy-medium flex items-center gap-2 text-sm font-medium"
                title="Toggle 3 AM Dark Mode"
                aria-label="Toggle 3 AM Dark Mode"
              >
                {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
                <span className="hidden sm:inline">{isDarkMode ? 'Light Mode' : '3 AM Mode'}</span>
              </button>
            </div>
          </div>
          {authError && (
            <div role="alert" className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-2">
              <div className="px-3 py-2 rounded-lg bg-cream-base border border-amber-base/40 text-xs text-navy-deep flex items-center justify-between gap-2">
                <span>{authError}</span>
                <button type="button" onClick={clearAuthError} className="font-semibold underline shrink-0">
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </header>
        <LandingPage onStart={handleStart} />
      </div>
    );
  }

  return (
    <div className="min-h-screen font-sans pb-24 bg-neutral-bg text-neutral-text selection:bg-sage-tint">
      <header className="border-b sticky top-0 z-20 print:hidden shadow-sm bg-neutral-card border-sage-tint">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => setShowLanding(true)}>
            <Moon className="w-6 h-6 text-navy-medium" />
            <h1 className="text-xl font-semibold tracking-tight text-navy-deep">Lullaby &amp; Nest ✨</h1>
          </div>
          <div className="flex items-center gap-3 sm:gap-4">
            {user ? (
              <Link 
                to="/dashboard"
                className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-navy-medium hover:text-navy-deep"
              >
                <LayoutDashboard className="w-4 h-4" /> My Children &amp; Plans
              </Link>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={loginWithGoogle}
                className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-navy-medium hover:text-navy-deep disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" /> {signingIn ? 'Signing in...' : 'Login'}
              </button>
            )}
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="p-2 rounded-full hover:bg-sage-tint transition-colors text-navy-medium flex items-center gap-2 text-sm font-medium"
              title="Toggle 3 AM Dark Mode"
              aria-label="Toggle 3 AM Dark Mode"
            >
              {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              <span className="hidden sm:inline">{isDarkMode ? 'Light Mode' : '3 AM Mode'}</span>
            </button>
          </div>
        </div>
        {authError && (
          <div role="alert" className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-2">
            <div className="px-3 py-2 rounded-lg bg-cream-base border border-amber-base/40 text-xs text-navy-deep flex items-center justify-between gap-2">
              <span>{authError}</span>
              <button type="button" onClick={clearAuthError} className="font-semibold underline shrink-0">
                Dismiss
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Form Section */}
          <div className={`space-y-6 print:hidden ${loading || result || error ? 'hidden' : 'lg:col-span-5'}`}>
            <div className="rounded-2xl shadow-sm border p-6 sm:p-8 bg-neutral-card border-sage-tint">
              
              {/* Returning Parent Child Selector */}
              {user && activeProfiles.length > 0 && currentStep === 1 && (
                <div className="mb-6 p-3.5 rounded-xl bg-sage-tint/40 border border-sage-tint space-y-2">
                  <label htmlFor="quiz-child-select" className="text-xs font-semibold text-navy-deep flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-sage-base" />
                    Pre-fill from Saved Child Profile
                  </label>
                  <select
                    id="quiz-child-select"
                    value={selectedProfileId}
                    onChange={(e) => setSelectedProfileId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border rounded-lg bg-neutral-card border-sage-light text-neutral-text"
                  >
                    <option value="">Start fresh (new child assessment)</option>
                    {activeProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.toddlerName} · {p.ageMonths} months (update only what changed)
                      </option>
                    ))}
                  </select>
                  {selectedProfile && (
                    <p className="text-[11px] text-neutral-muted">
                      Known details for {selectedProfile.toddlerName} are pre-filled and recent sleep history will inform the updated plan.
                    </p>
                  )}
                </div>
              )}

              {/* Progress Bar */}
              <div className="mb-8">
                <div className="flex justify-between text-xs font-medium text-neutral-muted mb-2">
                  <span>Step {currentStep} of {totalSteps} — {Math.round((currentStep / totalSteps) * 100)}% complete</span>
                </div>
                <div className="w-full bg-sage-tint rounded-full h-2">
                  <div 
                    className="bg-sage-base h-2 rounded-full transition-all duration-300 ease-out"
                    style={{ width: `${(currentStep / totalSteps) * 100}%` }}
                  ></div>
                </div>
              </div>

              <div className="mb-6">
                <h2 className="text-2xl font-semibold tracking-tight text-navy-deep">
                  {currentStep === 1 && "Let's meet your little one 🧸"}
                  {currentStep === 2 && "Current Sleep Schedule ⏰"}
                  {currentStep === 3 && "What's the main challenge? 💭"}
                  {currentStep === 4 && "Where should we send it? 💌"}
                </h2>
                <p className="text-sm mt-1 text-neutral-muted">
                  {currentStep === 1 && "Tell us a bit about you and your toddler."}
                  {currentStep === 2 && "Help us understand their current routine."}
                  {currentStep === 3 && "Describe the sleep issue you want to solve."}
                  {currentStep === 4 && "We'll generate your custom plan instantly."}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5 overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentStep}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.3, ease: 'easeOut' }}
                  >
                    
                    {/* Step 1: Child Details */}
                    {currentStep === 1 && (
                      <div className="space-y-4">
                        <div className="space-y-1.5">
                      <label htmlFor="motherName" className="text-sm font-medium flex items-center gap-1.5 text-navy-medium">
                        <User className="w-4 h-4 text-sage-base" /> Your Name
                      </label>
                      <input
                        type="text"
                        id="motherName"
                        name="motherName"
                        required
                        value={formData.motherName}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text placeholder-neutral-muted/50"
                        placeholder="e.g. Sarah"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="toddlerName" className="text-sm font-medium flex items-center gap-1.5 text-navy-medium">
                        <Baby className="w-4 h-4 text-sage-base" /> Toddler's Name
                      </label>
                      <input
                        type="text"
                        id="toddlerName"
                        name="toddlerName"
                        required
                        value={formData.toddlerName}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text placeholder-neutral-muted/50"
                        placeholder="e.g. Leo"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="gender" className="text-sm font-medium text-navy-medium">
                        Gender / Pronouns
                      </label>
                      <select
                        id="gender"
                        name="gender"
                        required
                        value={formData.gender}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text"
                      >
                        <option value="boy">Boy (he/him)</option>
                        <option value="girl">Girl (she/her)</option>
                        <option value="neutral">Neutral (they/them)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="age" className="text-sm font-medium text-navy-medium">
                        Age (months)
                      </label>
                      <input
                        type="number"
                        id="age"
                        name="age"
                        required
                        min="12"
                        max="48"
                        value={formData.age}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text placeholder-neutral-muted/50"
                        placeholder="e.g. 18"
                      />
                    </div>
                  </div>
                )}

                    {/* Step 2: Current Schedule */}
                    {currentStep === 2 && (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="wakeTime" className="text-sm font-medium flex items-center gap-1.5 text-navy-medium">
                          <Sun className="w-4 h-4 text-sage-base" /> Wake Time
                        </label>
                        <input
                          type="time"
                          id="wakeTime"
                          name="wakeTime"
                          required
                          value={formData.wakeTime}
                          onChange={handleChange}
                          className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="bedtime" className="text-sm font-medium flex items-center gap-1.5 text-navy-medium">
                          <Moon className="w-4 h-4 text-sage-base" /> Bedtime
                        </label>
                        <input
                          type="time"
                          id="bedtime"
                          name="bedtime"
                          required
                          value={formData.bedtime}
                          onChange={handleChange}
                          className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="naps" className="text-sm font-medium text-navy-medium">
                        Current Naps per Day
                      </label>
                      <input
                        type="number"
                        id="naps"
                        name="naps"
                        required
                        min="0"
                        max="3"
                        value={formData.naps}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text placeholder-neutral-muted/50"
                        placeholder="e.g. 1"
                      />
                    </div>
                    {parseInt(formData.naps) > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="napStart" className="text-sm font-medium text-navy-medium">
                            Nap Start Time
                          </label>
                          <input
                            type="time"
                            id="napStart"
                            name="napStart"
                            value={formData.napStart}
                            onChange={handleChange}
                            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="napEnd" className="text-sm font-medium text-navy-medium">
                            Nap End Time
                          </label>
                          <input
                            type="time"
                            id="napEnd"
                            name="napEnd"
                            value={formData.napEnd}
                            onChange={handleChange}
                            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text"
                          />
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="nightWakings" className="text-sm font-medium text-navy-medium">
                          Average Night Wakings
                        </label>
                        <input
                          type="number"
                          id="nightWakings"
                          name="nightWakings"
                          required
                          min="0"
                          max="10"
                          value={formData.nightWakings}
                          onChange={handleChange}
                          className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text placeholder-neutral-muted/50"
                          placeholder="e.g. 2"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="wakeDuration" className="text-sm font-medium text-navy-medium">
                          Duration of Wakings
                        </label>
                        <select
                          id="wakeDuration"
                          name="wakeDuration"
                          value={formData.wakeDuration}
                          onChange={handleChange}
                          className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text"
                        >
                          <option value="Under 15 minutes">Under 15 minutes</option>
                          <option value="15-30 minutes">15-30 minutes</option>
                          <option value="30-60 minutes">30-60 minutes</option>
                          <option value="Over an hour">Over an hour</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                    {/* Step 3: The Problem */}
                    {currentStep === 3 && (
                      <div className="space-y-4">
                        <div className="space-y-1.5">
                      <label htmlFor="problem" className="text-sm font-medium flex items-center gap-1.5 text-navy-medium">
                        <AlertCircle className="w-4 h-4 text-sage-base" /> Main Sleep Problem
                      </label>
                      <textarea
                        id="problem"
                        name="problem"
                        required
                        rows={4}
                        value={formData.problem}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors resize-none bg-neutral-bg border-sage-light text-neutral-text placeholder-neutral-muted/50"
                        placeholder="e.g. Waking up 3 times a night, fighting bedtime for 2 hours, early morning wakings..."
                      />
                    </div>
                    <div className="space-y-1.5 mt-4">
                      <label htmlFor="emotionalState" className="text-sm font-medium flex items-center gap-1.5 text-navy-medium">
                        How is your child's sleep affecting you?
                      </label>
                      <select
                        id="emotionalState"
                        name="emotionalState"
                        required
                        value={formData.emotionalState}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text"
                      >
                        <option value="I'm exhausted and desperate for a solution">I'm exhausted and desperate for a solution</option>
                        <option value="It's manageable but I want it to be better">It's manageable but I want it to be better</option>
                        <option value="It's completely disrupted my life and schedule">It's completely disrupted my life and schedule</option>
                        <option value="Just looking for general improvements">Just looking for general improvements</option>
                      </select>
                    </div>
                    <div className="space-y-1.5 mt-4">
                      <label htmlFor="resettleMethod" className="text-sm font-medium text-navy-medium">
                        How do you usually get them back to sleep?
                      </label>
                      <input
                        type="text"
                        id="resettleMethod"
                        name="resettleMethod"
                        value={formData.resettleMethod}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text placeholder-neutral-muted/50"
                        placeholder="e.g. Rocking, nursing, driving, sitting with them..."
                      />
                    </div>
                    <div className="space-y-1.5 mt-4">
                      <label htmlFor="parentStyle" className="text-sm font-medium text-navy-medium">
                        Your preferred approach (Fuss Tolerance)
                      </label>
                      <select
                        id="parentStyle"
                        name="parentStyle"
                        value={formData.parentStyle}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text"
                      >
                        <option value="Very low - I want the gentlest approach possible (No/Low Tears)">Very low - I want the gentlest approach possible (No/Low Tears)</option>
                        <option value="Medium - I can handle some crying but prefer a gentle approach">Medium - I can handle some crying but prefer a gentle approach</option>
                        <option value="High - I want the fastest results and can consistency handle crying">High - I want the fastest results and can consistency handle crying (Cry It Out/Ferber)</option>
                      </select>
                    </div>
                  </div>
                )}

                    {/* Step 4: Contact */}
                    {currentStep === 4 && (
                      <div className="space-y-4">
                        <div className="space-y-1.5">
                      <label htmlFor="email" className="text-sm font-medium flex items-center gap-1.5 text-navy-medium">
                        <Mail className="w-4 h-4 text-sage-base" /> Email Address
                      </label>
                      <input
                        type="email"
                        id="email"
                        name="email"
                        required
                        value={formData.email}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text placeholder-neutral-muted/50"
                        placeholder="sarah@example.com"
                      />
                      <p className="text-[11px] text-neutral-muted flex items-center gap-1 pt-1 font-medium">
                        <Lock className="w-3 h-3 text-sage-base" /> Privacy-first encryption · Parent-directed care
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="whatsapp" className="text-sm font-medium flex items-center gap-1.5 text-navy-medium">
                        <Phone className="w-4 h-4 text-sage-base" /> WhatsApp Number <span className="text-neutral-muted font-normal text-xs">(Optional)</span>
                      </label>
                      <input
                        type="tel"
                        id="whatsapp"
                        name="whatsapp"
                        value={formData.whatsapp}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-base/20 focus:border-sage-base transition-colors bg-neutral-bg border-sage-light text-neutral-text placeholder-neutral-muted/50"
                        placeholder="+1 (555) 000-0000"
                      />
                    </div>
                  </div>
                )}

                  </motion.div>
                </AnimatePresence>

                {validationError && (
                  <div className="p-3 rounded-lg bg-cream-base border border-amber-base/40 text-xs text-navy-deep flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-base shrink-0" />
                    <span>{validationError}</span>
                  </div>
                )}

                <div className="flex gap-3 pt-4">
                  {currentStep > 1 && (
                    <button
                      type="button"
                      onClick={prevStep}
                      className="flex-1 flex items-center justify-center gap-2 bg-sage-tint hover:bg-sage-light/50 text-navy-medium font-medium py-3 px-4 rounded-xl transition-colors"
                    >
                      <ChevronLeft className="w-5 h-5" />
                      Back
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-[2] flex items-center justify-center gap-2 bg-navy-deep hover:bg-navy-medium text-neutral-bg font-medium py-3 px-4 rounded-xl shadow-sm transition-all hover:shadow disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        Generating...
                      </>
                    ) : currentStep < totalSteps ? (
                      <>
                        Next Step
                        <ChevronRight className="w-5 h-5" />
                      </>
                    ) : (
                      'Get My Sleep Plan'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>

          <ReportView 
            formData={formData} 
            loading={loading} 
            loadingMessageIndex={loadingMessageIndex} 
            result={result} 
            error={error} 
            planId={planId}
            linkedProfileId={linkedProfileId}
            profiles={profiles}
            onRetry={() => void submitAssessment()}
            onBackToForm={clearError}
          />
          
        </div>
      </main>
      
      {/* Print-only footer */}
      <div className="hidden print:block fixed bottom-0 left-0 right-0 p-4 text-center text-xs border-t bg-neutral-bg border-sage-tint text-neutral-muted">
        Generated by Lullaby & Nest • {new Date().toLocaleDateString()}
      </div>

      <footer className="py-8 text-center text-xs text-neutral-muted border-t border-sage-tint/30 print:hidden mt-auto">
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <span>Educational sleep guidance only — not medical advice.</span>
          <Link to="/support" className="underline hover:text-navy-medium">Support</Link>
          <Link to="/privacy-policy" className="underline hover:text-navy-medium">Privacy Policy</Link>
          <Link to="/terms-of-service" className="underline hover:text-navy-medium">Terms</Link>
          <Link to="/cancellation" className="underline hover:text-navy-medium">Refunds</Link>
        </p>
      </footer>
    </div>
  );
}
