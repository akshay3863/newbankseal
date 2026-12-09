import Link from "next/link";
import { Lock } from "lucide-react";

/**
 * Prompt shown to a signed-out visitor while paid plans are off.
 *
 * Access is free with an account, so the card asks for exactly that, and names what an
 * account reveals — the borrower, the full address, the bank's contact and the notice —
 * rather than gesturing at "full details". It promises nothing the product cannot keep:
 * `canViewProtectedDetails` grants these fields to every signed-in user.
 */
export function SignUpCard({ returnTo }: { returnTo: string }) {
  const next = encodeURIComponent(returnTo);

  return (
    <div className="rounded-card bg-brand-600 px-6 py-7 text-center text-white">
      <span className="mx-auto inline-flex size-14 items-center justify-center rounded-full bg-white/15">
        <Lock className="size-6" aria-hidden="true" />
      </span>

      <h2 className="mt-4 font-display text-h4 font-extrabold">
        See every detail, free
      </h2>

      <p className="mx-auto mt-3 max-w-[17rem] text-sm leading-relaxed text-white/90">
        Create a free account to view the borrower&apos;s name, full address,
        bank contact and auction notice for every listing.
      </p>

      <Link
        href="/sign-up"
        className="mt-5 inline-flex h-control-lg items-center gap-2 rounded-btn bg-cta px-6 text-base font-semibold text-white transition-colors hover:bg-cta-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Sign up free
      </Link>

      <p className="mt-4 text-meta text-white/80">
        Already have an account?{" "}
        <Link
          href={`/sign-in?next=${next}`}
          className="inline-flex min-h-control items-center font-semibold text-white underline underline-offset-4"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
