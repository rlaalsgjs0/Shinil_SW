const utf8=new TextEncoder();

function text(value){
  return String(value ?? '').replace(/\r\n/g,'\n').replace(/[\\;,\r\n]/g,character=>{
    if(character==='\r'||character==='\n')return '\\n';
    return '\\'+character;
  });
}

function fold(line){
  const parts=[];
  let current='',length=0;
  // RFC 5545 counts UTF-8 octets and the continuation space toward the limit.
  for(const character of line){
    const bytes=utf8.encode(character).length;
    if(length+bytes>75){
      parts.push(current);
      current=' ';
      length=1;
    }
    current+=character;
    length+=bytes;
  }
  return [...parts,current].join('\r\n');
}

function utcStamp(date){
  return date.toISOString().replace(/[-:]|\.\d{3}/g,'');
}

function koreaTimeToUtc(value){
  // Teamtime stores wall-clock meeting times in Asia/Seoul without an offset.
  const local=value.replace(/T(\d):/,'T0$1:').replace(/:(\d):/,':0$1:');
  return utcStamp(new Date(local+'+09:00'));
}

export function meetingCalendar(meeting){
  const modified=utcStamp(new Date(meeting.updated_at));
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Teamtime//Meetings//KO',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${text(meeting.id)}@teamtime.local`,
    `DTSTAMP:${modified}`,
    `LAST-MODIFIED:${modified}`,
    `SEQUENCE:${meeting.version-1}`,
    `DTSTART:${koreaTimeToUtc(meeting.start_at)}`,
    `DTEND:${koreaTimeToUtc(meeting.end_at)}`,
    `SUMMARY:${text(meeting.title)}`,
    `DESCRIPTION:${text(meeting.agenda)}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].map(fold).join('\r\n')+'\r\n';
}
