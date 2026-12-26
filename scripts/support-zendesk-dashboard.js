// Source dashboard calculations and controls, scoped to the site component.
export function mountDashboard(document, window, location, history, addEventListener, localStorage, sourceData) {

const D=sourceData.data_0;
(function(){
"use strict";
const N=D.n, START=new Date(D.start+"T00:00:00Z");
const MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const dayDate=i=>new Date(START.getTime()+i*864e5);
const dayLabel=i=>{const d=dayDate(i);return MON[d.getUTCMonth()]+" "+d.getUTCDate()};
const iso=i=>dayDate(i).toISOString().slice(0,10);
const fmt=n=>Math.round(n).toLocaleString("en-US");
const pct=(a,b)=>b?(100*a/b).toFixed(0)+"%":"\u2013";
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const withPct=(n,sv)=>fmt(n)+' <span class="pc">('+pct(n,sv)+')</span>';
function dur(m){if(m==null||isNaN(m))return"\u2013";if(m<60)return Math.round(m)+" min";if(m<1440)return(m/60).toFixed(1)+" h";return(m/1440).toFixed(1)+" days"}
const $=id=>document.getElementById(id);
const R=D.rows;  
 
function yesterdayIdx(){
  let t;try{t=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}catch(e){t=null}
  if(!t||!/^\d{4}-\d{2}-\d{2}$/.test(t))return N-1;
  const i=Math.round((Date.parse(t+"T00:00:00Z")-START.getTime())/864e5)-1;
  return Math.max(0,Math.min(N-1,i));
}
const YD=yesterdayIdx();
const S={lo:YD,hi:YD,app:-1,plat:-1,ctry:-1,conc:-1,agent:-1};

 
const concTotal=new Array(D.conc.length).fill(0);
R.forEach(r=>{if(r[0]>=0)concTotal[r[5]]++});
const concOrder=concTotal.map((v,i)=>i).sort((a,b)=>concTotal[b]-concTotal[a]);
const topConc=concOrder.slice(0,7);
const concColor=i=>{const k=topConc.indexOf(i);return k<0?"var(--sother)":"var(--s"+(k+1)+")"};
const agentColor=i=>"var(--s"+(i+1)+")";  

const pass=r=>(S.app<0||r[2]===S.app)&&(S.plat<0||r[3]===S.plat)&&(S.ctry<0||r[4]===S.ctry)&&(S.conc<0||r[5]===S.conc)&&(S.agent<0||r[6]===S.agent);
const inR=d=>d>=S.lo&&d<=S.hi;

 
function fillSel(id,items,allLabel){const el=$(id);el.innerHTML='<option value="-1">'+allLabel+'</option>'+items.map((x,i)=>'<option value="'+i+'">'+esc(x)+'</option>').join("")}
fillSel("f-app",D.apps,"All apps");fillSel("f-plat",D.plats,"All platforms");fillSel("f-ctry",D.ctry,"All locations");
fillSel("f-agent",D.agents,"All members");
(function(){const el=$("f-conc");const idx=concOrder;el.innerHTML='<option value="-1">All concerns</option>'+idx.map(i=>'<option value="'+i+'">'+esc(D.conc[i])+' ('+fmt(concTotal[i])+')</option>').join("")})();
["f-from","f-to"].forEach(id=>{const e=$(id);e.min=iso(0);e.max=iso(N-1)});
function presetRange(p){return p==="yesterday"?[YD,YD]:p==="all"?[0,N-1]:[Math.max(0,N-+p),N-1]}
function syncDates(){$("f-from").value=iso(S.lo);$("f-to").value=iso(S.hi);
  let label=null;
  document.querySelectorAll("[data-preset]").forEach(b=>{const r=presetRange(b.dataset.preset);const on=r[0]===S.lo&&r[1]===S.hi;b.setAttribute("aria-pressed",on);if(on&&!label)label=b.textContent});
  if(label==="Yesterday")label="Yesterday ("+dayLabel(S.lo)+", Eastern)";
  $("f-active").textContent="Showing: "+(label||(S.lo===S.hi?dayLabel(S.lo):dayLabel(S.lo)+" to "+dayLabel(S.hi)))}
function readControls(){
  S.app=+$("f-app").value;S.plat=+$("f-plat").value;S.ctry=+$("f-ctry").value;S.conc=+$("f-conc").value;S.agent=+$("f-agent").value;
  const f=$("f-from").value,t=$("f-to").value;
  const di=v=>Math.round((Date.parse(v+"T00:00:00Z")-START.getTime())/864e5);
  let lo=f?di(f):0,hi=t?di(t):N-1;
  lo=Math.max(0,Math.min(N-1,lo));hi=Math.max(0,Math.min(N-1,hi));
  if(lo>hi){const x=lo;lo=hi;hi=x}
  S.lo=lo;S.hi=hi;syncDates();render();
}
document.querySelectorAll(".filters select,.filters input").forEach(e=>e.addEventListener("change",readControls));
document.querySelectorAll("[data-preset]").forEach(b=>b.addEventListener("click",()=>{
  const r=presetRange(b.dataset.preset);S.lo=r[0];S.hi=r[1];syncDates();render()}));
$("f-reset").addEventListener("click",()=>{["f-app","f-plat","f-ctry","f-conc","f-agent"].forEach(id=>$(id).value="-1");S.lo=YD;S.hi=YD;syncDates();readControls()});

 
const tip=$("tip");
function showTip(html,x,y){tip.innerHTML=html;tip.style.display="block";const w=tip.offsetWidth,h=tip.offsetHeight;
  let l=x+14,t=y+14;if(l+w>innerWidth-8)l=x-w-14;if(l<8)l=8;if(t+h>innerHeight-8)t=innerHeight-h-8;if(t<8)t=8;tip.style.left=l+"px";tip.style.top=t+"px"}
function hideTip(){tip.style.display="none"}

 
const TYPES={};
const SINGLE=[["bar","Bar"],["line","Line"],["area","Area"],["table","Table"]];
const MULTI=[["stacked","Stacked"],["bar","Grouped"],["line","Line"],["area","Area"],["table","Table"]];
const curType=(key,list,def)=>TYPES[key]||def||list[0][0];
function segHTML(key,list,def){const cur=curType(key,list,def);
  return '<div class="seg ctype" role="group" aria-label="Chart type">'+list.map(([t,l])=>'<button type="button" data-ck="'+key+'" data-ct="'+t+'" aria-pressed="'+(cur===t)+'">'+l+'</button>').join("")+'</div>'}
document.addEventListener("click",e=>{const g=e.target.closest("[data-ser]");if(g){const k=g.dataset.ser;if(HIDE.has(k))HIDE.delete(k);else HIDE.add(k);render();return}const b=e.target.closest("[data-ct]");if(!b)return;TYPES[b.dataset.ck]=b.dataset.ct;render()});
function tableView(host,cfg){
  const multi=cfg.series.length>1&&!cfg.noTotal;
  let h='<div class="tablewrap scroll" style="max-height:300px"><table><thead><tr><th>Day</th>'+cfg.series.map(s=>'<th><span class="sw" style="background:'+s.color+';margin-right:6px"></span>'+esc(s.name)+'</th>').join("")+(multi?'<th>Total</th>':'')+'</tr></thead><tbody>';
  cfg.labels.forEach((l,i)=>{h+='<tr><td>'+esc(l)+'</td>'+cfg.series.map(s=>'<td>'+fmt(s.values[i])+(s.extra?' <span class="pc">('+s.extra(i)+')</span>':'')+'</td>').join("")+(multi?'<td><b>'+fmt(cfg.series.reduce((a,s)=>a+s.values[i],0))+'</b></td>':'')+'</tr>'});
  host.innerHTML=h+'</tbody></table></div>';
}
 
 
function niceMax(v){if(v<=0)return 4;const p=Math.pow(10,Math.floor(Math.log10(v)));const f=v/p;const m=f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10;return m*p}
function columnChart(host,cfg){
  const n=cfg.labels.length;
  if(!n){host.innerHTML='<div class="empty">No days in this date range.</div>';return}
  const type=cfg.type||(cfg.series.length>1?"stacked":"bar");
  if(type==="table"){tableView(host,cfg);return}
  const stack=(type==="stacked"||type==="area")&&!cfg.overlay;
  const W=Math.max(260,host.clientWidth||600),H=cfg.height||200;
  const L=38,Rr=6,T=8,B=22,iw=W-L-Rr,ih=H-T-B;
  const tot=i=>stack?cfg.series.reduce((a,s)=>a+s.values[i],0):Math.max(0,...cfg.series.map(s=>s.values[i]));
  let mx=0;for(let i=0;i<n;i++)mx=Math.max(mx,tot(i));
  const top=niceMax(mx),step=iw/n;
  const y=v=>T+ih-(v/top)*ih, cx=i=>L+step*i+step/2;
  let g='';
  for(let k=0;k<=4;k++){const v=top*k/4;g+='<line class="grid" x1="'+L+'" x2="'+(W-Rr)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text x="'+(L-6)+'" y="'+(y(v)+3.5)+'" text-anchor="end">'+(Number.isInteger(v)?fmt(v):v.toFixed(1))+'</text>'}
  const every=Math.max(1,Math.ceil(46/step));
  for(let i=0;i<n;i++)if(i%every===0)g+='<text x="'+cx(i)+'" y="'+(H-6)+'" text-anchor="middle">'+cfg.labels[i]+'</text>';
  const ns=cfg.series.length;
  if(type==="stacked"||type==="bar"){
    const gw=Math.max(1,Math.min(n<=3?100:26,step*(type==="bar"&&ns>1?.86:.72))),bw1=type==="bar"?gw/ns:gw;
    for(let i=0;i<n;i++){let acc=0;
      cfg.series.forEach((s,k)=>{const v=s.values[i];if(!v)return;
        if(type==="stacked"){const y1=y(acc+v),y0=y(acc);acc+=v;
          g+='<rect x="'+(cx(i)-gw/2)+'" y="'+y1+'" width="'+gw+'" height="'+Math.max(0,y0-y1)+'" style="fill:'+s.color+';stroke:var(--surface);stroke-width:1.5"/>'}
        else{const x0=cx(i)-gw/2+k*bw1,y1=y(v),y0=y(0),r=bw1>=7?3:0;
          g+=r?'<path d="M'+x0+' '+y0+'V'+(y1+r)+'q0 -'+r+' '+r+' -'+r+'h'+(bw1-2*r)+'q'+r+' 0 '+r+' '+r+'V'+y0+'z" style="fill:'+s.color+'"/>'
              :'<rect x="'+x0+'" y="'+y1+'" width="'+Math.max(1,bw1-.5)+'" height="'+(y0-y1)+'" style="fill:'+s.color+'"/>'}
      })}
  }else if(type==="line"||(type==="area"&&cfg.overlay)){
    cfg.series.forEach(s=>{
      if(type==="area"&&n>1)g+='<path d="M'+cx(0)+' '+y(0)+s.values.map((v,i)=>"L"+cx(i)+" "+y(v)).join("")+'L'+cx(n-1)+' '+y(0)+'z" style="fill:'+s.color+';fill-opacity:.2;stroke:none"/>';
      g+='<path d="'+s.values.map((v,i)=>(i?"L":"M")+cx(i)+" "+y(v)).join("")+'" style="fill:none;stroke:'+s.color+';stroke-width:2;stroke-linejoin:round;stroke-linecap:round"/>';
      if(n<=45)s.values.forEach((v,i)=>{g+='<circle cx="'+cx(i)+'" cy="'+y(v)+'" r="'+(n<=3?5:2.5)+'" style="fill:'+s.color+';stroke:var(--surface);stroke-width:1"/>'});
    });
  }else{  
    const acc=new Array(n).fill(0);
    cfg.series.forEach(s=>{
      const lo=acc.slice();s.values.forEach((v,i)=>acc[i]+=v);
      const up=acc.map((v,i)=>"L"+cx(i)+" "+y(v)).join("").slice(1);
      const dn=lo.map((v,i)=>[cx(i),y(v)]).reverse().map(p=>"L"+p[0]+" "+p[1]).join("");
      g+='<path d="M'+up+dn+'z" style="fill:'+s.color+';fill-opacity:.88;stroke:var(--surface);stroke-width:1"/>';
    });
  }
  g+='<line class="axis" x1="'+L+'" x2="'+(W-Rr)+'" y1="'+y(0)+'" y2="'+y(0)+'"/>';
  g+='<rect class="hl" x="0" y="'+T+'" width="'+step+'" height="'+ih+'" style="fill:var(--fg);opacity:.07;display:none"/>';
  host.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(cfg.aria||"Daily chart")+'">'+g+'</svg>';
  const svg=host.firstChild,hl=svg.querySelector(".hl");
  svg.addEventListener("pointermove",e=>{const r=svg.getBoundingClientRect();const x=(e.clientX-r.left)*W/r.width-L;const i=Math.floor(x/step);
    if(i<0||i>=n){hl.style.display="none";hideTip();return}
    hl.style.display="";hl.setAttribute("x",L+i*step);
    let h='<div class="h">'+esc(cfg.fullLabels?cfg.fullLabels[i]:cfg.labels[i])+'</div>';
    const ser=stack?cfg.series.slice().reverse():cfg.series;
    ser.forEach(s=>{if(stack&&!s.values[i])return;h+='<div class="r"><span><span class="sw" style="background:'+s.color+'"></span> '+esc(s.name)+'</span><b>'+fmt(s.values[i])+(s.extra?' <span style="font-weight:400;color:var(--fg-3)">('+s.extra(i)+')</span>':'')+'</b></div>'});
    if(stack&&ns>1)h+=sourceData.text_1+fmt(tot(i))+'</b></div>';
    showTip(h,e.clientX,e.clientY)});
  svg.addEventListener("pointerleave",()=>{hl.style.display="none";hideTip()});
}

 
function volume(){
  const nw=new Array(N).fill(0),sv=new Array(N).fill(0),ot=new Array(N).fill(0),rp=new Array(N).fill(0),un=new Array(N).fill(0);
  R.forEach(r=>{if(!pass(r))return;
    if(r[0]>=0){nw[r[0]]++;if(r[1]<0)un[r[0]]++}
    if(r[1]>=0){sv[r[1]]++;if(r[7])ot[r[1]]++;if(r[10])rp[r[1]]++}
    });
  return{nw,sv,ot,rp,un};
}
const sum=(a,lo,hi)=>{let s=0;for(let i=lo;i<=hi;i++)s+=a[i];return s};
const HIDE=new Set();
const SERIES=[["New","var(--s1)","nw"],["Unsolved","var(--s2)","un"],["Solved","var(--s3)","sv"],["One-touch","var(--s4)","ot"],["Reopened","var(--s5)","rp"]];

function renderVolume(){
  $("v-asof").textContent="Numbers as of "+D.asof+" (US Eastern). Unsolved, One-touch and Reopened use each ticket's status at that time.";
  const V=volume();
  const days=[];for(let d=S.lo;d<=S.hi;d++)days.push(d);
  const labels=days.map(dayLabel);
  const tUn=sum(V.un,S.lo,S.hi),tNew=sum(V.nw,S.lo,S.hi),tSolved=sum(V.sv,S.lo,S.hi),tOne=sum(V.ot,S.lo,S.hi),tRe=sum(V.rp,S.lo,S.hi);
  let openNow=0;R.forEach(r=>{if(r[1]<0&&pass(r))openNow++});
  const kp=[["New tickets",fmt(tNew),"Created in the dates",SERIES[0][1]],
    ["Unsolved",fmt(tUn),"Created in the dates, not solved or closed yet",SERIES[1][1]],
    ["Solved",fmt(tSolved),"Solved in the dates",SERIES[2][1]],
    ["One-touch",fmt(tOne),pct(tOne,tSolved)+" of solved (0 or 1 agent reply)",SERIES[3][1]],
    ["Reopened",fmt(tRe),pct(tRe,tSolved)+" of solved (ever reopened)",SERIES[4][1]],
    ["Open tickets",fmt(openNow),"Still open right now, as of "+D.asof,"var(--s7)"]];
  $("v-kpis").innerHTML=kp.map(k=>'<div class="kpi"><div class="l"><span class="dot" style="background:'+k[3]+'"></span>'+k[0]+'</div><div class="v">'+k[1]+'</div><div class="d">'+k[2]+'</div></div>').join("");
   
  const VT=[["bar","Grouped bar"],["line","Line"],["area","Area"],["table","Table"]],vdef=days.length>10?"line":"bar";
  $("v-leg").innerHTML=SERIES.map(([nm,col,key])=>'<button type="button" class="lg" data-ser="'+key+'" aria-pressed="'+!HIDE.has(key)+'"><span class="sw" style="background:'+col+'"></span>'+nm+' <b>'+fmt(key==="un"?tUn:sum(V[key],S.lo,S.hi))+'</b></button>').join("");
  $("seg-vol").innerHTML=segHTML("vol",VT,vdef);
  const vs=SERIES.filter(x=>!HIDE.has(x[2])).map(([nm,col,key])=>({name:nm,color:col,values:days.map(d=>V[key][d]),
    extra:key==="ot"||key==="rp"?(i=>pct(V[key][days[i]],V.sv[days[i]])+" of solved"):null}));
  if(vs.length)columnChart($("v-main"),{labels,series:vs,type:curType("vol",VT,vdef),overlay:true,noTotal:true,height:260,aria:"Tickets per day"});
  else $("v-main").innerHTML='<div class="empty">Select at least one metric above.</div>';
   
  let h='<thead><tr><th>Day</th>'+SERIES.map(s=>'<th>'+s[0]+(s[2]==="ot"||s[2]==="rp"?" (% of solved)":"")+'</th>').join("")+'</tr></thead><tbody>';
  for(let d=S.hi;d>=S.lo;d--)h+='<tr><td>'+dayLabel(d)+(d===N-1?' (today, partial)':'')+'</td>'+SERIES.map(s=>'<td>'+(s[2]==="ot"||s[2]==="rp"?withPct(V[s[2]][d],V.sv[d]):fmt(V[s[2]][d]))+'</td>').join("")+'</tr>';
  h+='<tr style="font-weight:650"><td>Total</td><td>'+fmt(tNew)+'</td><td>'+fmt(tUn)+'</td><td>'+fmt(tSolved)+'</td><td>'+withPct(tOne,tSolved)+'</td><td>'+withPct(tRe,tSolved)+'</td></tr></tbody>';
  $("v-daily").innerHTML=h;
  renderBreak();renderSplit(days,labels);renderConc(days,labels);
}

 
const DIMS=[["app","App","apps",2],["plat","Platform","plats",3],["ctry","Location","ctry",4]];
function renderBreak(){
  const host=$("v-break");host.innerHTML="";
  DIMS.forEach(([key,title,names,col])=>{
    const n=D[names].length,a=Array.from({length:n},()=>[0,0,0,0,0,0]);
    R.forEach(r=>{if(!pass(r))return;const x=a[r[col]];if(r[1]<0)x[5]++;
      if(inR(r[0])){x[0]++;if(r[1]<0)x[1]++}
      if(r[1]>=0&&inR(r[1])){x[2]++;if(r[7])x[3]++;if(r[10])x[4]++}});
    const mx=Math.max(1,...a.map(x=>x[0]));
    const rows=a.map((x,i)=>[i,x]).filter(([i,x])=>x[0]+x[2]+x[4]+x[5]>0).sort((p,q)=>q[1][0]-p[1][0]);
    const wrap=document.createElement("div");
    wrap.innerHTML='<h2 style="margin-bottom:6px">'+title+'</h2><div class="tablewrap"><table><thead><tr><th>'+title+sourceData.text_2+
      (rows.length?rows.map(([i,x])=>'<tr><td>'+esc(D[names][i])+'</td><td>'+fmt(x[0])+'</td><td><div class="barbox"><div class="bar" style="width:'+(44*x[0]/mx)+'px"></div></div></td><td>'+fmt(x[1])+'</td><td>'+fmt(x[5])+'</td><td>'+fmt(x[2])+'</td><td>'+withPct(x[3],x[2])+'</td><td>'+withPct(x[4],x[2])+'</td></tr>').join(""):'<tr><td colspan="8" class="empty">No tickets match these filters.</td></tr>')+'</tbody></table></div>';
    host.appendChild(wrap);
  });
}

 
let splitKey="app";
$("v-splitsel").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;splitKey=b.dataset.k;
  document.querySelectorAll("#v-splitsel button").forEach(x=>x.setAttribute("aria-pressed",x===b));renderVolume()});
function renderSplit(days,labels){
  const d=DIMS.find(x=>x[0]===splitKey),names=D[d[2]],col=d[3],n=names.length;
  const vals=Array.from({length:n},()=>new Array(days.length).fill(0));
  R.forEach(r=>{if(r[0]>=S.lo&&r[0]<=S.hi&&pass(r))vals[r[col]][r[0]-S.lo]++});
  const order=vals.map((v,i)=>i).filter(i=>vals[i].some(x=>x)).sort((a,b)=>sum(vals[b],0,days.length-1)-sum(vals[a],0,days.length-1));
  const series=order.map(i=>({name:names[i],color:"var(--s"+(i+1)+")",values:vals[i]}));
  $("v-split-leg").innerHTML=series.map(s=>'<span><span class="sw" style="background:'+s.color+'"></span>'+esc(s.name)+'</span>').join("");
  $("seg-split").innerHTML=segHTML("split",MULTI);
  columnChart($("v-split"),{labels,series,type:curType("split",MULTI),height:230,aria:"New tickets per day by "+d[1]});
}

 
function renderConc(days,labels){
  const nd=days.length,nc=D.conc.length;
  const m=Array.from({length:nc},()=>new Array(nd).fill(0));
  R.forEach(r=>{if(r[0]>=S.lo&&r[0]<=S.hi&&pass(r))m[r[5]][r[0]-S.lo]++});
  const tot=m.map(v=>sum(v,0,nd-1));
  const series=topConc.filter(i=>tot[i]>0).map(i=>({name:D.conc[i],color:concColor(i),values:m[i]}));
  const other=new Array(nd).fill(0);let hasOther=false;
  for(let i=0;i<nc;i++)if(!topConc.includes(i)&&tot[i]>0){hasOther=true;for(let k=0;k<nd;k++)other[k]+=m[i][k]}
  if(hasOther)series.push({name:"All remaining concerns",color:"var(--sother)",values:other});
  $("v-conc-leg").innerHTML=series.map(s=>'<span><span class="sw" style="background:'+s.color+'"></span>'+esc(s.name)+'</span>').join("");
  $("seg-conc").innerHTML=segHTML("conc",MULTI);
  columnChart($("v-conc"),{labels,series,type:curType("conc",MULTI),height:240,aria:"New tickets per day by concern"});
  const order=tot.map((v,i)=>i).filter(i=>tot[i]>0).sort((a,b)=>tot[b]-tot[a]).slice(0,15);
  let mx=1;order.forEach(i=>m[i].forEach(v=>{if(v>mx)mx=v}));
  let h='<thead><tr><th>Concern</th><th class="t">Total</th>'+days.map((d,i)=>'<th class="c">'+(dayDate(d).getUTCDate())+'<br><span style="font-weight:400;color:var(--fg-3)">'+MON[dayDate(d).getUTCMonth()]+'</span></th>').join("")+'</tr></thead><tbody>';
  order.forEach(i=>{h+='<tr><td title="'+esc(D.conc[i])+'"><span class="sw" style="background:'+concColor(i)+';margin-right:6px"></span>'+esc(D.conc[i])+'</td><td class="t">'+fmt(tot[i])+'</td>'+
    m[i].map(v=>'<td class="c" style="background:'+(v?'color-mix(in srgb,var(--s1) '+Math.round(8+57*Math.sqrt(v/mx))+'%,var(--surface))':'transparent')+'" title="'+esc(D.conc[i])+" \u00b7 "+'">'+(v||'<span style="color:var(--fg-3)">\u00b7</span>')+'</td>').join("")+'</tr>'});
  if(!order.length)h+='<tr><td colspan="'+(nd+2)+'" class="empty">No tickets match these filters.</td></tr>';
  $("v-heat").innerHTML=h+'</tbody>';
  $("v-heat").querySelectorAll("tbody tr").forEach((tr,ri)=>{tr.querySelectorAll("td.c").forEach((td,di)=>{td.title=(order[ri]!=null?D.conc[order[ri]]:"")+" on "+dayLabel(days[di])+": "+(m[order[ri]]?m[order[ri]][di]:0)})});
}

 
function median(a){if(!a.length)return null;a.sort((x,y)=>x-y);const k=a.length>>1;return a.length%2?a[k]:(a[k-1]+a[k])/2}
function renderProd(){
  $("p-asof").textContent="Numbers as of "+D.asof+" (US Eastern). One-touch % = solved tickets with 0 or 1 agent reply, divided by solved.";
  const na=D.agents.length;
  const A=Array.from({length:na},()=>({solved:0,open:0,one:0,res:[],rep:[]}));
  const days=[];for(let d=S.lo;d<=S.hi;d++)days.push(d);
  const daily=Array.from({length:na},()=>new Array(days.length).fill(0));
  const allRes=[],allRep=[];
  R.forEach(r=>{if(!pass(r))return;const a=A[r[6]];
    if(r[1]>=0&&inR(r[1])){a.solved++;if(r[7])a.one++;if(r[8]>=0){a.res.push(r[8]);allRes.push(r[8])}if(r[9]>=0){a.rep.push(r[9]);allRep.push(r[9])}daily[r[6]][r[1]-S.lo]++}
    if(r[1]<0&&inR(r[0]))a.open++});
  const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
  const tS=A.reduce((x,a)=>x+a.solved,0),tO=A.reduce((x,a)=>x+a.open,0);
  const active=A.slice(1).filter(a=>a.solved>0).length;
  const kp=[["Solved",fmt(tS),"Solved in the dates","var(--s3)"],["Open now",fmt(tO),"Assigned and unsolved","var(--s2)"],
    ["Average time to solve",dur(avg(allRes)),"Median "+dur(median(allRes.slice())),"var(--s1)"],
    ["Average first reply",dur(avg(allRep)),"Median "+dur(median(allRep.slice())),"var(--s4)"],
    ["Members who solved tickets",fmt(active),"Not counting unassigned","var(--s7)"]];
  $("p-kpis").innerHTML=kp.map(k=>'<div class="kpi"><div class="l"><span class="dot" style="background:'+k[3]+'"></span>'+k[0]+'</div><div class="v">'+k[1]+'</div><div class="d">'+k[2]+'</div></div>').join("");
  const idx=A.map((a,i)=>i).filter(i=>A[i].solved+A[i].open>0).sort((p,q)=>A[q].solved-A[p].solved);
  const mx=Math.max(1,...A.map(a=>a.solved)),mt=Math.max(1,...A.map(a=>avg(a.res)||0));
  let h=sourceData.text_3;
  idx.forEach(i=>{const a=A[i],av=avg(a.res);
    h+='<tr><td><span class="sw" style="background:'+agentColor(i)+';margin-right:6px"></span>'+esc(D.agents[i])+'</td><td>'+fmt(a.solved)+'</td><td><div class="barbox"><div class="bar" style="background:var(--s3);width:'+(80*a.solved/mx)+'px"></div></div></td><td>'+fmt(a.open)+'</td><td>'+dur(av)+'</td><td><div class="barbox"><div class="bar" style="background:var(--s1);width:'+(80*(av||0)/mt)+'px"></div></div></td><td>'+dur(median(a.res.slice()))+'</td><td>'+dur(avg(a.rep))+'</td><td>'+pct(a.one,a.solved)+'</td></tr>'});
  if(!idx.length)h+='<tr><td colspan="9" class="empty">No tickets match these filters.</td></tr>';
  h+='</tbody>';$("p-table").innerHTML=h;
  const ord=idx.filter(i=>A[i].solved>0);
  const series=ord.map(i=>({name:D.agents[i],color:agentColor(i),values:daily[i]}));
  $("p-leg").innerHTML=series.map(s=>'<span><span class="sw" style="background:'+s.color+'"></span>'+esc(s.name)+'</span>').join("");
  $("seg-prod").innerHTML=segHTML("prod",MULTI);
  columnChart($("p-chart"),{labels:days.map(dayLabel),series,type:curType("prod",MULTI),height:240,aria:"Solved tickets per day by support member"});
}

 
let tab="volume";
function route(){const t=location.hash.replace("#","");tab=t==="productivity"?"productivity":"volume";
  $("view-volume").hidden=tab!=="volume";$("view-productivity").hidden=tab!=="productivity";
  ["volume","productivity"].forEach(k=>{const a=$("tab-"+k);if(k===tab)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});
  render()}
function render(){hideTip();if(tab==="volume")renderVolume();else renderProd()}
addEventListener("hashchange",route);
let rt;addEventListener("resize",()=>{clearTimeout(rt);rt=setTimeout(render,120)});
$("asof").textContent="Data as of "+D.asof+", time zone US Eastern (ET). Showing "+dayLabel(0)+" to "+dayLabel(N-1)+", "+dayDate(N-1).getUTCFullYear()+".";
$("notes-body").innerHTML=sourceData.text_4;
syncDates();route();
})();

}
