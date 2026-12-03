/** A labelled checkbox for forms. Read its value as `formData.get(name) === 'on'`. */
export function FormCheckbox({
  name,
  label,
  error,
  defaultChecked,
}: {
  name: string;
  label: React.ReactNode;
  error?: string;
  defaultChecked?: boolean;
}) {
  return (
    <div>
      {/* Padded rather than bare, so the tap area reaches the comfortable minimum
          without the 16px box growing into something that reads as a button. */}
      <label className="flex cursor-pointer items-start gap-2.5 rounded-btn py-1.5 transition-colors hover:bg-ink-50">
        <input
          type="checkbox"
          name={name}
          defaultChecked={defaultChecked}
          aria-invalid={Boolean(error)}
          className="mt-0.5 size-4 shrink-0 rounded border-border-strong text-brand-600 focus-visible:ring-2 focus-visible:ring-brand-500/30"
        />
        <span className="text-xs leading-relaxed text-ink-600">{label}</span>
      </label>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-medium text-danger-500">
          {error}
        </p>
      ) : null}
    </div>
  );
}
