import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  signOut,
  GoogleAuthProvider,
  reauthenticateWithPopup
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from './config';
import {
  SUPER_ADMIN_EMAIL,
  evaluateAccountAccess,
  isSuperAdminUser,
  normalizeEmail
} from '../utils/accessControl';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

async function resolveUserAuthorization(firebaseUser) {
  if (!firebaseUser) {
    return { allowed: false, role: 'none', isSuperAdmin: false, error: '' };
  }
  if (isSuperAdminUser(firebaseUser)) {
    return { allowed: true, role: 'owner', isSuperAdmin: true, error: '' };
  }

  let openToPublic = false;
  let isAllowlisted = false;
  const emailLower = normalizeEmail(firebaseUser.email);

  try {
    const modeSnap = await getDoc(doc(db, 'access_settings', 'mode'));
    openToPublic = modeSnap.exists() && modeSnap.data()?.openToPublic === true;
  } catch {}

  if (!openToPublic && emailLower) {
    try {
      const inviteSnap = await getDoc(doc(db, 'access_allowlist', emailLower));
      isAllowlisted = inviteSnap.exists();
    } catch {}
  }

  const verdict = evaluateAccountAccess({
    user: firebaseUser,
    openToPublic,
    isAllowlisted
  });

  if (!verdict.allowed) {
    const signedInEmail = firebaseUser.email || 'this account';
    return {
      allowed: false,
      role: verdict.role,
      isSuperAdmin: false,
      error: `Access is currently locked to owner account (${SUPER_ADMIN_EMAIL}). Signed-out "${signedInEmail}". Once you add this email under Settings → App Access Control (or open public access), it can sign right in.`
    };
  }

  return { allowed: true, role: verdict.role, isSuperAdmin: false, error: '' };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [accessDeniedError, setAccessDeniedError] = useState('');
  const [calendarAccessToken, setCalendarAccessToken] = useState(null);
  const [calendarTokenExpiresAt, setCalendarTokenExpiresAt] = useState(null);

  useEffect(() => {
    let checkSeq = 0;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const mySeq = ++checkSeq;
      if (!firebaseUser) {
        setUser(null);
        setIsSuperAdmin(false);
        setCalendarAccessToken(null);
        setCalendarTokenExpiresAt(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      const authz = await resolveUserAuthorization(firebaseUser);
      if (mySeq !== checkSeq) return;

      if (!authz.allowed) {
        setAccessDeniedError(authz.error);
        setUser(null);
        setIsSuperAdmin(false);
        setCalendarAccessToken(null);
        setCalendarTokenExpiresAt(null);
        setLoading(false);
        await signOut(auth).catch(() => {});
        return;
      }

      setAccessDeniedError('');
      setUser(firebaseUser);
      setIsSuperAdmin(authz.isSuperAdmin);
      setLoading(false);
    }, (error) => {
      console.error('Authentication state could not be verified:', error);
      setUser(null);
      setIsSuperAdmin(false);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const loginWithGoogle = async () => {
    setAccessDeniedError('');
    const result = await signInWithPopup(auth, googleProvider);
    const authz = await resolveUserAuthorization(result.user);
    if (!authz.allowed) {
      setAccessDeniedError(authz.error);
      await signOut(auth).catch(() => {});
      throw new Error(authz.error);
    }
    setUser(result.user);
    setIsSuperAdmin(authz.isSuperAdmin);
    return result.user;
  };

  const loginWithEmail = async (email, password) => {
    setAccessDeniedError('');
    const result = await signInWithEmailAndPassword(auth, email, password);
    const authz = await resolveUserAuthorization(result.user);
    if (!authz.allowed) {
      setAccessDeniedError(authz.error);
      await signOut(auth).catch(() => {});
      throw new Error(authz.error);
    }
    setUser(result.user);
    setIsSuperAdmin(authz.isSuperAdmin);
    return result.user;
  };

  const requestCalendarAccess = async () => {
    if (!auth.currentUser) throw new Error('Sign in before connecting Google Calendar.');
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/calendar.readonly');
    provider.addScope('https://www.googleapis.com/auth/calendar.events');
    provider.setCustomParameters({ prompt: 'consent select_account' });
    const result = await reauthenticateWithPopup(auth.currentUser, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google did not return a Calendar access token. Check that Google sign-in is enabled for this Firebase project.');
    }
    const expiresAt = Date.now() + 55 * 60 * 1000;
    setCalendarAccessToken(credential.accessToken);
    setCalendarTokenExpiresAt(expiresAt);
    return { accessToken: credential.accessToken, expiresAt };
  };

  const logout = async () => {
    await signOut(auth);
    setUser(null);
    setIsSuperAdmin(false);
    setCalendarAccessToken(null);
    setCalendarTokenExpiresAt(null);
  };

  const value = {
    user,
    loading,
    isGuest: false,
    isSuperAdmin,
    accessDeniedError,
    clearAccessDeniedError: () => setAccessDeniedError(''),
    loginWithGoogle,
    loginWithEmail,
    requestCalendarAccess,
    calendarAccessToken,
    calendarTokenExpiresAt,
    logout
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
