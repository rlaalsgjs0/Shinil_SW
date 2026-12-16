export const fail=(status,message,extra={})=>{throw Object.assign(new Error(message),{status,extra});};
export const required=(value,name)=>{if(!String(value??'').trim())fail(400,`${name}을(를) 입력하세요.`);return String(value).trim();};
export const dateOK=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&!Number.isNaN(Date.parse(`${s}T12:00:00Z`))&&new Date(`${s}T12:00:00Z`).toISOString().slice(0,10)===s;
export const int=(n,min,max,name)=>{n=Number(n);if(!Number.isInteger(n)||n<min||n>max)fail(400,`${name} 값이 올바르지 않습니다.`);return n;};
export const json=(res,status,data,cookie)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...(cookie?{'set-cookie':cookie}:{})});res.end(JSON.stringify(data));return true;};

export async function readBody(req){
  if(req.method==='GET'||req.method==='HEAD')return {};
  let raw='';
  for await(const chunk of req){
    raw+=chunk;
    if(raw.length>1_000_000)fail(413,'요청이 너무 큽니다.');
  }
  if(!raw)return {};
  try{
    const body=JSON.parse(raw);
    if(body===null||typeof body!=='object'||Array.isArray(body))fail(400,'요청 본문은 JSON 객체여야 합니다.');
    return body;
  }
  catch{fail(400,'요청 형식이 올바르지 않습니다.');}
}
