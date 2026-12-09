// Linear loop model, same equations as blocks/pll/tb/pll_loop_model.py.
(function(root){
function h(f,p){ // returns [re,im] of open-loop gain
  const w=2*Math.PI*f, c2=p.c2+(p.cpad||0);
  // Z = (R1 + 1/sC1) || 1/(sC2): series admittance
  const zr=p.r1, zi=-1/(w*p.c1), d=zr*zr+zi*zi, yr=zr/d, yi=-zi/d+w*c2;
  const dy=yr*yr+yi*yi, Zr=yr/dy, Zi=-yi/dy;
  // Icp/(2pi) * Z * 2pi Kvco / s / PN = Icp*Kvco*Z/(j w PN)
  const k=p.icp*p.kvco/(w*p.pn);
  return [k*Zi, -k*Zr];
}
const mag=(f,p)=>Math.hypot(...h(f,p));
function analyse(p){
  let lo=1e2,hi=1e10;
  for(let i=0;i<200;i++){const m=Math.sqrt(lo*hi);if(mag(m,p)>1)lo=m;else hi=m;}
  const fc=Math.sqrt(lo*hi),H=h(fc,p);
  const pm=180+Math.atan2(H[1],H[0])*180/Math.PI;
  const c2=p.c2+(p.cpad||0);
  const wn=Math.sqrt(p.icp*p.kvco*2*Math.PI/(2*Math.PI*p.pn*p.c1));
  const zeta=p.r1*p.c1*wn/2;
  return {fc,pm:pm>180?pm-360:pm,fn:wn/(2*Math.PI),zeta,zero:1/(2*Math.PI*p.r1*p.c1),
    pole:(p.c1+c2)/(2*Math.PI*p.r1*p.c1*c2),settle:4/(zeta*wn)};
}
function bode(p,n=160){const out=[];for(let i=0;i<n;i++){const f=Math.pow(10,3+i/(n-1)*5);const H=h(f,p);
  let ph=Math.atan2(H[1],H[0])*180/Math.PI;if(ph>0)ph-=360;out.push({f,db:20*Math.log10(Math.hypot(...H)),ph});}return out;}
root.LoopCalc={h,analyse,bode};
if(typeof module!=='undefined')module.exports=root.LoopCalc;
})(typeof window!=='undefined'?window:globalThis);
