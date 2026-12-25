import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Brush, Eraser, PaintBucket, Pipette, Undo2, Redo2, Download, Sparkles, Upload,
  Save, Trash2, Layers3, LockKeyhole, CheckCircle2, Grid3X3, ImagePlus,
  FolderOpen, RefreshCw, Palette, WandSparkles, FileArchive, ShieldCheck, Search
} from "lucide-react";
import "./texture-studio.css";
import MinecraftTextureCatalog from "./MinecraftTextureCatalog.jsx";

const API = (import.meta.env.VITE_API_BASE_URL || "https://deluxhacktools-api.onrender.com").replace(/\/+$/, "");
const STORE_KEY = "dht.texture-studio.v1";
const FORMATS = {
  "1.8":1,"1.8.1":1,"1.8.2":1,"1.8.3":1,"1.8.4":1,"1.8.5":1,"1.8.6":1,"1.8.7":1,"1.8.8":1,"1.8.9":1,
  "1.9":2,"1.9.1":2,"1.9.2":2,"1.9.3":2,"1.9.4":2,"1.10":2,"1.10.1":2,"1.10.2":2,
  "1.11":3,"1.11.1":3,"1.11.2":3,"1.12":3,"1.12.1":3,"1.12.2":3,
  "1.13":4,"1.13.1":4,"1.13.2":4,"1.14":4,"1.14.1":4,"1.14.2":4,"1.14.3":4,"1.14.4":4,
  "1.15":5,"1.15.1":5,"1.15.2":5,"1.16":5,"1.16.1":5,"1.16.2":6,"1.16.3":6,"1.16.4":6,"1.16.5":6,
  "1.17":7,"1.17.1":7,"1.18":8,"1.18.1":8,"1.18.2":8,
  "1.19":9,"1.19.1":9,"1.19.2":9,"1.19.3":12,"1.19.4":13,
  "1.20":15,"1.20.1":15,"1.20.2":18,"1.20.3":22,"1.20.4":22,"1.20.5":32,"1.20.6":32,
  "1.21":34,"1.21.1":34,"1.21.2":42,"1.21.3":42,"1.21.4":46,"1.21.5":55,"1.21.6":63,"1.21.7":64,"1.21.8":64,"1.21.9":69,"1.21.10":69,"1.21.11":75,
  "26.1":84,"26.1.1":84,"26.1.2":84,"26.2":88,"26.3":97.1,"26.4":104,"26.4.1":104
};
const VERSIONS = Object.keys(FORMATS);
const CATEGORIES = [
  {id:"block",label:"Bloklar",desc:"Zemin, cevher, taş ve yapı dokuları.",icon:"▦"},
  {id:"item",label:"Eşyalar",desc:"Kılıç, alet ve envanter görselleri.",icon:"◇"},
  {id:"gui",label:"Arayüz",desc:"Envanter ve oyun arayüzü dokuları.",icon:"▤"},
  {id:"crosshair",label:"Crosshair",desc:"Oyun içi nişangâh tasarımı.",icon:"＋"}
];
const COLORS = ["#8c9dff","#d4e2ff","#253352","#efb84b","#43d1e6","#bb8cff","#f37a86","#f3f3f3","#222831"];

function compare(a,b) {
  const x=String(a).split(".").map(Number), y=String(b).split(".").map(Number);
  for(let i=0;i<Math.max(x.length,y.length);i++){const p=x[i]||0,q=y[i]||0;if(p!==q)return p-q;}
  return 0;
}
function safeName(value) {
  return String(value||"custom_texture").normalize("NFKD").replace(/[\u0300-\u036f]/g,"")
    .toLowerCase().replace(/[^a-z0-9/_-]+/g,"_").replace(/\/+/g,"/").replace(/^\/+|\/+$/g,"").slice(0,72)||"custom_texture";
}
function texturePath(kind,name,version) {
  const root="assets/minecraft/textures/",n=safeName(name).split("/").pop();
  if(kind==="block")return root+(compare(version,"1.13")>=0?"block/":"blocks/")+n+".png";
  if(kind==="item")return root+(compare(version,"1.13")>=0?"item/":"items/")+n+".png";
  if(kind==="crosshair")return root+(compare(version,"1.20.2")>=0?"gui/sprites/hud/crosshair.png":"gui/icons.png");
  return root+"gui/"+n+".png";
}
function getPackFormat(version) {
  if (Object.prototype.hasOwnProperty.call(FORMATS, version)) return FORMATS[version];
  const compatible = Object.keys(FORMATS).filter(candidate => compare(candidate, version) <= 0).sort(compare);
  return compatible.length ? FORMATS[compatible[compatible.length - 1]] : FORMATS[VERSIONS[0]];
}
function packMetadata(version,description) {
  const value=getPackFormat(version);
  const pack={description:String(description||"Delux Texture Studio").slice(0,120)};
  if(compare(version,"1.21.9")>=0) {
    const parts=String(value).split(".");
    pack.min_format=[Number(parts[0]),Number(parts[1]||0)];
    pack.max_format=[Number(parts[0]),Number(parts[1]||0)];
  } else {
    pack.pack_format=value;
    if(compare(version,"1.20.2")>=0)pack.supported_formats={min_inclusive:value,max_inclusive:value};
  }
  return JSON.stringify({pack},null,2);
}
function readLocal() {
  try{return JSON.parse(localStorage.getItem(STORE_KEY)||"null");}catch{return null;}
}
function id() { return globalThis.crypto?.randomUUID?.()||("dht-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2)); }
function fromDataUrl(value) {
  const raw=atob(String(value).split(",")[1]||"");
  const bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return bytes;
}
function crc32(bytes) {
  let crc=0xFFFFFFFF;
  for(let i=0;i<bytes.length;i++){crc^=bytes[i];for(let j=0;j<8;j++)crc=(crc&1)?(0xEDB88320^(crc>>>1)):(crc>>>1);}
  return (crc^0xFFFFFFFF)>>>0;
}
function makeZip(files) {
  const encoder=new TextEncoder(),local=[],central=[];
  let offset=0,centralBytes=0;
  const u16=(v,o,n)=>v.setUint16(o,n,true),u32=(v,o,n)=>v.setUint32(o,n>>>0,true);
  for(const file of files) {
    const name=encoder.encode(file.name),data=file.bytes;
    if(data.length>0xFFFFFFFF||offset>0xFFFFFFFF)throw new Error("ZIP dosya boyutu sınırını aştı.");
    const sum=crc32(data),lh=new Uint8Array(30+name.length),lv=new DataView(lh.buffer);
    u32(lv,0,0x04034B50);u16(lv,4,20);u16(lv,6,0x0800);u16(lv,8,0);u16(lv,10,0);u16(lv,12,0x0021);
    u32(lv,14,sum);u32(lv,18,data.length);u32(lv,22,data.length);u16(lv,26,name.length);u16(lv,28,0);lh.set(name,30);
    local.push(lh,data);
    const ch=new Uint8Array(46+name.length),cv=new DataView(ch.buffer);
    u32(cv,0,0x02014B50);u16(cv,4,20);u16(cv,6,20);u16(cv,8,0x0800);u16(cv,10,0);u16(cv,12,0);u16(cv,14,0x0021);
    u32(cv,16,sum);u32(cv,20,data.length);u32(cv,24,data.length);u16(cv,28,name.length);u16(cv,30,0);u16(cv,32,0);
    u16(cv,34,0);u16(cv,36,0);u32(cv,38,0);u32(cv,42,offset);ch.set(name,46);central.push(ch);
    offset+=lh.length+data.length;centralBytes+=ch.length;
  }
  if(files.length>65535)throw new Error("Pakette çok fazla dosya var.");
  const end=new Uint8Array(22),ev=new DataView(end.buffer);
  u32(ev,0,0x06054B50);u16(ev,4,0);u16(ev,6,0);u16(ev,8,files.length);u16(ev,10,files.length);
  u32(ev,12,centralBytes);u32(ev,16,offset);u16(ev,20,0);
  return new Blob([...local,...central,end],{type:"application/zip"});
}
const BLOCK_FACES = [
  {id:"front",label:"ÖN",minecraft:"south",blobKey:"frontBlob"},
  {id:"back",label:"ARKA",minecraft:"north",blobKey:"backBlob"},
  {id:"right",label:"SAĞ",minecraft:"east",blobKey:"rightBlob"},
  {id:"left",label:"SOL",minecraft:"west",blobKey:"leftBlob"},
  {id:"top",label:"ÜST",minecraft:"up",blobKey:"topBlob"},
  {id:"bottom",label:"ALT",minecraft:"down",blobKey:"bottomBlob"}
];

async function blobToTextureData(blob,size) {
  if(!blob)return "";
  const url=URL.createObjectURL(blob);
  try{
    const image=await imageFromUrl(url);
    const canvas=document.createElement("canvas");
    canvas.width=size;canvas.height=size;
    const ctx=canvas.getContext("2d");
    ctx.imageSmoothingEnabled=false;
    ctx.clearRect(0,0,size,size);
    ctx.drawImage(image,0,0,size,size);
    return canvas.toDataURL("image/png");
  }finally{URL.revokeObjectURL(url);}
}

function imageFromUrl(source) {
  return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error("Görsel açılamadı."));image.src=source;});
}
function formatBytes(value) {
  if(value<1024)return value+" B";
  if(value<1024*1024)return (value/1024).toFixed(1)+" KB";
  return (value/1024/1024).toFixed(2)+" MB";
}

