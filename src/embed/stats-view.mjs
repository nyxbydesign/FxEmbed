const names = { x: 'X', tiktok: 'TikTok', furaffinity: 'Fur Affinity', deviantart: 'DeviantArt' };
const name = id => names[id] || id[0].toUpperCase() + id.slice(1);
const fmt = n => n.toLocaleString('en-US');
const total = r => r.previews + r.redirects + r.failures;
const date = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

function series(snapshot, daily = false) {
  const rows = daily ? snapshot.daily : snapshot.hourly;
  const span = daily ? 86400000 : 3600000;
  const values = rows.map(r => r.start + span > snapshot.startedAt ? total(r) : null);
  const max = Math.max(1, ...values);
  const scale = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max / scale) * scale;
  const x = i => (i + .5) / rows.length;
  const y = i => 1 - values[i] / top;
  const label = i => date(rows[i].start).slice(daily ? 5 : 11, daily ? 10 : 16);
  return { rows, values, top, x, y, label, first: values.findIndex(v => v !== null) };
}

function chart(s, daily) {
  const { rows, values, top, x, y, label, first } = series(s,daily);
  const key = daily ? 'day' : 'hour';
  const ticks = daily ? [0,2,4,6] : [0,6,12,18,23];
  const points = rows.map((r,i) => [Math.round(1000*x(i)), Math.round(200*y(i))]).slice(first);
  const tip = (r,i) => {
    const d = date(r.start).slice(0, daily ? 10 : 16) + ' UTC';
    const text = values[i] === null ? 'Before tracking' : fmt(values[i]) + ' requests';
    return `<button type="button" aria-label="${d}, ${text}" style="--at:${100*y(i)}%"><span>${d}<br>${text}</span></button>`;
  };
  return `<div class="plot">
    <div class="axis"><span>${fmt(top)}</span><span>${top%2?'':fmt(top/2)}</span><span>0</span></div>
    <div class="data">
    <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="${key}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#b475ff" stop-opacity=".42"/><stop offset="1" stop-color="#9036ff" stop-opacity=".02"/></linearGradient></defs>
      <polygon fill="url(#${key})" points="${points[0][0]},200 ${points.join(' ')} ${points.at(-1)[0]},200"/>
      <polyline fill="none" stroke="#bc83ff" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round" points="${points.join(' ')}"/>
    </svg>
    <i style="left:${100*x(rows.length-1)}%;top:${100*y(rows.length-1)}%"></i>
    ${first > 0 ? `<aside style="width:${100*first/rows.length}%">${first >= rows.length/3 ? 'Before tracking' : ''}</aside>` : ''}
    <div class="tips">${rows.map(tip).join('')}</div>
    <div class="ticks">${ticks.map(i=>`<span style="left:${100*x(i)}%">${label(i)}</span>`).join('')}</div></div></div>`;
}

