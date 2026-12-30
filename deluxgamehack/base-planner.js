
(async function bootDeluxBasePlanner(){
  const mount=document.getElementById("basePlannerMount");
  if(!mount)return;
  mount.innerHTML=`
    <div class="bp-shell">
      <div class="bp-topbar">
        <div class="bp-project-name"><span class="bp-project-mark">⌂</span><div><b>DELUX / BASE ARCHITECT</b><small>RUST BUILD SYSTEM · 3M SNAP GRID</small></div></div>
        <div class="bp-top-actions">
          <button class="bp-btn" id="bpNew">＋ Yeni Plan</button>
          <button class="bp-btn" id="bpSample">▦ Örnek Üs</button>
          <button class="bp-btn" id="bpSave">◈ Kaydet</button>
          <button class="bp-btn primary" id="bpExport">↓ JSON Dışa Aktar</button>
        </div>
      </div>
      <section class="bp-generator" aria-label="Tek tıkla Rust üs oluşturucu">
        <div class="bp-generator-head">
          <div class="bp-generator-title">
            <span>DELUX PROCEDURAL BUILD ENGINE / 01</span>
            <b>TEK TIKLA <i>ÜS OLUŞTUR</i></b>
            <small>Boyutunu seç. Motor her çalıştırmada yeni bir yerleşim üretip 3D sahnede parça parça kursun.</small>
          </div>
          <div class="bp-generator-controls">
            <label>ÜS BOYUTU<select id="bpGenSize"><option value="2">2 × 2</option><option value="3" selected>3 × 3</option><option value="4">4 × 4</option><option value="5">5 × 5</option><option value="6">6 × 6</option><option value="7">7 × 7</option><option value="8">8 × 8</option></select></label>
            <label>KAT SAYISI<select id="bpGenFloors"><option value="1">1 Kat</option><option value="2" selected>2 Kat</option><option value="3">3 Kat</option></select></label>
            <label>TASARIM<select id="bpGenStyle"><option value="random" selected>Her seferinde farklı</option><option value="compact">Kompakt</option><option value="courtyard">Avlulu</option><option value="split">Bölmeli</option><option value="tower">Dikey</option></select></label>
            <button class="bp-btn primary bp-generate-btn" id="bpGenerate"><span>✦</span> TEK TIKLA OLUŞTUR</button>
          </div>
        </div>
        <div class="bp-generator-progress">
          <div class="bp-gen-status"><b id="bpGenStatus">SİSTEM HAZIR</b><span id="bpGenCount">0 / 0 PARÇA</span></div>
          <div class="bp-gen-track"><i id="bpGenProgress"></i></div>
          <div class="bp-gen-foot"><span id="bpGenLog">Her çalıştırmada farklı bir üs planı üretilecek.</span><span id="bpGenSeed">SEED: —</span></div>
          <div class="bp-gen-actions">
            <button class="bp-btn" id="bpGenPause" disabled>Ⅱ DURAKLAT</button>
            <button class="bp-btn" id="bpGenStop" disabled>■ DURDUR</button>
            <button class="bp-btn" id="bpGenAgain" disabled>↻ YENİ RASTGELE ÜS</button>
          </div>
        </div>
      </section>
      <div class="bp-main">
        <aside class="bp-left">
          <div class="bp-tool-group">
            <div class="bp-panel-label"><span>YAPI PARÇALARI</span><small>01 / BUILD</small></div>
            <div class="bp-tools" id="bpTools">
              <button class="bp-tool active" data-tool="select"><span class="bp-tool-icon">⌖</span><b>Seç / Düzenle</b><small>V</small></button>
              <button class="bp-tool" data-tool="foundation"><span class="bp-tool-icon">▰</span><b>Kare Temel</b><small>F</small></button>
              <button class="bp-tool" data-tool="triangle"><span class="bp-tool-icon">◢</span><b>Üçgen Temel</b><small>T</small></button>
              <button class="bp-tool" data-tool="wall"><span class="bp-tool-icon">▥</span><b>Duvar</b><small>W</small></button>
              <button class="bp-tool" data-tool="doorway"><span class="bp-tool-icon">↗</span><b>Kapı Açıklığı</b><small>D</small></button>
              <button class="bp-tool" data-tool="window"><span class="bp-tool-icon">▣</span><b>Pencereli Duvar</b><small>N</small></button>
              <button class="bp-tool" data-tool="wallFrame"><span class="bp-tool-icon">▤</span><b>Duvar Çerçevesi</b><small>G</small></button>
              <button class="bp-tool" data-tool="halfWall"><span class="bp-tool-icon">▱</span><b>Yarım Duvar</b><small>H</small></button>
              <button class="bp-tool" data-tool="lowWall"><span class="bp-tool-icon">▱</span><b>Alçak Duvar</b><small>L</small></button>
              <button class="bp-tool" data-tool="floor"><span class="bp-tool-icon">▤</span><b>Kat / Zemin</b><small>C</small></button>
              <button class="bp-tool" data-tool="triangleFloor"><span class="bp-tool-icon">◢</span><b>Üçgen Zemin</b><small>Y</small></button>
              <button class="bp-tool" data-tool="floorFrame"><span class="bp-tool-icon">▧</span><b>Zemin Çerçevesi</b><small>J</small></button>
              <button class="bp-tool" data-tool="roof"><span class="bp-tool-icon">⌂</span><b>Çatı</b><small>R</small></button>
              <button class="bp-tool" data-tool="foundationSteps"><span class="bp-tool-icon">▰</span><b>Temel Basamağı</b><small>B</small></button>
              <button class="bp-tool" data-tool="ramp"><span class="bp-tool-icon">◢</span><b>Rampa</b><small>A</small></button>
              <button class="bp-tool" data-tool="steps"><span class="bp-tool-icon">▥</span><b>Basamak</b><small>P</small></button>
              <button class="bp-tool" data-tool="triangleFloorFrame"><span class="bp-tool-icon">◫</span><b>Üçgen Zemin Çerçevesi</b><small>K</small></button>
              <button class="bp-tool" data-tool="triangleRoof"><span class="bp-tool-icon">⌂</span><b>Üçgen Çatı</b><small>U</small></button>
              <button class="bp-tool" data-tool="stairsL"><span class="bp-tool-icon">↳</span><b>L Merdiven</b><small>1</small></button>
              <button class="bp-tool" data-tool="stairsU"><span class="bp-tool-icon">↕</span><b>U Merdiven</b><small>2</small></button>
              <button class="bp-tool" data-tool="stairsSpiral"><span class="bp-tool-icon">⟳</span><b>Sarmal Merdiven</b><small>3</small></button>
              <button class="bp-tool" data-tool="stairsTriangle"><span class="bp-tool-icon">◢</span><b>Üçgen Sarmal Merdiven</b><small>4</small></button>
              <button class="bp-tool" data-tool="stairs"><span class="bp-tool-icon">▥</span><b>Eski Merdiven</b><small>S</small></button>
            </div>
          </div>
          <div class="bp-tool-group">
            <div class="bp-panel-label"><span>MALZEME SINIFI</span><small>02 / GRADE</small></div>
            <div class="bp-materials" id="bpGrades">
              <button class="bp-grade" data-grade="twig"><i style="background:#9b7148"></i><span>Dal / Twig</span></button>
              <button class="bp-grade" data-grade="wood"><i style="background:#a57849"></i><span>Ahşap</span></button>
              <button class="bp-grade active" data-grade="stone"><i style="background:#92969d"></i><span>Taş</span></button>
              <button class="bp-grade" data-grade="metal"><i style="background:#718694"></i><span>Sac Metal</span></button>
              <button class="bp-grade" data-grade="armored"><i style="background:#4d5969"></i><span>Zırhlı</span></button>
            </div>
          </div>
          <div class="bp-tool-group">
            <div class="bp-panel-label"><span>KAT SEÇİMİ</span><small>03 / LEVEL</small></div>
            <div class="bp-level-control">
              <button id="bpLevelDown" aria-label="Katı azalt">−</button>
              <strong id="bpLevelLabel">ZEMİN KAT</strong>
              <button id="bpLevelUp" aria-label="Katı artır">＋</button>
            </div>
          </div>
        </aside>
        <div class="bp-stage">
          <div id="bp-canvas"></div>
          <div class="bp-stage-top">
            <span class="bp-live-pill"><i></i> 3D SAHNE AKTİF</span>
            <div class="bp-view-actions">
              <button id="bpView3d" title="3D görünüm">3D</button>
              <button id="bpViewTop" title="Üstten görünüm">▦</button>
              <button id="bpResetCamera" title="Kamerayı sıfırla">⟳</button>
            </div>
          </div>
          <div class="bp-toast" id="bpToast"></div>
          <div class="bp-stage-bottom">
            <div class="bp-hint"><b id="bpHintTitle">SEÇİM MODU</b><span id="bpHintText">Bir yapı parçasına dokunarak seç. Boş alana sürükleyerek kamerayı döndür.</span></div>
            <div class="bp-coordinates" id="bpCoordinates">X 0.0 · Z 0.0 · KAT 1</div>
          </div>
        </div>
        <aside class="bp-right">
          <div>
            <div class="bp-panel-label"><span>SEÇİLİ PARÇA</span><small>INSPECTOR</small></div>
            <div class="bp-inspector" id="bpInspector"><div class="bp-inspector-empty"><div class="bp-inspector-icon">⌖</div>Bir parçayı seçerek sınıfını değiştir veya plandan kaldır.</div></div>
            <div class="bp-legend"><span><i class="ok"></i> Yerleştirilebilir</span><span><i class="bad"></i> Uygun değil</span><span><i class="selected"></i> Seçili</span></div>
          </div>
          <div>
            <div class="bp-panel-label"><span>PLAN ÖZETİ</span><small>LIVE CALC</small></div>
            <div class="bp-summary-grid">
              <div class="bp-metric"><small>TOPLAM PARÇA</small><b id="bpPieceCount">0</b></div>
              <div class="bp-metric"><small>YAPI BLOĞU</small><b id="bpBlockCount">0</b></div>
              <div class="bp-metric"><small>KAT SAYISI</small><b id="bpFloorCount">1</b></div>
              <div class="bp-metric"><small>DESTEK DURUMU</small><b id="bpStability" class="pink">—</b></div>
            </div>
            <div class="bp-panel-label"><span>İNŞAAT MALİYETİ</span><small>ESTIMATED</small></div>
            <div class="bp-cost-list" id="bpBuildCost"></div>
            <div class="bp-cost-separator"></div>
            <div class="bp-panel-label"><span>GÜNLÜK UPKEEP</span><small>24 HOURS</small></div>
            <div class="bp-cost-list" id="bpUpkeep"></div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px;color:#968b9c;font-size:8px">
              <label for="bpTeam">TC'de yetkili oyuncu sayısı</label>
              <input id="bpTeam" type="number" min="1" max="100" value="1" style="width:58px;padding:6px;border:1px solid #49364f;border-radius:6px;background:#0b0911;color:#fff;font:800 9px 'DM Mono',monospace">
            </div>
            <p class="bp-estimate-note">Maliyet ve upkeep, varsayılan Rust PC değerleri üzerinden tahmin edilir. Sunucu ayarları ve güncellemeler gerçek değerleri değiştirebilir. Destek kontrolü görsel planlama amaçlı yaklaşık bir kontroldür.</p>
          </div>
        </aside>
      </div>
      <div class="bp-toolbar-bottom">
        <div class="bp-bottom-left">
          <span class="bp-bottom-caption">PLAN ARAÇLARI</span>
          <button class="bp-btn" id="bpUndo">↶ Geri Al</button>
          <button class="bp-btn" id="bpRedo">↷ Yinele</button>
          <button class="bp-btn" id="bpDelete" disabled>⌫ Seçileni Sil</button>
        </div>
        <div class="bp-bottom-right">
          <button class="bp-btn" id="bpImport">↑ JSON İçe Aktar</button>
          <button class="bp-btn" id="bpImage">▧ Görüntü Kaydet</button>
        </div>
      </div>
      <input class="bp-file-input" type="file" id="bpFile" accept=".json,application/json">
    </div>
    <p class="bp-footer-note">Bu planlayıcı bağımsız bir topluluk aracıdır; Facepunch Studios ile bağlantılı değildir. Planlar bu tarayıcıda saklanır. JSON dışa aktarma ile yedek alabilirsin.</p>
  `;
  const $$=(selector,root=mount)=>root.querySelector(selector);
  const moneyInt=value=>new Intl.NumberFormat("tr-TR",{maximumFractionDigits:0}).format(Math.ceil(value||0));
  const TYPES={
    foundation:{name:"Kare Temel",icon:"▰",cost:"full",base:true},
    triangle:{name:"Üçgen Temel",icon:"◢",cost:"triangle",base:true},
    wall:{name:"Duvar",icon:"▥",cost:"full",wall:true},
    doorway:{name:"Kapı Açıklığı",icon:"↗",cost:"opening",wall:true},
    window:{name:"Pencereli Duvar",icon:"▣",cost:"opening",wall:true},
    wallFrame:{name:"Duvar Çerçevesi",icon:"▤",cost:"half",wall:true},
    halfWall:{name:"Yarım Duvar",icon:"▱",cost:"full",wall:true},
    lowWall:{name:"Alçak Duvar",icon:"▱",cost:"half",wall:true},
    floor:{name:"Kat / Zemin",icon:"▤",cost:"half",surface:true},
    triangleFloor:{name:"Üçgen Zemin",icon:"◢",cost:"triangle",surface:true},
    floorFrame:{name:"Zemin Çerçevesi",icon:"▧",cost:"half",surface:true},
    roof:{name:"Kare Çatı",icon:"⌂",cost:"half",surface:true},
    triangleRoof:{name:"Üçgen Çatı",icon:"⌂",cost:"half",surface:true},
    triangleFloorFrame:{name:"Üçgen Zemin Çerçevesi",icon:"◫",cost:"triangle",surface:true},
    foundationSteps:{name:"Temel Basamağı",icon:"▰",cost:"triangle"},
    ramp:{name:"Rampa",icon:"◢",cost:"triangle"},
    steps:{name:"Basamak",icon:"▥",cost:"triangle"},
    stairs:{name:"Eski Merdiven",icon:"▥",cost:"full"},
    stairsL:{name:"L Merdiven",icon:"↳",cost:"full"},
    stairsU:{name:"U Merdiven",icon:"↕",cost:"full"},
    stairsSpiral:{name:"Sarmal Merdiven",icon:"⟳",cost:"full"},
    stairsTriangle:{name:"Üçgen Sarmal Merdiven",icon:"◢",cost:"full"}
  };
  const COSTS={
    full:{twig:50,wood:200,stone:300,metal:200,armored:25},
    half:{twig:25,wood:100,stone:150,metal:100,armored:13},
    opening:{twig:35,wood:140,stone:210,metal:140,armored:18},
    triangle:{twig:13,wood:50,stone:75,metal:50,armored:7}
  };
  const GRADE_INFO={
    twig:{name:"Dal / Twig",resource:"wood",label:"Odun",color:0x9b7148,health:10},
    wood:{name:"Ahşap",resource:"wood",label:"Odun",color:0xa57849,health:250},
    stone:{name:"Taş",resource:"stone",label:"Taş",color:0x92969d,health:500},
    metal:{name:"Sac Metal",resource:"metal",label:"Metal Parçası",color:0x718694,health:1000},
    armored:{name:"Zırhlı",resource:"hqm",label:"Yüksek Kaliteli Metal",color:0x4d5969,health:2000}
  };
  const GRADE_MATERIALS={};
  const GENERATOR_STYLES=["compact","courtyard","split","tower"];
  const RESOURCE_NAMES={wood:"Odun",stone:"Taş",metal:"Metal Parçası",hqm:"Yüksek Kaliteli Metal"};
  const STORAGE_KEY="dgh_rust_base_planner_v1";
  const validTypes=new Set(Object.keys(TYPES));
  let pieces=[],selectedId=null,activeTool="select",activeGrade="stone",activeLevel=0;
  let undoStack=[],redoStack=[],toastTimer=null,topView=false,three=null,controls=null,renderer=null,scene=null,camera=null,raycaster=null,groundPlane=null,ghost=null,ghostMaterial=null,buildingGroup=null,selectedGroup=null;
  let pointerDown=null,currentWorld={x:0,z:0},resizeObserver=null;
  let generationToken=0,generationPaused=false,generationActive=false,generationLastPlan=[];
  const uid=()=> "bp_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,8);
  function loadLocal(){
    try{
      const raw=JSON.parse(localStorage.getItem(STORAGE_KEY)||"null");
      if(raw&&Array.isArray(raw.pieces))pieces=raw.pieces.filter(p=>p&&validTypes.has(p.type)).map(p=>({
        id:String(p.id||uid()),type:p.type,x:Number(p.x)||0,z:Number(p.z)||0,level:Math.max(0,Math.min(8,Number(p.level)||0)),
        side:["N","S","E","W"].includes(p.side)?p.side:undefined,
        cellX:Number.isFinite(Number(p.cellX))?Number(p.cellX):undefined,
        cellZ:Number.isFinite(Number(p.cellZ))?Number(p.cellZ):undefined,
        grade: GRADE_INFO[p.grade]?p.grade:"stone"
      }));
    }catch{pieces=[]}
  }
  function saveLocal(silent=true){
    try{
      localStorage.setItem(STORAGE_KEY,JSON.stringify({version:1,updatedAt:new Date().toISOString(),pieces}));
      if(!silent)showToast("Plan bu tarayıcıya kaydedildi.");
    }catch{showToast("Tarayıcı depolaması kullanılamıyor. JSON olarak dışa aktar.");}
  }
  function showToast(message){
    const node=$$("#bpToast");node.textContent=message;node.classList.add("show");
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove("show"),2100);
  }
  function pushHistory(){
    undoStack.push(JSON.stringify(pieces));if(undoStack.length>60)undoStack.shift();redoStack=[];
    syncHistoryButtons();
  }
  function syncHistoryButtons(){
    $$("#bpUndo").disabled=!undoStack.length;$$("#bpRedo").disabled=!redoStack.length;
  }
  function setTool(tool){
    activeTool=validTypes.has(tool)||tool==="select"?tool:"select";
    mount.querySelectorAll(".bp-tool").forEach(button=>button.classList.toggle("active",button.dataset.tool===activeTool));
    const titles={select:["SEÇİM MODU","Bir parçayı seç. Kamerayı döndürmek için boş alanda sürükle."],foundation:["KARE TEMEL","3 metrelik ızgaraya tıklayarak kare temel yerleştir."],triangle:["ÜÇGEN TEMEL","Izgarada boş bir hücre seçerek üçgen temel yerleştir."],wall:["DUVAR","Bir temel hücresinin kenarına dokun; duvar o kenara oturur."],doorway:["KAPI AÇIKLIĞI","Destekli bir hücrenin kenarına dokun."],window:["PENCERELİ DUVAR","Destekli bir hücrenin kenarına dokun."],wallFrame:["DUVAR ÇERÇEVESİ","Destekli bir hücrenin kenarına dokun."],halfWall:["YARIM DUVAR","Destekli bir hücrenin kenarına dokun."],lowWall:["ALÇAK DUVAR","Destekli bir hücrenin kenarına dokun."],floor:["KAT / ZEMİN","En az iki destek duvarı olan hücrenin üstüne zemin yerleştir."],triangleFloor:["ÜÇGEN ZEMİN","Destekli hücrenin üstüne üçgen zemin yerleştir."],floorFrame:["ZEMİN ÇERÇEVESİ","Destekli hücrenin üstüne zemin çerçevesi yerleştir."],triangleFloorFrame:["ÜÇGEN ZEMİN ÇERÇEVESİ","Destekli hücrenin üstüne üçgen çerçeveyi yerleştir."],roof:["KARE ÇATI","Destekli hücrenin üst yüzeyine çatı yerleştir."],triangleRoof:["ÜÇGEN ÇATI","Üçgen destek alanının üzerine çatı yerleştir."],foundationSteps:["TEMEL BASAMAĞI","Bir temel kenarına basamak yerleştir."],ramp:["RAMPA","Destekli temel veya zemin kenarına rampa yerleştir."],steps:["BASAMAK","Temel veya zemine yarım kat basamak yerleştir."],stairs:["ESKİ MERDİVEN","Destekli bir hücreye merdiven yerleştir."],stairsL:["L MERDİVEN","Destekli bir hücreye L merdiven yerleştir."],stairsU:["U MERDİVEN","Destekli bir hücreye U merdiven yerleştir."],stairsSpiral:["SARMAL MERDİVEN","Destekli bir hücreye sarmal merdiven yerleştir."],stairsTriangle:["ÜÇGEN SARMAL MERDİVEN","Destekli hücreye üçgen sarmal merdiven yerleştir."]};
    $$("#bpHintTitle").textContent=titles[activeTool][0];$$("#bpHintText").textContent=titles[activeTool][1];
    updateGhostVisibility();
  }
  function setLevel(level){
    activeLevel=Math.max(0,Math.min(8,Number(level)||0));
    $$("#bpLevelLabel").textContent=activeLevel===0?"ZEMİN KAT":(activeLevel+1)+". KAT";
    $$("#bpCoordinates").textContent="X "+currentWorld.x.toFixed(1)+" · Z "+currentWorld.z.toFixed(1)+" · KAT "+(activeLevel+1);
    updateSummary();
  }
  function costKey(type){return TYPES[type]?.cost||"full"}
  function resourceCosts(piece,includeTwig=true){
    const base=COSTS[costKey(piece.type)]||COSTS.full;
    const result={wood:0,stone:0,metal:0,hqm:0};
    if(includeTwig||piece.grade==="twig")result.wood+=base.twig;
    if(piece.grade!=="twig")result[GRADE_INFO[piece.grade].resource]+=base[piece.grade];
    return result;
  }
  function upkeepCosts(){
    const blocks=pieces.length;
    const daily={wood:0,stone:0,metal:0,hqm:0};
    if(!blocks)return {daily,rate:0,group:1,blocks:0};
    const tiered=Math.min(blocks,15)*.10+Math.min(Math.max(blocks-15,0),50)*.15+Math.min(Math.max(blocks-65,0),125)*.20+Math.max(blocks-190,0)*.333;
    const rate=tiered/blocks;
    const players=Math.max(1,Math.min(30,Number($$("#bpTeam").value)||1));
    const extra=Math.min(3,(Math.max(0,Math.min(players,10)-4)*.02)+(Math.max(0,players-10)*.04));
    const group=1+extra;
    pieces.forEach(piece=>{
      const current=resourceCosts(piece,false);
      Object.keys(daily).forEach(key=>daily[key]+=current[key]*rate*group);
    });
    Object.keys(daily).forEach(key=>daily[key]=Math.ceil(daily[key]));
    return {daily,rate,group,blocks};
  }
  function buildCosts(){
    const totals={wood:0,stone:0,metal:0,hqm:0};
    pieces.forEach(piece=>{
      const current=resourceCosts(piece,true);
      Object.keys(totals).forEach(key=>totals[key]+=current[key]);
    });
    return totals;
  }
  function wallBelongsToCell(wall,x,z){
    if(wall.cellX===x&&wall.cellZ===z)return true;
    if(wall.side==="N")return wall.cellX===x&&wall.cellZ-3===z;
    if(wall.side==="S")return wall.cellX===x&&wall.cellZ+3===z;
    if(wall.side==="E")return wall.cellX+3===x&&wall.cellZ===z;
    if(wall.side==="W")return wall.cellX-3===x&&wall.cellZ===z;
    return false;
  }
  function countWalls(x,z,level){
    return pieces.filter(p=>TYPES[p.type]?.wall&&p.level===level&&wallBelongsToCell(p,x,z)).length;
  }
  function hasSupport(x,z,level){
    if(level===0)return pieces.some(p=>TYPES[p.type]?.base&&p.x===x&&p.z===z);
    return pieces.some(p=>TYPES[p.type]?.surface&&p.level===level-1&&p.x===x&&p.z===z);
  }
  function edgeForPoint(x,z,cx,cz){
    const dx=x-cx,dz=z-cz;
    if(Math.abs(dx)>Math.abs(dz))return dx>=0?"E":"W";
    return dz>=0?"S":"N";
  }
  function edgePosition(cx,cz,side){
    if(side==="N")return {x:cx,z:cz-1.5,rotation:0};
    if(side==="S")return {x:cx,z:cz+1.5,rotation:0};
    if(side==="E")return {x:cx+1.5,z:cz,rotation:Math.PI/2};
    return {x:cx-1.5,z:cz,rotation:Math.PI/2};
  }
  function getPlacement(world){
    if(!world)return null;
    const cx=Math.round(world.x/3)*3,cz=Math.round(world.z/3)*3;
    const d={type:activeTool,x:cx,z:cz,level:activeLevel,grade:activeGrade,valid:true,reason:"Uygun yerleşim"};
    if(activeTool==="select")return null;
    if(activeTool==="foundation"||activeTool==="triangle"){
      d.level=0;
      if(pieces.some(p=>TYPES[p.type]?.base&&p.x===cx&&p.z===cz)){d.valid=false;d.reason="Bu hücrede zaten temel var."}
      return d;
    }
    if(TYPES[activeTool]?.wall){
      if(!hasSupport(cx,cz,activeLevel)){d.valid=false;d.reason="Bu katta destekli temel veya zemin yok.";return d}
      d.side=edgeForPoint(world.x,world.z,cx,cz);
      const edge=edgePosition(cx,cz,d.side);
      d.rotation=edge.rotation;d.cellX=cx;d.cellZ=cz;
      const duplicate=pieces.some(p=>{
        if(!TYPES[p.type]?.wall||p.level!==activeLevel)return false;
        const old=edgePosition(p.cellX,p.cellZ,p.side);
        return Math.abs(old.x-edge.x)<.01&&Math.abs(old.z-edge.z)<.01;
      });
      if(duplicate){d.valid=false;d.reason="Bu kenarda zaten bir duvar var."}
      return d;
    }
    if(TYPES[activeTool]?.surface){
      const supported=hasSupport(cx,cz,activeLevel)||countWalls(cx,cz,activeLevel)>=2;
      if(!supported){d.valid=false;d.reason="Bu yüzey için altında temel veya destekli kat bulunmalı."}
      if(pieces.some(p=>TYPES[p.type]?.surface&&p.level===activeLevel&&p.x===cx&&p.z===cz)){d.valid=false;d.reason="Bu hücrede bu katın üst yüzeyi zaten var."}
      return d;
    }
    const placeableOnSupport=["stairs","stairsL","stairsU","stairsSpiral","stairsTriangle","ramp","steps","foundationSteps"];
    if(placeableOnSupport.includes(activeTool)){
      if(!hasSupport(cx,cz,activeLevel)){d.valid=false;d.reason="Bu parça için altında temel veya destekli zemin bulunmalı."}
      if(pieces.some(p=>placeableOnSupport.includes(p.type)&&p.level===activeLevel&&p.x===cx&&p.z===cz)){d.valid=false;d.reason="Bu hücrede zaten bir merdiven veya bağlantı parçası var."}
      return d;
    }
    return d;
  }
  function addPiece(descriptor){
    if(!descriptor?.valid){showToast(descriptor?.reason||"Bu konuma parça yerleştirilemez.");return}
    pushHistory();
    const piece={id:uid(),type:descriptor.type,x:descriptor.x,z:descriptor.z,level:descriptor.level,grade:descriptor.grade};
    if(descriptor.side){piece.side=descriptor.side;piece.cellX=descriptor.cellX;piece.cellZ=descriptor.cellZ;}
    pieces.push(piece);selectedId=piece.id;renderPieces();updateSummary();renderInspector();saveLocal();showToast(TYPES[piece.type].name+" yerleştirildi.");
  }
  function removeSelected(){
    if(!selectedId)return;
    pushHistory();pieces=pieces.filter(p=>p.id!==selectedId);selectedId=null;renderPieces();updateSummary();renderInspector();saveLocal();showToast("Seçili parça plandan kaldırıldı.");
  }
  function upgradeSelected(){
    const piece=pieces.find(p=>p.id===selectedId);if(!piece)return;
    if(piece.grade===activeGrade){showToast("Parça zaten bu malzeme sınıfında.");return}
    pushHistory();piece.grade=activeGrade;renderPieces();updateSummary();renderInspector();saveLocal();showToast("Seçili parçanın sınıfı güncellendi.");
  }
  function selectPiece(id){
    selectedId=id||null;renderPieces();renderInspector();
    $$("#bpDelete").disabled=!selectedId;
  }
  function renderInspector(){
    const host=$$("#bpInspector"),piece=pieces.find(p=>p.id===selectedId);
    $$("#bpDelete").disabled=!piece;
    if(!piece){host.innerHTML='<div class="bp-inspector-empty"><div class="bp-inspector-icon">⌖</div>Bir parçayı seçerek sınıfını değiştir veya plandan kaldır.</div>';return}
    const meta=TYPES[piece.type],grade=GRADE_INFO[piece.grade],cost=resourceCosts(piece,true);
    host.innerHTML="";
    const icon=document.createElement("div");icon.className="bp-inspector-icon";icon.textContent=meta.icon;
    const title=document.createElement("h4");title.textContent=meta.name;
    const detail=document.createElement("small");detail.textContent=grade.name+" · "+grade.health.toLocaleString("tr-TR")+" HP · "+(piece.level+1)+". kat";
    const costLine=document.createElement("div");costLine.className="bp-cost-list";
    Object.entries(cost).filter(([,v])=>v>0).forEach(([key,value])=>{const row=document.createElement("div");row.className="bp-cost-row";const left=document.createElement("span");left.textContent=RESOURCE_NAMES[key];const right=document.createElement("b");right.textContent=moneyInt(value);row.append(left,right);costLine.append(row)});
    const actions=document.createElement("div");actions.className="bp-inspector-actions";
    const upgrade=document.createElement("button");upgrade.textContent="SINIFI UYGULA";upgrade.onclick=upgradeSelected;
    const del=document.createElement("button");del.className="danger";del.textContent="PARÇAYI SİL";del.onclick=removeSelected;
    actions.append(upgrade,del);host.append(icon,title,detail,costLine,actions);
  }
  function stabilityInfo(){
    const unsupported=pieces.filter(piece=>{
      if(TYPES[piece.type]?.base)return false;
      if(TYPES[piece.type]?.wall)return !hasSupport(piece.cellX,piece.cellZ,piece.level);
      if(["stairs","stairsL","stairsU","stairsSpiral","stairsTriangle","ramp","steps","foundationSteps"].includes(piece.type))return !hasSupport(piece.x,piece.z,piece.level);
      if(TYPES[piece.type]?.surface)return !hasSupport(piece.x,piece.z,piece.level)&&countWalls(piece.x,piece.z,piece.level)<2;
      return false;
    }).length;
    const score=pieces.length?Math.round(100*(pieces.length-unsupported)/pieces.length):100;
    return {unsupported,score};
  }
  function updateSummary(){
    const stats=stabilityInfo(),costs=buildCosts(),upkeep=upkeepCosts();
    $$("#bpPieceCount").textContent=pieces.length;$$("#bpBlockCount").textContent=pieces.length;
    $$("#bpFloorCount").textContent=Math.max(1,...pieces.map(p=>p.level+1));
    const stable=$$("#bpStability");stable.textContent=pieces.length?stats.score+"%":"—";stable.style.color=stats.unsupported?"#ff7896":"#65e0c4";
    const costHost=$$("#bpBuildCost");costHost.innerHTML="";
    const buildRows=Object.entries(costs).filter(([,value])=>value>0);
    if(!buildRows.length)costHost.innerHTML='<div class="bp-start-state"><b>Plan boş</b>Bir temel ekleyerek kaynak hesabını başlat.</div>';
    buildRows.forEach(([key,value])=>addCostRow(costHost,RESOURCE_NAMES[key],value));
    const upkeepHost=$$("#bpUpkeep");upkeepHost.innerHTML="";
    const upkeepRows=Object.entries(upkeep.daily).filter(([,value])=>value>0);
    if(!upkeepRows.length)upkeepHost.innerHTML='<div class="bp-cost-row"><span>Günlük maliyet</span><b>—</b></div>';
    upkeepRows.forEach(([key,value])=>addCostRow(upkeepHost,RESOURCE_NAMES[key],value));
    const rate=upkeep.blocks?Math.round(upkeep.rate*1000)/10:0;
    const row=document.createElement("div");row.className="bp-cost-row";row.innerHTML="<span>Ortalama oran · grup çarpanı</span><b>%"+rate+" · ×"+upkeep.group.toFixed(2)+"</b>";upkeepHost.append(row);
  }
  function addCostRow(host,label,value){
    const row=document.createElement("div");row.className="bp-cost-row";
    const left=document.createElement("span");left.textContent=label;const right=document.createElement("b");right.textContent=moneyInt(value);
    row.append(left,right);host.append(row);
  }
  function syncUI(){updateSummary();renderInspector();syncHistoryButtons();setLevel(activeLevel);}
  function undo(){
    if(!undoStack.length)return;redoStack.push(JSON.stringify(pieces));pieces=JSON.parse(undoStack.pop());selectedId=null;renderPieces();syncUI();saveLocal();
  }
  function redo(){
    if(!redoStack.length)return;undoStack.push(JSON.stringify(pieces));pieces=JSON.parse(redoStack.pop());selectedId=null;renderPieces();syncUI();saveLocal();
  }
  function makeStarter(){
    pushHistory();pieces=[];selectedId=null;
    const cells=[[-3,-3],[0,-3],[-3,0],[0,0]],occupied=new Set();
    cells.forEach(([x,z])=>pieces.push({id:uid(),type:"foundation",x,z,level:0,grade:"stone"}));
    cells.forEach(([x,z])=>{
      ["N","S","E","W"].forEach(side=>{
        const pos=edgePosition(x,z,side),key=pos.x.toFixed(2)+"|"+pos.z.toFixed(2)+"|"+pos.rotation.toFixed(2);
        if(occupied.has(key))return;occupied.add(key);
        const front=side==="S"&&z===0&&x===0;
        pieces.push({id:uid(),type:front?"doorway":"wall",x,z,cellX:x,cellZ:z,side,level:0,grade:"stone"});
      });
    });
    cells.forEach(([x,z])=>pieces.push({id:uid(),type:"floor",x,z,level:0,grade:"stone"}));
    renderPieces();syncUI();saveLocal();setTool("select");showToast("2×2 örnek plan oluşturuldu. Parçaları seçip değiştirebilirsin.");
  }
  function download(name,data,type){
    const blob=new Blob([data],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download=name;document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
  }
  function exportPlan(){
    const data={app:"DELUX BASE ARCHITECT",version:1,game:"Rust",grid:3,updatedAt:new Date().toISOString(),pieces};
    download("delux-rust-base-plan.json",JSON.stringify(data,null,2),"application/json");showToast("Plan JSON dosyası indirildi.");
  }
  async function importPlan(file){
    try{
      const parsed=JSON.parse(await file.text()),incoming=Array.isArray(parsed)?parsed:parsed.pieces;
      if(!Array.isArray(incoming)||incoming.length>2000)throw new Error("Plan dosyası biçimi geçersiz veya çok büyük.");
      const clean=incoming.filter(p=>p&&validTypes.has(p.type)).map(p=>{
        const item={id:uid(),type:p.type,x:Number(p.x)||0,z:Number(p.z)||0,level:Math.max(0,Math.min(8,Number(p.level)||0)),grade:GRADE_INFO[p.grade]?p.grade:"stone"};
        if(["N","S","E","W"].includes(p.side)){item.side=p.side;item.cellX=Number(p.cellX)||0;item.cellZ=Number(p.cellZ)||0;}
        return item;
      });
      if(!clean.length)throw new Error("Dosyada içe aktarılabilir yapı parçası bulunamadı.");
      pushHistory();pieces=clean;selectedId=null;renderPieces();syncUI();saveLocal();showToast(clean.length+" parça içe aktarıldı.");
    }catch(error){showToast(error.message||"JSON dosyası okunamadı.");}
  }
  function setCameraTop(enabled){
    if(!camera||!controls)return;
    if(enabled){topView=true;const target=controls.target;const distance=Math.max(14,camera.position.distanceTo(target));camera.position.set(target.x,target.y+distance,target.z+.001);camera.up.set(0,0,-1);}
    else{topView=false;const target=controls.target;camera.up.set(0,1,0);camera.position.set(target.x+14,target.y+13,target.z+17);}
    camera.lookAt(controls.target);controls.update();
  }
  function focusCamera(){
    if(!pieces.length){controls.target.set(0,0,0);camera.position.set(15,13,17);controls.update();return}
    const xs=pieces.map(p=>p.x),zs=pieces.map(p=>p.z),cx=(Math.min(...xs)+Math.max(...xs))/2,cz=(Math.min(...zs)+Math.max(...zs))/2;
    const height=Math.max(0,...pieces.map(p=>(p.level+1)*3));controls.target.set(cx,height*.4,cz);
    const span=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs));
    camera.position.set(cx+Math.max(13,span+9),height+13+Math.max(0,pieces.length/4),cz+Math.max(14,span+12));controls.update();
  }
  function createScene(THREE,OrbitControls){
    three=THREE;const host=$$("#bp-canvas");
    scene=new THREE.Scene();scene.background=new THREE.Color(0x0b0e18);scene.fog=new THREE.Fog(0x0b0e18,35,110);
    camera=new THREE.PerspectiveCamera(48,1,.1,240);camera.position.set(14,13,17);
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;host.append(renderer.domElement);
    controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.06;controls.maxPolarAngle=Math.PI*.48;controls.minDistance=5;controls.maxDistance=90;controls.target.set(0,0,0);
    scene.add(new THREE.HemisphereLight(0xb9d6ff,0x17131a,2.1));
    const key=new THREE.DirectionalLight(0xffe1c3,3.1);key.position.set(15,24,12);key.castShadow=true;key.shadow.mapSize.set(2048,2048);key.shadow.camera.left=-35;key.shadow.camera.right=35;key.shadow.camera.top=35;key.shadow.camera.bottom=-35;scene.add(key);
    const rim=new THREE.DirectionalLight(0x6b8dff,1.2);rim.position.set(-15,11,-12);scene.add(rim);
    const groundMaterial=new THREE.MeshStandardMaterial({color:0x121724,roughness:.92,metalness:.05});
    const groundPlane=new THREE.Mesh(new THREE.PlaneGeometry(220,220),groundMaterial);groundPlane.rotation.x=-Math.PI/2;groundPlane.position.y=-.22;groundPlane.receiveShadow=true;scene.add(groundPlane);
    const grid=new THREE.GridHelper(90,30,0x3b566c,0x263345);grid.position.y=-.205;grid.material.transparent=true;grid.material.opacity=.33;scene.add(grid);
    const ring=new THREE.Mesh(new THREE.RingGeometry(28.9,29,128),new THREE.MeshBasicMaterial({color:0x263d5b,transparent:true,opacity:.45,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=-.19;scene.add(ring);
    buildingGroup=new THREE.Group();scene.add(buildingGroup);ghost=new THREE.Group();ghost.visible=false;scene.add(ghost);
    ghostMaterial=new THREE.MeshStandardMaterial({color:0x38d9ee,transparent:true,opacity:.35,wireframe:true,depthWrite:false});
    selectedGroup=new THREE.Group();scene.add(selectedGroup);raycaster=new THREE.Raycaster();
    const pointer=new THREE.Vector2();
    function toGround(event){
      const rect=renderer.domElement.getBoundingClientRect();pointer.x=((event.clientX-rect.left)/rect.width)*2-1;pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
      raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObject(groundPlane,false)[0];return hit?{x:hit.point.x,z:hit.point.z}:null;
    }
    renderer.domElement.addEventListener("pointermove",event=>{
      const world=toGround(event);if(!world)return;currentWorld=world;
      $$("#bpCoordinates").textContent="X "+world.x.toFixed(1)+" · Z "+world.z.toFixed(1)+" · KAT "+(activeLevel+1);
      showGhost(getPlacement(world));
    });
    renderer.domElement.addEventListener("pointerdown",event=>{pointerDown={x:event.clientX,y:event.clientY,id:event.pointerId};});
    renderer.domElement.addEventListener("pointerup",event=>{
      if(!pointerDown||pointerDown.id!==event.pointerId)return;
      const moved=Math.hypot(event.clientX-pointerDown.x,event.clientY-pointerDown.y);pointerDown=null;if(moved>5)return;
      const world=toGround(event);if(!world)return;currentWorld=world;
      if(activeTool==="select"){
        const rect=renderer.domElement.getBoundingClientRect();pointer.x=((event.clientX-rect.left)/rect.width)*2-1;pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
        raycaster.setFromCamera(pointer,camera);const hits=raycaster.intersectObjects(buildingGroup.children,true);const hit=hits.find(item=>item.object.userData.pieceId);
        selectPiece(hit?hit.object.userData.pieceId:null);
      }else{
        const d=getPlacement(world);if(d?.valid)addPiece(d);else showToast(d?.reason||"Bu konuma parça yerleştirilemez.");
      }
    });
    renderer.domElement.addEventListener("pointerleave",()=>{if(ghost)ghost.visible=false;});
    const resize=()=>{const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);};
    resizeObserver=new ResizeObserver(resize);resizeObserver.observe(host);resize();
    function animate(){requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);}
    animate();renderPieces();syncUI();
  }
  function materialFor(grade){
    const colors={twig:0x9b7148,wood:0xa57849,stone:0x92969d,metal:0x718694,armored:0x4d5969};
    return new three.MeshStandardMaterial({color:colors[grade]||colors.stone,roughness:grade==="metal"?.5:.88,metalness:grade==="metal"?.62:grade==="armored"?.78:.05});
  }
  function addBox(group,w,h,d,material,x,y,z,rotation=0,id=null){
    const mesh=new three.Mesh(new three.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.rotation.y=rotation;
    mesh.castShadow=true;mesh.receiveShadow=true;if(id)mesh.userData.pieceId=id;group.add(mesh);return mesh;
  }
  function makeTriangleGeometry(){
    const shape=new three.Shape();shape.moveTo(-1.5,-.866);shape.lineTo(1.5,-.866);shape.lineTo(0,1.732);shape.closePath();
    const geo=new three.ExtrudeGeometry(shape,{depth:.35,bevelEnabled:false,steps:1});geo.rotateX(-Math.PI/2);return geo;
  }
  function makePieceGroup(piece){
    const group=new three.Group(),mat=materialFor(piece.grade),id=piece.id,baseY=piece.level*3;
    const add=(w,h,d,x,y,z)=>addBox(group,w,h,d,mat,x,y,z,0,id);
    if(piece.type==="foundation"){
      add(3,.35,3,piece.x,.175,piece.z);
      const trim=new three.MeshStandardMaterial({color:piece.grade==="metal"?0x35414c:piece.grade==="stone"?0x626a73:0x513b2b,roughness:.9});
      addBox(group,2.9,.07,.08,trim,piece.x,.31,piece.z-1.43,0,id);addBox(group,2.9,.07,.08,trim,piece.x,.31,piece.z+1.43,0,id);
    }else if(piece.type==="triangle"){
      const mesh=new three.Mesh(makeTriangleGeometry(),mat);mesh.position.set(piece.x,0,piece.z);mesh.userData.pieceId=id;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
    }else if(TYPES[piece.type]?.wall){
      const edge=edgePosition(piece.cellX,piece.cellZ,piece.side||"N");group.position.set(edge.x,baseY,edge.z);group.rotation.y=edge.rotation;
      const h=piece.type==="halfWall"?1.5:piece.type==="lowWall"?.7:3;
      if(piece.type==="doorway"){
        add(.2,h-.2,.18,-1.38,h/2,0);add(.2,h-.2,.18,1.38,h/2,0);add(3,.35,.18,0,h-.175,0);add(3,.12,.18,0,.06,0);
      }else if(piece.type==="window"){
        add(.2,3,.18,-1.4,1.5,0);add(.2,3,.18,1.4,1.5,0);add(3,.85,.18,0,.425,0);add(3,.85,.18,0,2.575,0);
      }else if(piece.type==="wallFrame"){
        add(.18,3,.18,-1.4,1.5,0);add(.18,3,.18,1.4,1.5,0);add(3,.18,.18,0,2.91,0);add(3,.14,.18,0,.07,0);
      }else{
        add(3,h,.18,0,h/2,0);
        const trim=new three.MeshStandardMaterial({color:piece.grade==="metal"?0x35414c:piece.grade==="stone"?0x626a73:0x513b2b,roughness:.9});
        addBox(group,.11,h,.22,trim,-1.42,h/2,0,0,id);addBox(group,.11,h,.22,trim,1.42,h/2,0,0,id);
      }
    }else if(piece.type==="floor"||piece.type==="roof"||piece.type==="floorFrame"||piece.type==="triangleFloor"){
      const y=(piece.level+1)*3-.1;
      if(piece.type==="triangleFloor"){
        const tri=new three.Mesh(makeTriangleGeometry(),mat);tri.position.set(piece.x,y,piece.z);tri.userData.pieceId=id;tri.castShadow=true;tri.receiveShadow=true;group.add(tri);
      }else if(piece.type==="floorFrame"){
        addBox(group,3,.13,.16,mat,piece.x,y,piece.z-1.42,0,id);addBox(group,3,.13,.16,mat,piece.x,y,piece.z+1.42,0,id);
        addBox(group,.16,.13,2.84,mat,piece.x-1.42,y,piece.z,0,id);addBox(group,.16,.13,2.84,mat,piece.x+1.42,y,piece.z,0,id);
      }else add(3,.2,3,piece.x,y,piece.z);
      if(piece.type==="roof"){
        const trim=new three.MeshStandardMaterial({color:0x4b515e,metalness:.3,roughness:.7});
        for(let i=-1;i<=1;i++)addBox(group,2.95,.025,.025,trim,piece.x,y+.115,piece.z+i*.95,0,id);
      }
    }else if(piece.type==="stairs"){
      for(let i=0;i<6;i++)add(2.3,.22,.62,piece.x,baseY+.25+i*.42,piece.z+1.1-i*.42);
    }
    group.userData.pieceId=id;return group;
  }
  function renderPieces(){
    if(!three||!buildingGroup)return;
    while(buildingGroup.children.length){const child=buildingGroup.children[0];buildingGroup.remove(child);child.traverse(node=>{if(node.geometry)node.geometry.dispose();});}
    pieces.forEach(piece=>buildingGroup.add(makePieceGroup(piece)));
    while(selectedGroup.children.length){const child=selectedGroup.children[0];selectedGroup.remove(child);if(child.geometry)child.geometry.dispose();}
    const selected=pieces.find(p=>p.id===selectedId);
    if(selected){
      const outline=makePieceGroup(selected);
      outline.traverse(node=>{
        if(node.isMesh){const edges=new three.LineSegments(new three.EdgesGeometry(node.geometry),new three.LineBasicMaterial({color:0x51dfff,transparent:true,opacity:.95}));edges.position.copy(node.position);edges.rotation.copy(node.rotation);selectedGroup.add(edges);}
      });
      selectedGroup.position.copy(outline.position);selectedGroup.rotation.copy(outline.rotation);
    }
  }
  function makeGhost(desc){
    while(ghost.children.length){const child=ghost.children[0];ghost.remove(child);if(child.geometry)child.geometry.dispose();}
    if(!desc)return;
    let width=3,height=.35,depth=3,y=.18,x=desc.x,z=desc.z,rotation=0;
    if(TYPES[desc.type]?.wall){
      const edge=edgePosition(desc.cellX,desc.cellZ,desc.side);x=edge.x;z=edge.z;rotation=edge.rotation;
      height=desc.type==="halfWall"?1.5:desc.type==="lowWall"?.7:3;y=desc.level*3+height/2;depth=.18;
    }else if(TYPES[desc.type]?.surface){height=.2;depth=3;y=(desc.level+1)*3-.1;}
    else if(desc.type==="stairs"){height=1.6;y=desc.level*3+.8;}
    const geo=new three.BoxGeometry(width,height,depth),mesh=new three.Mesh(geo,ghostMaterial);
    mesh.position.set(x,y,z);mesh.rotation.y=rotation;ghost.add(mesh);
  }
  function showGhost(desc){
    if(!ghost||activeTool==="select"){if(ghost)ghost.visible=false;return;}
    makeGhost(desc);ghost.visible=true;ghostMaterial.color.setHex(desc?.valid?0x35dce8:0xff416c);
  }
  function updateGhostVisibility(){if(activeTool==="select"&&ghost)ghost.visible=false;}
  function keyboard(event){
    const tag=(event.target?.tagName||"").toLowerCase();if(["input","textarea","select"].includes(tag))return;
    if(event.ctrlKey&&event.key.toLowerCase()==="z"){event.preventDefault();event.shiftKey?redo():undo();return}
    if(event.key==="Delete"||event.key==="Backspace"){removeSelected();return}
    if(event.key==="Escape"){selectPiece(null);setTool("select");return}
    const map={v:"select",f:"foundation",t:"triangle",w:"wall",d:"doorway",n:"window",g:"wallFrame",h:"halfWall",l:"lowWall",c:"floor",y:"triangleFloor",j:"floorFrame",r:"roof",u:"triangleRoof",s:"stairs",b:"foundationSteps",a:"ramp",p:"steps",k:"triangleFloorFrame",1:"stairsL",2:"stairsU",3:"stairsSpiral",4:"stairsTriangle"};
    const next=map[event.key.toLowerCase()];if(next)setTool(next);
  }
  mount.querySelectorAll(".bp-tool").forEach(button=>button.addEventListener("click",()=>setTool(button.dataset.tool)));
  mount.querySelectorAll(".bp-grade").forEach(button=>button.addEventListener("click",()=>{
    activeGrade=button.dataset.grade;mount.querySelectorAll(".bp-grade").forEach(node=>node.classList.toggle("active",node===button));
    showToast(GRADE_INFO[activeGrade].name+" seçildi. Yeni parçalar bu sınıfta eklenecek.");
  }));
  $$("#bpLevelDown").addEventListener("click",()=>setLevel(activeLevel-1));
  $$("#bpLevelUp").addEventListener("click",()=>setLevel(activeLevel+1));
  $$("#bpTeam").addEventListener("input",updateSummary);
  $$("#bpUndo").addEventListener("click",undo);$$("#bpRedo").addEventListener("click",redo);$$("#bpDelete").addEventListener("click",removeSelected);
  $$("#bpNew").addEventListener("click",()=>{if(!pieces.length)return;pushHistory();pieces=[];selectedId=null;renderPieces();syncUI();saveLocal();showToast("Boş plan oluşturuldu.");});
  $$("#bpSample").addEventListener("click",makeStarter);
  $$("#bpSave").addEventListener("click",()=>saveLocal(false));
  $$("#bpExport").addEventListener("click",exportPlan);
  $$("#bpImport").addEventListener("click",()=>$$('#bpFile').click());
  $$("#bpFile").addEventListener("change",event=>{const file=event.target.files?.[0];if(file)importPlan(file);event.target.value="";});
  $$("#bpImage").addEventListener("click",()=>{if(!renderer)return;const url=renderer.domElement.toDataURL("image/png");const a=document.createElement("a");a.href=url;a.download="delux-base-plan.png";a.click();showToast("3D görünüm PNG olarak kaydedildi.");});
  $$("#bpView3d").addEventListener("click",()=>setCameraTop(false));
  $$("#bpViewTop").addEventListener("click",()=>setCameraTop(true));
  $$("#bpResetCamera").addEventListener("click",()=>{setCameraTop(false);focusCamera();});
  window.addEventListener("keydown",keyboard);
  loadLocal();syncHistoryButtons();renderInspector();updateSummary();
  try{
    const THREE=await import("three");
    const {OrbitControls}=await import("three/addons/controls/OrbitControls.js");
    createScene(THREE,OrbitControls);
    if(pieces.length)focusCamera();
  }catch(error){
    console.error("Delux Base Planner 3D engine failed:",error);
    $$("#bp-canvas").innerHTML='<div style="position:absolute;inset:0;display:grid;place-items:center;padding:24px;text-align:center;color:#f6b0c2;font-size:12px">3D motoru yüklenemedi. İnternet bağlantını kontrol edip sayfayı yenile.</div>';
    showToast("3D kütüphanesine bağlanılamadı.");
  }
})();
