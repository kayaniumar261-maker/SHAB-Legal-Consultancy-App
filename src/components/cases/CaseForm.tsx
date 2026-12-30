import { ConflictScreen } from './ConflictScreen';
import { tr, useLocale } from '../../i18n/locale';
import {
  FormEvent,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  AlertTriangle,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  CircleDollarSign,
  FileText,
  Gavel,
  Save,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from 'lucide-react';

import type {
  Case,
  CaseInsert,
  CaseUpdate,
} from '../../types/case';
import type { Client } from '../../types/client';
import type { Staff } from '../../types/staff';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useAuth } from '../../hooks/useAuth';
import { draftKeyForUser } from '../../utils/draftStorage';
import './CaseForm.css';

type CaseStatus =
  | 'open'
  | 'pending'
  | 'in_court'
  | 'closed'
  | 'appeal';

type CasePriority =
  | 'low'
  | 'medium'
  | 'high'
  | 'urgent';

type RiskLevel =
  | 'low'
  | 'medium'
  | 'high'
  | 'critical';

type ConfidentialityLevel =
  | 'internal'
  | 'confidential'
  | 'highly_confidential';

export type CaseFormProps = {
  caseRecord?: Case | null;
  clients: Array<Pick<Client, 'id' | 'full_name'>>;
  staff: Array<Pick<Staff, 'id' | 'full_name'>>;
  loading: boolean;
  onSubmit: (
    data: CaseInsert | CaseUpdate,
  ) => Promise<void>;
  submitLabel: string;
  initialClientId?: string;
};

type FormState = {
  client_id: string;
  case_number: string;
  matter_number: string;
  case_type: string;
  practice_area: string;
  department: string;
  case_category: string;
  proceeding_type: string;
  jurisdiction: string;
  external_reference: string;
  file_reference: string;

  court: string;
  court_division: string;
  court_level: string;
  court_case_number: string;
  police_case_number: string;
  prosecution_number: string;
  execution_number: string;
  judge_name: string;

  opponent_name: string;
  opponent_type: string;
  opponent_company: string;
  opponent_lawyer: string;
  opponent_law_firm: string;
  opponent_email: string;
  opponent_phone: string;

  assigned_staff_id: string;
  responsible_lawyer_id: string;
  case_manager_id: string;
  legal_assistant_id: string;
  assigned_team: string;

  status: CaseStatus;
  priority: CasePriority;
  case_stage: string;
  risk_level: RiskLevel;
  confidentiality_level: ConfidentialityLevel;
  completion_percentage: string;
  is_vip: boolean;
  requires_urgent_action: boolean;
  is_archived: boolean;

  filing_date: string;
  opened_at: string;
  first_hearing_at: string;
  next_hearing_at: string;
  next_action_at: string;
  limitation_date: string;
  judgment_at: string;
  closed_at: string;

  case_value: string;
  claim_amount: string;
  settlement_amount: string;
  judgment_amount: string;
  recovered_amount: string;
  currency: string;
  fee_arrangement: string;

  description: string;
  facts_summary: string;
  client_objective: string;
  legal_strategy: string;
  next_actions: string;
  internal_notes: string;

  ai_summary: string;
  ai_risk_assessment: string;
  ai_recommended_actions: string;
};

const emptyFormState: FormState = {
  client_id: '',
  case_number: '',
  matter_number: '',
  case_type: '',
  practice_area: '',
  department: '',
  case_category: '',
  proceeding_type: '',
  jurisdiction: 'UAE',
  external_reference: '',
  file_reference: '',

  court: '',
  court_division: '',
  court_level: '',
  court_case_number: '',
  police_case_number: '',
  prosecution_number: '',
  execution_number: '',
  judge_name: '',

  opponent_name: '',
  opponent_type: '',
  opponent_company: '',
  opponent_lawyer: '',
  opponent_law_firm: '',
  opponent_email: '',
  opponent_phone: '',

  assigned_staff_id: '',
  responsible_lawyer_id: '',
  case_manager_id: '',
  legal_assistant_id: '',
  assigned_team: '',

  status: 'open',
  priority: 'medium',
  case_stage: 'intake',
  risk_level: 'medium',
  confidentiality_level: 'internal',
  completion_percentage: '0',
  is_vip: false,
  requires_urgent_action: false,
  is_archived: false,

  filing_date: '',
  opened_at: '',
  first_hearing_at: '',
  next_hearing_at: '',
  next_action_at: '',
  limitation_date: '',
  judgment_at: '',
  closed_at: '',

  case_value: '',
  claim_amount: '',
  settlement_amount: '',
  judgment_amount: '',
  recovered_amount: '',
  currency: 'AED',
  fee_arrangement: '',

  description: '',
  facts_summary: '',
  client_objective: '',
  legal_strategy: '',
  next_actions: '',
  internal_notes: '',

  ai_summary: '',
  ai_risk_assessment: '',
  ai_recommended_actions: '',
};

function normalizeStatus(
  status: string | null | undefined,
): CaseStatus {
  switch (status?.toLowerCase().replace(/ /g, '_')) {
    case 'pending':
      return 'pending';
    case 'in_court':
      return 'in_court';
    case 'closed':
      return 'closed';
    case 'appeal':
      return 'appeal';
    default:
      return 'open';
  }
}

function normalizePriority(
  priority: string | null | undefined,
): CasePriority {
  switch (priority?.toLowerCase()) {
    case 'low':
      return 'low';
    case 'high':
      return 'high';
    case 'urgent':
      return 'urgent';
    default:
      return 'medium';
  }
}

function normalizeRisk(
  risk: string | null | undefined,
): RiskLevel {
  switch (risk?.toLowerCase()) {
    case 'low':
      return 'low';
    case 'high':
      return 'high';
    case 'critical':
      return 'critical';
    default:
      return 'medium';
  }
}

function normalizeConfidentiality(
  value: string | null | undefined,
): ConfidentialityLevel {
  switch (value?.toLowerCase().replace(/ /g, '_')) {
    case 'confidential':
      return 'confidential';
    case 'highly_confidential':
      return 'highly_confidential';
    default:
      return 'internal';
  }
}

function toInputDateTime(
  value: string | null | undefined,
): string {
  if (!value) {
    return '';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value.slice(0, 16);
  }

  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60_000);

  return local.toISOString().slice(0, 16);
}

function toInputDate(
  value: string | null | undefined,
): string {
  return value ? value.slice(0, 10) : '';
}

function toNumberString(
  value: number | null | undefined,
): string {
  return value === null || value === undefined
    ? ''
    : String(value);
}

