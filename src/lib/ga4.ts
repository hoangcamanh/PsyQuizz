// Privacy-first Google Analytics 4 (GA4) helper — strictly NO PII

export const GA_MEASUREMENT_ID = (process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || '').trim();

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

export function trackGaEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): void {
  if (typeof window === 'undefined' || !GA_MEASUREMENT_ID || typeof window.gtag !== 'function') {
    return;
  }

  try {
    window.gtag('event', eventName, {
      anonymize_ip: true,
      ...params
    });
  } catch {
    // Non-blocking
  }
}
