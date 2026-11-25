import { LegalPage } from '@/features/legal/components/legal-page';
import { legalMetadata } from '@/features/legal/metadata';
import { privacyPolicy } from '@/features/legal/privacy-policy';

export const metadata = legalMetadata(privacyPolicy);

/** Privacy policy. Static — the copy is configuration and identical for every visitor. */
export default function PrivacyPolicyPage() {
  return <LegalPage doc={privacyPolicy} />;
}
