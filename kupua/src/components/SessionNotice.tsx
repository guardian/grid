import { useEffect, useState } from "react";
import { ToastNotice } from "@/components/ToastContainer";
import { reloadForAccountChange, startInteractiveSignIn, useSessionRenewalStore } from "@/lib/session-renewal";

const buttonClass = "ml-2 px-2 py-0.5 rounded border border-grid-text-bright/60 hover:bg-white/10";

export function SessionNotice() {
  const phase = useSessionRenewalStore(state => state.phase);
  const popupBlocked = useSessionRenewalStore(state => state.popupBlocked);
  const held = useSessionRenewalStore(state => state.held);
  const loginUrl = useSessionRenewalStore(state => state.loginUrl);
  const [hidden, setHidden] = useState(false);
  useEffect(() => setHidden(false), [phase]);
  if (hidden || phase === "idle" || phase === "renewing") return null;
  const waiting = held ? ` Your ${held === 1 ? "change" : `${held} changes`} will be sent afterwards.` : "";
  const message = phase === "needs-signin" && loginUrl
    ? <>Your session has expired. {held ? `Sign in and your ${held === 1 ? "change" : `${held} changes`} will be sent.` : "Sign in again to keep editing."}
      {popupBlocked && <> Allow pop-ups for this site, then try again.</>}
      <button type="button" className={buttonClass} onClick={startInteractiveSignIn}>Sign in</button></>
    : phase === "needs-signin"
      ? <>Your session has expired and could not be renewed here. Reload the page to sign in.
        <button type="button" className={buttonClass} onClick={reloadForAccountChange}>Reload</button></>
      : phase === "signing-in"
        ? <>Finish signing in in the other window.{waiting}</>
        : <>Your session was renewed, but the account could not be confirmed as the same one. Reload to continue.
          <button type="button" className={buttonClass} onClick={reloadForAccountChange}>Reload</button></>;
  // Without a persistent Sign in or Reload action the user would have no way back, so the actionable states cannot be dismissed.
  const dismissible = phase === "signing-in";
  return <div className="fixed inset-0 z-[60] flex items-center justify-center pointer-events-none" data-testid="session-notice">
    <div className="pointer-events-auto max-w-md w-full mx-4">
      <ToastNotice category="error" message={message} onDismiss={() => setHidden(true)} dismissible={dismissible} className="w-full" />
    </div>
  </div>;
}
