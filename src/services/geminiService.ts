import type { ChildProfileRecord, SleepLogEntry } from '../utils/sleepProfileAnalytics';
import type { LivingProfileContextPayload } from '../utils/sleepValidation';

async function readSseStream(
  response: Response,
  onChunk?: (text: string) => void
): Promise<string> {
  if (!response.ok) {
    const errText = await response.text();
    let friendlyMsg = `Server error: ${response.statusText}`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error) friendlyMsg = parsed.error;
    } catch {
      if (errText) friendlyMsg = errText;
    }
    throw new Error(friendlyMsg);
  }

  if (!response.body) {
    throw new Error('ReadableStream not supported');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let fullText = '';
  let done = false;
  let buffer = '';

  while (!done) {
    const { value, done: readerDone } = await reader.read();
    done = readerDone;
    if (value) {
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('data: ')) {
          const dataStr = trimmed.substring(6);
          if (dataStr === '[DONE]') {
            done = true;
            break;
          }
          try {
            const data = JSON.parse(dataStr);
            if (data.error) {
              throw new Error(data.error);
            }
            if (data.text) {
              fullText += data.text;
              if (onChunk) {
                onChunk(data.text);
              }
            }
          } catch (e: any) {
            if (e.message !== 'Unexpected end of JSON input' && !e.message.startsWith('Unexpected token')) {
              throw e;
            }
          }
        }
      }
    }
  }

  const trailing = buffer.trim();
  if (trailing.startsWith('data: ')) {
    const dataStr = trailing.substring(6);
    if (dataStr !== '[DONE]') {
      try {
        const data = JSON.parse(dataStr);
        if (data.error) {
          throw new Error(data.error);
        }
        if (data.text) {
          fullText += data.text;
          if (onChunk) {
            onChunk(data.text);
          }
        }
      } catch (e: any) {
        if (e.message !== 'Unexpected end of JSON input' && !e.message.startsWith('Unexpected token')) {
          throw e;
        }
      }
    }
  }

  if (!fullText.trim()) {
    throw new Error('The sleep plan stream finished without content. Please try again.');
  }

  return fullText;
}

export async function generateSleepPlan(
  inputs: {
    motherName: string;
    toddlerName: string;
    gender: string;
    age: number;
    wakeTime: string;
    bedtime: string;
    naps: number;
    napStart: string;
    napEnd: string;
    nightWakings: number;
    wakeDuration: string;
    resettleMethod: string;
    problem: string;
    emotionalState: string;
    parentStyle: string;
    livingContext?: LivingProfileContextPayload;
  },
  onChunk?: (text: string) => void,
  signal?: AbortSignal,
  idToken?: string
) {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (idToken) {
      headers['Authorization'] = `Bearer ${idToken}`;
    }

    const response = await fetch('/api/generateSleepPlan', {
      method: 'POST',
      headers,
      body: JSON.stringify(inputs),
      signal,
    });

    return await readSseStream(response, onChunk);
  } catch (error: any) {
    console.error('generateSleepPlan error:', error);
    throw new Error(error.message || "Failed to generate sleep plan. Please try again.");
  }
}

export async function generateAdaptiveCheckIn(
  idToken: string,
  payload: {
    profile: ChildProfileRecord;
    logs: SleepLogEntry[];
    parentFocus: string;
    latestReview?: {
      id?: string;
      observedDate?: string;
      coachMode?: string;
      childContextSummary?: string;
      improvements?: string[];
      areasNeedingAttention?: string[];
      nextReviewSuggested?: string;
    } | null;
    activeRecommendations?: Array<{
      id?: string;
      title: string;
      description: string;
      status: string;
      parentFeedback?: string;
      parentComment?: string;
      aiAction?: string;
      reviewDate?: string;
    }>;
    initialAssessmentSummary?: {
      id?: string;
      observedDate?: string;
      problem?: string;
      resettleMethod?: string;
    } | null;
    latestAssessmentSummary?: {
      id?: string;
      observedDate?: string;
      problem?: string;
      resettleMethod?: string;
    } | null;
    historicalSafetyDigest?: LivingProfileContextPayload['historicalSafetyDigest'];
    safetyCoverage?: LivingProfileContextPayload['safetyCoverage'];
  },
  onChunk?: (text: string) => void,
  signal?: AbortSignal
) {
  try {
    const response = await fetch('/api/adaptiveCheckIn', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
      signal,
    });

    return await readSseStream(response, onChunk);
  } catch (error: any) {
    console.error('generateAdaptiveCheckIn error:', error);
    throw new Error(error.message || "Failed to generate adaptive sleep adjustment. Please try again.");
  }
}

export async function requestAdaptiveSleepReview(
  idToken: string,
  payload: Record<string, unknown>,
  onStatus?: (status: string) => void,
  signal?: AbortSignal
): Promise<{
  review: any;
  patternSummary: Record<string, unknown>;
  modelUsed: string;
  cached: boolean;
}> {
  const response = await fetch('/api/adaptiveReview', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    const errText = await response.text();
    let friendlyMsg = `Server error: ${response.statusText}`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error) friendlyMsg = parsed.error;
    } catch {
      if (errText) friendlyMsg = errText;
    }
    throw new Error(friendlyMsg);
  }

  if (!response.body) {
    throw new Error('ReadableStream not supported');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalResult: {
    review: any;
    patternSummary: Record<string, unknown>;
    modelUsed: string;
    cached: boolean;
  } | null = null;

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data: ')) return;
    const dataStr = trimmed.substring(6);
    if (dataStr === '[DONE]') return;
    try {
      const data = JSON.parse(dataStr);
      if (data.error) {
        throw new Error(data.error);
      }
      if (data.status && onStatus) {
        onStatus(data.status);
      }
      if (data.review) {
        finalResult = {
          review: data.review,
          patternSummary: data.patternSummary || {},
          modelUsed: data.modelUsed || 'gemini-4-hydrogen',
          cached: Boolean(data.cached),
        };
      }
    } catch (e: any) {
      if (e.message !== 'Unexpected end of JSON input' && !e.message.startsWith('Unexpected token')) {
        throw e;
      }
    }
  };

  let done = false;
  while (!done) {
    const { value, done: readerDone } = await reader.read();
    done = readerDone;
    if (value) {
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        processLine(line);
      }
    }
  }

  if (buffer.trim()) {
    processLine(buffer);
  }

  if (!finalResult) {
    throw new Error('Adaptive sleep review finished without structured output. Please try again.');
  }

  return finalResult;
}
