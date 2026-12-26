import React,{useEffect,useMemo,useRef,useState} from "react";
import {Circle,Download,Layers,Plus,Redo2,Save,Square,Trash2,Type,Undo2,WandSparkles,Box,FileText,RefreshCw,Eye,EyeOff,Lock,Unlock,ArrowUp,ArrowDown} from "lucide-react";
import "./logo-lab.css";

const API_BASE=(import.meta.env.VITE_API_BASE_URL||"https://deluxhacktools-api.onrender.com").replace(new RegExp("/+$"),"");
const W=900,H=620;
const starter=[
 {id:"symbol",type:"circle",x:450,y:220,r:72,fill:"#8b5cf6",stroke:"#c4b5fd",strokeWidth:5},
 {id:"initial",type:"text",x:450,y:245,text:"D",fill:"#fff",fontSize:88,fontWeight:800},
 {id:"name",type:"text",x:450,y:385,text:"DELUX",fill:"#fff",fontSize:68,fontWeight:800,letterSpacing:12},
 {id:"tag",type:"text",x:450,y:432,text:"CREATIVE TECHNOLOGY",fill:"#b69aff",fontSize:17,fontWeight:600,letterSpacing:5}
];
const id=()=>Math.random().toString(36).slice(2,10);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const serialize=node=>new XMLSerializer().serializeToString(node);

function makeSvg(items,transparent,bgColor="#10121c"){
 const body=items.filter(o=>!o.hidden).map(o=>{
  if(o.type==="svg")return '<g transform="translate('+(o.x-450)+' '+(o.y-310)+') scale('+(o.scale||1)+')" opacity="'+(o.opacity??1)+'">'+o.markup+'</g>';
  const common='fill="'+esc(o.fill||"#fff")+'" opacity="'+(o.opacity??1)+'"';
  if(o.type==="text")return '<text x="'+o.x+'" y="'+o.y+'" text-anchor="middle" font-family="Arial,sans-serif" font-size="'+o.fontSize+'" font-weight="'+(o.fontWeight||600)+'" letter-spacing="'+(o.letterSpacing||0)+'" '+common+'>'+esc(o.text)+'</text>';
  if(o.type==="rect")return '<rect x="'+(o.x-o.w/2)+'" y="'+(o.y-o.h/2)+'" width="'+o.w+'" height="'+o.h+'" rx="'+(o.rx||0)+'" '+common+'/>';
  return '<circle cx="'+o.x+'" cy="'+o.y+'" r="'+(o.r||40)+'" '+common+' stroke="'+esc(o.stroke||"none")+'" stroke-width="'+(o.strokeWidth||0)+'"/>';
 }).join("");
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'">'+(transparent?"":'<rect width="100%" height="100%" fill="'+esc(bgColor)+'"/>')+body+'</svg>';
}

function recolorSvgMarkup(markup,color){
 try{
  const doc=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">'+markup+'</svg>',"image/svg+xml");
  if(doc.querySelector("parsererror"))return markup;
  doc.querySelectorAll("path,rect,circle,ellipse,polygon,polyline,line,text,tspan").forEach(node=>{
   const tag=node.localName;
   if(tag==="line"||tag==="polyline")node.setAttribute("stroke",color);
   else node.setAttribute("fill",color);
  });
  return [...doc.documentElement.childNodes].map(serialize).join("");
 }catch{return markup;}
}

