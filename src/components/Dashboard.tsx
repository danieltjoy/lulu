import React, { useEffect, useMemo, useRef, useState } from 'react';
import { auth } from '../firebase';
import { useAuth } from '../hooks/useAuth';
import {
  Loader2,
  ArrowRight,
  LogOut,
  AlertCircle,
  Plus,
  Moon,
  Sun,
  Trash2,
  Sparkles,
  CheckCircle2,
  Calendar,
  Users,
  History,
  FileText,
  Settings,
  Edit3,
  Archive,
  RotateCcw,
  ClipboardList,
  Clock,
  X,
  ClipboardCheck,
  ListChecks,
  TrendingUp,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { handleFirestoreError, OperationType } from '../utils/firebaseError';
import {
  addSleepLog,
  archiveChildProfile,
  assignLegacyPlanToChild,
  createChildProfile,
  deleteChildProfileCascade,
  fetchChildProfiles,
  fetchSleepLogsPage,
  fetchUserAssessments,
  fetchUserPlans,
  removeSleepLog,
  saveAdaptivePlan,
  SleepLogPageCursor,
  updateChildProfile,
  updateSleepLog,
  updateUserTimezone,
  upsertUserAccount,
  UserAccountRecord,
} from '../services/sleepProfileService';
import { mergePaginatedSleepLogs } from '../utils/firestoreQueryConfig';
import {
  fetchRecommendationHistory,
  fetchSleepReviews,
} from '../services/adaptiveReviewService';
import {
  AssessmentRecord,
  calculateAgeMonthsFromDob,
  ChildProfileRecord,
  formatTimestampDate,
  getBrowserTimezone,
  getTodayDateString,
  SleepLogEntry,
  validateSleepLogInput,
} from '../utils/sleepProfileAnalytics';
import {
  containsUnsafeSleepAdvice,
  RecommendationRecord,
  SleepReviewRecord,
} from '../utils/adaptiveSafety';
import {
  buildHistoricalSafetyDigest,
  collectHistoricalSafetyExtraEntries,
  isLevel1EscalationNotice,
} from '../utils/medicalSafetyGate';
import { isValidCalendarDate } from '../utils/sleepValidation';
import { generateAdaptiveCheckIn } from '../services/geminiService';
import SleepTrendsPanel from './SleepTrendsPanel';
import DailyCheckInCard from './DailyCheckInCard';
import RecommendationsPanel from './RecommendationsPanel';
import SleepProgressReviewPanel from './SleepProgressReviewPanel';

type DashboardTab = 'overview' | 'children' | 'plans' | 'settings';
type ChildSubView =
  | 'overview'
  | 'routine'
  | 'checkin'
  | 'history'
  | 'review'
  | 'recommendations'
  | 'plans';

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Australia/Sydney',
];

function createEmptyLogForm(timezone?: string) {
  return {
    date: getTodayDateString(timezone),
    bedtime: '',
    fellAsleepTime: '',
    wakeTime: '',
    nightWakingsCount: '',
    nightWakingDurationMinutes: '',
    neededParentAssistance: '' as '' | 'yes' | 'no' | 'unsure',
    napCount: '',
    napStart: '',
    napEnd: '',
    napDurationMinutes: '',
    napSkipped: false,
    fallingAsleepBehavior: '',
    resistedBedtime: false,
    wokeCrying: false,
    requiredComfort: false,
    notableChanges: '',
    resettledWith: '',
    parentNotes: '',
    parentFeeling: '' as '' | 'calm' | 'hopeful' | 'tired' | 'stressed' | 'overwhelmed',
    followedRoutine: '' as '' | 'yes' | 'mostly' | 'no',
    isEstimated: false,
  };
}

function formatFirestoreDate(val: any, timezone?: string): string {
  if (!val) return 'Recent';
  const dt = typeof val?.toDate === 'function' ? val.toDate() : new Date(val);
  if (Number.isNaN(dt.getTime())) return 'Recent';
  try {
    return dt.toLocaleDateString(undefined, timezone ? { timeZone: timezone } : undefined);
  } catch {
    return dt.toLocaleDateString();
  }
}

