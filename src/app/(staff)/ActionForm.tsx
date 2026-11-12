"use client";

import { useActionState, type ReactNode } from "react";

export type ActionResult = { error?: string; ok?: string } | null;

/** A form that shows the server action's success or error message. */
export function ActionForm({
  action,
  children,
  submit,
  disabled,
  secondary,
  danger,
  confirm,
}: {
  action: (p: ActionResult, fd: FormData) => Promise<ActionResult>;
  children?: ReactNode;
  submit: string;
  secondary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0 }}>
        {children}
        <div className="row">
          {!disabled && (
            <button className={danger ? "btn" : secondary ? "btn secondary" : "btn"} disabled={pending}>
              {pending ? "Saving…" : submit}
            </button>
          )}
          {state?.ok && <span className="notice ok">{state.ok}</span>}
          {state?.error && <span className="notice">{state.error}</span>}
        </div>
      </fieldset>
    </form>
  );
}
