// Shared: charts, sortable tables, markdown, code view.
(function(){
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
window.esc=esc;
const SVG='http://www.w3.org/2000/svg';
const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function ticks(lo,hi,n){const st=(hi-lo)/n,m=Math.pow(10,Math.floor(Math.log10(st))),e=st/m,s=(e<1.5?1:e<3?2:e<7?5:10)*m;const o=[];for(let v=Math.ceil(lo/s)*s;v<=hi+s*1e-6;v+=s)o.push(+v.toPrecision(10));return o;}
const fmt=v=>{const a=Math.abs(v);return a>=1e6?(v/1e6)+'M':a>=1e3?(v/1e3)+'k':String(+v.toPrecision(4));};
/* lineChart(el,{series:[{name,color,pts:[[x,y]]}],xlabel,ylabel,logx,dots,refs:[{y,label}],h,fmtY,fmtX,cats}) */
window.lineChart=function(el,o){
  el.classList.add('chart');el.innerHTML='';
  const W=Math.max(el.clientWidth,300),H=o.h||300,m={l:58,r:o.series.length<=4&&!o.dots?96:16,t:10,b:o.cats?70:42};
  const all=o.series.flatMap(s=>s.pts).filter(p=>p[1]!=null&&isFinite(p[1]));
  const fx=o.logx?v=>Math.log10(v):v=>v,xs=all.map(p=>fx(p[0]));
  let x0=Math.min(...xs),x1=Math.max(...xs);if(o.cats){x0=-.5;x1=o.cats.length-.5;}
  const rv=(o.refs||[]).map(r=>r.y);let y0=Math.min(...all.map(p=>p[1]),...rv),y1=Math.max(...all.map(p=>p[1]),...rv);if(y0===y1){y0-=1;y1+=1;}
  const pad=(y1-y0)*.06;y0-=pad;y1+=pad;
  const X=v=>m.l+(fx(v)-x0)/(x1-x0)*(W-m.l-m.r),Xc=i=>m.l+(i-x0)/(x1-x0)*(W-m.l-m.r),Y=v=>H-m.b-(v-y0)/(y1-y0)*(H-m.t-m.b);
  const fy=o.fmtY||fmt,fxx=o.fmtX||fmt;
  let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.ylabel||'')} against ${esc(o.xlabel||'')}">`;
  for(const t of ticks(y0,y1,5))s+=`<line class="grid" x1="${m.l}" x2="${W-m.r}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${m.l-6}" y="${Y(t)+4}" text-anchor="end">${fy(t)}</text>`;
  if(o.cats){o.cats.forEach((c,i)=>{s+=`<text transform="translate(${Xc(i)+3},${H-m.b+8}) rotate(60)" font-size="10">${esc(c)}</text>`;});}
  else if(o.logx){for(let d=Math.ceil(x0);d<=x1;d++){const v=Math.pow(10,d);s+=`<line class="grid" x1="${X(v)}" x2="${X(v)}" y1="${m.t}" y2="${H-m.b}"/><text x="${X(v)}" y="${H-m.b+16}" text-anchor="middle">${fmt(v)}</text>`;}}
  else for(const t of ticks(x0,x1,8))s+=`<text x="${X(t)}" y="${H-m.b+16}" text-anchor="middle">${fxx(t)}</text>`;
  if(o.xlabel&&!o.cats)s+=`<text x="${(m.l+W-m.r)/2}" y="${H-6}" text-anchor="middle">${esc(o.xlabel)}</text>`;
  if(o.ylabel)s+=`<text transform="translate(13,${(m.t+H-m.b)/2}) rotate(-90)" text-anchor="middle">${esc(o.ylabel)}</text>`;
  for(const r of o.refs||[])s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${Y(r.y)}" y2="${Y(r.y)}" stroke="${css('--ink2')}" stroke-dasharray="5 4" stroke-width="1.5"/><text class="dl" x="${W-m.r-4}" y="${Y(r.y)-4}" text-anchor="end">${esc(r.label)}</text>`;
  const px=(s0,p)=>o.cats?Xc(p[0]):X(p[0]);
  o.series.forEach(se=>{const c=se.color||css(se.var);
    if(!o.dots){s+=`<path d="${se.pts.filter(p=>p[1]!=null).map((p,i)=>(i?'L':'M')+px(se,p).toFixed(1)+' '+Y(p[1]).toFixed(1)).join('')}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`;}
    else for(const p of se.pts)if(p[1]!=null)s+=`<circle cx="${px(se,p)}" cy="${Y(p[1])}" r="4" fill="${c}" stroke="${css('--bg')}" stroke-width="1.5"/>`;
  });
  if(!o.dots&&o.series.length<=4){let ys=o.series.map(se=>{const l=se.pts.filter(p=>p[1]!=null).slice(-1)[0];return{n:se.label||se.name,y:Y(l[1]),x:px(se,l)};}).sort((a,b)=>a.y-b.y);for(let i=1;i<ys.length;i++)if(ys[i].y-ys[i-1].y<13)ys[i].y=ys[i-1].y+13;for(const d of ys)s+=`<text class="dl" x="${d.x+5}" y="${d.y+4}">${esc(d.n)}</text>`;}
  s+=`<line class="xh" x1="0" x2="0" y1="${m.t}" y2="${H-m.b}" stroke="${css('--ink2')}" visibility="hidden"/></svg>`;
  el.innerHTML=(o.series.length>1?`<div class="legend">${o.series.map(se=>`<span><i style="background:${se.color||css(se.var)}"></i>${esc(se.name)}</span>`).join('')}</div>`:'')+s+`<div class="tip" hidden></div><button class="tbtn">Table</button><div class="tv" hidden></div>`;
  const svg=el.querySelector('svg'),tip=el.querySelector('.tip'),xh=el.querySelector('.xh');
  const nearest=(pts,v)=>{let b=null,bd=1e99;for(const p of pts){if(p[1]==null)continue;const d=Math.abs((o.cats?Xc(p[0]):X(p[0]))-v);if(d<bd){bd=d;b=p;}}return b;};
  svg.addEventListener('mousemove',e=>{const r=svg.getBoundingClientRect(),v=(e.clientX-r.left)*W/r.width;if(v<m.l||v>W-m.r){tip.hidden=true;xh.setAttribute('visibility','hidden');return;}
    const rows=o.series.map(se=>{const p=nearest(se.pts,v);return p?{n:se.name,p,c:se.color||css(se.var)}:null;}).filter(Boolean);if(!rows.length)return;const xv=rows[0].p;const lx=o.cats?Xc(xv[0]):X(xv[0]);xh.setAttribute('x1',lx);xh.setAttribute('x2',lx);xh.setAttribute('visibility','visible');
    const t=o.cats?o.cats[xv[0]]:(o.xlabel||'x')+' '+(o.tipX?o.tipX(xv[0]):+xv[0].toPrecision(5));
    tip.innerHTML=`<b>${esc(t)}</b><br>`+rows.map(q=>`<span class="sw" style="background:${q.c};width:8px;height:8px"></span> ${esc(q.n)}: ${+q.p[1].toPrecision(5)}${o.unit?' '+esc(o.unit):''}`).join('<br>');
    tip.hidden=false;const tw=tip.offsetWidth,sx=r.width/W;let tx=lx*sx+12;if(tx+tw>r.width)tx=lx*sx-tw-12;tip.style.left=tx+'px';tip.style.top=(svg.offsetTop+14)+'px';});
  svg.addEventListener('mouseleave',()=>{tip.hidden=true;xh.setAttribute('visibility','hidden');});
  const tv=el.querySelector('.tv');el.querySelector('.tbtn').onclick=()=>{if(tv.hidden&&!tv.innerHTML){const n=o.series[0].pts.length,step=Math.max(1,Math.ceil(n/60));let h=`<div class="tw"><table><tr><th>${esc(o.cats?'corner':o.xlabel||'x')}</th>${o.series.map(s=>`<th class="n">${esc(s.name)}</th>`).join('')}</tr>`;for(let i=0;i<n;i+=step){const x=o.series[0].pts[i][0];h+=`<tr><td>${esc(o.cats?o.cats[x]:+x.toPrecision(5))}</td>${o.series.map(s=>{const p=s.pts[i];return`<td class="n">${p&&p[1]!=null?+p[1].toPrecision(5):'–'}</td>`;}).join('')}</tr>`;}tv.innerHTML=h+'</table></div>';}tv.hidden=!tv.hidden;};
};
window.sortable=function(t){t.querySelectorAll('th').forEach((th,i)=>{th.classList.add('sort');th.title='Sort';th.onclick=()=>{const tb=t.tBodies[0],rs=[...tb.rows],dir=th.dataset.d==='1'?-1:1;th.dataset.d=dir===1?'1':'-1';const key=r=>{const v=r.cells[i].dataset.v??r.cells[i].textContent;const n=parseFloat(v);return isNaN(n)?v:n;};rs.sort((a,b)=>{const x=key(a),y=key(b);return(x>y?1:x<y?-1:0)*dir;});rs.forEach(r=>tb.appendChild(r));};});};
document.addEventListener('DOMContentLoaded',()=>{document.querySelectorAll('table.st').forEach(window.sortable);
  document.querySelectorAll('pre[data-copy]').forEach(p=>{const b=document.createElement('button');b.textContent='Copy';b.style.cssText='position:absolute;right:6px;top:6px;font-size:12px;padding:0 6px';b.onclick=()=>{navigator.clipboard&&navigator.clipboard.writeText(p.querySelector('code').textContent);b.textContent='Copied';setTimeout(()=>b.textContent='Copy',1200);};p.appendChild(b);});});
