import { useEffect, useRef } from "react";

/**
 * Runs [onPoll] on an interval only while the browser tab is visible.
 * When the user returns to the tab, runs once immediately so data is fresh.
 * Stops all polling when [enabled] is false.
 */
export function useVisibilityAwarePoll(
  onPoll: () => void,
  intervalMs: number,
  enabled = true
) {
  const onPollRef = useRef(onPoll);
  onPollRef.current = onPoll;

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return;

    const runIfVisible = () => {
      if (typeof document === "undefined" || document.hidden) return;
      onPollRef.current();
    };

    const id = setInterval(runIfVisible, intervalMs);

    const onVisibility = () => {
      if (!document.hidden) onPollRef.current();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, intervalMs]);
}

/** Admin map / logs background refresh (tab must be visible). */
export const ADMIN_BACKGROUND_POLL_MS = 30_000;
