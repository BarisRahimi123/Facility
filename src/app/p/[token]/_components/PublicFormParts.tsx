'use client';

import { HONEYPOT_FIELD } from '@/lib/grants/publicationSchemas';

// Building blocks for the public forms. Native inputs are used throughout, so
// keyboard and screen-reader behaviour is the browser's own. Borders use
// `muted-foreground`, which keeps field outlines above 3:1 against the page.

export const PUBLIC_TEXTAREA_CLASS =
  'block w-full rounded-md border border-muted-foreground bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

export interface ChoiceOption {
  value: string;
  label: string;
}

interface ChoiceGroupProps {
  /** Shared `name` of the radio inputs. Also prefixes their ids. */
  name: string;
  legend: string;
  hint?: string;
  options: ChoiceOption[];
  value: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** A single-choice question as a fieldset of radio buttons. Arrow keys move between the choices. */
export function ChoiceGroup({ name, legend, hint, options, value, onChange, disabled }: ChoiceGroupProps) {
  const hintId = hint ? `${name}-hint` : undefined;
  return (
    <fieldset className="space-y-2" aria-describedby={hintId}>
      <legend className="text-base font-semibold text-foreground">{legend}</legend>
      {hint && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      <div className="space-y-2">
        {options.map((option) => {
          const inputId = `${name}-${option.value}`;
          return (
            <label
              key={option.value}
              htmlFor={inputId}
              className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-md border border-muted-foreground bg-background px-3 py-2 text-base text-foreground has-[:checked]:border-primary has-[:checked]:ring-1 has-[:checked]:ring-primary has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary"
            >
              <input
                id={inputId}
                type="radio"
                name={name}
                value={option.value}
                checked={value === option.value}
                onChange={() => onChange(option.value)}
                disabled={disabled}
                className="h-5 w-5 flex-shrink-0 accent-primary"
              />
              <span>{option.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

interface HoneypotFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
}

/**
 * A field people never see or reach: off screen, out of the tab order, and
 * hidden from assistive technology. Automated senders tend to fill it in.
 */
export function HoneypotField({ id, value, onChange }: HoneypotFieldProps) {
  return (
    <div aria-hidden="true" className="absolute left-[-9999px] top-auto h-px w-px overflow-hidden">
      <label htmlFor={id}>Leave this field empty</label>
      <input
        id={id}
        type="text"
        name={HONEYPOT_FIELD}
        tabIndex={-1}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

interface FormErrorProps {
  id: string;
  message: string | null;
}

/** Error text in an alert region that is always in the page, so a new message is announced. */
export function FormError({ id, message }: FormErrorProps) {
  return (
    <div id={id} role="alert">
      {message && (
        <p className="rounded-md border-2 border-destructive bg-background px-3 py-2 text-base font-medium text-foreground">
          <span className="font-semibold">There is a problem: </span>
          {message}
        </p>
      )}
    </div>
  );
}

interface FormConfirmationProps {
  /** Receives focus when a message appears. */
  headingRef: React.RefObject<HTMLParagraphElement>;
  title: string | null;
  detail: string;
}

/** Confirmation in a polite live region that is always in the page, so the message is announced. */
export function FormConfirmation({ headingRef, title, detail }: FormConfirmationProps) {
  return (
    <div role="status" aria-live="polite">
      {title && (
        <div className="space-y-1 rounded-md border-2 border-primary bg-background px-4 py-3 text-foreground">
          <p ref={headingRef} tabIndex={-1} className="text-base font-semibold focus:outline-none">
            {title}
          </p>
          <p className="text-base">{detail}</p>
        </div>
      )}
    </div>
  );
}

export interface SubmissionOutcome {
  ok: boolean;
  /** Message to show when `ok` is false. */
  error: string | null;
}

/** Posts one public form as JSON and turns the response into a message. */
export async function postPublicForm(url: string, payload: Record<string, unknown>): Promise<SubmissionOutcome> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (response.ok) return { ok: true, error: null };
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    return { ok: false, error: body?.error ?? 'We could not send your submission. Please try again.' };
  } catch {
    return { ok: false, error: 'We could not reach the server. Check your connection and try again.' };
  }
}
