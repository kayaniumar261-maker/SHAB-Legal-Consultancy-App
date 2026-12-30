import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import {
  acknowledgeDeadline,
  getPracticeAlerts,
  type PracticeAlert,
} from "../services/practiceControlsService";
import "./PracticeControls.css";

type Option = { id: string; full_name: string };
type Matter = {
  client_id: string; id: string; case_number: string; matter_number: string | null };
type Expiry = {
  id: string;
  client_id: string;
  kind: string;
  label: string;
  expires_on: string;
  retired_at: string | null;
};
type Step = {
  template_key: string;
  step: number;
  title: string;
  days_after: number;
};
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const dateLabel = (date: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dubai",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));
const errText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : typeof error === "object" && error !== null && "message" in error
      ? String(error.message)
      : "Unable to complete this action.";
export function PracticeControls() {
  const [alerts, setAlerts] = useState<PracticeAlert[]>([]),
    [clients, setClients] = useState<Option[]>([]),
    [staff, setStaff] = useState<Option[]>([]),
    [cases, setCases] = useState<Matter[]>([]),
    [expiries, setExpiries] = useState<Expiry[]>([]),
    [steps, setSteps] = useState<Step[]>([]);
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const [client, setClient] = useState(""),
    [kind, setKind] = useState("Power of attorney"),
    [label, setLabel] = useState(""),
    [expires, setExpires] = useState(""),
    [owner, setOwner] = useState("");
  const [matter, setMatter] = useState(""),
    [template, setTemplate] = useState(""),
    [start, setStart] = useState(today),
    [assignee, setAssignee] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [a, c, s, m, e, t] = await Promise.all([
        getPracticeAlerts(),
        supabase.from("clients").select("id,full_name").order("full_name"),
        supabase
          .from("staff")
          .select("id,full_name")
          .eq("status", "active")
          .order("full_name"),
        supabase
          .from("cases")
          .select("id,client_id,case_number,matter_number")
          .eq("is_archived", false)
          .neq("status", "closed")
          .order("created_at", { ascending: false }),
        supabase
          .from("client_expiries")
          .select("*")
          .is("retired_at", null)
          .order("expires_on"),
        supabase.from("court_workflow_steps").select("*").order("step"),
      ]);
      for (const result of [c, s, m, e, t])
        if (result.error) throw result.error;
      setAlerts(a);
      setClients(c.data ?? []);
      setStaff(s.data ?? []);
      setCases(m.data ?? []);
      setExpiries(e.data ?? []);
      setSteps(t.data ?? []);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function run(action: () => Promise<void>, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      setMessage(success);
      await load();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }
  function saveExpiry(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const { error } = await supabase
        .from("client_expiries")
        .insert({
          client_id: client,
          kind,
          label: label.trim(),
          expires_on: expires,
          assigned_staff_id: owner,
        });
      if (error) throw error;
      setLabel("");
      setExpires("");
    }, "Expiry recorded. Alerts begin 60 days before expiry.");
  }
  function applyWorkflow(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const { error } = await supabase.rpc("apply_court_workflow", {
        p_case_id: matter,
        p_template: template,
        p_start: start,
        p_staff_id: assignee,
      });
      if (error) throw error;
    }, "Workflow tasks created. Review them in Tasks.");
  }
  return (
    <main className="practice-controls">
      <header>
        <h1>Practice controls</h1>
        <p>Deadlines, document renewals and court checklists.</p>
        <button onClick={() => void load()} disabled={loading || busy}>
          Refresh
        </button>
      </header>
      {error && (
        <div role="alert" className="practice-error">
          {error}
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {loading && <p role="status">Loading controls…</p>}
      <section>
        <h2>Deadline alerts & acknowledgements</h2>
        <p>
          In-app alerts refresh when you open this page or the notification
          centre. They are not background email or push messages. Acknowledging
          confirms responsibility; it does not complete the work or remove
          overdue warnings.
        </p>
        <p>
          Limitation dates: 30 days’ notice, administrator escalation at 7 days
          if unacknowledged. Hearings: the recorded reminder time, escalating
          during the final hour (or the shorter reminder period). Missing owners
          and overdue items go to administrators.
        </p>
        {!loading && !error && !alerts.length && (
          <p>No alerts currently assigned or escalated to you.</p>
        )}
        <div className="practice-cards">
          {alerts.map((a) => (
            <article
              key={a.source_key}
              className={`practice-alert ${a.severity}`}
            >
              <small>
                {a.kind} · {a.severity}
              </small>
              <h3>{a.title}</h3>
              <p>{dateLabel(a.due_at)} UAE</p>
              <p>Responsible: {a.owner_name}</p>
              <div className="practice-actions">
                <Link to={a.path}>Open record</Link>
                {a.acknowledged_at ? (
                  <span>Acknowledged {dateLabel(a.acknowledged_at)}</span>
                ) : a.can_acknowledge ? (
                  <button
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => acknowledgeDeadline(a),
                        "Responsibility acknowledged.",
                      )
                    }
                  >
                    Acknowledge responsibility
                  </button>
                ) : (
                  <span>Awaiting responsible person</span>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
      <section>
        <h2>Document expiry register</h2>
        <p>
          Record expiry dates from the actual document. Use a short label, not a
          passport or Emirates ID number. Renewals remain separate records for
          history; retire the old reminder after recording the replacement.
        </p>
        <form onSubmit={saveExpiry}>
          <fieldset disabled={busy || loading}>
            <div className="practice-fields">
              <label>
                Client
                <select
                  required
                  value={client}
                  onChange={(e) => setClient(e.target.value)}
                >
                  <option value="">Choose client</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Document type
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  {[
                    "Power of attorney",
                    "Emirates ID",
                    "Passport",
                    "Trade licence",
                  ].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Document label
                <input
                  required
                  maxLength={160}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Company licence renewal"
                />
              </label>
              <label>
                Expiry date
                <input
                  required
                  type="date"
                  value={expires}
                  onChange={(e) => setExpires(e.target.value)}
                />
              </label>
              <label>
                Responsible person
                <select
                  required
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                >
                  <option value="">Choose person</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button type="submit">Record expiry</button>
          </fieldset>
        </form>
        <div className="practice-cards">
          {expiries.map((e) => (
            <article key={e.id}>
              <h3>
                {e.kind} · {e.label}
              </h3>
              <p>{clients.find((c) => c.id === e.client_id)?.full_name}</p>
              <p>Expires {e.expires_on}</p>
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Retire this reminder? Record the replacement first if the document was renewed.",
                    )
                  )
                    void run(async () => {
                      const { data, error } = await supabase
                        .from("client_expiries")
                        .update({ retired_at: new Date().toISOString() })
                        .eq("id", e.id)
                        .select("id");
                      if (error) throw error;
                      if (!data?.length)
                        throw new Error(
                          "Only the record creator or an administrator can retire this reminder.",
                        );
                    }, "Reminder retired; history retained.");
                }}
              >
                Retire reminder
              </button>
            </article>
          ))}
        </div>
      </section>
      <section>
        <h2>Court workflow templates</h2>
        <p>
          Preview the checklist before creating tasks. Dates are operational
          targets at 5 PM UAE time, not calculated statutory or court deadlines.
          The responsible lawyer must confirm and adjust them.
        </p>
        <form onSubmit={applyWorkflow}>
          <fieldset disabled={busy || loading}>
            <div className="practice-fields">
              <label>
                Case
                <select
                  required
                  value={matter}
                  onChange={(e) => setMatter(e.target.value)}
                >
                  <option value="">Choose case</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {clients.find(client => client.id === c.client_id)?.full_name} · {c.case_number} · {c.matter_number}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Template
                <select
                  required
                  value={template}
                  onChange={(e) => setTemplate(e.target.value)}
                >
                  <option value="">Choose template</option>
                  {[...new Set(steps.map((s) => s.template_key))].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                Start date
                <input
                  required
                  type="date"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              <label>
                Assign tasks to
                <select
                  required
                  value={assignee}
                  onChange={(e) => setAssignee(e.target.value)}
                >
                  <option value="">Choose person</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <ol>
              {steps
                .filter((s) => s.template_key === template)
                .map((s) => (
                  <li key={s.step}>
                    {s.title} —{" "}
                    {start
                      ? new Date(
                          Date.parse(start + "T12:00:00Z") +
                            s.days_after * 86400000,
                        )
                          .toISOString()
                          .slice(0, 10)
                      : `day ${s.days_after}`}{" "}
                    at 17:00 UAE
                  </li>
                ))}
            </ol>
            <button type="submit">Create checklist tasks</button>{" "}
            <Link to="/tasks">Review tasks</Link>
          </fieldset>
        </form>
      </section>
      <section>
        <h2>Client portal</h2>
        <p>
          Not enabled. External access is held until client-specific
          permissions, approved document sharing, invoice isolation and
          access-revocation tests pass the security review.
        </p>
      </section>
    </main>
  );
}
