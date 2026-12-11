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

/** A listing as the user popup names it. Any status: an admin sees drafts and closed lots too. */
export interface AdminUserListingRef {
  id: string;
  slug: string;
  title: string;
  cityName: string;
  status: 'draft' | 'published' | 'closed' | 'cancelled';
  /** When it was saved, or when the enquiry was sent. */
  at: string;
}

export interface AdminUserEnquiryRef extends AdminUserListingRef {
  enquiryStatus: 'new' | 'contacted' | 'qualified' | 'closed';
}

/**
 * One user as the admin "View" popup shows them.
 *
 * Wider than `AdminUserRow` on purpose, and only reachable one user at a time: the phone
 * and the user's activity answer "who is interested in what" for follow-up, which the list
 * should not expose in bulk. Still no password data and no session data.
 *
 * `city` and `state` are where the user says they are, asked at sign-up (null for older
 * accounts). `cities` is derived from what they saved, enquired about and searched for,
 * most frequent first: where they are looking, which need not be where they live.
 */
export interface AdminUserDetail extends AdminUserRow {
  city: string | null;
  state: string | null;
  phone: string | null;
  phoneVerified: boolean;
  /** The latest phone typed into an enquiry, when the account has none of its own. */
  enquiryPhone: string | null;
  marketingOptIn: boolean;
  cities: ReadonlyArray<{ name: string; slug: string }>;
  savedListings: AdminUserListingRef[];
  interestedListings: AdminUserEnquiryRef[];
  savedSearchCount: number;
}

export const ENQUIRY_STATUS_LABEL: Record<AdminUserEnquiryRef['enquiryStatus'], string> = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  closed: 'Closed',
};
