const UPSTREAMS = ['https://cloudflare-dns.com/dns-query','https://dns.google/dns-query'];
const NODE_ID = 'DNS_NODE';
function decode(value) {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const b64=value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4);
    const raw=atob(b64), out=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++) out[i]=raw.charCodeAt(i);
    return out;
  } catch { return null; }
}
const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'content-type, accept','access-control-max-age':'86400'};
export default {
  async fetch(request) {
    const url=new URL(request.url);
    if(url.pathname==='/health') return new Response(JSON.stringify({service:'LEDERG DNS',node:NODE_ID,status:'online',edge:{colo:request.cf?.colo||'unknown',city:request.cf?.city||null,country:request.cf?.country||null},upstreams:['Primary Public Resolver','Secondary Public Resolver']}),{headers:{'content-type':'application/json','cache-control':'no-store'}});
    if(url.pathname!=='/dns-query') return new Response('LEDERG DNS node '+NODE_ID+' · use /dns-query or /health');
    if(request.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
    if(request.method!=='GET'&&request.method!=='POST') return new Response('Method not allowed',{status:405,headers:{allow:'GET, POST, OPTIONS'}});
    let packet;
    if(request.method==='GET') packet=decode(url.searchParams.get('dns'));
    else {
      if((request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()!=='application/dns-message') return new Response('Content-Type must be application/dns-message',{status:415});
      packet=new Uint8Array(await request.arrayBuffer());
    }
    if(!packet||packet.length<12) return new Response('Invalid DNS message',{status:400});
    if(packet.length>4096) return new Response('DNS message too large',{status:413});
    let failure;
    for(const upstream of UPSTREAMS) {
      try {
        const result=await fetch(upstream,{method:'POST',headers:{accept:'application/dns-message','content-type':'application/dns-message'},body:packet});
        if(!result.ok){failure=new Error('upstream HTTP '+result.status);continue;}
        const body=await result.arrayBuffer();
        if(body.byteLength<12||body.byteLength>4096){failure=new Error('invalid upstream DNS response');continue;}
        return new Response(body,{status:200,headers:{...cors,'content-type':'application/dns-message','cache-control':'no-store','x-lederg-dns-node':NODE_ID}});
      } catch(error) { failure=error; }
    }
    return new Response(JSON.stringify({error:'DNS upstreams unavailable',node:NODE_ID,detail:String(failure?.message||failure||'unknown')}),{status:502,headers:{'content-type':'application/json'}});
  }
};