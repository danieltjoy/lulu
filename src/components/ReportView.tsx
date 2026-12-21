import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Clock, AlertCircle, Loader2, Download, LockOpen, MessageCircle, Moon, Printer, Link as LinkIcon, BookmarkPlus, ArrowRight, CheckCircle2, RotateCcw, ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { loadingMessages } from '../hooks/useReportGeneration';
import { FormData } from '../hooks/useQuizForm';
import { parseSleepReport } from '../utils/sleepValidation';
import { containsUnsafeSleepAdvice } from '../utils/adaptiveSafety';
import { ChildProfileRecord } from '../utils/sleepProfileAnalytics';
import { useAuth } from '../hooks/useAuth';
import { auth, db } from '../firebase';
import { collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  assignLegacyPlanToChild,
  createChildProfile,
  saveAssessment,
  updateChildProfile,
} from '../services/sleepProfileService';
import PlanSharePanel from './PlanSharePanel';

interface ReportViewProps {
  formData: FormData;
  loading: boolean;
  loadingMessageIndex: number;
  result: string | null;
  error: string | null;
  planId?: string | null;
  linkedProfileId?: string | null;
  profiles?: ChildProfileRecord[];
  onRetry?: () => void;
  onBackToForm?: () => void;
}

export default function ReportView({
  formData,
  loading,
  loadingMessageIndex,
  result,
  error,
  planId,
  linkedProfileId,
  profiles = [],
  onRetry,
  onBackToForm,
}: ReportViewProps) {
  const { user, signingIn, authError, loginWithGoogle } = useAuth();
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [savedPlanId, setSavedPlanId] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedProfileId, setSavedProfileId] = useState<string | null>(null);
  const [targetProfileChoice, setTargetProfileChoice] = useState<string>('new');
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [showSharePanel, setShowSharePanel] = useState(false);

  const activeProfiles = profiles.filter((p) => p.status !== 'archived' && p.id);
  const effectiveLinkedId = savedProfileId || linkedProfileId || null;
  const effectivePlanId = savedPlanId || planId || null;
  const ownerPlanUrl = effectivePlanId ? `/plan/${effectivePlanId}` : null;

  const handleSaveLivingProfile = async (sleepScore: number | null) => {
    setProfileSaveError(null);
    setSavingProfile(true);
    try {
      const wasGuestBeforeSave = !auth.currentUser;
      const signedInUser = auth.currentUser || (await loginWithGoogle());
      const activeUser = signedInUser ?? auth.currentUser;
      if (!activeUser) {
        setProfileSaveError(authError || 'Please sign in with Google to save your Living Sleep Profile.');
        return;
      }

      const gender = formData.gender === 'boy' || formData.gender === 'girl' || formData.gender === 'neutral'
        ? formData.gender
        : 'neutral';

      let resolvedProfileId = '';

      if (targetProfileChoice !== 'new' && targetProfileChoice) {
        resolvedProfileId = targetProfileChoice;
        await updateChildProfile(resolvedProfileId, {
          motherName: formData.motherName,
          toddlerName: formData.toddlerName || 'Toddler',
          ageMonths: Number(formData.age) || 24,
          gender,
          baselineWakeTime: formData.wakeTime || '07:00',
          baselineBedtime: formData.bedtime || '20:00',
          baselineNaps: Number(formData.naps) || 0,
          nightResettleMethod: formData.resettleMethod,
          preferredStyle: formData.parentStyle,
          primaryChallenge: formData.problem,
          ...(planId ? { latestPlanId: planId } : {}),
          ...(sleepScore !== null ? { currentSleepScore: sleepScore } : {}),
        });
      } else {
        resolvedProfileId = await createChildProfile(activeUser.uid, {
          motherName: formData.motherName,
          toddlerName: formData.toddlerName || 'Toddler',
          ageMonths: Number(formData.age) || 24,
          gender,
          baselineWakeTime: formData.wakeTime || '07:00',
          baselineBedtime: formData.bedtime || '20:00',
          baselineNaps: Number(formData.naps) || 0,
          nightResettleMethod: formData.resettleMethod,
          preferredStyle: formData.parentStyle,
          primaryChallenge: formData.problem,
          ...(planId ? { latestPlanId: planId } : {}),
          ...(sleepScore !== null ? { currentSleepScore: sleepScore } : {}),
        });
      }

      // Save assessment snapshot linked to this profile
      try {
        await saveAssessment(
          activeUser.uid,
          resolvedProfileId,
          targetProfileChoice !== 'new' ? 'child_reassessment' : 'initial_assessment',
          {
            toddlerName: formData.toddlerName || 'Toddler',
            age: Number(formData.age) || 24,
            wakeTime: formData.wakeTime || '07:00',
            bedtime: formData.bedtime || '20:00',
            naps: Number(formData.naps) || 0,
            napStart: formData.napStart,
            napEnd: formData.napEnd,
            nightWakings: Number(formData.nightWakings) || 0,
            wakeDuration: formData.wakeDuration,
            resettleMethod: formData.resettleMethod,
            problem: formData.problem || 'Initial sleep assessment',
            emotionalState: formData.emotionalState,
            parentStyle: formData.parentStyle,
          },
          planId || undefined
        );
      } catch {
        // Non-blocking if assessment snapshot save fails
      }

      // If a guest generated a plan before signing in, persist it now under their verified account.
      let resolvedPlanId = effectivePlanId;
      if (!resolvedPlanId && result && activeUser.emailVerified) {
        try {
          const planRef = doc(collection(db, 'plans'));
          await setDoc(planRef, {
            userId: activeUser.uid.slice(0, 128),
            content: result.slice(0, 100000),
            toddlerName: (formData.toddlerName || 'Toddler').slice(0, 100),
            profileId: resolvedProfileId.slice(0, 128),
            mode: 'baseline',
            planVersion: 1,
            createdAt: serverTimestamp(),
          });
          resolvedPlanId = planRef.id;
          setSavedPlanId(planRef.id);
          await updateChildProfile(resolvedProfileId, {
            latestPlanId: planRef.id,
          });
        } catch {
          // Safe fallback: keep plan visible on-screen for PDF export
        }
      }

      // Link existing Firestore plan document to child profile if the user owned the plan at creation time
      if (planId && !wasGuestBeforeSave) {
        try {
          await assignLegacyPlanToChild(planId, resolvedProfileId);
        } catch {
          // Safe fallback: childProfile.latestPlanId and assessment.planId remain stored
        }
      }

      setSavedProfileId(resolvedProfileId);
    } catch (err: any) {
      console.error('Failed to save living profile:', err);
      setProfileSaveError('Unable to save Living Sleep Profile right now. Please try again.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDownload = async () => {
    setPdfError(null);
    const element = document.getElementById('pdf-content');
    if (!element) {
      setPdfError("Could not find the content to generate PDF.");
      return;
    }

    try {
      const { generatePDF } = await import('../utils/pdfGenerator');
      await generatePDF(element, `${formData.toddlerName || 'Toddler'}_Sleep_Plan.pdf`);
    } catch (err) {
      console.error("Failed to generate PDF:", err);
      setPdfError("Failed to generate PDF. Please try Print Plan instead.");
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
            disabled={false}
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
    }
  };

  const getLoadingMessage = (index: number) => {
    return loadingMessages[index] || loadingMessages[0];
  };

  return (
    <div className={`${!result && !loading && !error ? 'hidden lg:block lg:col-span-7' : 'lg:col-span-8 lg:col-start-3'}`}>
      {error && (
        <div className="bg-neutral-card text-navy-deep p-6 rounded-2xl border border-amber-base/40 shadow-sm space-y-4 print:hidden">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-base shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-navy-deep">
                We couldn&apos;t finish generating {formData.toddlerName ? `${formData.toddlerName}'s` : 'your'} plan yet
              </h3>
              <p className="text-sm text-neutral-text">{error}</p>
              <p className="text-xs text-neutral-muted">
                Your assessment answers are preserved — you can retry immediately or go back to review them.
              </p>
            </div>
          </div>
          {(onRetry || onBackToForm) && (
            <div className="flex flex-wrap items-center gap-3 pt-1 pl-8">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-deep hover:bg-navy-medium text-neutral-bg text-sm font-medium transition-colors disabled:opacity-60"
                >
                  <RotateCcw className="w-4 h-4" />
                  Try Generating Again
                </button>
              )}
              {onBackToForm && (
                <button
                  type="button"
                  onClick={onBackToForm}
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sage-tint hover:bg-sage-light/60 text-navy-deep text-sm font-medium transition-colors disabled:opacity-60"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Edit Assessment Answers
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {loading && !result && (
        <div className="h-full min-h-[400px] flex flex-col items-center justify-center text-neutral-muted space-y-6 print:hidden bg-neutral-card rounded-2xl shadow-sm border border-sage-tint p-8 text-center relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-transparent via-sage-tint/30 to-transparent pointer-events-none" style={{ backgroundSize: '200% 100%' }}></div>
          
          <div className="w-full max-w-2xl bg-neutral-bg/70 backdrop-blur-sm rounded-xl border border-sage-tint/30 p-8 shadow-sm relative text-left">
            <div className="absolute inset-0 bg-sage-tint/10 animate-pulse rounded-xl pointer-events-none"></div>
            
            <div className="flex flex-col gap-6 w-full">
              <div className="h-8 bg-sage-tint/40 rounded-md w-3/4 animate-pulse"></div>
              
              <div className="space-y-3 mt-4">
                <div className="h-4 bg-sage-tint/30 rounded w-full animate-pulse"></div>
                <div className="h-4 bg-sage-tint/30 rounded w-11/12 animate-pulse delay-75"></div>
                <div className="h-4 bg-sage-tint/30 rounded w-full animate-pulse delay-100"></div>
                <div className="h-4 bg-sage-tint/30 rounded w-4/5 animate-pulse delay-150"></div>
              </div>
              
              <div className="space-y-3 mt-4 hidden sm:block">
                <div className="h-6 bg-sage-tint/40 rounded-md w-1/2 animate-pulse delay-200"></div>
                <div className="h-4 bg-sage-tint/30 rounded w-full animate-pulse delay-300"></div>
                <div className="h-4 bg-sage-tint/30 rounded w-5/6 animate-pulse delay-300"></div>
                <div className="h-4 bg-sage-tint/30 rounded w-full animate-pulse delay-500"></div>
              </div>
            </div>

            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center z-10 bg-neutral-card/60 backdrop-blur-sm rounded-xl">
              <Loader2 className="w-10 h-10 animate-spin text-sage-base mb-4 drop-shadow-md" />
              <div className="px-6 py-3 bg-neutral-bg/95 rounded-full shadow-sm border border-sage-tint">
                <h3 className="text-lg font-semibold text-navy-deep">
                  {getLoadingMessage(loadingMessageIndex)}
                </h3>
              </div>
            </div>
          </div>

          <div className="mt-8 text-sm text-neutral-muted space-y-1 relative z-20">
            <p>⏱ Ready in about 10–15 seconds</p>
            <p>📩 Saved to your sleep report viewer — check your dashboard anytime.</p>
          </div>

          <div className="mt-8 p-6 bg-sage-tint/80 backdrop-blur-md border border-sage-base/30 rounded-xl max-w-md w-full animate-in fade-in slide-in-from-bottom-4 duration-700 delay-300 relative z-20 shadow-sm text-left">
            <div className="flex items-center justify-center gap-2 mb-3">
              <MessageCircle className="w-5 h-5 text-sage-base" />
              <h4 className="font-semibold text-navy-deep">While you wait...</h4>
            </div>
            <p className="text-sm text-neutral-muted mb-4 text-center">Get our 3 most effective bedtime scripts sent instantly to your phone.</p>
            <a 
              href="https://wa.me/15551234567?text=Hi!%20I'm%20ready%20for%20my%203%20toddler%20bedtime%20scripts.%20%F0%9F%8C%99"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center w-full gap-2 bg-[#25D366] hover:bg-[#20BD5A] text-white font-medium py-3 px-4 rounded-xl shadow-sm transition-all hover:shadow-md"
            >
              <MessageCircle className="w-5 h-5" />
              Unlock 3 Bedtime Scripts
            </a>
          </div>
        </div>
      )}

      {!loading && !result && !error && (
        <div className="h-full min-h-[400px] flex flex-col items-center justify-center border-2 border-dashed rounded-2xl print:hidden bg-neutral-bg border-sage-light/50 text-neutral-muted">
          <Moon className="w-12 h-12 mb-4 text-sage-light" />
          <p className="text-sm font-medium">Your personalized sleep plan will appear here.</p>
        </div>
      )}

      {result && (
        <div className="rounded-2xl shadow-sm border overflow-hidden print:shadow-none print:border-none print:bg-transparent bg-neutral-card border-sage-tint">
          <div className="border-b px-6 py-4 flex items-center justify-between print:hidden bg-sage-tint border-sage-light/50">
            <h3 className="font-medium flex items-center gap-2 text-navy-deep">
              <Clock className="w-5 h-5 text-sage-base" />
              {formData.toddlerName}'s Sleep Plan 🌙
              {loading && <Loader2 className="w-4 h-4 animate-spin text-sage-base ml-2 inline" />}
            </h3>
            {isUnlocked && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="hidden sm:flex items-center gap-1.5 text-sm font-medium text-navy-deep hover:text-navy-deep/80 bg-sage-light/50 hover:bg-sage-light px-3 py-1.5 rounded-md transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  Print
                </button>
                {user && effectivePlanId && (
                  <button
                    type="button"
                    onClick={() => setShowSharePanel((v) => !v)}
                    className="flex items-center gap-1.5 text-sm font-medium bg-navy-deep text-white hover:bg-navy-medium px-3 py-1.5 rounded-md transition-colors"
                  >
                    <LinkIcon className="w-4 h-4" />
                    Share
                  </button>
                )}
                <button
                  onClick={handleDownload}
                  className="flex items-center gap-1.5 text-sm font-medium bg-sage-base text-white hover:bg-sage-base/90 px-3 py-1.5 rounded-md transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Save PDF
                </button>
              </div>
            )}
          </div>
          
          {pdfError && (
            <div className="mx-6 mt-4 bg-cream-base text-navy-deep p-3 rounded-xl border border-amber-base/30 flex items-center gap-2 text-sm print:hidden">
              <AlertCircle className="w-4 h-4 text-amber-base shrink-0" />
              <span>{pdfError}</span>
            </div>
          )}

          <div id="pdf-content" className="p-6 sm:p-8 bg-neutral-card">
            {(() => {
              if (!loading && containsUnsafeSleepAdvice(result)) {
                return (
                  <div className="p-6 rounded-2xl border border-amber-base bg-cream-base text-navy-deep space-y-3">
                    <div className="flex items-center gap-2 font-semibold text-base">
                      <AlertCircle className="w-5 h-5 text-amber-base shrink-0" />
                      <span>Important Pediatric Safety Notice</span>
                    </div>
                    <p className="text-sm leading-relaxed">
                      This sleep plan did not pass our updated pediatric safety check and has been withheld. Please generate a fresh plan and consult your child&apos;s pediatrician before using any medication, supplement, or overnight feeding/fluid change.
                    </p>
                    {onRetry && (
                      <button
                        type="button"
                        onClick={onRetry}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-deep text-neutral-bg text-sm font-medium hover:bg-navy-medium transition-colors"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Generate Fresh Safe Plan
                      </button>
                    )}
                  </div>
                );
              }

              const { hasPremiumSplit, freeSection: part1Clean, premiumSection: part2Clean, sleepScore } = parseSleepReport(result, isUnlocked);
              
              if (hasPremiumSplit) {
                return (
                  <>
                    {sleepScore !== null && (
                      <div className="flex flex-col items-center justify-center mb-8 border-b border-sage-tint/50 pb-8">
                        <div className="relative w-32 h-32 flex items-center justify-center rounded-full border-4 border-sage-tint shadow-inner overflow-hidden">
                          <div className="absolute inset-0" 
                               style={{
                                 background: `conic-gradient(${sleepScore < 60 ? '#ef4444' : sleepScore < 80 ? '#f59e0b' : '#22c55e'} ${sleepScore}%, transparent ${sleepScore}%)`,
                                 transform: 'rotate(-180deg)'
                               }} />
                          <div className="absolute inset-1.5 bg-neutral-card rounded-full flex flex-col items-center justify-center shadow-md z-10">
                            <span className="text-3xl font-bold text-navy-deep">{sleepScore}</span>
                            <span className="text-[10px] uppercase tracking-wider text-neutral-muted">Score</span>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="markdown-body">
                      <ReactMarkdown remarkPlugins={[remarkGfm]} components={MarkdownComponents}>{part1Clean}</ReactMarkdown>
                    </div>
                    
                    {!isUnlocked ? (
                      <div className="relative mt-8 print:hidden" data-html2canvas-ignore="true">
                        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-neutral-card/60 to-neutral-card z-10 flex flex-col items-center justify-end pb-4 object-contain">
                          <div className="flex flex-col items-center justify-center p-8 bg-neutral-card/80 backdrop-blur-md rounded-3xl w-full max-w-lg shadow-xl border border-sage-tint shadow-sage-base/10 text-center mb-6">
                            <button 
                              onClick={() => setIsUnlocked(true)}
                              className="bg-lavender-base hover:bg-lavender-base/90 text-neutral-bg font-bold py-4 px-8 rounded-full shadow-lg transition-transform hover:-translate-y-1 hover:scale-105 flex items-center gap-2 w-full justify-center text-lg"
                            >
                              <LockOpen className="w-5 h-5" />
                              See {formData.toddlerName}'s Full Sleep Plan 🔓
                            </button>
                            <p className="text-neutral-muted text-sm mt-3">Email verified. Click to reveal your custom plan.</p>
                            
                            <a 
                              href="https://wa.me/15551234567?text=Hi!%20I'm%20ready%20for%20my%203%20toddler%20bedtime%20scripts.%20%F0%9F%8C%99"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-6 inline-flex items-center justify-center gap-2 text-sm font-medium text-[#25D366] hover:text-[#20BD5A] transition-colors w-full"
                            >
                              <MessageCircle className="w-4 h-4" />
                              Bonus: Message us on WhatsApp for 3 free bedtime scripts
                            </a>
                          </div>
                          
                          <div className="flex gap-4 w-full max-w-2xl overflow-x-auto pb-4 px-2 snap-x hide-scrollbar">
                            <div className="min-w-[280px] snap-center bg-neutral-card border border-sage-tint p-4 rounded-2xl shadow-sm text-left">
                              <div className="flex text-amber-base mb-2">★★★★★</div>
                              <p className="text-sm text-neutral-text font-medium">"Zara (2.5 yrs) was fighting bedtime for hours. By night 3, she slept 11 hours straight."</p>
                              <span className="text-xs text-neutral-muted mt-2 block">— Emma R.</span>
                            </div>
                            <div className="min-w-[280px] snap-center bg-neutral-card border border-sage-tint p-4 rounded-2xl shadow-sm text-left">
                              <div className="flex text-amber-base mb-2">★★★★★</div>
                              <p className="text-sm text-neutral-text font-medium">"We tried everything. This plan finally gave us a schedule that actually works."</p>
                              <span className="text-xs text-neutral-muted mt-2 block">— David T.</span>
                            </div>
                          </div>
                        </div>
                        <div 
                          className="select-none pointer-events-none h-[500px] overflow-hidden"
                          style={{ maskImage: 'linear-gradient(to bottom, black 0%, black 15%, transparent 80%)', WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 15%, transparent 80%)' }}
                        >
                          <div className="markdown-body blur-[2px] opacity-80">
                            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MarkdownComponents}>{part2Clean.substring(0, 1500) + '...'}</ReactMarkdown>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-8 pt-8 border-t animate-in fade-in duration-500 border-sage-light/50 relative">
                        <div className="markdown-body">
                          <ReactMarkdown remarkPlugins={[remarkGfm]} components={MarkdownComponents}>{part2Clean}</ReactMarkdown>
                        </div>
                        
                        <div className="mt-12 flex flex-col sm:flex-row items-center justify-center gap-4 print:hidden">
                          {ownerPlanUrl && (
                            <Link
                              to={ownerPlanUrl}
                              className="w-full sm:w-auto bg-navy-deep hover:bg-navy-medium text-white font-medium py-3 px-8 rounded-full shadow-sm transition-transform hover:-translate-y-0.5 flex items-center justify-center gap-2 text-lg"
                            >
                              <LinkIcon className="w-5 h-5" />
                              Open Saved Plan
                            </Link>
                          )}
                          <button
                            onClick={handleDownload}
                            className="w-full sm:w-auto bg-sage-base hover:bg-sage-base/90 text-white font-medium py-3 px-8 rounded-full shadow-sm transition-transform hover:-translate-y-0.5 flex items-center justify-center gap-2 text-lg"
                          >
                            <Download className="w-5 h-5" />
                            Download as PDF
                          </button>
                          <button
                            onClick={() => window.print()}
                            className="w-full sm:w-auto bg-transparent border-2 border-sage-base text-sage-base hover:bg-sage-light/10 font-medium py-3 px-8 rounded-full shadow-sm transition-colors flex items-center justify-center gap-2 text-lg"
                          >
                            <Printer className="w-5 h-5" />
                            Print Plan
                          </button>
                        </div>

                        {!loading && showSharePanel && user && effectivePlanId && result && (
                          <div className="mt-8 print:hidden">
                            <PlanSharePanel
                              userId={user.uid}
                              plan={{
                                id: effectivePlanId,
                                content: result,
                                toddlerName: formData.toddlerName,
                                profileId: effectiveLinkedId || undefined,
                                mode: 'baseline',
                                planVersion: 1,
                              }}
                              motherName={formData.motherName}
                            />
                          </div>
                        )}

                        {!loading && (
                          <div className="mt-8 p-6 rounded-2xl border border-sage-tint bg-neutral-bg flex flex-col gap-4 print:hidden">
                            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                              <div className="space-y-1">
                                <h4 className="font-semibold text-navy-deep text-base flex items-center gap-2">
                                  {effectiveLinkedId && <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0" />}
                                  {effectiveLinkedId
                                    ? `${formData.toddlerName || 'Child'}'s Living Sleep Profile & Assessment Saved`
                                    : `Track ${formData.toddlerName || 'your child'}'s progress with a Living Sleep Profile`}
                                </h4>
                                <p className="text-sm text-neutral-muted">
                                  {effectiveLinkedId
                                    ? 'Log daily wake, nap, and bedtime patterns, explore sleep insights, and view assessment history in your dashboard.'
                                    : 'Save this baseline assessment, record daily sleep logs, and track trends without starting from scratch.'}
                                </p>
                                {(authError || profileSaveError) && (
                                  <p role="alert" className="text-xs text-amber-base font-medium pt-1">
                                    {authError || profileSaveError}
                                  </p>
                                )}
                              </div>
                              {effectiveLinkedId ? (
                                <Link
                                  to="/dashboard"
                                  className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-navy-deep text-neutral-bg text-sm font-medium hover:bg-navy-medium transition-colors whitespace-nowrap"
                                >
                                  Open Living Profile Hub
                                  <ArrowRight className="w-4 h-4" />
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  disabled={savingProfile || signingIn}
                                  onClick={() => handleSaveLivingProfile(sleepScore)}
                                  className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-navy-deep text-neutral-bg text-sm font-medium hover:bg-navy-medium transition-colors disabled:opacity-60 whitespace-nowrap"
                                >
                                  {savingProfile || signingIn ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <BookmarkPlus className="w-4 h-4" />
                                  )}
                                  {user ? 'Save to Living Profile' : signingIn ? 'Signing In...' : 'Sign In & Save Profile'}
                                </button>
                              )}
                            </div>

                            {!effectiveLinkedId && user && activeProfiles.length > 0 && (
                              <div className="pt-3 border-t border-sage-tint/60 flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
                                <label htmlFor="report-profile-target" className="font-medium text-navy-medium whitespace-nowrap">
                                  Save under profile:
                                </label>
                                <select
                                  id="report-profile-target"
                                  value={targetProfileChoice}
                                  onChange={(e) => setTargetProfileChoice(e.target.value)}
                                  className="px-3 py-1.5 rounded-lg border border-sage-light bg-neutral-card text-neutral-text"
                                >
                                  <option value="new">Create new child profile ({formData.toddlerName || 'Toddler'})</option>
                                  {activeProfiles.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      Update existing profile: {p.toddlerName} ({p.ageMonths}m)
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              }
              
              return (
                <div className="markdown-body">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={MarkdownComponents}>{result}</ReactMarkdown>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
