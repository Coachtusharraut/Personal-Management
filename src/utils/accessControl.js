export const SUPER_ADMIN_EMAIL = 'tusharraut2001@gmail.com';

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isValidInviteEmail(email) {
  const normalized = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized) && normalized.length <= 200;
}

export function isSuperAdminUser(user) {
  if (!user || !user.emailVerified) return false;
  return normalizeEmail(user.email) === SUPER_ADMIN_EMAIL;
}

export function evaluateAccountAccess({
  user,
  openToPublic = false,
  isAllowlisted = false
}) {
  if (!user?.uid || !normalizeEmail(user?.email)) {
    return { allowed: false, role: 'none', reason: 'not_signed_in' };
  }
  if (!user.emailVerified) {
    return { allowed: false, role: 'unverified', reason: 'email_not_verified' };
  }
  if (isSuperAdminUser(user)) {
    return { allowed: true, role: 'owner', reason: 'super_admin' };
  }
  if (openToPublic === true) {
    return { allowed: true, role: 'member', reason: 'public_mode' };
  }
  if (isAllowlisted === true) {
    return { allowed: true, role: 'invited', reason: 'allowlisted' };
  }
  return { allowed: false, role: 'blocked', reason: 'owner_only_restricted' };
}
