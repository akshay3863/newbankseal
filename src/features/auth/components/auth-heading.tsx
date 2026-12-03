/** Title block for the single-purpose auth pages: forgot password, reset, confirm email. */
export function AuthHeading({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <header className="mb-7">
      <h1 className="font-display text-h3 font-extrabold text-ink-900">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-500">{children}</p>
    </header>
  );
}
