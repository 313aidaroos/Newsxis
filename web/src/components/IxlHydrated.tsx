"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    __ixlHydrated?: () => void;
  }
}

/** Tells /ixl/i18n.js that React has hydrated, so it can translate text without a hydration mismatch. */
export function IxlHydrated() {
  useEffect(() => {
    window.__ixlHydrated?.();
  }, []);
  return null;
}
