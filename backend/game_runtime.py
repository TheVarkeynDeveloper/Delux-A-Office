"""Sandboxed browser-game validation and a procedural 3D dragon-flight fallback."""
from __future__ import annotations

import re
from urllib.parse import urlsplit

MAX_GAME_HTML_BYTES = 100_000
_ALLOWED_SCRIPT_HOSTS = {"cdn.babylonjs.com", "cdn.jsdelivr.net", "unpkg.com"}
_FORBIDDEN_TAGS = re.compile(r"<\s*(?:iframe|object|embed|form|base|portal)\b", re.I)
_FORBIDDEN_URLS = re.compile(
    r"(?:javascript\s*:|<\s*meta\b[^>]*http-equiv\s*=\s*['\"]?refresh)",
    re.I,
)
_SCRIPT_SRC = re.compile(r"<\s*script\b[^>]*\bsrc\s*=\s*['\"]([^'\"]+)['\"]", re.I)


def normalize_generated_html(value: object) -> str:
    """Validate bounded full HTML and allowlisted engine scripts before sandboxing."""
    if not isinstance(value, str) or not value.strip():
        return ""
    html = value.strip()
    if len(html.encode("utf-8")) > MAX_GAME_HTML_BYTES:
        raise ValueError("Üretilen oyun kodu 100 KB güvenli boyut sınırını aşıyor.")
    lowered = html.casefold()
    if not ("<!doctype html" in lowered or "<html" in lowered) or "<script" not in lowered:
        raise ValueError("AI tam HTML oyun belgesi ve oyun betiği üretmedi.")
    if _FORBIDDEN_TAGS.search(html) or _FORBIDDEN_URLS.search(html):
        raise ValueError("Üretilen HTML güvenlik politikasını karşılamıyor.")
    for source in _SCRIPT_SRC.findall(html):
        parsed = urlsplit(source)
        if parsed.scheme not in {"https"} or parsed.hostname not in _ALLOWED_SCRIPT_HOSTS:
            raise ValueError("Oyun yalnızca izin verilen oyun motoru CDN adreslerini kullanabilir.")
    if not re.search(r"window\s*\.\s*DELUX_GAME_CONTROL", html):
        raise ValueError("Oyun duraklatma ve yeniden başlatma denetimini tanımlamadı.")
    return html


