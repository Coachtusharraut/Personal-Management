import React, { useEffect, useState } from 'react';
import { 
  Settings, 
  User, 
  Download, 
  Upload, 
  ShieldCheck, 
  Cloud, 
  Trash2, 
  Check, 
  ExternalLink,
  Sparkles,
  Database,
  Lock,
  Unlock,
  UserPlus,
  X
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { useAuth } from '../firebase/auth';
import { exportAllData, importAllData, clearAllUserData } from '../firebase/firestoreService';
import {
  SUPER_ADMIN_EMAIL,
  isValidInviteEmail,
  normalizeEmail
} from '../utils/accessControl';

export default function SettingsView() {
  const { user, isGuest, isSuperAdmin, loginWithGoogle, logout } = useAuth();
  const [importStatus, setImportStatus] = useState('');
  const [exportNotice, setExportNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openToPublic, setOpenToPublic] = useState(false);
  const [invitedEmails, setInvitedEmails] = useState([]);
  const [inviteInput, setInviteInput] = useState('');
  const [accessMsg, setAccessMsg] = useState('');

  useEffect(() => {
    if (!user || !isSuperAdmin) return;
    const unsubMode = onSnapshot(doc(db, 'access_settings', 'mode'), (snap) => {
      setOpenToPublic(snap.exists() && snap.data()?.openToPublic === true);
    }, () => {});
    const unsubList = onSnapshot(collection(db, 'access_allowlist'), (snap) => {
      setInvitedEmails(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => String(a.email || a.id).localeCompare(String(b.email || b.id)))
      );
    }, () => {});
    return () => {
      unsubMode();
      unsubList();
    };
  }, [user, isSuperAdmin]);

  const handleTogglePublicAccess = async () => {
    if (!isSuperAdmin || busy) return;
    setBusy(true);
    setAccessMsg('');
    try {
      const next = !openToPublic;
      await setDoc(doc(db, 'access_settings', 'mode'), {
        openToPublic: next,
        updatedAt: new Date().toISOString(),
        updatedBy: SUPER_ADMIN_EMAIL
      });
      setAccessMsg(
        next
          ? 'Public sign-in enabled! Any verified Google account can now create their own isolated LifeOS workspace.'
          : `App locked to ${SUPER_ADMIN_EMAIL} + ${invitedEmails.length} invited account(s).`
      );
    } catch (err) {
      setAccessMsg(err?.message || 'Could not update access mode.');
    } finally {
      setBusy(false);
    }
  };

  const handleInviteEmail = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin || busy) return;
    const normalized = normalizeEmail(inviteInput);
    if (!isValidInviteEmail(normalized)) {
      setAccessMsg('Enter a valid email address (for example, tester@gmail.com).');
      return;
    }
    setBusy(true);
    setAccessMsg('');
    try {
      await setDoc(doc(db, 'access_allowlist', normalized), {
        email: normalized,
        note: 'Play Store / Private Invite',
        addedAt: new Date().toISOString(),
        addedBy: SUPER_ADMIN_EMAIL
      });
      setInviteInput('');
      setAccessMsg(`Invited ${normalized}. They can now sign in cleanly.`);
    } catch (err) {
      setAccessMsg(err?.message || 'Could not add email invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveInvite = async (emailId) => {
    if (!isSuperAdmin || busy) return;
    setBusy(true);
    setAccessMsg('');
    try {
      await deleteDoc(doc(db, 'access_allowlist', emailId));
      setAccessMsg(`Removed ${emailId} from invited access.`);
    } catch (err) {
      setAccessMsg(err?.message || 'Could not remove email invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportJSON = async () => {
    if (!user || busy) return;
    setBusy(true);
    try {
      const jsonStr = await exportAllData(user.uid);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lifeos_backup_${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setExportNotice(true);
      setTimeout(() => setExportNotice(false), 3000);
    } catch (error) {
      alert('Backup failed: ' + (error?.message || 'Unable to read your cloud data.'));
    } finally {
      setBusy(false);
    }
  };

  const handleImportJSON = (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result;
      if (typeof content === 'string') {
        setBusy(true);
        try {
          await importAllData(user.uid, content);
          setImportStatus('Cloud data successfully restored. Reloading…');
          setTimeout(() => window.location.reload(), 1000);
        } catch (error) {
          setImportStatus('Restore failed: ' + (error?.message || 'Invalid backup or cloud write error.'));
        } finally {
          setBusy(false);
        }
      }
    };
    reader.readAsText(file);
  };

  const handleResetData = async () => {
    if (!user || busy) return;
    if (confirm('Permanently delete all LifeOS tasks, goals, habits, notes, stories, opportunities, finances and mission progress from your cloud account? Export a backup first. This cannot be undone.')) {
      setBusy(true);
      try {
        await clearAllUserData(user.uid);
        alert('All LifeOS cloud records have been deleted.');
        window.location.reload();
      } catch (error) {
        alert('Could not clear all records: ' + (error?.message || 'Unknown error.'));
      } finally {
        setBusy(false);
      }
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 max-w-4xl mx-auto">
      {/* Header */}
      <div>
        <h2 className="text-xl font-extrabold text-white tracking-tight flex items-center gap-2">
          <Settings className="w-5 h-5 text-indigo-400" />
          <span>System Settings & Data Sovereignty</span>
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Manage your owner account, access locks, cloud backups, restore and data deletion.
        </p>
      </div>

      {/* User Profile Card */}
      <div className="glass-card p-6 rounded-3xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center space-x-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 p-[2px] shadow-lg shadow-indigo-600/20">
            {user?.photoURL ? (
              <img src={user.photoURL} alt="Profile" className="w-full h-full object-cover rounded-[14px]" />
            ) : (
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center font-extrabold text-lg text-white">
                TR
              </div>
            )}
          </div>
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <span>{user?.displayName || 'Tushar Raut'}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                PRO OWNER
              </span>
            </h3>
            <p className="text-xs text-slate-400">{user?.email || 'tusharraut2001@gmail.com'}</p>
            <p className="text-[11px] text-indigo-400 mt-1">
              Mode: {isGuest ? 'Offline Demo Session' : 'Firebase Cloud Authenticated'}
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          {isGuest ? (
            <button
              onClick={loginWithGoogle}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl shadow-lg shadow-indigo-600/30 transition flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              <span>Connect Google</span>
            </button>
          ) : (
            <button
              onClick={logout}
              className="px-4 py-2 bg-slate-800 hover:bg-rose-500/10 text-slate-300 hover:text-rose-400 text-xs font-semibold rounded-xl border border-slate-700 transition"
            >
              Sign Out
            </button>
          )}
        </div>
      </div>

      {/* Dynamic Access & Play Store Beta Control (Owner Only) */}
      {isSuperAdmin && (
        <div className="glass-card p-6 rounded-3xl border border-amber-500/30 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-850 pb-3">
            <div className="flex items-center space-x-2 text-amber-300 text-xs font-bold">
              {openToPublic ? <Unlock className="w-4 h-4 text-emerald-400" /> : <Lock className="w-4 h-4 text-amber-400" />}
              <span>App Access Lock &amp; Beta Tester Controls</span>
            </div>
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
              openToPublic
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            }`}>
              {openToPublic
                ? 'Public Mode · All Verified Google Accounts'
                : `Owner-Only (${SUPER_ADMIN_EMAIL}) + ${invitedEmails.length} Invited`}
            </span>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            Currently enforced at both Firebase Security Rules and Login Gate. Changes take effect immediately for Chrome and the Google Play TWA app — no Play Store re-upload required.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleTogglePublicAccess}
              disabled={busy}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
                openToPublic
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              {openToPublic ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
              <span>{openToPublic ? 'Switch Back to Owner / Invite-Only' : 'Open App to All Verified Google Accounts'}</span>
            </button>
          </div>

          <form onSubmit={handleInviteEmail} className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="email"
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              placeholder="Invite a beta tester email (e.g. tester@gmail.com)"
              className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={busy || !inviteInput.trim()}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-amber-300 text-xs font-bold border border-amber-500/30 flex items-center justify-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              <span>Allow Email</span>
            </button>
          </form>

          {invitedEmails.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {invitedEmails.map((entry) => (
                <span
                  key={entry.id}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                >
                  <span>{entry.email || entry.id}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveInvite(entry.id)}
                    aria-label={`Remove ${entry.email || entry.id}`}
                    className="text-slate-400 hover:text-rose-400"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {accessMsg && (
            <div className="p-2.5 bg-amber-950/30 border border-amber-500/30 rounded-xl text-xs text-amber-200">
              {accessMsg}
            </div>
          )}
        </div>
      )}

      {/* Firebase Cloud Details */}
      <div className="glass-card p-6 rounded-3xl border border-slate-800 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-850 pb-3">
          <div className="flex items-center space-x-2 text-indigo-400 text-xs font-bold">
            <Cloud className="w-4 h-4" />
            <span>Firebase Cloud Infrastructure</span>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            Active
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-850">
            <span className="text-slate-400 text-[11px]">Firebase Project ID</span>
            <p className="font-mono text-white font-semibold mt-0.5">personal-mgmt-app</p>
          </div>
          <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-850">
            <span className="text-slate-400 text-[11px]">Database Engine</span>
            <p className="font-mono text-white font-semibold mt-0.5">Cloud Firestore (Multi-region)</p>
          </div>
          <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-850">
            <span className="text-slate-400 text-[11px]">Android Package ID</span>
            <p className="font-mono text-indigo-400 font-semibold mt-0.5">com.coachtusharraut.lifeos</p>
          </div>
          <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-850">
            <span className="text-slate-400 text-[11px]">Offline &amp; Privacy URL</span>
            <p className="font-mono text-emerald-400 font-semibold mt-0.5">
              <a href="/privacy.html" className="underline hover:text-emerald-300">/privacy.html</a>
            </p>
          </div>
        </div>
      </div>

      {/* Data Sovereignty & Backups */}
      <div className="glass-card p-6 rounded-3xl border border-slate-800 space-y-4">
        <div className="flex items-center space-x-2 text-white text-xs font-bold border-b border-slate-850 pb-3">
          <Database className="w-4 h-4 text-emerald-400" />
          <span>Data Sovereignty & JSON Backups</span>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          Your personal data belongs entirely to you. You can export a full JSON dump of your tasks, habits, goals, stories, opportunities, finances and mission progress at any time, or restore from a previous backup.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            onClick={handleExportJSON} disabled={busy}
            className="flex items-center space-x-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-semibold rounded-xl border border-slate-800 transition shadow-sm"
          >
            <Download className="w-4 h-4 text-indigo-400" />
            <span>Export All Data (.json)</span>
          </button>

          <label className="flex items-center space-x-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-semibold rounded-xl border border-slate-800 transition cursor-pointer shadow-sm">
            <Upload className="w-4 h-4 text-emerald-400" />
            <span>{busy ? 'Working…' : 'Import / Restore (.json)'}</span>
            <input type="file" accept=".json" onChange={handleImportJSON} className="hidden" />
          </label>

          <button
            onClick={handleResetData} disabled={busy}
            className="flex items-center space-x-2 px-4 py-2.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-semibold rounded-xl border border-rose-500/20 transition"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete All Cloud Data</span>
          </button>
        </div>

        {exportNotice && (
          <div className="p-2.5 bg-indigo-950/40 border border-indigo-500/30 rounded-xl text-xs text-indigo-300 flex items-center gap-2">
            <Check className="w-4 h-4 text-indigo-400" />
            <span>Backup file downloaded successfully.</span>
          </div>
        )}

        {importStatus && (
          <div className="p-2.5 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>{importStatus}</span>
          </div>
        )}
      </div>

      {/* Connected Apps & Team Tracker */}
      <div className="glass-card p-6 rounded-3xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider">
            ReshapeNation GO EAGLE Team Tracker
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Your shared ReshapeNation GO EAGLE team leaderboard stays available at <code className="text-slate-200">/go-eagle.html</code>.
          </p>
        </div>
        <a
          href="/go-eagle.html"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 text-xs font-bold border border-amber-500/30 transition flex-shrink-0"
        >
          <span>Open GO EAGLE</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
}
