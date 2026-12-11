export const BUSINESS_TIME_ZONE = 'America/Sao_Paulo';
export function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y,m,d]=value.split('-').map(Number), date=new Date(Date.UTC(y,m-1,d,12));
  return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d;
}
export function todayInSaoPaulo(now=new Date()) {
  const p=new Intl.DateTimeFormat('en-CA',{timeZone:BUSINESS_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const v=Object.fromEntries(p.map(x=>[x.type,x.value])); return v.year+'-'+v.month+'-'+v.day;
}
export function addCalendarDays(date,days) {
  if(!isCalendarDate(date)) throw new Error('Data inválida.');
  const [y,m,d]=date.split('-').map(Number);
  return new Date(Date.UTC(y,m-1,d+Number(days),12)).toISOString().slice(0,10);
}
export function normalizeBrazilPhone(value) {
  let d=String(value??'').replace(/\D/g,'');
  if(d.startsWith('00')) d=d.slice(2);
  if(d.length===10||d.length===11)d='55'+d;
  return /^55[1-9][0-9]9?[0-9]{8}$/.test(d)?d:null;
}
export function calculateOpportunities({establishment,pets,tutors,services,bookings,outreachAttempts,asOf=todayInSaoPaulo()}) {
  const latest=new Map();
  [...services].sort((a,b)=>b.serviceDate.localeCompare(a.serviceDate)||b.createdAt.localeCompare(a.createdAt)).forEach(s=>{if(!latest.has(s.petId))latest.set(s.petId,s);});
  return pets.filter(p=>!p.archivedAt).flatMap(p=>{
    const tutor=tutors.find(t=>t.id===p.tutorId&&!t.archivedAt), service=latest.get(p.id);
    if(!tutor||!service)return [];
    const expected=service.customNextReturnDate||addCalendarDays(service.serviceDate,p.returnIntervalDays);
    const futureBooking=bookings.some(b=>b.petId===p.id&&b.status==='booked'&&(b.scheduledDate||b.scheduledAt?.slice(0,10))>=asOf);
    const cycleAttempts=outreachAttempts.filter(a=>a.petId===p.id&&a.returnCycleServiceId===service.id);
    const last=cycleAttempts.at(-1);
    const followUpDue=last?.outcome==='follow_up_later'&&last.followUpDate&&last.followUpDate<=asOf;
    const due=expected<asOf?'overdue':expected<=addCalendarDays(asOf,establishment.dueSoonDays)?'due_soon':'upcoming';
    let status=due;
    if(tutor.contactPreference==='do_not_contact')status='do_not_contact';
    else if(futureBooking)status='booked';
    else if(last)status=last.outcome==='follow_up_later'?'follow_up':last.outcome==='booked'?'booked':'contacted';
    return [{pet:p,tutor:{id:tutor.id,name:tutor.name,phone:tutor.phone,contactPreference:tutor.contactPreference},latestService:service,expectedReturnDate:expected,status,eligible:!futureBooking&&tutor.contactPreference==='allowed'&&(!last||followUpDue)&&(due==='due_soon'||due==='overdue'),futureBooking,cycleId:service.id}];
  });
}
export function buildWhatsAppMessage({tutorName,petName,serviceName,senderName,tone='warm'}) {
  const first=String(tutorName).trim().split(/\s+/)[0];
  if(tone==='short')return 'Oi, '+first+'! Está chegando a hora do próximo '+serviceName.toLowerCase()+' de '+petName+'. Quer conversar sobre um retorno?';
  if(tone==='professional')return 'Olá, '+first+'. Tudo bem? Já faz um tempo desde o último '+serviceName.toLowerCase()+' de '+petName+'. Se desejar, podemos conversar sobre um próximo retorno. — '+senderName;
  return 'Oi, '+first+'! Tudo bem? Já faz um tempinho desde o último '+serviceName.toLowerCase()+' de '+petName+'. Que tal combinarmos o próximo retorno? — '+senderName;
}
export function whatsAppUrl(phone,text) { return phone?'https://wa.me/'+phone+'?text='+encodeURIComponent(text):null; }
export function metricsForPeriod({services,bookings,outreachAttempts,pets,tutors,establishment,from,to}) {
  const attempts=outreachAttempts.filter(a=>a.contactedAt>=from&&a.contactedAt<=to&&a.confirmed);
  const after=(date,petId)=>attempts.some(a=>a.petId===petId&&a.contactedAt<=date);
  const convertedBookings=bookings.filter(b=>b.createdAt.slice(0,10)>=from&&b.createdAt.slice(0,10)<=to&&after(b.createdAt.slice(0,10),b.petId));
  const returned=services.filter(s=>s.serviceDate>=from&&s.serviceDate<=to&&attempts.some(a=>{const cycle=services.find(previous=>previous.id===a.returnCycleServiceId);return a.petId===s.petId&&a.returnCycleServiceId!==s.id&&cycle&&cycle.serviceDate<s.serviceDate&&a.contactedAt<=s.serviceDate;}));
  const amounts=returned.filter(s=>Number.isInteger(s.amountCents));
  const opportunities=calculateOpportunities({establishment,pets,tutors,services,bookings,outreachAttempts,asOf:to});
  return {period:{from,to},eligiblePets:opportunities.filter(o=>o.eligible).length,confirmedOutreachAttempts:attempts.length,bookingsAfterOutreach:convertedBookings.length,completedServicesAfterOutreach:returned.length,recordedRevenueCents:amounts.reduce((sum,s)=>sum+s.amountCents,0),revenueRecords:amounts.length,servicesMissingAmount:returned.length-amounts.length,definitions:'Janela inclusiva por data local America/Sao_Paulo. Agendamento e serviço são eventos posteriores a contato confirmado para o mesmo pet; sequência observada não prova causalidade. Receita considera apenas serviços concluídos com valor informado.'};
}