function panel(s, daily) {
  const rows = daily ? s.daily : s.hourly;
  const sum = fn => rows.reduce((a,r)=>a+fn(r),0);
  const services = (daily ? s.services : s.services24).slice().sort((a,b)=>total(b)-total(a));
  const labels = ['Requests','Previews','Redirects','Failures'];
  const counts = [sum(total),sum(r=>r.previews),sum(r=>r.redirects),sum(r=>r.failures)];
  const tiles = labels.map((label,i)=>`<div>${label}<strong>${fmt(counts[i])}</strong></div>`).join('');
  const table = services.map(r => `<tr><th scope="row">${esc(name(r.service))}<b style="width:${100*total(r)/Math.max(1,total(services[0]))}%"></b></th>${[total(r),r.previews,r.redirects,r.failures].map(n=>`<td>${fmt(n)}</td>`).join('')}</tr>`).join('');
  return `<section aria-label="${daily?'Seven days':'24 hours'}"><div class="metrics">${tiles}</div>
    <article><h2>Requests per ${daily?'day':'hour'} <small>UTC · ${daily?'Month-day':'Hour'}</small></h2>
    ${chart(s,daily)}</article>
    <h2>By service</h2>${table ? `<div class="table"><table><thead><tr><th scope="col">Service</th>${labels.map(t=>`<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${table}</tbody></table></div>` : '<p>No requests recorded in this period.</p>'}
    <p>${date(Math.max(s.startedAt, rows[0].start))} – ${date(s.observedAt)}. The current ${daily?'day':'hour'} is partial.</p></section>`;
}

const css = `
*{box-sizing:border-box}body{margin:0;color:#f5f2fb;background:#100e15;font:15px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{width:min(100% - 36px,960px);margin:0 auto;padding:32px 0 60px}
header{display:flex;justify-content:space-between;align-items:center;color:#ddd6ed;padding-bottom:22px;border-bottom:1px solid #31293f}
header strong{display:flex;gap:10px;align-items:center;font-size:19px}header strong:before{content:'';width:14px;height:14px;border:4px solid #be89ff;border-radius:6px;transform:rotate(45deg)}
h1{display:inline-block;font-size:clamp(28px,5vw,39px);letter-spacing:-.04em;margin:28px 0 20px}
h2{font-size:19px;margin:26px 0 14px}small,p,.metrics,thead{font-weight:400;font-size:14px;color:#b9b1c8}
input{position:absolute;opacity:0;width:1px;height:1px}
nav{display:inline-flex;float:right;margin-top:35px;background:#1f1b28;padding:4px;border-radius:11px}
label{cursor:pointer;padding:7px 18px;font-weight:600;color:#cfc6de;border-radius:8px}
#a:checked~nav label:first-child,#b:checked~nav label:last-child{background:#7034bb;color:white}
#a:focus-visible~nav label:first-child,#b:focus-visible~nav label:last-child{outline:2px solid white}
#a:checked~section:last-of-type,#b:checked~section:first-of-type{display:none}
.metrics{clear:both;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:16px}
.metrics div,article,.table{background:#1b1723;border:1px solid #352c44;border-radius:16px}
.metrics div{padding:16px 20px}.metrics strong{color:white;display:block;font-size:clamp(22px,3vw,30px);letter-spacing:-.02em;overflow-wrap:anywhere}
.metrics div:first-child strong{color:#c998ff}
article{padding:22px}article h2{margin:0}small{float:right}
.plot{display:flex;height:200px;margin:38px 11px 33px 0;color:#b9b1c8;font-size:12px}
.axis{display:flex;flex-direction:column;justify-content:space-between;align-items:end;margin:-9px 13px -9px 0}
.data{position:relative;flex:1;background:repeating-linear-gradient(#41384f 0 1px,transparent 1px 25%);border-bottom:1px solid #41384f}
svg,.tips,aside{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
i,button:focus:before,button:hover:before{position:absolute;width:9px;height:9px;border-radius:50%;background:#c490ff;transform:translate(-50%,-50%);box-shadow:0 0 0 4px #b471ff30}
aside{background:repeating-linear-gradient(130deg,#ffffff06 0 2px,transparent 2px 9px);display:grid;place-items:center;text-align:center}
.tips{display:flex}button{background:none;border:0;position:relative;flex:1;padding:0;cursor:crosshair;outline:none}
button:is(:focus,:hover){background:#b579ff15;z-index:2}button:is(:focus,:hover):before{content:'';top:var(--at);left:50%}
button span{display:none;position:absolute;top:25%;left:50%;transform:translateX(-50%);padding:10px;color:white;background:#39244e;border:1px solid #b479ff;border-radius:9px;white-space:nowrap;pointer-events:none}
button:nth-child(-n+7) span{left:0;transform:none}button:nth-last-child(-n+7) span{left:auto;right:0;transform:none}
section:last-of-type button:nth-child(-n+4) span{left:0;right:auto}
section:last-of-type button:nth-child(4) span{left:50%;transform:translateX(-50%)}
button:is(:hover,:focus) span{display:block}
.ticks span{position:absolute;top:104%;transform:translateX(-50%);white-space:nowrap}
.table{overflow:auto}table{width:100%;border-collapse:collapse;text-align:right}
th,td{padding:14px 20px}tbody tr{border-top:1px solid #342c43}
thead th{font-weight:500}th:first-child{text-align:left;width:38%}td:nth-child(2){font-weight:bold}
b{display:block;margin-top:6px;height:4px;border-radius:8px;background:#b375fd}
@media(max-width:620px){
main{padding-top:18px}header{flex-wrap:wrap;gap:12px}header small{font-size:12px}
nav{margin:20px auto 16px;float:none;display:flex;width:100%}label{flex:1;text-align:center}
h1{margin:20px 0 0}.metrics{grid-template-columns:repeat(2,1fr);gap:9px}.metrics div,article{padding:14px}
article h2{font-size:16px}small{font-size:12px}.plot{height:160px;font-size:11px}
th,td{padding:11px 5px}table,thead{font-size:11px}th:first-child{width:auto}
}
`;

export function statsView(snapshot, {embed=false,origin='',format='discord'}={}) {
  const size = snapshot.hourly.reduce((n,r)=>n+total(r),0);
  const domain = origin ? new URL(origin).hostname : 'FxEmbed';
  const image = origin + '/stats/graph.png';
  const title = domain + ' · Usage';
  const leaders = snapshot.services24.slice().sort((a,b)=>total(b)-total(a)).slice(0,4)
    .map(r=>name(r.service)+' '+fmt(total(r))).join(' · ');
  const note = snapshot.observedAt-snapshot.startedAt < 86400000
    ? 'Since ' + date(snapshot.startedAt) : 'Last 24 hours';
  const desc = [fmt(size)+' requests · '+note,leaders].filter(Boolean).join('\n');
  const json = JSON.stringify({component:{type:17,accent_color:0xa855f7,components:[
    {type:10,content:'**'+title+'**\n'+desc},
    {type:12,items:[{media:{url:image},description:'Hourly requests, UTC'}]},
    {type:1,components:[{type:2,style:5,label:'View usage',url:origin+'/stats'}]}
  ]}}).replaceAll('<','\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="theme-color" content="#a855f7">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="960"><meta property="og:image:height" content="340">
<meta name="twitter:card" content="summary_large_image">
${embed && format==='discord' && origin ? '<script id="discord:component-embed" type="application/json">'+json+'</script>':''}
<style>${css}</style></head>
<body><main><header><strong>${esc(domain)}</strong><small>Updated ${date(snapshot.observedAt)}</small></header>
<h1>Usage</h1>
<input id="a" type="radio" name="range" checked><input id="b" type="radio" name="range">
<nav aria-label="Time range"><label for="a">24 hours</label><label for="b">7 days</label></nav>
${panel(snapshot,false)}${panel(snapshot,true)}
<footer><p>Tracking since ${date(snapshot.startedAt)}. Counts include repeat requests to supported links. Previews count generated cards, not unique viewers.</p></footer>
</main></body></html>`;
}

// RGB scanlines with PNG filter 0. No fonts, remote renderers or external assets.
function word(n) {
  return Uint8Array.of(n>>>24,n>>>16,n>>>8,n);
}
function chunk(type, data) {
  const bytes = new Uint8Array(data.length+12);
  bytes.set(word(data.length));
  bytes.set(new TextEncoder().encode(type),4);
  bytes.set(data,8);
  let crc = -1;
  for (let i=4; i<bytes.length-4; i++) {
    crc ^= bytes[i];
    for (let bit=0;bit<8;bit++) crc = (crc>>>1)^((crc&1)?0xedb88320:0);
  }
  bytes.set(word(~crc),bytes.length-4);
  return bytes;
}

export async function statsGraph(snapshot) {
  const { top, first, x, y, label } = series(snapshot);
  const pixels = new Uint8Array(2881*340);
  const dot = (a,b,color) => {
    if (a>=0 && a<960 && b>=0 && b<340) pixels.set(color,2881*b+a*3+1);
  };
  const rect = (x,y,w,h,c) => {
    for(let i=x;i<x+w;i++) for(let j=y;j<y+h;j++) dot(i,j,c);
  };
  const ink=[220,211,240], purple=[194,133,255];
  rect(0,0,960,340,[27,23,35]);
  // Five rows of three bits for each axis glyph.
  const glyphs = ['75557','26227','71747','71717','55711','74717','74757','71111','75757','75717'];
  const letters = {':':'02020','.':'00002',H:'55755',U:'55557',T:'72222',C:'74447',K:'55655',M:'57755',B:'65656',G:'74557'};
  function text(value,X,Y,color=ink,scale=3) {
    for (const letter of value) {
      const shape = glyphs[letter] || letters[letter] || '00000';
      for(let j=0;j<5;j++) for(let i=0;i<3;i++) {
        if(+shape[j] & (4>>i)) rect(X+scale*i,Y+scale*j,scale,scale,color);
      }
      X += 4*scale;
    }
  }
  const compact = n => new Intl.NumberFormat('en',{notation:'compact'}).format(n);
  text('24H UTC',26,18,purple,4);
  const X = i => Math.round(100+x(i)*830);
  const Y = i => Math.round(64+y(i)*212);
  for (let row=0;row<=4;row++) {
    const n=top*(4-row)/4;
    rect(100,64+53*row,830,1,[72,59,86]);
    if (Number.isInteger(n)) text(compact(n),20,56+53*row);
  }
  for(const i of [0,4,8,12,16,20,23]) text(label(i),X(i)-28,302);
  for(let i=first;i<23;i++) {
    const dx=X(i+1)-X(i), dy=Y(i+1)-Y(i);
    for(let a=0;a<dx;a++) {
      const start=Math.round(Y(i)+dy*a/dx);
      for(let b=start;b<276;b++) {
        const f=(276-b)/212;
        dot(X(i)+a,b,[27+66*f,23+22*f,35+109*f]);
      }
    }
  }
  for(let i=first;i<23;i++) {
    const dx=X(i+1)-X(i), dy=Y(i+1)-Y(i);
    const steps=Math.max(dx,Math.abs(dy));
    for(let t=0;t<=steps;t++) rect(X(i)+Math.round(dx*t/steps)-2,Y(i)+Math.round(dy*t/steps)-2,5,5,purple);
  }
  for(let i=-8;i<=8;i++) for(let j=-8;j<=8;j++) if(i*i+j*j<=64) dot(X(23)+i,Y(23)+j,ink);
  const packed = new Response(pixels).body.pipeThrough(new CompressionStream('deflate'));
  const idat = new Uint8Array(await new Response(packed).arrayBuffer());
  return new Uint8Array(await new Response(new Blob([
    Uint8Array.of(137,80,78,71,13,10,26,10),
    chunk('IHDR',Uint8Array.of(...word(960),...word(340),8,2,0,0,0)),
    chunk('IDAT',idat),chunk('IEND',new Uint8Array())
  ])).arrayBuffer());
}
