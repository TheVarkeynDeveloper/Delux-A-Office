import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, ArrowUpRight, Bell, Blocks, Bot, ChevronRight, CircleHelp, Command, Cpu, Download, Gamepad2, Gauge, LayoutDashboard, LockKeyhole, LogIn, Menu, Search, Shield, ShieldCheck, Sparkles, Terminal, Users, X } from "lucide-react";
import "./style.css";

const tools = [
  {name:"HIRA SENTINEL",category:"Security",type:"NORMAL",description:"HTTP başlıkları, TLS ve temel güvenlik yapılandırması için pasif analiz aracı.",tag:"Pasif analiz"},
  {name:"HTTP Header Inspector",category:"Security",type:"NORMAL",description:"Bir web adresinin yanıt başlıklarını okunabilir biçimde incelemeye yardımcı olur.",tag:"Web analizi"},
  {name:"Local Network Notes",category:"Network",type:"NORMAL",description:"Kendi ağınız için cihaz ve envanter notlarını düzenleyin.",tag:"Ağ envanteri"},
  {name:"FPS Overlay Preset",category:"Game Tools",type:"VIP",description:"Desteklenen oyunlarda performans göstergesi ve arayüz özelleştirme profili.",tag:"Arayüz"},
  {name:"Crosshair Studio",category:"Game Tools",type:"VIP",description:"Oyun dışı, görsel nişangâh tasarımı ve profil düzenleme aracı.",tag:"Özelleştirme"},
  {name:"Mod Organizer Guide",category:"Game Tools",type:"NORMAL",description:"Tek oyunculu oyunlar için mod koleksiyonlarını düzenleme rehberi.",tag:"Mod yönetimi"}
];
const categories=["Tümü","Security","Network","Game Tools"];
function App(){
 const [page,setPage]=useState("overview"),[query,setQuery]=useState(""),[category,setCategory]=useState("Tümü"),[mobile,setMobile]=useState(false),[modal,setModal]=useState("");
 const filtered=useMemo(()=>tools.filter(t=>(category==="Tümü"||t.category===category)&&((t.name+" "+t.description).toLowerCase().includes(query.toLowerCase()))),[category,query]);
 const nav=[["overview","Kontrol Merkezi",LayoutDashboard],["tools","Tool Kütüphanesi",Blocks],["requests","Tool Talebi",Activity],["store","VIP Mağaza",Sparkles],["login","Yönetici Girişi",ShieldCheck]];
 return <div className="app-shell">
  <aside className={mobile?"sidebar open":"sidebar"}>
   <div className="brand"><div className="brand-mark"><Command size={22}/></div><div><b>DELUX <i>HACK TOOLS</i></b><small>CYBER PLATFORM</small></div><button className="mobile-close" onClick={()=>setMobile(false)}><X/></button></div>
   <div className="workspace"><span className="pulse"/> PLATFORM DURUMU <b>ÖN İZLEME</b></div>
   <div className="nav-label">MENÜ</div>
   {nav.map(([id,label,Icon])=><button key={id} className={"nav-item "+(page===id?"active":"")} onClick={()=>{setPage(id);setMobile(false)}}><Icon size={17}/><span>{label}</span><ChevronRight size={14}/></button>)}
   <div className="sidebar-bottom"><div className="help-icon"><CircleHelp size={18}/></div><div><b>Yardım merkezi</b><small>Platform rehberi yakında</small></div></div>
   <div className="side-foot">DHT CORE <span>v0.1.0</span></div>
  </aside>
  <main className="main">
   <header className="topbar"><button className="menu-toggle" onClick={()=>setMobile(!mobile)}><Menu/></button><div className="crumb">DHT <span>/</span> {nav.find(n=>n[0]===page)?.[1]||"Kontrol Merkezi"}</div><div className="top-actions"><span className="secure"><LockKeyhole size={13}/> GÜVENLİ OTURUM</span><button className="icon-btn" onClick={()=>setModal("Bildirimler")}><Bell size={18}/><em/></button><div className="avatar">G</div></div></header>
   <section className="content">
    {page==="overview"&&<><div className="hero"><div><div className="eyebrow"><span/> PLATFORM OVERVIEW</div><h1>Dijital araçların<br/><i>kontrol merkezi.</i></h1><p>Siber güvenlik, ağ analizi ve oyun özelleştirme araçlarını tek noktadan keşfet.</p><button className="primary" onClick={()=>setPage("tools")}>Araçları keşfet <ArrowUpRight size={16}/></button></div><div className="hero-art"><div className="ring ring-a"/><div className="ring ring-b"/><div className="core"><Terminal size={46}/><span>DHT</span></div><div className="float-chip chip-a"><ShieldCheck size={15}/> DEFENSIVE TOOLS</div><div className="float-chip chip-b"><Activity size={15}/> SYSTEM READY</div></div></div>
     <div className="section-head"><div><div className="eyebrow">LIVE SNAPSHOT</div><h2>Platform özeti</h2></div><span className="muted">Demo verileri · canlı kullanıcı verisi değil</span></div>
     <div className="stats"><Stat icon={Blocks} label="Araç kataloğu" value="06" note="Örnek kayıt"/><Stat icon={Shield} label="Kategoriler" value="03" note="Security · Network · Game"/><Stat icon={Users} label="Üyeler" value="—" note="Backend bağlanınca"/><Stat icon={Gauge} label="Sistem durumu" value="READY" note="Arayüz ön izlemesi"/></div>
     <div className="section-head"><div><div className="eyebrow">DISCOVER</div><h2>Öne çıkan araçlar</h2></div><button className="text-btn" onClick={()=>setPage("tools")}>Tümünü gör <ArrowUpRight size={15}/></button></div>
     <div className="tool-grid">{tools.slice(0,3).map(t=><ToolCard key={t.name} tool={t} onClick={()=>setModal(t.name)}/>)}</div>
    </>}
    {page==="tools"&&<><div className="page-heading"><div className="eyebrow">LIBRARY / CATALOG</div><h1>Tool <i>kütüphanesi</i></h1><p>İzinli güvenlik testleri ve güvenli oyun özelleştirme araçları.</p></div><div className="filters"><div className="search"><Search size={17}/><input placeholder="Araç veya açıklama ara..." value={query} onChange={e=>setQuery(e.target.value)}/></div><div className="category-pills">{categories.map(c=><button className={category===c?"selected":""} onClick={()=>setCategory(c)} key={c}>{c}</button>)}</div></div><div className="tool-grid">{filtered.map(t=><ToolCard key={t.name} tool={t} onClick={()=>setModal(t.name)}/>)}</div>{!filtered.length&&<div className="empty">Bu filtrede araç bulunamadı.</div>}</>}
    {page==="requests"&&<InfoPage icon={Activity} title="Tool yayınlama talebi" text="Üyeler araç önerilerini burada gönderecek. Talepler moderasyon kuyruğuna düşecek; yayın kararı yetkili ekip tarafından verilecek." action="Talep sistemi backend aşamasında etkinleştirilecek."/>}
    {page==="store"&&<div className="store-card"><div className="eyebrow">MEMBERSHIP</div><h1>DELUX <i>VIP</i></h1><p>Özel araç koleksiyonuna ve VIP özelliklerine erişim.</p><div className="price">₺80 <small>/ üyelik</small></div><ul><li><ShieldCheck/> VIP araç kataloğuna erişim</li><li><Sparkles/> VIP tool önerisi gönderme</li><li><Bot/> Öncelikli destek talepleri</li></ul><button className="primary" onClick={()=>setModal("VIP başvurusu")}>Telegram üzerinden başvur <ArrowUpRight size={16}/></button><small className="muted">Ödeme ve üyelik onayı manuel doğrulama ile yapılacaktır.</small></div>}
    {page==="login"&&<div className="login-grid"><InfoPage icon={ShieldCheck} title="Yetkili erişim" text="Admin, moderatör ve Developer panelleri yalnızca sunucu tarafında atanmış rollere ve ek doğrulamaya sahip hesaplara açılır." action="İlk Developer hesabı güvenli kurulumla oluşturulacak."/><div className="login-note"><LockKeyhole size={25}/><h3>Yönetici oturumu</h3><p>Giriş API'si ve çok faktörlü doğrulama henüz bağlanmadı. Bu ön izleme gerçek giriş kabul etmez.</p><span>AUTH MODULE · PENDING</span></div></div>}
   </section>
   <footer><span>© 2026 DELUX HACK TOOLS</span><span>BUILТ FOR CONTROL · <i>BUILT FOR SECURITY</i></span></footer>
  </main>
  {modal&&<div className="modal-backdrop" onClick={()=>setModal("")}><div className="modal" onClick={e=>e.stopPropagation()}><button className="modal-x" onClick={()=>setModal("")}><X/></button><div className="eyebrow">DELUX HACK TOOLS NOTICE</div><h3>{modal}</h3><p>Bu özellik arayüz ön izlemesinde gösterilmektedir. Gerçek hesap, onay ve veri işlemleri backend ve veritabanı bağlantısı tamamlandıktan sonra etkinleştirilecektir.</p><button className="primary" onClick={()=>setModal("")}>Anlaşıldı</button></div></div>}
 </div>
}
function Stat({icon:Icon,label,value,note}){return <div className="stat"><div className="stat-top"><Icon size={17}/><span>{label}</span></div><strong>{value}</strong><small>{note}</small></div>}
function ToolCard({tool,onClick}){return <button className="tool-card" onClick={onClick}><div className="tool-card-top"><span className="tool-icon"><Cpu size={19}/></span><span className={tool.type==="VIP"?"vip-tag":"normal-tag"}>{tool.type==="VIP"?"VIP TOOL":"NORMAL"}</span></div><h3>{tool.name}</h3><p>{tool.description}</p><div className="tool-card-foot"><span>{tool.tag}</span><span className="open-tool">İNCELE <ArrowUpRight size={14}/></span></div></button>}
function InfoPage({icon:Icon,title,text,action}){return <div className="info-page"><div className="info-icon"><Icon size={26}/></div><div className="eyebrow">MODULE / IN DEVELOPMENT</div><h1>{title}</h1><p>{text}</p><div className="pending"><Activity size={16}/>{action}</div></div>}
createRoot(document.getElementById("root")).render(<App/>);