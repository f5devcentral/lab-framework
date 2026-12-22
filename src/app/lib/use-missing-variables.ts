"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { findMissingClientVariables } from "@/app/lib/client-variable-resolver";
import { getCandidateKeys } from "@/lib/variable-keys";
import { LOCAL_VARIABLES_STORAGE_KEY } from "@/lib/variables";

const NAME_SEPARATOR = "\u0000";

function splitNames(namesKey: string): string[] {
  return namesKey.length > 0 ? namesKey.split(NAME_SEPARATOR) : [];
}

export type MissingVariablesState = {
  /** Required variable names that currently have no value. */
  missing: string[];
  /** True while a check is in flight. */
  isChecking: boolean;
  /** True when the last check could not reach the server, so `missing` may be incomplete. */
  checkFailed: boolean;
  /** Re-runs the check and returns the missing names, or null if the check failed. */
  recheck: () => Promise<string[] | null>;
};

/**
 * Tracks which of the given required variables have no value, re-checking whenever
 * a relevant variable changes in browser storage (for example after an InputVariable is submitted).
 *
 * @param {string[]} names - The required variable names.
 * @returns {MissingVariablesState} The current validation state.
 */
export function useMissingVariables(names: string[]): MissingVariablesState {
  const namesKey = names.join(NAME_SEPARATOR);
  const requestIdRef = useRef(0);

  const [missing, setMissing] = useState<string[]>([]);
  const [isChecking, setIsChecking] = useState(names.length > 0);
  const [checkFailed, setCheckFailed] = useState(false);

  const recheck = useCallback(async (): Promise<string[] | null> => {
    const currentNames = splitNames(namesKey);
    const requestId = ++requestIdRef.current;

    if (currentNames.length === 0) {
      setMissing([]);
      setIsChecking(false);
      setCheckFailed(false);
      return [];
    }

    setIsChecking(true);
    try {
      const nextMissing = await findMissingClientVariables(currentNames);
      if (requestId === requestIdRef.current) {
        setMissing(nextMissing);
        setCheckFailed(false);
      }
      return nextMissing;
    } catch (error) {
      console.error("unable to check required variables:", error);
      if (requestId === requestIdRef.current) {
        setMissing([]);
        setCheckFailed(true);
      }
      return null;
    } finally {
      if (requestId === requestIdRef.current) {
        setIsChecking(false);
      }
    }
  }, [namesKey]);

  useEffect(() => {
    const checkId = window.setTimeout(() => {
      void recheck();
    }, 0);

    return () => {
      window.clearTimeout(checkId);
    };
  }, [recheck]);

  useEffect(() => {
    if (namesKey.length === 0) {
      return;
    }

    const watchedKeys = new Set(
      [LOCAL_VARIABLES_STORAGE_KEY, ...splitNames(namesKey).flatMap(getCandidateKeys)]
        .filter((key): key is string => typeof key === "string")
        .map((key) => key.toLowerCase())
    );
    const isWatched = (key: string | null | undefined) =>
      typeof key === "string" && watchedKeys.has(key.toLowerCase());

    const onStorage = (event: StorageEvent) => {
      if (isWatched(event.key)) {
        void recheck();
      }
    };

    const onLocalStorageChange = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string }>).detail;
      if (isWatched(detail?.key)) {
        void recheck();
      }
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener("local-storage-change", onLocalStorageChange as EventListener);

    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("local-storage-change", onLocalStorageChange as EventListener);
    };
  }, [namesKey, recheck]);

  return { missing, isChecking, checkFailed, recheck };
}