function loadSavedCaseDraft(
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

function saveCaseDraft(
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

function clearCaseDraft(
  storageKey: string,
): void {
  if (!storageKey) return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Nothing to clear.
  }
}

function buildFormState(
  caseRecord?: Case | null,
): FormState {
  if (!caseRecord) {
    return { ...emptyFormState };
  }

  return {
    client_id: caseRecord.client_id ?? '',
    case_number: caseRecord.case_number ?? '',
    matter_number: caseRecord.matter_number ?? '',
    case_type: caseRecord.case_type ?? '',
    practice_area: caseRecord.practice_area ?? '',
    department: caseRecord.department ?? '',
    case_category: caseRecord.case_category ?? '',
    proceeding_type: caseRecord.proceeding_type ?? '',
    jurisdiction: caseRecord.jurisdiction ?? 'UAE',
    external_reference:
      caseRecord.external_reference ?? '',
    file_reference: caseRecord.file_reference ?? '',

    court: caseRecord.court ?? '',
    court_division: caseRecord.court_division ?? '',
    court_level: caseRecord.court_level ?? '',
    court_case_number:
      caseRecord.court_case_number ?? '',
    police_case_number:
      caseRecord.police_case_number ?? '',
    prosecution_number:
      caseRecord.prosecution_number ?? '',
    execution_number:
      caseRecord.execution_number ?? '',
    judge_name: caseRecord.judge_name ?? '',

    opponent_name: caseRecord.opponent_name ?? '',
    opponent_type: caseRecord.opponent_type ?? '',
    opponent_company:
      caseRecord.opponent_company ?? '',
    opponent_lawyer:
      caseRecord.opponent_lawyer ?? '',
    opponent_law_firm:
      caseRecord.opponent_law_firm ?? '',
    opponent_email:
      caseRecord.opponent_email ?? '',
    opponent_phone:
      caseRecord.opponent_phone ?? '',

    assigned_staff_id:
      caseRecord.assigned_staff_id ?? '',
    responsible_lawyer_id:
      caseRecord.responsible_lawyer_id ?? '',
    case_manager_id:
      caseRecord.case_manager_id ?? '',
    legal_assistant_id:
      caseRecord.legal_assistant_id ?? '',
    assigned_team: caseRecord.assigned_team ?? '',

    status: normalizeStatus(caseRecord.status),
    priority: normalizePriority(caseRecord.priority),
    case_stage: caseRecord.case_stage ?? 'intake',
    risk_level: normalizeRisk(caseRecord.risk_level),
    confidentiality_level: normalizeConfidentiality(
      caseRecord.confidentiality_level,
    ),
    completion_percentage: toNumberString(
      caseRecord.completion_percentage,
    ),
    is_vip: Boolean(caseRecord.is_vip),
    requires_urgent_action: Boolean(
      caseRecord.requires_urgent_action,
    ),
    is_archived: Boolean(caseRecord.is_archived),

    filing_date: toInputDate(caseRecord.filing_date),
    opened_at: toInputDateTime(caseRecord.opened_at),
    first_hearing_at: toInputDateTime(
      caseRecord.first_hearing_at,
    ),
    next_hearing_at: toInputDateTime(
      caseRecord.next_hearing_at,
    ),
    next_action_at: toInputDateTime(
      caseRecord.next_action_at,
    ),
    limitation_date: toInputDate(
      caseRecord.limitation_date,
    ),
    judgment_at: toInputDateTime(
      caseRecord.judgment_at,
    ),
    closed_at: toInputDateTime(caseRecord.closed_at),

    case_value: toNumberString(caseRecord.case_value),
    claim_amount: toNumberString(
      caseRecord.claim_amount,
    ),
    settlement_amount: toNumberString(
      caseRecord.settlement_amount,
    ),
    judgment_amount: toNumberString(
      caseRecord.judgment_amount,
    ),
    recovered_amount: toNumberString(
      caseRecord.recovered_amount,
    ),
    currency: caseRecord.currency ?? 'AED',
    fee_arrangement:
      caseRecord.fee_arrangement ?? '',

    description: caseRecord.description ?? '',
    facts_summary: caseRecord.facts_summary ?? '',
    client_objective:
      caseRecord.client_objective ?? '',
    legal_strategy:
      caseRecord.legal_strategy ?? '',
    next_actions: caseRecord.next_actions ?? '',
    internal_notes: caseRecord.internal_notes ?? '',

    ai_summary: caseRecord.ai_summary ?? '',
    ai_risk_assessment:
      caseRecord.ai_risk_analysis ?? '',
    ai_recommended_actions:
      caseRecord.ai_recommended_actions ?? '',
  };
}

export function CaseForm({
  caseRecord,
  clients,
  staff,
  loading,
  onSubmit,
  submitLabel,
  initialClientId,
}: CaseFormProps) {
  const interfaceLanguage = useLocale();
  const { user } = useAuth();
  const draftStorageKey = draftKeyForUser(user?.id,
    caseRecord?.id
      ? `shab-case-form-draft-${caseRecord.id}`
      : `shab-case-form-draft-new-${initialClientId || 'unassigned'}`);
  const [hydratedDraftKey, setHydratedDraftKey] = useState<string | null>(null);

  const [formState, setFormState] = useState<FormState>(
    () => {
      const fallback = buildFormState(caseRecord);

      if (!caseRecord && initialClientId) {
        fallback.client_id = initialClientId;
      }

      return loadSavedCaseDraft(
        draftStorageKey,
        fallback,
      );
    },
  );

  const [error, setError] = useState<string | null>(
    null,
  );

  const [conflictNote, setConflictNote] = useState('');
  useEffect(() => { setConflictNote(''); }, [formState.client_id, formState.opponent_name, formState.opponent_company]);
  const conflictScreen = <ConflictScreen clientId={formState.client_id} opponent={formState.opponent_name} company={formState.opponent_company} exclude={caseRecord?.id} note={conflictNote} onNote={setConflictNote} />;
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (!caseRecord && initialClientId) {
      setFormState((current) => ({
        ...current,
        client_id: current.client_id || initialClientId,
      }));
    }
  }, [caseRecord, initialClientId]);

  useEffect(() => {
    const fallback = buildFormState(caseRecord);

    if (!caseRecord && initialClientId) {
      fallback.client_id = initialClientId;
    }

    setFormState(
      loadSavedCaseDraft(
        draftStorageKey,
        fallback,
      ),
    );
    setHydratedDraftKey(draftStorageKey);
  }, [
    caseRecord,
    draftStorageKey,
    initialClientId,
  ]);

  useEffect(() => {
    if (!draftStorageKey || hydratedDraftKey !== draftStorageKey) return;
    saveCaseDraft(
      draftStorageKey,
      formState,
    );
  }, [
    draftStorageKey,
    formState,
    hydratedDraftKey,
  ]);

  const clientOptions = useMemo(
    () => [
      { id: '', full_name: tr('Select client') },
      ...clients,
    ],
    [clients, interfaceLanguage],
  );

  const staffOptions = useMemo(
    () => [
      { id: '', full_name: tr('Select staff member') },
      ...staff,
    ],
    [staff, interfaceLanguage],
  );

  const validationErrors = useMemo(() => {
    const errors: string[] = [];

    if (!formState.client_id) {
      errors.push(tr("Please assign a client."));
    }

    if (!formState.case_type.trim()) {
      errors.push(tr("Matter type is required."));
    }

    if (!formState.assigned_staff_id) {
      errors.push(tr("Assigned staff is required."));
    }

    if (
      formState.completion_percentage &&
      (Number(formState.completion_percentage) < 0 ||
        Number(formState.completion_percentage) > 100)
    ) {
      errors.push(
        tr("Completion percentage must be between 0 and 100."),
      );
    }

    const numericFields: Array<
      [keyof FormState, string]
    > = [
      ['case_value', 'Case value'],
      ['claim_amount', 'Claim amount'],
      ['settlement_amount', 'Settlement amount'],
      ['judgment_amount', 'Judgment amount'],
      ['recovered_amount', 'Recovered amount'],
    ];

    numericFields.forEach(([key, label]) => {
      const value = formState[key];

      if (
        typeof value === 'string' &&
        value !== '' &&
        (Number.isNaN(Number(value)) ||
          Number(value) < 0)
      ) {
        errors.push(tr("{0} must be a valid number.", [label]));
      }
    });

    return errors;
  }, [formState, interfaceLanguage]);

  const setField = <K extends keyof FormState>(
    field: K,
    value: FormState[K],
  ) => {
    setFormState((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setError(null);

    if (validationErrors.length > 0) {
      setError(validationErrors.join(' '));
      return;
    }

    const optionalText = (value: string) =>
      value.trim() || null;
    const optionalNumber = (value: string) =>
      value === '' ? null : Number(value);
    const optionalDate = (value: string) =>
      value || null;

    const payload = {
      client_id: formState.client_id,
      case_number:
        optionalText(formState.case_number) ??
        `PENDING-${Date.now()}`,
      matter_number:
        optionalText(formState.matter_number),
      case_type: formState.case_type.trim(),
      practice_area:
        optionalText(formState.practice_area),
      department:
        optionalText(formState.department),
      case_category:
        optionalText(formState.case_category),
      proceeding_type:
        optionalText(formState.proceeding_type),
      jurisdiction:
        optionalText(formState.jurisdiction),
      external_reference:
        optionalText(formState.external_reference),
      file_reference:
        optionalText(formState.file_reference),

      court: optionalText(formState.court) ?? '',
      court_division:
        optionalText(formState.court_division),
      court_level:
        optionalText(formState.court_level),
      court_case_number:
        optionalText(formState.court_case_number),
      police_case_number:
        optionalText(formState.police_case_number),
      prosecution_number:
        optionalText(formState.prosecution_number),
      execution_number:
        optionalText(formState.execution_number),
      judge_name:
        optionalText(formState.judge_name),

      opponent_name:
        optionalText(formState.opponent_name),
      opponent_type:
        optionalText(formState.opponent_type),
      opponent_company:
        optionalText(formState.opponent_company),
      opponent_lawyer:
        optionalText(formState.opponent_lawyer),
      opponent_law_firm:
        optionalText(formState.opponent_law_firm),
      opponent_email:
        optionalText(formState.opponent_email),
      opponent_phone:
        optionalText(formState.opponent_phone),

      assigned_staff_id:
        formState.assigned_staff_id,
      responsible_lawyer_id:
        optionalText(
          formState.responsible_lawyer_id,
        ),
      case_manager_id:
        optionalText(formState.case_manager_id),
      legal_assistant_id:
        optionalText(formState.legal_assistant_id),
      assigned_team:
        optionalText(formState.assigned_team),

      status: formState.status,
      priority: formState.priority,
      case_stage:
        optionalText(formState.case_stage),
      risk_level: formState.risk_level,
      confidentiality_level:
        formState.confidentiality_level,
      completion_percentage:
        optionalNumber(
          formState.completion_percentage,
        ) ?? 0,
      is_vip: formState.is_vip,
      requires_urgent_action:
        formState.requires_urgent_action,
      is_archived: formState.is_archived,

      filing_date:
        optionalDate(formState.filing_date),
      opened_at: optionalDate(formState.opened_at),
      next_action_at:
        optionalDate(formState.next_action_at),
      limitation_date:
        optionalDate(formState.limitation_date),
      judgment_at:
        optionalDate(formState.judgment_at),
      closed_at: optionalDate(formState.closed_at),

      case_value:
        optionalNumber(formState.case_value) ?? 0,
      claim_amount:
        optionalNumber(formState.claim_amount),
      settlement_amount:
        optionalNumber(formState.settlement_amount),
      judgment_amount:
        optionalNumber(formState.judgment_amount),
      recovered_amount:
        optionalNumber(formState.recovered_amount),
      currency:
        formState.currency.trim().toUpperCase() ||
        'AED',
      fee_arrangement:
        optionalText(formState.fee_arrangement),
      description:
        optionalText(formState.description),
      facts_summary:
        optionalText(formState.facts_summary),
      client_objective:
        optionalText(formState.client_objective),
      legal_strategy:
        optionalText(formState.legal_strategy),
      next_actions:
        optionalText(formState.next_actions),
      internal_notes:
        optionalText(formState.internal_notes),

      ai_summary:
        optionalText(formState.ai_summary),
      ai_risk_analysis:
        optionalText(formState.ai_risk_assessment),
      ai_recommended_actions:
        optionalText(
          formState.ai_recommended_actions,
        ),
    } as unknown as CaseInsert | CaseUpdate;

    try {
      await onSubmit({...payload, conflict_review_note: conflictNote || null});

      clearCaseDraft(draftStorageKey);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Unable to save matter.',
      );
    }
  };

  const sectionProgress = useMemo(() => {
    const hasValue = (value: unknown) =>
      typeof value === 'string'
        ? value.trim().length > 0
        : Boolean(value);

    return {
      'case-section-matter':
        hasValue(formState.client_id) &&
        hasValue(formState.case_type),

      'case-section-court':
        hasValue(formState.court) ||
        hasValue(formState.court_case_number) ||
        hasValue(formState.police_case_number) ||
        hasValue(formState.prosecution_number) ||
        hasValue(formState.execution_number),

      'case-section-opponent':
        hasValue(formState.opponent_name) ||
        hasValue(formState.opponent_company) ||
        hasValue(formState.opponent_lawyer),

      'case-section-team':
        hasValue(formState.assigned_staff_id),

      'case-section-dates':
        hasValue(formState.filing_date) ||
        hasValue(formState.opened_at) ||
        hasValue(formState.first_hearing_at) ||
        hasValue(formState.next_hearing_at) ||
        hasValue(formState.next_action_at) ||
        hasValue(formState.limitation_date),

      'case-section-finance':
        hasValue(formState.case_value) ||
        hasValue(formState.claim_amount),

      'case-section-management':
        hasValue(formState.status) &&
        hasValue(formState.priority) &&
        hasValue(formState.risk_level),

      'case-section-details':
        hasValue(formState.description) ||
        hasValue(formState.facts_summary) ||
        hasValue(formState.client_objective) ||
        hasValue(formState.legal_strategy) ||
        hasValue(formState.next_actions),

      'case-section-ai':
        hasValue(formState.ai_summary) ||
        hasValue(formState.ai_risk_assessment) ||
        hasValue(formState.ai_recommended_actions),
    };
  }, [formState, interfaceLanguage]);

  const completedSectionCount =
    Object.values(sectionProgress).filter(Boolean).length;

  const requiredMatterMissing =
    !formState.client_id ||
    !formState.case_type.trim();

  const requiredTeamMissing =
    !formState.assigned_staff_id;

  const [quickIntake, setQuickIntake] = useState(true);
  const [referenceType, setReferenceType] = useState<'court_case_number' | 'police_case_number' | 'prosecution_number' | 'execution_number'>('court_case_number');
  const referenceLabels = {court_case_number: 'Court Case Number', police_case_number: 'Police Case Number', prosecution_number: 'Prosecution Number', execution_number: 'Execution Number'};

  const [openSection, setOpenSection] =
    useState<string>('case-section-matter');

  const openFormSection = (
    sectionId: string,
  ) => {
    setOpenSection(sectionId);

    requestAnimationFrame(() => {
      document
        .getElementById(sectionId)
        ?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
    });
  };

  if (!caseRecord && quickIntake) return (
    <form className="case-form case-intake" onSubmit={handleSubmit}>
      <section className="case-intake-card">
        <h3>{tr('Case essentials')}</h3>
        <p>{tr('Start with the basics. You can complete the full case record after saving.')}</p>
        <fieldset disabled={loading} className="case-form-grid case-intake-fields">
          <SelectField id="client_id" label={tr('Client')} value={formState.client_id} onChange={value => setField('client_id', value)} options={clientOptions.map(client => ({value: client.id, label: client.full_name}))} required />
          <TextField id="case_type" label={tr('Case Type')} value={formState.case_type} onChange={value => setField('case_type', value)} placeholder={tr('e.g. Civil dispute')} required />
          <TextField id="opponent_name" label={tr('Opponent Name')} value={formState.opponent_name} onChange={value => setField('opponent_name', value)} placeholder={tr('If known')} />
          <SelectField id="assigned_staff_id" label={tr('Responsible Person')} value={formState.assigned_staff_id} onChange={value => setField('assigned_staff_id', value)} options={staffOptions.map(member => ({value: member.id, label: member.full_name}))} required />
          <SelectField id="priority" label={tr('Priority')} value={formState.priority} onChange={value => setField('priority', value as CasePriority)} options={[{value:'low',label:tr('Low')},{value:'medium',label:tr('Normal')},{value:'high',label:tr('High')},{value:'urgent',label:tr('Urgent')}]} />
          <TextAreaField id="description" label={tr('Brief Case Summary')} value={formState.description} onChange={value => setField('description', value)} placeholder={tr('What happened and what help does the client need?')} />
        </fieldset>
        <p className="case-intake-reference-note">{tr('Your internal reference is generated when the case is saved. A court number is optional until available.')}</p>
      </section>
      <details className="case-intake-card case-intake-optional">
        <summary>{tr('Court or official reference (optional)')}</summary>
        <fieldset disabled={loading} className="case-form-grid case-intake-fields">
          <TextField id="court" label={tr('Court')} value={formState.court} onChange={value => setField('court', value)} placeholder={tr('If already filed')} />
          <SelectField id="intake_reference_type" label={tr('Reference Type')} value={referenceType} onChange={value => setReferenceType(value as typeof referenceType)} options={[{value:'court_case_number',label:tr('Court Case Number')},{value:'police_case_number',label:tr('Police Case Number')},{value:'prosecution_number',label:tr('Prosecution Number')},{value:'execution_number',label:tr('Execution Number')}]} />
          <TextField id={referenceType} label={tr(referenceLabels[referenceType])} value={formState[referenceType]} onChange={value => setField(referenceType, value)} placeholder={tr('If known')} />
        </fieldset>
      </details>
      <details className="case-intake-card case-intake-optional">
        <summary>{tr('Deadlines and confidentiality (optional)')}</summary>
        <p>{tr('Record any known deadline now, especially a limitation date.')}</p>
        <fieldset disabled={loading} className="case-form-grid case-intake-fields">
          <TextField id="limitation_date" label={tr('Limitation Date')} type="date" value={formState.limitation_date} onChange={value => setField('limitation_date', value)} />
          <TextField id="next_action_at" label={tr('Next Action Due')} type="datetime-local" value={formState.next_action_at} onChange={value => setField('next_action_at', value)} />
          <SelectField id="confidentiality_level" label={tr('Confidentiality')} value={formState.confidentiality_level} onChange={value => setField('confidentiality_level', value as ConfidentialityLevel)} options={[{value:'internal',label:tr('Internal')},{value:'confidential',label:tr('Confidential')},{value:'highly_confidential',label:tr('Highly Confidential')}]} />
        </fieldset>
        <p>{tr('Case confidentiality is a classification label. Document access is controlled separately.')}</p>
      </details>
      {conflictScreen}
      {error && <div className="case-form-error" role="alert"><AlertTriangle size={18} /><span>{tr(error)}</span></div>}
      <div className={isOnline ? 'case-form-draft-note' : 'case-form-draft-note offline'}>{isOnline ? tr('Draft is saved locally on this device until the matter is successfully saved.') : tr('Offline — draft is saved locally. Reconnect before saving this matter to SHAB.')}</div>
      <div className="case-form-actions case-intake-actions">
        <button type="button" className="secondary-action-button" disabled={loading} onClick={() => setQuickIntake(false)}>{tr('Full record (optional)')}</button>
        <button type="submit" className="primary-action-button" disabled={loading || !isOnline}><Save size={18} />{loading ? tr('Saving…') : tr(submitLabel)}</button>
      </div>
    </form>
  );

  return (
    <form
      className="case-form"
      onSubmit={handleSubmit}
    >
      {conflictScreen}
      {!caseRecord && <button type="button" className="secondary-action-button" disabled={loading} onClick={() => setQuickIntake(true)}>{tr("Back to essentials")}</button>}
      <div className="case-form-navigation">
        <div className="case-form-navigation-heading">
          <div>
            <strong>{tr("Matter Setup")}</strong>
            <span>
              {completedSectionCount}{" "}{tr("of 9 sections started")}</span>
          </div>

          <div className="case-form-navigation-progress">
            <span
              style={{
                width: `${(completedSectionCount / 9) * 100}%`,
              }}
            />
          </div>
        </div>

        <nav
          className="case-form-section-nav"
          aria-label={tr("Matter form sections")}
        >
          {[
            ['case-section-matter', 'Matter'],
            ['case-section-court', 'Court'],
            ['case-section-opponent', 'Opponent'],
            ['case-section-team', 'Team'],
            ['case-section-dates', 'Dates'],
            ['case-section-finance', 'Finance'],
            ['case-section-management', 'Management'],
            ['case-section-details', 'Details'],
            ['case-section-ai', 'AI'],
          ].map(([sectionId, label]) => {
            const completed =
              sectionProgress[
                sectionId as keyof typeof sectionProgress
              ];

            const requiredMissing =
              (sectionId === 'case-section-matter' &&
                requiredMatterMissing) ||
              (sectionId === 'case-section-team' &&
                requiredTeamMissing);

            return (
              <button
                key={sectionId}
                type="button"
                className={[
                  openSection === sectionId
                    ? 'active'
                    : '',
                  completed
                    ? 'completed'
                    : '',
                  requiredMissing
                    ? 'required-missing'
                    : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() =>
                  openFormSection(sectionId)
                }
              >
                <span className="case-form-nav-label">
                  {label}
                </span>

                <span
                  className="case-form-nav-state"
                  aria-hidden="true"
                >
                  {completed
                    ? '✓'
                    : requiredMissing
                      ? '!'
                      : '○'}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <FormSection
        id="case-section-matter"
        isOpen={openSection === 'case-section-matter'}
        onToggle={() =>
          setOpenSection(
            openSection === 'case-section-matter'
              ? ''
              : 'case-section-matter',
          )
        }
        icon={<BriefcaseBusiness size={20} />}
        title={tr("Matter Information")}
        description={tr("Core classification and internal references.")}
      >
        <SelectField
          id="client_id"
          label={tr("Client")}
          value={formState.client_id}
          onChange={(value) =>
            setField('client_id', value)
          }
          options={clientOptions.map((client) => ({
            value: client.id,
            label: client.full_name,
          }))}
          required
        />

        <TextField
          id="case_number"
          label={tr("Internal Case Number")}
          value={formState.case_number}
          onChange={(value) =>
            setField('case_number', value)
          }
          placeholder={tr("Leave blank if automatically generated")}
        />

        <TextField
          id="matter_number"
          label={tr("Matter Number")}
          value={formState.matter_number}
          onChange={(value) =>
            setField('matter_number', value)
          }
          placeholder={tr("Automatically generated where configured")}
          disabled={!caseRecord}
        />

        <TextField
          id="case_type"
          label={tr("Matter Type")}
          value={formState.case_type}
          onChange={(value) =>
            setField('case_type', value)
          }
          placeholder={tr("e.g. Civil dispute")}
          required
        />

        <SelectField
          id="practice_area"
          label={tr("Practice Area")}
          value={formState.practice_area}
          onChange={(value) =>
            setField('practice_area', value)
          }
          options={[
            { value: '', label: 'Select practice area' },
            { value: 'Civil', label: 'Civil' },
            { value: 'Criminal', label: 'Criminal' },
            { value: 'Commercial', label: 'Commercial' },
            { value: 'Corporate', label: 'Corporate' },
            { value: 'Labour', label: 'Labour' },
            { value: 'Real Estate', label: 'Real Estate' },
            { value: 'Family', label: 'Family' },
            { value: 'Rental Dispute', label: 'Rental Dispute' },
            { value: 'Banking', label: 'Banking' },
            { value: 'Arbitration', label: 'Arbitration' },
            { value: 'Immigration', label: 'Immigration' },
            { value: 'Debt Recovery', label: 'Debt Recovery' },
            { value: 'Other', label: 'Other' },
          ]}
        />

        <TextField
          id="department"
          label={tr("Department")}
          value={formState.department}
          onChange={(value) =>
            setField('department', value)
          }
          placeholder={tr("e.g. Litigation")}
        />

        <TextField
          id="case_category"
          label={tr("Matter Category")}
          value={formState.case_category}
          onChange={(value) =>
            setField('case_category', value)
          }
          placeholder={tr("e.g. Recovery claim")}
        />

        <TextField
          id="proceeding_type"
          label={tr("Proceeding Type")}
          value={formState.proceeding_type}
          onChange={(value) =>
            setField('proceeding_type', value)
          }
          placeholder={tr("e.g. First instance")}
        />

        <TextField
          id="jurisdiction"
          label={tr("Jurisdiction")}
          value={formState.jurisdiction}
          onChange={(value) =>
            setField('jurisdiction', value)
          }
          placeholder={tr("e.g. Dubai, UAE")}
        />

        <TextField
          id="external_reference"
          label={tr("External Reference")}
          value={formState.external_reference}
          onChange={(value) =>
            setField('external_reference', value)
          }
        />

        <TextField
          id="file_reference"
          label={tr("File Reference")}
          value={formState.file_reference}
          onChange={(value) =>
            setField('file_reference', value)
          }
        />
      </FormSection>

      <FormSection
        id="case-section-court"
        isOpen={openSection === 'case-section-court'}
        onToggle={() =>
          setOpenSection(
            openSection === 'case-section-court'
              ? ''
              : 'case-section-court',
          )
        }
        icon={<Gavel size={20} />}
        title={tr("Court & Proceedings")}
        description={tr("Court, police, prosecution and execution references.")}
      >
        <TextField
          id="court"
          label={tr("Court")}
          value={formState.court}
          onChange={(value) =>
            setField('court', value)
          }
          placeholder={tr("e.g. Dubai Courts")}
        />

        <TextField
          id="court_division"
          label={tr("Court Division")}
          value={formState.court_division}
          onChange={(value) =>
            setField('court_division', value)
          }
        />

        <TextField
          id="court_level"
          label={tr("Court Level")}
          value={formState.court_level}
          onChange={(value) =>
            setField('court_level', value)
          }
          placeholder={tr("e.g. First Instance")}
        />

        <TextField
          id="court_case_number"
          label={tr("Court Case Number")}
          value={formState.court_case_number}
          onChange={(value) =>
            setField('court_case_number', value)
          }
        />

        <TextField
          id="police_case_number"
          label={tr("Police Case Number")}
          value={formState.police_case_number}
          onChange={(value) =>
            setField('police_case_number', value)
          }
        />

        <TextField
          id="prosecution_number"
          label={tr("Prosecution Number")}
          value={formState.prosecution_number}
          onChange={(value) =>
            setField('prosecution_number', value)
          }
        />

        <TextField
          id="execution_number"
          label={tr("Execution Number")}
          value={formState.execution_number}
          onChange={(value) =>
            setField('execution_number', value)
          }
        />

        <TextField
          id="judge_name"
          label={tr("Judge")}
          value={formState.judge_name}
          onChange={(value) =>
            setField('judge_name', value)
          }
        />
      </FormSection>

      <FormSection
        id="case-section-opponent"
        isOpen={openSection === 'case-section-opponent'}
        onToggle={() =>
          setOpenSection(
            openSection === 'case-section-opponent'
              ? ''
              : 'case-section-opponent',
          )
        }
        icon={<Building2 size={20} />}
        title={tr("Opponent Information")}
        description={tr("Adverse party and opposing legal representatives.")}
      >
        <TextField
          id="opponent_name"
          label={tr("Opponent Name")}
          value={formState.opponent_name}
          onChange={(value) =>
            setField('opponent_name', value)
          }
        />

        <TextField
          id="opponent_type"
          label={tr("Opponent Type")}
          value={formState.opponent_type}
          onChange={(value) =>
            setField('opponent_type', value)
          }
          placeholder={tr("Individual, company or authority")}
        />

        <TextField
          id="opponent_company"
          label={tr("Opponent Company")}
          value={formState.opponent_company}
          onChange={(value) =>
            setField('opponent_company', value)
          }
        />

        <TextField
          id="opponent_lawyer"
          label={tr("Opponent Lawyer")}
          value={formState.opponent_lawyer}
          onChange={(value) =>
            setField('opponent_lawyer', value)
          }
        />

        <TextField
          id="opponent_law_firm"
          label={tr("Opponent Law Firm")}
          value={formState.opponent_law_firm}
          onChange={(value) =>
            setField('opponent_law_firm', value)
          }
        />

        <TextField
          id="opponent_email"
          label={tr("Opponent Email")}
          type="email"
          value={formState.opponent_email}
          onChange={(value) =>
            setField('opponent_email', value)
          }
        />

        <TextField
          id="opponent_phone"
          label={tr("Opponent Phone")}
          type="tel"
          value={formState.opponent_phone}
          onChange={(value) =>
            setField('opponent_phone', value)
          }
        />
      </FormSection>

      <FormSection
        id="case-section-team"
        isOpen={openSection === 'case-section-team'}
        onToggle={() =>
          setOpenSection(
            openSection === 'case-section-team'
              ? ''
              : 'case-section-team',
          )
        }
        icon={<UsersRound size={20} />}
        title={tr("Legal Team")}
        description={tr("Assign the responsible legal professionals.")}
      >
        <SelectField
          id="assigned_staff_id"
          label={tr("Primary Assigned Staff")}
          value={formState.assigned_staff_id}
          onChange={(value) =>
            setField('assigned_staff_id', value)
          }
          options={staffOptions.map((member) => ({
            value: member.id,
            label: member.full_name,
          }))}
          required
        />

        <SelectField
          id="responsible_lawyer_id"
          label={tr("Responsible Lawyer")}
          value={formState.responsible_lawyer_id}
          onChange={(value) =>
            setField('responsible_lawyer_id', value)
          }
          options={staffOptions.map((member) => ({
            value: member.id,
            label: member.full_name,
          }))}
        />

        <SelectField
          id="case_manager_id"
          label={tr("Case Manager")}
          value={formState.case_manager_id}
          onChange={(value) =>
            setField('case_manager_id', value)
          }
          options={staffOptions.map((member) => ({
            value: member.id,
            label: member.full_name,
          }))}
        />

        <SelectField
          id="legal_assistant_id"
          label={tr("Legal Assistant")}
          value={formState.legal_assistant_id}
          onChange={(value) =>
            setField('legal_assistant_id', value)
          }
          options={staffOptions.map((member) => ({
            value: member.id,
            label: member.full_name,
          }))}
        />

        <TextField
          id="assigned_team"
          label={tr("Assigned Team")}
          value={formState.assigned_team}
          onChange={(value) =>
            setField('assigned_team', value)
          }
          placeholder={tr("e.g. Litigation Team A")}
        />
      </FormSection>

      <FormSection
        id="case-section-dates"
        isOpen={openSection === 'case-section-dates'}
        onToggle={() =>
          setOpenSection(
            openSection === 'case-section-dates'
              ? ''
              : 'case-section-dates',
          )
        }
        icon={<CalendarDays size={20} />}
        title={tr("Important Dates")}
        description={tr("Track filing, deadlines, limitation, judgment and closure dates. Hearing dates are synchronized from the Hearings module.")}
      >
        <TextField
          id="filing_date"
          label={tr("Filing Date")}
          type="date"
          value={formState.filing_date}
          onChange={(value) =>
            setField('filing_date', value)
          }
        />

        <TextField
          id="opened_at"
          label={tr("Opened At")}
          type="datetime-local"
          value={formState.opened_at}
          onChange={(value) =>
            setField('opened_at', value)
          }
        />

        <TextField
          id="next_action_at"
          label={tr("Next Action Due")}
          type="datetime-local"
          value={formState.next_action_at}
          onChange={(value) =>
            setField('next_action_at', value)
          }
        />

        <TextField
          id="limitation_date"
          label={tr("Limitation Date")}
          type="date"
          value={formState.limitation_date}
          onChange={(value) =>
            setField('limitation_date', value)
          }
        />

        <TextField
          id="judgment_at"
          label={tr("Judgment Date")}
          type="datetime-local"
          value={formState.judgment_at}
          onChange={(value) =>
            setField('judgment_at', value)
          }
        />

        <TextField
          id="closed_at"
          label={tr("Closed At")}
          type="datetime-local"
          value={formState.closed_at}
          onChange={(value) =>
            setField('closed_at', value)
          }
        />
      </FormSection>

      <FormSection
        id="case-section-finance"
        isOpen={openSection === 'case-section-finance'}
        onToggle={() =>
          setOpenSection(
            openSection === 'case-section-finance'
              ? ''
              : 'case-section-finance',
          )
        }
        icon={<CircleDollarSign size={20} />}
        title={tr("Financial Position")}
        description={tr("Matter value, recovery, billing and payment tracking.")}
      >
        <SelectField
          id="currency"
          label={tr("Currency")}
          value={formState.currency}
          onChange={(value) =>
            setField('currency', value)
          }
          options={[
            { value: 'AED', label: 'AED' },
            { value: 'USD', label: 'USD' },
            { value: 'EUR', label: 'EUR' },
            { value: 'GBP', label: 'GBP' },
            { value: 'PKR', label: 'PKR' },
            { value: 'INR', label: 'INR' },
          ]}
        />

        <NumberField
          id="case_value"
          label={tr("Case Value")}
          value={formState.case_value}
          onChange={(value) =>
            setField('case_value', value)
          }
        />

        <NumberField
          id="claim_amount"
          label={tr("Claim Amount")}
          value={formState.claim_amount}
          onChange={(value) =>
            setField('claim_amount', value)
          }
        />

        <NumberField
          id="settlement_amount"
          label={tr("Settlement Amount")}
          value={formState.settlement_amount}
          onChange={(value) =>
            setField('settlement_amount', value)
          }
        />

        <NumberField
          id="judgment_amount"
          label={tr("Judgment Amount")}
          value={formState.judgment_amount}
          onChange={(value) =>
            setField('judgment_amount', value)
          }
        />

        <NumberField
          id="recovered_amount"
          label={tr("Recovered Amount")}
          value={formState.recovered_amount}
          onChange={(value) =>
            setField('recovered_amount', value)
          }
        />

        <TextField
          id="fee_arrangement"
          label={tr("Fee Arrangement")}
          value={formState.fee_arrangement}
          onChange={(value) =>
            setField('fee_arrangement', value)
          }
          placeholder={tr("Fixed, hourly, retainer or contingency")}
        />

      </FormSection>

      <FormSection
        id="case-section-management"
        isOpen={openSection === 'case-section-management'}
        onToggle={() =>
          setOpenSection(
            openSection === 'case-section-management'
              ? ''
              : 'case-section-management',
          )
        }
        icon={<ShieldCheck size={20} />}
        title={tr("Matter Management")}
        description={tr("Status, stage, risk and access controls.")}
      >
        <SelectField
          id="status"
          label={tr("Status")}
          value={formState.status}
          onChange={(value) =>
            setField('status', value as CaseStatus)
          }
          options={[
            { value: 'open', label: 'Open' },
            { value: 'pending', label: 'Pending' },
            { value: 'in_court', label: 'In Court' },
            { value: 'appeal', label: 'Appeal' },
            { value: 'closed', label: 'Closed' },
          ]}
          required
        />

        <SelectField
          id="priority"
          label={tr("Priority")}
          value={formState.priority}
          onChange={(value) =>
            setField(
              'priority',
              value as CasePriority,
            )
          }
          options={[
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
            { value: 'urgent', label: 'Urgent' },
          ]}
          required
        />

        <SelectField
          id="case_stage"
          label={tr("Matter Stage")}
          value={formState.case_stage}
          onChange={(value) =>
            setField('case_stage', value)
          }
          options={[
            { value: 'intake', label: 'Intake' },
            { value: 'review', label: 'Review' },
            { value: 'notice', label: 'Legal Notice' },
            { value: 'negotiation', label: 'Negotiation' },
            { value: 'filing', label: 'Filing' },
            { value: 'in_court', label: 'In Court' },
            { value: 'judgment', label: 'Judgment' },
            { value: 'execution', label: 'Execution' },
            { value: 'appeal', label: 'Appeal' },
            { value: 'settlement', label: 'Settlement' },
            { value: 'closed', label: 'Closed' },
          ]}
        />

        <SelectField
          id="risk_level"
          label={tr("Risk Level")}
          value={formState.risk_level}
          onChange={(value) =>
            setField(
              'risk_level',
              value as RiskLevel,
            )
          }
          options={[
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
            { value: 'critical', label: 'Critical' },
          ]}
        />

        <SelectField
          id="confidentiality_level"
          label={tr("Confidentiality")}
          value={formState.confidentiality_level}
          onChange={(value) =>
            setField(
              'confidentiality_level',
              value as ConfidentialityLevel,
            )
          }
          options={[
            { value: 'internal', label: 'Internal' },
            { value: 'confidential', label: 'Confidential' },
            {
              value: 'highly_confidential',
              label: 'Highly Confidential',
            },
          ]}
        />

        <NumberField
          id="completion_percentage"
          label={tr("Completion Percentage")}
          value={formState.completion_percentage}
          onChange={(value) =>
            setField('completion_percentage', value)
          }
          min={0}
          max={100}
          step={1}
        />

        <div className="case-form-toggle-grid case-form-field-wide">
          <ToggleField
            id="is_vip"
            label={tr("VIP Matter")}
            description={tr("Flag this matter for priority client handling.")}
            checked={formState.is_vip}
            onChange={(checked) =>
              setField('is_vip', checked)
            }
          />

          <ToggleField
            id="requires_urgent_action"
            label={tr("Urgent Action Required")}
            description={tr("Display urgent warnings across the matter workspace.")}
            checked={formState.requires_urgent_action}
            onChange={(checked) =>
              setField(
                'requires_urgent_action',
                checked,
              )
            }
          />

          <ToggleField
            id="is_archived"
            label={tr("Archived")}
            description={tr("Hide this matter from active operational views.")}
            checked={formState.is_archived}
            onChange={(checked) =>
              setField('is_archived', checked)
            }
          />
        </div>
      </FormSection>

      <FormSection
        id="case-section-details"
        isOpen={openSection === 'case-section-details'}
        onToggle={() =>
          setOpenSection(
            openSection === 'case-section-details'
              ? ''
              : 'case-section-details',
          )
        }
        icon={<FileText size={20} />}
        title={tr("Matter Details")}
        description={tr("Facts, objectives, strategy and internal notes.")}
      >
        <TextAreaField
          id="description"
          label={tr("Matter Description")}
          value={formState.description}
          onChange={(value) =>
            setField('description', value)
          }
          placeholder={tr("General summary of the legal matter")}
        />

        <TextAreaField
          id="facts_summary"
          label={tr("Facts Summary")}
          value={formState.facts_summary}
          onChange={(value) =>
            setField('facts_summary', value)
          }
          placeholder={tr("Chronology and material facts")}
        />

        <TextAreaField
          id="client_objective"
          label={tr("Client Objective")}
          value={formState.client_objective}
          onChange={(value) =>
            setField('client_objective', value)
          }
          placeholder={tr("What outcome is the client seeking?")}
        />

        <TextAreaField
          id="legal_strategy"
          label={tr("Legal Strategy")}
          value={formState.legal_strategy}
          onChange={(value) =>
            setField('legal_strategy', value)
          }
          placeholder={tr("Planned legal approach")}
        />

        <TextAreaField
          id="next_actions"
          label={tr("Next Actions")}
          value={formState.next_actions}
          onChange={(value) =>
            setField('next_actions', value)
          }
          placeholder={tr("Immediate and upcoming action items")}
        />

        <TextAreaField
          id="internal_notes"
          label={tr("Internal Notes")}
          value={formState.internal_notes}
          onChange={(value) =>
            setField('internal_notes', value)
          }
          placeholder={tr("Private notes for the legal team")}
        />
      </FormSection>

      <FormSection
        id="case-section-ai"
        isOpen={openSection === 'case-section-ai'}
        onToggle={() =>
          setOpenSection(
            openSection === 'case-section-ai'
              ? ''
              : 'case-section-ai',
          )
        }
        icon={<Sparkles size={20} />}
        title={tr("AI Legal Intelligence")}
        description={tr("Optional AI-generated summaries and recommendations.")}
      >
        <TextAreaField
          id="ai_summary"
          label={tr("AI Summary")}
          value={formState.ai_summary}
          onChange={(value) =>
            setField('ai_summary', value)
          }
        />

        <TextAreaField
          id="ai_risk_assessment"
          label={tr("AI Risk Assessment")}
          value={formState.ai_risk_assessment}
          onChange={(value) =>
            setField('ai_risk_assessment', value)
          }
        />

        <TextAreaField
          id="ai_recommended_actions"
          label={tr("AI Recommended Actions")}
          value={formState.ai_recommended_actions}
          onChange={(value) =>
            setField(
              'ai_recommended_actions',
              value,
            )
          }
        />
      </FormSection>

      {error ? (
        <div
          className="case-form-error"
          role="alert"
        >
          <AlertTriangle size={18} />
          <span>{tr(error)}</span>
        </div>
      ) : null}

      <div
        className={
          isOnline
            ? 'case-form-draft-note'
            : 'case-form-draft-note offline'
        }
      >
        {isOnline
          ? tr("Draft is saved locally on this device until the matter is successfully saved.")
          : tr("Offline — draft is saved locally. Reconnect before saving this matter to SHAB.")}
      </div>

      <div className="case-form-actions">
        <button
          type="submit"
          className="primary-action-button"
          disabled={loading || !isOnline}
        >
          <Save size={18} />
          {loading ? tr("Saving…") : submitLabel}
        </button>
      </div>
    </form>
  );
}

function FormSection({
  id,
  icon,
  title,
  description,
  children,
  isOpen,
  onToggle,
}: {
  id: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const interfaceLanguage = useLocale();
  return (
    <section
      id={id}
      className={[
        'case-form-section',
        isOpen
          ? 'is-open'
          : 'is-collapsed',
      ].join(' ')}
    >
      <button
        type="button"
        className="case-form-section-header"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={`${id}-content`}
      >
        <div className="case-form-section-heading">
          <div className="case-form-section-icon">
            {icon}
          </div>

          <div>
            <h3>{title}</h3>
            <p>{description}</p>
          </div>
        </div>

        <span
          className="case-form-section-toggle"
          aria-hidden="true"
        >
          {isOpen ? '−' : '+'}
        </span>
      </button>

      {isOpen && (
        <div
          id={`${id}-content`}
          className="case-form-grid"
        >
          {children}
        </div>
      )}
    </section>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  required,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const interfaceLanguage = useLocale();
  return (
    <div className="case-form-field">
      <label htmlFor={id}>
        {label}
        {required ? <span>*</span> : null}
      </label>
      <input dir="auto"
        id={id}
        type={type}
        value={value}
        onChange={(event) =>
          onChange(event.target.value)
        }
        placeholder={placeholder}
        required={required}
        disabled={disabled}
      />
    </div>
  );
}

function NumberField({
  id,
  label,
  value,
  onChange,
  min = 0,
  max,
  step = 0.01,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  const interfaceLanguage = useLocale();
  return (
    <div className="case-form-field">
      <label htmlFor={id}>{label}</label>
      <input dir="ltr"
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) =>
          onChange(event.target.value)
        }
      />
    </div>
  );
}

function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  required,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{
    value: string;
    label: string;
  }>;
  required?: boolean;
}) {
  const interfaceLanguage = useLocale();
  return (
    <div className="case-form-field">
      <label htmlFor={id}>
        {label}
        {required ? <span>*</span> : null}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) =>
          onChange(event.target.value)
        }
        required={required}
      >
        {options.map((option) => (
          <option
            key={`${id}-${option.value}`}
            value={option.value}
          >
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function TextAreaField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const interfaceLanguage = useLocale();
  return (
    <div className="case-form-field case-form-field-wide">
      <label htmlFor={id}>{label}</label>
      <textarea dir="auto"
        id={id}
        value={value}
        onChange={(event) =>
          onChange(event.target.value)
        }
        placeholder={placeholder}
        rows={5}
      />
    </div>
  );
}

function ToggleField({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const interfaceLanguage = useLocale();
  return (
    <label
      className="case-form-toggle"
      htmlFor={id}
    >
      <div>
        <strong>{label}</strong>
        <span>{description}</span>
      </div>

      <span className="case-form-switch">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) =>
            onChange(event.target.checked)
          }
        />
        <span />
      </span>
    </label>
  );
}
