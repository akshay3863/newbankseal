'use client';

import { useState } from 'react';
import type { z } from 'zod';
import { requestApi } from '@/lib/csrf-client';
import type { ErrorCode } from '@/lib/errors';

interface RequestState {
  pending: boolean;
  error: string | null;
  /**
   * What kind of failure `error` is, for a caller that offers a different way out
   * for each — retry, sign in again, or refresh. `NETWORK` means the server was never
   * reached; `INVALID` that the input failed the schema before sending.
   */
  code: ErrorCode | 'NETWORK' | 'INVALID' | null;
  fieldErrors: Record<string, string[] | undefined>;
}

const IDLE: RequestState = { pending: false, error: null, code: null, fieldErrors: {} };

/**
 * A mutation from a form or button: pending state, one message, and errors by field.
 *
 * `schema` checks the input before sending, for instant feedback only — the input is sent
 * as typed, not as parsed, because the server runs the same schema and expects the same
 * shape (a local date-time string, not the `Date` it parses into).
 *
 * Resolves to `null` when anything went wrong, and the state says what.
 */
export function useApiRequest() {
  const [state, setState] = useState<RequestState>(IDLE);

  async function send<T>(
    path: string,
    { method = 'POST', body, schema }: { method?: 'POST' | 'PATCH' | 'DELETE'; body?: unknown; schema?: z.ZodTypeAny } = {},
  ): Promise<{ data: T } | null> {
    if (schema) {
      const parsed = schema.safeParse(body);
      if (!parsed.success) {
        const { fieldErrors, formErrors } = parsed.error.flatten();
        setState({ pending: false, error: formErrors[0] ?? 'Check the highlighted fields.', code: 'INVALID', fieldErrors });
        return null;
      }
    }

    setState({ ...IDLE, pending: true });
    try {
      const result = await requestApi<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      if (result.error) {
        setState({
          pending: false,
          error: result.error.message,
          code: result.error.code,
          fieldErrors: result.error.fieldErrors ?? {},
        });
        return null;
      }
      setState(IDLE);
      return { data: result.data };
    } catch {
      setState({ ...IDLE, error: 'We could not reach the server. Please check your connection and try again.', code: 'NETWORK' });
      return null;
    }
  }

  return { ...state, send };
}

/** A text field's value, or undefined when the form has no such field. */
export function text(form: FormData, name: string): string | undefined {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : undefined;
}

/** A number field's value; blank is `null`. */
export function number(form: FormData, name: string): number | null {
  const value = text(form, name);
  return value ? Number(value) : null;
}
