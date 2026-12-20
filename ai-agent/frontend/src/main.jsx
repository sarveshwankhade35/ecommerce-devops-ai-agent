import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import './ops.css';
import './ops-views.css';
const API=import.meta.env.VITE_API_URL||'/api';
async function requestJson(path,options){
 const response=await fetch(path,options);
 const data=await response.json();
 if(!response.ok)throw new Error(data.detail||`Request failed (${response.status})`);
 return data;
}
function formatAgentResponse(data){
 if(data.intent==='troubleshoot'){
  const lines=[`Troubleshooting target: ${data.target||'all application pods'}`];
    if(data.summary)lines.push(data.summary);
  if(data.findings?.length){
   lines.push('Findings:');
   data.findings.forEach(item=>lines.push(`- ${item.pod}: ${item.issues.join(', ')}`));
    }
  if(data.evidence?.length){
   lines.push('Log evidence:');
   data.evidence.forEach(item=>lines.push(`- ${item.pod}: ${item.logs}`));
  }
  if(data.events?.length){
   lines.push('Recent events:');
   data.events.forEach(item=>lines.push(`- ${item.reason||'Event'} (${item.object}): ${item.message}`));
  }
  if(data.recommendation)lines.push(`Recommendation: ${data.recommendation}`);
  return lines.join('\n');
 }
 if(data.intent==='pods'){
  const items=Array.isArray(data.message)?data.message:[];
  return items.length?`Pods (${items.length}):\n${items.map(item=>`- ${item.name}: ${item.phase}, ${item.restarts} restarts`).join('\n')}`:'No pods matched that request.';
 }
 if(data.intent==='events'){
  const items=Array.isArray(data.message)?data.message:[];
  return items.length?`Recent events:\n${items.map(item=>`- ${item.type||'Event'} ${item.reason||''} (${item.object}): ${item.message}`).join('\n')}`:'No recent events were returned.';
 }
 if(data.detail)return `Request failed: ${data.detail}`;
 if(typeof data.message==='string')return data.message;
 return JSON.stringify(data,null,2);
}
function App(){
 const [overview,setOverview]=useState(null);const [pods,setPods]=useState([]);const [events,setEvents]=useState([]);const [audit,setAudit]=useState([]);const [message,setMessage]=useState('');const [chat,setChat]=useState([]);const [pending,setPending]=useState(null);const [apiError,setApiError]=useState('');const [activeView,setActiveView]=useState('Overview');
 const refresh=async()=>{try{const [o,p,e,a]=await Promise.all([requestJson(API+'/overview'),requestJson(API+'/pods'),requestJson(API+'/events'),requestJson(API+'/audit')]);if(!Array.isArray(p)||!Array.isArray(e)||!Array.isArray(a))throw new Error('Kubernetes API returned an unexpected dashboard response.');setOverview(o);setPods(p);setEvents(e);setAudit(a);setApiError('')}catch(err){setApiError(err.message)}};
 useEffect(()=>{refresh();const timer=setInterval(refresh,15000);return()=>clearInterval(timer)},[]);
 const send=async()=>{if(!message.trim())return;const text=message;setMessage('');setChat(c=>[...c,{role:'user',text}]);try{const data=await requestJson(API+'/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:text})});setChat(c=>[...c,{role:'agent',text:formatAgentResponse(data)}]);if(data.intent==='scale_confirmation')setPending(data.operation_id);await refresh()}catch(error){setChat(c=>[...c,{role:'agent',text:`Request failed: ${error.message}`}])}};
 const decide=async(ok)=>{if(!pending)return;try{const data=await requestJson(API+(ok?'/confirm':'/cancel'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation_id:pending})});setChat(c=>[...c,{role:'agent',text:formatAgentResponse(data)}])}catch(error){setChat(c=>[...c,{role:'agent',text:`Operation failed: ${error.message}`}])}finally{setPending(null);await refresh()}};
 return <div className="app"><aside><b>OPS/01</b><nav aria-label="Agent views">{['Overview','Pods','Events','Audit'].map(view=><button key={view} type="button" className={activeView===view?'active':''} aria-current={activeView===view?'page':undefined} onClick={()=>setActiveView(view)}>{view}</button>)}</nav><div className="scope">NAMESPACE<br/><strong>ecommerce</strong></div></aside><main><header><div><p>CLUSTER CONTROL</p><h1>{activeView==='Overview'?'Operations Agent':activeView}</h1></div><span className={apiError?'offline':'live'}>{apiError?'● API ERROR':'● API LIVE'}</span></header>{apiError&&<p className="api-error">Kubernetes data unavailable: {apiError}</p>}
 {activeView==='Overview'&&<><section className="metrics"><div><span>Total pods</span><strong>{overview?.pods?.total ?? '—'}</strong></div><div><span>Running</span><strong>{overview?.pods?.running ?? '—'}</strong></div><div><span>Failed</span><strong>{overview?.pods?.failed ?? '—'}</strong></div><div><span>Nodes ready</span><strong>{overview?.nodes?.filter(n=>n.ready).length ?? '—'}</strong></div></section>
 <section className="workspace"><div className="deployments"><h2>Deployments</h2>{overview?.deployments?.map(d=><div className="row" key={d.name}><b>{d.name}</b><span>{d.ready}/{d.desired} ready</span></div>)||<p>Loading cluster data...</p>}<h2>Recent events</h2>{events.slice(-6).reverse().map((e,i)=><div className="event" key={i}><b>{e.reason||'Event'}</b><span>{e.object}</span><p>{e.message}</p></div>)}</div>
 <div className="chat"><h2>Agent console</h2><div className="messages">{chat.map((c,i)=><div key={i} className={c.role}>{c.text}</div>)}</div>{pending&&<div className="confirm"><button onClick={()=>decide(true)}>Confirm</button><button onClick={()=>decide(false)}>Cancel</button></div>}<div className="input"><input value={message} onChange={e=>setMessage(e.target.value)} onKeyDown={e=>e.key==='Enter'&&send()} placeholder="Ask the cluster..."/><button onClick={send}>Send</button></div></div></section>
 <section className="bottom"><div><h2>Pod inventory</h2>{pods.map(p=><div className="row" key={p.name}><b>{p.name}</b><span>{p.phase} · {p.restarts} restarts</span></div>)}</div><div><h2>Recent operations</h2>{audit.map((a,i)=><div className="audit" key={i}><b>{a.target||a.operation}</b><span>{a.result}</span><small>{a.timestamp}</small></div>)}</div></section></>}
 {activeView==='Pods'&&<section className="view-panel"><div className="view-heading"><div><p>LIVE KUBERNETES DATA</p><h2>Pods in ecommerce</h2></div><span>{pods.length} total</span></div>{pods.length?pods.map(p=><div className="row detail-row" key={p.name}><div><b>{p.name}</b><small>{p.pod_ip||'No pod IP'}</small></div><span className={p.phase==='Running'?'state-good':'state-bad'}>{p.phase}</span><span>{p.restarts} restarts</span><span>{p.containers?.filter(c=>c.ready).length||0}/{p.containers?.length||0} containers ready</span>{p.containers?.some(c=>c.reason)&&<small>{p.containers.filter(c=>c.reason).map(c=>`${c.name}: ${c.reason}`).join(', ')}</small>}</div>):<p className="empty-view">No pods are currently returned by the Kubernetes API.</p>}</section>}
 {activeView==='Events'&&<section className="view-panel"><div className="view-heading"><div><p>LIVE KUBERNETES DATA</p><h2>Recent events</h2></div><span>{events.length} events</span></div>{events.length?events.slice().reverse().map((event,index)=><article className="event detail-event" key={`${event.object}-${event.reason}-${index}`}><div><b>{event.reason||'Event'}</b><span className={event.type==='Warning'?'state-bad':'state-good'}>{event.type||'Normal'}</span></div><p>{event.message}</p><small>{event.object} · count {event.count||1}</small></article>):<p className="empty-view">No recent events were returned.</p>}</section>}
 {activeView==='Audit'&&<section className="view-panel"><div className="view-heading"><div><p>AGENT ACTIVITY</p><h2>Recent operations</h2></div><span>{audit.length} operations</span></div>{audit.length?audit.map((operation,index)=><article className="audit detail-audit" key={`${operation.timestamp}-${index}`}><b>{operation.operation}: {operation.target}</b><span>{operation.result}</span><p>{operation.request}</p><small>{operation.timestamp}</small><small>Replicas: {operation.previous_replicas??'—'} → {operation.requested_replicas??'—'}</small></article>):<p className="empty-view">No scaling operations have been recorded in this Agent session.</p>}</section>}</main></div>
}
createRoot(document.getElementById('root')).render(<App/>);
