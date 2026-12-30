import React, { useState } from 'react';
import { ShieldCheck, Swords, Sparkles, Chrome, LockKeyhole } from 'lucide-react';
import { useAuth } from '../firebase/auth';

export default function AuthGate({ loading = false }) {
  const { loginWithGoogle, accessDeniedError, clearAccessDeniedError } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const signIn = async () => {
    setBusy(true);
    setError('');
    clearAccessDeniedError?.();
    try {
      await loginWithGoogle();
    } catch (err) {
      console.error(err);
      if (err?.code === 'auth/unauthorized-domain') {
        setError('This website domain is not yet authorised in Firebase Authentication. Add coachtusharraut.com and your Firebase Hosting domain under Firebase Console → Authentication → Settings → Authorised domains.');
      } else if (err?.code === 'auth/popup-blocked') {
        setError('Pop-up was blocked by the browser. Allow pop-ups for this site in Chrome settings, then tap Continue with Google again.');
      } else {
        setError(err?.message || 'Google sign-in could not be completed. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const displayError = error || accessDeniedError;

  return (
    <main className="min-h-[100dvh] bg-[#07101e] text-white flex overflow-y-auto px-4 py-6">
      <div className="w-full max-w-xl m-auto">
        <div className="rounded-[30px] border border-amber-300/20 bg-gradient-to-br from-[#12213a] via-[#0a1425] to-[#11172b] p-7 sm:p-10 shadow-2xl">
          <div className="flex items-center gap-3 mb-8">
            <div className="w-12 h-12 rounded-2xl bg-amber-300 text-[#091a35] grid place-items-center shadow-lg"><Swords size={25}/></div>
            <div><p className="text-[11px] tracking-[.22em] uppercase text-amber-200 font-bold">Coach Tushar Raut</p><p className="text-xs text-slate-400">Personal Operating System</p></div>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1.5 text-xs text-emerald-200"><ShieldCheck size={14}/> Owner-only workspace (tusharraut2001@gmail.com)</span>
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight leading-[1.03] mt-5">Your next chapter<br/><span className="text-amber-300">starts with one action.</span></h1>
          <p className="text-slate-300 leading-relaxed mt-5 text-sm sm:text-base">Sign in with <span className="text-amber-200 font-semibold">tusharraut2001@gmail.com</span> (or an invited tester email) to access your private LifeOS workspace and Workout Studio.</p>
          <button onClick={signIn} disabled={busy || loading} className="mt-8 w-full rounded-2xl bg-amber-300 hover:bg-amber-200 disabled:opacity-60 text-[#091a35] font-extrabold py-4 flex items-center justify-center gap-3 shadow-xl shadow-amber-300/10 transition">
            <Chrome size={19}/>{busy ? 'Connecting securely…' : 'Continue with Google'}
          </button>
          {displayError && <div role="alert" className="mt-4 p-3 rounded-xl border border-rose-400/25 bg-rose-400/10 text-rose-200 text-xs leading-relaxed">{displayError}</div>}
          <div className="mt-7 pt-5 border-t border-white/10 flex gap-3 text-xs text-slate-400"><LockKeyhole size={16} className="text-amber-300 shrink-0 mt-0.5"/><p>Only authorized Firebase accounts can read or write LifeOS records. Access can be expanded to testers or the public anytime from Owner Settings without republishing the app.</p></div>
        </div>
        <p className="text-center mt-5 text-[11px] text-slate-500 flex items-center justify-center gap-2">
          <Sparkles size={13}/> Dharma · Discipline · Growth ·
          <a href="/privacy.html" className="text-slate-400 hover:text-amber-300 underline">Privacy Policy</a>
        </p>
      </div>
    </main>
  );
}
