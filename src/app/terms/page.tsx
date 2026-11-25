import { LegalPage } from '@/features/legal/components/legal-page';
import { legalMetadata } from '@/features/legal/metadata';
import { termsAndConditions } from '@/features/legal/terms';

export const metadata = legalMetadata(termsAndConditions);

/** Terms & Conditions. Static — the copy is configuration and identical for every visitor. */
export default function TermsPage() {
  return <LegalPage doc={termsAndConditions} />;
}
