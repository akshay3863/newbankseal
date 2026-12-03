/** The events 07 asks for. Names and counts only: never an email, a name or a search's text. */
export type AnalyticsEvent =
  | 'view_property'
  | 'search'
  | 'filter_apply'
  | 'save_property'
  | 'register'
  | 'alert_opt_in'
  | 'source_notice_click';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/** Does nothing until Google Analytics has been set up and loaded (`analytics.tsx`). */
export function track(event: AnalyticsEvent, params: Record<string, string> = {}): void {
  window.gtag?.('event', event, params);
}
