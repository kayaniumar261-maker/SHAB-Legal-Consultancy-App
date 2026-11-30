import { SearchableCaseSelect } from '../SearchableCaseSelect';
import { tr, useLocale } from '../../i18n/locale';
import { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Clock3,
  FileText,
  Gavel,
  MapPin,
  Save,
  UserRound,
  X,
} from 'lucide-react';
import type { Hearing, HearingInsert, HearingUpdate } from '../../types/hearing';
import { getCaseOptions, getStaffOptions } from '../../services/hearingService';
import './HearingFormModal.css';

type HearingFormModalProps = {
  hearing?: Hearing;
  recordResult?: boolean;
  preselectedCaseId?: string;
  preselectedClientId?: string;
  onClose: () => void;
  onSave: (data: HearingInsert | HearingUpdate) => Promise<void>;
};

type CaseOption = {
  id: string;
  case_number: string;
  client_id?: string;
  client_name: string;
  court?: string | null;
  assigned_staff_id?: string | null;
  responsible_lawyer_id?: string | null;
};

type StaffOption = {
  id: string;
  full_name: string;
};

const DEFAULT_FORM: HearingInsert = {
  case_id: '',
  assigned_staff_id: null,
  title: 'Court Hearing',
  hearing_at: '',
  end_at: null,
  court: '',
  courtroom: null,
  location: null,
  hearing_type: 'Final Hearing',
  status: 'Scheduled',
  outcome: null,
  notes: null,
  reminder_minutes: 30,
  created_by: null,
};

function toLocalDateTimeValue(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value.slice(0, 16);
  }

  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

function toIsoDateTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