/* markdown: enough for this repo's docs */
function inline(s,base){s=esc(s);
  s=s.replace(/`([^`]+)`/g,(m,c)=>'\u0001'+c+'\u0002');
  s=s.replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g,(m,a,u)=>`<img alt="${a}" src="${rel(u,base,true)}">`);
  s=s.replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g,(m,a,u)=>`<a href="${rel(u,base)}">${a}</a>`);
  s=s.replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/(^|\W)\*([^*\s][^*]*)\*(?=\W|$)/g,'$1<i>$2</i>');
  s=s.replace(/&lt;br\s*\/?&gt;/g,'<br>');
  return s.replace(/\u0001([^\u0002]*)\u0002/g,'<code>$1</code>');}
function rel(u,base,raw){if(/^(https?:|#|mailto:)/.test(u))return u;const parts=(base.replace(/[^/]*$/,'')+u).split('/'),o=[];for(const p of parts){if(p==='..')o.pop();else if(p!=='.')o.push(p);}const f=o.join('/');return raw?'src/'+f:'view.html?f='+encodeURIComponent(f.split('#')[0])+(u.includes('#')?'#'+u.split('#')[1]:'');}
window.renderMd=function(t,base){const L=t.split('\n');let h='',i=0;const slug=s=>s.toLowerCase().replace(/[^\w\s-]/g,'').trim().replace(/\s+/g,'-');
  while(i<L.length){const l=L[i];
    if(/^```/.test(l)){let c=[];i++;while(i<L.length&&!/^```/.test(L[i]))c.push(L[i++]);i++;h+=`<pre><code>${esc(c.join('\n'))}</code></pre>`;continue;}
    let m=l.match(/^(#{1,6})\s+(.*)/);if(m){const n=m[1].length;h+=`<h${n} id="${slug(m[2])}">${inline(m[2],base)}</h${n}>`;i++;continue;}
    if(/^\|/.test(l)&&i+1<L.length&&/^\|[\s:|-]+\|?\s*$/.test(L[i+1])){const cells=r=>r.replace(/^\||\|\s*$/g,'').split(/(?<!\\)\|/).map(c=>c.trim());h+='<div class="tw"><table><tr>'+cells(l).map(c=>`<th>${inline(c,base)}</th>`).join('')+'</tr>';i+=2;while(i<L.length&&/^\|/.test(L[i])){h+='<tr>'+cells(L[i]).map(c=>`<td>${inline(c,base)}</td>`).join('')+'</tr>';i++;}h+='</table></div>';continue;}
    if(/^\s*([-*]|\d+\.)\s+/.test(l)){const ord=/^\s*\d+\./.test(l);h+=ord?'<ol>':'<ul>';while(i<L.length&&(/^\s*([-*]|\d+\.)\s+/.test(L[i])||(/^\s+\S/.test(L[i])))){const it=L[i].replace(/^\s*([-*]|\d+\.)\s+/,'');if(/^\s*([-*]|\d+\.)\s+/.test(L[i]))h+=`<li>${inline(it,base)}`;else h+=' '+inline(L[i].trim(),base);i++;}h+=ord?'</ol>':'</ul>';continue;}
    if(/^>/.test(l)){let c=[];while(i<L.length&&/^>/.test(L[i]))c.push(L[i++].replace(/^>\s?/,''));h+=`<div class="note">${inline(c.join(' '),base)}</div>`;continue;}
    if(/^\s*$/.test(l)){i++;continue;}
    if(/^(---+|\*\*\*+)\s*$/.test(l)){h+='<hr>';i++;continue;}
    let c=[];while(i<L.length&&L[i].trim()&&!/^(#|```|\||\s*[-*]\s|>)/.test(L[i]))c.push(L[i++]);if(!c.length)c.push(L[i++]);h+=`<p>${inline(c.join(' '),base)}</p>`;}
  return h;};
