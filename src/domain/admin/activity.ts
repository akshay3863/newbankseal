/** One line of the dashboard's "Latest activity" (04), from the audit log. */
export interface AdminActivity {
  id: string;
  label: string;
  actorName: string | null;
  /** Set when the entry is about a listing that still exists. */
  listing: { id: string; title: string } | null;
  createdAt: string;
}

/** The actions worth showing an editor. Sign-ins and security events stay in the log. */
export const ACTIVITY_LABEL: Record<string, string> = {
  'listing.created': 'Created a draft',
  'listing.updated': 'Edited',
  'listing.published': 'Published',
  'listing.unpublished': 'Unpublished',
  'listing.closed': 'Closed',
  'listing.cancelled': 'Cancelled',
  'listing.reinstated': 'Reinstated',
  'listing.deleted': 'Deleted a listing',
  'auction.created': 'Added an auction',
  'auction.updated': 'Edited an auction',
  'auction.cancelled': 'Cancelled an auction',
  'media.uploaded': 'Added an image',
  'media.deleted': 'Removed an image',
  'bank.created': 'Added a bank',
  'bank.updated': 'Edited a bank',
  'bank.deleted': 'Deleted a bank',
  'branch.created': 'Added a bank branch',
  'branch.updated': 'Edited a bank branch',
  'branch.deleted': 'Deleted a bank branch',
  'location.created': 'Added a city',
  'location.updated': 'Edited a city',
  'location.deleted': 'Deleted a city',
  'article.saved': 'Saved an article',
  'article.deleted': 'Deleted an article',
  'job.saved': 'Saved a job',
  'job.deleted': 'Deleted a job',
  'application.updated': 'Answered a job application',
  'enquiry.updated': 'Updated a message',
};
