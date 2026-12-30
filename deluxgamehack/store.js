(() => {
"use strict";
const money = value => new Intl.NumberFormat("tr-TR",{style:"currency",currency:"TRY",maximumFractionDigits:0}).format(value);
const statusNames = {pending:"Yeni talep",reviewing:"İnceleniyor",approved:"Onaylandı",declined:"Reddedildi",fulfilled:"Tamamlandı"};
let products = [], cart = {};
try { cart = JSON.parse(localStorage.getItem("dgh_store_cart") || "{}") || {}; } catch { cart = {}; }
const byId = id => products.find(product => product.id === id);
const saveCart = () => { try { localStorage.setItem("dgh_store_cart",JSON.stringify(cart)); } catch {} };
const el = (tag,cls,text) => { const node=document.createElement(tag); if(cls)node.className=cls; if(text!==undefined)node.textContent=text; return node; };
const store = el("section","section wrap store-shell");
store.id = "store";
store.innerHTML = '<div class="store-heading"><div><span class="store-kicker">DELUX / RUST RESOURCE DELIVERY</span><h2>RUST <i>KAYNAKLARI</i></h2><p>Odun, taş, metal ve kükürt. Miktarı seç; ekibimiz belirttiğin sunucuya girip kaynakları oyun içinde toplasın ve karakterine teslim etsin.</p></div><div class="store-heading-mark">⛏<small>IN-GAME<br>DELIVERY</small></div></div><div class="store-layout"><div><div class="store-toolbar"><span>KAYNAK SEÇİMİ</span><small>10.000 – 100.000 · Fiyatlar TL</small></div><div id="storeProducts" class="store-products"><div class="store-loading">Kaynaklar yükleniyor…</div></div></div><aside class="store-cart"><div class="store-cart-head"><span>KAYNAK SEPETİN</span><b id="storeCartCount">0 KAYNAK</b></div><div id="storeCartItems" class="store-cart-items"><p class="store-empty">Henüz kaynak seçmedin.</p></div><div class="store-cart-summary"><div><span>Ara toplam</span><b id="storeSubtotal">₺0</b></div><div class="store-discount"><span>İndirim</span><b id="storeDiscount">−₺0</b></div><div class="store-total"><span>Toplam</span><b id="storeTotal">₺0</b></div></div><div class="store-delivery-fields"><label class="store-note-label" for="storeGameServer">Rust sunucu IP / adresi</label><input id="storeGameServer" maxlength="150" placeholder="Örn. oyun.sunucum.com:28015" autocomplete="off"><label class="store-note-label" for="storePlayerName">Oyun içi kullanıcı adın</label><input id="storePlayerName" maxlength="32" placeholder="Sunucudaki oyuncu adın" autocomplete="off"><label class="store-note-label" for="storeCustomerNote">Ek not (isteğe bağlı)</label><textarea id="storeCustomerNote" maxlength="500" placeholder="Teslimat için uygun olduğun saat vb."></textarea></div><button id="storeSubmit" class="store-submit" type="button">KAYNAK TALEBİ GÖNDER <span>↗</span></button><p class="store-disclaimer">Talep önce yönetici ekibine gider. Ekip sunucu ve oyuncu bilgilerini kontrol eder; teslimat yalnızca sunucu kurallarının izin verdiği şekilde yapılır. Sunucu şifreni burada paylaşma.</p></aside></div>';
const features = document.getElementById("features");
if(features) features.parentNode.insertBefore(store,features);
const nav = document.querySelector(".nav");
if(nav && !nav.querySelector('a[href="#store"]')) { const a=el("a","", "✦ Kaynaklar"); a.href="#store"; nav.insertBefore(a,nav.querySelector('a[href="#features"]')); }
const productHost = store.querySelector("#storeProducts");
const cartHost = store.querySelector("#storeCartItems");
function amountLabel(amount){return new Intl.NumberFormat("tr-TR").format(amount);}
function productTotal(product,amount){return product.salePricePer10k*(amount/10000);}
function productListTotal(product,amount){return product.listPricePer10k*(amount/10000);}
function renderCart(){
 const entries=Object.entries(cart).filter(([id,amount])=>byId(id)&&Number(amount)>=10000);
 let subtotal=0,total=0;
 cartHost.innerHTML="";
 if(!entries.length)cartHost.append(el("p","store-empty","Henüz kaynak seçmedin."));
 entries.forEach(([id,amountValue])=>{
  const product=byId(id),amount=Number(amountValue);
  const lineList=productListTotal(product,amount),lineTotal=productTotal(product,amount);
  subtotal+=lineList;total+=lineTotal;
  const row=el("div","store-cart-row");
  const info=el("div","store-cart-info");
  info.append(el("b","",product.title),el("small","",amountLabel(amount)+" adet · "+money(lineTotal)));
  const controls=el("div","store-qty");
  const minus=el("button","","−");minus.type="button";minus.setAttribute("aria-label","Kaynak miktarını azalt");minus.disabled=amount<=10000;minus.onclick=()=>{if(amount<=10000)delete cart[id];else cart[id]=amount-10000;saveCart();renderCart()};
  const number=el("span","",amountLabel(amount/1000)+"K");
  const plus=el("button","","+");plus.type="button";plus.setAttribute("aria-label","Kaynak miktarını artır");plus.disabled=amount>=100000;plus.onclick=()=>{cart[id]=Math.min(100000,amount+10000);saveCart();renderCart()};
  controls.append(minus,number,plus);row.append(info,controls);cartHost.append(row);
 });
 store.querySelector("#storeCartCount").textContent=entries.length+" KAYNAK";
 store.querySelector("#storeSubtotal").textContent=money(subtotal);
 store.querySelector("#storeDiscount").textContent="−"+money(subtotal-total);
 store.querySelector("#storeTotal").textContent=money(total);
 store.querySelector("#storeSubmit").disabled=!entries.length;
}
function renderProducts(){
 productHost.innerHTML="";
 products.forEach(product=>{
  const card=el("article","store-product");
  const top=el("div","store-product-top");
  top.append(el("span","store-product-icon",product.icon),el("span","store-tag",product.tag));
  const category=el("small","store-category",product.category);
  const title=el("h3","",product.title);
  const desc=el("p","",product.description);
  const prices=el("div","store-prices");
  prices.append(el("del","",money(product.listPricePer10k)+" / 10 bin"),el("strong","",money(product.salePricePer10k)+" / 10 bin"));
  const livePrice=el("div","store-live-price");
  const updateLivePrice=()=>{
   const amount=Number(qty.value||10000);
   const current=productTotal(product,amount);
   const list=productListTotal(product,amount);
   livePrice.innerHTML="";
   livePrice.append(el("span","", "Seçilen miktar: "+amountLabel(amount)));
   const totalLine=el("div","store-live-price-total");
   totalLine.append(el("del","",money(list)),el("strong","",money(current)));
   livePrice.append(totalLine);
  };
  const actions=el("div","store-product-actions");
  const qty=el("select","store-product-qty");qty.setAttribute("aria-label",product.title+" miktarı");
  for(let amount=10000;amount<=100000;amount+=10000){const option=el("option","",amountLabel(amount));option.value=String(amount);qty.append(option)}
  qty.addEventListener("change",updateLivePrice);
  const add=el("button","store-add","SEPETE EKLE");add.type="button";
  add.onclick=()=>{const amount=Number(qty.value);cart[product.id]=Math.min(100000,(Number(cart[product.id])||0)+amount);saveCart();renderCart();add.textContent="EKLENDİ ✓";setTimeout(()=>add.textContent="SEPETE EKLE",1100)};
  updateLivePrice();
  actions.append(qty,add);card.append(top,category,title,desc,prices,livePrice,actions);productHost.append(card);
 });
}
function getToken(){return sessionStorage.getItem("delux_session")||localStorage.getItem("delux_session")||""}
async function api(path,body,method){
 const response=await fetch("https://deluxgamehack-api.onrender.com"+path,{method:method||(body?"POST":"GET"),headers:{"Content-Type":"application/json",...(getToken()?{Authorization:"Bearer "+getToken()}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||"İstek tamamlanamadı.");
 return data;
}
function notify(message){if(typeof window.inform==="function")window.inform(message);else{const notice=document.getElementById("notice");if(notice){notice.textContent=message;notice.classList.add("show")}}}
function addDashboardViews(){
 const userNav=document.querySelector("#dashboard .dgh-control-sidebar .dgh-side-nav");
 if(userNav&&!document.getElementById("storeOrdersNav")){
  const button=el("button","","");button.type="button";button.id="storeOrdersNav";button.dataset.view="store-orders";button.innerHTML="<span>🛒</span> Kaynak Taleplerim";button.addEventListener("click",()=>openDashboardView("store-orders"));userNav.append(button);
 }
 const adminNav=document.querySelector("#adminNav .dgh-side-nav");
 if(adminNav&&!document.getElementById("storeAdminNav")){
  const button=el("button","","");button.type="button";button.id="storeAdminNav";button.dataset.view="store-admin-orders";button.innerHTML="<span>◈</span> Kaynak Talepleri <b id='storePendingBadge' class='store-pending-badge'>0</b>";button.addEventListener("click",()=>openDashboardView("store-admin-orders"));adminNav.append(button);
 }
 const workspace=document.querySelector(".dgh-workspace");
 if(workspace&&!document.getElementById("view-store-orders")){
  workspace.insertAdjacentHTML("beforeend",'<section class="dgh-dashboard-view store-dashboard-view" id="view-store-orders"><div class="dgh-view-heading"><span>DELUX / RUST</span><h3>Kaynak Taleplerim</h3><p>Oluşturduğun satın alma taleplerini ve yönetici yanıtlarını buradan takip et.</p></div><div id="myStoreOrders" class="store-order-list"><p class="store-empty">Sipariş geçmişi yükleniyor…</p></div></section><section class="dgh-dashboard-view store-dashboard-view" id="view-store-admin-orders"><div class="dgh-view-heading"><span>ADMIN / COMMERCE</span><h3>Kaynak Talep Merkezi</h3><p>Yeni satın alma taleplerini incele, durumlarını güncelle ve kullanıcıya yönetici notu bırak.</p></div><div class="store-admin-toolbar"><span>CANLI TALEP KUYRUĞU</span><button type="button" id="storeAdminRefresh" class="store-refresh">YENİLE ↻</button></div><div id="adminStoreOrders" class="store-order-list"><p class="store-empty">Talepler yükleniyor…</p></div></section>');
 }
}
function openDashboardView(view){
 if(typeof window.switchDashboardView==="function")window.switchDashboardView(view);
 const title=document.getElementById("dashboardViewTitle"),subtitle=document.getElementById("dashboardViewSubtitle");
 if(title)title.textContent=view==="store-admin-orders"?"Kaynak Talep Merkezi":"Kaynak Taleplerim";
 if(subtitle)subtitle.textContent=view==="store-admin-orders"?"Yeni talepleri incele ve yönet.":"Satın alma taleplerinin durumunu takip et.";
 if(view==="store-orders")loadMyOrders();
 if(view==="store-admin-orders")loadAdminOrders();
}
function statusLabel(status){return statusNames[status]||status}
function renderOrder(order,adminMode){
 const card=el("article","store-order-card");
 const head=el("div","store-order-head");
 head.append(el("b","","#"+order.id+" · "+(adminMode?(order.username||"Üye"):"Talep")),el("span","store-status status-"+order.status,statusLabel(order.status)));
 const items=el("div","store-order-items");
 (order.items||[]).forEach(item=>items.append(el("div","",item.title+" · "+amountLabel(item.amount||((item.quantity||0)*10000))+" adet · "+money(item.amount?item.unitPrice:item.unitPrice*(item.quantity||1)))));
 const totals=el("div","store-order-total");
 totals.append(el("span","","İndirim: −"+money(order.discount)),el("b","",money(order.total)));
 card.append(head,items,totals);
 if(order.gameServer)card.append(el("p","store-order-note","Sunucu: "+order.gameServer));
 if(order.playerName)card.append(el("p","store-order-note","Oyuncu: "+order.playerName));
 if(order.customerNote)card.append(el("p","store-order-note","Ek not: "+order.customerNote));
 if(order.adminNote)card.append(el("p","store-order-note","Yönetici notu: "+order.adminNote));
 card.append(el("small","store-order-date",new Date(order.createdAt).toLocaleString("tr-TR")));
 if(adminMode){
  const controls=el("div","store-admin-controls");
  const select=el("select","field");["pending","reviewing","approved","declined","fulfilled"].forEach(status=>{const option=el("option","",statusLabel(status));option.value=status;select.append(option)});select.value=order.status;
  const note=el("textarea","field");note.maxLength=1000;note.placeholder="Kullanıcıya gösterilecek yönetici notu";note.value=order.adminNote||"";
  const save=el("button","store-admin-save","TALEBİ GÜNCELLE");save.type="button";save.onclick=async()=>{save.disabled=true;try{await api("/api/admin/store-orders/"+order.id,{status:select.value,adminNote:note.value},"PATCH");notify("Mağaza talebi güncellendi.");await loadAdminOrders()}catch(error){notify(error.message)}finally{save.disabled=false}};
  controls.append(select,note,save);card.append(controls);
 }
 return card;
}
async function loadMyOrders(){
 const host=document.getElementById("myStoreOrders");if(!host||!getToken())return;
 host.innerHTML='<p class="store-empty">Siparişler yükleniyor…</p>';
 try{const data=await api("/api/me/store-orders");host.innerHTML="";if(!(data.orders||[]).length){host.append(el("p","store-empty","Henüz mağaza talebin yok."));return}(data.orders||[]).forEach(order=>host.append(renderOrder(order,false)))}
 catch(error){host.textContent=error.message}
}
let lastPendingCount=null;
async function loadAdminOrders(){
 const host=document.getElementById("adminStoreOrders");if(!host||!getToken())return;
 try{
  const data=await api("/api/admin/store-orders");host.innerHTML="";
  const badge=document.getElementById("storePendingBadge");if(badge)badge.textContent=String(data.pendingCount||0);
  if(lastPendingCount!==null&&data.pendingCount>lastPendingCount&&document.getElementById("view-store-admin-orders")?.classList.contains("active"))notify("Yeni mağaza talebi geldi.");
  lastPendingCount=data.pendingCount||0;
  if(!(data.orders||[]).length){host.append(el("p","store-empty","Henüz satın alma talebi yok."));return}
  (data.orders||[]).forEach(order=>host.append(renderOrder(order,true)));
 }catch(error){host.textContent=error.message}
}
store.querySelector("#storeSubmit").addEventListener("click",async()=>{
 if(!getToken()){
  notify("Talep oluşturmak için önce hesabına giriş yapmalısın.");
  if(typeof window.setAuthMode==="function")window.setAuthMode("login");
  document.getElementById("account")?.scrollIntoView({behavior:"smooth",block:"center"});return;
 }
 const gameServer=store.querySelector("#storeGameServer").value.trim();
 const playerName=store.querySelector("#storePlayerName").value.trim();
 if(gameServer.length<3||playerName.length<2){notify("Sunucu adresini ve oyun içi kullanıcı adını doldur.");return}
 const items=Object.entries(cart).filter(([id,amount])=>byId(id)&&Number(amount)>=10000).map(([id,amount])=>({id,amount:Number(amount)}));
 const button=store.querySelector("#storeSubmit");button.disabled=true;
 try{
  const result=await api("/api/store/orders",{items,gameServer,playerName,note:store.querySelector("#storeCustomerNote").value});
  cart={};saveCart();renderCart();store.querySelector("#storeCustomerNote").value="";store.querySelector("#storeGameServer").value="";store.querySelector("#storePlayerName").value="";
  notify(result.message||"Talebin yönetici paneline iletildi.");
  openDashboardView("store-orders");
  document.getElementById("account")?.scrollIntoView({behavior:"smooth",block:"start"});
 }catch(error){notify(error.message)}
 finally{button.disabled=Object.keys(cart).length===0}
});
document.addEventListener("click",event=>{
 const refresh=event.target.closest("#storeAdminRefresh");if(refresh)loadAdminOrders();
});
async function loadProducts(){
 try{const data=await api("/api/store/products");products=data.products||[];renderProducts();renderCart()}
 catch(error){productHost.textContent="Mağaza şu anda yüklenemiyor: "+error.message}
}
function initDashboard(){
 addDashboardViews();
 const admin=typeof activeUser!=="undefined"&&(activeUser?.role==="admin"||activeUser?.role==="founder");
 if(admin)loadAdminOrders();
 if(getToken())loadMyOrders();
}
const dashboard=document.getElementById("dashboard");
if(dashboard){
 new MutationObserver(()=>{if(dashboard.classList.contains("show"))initDashboard()}).observe(dashboard,{attributes:true,attributeFilter:["class"]});
 if(dashboard.classList.contains("show"))initDashboard();
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&document.getElementById("view-store-admin-orders")?.classList.contains("active"))loadAdminOrders()});
setInterval(()=>{if(!document.hidden&&document.getElementById("view-store-admin-orders")?.classList.contains("active"))loadAdminOrders()},20000);
loadProducts();renderCart();
})();