window.codeView=function(el,t,f){const cm=/\.(cir|spice|lib)$/.test(f)?/^\s*\*/:/\.(py|sh|yaml|yml|tcl|sdc|mk)$|Makefile/.test(f)?/^\s*#/:/\.(v|sv|vh|js|c|h)$/.test(f)?/^\s*\/\//:null;const L=t.split('\n');if(L[L.length-1]==='')L.pop();
  el.className='code';el.innerHTML=L.map((l,i)=>`<div id="L${i+1}"><a class="ln" href="#L${i+1}">${i+1}</a><span${cm&&cm.test(l)?' class="c"':''}>${esc(l)||' '}</span></div>`).join('');
  const hl=()=>{el.querySelectorAll('.hl').forEach(d=>d.classList.remove('hl'));const m=location.hash.match(/^#L(\d+)(?:-L?(\d+))?/);if(!m)return;const a=+m[1],b=+(m[2]||a);for(let i=a;i<=b;i++){const d=document.getElementById('L'+i);if(d)d.classList.add('hl');}const d=document.getElementById('L'+a);if(d)d.scrollIntoView({block:'center'});};
  window.addEventListener('hashchange',hl);hl();};

/* contents column: every page with 4+ section headings gets one (left on wide screens, a fold-out on narrow) */
document.addEventListener('DOMContentLoaded',()=>{
  const hd=document.querySelector('header.top'),setH=()=>document.documentElement.style.setProperty('--hh',(hd?hd.offsetHeight:0)+8+'px');setH();addEventListener('resize',setH);
  const main=document.querySelector('main');if(!main||main.classList.contains('wide'))return;
  const hs=[...main.querySelectorAll('h2,h3')].filter(h=>h.textContent.trim());if(hs.length<4)return;
  const used=new Set();
  hs.forEach(h=>{if(!h.id){let b=h.textContent.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)||'s',id=b,n=2;while(used.has(id)||document.getElementById(id))id=b+'-'+n++;h.id=id;}used.add(h.id);});
  const top=hs[0].tagName,list=()=>'<b>On this page</b>'+hs.map(h=>`<a href="#${h.id}"${h.tagName!==top?' class="sub"':''}>${esc(h.textContent.replace(/\s+/g,' ').trim())}</a>`).join('');
  const side=document.createElement('aside');side.className='side';side.innerHTML='<nav class="toc">'+list()+'</nav>';document.body.appendChild(side);
  const det=document.createElement('details');det.className='toc';det.innerHTML='<summary>On this page ('+hs.length+')</summary><nav class="toc">'+list()+'</nav>';
  const h1=main.querySelector('h1');h1?h1.after(det):main.prepend(det);
  document.body.classList.add('has-toc');
  const links=[...side.querySelectorAll('a')];let cur=-1;
  const spy=()=>{const y=(hd?hd.offsetHeight:0)+40;let i=0;hs.forEach((h,k)=>{if(h.getBoundingClientRect().top<=y)i=k;});if(i!==cur){links[cur]&&links[cur].classList.remove('on');links[i].classList.add('on');cur=i;const r=links[i].getBoundingClientRect(),sr=side.getBoundingClientRect();if(r.top<sr.top||r.bottom>sr.bottom)links[i].scrollIntoView({block:'nearest'});}};
  addEventListener('scroll',spy,{passive:true});spy();
});
})();
