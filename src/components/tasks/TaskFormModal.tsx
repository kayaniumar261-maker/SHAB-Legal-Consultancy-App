import { SearchableCaseSelect } from '../SearchableCaseSelect';
import { dubaiDateTime, taskDeadline } from '../../utils/workflowEntry';
import { tr, useLocale } from '../../i18n/locale';
import { FormEvent, useEffect, useMemo, useState } from 'react';

import type { Task, TaskInsert, TaskPriority, TaskStatus, TaskUpdate } from '../../types/task';
import type { CaseOption, ClientOption, StaffOption } from '../../services/taskService';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useAuth } from '../../hooks/useAuth';
import { draftKeyForUser } from '../../utils/draftStorage';
import './TaskFormModal.css';

export type TaskFormModalProps = {
  open: boolean;
  task?: Task | null;
  clients: ClientOption[];
  cases: CaseOption[];
  staff: StaffOption[];
  preselectedClientId?: string;
  preselectedCaseId?: string;
  onClose: () => void;
  onSave: (
    id: string | null,
    data: TaskInsert | TaskUpdate,
  ) => Promise<void>;
  loading: boolean;
};

type FormState = {
  title: string;
  description: string;
  client_id: string;
  case_id: string;
  assigned_staff_id: string;
  priority: TaskPriority;
  status: TaskStatus;
  due_at: string;
  due_time: string;
};

const emptyState: FormState = {
  title: '',
  description: '',
  client_id: '',
  case_id: '',
  assigned_staff_id: '',
  priority: 'Medium',
  status: 'Pending',
  due_at: '',
  due_time: '',
};

function loadSavedTaskDraft(
  storageKey: string,
  fallback: FormState,
): FormState {
  if (!storageKey) return fallback;
  try {
    const saved =
      window.localStorage.getItem(storageKey);

    if (!saved) {
      return fallback;
    }

    return {
      ...fallback,
      ...(JSON.parse(saved) as Partial<FormState>),
    };
  } catch {
    return fallback;
  }
}

function saveTaskDraft(
  storageKey: string,
  state: FormState,
): void {
  if (!storageKey) return;
  try {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify(state),
    );
  } catch {
    // Local drafts are a convenience only.
  }
}

function clearTaskDraft(
  storageKey: string,
): void {
  if (!storageKey) return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Nothing to clear.
  }
}

