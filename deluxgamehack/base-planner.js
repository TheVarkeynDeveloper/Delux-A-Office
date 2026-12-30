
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
              <button class="bp-tool" data-tool="ramp"><span class="bp-tool-icon">◢</span><b>Rampa</b><small>A</small></button>
              <button class="bp-tool" data-tool="steps"><span class="bp-tool-icon">▥</span><b>Basamak</b><small>P</small></button>
              <button class="bp-tool" data-tool="triangleFloorFrame"><span class="bp-tool-icon">◫</span><b>Üçgen Zemin Çerçevesi</b><small>K</small></button>
              <button class="bp-tool" data-tool="triangleRoof"><span class="bp-tool-icon">⌂</span><b>Üçgen Çatı</b><small>U</small></button>
              <button class="bp-tool" data-tool="stairsL"><span class="bp-tool-icon">↳</span><b>L Merdiven</b><small>1</small></button>
              <button class="bp-tool" data-tool="stairsU"><span class="bp-tool-icon">↕</span><b>U Merdiven</b><small>2</small></button>
              <button class="bp-tool" data-tool="stairsSpiral"><span class="bp-tool-icon">⟳</span><b>Sarmal Merdiven</b><small>3</small></button>
              <button class="bp-tool" data-tool="stairsTriangle"><span class="bp-tool-icon">◢</span><b>Üçgen Sarmal Merdiven</b><small>4</small></button>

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
    triangle:{name:"Üçgen Temel",icon:"◢",cost:"triangleBase",base:true},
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
    foundationSteps:{name:"Temel Basamağı",icon:"▰",cost:"triangleBase"},
    ramp:{name:"Rampa",icon:"◢",cost:"triangleBase"},
    steps:{name:"Basamak",icon:"▥",cost:"triangleBase"},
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
    triangle:{twig:13,wood:50,stone:75,metal:50,armored:7},
    triangleBase:{twig:25,wood:100,stone:150,metal:100,armored:13}
  };
  const GRADE_INFO={
    twig:{name:"Dal / Twig",resource:"wood",label:"Odun",color:0x9b7148,health:10},
    wood:{name:"Ahşap",resource:"wood",label:"Odun",color:0xa57849,health:250},
    stone:{name:"Taş",resource:"stone",label:"Taş",color:0x92969d,health:500},
    metal:{name:"Sac Metal",resource:"metal",label:"Metal Parçası",color:0x718694,health:1000},
    armored:{name:"Zırhlı",resource:"hqm",label:"Yüksek Kaliteli Metal",color:0x4d5969,health:2000}
  };
  const GRADE_MATERIALS={};
  const DETAIL_MATERIALS={};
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
      d.side=edgeForPoint(world.x,world.z,cx,cz);
      if(pieces.some(p=>placeableOnSupport.includes(p.type)&&p.level===activeLevel&&p.x===cx&&p.z===cz)){d.valid=false;d.reason="Bu hücrede zaten bir merdiven veya bağlantı parçası var."}
      return d;
    }
    return d;
  }
  function addPiece(descriptor){
    if(!descriptor?.valid){showToast(descriptor?.reason||"Bu konuma parça yerleştirilemez.");return}
    pushHistory();
    const piece={id:uid(),type:descriptor.type,x:descriptor.x,z:descriptor.z,level:descriptor.level,grade:descriptor.grade};
    if(descriptor.side){piece.side=descriptor.side;if(Number.isFinite(descriptor.cellX)){piece.cellX=descriptor.cellX;piece.cellZ=descriptor.cellZ;}}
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

  function seededRandom(seed){
    let value=seed>>>0;
    return function(){
      value+=0x6D2B79F5;
      let t=value;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);
      return ((t^(t>>>14))>>>0)/4294967296;
    };
  }
  function buildGeneratedPlan(size,floorCount,requestedStyle){
    const seed=((Date.now()>>>0)^Math.floor(Math.random()*0xffffffff))>>>0;
    const random=seededRandom(seed);
    const choose=list=>list[Math.floor(random()*list.length)];
    const style=requestedStyle==="random"?choose(GENERATOR_STYLES):requestedStyle;
    const cells=[];
    const offset=Math.floor(size/2)*3;
    for(let row=0;row<size;row++)for(let col=0;col<size;col++){
      cells.push({x:col*3-offset,z:row*3-offset,row,col});
    }
    const cellMap=new Map(cells.map(cell=>[cell.x+"|"+cell.z,cell]));
    const phases=[];
    const add=(type,cell,level,phase,extra={})=>{
      phases.push({id:uid(),type,x:cell.x,z:cell.z,level,grade:activeGrade,phase,...extra});
    };
    const edgeKeys=new Set();
    const addWall=(cell,side,type,level,phase)=>{
      const edge=edgePosition(cell.x,cell.z,side);
      const key=level+"|"+edge.x.toFixed(3)+"|"+edge.z.toFixed(3);
      if(edgeKeys.has(key))return;
      edgeKeys.add(key);
      add(type,{x:edge.x,z:edge.z},level,phase,{side,cellX:cell.x,cellZ:cell.z});
    };
    const directions=[["N",0,-1],["E",1,0],["S",0,1],["W",-1,0]];
    const boundary=[];
    for(const cell of cells)for(const [side,dc,dr] of directions){
      const neighbor=cellMap.get((cell.x+dc*3)+"|"+(cell.z+dr*3));
      if(!neighbor)boundary.push({cell,side});
    }
    const entrance=choose(boundary);
    const windowCandidates=boundary.filter(edge=>!(edge.cell.x===entrance.cell.x&&edge.cell.z===entrance.cell.z&&edge.side===entrance.side));
    const windowEdges=new Set();
    const windowCount=Math.min(windowCandidates.length,Math.max(2,Math.floor(size*.85)));
    for(let i=0;i<windowCount;i++){
      const index=Math.floor(random()*windowCandidates.length);
      const edge=windowCandidates.splice(index,1)[0];
      if(edge)windowEdges.add(edge.cell.x+"|"+edge.cell.z+"|"+edge.side);
    }
    // Foundation grid: real 3 m snapping cells, aligned with the manual placement tools.
    for(const cell of cells)add("foundation",cell,0,"Temeller döşeniyor");
    // A small, variable triangle annex prevents every generated plan from sharing the same silhouette.
    const wing=choose(cells.filter(cell=>cell.row===0||cell.col===0||cell.row===size-1||cell.col===size-1));
    const wingSide=choose(["N","E","S","W"]);
    const wingPos=edgePosition(wing.x,wing.z,wingSide);
    const wingCell={x:wingPos.x*2-wing.x,z:wingPos.z*2-wing.z};
    if(random()>.28)add("triangle",wingCell,0,"Üçgen ek alan kuruluyor");
    for(let level=0;level<floorCount;level++){
      // Exterior skin and openings.
      for(const edge of boundary){
        const key=edge.cell.x+"|"+edge.cell.z+"|"+edge.side;
        let type="wall";
        if(level===0&&edge.cell.x===entrance.cell.x&&edge.cell.z===entrance.cell.z&&edge.side===entrance.side)type="doorway";
        else if(windowEdges.has(key)&&random()>.18)type="window";
        else if(random()>.91)type="wallFrame";
        addWall(edge.cell,edge.side,type,level,level===0?"Dış duvarlar örülüyor":"Üst kat duvarları yükseliyor");
      }
      // Interior partitions are generated from adjacency rather than saved templates.
      for(const cell of cells){
        for(const [side,dc,dr] of [["E",1,0],["S",0,1]]){
          const neighbor=cellMap.get((cell.x+dc*3)+"|"+(cell.z+dr*3));
          if(!neighbor)continue;
          const probability=style==="split"?.52:style==="courtyard"?.3:style==="tower"?.26:.18;
          if(random()<probability){
            const kind=random();
            const type=kind<.14?"doorway":kind<.22?"wallFrame":kind<.31?"halfWall":"wall";
            addWall(cell,side,type,level,"İç bölmeler yerleştiriliyor");
          }
        }
      }
      if(level<floorCount-1){
        for(const cell of cells)add("floor",cell,level,"Kat bağlantıları kuruluyor");
      }else{
        for(const cell of cells){
          const isCourtyard=style==="courtyard"&&size>=3&&cell.row===Math.floor(size/2)&&cell.col===Math.floor(size/2);
          if(isCourtyard)continue;
          if(random()<.08)add("triangleRoof",cell,level,"Çatı parçaları kapatılıyor");
          else add("roof",cell,level,"Çatı parçaları kapatılıyor");
        }
      }
    }
    // Vertical circulation: each multi-storey plan gets one randomized real stair form.
    if(floorCount>1){
      const center=choose(cells.filter(cell=>cell.row>=Math.floor(size/2)-1&&cell.row<=Math.floor(size/2)+1&&cell.col>=Math.floor(size/2)-1&&cell.col<=Math.floor(size/2)+1));
      add(choose(["stairsL","stairsU","stairsSpiral","stairsTriangle"]),center,0,"Kat geçişleri bağlanıyor");
    }
    // Pick either steps or a ramp at the entrance side.
    const approach=edgePosition(entrance.cell.x,entrance.cell.z,entrance.side);
    const approachCell={x:approach.x*2-entrance.cell.x,z:approach.z*2-entrance.cell.z};
    add(random()>.5?"ramp":"steps",approachCell,0,"Giriş bağlantısı tamamlanıyor",{side:entrance.side});
    // Place an occasional low wall or half wall around a balcony/roof edge for visual variety.
    if(random()>.35){
      const balcony=choose(boundary.filter(edge=>edge.side==="N"||edge.side==="S"));
      if(balcony)addWall(balcony.cell,balcony.side==="N"?"S":"N",random()>.5?"lowWall":"halfWall",floorCount-1,"Son detaylar ekleniyor");
    }
    return {seed,style,steps:phases};
  }
  const generatorSleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  function setGeneratorUI(active,paused=false){
    $$("#bpGenerate").disabled=active;
    $$("#bpGenPause").disabled=!active;
    $$("#bpGenStop").disabled=!active;
    $$("#bpGenAgain").disabled=active||!generationLastPlan.length;
    $$("#bpGenPause").textContent=paused?"▶ DEVAM ET":"Ⅱ DURAKLAT";
  }
  function updateGeneratorProgress(done,total,phase,seed){
    const percent=total?Math.round(done/total*100):0;
    $$("#bpGenProgress").style.width=percent+"%";
    $$("#bpGenCount").textContent=done+" / "+total+" PARÇA";
    $$("#bpGenStatus").textContent=percent===100?"ÜS TAMAMLANDI":phase.toLocaleUpperCase("tr-TR");
    $$("#bpGenLog").textContent=percent===100?"Oluşturma tamamlandı. Plan otomatik kaydedildi.":phase+" · "+percent+"%";
    $$("#bpGenSeed").textContent="SEED: "+(seed||"—");
  }
  async function generateRandomBase(){
    if(generationActive)return;
    const size=Math.max(2,Math.min(8,Number($$("#bpGenSize").value)||3));
    const floors=Math.max(1,Math.min(3,Number($$("#bpGenFloors").value)||1));
    const requestedStyle=$$("#bpGenStyle").value;
    const result=buildGeneratedPlan(size,floors,requestedStyle);
    generationLastPlan=result.steps.map(piece=>({...piece}));
    pushHistory();pieces=[];selectedId=null;
    if(buildingGroup)while(buildingGroup.children.length)buildingGroup.remove(buildingGroup.children[0]);
    if(selectedGroup)while(selectedGroup.children.length)selectedGroup.remove(selectedGroup.children[0]);
    updateSummary();renderInspector();syncHistoryButtons();saveLocal();
    generationActive=true;generationPaused=false;
    const token=++generationToken;
    setGeneratorUI(true,false);
    updateGeneratorProgress(0,result.steps.length,"Üretim motoru başlatıldı",result.seed);
    showToast(size+"×"+size+" ölçüsünde yeni "+result.style+" üs tasarlanıyor.");
    let currentPhase="";
    for(let index=0;index<result.steps.length;index++){
      if(token!==generationToken)break;
      while(generationPaused&&token===generationToken)await generatorSleep(120);
      if(token!==generationToken)break;
      const piece=result.steps[index];
      pieces.push(piece);
      if(buildingGroup&&three)buildingGroup.add(makePieceGroup(piece));
      if(piece.phase!==currentPhase){
        currentPhase=piece.phase;
        $$("#bpGenLog").textContent=currentPhase+"…";
      }
      const done=index+1;
      if(done%3===0||done===result.steps.length){
        updateGeneratorProgress(done,result.steps.length,currentPhase,result.seed);
        updateSummary();
        if(done%15===0)saveLocal();
      }
      await generatorSleep(size>=7?14:20);
    }
    if(token!==generationToken)return;
    generationActive=false;generationPaused=false;
    setGeneratorUI(false,false);
    updateGeneratorProgress(pieces.length,result.steps.length,"Üs tamamlandı",result.seed);
    renderPieces();syncUI();saveLocal();
    if(pieces.length&&camera&&controls)focusCamera();
    showToast("Farklı üs tasarımı tamamlandı. Plan kaydedildi.");
  }
  function pauseGenerator(){
    if(!generationActive)return;
    generationPaused=!generationPaused;
    setGeneratorUI(true,generationPaused);
    $$("#bpGenStatus").textContent=generationPaused?"ÜRETİM DURAKLATILDI":"ÜRETİM DEVAM EDİYOR";
  }
  function stopGenerator(){
    if(!generationActive)return;
    generationToken++;generationActive=false;generationPaused=false;
    setGeneratorUI(false,false);saveLocal();syncUI();
    $$("#bpGenStatus").textContent="ÜRETİM DURDURULDU";
    $$("#bpGenLog").textContent="O ana kadar oluşturulan parçalar korunup kaydedildi.";
    showToast("Üretim durduruldu. Kısmi plan kaydedildi.");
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

  function makeGradeTexture(grade){
    const canvas=document.createElement("canvas");canvas.width=512;canvas.height=512;
    const ctx=canvas.getContext("2d");
    const palettes={
      twig:["#4b3020","#8c6240","#b08558"],wood:["#37251d","#785034","#b17b4c"],
      stone:["#373b40","#747a7e","#aaa9a1"],metal:["#383b3e","#77604f","#b07b55"],
      armored:["#202b34","#4b5964","#82909a"]
    };
    const colors=palettes[grade]||palettes.stone;
    ctx.fillStyle=colors[0];ctx.fillRect(0,0,512,512);
    if(grade==="twig"){
      for(let i=0;i<34;i++){
        const y=i*16+Math.random()*8;
        ctx.strokeStyle=i%3===0?colors[2]:colors[1];ctx.lineWidth=3+Math.random()*5;
        ctx.beginPath();ctx.moveTo(-20,y);ctx.lineTo(532,y-18+Math.random()*35);ctx.stroke();
      }
      for(let i=-12;i<540;i+=23){
        ctx.strokeStyle=i%2? "#c29362":"#6b492e";ctx.lineWidth=3+Math.random()*3;
        ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i+Math.sin(i)*42,512);ctx.stroke();
      }
      for(let i=0;i<90;i++){
        const x=Math.random()*512,y=Math.random()*512;
        ctx.strokeStyle="#d3a16a55";ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+18,y-7);ctx.stroke();
      }
    }else if(grade==="wood"){
      for(let x=0;x<512;x+=64){
        ctx.fillStyle=x%128===0?"#6c472f":"#805636";ctx.fillRect(x+2,0,60,512);
        ctx.strokeStyle="#221913";ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,512);ctx.stroke();
        for(let j=0;j<22;j++){
          const y=Math.random()*512;ctx.strokeStyle="#d09a6250";ctx.lineWidth=1.5;
          ctx.beginPath();ctx.moveTo(x+6,y);ctx.bezierCurveTo(x+18,y-9,x+40,y+10,x+58,y-2);ctx.stroke();
        }
        ctx.fillStyle="#211912";ctx.beginPath();ctx.arc(x+30,Math.random()*512,3,0,Math.PI*2);ctx.fill();
      }
    }else if(grade==="stone"){
      ctx.fillStyle="#292e33";ctx.fillRect(0,0,512,512);
      let row=0;
      for(let y=0;y<512;y+=64){
        let x=row%2?-38:-4;
        while(x<540){
          const w=75+Math.random()*65,h=48+Math.random()*12;
          ctx.fillStyle=colors[1];ctx.fillRect(x+3,y+3,w-6,h-6);
          ctx.fillStyle="#b8b8ae35";ctx.fillRect(x+7,y+7,w-18,4);
          ctx.fillStyle="#24292d";ctx.fillRect(x,y,w,3);ctx.fillRect(x,y,3,h);
          ctx.fillStyle="#454a4e";ctx.fillRect(x+2,y+h-4,w-4,4);
          x+=w;
        }
        row++;
      }
      for(let i=0;i<1200;i++){ctx.fillStyle=Math.random()>.5?"#ffffff0d":"#00000012";ctx.fillRect(Math.random()*512,Math.random()*512,2,2);}
    }else if(grade==="metal"){
      ctx.fillStyle="#55473f";ctx.fillRect(0,0,512,512);
      for(let x=0;x<512;x+=32){
        ctx.fillStyle=x%64===0?"#77736b":"#3c4145";ctx.fillRect(x,0,19,512);
        ctx.fillStyle="#b58a61";ctx.fillRect(x+19,0,4,512);
        ctx.fillStyle="#20262b";ctx.fillRect(x+23,0,7,512);
        ctx.fillStyle="#9d583d55";ctx.fillRect(x+4,Math.random()*400,6,Math.random()*130);
      }
      for(let y=22;y<512;y+=96){
        ctx.fillStyle="#20262b";ctx.fillRect(0,y,512,3);
        for(let x=14;x<512;x+=64){ctx.fillStyle="#c39a70";ctx.beginPath();ctx.arc(x,y+6,3.2,0,Math.PI*2);ctx.fill();}
      }
    }else{
      ctx.fillStyle="#26323b";ctx.fillRect(0,0,512,512);
      for(let y=0;y<512;y+=128)for(let x=0;x<512;x+=128){
        ctx.fillStyle=(x+y)%256?"#3c4953":"#53616a";ctx.fillRect(x+4,y+4,120,120);
        ctx.strokeStyle="#1a242c";ctx.lineWidth=8;ctx.strokeRect(x+9,y+9,110,110);
        ctx.strokeStyle="#8e9aa2";ctx.lineWidth=2;ctx.strokeRect(x+15,y+15,98,98);
        for(const [bx,by] of [[18,18],[110,18],[18,110],[110,110]]){
          ctx.fillStyle="#151e25";ctx.beginPath();ctx.arc(x+bx,y+by,6,0,Math.PI*2);ctx.fill();
          ctx.fillStyle="#9aa8b1";ctx.beginPath();ctx.arc(x+bx,y+by,2.4,0,Math.PI*2);ctx.fill();
        }
      }
    }
    const texture=new three.CanvasTexture(canvas);
    texture.colorSpace=three.SRGBColorSpace;
    texture.wrapS=texture.wrapT=three.RepeatWrapping;
    texture.anisotropy=4;texture.needsUpdate=true;
    return texture;
  }
  function materialFor(grade){
    if(GRADE_MATERIALS[grade])return GRADE_MATERIALS[grade];
    const colors={twig:0x9b7148,wood:0xa57849,stone:0x92969d,metal:0x9b8b7e,armored:0x71808c};
    const map=makeGradeTexture(grade);
    const material=new three.MeshStandardMaterial({
      color:colors[grade]||colors.stone,map,roughness:grade==="metal"?.63:grade==="armored"?.48:.91,
      metalness:grade==="metal"?.44:grade==="armored"?.78:.03
    });
    GRADE_MATERIALS[grade]=material;return material;
  }
  function detailMaterial(key,color,metalness=.08,roughness=.86){
    if(!DETAIL_MATERIALS[key])DETAIL_MATERIALS[key]=new three.MeshStandardMaterial({color,metalness,roughness});
    return DETAIL_MATERIALS[key];
  }
  function addBox(group,w,h,d,material,x,y,z,rotation=0,id=null){
    const mesh=new three.Mesh(new three.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.rotation.y=rotation;
    mesh.castShadow=true;mesh.receiveShadow=true;if(id)mesh.userData.pieceId=id;group.add(mesh);return mesh;
  }
  function addRod(group,start,end,radius,material,id){
    const a=new three.Vector3(...start),b=new three.Vector3(...end),delta=new three.Vector3().subVectors(b,a);
    const mesh=new three.Mesh(new three.CylinderGeometry(radius,radius,delta.length(),6),material);
    mesh.position.copy(a).add(b).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new three.Vector3(0,1,0),delta.normalize());
    mesh.castShadow=true;mesh.receiveShadow=true;mesh.userData.pieceId=id;group.add(mesh);return mesh;
  }
  function makeTriangleGeometry(){
    const shape=new three.Shape();shape.moveTo(-1.5,-.866);shape.lineTo(1.5,-.866);shape.lineTo(0,1.732);shape.closePath();
    const geo=new three.ExtrudeGeometry(shape,{depth:.35,bevelEnabled:false,steps:1});geo.rotateX(-Math.PI/2);return geo;
  }
  function makeRampGeometry(){
    const shape=new three.Shape();shape.moveTo(-1.5,0);shape.lineTo(1.5,0);shape.lineTo(1.5,.8);shape.closePath();
    return new three.ExtrudeGeometry(shape,{depth:3,bevelEnabled:false,steps:1});
  }
  function addWallSurfaceDetails(group,piece,id,height,trim){
    const grade=piece.grade,face=-.125;
    if(grade==="twig"){
      const branch=detailMaterial("twig-branches",0x986a43,.02,1);
      for(let y=.12;y<height-.08;y+=.46){
        addRod(group,[-1.43,y,face],[1.43,y+.06,face],.035,branch,id);
        addRod(group,[-1.4,y,face],[1.35,y+.34,face],.022,branch,id);
        addRod(group,[1.4,y,face],[-1.35,y+.34,face],.022,branch,id);
      }
      for(let x=-1.35;x<=1.35;x+=.45)addRod(group,[x,.08,face],[x,.08+height,face],.035,branch,id);
    }else if(grade==="wood"){
      const seam=detailMaterial("wood-seams",0x251a13,.02,1);
      for(let x=-1.28;x<=1.28;x+=.42)addBox(group,.025,height-.12,.025,seam,x,height/2,face-.012,0,id);
      for(let i=0;i<7;i++){
        const y=.22+(height-.42)*i/7;
        addRod(group,[-1.38,y,face-.025],[1.38,y+.015,face-.025],.012,trim,id);
      }
    }else if(grade==="stone"){
      const mortar=detailMaterial("stone-mortar",0x343a3f,.02,1);
      for(let y=.55;y<height-.1;y+=.72)addBox(group,2.88,.035,.035, mortar,0,y,face-.022,0,id);
      for(let row=0;row<Math.ceil(height/.72);row++){
        const offset=row%2?.48:0;
        for(let x=-1.35+offset;x<1.4;x+=.92)addBox(group,.035,.66,.035,mortar,x,.36+row*.72,face-.025,0,id);
      }
    }else if(grade==="metal"){
      const ridge=detailMaterial("metal-ridge",0x3a4246,.65,.5);
      for(let x=-1.35;x<=1.35;x+=.34){
        addBox(group,.055,height-.1,.09,ridge,x,height/2,face-.02,0,id);
        if(Math.abs(x)>1.1){for(let y=.3;y<height-.1;y+=.75)addBox(group,.12,.045,.05,trim,x,y,face-.08,0,id);}
      }
    }else{
      const plate=detailMaterial("armored-plate",0x46535e,.83,.38);
      addBox(group,2.72,height-.28,.055,plate,0,height/2,face-.025,0,id);
      for(let x=-.9;x<=.91;x+=.9)for(let y=.38;y<height-.1;y+=1.05){
        const bolt=new three.Mesh(new three.CylinderGeometry(.035,.035,.018,10),trim);
        bolt.rotation.x=Math.PI/2;bolt.position.set(x,y,face-.07);bolt.userData.pieceId=id;group.add(bolt);
      }
      addBox(group,2.74,.06,.08,trim,0,height-.16,face-.075,0,id);
    }
  }
  function makePieceGroup(piece){
    const group=new three.Group(),mat=materialFor(piece.grade),id=piece.id,baseY=piece.level*3;
    const orientation=piece.side?((piece.side==="E"||piece.side==="W")?Math.PI/2:0):(Number.isFinite(piece.rotation)?piece.rotation:0);
    const partRotation=TYPES[piece.type]?.wall?0:orientation;
    const add=(w,h,d,x,y,z)=>addBox(group,w,h,d,mat,x,y,z,partRotation,id);
    const supportMaterial=detailMaterial("support-"+piece.grade,piece.grade==="armored"?0x36434c:piece.grade==="metal"?0x4d5559:piece.grade==="stone"?0x62676b:0x593d27,piece.grade==="armored"?.55:.08,.86);
    if(piece.type==="foundation"){
      add(3,.35,3,piece.x,.175,piece.z);
      addBox(group,2.92,.07,.09,supportMaterial,piece.x,.32,piece.z-1.43,0,id);
      addBox(group,2.92,.07,.09,supportMaterial,piece.x,.32,piece.z+1.43,0,id);
      addBox(group,.09,.07,2.78,supportMaterial,piece.x-1.43,.32,piece.z,0,id);
      addBox(group,.09,.07,2.78,supportMaterial,piece.x+1.43,.32,piece.z,0,id);
    }else if(piece.type==="triangle"){
      const mesh=new three.Mesh(makeTriangleGeometry(),mat);mesh.position.set(piece.x,0,piece.z);mesh.userData.pieceId=id;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
    }else if(TYPES[piece.type]?.wall){
      const edge=edgePosition(piece.cellX,piece.cellZ,piece.side||"N");group.position.set(edge.x,baseY,edge.z);group.rotation.y=edge.rotation;
      const h=piece.type==="halfWall"?1.5:piece.type==="lowWall"?.7:3;
      if(piece.type==="doorway"){
        add(.22,h-.18,.2,-1.38,h/2,0);add(.22,h-.18,.2,1.38,h/2,0);
        add(3,.24,.2,0,h-.12,0);add(3,.12,.22,0,.06,0);
        addRod(group,[-1.24,.17,-.14],[-1.24,h-.24,-.14],.045,supportMaterial,id);
        addRod(group,[1.24,.17,-.14],[1.24,h-.24,-.14],.045,supportMaterial,id);
      }else if(piece.type==="window"){
        add(.22,3,.2,-1.4,1.5,0);add(.22,3,.2,1.4,1.5,0);
        add(3,.72,.2,0,.36,0);add(3,.72,.2,0,2.64,0);
        add(2.7,.08,.12,0,1.5,-.06);
      }else if(piece.type==="wallFrame"){
        add(.22,3,.2,-1.4,1.5,0);add(.22,3,.2,1.4,1.5,0);
        add(3,.2,.2,0,2.9,0);add(3,.13,.2,0,.065,0);
      }else{
        add(3,h,.19,0,h/2,0);
        addBox(group,.14,h,.23,supportMaterial,-1.43,h/2,0,0,id);addBox(group,.14,h,.23,supportMaterial,1.43,h/2,0,0,id);
        addWallSurfaceDetails(group,piece,id,h,supportMaterial);
      }
    }else if(piece.type==="floor"||piece.type==="roof"||piece.type==="floorFrame"||piece.type==="triangleFloor"||piece.type==="triangleFloorFrame"||piece.type==="triangleRoof"){
      const y=(piece.level+1)*3-.1;
      if(piece.type==="triangleFloor"||piece.type==="triangleRoof"){
        const tri=new three.Mesh(makeTriangleGeometry(),mat);tri.position.set(piece.x,y,piece.z);tri.userData.pieceId=id;tri.castShadow=true;tri.receiveShadow=true;group.add(tri);
      }else if(piece.type==="triangleFloorFrame"){
        const vertices=[[-1.5,-.866],[1.5,-.866],[0,1.732]];
        for(let i=0;i<3;i++){
          const a=vertices[i],b=vertices[(i+1)%3];
          addRod(group,[piece.x+a[0],y,piece.z+a[1]],[piece.x+b[0],y,piece.z+b[1]],.08,mat,id);
        }
      }else if(piece.type==="floorFrame"){
        addBox(group,3,.13,.16,mat,piece.x,y,piece.z-1.42,0,id);addBox(group,3,.13,.16,mat,piece.x,y,piece.z+1.42,0,id);
        addBox(group,.16,.13,2.84,mat,piece.x-1.42,y,piece.z,0,id);addBox(group,.16,.13,2.84,mat,piece.x+1.42,y,piece.z,0,id);
      }else add(3,.2,3,piece.x,y,piece.z);
      if(piece.type==="roof"||piece.type==="triangleRoof"){
        const ridge=new three.MeshStandardMaterial({color:0x4b5660,metalness:.42,roughness:.55});
        for(let i=-1;i<=1;i++)addBox(group,2.95,.035,.035,ridge,piece.x,y+.13,piece.z+i*.95,0,id);
      }
    }else if(piece.type==="foundationSteps"||piece.type==="steps"){
      const count=piece.type==="foundationSteps"?4:3;
      for(let i=0;i<count;i++){
        const height=.18+i*.17;
        add(2.7,height,.62,piece.x,baseY+height/2,piece.z+1.05-i*.53);
      }
    }else if(piece.type==="ramp"){
      const mesh=new three.Mesh(makeRampGeometry(),mat);mesh.position.set(piece.x,baseY,piece.z-1.5);mesh.rotation.y=orientation;mesh.userData.pieceId=id;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
      for(let i=0;i<5;i++)addBox(group,3,.025,.035,supportMaterial,piece.x,baseY+.1+i*.15,piece.z-1.25+i*.62,0,id);
    }else if(["stairs","stairsL","stairsU","stairsSpiral","stairsTriangle"].includes(piece.type)){
      if(piece.type==="stairsSpiral"||piece.type==="stairsTriangle"){
        const steps=piece.type==="stairsSpiral"?8:6;
        for(let i=0;i<steps;i++){
          const angle=i*Math.PI*2/steps,r=piece.type==="stairsSpiral"?1.05:.95;
          const w=piece.type==="stairsSpiral"?1.05:1.2;
          const step=new three.Mesh(piece.type==="stairsTriangle"?makeTriangleGeometry():new three.BoxGeometry(w,.2,1.05),mat);
          step.position.set(piece.x+Math.cos(angle)*r,baseY+.18+i*.32,piece.z+Math.sin(angle)*r);
          step.rotation.y=-angle;step.userData.pieceId=id;step.castShadow=true;step.receiveShadow=true;group.add(step);
        }
        add(.22,2.25,.22,piece.x,baseY+1.15,piece.z);
      }else if(piece.type==="stairsL"){
        for(let i=0;i<4;i++)add(1.15,.2,.65,piece.x-1.0+i*.55,baseY+.2+i*.42,piece.z+.9);
        for(let i=0;i<3;i++)add(.65,.2,1.15,piece.x+1.0,baseY+1.85+i*.0,piece.z+.35-i*.55);
      }else if(piece.type==="stairsU"){
        for(let i=0;i<4;i++)add(1.05,.2,.62,piece.x-.9,baseY+.2+i*.42,piece.z+.85-i*.03);
        add(2.2,.2,.65,piece.x,baseY+1.9,piece.z-.35);
        for(let i=0;i<4;i++)add(1.05,.2,.62,piece.x+.9,baseY+1.7-i*.42,piece.z-.85+i*.03);
      }else{
        for(let i=0;i<6;i++)add(2.25,.22,.62,piece.x,baseY+.25+i*.42,piece.z+1.1-i*.42);
      }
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
    else if(["stairs","stairsL","stairsU","stairsSpiral","stairsTriangle"].includes(desc.type)){height=2.4;y=desc.level*3+1.2;}
    else if(desc.type==="ramp"){height=.8;y=desc.level*3+.4;}
    else if(desc.type==="steps"||desc.type==="foundationSteps"){height=.9;y=desc.level*3+.45;}
    let geo;
    if(["triangle","triangleFloor","triangleRoof","triangleFloorFrame"].includes(desc.type))geo=makeTriangleGeometry();
    else if(desc.type==="ramp")geo=makeRampGeometry();
    else geo=new three.BoxGeometry(width,height,depth);
    const mesh=new three.Mesh(geo,ghostMaterial);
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
  $$("#bpGenerate").addEventListener("click",generateRandomBase);
  $$("#bpGenPause").addEventListener("click",pauseGenerator);
  $$("#bpGenStop").addEventListener("click",stopGenerator);
  $$("#bpGenAgain").addEventListener("click",generateRandomBase);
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