def dragon_flight_html() -> str:
    """A playable procedural Babylon.js 3D game; requires no AI API credits."""
    return r"""<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>Ejderha Uçuşu</title>
<style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#071022;color:#eff8ff;font-family:system-ui,sans-serif}
#game{display:block;width:100%;height:100%;touch-action:none}
#hud{position:absolute;z-index:3;top:14px;left:14px;right:14px;display:flex;justify-content:space-between;gap:9px;pointer-events:none}
.stat{min-width:82px;padding:8px 12px;border:1px solid #8beaff55;border-radius:12px;background:#061126c9;backdrop-filter:blur(10px)}
.stat small{display:block;color:#9cb9d2;font-size:9px;letter-spacing:1.5px}.stat b{display:block;margin-top:2px;font-size:20px;color:#fff}
#brand{position:absolute;left:50%;top:18px;transform:translateX(-50%);color:#9defff;font-size:10px;letter-spacing:3px;text-shadow:0 0 15px #1fcfff;white-space:nowrap}
#menu{position:absolute;z-index:5;inset:0;display:grid;place-items:center;background:linear-gradient(135deg,#030818a8,#0c153cb8);backdrop-filter:blur(5px)}
#card{width:min(430px,calc(100% - 30px));padding:26px;text-align:center;border:1px solid #79edff65;border-radius:22px;background:#071427ed;box-shadow:0 0 60px #16d8ff22}
#card h1{margin:0 0 7px;font-size:clamp(26px,6vw,42px);letter-spacing:2px;color:#e8fbff;text-shadow:0 0 22px #27cfff}
#card p{margin:0 auto 20px;max-width:330px;color:#9bb6d0;font-size:13px;line-height:1.6}
#start{width:100%;padding:14px;border:0;border-radius:12px;background:linear-gradient(90deg,#10c9e9,#687bff);color:#03101d;font-weight:900;letter-spacing:1.4px;cursor:pointer}
#help{margin-top:13px;color:#9bb6d0;font-size:10px;line-height:1.7}
#touch{position:absolute;z-index:4;left:14px;right:14px;bottom:15px;display:flex;justify-content:space-between;align-items:flex-end;pointer-events:none}
.pad{display:grid;grid-template-columns:repeat(3,42px);grid-template-rows:repeat(2,42px);gap:5px;pointer-events:auto}
.pad button,.action{border:1px solid #83e9ff66;border-radius:12px;background:#06162dbb;color:#ddfaff;font-size:16px;font-weight:800;touch-action:none}
.pad button:nth-child(1){grid-column:2}.pad button:nth-child(2){grid-column:1;grid-row:2}.pad button:nth-child(3){grid-column:2;grid-row:2}.pad button:nth-child(4){grid-column:3;grid-row:2}
.actions{display:flex;gap:7px;pointer-events:auto}.action{padding:12px 14px;color:#8cf6ff;font-size:10px;letter-spacing:1px}
@media(max-width:520px){#brand{display:none}.stat{min-width:70px;padding:7px 9px}.stat b{font-size:17px}.pad{grid-template-columns:repeat(3,37px);grid-template-rows:repeat(2,37px)}.action{padding:10px}}
</style>
</head>
<body>
<canvas id="game"></canvas>
<div id="hud">
 <div class="stat"><small>PUAN</small><b id="score">0000</b></div><div id="brand">DELUX / DRAGON FLIGHT</div>
 <div class="stat" style="text-align:right"><small>KRİSTALLER</small><b id="crystals">0</b></div>
 <div class="stat" style="text-align:right"><small>CAN</small><b id="health">♥ ♥ ♥</b></div>
</div>
<div id="menu"><div id="card"><h1 id="heading">EJDERHA UÇUŞU</h1>
<p id="description">Ejderhanı gökyüzünde yönlendir. Kristalleri topla, dağların arasından süzül ve uçuş rekorunu kır.</p>
<button id="start">UÇUŞA BAŞLA</button><div id="help">WASD / OK TUŞLARI: HAREKET<br>F veya BOŞLUK: ALEV PATLAMASI<br>MOBİLDE EKRAN DÜĞMELERİNİ KULLAN</div></div></div>
<div id="touch"><div class="pad">
<button data-key="ArrowUp">▲</button><button data-key="ArrowLeft">◀</button><button data-key="ArrowDown">▼</button><button data-key="ArrowRight">▶</button>
</div><div class="actions"><button class="action" data-key="Space">ALEV</button><button class="action" id="pause">DURAKLAT</button></div></div>
<script src="https://cdn.babylonjs.com/babylon.js"></script>
<script>
(function(){
"use strict";
const canvas=document.getElementById("game"),menu=document.getElementById("menu"),start=document.getElementById("start");
const scoreEl=document.getElementById("score"),crystalEl=document.getElementById("crystals"),healthEl=document.getElementById("health");
const heading=document.getElementById("heading"),description=document.getElementById("description");
if(!window.BABYLON){description.textContent="3D motor yüklenemedi. İnternet bağlantını kontrol edip sayfayı yenile.";return;}
const B=window.BABYLON,engine=new B.Engine(canvas,true,{antialias:true,stencil:true});
const scene=new B.Scene(engine);scene.clearColor=new B.Color4(.018,.035,.09,1);scene.fogMode=B.Scene.FOGMODE_EXP2;scene.fogDensity=.0025;scene.fogColor=new B.Color3(.025,.05,.12);
const camera=new B.FollowCamera("flight-camera",new B.Vector3(0,7,-19),scene);camera.radius=20;camera.heightOffset=6;camera.rotationOffset=180;camera.cameraAcceleration=.045;camera.maxCameraSpeed=16;scene.activeCamera=camera;
const hemi=new B.HemisphericLight("sky-light",new B.Vector3(0,1,0),scene);hemi.intensity=.95;
const sun=new B.DirectionalLight("sun",new B.Vector3(-.4,-1,.7),scene);sun.position=new B.Vector3(-15,25,-15);sun.intensity=1.05;
function material(name,color,emission){const m=new B.StandardMaterial(name,scene);m.diffuseColor=B.Color3.FromHexString(color);m.specularColor=new B.Color3(.5,.6,.8);if(emission)m.emissiveColor=B.Color3.FromHexString(emission);return m;}
const scaleMat=material("dragon-scales","#7657d9","#20104a"),bellyMat=material("dragon-belly","#c5a5ff"),wingMat=material("wing-membrane","#b05be8","#351050"),hornMat=material("horns","#d8f3ff","#456a8b"),eyeMat=material("eyes","#fff2a8","#ffe56d"),rockMat=material("storm-rock","#495a79"),crystalMat=material("sky-crystal","#4cf2ff","#20cfff"),landMat=material("distant-land","#15264d"),snowMat=material("snow-peaks","#a9d9ff","#244b70"),castleMat=material("castle-stone","#263d67"),flameMat=material("dragon-flame","#ff8a35","#ff3b18");
const dragon=new B.TransformNode("dragon",scene);dragon.position.set(0,2,0);camera.lockedTarget=dragon;
function sphere(name,parent,pos,size,mat){const m=B.MeshBuilder.CreateSphere(name,{diameter:1,segments:16},scene);m.parent=parent;m.position.set(...pos);m.scaling.set(...size);m.material=mat;return m;}
sphere("body",dragon,[0,0,0],[1.25,.75,2],scaleMat);sphere("belly",dragon,[0,-.29,.28],[.94,.42,1.32],bellyMat);
sphere("neck",dragon,[0,.2,.95],[.55,.58,1.05],scaleMat);sphere("head",dragon,[0,.47,1.55],[.78,.58,.82],scaleMat);sphere("snout",dragon,[0,.25,2.03],[.58,.28,.56],bellyMat);
for(const side of [-1,1]){sphere("eye",dragon,[side*.34,.62,1.88],[.14,.15,.12],eyeMat);const horn=B.MeshBuilder.CreateCylinder("horn",{height:.75,diameterTop:0,diameterBottom:.22,tessellation:8},scene);horn.parent=dragon;horn.position.set(side*.27,.96,1.35);horn.rotation.z=side*-.28;horn.material=hornMat;}
const tail=B.MeshBuilder.CreateCylinder("tail",{height:2.2,diameterTop:.035,diameterBottom:.42,tessellation:10},scene);tail.parent=dragon;tail.position.set(0,-.03,-1.63);tail.rotation.x=Math.PI/2;tail.material=scaleMat;
const wings=[];
for(const side of [-1,1]){const pivot=new B.TransformNode("wing-pivot",scene);pivot.parent=dragon;pivot.position.set(side*.57,.28,-.12);const wing=B.MeshBuilder.CreateDisc("wing",{radius:1.45,tessellation:3,sideOrientation:B.Mesh.DOUBLESIDE},scene);wing.parent=pivot;wing.scaling.set(1.75,1.05,.13);wing.position.x=side*.9;wing.material=wingMat;const bone=B.MeshBuilder.CreateCylinder("wing-bone",{height:2.9,diameter:.065,tessellation:7},scene);bone.parent=pivot;bone.position.set(side*.9,.02,0);bone.rotation.z=side*Math.PI/2;bone.material=hornMat;wings.push({pivot,side});}
const mountains=[];
for(let i=0;i<24;i++){const side=i%2?1:-1,h=12+Math.random()*28;const m=B.MeshBuilder.CreateCylinder("mountain",{height:h,diameterTop:0,diameterBottom:15+Math.random()*12,tessellation:5},scene);m.position.set(side*(19+Math.random()*18),h/2-4,14+Math.random()*120);m.material=i%3?snowMat:landMat;mountains.push(m);}
for(let i=0;i<5;i++){const x=i%2?27:-27,z=28+i*22;const tower=B.MeshBuilder.CreateCylinder("castle-tower",{height:9,diameter:2.4,tessellation:10},scene);tower.position.set(x,3,z);tower.material=castleMat;const roof=B.MeshBuilder.CreateCylinder("castle-roof",{height:3,diameterTop:0,diameterBottom:3,tessellation:8},scene);roof.position.set(x,9,z);roof.material=wingMat;const wall=B.MeshBuilder.CreateBox("castle-wall",{width:8,height:4,depth:3},scene);wall.position.set(x+(i%2?-4:4),1,z);wall.material=castleMat;}
const keys=Object.create(null),objects=[],fireballs=[];let playing=false,score=0,crystals=0,health=3,spawn=0,cooldown=0,elapsed=0,lastShown=-1,pointerDown=false;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function scoreUpdate(){const n=Math.floor(score);scoreEl.textContent=String(n).padStart(4,"0");crystalEl.textContent=String(crystals);healthEl.textContent=("♥ ".repeat(health)).trim()||"0";if(n!==lastShown){lastShown=n;parent.postMessage({channel:"delux-game-lab",type:"score",score:n},"*");}}
function removeObject(i){objects[i].mesh.dispose();objects.splice(i,1);}
function spawnObject(){const isCrystal=Math.random()<.62;let mesh;if(isCrystal){mesh=B.MeshBuilder.CreatePolyhedron("crystal",{type:1,size:.95},scene);mesh.material=crystalMat;}else{mesh=B.MeshBuilder.CreateIcoSphere("rock",{radius:1.2,subdivisions:1},scene);mesh.material=rockMat;mesh.scaling.set(.8+Math.random(),.8+Math.random(),.8+Math.random());}mesh.position.set((Math.random()-.5)*17,.8+Math.random()*8,75+Math.random()*16);objects.push({mesh,isCrystal});}
function shoot(){if(!playing||cooldown>0)return;cooldown=.55;const orb=B.MeshBuilder.CreateSphere("fire-orb",{diameter:.58,segments:10},scene);orb.material=flameMat;orb.position.copyFrom(dragon.position);orb.position.y+=.1;orb.position.z+=2.2;fireballs.push(orb);}
function reset(){score=0;crystals=0;health=3;spawn=0;elapsed=0;cooldown=0;dragon.position.set(0,2,0);dragon.rotation.set(0,0,0);while(objects.length)removeObject(objects.length-1);while(fireballs.length)fireballs.pop().dispose();scoreUpdate();playing=true;menu.style.display="none";}
function pause(){if(!playing)return;playing=false;heading.textContent="UÇUŞ DURAKLATILDI";description.textContent="Hazır olduğunda uçuşuna devam edebilirsin.";start.textContent="DEVAM ET";menu.style.display="grid";}
function finish(){playing=false;heading.textContent="UÇUŞ TAMAMLANDI";description.textContent="Puan: "+Math.floor(score)+" · Kristaller: "+crystals+". Yeniden denemek için hazır ol.";start.textContent="YENİDEN OYNA";menu.style.display="grid";parent.postMessage({channel:"delux-game-lab",type:"gameover",message:"UÇUŞ TAMAMLANDI"},"*");}
start.addEventListener("click",()=>{if(heading.textContent==="UÇUŞ DURAKLATILDI"){playing=true;menu.style.display="none";}else reset();});
document.getElementById("pause").addEventListener("click",pause);
window.DELUX_GAME_CONTROL=function(action){if(action==="pause")pause();else if(action==="resume"){playing=true;menu.style.display="none";}else if(action==="restart")reset();};
window.addEventListener("keydown",e=>{if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "].includes(e.key))e.preventDefault();keys[e.key]=true;if(e.key.toLowerCase()==="f"||e.key===" ")shoot();},{passive:false});
window.addEventListener("keyup",e=>{keys[e.key]=false;});
document.querySelectorAll("[data-key]").forEach(btn=>{const key=btn.getAttribute("data-key");const down=e=>{e.preventDefault();keys[key]=true;if(key==="Space")shoot();};const up=e=>{e.preventDefault();keys[key]=false;};btn.addEventListener("pointerdown",down);btn.addEventListener("pointerup",up);btn.addEventListener("pointercancel",up);btn.addEventListener("pointerleave",up);});
canvas.addEventListener("pointerdown",e=>{pointerDown=true;canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener("pointerup",()=>pointerDown=false);canvas.addEventListener("pointercancel",()=>pointerDown=false);
canvas.addEventListener("pointermove",e=>{if(!pointerDown||!playing)return;const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;dragon.position.x=clamp((x-.5)*22,-10,10);dragon.position.y=clamp((1-y)*11,.7,10);});
scene.onBeforeRenderObservable.add(()=>{const dt=Math.min(engine.getDeltaTime()/1000,.045);if(!playing)return;elapsed+=dt;cooldown=Math.max(0,cooldown-dt);score+=dt*5;const dx=(keys.ArrowRight||keys.d||keys.D?1:0)-(keys.ArrowLeft||keys.a||keys.A?1:0),dy=(keys.ArrowUp||keys.w||keys.W?1:0)-(keys.ArrowDown||keys.s||keys.S?1:0);dragon.position.x=clamp(dragon.position.x+dx*dt*10,-10,10);dragon.position.y=clamp(dragon.position.y+dy*dt*8,.7,10);dragon.rotation.z=B.Scalar.Lerp(dragon.rotation.z,-dx*.2,.12);dragon.rotation.x=B.Scalar.Lerp(dragon.rotation.x,dy*.1,.12);wings.forEach(w=>w.pivot.rotation.z=Math.sin(elapsed*11)*.52*w.side);const speed=18+Math.min(13,score/60);spawn+=dt;if(spawn>1.15){spawn=0;spawnObject();}
for(let i=objects.length-1;i>=0;i--){const o=objects[i];o.mesh.position.z-=speed*dt;o.mesh.rotation.y+=dt*(o.isCrystal?2.4:1.1);o.mesh.rotation.x+=dt*.8;const dx2=o.mesh.position.x-dragon.position.x,dy2=o.mesh.position.y-dragon.position.y,dz=o.mesh.position.z-dragon.position.z;if(Math.abs(dz)<1.65&&Math.hypot(dx2,dy2)<(o.isCrystal?1.8:2.15)){if(o.isCrystal){crystals++;score+=30;}else{health--;score=Math.max(0,score-12);}removeObject(i);if(health<=0){scoreUpdate();finish();return;}continue;}if(o.mesh.position.z<-5){if(!o.isCrystal)score+=7;removeObject(i);}}
for(let i=fireballs.length-1;i>=0;i--){const f=fireballs[i];f.position.z+=dt*48;f.scaling.scaleInPlace(1-dt*.2);if(f.position.z>85){f.dispose();fireballs.splice(i,1);}}
for(const m of mountains){m.position.z-=speed*dt*.18;if(m.position.z< -30)m.position.z=115;}
scoreUpdate();});
engine.runRenderLoop(()=>scene.render());window.addEventListener("resize",()=>engine.resize());scoreUpdate();
})();
</script>
</body>
</html>"""