async function buildBrandKitPdf(svgMarkup,brandTitle){
 const svgUrl=URL.createObjectURL(new Blob([svgMarkup],{type:"image/svg+xml;charset=utf-8"}));
 try{
  const image=await new Promise((resolve,reject)=>{
   const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=svgUrl;
  });
  const canvas=document.createElement("canvas");
  canvas.width=1240;canvas.height=1754;
  const ctx=canvas.getContext("2d");
  if(!ctx)throw new Error("PDF görsel alanı oluşturulamadı.");
  ctx.fillStyle="#090b14";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle="#171329";ctx.fillRect(0,0,canvas.width,18);
  ctx.fillStyle="#a78bfa";ctx.font="700 28px Arial";ctx.fillText("DELUX / CREATIVE SYSTEM",88,116);
  ctx.fillStyle="#f8fafc";ctx.font="800 66px Arial";ctx.fillText("BRAND KIT",88,205);
  ctx.fillStyle="#a5a2bd";ctx.font="400 30px Arial";ctx.fillText(String(brandTitle||"Brand identity").slice(0,48),90,263);
  ctx.strokeStyle="#39334e";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(88,300);ctx.lineTo(1152,300);ctx.stroke();
  ctx.fillStyle="#111421";ctx.fillRect(88,360,1064,680);
  const maxW=980,maxH=610,scale=Math.min(maxW/image.width,maxH/image.height);
  const drawW=image.width*scale,drawH=image.height*scale;
  ctx.drawImage(image,(canvas.width-drawW)/2,390+(610-drawH)/2,drawW,drawH);
  ctx.fillStyle="#b8a2ff";ctx.font="700 24px Arial";ctx.fillText("PRIMARY LOGO / MASTER VECTOR",90,1110);
  ctx.fillStyle="#a5a2bd";ctx.font="400 22px Arial";ctx.fillText("Core palette",90,1180);
  const palette=[["VIOLET","#8b5cf6"],["ELECTRIC CYAN","#22d3ee"],["MAGENTA","#ec4899"],["OFF WHITE","#f8fafc"]];
  palette.forEach((item,index)=>{
   const x=90+index*270;
   ctx.fillStyle=item[1];ctx.beginPath();ctx.roundRect(x,1220,64,64,14);ctx.fill();
   ctx.fillStyle="#f8fafc";ctx.font="700 18px Arial";ctx.fillText(item[0],x,1325);
   ctx.fillStyle="#9694ad";ctx.font="400 17px Arial";ctx.fillText(item[1],x,1356);
  });
  ctx.fillStyle="#b8a2ff";ctx.font="700 24px Arial";ctx.fillText("IDENTITY NOTES",90,1460);
  ctx.fillStyle="#a5a2bd";ctx.font="400 19px Arial";
  ctx.fillText("Use the primary mark on clean, high-contrast surfaces.",90,1510);
  ctx.fillText("Keep clear space around the emblem and wordmark.",90,1545);
  ctx.fillText("Master artwork supplied as editable SVG and 2x PNG.",90,1580);
  ctx.fillStyle="#66627d";ctx.font="400 16px Arial";ctx.fillText("Generated with DELUX LOGO LAB",90,1680);
  const data=canvas.toDataURL("image/jpeg",0.94).split(",")[1];
  const binary=atob(data),jpeg=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)jpeg[i]=binary.charCodeAt(i);
  const encoder=new TextEncoder(),parts=[];let byteOffset=0;
  const addBytes=bytes=>{parts.push(bytes);byteOffset+=bytes.length;};
  const addText=text=>addBytes(encoder.encode(text));
  const offsets=[0];
  addText("%PDF-1.4\n%DELUX-BRAND-KIT\n");
  const begin=(number)=>{offsets[number]=byteOffset;addText(number+" 0 obj\n");};
  begin(1);addText("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  begin(2);addText("<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
  begin(3);addText("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Brand 4 0 R >> >> /Contents 5 0 R >>\nendobj\n");
  begin(4);addText("<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+jpeg.length+" >>\nstream\n");addBytes(jpeg);addText("\nendstream\nendobj\n");
  const stream=encoder.encode("q\n595 0 0 842 0 0 cm\n/Brand Do\nQ\n");
  begin(5);addText("<< /Length "+stream.length+" >>\nstream\n");addBytes(stream);addText("endstream\nendobj\n");
  const xrefOffset=byteOffset;
  addText("xref\n0 6\n0000000000 65535 f \n");
  for(let n=1;n<=5;n++)addText(String(offsets[n]).padStart(10,"0")+" 00000 n \n");
  addText("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xrefOffset+"\n%%EOF");
  return new Blob(parts,{type:"application/pdf"});
 }finally{URL.revokeObjectURL(svgUrl);}
}

export default function LogoLab({notify,user,apiBase=API_BASE}){
 const [items,setItems]=useState(starter),[selectedId,setSelectedId]=useState("name"),[name,setName]=useState("Yeni marka projesi");
 const [history,setHistory]=useState([]),[future,setFuture]=useState([]),[saved,setSaved]=useState(false);
 const [transparent,setTransparent]=useState(false),[background,setBackground]=useState("#10121c"),[tab,setTab]=useState("properties");
 const [aiOpen,setAiOpen]=useState(false),[brandName,setBrandName]=useState(""),[prompt,setPrompt]=useState("");
 const [concepts,setConcepts]=useState([]),[selectedConcept,setSelectedConcept]=useState(0),[aiBusy,setAiBusy]=useState(false),[aiError,setAiError]=useState("");
 const [mockupMode,setMockupMode]=useState("none"),[pdfBusy,setPdfBusy]=useState(false);
 const [showGrid,setShowGrid]=useState(true),[snapGrid,setSnapGrid]=useState(true);
 const dragRef=useRef(null);
 const canUseAI=["vip","admin","developer"].includes(user?.role);
 const selected=items.find(x=>x.id===selectedId)||null;
 const activeConcept=concepts[selectedConcept]||null;
 const commit=next=>{setHistory(h=>[...h.slice(-29),items]);setFuture([]);setItems(next);setSaved(false);};
 const patch=(key,value)=>selected&&commit(items.map(x=>x.id===selectedId?({...x,[key]:value,...(x.type==="svg"&&key==="fill"?{markup:recolorSvgMarkup(x.markup,value)}:{})}):x));
 const add=type=>{
  const obj=type==="text"?{id:id(),type,x:450,y:310,text:"YENİ METİN",fill:"#fff",fontSize:42,fontWeight:700,letterSpacing:1}:type==="rect"?{id:id(),type,x:450,y:310,w:180,h:110,rx:14,fill:"#8b5cf6"}:{id:id(),type:"circle",x:450,y:310,r:55,fill:"#8b5cf6"};
  commit([...items,obj]);setSelectedId(obj.id);
 };
 const undo=()=>{if(!history.length)return;setFuture(f=>[items,...f]);setItems(history.at(-1));setHistory(h=>h.slice(0,-1));setSaved(false);};
 const redo=()=>{if(!future.length)return;setHistory(h=>[...h,items]);setItems(future[0]);setFuture(f=>f.slice(1));setSaved(false);};
 const duplicate=()=>{
  if(!selected)return;
  const copy={...selected,id:id(),x:Math.min(850,(selected.x||450)+24),y:Math.min(580,(selected.y||310)+24),label:(label(selected)+" kopya").slice(0,32)};
  commit([...items,copy]);setSelectedId(copy.id);setTab("properties");
 };
 const reorderSelected=direction=>{
  const index=items.findIndex(item=>item.id===selectedId),target=index+direction;
  if(index<0||target<0||target>=items.length)return;
  const next=[...items];[next[index],next[target]]=[next[target],next[index]];commit(next);
 };
 useEffect(()=>{
  const onKeyDown=e=>{
   const target=e.target;
   const typing=target instanceof HTMLElement&&(target.isContentEditable||["INPUT","TEXTAREA","SELECT"].includes(target.tagName));
   const mod=e.ctrlKey||e.metaKey;
   if(mod&&e.key.toLowerCase()==="s"){e.preventDefault();save();return;}
   if(typing)return;
   if(mod&&e.key.toLowerCase()==="z"){e.preventDefault();e.shiftKey?redo():undo();return;}
   if(mod&&e.key.toLowerCase()==="y"){e.preventDefault();redo();return;}
   if(mod&&e.key.toLowerCase()==="d"){e.preventDefault();duplicate();return;}
   if(selectedId&&["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key)){
    const step=e.shiftKey?10:1;
    const dx=e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0;
    const dy=e.key==="ArrowUp"?-step:e.key==="ArrowDown"?step:0;
    const current=items.find(item=>item.id===selectedId);
    if(current&&!current.locked){
     e.preventDefault();
     commit(items.map(item=>item.id===selectedId?{...item,x:Math.max(0,Math.min(900,item.x+dx)),y:Math.max(0,Math.min(620,item.y+dy))}:item));
    }
    return;
   }
   if((e.key==="Delete"||e.key==="Backspace")&&selectedId){
    e.preventDefault();commit(items.filter(item=>item.id!==selectedId));setSelectedId("");
   }
  };
  window.addEventListener("keydown",onKeyDown);
  return ()=>window.removeEventListener("keydown",onKeyDown);
 },[items,selectedId,selected,history,future,name,brandName,background,transparent]);

 const save=()=>{
  try{localStorage.setItem("delux.logo-lab.v2",JSON.stringify({name,brandName,items,background,transparent}));setSaved(true);notify?.("Proje bu tarayıcıya kaydedildi.");}
  catch{notify?.("Tarayıcı depolama alanına kaydedilemedi.");}
 };
 const load=()=>{
  try{
   const d=JSON.parse(localStorage.getItem("delux.logo-lab.v2")||localStorage.getItem("delux.logo-lab.v1")||"null");
   if(!d?.items)return notify?.("Kayıtlı proje bulunamadı.");
   setName(d.name||"Kayıtlı proje");setBrandName(d.brandName||"");setItems(d.items);setBackground(d.background||"#10121c");setTransparent(!!d.transparent);
   setSelectedId(d.items[0]?.id||"");setHistory([]);setFuture([]);setSaved(true);notify?.("Proje açıldı.");
  }catch{notify?.("Proje okunamadı.");}
 };
 const exportFile=kind=>{
  const svg=makeSvg(items,transparent,background),url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"}));
  if(kind==="svg"){
   const a=document.createElement("a");a.href=url;a.download=(brandName||name||"delux-logo")+".svg";a.click();URL.revokeObjectURL(url);return;
  }
  const img=new Image();
  img.onload=()=>{
   const c=document.createElement("canvas");c.width=W*2;c.height=H*2;const ctx=c.getContext("2d");
   if(!transparent){ctx.fillStyle=background;ctx.fillRect(0,0,c.width,c.height);}
   ctx.drawImage(img,0,0,c.width,c.height);
   c.toBlob(blob=>{
    if(!blob){URL.revokeObjectURL(url);return notify?.("PNG oluşturulamadı.");}
    const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=(brandName||name||"delux-logo")+".png";a.click();
    URL.revokeObjectURL(u);URL.revokeObjectURL(url);
   },"image/png");
  };
  img.onerror=()=>{URL.revokeObjectURL(url);notify?.("PNG dışa aktarma başarısız.");};
  img.src=url;
 };
 const exportPdf=async()=>{
  if(!items.length){notify?.("PDF için önce bir logo tasarla.");return;}
  setPdfBusy(true);
  try{
   const blob=await buildBrandKitPdf(makeSvg(items,true),brandName||name||"Brand identity");
   const url=URL.createObjectURL(blob),a=document.createElement("a");
   a.href=url;a.download=(brandName||name||"delux-brand-kit").replace(/[^a-z0-9_-]+/gi,"-")+"-brand-kit.pdf";a.click();
   URL.revokeObjectURL(url);notify?.("Marka kimliği PDF dosyası hazır.");
  }catch(error){notify?.(error.message||"PDF oluşturulamadı.");}
  finally{setPdfBusy(false);}
 };
 const importSvg=e=>{
  const file=e.target.files?.[0];if(!file)return;
  if(file.size>2*1024*1024||!file.name.toLowerCase().endsWith(".svg")){notify?.("2 MB altındaki SVG dosyası seç.");e.target.value="";return;}
  const reader=new FileReader();
  reader.onload=()=>{
   try{
    const doc=new DOMParser().parseFromString(String(reader.result),"image/svg+xml");
    const root=doc.documentElement;
    if(doc.querySelector("parsererror")||root.localName!=="svg")throw new Error("Geçerli bir SVG dosyası seç.");
    root.querySelectorAll("script,style,foreignObject,iframe,object,embed,image,audio,video,animate,animateTransform,animateMotion,set,discard").forEach(node=>node.remove());
    [root,...root.querySelectorAll("*")].forEach(node=>{
     [...node.attributes].forEach(attr=>{
      const key=attr.name.toLowerCase(),value=attr.value.trim().toLowerCase();
      if(key.startsWith("on")||key==="href"||key==="xlink:href"||key==="src"||key==="srcset"||key==="formaction"||value.includes("javascript:")||value.includes("expression(")||(value.includes("url(")&&!value.includes("url(#")))node.removeAttribute(attr.name);
      if(key==="style"&&(value.includes("url(")||value.includes("expression")))node.removeAttribute(attr.name);
     });
    });
    const view=(root.getAttribute("viewBox")||"0 0 "+(parseFloat(root.getAttribute("width"))||900)+" "+(parseFloat(root.getAttribute("height"))||620)).trim().split(/[ ,]+/).map(Number);
    if(view.length!==4||view.some(n=>!Number.isFinite(n))||view[2]<=0||view[3]<=0)throw new Error("SVG görünüm alanı okunamadı.");
    const [vx,vy,vw,vh]=view,scale=Math.min(520/vw,360/vh);
    const defs=[...root.children].filter(n=>n.localName==="defs").map(serialize).join("");
    const artwork=[...root.children].filter(n=>n.localName!=="defs").map(serialize).join("");
    if(!artwork)throw new Error("SVG içinde aktarılabilir çizim bulunamadı.");
    const markup=defs+'<g transform="translate(450 310) scale('+scale+') translate('+(-vx-vw/2)+' '+(-vy-vh/2)+')">'+artwork+'</g>';
    const layer={id:id(),type:"svg",label:file.name.replace(/\.svg$/i,"").slice(0,28)||"İçe aktarılan SVG",x:450,y:310,scale:1,opacity:1,fill:"#8b5cf6",markup};
    commit([...items,layer]);setSelectedId(layer.id);setTab("properties");notify?.("SVG vektör katmanı olarak içe aktarıldı.");
   }catch(error){notify?.(error.message||"SVG içe aktarılamadı.");}
   finally{e.target.value="";}
  };
  reader.onerror=()=>{notify?.("Dosya okunamadı.");e.target.value="";};
  reader.readAsText(file);
 };

 const label=o=>o.label||(o.type==="text"?(o.text||"Metin").slice(0,20):o.type==="rect"?"Dikdörtgen":o.type==="svg"?"Vektör parçası":"Daire");
 const generateAI=async()=>{
  if(!canUseAI){setAiError("AI Logo Studio yalnızca VIP üyeler için açıktır.");return;}
  if(brandName.trim().length<2){setAiError("Marka adını yaz. Logo üzerinde bu isim kullanılacak.");return;}
  if(prompt.trim().length<8){setAiError("En az 8 karakterlik bir tasarım tarifi yaz.");return;}
  setAiBusy(true);setAiError("");setConcepts([]);setSelectedConcept(0);
  try{
   const response=await fetch(apiBase+"/api/v1/logo-lab/generate",{
    method:"POST",credentials:"include",cache:"no-store",
    headers:{"Content-Type":"application/json","Accept":"application/json"},
    body:JSON.stringify({prompt:prompt.trim(),brand_name:brandName.trim(),style:"modern"})
   });
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(data.detail||"AI logo üretimi başarısız.");
   if(!Array.isArray(data.concepts)||data.concepts.length!==4||data.concepts.some(x=>!x.svg||!x.svg.trim().startsWith("<svg")))throw new Error("AI dört geçerli logo konsepti döndürmedi.");
   setConcepts(data.concepts);
  }catch(error){setAiError(error.message||"AI servisine bağlanılamadı.");}
  finally{setAiBusy(false);}
 };
 const addGenerated=()=>{
  const chosen=concepts[selectedConcept];if(!chosen?.svg)return;
  try{
   const doc=new DOMParser().parseFromString(chosen.svg,"image/svg+xml");
   if(doc.querySelector("parsererror")||doc.documentElement.localName!=="svg")throw new Error("SVG okunamadı.");
   const children=[...doc.documentElement.children];
   const defs=children.filter(n=>n.localName==="defs").map(serialize).join("");
   const parts=children.filter(n=>n.localName!=="defs");
   if(!parts.length)throw new Error("Logo katmanları bulunamadı.");
   const additions=parts.flatMap((node,index)=>{
    const partName=node.getAttribute("id")||node.getAttribute("data-layer")||("Logo parçası "+(index+1));
    const cleanName=partName.replace(/[-_]/g," ").slice(0,28);
    const clone=node.cloneNode(true);
    const textNodes=clone.localName==="text"?[clone]:[...clone.querySelectorAll("text")];
    const made=[];
    if(!node.getAttribute("transform")){
     textNodes.forEach((textNode,textIndex)=>{
      const text=String(textNode.textContent||"").trim();
      if(!text)return;
      made.push({
       id:id(),type:"text",label:textIndex===0?cleanName:(cleanName+" "+(textIndex+1)),
       x:Number(textNode.getAttribute("x"))||450,y:Number(textNode.getAttribute("y"))||430,
       text,fill:textNode.getAttribute("fill")||"#f8fafc",
       fontSize:Math.min(180,Math.max(8,Number(textNode.getAttribute("font-size"))||42)),
       fontWeight:Number(textNode.getAttribute("font-weight"))||700,
       letterSpacing:Number(textNode.getAttribute("letter-spacing"))||0
      });
      if(textNode!==clone)textNode.remove();
     });
    }
    if(clone.localName!=="text"&&(clone.children.length>0||made.length===0)){
     made.push({id:id(),type:"svg",label:cleanName,x:450,y:310,scale:1,opacity:1,fill:"#8b5cf6",markup:defs+serialize(clone)});
    }
    return made;
   });
   commit([...items,...additions]);setSelectedId(additions[0].id);setTab("layers");notify?.("Logo ayrı düzenlenebilir vektör katmanlarına eklendi.");
  }catch(error){setAiError(error.message||"Logo editöre eklenemedi.");}
 };
 const downloadGenerated=()=>{
  if(!activeConcept?.svg)return;
  const u=URL.createObjectURL(new Blob([activeConcept.svg],{type:"image/svg+xml"}));
  const a=document.createElement("a");a.href=u;a.download=(brandName||"delux-logo")+"-"+(activeConcept.name||"concept").toLowerCase()+".svg";a.click();URL.revokeObjectURL(u);
 };
 const preview=useMemo(()=>makeSvg(items,true),[items]);
 const beginCanvasDrag=e=>{
  const layer=e.target.closest?.("[data-layer-id]");
  if(!layer||!e.currentTarget.contains(layer))return;
  const layerId=layer.getAttribute("data-layer-id"),item=items.find(x=>x.id===layerId);
  if(!item||item.locked)return;
  const rect=e.currentTarget.getBoundingClientRect();
  dragRef.current={id:layerId,startX:e.clientX,startY:e.clientY,originX:item.x,originY:item.y,rect,initial:items,moved:false};
  setSelectedId(layerId);
  e.currentTarget.setPointerCapture?.(e.pointerId);
  e.preventDefault();
 };
 const moveCanvasDrag=e=>{
  const drag=dragRef.current;if(!drag)return;
  const dx=(e.clientX-drag.startX)*900/drag.rect.width,dy=(e.clientY-drag.startY)*620/drag.rect.height;
  if(Math.abs(dx)+Math.abs(dy)>1)drag.moved=true;
  if(!drag.moved)return;
  setItems(current=>current.map(item=>{if(item.id!==drag.id)return item;const rawX=Math.max(0,Math.min(900,drag.originX+dx)),rawY=Math.max(0,Math.min(620,drag.originY+dy));return {...item,x:snapGrid?Math.round(rawX/10)*10:rawX,y:snapGrid?Math.round(rawY/10)*10:rawY};}));
  setSaved(false);
 };
 const endCanvasDrag=e=>{
  const drag=dragRef.current;if(!drag)return;
  if(drag.moved){setHistory(h=>[...h.slice(-29),drag.initial]);setFuture([]);}
  dragRef.current=null;
  if(e.currentTarget.hasPointerCapture?.(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
 };

 return <div className="logo-lab-page">
  <header className="logo-lab-head">
   <div><div className="logo-lab-kicker">✦ DELUX CREATIVE SYSTEM / 01</div><h1>LOGO <em>LAB</em></h1><p>Marka kimliği tasarla. Dört AI konseptini karşılaştır, katmanları düzenle ve dışa aktar.</p></div>
   <div className="logo-lab-actions"><button disabled={!history.length} onClick={undo}><Undo2 size={16}/> Geri al</button><button disabled={!future.length} onClick={redo}><Redo2 size={16}/> İleri al</button><button className="ll-primary" onClick={save}><Save size={16}/>{saved?"Kaydedildi":"Kaydet"}</button></div>
  </header>

  <div className="logo-lab-project">
   <label>PROJE ADI<input value={name} maxLength={64} onChange={e=>{setName(e.target.value);setSaved(false);}}/></label>
   <div><button onClick={load}>Kayıtlı projeyi aç</button><label className="ll-upload">SVG içe aktar<input type="file" accept=".svg,image/svg+xml" onChange={importSvg}/></label><button onClick={()=>{commit(starter.map(x=>({...x})));setSelectedId("name");setConcepts([]);}}>Yeni tasarım</button></div>
  </div>

  <div className="logo-lab-workspace">
   <aside className="ll-tools">
    <small>ARAÇLAR</small>
    <button onClick={()=>add("text")}><Type/>Metin ekle</button><button onClick={()=>add("circle")}><Circle/>Daire ekle</button><button onClick={()=>add("rect")}><Square/>Şekil ekle</button>
    <button onClick={()=>setTab("layers")}><Layers/>Katmanlar</button><button onClick={()=>setAiOpen(v=>!v)}><WandSparkles/>AI Studio</button>
    <p>Vektör tabanlı tasarım alanı</p>
   </aside>

   <section className="ll-canvas-panel">
    <div className="ll-canvas-label"><span>CANVAS <b>900 × 620</b></span><div className="ll-canvas-options"><label><input type="checkbox" checked={showGrid} onChange={e=>setShowGrid(e.target.checked)}/> Izgara</label><label><input type="checkbox" checked={snapGrid} onChange={e=>setSnapGrid(e.target.checked)}/> 10px yakala</label><span>SVG VECTOR</span></div></div>
    <div className="ll-canvas" style={{background:transparent?"repeating-conic-gradient(#292b3c 0% 25%,#1b1d2b 0% 50%) 50%/22px 22px":background}}>
     <svg viewBox="0 0 900 620" role="img" aria-label="Logo tasarım tuvali" onPointerDown={beginCanvasDrag} onPointerMove={moveCanvasDrag} onPointerUp={endCanvasDrag} onPointerCancel={endCanvasDrag}>
      {showGrid&&<defs><pattern id="ll-editor-grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M 10 0 L 0 0 0 10" fill="none" stroke="#a78bfa" strokeOpacity=".13" strokeWidth="1"/></pattern></defs>}
      {showGrid&&<rect width="900" height="620" fill="url(#ll-editor-grid)" pointerEvents="none"/>}
      {items.filter(o=>!o.hidden).map(o=>o.type==="svg"
       ?<g key={o.id} data-layer-id={o.id} onClick={()=>setSelectedId(o.id)} className={selectedId===o.id?"ll-selected":""} transform={"translate("+(o.x-450)+" "+(o.y-310)+") scale("+(o.scale||1)+")"} opacity={o.opacity??1} style={{cursor:"pointer"}} dangerouslySetInnerHTML={{__html:o.markup}}/>
       :<g key={o.id} data-layer-id={o.id} onClick={()=>setSelectedId(o.id)} className={selectedId===o.id?"ll-selected":""} style={{cursor:"grab",touchAction:"none"}}>{o.type==="text"?<text x={o.x} y={o.y} textAnchor="middle" fill={o.fill} fontSize={o.fontSize} fontWeight={o.fontWeight||600} letterSpacing={o.letterSpacing||0} opacity={o.opacity??1}>{o.text}</text>:o.type==="rect"?<rect x={o.x-o.w/2} y={o.y-o.h/2} width={o.w} height={o.h} rx={o.rx||0} fill={o.fill} opacity={o.opacity??1}/>:<circle cx={o.x} cy={o.y} r={o.r||40} fill={o.fill} stroke={o.stroke||"none"} strokeWidth={o.strokeWidth||0} opacity={o.opacity??1}/>}</g>
      )}
     </svg>
    </div>
    <footer><span>● {saved?"KAYDEDİLDİ":"DEĞİŞİKLİK VAR"}</span><span>{selected?label(selected).toUpperCase():"KATMAN SEÇİLMEDİ"} · SÜRÜKLE / OK TUŞLARIYLA TAŞI · SHIFT+OK: 10px · CTRL+D ÇOĞALT · CTRL+S KAYDET</span></footer>
    <div className="ll-mockup-controls"><b>3D / MOCKUP</b><button className={mockupMode==="metal"?"on":""} onClick={()=>setMockupMode(v=>v==="metal"?"none":"metal")}><Box size={14}/> Metal tabela</button><button className={mockupMode==="card"?"on":""} onClick={()=>setMockupMode(v=>v==="card"?"none":"card")}>Kartvizit</button><button className={mockupMode==="app"?"on":""} onClick={()=>setMockupMode(v=>v==="app"?"none":"app")}>Uygulama ikonu</button></div>
   </section>

   <aside className="ll-properties">
    <div className="ll-tabs"><button className={tab==="properties"?"on":""} onClick={()=>setTab("properties")}>ÖZELLİKLER</button><button className={tab==="layers"?"on":""} onClick={()=>setTab("layers")}>KATMANLAR</button></div>
    {tab==="layers"
     ?<div className="ll-layer-list">{[...items].reverse().map(o=><div className={"ll-layer-row "+(selectedId===o.id?"on":"")} key={o.id}><button className="ll-layer-select" onClick={()=>setSelectedId(o.id)}><Layers size={14}/><span>{label(o)}</span></button><button className="ll-layer-toggle" title={o.hidden?"Katmanı göster":"Katmanı gizle"} aria-label={o.hidden?"Katmanı göster":"Katmanı gizle"} onClick={()=>commit(items.map(x=>x.id===o.id?{...x,hidden:!x.hidden}:x))}>{o.hidden?<EyeOff size={14}/>:<Eye size={14}/>}</button><button className="ll-layer-toggle" title={o.locked?"Kilidi aç":"Katmanı kilitle"} aria-label={o.locked?"Kilidi aç":"Katmanı kilitle"} onClick={()=>commit(items.map(x=>x.id===o.id?{...x,locked:!x.locked}:x))}>{o.locked?<Lock size={14}/>:<Unlock size={14}/>}</button></div>)}</div>
     :selected
      ?<div className="ll-fields">
        {selected.type==="svg"&&<label>VEKTÖR ÖLÇEĞİ<input type="range" min="0.2" max="1.8" step="0.01" value={selected.scale||1} onChange={e=>patch("scale",+e.target.value)}/></label>}
        {selected.type==="text"&&<label>METİN<input value={selected.text} maxLength={120} onChange={e=>patch("text",e.target.value)}/></label>}
        <label>RENK<input type="color" value={selected.fill||"#ffffff"} onChange={e=>patch("fill",e.target.value)}/></label>
        {selected.type==="text"&&<><label>YAZI BOYUTU · {selected.fontSize}px<input type="range" min="8" max="180" value={selected.fontSize} onChange={e=>patch("fontSize",+e.target.value)}/></label><label>HARF ARALIĞI<input type="range" min="-2" max="24" value={selected.letterSpacing||0} onChange={e=>patch("letterSpacing",+e.target.value)}/></label><label>KALINLIK<select value={selected.fontWeight||600} onChange={e=>patch("fontWeight",+e.target.value)}><option value="400">Normal</option><option value="600">Yarı kalın</option><option value="800">Kalın</option></select></label></>}
        {selected.type==="circle"&&<label>YARIÇAP · {selected.r}px<input type="range" min="5" max="250" value={selected.r} onChange={e=>patch("r",+e.target.value)}/></label>}
        {selected.type==="rect"&&<><label>GENİŞLİK<input type="range" min="10" max="700" value={selected.w} onChange={e=>patch("w",+e.target.value)}/></label><label>YÜKSEKLİK<input type="range" min="10" max="500" value={selected.h} onChange={e=>patch("h",+e.target.value)}/></label><label>KÖŞE<input type="range" min="0" max="80" value={selected.rx||0} onChange={e=>patch("rx",+e.target.value)}/></label></>}
        <label>X KONUM · {Math.round(selected.x)}<input type="range" min="0" max="900" value={selected.x} onChange={e=>patch("x",+e.target.value)}/></label>
        <label>Y KONUM · {Math.round(selected.y)}<input type="range" min="0" max="620" value={selected.y} onChange={e=>patch("y",+e.target.value)}/></label>
        <label>SAYDAMLIK<input type="range" min="0" max="100" value={Math.round((selected.opacity??1)*100)} onChange={e=>patch("opacity",+e.target.value/100)}/></label>
        <div className="ll-align-tools"><button onClick={()=>patch("x",450)}>Yatay ortala</button><button onClick={()=>patch("y",310)}>Dikey ortala</button><button onClick={()=>reorderSelected(1)} disabled={items.findIndex(x=>x.id===selectedId)===items.length-1}><ArrowUp size={12}/> Öne getir</button><button onClick={()=>reorderSelected(-1)} disabled={items.findIndex(x=>x.id===selectedId)===0}><ArrowDown size={12}/> Arkaya gönder</button></div><button onClick={duplicate}><Plus size={14}/> Katmanı çoğalt</button><button className="ll-delete" onClick={()=>{commit(items.filter(x=>x.id!==selectedId));setSelectedId("");}}><Trash2 size={14}/> Katmanı sil</button>
       </div>
      :<p className="ll-empty">Düzenlemek için bir katman seç.</p>
    }

    {aiOpen&&<div className="ll-ai">
     <b><WandSparkles size={14}/> AI BRAND IDENTITY STUDIO</b>
     <p className="ll-ai-intro">Tek istekte dört farklı tasarım yönü oluştur. Beğendiğin konsepti katmanlarına ayırıp düzenle.</p>
     <input className="ll-ai-brand" value={brandName} maxLength={64} onChange={e=>setBrandName(e.target.value)} placeholder="Marka adı (örn. DELUX HACK TOOLS)"/>
     <textarea value={prompt} maxLength={1200} onChange={e=>setPrompt(e.target.value)} placeholder="Markanı, sektörünü, hedef kitleni ve istediğin hissi anlat. Örn: Premium siber güvenlik markası; keskin ama sade, güven veren, mor-turkuaz renkli..."/>
     <div className="ll-ai-meta"><span>{prompt.length}/1200</span><span>{canUseAI?"VIP AI ERİŞİMİ":"VIP ÜYELİK GEREKLİ"}</span></div>
     <button className="ll-ai-generate" disabled={!canUseAI||aiBusy||prompt.trim().length<8||brandName.trim().length<2} onClick={generateAI}>{aiBusy?<><span className="ll-ai-spinner"/> 4 KONSEPT HAZIRLANIYOR</>:<><WandSparkles size={14}/> 4 LOGO KONSEPTİ ÜRET</>}</button>
     {!canUseAI&&<p>Bu özellik VIP, yönetici ve geliştirici hesaplarında kullanılabilir.</p>}
     {aiError&&<p className="ll-ai-error">{aiError}</p>}
     {aiBusy&&<div className="ll-ai-progress"><span/><span/><span/><span/></div>}
     {concepts.length>0&&<div className="ll-ai-results">
      <div className="ll-concept-grid">{concepts.map((concept,index)=><button key={concept.id||index} className={"ll-concept-card "+(selectedConcept===index?"active":"")} onClick={()=>setSelectedConcept(index)}>
       <div className="ll-concept-thumb" dangerouslySetInnerHTML={{__html:concept.svg}}/>
       <strong>{index+1}. {concept.name}</strong><small>{concept.direction}</small>
      </button>)}</div>
      {activeConcept&&<div className="ll-ai-result">
       <div className="ll-ai-preview" dangerouslySetInnerHTML={{__html:activeConcept.svg}}/>
       <p>{activeConcept.provider} · {activeConcept.model} · {activeConcept.elapsed_ms} ms</p>
       <div><button onClick={addGenerated}>Katmanlara ayır & düzenle</button><button onClick={downloadGenerated}>SVG indir</button></div>
      </div>}
     </div>}
    </div>}
   </aside>
  </div>

  {mockupMode!=="none"&&<section className="ll-mockup-panel">
   <div className="ll-mockup-head"><div><b>LIVE MOCKUP STUDIO</b><small>Mevcut tasarımın perspektifli sunum önizlemesi</small></div><button onClick={()=>setMockupMode("none")}>Kapat</button></div>
   <div className={"ll-mockup-stage ll-mockup-"+mockupMode}><div className="ll-mockup-object"><div className="ll-mockup-art" dangerouslySetInnerHTML={{__html:preview}}/></div><span>LIVE 3D-STYLE PRESENTATION</span></div>
  </section>}

  <div className="logo-lab-export">
   <div><b>EXPORT CENTER</b><small>Vektör, yüksek çözünürlüklü görsel ve marka kılavuzu.</small></div>
   <label><input type="checkbox" checked={transparent} onChange={e=>setTransparent(e.target.checked)}/> Şeffaf arka plan</label><label className="ll-bg-picker">Tuval rengi <input type="color" value={background} onChange={e=>{setBackground(e.target.value);setSaved(false);}}/></label>
   <button onClick={()=>exportFile("svg")}><Download size={15}/> SVG İNDİR</button>
   <button onClick={()=>exportFile("png")}><Download size={15}/> PNG İNDİR · 2×</button>
   <button className="ll-primary" disabled={pdfBusy} onClick={exportPdf}><FileText size={15}/>{pdfBusy?"PDF HAZIRLANIYOR":"BRAND KIT PDF"}</button>
  </div>
 </div>;
}