export default function Dashboard() {
  const { user, loading: authLoading, logout } = useAuth();
  const navigate = useNavigate();

  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return true;
    }
    if (typeof window !== 'undefined') {
      const hour = new Date().getHours();
      return window.matchMedia('(prefers-color-scheme: dark)').matches || hour >= 22 || hour < 6;
    }
    return false;
  });

  useEffect(() => {
    if (isDarkMode) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [isDarkMode]);

  useEffect(() => {
    document.title = 'Living Sleep Profile & Plans | Lullaby & Nest';
  }, []);

  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [childSubView, setChildSubView] = useState<ChildSubView>('overview');
  const [account, setAccount] = useState<UserAccountRecord | null>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);
  const [profiles, setProfiles] = useState<ChildProfileRecord[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [logs, setLogs] = useState<SleepLogEntry[]>([]);
  const [logsOwnerProfileId, setLogsOwnerProfileId] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<RecommendationRecord[]>([]);
  const [reviews, setReviews] = useState<SleepReviewRecord[]>([]);
  const [showArchivedChildren, setShowArchivedChildren] = useState(false);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logsCursor, setLogsCursor] = useState<SleepLogPageCursor>(null);
  const [hasMoreLogs, setHasMoreLogs] = useState(false);
  const [loadingOlderLogs, setLoadingOlderLogs] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add Child Profile form state
  const [showNewProfileForm, setShowNewProfileForm] = useState(false);
  const [creatingProfile, setCreatingProfile] = useState(false);
  const [profileFormError, setProfileFormError] = useState<string | null>(null);
  const [newProfile, setNewProfile] = useState({
    toddlerName: '',
    dateOfBirth: '',
    ageMonths: '24',
    gender: 'boy' as 'boy' | 'girl' | 'neutral',
    timezone: getBrowserTimezone(),
    baselineWakeTime: '07:00',
    baselineBedtime: '20:00',
    baselineNaps: '1',
    napSchedule: '',
    typicalNapDurationMinutes: '',
    approxTotalDailySleepHours: '',
    nightWakingFrequency: '',
    typicalNightWakingDuration: '',
    fallingAsleepMethod: '',
    nightResettleMethod: '',
    sleepEnvironment: '',
    preferredStyle: 'Medium - I can handle some crying but prefer a gentle approach',
    primaryChallenge: '',
  });

  // Edit active child profile / routine state
  const [editingRoutine, setEditingRoutine] = useState(false);
  const [savingRoutine, setSavingRoutine] = useState(false);
  const [routineStatus, setRoutineStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [editForm, setEditForm] = useState({
    toddlerName: '',
    dateOfBirth: '',
    ageMonths: '24',
    gender: 'boy' as 'boy' | 'girl' | 'neutral',
    timezone: getBrowserTimezone(),
    baselineWakeTime: '',
    baselineBedtime: '',
    baselineNaps: '',
    napSchedule: '',
    typicalNapDurationMinutes: '',
    approxTotalDailySleepHours: '',
    nightWakingFrequency: '',
    typicalNightWakingDuration: '',
    fallingAsleepMethod: '',
    nightResettleMethod: '',
    sleepEnvironment: '',
    preferredStyle: '',
    primaryChallenge: '',
  });

  // Daily Sleep Log Add/Edit form state
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [logForm, setLogForm] = useState(() => createEmptyLogForm());
  const [savingLog, setSavingLog] = useState(false);
  const [logStatus, setLogStatus] = useState<{
    type: 'ok' | 'err';
    msg: string;
    duplicateDate?: string;
  } | null>(null);

  // Adaptive Check-In streaming state
  const [parentFocus, setParentFocus] = useState('');
  const [generatingAdaptive, setGeneratingAdaptive] = useState(false);
  const [adaptiveResult, setAdaptiveResult] = useState<string | null>(null);
  const [adaptivePlanId, setAdaptivePlanId] = useState<string | null>(null);
  const [adaptiveError, setAdaptiveError] = useState<string | null>(null);
  const adaptiveAbortRef = useRef<AbortController | null>(null);
  const adaptiveInFlightRef = useRef(false);
  const latestProfileIdRef = useRef<string | null>(activeProfileId);
  const logsOwnerProfileIdRef = useRef<string | null>(null);
  const logsCursorRef = useRef<SleepLogPageCursor>(null);

  // Plans tab filter & manual association
  const [planFilterChildId, setPlanFilterChildId] = useState<string>('all');
  const [linkingPlanTarget, setLinkingPlanTarget] = useState<Record<string, string>>({});
  const [linkingPlanId, setLinkingPlanId] = useState<string | null>(null);

  // Account settings & delete profile modal state
  const [tzInput, setTzInput] = useState(getBrowserTimezone());
  const [savingTz, setSavingTz] = useState(false);
  const [tzMsg, setTzMsg] = useState<string | null>(null);
  const [deleteModalProfile, setDeleteModalProfile] = useState<ChildProfileRecord | null>(null);
  const [deleteLinkedPlansFlag, setDeleteLinkedPlansFlag] = useState(true);
  const [deletingProfile, setDeletingProfile] = useState(false);

  useEffect(() => {
    return () => {
      adaptiveAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate('/');
      return;
    }

    let cancelled = false;

    const loadDashboard = async () => {
      setLoadingInitial(true);
      setError(null);
      try {
        const [userAcc, fetchedProfiles, fetchedPlans, fetchedAssessments] = await Promise.all([
          upsertUserAccount(user).catch(() => null),
          fetchChildProfiles(user.uid),
          fetchUserPlans(user.uid, 50),
          fetchUserAssessments(user.uid).catch(() => []),
        ]);

        if (cancelled) return;

        setAccount(userAcc);
        if (userAcc?.timezone) setTzInput(userAcc.timezone);
        setProfiles(fetchedProfiles);
        setPlans(fetchedPlans);
        setAssessments(fetchedAssessments);

        const defaultActive = fetchedProfiles.find((p) => p.status !== 'archived') || fetchedProfiles[0];
        if (defaultActive?.id) {
          setActiveProfileId((prev) =>
            prev && fetchedProfiles.some((p) => p.id === prev) ? prev : defaultActive.id!
          );
        }
      } catch (err) {
        if (cancelled) return;
        try {
          handleFirestoreError(err, OperationType.LIST, 'childProfiles|plans');
        } catch {
          setError('Unable to load your sleep profile and saved plans right now. Please try again.');
        }
      } finally {
        if (!cancelled) setLoadingInitial(false);
      }
    };

    loadDashboard();
    return () => {
      cancelled = true;
    };
  }, [user, authLoading, navigate]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || null,
    [profiles, activeProfileId]
  );

  const visibleChildren = useMemo(
    () => (showArchivedChildren ? profiles : profiles.filter((p) => p.status !== 'archived')),
    [profiles, showArchivedChildren]
  );

  const activeChildAssessments = useMemo(
    () => assessments.filter((a) => a.profileId === activeProfileId),
    [assessments, activeProfileId]
  );

  const activeChildPlans = useMemo(
    () => plans.filter((p) => p.profileId === activeProfileId),
    [plans, activeProfileId]
  );

  const activeChildRecommendations = useMemo(
    () => recommendations.filter((r) => r.profileId === activeProfileId),
    [recommendations, activeProfileId]
  );

  const activeChildReviews = useMemo(
    () => reviews.filter((r) => r.profileId === activeProfileId),
    [reviews, activeProfileId]
  );

  const logsBelongToActiveProfile = Boolean(
    activeProfileId && logsOwnerProfileId === activeProfileId
  );

  const activeChildLogs = useMemo(() => {
    if (!activeProfileId || logsOwnerProfileId !== activeProfileId) {
      return [];
    }
    return logs.filter((l) => !l.profileId || l.profileId === activeProfileId);
  }, [logs, logsOwnerProfileId, activeProfileId]);

  const openRecommendationsCount = useMemo(
    () =>
      activeChildRecommendations.filter(
        (r) => r.status !== 'completed' && r.status !== 'superseded'
      ).length,
    [activeChildRecommendations]
  );

  const openChildWorkspace = (view: ChildSubView, profileId?: string) => {
    if (profileId) setActiveProfileId(profileId);
    setChildSubView(view);
    setActiveTab('overview');
  };

  const filteredPlans = useMemo(() => {
    if (planFilterChildId === 'all') return plans;
    if (planFilterChildId === 'unlinked') return plans.filter((p) => !p.profileId);
    return plans.filter((p) => p.profileId === planFilterChildId);
  }, [plans, planFilterChildId]);

  useEffect(() => {
    if (!activeProfile) return;
    setEditForm({
      toddlerName: activeProfile.toddlerName || '',
      dateOfBirth: activeProfile.dateOfBirth || '',
      ageMonths: String(activeProfile.ageMonths || 24),
      gender: activeProfile.gender || 'boy',
      timezone: activeProfile.timezone || account?.timezone || getBrowserTimezone(),
      baselineWakeTime: activeProfile.baselineWakeTime || '',
      baselineBedtime: activeProfile.baselineBedtime || '',
      baselineNaps: typeof activeProfile.baselineNaps === 'number' ? String(activeProfile.baselineNaps) : '',
      napSchedule: activeProfile.napSchedule || '',
      typicalNapDurationMinutes:
        typeof activeProfile.typicalNapDurationMinutes === 'number'
          ? String(activeProfile.typicalNapDurationMinutes)
          : '',
      approxTotalDailySleepHours:
        typeof activeProfile.approxTotalDailySleepHours === 'number'
          ? String(activeProfile.approxTotalDailySleepHours)
          : '',
      nightWakingFrequency: activeProfile.nightWakingFrequency || '',
      typicalNightWakingDuration: activeProfile.typicalNightWakingDuration || '',
      fallingAsleepMethod: activeProfile.fallingAsleepMethod || '',
      nightResettleMethod: activeProfile.nightResettleMethod || '',
      sleepEnvironment: activeProfile.sleepEnvironment || '',
      preferredStyle: activeProfile.preferredStyle || '',
      primaryChallenge: activeProfile.primaryChallenge || '',
    });
    setEditingRoutine(false);
    setRoutineStatus(null);
    setEditingLogId(null);
    setLogForm(createEmptyLogForm(activeProfile.timezone || account?.timezone));
  }, [activeProfile, account?.timezone]);

  useEffect(() => {
    latestProfileIdRef.current = activeProfileId;
    adaptiveAbortRef.current?.abort();
    adaptiveAbortRef.current = null;
    adaptiveInFlightRef.current = false;
    setGeneratingAdaptive(false);
    setAdaptiveResult(null);
    setAdaptivePlanId(null);
    setAdaptiveError(null);
    setParentFocus('');

    // Clear child-scoped state immediately on every profile switch (prevents cross-profile carry-over,
    // including legacy logs missing profileId).
    logsOwnerProfileIdRef.current = null;
    logsCursorRef.current = null;
    setLogs([]);
    setLogsOwnerProfileId(null);
    setLogsCursor(null);
    setHasMoreLogs(false);
    setRecommendations([]);
    setReviews([]);

    if (!user || !activeProfileId) {
      setLoadingLogs(false);
      return;
    }
    const targetProfileId = activeProfileId;
    let cancelled = false;
    setLoadingLogs(true);
    setLogStatus(null);

    Promise.all([
      fetchSleepLogsPage(user.uid, targetProfileId, { pageSize: 90 }).catch(() => ({
        logs: [] as SleepLogEntry[],
        lastDoc: null,
        hasMore: false,
      })),
      fetchRecommendationHistory(user.uid, targetProfileId, 50).catch(() => []),
      fetchSleepReviews(user.uid, targetProfileId, 20).catch(() => []),
    ])
      .then(([logPage, fetchedRecs, fetchedReviews]) => {
        if (cancelled || latestProfileIdRef.current !== targetProfileId) return;
        setLogs(logPage.logs.filter((l) => !l.profileId || l.profileId === targetProfileId));
        logsOwnerProfileIdRef.current = targetProfileId;
        setLogsOwnerProfileId(targetProfileId);
        logsCursorRef.current = logPage.lastDoc;
        setLogsCursor(logPage.lastDoc);
        setHasMoreLogs(logPage.hasMore);
        setRecommendations(fetchedRecs.filter((r) => !r.profileId || r.profileId === targetProfileId));
        setReviews(fetchedReviews.filter((r) => !r.profileId || r.profileId === targetProfileId));
      })
      .finally(() => {
        if (!cancelled && latestProfileIdRef.current === targetProfileId) {
          setLoadingLogs(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user, activeProfileId]);

  const refreshActiveLogs = async (options?: { removedLogId?: string; upsertedEntry?: SleepLogEntry }) => {
    if (!user || !activeProfileId) return;
    const targetUserId = user.uid;
    const targetProfileId = activeProfileId;
    const page = await fetchSleepLogsPage(targetUserId, targetProfileId, { pageSize: 90 });
    if (latestProfileIdRef.current !== targetProfileId) return;
    const sameOwner = logsOwnerProfileIdRef.current === targetProfileId;
    setLogs((prev) => {
      let base = sameOwner
        ? options?.removedLogId
          ? prev.filter((item) => item.id !== options.removedLogId)
          : prev
        : [];
      if (options?.upsertedEntry) {
        base = mergePaginatedSleepLogs(base, [options.upsertedEntry], {
          userId: targetUserId,
          profileId: targetProfileId,
        });
      }
      return mergePaginatedSleepLogs(base, page.logs, {
        userId: targetUserId,
        profileId: targetProfileId,
      });
    });
    logsOwnerProfileIdRef.current = targetProfileId;
    setLogsOwnerProfileId(targetProfileId);
    if (!logsCursorRef.current) {
      logsCursorRef.current = page.lastDoc;
      setLogsCursor(page.lastDoc);
      setHasMoreLogs(page.hasMore);
    }
  };

  const handleLoadOlderLogs = async () => {
    if (
      !user ||
      !activeProfileId ||
      !logsCursorRef.current ||
      loadingOlderLogs ||
      logsOwnerProfileId !== activeProfileId
    ) {
      return;
    }
    const targetUserId = user.uid;
    const targetProfileId = activeProfileId;
    const targetCursor = logsCursorRef.current;
    setLoadingOlderLogs(true);
    try {
      const olderPage = await fetchSleepLogsPage(targetUserId, targetProfileId, {
        pageSize: 90,
        cursor: targetCursor,
      });
      if (
        latestProfileIdRef.current !== targetProfileId ||
        logsOwnerProfileIdRef.current !== targetProfileId
      ) {
        return;
      }
      setLogs((prev) =>
        mergePaginatedSleepLogs(prev, olderPage.logs, { userId: targetUserId, profileId: targetProfileId })
      );
      logsCursorRef.current = olderPage.lastDoc;
      setLogsCursor(olderPage.lastDoc);
      setHasMoreLogs(olderPage.hasMore);
    } catch {
      if (latestProfileIdRef.current === targetProfileId) {
        setLogStatus({ type: 'err', msg: 'Unable to load older sleep records right now.' });
      }
    } finally {
      if (latestProfileIdRef.current === targetProfileId) {
        setLoadingOlderLogs(false);
      }
    }
  };

  const handleRecommendationUpdated = (updated: RecommendationRecord) => {
    if (updated.profileId && latestProfileIdRef.current && updated.profileId !== latestProfileIdRef.current) {
      return;
    }
    setRecommendations((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  };

  const handleReviewSaved = (
    savedReview: SleepReviewRecord,
    createdRecs: RecommendationRecord[]
  ) => {
    if (savedReview.profileId && latestProfileIdRef.current && savedReview.profileId !== latestProfileIdRef.current) {
      return;
    }
    setReviews((prev) => [savedReview, ...prev]);
    const todayStr = getTodayDateString(activeProfile?.timezone || account?.timezone);
    const reviewUpdatesMap = new Map(
      savedReview.previousRecommendationsReview
        .filter((p) => Boolean(p.recommendationId))
        .map((p) => [p.recommendationId!, p.suggestedAction])
    );

    setRecommendations((prev) => {
      const updatedExisting = prev.map((rec) => {
        if (!rec.id) return rec;
        const action = reviewUpdatesMap.get(rec.id);
        if (!action) return rec;
        return {
          ...rec,
          aiAction: action,
          reviewDate: todayStr,
          ...(action === 'pause' ? { status: 'paused' as const } : {}),
        };
      });
      return [...createdRecs, ...updatedExisting];
    });
  };

  const dobCalcNew = useMemo(
    () =>
      newProfile.dateOfBirth
        ? calculateAgeMonthsFromDob(
            newProfile.dateOfBirth,
            undefined,
            newProfile.timezone || account?.timezone
          )
        : null,
    [newProfile.dateOfBirth, newProfile.timezone, account?.timezone]
  );

  const dobCalcEdit = useMemo(
    () =>
      editForm.dateOfBirth
        ? calculateAgeMonthsFromDob(
            editForm.dateOfBirth,
            undefined,
            editForm.timezone || activeProfile?.timezone
          )
        : null,
    [editForm.dateOfBirth, editForm.timezone, activeProfile?.timezone]
  );

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setProfileFormError(null);

    if (!newProfile.toddlerName.trim()) {
      setProfileFormError("Please enter your child's name or nickname.");
      return;
    }

    const resolvedAge = dobCalcNew ? dobCalcNew.ageMonths : Number(newProfile.ageMonths);
    if (!Number.isFinite(resolvedAge) || resolvedAge < 1 || resolvedAge > 120) {
      setProfileFormError('Enter a valid date of birth or age in months.');
      return;
    }

    setCreatingProfile(true);
    try {
      const id = await createChildProfile(user.uid, {
        motherName: user.displayName || undefined,
        toddlerName: newProfile.toddlerName,
        dateOfBirth: newProfile.dateOfBirth || undefined,
        ageMonths: resolvedAge,
        gender: newProfile.gender,
        timezone: newProfile.timezone || account?.timezone || getBrowserTimezone(),
        baselineWakeTime: newProfile.baselineWakeTime || undefined,
        baselineBedtime: newProfile.baselineBedtime || undefined,
        baselineNaps: newProfile.baselineNaps !== '' ? Number(newProfile.baselineNaps) : undefined,
        napSchedule: newProfile.napSchedule || undefined,
        typicalNapDurationMinutes:
          newProfile.typicalNapDurationMinutes !== ''
            ? Number(newProfile.typicalNapDurationMinutes)
            : undefined,
        approxTotalDailySleepHours:
          newProfile.approxTotalDailySleepHours !== ''
            ? Number(newProfile.approxTotalDailySleepHours)
            : undefined,
        nightWakingFrequency: newProfile.nightWakingFrequency || undefined,
        typicalNightWakingDuration: newProfile.typicalNightWakingDuration || undefined,
        fallingAsleepMethod: newProfile.fallingAsleepMethod || undefined,
        nightResettleMethod: newProfile.nightResettleMethod || undefined,
        sleepEnvironment: newProfile.sleepEnvironment || undefined,
        preferredStyle: newProfile.preferredStyle,
        primaryChallenge: newProfile.primaryChallenge,
      });

      const refreshed = await fetchChildProfiles(user.uid);
      setProfiles(refreshed);
      setActiveProfileId(id);
      setShowNewProfileForm(false);
      setActiveTab('overview');
      setNewProfile({
        toddlerName: '',
        dateOfBirth: '',
        ageMonths: '24',
        gender: 'boy',
        timezone: account?.timezone || getBrowserTimezone(),
        baselineWakeTime: '07:00',
        baselineBedtime: '20:00',
        baselineNaps: '1',
        napSchedule: '',
        typicalNapDurationMinutes: '',
        approxTotalDailySleepHours: '',
        nightWakingFrequency: '',
        typicalNightWakingDuration: '',
        fallingAsleepMethod: '',
        nightResettleMethod: '',
        sleepEnvironment: '',
        preferredStyle: 'Medium - I can handle some crying but prefer a gentle approach',
        primaryChallenge: '',
      });
    } catch {
      setProfileFormError('Unable to create child profile. Please verify the details and try again.');
    } finally {
      setCreatingProfile(false);
    }
  };

  const handleSaveRoutineAndProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeProfile?.id) return;
    setRoutineStatus(null);
    setSavingRoutine(true);
    try {
      const resolvedAge = dobCalcEdit ? dobCalcEdit.ageMonths : Number(editForm.ageMonths);
      await updateChildProfile(activeProfile.id, {
        toddlerName: editForm.toddlerName,
        dateOfBirth: editForm.dateOfBirth,
        ageMonths: Number.isFinite(resolvedAge) ? resolvedAge : activeProfile.ageMonths,
        gender: editForm.gender,
        timezone: editForm.timezone,
        baselineWakeTime: editForm.baselineWakeTime,
        baselineBedtime: editForm.baselineBedtime,
        ...(editForm.baselineNaps !== '' ? { baselineNaps: Number(editForm.baselineNaps) } : {}),
        napSchedule: editForm.napSchedule,
        ...(editForm.typicalNapDurationMinutes !== ''
          ? { typicalNapDurationMinutes: Number(editForm.typicalNapDurationMinutes) }
          : {}),
        ...(editForm.approxTotalDailySleepHours !== ''
          ? { approxTotalDailySleepHours: Number(editForm.approxTotalDailySleepHours) }
          : {}),
        nightWakingFrequency: editForm.nightWakingFrequency,
        typicalNightWakingDuration: editForm.typicalNightWakingDuration,
        fallingAsleepMethod: editForm.fallingAsleepMethod,
        nightResettleMethod: editForm.nightResettleMethod,
        sleepEnvironment: editForm.sleepEnvironment,
        preferredStyle: editForm.preferredStyle,
        primaryChallenge: editForm.primaryChallenge,
      });

      const refreshed = await fetchChildProfiles(user.uid);
      setProfiles(refreshed);
      setEditingRoutine(false);
      setRoutineStatus({
        type: 'ok',
        msg: 'Current child profile & routine updated. Historical daily sleep logs remain unchanged.',
      });
    } catch {
      setRoutineStatus({
        type: 'err',
        msg: 'Unable to update child profile right now. Please try again.',
      });
    } finally {
      setSavingRoutine(false);
    }
  };

  const handleToggleArchive = async (profile: ChildProfileRecord) => {
    if (!user || !profile.id) return;
    const willArchive = profile.status !== 'archived';
    try {
      await archiveChildProfile(profile.id, willArchive);
      const refreshed = await fetchChildProfiles(user.uid);
      setProfiles(refreshed);
      if (willArchive && activeProfileId === profile.id) {
        const nextActive = refreshed.find((p) => p.status !== 'archived');
        setActiveProfileId(nextActive?.id || null);
      }
    } catch {
      setError('Unable to update child profile status right now.');
    }
  };

  const handleConfirmDeleteProfile = async () => {
    if (!user || !deleteModalProfile?.id) return;
    setDeletingProfile(true);
    try {
      const removedId = deleteModalProfile.id;
      await deleteChildProfileCascade(user.uid, removedId, deleteLinkedPlansFlag);
      const [refreshedProfiles, refreshedAssessments, refreshedPlans] = await Promise.all([
        fetchChildProfiles(user.uid),
        fetchUserAssessments(user.uid).catch(() => []),
        fetchUserPlans(user.uid, 50),
      ]);
      setProfiles(refreshedProfiles);
      setAssessments(refreshedAssessments);
      setPlans(refreshedPlans);
      if (activeProfileId === removedId) {
        const next = refreshedProfiles.find((p) => p.status !== 'archived') || refreshedProfiles[0];
        setActiveProfileId(next?.id || null);
      }
      setDeleteModalProfile(null);
    } catch {
      setError('Unable to delete child profile right now. Please try again.');
    } finally {
      setDeletingProfile(false);
    }
  };

  const handleStartEditLog = (entry: SleepLogEntry) => {
    if (!entry.id) return;
    setEditingLogId(entry.id);
    setLogStatus(null);
    setLogForm({
      date: entry.date || getTodayDateString(activeProfile?.timezone),
      bedtime: entry.bedtime || '',
      fellAsleepTime: entry.fellAsleepTime || '',
      wakeTime: entry.wakeTime || '',
      nightWakingsCount: typeof entry.nightWakingsCount === 'number' ? String(entry.nightWakingsCount) : '',
      nightWakingDurationMinutes:
        typeof entry.nightWakingDurationMinutes === 'number'
          ? String(entry.nightWakingDurationMinutes)
          : '',
      neededParentAssistance: entry.neededParentAssistance || '',
      napCount: typeof entry.napCount === 'number' ? String(entry.napCount) : '',
      napStart: entry.napStart || '',
      napEnd: entry.napEnd || '',
      napDurationMinutes:
        typeof entry.napDurationMinutes === 'number' ? String(entry.napDurationMinutes) : '',
      napSkipped: Boolean(entry.napSkipped),
      fallingAsleepBehavior: entry.fallingAsleepBehavior || '',
      resistedBedtime: Boolean(entry.resistedBedtime),
      wokeCrying: Boolean(entry.wokeCrying),
      requiredComfort: Boolean(entry.requiredComfort),
      notableChanges: entry.notableChanges || '',
      resettledWith: entry.resettledWith || '',
      parentNotes: entry.parentNotes || '',
      parentFeeling: entry.parentFeeling || '',
      followedRoutine: entry.followedRoutine || '',
      isEstimated: Boolean(entry.isEstimated),
    });
    openChildWorkspace('history');
  };

  const handleSaveSleepLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeProfileId) return;
    setLogStatus(null);
    setSavingLog(true);

    const emptyPlaceholder = editingLogId ? null : undefined;
    const payload = {
      date: logForm.date,
      bedtime: logForm.bedtime,
      fellAsleepTime: logForm.fellAsleepTime,
      wakeTime: logForm.wakeTime,
      nightWakingsCount:
        logForm.nightWakingsCount === '' ? emptyPlaceholder : Number(logForm.nightWakingsCount),
      nightWakingDurationMinutes:
        logForm.nightWakingDurationMinutes === ''
          ? emptyPlaceholder
          : Number(logForm.nightWakingDurationMinutes),
      neededParentAssistance: logForm.neededParentAssistance || emptyPlaceholder,
      napCount: logForm.napCount === '' ? emptyPlaceholder : Number(logForm.napCount),
      napStart: logForm.napStart,
      napEnd: logForm.napEnd,
      napDurationMinutes:
        logForm.napDurationMinutes === '' ? emptyPlaceholder : Number(logForm.napDurationMinutes),
      napSkipped: logForm.napSkipped,
      fallingAsleepBehavior: logForm.fallingAsleepBehavior,
      resistedBedtime: logForm.resistedBedtime,
      wokeCrying: logForm.wokeCrying,
      requiredComfort: logForm.requiredComfort,
      notableChanges: logForm.notableChanges,
      resettledWith: logForm.resettledWith,
      parentNotes: logForm.parentNotes,
      parentFeeling: logForm.parentFeeling || emptyPlaceholder,
      followedRoutine: logForm.followedRoutine || emptyPlaceholder,
      isEstimated: logForm.isEstimated,
    };

    const targetUserId = user.uid;
    const targetProfileId = activeProfileId;
    const targetTimezone = activeProfile?.timezone || account?.timezone;

    try {
      const wasEditingId = editingLogId;
      let savedId: string;
      if (wasEditingId) {
        savedId = await updateSleepLog(targetUserId, targetProfileId, wasEditingId, payload);
      } else {
        savedId = await addSleepLog(targetUserId, targetProfileId, payload);
      }

      if (latestProfileIdRef.current !== targetProfileId) return;

      const existingEdited = wasEditingId
        ? activeChildLogs.find((item) => item.id === wasEditingId)
        : undefined;
      const optimisticValidated = validateSleepLogInput(payload);
      const upsertedEntry: SleepLogEntry | undefined = optimisticValidated.ok
        ? {
            ...(existingEdited?.createdAt ? { createdAt: existingEdited.createdAt } : {}),
            id: savedId,
            userId: targetUserId,
            profileId: targetProfileId,
            ...optimisticValidated.data,
            updatedAt: new Date(),
          }
        : undefined;

      await refreshActiveLogs({
        removedLogId: wasEditingId && savedId !== wasEditingId ? wasEditingId : undefined,
        upsertedEntry,
      });
      if (latestProfileIdRef.current !== targetProfileId) return;
      setEditingLogId(null);
      setLogForm(createEmptyLogForm(targetTimezone));
      setLogStatus({
        type: 'ok',
        msg: wasEditingId ? 'Sleep record updated.' : 'Daily sleep record saved.',
      });
    } catch (err: any) {
      if (latestProfileIdRef.current !== targetProfileId) return;
      const msg = err?.message || 'Unable to save sleep log.';
      setLogStatus({
        type: 'err',
        msg,
        duplicateDate: msg.includes('already exists') ? logForm.date : undefined,
      });
    } finally {
      if (latestProfileIdRef.current === targetProfileId) {
        setSavingLog(false);
      }
    }
  };

  const handleLoadDuplicateDateIntoEditor = () => {
    const existing = activeChildLogs.find((l) => l.date === logStatus?.duplicateDate);
    if (existing) {
      handleStartEditLog(existing);
    }
  };

  const handleDeleteLog = async (logId?: string) => {
    if (!logId || !activeProfileId || logsOwnerProfileId !== activeProfileId) return;
    const targetProfileId = activeProfileId;
    const targetTimezone = activeProfile?.timezone || account?.timezone;
    try {
      await removeSleepLog(targetProfileId, logId);
      if (latestProfileIdRef.current !== targetProfileId) return;
      setLogs((prev) =>
        logsOwnerProfileIdRef.current === targetProfileId
          ? prev.filter((item) => item.id !== logId)
          : prev
      );
      if (editingLogId === logId) {
        setEditingLogId(null);
        setLogForm(createEmptyLogForm(targetTimezone));
      }
    } catch {
      if (latestProfileIdRef.current === targetProfileId) {
        setLogStatus({ type: 'err', msg: 'Unable to delete sleep log right now.' });
      }
    }
  };

  const handleRunAdaptiveCheckIn = async () => {
    if (
      !user ||
      !activeProfile ||
      adaptiveInFlightRef.current ||
      loadingLogs ||
      logsOwnerProfileId !== activeProfileId
    ) {
      return;
    }
    if (activeChildLogs.length === 0) {
      setAdaptiveError('Log at least 1 day of sleep history before generating an adaptive adjustment.');
      return;
    }

    const targetProfile = activeProfile;
    const targetProfileId = activeProfile.id;
    const targetUserId = user.uid;

    adaptiveInFlightRef.current = true;
    adaptiveAbortRef.current?.abort();
    const controller = new AbortController();
    adaptiveAbortRef.current = controller;

    setGeneratingAdaptive(true);
    setAdaptiveError(null);
    setAdaptivePlanId(null);
    setAdaptiveResult('');

    try {
      const activeUser = auth.currentUser;
      if (!activeUser) {
        throw new Error('Please sign in again to continue.');
      }
      const idToken = await activeUser.getIdToken();

      let accumulated = '';
      let lastRender = Date.now();
      const recent14 = activeChildLogs.slice(0, 14).reverse();

      const latestReview = activeChildReviews[0]
        ? {
            ...(activeChildReviews[0].id ? { id: activeChildReviews[0].id } : {}),
            ...(formatTimestampDate(activeChildReviews[0].createdAt, targetProfile.timezone)
              ? { observedDate: formatTimestampDate(activeChildReviews[0].createdAt, targetProfile.timezone)! }
              : {}),
            coachMode: activeChildReviews[0].coachMode,
            childContextSummary: activeChildReviews[0].childContextSummary,
            improvements: activeChildReviews[0].progressSummary?.improvements?.slice(0, 4),
            areasNeedingAttention:
              activeChildReviews[0].progressSummary?.areasNeedingAttention?.slice(0, 4),
            nextReviewSuggested: activeChildReviews[0].nextReviewSuggested,
          }
        : null;

      const openRecs = activeChildRecommendations
        .filter((r) => r.status !== 'completed' && r.status !== 'superseded')
        .slice(0, 5)
        .map((r) => ({
          ...(r.id ? { id: r.id } : {}),
          title: r.title,
          description: r.description,
          status: r.status,
          ...(r.parentFeedback ? { parentFeedback: r.parentFeedback } : {}),
          ...(r.parentComment ? { parentComment: r.parentComment } : {}),
          ...(r.aiAction ? { aiAction: r.aiAction } : {}),
          ...(r.reviewDate ? { reviewDate: r.reviewDate } : {}),
        }));

      const initialAssm =
        activeChildAssessments.find((a) => a.source === 'initial_assessment') ||
        activeChildAssessments[activeChildAssessments.length - 1] ||
        null;
      const latestAssm = activeChildAssessments[0] || null;
      const initialAssmSummary = initialAssm
        ? {
            ...(initialAssm.id ? { id: initialAssm.id } : {}),
            ...(formatTimestampDate(initialAssm.createdAt, targetProfile.timezone)
              ? { observedDate: formatTimestampDate(initialAssm.createdAt, targetProfile.timezone)! }
              : {}),
            ...(initialAssm.problem ? { problem: initialAssm.problem } : {}),
            ...(initialAssm.resettleMethod ? { resettleMethod: initialAssm.resettleMethod } : {}),
            ...(initialAssm.emotionalState ? { emotionalState: initialAssm.emotionalState } : {}),
          }
        : null;
      const latestAssmSummary = latestAssm
        ? {
            ...(latestAssm.id ? { id: latestAssm.id } : {}),
            ...(formatTimestampDate(latestAssm.createdAt, targetProfile.timezone)
              ? { observedDate: formatTimestampDate(latestAssm.createdAt, targetProfile.timezone)! }
              : {}),
            ...(latestAssm.problem ? { problem: latestAssm.problem } : {}),
            ...(latestAssm.resettleMethod ? { resettleMethod: latestAssm.resettleMethod } : {}),
            ...(latestAssm.emotionalState ? { emotionalState: latestAssm.emotionalState } : {}),
          }
        : null;

      const extraEntries = collectHistoricalSafetyExtraEntries({
        assessments: [
          ...(initialAssm
            ? [{
                id: initialAssm.id,
                source: initialAssm.source,
                isInitial: true,
                observedDate: formatTimestampDate(initialAssm.createdAt, targetProfile.timezone) || undefined,
                problem: initialAssm.problem,
                resettleMethod: initialAssm.resettleMethod,
                emotionalState: initialAssm.emotionalState,
              }]
            : []),
          ...(latestAssm && (!initialAssm || latestAssm.id !== initialAssm.id)
            ? [{
                id: latestAssm.id,
                source: latestAssm.source,
                isInitial: latestAssm.source === 'initial_assessment',
                observedDate: formatTimestampDate(latestAssm.createdAt, targetProfile.timezone) || undefined,
                problem: latestAssm.problem,
                resettleMethod: latestAssm.resettleMethod,
                emotionalState: latestAssm.emotionalState,
              }]
            : []),
        ],
        reviews: activeChildReviews.map((rev) => ({
          id: rev.id,
          observedDate: formatTimestampDate(rev.createdAt, targetProfile.timezone) || undefined,
          childContextSummary: rev.childContextSummary,
          nextReviewSuggested: rev.nextReviewSuggested,
          parentConcerns: rev.parentConcerns,
          areasNeedingAttention: rev.progressSummary?.areasNeedingAttention,
        })),
        recommendations: activeChildRecommendations.map((rec) => {
          const trimmedReviewDate = typeof rec.reviewDate === 'string' ? rec.reviewDate.trim() : '';
          const validReviewDate = trimmedReviewDate && isValidCalendarDate(trimmedReviewDate) ? trimmedReviewDate : undefined;
          const fallbackTsDate =
            formatTimestampDate(rec.updatedAt, targetProfile.timezone) ||
            formatTimestampDate(rec.createdAt, targetProfile.timezone) ||
            undefined;
          return {
            id: rec.id,
            observedDate: validReviewDate || fallbackTsDate || (trimmedReviewDate || undefined),
            title: rec.title,
            description: rec.description,
            reason: rec.reason,
            parentComment: rec.parentComment,
          };
        }),
      });

      const { digest: historicalSafetyDigest, coverage: safetyCoverage } =
        buildHistoricalSafetyDigest(activeChildLogs, {
          hasMoreUnfetchedLogs: hasMoreLogs,
          extraEntries: extraEntries.length > 0 ? extraEntries : undefined,
        });

      const finalText = await generateAdaptiveCheckIn(
        idToken,
        {
          profile: {
            ...targetProfile,
            motherName: targetProfile.motherName || user.displayName || 'Parent',
            baselineWakeTime: targetProfile.baselineWakeTime || '07:00',
            baselineBedtime: targetProfile.baselineBedtime || '20:00',
            ageMonths: Math.min(48, Math.max(12, targetProfile.ageMonths || 24)),
          },
          logs: recent14,
          parentFocus:
            parentFocus.trim() ||
            targetProfile.primaryChallenge ||
            'Optimising daytime naps and reducing night wakings',
          ...(latestReview ? { latestReview } : {}),
          ...(openRecs.length > 0 ? { activeRecommendations: openRecs } : {}),
          ...(initialAssmSummary ? { initialAssessmentSummary: initialAssmSummary } : {}),
          ...(latestAssmSummary ? { latestAssessmentSummary: latestAssmSummary } : {}),
          ...(historicalSafetyDigest.length > 0 ? { historicalSafetyDigest } : {}),
          safetyCoverage,
        },
        (chunk) => {
          if (controller.signal.aborted || latestProfileIdRef.current !== targetProfileId) return;
          accumulated += chunk;
          const now = Date.now();
          if (now - lastRender > 100) {
            setAdaptiveResult(accumulated);
            lastRender = now;
          }
        },
        controller.signal
      );

      if (controller.signal.aborted || latestProfileIdRef.current !== targetProfileId) return;
      setAdaptiveResult(finalText);

      // F-06-08: Never persist Level 1 medical safety notices or unsafe advice as a sleep plan.
      if (isLevel1EscalationNotice(finalText) || containsUnsafeSleepAdvice(finalText)) {
        setAdaptivePlanId(null);
        return;
      }

      const profilePlanVersions = plans.filter((p) => p.profileId === targetProfileId).length;
      try {
        const saved = await saveAdaptivePlan(
          targetUserId,
          targetProfile,
          finalText,
          profilePlanVersions + 2
        );
        if (controller.signal.aborted || latestProfileIdRef.current !== targetProfileId) return;
        setAdaptivePlanId(saved.planId);

        setProfiles((prev) =>
          prev.map((p) =>
            p.id === targetProfileId
              ? {
                  ...p,
                  latestPlanId: saved.planId,
                  ...(saved.sleepScore !== null ? { currentSleepScore: saved.sleepScore } : {}),
                }
              : p
          )
        );
        setPlans((prev) => [
          {
            id: saved.planId,
            userId: targetUserId,
            toddlerName: targetProfile.toddlerName,
            profileId: targetProfileId,
            planVersion: profilePlanVersions + 2,
            mode: 'adaptive_checkin',
            content: finalText,
            createdAt: { toDate: () => new Date() },
          },
          ...prev,
        ]);
      } catch {
        if (!controller.signal.aborted && latestProfileIdRef.current === targetProfileId) {
          setAdaptiveError('Your 4-Day guide is ready below, but saving to Plan History failed. Please try again shortly.');
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted || latestProfileIdRef.current !== targetProfileId) return;
      setAdaptiveResult(null);
      setAdaptiveError(err?.message || 'Unable to generate adaptive check-in right now.');
    } finally {
      if (adaptiveAbortRef.current === controller) {
        adaptiveInFlightRef.current = false;
        setGeneratingAdaptive(false);
      }
    }
  };

  const handleAssignLegacyPlan = async (planId: string) => {
    const targetProfileId = linkingPlanTarget[planId];
    if (!targetProfileId) return;
    setLinkingPlanId(planId);
    try {
      await assignLegacyPlanToChild(planId, targetProfileId);
      setPlans((prev) =>
        prev.map((pl) => (pl.id === planId ? { ...pl, profileId: targetProfileId } : pl))
      );
    } catch {
      setError('Unable to associate that plan with the child profile right now.');
    } finally {
      setLinkingPlanId(null);
    }
  };

  const handleSaveAccountTimezone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingTz(true);
    setTzMsg(null);
    try {
      await updateUserTimezone(user.uid, tzInput);
      setAccount((prev) => (prev ? { ...prev, timezone: tzInput } : prev));
      setTzMsg('Default time zone saved.');
    } catch {
      setTzMsg('Unable to update time zone right now.');
    } finally {
      setSavingTz(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (authLoading || loadingInitial) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-bg">
        <Loader2 className="w-8 h-8 animate-spin text-sage-base" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-bg text-neutral-text">
      {/* Top Bar */}
      <header className="bg-neutral-card border-b border-sage-tint sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <Moon className="w-5 h-5 text-navy-medium" />
            <span className="font-playfair font-bold text-navy-deep text-lg">
              Lullaby &amp; Nest
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1 text-xs font-medium text-neutral-muted" aria-label="Dashboard navigation">
            {[
              {
                id: 'dashboard',
                label: 'Dashboard',
                icon: Sparkles,
                isActive:
                  activeTab === 'overview' &&
                  childSubView !== 'history' &&
                  childSubView !== 'review',
                onClick: () => openChildWorkspace('overview'),
              },
              {
                id: 'children',
                label: 'My Children',
                icon: Users,
                isActive: activeTab === 'children',
                onClick: () => setActiveTab('children'),
              },
              {
                id: 'history',
                label: 'Sleep History',
                icon: History,
                isActive: activeTab === 'overview' && childSubView === 'history',
                onClick: () => openChildWorkspace('history'),
              },
              {
                id: 'review',
                label: 'Progress Review',
                icon: TrendingUp,
                isActive: activeTab === 'overview' && childSubView === 'review',
                onClick: () => openChildWorkspace('review'),
              },
              {
                id: 'plans',
                label: 'My Sleep Plans',
                icon: FileText,
                isActive: activeTab === 'plans',
                onClick: () => setActiveTab('plans'),
              },
              {
                id: 'settings',
                label: 'Account Settings',
                icon: Settings,
                isActive: activeTab === 'settings',
                onClick: () => setActiveTab('settings'),
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg transition-colors whitespace-nowrap ${
                    item.isActive
                      ? 'bg-sage-tint text-navy-deep font-semibold'
                      : 'hover:text-navy-deep hover:bg-sage-tint/40'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="p-2 rounded-lg hover:bg-sage-tint transition-colors text-navy-medium"
              title="Toggle 3 AM Dark Mode"
              aria-label="Toggle 3 AM Dark Mode"
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <span className="text-xs font-medium text-neutral-muted hidden lg:inline truncate max-w-[160px]">
              {user?.email}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-navy-deep border border-sage-tint rounded-lg hover:bg-sage-tint transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Mobile Nav Row */}
        <div className="md:hidden border-t border-sage-tint/60 px-3 py-2 flex items-center gap-1 overflow-x-auto">
          {[
            {
              id: 'overview',
              label: 'Dashboard',
              isActive: activeTab === 'overview' && childSubView !== 'history' && childSubView !== 'review',
              onClick: () => openChildWorkspace('overview'),
            },
            {
              id: 'children',
              label: 'My Children',
              isActive: activeTab === 'children',
              onClick: () => setActiveTab('children'),
            },
            {
              id: 'history',
              label: 'Sleep History',
              isActive: activeTab === 'overview' && childSubView === 'history',
              onClick: () => openChildWorkspace('history'),
            },
            {
              id: 'review',
              label: 'Progress Review',
              isActive: activeTab === 'overview' && childSubView === 'review',
              onClick: () => openChildWorkspace('review'),
            },
            {
              id: 'plans',
              label: 'My Plans',
              isActive: activeTab === 'plans',
              onClick: () => setActiveTab('plans'),
            },
            {
              id: 'settings',
              label: 'Settings',
              isActive: activeTab === 'settings',
              onClick: () => setActiveTab('settings'),
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                item.isActive
                  ? 'bg-navy-deep text-neutral-bg'
                  : 'text-navy-medium bg-neutral-bg border border-sage-tint'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {error && (
          <div className="p-4 rounded-xl bg-cream-base border border-amber-base/40 text-navy-deep flex items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-amber-base shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Active Child Context Bar (shown across Child Workspace) */}
        {activeTab === 'overview' && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-sage-tint pb-5">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold font-playfair text-navy-deep">
                {childSubView === 'history'
                  ? 'Sleep History & Insights'
                  : childSubView === 'review'
                    ? 'Adaptive Sleep Coaching Review'
                    : childSubView === 'recommendations'
                      ? 'Tracked Sleep Recommendations'
                      : childSubView === 'checkin'
                        ? 'Quick Daily Check-Ins'
                        : 'Living Sleep Profile'}
              </h1>
              <p className="text-xs sm:text-sm text-neutral-muted mt-1">
                {activeProfile
                  ? `Active profile: ${activeProfile.toddlerName} (${activeProfile.ageMonths} months · ${activeProfile.timezone || account?.timezone || 'UTC'})`
                  : 'Create or choose a child profile to track sleep history without starting over.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowNewProfileForm(true);
                  setActiveTab('children');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl border border-sage-tint bg-neutral-card text-navy-deep hover:bg-sage-tint transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add Child
              </button>
              <Link
                to={activeProfile?.id ? `/?childId=${activeProfile.id}` : '/'}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-xl bg-navy-deep text-neutral-bg hover:bg-navy-medium transition-colors"
              >
                {activeProfile ? `Update ${activeProfile.toddlerName}'s Assessment` : 'New Sleep Assessment'}
              </Link>
            </div>
          </div>
        )}

        {/* Child Switcher Tabs */}
        {activeTab === 'overview' && profiles.filter((p) => p.status !== 'archived').length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Switch active child">
              {profiles
                .filter((p) => p.status !== 'archived' || p.id === activeProfileId)
                .map((p) => {
                  const isSelected = p.id === activeProfileId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setActiveProfileId(p.id || null)}
                      className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        isSelected
                          ? 'bg-navy-deep text-neutral-bg border-navy-deep'
                          : 'bg-neutral-card text-navy-medium border-sage-tint hover:bg-sage-tint'
                      }`}
                    >
                      {p.toddlerName} · {p.ageMonths}m
                      {p.status === 'archived' ? ' (Archived)' : ''}
                    </button>
                  );
                })}
            </div>

            {activeProfile && (
              <div
                className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-sage-tint/70"
                role="tablist"
                aria-label="Child profile workspace sections"
              >
                {(
                  [
                    { id: 'overview', label: 'Overview', icon: Sparkles },
                    { id: 'routine', label: 'Sleep Routine', icon: Edit3 },
                    { id: 'checkin', label: 'Daily Check-ins', icon: ClipboardCheck },
                    { id: 'history', label: `Sleep History (${activeChildLogs.length})`, icon: History },
                    { id: 'review', label: 'Sleep Progress Review', icon: TrendingUp },
                    {
                      id: 'recommendations',
                      label: `Recommendations (${openRecommendationsCount})`,
                      icon: ListChecks,
                    },
                    { id: 'plans', label: `Previous Sleep Plans (${activeChildPlans.length})`, icon: FileText },
                  ] as const
                ).map((sub) => {
                  const SubIcon = sub.icon;
                  const active = childSubView === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setChildSubView(sub.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-navy-deep text-navy-deep font-semibold bg-neutral-card/80'
                          : 'border-transparent text-neutral-muted hover:text-navy-deep hover:bg-sage-tint/30'
                      }`}
                    >
                      <SubIcon className="w-3.5 h-3.5" />
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 1: DASHBOARD / OVERVIEW ==================== */}
        {activeTab === 'overview' && (
          <>
            {!activeProfile ? (
              <div className="bg-neutral-card rounded-2xl border border-sage-tint p-8 text-center space-y-4">
                <Users className="w-10 h-10 text-sage-base mx-auto" />
                <h2 className="text-xl font-bold font-playfair text-navy-deep">
                  Start Your First Living Sleep Profile
                </h2>
                <p className="text-sm text-neutral-muted max-w-md mx-auto">
                  Save your child&apos;s current sleep routine once, log daily sleep outcomes in 30 seconds, and keep their sleep history continuously up to date.
                </p>
                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewProfileForm(true);
                      setActiveTab('children');
                    }}
                    className="px-5 py-2.5 rounded-xl bg-navy-deep text-neutral-bg text-sm font-medium hover:bg-navy-medium"
                  >
                    Add Child Profile
                  </button>
                  <Link
                    to="/"
                    className="px-5 py-2.5 rounded-xl border border-sage-tint text-navy-deep text-sm font-medium hover:bg-sage-tint"
                  >
                    Take 4-Step Assessment
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Age Guidance Notice if outside 12-48m */}
                {(activeProfile.ageMonths < 12 || activeProfile.ageMonths > 48) && (
                  <div className="p-3.5 rounded-xl bg-cream-base border border-amber-base/40 text-xs text-navy-deep flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-amber-base shrink-0 mt-0.5" />
                    <span>
                      {activeProfile.toddlerName}&apos;s current age is {activeProfile.ageMonths} months. Automated AI sleep plans are specifically calibrated for toddlers aged 12–48 months; consult your pediatrician for age-specific clinical guidance.
                    </span>
                  </div>
                )}

                {/* Overview & Editable Current Sleep Routine */}
                <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-sage-tint pb-4">
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h2 className="text-2xl font-bold font-playfair text-navy-deep capitalize">
                          {activeProfile.toddlerName}
                        </h2>
                        <span className="text-xs px-2.5 py-0.5 rounded-md bg-sage-tint text-navy-deep font-medium">
                          {activeProfile.ageMonths} months
                        </span>
                        {activeProfile.status === 'archived' && (
                          <span className="text-xs px-2.5 py-0.5 rounded-md bg-cream-base text-amber-base font-medium">
                            Archived
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-neutral-muted mt-1">
                        {activeProfile.dateOfBirth ? `DOB: ${activeProfile.dateOfBirth} · ` : ''}
                        Gender: {activeProfile.gender} · Time Zone: {activeProfile.timezone || account?.timezone || 'UTC'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {typeof activeProfile.currentSleepScore === 'number' && (
                        <div className="px-3 py-1.5 rounded-lg bg-neutral-bg border border-sage-tint text-xs">
                          <span className="text-neutral-muted mr-1.5">Sleep Score:</span>
                          <span className="font-bold text-navy-deep tabular-nums">
                            {activeProfile.currentSleepScore}/100
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRoutine(true);
                          setChildSubView('routine');
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-sage-tint bg-neutral-bg text-navy-deep hover:bg-sage-tint transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit Routine
                      </button>
                      <button
                        type="button"
                        onClick={() => setChildSubView('checkin')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-sage-tint bg-neutral-bg text-navy-deep hover:bg-sage-tint transition-colors"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        Daily Check-In
                      </button>
                      <button
                        type="button"
                        onClick={() => setChildSubView('review')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-navy-deep text-neutral-bg hover:bg-navy-medium transition-colors"
                      >
                        <TrendingUp className="w-3.5 h-3.5" />
                        Review My Child&apos;s Sleep Progress
                      </button>
                    </div>
                  </div>

                  {routineStatus && (
                    <div
                      className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                        routineStatus.type === 'ok'
                          ? 'bg-sage-tint/40 text-navy-deep'
                          : 'bg-cream-base border border-amber-base/40 text-navy-deep'
                      }`}
                    >
                      {routineStatus.type === 'ok' ? (
                        <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-amber-base shrink-0" />
                      )}
                      <span>{routineStatus.msg}</span>
                    </div>
                  )}

                  {!(childSubView === 'routine' || editingRoutine) ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                      <div className="p-3 rounded-xl bg-neutral-bg border border-sage-tint/60 space-y-1">
                        <div className="text-neutral-muted">Usual Wake / Bedtime</div>
                        <div className="font-semibold text-navy-deep tabular-nums">
                          {activeProfile.baselineWakeTime || 'Not set'} → {activeProfile.baselineBedtime || 'Not set'}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-neutral-bg border border-sage-tint/60 space-y-1">
                        <div className="text-neutral-muted">Nap Routine</div>
                        <div className="font-semibold text-navy-deep">
                          {typeof activeProfile.baselineNaps === 'number'
                            ? `${activeProfile.baselineNaps} nap(s)`
                            : 'Not set'}
                          {activeProfile.napSchedule ? ` · ${activeProfile.napSchedule}` : ''}
                          {activeProfile.typicalNapDurationMinutes
                            ? ` (${activeProfile.typicalNapDurationMinutes}m)`
                            : ''}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-neutral-bg border border-sage-tint/60 space-y-1">
                        <div className="text-neutral-muted">Night Wakings &amp; Resettling</div>
                        <div className="font-semibold text-navy-deep">
                          {activeProfile.nightWakingFrequency || 'Not set'}
                          {activeProfile.nightResettleMethod
                            ? ` · ${activeProfile.nightResettleMethod}`
                            : ''}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-neutral-bg border border-sage-tint/60 space-y-1">
                        <div className="text-neutral-muted">Sleep Environment &amp; Goal</div>
                        <div className="font-semibold text-navy-deep truncate" title={activeProfile.primaryChallenge || ''}>
                          {activeProfile.sleepEnvironment || activeProfile.primaryChallenge || 'Optional details not added yet'}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleSaveRoutineAndProfile} className="space-y-4 pt-2">
                      <p className="text-xs text-neutral-muted">
                        Update {activeProfile.toddlerName}&apos;s current sleep routine or profile details. Blank optional fields are allowed; saving updates only this profile and preserves all past daily sleep logs.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="space-y-1">
                          <label htmlFor="edit-name" className="text-xs font-medium text-navy-medium">Name / Nickname *</label>
                          <input
                            id="edit-name"
                            type="text"
                            required
                            maxLength={100}
                            value={editForm.toddlerName}
                            onChange={(e) => setEditForm((p) => ({ ...p, toddlerName: e.target.value }))}
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-dob" className="text-xs font-medium text-navy-medium">Date of Birth (Opt.)</label>
                          <input
                            id="edit-dob"
                            type="date"
                            value={editForm.dateOfBirth}
                            onChange={(e) => {
                              const dob = e.target.value;
                              const calc = calculateAgeMonthsFromDob(
                                dob,
                                undefined,
                                editForm.timezone || activeProfile?.timezone
                              );
                              setEditForm((p) => ({
                                ...p,
                                dateOfBirth: dob,
                                ...(calc ? { ageMonths: String(calc.ageMonths) } : {}),
                              }));
                            }}
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-age" className="text-xs font-medium text-navy-medium">Age (Months)</label>
                          <input
                            id="edit-age"
                            type="number"
                            min={1}
                            max={120}
                            disabled={Boolean(dobCalcEdit)}
                            value={dobCalcEdit ? String(dobCalcEdit.ageMonths) : editForm.ageMonths}
                            onChange={(e) => setEditForm((p) => ({ ...p, ageMonths: e.target.value }))}
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text disabled:opacity-60 tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-tz" className="text-xs font-medium text-navy-medium">Time Zone</label>
                          <select
                            id="edit-tz"
                            value={editForm.timezone}
                            onChange={(e) => setEditForm((p) => ({ ...p, timezone: e.target.value }))}
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                          >
                            {Array.from(new Set([editForm.timezone, ...COMMON_TIMEZONES].filter(Boolean))).map((tz) => (
                              <option key={tz} value={tz}>{tz}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="space-y-1">
                          <label htmlFor="edit-wake" className="text-xs font-medium text-navy-medium">Usual Wake Time</label>
                          <input
                            id="edit-wake"
                            type="time"
                            value={editForm.baselineWakeTime}
                            onChange={(e) => setEditForm((p) => ({ ...p, baselineWakeTime: e.target.value }))}
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-bed" className="text-xs font-medium text-navy-medium">Usual Bedtime</label>
                          <input
                            id="edit-bed"
                            type="time"
                            value={editForm.baselineBedtime}
                            onChange={(e) => setEditForm((p) => ({ ...p, baselineBedtime: e.target.value }))}
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-naps" className="text-xs font-medium text-navy-medium">Naps per Day</label>
                          <input
                            id="edit-naps"
                            type="number"
                            min={0}
                            max={5}
                            value={editForm.baselineNaps}
                            onChange={(e) => setEditForm((p) => ({ ...p, baselineNaps: e.target.value }))}
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-nap-dur" className="text-xs font-medium text-navy-medium">Typical Nap Duration (min)</label>
                          <input
                            id="edit-nap-dur"
                            type="number"
                            min={0}
                            max={360}
                            value={editForm.typicalNapDurationMinutes}
                            onChange={(e) => setEditForm((p) => ({ ...p, typicalNapDurationMinutes: e.target.value }))}
                            placeholder="e.g. 90"
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label htmlFor="edit-nap-sched" className="text-xs font-medium text-navy-medium">Nap Schedule Window</label>
                          <input
                            id="edit-nap-sched"
                            type="text"
                            maxLength={120}
                            value={editForm.napSchedule}
                            onChange={(e) => setEditForm((p) => ({ ...p, napSchedule: e.target.value }))}
                            placeholder="e.g. 12:30–14:00"
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-fall-asleep" className="text-xs font-medium text-navy-medium">How Child Usually Falls Asleep</label>
                          <input
                            id="edit-fall-asleep"
                            type="text"
                            maxLength={200}
                            value={editForm.fallingAsleepMethod}
                            onChange={(e) => setEditForm((p) => ({ ...p, fallingAsleepMethod: e.target.value }))}
                            placeholder="e.g. Crib with bedtime story & patting"
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-resettle" className="text-xs font-medium text-navy-medium">Night Resettling Method</label>
                          <input
                            id="edit-resettle"
                            type="text"
                            maxLength={200}
                            value={editForm.nightResettleMethod}
                            onChange={(e) => setEditForm((p) => ({ ...p, nightResettleMethod: e.target.value }))}
                            placeholder="e.g. Brief verbal check-in"
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-waking-freq" className="text-xs font-medium text-navy-medium">Night Waking Frequency</label>
                          <input
                            id="edit-waking-freq"
                            type="text"
                            maxLength={100}
                            value={editForm.nightWakingFrequency}
                            onChange={(e) => setEditForm((p) => ({ ...p, nightWakingFrequency: e.target.value }))}
                            placeholder="e.g. 1–2 times per night"
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-waking-dur" className="text-xs font-medium text-navy-medium">Typical Night Waking Duration</label>
                          <input
                            id="edit-waking-dur"
                            type="text"
                            maxLength={100}
                            value={editForm.typicalNightWakingDuration}
                            onChange={(e) => setEditForm((p) => ({ ...p, typicalNightWakingDuration: e.target.value }))}
                            placeholder="e.g. 15–20 minutes"
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-env" className="text-xs font-medium text-navy-medium">Sleep Environment</label>
                          <input
                            id="edit-env"
                            type="text"
                            maxLength={300}
                            value={editForm.sleepEnvironment}
                            onChange={(e) => setEditForm((p) => ({ ...p, sleepEnvironment: e.target.value }))}
                            placeholder="e.g. Dark bedroom, white noise, toddler bed"
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label htmlFor="edit-goal" className="text-xs font-medium text-navy-medium">Current Sleep Goal</label>
                          <input
                            id="edit-goal"
                            type="text"
                            maxLength={1000}
                            value={editForm.primaryChallenge}
                            onChange={(e) => setEditForm((p) => ({ ...p, primaryChallenge: e.target.value }))}
                            placeholder="e.g. Independent bedtime settling"
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="edit-style" className="text-xs font-medium text-navy-medium">Preferred Coaching Approach</label>
                          <select
                            id="edit-style"
                            value={editForm.preferredStyle}
                            onChange={(e) => setEditForm((p) => ({ ...p, preferredStyle: e.target.value }))}
                            className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                          >
                            <option value="Very low - I want the gentlest approach possible (No/Low Tears)">Gentle / Low Tears</option>
                            <option value="Medium - I can handle some crying but prefer a gentle approach">Balanced / Gradual Check-Ins</option>
                            <option value="High - I want the fastest results and can consistency handle crying">Structured / Fast Adjustment</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex justify-end gap-2">
                        {childSubView !== 'routine' && (
                          <button
                            type="button"
                            onClick={() => setEditingRoutine(false)}
                            className="px-4 py-2 text-xs font-medium text-navy-medium border border-sage-tint rounded-lg hover:bg-sage-tint"
                          >
                            Cancel
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={savingRoutine}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-navy-deep text-neutral-bg hover:bg-navy-medium disabled:opacity-60"
                        >
                          {savingRoutine && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          Save Routine Updates
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* OVERVIEW SUB-VIEW */}
                {childSubView === 'overview' && (
                  <>
                    <SleepTrendsPanel profile={activeProfile} logs={activeChildLogs} />

                    {/* Adaptive Coach Snapshot */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="bg-neutral-card rounded-2xl border border-sage-tint p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-semibold text-navy-deep flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-sage-base" />
                            Latest Sleep Progress Review
                          </h3>
                          <button
                            type="button"
                            onClick={() => setChildSubView('review')}
                            className="text-xs font-semibold text-navy-deep hover:underline"
                          >
                            {activeChildReviews.length > 0 ? 'Open Review' : 'Run Review'}
                          </button>
                        </div>
                        {activeChildReviews.length === 0 ? (
                          <p className="text-xs text-neutral-muted">
                            No saved progress review for {activeProfile.toddlerName} yet. Record 2+ days of sleep or daily check-ins, then click <strong>Review My Child&apos;s Sleep Progress</strong> for history-aware guidance.
                          </p>
                        ) : (
                          <div className="space-y-2 text-xs">
                            <div className="flex items-center justify-between text-neutral-muted">
                              <span className="font-semibold text-navy-medium uppercase">
                                Mode: {activeChildReviews[0].coachMode}
                              </span>
                              <span>
                                {formatFirestoreDate(activeChildReviews[0].createdAt, activeProfile.timezone)}
                              </span>
                            </div>
                            <p className="text-neutral-text leading-relaxed line-clamp-3">
                              {activeChildReviews[0].childContextSummary}
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="bg-neutral-card rounded-2xl border border-sage-tint p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-semibold text-navy-deep flex items-center gap-2">
                            <ListChecks className="w-4 h-4 text-sage-base" />
                            Active Recommendations ({openRecommendationsCount})
                          </h3>
                          <button
                            type="button"
                            onClick={() => setChildSubView('recommendations')}
                            className="text-xs font-semibold text-navy-deep hover:underline"
                          >
                            Manage
                          </button>
                        </div>
                        {openRecommendationsCount === 0 ? (
                          <p className="text-xs text-neutral-muted">
                            No active tracked recommendations right now. Suggestions from your next Sleep Progress Review appear here with outcome feedback buttons.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {activeChildRecommendations
                              .filter((r) => r.status !== 'completed' && r.status !== 'superseded')
                              .slice(0, 3)
                              .map((rec) => (
                                <div
                                  key={rec.id}
                                  className="p-2.5 rounded-xl bg-neutral-bg border border-sage-tint/60 text-xs flex items-center justify-between gap-2"
                                >
                                  <span className="font-medium text-navy-deep truncate">{rec.title}</span>
                                  <span className="text-[11px] text-neutral-muted capitalize whitespace-nowrap">
                                    {rec.status.replace(/_/g, ' ')}
                                  </span>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Two-column Subsection: Previous Assessments + Linked Plans */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="bg-neutral-card rounded-2xl border border-sage-tint p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-semibold text-navy-deep flex items-center gap-2">
                            <ClipboardList className="w-4 h-4 text-sage-base" />
                            Previous Assessments ({activeChildAssessments.length})
                          </h3>
                          <Link
                            to={`/?childId=${activeProfile.id}`}
                            className="text-xs font-semibold text-navy-medium hover:underline"
                          >
                            Re-assess
                          </Link>
                        </div>
                        {activeChildAssessments.length === 0 ? (
                          <p className="text-xs text-neutral-muted">
                            No saved assessment snapshots linked to {activeProfile.toddlerName} yet. Run an assessment using this profile to save your baseline history.
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {activeChildAssessments.slice(0, 5).map((assm) => (
                              <div key={assm.id} className="p-3 rounded-xl bg-neutral-bg border border-sage-tint/60 text-xs space-y-1">
                                <div className="flex items-center justify-between font-medium text-navy-deep">
                                  <span>{assm.source === 'initial_assessment' ? 'Initial Assessment' : 'Updated Assessment'}</span>
                                  <span className="text-neutral-muted">
                                    {formatFirestoreDate(assm.createdAt, activeProfile.timezone)}
                                  </span>
                                </div>
                                <p className="text-neutral-muted tabular-nums">
                                  Wake {assm.wakeTime || '—'} · Bed {assm.bedtime || '—'} · Naps {assm.naps} · Wakings {assm.nightWakings}/night
                                </p>
                                {assm.problem && (
                                  <p className="text-neutral-text line-clamp-2">{assm.problem}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="bg-neutral-card rounded-2xl border border-sage-tint p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-semibold text-navy-deep flex items-center gap-2">
                            <FileText className="w-4 h-4 text-sage-base" />
                            {activeProfile.toddlerName}&apos;s Sleep Plans ({activeChildPlans.length})
                          </h3>
                          <button
                            type="button"
                            onClick={() => setChildSubView('plans')}
                            className="text-xs font-semibold text-navy-medium hover:underline"
                          >
                            View Child Plans
                          </button>
                        </div>
                        {activeChildPlans.length === 0 ? (
                          <p className="text-xs text-neutral-muted">
                            No plans linked to {activeProfile.toddlerName} yet. Generate an updated assessment or link an unattached legacy plan from My Sleep Plans.
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {activeChildPlans.slice(0, 5).map((plan) => (
                              <div key={plan.id} className="p-3 rounded-xl bg-neutral-bg border border-sage-tint/60 flex items-center justify-between gap-3 text-xs">
                                <div>
                                  <div className="font-semibold text-navy-deep">
                                    {plan.mode === 'adaptive_checkin' ? 'Adaptive Adjustment' : 'Baseline Sleep Plan'}
                                    {plan.planVersion ? ` · v${plan.planVersion}` : ''}
                                  </div>
                                  <div className="text-neutral-muted">
                                    {formatFirestoreDate(plan.createdAt, activeProfile.timezone)}
                                  </div>
                                </div>
                                <Link
                                  to={`/plan/${plan.id}`}
                                  className="inline-flex items-center gap-1 font-semibold text-navy-deep hover:underline whitespace-nowrap"
                                >
                                  Open <ArrowRight className="w-3.5 h-3.5" />
                                </Link>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}

                {/* DAILY CHECK-INS SUB-VIEW */}
                {childSubView === 'checkin' && (
                  <div className="space-y-6">
                    <DailyCheckInCard
                      key={activeProfile.id}
                      userId={user!.uid}
                      profile={activeProfile}
                      onSaved={refreshActiveLogs}
                      onOpenProgressReview={() => setChildSubView('review')}
                    />

                    <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-semibold text-navy-deep">
                          Recent Check-In Observations
                        </h3>
                        <button
                          type="button"
                          onClick={() => setChildSubView('history')}
                          className="text-xs font-semibold text-navy-medium hover:underline"
                        >
                          Open Full Sleep Log Editor
                        </button>
                      </div>
                      {activeChildLogs.filter((l) => l.fallingAsleepBehavior || l.followedRoutine || l.parentFeeling || l.notableChanges || l.parentNotes).length === 0 ? (
                        <p className="text-xs text-neutral-muted">
                          No check-in observations logged for {activeProfile.toddlerName} yet. Submit the quick form above to capture today&apos;s sleep notes.
                        </p>
                      ) : (
                        <div className="divide-y divide-sage-tint/60">
                          {activeChildLogs
                            .filter((l) => l.fallingAsleepBehavior || l.followedRoutine || l.parentFeeling || l.notableChanges || l.parentNotes)
                            .slice(0, 7)
                            .map((entry) => (
                              <div key={entry.id} className="py-3 first:pt-0 last:pb-0 text-xs space-y-1">
                                <div className="flex flex-wrap items-center justify-between gap-2 font-medium text-navy-deep">
                                  <span className="tabular-nums">{entry.date}</span>
                                  <span className="text-neutral-muted">
                                    {entry.followedRoutine ? `Routine: ${entry.followedRoutine}` : ''}
                                    {entry.parentFeeling ? ` · Feeling: ${entry.parentFeeling}` : ''}
                                  </span>
                                </div>
                                <div className="text-neutral-text">
                                  {[
                                    entry.fallingAsleepBehavior,
                                    typeof entry.nightWakingsCount === 'number'
                                      ? `${entry.nightWakingsCount} night waking(s)`
                                      : null,
                                    entry.resettledWith ? `Resettled: ${entry.resettledWith}` : null,
                                    entry.notableChanges,
                                    entry.parentNotes,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* SLEEP PROGRESS REVIEW SUB-VIEW */}
                {childSubView === 'review' && (
                  <div className="space-y-6">
                    <SleepProgressReviewPanel
                      key={activeProfile.id}
                      userId={user!.uid}
                      profile={activeProfile}
                      logs={activeChildLogs}
                      loadingLogs={loadingLogs || !logsBelongToActiveProfile}
                      hasMoreLogs={hasMoreLogs}
                      assessments={activeChildAssessments}
                      plans={activeChildPlans}
                      recommendations={activeChildRecommendations}
                      reviews={activeChildReviews}
                      onReviewSaved={handleReviewSaved}
                      onRecommendationUpdated={handleRecommendationUpdated}
                      onOpenDailyCheckIn={() => setChildSubView('checkin')}
                    />

                    {/* Quick Adaptive Sleep Check-In Markdown Plan */}
                    <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-4">
                      <div>
                        <h3 className="text-base font-semibold text-navy-deep flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-sage-base" />
                          Generate Printable 4-Day Adaptive Adjustment Plan
                        </h3>
                        <p className="text-xs text-neutral-muted mt-0.5">
                          Creates a standalone printable &amp; shareable adjustment plan combining up to {Math.min(activeChildLogs.length, 14)} logged day(s) for {activeProfile.toddlerName}.
                        </p>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-3">
                        <input
                          type="text"
                          maxLength={500}
                          value={parentFocus}
                          onChange={(e) => setParentFocus(e.target.value)}
                          placeholder="Optional focus: e.g. 5:30 AM wake-ups or skipped naps"
                          aria-label="Adaptive check-in focus"
                          className="flex-1 px-3.5 py-2.5 text-sm border rounded-xl bg-neutral-bg border-sage-light text-neutral-text"
                        />
                        <button
                          type="button"
                          disabled={
                            generatingAdaptive ||
                            loadingLogs ||
                            !logsBelongToActiveProfile ||
                            activeChildLogs.length === 0
                          }
                          onClick={handleRunAdaptiveCheckIn}
                          className="px-5 py-2.5 rounded-xl border border-navy-deep text-navy-deep hover:bg-sage-tint/40 text-sm font-medium transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          {generatingAdaptive && <Loader2 className="w-4 h-4 animate-spin" />}
                          {generatingAdaptive ? 'Generating Plan...' : 'Save Printable Adaptive Plan'}
                        </button>
                      </div>

                      {adaptiveError && (
                        <div className="p-3 rounded-lg bg-cream-base border border-amber-base/40 text-xs text-navy-deep flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 text-amber-base shrink-0" />
                          <span>{adaptiveError}</span>
                        </div>
                      )}

                      {adaptiveResult && (
                        containsUnsafeSleepAdvice(adaptiveResult) ? (
                          <div className="p-4 rounded-xl border border-amber-base bg-cream-base text-xs text-navy-deep space-y-1.5">
                            <div className="font-semibold">Important Pediatric Safety Notice</div>
                            <p>
                              This generated adjustment did not pass our pediatric safety check and has been withheld. Please consult your pediatrician if health or feeding concerns are present, or try regenerating.
                            </p>
                          </div>
                        ) : isLevel1EscalationNotice(adaptiveResult) ? (
                          <div className="p-5 rounded-xl border border-amber-base bg-cream-base text-navy-deep space-y-3">
                            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-base">
                              <AlertCircle className="w-4 h-4 shrink-0" />
                              Pediatric Safety Notice — Not Saved as a Sleep Plan
                            </div>
                            <div className="markdown-body text-sm">
                              <ReactMarkdown remarkPlugins={[remarkGfm]}>{adaptiveResult}</ReactMarkdown>
                            </div>
                          </div>
                        ) : (
                          <div className="pt-4 border-t border-sage-tint space-y-4">
                            <div className="markdown-body text-sm">
                              <ReactMarkdown remarkPlugins={[remarkGfm]}>{adaptiveResult}</ReactMarkdown>
                            </div>
                            {adaptivePlanId && (
                              <div className="flex items-center justify-between pt-3 border-t border-sage-tint/60 text-xs">
                                <span className="text-sage-base font-medium flex items-center gap-1.5">
                                  <CheckCircle2 className="w-4 h-4" />
                                  Saved to {activeProfile.toddlerName}&apos;s Plan History
                                </span>
                                <Link
                                  to={`/plan/${adaptivePlanId}`}
                                  className="font-semibold text-navy-deep hover:underline inline-flex items-center gap-1"
                                >
                                  Open Printable &amp; Shareable View
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </Link>
                              </div>
                            )}
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}

                {/* RECOMMENDATIONS SUB-VIEW */}
                {childSubView === 'recommendations' && (
                  <RecommendationsPanel
                    key={activeProfile.id}
                    toddlerName={activeProfile.toddlerName}
                    timezone={activeProfile.timezone}
                    recommendations={activeChildRecommendations}
                    onUpdated={handleRecommendationUpdated}
                    onRequestReview={() => setChildSubView('review')}
                  />
                )}

                {/* CHILD PLANS SUB-VIEW */}
                {childSubView === 'plans' && (
                  <div className="space-y-6">
                    <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h3 className="text-lg font-semibold text-navy-deep">
                            {activeProfile.toddlerName}&apos;s Saved Sleep Plans ({activeChildPlans.length})
                          </h3>
                          <p className="text-xs text-neutral-muted">
                            Previous sleep plans are preserved untouched so you can compare progress over time.
                          </p>
                        </div>
                        <Link
                          to={`/?childId=${activeProfile.id}`}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-deep text-neutral-bg text-xs font-medium hover:bg-navy-medium whitespace-nowrap shrink-0"
                        >
                          Generate New Reassessment Plan
                        </Link>
                      </div>

                      {activeChildPlans.length === 0 ? (
                        <p className="text-xs text-neutral-muted">
                          No saved plans linked to {activeProfile.toddlerName} yet. Visit <strong>My Sleep Plans</strong> in the top bar to link an older unattached plan or run a fresh assessment.
                        </p>
                      ) : (
                        <div className="divide-y divide-sage-tint/60">
                          {activeChildPlans.map((plan) => (
                            <div
                              key={plan.id}
                              className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4 text-xs"
                            >
                              <div>
                                <div className="font-semibold text-navy-deep text-sm">
                                  {plan.mode === 'adaptive_checkin'
                                    ? 'Adaptive Adjustment Plan'
                                    : 'Baseline Sleep Plan'}
                                  {plan.planVersion ? ` · v${plan.planVersion}` : ''}
                                </div>
                                <div className="text-neutral-muted">
                                  Created {formatFirestoreDate(plan.createdAt, activeProfile.timezone)}
                                </div>
                              </div>
                              <Link
                                to={`/plan/${plan.id}`}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sage-tint font-semibold text-navy-deep hover:bg-sage-tint whitespace-nowrap shrink-0"
                              >
                                Open Plan <ArrowRight className="w-3.5 h-3.5" />
                              </Link>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* ==================== TAB 2: MY CHILDREN ==================== */}
        {activeTab === 'children' && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-sage-tint pb-5">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold font-playfair text-navy-deep">My Children</h1>
                <p className="text-xs sm:text-sm text-neutral-muted mt-1">
                  Manage Living Sleep Profiles for each child, switch active records, or archive older profiles.
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <label className="inline-flex items-center gap-2 text-xs text-neutral-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showArchivedChildren}
                    onChange={(e) => setShowArchivedChildren(e.target.checked)}
                    className="rounded border-sage-light text-sage-base"
                  />
                  Show archived
                </label>
                <button
                  type="button"
                  onClick={() => setShowNewProfileForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-xl bg-navy-deep text-neutral-bg hover:bg-navy-medium"
                >
                  <Plus className="w-4 h-4" />
                  {showNewProfileForm ? 'Close Form' : 'Add Child Profile'}
                </button>
              </div>
            </div>

            {/* Add New Child Profile Form */}
            {(showNewProfileForm || profiles.length === 0) && (
              <form
                onSubmit={handleCreateProfile}
                className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-5"
              >
                <div>
                  <h2 className="text-lg font-semibold text-navy-deep">
                    {profiles.length === 0 ? 'Create Your First Child Profile' : 'Add Child Profile'}
                  </h2>
                  <p className="text-xs text-neutral-muted mt-1">
                    Only name/nickname and age (or date of birth) are required. Optional sleep details can be filled now or updated anytime.
                  </p>
                </div>

                {profileFormError && (
                  <div className="p-3 rounded-lg bg-cream-base border border-amber-base/40 text-xs text-navy-deep flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-base shrink-0" />
                    <span>{profileFormError}</span>
                  </div>
                )}

                {dobCalcNew?.notice && (
                  <div className="p-3 rounded-lg bg-cream-base border border-amber-base/40 text-xs text-navy-deep">
                    {dobCalcNew.notice}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  <div className="space-y-1">
                    <label htmlFor="new-child-name" className="text-xs font-medium text-navy-medium">
                      Child Name / Nickname *
                    </label>
                    <input
                      id="new-child-name"
                      type="text"
                      required
                      maxLength={100}
                      value={newProfile.toddlerName}
                      onChange={(e) => setNewProfile((p) => ({ ...p, toddlerName: e.target.value }))}
                      placeholder="e.g. Maya"
                      className="w-full px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="new-child-dob" className="text-xs font-medium text-navy-medium">
                      Date of Birth (Opt.)
                    </label>
                    <input
                      id="new-child-dob"
                      type="date"
                      value={newProfile.dateOfBirth}
                      onChange={(e) => {
                        const dob = e.target.value;
                        const calc = calculateAgeMonthsFromDob(
                          dob,
                          undefined,
                          newProfile.timezone || account?.timezone
                        );
                        setNewProfile((p) => ({
                          ...p,
                          dateOfBirth: dob,
                          ...(calc ? { ageMonths: String(calc.ageMonths) } : {}),
                        }));
                      }}
                      className="w-full px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="new-child-age" className="text-xs font-medium text-navy-medium">
                      Age (months) *
                    </label>
                    <input
                      id="new-child-age"
                      type="number"
                      required
                      min={1}
                      max={120}
                      disabled={Boolean(dobCalcNew)}
                      value={dobCalcNew ? String(dobCalcNew.ageMonths) : newProfile.ageMonths}
                      onChange={(e) => setNewProfile((p) => ({ ...p, ageMonths: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text disabled:opacity-60 tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="new-child-gender" className="text-xs font-medium text-navy-medium">
                      Pronouns
                    </label>
                    <select
                      id="new-child-gender"
                      value={newProfile.gender}
                      onChange={(e) =>
                        setNewProfile((p) => ({ ...p, gender: e.target.value as 'boy' | 'girl' | 'neutral' }))
                      }
                      className="w-full px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                    >
                      <option value="boy">Boy (he/him)</option>
                      <option value="girl">Girl (she/her)</option>
                      <option value="neutral">Neutral (they/them)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="new-child-tz" className="text-xs font-medium text-navy-medium">
                      Time Zone
                    </label>
                    <select
                      id="new-child-tz"
                      value={newProfile.timezone}
                      onChange={(e) => setNewProfile((p) => ({ ...p, timezone: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                    >
                      {Array.from(new Set([newProfile.timezone, ...COMMON_TIMEZONES].filter(Boolean))).map((tz) => (
                        <option key={tz} value={tz}>{tz}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-1">
                    <label htmlFor="new-wake" className="text-xs font-medium text-navy-medium">Usual Wake Time (Opt.)</label>
                    <input
                      id="new-wake"
                      type="time"
                      value={newProfile.baselineWakeTime}
                      onChange={(e) => setNewProfile((p) => ({ ...p, baselineWakeTime: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="new-bed" className="text-xs font-medium text-navy-medium">Usual Bedtime (Opt.)</label>
                    <input
                      id="new-bed"
                      type="time"
                      value={newProfile.baselineBedtime}
                      onChange={(e) => setNewProfile((p) => ({ ...p, baselineBedtime: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="new-naps" className="text-xs font-medium text-navy-medium">Naps / Day (Opt.)</label>
                    <input
                      id="new-naps"
                      type="number"
                      min={0}
                      max={5}
                      value={newProfile.baselineNaps}
                      onChange={(e) => setNewProfile((p) => ({ ...p, baselineNaps: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="new-env" className="text-xs font-medium text-navy-medium">Sleep Environment (Opt.)</label>
                    <input
                      id="new-env"
                      type="text"
                      maxLength={300}
                      value={newProfile.sleepEnvironment}
                      onChange={(e) => setNewProfile((p) => ({ ...p, sleepEnvironment: e.target.value }))}
                      placeholder="e.g. Crib, blackout blinds"
                      className="w-full px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label htmlFor="new-challenge" className="text-xs font-medium text-navy-medium">Current Sleep Goals (Opt.)</label>
                    <input
                      id="new-challenge"
                      type="text"
                      maxLength={500}
                      value={newProfile.primaryChallenge}
                      onChange={(e) => setNewProfile((p) => ({ ...p, primaryChallenge: e.target.value }))}
                      placeholder="e.g. Reduce early 5 AM waking"
                      className="w-full px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="new-style" className="text-xs font-medium text-navy-medium">Preferred Approach</label>
                    <select
                      id="new-style"
                      value={newProfile.preferredStyle}
                      onChange={(e) => setNewProfile((p) => ({ ...p, preferredStyle: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                    >
                      <option value="Very low - I want the gentlest approach possible (No/Low Tears)">Gentle / Low Tears</option>
                      <option value="Medium - I can handle some crying but prefer a gentle approach">Balanced / Gradual Check-Ins</option>
                      <option value="High - I want the fastest results and can consistency handle crying">Structured / Fast Adjustment</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-3">
                  {profiles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowNewProfileForm(false)}
                      className="px-4 py-2 text-sm font-medium text-navy-medium border border-sage-tint rounded-lg hover:bg-sage-tint"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={creatingProfile}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-xl bg-navy-deep text-neutral-bg hover:bg-navy-medium disabled:opacity-60"
                  >
                    {creatingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                    Save Child Profile
                  </button>
                </div>
              </form>
            )}

            {/* Child Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {visibleChildren.map((child) => {
                const isSelected = child.id === activeProfileId;
                const isArchived = child.status === 'archived';
                const linkedCount = plans.filter((p) => p.profileId === child.id).length;
                return (
                  <div
                    key={child.id}
                    className={`bg-neutral-card rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                      isSelected ? 'border-navy-deep shadow-sm' : 'border-sage-tint'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-lg font-bold font-playfair text-navy-deep capitalize">
                            {child.toddlerName}
                          </h3>
                          <p className="text-xs text-neutral-muted">
                            {child.ageMonths} months · {child.gender}
                            {child.dateOfBirth ? ` · DOB ${child.dateOfBirth}` : ''}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                            isArchived
                              ? 'bg-cream-base text-amber-base'
                              : 'bg-sage-tint text-navy-deep'
                          }`}
                        >
                          {isArchived ? 'Archived' : 'Active'}
                        </span>
                      </div>

                      <div className="text-xs text-neutral-muted space-y-1 pt-1">
                        <div>
                          Routine: Wake <span className="tabular-nums font-medium text-navy-deep">{child.baselineWakeTime || '—'}</span>{' '}
                          · Bed <span className="tabular-nums font-medium text-navy-deep">{child.baselineBedtime || '—'}</span>
                        </div>
                        <div>Saved plans: {linkedCount} · TZ: {child.timezone || 'UTC'}</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-sage-tint/60 text-xs">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openChildWorkspace('overview', child.id || undefined)}
                          className="px-3 py-1.5 rounded-lg bg-navy-deep text-neutral-bg font-medium hover:bg-navy-medium"
                        >
                          Open Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => openChildWorkspace('history', child.id || undefined)}
                          className="px-3 py-1.5 rounded-lg border border-sage-tint text-navy-deep font-medium hover:bg-sage-tint"
                        >
                          Sleep History
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleArchive(child)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-neutral-muted hover:text-navy-deep hover:bg-sage-tint/60"
                        title={isArchived ? 'Restore child profile' : 'Archive child profile'}
                      >
                        {isArchived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                        {isArchived ? 'Restore' : 'Archive'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ==================== SUB-VIEW: SLEEP HISTORY (inside Child Workspace) ==================== */}
        {activeTab === 'overview' && childSubView === 'history' && activeProfile && (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left 7 cols: Trends + History Table */}
                <div className="lg:col-span-7 space-y-6">
                  <SleepTrendsPanel profile={activeProfile} logs={activeChildLogs} />

                  <div className="bg-neutral-card rounded-2xl border border-sage-tint overflow-hidden">
                    <div className="px-6 py-4 border-b border-sage-tint flex items-center justify-between">
                      <h3 className="text-base font-semibold text-navy-deep flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-sage-base" />
                        Daily Sleep Records ({activeChildLogs.length})
                      </h3>
                      <span className="text-[11px] text-neutral-muted">
                        TZ: {activeProfile.timezone || account?.timezone || 'UTC'}
                      </span>
                    </div>

                    {loadingLogs ? (
                      <div className="p-8 flex justify-center">
                        <Loader2 className="w-6 h-6 animate-spin text-sage-base" />
                      </div>
                    ) : activeChildLogs.length === 0 ? (
                      <div className="p-8 text-center text-sm text-neutral-muted">
                        No sleep records logged for {activeProfile.toddlerName} yet. Use the form on the right to record today or a past day.
                      </div>
                    ) : (
                      <div className="divide-y divide-sage-tint/60">
                        {activeChildLogs.map((entry) => (
                          <div key={entry.id} className="p-4 hover:bg-neutral-bg/50 transition-colors space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-sm text-navy-deep tabular-nums">
                                  {entry.date}
                                </span>
                                {entry.isEstimated && (
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-cream-base text-amber-base font-medium">
                                    Estimated
                                  </span>
                                )}
                                {entry.napSkipped && (
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-sage-tint text-navy-medium font-medium">
                                    Nap Skipped
                                  </span>
                                )}
                                {entry.followedRoutine && (
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-neutral-bg border border-sage-tint text-neutral-muted">
                                    Routine: {entry.followedRoutine}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditLog(entry)}
                                  className="p-1.5 text-neutral-muted hover:text-navy-deep transition-colors"
                                  title="Edit sleep record"
                                  aria-label={`Edit sleep record for ${entry.date}`}
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLog(entry.id)}
                                  className="p-1.5 text-neutral-muted hover:text-amber-base transition-colors"
                                  title="Delete sleep record"
                                  aria-label={`Delete sleep record for ${entry.date}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="text-xs text-neutral-text flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                              <span>Wake: <strong>{entry.wakeTime || '—'}</strong></span>
                              <span>Bed: <strong>{entry.bedtime || '—'}</strong>{entry.fellAsleepTime ? ` (asleep ${entry.fellAsleepTime})` : ''}</span>
                              <span>
                                Nap:{' '}
                                <strong>
                                  {entry.napSkipped
                                    ? 'Skipped'
                                    : entry.napStart && entry.napEnd
                                      ? `${entry.napStart}–${entry.napEnd}`
                                      : entry.napDurationMinutes
                                        ? `${entry.napDurationMinutes}m`
                                        : '—'}
                                </strong>
                              </span>
                              <span>
                                Wakings: <strong>{typeof entry.nightWakingsCount === 'number' ? entry.nightWakingsCount : '—'}</strong>
                                {typeof entry.nightWakingDurationMinutes === 'number'
                                  ? ` (${entry.nightWakingDurationMinutes}m)`
                                  : ''}
                              </span>
                            </div>

                            {(entry.resistedBedtime || entry.wokeCrying || entry.requiredComfort || entry.fallingAsleepBehavior || entry.parentNotes || entry.notableChanges) && (
                              <div className="text-xs text-neutral-muted space-y-0.5">
                                {(entry.resistedBedtime || entry.wokeCrying || entry.requiredComfort) && (
                                  <div>
                                    Behaviour:{' '}
                                    {[
                                      entry.resistedBedtime && 'Resisted bedtime',
                                      entry.wokeCrying && 'Woke crying',
                                      entry.requiredComfort && 'Required comfort',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                )}
                                {(entry.fallingAsleepBehavior || entry.notableChanges || entry.parentNotes) && (
                                  <div>
                                    {[entry.fallingAsleepBehavior, entry.notableChanges, entry.resettledWith, entry.parentNotes]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                        {hasMoreLogs && (
                          <div className="p-4 flex justify-center bg-neutral-bg/30">
                            <button
                              type="button"
                              onClick={handleLoadOlderLogs}
                              disabled={loadingOlderLogs}
                              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-sage-tint bg-neutral-card text-navy-deep hover:bg-sage-tint disabled:opacity-60 transition-colors"
                            >
                              {loadingOlderLogs && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              {loadingOlderLogs ? 'Loading older records...' : 'Load Older Sleep Records'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right 5 cols: Comprehensive Add/Edit Daily Sleep Record Form */}
                <div className="lg:col-span-5 bg-neutral-card rounded-2xl border border-sage-tint p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-navy-deep flex items-center gap-2">
                        <Clock className="w-4 h-4 text-sage-base" />
                        {editingLogId ? `Edit Record (${logForm.date})` : 'Log Daily Sleep'}
                      </h3>
                      <p className="text-xs text-neutral-muted mt-0.5">
                        Skip any unknown fields. One record per date for {activeProfile.toddlerName}.
                      </p>
                    </div>
                    {editingLogId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLogId(null);
                          setLogForm(createEmptyLogForm(activeProfile.timezone || account?.timezone));
                          setLogStatus(null);
                        }}
                        className="text-xs text-navy-medium hover:underline flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleSaveSleepLog} className="space-y-4">
                    {/* Night Sleep */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold text-navy-deep uppercase tracking-wide">
                        Night Sleep
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label htmlFor="log-date" className="text-xs font-medium text-navy-medium">Date *</label>
                          <input
                            id="log-date"
                            type="date"
                            required
                            value={logForm.date}
                            onChange={(e) => setLogForm((p) => ({ ...p, date: e.target.value }))}
                            className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="log-wake" className="text-xs font-medium text-navy-medium">Morning Wake</label>
                          <input
                            id="log-wake"
                            type="time"
                            value={logForm.wakeTime}
                            onChange={(e) => setLogForm((p) => ({ ...p, wakeTime: e.target.value }))}
                            className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="log-bed" className="text-xs font-medium text-navy-medium">Bedtime</label>
                          <input
                            id="log-bed"
                            type="time"
                            value={logForm.bedtime}
                            onChange={(e) => setLogForm((p) => ({ ...p, bedtime: e.target.value }))}
                            className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="log-asleep" className="text-xs font-medium text-navy-medium">Fell Asleep (Approx.)</label>
                          <input
                            id="log-asleep"
                            type="time"
                            value={logForm.fellAsleepTime}
                            onChange={(e) => setLogForm((p) => ({ ...p, fellAsleepTime: e.target.value }))}
                            className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="log-wakings" className="text-xs font-medium text-navy-medium">Night Wakings (0–15)</label>
                          <input
                            id="log-wakings"
                            type="number"
                            min={0}
                            max={15}
                            value={logForm.nightWakingsCount}
                            onChange={(e) => setLogForm((p) => ({ ...p, nightWakingsCount: e.target.value }))}
                            placeholder="Opt."
                            className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="log-waking-dur" className="text-xs font-medium text-navy-medium">Waking Total (min)</label>
                          <input
                            id="log-waking-dur"
                            type="number"
                            min={0}
                            max={600}
                            value={logForm.nightWakingDurationMinutes}
                            onChange={(e) => setLogForm((p) => ({ ...p, nightWakingDurationMinutes: e.target.value }))}
                            placeholder="Opt."
                            className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="log-assist" className="text-xs font-medium text-navy-medium">Needed parent help to resettle?</label>
                        <select
                          id="log-assist"
                          value={logForm.neededParentAssistance}
                          onChange={(e) => setLogForm((p) => ({ ...p, neededParentAssistance: e.target.value as any }))}
                          className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                        >
                          <option value="">Skip / Unknown</option>
                          <option value="yes">Yes</option>
                          <option value="no">No — resettled independently</option>
                          <option value="unsure">Unsure</option>
                        </select>
                      </div>
                    </div>

                    {/* Naps */}
                    <div className="space-y-2.5 pt-3 border-t border-sage-tint/60">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-navy-deep uppercase tracking-wide">Naps</span>
                        <label className="inline-flex items-center gap-1.5 text-xs text-navy-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={logForm.napSkipped}
                            onChange={(e) =>
                              setLogForm((p) => ({
                                ...p,
                                napSkipped: e.target.checked,
                                ...(e.target.checked
                                  ? { napStart: '', napEnd: '', napDurationMinutes: '0', napCount: '0' }
                                  : {
                                      napDurationMinutes:
                                        p.napDurationMinutes === '0' ? '' : p.napDurationMinutes,
                                      napCount: p.napCount === '0' ? '' : p.napCount,
                                    }),
                              }))
                            }
                            className="rounded border-sage-light text-sage-base"
                          />
                          Nap skipped today
                        </label>
                      </div>
                      {!logForm.napSkipped && (
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label htmlFor="log-nap-start" className="text-xs font-medium text-navy-medium">Nap Start</label>
                            <input
                              id="log-nap-start"
                              type="time"
                              value={logForm.napStart}
                              onChange={(e) => setLogForm((p) => ({ ...p, napStart: e.target.value }))}
                              className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                            />
                          </div>
                          <div className="space-y-1">
                            <label htmlFor="log-nap-end" className="text-xs font-medium text-navy-medium">Nap End</label>
                            <input
                              id="log-nap-end"
                              type="time"
                              value={logForm.napEnd}
                              onChange={(e) => setLogForm((p) => ({ ...p, napEnd: e.target.value }))}
                              className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                            />
                          </div>
                          <div className="space-y-1">
                            <label htmlFor="log-nap-count" className="text-xs font-medium text-navy-medium">Number of Naps</label>
                            <input
                              id="log-nap-count"
                              type="number"
                              min={0}
                              max={5}
                              value={logForm.napCount}
                              onChange={(e) => setLogForm((p) => ({ ...p, napCount: e.target.value }))}
                              placeholder="Opt."
                              className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                            />
                          </div>
                          <div className="space-y-1">
                            <label htmlFor="log-nap-dur" className="text-xs font-medium text-navy-medium">Total Nap (min)</label>
                            <input
                              id="log-nap-dur"
                              type="number"
                              min={0}
                              max={360}
                              value={logForm.napDurationMinutes}
                              onChange={(e) => setLogForm((p) => ({ ...p, napDurationMinutes: e.target.value }))}
                              placeholder="Auto if times set"
                              className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Sleep Behaviour */}
                    <div className="space-y-2.5 pt-3 border-t border-sage-tint/60">
                      <div className="text-xs font-semibold text-navy-deep uppercase tracking-wide">
                        Sleep Behaviour
                      </div>
                      <div className="flex flex-wrap gap-3 text-xs text-navy-medium">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={logForm.resistedBedtime}
                            onChange={(e) => setLogForm((p) => ({ ...p, resistedBedtime: e.target.checked }))}
                            className="rounded border-sage-light text-sage-base"
                          />
                          Resisted bedtime
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={logForm.wokeCrying}
                            onChange={(e) => setLogForm((p) => ({ ...p, wokeCrying: e.target.checked }))}
                            className="rounded border-sage-light text-sage-base"
                          />
                          Woke crying
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={logForm.requiredComfort}
                            onChange={(e) => setLogForm((p) => ({ ...p, requiredComfort: e.target.checked }))}
                            className="rounded border-sage-light text-sage-base"
                          />
                          Required comfort
                        </label>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          maxLength={200}
                          value={logForm.fallingAsleepBehavior}
                          onChange={(e) => setLogForm((p) => ({ ...p, fallingAsleepBehavior: e.target.value }))}
                          placeholder="How child fell asleep (opt.)"
                          className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                        />
                        <input
                          type="text"
                          maxLength={300}
                          value={logForm.notableChanges}
                          onChange={(e) => setLogForm((p) => ({ ...p, notableChanges: e.target.value }))}
                          placeholder="Notable changes (teething, travel)"
                          className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                        />
                      </div>
                    </div>

                    {/* Parent Observations */}
                    <div className="space-y-2.5 pt-3 border-t border-sage-tint/60">
                      <div className="text-xs font-semibold text-navy-deep uppercase tracking-wide">
                        Parent Observations
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <select
                          aria-label="How parent feels about today's sleep"
                          value={logForm.parentFeeling}
                          onChange={(e) => setLogForm((p) => ({ ...p, parentFeeling: e.target.value as any }))}
                          className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                        >
                          <option value="">How you feel (Opt.)</option>
                          <option value="calm">Calm</option>
                          <option value="hopeful">Hopeful</option>
                          <option value="tired">Tired</option>
                          <option value="stressed">Stressed</option>
                          <option value="overwhelmed">Overwhelmed</option>
                        </select>
                        <select
                          aria-label="Followed planned sleep routine"
                          value={logForm.followedRoutine}
                          onChange={(e) => setLogForm((p) => ({ ...p, followedRoutine: e.target.value as any }))}
                          className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                        >
                          <option value="">Followed routine? (Opt.)</option>
                          <option value="yes">Yes — full routine</option>
                          <option value="mostly">Mostly</option>
                          <option value="no">No — off schedule</option>
                        </select>
                      </div>

                      <textarea
                        rows={2}
                        maxLength={500}
                        value={logForm.parentNotes}
                        onChange={(e) => setLogForm((p) => ({ ...p, parentNotes: e.target.value }))}
                        placeholder="Optional parent notes..."
                        className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text resize-none"
                      />

                      <label className="inline-flex items-center gap-2 text-xs text-neutral-muted cursor-pointer">
                        <input
                          type="checkbox"
                          checked={logForm.isEstimated}
                          onChange={(e) => setLogForm((p) => ({ ...p, isEstimated: e.target.checked }))}
                          className="rounded border-sage-light text-sage-base"
                        />
                        Mark times in this record as approximate estimates
                      </label>
                    </div>

                    {logStatus && (
                      <div
                        className={`p-3 rounded-lg text-xs space-y-1.5 ${
                          logStatus.type === 'ok'
                            ? 'bg-sage-tint/40 text-navy-deep'
                            : 'bg-cream-base border border-amber-base/40 text-navy-deep'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {logStatus.type === 'ok' ? (
                            <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0" />
                          ) : (
                            <AlertCircle className="w-4 h-4 text-amber-base shrink-0" />
                          )}
                          <span>{logStatus.msg}</span>
                        </div>
                        {logStatus.duplicateDate && (
                          <button
                            type="button"
                            onClick={handleLoadDuplicateDateIntoEditor}
                            className="underline font-semibold text-navy-deep block"
                          >
                            Load {logStatus.duplicateDate} record into editor instead
                          </button>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={savingLog}
                      className="w-full py-2.5 px-4 rounded-xl bg-navy-deep text-neutral-bg text-sm font-medium hover:bg-navy-medium transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                    >
                      {savingLog && <Loader2 className="w-4 h-4 animate-spin" />}
                      {savingLog
                        ? 'Saving...'
                        : editingLogId
                          ? 'Update Sleep Record'
                          : 'Save Daily Sleep Record'}
                    </button>
                  </form>
                </div>
              </div>
          </>
        )}

        {/* ==================== TAB 4: MY SLEEP PLANS ==================== */}
        {activeTab === 'plans' && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-sage-tint pb-5">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold font-playfair text-navy-deep">
                  My Sleep Plans
                </h1>
                <p className="text-xs sm:text-sm text-neutral-muted mt-1">
                  Review saved baseline plans and adaptive adjustments, or manually link legacy unattached plans to a child profile.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  aria-label="Filter plans by child"
                  value={planFilterChildId}
                  onChange={(e) => setPlanFilterChildId(e.target.value)}
                  className="px-3 py-2 text-xs border rounded-lg bg-neutral-card border-sage-tint text-neutral-text"
                >
                  <option value="all">All Children ({plans.length})</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.toddlerName} ({plans.filter((pl) => pl.profileId === p.id).length})
                    </option>
                  ))}
                  <option value="unlinked">
                    Unlinked Legacy Plans ({plans.filter((pl) => !pl.profileId).length})
                  </option>
                </select>
                <Link
                  to="/"
                  className="px-4 py-2 text-xs sm:text-sm font-medium rounded-xl bg-navy-deep text-neutral-bg hover:bg-navy-medium whitespace-nowrap"
                >
                  Create New Plan
                </Link>
              </div>
            </div>

            {filteredPlans.length === 0 ? (
              <div className="bg-neutral-card rounded-2xl p-10 text-center border border-sage-tint space-y-3">
                <FileText className="w-10 h-10 text-sage-base mx-auto" />
                <h2 className="text-lg font-semibold text-navy-deep">No plans match this filter</h2>
                <p className="text-sm text-neutral-muted max-w-md mx-auto">
                  Complete the sleep assessment or generate an adaptive adjustment inside a child profile.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredPlans.map((plan) => {
                  const dateStr = formatFirestoreDate(plan.createdAt, account?.timezone);
                  const linkedChild = profiles.find((pr) => pr.id === plan.profileId);

                  return (
                    <div
                      key={plan.id}
                      className="bg-neutral-card rounded-2xl border border-sage-tint p-6 flex flex-col justify-between gap-4 hover:shadow-md transition-shadow"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-bold text-lg text-navy-deep capitalize">
                              {plan.toddlerName ? `${plan.toddlerName}'s Plan` : 'Sleep Plan'}
                            </h3>
                            <p className="text-xs text-neutral-muted">
                              {dateStr}
                              {plan.planVersion ? ` · v${plan.planVersion}` : ''}
                            </p>
                          </div>
                          <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-sage-tint text-navy-deep shrink-0">
                            {plan.mode === 'adaptive_checkin' ? 'Adaptive' : 'Baseline'}
                          </span>
                        </div>

                        <p className="text-xs text-neutral-muted">
                          {linkedChild ? (
                            <>Linked to: <strong className="text-navy-deep">{linkedChild.toddlerName}</strong></>
                          ) : (
                            'Legacy plan (not linked to a child profile yet)'
                          )}
                        </p>

                        {/* Explicit manual association for legacy plans */}
                        {!plan.profileId && profiles.filter((p) => p.status !== 'archived').length > 0 && (
                          <div className="pt-2 border-t border-sage-tint/60 space-y-1.5">
                            <label className="text-[11px] font-medium text-navy-medium block">
                              Assign manually to child:
                            </label>
                            <div className="flex gap-1.5">
                              <select
                                value={linkingPlanTarget[plan.id] || ''}
                                onChange={(e) =>
                                  setLinkingPlanTarget((prev) => ({ ...prev, [plan.id]: e.target.value }))
                                }
                                className="flex-1 px-2 py-1 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                              >
                                <option value="">Choose child...</option>
                                {profiles
                                  .filter((p) => p.status !== 'archived' && p.id)
                                  .map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.toddlerName} ({p.ageMonths}m)
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                disabled={!linkingPlanTarget[plan.id] || linkingPlanId === plan.id}
                                onClick={() => handleAssignLegacyPlan(plan.id)}
                                className="px-2.5 py-1 text-xs font-medium rounded-lg bg-navy-deep text-neutral-bg hover:bg-navy-medium disabled:opacity-50"
                              >
                                {linkingPlanId === plan.id ? '...' : 'Link'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-sage-tint/60 flex items-center justify-between text-xs font-medium text-navy-deep">
                        <Link
                          to={`/plan/${plan.id}`}
                          className="inline-flex items-center gap-1.5 hover:underline"
                        >
                          View Printable Plan
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                        {linkedChild?.id && (
                          <button
                            type="button"
                            onClick={() => openChildWorkspace('overview', linkedChild.id!)}
                            className="text-neutral-muted hover:text-navy-deep"
                          >
                            Open Profile
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ==================== TAB 5: ACCOUNT SETTINGS ==================== */}
        {activeTab === 'settings' && (
          <section className="space-y-6 max-w-3xl">
            <div className="border-b border-sage-tint pb-5">
              <h1 className="text-2xl sm:text-3xl font-bold font-playfair text-navy-deep">
                Account &amp; Privacy Settings
              </h1>
              <p className="text-xs sm:text-sm text-neutral-muted mt-1">
                Manage your default time zone, archive older profiles, or permanently delete child records.
              </p>
            </div>

            {/* Timezone Preferences */}
            <form
              onSubmit={handleSaveAccountTimezone}
              className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-4"
            >
              <div>
                <h2 className="text-base font-semibold text-navy-deep">Parent Time Zone Preference</h2>
                <p className="text-xs text-neutral-muted mt-0.5">
                  Used as the default time zone for new child profiles and daily calendar date checks.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <select
                  aria-label="Account default time zone"
                  value={tzInput}
                  onChange={(e) => setTzInput(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                >
                  {Array.from(new Set([tzInput, ...COMMON_TIMEZONES].filter(Boolean))).map((tz) => (
                    <option key={tz} value={tz}>{tz}</option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={savingTz}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-navy-deep text-neutral-bg hover:bg-navy-medium disabled:opacity-60"
                >
                  {savingTz ? 'Saving...' : 'Save Time Zone'}
                </button>
              </div>
              {tzMsg && <p className="text-xs text-sage-base font-medium">{tzMsg}</p>}
            </form>

            {/* Child Profile Retention & Deletion Controls */}
            <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-navy-deep">Child Profile Retention &amp; Deletion</h2>
                <p className="text-xs text-neutral-muted mt-0.5">
                  <strong>Archiving</strong> hides a child profile from default views while preserving all sleep history and plans.{' '}
                  <strong>Deleting</strong> removes the child profile, daily sleep logs, and child assessments permanently. See our{' '}
                  <Link to="/privacy-policy" className="underline text-navy-medium">Privacy Policy</Link> for full details.
                </p>
              </div>

              {profiles.length === 0 ? (
                <p className="text-xs text-neutral-muted">No child profiles stored under this account.</p>
              ) : (
                <div className="divide-y divide-sage-tint/60 border border-sage-tint rounded-xl overflow-hidden">
                  {profiles.map((child) => (
                    <div key={child.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-neutral-bg/40">
                      <div>
                        <div className="font-semibold text-sm text-navy-deep capitalize">
                          {child.toddlerName} ({child.ageMonths}m)
                          {child.status === 'archived' && (
                            <span className="ml-2 text-[11px] font-medium text-amber-base">Archived</span>
                          )}
                        </div>
                        <div className="text-xs text-neutral-muted">
                          {plans.filter((p) => p.profileId === child.id).length} linked plan(s) ·{' '}
                          {assessments.filter((a) => a.profileId === child.id).length} saved assessment(s)
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleArchive(child)}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-sage-tint bg-neutral-card text-navy-deep hover:bg-sage-tint"
                        >
                          {child.status === 'archived' ? 'Restore Profile' : 'Archive Profile'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteLinkedPlansFlag(true);
                            setDeleteModalProfile(child);
                          }}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-base/40 bg-cream-base text-navy-deep hover:opacity-90"
                        >
                          Delete Permanently
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Delete Confirmation Modal */}
      {deleteModalProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-profile-title"
        >
          <div className="bg-neutral-card border border-sage-tint rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 id="delete-profile-title" className="text-lg font-bold font-playfair text-navy-deep">
              Delete {deleteModalProfile.toddlerName}&apos;s Living Sleep Profile?
            </h3>
            <p className="text-xs text-neutral-muted leading-relaxed">
              This action permanently deletes {deleteModalProfile.toddlerName}&apos;s profile, all recorded daily sleep logs, and saved assessments linked to this child. This cannot be undone.
            </p>
            <label className="flex items-start gap-2 text-xs text-navy-deep cursor-pointer p-3 rounded-lg bg-neutral-bg border border-sage-tint">
              <input
                type="checkbox"
                checked={deleteLinkedPlansFlag}
                onChange={(e) => setDeleteLinkedPlansFlag(e.target.checked)}
                className="mt-0.5 rounded border-sage-light text-sage-base"
              />
              <span>
                Also permanently delete AI sleep plans linked to {deleteModalProfile.toddlerName} (uncheck to keep unlinked plan copies in My Sleep Plans).
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingProfile}
                onClick={() => setDeleteModalProfile(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-sage-tint text-navy-medium hover:bg-sage-tint"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingProfile}
                onClick={handleConfirmDeleteProfile}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-amber-base text-white hover:opacity-90 disabled:opacity-60"
              >
                {deletingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete Child Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
