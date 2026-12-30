import { useEffect, useState } from "react";
import {
  checkConflicts,
  type ConflictMatch,
} from "../../services/practiceControlsService";
import { useAccessProfile } from "../../hooks/useAccessProfile";
export function ConflictScreen({
  clientId,
  opponent,
  company,
  exclude,
  note,
  onNote,
}: {
  clientId: string;
  opponent: string;
  company: string;
  exclude?: string;
  note: string;
  onNote: (value: string) => void;
}) {
  const { profile } = useAccessProfile();
  const [matches, setMatches] = useState<ConflictMatch[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    let current = true;
    setMatches([]);
    setError("");
    if (!clientId) return;
    setLoading(true);
    const timer = window.setTimeout(() => {
      checkConflicts(clientId, opponent, company, exclude)
        .then((rows) => {
          if (current) setMatches(rows);
        })
        .catch(() => {
          if (current)
            setError(
              "Conflict screening unavailable. Saving will still require a server-side check.",
            );
        })
        .finally(() => {
          if (current) setLoading(false);
        });
    }, 350);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [clientId, opponent, company, exclude]);
  return (
    <section className="case-intake-card">
      <h3>Conflict-of-interest screening</h3>
      <p>
        Checks client names and companies against adverse parties, including
        historic cases. Similar spellings, aliases and related entities still
        need human review.
      </p>
      {!clientId ? (
        <p>Select a client to check.</p>
      ) : loading ? (
        <p role="status">Checking parties…</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : matches.length ? (
        <>
          <p role="alert">
            {matches.length} possible match(es). An administrator must review
            before saving.
          </p>
          <ul>
            {matches.map((m, i) => (
              <li key={`${m.record_id}-${i}`}>
                {m.matched_name} — {m.reason}
              </li>
            ))}
          </ul>
          {profile?.access_role === "administrator" ? (
            <label>
              Review decision and reason (minimum 20 characters)
              <textarea
                minLength={20}
                maxLength={2000}
                value={note}
                onChange={(e) => onNote(e.target.value)}
                placeholder="Record the review outcome and basis for proceeding."
              />
            </label>
          ) : (
            <p>
              Ask an administrator to review these parties and record a
              decision.
            </p>
          )}
        </>
      ) : (
        <p>
          No potential matches found in recorded names. This is not legal
          clearance.
        </p>
      )}
      {!opponent.trim() && !company.trim() && (
        <p>
          Opponent not yet provided: screening is incomplete and will run again
          when parties are added.
        </p>
      )}
    </section>
  );
}
