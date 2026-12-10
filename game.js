(() => {
'use strict';
const canvas = document.querySelector('#game');
const ctx = canvas.getContext('2d');
const W = 960, H = 600, TILE = 48;
const ui = {
  overlay: document.querySelector('#overlay'), title: document.querySelector('#overlayTitle'),
  kicker: document.querySelector('#overlayKicker'), text: document.querySelector('#overlayText'),
  start: document.querySelector('#startButton'), run: document.querySelector('#runLabel'),
  timer: document.querySelector('#timer'), health: document.querySelector('#health'),
  sigils: [...document.querySelectorAll('.sigil-row')], phase: document.querySelector('#phaseLabel'),
  meter: document.querySelector('#meterFill'), percent: document.querySelector('#meterValue')
};
const keys = new Set(), touch = new Set();
const walls = [];
for (let x = 0; x < 20; x++) { walls.push([x, 0], [x, 11]); }
for (let y = 1; y < 11; y++) { walls.push([0, y], [19, y]); }
// Broken partitions shape the vault into three chambers.
for (let x = 2; x <= 7; x++) if (x !== 4) walls.push([x, 4]);
for (let y = 1; y <= 10; y++) if (y !== 3 && y !== 8) walls.push([9, y]);
for (let x = 11; x <= 17; x++) if (x !== 14) walls.push([x, 7]);
for (let y = 7; y <= 10; y++) if (y !== 9) walls.push([6, y]);
const wallSet = new Set(walls.map(([x, y]) => `${x},${y}`));
const gates = [[9, 3], [9, 8], [6, 9], [14, 7]];
const gateSet = new Set(gates.map(([x, y]) => `${x},${y}`));
const sealSpots = [{ x: 169, y: 145 }, { x: 727, y: 145 }, { x: 492, y: 470 }];
const startPos = { x: 104, y: 493 }, exitPos = { x: 855, y: 505 };
let state = 'intro', player, enemies, seals, particles = [], motes = [], timeLeft = 90, phase = false, reserve = 100, invuln = 0, dashTime = 0, dashCool = 0, elapsed = 0, last = 0, shake = 0;

function resetGame() {
  player = { x: startPos.x, y: startPos.y, r: 12, speed: 184, hp: 3, faceX: 1, faceY: 0 };
  enemies = [
    { x: 337, y: 155, homeX: 337, homeY: 155, phase: 0.4, speed: 69, hit: 0 },
    { x: 653, y: 351, homeX: 653, homeY: 351, phase: 2.4, speed: 76, hit: 0 },
    { x: 363, y: 493, homeX: 363, homeY: 493, phase: 4.1, speed: 64, hit: 0 }
  ];
  seals = sealSpots.map((p, i) => ({ ...p, found: false, wobble: i * 2 }));
  particles = []; timeLeft = 90; phase = false; reserve = 100; invuln = 0; dashTime = 0; dashCool = 0; shake = 0;
  syncUI();
}
function startGame() {
  if (state !== 'intro') return;
  resetGame(); state = 'playing'; ui.overlay.classList.add('hidden'); ui.run.textContent = 'TIDE RISING';
}
ui.start.addEventListener('click', startGame);
window.addEventListener('keydown', e => {
  const key = e.key.toLowerCase();
  if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(key)) e.preventDefault();
  if (key === 'enter' && state !== 'playing') { if (state === 'intro') startGame(); else restart(); }
  if (key === 'e' && !e.repeat && state === 'playing') togglePhase();
  if (key === ' ' && !e.repeat && state === 'playing') dash();
  keys.add(key);
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
for (const button of document.querySelectorAll('[data-dir]')) {
  const dir = button.dataset.dir;
  const down = e => { e.preventDefault(); touch.add(dir); };
  const up = e => { e.preventDefault(); touch.delete(dir); };
  button.addEventListener('pointerdown', down); button.addEventListener('pointerup', up);
  button.addEventListener('pointercancel', up); button.addEventListener('pointerleave', up);
}
document.querySelector('#touchShift').addEventListener('pointerdown', e => { e.preventDefault(); togglePhase(); });
document.querySelector('#touchDash').addEventListener('pointerdown', e => { e.preventDefault(); dash(); });
function restart() { resetGame(); state = 'playing'; ui.overlay.classList.add('hidden'); ui.run.textContent = 'TIDE RISING'; }
function togglePhase() {
  if (phase) { phase = false; return; }
  if (reserve >= 18) { phase = true; burst(player.x, player.y, '#82dfd1', 13); }
}
function dash() {
  if (dashCool > 0) return;
  dashTime = .17; dashCool = 1.05;
  burst(player.x, player.y, phase ? '#8be9d8' : '#f0d398', 8);
}
function held(...names) { return names.some(k => keys.has(k) || touch.has(k)); }
function moveVector() {
  let x = (held('d','arrowright','right') ? 1 : 0) - (held('a','arrowleft','left') ? 1 : 0);
  let y = (held('s','arrowdown','down') ? 1 : 0) - (held('w','arrowup','up') ? 1 : 0);
  const len = Math.hypot(x, y) || 1; return { x: x / len, y: y / len };
}
function blocked(x, y, radius) {
  const minX = Math.floor((x-radius)/TILE), maxX = Math.floor((x+radius)/TILE);
  const minY = Math.floor((y-radius)/TILE), maxY = Math.floor((y+radius)/TILE);
  for (let ty = minY; ty <= maxY; ty++) for (let tx = minX; tx <= maxX; tx++) {
    const id = `${tx},${ty}`;
    if (!wallSet.has(id) && (phase || !gateSet.has(id))) continue;
    const left = tx*TILE, top = ty*TILE;
    const px = Math.max(left, Math.min(x, left+TILE)), py = Math.max(top, Math.min(y, top+TILE));
    if ((x-px)**2 + (y-py)**2 < radius*radius) return true;
  }
  return false;
}
function burst(x, y, color, count) {
  for (let i=0;i<count;i++) { const a=Math.random()*Math.PI*2, s=22+Math.random()*110;
    particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:.35+Math.random()*.5,max:.85,color,size:1.5+Math.random()*3}); }
}
function syncUI() {
  ui.timer.textContent = `${String(Math.ceil(timeLeft/60)).padStart(2,'0')}:${String(Math.max(0,Math.ceil(timeLeft%60))).padStart(2,'0')}`;
  ui.timer.classList.toggle('low', timeLeft < 20);
  [...ui.health.children].forEach((heart,i) => heart.classList.toggle('empty', i >= (player?.hp ?? 3)));
  seals.forEach((s,i) => ui.sigils[i].classList.toggle('found', s.found));
  ui.phase.textContent = phase ? 'ECHO-FORM' : 'SOLID'; ui.phase.style.color = phase ? '#83dfd0' : '';
  ui.meter.style.width = `${reserve}%`; ui.percent.textContent = `${Math.round(reserve)}%`;
  ui.meter.style.background = phase ? 'linear-gradient(90deg,#6ec5f0,#b2edff)' : '';
}
function frame(now) {
  const dt = Math.min((now-last)/1000 || 0, .04); last = now; elapsed += dt;
  if (state === 'playing') update(dt);
  draw(); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
function blockedEnemy(x, y, radius) {
  const minX=Math.floor((x-radius)/TILE), maxX=Math.floor((x+radius)/TILE), minY=Math.floor((y-radius)/TILE), maxY=Math.floor((y+radius)/TILE);
  for(let ty=minY;ty<=maxY;ty++) for(let tx=minX;tx<=maxX;tx++) if(wallSet.has(`${tx},${ty}`)) {
    const px=Math.max(tx*TILE,Math.min(x,(tx+1)*TILE)), py=Math.max(ty*TILE,Math.min(y,(ty+1)*TILE));
    if((x-px)**2+(y-py)**2<radius*radius) return true;
  }
  return false;
}
function update(dt) {
  timeLeft -= dt; dashCool=Math.max(0,dashCool-dt); dashTime=Math.max(0,dashTime-dt);
  invuln=Math.max(0,invuln-dt); shake=Math.max(0,shake-dt*18);
  if(phase) { reserve=Math.max(0,reserve-31*dt); if(reserve===0) phase=false; }
  else reserve=Math.min(100,reserve+23*dt);
  const move=moveVector();
  if(move.x||move.y) { player.faceX=move.x; player.faceY=move.y; }
  const speed=player.speed*(dashTime>0?2.9:1);
  const nx=player.x+move.x*speed*dt, ny=player.y+move.y*speed*dt;
  if(!blocked(nx,player.y,player.r)) player.x=nx;
  if(!blocked(player.x,ny,player.r)) player.y=ny;
  for(const s of seals) if(!s.found && Math.hypot(player.x-s.x,player.y-s.y)<25) {
    s.found=true; burst(s.x,s.y,'#f3d48f',25); syncUI();
  }
  for(const enemy of enemies) {
    enemy.phase += dt; enemy.hit=Math.max(0,enemy.hit-dt);
    const dx=player.x-enemy.x, dy=player.y-enemy.y, d=Math.hypot(dx,dy)||1;
    const chase=d<250, targetX=chase?player.x:enemy.homeX+Math.cos(enemy.phase*.7)*40;
    const targetY=chase?player.y:enemy.homeY+Math.sin(enemy.phase*.9)*31;
    const ex=targetX-enemy.x, ey=targetY-enemy.y, el=Math.hypot(ex,ey)||1;
    const nx2=enemy.x+ex/el*enemy.speed*dt, ny2=enemy.y+ey/el*enemy.speed*dt;
    if(!blockedEnemy(nx2,enemy.y,11)) enemy.x=nx2;
    if(!blockedEnemy(enemy.x,ny2,11)) enemy.y=ny2;
    if(d<player.r+13 && invuln<=0) {
      player.hp--; invuln=1.35; shake=8; burst(player.x,player.y,'#f08778',17); enemy.hit=.25;
      if(player.hp<=0) { finish(false,'The wraiths claimed the vault.'); }
      syncUI();
    }
  }
  for(const p of particles) {p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=Math.pow(.08,dt);p.vy*=Math.pow(.08,dt);p.life-=dt;}
  particles=particles.filter(p=>p.life>0);
  motes=motes.filter(m=>m.life>0); for(const m of motes)m.life-=dt;
  if(Math.random()<dt*12) motes.push({x:30+Math.random()*900,y:30+Math.random()*540,life:2+Math.random()*3});
  if(timeLeft<=0) {timeLeft=0; finish(false,'The rising tide sealed the vault.');}
  if(state==='playing' && seals.every(s=>s.found) && Math.hypot(player.x-exitPos.x,player.y-exitPos.y)<31) finish(true,'All three tide-seals are safe.');
  syncUI();
}
function finish(won, message) {
  if(state!=='playing')return;
  state=won?'won':'lost'; ui.run.textContent=won?'VAULT RESTORED':'EXPEDITION LOST';
  ui.kicker.textContent=won?'Expedition complete':'The vault remembers';
  ui.title.innerHTML=won?'The tide<br>is turned':'Lost to the<br>deep';
  ui.text.textContent=won?`${message} The Tidecut Vault falls quiet—for now.`:`${message} Gather your bearings and try another route.`;
  ui.start.textContent=won?'Explore again':'Try again';
  ui.start.onclick=restart;
  ui.overlay.classList.remove('hidden');
  burst(player.x,player.y,won?'#f0cf87':'#e78677',38);
}
function draw() {
  ctx.save();
  if(shake>0)ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);
  drawFloor(); drawDecor(); drawGates(); drawExit(); drawSeals(); drawEnemies(); drawPlayer(); drawParticles(); drawVignette();
  if(state==='intro') drawIntroVeil();
  ctx.restore();
}
function drawFloor() {
  const bg=ctx.createLinearGradient(0,0,W,H); bg.addColorStop(0,'#1c302f');bg.addColorStop(.52,'#172a2a');bg.addColorStop(1,'#132323');
  ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
  for(let y=0;y<12;y++)for(let x=0;x<20;x++) {
    const px=x*TILE,py=y*TILE,alt=(x*13+y*7)%5;
    ctx.fillStyle=alt===0?'#203331':alt===1?'#1a2c2b':'#1c302e';ctx.fillRect(px,py,TILE,TILE);
    ctx.strokeStyle='#31454155';ctx.lineWidth=1;ctx.strokeRect(px+.5,py+.5,TILE-1,TILE-1);
    ctx.fillStyle='#b1c2a00c';ctx.fillRect(px+5,py+5,1,1);
    if((x*3+y*11)%17===0){ctx.strokeStyle='#91a99420';ctx.beginPath();ctx.moveTo(px+9,py+37);ctx.lineTo(px+18,py+34);ctx.stroke();}
  }
  // Old water channels catch the faint light.
  for(const [x,y,w,h] of [[85,68,195,77],[603,69,250,66],[323,391,276,51],[97,432,156,62],[744,407,125,94]]) {
    ctx.save();ctx.globalAlpha=.27;ctx.fillStyle='#296b69';ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,w/2,h/2,-.12,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#76b7a244';ctx.lineWidth=2;for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,w*.36-i*11,h*.24-i*5,-.12,0,Math.PI*2);ctx.stroke();}ctx.restore();
  }
  for(const [x,y] of walls) drawWall(x*TILE,y*TILE);
  const glow=ctx.createRadialGradient(460,300,30,460,300,490);glow.addColorStop(0,'#71c6a408');glow.addColorStop(1,'#06101255');ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
}
function drawWall(x,y) {
  ctx.fillStyle='#102021';ctx.fillRect(x+1,y+2,TILE-2,TILE-1);
  ctx.fillStyle='#31423d';ctx.fillRect(x+2,y+2,TILE-4,TILE-5);
  ctx.fillStyle='#48564b';ctx.fillRect(x+4,y+4,TILE-8,5);
  ctx.fillStyle='#263834';ctx.fillRect(x+4,y+11,TILE-8,TILE-15);
  ctx.strokeStyle='#68756555';ctx.lineWidth=1;ctx.strokeRect(x+5.5,y+5.5,TILE-11,TILE-12);
  ctx.fillStyle='#82907555';ctx.fillRect(x+9,y+13,2,2);ctx.fillRect(x+TILE-13,y+TILE-12,2,2);
}
function drawDecor() {
  // Rune inlays and collapsed column plinths give the chambers a readable silhouette.
  ctx.save();ctx.lineWidth=1;
  for(const [x,y,r] of [[304,299,20],[654,202,18],[236,389,14],[777,303,18],[486,104,13]]) {
    ctx.strokeStyle='#b6c09a18';ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.stroke();
    ctx.strokeStyle='#e3d09b16';ctx.beginPath();ctx.arc(x,y,r-5,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle='#d2c68b18';ctx.beginPath();ctx.arc(x,y,2,0,Math.PI*2);ctx.fill();
  }
  for(const [x,y] of [[95,96],[865,96],[95,385],[865,385],[395,94],[575,382]]) {
    ctx.fillStyle='#0d191b';ctx.beginPath();ctx.arc(x+2,y+4,13,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#40534c';ctx.beginPath();ctx.arc(x,y,12,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#637060';ctx.beginPath();ctx.arc(x,y-2,8,Math.PI,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#93a88e55';ctx.strokeRect(x-9,y-7,18,16);
  }
  for(const m of motes){ctx.globalAlpha=Math.min(.65,m.life*.6);ctx.fillStyle='#b1ddba';ctx.shadowBlur=8;ctx.shadowColor='#9ce1c4';ctx.fillRect(m.x,m.y,2,2);}
  ctx.restore();
}
function drawGates() {
  const pulse=.5+.5*Math.sin(elapsed*3.1);
  for(const [gx,gy] of gates) {
    const x=gx*TILE,y=gy*TILE;
    ctx.save();ctx.shadowBlur=phase?18+10*pulse:8;ctx.shadowColor=phase?'#79d9ff':'#55b6b0';
    ctx.fillStyle=phase?'#3caacb66':'#246a6877';ctx.fillRect(x+5,y+4,TILE-10,TILE-8);
    ctx.strokeStyle=phase?`rgba(155,231,255,${.72+.2*pulse})`:`rgba(103,206,191,${.5+.2*pulse})`;
    ctx.lineWidth=2;ctx.strokeRect(x+7,y+6,TILE-14,TILE-12);
    for(let i=0;i<3;i++) {const py=y+10+i*13+Math.sin(elapsed*2+i+gx)*2;ctx.beginPath();ctx.moveTo(x+13,py);ctx.lineTo(x+35,py);ctx.stroke();}
    if(!phase){ctx.fillStyle='#d0e4cd';ctx.font='11px DM Mono, monospace';ctx.textAlign='center';ctx.fillText('E',x+24,y+31);}
    ctx.restore();
  }
}
function drawExit() {
  const active=seals?.every(s=>s.found), pulse=.5+.5*Math.sin(elapsed*2.7), x=exitPos.x,y=exitPos.y;
  ctx.save();ctx.translate(x,y);ctx.shadowBlur=active?22+12*pulse:8;ctx.shadowColor=active?'#e7c77c':'#719183';
  ctx.fillStyle=active?'#d8b56828':'#77b59b20';ctx.beginPath();ctx.ellipse(0,0,24,17,0,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle=active?`rgba(245,213,137,${.7+.3*pulse})`:'#719b8988';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(0,0,20,14,0,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle='#e2d3a788';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-8,9);ctx.quadraticCurveTo(-10,-15,0,-18);ctx.quadraticCurveTo(10,-15,8,9);ctx.stroke();
  ctx.fillStyle=active?'#f0d48e':'#8fb19b';ctx.beginPath();ctx.arc(0,-2,3+2*pulse,0,Math.PI*2);ctx.fill();ctx.restore();
  ctx.fillStyle=active?'#e6d3a6':'#82948b';ctx.font='9px DM Mono, monospace';ctx.textAlign='center';ctx.fillText(active?'LANTERN GATE':'GATE SEALED',x,y+34);
}
function drawSeals() {
  if(!seals)return;
  for(let i=0;i<seals.length;i++) {
    const s=seals[i];if(s.found)continue;
    const wob=Math.sin(elapsed*2.5+s.wobble)*5, p=.5+.5*Math.sin(elapsed*3+s.wobble);
    ctx.save();ctx.translate(s.x,s.y+wob);ctx.shadowBlur=18+12*p;ctx.shadowColor='#eed08b';
    ctx.fillStyle='#f0d08b24';ctx.beginPath();ctx.arc(0,0,18+3*p,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle=`rgba(242,211,142,${.65+.27*p})`;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,0,13+2*p,0,Math.PI*2);ctx.stroke();
    ctx.rotate(elapsed*.45+i);ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(7,0);ctx.lineTo(0,10);ctx.lineTo(-7,0);ctx.closePath();
    ctx.fillStyle='#efd591';ctx.fill();ctx.strokeStyle='#fff0c4';ctx.stroke();ctx.restore();
    ctx.fillStyle='#e7d8af';ctx.font='9px DM Mono, monospace';ctx.textAlign='center';ctx.fillText(`SEAL 0${i+1}`,s.x,s.y+31);
  }
}
function drawEnemies() {
  if(!enemies)return;
  for(const e of enemies) {
    const bob=Math.sin(elapsed*4+e.phase)*3, pulse=.5+.5*Math.sin(elapsed*3+e.phase);
    ctx.save();ctx.translate(e.x,e.y+bob);ctx.shadowBlur=17;ctx.shadowColor=e.hit?'#ffc9a9':'#d18b9b';
    ctx.fillStyle='#bf708344';ctx.beginPath();ctx.ellipse(0,5,16,19,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#392d3c';ctx.beginPath();ctx.arc(0,0,11,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#d495a4';ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(0,0,12,Math.PI*.15,Math.PI*.85);ctx.stroke();
    ctx.fillStyle=e.hit?'#fff1c8':'#f1b3a5';ctx.beginPath();ctx.ellipse(-4,-1,2.1,3.2,0,0,Math.PI*2);ctx.ellipse(4,-1,2.1,3.2,0,0,Math.PI*2);ctx.fill();
    ctx.globalAlpha=.35+.2*pulse;ctx.strokeStyle='#db9ca5';ctx.beginPath();ctx.arc(0,0,17+pulse*3,elapsed*-.5,elapsed*-.5+Math.PI*1.35);ctx.stroke();ctx.restore();
  }
}
function drawPlayer() {
  if(!player)return;
  if(invuln>0 && Math.floor(invuln*12)%2===0)return;
  const x=player.x,y=player.y, angle=Math.atan2(player.faceY,player.faceX), glow=phase?'#7fe7e0':'#e6c982';
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.shadowBlur=phase?24:12;ctx.shadowColor=glow;
  ctx.fillStyle='#09171888';ctx.beginPath();ctx.ellipse(0,8,13,7,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=phase?'#4babb3':'#42584d';ctx.beginPath();ctx.moveTo(-10,-7);ctx.quadraticCurveTo(0,-16,10,-7);ctx.lineTo(8,9);ctx.quadraticCurveTo(0,14,-8,9);ctx.closePath();ctx.fill();
  ctx.fillStyle=phase?'#b5f1e7':'#d1b782';ctx.beginPath();ctx.arc(1,-5,6.3,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=phase?'#eaffff':'#182725';ctx.beginPath();ctx.arc(3,-5,2.2,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle=phase?'#e5ffff':'#8fa08c';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-2,3);ctx.lineTo(-8,12);ctx.stroke();
  ctx.restore();
  if(phase){ctx.save();ctx.globalAlpha=.18+.08*Math.sin(elapsed*8);ctx.strokeStyle='#9af5ed';ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,17+Math.sin(elapsed*5)*2,0,Math.PI*2);ctx.stroke();ctx.restore();}
}
function drawParticles() {
  for(const p of particles){ctx.save();ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.shadowBlur=9;ctx.shadowColor=p.color;ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill();ctx.restore();}
}
function drawVignette() {
  const g=ctx.createRadialGradient(480,295,220,480,295,570);g.addColorStop(0,'#00000000');g.addColorStop(1,'#07101199');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#b9ccba';ctx.font='9px DM Mono, monospace';ctx.textAlign='left';ctx.globalAlpha=.55;ctx.fillText('TIDECUT VAULT  /  THE DROWNED LOOM',17,22);ctx.globalAlpha=1;
}
function drawIntroVeil() {
  const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#09121355');g.addColorStop(.5,'#09121322');g.addColorStop(1,'#09121355');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
}
})();
