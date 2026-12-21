import { useState, useEffect, useRef } from 'react';
import { generateSleepPlan } from '../services/geminiService';
import { FormData } from './useQuizForm';
import { db, auth } from '../firebase';
import { collection, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { handleFirestoreError, OperationType } from '../utils/firebaseError';
import { LivingProfileContextPayload, parseSleepReport } from '../utils/sleepValidation';
import { ChildProfileRecord } from '../utils/sleepProfileAnalytics';
import { saveAssessment, updateChildProfile } from '../services/sleepProfileService';

export const loadingMessages = [
  "Analysing sleep schedule...",
  "Identifying root causes...",
  "Calibrating circadian rhythms...",
  "Designing personalised protocol...",
  "Writing your 7-day plan...",
  "Almost ready..."
];

export interface GenerateReportOptions {
  profile?: ChildProfileRecord | null;
  livingContext?: LivingProfileContextPayload;
  assessmentSource?: 'initial_assessment' | 'child_reassessment';
  nextPlanVersion?: number;
}

export function useReportGeneration() {
  const [loading, setLoading] = useState(false);
  const [loadingMessageIndex, setLoadingMessageIndex] = useState(0);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [linkedProfileId, setLinkedProfileId] = useState<string | null>(null);
  const [savedAssessmentId, setSavedAssessmentId] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const savedLeadSignatureRef = useRef<string | null>(null);

  const clearError = () => {
    setError(null);
  };

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (loading) {
      setLoadingMessageIndex(0);
      interval = setInterval(() => {
        setLoadingMessageIndex((prev) => (prev + 1) % loadingMessages.length);
      }, 2200);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [loading]);

  const generateReport = async (
    formData: FormData,
    _toddlerName: string,
    options?: GenerateReportOptions
  ) => {
    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);
    setResult("");
    setPlanId(null);
    setLinkedProfileId(options?.profile?.id || null);
    setSavedAssessmentId(null);

    const activeUser = auth.currentUser;
    const userId = activeUser?.uid;
    const clamp = (val: unknown, max: number) => String(val ?? '').slice(0, max);

    try {
      // Save lead to Firebase once per distinct submission (non-blocking if Firestore fails or hits quota)
      const leadSignature = JSON.stringify([
        userId || '',
        formData.motherName,
        formData.toddlerName,
        formData.email,
        formData.problem,
      ]);
      if (savedLeadSignatureRef.current !== leadSignature) {
        try {
          const leadRef = doc(collection(db, 'leads'));
          await setDoc(leadRef, {
            ...(userId ? { userId: clamp(userId, 128) } : {}),
            motherName: clamp(formData.motherName, 100),
            toddlerName: clamp(formData.toddlerName, 100),
            gender: clamp(formData.gender, 50),
            email: clamp(formData.email, 200),
            whatsapp: clamp(formData.whatsapp, 50),
            age: clamp(formData.age, 10),
            wakeTime: clamp(formData.wakeTime, 10),
            bedtime: clamp(formData.bedtime, 10),
            naps: clamp(formData.naps, 10),
            napStart: clamp(formData.napStart, 10),
            napEnd: clamp(formData.napEnd, 10),
            nightWakings: clamp(formData.nightWakings, 10),
            wakeDuration: clamp(formData.wakeDuration, 50),
            resettleMethod: clamp(formData.resettleMethod, 300),
            problem: clamp(formData.problem, 1000),
            emotionalState: clamp(formData.emotionalState, 200),
            parentStyle: clamp(formData.parentStyle, 200),
            createdAt: serverTimestamp()
          });
          savedLeadSignatureRef.current = leadSignature;
        } catch (fbErr) {
          try {
            handleFirestoreError(fbErr, OperationType.CREATE, 'leads');
          } catch {
            // Do not block report generation if lead persistence fails
          }
        }
      }

      let idToken: string | undefined;
      if (activeUser && options?.livingContext) {
        try {
          idToken = await activeUser.getIdToken();
        } catch {
          idToken = undefined;
        }
      }

      let currentResult = "";
      let lastUpdateTime = Date.now();

      await generateSleepPlan(
        {
          motherName: formData.motherName,
          toddlerName: formData.toddlerName,
          gender: formData.gender,
          age: Number(formData.age),
          wakeTime: formData.wakeTime,
          bedtime: formData.bedtime,
          naps: Number(formData.naps),
          napStart: formData.napStart,
          napEnd: formData.napEnd,
          nightWakings: Number(formData.nightWakings),
          wakeDuration: formData.wakeDuration,
          resettleMethod: formData.resettleMethod,
          problem: formData.problem,
          emotionalState: formData.emotionalState,
          parentStyle: formData.parentStyle,
          ...(idToken && options?.livingContext ? { livingContext: options.livingContext } : {}),
        },
        (chunk) => {
          if (controller.signal.aborted) return;
          currentResult += chunk;
          const now = Date.now();
          if (now - lastUpdateTime > 100) {
            setResult(currentResult);
            lastUpdateTime = now;
          }
        },
        controller.signal,
        idToken
      );

      if (controller.signal.aborted) return;
      setResult(currentResult);

      const parsed = parseSleepReport(currentResult, true);
      const selectedProfileId = options?.profile?.id;
      let newPlanId: string | null = null;
      let newAssessmentId: string | null = null;

      // Only authenticated, email-verified owners may persist plans to private Firestore `/plans/{planId}`
      if (userId && activeUser?.emailVerified) {
        try {
          const planRef = doc(collection(db, 'plans'));
          newPlanId = planRef.id;

          if (selectedProfileId) {
            try {
              newAssessmentId = await saveAssessment(
                userId,
                selectedProfileId,
                options?.assessmentSource || 'child_reassessment',
                {
                  toddlerName: formData.toddlerName,
                  age: Number(formData.age),
                  wakeTime: formData.wakeTime,
                  bedtime: formData.bedtime,
                  naps: Number(formData.naps),
                  napStart: formData.napStart,
                  napEnd: formData.napEnd,
                  nightWakings: Number(formData.nightWakings),
                  wakeDuration: formData.wakeDuration,
                  resettleMethod: formData.resettleMethod,
                  problem: formData.problem,
                  emotionalState: formData.emotionalState,
                  parentStyle: formData.parentStyle,
                },
                newPlanId
              );
              if (!controller.signal.aborted) {
                setSavedAssessmentId(newAssessmentId);
              }
            } catch {
              // Non-blocking if assessment creation fails
            }
          }

          await setDoc(planRef, {
            userId: clamp(userId, 128),
            content: clamp(currentResult, 100000),
            toddlerName: clamp(formData.toddlerName, 100),
            ...(selectedProfileId ? { profileId: clamp(selectedProfileId, 128) } : {}),
            ...(newAssessmentId ? { assessmentId: clamp(newAssessmentId, 128) } : {}),
            ...(options?.profile?.latestPlanId ? { parentPlanId: clamp(options.profile.latestPlanId, 128) } : {}),
            mode: 'baseline',
            planVersion: Math.max(1, options?.nextPlanVersion || 1),
            createdAt: serverTimestamp()
          });
          if (!controller.signal.aborted) {
            setPlanId(newPlanId);
          }

          if (selectedProfileId) {
            await updateChildProfile(selectedProfileId, {
              motherName: formData.motherName,
              toddlerName: formData.toddlerName,
              ageMonths: Number(formData.age),
              gender: formData.gender === 'boy' || formData.gender === 'girl' || formData.gender === 'neutral'
                ? formData.gender
                : 'neutral',
              baselineWakeTime: formData.wakeTime,
              baselineBedtime: formData.bedtime,
              baselineNaps: Number(formData.naps),
              nightResettleMethod: formData.resettleMethod,
              preferredStyle: formData.parentStyle,
              primaryChallenge: formData.problem,
              latestPlanId: newPlanId,
              ...(parsed.sleepScore !== null ? { currentSleepScore: parsed.sleepScore } : {}),
            });
          }
        } catch (fbErr) {
          try {
            handleFirestoreError(fbErr, OperationType.CREATE, 'plans');
          } catch {
            // Keep generated report visible even if Firestore save fails
          }
        }
      }

      return { planId: newPlanId, assessmentId: newAssessmentId };
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      console.error(err);
      setResult(null);
      setError(err.message || 'An error occurred while generating the plan.');
    } finally {
      if (abortControllerRef.current === controller) {
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  };

  return {
    loading,
    loadingMessageIndex,
    result,
    error,
    planId,
    linkedProfileId,
    savedAssessmentId,
    generateReport,
    clearError
  };
}
