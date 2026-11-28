'use strict';

// Run this from a separate host. It deliberately has no Discord, database,
// dashboard-session or email credentials and never sends a message.
const fs = require('node:fs');
const MAX_BYTES = 3 * 1024 * 1024;
function targets(value) {
  if (!Array.isArray(value) || !value.length || value.length > 25) throw Error('Configure between 1 and 25 monitoring targets.');
  return value.map((entry,index)=>{
    const origin=new URL(entry.origin);
    if(origin.protocol!=='https:'||origin.username||origin.password||origin.search||origin.hash||origin.pathname!=='/')throw Error('Use an HTTPS origin without credentials or a path.');
    return {name:String(entry.name||'Deployment '+(index+1)).replace(/[\r\n\t]/g,' ').slice(0,80),origin:origin.origin};
  });
}
function fresh(time,now,age) {const at=Date.parse(time);return Number.isFinite(at)&&at<=now+30000&&now-at<=age;}
async function body(response) {
  const reader=response.body?.getReader();if(!reader)throw Error('Empty response');
  const chunks=[];let size=0;
  try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>MAX_BYTES)throw Error('Response exceeded limit');chunks.push(Buffer.from(next.value));}}
  finally{await reader.cancel().catch(()=>{});}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function inspect(target,options={}) {
  const request=options.fetch||fetch,now=options.now?.()||Date.now();
  async function check(path,kind) {
    try{
      const response=await request(target.origin+path,{method:kind==='website'?'HEAD':'GET',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{Accept:kind==='website'?'text/html':'application/json','Cache-Control':'no-cache'}});
      const contentType=response.headers.get('content-type')||'';
      if(kind==='website'||kind==='api'){
        const ok=response.status===(kind==='api'?401:200)&&contentType.includes(kind==='api'?'application/json':'text/html');await response.body?.cancel().catch(()=>{});
        return {check:kind,status:ok?'operational':'failed',reason:ok?'Expected response received.':'Unexpected response or authentication routing.'};
      }
      if(response.status!==200||!contentType.includes('application/json')){await response.body?.cancel().catch(()=>{});throw Error('Unexpected public status response');}
      const data=await body(response),status=data.status,fleet=data.deployments;
      if(!status||!fresh(status.checkedAt,now,11*60000))return {check:'deployments',status:'unknown',reason:'Service observations are missing or stale.'};
      if(!Array.isArray(status.services)||!['bot','dashboard','api','database'].every(id=>status.services.some(service=>service.id===id&&fresh(service.checkedAt,now,11*60000))))return {check:'deployments',status:'unknown',reason:'Required service observations are incomplete.'};
      if(status.status!=='operational'||status.services.some(service=>service.status!=='operational'))return {check:'deployments',status:status.status==='unknown'?'unknown':'failed',reason:'A measured service is unavailable or unconfirmed.'};
      if(!fleet||!fresh(fleet.checkedAt,now,3*60000)||!Number.isSafeInteger(fleet.deployments)||fleet.deployments<1)return {check:'deployments',status:'unknown',reason:'Deployment inventory is missing or stale.'};
      if(fleet.status!=='operational'||fleet.operational!==fleet.deployments||fleet.unconfirmed||fleet.degraded||fleet.countsComplete!==true||fleet.unavailableGuilds!==0)return {check:'deployments',status:fleet.status==='degraded'?'failed':'unknown',reason:'A bot, worker host, shard or server connection needs attention.'};
      return {check:'deployments',status:'operational',reason:'All registered active deployments are confirmed.',counts:{deployments:fleet.deployments,hosts:fleet.hosts,shards:fleet.shards}};
    }catch{return {check:kind,status:'failed',reason:'The endpoint could not be checked.'};}
  }
  const checks=await Promise.all([check('/dashboard-v3/','website'),check('/dashboard-v3/api/session','api'),check('/dashboard-v3/api/public','deployments')]);
  return {name:target.name,checkedAt:new Date(now).toISOString(),status:checks.every(item=>item.status==='operational')?'operational':checks.some(item=>item.status==='failed')?'failed':'unknown',checks};
}
async function run(list,options={}) {
  let results=[];
  // Bound independent origins to three concurrent probes (nine HTTP requests).
  for(let offset=0;offset<list.length;offset+=3)results.push(...await Promise.all(list.slice(offset,offset+3).map(target=>inspect(target,options))));
  if(options.retry!==false&&results.some(item=>item.status!=='operational')){
    await (options.wait||((ms)=>new Promise(resolve=>setTimeout(resolve,ms))))(10000);
    const retried=[];
    for(let offset=0;offset<results.length;offset+=3)retried.push(...await Promise.all(results.slice(offset,offset+3).map((result,index)=>result.status==='operational'?result:inspect(list[offset+index],options))));
    results=retried;
  }
  return {checkedAt:new Date(options.now?.()||Date.now()).toISOString(),status:results.every(item=>item.status==='operational')?'operational':'attention',targets:results};
}
if(require.main===module){
  (async()=>{
    if(process.argv.length!==3)throw Error('Usage: node scripts/check-deployments.cjs path/to/targets.json');
    const stat=fs.statSync(process.argv[2]);if(stat.size>16384)throw Error('Target configuration is too large.');
    const result=await run(targets(JSON.parse(fs.readFileSync(process.argv[2],'utf8'))));
    process.stdout.write(JSON.stringify(result,null,2)+'\n');process.exitCode=result.status==='operational'?0:1;
  })().catch(error=>{process.stderr.write(String(error.message).slice(0,200)+'\n');process.exitCode=2;});
}
module.exports={targets,fresh,inspect,run};