export function HearingFormModal({
  hearing,
  recordResult = false,
  preselectedCaseId,
  preselectedClientId,
  onClose,
  onSave,
}: HearingFormModalProps) {
  const interfaceLanguage = useLocale();
  const isEditing = Boolean(hearing);

  const [formData, setFormData] = useState<HearingInsert>(() => ({
    ...DEFAULT_FORM,
    ...(hearing
      ? {
          case_id: hearing.case_id,
          assigned_staff_id: hearing.assigned_staff_id,
          title: hearing.title,
          hearing_at: toLocalDateTimeValue(hearing.hearing_at),
          end_at: toLocalDateTimeValue(hearing.end_at) || null,
          court: hearing.court,
          courtroom: hearing.courtroom,
          location: hearing.location,
          hearing_type: hearing.hearing_type,
          status: hearing.status,
          outcome: hearing.outcome,
          notes: hearing.notes,
          reminder_minutes: hearing.reminder_minutes,
          created_by: hearing.created_by,
        }
      : {
          case_id: preselectedCaseId || '',
        }),
  }));

  const [caseOptions, setCaseOptions] = useState<CaseOption[]>([]);
  const [staffOptions, setStaffOptions] = useState<StaffOption[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;

    async function loadOptions() {
      try {
        setLoadingOptions(true);
        setError(null);

        const [cases, staff] = await Promise.all([
          getCaseOptions(),
          getStaffOptions(),
        ]);

        if (!active) return;
        setCaseOptions(cases);
        setStaffOptions(staff);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load form options.');
      } finally {
        if (active) setLoadingOptions(false);
      }
    }

    void loadOptions();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [onClose, saving]);

  const visibleCaseOptions = useMemo(
    () => {
      if (
        hearing ||
        preselectedCaseId ||
        !preselectedClientId
      ) {
        return caseOptions;
      }

      return caseOptions.filter(
        (item) =>
          item.client_id ===
          preselectedClientId,
      );
    },
    [
      caseOptions,
      hearing,
      preselectedCaseId,
      preselectedClientId,
    , interfaceLanguage],
  );

  const selectedCase = useMemo(
    () => caseOptions.find((item) => item.id === formData.case_id),
    [caseOptions, formData.case_id, interfaceLanguage]
  );

  useEffect(() => {
    if (!hearing && selectedCase) setFormData(current => ({...current, court: current.court || selectedCase.court || '', assigned_staff_id: current.assigned_staff_id || selectedCase.responsible_lawyer_id || selectedCase.assigned_staff_id || null}));
  }, [selectedCase?.id, caseOptions, hearing]);

  const selectedStaff = useMemo(
    () => staffOptions.find((item) => item.id === formData.assigned_staff_id),
    [staffOptions, formData.assigned_staff_id, interfaceLanguage]
  );

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    if (!formData.case_id) errors.case_id = 'Select the related matter.';
    if (!formData.title.trim()) errors.title = 'Enter a hearing title.';
    if (!formData.hearing_at) errors.hearing_at = 'Select the hearing date and time.';
    if (!formData.court.trim()) errors.court = 'Enter the court name.';

    if (formData.hearing_at && formData.end_at) {
      const start = new Date(formData.hearing_at).getTime();
      const end = new Date(formData.end_at).getTime();

      if (!Number.isNaN(start) && !Number.isNaN(end) && end <= start) {
        errors.end_at = 'End time must be after the hearing start time.';
      }
    }

    if (
      formData.reminder_minutes !== null &&
      formData.reminder_minutes !== undefined &&
      formData.reminder_minutes < 0
    ) {
      errors.reminder_minutes = 'Reminder cannot be a negative number.';
    }

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const clearValidationError = (field: string) => {
    setValidationErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const updateField = <K extends keyof HearingInsert>(
    field: K,
    value: HearingInsert[K]
  ) => {
    setFormData((current) => ({ ...current, [field]: value }));
    clearValidationError(field);
  };

  const handleTextChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const field = event.target.name as keyof HearingInsert;
    updateField(field, event.target.value as HearingInsert[typeof field]);
  };

  const handleSelectChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const field = event.target.name as keyof HearingInsert;
    const value = event.target.value || null;
    updateField(field, value as HearingInsert[typeof field]);
  };

  const handleReminderChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value;
    updateField('reminder_minutes', value === '' ? null : Number(value));
  };

  const handleDateChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const field = event.target.name as 'hearing_at' | 'end_at';
    updateField(field, (event.target.value || null) as HearingInsert[typeof field]);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!validateForm()) return;

    try {
      setSaving(true);
      setError(null);

      const payload: HearingInsert = {
        ...formData,
        title: formData.title.trim(),
        court: formData.court.trim(),
        courtroom: formData.courtroom?.trim() || null,
        location: formData.location?.trim() || null,
        outcome: formData.outcome?.trim() || null,
        notes: formData.notes?.trim() || null,
        hearing_at: toIsoDateTime(formData.hearing_at) || '',
        end_at: toIsoDateTime(formData.end_at),
      };

      await onSave(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save hearing.');
    } finally {
      setSaving(false);
    }
  };

  const disabled = loadingOptions || saving;

  return (
    <div
      className="hearing-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
      role="presentation"
    >
      <div
        className="hearing-modal hearing-form-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hearing-form-title"
      >
        <div className="hearing-modal-header hearing-form-header">
          <div>
            <span className="hearing-form-eyebrow">
              {isEditing ? tr("Update court schedule") : tr("New court schedule")}
            </span>
            <h2 id="hearing-form-title">
              {recordResult ? tr("Record hearing result") : isEditing ? tr("Edit Hearing") : tr("Schedule Hearing")}
            </h2>
            <p>{tr("Record the matter, court details, assigned professional, timing, reminder and hearing notes.")}</p>
          </div>

          <button
            type="button"
            className="hearing-modal-close"
            onClick={onClose}
            disabled={saving}
            aria-label={tr("Close hearing form")}
          >
            <X size={20} />
          </button>
        </div>

        {error && (
          <div className="hearing-modal-error" role="alert">
            {tr(error)}
          </div>
        )}

        <form onSubmit={handleSubmit} className="hearing-form">
          <div className="hearing-form-content">
            <section className="hearing-form-section">
              <div className="hearing-form-section-heading">
                <div className="hearing-form-section-icon">
                  <BriefcaseBusiness size={18} />
                </div>
                <div>
                  <h3>{tr("Matter & Assignment")}</h3>
                  <p>{tr("Connect this hearing to the correct file and responsible staff member.")}</p>
                </div>
              </div>

              <div className="hearing-form-grid">
                <div className="hearing-form-group hearing-form-group-full">
                  <label htmlFor="case_id">{tr("Matter")}{" "}<span className="hearing-required">*</span>
                  </label>
                  <SearchableCaseSelect id="case_id" value={formData.case_id} disabled={disabled || Boolean(preselectedCaseId)} options={visibleCaseOptions.map(item=>({id:item.id,label:item.client_name+' — '+item.case_number}))} onChange={id=>{const item=caseOptions.find(option=>option.id===id);updateField('case_id',id);if(!hearing)setFormData(current=>({...current,court:item?.court||'',assigned_staff_id:item?.responsible_lawyer_id||item?.assigned_staff_id||null}));}} />
                  {selectedCase && (
                    <span className="hearing-field-hint">{tr("Client:")}{" "}{selectedCase.client_name}
                    </span>
                  )}
                  {validationErrors.case_id && (
                    <span className="hearing-error">{tr(validationErrors.case_id)}</span>
                  )}
                </div>

                <div className="hearing-form-group">
                  <label htmlFor="assigned_staff_id">
                    <UserRound size={15} />{tr("Assigned Professional")}</label>
                  <select
                    id="assigned_staff_id"
                    name="assigned_staff_id"
                    value={formData.assigned_staff_id || ''}
                    onChange={handleSelectChange}
                    disabled={disabled}
                  >
                    <option value="">
                      {loadingOptions ? tr("Loading staff...") : tr("Unassigned")}
                    </option>
                    {staffOptions.map((staff) => (
                      <option key={staff.id} value={staff.id}>
                        {staff.full_name}
                      </option>
                    ))}
                  </select>
                  {selectedStaff && (
                    <span className="hearing-field-hint">{tr("Responsible:")}{" "}{selectedStaff.full_name}
                    </span>
                  )}
                </div>

                <div className="hearing-form-group">
                  <label htmlFor="title">
                    <FileText size={15} />{tr("Hearing Title")}{" "}<span className="hearing-required">*</span>
                  </label>
                  <input dir="auto"
                    id="title"
                    name="title"
                    type="text"
                    value={formData.title}
                    onChange={handleTextChange}
                    placeholder={tr("e.g. First Instance Hearing")}
                    disabled={disabled}
                    className={validationErrors.title ? 'is-invalid' : ''}
                  />
                  {validationErrors.title && (
                    <span className="hearing-error">{tr(validationErrors.title)}</span>
                  )}
                </div>
              </div>
            </section>

            <section className="hearing-form-section">
              <div className="hearing-form-section-heading">
                <div className="hearing-form-section-icon">
                  <CalendarDays size={18} />
                </div>
                <div>
                  <h3>{tr("Schedule")}</h3>
                  <p>{tr("Set the hearing time, expected completion and reminder interval.")}</p>
                </div>
              </div>

              <div className="hearing-form-grid hearing-form-grid-three">
                <div className="hearing-form-group">
                  <label htmlFor="hearing_at">
                    <CalendarDays size={15} />{tr("Start Date & Time")}{" "}<span className="hearing-required">*</span>
                  </label>
                  <input dir="ltr"
                    id="hearing_at"
                    name="hearing_at"
                    type="datetime-local"
                    value={formData.hearing_at || ''}
                    onChange={handleDateChange}
                    disabled={disabled}
                    className={validationErrors.hearing_at ? 'is-invalid' : ''}
                  />
                  {validationErrors.hearing_at && (
                    <span className="hearing-error">{tr(validationErrors.hearing_at)}</span>
                  )}
                </div>

                <div className="hearing-form-group">
                  <label htmlFor="end_at">
                    <Clock3 size={15} />{tr("Expected End")}</label>
                  <input dir="ltr"
                    id="end_at"
                    name="end_at"
                    type="datetime-local"
                    value={formData.end_at || ''}
                    onChange={handleDateChange}
                    disabled={disabled}
                    className={validationErrors.end_at ? 'is-invalid' : ''}
                  />
                  {validationErrors.end_at && (
                    <span className="hearing-error">{tr(validationErrors.end_at)}</span>
                  )}
                </div>

                <div className="hearing-form-group">
                  <label htmlFor="reminder_minutes">
                    <AlarmClock size={15} />{tr("Reminder")}</label>
                  <select
                    id="reminder_minutes"
                    name="reminder_minutes"
                    value={formData.reminder_minutes ?? ''}
                    onChange={handleReminderChange}
                    disabled={disabled}
                    className={validationErrors.reminder_minutes ? 'is-invalid' : ''}
                  >
                    <option value="">{tr("No reminder")}</option>
                    <option value="15">{tr("15 minutes before")}</option>
                    <option value="30">{tr("30 minutes before")}</option>
                    <option value="60">{tr("1 hour before")}</option>
                    <option value="180">{tr("3 hours before")}</option>
                    <option value="720">{tr("12 hours before")}</option>
                    <option value="1440">{tr("1 day before")}</option>
                    <option value="2880">{tr("2 days before")}</option>
                    <option value="10080">{tr("1 week before")}</option>
                  </select>
                  {validationErrors.reminder_minutes && (
                    <span className="hearing-error">
                      {tr(validationErrors.reminder_minutes)}
                    </span>
                  )}
                </div>
              </div>
            </section>

            <section className="hearing-form-section">
              <div className="hearing-form-section-heading">
                <div className="hearing-form-section-icon">
                  <Building2 size={18} />
                </div>
                <div>
                  <h3>{tr("Court & Venue")}</h3>
                  <p>{tr("Record the court, courtroom and physical or remote location.")}</p>
                </div>
              </div>

              <div className="hearing-form-grid">
                <div className="hearing-form-group hearing-form-group-full">
                  <label htmlFor="court">
                    <Gavel size={15} />{tr("Court")}{" "}<span className="hearing-required">*</span>
                  </label>
                  <input dir="auto"
                    id="court"
                    name="court"
                    type="text"
                    value={formData.court}
                    onChange={handleTextChange}
                    placeholder={tr("e.g. Dubai Courts — Commercial Court")}
                    disabled={disabled}
                    className={validationErrors.court ? 'is-invalid' : ''}
                  />
                  {validationErrors.court && (
                    <span className="hearing-error">{tr(validationErrors.court)}</span>
                  )}
                </div>

                <div className="hearing-form-group">
                  <label htmlFor="courtroom">
                    <Building2 size={15} />{tr("Courtroom / Chamber")}</label>
                  <input dir="auto"
                    id="courtroom"
                    name="courtroom"
                    type="text"
                    value={formData.courtroom || ''}
                    onChange={handleTextChange}
                    placeholder={tr("e.g. Chamber 4, Room 101")}
                    disabled={disabled}
                  />
                </div>

                <div className="hearing-form-group">
                  <label htmlFor="location">
                    <MapPin size={15} />{tr("Location / Remote Link")}</label>
                  <input dir="auto"
                    id="location"
                    name="location"
                    type="text"
                    value={formData.location || ''}
                    onChange={handleTextChange}
                    placeholder={tr("Court address or online hearing link")}
                    disabled={disabled}
                  />
                </div>
              </div>
            </section>

            <section className="hearing-form-section">
              <div className="hearing-form-section-heading">
                <div className="hearing-form-section-icon">
                  <Gavel size={18} />
                </div>
                <div>
                  <h3>{tr("Classification & Result")}</h3>
                  <p>{tr("Classify the hearing and record its present status or result.")}</p>
                </div>
              </div>

              <div className="hearing-form-grid">
                <div className="hearing-form-group">
                  <label htmlFor="hearing_type">{tr("Hearing Type")}</label>
                  <select
                    id="hearing_type"
                    name="hearing_type"
                    value={formData.hearing_type}
                    onChange={handleSelectChange}
                    disabled={disabled}
                  >
                    <option value="Preliminary">{tr("Preliminary")}</option>
                    <option value="Case Management">{tr("Case Management")}</option>
                    <option value="Final Hearing">{tr("Final Hearing")}</option>
                    <option value="Appeal">{tr("Appeal")}</option>
                    <option value="Other">{tr("Other")}</option>
                  </select>
                </div>

                <div className="hearing-form-group">
                  <label htmlFor="status">{tr("Status")}</label>
                  <select
                    id="status"
                    name="status"
                    value={formData.status}
                    onChange={handleSelectChange}
                    disabled={disabled}
                  >
                    <option value="Scheduled">{tr("Scheduled")}</option>
                    <option value="Pending">{tr("Pending")}</option>
                    {hearing && <><option value="Completed">{tr("Completed")}</option><option value="Adjourned">{tr("Adjourned")}</option></>}
                    <option value="Cancelled">{tr("Cancelled")}</option>
                  </select>
                </div>

                {hearing && <details className="hearing-form-group hearing-form-group-full" open={recordResult || undefined}><summary>{tr('Record hearing result')}</summary><div className="hearing-form-grid">                <div className="hearing-form-group hearing-form-group-full">
                  <label htmlFor="outcome">{tr("Outcome / Court Direction")}</label>
                  <input dir="auto"
                    id="outcome"
                    name="outcome"
                    type="text"
                    value={formData.outcome || ''}
                    onChange={handleTextChange}
                    placeholder={tr("e.g. Adjourned for submission of reply memorandum")}
                    disabled={disabled}
                  />
                </div>

                <div className="hearing-form-group hearing-form-group-full">
                  <label htmlFor="notes">{tr("Internal Hearing Notes")}</label>
                  <textarea dir="auto"
                    id="notes"
                    name="notes"
                    value={formData.notes || ''}
                    onChange={handleTextChange}
                    placeholder={tr("Record attendance, oral submissions, judge directions, required documents and next actions...")}
                    rows={6}
                    disabled={disabled}
                  />
                </div>
                </div></details>}
              </div>
            </section>
          </div>

          <div className="hearing-form-footer">
            <div className="hearing-form-footer-note">
              <AlarmClock size={16} />{tr("Reminder delivery will use the configured hearing notification workflow.")}</div>

            <div className="hearing-form-footer-actions">
              <button
                type="button"
                className="hearing-button-cancel"
                onClick={onClose}
                disabled={saving}
              >{tr("Cancel")}</button>
              <button
                type="submit"
                className="hearing-button-submit"
                disabled={disabled}
              >
                <Save size={17} />
                {saving
                  ? tr("Saving...")
                  : isEditing
                    ? tr("Update Hearing")
                    : tr("Schedule Hearing")}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}