import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { ContactForm } from '@/features/contact/contact-form';
import { breadcrumbList, JsonLd } from '@/lib/seo/structured-data';
import { siteConfig } from '@/lib/site-config';
import { getCurrentSession } from '@/server/auth/current-user';
import { getProfile } from '@/server/services/account-security-service';

export const metadata: Metadata = {
  title: 'Contact us',
  description: `Send a message to ${siteConfig.name} about the site, your account or a listing.`,
  alternates: { canonical: '/contact' },
};

const TRAIL = [{ label: 'Home', href: '/' }, { label: 'Contact us' }];

export default async function ContactPage() {
  const session = await getCurrentSession();
  const profile = session ? await getProfile(session) : null;
  return (
    <Container className="py-block">
      <JsonLd data={breadcrumbList(TRAIL, '/contact')} />
      <Breadcrumb items={TRAIL} />
      <div className="mx-auto mt-block max-w-xl">
        <h1 className="font-display text-h2 font-extrabold text-ink-900">Contact us</h1>
        <p className="mt-3 mb-block text-body text-ink-600">
          To bid on or visit an asset, contact the bank named in its notice. For how auctions work, see the{' '}
          <Link href="/help/faq" className="text-brand-600 underline underline-offset-2">
            common questions
          </Link>
          . For anything else, write to us here.
        </p>
        <Card className="p-card">
          <ContactForm profile={profile} />
        </Card>
      </div>
    </Container>
  );
}
