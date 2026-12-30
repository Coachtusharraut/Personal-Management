import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SUPER_ADMIN_EMAIL,
  normalizeEmail,
  isSuperAdminUser,
  evaluateAccountAccess,
  isValidInviteEmail
} from '../src/utils/accessControl.js';

test('SUPER_ADMIN_EMAIL is locked to tusharraut2001@gmail.com and normalizes case/whitespace', () => {
  assert.equal(SUPER_ADMIN_EMAIL, 'tusharraut2001@gmail.com');
  assert.equal(normalizeEmail('  TusharRaut2001@GMAIL.com '), 'tusharraut2001@gmail.com');
  assert.equal(normalizeEmail(null), '');
});

test('isSuperAdminUser requires verified email matching tusharraut2001@gmail.com', () => {
  assert.equal(
    isSuperAdminUser({ uid: 'u1', email: 'TusharRaut2001@gmail.com', emailVerified: true }),
    true
  );
  assert.equal(
    isSuperAdminUser({ uid: 'u1', email: 'tusharraut2001@gmail.com', emailVerified: false }),
    false
  );
  assert.equal(
    isSuperAdminUser({ uid: 'u2', email: 'other@gmail.com', emailVerified: true }),
    false
  );
});

test('evaluateAccountAccess blocks non-owner verified accounts by default when locked', () => {
  const denied = evaluateAccountAccess({
    user: { uid: 'u2', email: 'stranger@gmail.com', emailVerified: true },
    openToPublic: false,
    isAllowlisted: false
  });
  assert.equal(denied.allowed, false);
  assert.equal(denied.reason, 'owner_only_restricted');

  const owner = evaluateAccountAccess({
    user: { uid: 'u1', email: 'tusharraut2001@gmail.com', emailVerified: true },
    openToPublic: false,
    isAllowlisted: false
  });
  assert.equal(owner.allowed, true);
  assert.equal(owner.role, 'owner');
});

test('evaluateAccountAccess admits invited testers and public mode dynamically', () => {
  const invited = evaluateAccountAccess({
    user: { uid: 'u3', email: 'beta.tester@gmail.com', emailVerified: true },
    openToPublic: false,
    isAllowlisted: true
  });
  assert.equal(invited.allowed, true);
  assert.equal(invited.role, 'invited');

  const publicUser = evaluateAccountAccess({
    user: { uid: 'u4', email: 'member@gmail.com', emailVerified: true },
    openToPublic: true,
    isAllowlisted: false
  });
  assert.equal(publicUser.allowed, true);
  assert.equal(publicUser.role, 'member');

  const unverifiedEvenPublic = evaluateAccountAccess({
    user: { uid: 'u5', email: 'unverified@gmail.com', emailVerified: false },
    openToPublic: true,
    isAllowlisted: true
  });
  assert.equal(unverifiedEvenPublic.allowed, false);
  assert.equal(unverifiedEvenPublic.reason, 'email_not_verified');
});

test('isValidInviteEmail validates clean email addresses', () => {
  assert.equal(isValidInviteEmail('friend.tester+1@gmail.com'), true);
  assert.equal(isValidInviteEmail('not-an-email'), false);
  assert.equal(isValidInviteEmail(''), false);
});
