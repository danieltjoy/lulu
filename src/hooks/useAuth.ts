import { useState, useEffect } from 'react';
import { User, signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged } from 'firebase/auth';
import { auth } from '../firebase';
import { createSingleFlightPopupRunner, formatFirebaseAuthError } from '../utils/authPopupGuard';

const popupRunner = createSingleFlightPopupRunner<User | null>();
let sharedSigningIn = false;
let sharedAuthError: string | null = null;
const stateListeners = new Set<() => void>();

function notifyAuthUiListeners() {
  for (const listener of stateListeners) {
    listener();
  }
}

function setSharedAuthState(nextSigningIn: boolean, nextError: string | null) {
  sharedSigningIn = nextSigningIn;
  sharedAuthError = nextError;
  notifyAuthUiListeners();
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(sharedSigningIn);
  const [authError, setAuthError] = useState<string | null>(sharedAuthError);

  useEffect(() => {
    const syncUiState = () => {
      setSigningIn(sharedSigningIn);
      setAuthError(sharedAuthError);
    };
    stateListeners.add(syncUiState);

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
      if (currentUser && sharedAuthError) {
        setSharedAuthState(sharedSigningIn, null);
      }
    });

    return () => {
      stateListeners.delete(syncUiState);
      unsubscribe();
    };
  }, []);

  const clearAuthError = () => {
    setSharedAuthState(sharedSigningIn, null);
  };

  const loginWithGoogle = async (): Promise<User | null> => {
    if (popupRunner.isInFlight()) {
      return popupRunner.run(async () => auth.currentUser);
    }

    setSharedAuthState(true, null);

    return popupRunner.run(async () => {
      try {
        const provider = new GoogleAuthProvider();
        const credential = await signInWithPopup(auth, provider);
        setSharedAuthState(false, null);
        return credential.user ?? auth.currentUser;
      } catch (error: any) {
        const friendly = formatFirebaseAuthError(error);
        if (friendly) {
          console.warn('Google sign-in failed:', error?.code || error?.message);
        }
        setSharedAuthState(false, friendly);
        return auth.currentUser ?? null;
      }
    });
  };

  const logout = async () => {
    try {
      setSharedAuthState(false, null);
      await signOut(auth);
    } catch (error: any) {
      console.warn('Sign-out failed:', error?.code || error?.message);
      setSharedAuthState(false, 'Unable to sign out right now. Please try again.');
    }
  };

  return { user, loading, signingIn, authError, clearAuthError, loginWithGoogle, logout };
}
