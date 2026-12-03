/**
 * A user as the admin user list shows it (04: "read/search users, status, registered
 * date; no arbitrary password viewing or impersonation").
 *
 * Deliberately narrow. No password hash or its metadata, no phone, no session data:
 * the list exists to answer "who is this and can they sign in", not to profile anyone.
 */
export interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  status: AdminUserStatus;
  emailVerified: boolean;
  /** Locked out by failed sign-ins right now. Clears by itself when the lock expires. */
  locked: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

/**
 * Stored role names (`user_role`). Restated here rather than imported from the server's
 * `rbac.ts` so this contract stays importable by browser code; the repository's mapping
 * fails to compile if the two drift.
 */
export type Role = 'buyer' | 'seller' | 'bank_officer' | 'admin';

export type AdminUserStatus = 'pending_verification' | 'active' | 'suspended' | 'deactivated';

/** The product's names for the stored roles (ADR D3). */
export const ROLE_LABEL: Record<Role, string> = {
  buyer: 'User',
  admin: 'Super admin',
  seller: 'Seller',
  bank_officer: 'Bank officer',
};

export const USER_STATUS_LABEL: Record<AdminUserStatus, string> = {
  pending_verification: 'Awaiting verification',
  active: 'Active',
  suspended: 'Suspended',
  deactivated: 'Deactivated',
};