export function TaskFormModal({
  open,
  task,
  clients,
  cases,
  staff,
  preselectedClientId,
  preselectedCaseId,
  onClose,
  onSave,
  loading,
}: TaskFormModalProps) {
  const interfaceLanguage = useLocale();
  const { user } = useAuth();
  const draftStorageKey = draftKeyForUser(user?.id,
    task?.id
      ? `shab-task-form-draft-${task.id}`
      : `shab-task-form-draft-new-${
          preselectedCaseId ??
          preselectedClientId ??
          'general'
        }`);

  const [formState, setFormState] =
    useState<FormState>(() =>
      loadSavedTaskDraft(
        draftStorageKey,
        emptyState,
      ),
    );

  const [error, setError] = useState<string | null>(null);
  const [hydratedDraftKey, setHydratedDraftKey] = useState<string | null>(null);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (!open) {
      return;
    }

    setHydratedDraftKey(draftStorageKey);

    if (task) {
      const fallback = {
        title: task.title,
        description: task.description ?? '',
        client_id: task.client_id ?? '',
        case_id: task.case_id ?? '',
        assigned_staff_id: task.assigned_staff_id ?? '',
        priority: task.priority,
        status: task.status,
        due_at: dubaiDateTime(task.due_at).slice(0,10),
        due_time: dubaiDateTime(task.due_at).slice(11,16),
      };

      setFormState(
        loadSavedTaskDraft(
          draftStorageKey,
          fallback,
        ),
      );
      return;
    }

    let initialClientId = preselectedClientId ?? '';
    let initialCaseId = preselectedCaseId ?? '';

    if (initialCaseId && !initialClientId) {
      const matchingCase = cases.find(
        (caseOption) => caseOption.id === initialCaseId,
      );

      if (matchingCase?.client_id) {
        initialClientId = matchingCase.client_id;
      }
    }

    if (
      initialClientId &&
      initialCaseId
    ) {
      const matchingCase = cases.find(
        (caseOption) => caseOption.id === initialCaseId,
      );

      if (
        matchingCase &&
        matchingCase.client_id !== initialClientId
      ) {
        initialClientId = matchingCase.client_id;
      }
    }

    const fallback = {
      ...emptyState,
      client_id: initialClientId,
      case_id: initialCaseId,
    };

    setFormState(
      loadSavedTaskDraft(
        draftStorageKey,
        fallback,
      ),
    );
    setError(null);
  }, [
    task,
    open,
    preselectedClientId,
    preselectedCaseId,
    cases,
    draftStorageKey,
  ]);

  useEffect(() => {
    if (!open || !draftStorageKey || hydratedDraftKey !== draftStorageKey) {
      return;
    }

    saveTaskDraft(
      draftStorageKey,
      formState,
    );
  }, [
    draftStorageKey,
    formState,
    open,
    hydratedDraftKey,
  ]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [open]);

  const validationErrors = useMemo(() => {
    const errors: string[] = [];

    if (!formState.title.trim()) {
      errors.push(tr("Task title is required."));
    }

    return errors;
  }, [formState, interfaceLanguage]);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (validationErrors.length > 0) {
      setError(validationErrors.join(' '));
      return;
    }

    const payload: TaskInsert | TaskUpdate = {
      title: formState.title.trim(),
      description: formState.description.trim() || null,
      client_id: formState.client_id || null,
      case_id: formState.case_id || null,
      assigned_staff_id: formState.assigned_staff_id || null,
      priority: formState.priority,
      status: formState.status,
      due_at: taskDeadline(formState.due_at, formState.due_time),
      completed_at: formState.status === 'Completed' ? (task?.completed_at || new Date().toISOString()) : null,
      ...(task ? {} : { created_by: user?.id || null }),
    };

    try {
      await onSave(task?.id ?? null, payload);

      clearTaskDraft(draftStorageKey);
      onClose();
    } catch (saveError) {
      if (saveError instanceof Error) {
        setError(saveError.message);
      } else {
        setError('Unable to save task.');
      }
    }
  }

  return (
    <div className="task-modal-layer" role="presentation">
      <button
        type="button"
        className="task-modal-backdrop"
        onClick={onClose}
        aria-label={tr("Close task form")}
      />

      <section className="task-modal" role="dialog" aria-modal="true">
        <header className="task-modal-header">
          <div>
            <p className="modal-eyebrow">{tr("Task management")}</p>
            <h3>{task ? tr("Edit Task") : tr("Add New Task")}</h3>
            <p className="modal-description">{tr("Create or update a task and assign it to staff members.")}</p>
          </div>

          <button
            type="button"
            className="task-modal-close"
            onClick={onClose}
            aria-label={tr("Close")}
          >
            ✕
          </button>
        </header>

        <form className="task-form" onSubmit={handleSubmit}>
          <div className="task-modal-body">
            <div className="task-form-grid">
              <div className="task-form-field task-form-field-wide">
                <span>{tr("Task Title")}<strong aria-hidden="true">*</strong>
                </span>
                <input dir="auto"
                  type="text"
                  value={formState.title}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      title: event.target.value,
                    }))
                  }
                  placeholder={tr("Task title")}
                  autoFocus
                />
              </div>

              <div className="task-form-field task-form-field-wide">
                <span>{tr("Description")}</span>
                <textarea dir="auto"
                  value={formState.description}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  placeholder={tr("Task details and notes")}
                />
              </div>

              <div className="task-form-field"><span>{tr('Client name — Case number')}</span><SearchableCaseSelect id="task_case_id" value={formState.case_id} options={cases.map(item=>({id:item.id,label:(clients.find(client=>client.id===item.client_id)?.full_name || tr('Unknown client'))+' — '+item.case_number+' — '+item.case_type}))} disabled={loading} onChange={id=>{const selected=cases.find(item=>item.id===id);setFormState(current=>({...current,case_id:id,client_id:selected?.client_id || current.client_id}));}} /></div>
              <div className="task-form-field"><span>{tr('Client (for tasks without a case)')}</span><select value={formState.client_id} disabled={Boolean(formState.case_id) || loading} onChange={event=>setFormState(current=>({...current,client_id:event.target.value}))}><option value="">{tr('No linked client')}</option>{clients.map(client=><option key={client.id} value={client.id}>{client.full_name}</option>)}</select></div>
              <div className="task-form-field">
                <span>{tr("Assigned To")}</span>
                <select
                  value={formState.assigned_staff_id}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      assigned_staff_id: event.target.value,
                    }))
                  }
                >
                  <option value="">{tr("Unassigned")}</option>
                  {staff.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="task-form-field">
                <span>{tr("Priority")}</span>
                <select
                  value={formState.priority}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      priority: event.target.value as TaskPriority,
                    }))
                  }
                >
                  <option value="Low">{tr("Low")}</option>
                  <option value="Medium">{tr("Medium")}</option>
                  <option value="High">{tr("High")}</option>
                  <option value="Urgent">{tr("Urgent")}</option>
                </select>
              </div>

              <div className="task-form-field">
                <span>{tr("Status")}</span>
                <select
                  value={formState.status}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      status: event.target.value as TaskStatus,
                    }))
                  }
                >
                  <option value="Pending">{tr("Pending")}</option>
                  <option value="In Progress">{tr("In Progress")}</option>
                  <option value="Completed">{tr("Completed")}</option>
                  <option value="On Hold">{tr("On Hold")}</option>
                </select>
              </div>

              <div className="task-form-field">
                <span>{tr("Due Date")}</span>
                <input dir="ltr"
                  type="date"
                  value={formState.due_at}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      due_at: event.target.value,
                    }))
                  }
                />
              </div>
              <div className="task-form-field"><span>{tr('Due time (UAE, optional)')}</span><input type="time" value={formState.due_time} disabled={!formState.due_at || loading} onChange={event=>setFormState(current=>({...current,due_time:event.target.value}))} /><small>{tr('Without a time, the deadline is 11:59 PM UAE time on the selected date.')}</small></div>
              {(!formState.assigned_staff_id || !formState.due_at) && <div className="validation-error" role="status">{!formState.assigned_staff_id && <p>{tr('Unassigned: no staff member will receive an assignment alert.')}</p>}{!formState.due_at && <p>{tr('No deadline: this task cannot become overdue or trigger overdue reminders.')}</p>}</div>}

            </div>

            {error ? (
              <div className="validation-error" role="alert">
                {tr(error)}
              </div>
            ) : null}
          </div>

          <div
            className={
              isOnline
                ? 'task-form-draft-note'
                : 'task-form-draft-note offline'
            }
          >
            {isOnline
              ? tr("Draft is saved locally on this device until the task is successfully saved.")
              : tr("Offline — draft is saved locally. Reconnect before saving this task to SHAB.")}
          </div>

          <footer className="task-form-actions">
            <button
              type="button"
              className="secondary-action-button"
              onClick={onClose}
              disabled={loading}
            >{tr("Cancel")}</button>
            <button
              type="submit"
              className="primary-action-button"
              disabled={loading || !isOnline}
            >
              {loading ? tr("Saving…") : (task ? 'Update Task' : 'Create Task')}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
