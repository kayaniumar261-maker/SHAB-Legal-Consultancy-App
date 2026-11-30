export function normalisePhone(value: string) {
  let phone=value.replace(/[^0-9]/g,'');
  if(phone.startsWith('00'))phone=phone.slice(2);
  if(/^05\d{8}$/.test(phone))phone='971'+phone.slice(1);
  return phone;
}
export function matchingContacts<T extends {id:string;email:string|null;phone:string|null}>(rows:T[],email:string,phone:string,excludeId?:string) {
 const mail=email.trim().toLowerCase(),number=normalisePhone(phone);
 return rows.filter(row=>row.id!==excludeId&&((mail&&row.email?.trim().toLowerCase()===mail)||(number&&normalisePhone(row.phone||'')===number)));
}
export function dubaiDateTime(value:string|null|undefined) {
 if(!value)return '';
 const date=new Date(value);if(Number.isNaN(date.getTime()))return '';
 return new Date(date.getTime()+4*3600000).toISOString().slice(0,16);
}
export function taskDeadline(date:string,time:string) {
 if(!date)return null;
 return new Date(date+'T'+(time||'23:59')+':00+04:00').toISOString();
}
