"use client";

import { useCallback, useEffect, useState } from "react";
import { hasTemplatePlaceholders, resolveClientTemplate } from "@/app/lib/client-variable-resolver";

type ResolvedTemplateTextProps = {
  template: string;
  className?: string;
  loadingText?: string;
};

/**
 * Shows a string with its template placeholders (for example `${process.env["PETNAME"]}`) replaced by variable values.
 * Uses the same lookup as the API checks, so the text matches the URL that will be called.
 * If a variable has no value, the original text is shown with a note naming the missing variable.
 * The text updates when variables in browser storage change.
 *
 * @param {ResolvedTemplateTextProps} props - The properties object.
 * @param {string} props.template - The text to resolve.
 * @param {string} [props.className] - Class names for the text.
 * @param {string} [props.loadingText="resolving..."] - Text shown while values are looked up.
 * @returns {JSX.Element} The rendered text.
 */
export function ResolvedTemplateText({ template, className, loadingText = "resolving..." }: ResolvedTemplateTextProps) {
  const needsResolving = hasTemplatePlaceholders(template);
  const [resolved, setResolved] = useState<{ template: string; value: string | null; error: string | null } | null>(null);

  const resolve = useCallback(async () => {
    try {
      const value = await resolveClientTemplate(template);
      setResolved({ template, value, error: null });
    } catch (error) {
      setResolved({ template, value: null, error: error instanceof Error ? error.message : "Unable to resolve variables" });
    }
  }, [template]);

  useEffect(() => {
    if (!needsResolving) {
      return;
    }

    const loadId = window.setTimeout(() => {
      void resolve();
    }, 0);
    const onChange = () => {
      void resolve();
    };

    window.addEventListener("storage", onChange);
    window.addEventListener("local-storage-change", onChange);

    return () => {
      window.clearTimeout(loadId);
      window.removeEventListener("storage", onChange);
      window.removeEventListener("local-storage-change", onChange);
    };
  }, [needsResolving, resolve]);

  if (!needsResolving) {
    return <span className={className}>{template}</span>;
  }

  // Ignore a result that belongs to an earlier template.
  const current = resolved?.template === template ? resolved : null;

  if (current === null) {
    return <span className={className}>{loadingText}</span>;
  }

  if (current.error !== null) {
    return (
      <span className={className}>
        {template}{" "}
        <span role="alert" className="rounded bg-red-50 px-1 text-red-600">
          {current.error}
        </span>
      </span>
    );
  }

  return <span className={className}>{current.value}</span>;
}