export default function TextureStudio({user,notify}) {
  const saved=useMemo(()=>readLocal(),[]);
  const canvasRef=useRef(null),gridRef=useRef(null);
  const drawing=useRef(false),lastPoint=useRef(null),history=useRef([]),redoStack=useRef([]),resizeDraft=useRef(null);
  const [projectId,setProjectId]=useState(()=>saved?.projectId||id());
  const [projectName,setProjectName]=useState(()=>saved?.projectName||"Yeni Texture Pack");
  const [description,setDescription]=useState(()=>saved?.description||"Delux ile hazırlanmış özel Minecraft kaynak paketi.");
  const [version,setVersion]=useState(()=>FORMATS[saved?.version]?saved.version:"1.8");
  const [availableVersions,setAvailableVersions]=useState(()=>VERSIONS.map(id=>({id,type:"release"})));
  const [latestRelease,setLatestRelease]=useState("");
  const [resolution,setResolution]=useState(()=>[16,32,64,128].includes(Number(saved?.resolution))?Number(saved.resolution):16);
  const [kind,setKind]=useState(()=>CATEGORIES.some(x=>x.id===saved?.kind)?saved.kind:"block");
  const [tool,setTool]=useState("pen"),[color,setColor]=useState(()=>/^#[0-9a-f]{6}$/i.test(saved?.color||"")?saved.color:"#52d88b");
  const [brushSize,setBrushSize]=useState(()=>Math.max(1,Math.min(8,Number(saved?.brushSize)||1)));
  const [mirrorX,setMirrorX]=useState(Boolean(saved?.mirrorX));
  const [mirrorY,setMirrorY]=useState(Boolean(saved?.mirrorY));
  const [name,setName]=useState(()=>saved?.name||"custom_block");
  const [path,setPath]=useState(()=>saved?.path||texturePath(saved?.kind||"block",saved?.name||"custom_block",saved?.version||"1.8"));
  const [assets,setAssets]=useState(()=>Array.isArray(saved?.assets)?saved.assets.map(asset=>({...asset,version:asset.version||saved?.version||"1.8"})):[]);
  const [atlas,setAtlas]=useState(()=>saved?.atlas||"");
  const [draft,setDraft]=useState(()=>saved?.draft||"");
  const [faceTextures,setFaceTextures]=useState(()=>saved?.faceTextures||{});
  const [selectedFace,setSelectedFace]=useState(()=>saved?.selectedFace||"front");
  const [blockMeta,setBlockMeta]=useState(()=>saved?.blockMeta||null);
  const [gridVisible,setGridVisible]=useState(true);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [projects,setProjects]=useState([]);
  const [selectedProject,setSelectedProject]=useState("");
  const [cloudAssets,setCloudAssets]=useState([]);
  const [libraryVersion,setLibraryVersion]=useState("active");
  const [libraryKind,setLibraryKind]=useState("all");
  const [libraryQuery,setLibraryQuery]=useState("");
  const [dirty,setDirty]=useState(false);
  const [assetSaving,setAssetSaving]=useState(false);
  const [aiConfigured,setAiConfigured]=useState(false);
  const [aiMessage,setAiMessage]=useState("");
  const isVip=["vip","admin","developer"].includes(user?.role);
  const selectedCategory=CATEGORIES.find(x=>x.id===kind)||CATEGORIES[0];

  const say=useCallback((message,isError=false)=>{
    setNotice(message);
    if(notify)notify(message);
    if(isError)setAiMessage(message);
  },[notify]);

  const updateGrid=useCallback(()=>{
    const layer=gridRef.current;if(!layer)return;
    layer.width=resolution;layer.height=resolution;
    const context=layer.getContext("2d");context.clearRect(0,0,resolution,resolution);
    if(!gridVisible)return;
    context.strokeStyle="rgba(125,160,135,.38)";context.lineWidth=Math.max(.06,1/resolution);
    context.beginPath();
    for(let i=0;i<=resolution;i++){context.moveTo(i,0);context.lineTo(i,resolution);context.moveTo(0,i);context.lineTo(resolution,i);}
    context.stroke();
  },[resolution,gridVisible]);

  const loadDraft=useCallback(async(dataUrl)=>{
    if(!dataUrl||!canvasRef.current)return;
    const image=await imageFromUrl(dataUrl),ctx=canvasRef.current.getContext("2d",{willReadFrequently:true});
    ctx.clearRect(0,0,resolution,resolution);ctx.imageSmoothingEnabled=false;ctx.drawImage(image,0,0,resolution,resolution);
    setDraft(canvasRef.current.toDataURL("image/png"));
    updateGrid();
  },[resolution,updateGrid]);

  useEffect(()=>{
    const canvas=canvasRef.current;if(!canvas)return;
    canvas.width=resolution;canvas.height=resolution;
    const context=canvas.getContext("2d",{willReadFrequently:true});context.clearRect(0,0,resolution,resolution);
    updateGrid();
    const pending=resizeDraft.current;resizeDraft.current=null;
    if(pending)loadDraft(pending).catch(()=>{});
    else if(draft)loadDraft(draft).catch(()=>{});
  },[resolution]);

  useEffect(()=>{updateGrid();},[updateGrid]);

  useEffect(()=>{
    try {
      localStorage.setItem(STORE_KEY,JSON.stringify({
        projectId,projectName,description,version,resolution,kind,color,name,path,assets,atlas,draft,
        faceTextures,selectedFace,blockMeta,brushSize,mirrorX,mirrorY
      }));
    } catch {
      setNotice("Yerel kayıt alanı doldu. Paketi ZIP olarak indirip eski dokuları azalt.");
    }
  },[projectId,projectName,description,version,resolution,kind,color,name,path,assets,atlas,draft,faceTextures,selectedFace,blockMeta,brushSize,mirrorX,mirrorY]);

  useEffect(()=>{
    const controller=new AbortController();
    let live=true;
    fetch(API+"/api/v1/texture-studio/vanilla/versions",{credentials:"include",signal:controller.signal})
      .then(async response=>{
        const data=await response.json().catch(()=>({}));
        if(!response.ok||!Array.isArray(data.versions))throw new Error(data.detail||"Mojang sürüm listesi okunamadı.");
        return data;
      })
      .then(data=>{
        if(!live||!data.versions.length)return;
        const releases=data.versions.filter(item=>item?.type==="release"&&typeof item.id==="string");
        if(version&&!releases.some(item=>item.id===version))releases.push({id:version,type:"release",local:true});
        setAvailableVersions(releases);
        setLatestRelease(String(data.latest_release||""));
      })
      .catch(()=>{});
    return ()=>{live=false;controller.abort();};
  },[]);
  useEffect(()=>{
    let live=true;
    fetch(API+"/api/v1/texture-studio/status",{credentials:"include"})
      .then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.detail||"AI durumu okunamadı.");return data;})
      .then(data=>{if(live)setAiConfigured(Boolean(data.ai_configured));})
      .catch(()=>{if(live)setAiConfigured(false);});
    if(user) {
      fetch(API+"/api/v1/texture-studio/projects",{credentials:"include"})
        .then(async response=>response.ok?response.json():{projects:[]})
        .then(data=>{if(live)setProjects(Array.isArray(data.projects)?data.projects:[]);})
        .catch(()=>{if(live)setProjects([]);});
      fetch(API+"/api/v1/texture-studio/assets?limit=500",{credentials:"include"})
        .then(async response=>response.ok?response.json():{assets:[]})
        .then(data=>{if(live)setCloudAssets(Array.isArray(data.assets)?data.assets:[]);})
        .catch(()=>{if(live)setCloudAssets([]);});
    } else {
      setProjects([]);
      setCloudAssets([]);
    }
    return ()=>{live=false;};
  },[user?.username,user?.role]);

  const snapshot=()=>{
    if(!canvasRef.current)return;
    history.current.push(canvasRef.current.toDataURL("image/png"));
    if(history.current.length>40)history.current.shift();
    redoStack.current=[];
  };
  const pointAt=event=>{
    const rect=canvasRef.current.getBoundingClientRect();
    return {x:Math.max(0,Math.min(resolution-1,Math.floor((event.clientX-rect.left)/rect.width*resolution))),
      y:Math.max(0,Math.min(resolution-1,Math.floor((event.clientY-rect.top)/rect.height*resolution)))};
  };
  const paint=(ctx,p,erase)=>{
    ctx.globalCompositeOperation=erase?"destination-out":"source-over";
    ctx.fillStyle=erase?"rgba(0,0,0,0)":color;
    const points=[[p.x,p.y]];
    if(mirrorX)points.push([resolution-1-p.x,p.y]);
    if(mirrorY)points.push([p.x,resolution-1-p.y]);
    if(mirrorX&&mirrorY)points.push([resolution-1-p.x,resolution-1-p.y]);
    const offset=Math.floor(brushSize/2);
    for(const [x,y] of points)ctx.fillRect(x-offset,y-offset,brushSize,brushSize);
    ctx.globalCompositeOperation="source-over";
  };
  const line=(ctx,a,b,erase)=>{
    let x=a.x,y=a.y,dx=Math.abs(b.x-a.x),sx=a.x<b.x?1:-1,dy=-Math.abs(b.y-a.y),sy=a.y<b.y?1:-1,err=dx+dy;
    while(true){paint(ctx,{x,y},erase);if(x===b.x&&y===b.y)break;const e2=2*err;if(e2>=dy){err+=dy;x+=sx;}if(e2<=dx){err+=dx;y+=sy;}}
  };
  const fillAt=start=>{
    const ctx=canvasRef.current.getContext("2d",{willReadFrequently:true}),image=ctx.getImageData(0,0,resolution,resolution),pixels=image.data;
    const startIndex=(start.y*resolution+start.x)*4,target=[pixels[startIndex],pixels[startIndex+1],pixels[startIndex+2],pixels[startIndex+3]];
    const hex=color.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    const next=tool==="eraser"?[0,0,0,0]:hex?[parseInt(hex[1],16),parseInt(hex[2],16),parseInt(hex[3],16),255]:[140,157,255,255];
    if(target.every((value,index)=>value===next[index]))return;
    const seen=new Uint8Array(resolution*resolution),queue=[start.y*resolution+start.x];seen[queue[0]]=1;
    for(let cursor=0;cursor<queue.length;cursor++){
      const position=queue[cursor],index=position*4;
      if(pixels[index]!==target[0]||pixels[index+1]!==target[1]||pixels[index+2]!==target[2]||pixels[index+3]!==target[3])continue;
      pixels[index]=next[0];pixels[index+1]=next[1];pixels[index+2]=next[2];pixels[index+3]=next[3];
      const x=position%resolution,y=Math.floor(position/resolution),neighbors=[];
      if(x>0)neighbors.push(position-1);if(x<resolution-1)neighbors.push(position+1);
      if(y>0)neighbors.push(position-resolution);if(y<resolution-1)neighbors.push(position+resolution);
      for(const value of neighbors)if(!seen[value]){seen[value]=1;queue.push(value);}
    }
    ctx.putImageData(image,0,0);
  };
  const onPointerDown=event=>{
    if(event.button!==0&&event.button!==2)return;
    event.preventDefault();canvasRef.current.setPointerCapture?.(event.pointerId);
    const point=pointAt(event),ctx=canvasRef.current.getContext("2d",{willReadFrequently:true}),erase=event.button===2||tool==="eraser";
    if(tool==="picker"){
      const pixel=ctx.getImageData(point.x,point.y,1,1).data;
      if(pixel[3])setColor("#"+[pixel[0],pixel[1],pixel[2]].map(v=>v.toString(16).padStart(2,"0")).join(""));
      return;
    }
    snapshot();
    if(tool==="fill"){
      fillAt(point);
      const nextData=canvasRef.current.toDataURL("image/png");
      setDraft(nextData);
      if(kind==="block")setFaceTextures(old=>({...old,[selectedFace]:nextData}));
      setDirty(true);
      return;
    }
    drawing.current=true;lastPoint.current=point;paint(ctx,point,erase);
  };
  const onPointerMove=event=>{
    if(!drawing.current||!lastPoint.current)return;
    event.preventDefault();const point=pointAt(event);
    line(canvasRef.current.getContext("2d"),lastPoint.current,point,event.buttons===2||tool==="eraser");
    lastPoint.current=point;
  };
  const onPointerUp=()=>{
    if(!drawing.current)return;
    drawing.current=false;lastPoint.current=null;
    if(canvasRef.current){
      const nextData=canvasRef.current.toDataURL("image/png");
      setDraft(nextData);
      if(kind==="block")setFaceTextures(old=>({...old,[selectedFace]:nextData}));
    }
    setDirty(true);
  };
  const undo=async()=>{
    if(!history.current.length)return;
    redoStack.current.push(canvasRef.current.toDataURL("image/png"));
    await loadDraft(history.current.pop());
    const nextData=canvasRef.current.toDataURL("image/png");
    if(kind==="block")setFaceTextures(old=>({...old,[selectedFace]:nextData}));
    setDirty(true);
  };
  const redo=async()=>{
    if(!redoStack.current.length)return;
    history.current.push(canvasRef.current.toDataURL("image/png"));
    await loadDraft(redoStack.current.pop());
    const nextData=canvasRef.current.toDataURL("image/png");
    if(kind==="block")setFaceTextures(old=>({...old,[selectedFace]:nextData}));
    setDirty(true);
  };
  const shortcutActions=useRef({});
  shortcutActions.current={undo,redo};
  useEffect(()=>{
    const onKeyDown=event=>{
      const target=event.target;
      if(target?.isContentEditable||["INPUT","TEXTAREA","SELECT"].includes(target?.tagName))return;
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="z"){
        event.preventDefault();
        if(event.shiftKey)shortcutActions.current.redo();else shortcutActions.current.undo();
        return;
      }
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="y"){
        event.preventDefault();shortcutActions.current.redo();return;
      }
      const shortcuts={b:"pen",e:"eraser",g:"fill",i:"picker"};
      const next=shortcuts[event.key.toLowerCase()];
      if(next)setTool(next);
    };
    window.addEventListener("keydown",onKeyDown);
    return ()=>window.removeEventListener("keydown",onKeyDown);
  },[]);

  const selectCatalogTexture=async entry=>{
    if(!entry)return;
    try{
      if(dirty && !window.confirm("Kaydedilmemiş değişiklikler var. Kaydetmeden başka dokuya geçilsin mi?"))return;
      setDirty(false);
      setKind(entry.kind==="item"?"item":"block");
      setName(entry.name);setPath(entry.path);
      history.current=[];redoStack.current=[];
      setSelectedFace("front");
      if(entry.kind==="item"){
        setFaceTextures({});setBlockMeta(null);
        const sourceBlob=entry.previewBlob;
        if(!sourceBlob)throw new Error("Seçilen eşyanın görseli bulunamadı.");
        const url=URL.createObjectURL(sourceBlob);
        try{
          const image=await imageFromUrl(url);
          const target=[16,32,64,128].reduce((best,value)=>Math.abs(value-image.naturalWidth)<Math.abs(best-image.naturalWidth)?value:best,16);
          const dataUrl=await blobToTextureData(sourceBlob,target);
          if(target!==resolution){resizeDraft.current=dataUrl;setResolution(target);}
          else await loadDraft(dataUrl);
        }finally{URL.revokeObjectURL(url);}
      }else{
        const defaultBlob=entry.frontBlob||entry.sideBlob||entry.previewBlob;
        if(!defaultBlob)throw new Error("Seçilen bloğun görseli bulunamadı.");
        const url=URL.createObjectURL(defaultBlob);
        let target=16;
        try{
          const image=await imageFromUrl(url);
          target=[16,32,64,128].reduce((best,value)=>Math.abs(value-image.naturalWidth)<Math.abs(best-image.naturalWidth)?value:best,16);
        }finally{URL.revokeObjectURL(url);}
        const nextFaces={};
        for(const face of BLOCK_FACES){
          const blob=entry[face.blobKey]||entry.sideBlob||entry.previewBlob||defaultBlob;
          nextFaces[face.id]=await blobToTextureData(blob,target);
        }
        setFaceTextures(nextFaces);
        setBlockMeta({
          blockId:entry.id||("minecraft:"+entry.name),
          name:entry.name,
          blockState:entry.blockState||null,
          modelSet:Array.isArray(entry.modelSet)?entry.modelSet:[],
          modelRefs:Array.isArray(entry.modelRefs)?entry.modelRefs:[]
        });
        const initial=nextFaces.front||nextFaces.back;
        setDraft(initial);
        if(target!==resolution){resizeDraft.current=initial;setResolution(target);}
        else await loadDraft(initial);
      }
      say(entry.displayName+" dokusu 3D editöre aktarıldı.");
    }catch(error){say(error.message||"Doku editöre aktarılamadı.",true);}
  };
  const selectBlockFace=async nextFace=>{
    if(!BLOCK_FACES.some(face=>face.id===nextFace)||nextFace===selectedFace||kind!=="block")return;
    const currentData=canvasRef.current?.toDataURL("image/png")||draft;
    const merged={...faceTextures,[selectedFace]:currentData};
    setFaceTextures(merged);setSelectedFace(nextFace);
    history.current=[];redoStack.current=[];
    if(merged[nextFace])await loadDraft(merged[nextFace]);
    else{
      if(canvasRef.current)canvasRef.current.getContext("2d").clearRect(0,0,resolution,resolution);
      setDraft("");
    }
    say((BLOCK_FACES.find(face=>face.id===nextFace)?.label||"")+" yüzü düzenleme alanında.");
  };
  const changeCategory=next=>{
    if(dirty && !window.confirm("Kaydedilmemiş değişiklikler var. Kategori değiştirilsin mi?"))return;
    setDirty(false);
    setKind(next);setFaceTextures({});setBlockMeta(null);setSelectedFace("front");
    const nextName=next==="block"?"custom_block":next==="item"?"custom_item":next==="crosshair"?"custom_crosshair":"custom_gui";
    setName(nextName);setPath(texturePath(next,nextName,version));
  };
  const changeVersion=next=>{
    if(dirty && !window.confirm("Kaydedilmemiş değişiklikler var. Sürüm değiştirilirse mevcut çizim kapanacak. Devam edilsin mi?"))return;
    setDirty(false);
    setVersion(next);
    const savedForVersion=assets.find(asset=>(asset.version||version)===next&&asset.kind===kind&&asset.name===name);
    setPath(savedForVersion?.path||texturePath(kind,name,next));
    setFaceTextures(savedForVersion?.faces||{});
    setBlockMeta(savedForVersion?.blockMeta||null);
    setSelectedFace("front");
    history.current=[];redoStack.current=[];
    const nextData=savedForVersion?.faces?.front||savedForVersion?.data||"";
    if(nextData){
      if(Number(savedForVersion.resolution)!==resolution&&[16,32,64,128].includes(Number(savedForVersion.resolution))){resizeDraft.current=nextData;setResolution(Number(savedForVersion.resolution));}
      else loadDraft(nextData).catch(()=>{});
    }else{
      setDraft("");
      if(canvasRef.current)canvasRef.current.getContext("2d").clearRect(0,0,resolution,resolution);
    }
  };
  const changeResolution=next=>{
    if(canvasRef.current)resizeDraft.current=canvasRef.current.toDataURL("image/png");
    setResolution(Number(next));history.current=[];redoStack.current=[];
  };
  const importImage=file=>{
    if(!file)return;
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>4*1024*1024){say("PNG, JPG veya WebP seç. Dosya sınırı 4 MB.",true);return;}
    const reader=new FileReader();
    reader.onload=async()=>{try{
      await loadDraft(String(reader.result));
      if(kind==="block"&&canvasRef.current)setFaceTextures(old=>({...old,[selectedFace]:canvasRef.current.toDataURL("image/png")}));
      setDirty(true);say("Görsel "+(kind==="block"?selectedFace+" yüzüne ":"")+"aktarıldı.");
    }catch{say("Görsel okunamadı.",true);}};
    reader.onerror=()=>say("Dosya okunamadı.",true);reader.readAsDataURL(file);
  };
  const saveTexture=async()=>{
    if(!canvasRef.current)return false;
    const safe=safeName(name).split("/").pop(),assetPath=String(path||"").trim();
    if(!assetPath.startsWith("assets/minecraft/textures/")||!assetPath.toLowerCase().endsWith(".png")||assetPath.includes("..")||assetPath.includes("\\")){
      say("Dosya yolu assets/minecraft/textures/ altında güvenli bir PNG yolu olmalı.",true);return false;
    }
    const existing=assets.find(x=>(x.version||version)===version&&x.path===assetPath);
    const cloudExisting=cloudAssets.find(x=>x.version===version&&x.path===assetPath);
    const assetId=existing?.id||cloudExisting?.id||id();
    const currentCanvasData=canvasRef.current.toDataURL("image/png");
    const facesToSave=kind==="block"?{...faceTextures,[selectedFace]:currentCanvasData}:{};
    const data=kind==="block"?(facesToSave.front||facesToSave.back||currentCanvasData):currentCanvasData;
    const previewCanvas=document.createElement("canvas");
    previewCanvas.width=48;previewCanvas.height=48;
    const previewContext=previewCanvas.getContext("2d");
    previewContext.imageSmoothingEnabled=false;
    previewContext.clearRect(0,0,48,48);
    previewContext.drawImage(canvasRef.current,0,0,48,48);
    const previewData=previewCanvas.toDataURL("image/png");
    const item={id:assetId,kind,name:safe,path:assetPath,version,resolution,data,faces:facesToSave,blockMeta:kind==="block"?blockMeta:null,preview_data:previewData,updatedAt:new Date().toISOString()};
    setAssets(old=>{const index=old.findIndex(x=>(x.version||version)===version&&x.path===item.path);return index<0?[...old,item]:old.map((x,i)=>i===index?item:x);});
    setDirty(false);
    if(!user){
      say("Doku bu tarayıcıya kaydedildi. Giriş yapınca Delux Cloud Vault'a da saklayabilirsin.");
      return true;
    }
    setAssetSaving(true);
    try{
      const response=await fetch(API+"/api/v1/texture-studio/assets",{
        method:"POST",credentials:"include",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          id:assetId,kind,name:safe,path:assetPath,version,resolution,data,preview_data:previewData,
          faces:facesToSave,
          block_id:kind==="block"?(blockMeta?.blockId||("minecraft:"+safe)):null,
          block_models:kind==="block"?Object.fromEntries((blockMeta?.modelSet||[]).map(item=>[item.id,item.model])):{},
          blockstate_data:kind==="block"?(blockMeta?.blockState||null):null
        })
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.detail||"Bulut kaydı tamamlanamadı.");
      const savedAsset=result.asset;
      setCloudAssets(old=>[savedAsset,...old.filter(x=>!(x.version===savedAsset.version&&x.path===savedAsset.path))]);
      setAssets(old=>old.map(x=>(x.version||version)===version&&x.path===assetPath?{...x,id:savedAsset.id}:x));
      say("Doku kaydedildi · Tarayıcı + Delux Cloud Vault.");
      return true;
    }catch(error){
      say("Doku bu tarayıcıya kaydedildi; bulut eşitlemesi başarısız: "+(error.message||"API yanıt vermedi."),true);
      return true;
    }finally{setAssetSaving(false);}
  };
  const removeAsset=async asset=>{
    const assetVersion=asset.version||version;
    const cloudRecord=cloudAssets.find(x=>x.version===assetVersion&&x.path===asset.path);
    if((asset.cloud||cloudRecord)&&user){
      try{
        const cloudId=cloudRecord?.id||asset.id;
        const response=await fetch(API+"/api/v1/texture-studio/assets/"+encodeURIComponent(cloudId),{method:"DELETE",credentials:"include"});
        if(!response.ok&&response.status!==404){
          const result=await response.json().catch(()=>({}));
          throw new Error(result.detail||"Bulut kaydı silinemedi.");
        }
      }catch(error){say(error.message||"Bulut kaydı silinemedi.",true);return;}
    }
    setAssets(old=>old.filter(x=>!((x.version||version)===assetVersion&&x.path===asset.path)));
    setCloudAssets(old=>old.filter(x=>!(x.version===assetVersion&&x.path===asset.path)));
    say("Doku arşivden kaldırıldı.");
  };
  const editAsset=async asset=>{
    if(dirty&&!window.confirm("Kaydedilmemiş değişiklikler var. Arşivdeki doku açılsın mı?"))return;
    try{
      let fullAsset=asset;
      if(!fullAsset.data&&fullAsset.cloud){
        const response=await fetch(API+"/api/v1/texture-studio/assets/"+encodeURIComponent(fullAsset.id),{credentials:"include"});
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(result.detail||"Bulut dokusu açılamadı.");
        fullAsset=result.asset;
      }
      const restoredFaces=fullAsset.faces&&typeof fullAsset.faces==="object"?fullAsset.faces:{};
      const targetVersion=FORMATS[fullAsset.version]?fullAsset.version:version;
      const targetFace=restoredFaces.front?"front":(Object.keys(restoredFaces)[0]||"front");
      const openData=restoredFaces[targetFace]||fullAsset.data;
      if(!openData)throw new Error("Doku görseli bulunamadı.");
      setVersion(targetVersion);
      setKind(fullAsset.kind);setName(fullAsset.name);setPath(fullAsset.path);
      setFaceTextures(restoredFaces);
      setBlockMeta(fullAsset.blockMeta||{
        blockId:fullAsset.block_id||null,
        blockState:fullAsset.blockstate_data||null,
        modelSet:Object.entries(fullAsset.block_models||{}).map(([id,model])=>({id,model})),
        modelRefs:Object.keys(fullAsset.block_models||{})
      });
      setSelectedFace(targetFace);setDirty(false);
      if(Number(fullAsset.resolution)!==resolution&&[16,32,64,128].includes(Number(fullAsset.resolution))){
        resizeDraft.current=openData;setResolution(Number(fullAsset.resolution));
      }else await loadDraft(openData);
      say(fullAsset.name+" dokusu arşivden 3D editöre açıldı.");
    }catch(error){say(error.message||"Doku açılamadı.",true);}
  };
  const archiveAssets=useMemo(()=>{
    const merged=new Map();
    for(const asset of assets){
      const key=(asset.version||version)+"::"+asset.path;
      merged.set(key,{...asset,version:asset.version||version});
    }
    for(const asset of cloudAssets){
      const key=asset.version+"::"+asset.path;
      const local=merged.get(key);
      merged.set(key,{
        ...asset,
        ...(local?.data?{data:local.data}:{}),
        ...(local?.faces?{faces:local.faces}:{}),
        ...(local?.blockMeta?{blockMeta:local.blockMeta}:{}),
        cloud:true
      });
    }
    return Array.from(merged.values()).sort((a,b)=>String(b.updated_at||b.updatedAt||"").localeCompare(String(a.updated_at||a.updatedAt||"")));
  },[assets,cloudAssets,version]);
  const visibleArchiveAssets=useMemo(()=>{
    const query=libraryQuery.trim().toLocaleLowerCase("tr");
    return archiveAssets.filter(asset=>
      (libraryVersion==="all"||asset.version===version)&&
      (libraryKind==="all"||asset.kind===libraryKind)&&
      (!query||(asset.name+" "+asset.path+" "+asset.version).toLocaleLowerCase("tr").includes(query))
    );
  },[archiveAssets,libraryVersion,libraryKind,libraryQuery,version]);
  const exportPack=async()=>{
    try{
      setBusy(true);
      const currentCanvasData=canvasRef.current.toDataURL("image/png");
      const facesForExport=kind==="block"?{...faceTextures,[selectedFace]:currentCanvasData}:{};
      const activeTexture={
        kind,name:safeName(name).split("/").pop(),path,version,resolution,
        data:kind==="block"?(facesForExport.front||facesForExport.back||currentCanvasData):currentCanvasData,
        faces:facesForExport,blockMeta
      };
      const savedForVersion=archiveAssets.filter(item=>item.version===version&&item.path!==activeTexture.path);
      const hydrated=await Promise.all(savedForVersion.map(async asset=>{
        if(asset.data&&asset.faces)return asset;
        if(!asset.cloud&&asset.data)return asset;
        if(!asset.cloud)throw new Error(asset.name+" görsel verisi bulunamadı.");
        const response=await fetch(API+"/api/v1/texture-studio/assets/"+encodeURIComponent(asset.id),{credentials:"include"});
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(result.detail||asset.name+" bulut dokusu alınamadı.");
        const full=result.asset||{};
        return {
          ...asset,...full,
          blockMeta:full.blockMeta||{
            blockId:full.block_id||null,
            blockState:full.blockstate_data||null,
            modelSet:Object.entries(full.block_models||{}).map(([id,model])=>({id,model})),
            modelRefs:Object.keys(full.block_models||{})
          }
        };
      }));
      const items=[...hydrated,activeTexture];
      const files=[{name:"pack.mcmeta",bytes:new TextEncoder().encode(packMetadata(version,description))}],paths=new Set(["pack.mcmeta"]);
      const addFile=(target,source)=>{
        if(!target.startsWith("assets/minecraft/")||target.includes("..")||target.includes("\\\\"))throw new Error("Geçersiz kaynak paketi yolu: "+target);
        if(paths.has(target))throw new Error("ZIP içinde tekrarlanan dosya yolu: "+target);
        paths.add(target);
        files.push({name:target,bytes:source instanceof Uint8Array?source:fromDataUrl(source)});
      };
      const addBlockAsset=asset=>{
        const meta=asset.blockMeta||{
          blockId:asset.block_id||("minecraft:"+asset.name),
          blockState:asset.blockstate_data||null,
          modelSet:Object.entries(asset.block_models||{}).map(([id,model])=>({id,model})),
          modelRefs:Object.keys(asset.block_models||{})
        };
        const blockId=String(meta.blockId||asset.block_id||("minecraft:"+asset.name)).replace(/^minecraft:/,"");
        const cleanBlock=safeName(blockId).replace(/\\/g,"_").replace(/\//g,"_");
        const textureFolder=compare(version,"1.13")>=0?"block":"blocks";
        const textureRefs={};
        for(const face of BLOCK_FACES){
          const source=asset.faces?.[face.id]||asset.data;
          if(!source)continue;
          const textureName="dht/"+cleanBlock+"_"+face.minecraft;
          addFile("assets/minecraft/textures/"+textureFolder+"/"+textureName+".png",source);
          textureRefs[face.minecraft]=textureFolder+"/"+textureName;
        }
        if(!Object.keys(textureRefs).length)return;
        const modelSet=Array.isArray(meta.modelSet)?meta.modelSet:[];
        const modelRefs=Array.isArray(meta.modelRefs)?meta.modelRefs:[];
        const sourceModels=modelSet.length?modelSet:(modelRefs.length?modelRefs.map(id=>({id,model:null})):[]);
        if(!sourceModels.length)sourceModels.push({id:"block/"+cleanBlock,model:null});
        const modelMap={},newModelIds=[];
        sourceModels.forEach((sourceModel,index)=>{
          const oldId=String(sourceModel.id||("block/"+cleanBlock)).replace(/^minecraft:/,"");
          const newId="minecraft:block/dht/"+cleanBlock+"_"+index;
          const modelPath="assets/minecraft/models/block/dht/"+cleanBlock+"_"+index+".json";
          const model=sourceModel.model?JSON.parse(JSON.stringify(sourceModel.model)):{};
          const hasElements=Array.isArray(model.elements);
          model.textures={...(model.textures||{})};
          if(hasElements){
            for(const face of BLOCK_FACES){
              model.textures["dht_"+face.minecraft]=textureRefs[face.minecraft]||textureRefs.south||textureRefs.north||textureFolder+"/dht/"+cleanBlock+"_south";
            }
            for(const element of model.elements){
              if(!element?.faces)continue;
              for(const face of BLOCK_FACES){
                if(element.faces[face.minecraft])element.faces[face.minecraft].texture="#dht_"+face.minecraft;
              }
            }
          }else{
            model.parent="minecraft:block/cube";
            delete model.elements;
            for(const face of BLOCK_FACES){
              model.textures[face.minecraft]=textureRefs[face.minecraft]||textureRefs.south||textureRefs.north||textureFolder+"/dht/"+cleanBlock+"_south";
            }
            model.textures.particle=textureRefs.south||textureRefs.north||textureFolder+"/dht/"+cleanBlock+"_south";
          }
          addFile(modelPath,new TextEncoder().encode(JSON.stringify(model)));
          modelMap[oldId]=newId;
          modelMap["minecraft:"+oldId]=newId;
          newModelIds.push(newId);
        });
        const rewriteState=value=>{
          if(Array.isArray(value))return value.map(rewriteState);
          if(!value||typeof value!=="object")return value;
          const next={};
          for(const [key,child] of Object.entries(value)){
            if(key==="model"&&typeof child==="string"){
              const normalized=child.replace(/^minecraft:/,"");
              next[key]=modelMap[normalized]||newModelIds[0];
            }else next[key]=rewriteState(child);
          }
          return next;
        };
        const state=meta.blockState||asset.blockstate_data;
        const exportedState=state?rewriteState(state):{variants:{"":{model:newModelIds[0]}}};
        addFile("assets/minecraft/blockstates/"+blockId+".json",new TextEncoder().encode(JSON.stringify(exportedState)));
      };
      for(const asset of items){
        if(asset.kind==="block"&&asset.faces&&Object.keys(asset.faces).length){
          addBlockAsset(asset);
          continue;
        }
        let target=asset.path,source=asset.data;
        if(asset.kind==="crosshair"&&compare(version,"1.20.2")<0){
          if(!atlas)throw new Error("1.8–1.20.1 için vanilla icons.png atlasını yüklemelisin.");
          const base=await imageFromUrl(atlas),cross=await imageFromUrl(asset.data),merged=document.createElement("canvas");
          merged.width=base.naturalWidth;merged.height=base.naturalHeight;const context=merged.getContext("2d");context.imageSmoothingEnabled=false;
          context.drawImage(base,0,0);context.drawImage(cross,0,0,16,16);source=merged.toDataURL("image/png");target="assets/minecraft/textures/gui/icons.png";
        }
        addFile(target,source);
      }
      const blob=makeZip(files),url=URL.createObjectURL(blob),anchor=document.createElement("a");
      anchor.href=url;anchor.download=safeName(projectName).replace(/\\//g,"-")+"-"+version+".zip";
      document.body.appendChild(anchor);anchor.click();anchor.remove();window.setTimeout(()=>URL.revokeObjectURL(url),2000);
      say("Resource Pack ZIP hazır · "+formatBytes(blob.size)+" · "+files.length+" dosya");
    }catch(error){say(error.message||"ZIP oluşturulamadı.",true);}
    finally{setBusy(false);}
  };
  const saveProject=async()=>{
    if(!user){say("Cloud Vault için Delux hesabına giriş yap.",true);return;}
    try{
      setBusy(true);
      const body={id:projectId,name:projectName,version,data:{description,resolution,kind,color,textureName:name,path,assets,atlas,draft:canvasRef.current.toDataURL("image/png"),faceTextures,selectedFace,blockMeta,brushSize,mirrorX,mirrorY}};
      const response=await fetch(API+"/api/v1/texture-studio/projects",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.detail||"Proje kaydedilemedi.");
      say("Proje Delux hesabına kaydedildi.");
      const list=await fetch(API+"/api/v1/texture-studio/projects",{credentials:"include"}).then(r=>r.ok?r.json():{projects:[]});
      setProjects(list.projects||[]);
    }catch(error){say(error.message,true);}
    finally{setBusy(false);}
  };
  const openProject=async projectIdToOpen=>{
    if(!projectIdToOpen)return;
    try{
      const response=await fetch(API+"/api/v1/texture-studio/projects/"+encodeURIComponent(projectIdToOpen),{credentials:"include"});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.detail||"Proje açılamadı.");
      const p=data.project||{},d=p.data||{};
      setProjectId(p.id);setProjectName(p.name);setDescription(d.description||"");
      setVersion(FORMATS[p.version]?p.version:"1.8");setKind(CATEGORIES.some(x=>x.id===d.kind)?d.kind:"block");
      setColor(d.color||"#52d88b");setName(d.textureName||"custom_block");
      setResolution([16,32,64,128].includes(Number(d.resolution))?Number(d.resolution):16);
      setPath(d.path||"assets/minecraft/textures/blocks/custom_block.png");setAssets(Array.isArray(d.assets)?d.assets.map(asset=>({...asset,version:asset.version||p.version||"1.8"})):[]);
      setAtlas(d.atlas||"");setFaceTextures(d.faceTextures||{});setSelectedFace(d.selectedFace||"front");setBlockMeta(d.blockMeta||null);setBrushSize(Math.max(1,Math.min(8,Number(d.brushSize)||1)));setMirrorX(Boolean(d.mirrorX));setMirrorY(Boolean(d.mirrorY));
      resizeDraft.current=d.draft||"";if(d.draft&&Number(d.resolution)===resolution)await loadDraft(d.draft);
      say("Proje açıldı.");
    }catch(error){say(error.message,true);}
  };
  const downloadCurrentFace=()=>{
    if(!canvasRef.current)return;
    const anchor=document.createElement("a");
    anchor.href=canvasRef.current.toDataURL("image/png");
    anchor.download=safeName(name).split("/").pop()+"-"+(kind==="block"?selectedFace:"texture")+"-"+version+".png";
    document.body.appendChild(anchor);anchor.click();anchor.remove();
    say("PNG dışa aktarıldı.");
  };
  const uploadAtlas=file=>{
    if(!file)return;
    if(file.type!=="image/png"||file.size>8*1024*1024){say("Atlas PNG olmalı ve 8 MB sınırını aşmamalı.",true);return;}
    const reader=new FileReader();reader.onload=()=>setAtlas(String(reader.result));reader.readAsDataURL(file);
  };
  const generateAI=async()=>{
    const prompt=document.getElementById("dht-texture-prompt")?.value?.trim()||"";
    if(!isVip){say("AI ile doku oluşturma yalnızca VIP üyeler için.",true);return;}
    if(!aiConfigured){say("Delux AI görsel servisi henüz hazır değil.",true);return;}
    if(prompt.length<4){say("En az 4 karakterlik bir tasarım açıklaması yaz.",true);return;}
    try{
      setBusy(true);setAiMessage("Delux AI doku hazırlıyor…");
      const response=await fetch(API+"/api/v1/texture-studio/ai/generate",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt,kind})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.detail||"AI görseli üretilemedi.");
      await loadDraft("data:"+(data.mime_type||"image/png")+";base64,"+data.image_base64);
      if(kind==="block"&&canvasRef.current)setFaceTextures(old=>({...old,[selectedFace]:canvasRef.current.toDataURL("image/png")}));
      setDirty(true);
      setAiMessage("Görsel hazır. İncele ve kütüphaneye ekle.");say("AI dokusu editöre aktarıldı.");
    }catch(error){setAiMessage(error.message);say(error.message,true);}
    finally{setBusy(false);}
  };

  return <div className="texture-studio">
    <section className="ts-hero">
      <div className="ts-hero-copy">
        <div className="ts-eyebrow"><span/> DELUX CREATIVE LAB <i>·</i> MINECRAFT JAVA</div>
        <h1>TEXTURE <em>STUDIO</em></h1>
        <p>Kendi kaynak paketini piksel piksel tasarla. Sürümünü seç, dokularını kaydet ve tek ZIP ile dışa aktar.</p>
        <div className="ts-hero-tags"><span><CheckCircle2 size={13}/> Pixel editör</span><span><Layers3 size={13}/> Doku kütüphanesi</span><span><FileArchive size={13}/> Resource Pack ZIP</span></div>
      </div>
      <div className="ts-hero-art"><div className="ts-orbit ts-orbit-one"/><div className="ts-orbit ts-orbit-two"/><div className="ts-cube">▧</div><span>DELUX / PIXEL LAB</span></div>
    </section>

    <section className="ts-project-bar">
      <div className="ts-project-title"><span className="ts-project-icon"><FolderOpen size={18}/></span><div><small>AKTİF PROJE</small><strong>{projectName}</strong></div></div>
      <div className="ts-project-fields">
        <input value={projectName} onChange={e=>setProjectName(e.target.value)} maxLength={70} aria-label="Paket adı"/>
        <select value={version} onChange={e=>changeVersion(e.target.value)} aria-label="Minecraft sürümü">{availableVersions.map(item=><option key={item.id} value={item.id}>Java {item.id}{item.id===latestRelease?" · EN SON":""}</option>)}</select>
        <span className="ts-format">FORMAT <b>{getPackFormat(version)}</b></span>
      </div>
      <div className="ts-project-actions"><button className="ts-button ts-button-soft" onClick={saveProject} disabled={busy}><Save size={14}/> Kaydet</button><button className="ts-button ts-button-primary" onClick={exportPack} disabled={busy}><Download size={14}/> ZIP İndir</button></div>
    </section>

    <MinecraftTextureCatalog version={version} kind={kind} selectedPath={path} activeTextureData={draft} activeFaceTextures={faceTextures} currentFace={selectedFace} onSelectFace={selectBlockFace} onSelect={selectCatalogTexture} onSaveCurrent={saveTexture} saving={assetSaving} notify={notify}/>

    <div className="ts-main-grid">
      <aside className="ts-left-panel">
        <div className="ts-panel-heading"><span>DOKU KATEGORİLERİ</span><b>{String(assets.length).padStart(2,"0")}</b></div>
        <div className="ts-category-list">{CATEGORIES.map(item=><button key={item.id} className={kind===item.id?"active":""} onClick={()=>changeCategory(item.id)}>
          <span className={"ts-category-icon ts-icon-"+item.id}>{item.icon}</span><span><b>{item.label}</b><small>{item.desc}</small></span>
        </button>)}</div>
        <div className="ts-library-heading"><span>PAKETTEKİ DOKULAR</span><b>{assets.length}</b></div>
        <div className="ts-assets">{assets.length===0?<div className="ts-empty-assets"><ImagePlus size={21}/><span>Henüz doku eklenmedi.</span></div>:
          assets.map(asset=><div className="ts-asset" key={asset.id}>
            <button className="ts-asset-preview" onClick={()=>editAsset(asset)} title="Düzenle"><img src={asset.data} alt=""/></button>
            <button className="ts-asset-name" onClick={()=>editAsset(asset)}><b>{asset.name}</b><small>{asset.kind.toUpperCase()} · JAVA {asset.version||version}</small></button>
            <button className="ts-asset-delete" onClick={()=>removeAsset(asset)} aria-label="Sil"><Trash2 size={14}/></button>
          </div>)}
        </div>
        <div className="ts-left-footer"><span/> TARAYICIYA OTOMATİK KAYIT</div>
      </aside>

      <section className="ts-editor-panel">
        <div className="ts-editor-head"><div><small>PIXEL WORKSPACE / {kind.toUpperCase()}</small><h2>{selectedCategory.label} editörü{kind==="block"?" · "+(BLOCK_FACES.find(face=>face.id===selectedFace)?.label||"ÖN YÜZ"):""}</h2></div><div className="ts-editor-stats"><span>{resolution} × {resolution} PX</span><span>JAVA {version}</span></div></div>
        {kind==="block"&&<div className="ts-face-workbench">
          <div className="ts-face-workbench-head"><div><small>3D BLOCK SURFACE MAP</small><b>Boyanacak yüzü seç</b></div><span>{BLOCK_FACES.filter(face=>faceTextures[face.id]).length}/6 HAZIR</span></div>
          <div className="ts-face-workbench-tabs">{BLOCK_FACES.map(face=><button type="button" key={face.id} className={selectedFace===face.id?"active":""} onClick={()=>selectBlockFace(face.id)}>
            <span className={"ts-face-chip ts-face-chip-"+face.id}/><b>{face.label}</b><small>{face.minecraft.toUpperCase()}</small>
          </button>)}</div>
        </div>}
        <div className="ts-toolbar">
          <div className="ts-tool-group">
            <button className={tool==="pen"?"active":""} onClick={()=>setTool("pen")} title="Kalem"><Brush size={16}/></button>
            <button className={tool==="eraser"?"active":""} onClick={()=>setTool("eraser")} title="Silgi"><Eraser size={16}/></button>
            <button className={tool==="fill"?"active":""} onClick={()=>setTool("fill")} title="Boya kovası"><PaintBucket size={16}/></button>
            <button className={tool==="picker"?"active":""} onClick={()=>setTool("picker")} title="Renk seçici"><Pipette size={16}/></button>
          </div>
          <div className="ts-tool-group"><button onClick={undo} disabled={!history.current.length} title="Geri al (Ctrl+Z)"><Undo2 size={16}/></button><button onClick={redo} disabled={!redoStack.current.length} title="Yinele (Ctrl+Y)"><Redo2 size={16}/></button><button onClick={()=>{snapshot();canvasRef.current.getContext("2d").clearRect(0,0,resolution,resolution);const nextData=canvasRef.current.toDataURL("image/png");setDraft(nextData);if(kind==="block")setFaceTextures(old=>({...old,[selectedFace]:nextData}));setDirty(true);}} title="Temizle"><Trash2 size={15}/></button></div>
          <label className="ts-brush-control">FIRÇA <input type="range" min="1" max="8" value={brushSize} onChange={e=>setBrushSize(Number(e.target.value))}/><b>{brushSize}px</b></label>
          <label className="ts-symmetry-toggle"><input type="checkbox" checked={mirrorX} onChange={e=>setMirrorX(e.target.checked)}/> X</label>
          <label className="ts-symmetry-toggle"><input type="checkbox" checked={mirrorY} onChange={e=>setMirrorY(e.target.checked)}/> Y</label>
          <label className="ts-grid-toggle"><input type="checkbox" checked={gridVisible} onChange={e=>setGridVisible(e.target.checked)}/><Grid3X3 size={14}/> Izgara</label>
        </div>
        <div className="ts-canvas-space">
          <div className="ts-canvas-frame"><canvas ref={canvasRef} className="ts-draw-canvas" width={resolution} height={resolution}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onContextMenu={e=>e.preventDefault()} aria-label="Piksel çizim alanı"/>
            <canvas ref={gridRef} className={"ts-grid-canvas"+(gridVisible?"":" ts-grid-hidden")} width={resolution} height={resolution}/>
          </div>
          <div className="ts-canvas-caption"><span><i/> ÇİZİM ALANI AKTİF</span><span>Sol tık boya · Sağ tık sil · B/E/G/I araç · Ctrl+Z geri al</span></div>
        </div>
        <div className="ts-canvas-bottom">
          <label className="ts-select-resolution">ÇÖZÜNÜRLÜK<select value={resolution} onChange={e=>changeResolution(e.target.value)}>{[16,32,64,128].map(n=><option key={n} value={n}>{n} × {n}</option>)}</select></label>
          <label className="ts-upload-button"><Upload size={14}/> PNG İçe Aktar<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{importImage(e.target.files?.[0]);e.target.value="";}}/></label>
          <button className="ts-download-png" onClick={downloadCurrentFace}><Download size={14}/> YÜZÜ PNG İNDİR</button>
          <button className="ts-save-asset" onClick={saveTexture} disabled={assetSaving}><Layers3 size={14}/> {assetSaving?"KAYDEDİLİYOR":kind==="block"?"6 YÜZÜ KAYDET":"DOKUYU KAYDET"}</button>
        </div>
      </section>

      <aside className="ts-right-panel">
        <div className="ts-inspector-title"><div><small>TEXTURE PROPERTIES</small><h3>Doku ayarları</h3></div><span><Palette size={18}/></span></div>
        <label className="ts-field">DOKU ADI<input value={name} onChange={e=>{setName(e.target.value);setPath(texturePath(kind,e.target.value,version));}} maxLength={72}/></label>
        <label className="ts-field">RESOURCE PACK DOSYA YOLU<input value={path} onChange={e=>setPath(e.target.value)} spellCheck="false"/></label>
        <div className="ts-color-label">AKTİF RENK</div><div className="ts-color-picker"><input type="color" value={color} onChange={e=>setColor(e.target.value)}/><code>{color.toUpperCase()}</code></div>
        <div className="ts-palette">{COLORS.map(c=><button key={c} style={{background:c}} className={color.toLowerCase()===c?"selected":""} onClick={()=>setColor(c)} aria-label={c}/>)}</div>
        <div className="ts-divider"/>
        <div className="ts-import-heading"><b>GÖRSEL / ATLAS</b><small>PNG, JPG, WebP · 4 MB</small></div>
        <label className="ts-dropzone"><ImagePlus size={19}/><span>Görsel yükle</span><small>Var olan görseli tuvale aktar</small><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{importImage(e.target.files?.[0]);e.target.value="";}}/></label>
        {kind==="crosshair"&&compare(version,"1.20.2")<0&&<div className="ts-legacy-note"><b>Eski sürüm atlası</b><small>1.8–1.20.1 için vanilla icons.png yükle. Crosshair ilk 16×16 alana işlenir.</small><label className="ts-upload-button"><Upload size={13}/> icons.png<input type="file" accept="image/png" onChange={e=>{const file=e.target.files?.[0];if(file&&file.type==="image/png"&&file.size<=8*1024*1024){const r=new FileReader();r.onload=()=>setAtlas(String(r.result));r.readAsDataURL(file);}else if(file)say("Atlas PNG ve en fazla 8 MB olmalı.",true);e.target.value="";}}/></label>{atlas&&<span className="ts-atlas-ready"><CheckCircle2 size={13}/> Atlas yüklendi</span>}</div>}
        <div className="ts-divider"/>
        <div className="ts-ai-card">
          <div className="ts-ai-title"><span><WandSparkles size={17}/></span><div><b>AI TEXTURE LAB</b><small>Delux Workers AI</small></div><em>VIP</em></div>
          <textarea id="dht-texture-prompt" rows={3} maxLength={500} placeholder="Örn: yosun desenli taş blok, temiz piksel sanat stili..."/>
          <button className="ts-ai-button" disabled={!isVip||!aiConfigured||busy} onClick={generateAI}>{busy?<RefreshCw size={14} className="ts-spin"/>:<Sparkles size={14}/>} AI İLE DOKU OLUŞTUR</button>
          {!isVip?<div className="ts-ai-note"><LockKeyhole size={13}/> Bu özellik yalnızca VIP üyeler içindir.</div>:!aiConfigured?<div className="ts-ai-note"><LockKeyhole size={13}/> Görsel servisi henüz etkin değil.</div>:<div className="ts-ai-note"><ShieldCheck size={13}/> Delux VIP oturumu ile korumalı.</div>}
          {aiMessage&&<p className="ts-ai-message">{aiMessage}</p>}
        </div>
        <label className="ts-field ts-description-field">PAKET AÇIKLAMASI<textarea rows={2} maxLength={120} value={description} onChange={e=>setDescription(e.target.value)}/></label>
      </aside>
    </div>

    <div className="ts-bottom-grid">
      <section className="ts-bottom-card"><div className="ts-bottom-card-head"><div><small>DELUX CLOUD VAULT</small><h3>Projelerim</h3></div><span>{projects.length} KAYIT</span></div>
        <div className="ts-cloud-row"><select value={selectedProject} onChange={e=>setSelectedProject(e.target.value)}><option value="">Kayıtlı projeyi seç</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name} · {p.version}</option>)}</select><button onClick={()=>openProject(selectedProject)} disabled={!selectedProject}><FolderOpen size={14}/> Aç</button><button onClick={saveProject} disabled={busy}><Save size={14}/> Kaydet</button></div>
        <p>{user?"Projeler Delux hesabına özel saklanır.":"Bulut kaydı için Delux hesabına giriş yap."}</p>
      </section>
      <section className="ts-bottom-card ts-export-card"><div><small>RESOURCE PACK BUILDER</small><h3>Paketi dışa aktar</h3><p>{assets.length} kayıtlı doku · Java {version} · ZIP boyutu: anlık oluşturulur</p></div><button className="ts-button ts-button-primary" onClick={exportPack} disabled={busy}><Download size={14}/> ZIP OLUŞTUR</button></section>
    </div>
    <section className="ts-vault">
      <div className="ts-vault-head">
        <div className="ts-vault-title">
          <span className="ts-vault-icon"><Layers3 size={20}/></span>
          <div><small>DELUX CLOUD + LOCAL LIBRARY</small><h2>KAYITLI DOKU KASASI</h2><p>Boyadığın blokları ve eşyaları burada bul, başka sürüme geçmeden geri aç veya resource pack'e ekle.</p></div>
        </div>
        <div className="ts-vault-count"><b>{archiveAssets.length}</b><span>KAYITLI DOKU</span></div>
      </div>
      <div className="ts-vault-controls">
        <label className="ts-vault-search"><Search size={15}/><input value={libraryQuery} onChange={e=>setLibraryQuery(e.target.value)} placeholder="Doku adı, dosya yolu veya sürüm ara…"/></label>
        <select value={libraryVersion} onChange={e=>setLibraryVersion(e.target.value)} aria-label="Arşiv sürümü">
          <option value="active">AKTİF SÜRÜM · JAVA {version}</option>
          <option value="all">TÜM SÜRÜMLER</option>
        </select>
        <select value={libraryKind} onChange={e=>setLibraryKind(e.target.value)} aria-label="Doku türü">
          <option value="all">TÜM TÜRLER</option>
          {CATEGORIES.map(item=><option key={item.id} value={item.id}>{item.label.toUpperCase()}</option>)}
        </select>
      </div>
      {visibleArchiveAssets.length===0
        ? <div className="ts-vault-empty"><FolderOpen size={26}/><b>Bu filtrede kayıtlı doku yok</b><span>Bir blok seç, tuvali düzenle ve “DOKUYU KAYDET” düğmesine bas. Kayıtların burada listelenecek.</span></div>
        : <div className="ts-vault-grid">
          {visibleArchiveAssets.map(asset=><article className="ts-vault-asset" key={(asset.version||"")+"::"+asset.path}>
            <button className="ts-vault-preview" onClick={()=>editAsset(asset)} title="Dokuyu editörde aç">
              <img src={asset.data||asset.preview_data||""} alt={asset.name}/>
              <span>{asset.cloud?"CLOUD VAULT":"LOCAL SAVE"}</span>
            </button>
            <div className="ts-vault-asset-info">
              <b>{asset.name}</b>
              <small>{asset.kind.toUpperCase()} · JAVA {asset.version}</small>
              <code>{asset.path}</code>
            </div>
            <div className="ts-vault-asset-actions">
              <button type="button" onClick={()=>editAsset(asset)}><Brush size={13}/> DÜZENLE</button>
              <button type="button" className="danger" onClick={()=>removeAsset(asset)}><Trash2 size={13}/> SİL</button>
            </div>
          </article>)}
        </div>}
      <div className="ts-vault-foot"><ShieldCheck size={14}/><span>Yerel kayıtlar bu tarayıcıda, bulut kayıtları Delux hesabında korunur. Aynı sürüm + dosya yolu kaydedilirse eski kayıt güncellenir.</span></div>
    </section>
    {notice&&<div className="ts-inline-notice"><CheckCircle2 size={15}/>{notice}</div>}
  </div>;
}
