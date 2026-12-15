export const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statusText={available:'가능',unavailable:'불가능',avoid:'기피',unknown:'미입력',todo:'시작 전',doing:'진행 중',review:'검토 요청',done:'완료',blocked:'보류',unassigned:'미배정'};
export const priorityText={low:'낮음',normal:'보통',high:'높음'};
export const week=['일','월','화','수','목','금','토'];
export const dateNow=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'});
export const hm=n=>`${String(Math.floor(n/60)%24).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
export const fmt=d=>d?new Date(d).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'';
export const label=(k)=>statusText[k]||k;

export function meetingGroup(meeting,now=Date.now()){
 if(meeting.status==='cancelled')return 'cancelled';
 // Meeting timestamps are stored in Korean local time without an offset.
 if(Date.parse(`${meeting.end_at}+09:00`)<=now)return 'past';
 return Date.parse(`${meeting.start_at}+09:00`)<=now?'ongoing':'upcoming';
}

export function createRequestId() {
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&0x0f)|0x40;
 bytes[8]=(bytes[8]&0x3f)|0x80;
 const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
