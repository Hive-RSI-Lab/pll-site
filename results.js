document.addEventListener('DOMContentLoaded',async()=>{
const D=await (await fetch('results.json')).json(),$=s=>document.querySelector(s);
const VARS=['--c1','--c2','--c3','--c4'];
const st=s=>s==='pass'?'<span class="pass">✓ pass</span>':`<span class="fail">✕ ${esc(s)}</span>`;
const n=(v,d=2)=>v==null?'–':(+v).toFixed(d);
const tbl=(el,hs,rows)=>{el.innerHTML=`<div class="tw"><table class="st"><thead><tr>${hs.map(h=>`<th${h[1]?' class="n"':''}>${esc(h[0])}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((c,i)=>`<td${hs[i][1]?' class="n"':''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;sortable(el.querySelector('table'));};
$('#glts').textContent='recorded '+(D.glts||'').slice(0,10);$('#covts').textContent='recorded '+(D.covts||'').slice(0,10);
// lock
const tc=Object.keys(D.traces).filter(k=>D.traces[k]).slice(0,4);
lineChart($('#ch-lock'),{series:tc.map((k,i)=>({name:k,var:VARS[i],pts:D.traces[k]})),xlabel:'time, µs',ylabel:'vctrl, V',unit:'V',h:320});
tbl($('#t-gl'),[['Corner'],['Result'],['Lock, µs',1],['Drops',1],['Ripple, mV p-p',1],['VCO, MHz',1],['vctrl, V',1],['Static phase offset, ns',1],['Why this corner']],
 D.gl.map(r=>[`<code>${esc(r.corner)}</code>`,st(r.status),n(r.lock),r.drops??'–',n(r.pp),n(r.f/1e6,3),n(r.vc),n(r.spo),`<span class="small">${esc((r.bounds||[]).join('; '))}</span>`]));
// cov
tbl($('#t-cov'),[['Corner'],['Result'],...((D.covplan&&D.covplan.segments)||[]).map(g=>[`N=${g[1]}, ${n(8*g[1]*D.covplan.f_ref_hz/1e6,0)} MHz`]),['Why']],D.cov.map(r=>{const s=r.seg||[];const c=x=>x?`${x.pass?'✓':'✕'} ${n(x.vco_freq_mhz,1)} MHz, ${n(x.vctrl_pp_mv,1)} mV`:'–';return[`<code>${esc(r.corner)}</code>`,st(r.status),c(s[0]),c(s[1]),c(s[2]),`<span class="small">${esc(r.why)}</span>`];}));
// vco
const vk=Object.keys(D.curves);lineChart($('#ch-vco'),{series:vk.map((k,i)=>({name:k,var:VARS[i],pts:D.curves[k].map(p=>[p[0],p[1]/1e6])})),xlabel:'vctrl, V',ylabel:'VCO, MHz',unit:'MHz',h:320});
// measure explorer
const names=[...new Set([...Object.keys(D.pre),...Object.keys(D.post)])].sort();
const pick=$('#msel');pick.innerHTML=names.map(k=>`<option${k==='vco_kvco_mhz_per_v'?' selected':''}>${esc(k)}</option>`).join('');
const drawM=()=>{const k=pick.value,pr=D.pre[k]||{},po=D.post[k]||{},order=[...D.corners,...Object.keys(pr).filter(c=>!D.corners.includes(c))].filter(c=>c in pr||c in po);
 const ser=[];if(Object.keys(pr).length)ser.push({name:'Pre-layout',var:'--c1',pts:order.map((c,i)=>[i,pr[c]??null])});if(Object.keys(po).length)ser.push({name:'Post-layout',var:'--c2',pts:order.map((c,i)=>[i,po[c]??null])});
 const b=D.bounds[k]||{},pb=D.plb[k]||{},refs=[];if(b.min!=null)refs.push({y:b.min,label:'min '+b.min});if(b.max!=null)refs.push({y:b.max,label:'max '+b.max});
 lineChart($('#ch-m'),{series:ser,cats:order,dots:true,ylabel:k,refs,h:360});
 const notes=[];if(!b.min&&b.min!==0&&!b.max&&b.max!==0)notes.push(D.plb[k]?'':'No bound in spec.yaml for this measure.');else if(b.corners)notes.push('Spec bound applies at: '+(Array.isArray(b.corners)?b.corners.join(', '):b.corners)+'.');
 if(D.plb[k])notes.push(`Post-layout bound: ${pb.min!=null?'min '+pb.min:''} ${pb.max!=null?'max '+pb.max:''}.`);$('#mnote').textContent=notes.join(' ');};
pick.onchange=drawM;drawM();
// pex table
const P=D.post,cols=[['icp_up_code00_ua','Icp up, µA',2],['icp_dn_code00_ua','Icp dn, µA',2],['vco_kvco_mhz_per_v','Kvco, MHz/V',1],['vco_f_lo_mhz','f low, MHz',2],['vco_f_hi_mhz','f high, MHz',1],['ol_pm_pn16_nopad_pvt_deg','PM, °',1]];
tbl($('#t-pex'),[['Corner'],...cols.map(c=>[c[1],1])],D.corners.map(c=>[`<code>${esc(c)}</code>`,...cols.map(k=>{const v=(P[k[0]]||{})[c];return n(v,k[2]);})]));
// mc
tbl($('#t-mc'),[['Cell'],['Corner'],['Samples',1],['Nominal, %',1],['Mean, %',1],['σ, %',1],['Max, %',1],['Over 10%',1]],D.mc.map(r=>[esc(r.cell||''),`<code>${esc(r.corner)}</code>`,r.n,n(r.nominal),n(r.mean),n(r.sigma),n(r.max),r.fails==null?(r.max>10?'<span class="fail">✕</span>':'<span class="pass">✓ 0</span>'):r.fails?`<span class="fail">✕ ${r.fails}</span>`:'<span class="pass">✓ 0</span>']));
// figs
$('#figs').innerHTML=D.figs.map(f=>`<figure><a href="${f.png}"><img src="${f.png}" alt="" style="max-width:100%;background:#fff"></a><figcaption class="small dim">${esc(f.cap)}</figcaption></figure>`).join('');
if(location.hash){const t=document.getElementById(location.hash.slice(1));if(t)t.scrollIntoView();}
});
