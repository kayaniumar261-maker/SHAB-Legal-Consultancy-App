import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { supabase } from "../lib/supabase";
import { shabLogoUrl } from "../constants/branding";
import { getAuthSetupRedirectUrl } from "../services/authRedirectService";
import {
  downloadPortalDocument,
  portalRequest,
  type PortalData,
} from "../services/clientPortalService";
import "./ClientPortal.css";

export function PortalContent({
  data,
  preview = false,
}: {
  data: PortalData;
  preview?: boolean;
}) {
  const [tab, setTab] = useState("Cases");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const clientName = (id: string) =>
    data.clients.find((c) => c.id === id)?.name || "";
  const money = (n: number, currency: string) =>
    `${currency} ${Number(n ?? 0).toLocaleString("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return (
    <>
      <nav className="portal-tabs" aria-label="Client portal sections">
        {["Cases", "Documents", "Invoices"].map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t);
              setError("");
            }}
          >
            {t}
            <span>
              {t === "Cases"
                ? data.updates.length
                : t === "Documents"
                  ? data.documents.length
                  : data.invoices.length}
            </span>
          </button>
        ))}
      </nav>
      {error && (
        <p role="alert" className="portal-error">
          {error}
        </p>
      )}
      <div className="portal-cards">
        {tab === "Cases" &&
          (data.updates.length ? (
            data.updates.map((u) => (
              <article key={u.id} className="portal-card">
                <small>{clientName(u.client_id)}</small>
                <div className="portal-card-title">
                  <h2>{u.title}</h2>
                  <span className="portal-status">{u.status}</span>
                </div>
                <p className="portal-summary" dir="auto">
                  {u.summary}
                </p>
                <small>
                  Published{" "}
                  {new Date(u.published_at).toLocaleString("en-AE", {
                    timeZone: "Asia/Dubai",
                  })}{" "}
                  · UAE time
                </small>
              </article>
            ))
          ) : (
            <p className="portal-empty">
              No case updates have been shared yet.
            </p>
          ))}
        {tab === "Documents" &&
          (data.documents.length ? (
            data.documents.map((d) => (
              <article key={d.id} className="portal-card">
                <small>{clientName(d.client_id)}</small>
                <h2 dir="auto">{d.name}</h2>
                <button
                  disabled={preview || !!busy}
                  onClick={async () => {
                    setError("");
                    setBusy(d.id);
                    try {
                      await downloadPortalDocument(d.id, d.name);
                    } catch (e) {
                      setError(
                        e instanceof Error ? e.message : "Download failed",
                      );
                    } finally {
                      setBusy("");
                    }
                  }}
                >
                  {preview
                    ? "Download available to client"
                    : busy === d.id
                      ? "Downloading…"
                      : "Download document"}
                </button>
              </article>
            ))
          ) : (
            <p className="portal-empty">No documents have been shared yet.</p>
          ))}
        {tab === "Invoices" &&
          (data.invoices.length ? (
            data.invoices.map((i) => (
              <article key={i.id} className="portal-card">
                <small>{clientName(i.client_id)}</small>
                <div className="portal-card-title">
                  <h2>{i.number}</h2>
                  <span className="portal-status">{i.status}</span>
                </div>
                <dl className="portal-invoice">
                  <div>
                    <dt>Total</dt>
                    <dd>{money(i.total, i.currency)}</dd>
                  </div>
                  <div>
                    <dt>Paid</dt>
                    <dd>{money(i.paid, i.currency)}</dd>
                  </div>
                  <div>
                    <dt>Credited</dt>
                    <dd>{money(i.credited, i.currency)}</dd>
                  </div>
                  <div>
                    <dt>Balance</dt>
                    <dd>{money(i.balance, i.currency)}</dd>
                  </div>
                  <div>
                    <dt>Issued</dt>
                    <dd>{i.issue_date || "—"}</dd>
                  </div>
                  <div>
                    <dt>Due</dt>
                    <dd>{i.due_date || "—"}</dd>
                  </div>
                </dl>
              </article>
            ))
          ) : (
            <p className="portal-empty">No invoices have been shared yet.</p>
          ))}
      </div>
      <p className="portal-footnote">
        For questions or urgent updates, contact your SHAB case team. This
        portal shows information shared by the firm.
      </p>
    </>
  );
}
export function ClientPortal() {
  const { user, loading, signOut } = useAuth();
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "register">("login");
  const generation = useRef(0);
  async function refresh() {
    const n = ++generation.current;
    setBusy(true);
    setError("");
    setData(null);
    try {
      const next = await portalRequest<PortalData>("read");
      if (n === generation.current) setData(next);
    } catch (e) {
      if (n === generation.current)
        setError(e instanceof Error ? e.message : "Unable to load portal");
    } finally {
      if (n === generation.current) setBusy(false);
    }
  }
  useEffect(() => {
    setData(null);
    setError("");
    if (user) void refresh();
    return () => {
      ++generation.current;
    };
  }, [user?.id]);
  useEffect(() => {
    if (!user) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 60000);
    return () => clearInterval(timer);
  }, [user?.id]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result =
        mode === "login"
          ? await supabase.auth.signInWithPassword({
              email: email.trim(),
              password,
            })
          : await supabase.auth.signUp({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (mode === "register")
        setNotice(
          "Check your email to confirm your account, then return to this portal. SHAB must approve your email before any information is visible.",
        );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="client-portal">
      <header className="portal-header">
        <img src={shabLogoUrl} alt="SHAB Legal Consultants FZC" />
        <div>
          <p>SHAB LEGAL CONSULTANTS FZC</p>
          <h1>Client portal</h1>
        </div>
        {user && (
          <button
            onClick={() => {
              setData(null);
              void signOut().catch((e) => setError(e.message));
            }}
          >
            Sign out
          </button>
        )}
      </header>
      {loading ? (
        <p role="status">Checking your session…</p>
      ) : !user ? (
        <section className="portal-card portal-login">
          <h2>
            {mode === "login" ? "Welcome back" : "Create your client login"}
          </h2>
          <p>Use the email address approved by your SHAB team.</p>
          <form onSubmit={submit}>
            <label>
              Email address
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                minLength={mode === "register" ? 12 : 1}
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <button className="portal-primary" disabled={busy}>
              {busy
                ? "Please wait…"
                : mode === "login"
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>
          <button
            disabled={busy}
            onClick={() => setMode(mode === "login" ? "register" : "login")}
          >
            {mode === "login"
              ? "First time? Create your login"
              : "Already registered? Sign in"}
          </button>
          <button
            disabled={busy || !email.trim()}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                const r = await supabase.auth.resetPasswordForEmail(
                  email.trim(),
                  { redirectTo: getAuthSetupRedirectUrl() },
                );
                if (r.error) throw r.error;
                setNotice(
                  "If this account exists, check your email for the password-reset link.",
                );
              } catch (e) {
                setError(e instanceof Error ? e.message : "Reset failed");
              } finally {
                setBusy(false);
              }
            }}
          >
            Forgot password
          </button>
          <Link to="/login">Staff sign in</Link>
        </section>
      ) : (
        <>
          <div className="portal-toolbar">
            <p>{user.email}</p>
            <button disabled={busy} onClick={() => void refresh()}>
              {busy ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          {data && <PortalContent data={data} />}
        </>
      )}
      {error && (
        <p role="alert" className="portal-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="portal-notice">
          {notice}
        </p>
      )}
    </main>
  );
}
