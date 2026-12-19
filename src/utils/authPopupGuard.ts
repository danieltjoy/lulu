export function formatFirebaseAuthError(error: unknown): string | null {
  const errObj = error as { code?: unknown; message?: unknown } | null | undefined;
  const code = typeof errObj?.code === 'string' ? errObj.code : '';

  if (code === 'auth/cancelled-popup-request' || code === 'auth/popup-closed-by-user') {
    return null;
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This app domain is not authorized in Firebase Authentication settings.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while signing in. Please check your connection and try again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Google Sign-In is not enabled in Firebase Authentication settings.';
  }
  return 'Unable to complete Google sign-in right now. Please try again.';
}

/**
 * Ensures only one Firebase Auth popup operation can be in flight at a time,
 * eliminating duplicate `auth/cancelled-popup-request` rejections caused by
 * double-clicks or simultaneous sign-in triggers across mounted components.
 */
export function createSingleFlightPopupRunner<T>() {
  let activePromise: Promise<T> | null = null;

  return {
    isInFlight: () => activePromise !== null,
    run: (launcher: () => Promise<T>): Promise<T> => {
      if (activePromise) {
        return activePromise;
      }
      const promise = (async () => {
        try {
          return await launcher();
        } finally {
          if (activePromise === promise) {
            activePromise = null;
          }
        }
      })();
      activePromise = promise;
      return promise;
    },
  };
}
