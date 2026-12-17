export const notificationTypes={
 assignment:'담당 역할',due:'마감 임박',overdue:'마감 초과',
 conflict:'일정 충돌',meeting:'회의',availability:'가용 시간 요청',project:'프로젝트',other:'기타',
};
export function notificationType(key=''){
 if(key.startsWith('role:'))return key.includes(':overdue:')?'overdue':key.includes(':due:')?'due':'assignment';
 if(key.startsWith('conflict:'))return 'conflict';
 if(key.startsWith('meeting:')||key==='demo:meeting')return 'meeting';
 if(key.startsWith('availability:'))return 'availability';
 if(key.startsWith('ownership:'))return 'project';
 return 'other';
}
