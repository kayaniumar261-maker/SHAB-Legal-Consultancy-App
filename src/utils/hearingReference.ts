import type { Hearing } from '../types/hearing';
const realReference = (value: string | null | undefined) => {
 const reference=value?.trim();
 return reference && !/^PENDING(?:-|$)/i.test(reference) ? reference : '';
};
export function getHearingCaseReference(hearing: Pick<Hearing,'case'>): string {
 return realReference(hearing.case?.court_case_number)
  || realReference(hearing.case?.case_number)
  || realReference(hearing.case?.matter_number)
  || 'Case reference unavailable';
}
export function getHearingReferenceLabel(hearing:Hearing):string {
 if(realReference(hearing.case?.court_case_number))return 'Court case number';
 if(realReference(hearing.case?.case_number))return 'Case reference';
 return 'Internal reference';
}
export function hearingDayKey(value:string|Date):string {
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dubai',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
export function hearingDayStart(now=new Date()):Date{return new Date(hearingDayKey(now)+'T00:00:00+04:00');}
export function hearingWeekStart(now=new Date()):Date {
 const day=new Date(hearingDayKey(now)+'T00:00:00Z').getUTCDay();
 return new Date(hearingDayStart(now).getTime()-(day===0?6:day-1)*86400000);
}
export function hearingNeedsResultReview(hearing:Pick<Hearing,'hearing_at'|'status'>,now=new Date()):boolean {
 return ['scheduled','pending','adjourned'].includes(hearing.status.trim().toLowerCase()) && Boolean(hearingDayKey(hearing.hearing_at)) && hearingDayKey(hearing.hearing_at)<hearingDayKey(now);
}
