import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import {
  portalRequest,
  type PortalData,
  type PortalManagement,
} from "../services/clientPortalService";
import { PortalContent } from "./ClientPortal";
import "./ClientPortal.css";
type Choice = { id: string; label: string };
export function ClientPortalAdmin() {
  const [clients, setClients] = useState<Choice[]>([]);
  const [client, setClient] = useState("");
  const [cases, setCases] = useState<Choice[]>([]);
  const [docs, setDocs] = useState<Choice[]>([]);
  const [invoices, setInvoices] = useState<Choice[]>([]);
  const [management, setManagement] = useState<PortalManagement | null>(null);
  const [preview, setPreview] = useState<PortalData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("");
  const [caseId, setCaseId] = useState("");
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState("In progress");
  const [summary, setSummary] = useState("");
  const [kind, setKind] = useState("document");
  const [record, setRecord] = useState("");
  const [approved, setApproved] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    let active = true;
    void supabase
      .from("clients")
      .select("id,full_name")
      .order("full_name")
      .then((r) => {
        if (!active) return;
        if (r.error) setError(r.error.message);
        else
          setClients(
            (r.data || []).map((c) => ({ id: c.id, label: c.full_name })),
          );
      });
    return () => {
      active = false;
    };
  }, []);
  async function load(id: string) {
    const seq = ++generation.current;
    setBusy(true);
    setError("");
    setManagement(null);
    setPreview(null);
    try {
      const results = await Promise.all([
        portalRequest<PortalManagement>("manage", { client_id: id }),
        supabase
          .from("cases")
          .select("id,case_number,matter_number,case_type")
          .eq("client_id", id),
        supabase
          .from("documents")
          .select("id,name")
          .eq("client_id", id)
          .eq("is_confidential", false)
          .eq("is_archived", false),
        supabase
          .from("invoices")
          .select("id,invoice_number")
          .eq("client_id", id)
          .neq("status", "draft"),
      ]);
      for (const r of results.slice(1))
        if ("error" in r && r.error) throw new Error(r.error.message);
      if (seq !== generation.current) return;
      setManagement(results[0]);
      setCases(
        (results[1].data || []).map((c) => ({
          id: c.id,
          label: `${c.case_number || c.matter_number} · ${c.case_type || "Matter"}`,
        })),
      );
      setDocs(
        (results[2].data || []).map((d) => ({ id: d.id, label: d.name })),
      );
      setInvoices(
        (results[3].data || []).map((i) => ({
          id: i.id,
          label: i.invoice_number,
        })),
      );
    } catch (e) {
      if (seq === generation.current)
        setError(e instanceof Error ? e.message : "Unable to load");
    } finally {
      if (seq === generation.current) setBusy(false);
    }
  }
  useEffect(() => {
    setEmail("");
    setCaseId("");
    setTitle("");
    setSummary("");
    setRecord("");
    setApproved(false);
    setNotice("");
    if (client) void load(client);
    else {
      setManagement(null);
      setPreview(null);
    }
    return () => {
      ++generation.current;
    };
  }, [client]);
  async function mutate(action: string, data: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await portalRequest(action, { ...data, client_id: client });
      await load(client);
      setNotice("Saved. The client portal uses these permissions immediately.");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function publish(e: FormEvent) {
    e.preventDefault();
    if (await mutate("publish", { case_id: caseId, title, status, summary })) {
      setTitle("");
      setSummary("");
      setApproved(false);
    }
  }
  return (
    <div className="portal-admin">
      <header>
        <p className="portal-footnote">CLIENT RELATIONSHIPS</p>
        <h1>Client portal</h1>
        <p>
          Choose a client, approve their email, then publish only what they
          should see.
        </p>
        <Link to="/portal" target="_blank" rel="noreferrer">
          Open client sign-in page
        </Link>
      </header>
      <section className="portal-card">
        <label>
          Client
          <select
            aria-label="Client"
            value={client}
            disabled={busy}
            onChange={(e) => setClient(e.target.value)}
          >
            <option value="">Choose a client</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </section>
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
      {busy && <p role="status">Working…</p>}
      {client && management && (
        <>
          <div className="portal-admin-grid">
            <section className="portal-card">
              <h2>1. Approve client access</h2>
              <p>
                Verify the recipient’s identity and authority to access this
                client’s records before approving. No email is sent by this
                action.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void mutate("member", { email }).then((ok) => {
                    if (ok) setEmail("");
                  });
                }}
              >
                <label>
                  Approved email
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <button disabled={busy} className="portal-primary">
                  Approve email
                </button>
              </form>
              <ul>
                {management.members.map((m) => (
                  <li key={m.id}>
                    <span>
                      {m.email}
                      <br />
                      <small>
                        {m.active
                          ? m.user_id
                            ? "Linked account"
                            : "Awaiting registration"
                          : "Access revoked"}
                      </small>
                    </span>
                    {m.active && (
                      <button
                        className="portal-danger"
                        disabled={busy}
                        onClick={() => {
                          if (confirm(`Revoke portal access for ${m.email}?`))
                            void mutate("revoke_member", { id: m.id });
                        }}
                      >
                        Revoke
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <p className="portal-footnote">
                Share the portal link with approved recipients. They create a
                password and confirm their email. Never invite them as staff.
              </p>
            </section>
            <section className="portal-card">
              <h2>2. Publish a case update</h2>
              <form onSubmit={publish}>
                <label>
                  Case
                  <select
                    required
                    value={caseId}
                    onChange={(e) => setCaseId(e.target.value)}
                  >
                    <option value="">Select case</option>
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Client-facing title
                  <input
                    required
                    maxLength={200}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label>
                  Status
                  <input
                    required
                    maxLength={80}
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  />
                </label>
                <label>
                  Update for the client
                  <textarea
                    required
                    maxLength={5000}
                    dir="auto"
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                  />
                </label>
                <label className="portal-check">
                  <input
                    required
                    type="checkbox"
                    checked={approved}
                    onChange={(e) => setApproved(e.target.checked)}
                  />
                  I reviewed this text and approve it for this client.
                </label>
                <button className="portal-primary" disabled={busy || !approved}>
                  Publish update
                </button>
              </form>
            </section>
          </div>
          <section className="portal-card">
            <h2>3. Share documents and invoices</h2>
            <p>
              Confidential documents stay private. Invoice amounts reflect the
              current ledger.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void mutate("share", { kind, record_id: record }).then((ok) => {
                  if (ok) setRecord("");
                });
              }}
            >
              <label>
                Item type
                <select
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setRecord("");
                  }}
                >
                  <option value="document">Document</option>
                  <option value="invoice">Invoice</option>
                </select>
              </label>
              <label>
                Item
                <select
                  required
                  value={record}
                  onChange={(e) => setRecord(e.target.value)}
                >
                  <option value="">Select an approved item</option>
                  {(kind === "document" ? docs : invoices).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
              <button disabled={busy} className="portal-primary">
                Share selected item
              </button>
            </form>
            <ul>
              {management.shares
                .filter((s) => s.active)
                .map((s) => (
                  <li key={s.id}>
                    <span>
                      {s.kind === "document" ? "Document" : "Invoice"}:{" "}
                      {(s.kind === "document" ? docs : invoices).find(
                        (d) => d.id === s.record_id,
                      )?.label || "Item unavailable or restricted"}
                    </span>
                    <button
                      disabled={busy}
                      onClick={() => void mutate("unshare", { id: s.id })}
                    >
                      Stop sharing
                    </button>
                  </li>
                ))}
            </ul>
          </section>
          <section className="portal-card">
            <h2>Published case updates</h2>
            <ul>
              {management.updates
                .filter((u) => u.active)
                .map((u) => (
                  <li key={u.id}>
                    <span>
                      {u.title}
                      <br />
                      <small>{u.status}</small>
                    </span>
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (
                          confirm(
                            "Withdraw this update from the client portal?",
                          )
                        )
                          void mutate("withdraw", { id: u.id });
                      }}
                    >
                      Withdraw
                    </button>
                  </li>
                ))}
            </ul>
            <button
              disabled={busy}
              onClick={async () => {
                setError("");
                setBusy(true);
                try {
                  setPreview(
                    await portalRequest<PortalData>("preview", {
                      client_id: client,
                    }),
                  );
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Preview failed");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Preview client view
            </button>
          </section>
          {preview && (
            <section className="portal-admin-preview">
              <h2>Client view preview</h2>
              <p>This is the information an approved recipient can see.</p>
              <PortalContent data={preview} preview />
            </section>
          )}
        </>
      )}
    </div>
  );
}
