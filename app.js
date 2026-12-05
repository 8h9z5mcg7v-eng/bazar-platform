const SUPABASE_URL = "https://xsgatqjzbowhrfkocrov.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_YfwLPBbs3ehzuA9stBlTEQ_fQfwywgc";

// Supabase password-reset links return with a one-time code in the URL.
const openedFromRecoveryLink = new URLSearchParams(window.location.search).has("code") ||
  new URLSearchParams(window.location.hash.replace(/^#/, "")).get("type") === "recovery";
const supabasePromise = import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.102.0/+esm")
  .catch(primaryError => {
    console.warn("Primary Supabase CDN failed; trying fallback:", primaryError);
    return import("https://esm.sh/@supabase/supabase-js@2.102.0");
  })
  .then(({ createClient }) => {
    if (typeof createClient !== "function") throw new Error("Supabase client kitabxanası düzgün yüklənmədi.");
    return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  });

async function uploadBazarMedia(supabase, userId, file, folder) {
  if (!file) return null;
  const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  if (!allowed.includes(file.type)) throw new Error("Yalnız JPG, PNG, WEBP və GIF şəkilləri qəbul edilir.");
  if (file.size > 10 * 1024 * 1024) throw new Error("Şəkil 10 MB-dan böyük olmamalıdır.");
  const ext = ({ "image/jpeg":"jpg", "image/png":"png", "image/webp":"webp", "image/gif":"gif" })[file.type];
  const path = userId + "/" + folder + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 10) + "." + ext;
  const { error } = await supabase.storage.from("bazar-media").upload(path, file, {
    cacheControl: "3600", upsert: false, contentType: file.type
  });
  if (error) throw error;
  return supabase.storage.from("bazar-media").getPublicUrl(path).data.publicUrl;
}


const toast = document.getElementById("toast");
let toastTimer;
function notify(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}

function updateLikeButtonState(button, liked) {
  const card = button.closest("[data-post-id]");
  if (!card) return;
  const countLabel = card.querySelector(".post-like-count") || button.querySelectorAll("span")[1];
  let count = Number.parseInt((countLabel?.textContent || "0").replace(/[^0-9]/g, ""), 10) || 0;
  const wasLiked = button.classList.contains("liked");
  if (liked !== wasLiked) count = Math.max(0, count + (liked ? 1 : -1));
  button.classList.toggle("liked", liked);
  button.setAttribute("aria-pressed", String(liked));
  if (button.querySelector("span")) {
    const heart = button.querySelector("span");
    heart.textContent = liked ? "♥" : "♡";
    const labels = button.querySelectorAll("span");
    if (labels[1]) labels[1].textContent = count + " bəyənmə";
  } else {
    button.textContent = liked ? "♥" : "♡";
  }
  if (countLabel && countLabel !== button.querySelectorAll("span")[1]) countLabel.textContent = count + " bəyənmə";
  button.classList.remove("like-pop");
  void button.offsetWidth;
  if (liked) button.classList.add("like-pop");
}

async function togglePostLike(button, supabase, userId) {
  const card = button.closest("[data-post-id]");
  const postId = card?.dataset.postId;
  if (!postId || button.disabled) return;
  const wasLiked = button.classList.contains("liked");
  const nextLiked = !wasLiked;
  updateLikeButtonState(button, nextLiked);
  button.disabled = true;
  const result = nextLiked
    ? await supabase.from("likes").insert({ post_id: postId, user_id: userId })
    : await supabase.from("likes").delete().eq("post_id", postId).eq("user_id", userId);
  button.disabled = false;
  if (result.error) {
    updateLikeButtonState(button, wasLiked);
    notify("Bəyənmə qeydə alınmadı: " + result.error.message);
  }
}

function ensureAuthDialog() {
  if (document.getElementById("authDialog")) return;
  const dialog = document.createElement("dialog");
  dialog.id = "authDialog";
  dialog.className = "auth-dialog";
  dialog.innerHTML = `
    <form id="authForm" class="auth-form">
      <button type="button" class="auth-close" id="authClose" aria-label="Bağla">×</button>
      <div class="auth-brand">BAZAR<span>.</span></div>
      <h2 id="authTitle">Hesabına daxil ol</h2>
      <p class="auth-subtitle" id="authSubtitle">BAZAR icmasına xoş gəlmisən.</p>
      <label id="nameField" class="auth-field" hidden>Ad və soyad<input id="fullName" type="text" autocomplete="name" placeholder="Ad Soyad"></label>
      <label id="emailField" class="auth-field">E-poçt<input id="authEmail" type="email" autocomplete="email" required placeholder="email@example.com"></label>
      <label id="passwordField" class="auth-field">Şifrə<input id="authPassword" type="password" autocomplete="current-password" minlength="8" required placeholder="Ən azı 8 simvol"></label>
      <label id="confirmPasswordField" class="auth-field" hidden>Yeni şifrəni bir daha daxil et<input id="confirmPassword" type="password" autocomplete="new-password" minlength="8" placeholder="Yeni şifrəni təkrar yaz"></label>
      <button type="button" id="forgotPassword" class="forgot-password">Şifrəni unutdum?</button>
      <p id="authError" class="auth-error" role="alert"></p>
      <button id="authSubmit" class="primary-btn auth-submit" type="submit">Daxil ol</button>
      <p class="auth-switch"><span id="switchText">Hesabın yoxdur?</span> <button type="button" id="switchMode">Qeydiyyatdan keç</button></p>
      <p class="auth-legal">Davam etməklə BAZAR istifadə şərtlərini qəbul edirsən.</p>
    </form>`;
  document.body.append(dialog);
  dialog.querySelector("#authClose").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  dialog.querySelector("#switchMode").addEventListener("click", () => setAuthMode(authMode === "login" ? "signup" : "login"));
  dialog.querySelector("#authForm").addEventListener("submit", submitAuth);
  dialog.querySelector("#forgotPassword").addEventListener("click", sendPasswordReset);
}
let authMode = "login";
let socialFeedMode = "forYou";
function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === "signup";
  const recovery = mode === "recovery";
  document.getElementById("authTitle").textContent = recovery ? "Yeni şifrə yarat" : signup ? "BAZAR-a qoşul" : "Hesabına daxil ol";
  document.getElementById("authSubtitle").textContent = recovery ? "Hesabın üçün yeni şifrə təyin et." : signup ? "Yeni hesabını bir neçə addımda yarat." : "BAZAR icmasına xoş gəlmisən.";
  document.getElementById("nameField").hidden = !signup;
  document.getElementById("emailField").hidden = recovery;
  document.getElementById("confirmPasswordField").hidden = !recovery;
  document.getElementById("confirmPassword").required = recovery;
  document.getElementById("confirmPassword").value = "";
  document.getElementById("authEmail").required = !recovery;
  document.getElementById("passwordField").querySelector("input").placeholder = recovery ? "Yeni şifrə (ən azı 8 simvol)" : "Ən azı 8 simvol";
  document.getElementById("forgotPassword").hidden = signup || recovery;
  document.querySelector(".auth-switch").hidden = recovery;
  document.querySelector(".auth-legal").hidden = recovery;
  document.getElementById("fullName").required = signup;
  document.getElementById("authPassword").autocomplete = signup || recovery ? "new-password" : "current-password";
  document.getElementById("authPassword").value = "";
  document.getElementById("authSubmit").textContent = recovery ? "Şifrəni yenilə" : signup ? "Qeydiyyatdan keç" : "Daxil ol";
  document.getElementById("switchText").textContent = signup ? "Artıq hesabın var?" : "Hesabın yoxdur?";
  document.getElementById("switchMode").textContent = signup ? "Daxil ol" : "Qeydiyyatdan keç";
  document.getElementById("authError").textContent = "";
}
function openAuth(mode = "login") {
  ensureAuthDialog();
  setAuthMode(mode);
  document.getElementById("authDialog").showModal();
}

async function renderHomeHighlights() {
  const target = document.getElementById("homeHighlights");
  if (!target) return;
  target.innerHTML = '<div class="home-highlight-loading">Məhsullar yüklənir...</div>';
  try {
    const supabase = await supabasePromise;
    const { data: products, error } = await supabase.from("products")
      .select("id,shop_id,name,price,image_url,category")
      .eq("status", "approved").order("created_at", { ascending: false }).limit(8);
    if (error) throw error;
    if (!products?.length) {
      target.innerHTML = '<div class="home-highlight-empty">Təsdiqlənmiş məhsullar əlavə edildikcə burada görünəcək.</div>';
      return;
    }
    const shopIds = [...new Set(products.map(product => product.shop_id).filter(Boolean))];
    const { data: shops, error: shopError } = await supabase.from("shops")
      .select("id,name").eq("status", "approved").in("id", shopIds);
    if (shopError) throw shopError;
    const shopMap = Object.fromEntries((shops || []).map(shop => [shop.id, shop]));
    target.innerHTML = products.map(product => {
      const shop = shopMap[product.shop_id];
      const image = product.image_url && /^https?:\/\//i.test(product.image_url)
        ? '<img src="' + escapeAttr(product.image_url) + '" alt="' + escapeAttr(product.name) + '" loading="lazy">'
        : '<span class="home-product-placeholder">BAZAR</span>';
      return '<button type="button" class="home-product-card" data-home-shop="' + escapeAttr(product.shop_id) + '"><span class="home-product-image">' + image + '</span><span class="home-product-info"><small>' + escapeHtml(shop?.name || "BAZAR mağazası") + '</small><strong>' + escapeHtml(product.name) + '</strong><b>' + Number(product.price).toFixed(2) + ' AZN</b></span></button>';
    }).join("");
    target.querySelectorAll("[data-home-shop]").forEach(button => button.addEventListener("click", () => {
      showMarketShop(button.dataset.homeShop).catch(error => notify("Mağaza açıla bilmədi: " + error.message));
    }));
  } catch (error) {
    target.innerHTML = '<div class="home-highlight-empty">Məhsulları hazırda yükləmək olmadı. <button type="button" id="homeHighlightsRetry">Yenidən yoxla</button></div>';
    target.querySelector("#homeHighlightsRetry")?.addEventListener("click", renderHomeHighlights);
  }
}

async function syncProfile(user) {
  const supabase = await supabasePromise;
  const { data: existing, error: readError } = await supabase.from("profiles").select("id,full_name,role").eq("id", user.id).maybeSingle();
  if (readError) throw readError;
  if (!existing) {
    const name = user.user_metadata?.full_name || user.email?.split("@")[0] || "BAZAR istifadəçisi";
    const { error } = await supabase.from("profiles").insert({ id: user.id, full_name: name, role: "customer" });
    if (error) throw error;
  }
  return existing;
}
async function refreshAuthUI(session) {
  const button = document.getElementById("loginButton");
  if (button) {
    if (session?.user) {
      button.textContent = "Çıxış";
      button.title = session.user.email || "";
    } else {
      button.textContent = "Daxil ol";
      button.title = "";
    }
  }
  const adminLink = document.getElementById("adminMenuLink");
  if (adminLink) {
    adminLink.hidden = true;
    if (session?.user) {
      const supabase = await supabasePromise;
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", session.user.id).maybeSingle();
      adminLink.hidden = profile?.role !== "admin";
    }
  }
  await refreshUnreadCount(session);
  await refreshNotificationCount(session);
}
async function refreshUnreadCount(sessionOverride) {
  const supabase = await supabasePromise;
  let session = sessionOverride;
  if (session === undefined) {
    const result = await supabase.auth.getSession();
    session = result.data?.session || null;
  }
  const badges = [document.getElementById("unreadCount"), document.getElementById("unreadTopCount"), document.getElementById("bottomUnreadCount")].filter(Boolean);
  const bell = document.getElementById("messagesBell");
  if (!session?.user) {
    badges.forEach(badge => { badge.hidden = true; badge.textContent = "0"; });
    if (bell) bell.setAttribute("aria-label", "Mesajlar");
    return;
  }
  const { count, error } = await supabase.from("messages")
    .select("id", { count: "exact", head: true })
    .neq("sender_id", session.user.id).is("read_at", null);
  if (error) { if (bell) bell.setAttribute("aria-label", "Mesajlar"); return; }
  const unread = count || 0;
  badges.forEach(badge => {
    badge.textContent = unread > 99 ? "99+" : String(unread);
    badge.hidden = unread === 0;
  });
  if (bell) bell.setAttribute("aria-label", unread ? unread + " oxunmamış mesaj" : "Mesajlar");
}

let messageRealtimeChannel = null;
let messageRealtimeUserId = null;
let activeConversationId = null;
let conversationPresenceChannel = null;
let conversationPresenceId = null;
let conversationPresenceUserId = null;
let conversationPresenceTypingTimer = null;
let conversationPresenceObserver = null;

async function stopConversationPresence() {
  const supabase = await supabasePromise;
  if (conversationPresenceTypingTimer) clearTimeout(conversationPresenceTypingTimer);
  conversationPresenceTypingTimer = null;
  if (conversationPresenceObserver) conversationPresenceObserver.disconnect();
  conversationPresenceObserver = null;
  const oldChannel = conversationPresenceChannel;
  conversationPresenceChannel = null;
  conversationPresenceId = null;
  conversationPresenceUserId = null;
  if (oldChannel) await supabase.removeChannel(oldChannel);
}

function renderConversationPresence(presences, otherId) {
  const status = document.getElementById("chatPresenceStatus");
  if (!status) return;
  const remote = Object.values(presences || {}).flat().filter(item => item?.user_id === otherId);
  const online = remote.length > 0;
  status.textContent = remote.some(item => item.typing) ? "Yazır..." : online ? "Onlayndır" : "Hazırda aktiv deyil";
  status.classList.toggle("is-online", online);
  status.classList.toggle("is-typing", remote.some(item => item.typing));
}

async function startConversationPresence(supabase, conversationId, userId, otherId) {
  if (conversationPresenceChannel && conversationPresenceId === conversationId && conversationPresenceUserId === userId) return conversationPresenceChannel;
  await stopConversationPresence();
  const channel = supabase.channel("bazar-presence:" + conversationId, {
    config: { private: true, presence: { key: userId } }
  });
  conversationPresenceChannel = channel;
  conversationPresenceId = conversationId;
  conversationPresenceUserId = userId;
  const contentRoot = document.querySelector(".content");
  if (contentRoot && typeof MutationObserver !== "undefined") {
    conversationPresenceObserver = new MutationObserver(() => {
      if (!document.querySelector(".chat-box")) {
        activeConversationId = null;
        stopConversationPresence();
      }
    });
    conversationPresenceObserver.observe(contentRoot, { childList: true, subtree: true });
  }
  const updateStatus = () => renderConversationPresence(channel.presenceState(), otherId);
  channel.on("presence", { event: "sync" }, updateStatus)
    .on("presence", { event: "join" }, updateStatus)
    .on("presence", { event: "leave" }, updateStatus)
    .subscribe(async status => {
      if (status === "SUBSCRIBED" && conversationPresenceChannel === channel) {
        await channel.track({ user_id: userId, typing: false, online_at: new Date().toISOString() });
        updateStatus();
      }
    });
  return channel;
}

async function setConversationTyping(isTyping) {
  if (!conversationPresenceChannel) return;
  try {
    await conversationPresenceChannel.track({
      user_id: conversationPresenceUserId,
      typing: Boolean(isTyping),
      online_at: new Date().toISOString()
    });
  } catch (error) {
    // Presence is supplementary; message sending must remain available if it fails.
  }
}

async function setupMessageRealtime(session) {
  const supabase = await supabasePromise;
  const userId = session?.user?.id || null;
  if (messageRealtimeUserId === userId && messageRealtimeChannel) return;
  if (messageRealtimeChannel) {
    await supabase.removeChannel(messageRealtimeChannel);
    messageRealtimeChannel = null;
  }
  messageRealtimeUserId = userId;
  if (!userId) { await stopConversationPresence(); return; }
  messageRealtimeChannel = supabase
    .channel("bazar-messages-" + userId)
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "messages"
    }, async payload => {
      if (payload.new?.sender_id === userId) return;
      await refreshUnreadCount(session);
      const isOpenConversation = document.querySelector(".messages-page") &&
        activeConversationId && activeConversationId === payload.new?.conversation_id;
      if (isOpenConversation) {
        await showConversation(activeConversationId);
      } else {
        notify("Yeni mesajın var.");
        if (document.querySelector(".messages-page") && !activeConversationId) {
          await showMessages();
        }
      }
    })
    .on("postgres_changes", {
      event: "UPDATE",
      schema: "public",
      table: "messages"
    }, async payload => {
      const message = payload.new;
      if (message?.sender_id !== userId || activeConversationId !== message.conversation_id) return;
      const bubble = [...document.querySelectorAll("[data-message-id]")]
        .find(element => element.dataset.messageId === message.id);
      const currentText = bubble?.querySelector("p")?.textContent;
      if (message.edited_at && bubble && currentText !== message.body) {
        await showConversation(activeConversationId);
        return;
      }
      if (!message.read_at) return;
      const meta = bubble?.querySelector("small");
      if (meta) meta.textContent = new Date(message.created_at).toLocaleString("az-AZ") + " · Oxundu" + (message.edited_at ? " · Düzəliş edildi" : "");
    })
    .subscribe();
}

let notificationRealtimeChannel = null;
let notificationRealtimeUserId = null;

async function setupNotificationRealtime(session) {
  const supabase = await supabasePromise;
  const userId = session?.user?.id || null;
  if (notificationRealtimeUserId === userId && notificationRealtimeChannel) return;
  if (notificationRealtimeChannel) {
    await supabase.removeChannel(notificationRealtimeChannel);
    notificationRealtimeChannel = null;
  }
  notificationRealtimeUserId = userId;
  if (!userId) return;
  notificationRealtimeChannel = supabase
    .channel("bazar-notifications-" + userId)
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "notifications",
      filter: "recipient_id=eq." + userId
    }, async payload => {
      await refreshNotificationCount(session);
      if (document.querySelector(".orders-page") && payload.new?.order_id) {
        await showOrders(payload.new.order_id);
        notify(payload.new.type === "order" ? "Mağazana yeni sifariş gəldi." : "Sifariş məlumatı yeniləndi.");
      } else if (document.querySelector(".notifications-page")) {
        await showNotifications();
      } else {
        notify("Yeni bildirişin var.");
      }
    })
    .subscribe();
}

async function refreshNotificationCount(sessionOverride) {
 const badges=[document.getElementById("notificationCount"),document.getElementById("notificationSideCount")].filter(Boolean); if(!badges.length)return;
 const supabase=await supabasePromise; let session=sessionOverride;
 if(session===undefined){const r=await supabase.auth.getSession();session=r.data.session;}
 if(!session?.user){badges.forEach(b=>{b.hidden=true;b.textContent="0";});return;}
 const {count,error}=await supabase.from("notifications").select("id",{count:"exact",head:true}).eq("recipient_id",session.user.id).is("read_at",null);
 if(error)return; badges.forEach(b=>{b.textContent=count>99?"99+":String(count||0);b.hidden=!count;});
}
let notificationHistoryOffset = 0;
let notificationHistoryRows = [];
async function showNotifications(append=false){
 const supabase=await supabasePromise;const {data:{session}}=await supabase.auth.getSession();
 if(!session){openAuth("login");return;}
 const content=document.querySelector(".content");
 if(!append){notificationHistoryOffset=0;notificationHistoryRows=[];}
 content.innerHTML='<div class="notifications-page"><div class="section-heading"><div><h2>Bildirişlər</h2><p class="muted">Mesajlar, sifarişlər və sosial yeniliklər</p></div><button class="text-btn" id="notificationsBack">← Ana səhifə</button></div><div class="notifications-toolbar"><span>Son yeniliklər</span><button class="text-btn" id="markAllNotifications">Hamısını oxunmuş et</button></div><div id="notificationsList"><div class="empty-card"><p>Bildirişlər yüklənir...</p></div></div></div>';
 document.getElementById("notificationsBack").addEventListener("click",()=>showHome());
 document.getElementById("markAllNotifications").addEventListener("click",async e=>{
  const b=e.currentTarget;b.disabled=true;
  const {error}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("recipient_id",session.user.id).is("read_at",null);
  b.disabled=false;if(error)notify("Bildirişlər yenilənmədi: "+error.message);else{await refreshNotificationCount(session);await showNotifications();}
 });
 const {data:pageRows,error}=await supabase.from("notifications").select("id,actor_id,type,post_id,comment_id,shop_id,order_id,order_status,conversation_id,created_at,read_at").eq("recipient_id",session.user.id).order("created_at",{ascending:false}).range(notificationHistoryOffset,notificationHistoryOffset+59);
 if(!error){notificationHistoryOffset+=(pageRows||[]).length;notificationHistoryRows=notificationHistoryRows.concat(pageRows||[]);}
 const rows=notificationHistoryRows;
 const list=document.getElementById("notificationsList");
 if(error){list.innerHTML='<div class="empty-card"><p>Bildirişlər yüklənmədi: '+escapeHtml(error.message)+'</p></div>';return;}
 if(!rows?.length){list.innerHTML='<div class="empty-card"><div class="empty-icon">♧</div><h3>Hələ bildiriş yoxdur</h3><p>Yeni mesaj, sifariş, bəyənmə, şərh və izləyici bildirişləri burada görünəcək.</p></div>';return;}
 const ids=[...new Set(rows.map(x=>x.actor_id).filter(Boolean))];let actors={};
 if(ids.length){const {data}=await supabase.from("profiles").select("id,full_name,username").in("id",ids);actors=Object.fromEntries((data||[]).map(x=>[x.id,x]));}
 const labels={like:"paylaşımını bəyəndi.",comment:"paylaşımına şərh yazdı.",comment_reply:"şərhinə cavab yazdı.",follow:"səni izləməyə başladı.",shop_follow:"mağazanı izləməyə başladı.",message:"sənə yeni mesaj göndərdi.",order:"mağazana yeni sifariş verdi."};
 list.innerHTML='<div class="notification-list">'+rows.map(row=>{
  const actor=actors[row.actor_id]||{};const name=actor.full_name||actor.username||"BAZAR istifadəçisi";
  const icon={like:"♥",comment:"♧",comment_reply:"↳",follow:"＋",shop_follow:"▦",message:"✉",order:"🛍",order_status:"📦"}[row.type]||"✦";
  const statusNames={pending:"Yeni",confirmed:"Təsdiqləndi",shipped:"Göndərildi",delivered:"Çatdırıldı",completed:"Tamamlandı",cancelled:"Ləğv edildi"};
  const message=row.type==="order_status"?(row.order_status==="completed" && row.actor_id?"sifarişi təhvil aldığını təsdiqlədi.":"Sifarişinin statusu dəyişdi: "+(statusNames[row.order_status]||row.order_status)):labels[row.type]||"səninlə əlaqə qurdu.";
  return '<article class="notification-card '+(row.read_at?"":"unread")+'" data-notification="'+row.id+'"><span class="notification-icon">'+icon+'</span><div class="notification-copy"><p>'+(row.type==="order_status"?"<strong>BAZAR sifarişi</strong> ": "<strong>"+escapeHtml(name)+"</strong> ")+escapeHtml(message)+'</p><small>'+new Date(row.created_at).toLocaleString("az-AZ")+'</small></div>'+(row.read_at?'<span class="notification-read">Oxunub</span>':'<button class="notification-mark" data-mark-notification="'+row.id+'">Oxundu</button>')+((row.order_id && (row.type==="order" || row.type==="order_status"))?'<button class="notification-open-order" data-open-order="'+escapeAttr(row.order_id)+'" data-notification-id="'+row.id+'">Sifarişə bax</button>':"")+((row.type==="message" && row.conversation_id)?'<button class="notification-open-order" data-open-message="'+escapeAttr(row.conversation_id)+'" data-notification-id="'+row.id+'">Mesaja bax</button>':"")+((row.post_id && (row.type==="like" || row.type==="comment" || row.type==="comment_reply"))?'<button class="notification-open-order" data-open-post="'+escapeAttr(row.post_id)+'" data-notification-id="'+row.id+'" data-post-notification-type="'+row.type+'">Paylaşıma bax</button>':"")+(((row.type==="follow" || row.type==="shop_follow") && row.actor_id)?'<button class="notification-open-order" data-open-person="'+escapeAttr(row.actor_id)+'" data-notification-id="'+row.id+'">Profilə bax</button>':"")+'</article>';
 }).join("")+'</div>';
 list.querySelectorAll("[data-open-person]").forEach(button=>button.addEventListener("click",async()=>{
  button.disabled=true;
  const card=button.closest("[data-notification]");
  if(card?.classList.contains("unread")){
   const {error}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("id",button.dataset.notificationId).eq("recipient_id",session.user.id);
   if(error){button.disabled=false;notify("Bildiriş oxunmadı: "+error.message);return;}
   await refreshNotificationCount(session);
  }
  await showPublicProfile(button.dataset.openPerson);
 }));
 list.querySelectorAll("[data-open-post]").forEach(button=>button.addEventListener("click",async()=>{
  button.disabled=true;
  const card=button.closest("[data-notification]");
  if(card?.classList.contains("unread")){
   const {error}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("id",button.dataset.notificationId).eq("recipient_id",session.user.id);
   if(error){button.disabled=false;notify("Bildiriş oxunmadı: "+error.message);return;}
   await refreshNotificationCount(session);
  }
  const target="?paylasim="+encodeURIComponent(button.dataset.openPost)+(button.dataset.postNotificationType!=="like"?"&serh=1":"");
  window.location.href=window.location.pathname+target;
 }));
 list.querySelectorAll("[data-open-message]").forEach(button=>button.addEventListener("click",async()=>{
  button.disabled=true;
  const card=button.closest("[data-notification]");
  if(card?.classList.contains("unread")){
   const {error}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("id",button.dataset.notificationId).eq("recipient_id",session.user.id);
   if(error){button.disabled=false;notify("Bildiriş oxunmadı: "+error.message);return;}
   await refreshNotificationCount(session);
  }
  await showConversation(button.dataset.openMessage);
 }));
 list.querySelectorAll("[data-open-order]").forEach(button=>button.addEventListener("click",async()=>{
  button.disabled=true;
  const card=button.closest("[data-notification]");
  if(card?.classList.contains("unread")){
   const {error}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("id",button.dataset.notificationId).eq("recipient_id",session.user.id);
   if(error){button.disabled=false;notify("Bildiriş oxunmadı: "+error.message);return;}
   await refreshNotificationCount(session);
  }
  await showOrders(button.dataset.openOrder);
 }));
 list.querySelectorAll("[data-mark-notification]").forEach(button=>button.addEventListener("click",async()=>{
  button.disabled=true;const {error}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("id",button.dataset.markNotification).eq("recipient_id",session.user.id);
  if(error){button.disabled=false;notify("Bildiriş oxunmadı: "+error.message);}else{await refreshNotificationCount(session);await showNotifications();}
 }));
 await refreshNotificationCount(session);
 if ((pageRows||[]).length === 60) {
  const more = document.createElement("button");
  more.type = "button";
  more.className = "text-btn notification-load-more";
  more.textContent = "Daha əvvəlki bildirişləri göstər";
  more.addEventListener("click", async () => {
   more.disabled = true;
   more.textContent = "Yüklənir...";
   await showNotifications(true);
  });
  list.append(more);
 }
}

async function submitAuth(event) {
  event.preventDefault();
  const supabase = await supabasePromise;
  const submit = document.getElementById("authSubmit");
  const errorBox = document.getElementById("authError");
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;
  const fullName = document.getElementById("fullName").value.trim();
  errorBox.textContent = "";
  submit.disabled = true;
  submit.textContent = "Gözlə...";
  try {
    if (authMode === "recovery") {
      const confirmPassword = document.getElementById("confirmPassword").value;
      if (password.length < 8) throw new Error("Yeni şifrə ən azı 8 simvol olmalıdır.");
      if (password !== confirmPassword) throw new Error("Şifrələr eyni deyil. Hər iki xanaya eyni şifrəni yaz.");
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      document.getElementById("authDialog").close();
      setAuthMode("login");
      notify("Şifrən yeniləndi. İndi yeni şifrə ilə daxil ola bilərsən.");
    } else if (authMode === "signup") {
      if (!fullName) throw new Error("Ad və soyadını daxil et.");
      const { data, error } = await supabase.auth.signUp({
        email, password, options: { data: { full_name: fullName } }
      });
      if (error) throw error;
      if (data.session && data.user) {
        await syncProfile(data.user);
        document.getElementById("authDialog").close();
        await refreshAuthUI(data.session);
        notify("Qeydiyyat uğurludur. BAZAR-a xoş gəldin!");
      } else {
        document.getElementById("authDialog").close();
        notify("Təsdiq məktubu göndərildi. E-poçtunu yoxla.");
      }
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await syncProfile(data.user);
      document.getElementById("authDialog").close();
      await refreshAuthUI(data.session);
      notify("Uğurla daxil oldun!");
    }
  } catch (error) {
    errorBox.textContent = error.message || "Xəta baş verdi. Yenidən yoxla.";
  } finally {
    submit.disabled = false;
    submit.textContent = authMode === "recovery" ? "Şifrəni yenilə" : authMode === "signup" ? "Qeydiyyatdan keç" : "Daxil ol";
  }
}

async function sendPasswordReset() {
  const email = document.getElementById("authEmail").value.trim();
  const errorBox = document.getElementById("authError");
  errorBox.textContent = "";
  if (!email) {
    errorBox.textContent = "Əvvəlcə e-poçt ünvanını daxil et.";
    document.getElementById("authEmail").focus();
    return;
  }
  const button = document.getElementById("forgotPassword");
  button.disabled = true;
  button.textContent = "Göndərilir...";
  try {
    const supabase = await supabasePromise;
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: "https://8h9z5mcg7v-eng.github.io/bazar-platform/"
    });
    if (error) throw error;
    document.getElementById("authDialog").close();
    notify("Əgər bu e-poçtla hesab varsa, şifrə yeniləmə linki göndərildi. Gmail-in Spam qovluğunu da yoxla.");
  } catch (error) {
    errorBox.textContent = error.message || "Link göndərilmədi. Bir az sonra yenidən yoxla.";
  } finally {
    button.disabled = false;
    button.textContent = "Şifrəni unutdum?";
  }
}

ensureAuthDialog();
document.getElementById("registerButton").addEventListener("click", () => openAuth("signup"));
async function renderSocialFeed(mode = socialFeedMode) {
  socialFeedMode = mode;
  const feed = document.getElementById("feed");
  if (!feed) return;
  feed.innerHTML = '<div class="feed-loading" role="status">Paylaşımlar yüklənir...</div>';
  const supabase = await supabasePromise;
  const sessionResult = await supabase.auth.getSession();
  if (sessionResult.error) throw sessionResult.error;
  const currentUser = sessionResult.data?.session?.user || null;
  let followedUserIds = new Set();
  let followedShopIds = new Set();
  let followedShopOwnerIds = new Set();

  // Fetch the first feed page at the same time as follow lists so mobile users
  // do not wait for the follow lookups before the main posts request starts.
  const postsPromise = supabase.from("posts")
    .select("id,author_id,caption,media_url,created_at,moderation_status")
    .order("created_at", { ascending: false }).limit(20);
  const followsPromise = currentUser ? Promise.all([
    supabase.from("follows").select("following_id").eq("follower_id", currentUser.id),
    supabase.from("shop_follows").select("shop_id").eq("user_id", currentUser.id)
  ]) : Promise.resolve(null);
  const [postsResult, followResults] = await Promise.all([postsPromise, followsPromise]);
  const { data: posts, error } = postsResult;
  if (error) {
    feed.innerHTML = '<div class="empty-card"><p>Lent yüklənmədi. Bir az sonra yenilə.</p><button type="button" class="outline-btn" id="feedLoadRetry">Yenidən yoxla</button></div>';
    feed.querySelector("#feedLoadRetry")?.addEventListener("click", () => renderSocialFeed(mode).catch(retryError => notify("Lent yüklənmədi: " + retryError.message)));
    return;
  }
  if (followResults) {
    const [{ data: userFollows, error: userFollowError }, { data: shopFollows, error: shopFollowError }] = followResults;
    if (userFollowError || shopFollowError) {
      console.warn("Feed follow lookup failed:", userFollowError || shopFollowError);
      feed.innerHTML = '<div class="empty-card"><p>İzləmə məlumatları yüklənmədi. Bir az sonra yenilə.</p><button type="button" class="outline-btn" id="feedLoadRetry">Yenidən yoxla</button></div>';
      feed.querySelector("#feedLoadRetry")?.addEventListener("click", () => renderSocialFeed(mode).catch(retryError => notify("Lent yüklənmədi: " + retryError.message)));
      return;
    }
    followedUserIds = new Set((userFollows || []).map(row => row.following_id));
    followedShopIds = new Set((shopFollows || []).map(row => row.shop_id));
    if (followedShopIds.size) {
      const { data: followedShops, error: followedShopsError } = await supabase.from("shops").select("id,owner_id").in("id", [...followedShopIds]);
      if (followedShopsError) console.warn("Followed shop owners lookup failed:", followedShopsError);
      followedShopOwnerIds = new Set((followedShops || []).map(shop => shop.owner_id).filter(Boolean));
    }
  }
  const followedAuthorIds = new Set([...followedUserIds, ...followedShopOwnerIds]);
  let displayPosts = posts || [];
  if (mode === "following") displayPosts = displayPosts.filter(post => followedAuthorIds.has(post.author_id));
  else displayPosts = [...displayPosts].sort((a,b) => {
    const priority = Number(followedAuthorIds.has(b.author_id)) - Number(followedAuthorIds.has(a.author_id));
    return priority || new Date(b.created_at) - new Date(a.created_at);
  });
  const tabs = '<div class="feed-mode-tabs"><button type="button" data-feed-mode="forYou" class="' + (mode === "forYou" ? "active" : "") + '">Sənin üçün</button><button type="button" data-feed-mode="following" class="' + (mode === "following" ? "active" : "") + '">İzlədiklərin</button></div>';
  if (!displayPosts.length) {
    feed.innerHTML = tabs + (mode === "following"
      ? '<div class="empty-card"><div class="empty-icon">♡</div><h3>İzlədiklərindən hələ paylaşım yoxdur</h3><p>Kəşf et və maraqlı istifadəçiləri, mağazaları izlə. Onların paylaşımları burada görünəcək.</p><button class="outline-btn" id="feedDiscover">İnsanları kəşf et</button></div>'
      : '<div class="empty-card"><div class="empty-icon">✧</div><h3>Hələ paylaşım yoxdur</h3><p>İlk paylaşımı sən et və BAZAR icmasını canlandır!</p></div>');
    feed.querySelectorAll("[data-feed-mode]").forEach(button => button.addEventListener("click", () => renderSocialFeed(button.dataset.feedMode)));
  feed.querySelectorAll("[data-public-profile]").forEach(button => button.addEventListener("click", () => showPublicProfile(button.dataset.publicProfile).catch(error => notify("Profil açıla bilmədi: " + error.message))));
    const discoverButton = document.getElementById("feedDiscover");
    if (discoverButton) discoverButton.addEventListener("click", openDiscoverOverlay);
    return;
  }
  let savedIds = new Set();
  const ids = [...new Set(displayPosts.map(p => p.author_id))];
  const postIds = displayPosts.map(post => post.id);
  const [savedResult, profilesResult, likesResult, commentsResult] = await Promise.all([
    currentUser ? supabase.from("saved_posts").select("post_id").eq("user_id", currentUser.id).in("post_id", postIds) : Promise.resolve({data:[]}),
    supabase.from("profiles").select("id,full_name,username").in("id", ids),
    supabase.from("likes").select("post_id,user_id").in("post_id", postIds),
    supabase.from("comments").select("post_id").in("post_id", postIds)
  ]);
  savedIds = new Set((savedResult.data || []).map(row => row.post_id));
  const profileMap = Object.fromEntries((profilesResult.data || []).map(p => [p.id,p]));
  const likeCounts = new Map();
  const likedPostIds = new Set();
  (likesResult.data || []).forEach(row => {
    likeCounts.set(row.post_id, (likeCounts.get(row.post_id) || 0) + 1);
    if (currentUser && row.user_id === currentUser.id) likedPostIds.add(row.post_id);
  });
  const commentCounts = new Map();
  (commentsResult.data || []).forEach(row => commentCounts.set(row.post_id, (commentCounts.get(row.post_id) || 0) + 1));
  const cards = displayPosts.map(post => {
    const likeCount = likeCounts.get(post.id) || 0;
    const commentCount = commentCounts.get(post.id) || 0;
    const liked = likedPostIds.has(post.id);
    const profile = profileMap[post.author_id] || {};
    const name = profile.full_name || "BAZAR istifadəçisi";
    const avatar = name.trim().charAt(0).toUpperCase() || "B";
    const media = post.media_url ? ( /\.(mp4|webm)(\?|$)/i.test(post.media_url) ? `<video class="post-media" src="${escapeAttr(post.media_url)}" controls playsinline preload="metadata"></video>` : `<img class="post-media" src="${escapeAttr(post.media_url)}" alt="Paylaşım şəkli" loading="${displayPosts.indexOf(post) === 0 ? "eager" : "lazy"}" decoding="async" ${displayPosts.indexOf(post) === 0 ? 'fetchpriority="high"' : ""}>` ) : "";
    return `<article class="post-card live-post" data-post-id="${post.id}">
      <div class="post-head"><button type="button" class="avatar profile-link-avatar" data-public-profile="${escapeAttr(post.author_id)}" aria-label="Profilə bax">${escapeHtml(avatar)}</button><button type="button" class="post-author-link" data-public-profile="${escapeAttr(post.author_id)}"><strong>${escapeHtml(name)}</strong><small>${profile.username ? "@"+escapeHtml(profile.username)+" · " : ""}${new Date(post.created_at).toLocaleString("az-AZ")}</small></button>${followedAuthorIds.has(post.author_id) ? '<span class="followed-post-tag">İzlədiyin</span>' : ''}${post.moderation_status==="review"&&currentUser?.id===post.author_id?'<span class="moderation-review-tag">Yoxlama gedir</span>':''}</div>
      ${media}
      ${post.caption ? `<p class="post-copy live-caption"><button type="button" class="post-caption-author" data-public-profile="${escapeAttr(post.author_id)}">${escapeHtml(name)}</button> ${escapeHtml(post.caption)}</p>` : ""}
      <div class="post-actions"><button class="like-btn ${liked ? "liked" : ""}" data-like aria-label="Bəyən">${liked ? "♥" : "♡"}</button><button data-comments aria-label="Şərhlər">♧</button><span class="post-like-count">${likeCount || 0} bəyənmə</span><button class="save-post-btn ${savedIds.has(post.id) ? "saved" : ""}" data-save-post aria-label="Yadda saxla">${savedIds.has(post.id) ? "▣" : "▢"}</button></div>
      <div class="comment-area" hidden><div class="comment-list" id="comments-${post.id}"></div><form class="comment-form" data-comment-form><input name="comment" maxlength="1000" placeholder="Şərh yaz..." required><button type="submit">Göndər</button></form></div>
    </article>`;
  });
  feed.innerHTML = tabs + cards.join("");
  const targetParams = new URLSearchParams(window.location.search);
  const targetPostId = targetParams.get("paylasim");
  if (targetPostId) {
    const targetCard = Array.from(feed.querySelectorAll("[data-post-id]")).find(card => card.dataset.postId === targetPostId);
    if (targetCard) {
      targetCard.classList.add("focused-post");
      targetCard.scrollIntoView({behavior:"smooth",block:"center"});
      if (targetParams.get("serh")==="1") {
        const commentArea = targetCard.querySelector(".comment-area");
        if (commentArea) { commentArea.hidden=false; await loadPostComments(targetPostId); }
      }
    } else notify("Bu paylaşım lentdə tapılmadı.");
    window.history.replaceState({}, "", window.location.pathname);
  }
  feed.querySelectorAll("[data-feed-mode]").forEach(button => button.addEventListener("click", () => renderSocialFeed(button.dataset.feedMode)));
  feed.querySelectorAll("[data-public-profile]").forEach(button => button.addEventListener("click", () => showPublicProfile(button.dataset.publicProfile).catch(error => notify("Profil açıla bilmədi: " + error.message))));
  feed.querySelectorAll("[data-save-post]").forEach(button => button.addEventListener("click", async () => {
    const postId = button.closest("[data-post-id]").dataset.postId;
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { openAuth("login"); return; }
    button.disabled = true;
    const isSaved = button.classList.contains("saved");
    const result = isSaved
      ? await supabase.from("saved_posts").delete().eq("user_id", session.user.id).eq("post_id", postId)
      : await supabase.from("saved_posts").insert({ user_id: session.user.id, post_id: postId });
    button.disabled = false;
    if (result.error) notify("Yadda saxlamaq olmadı: " + result.error.message);
    else {
      button.classList.toggle("saved", !isSaved);
      button.textContent = isSaved ? "☆ Yadda saxla" : "★ Saxlanılıb";
      notify(isSaved ? "Yadda saxlanılanlardan çıxarıldı." : "Paylaşım yadda saxlanıldı.");
    }
  }));
  feed.querySelectorAll("[data-like]").forEach(button => button.addEventListener("click", async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { openAuth("login"); return; }
    await togglePostLike(button, supabase, session.user.id);
  }));
  feed.querySelectorAll("[data-comments]").forEach(button => button.addEventListener("click", async () => {
    const card = button.closest("[data-post-id]");
    const area = card.querySelector(".comment-area");
    area.hidden = !area.hidden;
    if (!area.hidden) await loadPostComments(card.dataset.postId);
  }));
  feed.querySelectorAll("[data-comment-form]").forEach(form => form.addEventListener("submit", async event => {
    event.preventDefault();
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { openAuth("login"); return; }
    const postId = form.closest("[data-post-id]").dataset.postId;
    const input = form.elements.comment;
    const body = input.value.trim();
    if (!body) return;
    const button = form.querySelector("button");
    button.disabled = true;
    const { error } = await supabase.from("comments").insert({post_id:postId,user_id:session.user.id,body});
    button.disabled = false;
    if (error) notify("Şərh göndərilmədi: "+error.message);
    else { input.value = ""; await loadPostComments(postId); }
  }));
}
async function loadPostComments(postId) {
  const supabase=await supabasePromise;
  const target=document.getElementById("comments-"+postId);
  if(!target)return;
  const [{data:comments,error},{data:{session}}]=await Promise.all([
    supabase.from("comments").select("id,user_id,body,created_at,parent_comment_id").eq("post_id",postId).order("created_at",{ascending:true}).limit(100),
    supabase.auth.getSession()
  ]);
  if(error){target.textContent="Şərhləri yükləmək olmadı: "+error.message;return;}
  if(!comments?.length){target.innerHTML='<p class="muted">Hələ şərh yoxdur. İlk şərhi sən yaz.</p>';return;}
  const ids=[...new Set(comments.map(c=>c.user_id))];
  const {data:people}=await supabase.from("profiles").select("id,full_name").in("id",ids);
  const names=Object.fromEntries((people||[]).map(p=>[p.id,p.full_name||"İstifadəçi"]));
  const replies=new Map();
  comments.filter(c=>c.parent_comment_id).forEach(c=>{
    if(!replies.has(c.parent_comment_id))replies.set(c.parent_comment_id,[]);
    replies.get(c.parent_comment_id).push(c);
  });
  const renderComment=c=>{
    const own=session?.user?.id===c.user_id;
    const personName=names[c.user_id]||"İstifadəçi";
    const initials=personName.trim().split(/\s+/).slice(0,2).map(part=>part[0]||"").join("").toLocaleUpperCase("az-AZ");
    const dateLabel=c.created_at?new Date(c.created_at).toLocaleDateString("az-AZ",{day:"numeric",month:"short"}):"";
    return '<article class="comment-item" data-comment-id="'+c.id+'"><span class="comment-avatar" aria-hidden="true">'+escapeHtml(initials||"İ")+'</span><div class="comment-content"><div class="comment-meta"><strong>'+escapeHtml(personName)+'</strong><time>'+escapeHtml(dateLabel)+'</time></div><p>'+escapeHtml(c.body)+'</p>'+(c.moderation_status==="review"&&own?'<small class="moderation-review-tag">Yoxlama gedir</small>':'')+'</div>'+(own?'<button type="button" class="comment-delete-btn" data-delete-comment="'+c.id+'" aria-label="Şərhi sil">•••</button>':'')+'</article>';
  };
  target.innerHTML=comments.filter(c=>!c.parent_comment_id).map(c=>
    '<div class="comment-thread">'+renderComment(c)+(session?.user?'<button type="button" class="comment-reply-btn" data-reply-id="'+c.id+'">Cavabla</button><form class="comment-reply-form" data-reply-form="'+c.id+'" hidden><input name="reply" maxlength="1000" placeholder="Cavabını yaz..." required><button type="submit">Göndər</button></form>':'')+'<div class="comment-replies">'+(replies.get(c.id)||[]).map(renderComment).join("")+'</div></div>'
  ).join("");
  target.querySelectorAll("[data-reply-id]").forEach(button=>button.addEventListener("click",()=>{
    const form=target.querySelector('[data-reply-form="'+button.dataset.replyId+'"]');
    if(form){form.hidden=!form.hidden;if(!form.hidden)form.elements.reply.focus();}
  }));
  target.querySelectorAll("[data-reply-form]").forEach(form=>form.addEventListener("submit",async event=>{
    event.preventDefault();
    const {data:{session:activeSession}}=await supabase.auth.getSession();
    if(!activeSession){openAuth("login");return;}
    const input=form.elements.reply;const body=input.value.trim();if(!body)return;
    const button=form.querySelector("button");button.disabled=true;
    const {error:insertError}=await supabase.from("comments").insert({post_id:postId,user_id:activeSession.user.id,body,parent_comment_id:form.dataset.replyForm});
    button.disabled=false;
    if(insertError)notify("Cavab göndərilmədi: "+insertError.message);else await loadPostComments(postId);
  }));
  target.querySelectorAll("[data-delete-comment]").forEach(button=>button.addEventListener("click",async()=>{
    if(!confirm("Bu şərhi silmək istəyirsən?"))return;
    button.disabled=true;
    const {error:deleteError}=await supabase.from("comments").delete().eq("id",button.dataset.deleteComment).eq("user_id",session.user.id);
    if(deleteError){button.disabled=false;notify("Şərh silinmədi: "+deleteError.message);}else await loadPostComments(postId);
  }));
}
async function showCreatePost() {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  const content = document.querySelector(".content");
  content.innerHTML = `<div class="create-post-page"><div class="section-heading"><div><h2>Paylaşım yarat</h2><p class="muted">BAZAR icması ilə yeniliklərini bölüş</p></div><button class="text-btn" id="postBack">← Lentə qayıt</button></div>
    <form id="createPostForm" class="seller-card seller-form"><label>Paylaşım mətni<textarea id="postCaption" rows="5" maxlength="2000" placeholder="Nə paylaşmaq istəyirsən?"></textarea></label>
    <label>Şəkil seç<input id="postMediaFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label>
    <label>Şəkil linki (istəyə görə)<input id="postMedia" type="url" placeholder="https://..."></label>
    <p class="muted">Telefon qalereyasından JPG, PNG, WEBP və ya GIF seç. Maksimum 10 MB.</p>
    <button class="primary-btn" id="publishPost" type="submit">Paylaş</button><p id="postMessage" class="profile-message" role="status"></p></form></div>`;
  document.getElementById("postBack").addEventListener("click",()=>showHome());
  document.getElementById("createPostForm").addEventListener("submit",async event=>{
    event.preventDefault();
    const caption=document.getElementById("postCaption").value.trim();
    let media_url=document.getElementById("postMedia").value.trim();
    const mediaFile=document.getElementById("postMediaFile").files[0];
    const message=document.getElementById("postMessage");
    if(!caption&&!media_url&&!mediaFile){message.textContent="Mətn və ya şəkil əlavə et.";return;}
    const button=document.getElementById("publishPost");button.disabled=true;button.textContent="Paylaşılır...";
    try { if(mediaFile) media_url=await uploadBazarMedia(supabase,session.user.id,mediaFile,"posts"); }
    catch(uploadError){button.disabled=false;button.textContent="Paylaş";message.textContent="Şəkil yüklənmədi: "+uploadError.message;return;}
    const {error}=await supabase.from("posts").insert({author_id:session.user.id,caption:caption||null,media_url:media_url||null});
    button.disabled=false;button.textContent="Paylaş";
    if(error) message.textContent="Paylaşım alınmadı: "+error.message;
    else {notify("Paylaşım lentə əlavə edildi.");showHome();}
  });
}
async function showSellerCabinet() {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  const user = session.user;
  const content = document.querySelector(".content");
  const { data: shops, error } = await supabase.from("shops")
    .select("id,name,description,logo_url,cover_url,status,created_at").eq("owner_id", user.id).order("created_at", { ascending: false });
  if (error) { notify("Mağaza məlumatlarını yükləmək olmadı: " + error.message); return; }
  const shop = shops?.[0];
  if (!shop) {
    content.innerHTML = `
      <div class="seller-page"><div class="section-heading"><div><h2>Satışa başla</h2><p class="muted">BAZAR-da öz mağazanı yarat</p></div><button class="text-btn" id="sellerBack">← Ana səhifə</button></div>
      <section class="seller-card"><div class="seller-icon">＋</div><h2>Öz mağazanı yarat</h2><p class="muted">Mağazan təsdiqləndikdən sonra məhsullarını əlavə edib satışa başlaya biləcəksən.</p>
      <form id="shopForm" class="seller-form">
        <label>Mağazanın adı<input id="shopName" maxlength="80" required placeholder="Məs: BAZAR Moda"></label>
        <label>Mağaza haqqında<textarea id="shopDescription" rows="4" maxlength="500" placeholder="Mağazanda nə satırsan?"></textarea></label>
        <button class="primary-btn" id="createShop" type="submit">Mağaza üçün müraciət et</button><p id="shopMessage" class="profile-message" role="status"></p>
      </form></section></div>`;
    document.getElementById("sellerBack").addEventListener("click", () => showHome());
  const sellerStatsRange = document.getElementById("sellerStatsRange");
  if (sellerStatsRange) sellerStatsRange.addEventListener("change", () => { document.getElementById("sellerStatsContent").innerHTML = renderSellerStats(sellerStatsRange.value); });
    document.getElementById("shopForm").addEventListener("submit", async event => {
      event.preventDefault();
      const button = document.getElementById("createShop");
      const message = document.getElementById("shopMessage");
      const name = document.getElementById("shopName").value.trim();
      const description = document.getElementById("shopDescription").value.trim();
      if (!name) return;
      button.disabled = true; button.textContent = "Göndərilir...";
      const { error: insertError } = await supabase.from("shops").insert({ owner_id: user.id, name, description: description || null, status: "pending" });
      button.disabled = false; button.textContent = "Mağaza üçün müraciət et";
      if (insertError) message.textContent = "Müraciət göndərilmədi: " + insertError.message;
      else showSellerCabinet();
    });
    return;
  }
  const statusLabel = shop.status === "approved" ? "Təsdiqlənib" : shop.status === "rejected" ? "Rədd edilib" : "Yoxlanılır";
  let productRows = [];
  let sellerStatsHtml = "";
  let sellerTrustHtml = "";
  let renderSellerStats = null;
  if (shop.status === "approved") {
    const { data: trustStats, error: trustStatsError } = await supabase.from("shop_trust_stats")
      .select("completed_orders,rated_orders,average_rating,dated_deliveries,on_time_deliveries,on_time_rate,trust_score,updated_at")
      .eq("shop_id", shop.id).maybeSingle();
    if (trustStatsError) notify("Etibar statistikası yüklənmədi: " + trustStatsError.message);
    const hasScore = trustStats?.trust_score !== null && trustStats?.trust_score !== undefined;
    sellerTrustHtml = '<section class="seller-card seller-trust-dashboard"><div class="seller-stats-heading"><div><h3>Mağaza etibarı</h3><p class="muted">Müştəri rəyləri və çatdırılma göstəriciləri</p></div><span class="seller-trust-score">' + (hasScore ? Number(trustStats.trust_score).toFixed(1) + '<small>/100</small>' : '—') + '</span></div>' +
      '<div class="seller-trust-metrics"><div><span>Tamamlanmış sifariş</span><strong>' + Number(trustStats?.completed_orders || 0) + '</strong></div><div><span>Orta rəy</span><strong>' + (trustStats?.average_rating !== null && trustStats?.average_rating !== undefined ? Number(trustStats.average_rating).toFixed(2) + '/5' : '—') + '</strong></div><div><span>Rəy sayı</span><strong>' + Number(trustStats?.rated_orders || 0) + '</strong></div><div><span>Tarixli çatdırılma</span><strong>' + Number(trustStats?.dated_deliveries || 0) + '</strong></div><div><span>Vaxtında çatdırılma</span><strong>' + (trustStats?.on_time_rate !== null && trustStats?.on_time_rate !== undefined ? Number(trustStats.on_time_rate).toFixed(0) + '%' : '—') + '</strong></div><div><span>Vaxtında çatdırılan</span><strong>' + Number(trustStats?.on_time_deliveries || 0) + '</strong></div></div>' +
      '<p class="muted seller-trust-explain">' + (hasScore ? 'Etibar balın müştəri rəylərinin 70%-i və vaxtında çatdırılmanın 30%-i əsasında hesablanır.' : 'Balın hesablanması üçün ən azı 5 tamamlanmış sifariş, 3 rəy və 3 tarixli çatdırılma lazımdır. Göstəricilər avtomatik yenilənir.') + '</p></section>';
  }
  if (shop.status === "approved") {
    const { data: shopProductIds, error: idsError } = await supabase.from("products").select("id,name").eq("shop_id", shop.id);
    if (idsError) notify("Məhsul siyahısı statistikaya yüklənmədi: " + idsError.message);
    const productIds = (shopProductIds || []).map(product => product.id);
    let orderRows = [];
    if (productIds.length) {
      const { data: sellerOrders, error: sellerOrdersError } = await supabase.from("orders").select("product_id,quantity,total,status,created_at").in("product_id", productIds).order("created_at", { ascending: false }).limit(500);
      if (sellerOrdersError) notify("Satış statistikası yüklənmədi: " + sellerOrdersError.message);
      else orderRows = sellerOrders || [];
    }
    renderSellerStats = period => {
      const now = new Date();
      const days = period === "7" ? 7 : period === "30" ? 30 : period === "90" ? 90 : null;
      const start = days ? new Date(now.getTime() - days * 86400000) : null;
      const filteredRows = orderRows.filter(order => !start || new Date(order.created_at) >= start);
      const completedRows = filteredRows.filter(order => order.status === "completed");
      const pendingCount = filteredRows.filter(order => order.status === "pending").length;
      const activeCount = filteredRows.filter(order => ["confirmed", "shipped", "delivered"].includes(order.status)).length;
      const completedUnits = completedRows.reduce((sum, order) => sum + Number(order.quantity || 0), 0);
      const completedRevenue = completedRows.reduce((sum, order) => sum + Number(order.total || 0), 0);
      const productSales = new Map();
      completedRows.forEach(order => productSales.set(order.product_id, (productSales.get(order.product_id) || 0) + Number(order.quantity || 0)));
      const topProducts = [...productSales.entries()].sort((a,b) => b[1]-a[1]).slice(0,3).map(([productId, units]) => { const product = (shopProductIds || []).find(item => item.id === productId); return product ? '<li><span>' + escapeHtml(product.name) + '</span><strong>' + units + ' ədəd</strong></li>' : ""; }).filter(Boolean).join("");
      const productReport = (shopProductIds || []).map(product => {
        const rows = filteredRows.filter(order => order.product_id === product.id);
        const completed = rows.filter(order => order.status === "completed");
        const units = completed.reduce((sum, order) => sum + Number(order.quantity || 0), 0);
        const revenue = completed.reduce((sum, order) => sum + Number(order.total || 0), 0);
        return '<tr><td>' + escapeHtml(product.name) + '</td><td>' + rows.length + '</td><td>' + units + '</td><td>' + revenue.toFixed(2) + ' AZN</td></tr>';
      }).join("");
      const buckets = new Map();
      completedRows.forEach(order => {
        const date = new Date(order.created_at);
        if (Number.isNaN(date.getTime())) return;
        let key, label;
        if (period === "7" || period === "30") { key = date.toISOString().slice(0,10); label = date.toLocaleDateString("az-AZ", {day:"2-digit",month:"2-digit"}); }
        else if (period === "90") { const week = new Date(date); week.setHours(0,0,0,0); week.setDate(week.getDate() - ((week.getDay()+6)%7)); key = week.toISOString().slice(0,10); label = week.toLocaleDateString("az-AZ", {day:"2-digit",month:"2-digit"}); }
        else { key = date.getFullYear() + "-" + String(date.getMonth()+1).padStart(2,"0"); label = date.toLocaleDateString("az-AZ", {month:"short",year:"2-digit"}); }
        const item = buckets.get(key) || {label, amount:0}; item.amount += Number(order.total || 0); buckets.set(key,item);
      });
      const chartItems = [...buckets.entries()].sort((a,b) => a[0].localeCompare(b[0])).slice(period === "all" ? -6 : -30);
      const maxAmount = Math.max(1, ...chartItems.map(item => item[1].amount));
      const bars = chartItems.map(item => '<div class="seller-chart-col"><div class="seller-chart-bar-wrap"><div class="seller-chart-bar" style="height:' + Math.max(4, item[1].amount / maxAmount * 100) + '%" title="' + item[1].amount.toFixed(2) + ' AZN"></div></div><small>' + escapeHtml(item[1].label) + '</small></div>').join("");
      return '<div class="seller-stats-grid">' +
        '<div class="seller-stat"><span>Ümumi sifariş</span><strong>' + filteredRows.length + '</strong></div>' +
        '<div class="seller-stat"><span>Gözləyən</span><strong>' + pendingCount + '</strong></div>' +
        '<div class="seller-stat"><span>İcrada</span><strong>' + activeCount + '</strong></div>' +
        '<div class="seller-stat"><span>Tamamlanan</span><strong>' + completedRows.length + '</strong></div>' +
        '<div class="seller-stat seller-stat-highlight"><span>Təsdiqlənmiş satış</span><strong>' + completedRevenue.toFixed(2) + ' AZN</strong></div>' +
        '<div class="seller-stat"><span>Satılan məhsul</span><strong>' + completedUnits + ' ədəd</strong></div></div>' +
        '<h4>Satış qrafiki</h4><div class="seller-chart">' + (bars || '<p class="muted">Bu dövr üçün tamamlanmış satış yoxdur.</p>') + '</div>' +
        '<h4>Ən çox satılan məhsullar</h4>' + (topProducts ? '<ol class="seller-top-products">' + topProducts + '</ol>' : '<p class="muted">Bu dövr üçün tamamlanmış satış yoxdur.</p>') +
        '<h4>Məhsul üzrə hesabat</h4><div class="seller-product-report-wrap"><table class="seller-product-report"><thead><tr><th>Məhsul</th><th>Sifariş</th><th>Satılan</th><th>Satış məbləği</th></tr></thead><tbody>' + (productReport || '<tr><td colspan="4">Hələ məhsul yoxdur.</td></tr>') + '</tbody></table></div>';
    };
    sellerStatsHtml = '<section class="seller-card"><div class="seller-stats-heading"><h3>Satış statistikası</h3><select id="sellerStatsRange" aria-label="Statistika dövrü"><option value="7">Son 7 gün</option><option value="30" selected>Son 30 gün</option><option value="90">Son 90 gün</option><option value="all">Bütün dövr</option></select></div><div id="sellerStatsContent">' + renderSellerStats("30") + '</div><p class="muted seller-stats-note">Məlumat son 500 sifariş üzrə hesablanır. Satış məbləği yalnız tamamlanmış sifarişlərdir; komissiya və çatdırılma xərcləri çıxılmayıb.</p></section>';
  }
  if (shop.status === "approved") {
    const { data, error: productError } = await supabase.from("products")
      .select("id,name,description,price,category,status,created_at,image_url,image_urls,stock").eq("shop_id", shop.id).order("created_at", { ascending: false });
    if (productError) { notify("Məhsulları yükləmək olmadı: " + productError.message); return; }
    productRows = data || [];
  }
  let stockHistoryRows = [];
  if (shop.status === "approved") {
    const { data: movements, error: movementError } = await supabase.from("product_stock_movements")
      .select("product_id,previous_stock,new_stock,quantity_change,change_type,created_at")
      .eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(100);
    if (movementError) notify("Stok tarixçəsi yüklənmədi: " + movementError.message);
    else stockHistoryRows = movements || [];
  }
  const productNameById = new Map(productRows.map(product => [product.id, product.name]));
  const stockHistoryHtml = stockHistoryRows.length ? '<section class="seller-card"><h3>Son stok dəyişiklikləri</h3><div class="seller-stock-history">' + stockHistoryRows.map(item => {
    const labels = {initial:"İlkin stok",manual:"Əl ilə yeniləndi",sale:"Sifariş üzrə azaldı",cancellation:"Ləğv edilən sifariş geri qaytarıldı"};
    const previous = item.previous_stock === null ? "—" : Number(item.previous_stock);
    const next = item.new_stock === null ? "—" : Number(item.new_stock);
    const delta = Number(item.quantity_change || 0);
    const signed = delta > 0 ? "+" + delta : String(delta);
    return '<div class="seller-stock-history-row"><div><strong>' + escapeHtml(productNameById.get(item.product_id) || "Məhsul") + '</strong><small>' + escapeHtml(labels[item.change_type] || "Stok dəyişikliyi") + ' · ' + new Date(item.created_at).toLocaleString("az-AZ") + '</small></div><span>' + previous + ' → ' + next + '</span><b>' + signed + '</b></div>';
  }).join("") + '</div><p class="muted seller-stats-note">Son 100 stok əməliyyatı göstərilir.</p></section>' : '<section class="seller-card"><h3>Stok tarixçəsi</h3><p class="muted">Hələ stok dəyişikliyi qeydə alınmayıb.</p></section>';
  content.innerHTML = `
    <div class="seller-page"><div class="section-heading"><div><h2>Satıcı kabineti</h2><p class="muted">Mağazanı və məhsullarını idarə et</p></div><button class="text-btn" id="sellerBack">← Ana səhifə</button></div>
    <section class="seller-card">
      <div class="seller-top"><div class="seller-icon">▦</div><div><h2>${escapeHtml(shop.name)}</h2><p class="muted">${escapeHtml(shop.description || "Mağaza təsviri əlavə edilməyib")}</p></div></div>
      <span class="seller-status ${shop.status === "approved" ? "approved" : ""}">${statusLabel}</span>
      ${shop.status === "pending" ? '<p class="seller-note">Mağazan administrator tərəfindən yoxlanılır. Təsdiqdən sonra məhsul əlavə edə biləcəksən.</p>' : ""}
      ${shop.status === "rejected" ? '<p class="seller-note">Mağaza müraciətin təsdiqlənməyib. Dəstək üçün bizimlə əlaqə saxla.</p>' : ""}
    </section>
    ${sellerTrustHtml}
    ${sellerStatsHtml}
    <section class="seller-card"><h3>Mağazanın görünüşü</h3>
      <p class="muted">Loqo və örtük şəkli mağaza səhifəndə görünəcək. JPG, PNG, WEBP və GIF — maksimum 10 MB.</p>
      <form id="shopBrandingForm" class="seller-form">
        <label>Mağaza loqosu<input id="shopLogoFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label>
        ${shop.logo_url ? '<img src="' + escapeAttr(shop.logo_url) + '" alt="Mağaza loqosu" style="width:88px;height:88px;object-fit:cover;border-radius:18px">' : '<p class="muted">Loqo əlavə edilməyib.</p>'}
        <label>Örtük şəkli<input id="shopCoverFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label>
        ${shop.cover_url ? '<img src="' + escapeAttr(shop.cover_url) + '" alt="Mağaza örtüyü" style="width:100%;max-height:150px;object-fit:cover;border-radius:14px">' : '<p class="muted">Örtük şəkli əlavə edilməyib.</p>'}
        <button class="primary-btn" id="saveShopBranding" type="submit">Şəkilləri yadda saxla</button><p id="shopBrandingMessage" class="profile-message" role="status"></p>
      </form>
    </section>
    ${shop.status === "approved" ? `
      <section class="seller-card"><h3>Yeni məhsul əlavə et</h3>
      <form id="productForm" class="seller-form">
        <label>Məhsulun adı<input id="productName" maxlength="120" required placeholder="Məs: Qadın çantası"></label>
        <label>Kateqoriya<select id="productCategory"><option value="">Kateqoriya seç</option><option>Geyim və moda</option><option>Elektronika</option><option>Telefon və aksesuar</option><option>Ev və məişət</option><option>Gözəllik və sağlamlıq</option><option>Uşaq və oyuncaq</option><option>İdman və istirahət</option><option>Ərzaq</option><option>Avtomobil</option><option>Kitab və dəftərxana</option><option>Zərgərlik</option><option>Digər</option></select></label>
        <label>Qiymət (AZN)<input id="productPrice" type="number" min="0.01" step="0.01" required placeholder="25.00"></label><label>Başlanğıc stok (ədəd; 0 = satışda deyil)<input id="productStock" type="number" min="0" max="1000000" step="1" required value="0"></label>
        <label>Məhsul şəkilləri (maksimum 5)<input id="productImageFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple></label><label>Əsas şəkil linki (istəyə görə)<input id="productImage" type="url" placeholder="https://..."></label><p class="muted">Telefon qalereyasından 5-ə qədər şəkil seçə bilərsən. Hər şəkil maksimum 10 MB.</p><div id="productImagePreview" class="product-image-preview" aria-live="polite"></div>
        <label>Təsvir<textarea id="productDescription" rows="3" maxlength="1000" placeholder="Məhsul haqqında məlumat"></textarea></label>
        <button class="primary-btn" id="addProduct" type="submit">Məhsulu yoxlamaya göndər</button><p id="productMessage" class="profile-message" role="status"></p>
      </form></section>
      <section class="seller-card"><h3>Məhsullarım</h3>${productRows.length ? productRows.map(p => {
        const urls = [...new Set([...(Array.isArray(p.image_urls) ? p.image_urls : []), p.image_url].filter(url => typeof url === "string" && (url.startsWith("https://") || url.startsWith("http://"))))].slice(0,5);
        return `<div class="seller-product seller-product-manage"><div class="seller-product-main">${urls.length ? '<div class="seller-product-thumbs">' + urls.map(url => '<img src="' + escapeAttr(url) + '" alt="Məhsul şəkli">').join("") + '</div>' : '<div class="seller-product-no-image">Şəkil yoxdur</div>'}<div><strong>${escapeHtml(p.name)}</strong><small>${Number(p.price).toFixed(2)} AZN · Stok: ${p.stock === null ? "qeyd edilməyib" : Number(p.stock) + " ədəd"} · ${urls.length} şəkil</small>${p.stock === null ? '<span class="stock-alert">Stok qeyd edilməyib</span>' : p.stock === 0 ? '<span class="stock-alert">Stok bitib</span>' : p.stock <= 5 ? '<span class="stock-alert">Stok azalır</span>' : ''}</div></div><div class="seller-product-tools"><span class="seller-status ${p.status === "approved" ? "approved" : ""}">${p.status === "approved" ? "Aktiv" : p.status === "rejected" ? "Rədd edilib" : "Yoxlanılır"}</span><button type="button" class="outline-btn" data-product-edit-toggle="${escapeAttr(p.id)}">Məlumatları redaktə et</button><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden data-product-image-input="${escapeAttr(p.id)}"><button type="button" class="outline-btn" data-product-image-replace="${escapeAttr(p.id)}">Şəkilləri dəyiş</button>${urls.length ? '<button type="button" class="outline-btn danger-btn" data-product-image-clear="' + escapeAttr(p.id) + '">Şəkilləri sil</button>' : ''}</div><form class="seller-stock-form" data-product-stock-form="${escapeAttr(p.id)}"><label>Stok (ədəd)<input name="stock" type="number" min="0" max="1000000" step="1" required value="${p.stock === null ? "" : Number(p.stock)}" placeholder="Miqdarı daxil et"></label><button type="submit" class="outline-btn">Stoku yenilə</button><p class="profile-message" role="status"></p></form><form class="seller-product-edit-form" data-product-edit-form="${escapeAttr(p.id)}" hidden><label>Məhsulun adı<input name="name" maxlength="120" required value="${escapeAttr(p.name)}"></label><label>Qiymət (AZN)<input name="price" type="number" min="0.01" max="100000000" step="0.01" required value="${Number(p.price)}"></label><label>Kateqoriya<select name="category"><option value="">Kateqoriya seç</option>${["Geyim və moda","Elektronika","Telefon və aksesuar","Ev və məişət","Gözəllik və sağlamlıq","Uşaq və oyuncaq","İdman və istirahət","Ərzaq","Avtomobil","Kitab və dəftərxana","Zərgərlik","Digər"].map(category => '<option value="' + escapeAttr(category) + '"' + (p.category === category ? " selected" : "") + '>' + escapeHtml(category) + '</option>').join("")}</select></label><label>Təsvir<textarea name="description" rows="3" maxlength="1000">${escapeHtml(p.description || "")}</textarea></label><button type="submit" class="primary-btn">Dəyişiklikləri yadda saxla</button><button type="button" class="outline-btn" data-product-edit-cancel="${escapeAttr(p.id)}">Ləğv et</button><p class="profile-message" role="status"></p></form></div>`;
      }).join("") : '<p class="muted">Hələ məhsul əlavə etməmisən.</p>'}</section>${stockHistoryHtml}` : ""}
    </div>`;
  document.getElementById("sellerBack").addEventListener("click", () => showHome());
  document.getElementById("shopBrandingForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("saveShopBranding");
    const message = document.getElementById("shopBrandingMessage");
    const logoFile = document.getElementById("shopLogoFile").files[0];
    const coverFile = document.getElementById("shopCoverFile").files[0];
    if (!logoFile && !coverFile) { message.textContent = "Əvvəlcə loqo və ya örtük şəkli seç."; return; }
    button.disabled = true; button.textContent = "Yüklənir...";
    try {
      const updates = {};
      if (logoFile) updates.logo_url = await uploadBazarMedia(supabase, user.id, logoFile, "shop-logos");
      if (coverFile) updates.cover_url = await uploadBazarMedia(supabase, user.id, coverFile, "shop-covers");
      const { error: updateError } = await supabase.from("shops").update(updates).eq("id", shop.id).eq("owner_id", user.id);
      if (updateError) throw updateError;
      notify("Mağaza şəkilləri yeniləndi.");
      await showSellerCabinet();
    } catch (error) {
      message.textContent = "Şəkilləri yadda saxlamaq olmadı: " + error.message;
      button.disabled = false; button.textContent = "Şəkilləri yadda saxla";
    }
  });
  document.querySelectorAll("[data-product-stock-form]").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".profile-message");
      const stock = Number(new FormData(form).get("stock"));
      if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) { message.textContent = "Stok 0–1 000 000 arası tam ədəd olmalıdır."; return; }
      button.disabled = true; button.textContent = "Yadda saxlanılır...";
      const { error } = await supabase.rpc("update_bazar_product_stock", { p_product_id: form.dataset.productStockForm, p_stock: stock });
      if (error) { message.textContent = "Stok yenilənmədi: " + error.message; button.disabled = false; button.textContent = "Stoku yenilə"; return; }
      notify("Məhsul stoku yeniləndi.");
      await showSellerCabinet();
    });
  });
  document.querySelectorAll("[data-product-edit-toggle]").forEach(button => {
    button.addEventListener("click", () => {
      const form = document.querySelector('[data-product-edit-form="' + button.dataset.productEditToggle + '"]');
      if (form) form.hidden = !form.hidden;
    });
  });
  document.querySelectorAll("[data-product-edit-cancel]").forEach(button => {
    button.addEventListener("click", () => {
      const form = document.querySelector('[data-product-edit-form="' + button.dataset.productEditCancel + '"]');
      if (form) form.hidden = true;
    });
  });
  document.querySelectorAll("[data-product-edit-form]").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".profile-message");
      const values = new FormData(form);
      const name = String(values.get("name") || "").trim();
      const price = Number(values.get("price"));
      const category = String(values.get("category") || "").trim();
      const description = String(values.get("description") || "").trim();
      if (name.length < 2 || name.length > 120 || !Number.isFinite(price) || price <= 0 || price > 100000000 || description.length > 1000) {
        message.textContent = "Məlumatları düzgün daxil et.";
        return;
      }
      button.disabled = true;
      button.textContent = "Yadda saxlanılır...";
      const { error: updateError } = await supabase.rpc("update_bazar_product_details", {
        p_product_id: form.dataset.productEditForm,
        p_name: name,
        p_price: price,
        p_category: category || null,
        p_description: description || null
      });
      if (updateError) {
        message.textContent = "Dəyişikliklər saxlanmadı: " + updateError.message;
        button.disabled = false;
        button.textContent = "Dəyişiklikləri yadda saxla";
        return;
      }
      notify("Məhsul məlumatları yeniləndi və yenidən yoxlamaya göndərildi.");
      await showSellerCabinet();
    });
  });
  document.querySelectorAll("[data-product-image-replace]").forEach(button => {
    button.addEventListener("click", () => document.querySelector('[data-product-image-input="' + button.dataset.productImageReplace + '"]')?.click());
  });
  document.querySelectorAll("[data-product-image-input]").forEach(input => {
    input.addEventListener("change", async () => {
      const files = Array.from(input.files || []);
      if (!files.length) return;
      if (files.length > 5) { notify("Maksimum 5 şəkil seçə bilərsən."); input.value = ""; return; }
      const productId = input.dataset.productImageInput;
      const button = document.querySelector('[data-product-image-replace="' + productId + '"]');
      if (button) { button.disabled = true; button.textContent = "Yüklənir..."; }
      try {
        const urls = [];
        for (const file of files) urls.push(await uploadBazarMedia(supabase, user.id, file, "products"));
        const { error: updateError } = await supabase.rpc("update_bazar_product_images", { p_product_id: productId, p_image_urls: urls });
        if (updateError) throw updateError;
        notify("Şəkillər yeniləndi; məhsul yenidən yoxlamaya göndərildi.");
        await showSellerCabinet();
      } catch (error) {
        notify("Şəkilləri yeniləmək olmadı: " + error.message);
        if (button) { button.disabled = false; button.textContent = "Şəkilləri dəyiş"; }
        input.value = "";
      }
    });
  });
  document.querySelectorAll("[data-product-image-clear]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!confirm("Bu məhsulun bütün şəkillərini silmək istəyirsən?")) return;
      button.disabled = true; button.textContent = "Silinir...";
      const { error: updateError } = await supabase.rpc("update_bazar_product_images", { p_product_id: button.dataset.productImageClear, p_image_urls: [] });
      if (updateError) { notify("Şəkillər silinmədi: " + updateError.message); button.disabled = false; button.textContent = "Şəkilləri sil"; return; }
      notify("Şəkillər silindi; məhsul yenidən yoxlamaya göndərildi.");
      await showSellerCabinet();
    });
  });
  const productImageInput = document.getElementById("productImageFile");
  if (productImageInput) productImageInput.addEventListener("change", () => {
    const files = Array.from(productImageInput.files || []);
    const preview = document.getElementById("productImagePreview");
    if (!preview) return;
    if (files.length > 5) {
      productImageInput.value = "";
      preview.textContent = "Maksimum 5 şəkil seçə bilərsən.";
      return;
    }
    preview.innerHTML = files.map((file, index) => '<div class="product-image-preview-item"><img src="' + URL.createObjectURL(file) + '" alt="Seçilmiş şəkil ' + (index + 1) + '"><span>' + (index + 1) + '</span></div>').join("");
  });
  const productForm = document.getElementById("productForm");
  if (productForm) productForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("addProduct");
    const message = document.getElementById("productMessage");
    const name = document.getElementById("productName").value.trim();
    const price = Number(document.getElementById("productPrice").value);
    const stock = Number(document.getElementById("productStock").value);
    let image_url = document.getElementById("productImage").value.trim();
    const imageFiles = Array.from(document.getElementById("productImageFile").files || []);
    if (imageFiles.length > 5) { message.textContent = "Maksimum 5 şəkil seçə bilərsən."; return; }
    if (!name || !Number.isFinite(price) || price <= 0 || !Number.isInteger(stock) || stock < 0 || stock > 1000000) { message.textContent = "Məhsul adı, qiymət və düzgün stok miqdarı daxil et."; return; }
    button.disabled = true; button.textContent = "Göndərilir...";
    let image_urls = [];
    let insertError = null;
    try {
      for (const file of imageFiles) image_urls.push(await uploadBazarMedia(supabase, user.id, file, "products"));
      if (image_urls.length) image_url = image_urls[0];
      else if (image_url) image_urls = [image_url];
    } catch (uploadError) {
      button.disabled = false; button.textContent = "Məhsulu yoxlamaya göndər";
      message.textContent = "Şəkil yüklənmədi: " + uploadError.message; return;
    }
    const { error: productInsertError } = await supabase.from("products").insert({
      shop_id: shop.id, name, price, stock, category: document.getElementById("productCategory").value.trim() || null,
      image_url: image_url || null, image_urls, description: document.getElementById("productDescription").value.trim() || null, status: "pending"
    });
    insertError = productInsertError;
    button.disabled = false; button.textContent = "Məhsulu yoxlamaya göndər";
    if (insertError) message.textContent = "Məhsul göndərilmədi: " + insertError.message;
    else showSellerCabinet();
  });
}



async function showAdminPanel() {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("role").eq("id", session.user.id).maybeSingle();
  if (profileError || profile?.role !== "admin") {
    notify("Bu bölməyə yalnız administrator daxil ola bilər.");
    return;
  }
  const content = document.querySelector(".content");
  content.innerHTML = '<div class="seller-page"><div class="section-heading"><div><h2>Admin paneli</h2><p class="muted">Mağaza və məhsul müraciətlərini idarə et</p></div><button class="text-btn" id="adminBack">← Ana səhifə</button></div><div id="adminContent"><p class="muted">Müraciətlər yüklənir...</p></div></div>';
  document.getElementById("adminBack").addEventListener("click", () => showHome());
  const target = document.getElementById("adminContent");
  const [{ data: shops, error: shopsError }, { data: products, error: productsError }, {data: shopRisks, error: shopRisksError}, {data: productRisks, error: productRisksError}, {data: reports, error: reportsError}, {data: flaggedPosts, error: flaggedPostsError}, {data: flaggedComments, error: flaggedCommentsError}, {data: accountFlags, error: accountFlagsError}, {data: orderIssues, error: orderIssuesError}, {data: orderIssueEvents, error: orderIssueEventsError}, {data: reportEvents, error: reportEventsError}, {data: decisionEventsPage, error: decisionEventsFetchError}] = await Promise.all([
    supabase.from("shops").select("id,owner_id,name,description,status,created_at").eq("status","pending").order("created_at",{ascending:true}),
    supabase.from("products").select("id,shop_id,name,price,category,status,created_at").eq("status","pending").order("created_at",{ascending:true}),
    supabase.from("shop_risk_assessments").select("shop_id,risk_level,risk_reasons,checked_at"),
    supabase.from("product_risk_assessments").select("product_id,risk_level,risk_reasons,checked_at"),
    supabase.from("user_reports").select("id,reporter_id,reported_user_id,category,details,status,created_at,target_type,target_id").order("created_at",{ascending:false}).limit(100),
    supabase.from("posts").select("id,author_id,caption,moderation_reason,moderation_status,created_at").in("moderation_status",["review","hidden"]).order("created_at",{ascending:false}).limit(100),
    supabase.from("comments").select("id,user_id,post_id,body,moderation_reason,moderation_status,created_at").in("moderation_status",["review","hidden"]).order("created_at",{ascending:false}).limit(100),
    supabase.from("user_account_flags").select("id,user_id,report_count,distinct_reporters,details,status,updated_at").order("updated_at",{ascending:false}).limit(100),
    supabase.from("order_issues").select("id,order_id,reporter_id,issue_type,description,status,seller_response,created_at,orders(products(name))").order("created_at",{ascending:false}).limit(100),
    supabase.from("order_issue_events").select("id,issue_id,actor_id,event_type,previous_status,new_status,note,created_at").order("created_at",{ascending:false}).limit(500),
    supabase.from("user_report_events").select("id,report_id,actor_id,previous_status,new_status,created_at").order("created_at",{ascending:false}).limit(500),
    supabase.from("admin_decision_events").select("id,entity_type,entity_id,actor_id,previous_status,new_status,reason,created_at").order("created_at",{ascending:false}).range(0,499)
  ]);
  let decisionEvents=decisionEventsPage||[];
  let decisionEventsError=decisionEventsFetchError;
  for(let offset=500;!decisionEventsError&&offset<10000;offset+=500){
    const page=await supabase.from("admin_decision_events").select("id,entity_type,entity_id,actor_id,previous_status,new_status,reason,created_at").order("created_at",{ascending:false}).range(offset,offset+499);
    if(page.error){decisionEventsError=page.error;break;}
    decisionEvents.push(...(page.data||[]));
    if((page.data||[]).length<500)break;
  }
  if (shopsError || productsError || shopRisksError || productRisksError || reportsError || flaggedPostsError || flaggedCommentsError || accountFlagsError || orderIssuesError || orderIssueEventsError || reportEventsError || decisionEventsError) {
    target.innerHTML = '<div class="empty-card">Müraciətləri yükləmək olmadı: ' + escapeHtml((shopsError || productsError || shopRisksError || productRisksError || reportsError || flaggedPostsError || flaggedCommentsError || accountFlagsError || orderIssuesError || orderIssueEventsError || reportEventsError || decisionEventsError).message) + '</div>';
    return;
  }
  const ownerIds = [...new Set((shops || []).map(s => s.owner_id))];
  const shopIds = [...new Set((products || []).map(p => p.shop_id))];
  const [{ data: owners }, { data: productShops }] = await Promise.all([
    ownerIds.length ? supabase.from("profiles").select("id,full_name").in("id",ownerIds) : Promise.resolve({data:[]}),
    shopIds.length ? supabase.from("shops").select("id,name").in("id",shopIds) : Promise.resolve({data:[]})
  ]);
  const reportUserIds=[...new Set([...(reports||[]).flatMap(report=>[report.reporter_id,report.reported_user_id]),...(accountFlags||[]).map(flag=>flag.user_id)])];
  const {data:reportPeople}=reportUserIds.length?await supabase.from("profiles").select("id,full_name,username").in("id",reportUserIds):{data:[]};
  const reportPeopleMap=Object.fromEntries((reportPeople||[]).map(person=>[person.id,person.full_name||person.username||"İstifadəçi"]));
  const reportEventActorIds=[...new Set((reportEvents||[]).map(event=>event.actor_id).filter(Boolean))];
  const {data:reportEventPeople}=reportEventActorIds.length?await supabase.from("profiles").select("id,full_name,username").in("id",reportEventActorIds):{data:[]};
  const reportEventPeopleMap=Object.fromEntries((reportEventPeople||[]).map(person=>[person.id,person.full_name||person.username||"Administrator"]));
  const reportEventsById={};
  (reportEvents||[]).forEach(event=>{(reportEventsById[event.report_id] ||= []).push(event);});
  const moderationUserIds=[...new Set([...(flaggedPosts||[]).map(row=>row.author_id),...(flaggedComments||[]).map(row=>row.user_id)])];
  const {data:moderationPeople}=moderationUserIds.length?await supabase.from("profiles").select("id,full_name,username").in("id",moderationUserIds):{data:[]};
  const moderationPeopleMap=Object.fromEntries((moderationPeople||[]).map(person=>[person.id,person.full_name||person.username||"İstifadəçi"]));
  const decisionActorIds=[...new Set((decisionEvents||[]).map(event=>event.actor_id).filter(Boolean))];
  const decisionShopIds=[...new Set((decisionEvents||[]).filter(event=>event.entity_type==="shop").map(event=>event.entity_id))];
  const decisionProductIds=[...new Set((decisionEvents||[]).filter(event=>event.entity_type==="product").map(event=>event.entity_id))];
  const [{data:decisionActors},{data:decisionShops},{data:decisionProducts}]=await Promise.all([
    decisionActorIds.length?supabase.from("profiles").select("id,full_name,username").in("id",decisionActorIds):Promise.resolve({data:[]}),
    decisionShopIds.length?supabase.from("shops").select("id,name").in("id",decisionShopIds):Promise.resolve({data:[]}),
    decisionProductIds.length?supabase.from("products").select("id,name").in("id",decisionProductIds):Promise.resolve({data:[]})
  ]);
  const decisionActorMap=Object.fromEntries((decisionActors||[]).map(person=>[person.id,person.full_name||person.username||"Administrator"]));
  const decisionEntityMap={...(Object.fromEntries((decisionShops||[]).map(item=>["shop:"+item.id,item.name]))),...(Object.fromEntries((decisionProducts||[]).map(item=>["product:"+item.id,item.name])))};
  const decisionStatusLabels={pending:"Gözləyirdi",approved:"Təsdiqləndi",rejected:"Rədd edildi"};
  const renderDecisionHistory=(events)=>events.map(event=>'<article class="seller-product admin-request"><div><strong>'+(event.entity_type==="shop"?"Mağaza":"Məhsul")+': '+escapeHtml(decisionEntityMap[event.entity_type+":"+event.entity_id]||"Silinmiş və ya tapılmayan qeyd")+'</strong><small>'+escapeHtml(decisionStatusLabels[event.previous_status]||event.previous_status)+' → '+escapeHtml(decisionStatusLabels[event.new_status]||event.new_status)+'</small><small>Qərar verən: '+escapeHtml(decisionActorMap[event.actor_id]||"Administrator")+' · '+new Date(event.created_at).toLocaleString("az-AZ")+'</small>'+(event.reason?'<p class="muted">Səbəb: '+escapeHtml(event.reason)+'</p>':'')+'</div></article>').join("")||'<p class="muted">Bu filtrə uyğun qərar tapılmadı.</p>';
  const decisionMonthStats=Array.from({length:6},(_,offset)=>{const date=new Date();date.setDate(1);date.setMonth(date.getMonth()-(5-offset));const key=date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0");return {key,label:date.toLocaleDateString("az-AZ",{month:"short",year:"2-digit"}),approved:0,rejected:0};});
  (decisionEvents||[]).forEach(event=>{const date=new Date(event.created_at);const key=date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0");const month=decisionMonthStats.find(item=>item.key===key);if(month&&event.new_status==="approved")month.approved++;else if(month&&event.new_status==="rejected")month.rejected++;});
  const decisionApprovedTotal=decisionMonthStats.reduce((sum,item)=>sum+item.approved,0);
  const decisionRejectedTotal=decisionMonthStats.reduce((sum,item)=>sum+item.rejected,0);
  const decisionMonthMax=Math.max(1,...decisionMonthStats.map(item=>item.approved+item.rejected));
  const decisionEntityStats=["shop","product"].map(type=>{const rows=(decisionEvents||[]).filter(event=>event.entity_type===type);return {type,label:type==="shop"?"Mağazalar":"Məhsullar",approved:rows.filter(event=>event.new_status==="approved").length,rejected:rows.filter(event=>event.new_status==="rejected").length};});
  const decisionEntityStatsMarkup='<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:10px 0">'+decisionEntityStats.map(item=>'<div class="seller-card"><h4>'+item.label+'</h4><p><strong style="color:#16a34a">'+item.approved+'</strong> təsdiq</p><p><strong style="color:#dc2626">'+item.rejected+'</strong> rədd</p><small>Cəmi: '+(item.approved+item.rejected)+'</small></div>').join("")+'</div><small class="muted">Bu göstəricilər tarixçədə yüklənən son 10 000 qərara qədər olan qeydlər əsasında hesablanır.</small>';

  const decisionStatsMarkup='<div class="stats-grid" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0"><div class="seller-card"><small>Təsdiqlənən qərarlar · 6 ay</small><strong>'+decisionApprovedTotal+'</strong></div><div class="seller-card"><small>Rədd edilən qərarlar · 6 ay</small><strong>'+decisionRejectedTotal+'</strong></div></div><div class="seller-card" style="margin:10px 0"><h4>Aylıq qərar statistikası</h4><div style="display:flex;align-items:flex-end;gap:10px;min-height:150px;padding:10px 0">'+decisionMonthStats.map(item=>{const approvedHeight=Math.round(item.approved/decisionMonthMax*100);const rejectedHeight=Math.round(item.rejected/decisionMonthMax*100);return '<div style="flex:1;min-width:0;text-align:center"><div style="height:112px;display:flex;align-items:flex-end;justify-content:center;gap:3px"><div title="Təsdiqləndi: '+item.approved+'" style="width:40%;height:'+approvedHeight+'%;min-height:'+(item.approved?4:0)+'px;background:#16a34a;border-radius:4px 4px 0 0"></div><div title="Rədd edildi: '+item.rejected+'" style="width:40%;height:'+rejectedHeight+'%;min-height:'+(item.rejected?4:0)+'px;background:#dc2626;border-radius:4px 4px 0 0"></div></div><small>'+escapeHtml(item.label)+'</small><small style="display:block">'+(item.approved+item.rejected)+'</small></div>';}).join("")+'</div><small>Yaşıl: təsdiq · Qırmızı: rədd</small></div>';
  const decisionActorOptions=(decisionActorIds||[]).map(id=>'<option value="'+escapeAttr(id)+'">'+escapeHtml(decisionActorMap[id]||"Administrator")+'</option>').join("");
  const decisionHistoryMarkup='<div class="filter-row" style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><select data-decision-type aria-label="Qərar növü"><option value="all">Bütün qeydlər</option><option value="shop">Yalnız mağazalar</option><option value="product">Yalnız məhsullar</option></select><select data-decision-status aria-label="Qərar statusu"><option value="all">Bütün statuslar</option><option value="approved">Təsdiqləndi</option><option value="rejected">Rədd edildi</option></select><select data-decision-actor aria-label="Administrator"><option value="all">Bütün administratorlar</option>'+decisionActorOptions+'</select><input data-decision-from type="date" aria-label="Başlanğıc tarixi"><input data-decision-to type="date" aria-label="Son tarix"><input data-decision-search type="search" placeholder="Mağaza və ya məhsul axtar" aria-label="Mağaza və ya məhsul axtar"></div><div style="display:flex;justify-content:flex-end;margin:8px 0"><button type="button" class="outline-btn" data-decision-export>CSV hesabatını endir</button></div><div data-decision-results>'+renderDecisionHistory(decisionEvents||[])+'</div>';
  const ownerMap = Object.fromEntries((owners || []).map(p => [p.id,p.full_name || "İstifadəçi"]));
  const shopMap = Object.fromEntries((productShops || []).map(s => [s.id,s.name]));
  const shopRiskMap=Object.fromEntries((shopRisks||[]).map(row=>[row.shop_id,row]));
  const productRiskMap=Object.fromEntries((productRisks||[]).map(row=>[row.product_id,row]));
  const riskBadge=(item)=>!item?'<small class="risk-indicator risk-unchecked">Hələ yoxlanılmayıb</small>':'<small class="risk-indicator risk-'+escapeAttr(item.risk_level||"low")+'">'+(item.risk_level==="high"?"Yüksək risk":item.risk_level==="medium"?"Yoxlama tövsiyə olunur":"Aşağı risk")+'</small>'+(item.risk_reasons?.length?'<small class="risk-reasons">'+item.risk_reasons.map(reason=>escapeHtml(reason)).join(" · ")+'</small>':'');
  const shopMarkup = (shops || []).length ? shops.map(s => '<article class="seller-product admin-request"><div><strong>' + escapeHtml(s.name) + '</strong>'+riskBadge(shopRiskMap[s.id])+'<small>' + escapeHtml(s.description || "Təsvir yoxdur") + ' · Sahib: ' + escapeHtml(ownerMap[s.owner_id] || "İstifadəçi") + '</small><small>' + new Date(s.created_at).toLocaleString("az-AZ") + '</small></div><div class="admin-actions"><button class="primary-btn" data-shop-approve="' + s.id + '">Təsdiqlə</button><button class="outline-btn" data-shop-reject="' + s.id + '">Rədd et</button></div></article>').join("") : '<p class="muted">Gözləyən mağaza müraciəti yoxdur.</p>';
  const productMarkup = (products || []).length ? products.map(p => '<article class="seller-product admin-request"><div><strong>' + escapeHtml(p.name) + '</strong>'+riskBadge(productRiskMap[p.id])+'<small>' + Number(p.price).toFixed(2) + ' AZN · ' + escapeHtml(p.category || "Kateqoriyasız") + ' · Mağaza: ' + escapeHtml(shopMap[p.shop_id] || "Mağaza") + '</small></div><div class="admin-actions"><button class="primary-btn" data-product-approve="' + p.id + '">Təsdiqlə</button><button class="outline-btn" data-product-reject="' + p.id + '">Rədd et</button></div></article>').join("") : '<p class="muted">Gözləyən məhsul yoxdur.</p>';
  const reportLabels={spam:"Spam",harassment:"Təhqir və təqib",fake_account:"Saxta hesab",scam:"Dələduzluq",inappropriate_content:"Uyğunsuz məzmun",other:"Digər"};
  const reviewReportIds=[...new Set((reports||[]).filter(r=>r.target_type&&r.target_id).map(r=>r.target_id))];
  const productReviewIds=(reports||[]).filter(r=>r.target_type==="product_review"&&r.target_id).map(r=>r.target_id);
  const shopReviewIds=(reports||[]).filter(r=>r.target_type==="shop_review"&&r.target_id).map(r=>r.target_id);
  const [{data:reportedProductReviews},{data:reportedShopReviews}]=await Promise.all([
    productReviewIds.length?supabase.from("product_reviews").select("id,product_id,comment,moderation_status").in("id",productReviewIds):Promise.resolve({data:[]}),
    shopReviewIds.length?supabase.from("shop_reviews").select("id,shop_id,comment,moderation_status").in("id",shopReviewIds):Promise.resolve({data:[]})
  ]);
  const reviewTargetMap=new Map();
  (reportedProductReviews||[]).forEach(r=>reviewTargetMap.set(r.id,{type:"product_review",label:"Məhsul rəyi",body:r.comment,status:r.moderation_status}));
  (reportedShopReviews||[]).forEach(r=>reviewTargetMap.set(r.id,{type:"shop_review",label:"Satıcı rəyi",body:r.comment,status:r.moderation_status}));
  const reportGroups=new Map();
  (reports||[]).forEach(report=>{
    const key=report.target_type&&report.target_id?report.target_type+":"+report.target_id:"user:"+report.reported_user_id;
    const group=reportGroups.get(key)||{count:0,reporters:new Set(),open:0,categories:new Set(),latest:report.created_at};
    group.count++;group.reporters.add(report.reporter_id);group.categories.add(report.category);
    if(report.status==="open"||report.status==="reviewing")group.open++;
    if(new Date(report.created_at)>new Date(group.latest))group.latest=report.created_at;
    reportGroups.set(key,group);
  });
  const reportPriority=group=>{
    if(group.reporters.size>=3||group.categories.has("scam")||group.categories.has("harassment"))return 2;
    if(group.reporters.size>=2||group.count>=3)return 1;
    return 0;
  };
  const priorityLabels=["Adi prioritet","Yüksək prioritet","Təcili yoxlama"];
  const reportStatusLabels={open:"Yeni",reviewing:"Baxılır",resolved:"Həll edildi",dismissed:"Əsassız"};
  const reportEventMarkup=report=>{
    const events=reportEventsById[report.id]||[];
    if(!events.length)return '<div class="order-issue-history"><strong>Status tarixçəsi</strong><small class="muted">Hələ qərar dəyişikliyi yoxdur. Tarixçə bu mərhələdən etibarən qeydə alınır.</small></div>';
    return '<div class="order-issue-history"><strong>Status tarixçəsi</strong>'+events.map(event=>'<div class="order-issue-event"><span>'+escapeHtml(reportEventPeopleMap[event.actor_id]||"Administrator")+'</span><small>'+new Date(event.created_at).toLocaleString("az-AZ")+' · '+escapeHtml(reportStatusLabels[event.previous_status]||event.previous_status)+' → '+escapeHtml(reportStatusLabels[event.new_status]||event.new_status)+'</small></div>').join("")+'</div>';
  };
  const priorityCounts=[0,0,0];
  reportGroups.forEach(group=>priorityCounts[reportPriority(group)]++);
  const reportPrioritySummary='<div class="empty-card"><strong>Şikayət prioritetləri</strong><p class="muted">Təcili: '+priorityCounts[2]+' · Yüksək: '+priorityCounts[1]+' · Adi: '+priorityCounts[0]+'</p><small class="muted">Təkrar şikayətlər qruplaşdırılır. Bu göstərici avtomatik cəza deyil, admin üçün yoxlama siqnalıdır.</small></div>';
  const sortedReports=[...(reports||[])].sort((a,b)=>{
    const key=r=>r.target_type&&r.target_id?r.target_type+":"+r.target_id:"user:"+r.reported_user_id;
    const ga=reportGroups.get(key(a)),gb=reportGroups.get(key(b));
    return reportPriority(gb)-reportPriority(ga)||((a.status==="open"||a.status==="reviewing")?0:1)-((b.status==="open"||b.status==="reviewing")?0:1)||new Date(b.created_at)-new Date(a.created_at);
  });
  const reportMarkup=sortedReports.length?sortedReports.map(report=>{
    const groupKey=report.target_type&&report.target_id?report.target_type+":"+report.target_id:"user:"+report.reported_user_id;
    const group=reportGroups.get(groupKey),priority=reportPriority(group);
    const targetReview=report.target_id?reviewTargetMap.get(report.target_id):null;
    const reviewAction=targetReview?'<div class="admin-actions"><span class="muted">'+(targetReview.status==="hidden"?"Rəy gizlədilib":"Rəy görünür")+'</span><button type="button" class="'+(targetReview.status==="hidden"?"primary-btn":"outline-btn")+'" data-review-moderate="'+escapeAttr(report.target_id)+'" data-review-moderate-type="'+escapeAttr(targetReview.type)+'" data-review-moderate-action="'+(targetReview.status==="hidden"?"restore":"hide")+'">'+(targetReview.status==="hidden"?"Rəyi yenidən göstər":"Rəyi gizlət")+'</button></div>':'';
    return '<article class="seller-product admin-request"><div><strong>'+escapeHtml(priorityLabels[priority])+' · '+escapeHtml(reportLabels[report.category]||report.category)+'</strong><small>Bu rəy/hesab üzrə '+group.count+' şikayət · '+group.reporters.size+' fərqli şikayətçi · '+group.open+' açıq/baxılan</small><small>Şikayət edən: '+escapeHtml(reportPeopleMap[report.reporter_id]||"İstifadəçi")+' · Şikayət edilən: '+escapeHtml(reportPeopleMap[report.reported_user_id]||"İstifadəçi")+'</small>'+(targetReview?'<p><strong>'+escapeHtml(targetReview.label)+'</strong> · '+escapeHtml(targetReview.body||"Rəy mətni yoxdur")+'</p>':'')+(report.details?'<p>'+escapeHtml(report.details)+'</p>':'')+'<small>'+new Date(report.created_at).toLocaleString("az-AZ")+'</small>'+reportEventMarkup(report)+'</div>'+reviewAction+'<div class="admin-actions"><select data-report-status="'+escapeAttr(report.id)+'" data-previous="'+escapeAttr(report.status)+'"><option value="open" '+(report.status==="open"?"selected":"")+'>Yeni</option><option value="reviewing" '+(report.status==="reviewing"?"selected":"")+'>Baxılır</option><option value="resolved" '+(report.status==="resolved"?"selected":"")+'>Həll edildi</option><option value="dismissed" '+(report.status==="dismissed"?"selected":"")+'>Əsassız</option></select></div></article>';
  }).join(""):'<p class="muted">Şikayət yoxdur.</p>';
  const orderIssueLabels={late_delivery:"Çatdırılma gecikir",not_received:"Məhsul çatmayıb",damaged:"Məhsul zədəlidir",wrong_item:"Yanlış məhsul gəlib",missing_item:"Məhsulun hissəsi çatışmır",other:"Digər problem"};
  const orderIssueStatusLabels={open:"Yeni",responded:"Satıcı cavab verib",resolved:"Həll edildi",rejected:"Rədd edildi"};
  const orderIssueEventsById={};
  (orderIssueEvents||[]).forEach(event=>{(orderIssueEventsById[event.issue_id] ||= []).push(event);});
  const orderIssueEventLabels={opened:"Müraciət yaradıldı",seller_replied:"Satıcı cavab verdi",status_changed:"Admin qərarı"};
  const orderIssueMarkup=(orderIssues||[]).length?orderIssues.map(issue=>{
    const events=orderIssueEventsById[issue.id]||[];
    const history=events.length?'<div class="order-issue-history"><strong>Qərar tarixçəsi</strong>'+events.map(event=>'<div class="order-issue-event"><span>'+escapeHtml(orderIssueEventLabels[event.event_type]||"Yeniləndi")+'</span><small>'+new Date(event.created_at).toLocaleString("az-AZ")+(event.previous_status||event.new_status?' · '+escapeHtml(orderIssueStatusLabels[event.previous_status]||event.previous_status||"")+' → '+escapeHtml(orderIssueStatusLabels[event.new_status]||event.new_status||""):'')+'</small>'+(event.note?'<p>'+escapeHtml(event.note)+'</p>':'')+'</div>').join("")+'</div>':'<small class="muted">Tarixçə qeydi yoxdur.</small>';
    return '<article class="seller-product admin-request"><div><strong>'+escapeHtml(issue.orders?.products?.name||"Sifariş")+' · '+escapeHtml(orderIssueLabels[issue.issue_type]||issue.issue_type)+'</strong><small>Sifariş ID: '+escapeHtml(issue.order_id)+' · '+new Date(issue.created_at).toLocaleString("az-AZ")+'</small><p>'+escapeHtml(issue.description)+'</p>'+(issue.seller_response?'<div class="order-issue-reply"><strong>Satıcının cavabı</strong><p>'+escapeHtml(issue.seller_response)+'</p></div>':'')+history+'</div><div class="admin-actions"><select data-order-issue-status="'+escapeAttr(issue.id)+'" data-previous="'+escapeAttr(issue.status)+'"><option value="open" '+(issue.status==="open"?"selected":"")+'>Yeni</option><option value="responded" '+(issue.status==="responded"?"selected":"")+'>Satıcı cavab verib</option><option value="resolved" '+(issue.status==="resolved"?"selected":"")+'>Həll edildi</option><option value="rejected" '+(issue.status==="rejected"?"selected":"")+'>Rədd edildi</option></select><textarea data-order-issue-note="'+escapeAttr(issue.id)+'" maxlength="1200" rows="2" placeholder="Admin qərar qeydi (istəyə bağlı)"></textarea></div></article>';
  }).join(""):'<p class="muted">Çatdırılma problemi müraciəti yoxdur.</p>';
  const accountFlagMarkup=(accountFlags||[]).length?accountFlags.map(flag=>'<article class="seller-product admin-request"><div><strong>'+escapeHtml(reportPeopleMap[flag.user_id]||"İstifadəçi")+'</strong><small>'+Number(flag.distinct_reporters)+' fərqli hesabdan · '+Number(flag.report_count)+' şikayət · 7 gün</small><p>'+escapeHtml(flag.details)+'</p></div><div class="admin-actions"><select data-account-flag-status="'+escapeAttr(flag.id)+'" data-previous="'+escapeAttr(flag.status)+'"><option value="open" '+(flag.status==="open"?"selected":"")+'>Yeni</option><option value="reviewing" '+(flag.status==="reviewing"?"selected":"")+'>Baxılır</option><option value="resolved" '+(flag.status==="resolved"?"selected":"")+'>Həll edildi</option><option value="dismissed" '+(flag.status==="dismissed"?"selected":"")+'>Əsassız</option></select></div></article>').join(""):'<p class="muted">Şübhəli hesab siqnalı yoxdur.</p>';
  const moderationMarkup=(items,type)=>items.length?items.map(item=>{
    const isPost=type==="post", id=item.id, authorId=isPost?item.author_id:item.user_id;
    const body=isPost?(item.caption||"Mətnsiz paylaşım"):(item.body||"");
    const label=item.moderation_status==="hidden"?"Gizlədilib":"Yoxlama gözləyir";
    return '<article class="seller-product admin-request"><div><strong>'+escapeHtml(isPost?"Paylaşım":"Şərh")+' · '+escapeHtml(moderationUserIds.length?moderationPeopleMap[authorId]||"İstifadəçi":"İstifadəçi")+'</strong><small>'+escapeHtml(label)+' · '+escapeHtml(item.moderation_reason||"Avtomatik yoxlama")+'</small><p>'+escapeHtml(body.slice(0,500))+'</p><small>'+new Date(item.created_at).toLocaleString("az-AZ")+'</small></div><div class="admin-actions"><button class="primary-btn" data-moderation-approve="'+escapeAttr(id)+'" data-moderation-type="'+type+'">Təsdiqlə</button><button class="outline-btn" data-moderation-hide="'+escapeAttr(id)+'" data-moderation-type="'+type+'">Gizlət</button></div></article>';
  }).join(""):'<p class="muted">Yoxlama gözləyən məzmun yoxdur.</p>';
  const autoModerationMarkup='<section class="seller-card"><h3>Avtomatik aşkarlanan paylaşım və şərhlər ('+((flaggedPosts||[]).length+(flaggedComments||[]).length)+')</h3><p class="muted">Sistem yalnız şübhəli məzmunu yoxlamaya göndərir; qərarı administrator verir.</p>'+moderationMarkup(flaggedPosts||[],"post")+moderationMarkup(flaggedComments||[],"comment")+'</section>';
  target.innerHTML = '<section class="seller-card"><h3>Mağaza müraciətləri (' + (shops || []).length + ')</h3>' + shopMarkup + '</section><section class="seller-card"><h3>Məhsul müraciətləri (' + (products || []).length + ')</h3>' + productMarkup + '</section><section class="seller-card"><h3>Şübhəli hesab siqnalları ('+(accountFlags||[]).length+')</h3>'+accountFlagMarkup+'</section>'+autoModerationMarkup+'<section class="seller-card"><h3>İstifadəçi şikayətləri ('+(reports||[]).length+')</h3>'+reportPrioritySummary+reportMarkup+'</section><section class="seller-card"><h3>Çatdırılma problemi müraciətləri ('+(orderIssues||[]).length+')</h3>'+orderIssueMarkup+'</section><section class="seller-card"><h3>Mağaza və məhsul qərarlarının statistikası</h3>'+decisionStatsMarkup+decisionEntityStatsMarkup+'</section><section class="seller-card"><h3>Mağaza və məhsul qərarlarının tarixçəsi</h3>'+decisionHistoryMarkup+'</section>';
  target.querySelectorAll("[data-account-flag-status]").forEach(select=>select.addEventListener("change",async()=>{
    const previous=select.dataset.previous||"open";select.disabled=true;
    const {error:updateError}=await supabase.from("user_account_flags").update({status:select.value}).eq("id",select.dataset.accountFlagStatus);
    select.disabled=false;
    if(updateError){notify("Hesab siqnalının statusu dəyişmədi: "+updateError.message);select.value=previous;}
    else{select.dataset.previous=select.value;notify("Hesab yoxlamasının statusu yeniləndi.");}
  }));
  target.querySelectorAll("[data-moderation-approve],[data-moderation-hide]").forEach(button=>button.addEventListener("click",async()=>{
    const table=button.dataset.moderationType==="post"?"posts":"comments";
    const id=button.dataset.moderationApprove||button.dataset.moderationHide;
    const status=button.dataset.moderationApprove?"approved":"hidden";
    button.disabled=true;
    const {error:updateError}=await supabase.from(table).update({moderation_status:status}).eq("id",id);
    if(updateError){notify("Məzmunun statusu dəyişmədi: "+updateError.message);button.disabled=false;}
    else{notify(status==="approved"?"Məzmun təsdiqləndi.":"Məzmun gizlədildi.");await showAdminPanel();}
  }));
  target.querySelectorAll("[data-order-issue-status]").forEach(select=>select.addEventListener("change",async()=>{
    const previous=select.dataset.previous||"open";
    const note=target.querySelector('[data-order-issue-note="'+select.dataset.orderIssueStatus+'"]')?.value?.trim()||null;
    select.disabled=true;
    const {error:updateError}=await supabase.rpc("admin_review_order_issue",{p_issue_id:select.dataset.orderIssueStatus,p_status:select.value,p_note:note});
    select.disabled=false;
    if(updateError){notify("Müraciətin statusu dəyişmədi: "+updateError.message);select.value=previous;}
    else{select.dataset.previous=select.value;notify("Admin qərarı və tarixçə qeydə alındı.");await showAdminPanel();}
  }));
  target.querySelectorAll("[data-review-moderate]").forEach(button=>button.addEventListener("click",async()=>{
    const table=button.dataset.reviewModerateType==="shop_review"?"shop_reviews":"product_reviews";
    const hide=button.dataset.reviewModerateAction==="hide";
    const reason=hide?(prompt("Rəyi gizlətmə səbəbini qeyd et (maksimum 500 simvol):")||"").trim():"";
    if(hide&&!reason)return;
    if(reason.length>500){notify("Səbəb 500 simvoldan çox olmamalıdır.");return;}
    const {data:{session:adminSession}}=await supabase.auth.getSession();
    if(!adminSession){openAuth("login");return;}
    button.disabled=true;
    const {error:moderationError}=await supabase.from(table).update({
      moderation_status:hide?"hidden":"visible",
      moderation_reason:hide?reason:null,
      moderated_at:new Date().toISOString(),
      moderated_by:adminSession.user.id
    }).eq("id",button.dataset.reviewModerate);
    button.disabled=false;
    if(moderationError){notify("Rəyin statusu dəyişmədi: "+moderationError.message);return;}
    notify(hide?"Rəy gizlədildi.":"Rəy yenidən görünür.");
    await showAdminPanel();
  }));
  target.querySelectorAll("[data-report-status]").forEach(select=>select.addEventListener("change",async()=>{const previous=select.dataset.previous||"open";select.disabled=true;const {error:updateError}=await supabase.from("user_reports").update({status:select.value}).eq("id",select.dataset.reportStatus);select.disabled=false;if(updateError){notify("Şikayət statusu dəyişmədi: "+updateError.message);select.value=previous;}else{select.dataset.previous=select.value;notify("Şikayət statusu və audit tarixçəsi yeniləndi.");await showAdminPanel();}}));
  let filteredDecisionEvents=decisionEvents||[];
  const decisionFilterControls=target.querySelectorAll("[data-decision-type],[data-decision-status],[data-decision-actor],[data-decision-from],[data-decision-to],[data-decision-search]");
  const applyDecisionFilters=()=>{
    const type=target.querySelector("[data-decision-type]")?.value||"all";
    const status=target.querySelector("[data-decision-status]")?.value||"all";
    const actor=target.querySelector("[data-decision-actor]")?.value||"all";
    const from=target.querySelector("[data-decision-from]")?.value||"";
    const to=target.querySelector("[data-decision-to]")?.value||"";
    const search=(target.querySelector("[data-decision-search]")?.value||"").trim().toLocaleLowerCase("az");
    const filtered=(decisionEvents||[]).filter(event=>{
      const eventDate=new Date(event.created_at);
      const date=eventDate.getFullYear()+"-"+String(eventDate.getMonth()+1).padStart(2,"0")+"-"+String(eventDate.getDate()).padStart(2,"0");
      const entity=(decisionEntityMap[event.entity_type+":"+event.entity_id]||"").toLocaleLowerCase("az");
      return (type==="all"||event.entity_type===type)&&(status==="all"||event.new_status===status)&&(actor==="all"||event.actor_id===actor)&&(!from||date>=from)&&(!to||date<=to)&&(!search||entity.includes(search));
    });
    filteredDecisionEvents=filtered;
    const results=target.querySelector("[data-decision-results]");
    if(results)results.innerHTML=renderDecisionHistory(filtered);
  };
  target.querySelector("[data-decision-export]")?.addEventListener("click",()=>{
    const headers=["Qərar tarixi","Obyekt növü","Obyekt adı","Əvvəlki status","Yeni status","Administrator","Səbəb"];
    const labels={pending:"Gözləyirdi",approved:"Təsdiqləndi",rejected:"Rədd edildi"};
    const csvCell=value=>{let textValue=String(value??"");if(/^[=+\-@\t\r]/.test(textValue))textValue="'"+textValue;return '"' + textValue.replace(/"/g,'""') + '"' };
    const rows=filteredDecisionEvents.map(event=>[new Date(event.created_at).toLocaleString("az-AZ"),event.entity_type==="shop"?"Mağaza":"Məhsul",decisionEntityMap[event.entity_type+":"+event.entity_id]||"Tapılmadı",labels[event.previous_status]||event.previous_status,labels[event.new_status]||event.new_status,decisionActorMap[event.actor_id]||"Administrator",event.reason||""]);
    const csv="\uFEFF"+[headers,...rows].map(row=>row.map(csvCell).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));
    const link=document.createElement("a");link.href=url;link.download="bazar-admin-qerar-tarixcesi-"+new Date().toISOString().slice(0,10)+".csv";document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
  });
  decisionFilterControls.forEach(control=>control.addEventListener(control.tagName==="INPUT"?"input":"change",applyDecisionFilters));
  target.querySelectorAll("[data-shop-approve],[data-shop-reject]").forEach(button => button.addEventListener("click", async () => {
    const id = button.dataset.shopApprove || button.dataset.shopReject;
    const status = button.dataset.shopApprove ? "approved" : "rejected";
    button.disabled = true;
    const reason=window.prompt("Qərarın səbəbini yaz (5–500 simvol):");
    if(reason===null){button.disabled=false;return;}
    const { error } = await supabase.rpc("admin_decide_marketplace_item",{p_entity_type:"shop",p_entity_id:id,p_status:status,p_reason:reason.trim()});
    if (error) { notify("Mağaza statusu dəyişmədi: " + error.message); button.disabled = false; }
    else { notify(status === "approved" ? "Mağaza təsdiqləndi və tarixçəyə yazıldı." : "Mağaza rədd edildi və tarixçəyə yazıldı."); await showAdminPanel(); }
  }));
  target.querySelectorAll("[data-product-approve],[data-product-reject]").forEach(button => button.addEventListener("click", async () => {
    const id = button.dataset.productApprove || button.dataset.productReject;
    const status = button.dataset.productApprove ? "approved" : "rejected";
    button.disabled = true;
    const reason=window.prompt("Qərarın səbəbini yaz (5–500 simvol):");
    if(reason===null){button.disabled=false;return;}
    const { error } = await supabase.rpc("admin_decide_marketplace_item",{p_entity_type:"product",p_entity_id:id,p_status:status,p_reason:reason.trim()});
    if (error) { notify("Məhsul statusu dəyişmədi: " + error.message); button.disabled = false; }
    else { notify(status === "approved" ? "Məhsul təsdiqləndi və tarixçəyə yazıldı." : "Məhsul rədd edildi və tarixçəyə yazıldı."); await showAdminPanel(); }
  }));
}


async function placeProductOrder(productId) {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  const { error } = await supabase.rpc("add_bazar_cart_item", { p_product_id: productId, p_quantity: 1 });
  if (error) { notify("Məhsul səbətə əlavə edilmədi: " + error.message); return; }
  notify("Məhsul səbətə əlavə edildi. Çatdırılma məlumatlarını səbətdə tamamla.");
  await updateCartBadge();
  await showCart();
}


async function updateCartBadge() {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  const badge = document.getElementById("cartCount");
  if (!badge) return;
  if (!session) { badge.hidden = true; badge.textContent = "0"; return; }
  const { data, error } = await supabase.from("cart_items").select("quantity").eq("user_id", session.user.id);
  if (error) return;
  const count = (data || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  badge.textContent = count > 99 ? "99+" : String(count);
  badge.hidden = count === 0;
}
async function addToCart(productId) {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  const { error } = await supabase.rpc("add_bazar_cart_item", { p_product_id: productId, p_quantity: 1 });
  if (error) { notify("Səbətə əlavə edilmədi: " + error.message); return; }
  notify("Məhsul səbətə əlavə edildi.");
  await updateCartBadge();
}
async function showCart() {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  const content = document.querySelector(".content");
  content.innerHTML = '<div class="cart-page"><div class="section-heading"><div><h2>Alış səbətim</h2><p class="muted">Seçdiyin məhsulları burada idarə et</p></div><button class="text-btn" id="cartBack">← Mağazalara</button></div><div id="cartContent"><p class="muted">Səbət yüklənir...</p></div></div>';
  document.getElementById("cartBack").addEventListener("click", showMarket);
  const target = document.getElementById("cartContent");
  const { data: items, error } = await supabase.from("cart_items")
    .select("product_id,quantity,products(id,name,price,stock,image_url,status,shops(name,status))")
    .eq("user_id", session.user.id).order("created_at", { ascending: false });
  if (error) { target.textContent = "Səbəti yükləmək olmadı: " + error.message; return; }
  if (!items?.length) {
    target.innerHTML = '<div class="empty-card"><div class="empty-icon">▱</div><h3>Səbətin hələ boşdur</h3><p>Mağazalara keç, bəyəndiyin məhsulları səbətə əlavə et.</p><button class="primary-btn" id="emptyCartMarket">Məhsullara bax</button></div>';
    document.getElementById("emptyCartMarket").addEventListener("click", showMarket);
    await updateCartBadge();
    return;
  }
  let total = 0;
  const rows = items.map(item => {
    const product = item.products || {};
    const price = Number(product.price || 0);
    const line = price * Number(item.quantity);
    total += line;
    const image = /^https?:\/\//i.test(product.image_url || "")
      ? '<img class="cart-image" src="' + escapeAttr(product.image_url) + '" alt="">'
      : '<div class="cart-image cart-placeholder">B.</div>';
    const available = product.status === "approved" && product.shops?.status === "approved" && (product.stock === null || Number(product.stock) >= Number(item.quantity));
    return '<article class="cart-row" data-cart-row="' + escapeAttr(item.product_id) + '">' + image +
      '<div class="cart-item-info"><strong>' + escapeHtml(product.name || "Məhsul") + '</strong><small>' + escapeHtml(product.shops?.name || "Mağaza") + '</small>' +
      '<b>' + price.toFixed(2) + ' AZN</b>' + (product.stock !== null ? '<small class="stock-label">Qalıq: ' + Number(product.stock) + ' ədəd</small>' : '') + (!available ? '<em>Stok çatmır və ya məhsul satışda deyil.</em>' : '') +
      '<div class="cart-quantity"><button data-cart-minus aria-label="Azalt">−</button><span>' + item.quantity + '</span><button data-cart-plus aria-label="Artır" ' + (product.stock !== null && Number(item.quantity) >= Number(product.stock) ? 'disabled' : '') + '>+</button><button class="cart-remove" data-cart-remove>Sil</button></div></div>' +
      '<strong class="cart-line-total">' + line.toFixed(2) + ' AZN</strong></article>';
  }).join("");
  const hasUnavailableItems = items.some(item => { const product = item.products || {}; return product.status !== "approved" || product.shops?.status !== "approved" || (product.stock !== null && Number(product.stock) < Number(item.quantity)); });
  target.innerHTML = '<div class="cart-list">' + rows + '</div><section class="cart-summary"><div><span>Məhsulların cəmi</span><strong>' + total.toFixed(2) + ' AZN</strong></div><p>Onlayn ödəniş hələ qoşulmayıb. Sifariş mağazaya göndəriləcək.</p><div class="checkout-fields"><h3>Çatdırılma məlumatları</h3><label>Alıcının adı<input id="checkoutRecipientName" type="text" maxlength="100" autocomplete="name" required placeholder="Ad və soyad"></label><label>Telefon nömrəsi<input id="checkoutRecipientPhone" type="tel" maxlength="25" autocomplete="tel" required placeholder="+994 50 000 00 00"></label><label>Şəhər / rayon<input id="checkoutDeliveryCity" type="text" maxlength="80" autocomplete="address-level2" required placeholder="Bakı"></label><label>Çatdırılma ünvanı<textarea id="checkoutDeliveryAddress" maxlength="300" required placeholder="Küçə, bina, mənzil və digər ünvan məlumatı"></textarea></label><label>Əlavə qeyd <span>(istəyə bağlı)</span><textarea id="checkoutDeliveryNote" maxlength="500" placeholder="Məsələn, qapıda zəng edin"></textarea></label></div><button class="primary-btn" id="checkoutCart" ' + (hasUnavailableItems ? 'disabled' : '') + '>Sifarişi tamamla</button>' + (hasUnavailableItems ? '<p class="stock-empty">Stok və ya satış statusu uyğun olmayan məhsulu səbətdən çıxart və ya miqdarı azald.</p>' : '') + '</section>';
  target.querySelectorAll("[data-cart-minus],[data-cart-plus],[data-cart-remove]").forEach(button => button.addEventListener("click", async () => {
    const row = button.closest("[data-cart-row]");
    const item = items.find(entry => entry.product_id === row.dataset.cartRow);
    const next = button.hasAttribute("data-cart-remove") ? 0 : Number(item.quantity) + (button.hasAttribute("data-cart-plus") ? 1 : -1);
    if (next < 0 || next > 99) return;
    button.disabled = true;
    const { error: changeError } = await supabase.rpc("set_bazar_cart_quantity", { p_product_id: item.product_id, p_quantity: next });
    if (changeError) { notify("Səbət yenilənmədi: " + changeError.message); button.disabled = false; }
    else { await updateCartBadge(); await showCart(); }
  }));
  document.getElementById("checkoutCart").addEventListener("click", async buttonEvent => {
    const button = buttonEvent.currentTarget;
    const recipientName = document.getElementById("checkoutRecipientName").value.trim();
    const recipientPhone = document.getElementById("checkoutRecipientPhone").value.trim();
    const deliveryCity = document.getElementById("checkoutDeliveryCity").value.trim();
    const deliveryAddress = document.getElementById("checkoutDeliveryAddress").value.trim();
    const deliveryNote = document.getElementById("checkoutDeliveryNote").value.trim();
    if (recipientName.length < 2 || !/^[0-9+() -]{7,25}$/.test(recipientPhone) || deliveryCity.length < 2 || deliveryAddress.length < 5) {
      notify("Zəhmət olmasa ad, düzgün telefon, şəhər/rayon və tam ünvanı daxil et.");
      return;
    }
    if (!confirm("Çatdırılma məlumatları düzgündür? Səbətdəki bütün məhsulları sifariş etmək istəyirsən?")) return;
    button.disabled = true; button.textContent = "Sifariş yaradılır...";
    const { data, error: checkoutError } = await supabase.rpc("checkout_bazar_cart_with_delivery", {
      p_recipient_name: recipientName,
      p_recipient_phone: recipientPhone,
      p_delivery_city: deliveryCity,
      p_delivery_address: deliveryAddress,
      p_delivery_note: deliveryNote || null
    });
    button.disabled = false; button.textContent = "Sifarişi tamamla";
    if (checkoutError) { notify("Sifariş tamamlanmadı: " + checkoutError.message); await showCart(); return; }
    notify(Number(data) + " məhsul üzrə sifariş yaradıldı.");
    await updateCartBadge();
    await showOrders();
  });
  await updateCartBadge();
}

function renderBuyerDeliveryProgress(order) {
  const stages = [
    {key:"pending",label:"Sifariş verildi"},
    {key:"confirmed",label:"Təsdiqləndi"},
    {key:"shipped",label:"Yola verildi"},
    {key:"delivered",label:"Çatdırıldı"}
  ];
  if (order.status === "cancelled") {
    return '<div class="buyer-delivery-progress is-cancelled"><strong>Sifariş ləğv edilib</strong><p>Bu sifariş üzrə çatdırılma davam etmir.</p></div>';
  }
  const rank = {pending:0,confirmed:1,shipped:2,delivered:3,completed:3};
  const current = rank[order.status] ?? 0;
  const steps = stages.map((stage,index) =>
    '<div class="buyer-progress-step ' + (index < current ? "is-done" : index === current ? "is-current" : "") + '"><span>' + (index < current ? "✓" : String(index + 1)) + '</span><small>' + stage.label + '</small></div>'
  ).join("");
  const dateText = order.estimated_delivery_date
    ? 'Təxmini çatdırılma: <strong>' + new Date(order.estimated_delivery_date + 'T00:00:00').toLocaleDateString("az-AZ") + '</strong>'
    : 'Satıcı təxmini çatdırılma tarixini hələ bildirməyib.';
  const trackingText = order.tracking_code
    ? '<div class="buyer-tracking-code"><span>İzləmə kodu</span><strong>' + escapeHtml(order.tracking_code) + '</strong></div>'
    : '';
  const dispatchText = order.dispatch_note
    ? '<p class="buyer-dispatch-note">' + escapeHtml(order.dispatch_note) + '</p>'
    : '';
  return '<div class="buyer-delivery-progress"><div class="buyer-progress-heading"><strong>Sifarişin gedişatı</strong><span>' + escapeHtml(({pending:"Gözləyir",confirmed:"Təsdiqləndi",shipped:"Yoldadır",delivered:"Çatdırıldı",completed:"Təhvil alındı"}[order.status] || order.status)) + '</span></div><div class="buyer-progress-steps">' + steps + '</div><div class="buyer-progress-meta"><span>' + dateText + '</span>' + trackingText + '</div>' + dispatchText + '</div>';
}

function renderOrderStatusTimeline(orderId, historyByOrder) {
  const rows = historyByOrder.get(orderId) || [];
  if (!rows.length) return '<div class="order-timeline-empty">Status tarixçəsi hələ yoxdur.</div>';
  const labels = {pending:"Sifariş yaradıldı",confirmed:"Satıcı sifarişi təsdiqlədi",shipped:"Sifariş yola verildi",delivered:"Sifariş çatdırıldı",completed:"Alıcı təhvil aldığını təsdiqlədi",cancelled:"Sifariş ləğv edildi"};
  const actors = {buyer:"Alıcı",seller:"Satıcı",admin:"Administrator",system:"Sistem"};
  return '<div class="order-timeline"><strong>Çatdırılma tarixçəsi</strong><ol>' + rows.map(row =>
    '<li class="' + (row.new_status === "cancelled" ? "is-cancelled" : row.new_status === "completed" ? "is-complete" : "") + '"><span class="order-timeline-dot"></span><div><b>' + escapeHtml(labels[row.new_status] || row.new_status) + '</b><small>' + escapeHtml(actors[row.actor_type] || "Sistem") + ' · ' + new Date(row.created_at).toLocaleString("az-AZ") + '</small></div></li>'
  ).join("") + '</ol></div>';
}


function renderOrderIssuePanel(order, issue, viewer, issueEvents = []) {
  const labels = {late_delivery:"Çatdırılma gecikir",not_received:"Məhsul çatmayıb",damaged:"Məhsul zədəlidir",wrong_item:"Yanlış məhsul gəlib",missing_item:"Məhsulun hissəsi çatışmır",other:"Digər problem"};
  const statusLabels = {open:"Yeni müraciət",responded:"Satıcı cavab verib",resolved:"Həll edildi",rejected:"Rədd edildi"};
  const eventLabels = {opened:"Müraciət yaradıldı",seller_replied:"Satıcı cavab verdi",status_changed:"Admin qərarı"};
  const history = issueEvents.length ? '<div class="order-issue-history"><strong>Hadisə tarixçəsi</strong>' + issueEvents.map(event => '<div class="order-issue-event"><span>' + escapeHtml(eventLabels[event.event_type] || "Yeniləndi") + '</span><small>' + new Date(event.created_at).toLocaleString("az-AZ") + (event.previous_status || event.new_status ? ' · ' + escapeHtml(statusLabels[event.previous_status] || event.previous_status || "") + ' → ' + escapeHtml(statusLabels[event.new_status] || event.new_status || "") : '') + '</small>' + (event.note ? '<p>' + escapeHtml(event.note) + '</p>' : '') + '</div>').join("") + '</div>' : '';
  if (viewer === "buyer") {
    if (issue) return '<div class="order-issue-panel"><div class="order-issue-heading"><strong>Problem müraciəti</strong><span class="order-issue-status status-' + escapeAttr(issue.status) + '">' + escapeHtml(statusLabels[issue.status] || issue.status) + '</span></div><p><strong>' + escapeHtml(labels[issue.issue_type] || "Digər problem") + ':</strong> ' + escapeHtml(issue.description) + '</p>' + (issue.seller_response ? '<div class="order-issue-reply"><strong>Satıcının cavabı</strong><p>' + escapeHtml(issue.seller_response) + '</p></div>' : '') + '<small>' + new Date(issue.created_at).toLocaleString("az-AZ") + '</small>' + history + '</div>' + (["resolved","rejected"].includes(issue.status) && order.status !== "cancelled" ? '<details class="order-issue-details"><summary>Yeni problem bildir</summary>' + renderOrderIssueForm(order.id) + '</details>' : '');
    if (order.status === "cancelled") return "";
    return '<details class="order-issue-details"><summary>Çatdırılma ilə bağlı problem bildir</summary>' + renderOrderIssueForm(order.id) + '</details>';
  }
  if (!issue || ["resolved","rejected"].includes(issue.status)) return issue ? '<div class="order-issue-panel"><strong>Problem müraciəti: ' + escapeHtml(statusLabels[issue.status] || issue.status) + '</strong><p>' + escapeHtml(issue.description) + '</p>' + history + '</div>' : "";
  return '<div class="order-issue-panel"><div class="order-issue-heading"><strong>Alıcının problem müraciəti</strong><span class="order-issue-status status-' + escapeAttr(issue.status) + '">' + escapeHtml(statusLabels[issue.status] || issue.status) + '</span></div><p><strong>' + escapeHtml(labels[issue.issue_type] || "Digər problem") + ':</strong> ' + escapeHtml(issue.description) + '</p>' + (issue.seller_response ? '<div class="order-issue-reply"><strong>Əvvəlki cavab</strong><p>' + escapeHtml(issue.seller_response) + '</p></div>' : '') + history + '<form class="order-issue-reply-form" data-order-issue-reply="' + escapeAttr(issue.id) + '"><label>Alıcıya cavab<textarea name="seller_response" maxlength="1200" required rows="3" placeholder="Problemin həlli və növbəti addım...">' + escapeHtml(issue.seller_response || "") + '</textarea></label><button class="outline-btn" type="submit">Cavabı göndər</button></form></div>';
}
function renderOrderIssueForm(orderId) {
  return '<form class="order-issue-form" data-order-issue="' + escapeAttr(orderId) + '"><label>Problem növü<select name="issue_type" required><option value="late_delivery">Çatdırılma gecikir</option><option value="not_received">Məhsul çatmayıb</option><option value="damaged">Məhsul zədəlidir</option><option value="wrong_item">Yanlış məhsul gəlib</option><option value="missing_item">Məhsulun hissəsi çatışmır</option><option value="other">Digər</option></select></label><label>Ətraflı məlumat<textarea name="description" maxlength="1200" minlength="10" required rows="3" placeholder="Problemi ən azı 10 simvolla izah et..."></textarea></label><button class="outline-btn" type="submit">Müraciəti göndər</button></form>';
}

async function showOrders(focusOrderId = null) {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  const content = document.querySelector(".content");
  content.innerHTML = '<div class="orders-page"><div class="section-heading"><div><h2>Sifarişlər</h2><p class="muted">Alışlarını və mağazana gələn sifarişləri izlə</p></div><button class="text-btn" id="ordersBack">← Ana səhifə</button></div><div id="ordersContent"><p class="muted">Sifarişlər yüklənir...</p></div></div>';
  document.getElementById("ordersBack").addEventListener("click", () => showHome());

  const { data: buyerOrders, error: buyerError } = await supabase.from("orders")
    .select("id,product_id,quantity,total,status,created_at,recipient_name,recipient_phone,delivery_city,delivery_address,delivery_note,tracking_code,estimated_delivery_date,dispatch_note,products(name,shops(name,owner_id))")
    .eq("buyer_id", session.user.id).order("created_at", { ascending: false }).limit(100);
  if (buyerError) { document.getElementById("ordersContent").textContent = "Sifarişlər yüklənmədi: " + buyerError.message; return; }

  const { data: myShops, error: shopError } = await supabase.from("shops").select("id,name").eq("owner_id", session.user.id);
  if (shopError) { document.getElementById("ordersContent").textContent = "Mağaza sifarişlərini yükləmək olmadı: " + shopError.message; return; }
  const shopIds = (myShops || []).map(shop => shop.id);
  let sellerOrders = [];
  if (shopIds.length) {
    const { data: products, error: productsError } = await supabase.from("products").select("id").in("shop_id", shopIds);
    if (productsError) { document.getElementById("ordersContent").textContent = "Məhsullar yüklənmədi: " + productsError.message; return; }
  const productIds = (products || []).map(product => product.id);
    if (productIds.length) {
      const { data, error } = await supabase.from("orders")
        .select("id,buyer_id,product_id,quantity,total,status,created_at,recipient_name,recipient_phone,delivery_city,delivery_address,delivery_note,tracking_code,estimated_delivery_date,dispatch_note,products(name)")
        .in("product_id", productIds).order("created_at", { ascending: false }).limit(100);
      if (error) { document.getElementById("ordersContent").textContent = "Mağazaya gələn sifarişlər yüklənmədi: " + error.message; return; }
      sellerOrders = data || [];
    }
  }
  const allOrderIds = [...new Set([...(buyerOrders || []), ...sellerOrders].map(order => order.id))];
  const historyByOrder = new Map();
  if (allOrderIds.length) {
    const { data: historyRows, error: historyError } = await supabase.from("order_status_history")
      .select("id,order_id,previous_status,new_status,actor_type,created_at")
      .in("order_id", allOrderIds).order("created_at", { ascending: true });
    if (historyError) {
      console.warn("Sifariş status tarixçəsi yüklənmədi:", historyError.message);
    } else {
      (historyRows || []).forEach(row => {
        if (!historyByOrder.has(row.order_id)) historyByOrder.set(row.order_id, []);
        historyByOrder.get(row.order_id).push(row);
      });
    }
  }

  const issuesByOrder = new Map();
  const issueEventsById = new Map();
  if (allOrderIds.length) {
    const { data: issueRows, error: issueError } = await supabase.from("order_issues")
      .select("id,order_id,reporter_id,issue_type,description,status,seller_response,created_at,updated_at")
      .in("order_id", allOrderIds).order("created_at", { ascending: false });
    if (issueError) console.warn("Problem müraciətləri yüklənmədi:", issueError.message);
    else {
      (issueRows || []).forEach(issue => { if (!issuesByOrder.has(issue.order_id)) issuesByOrder.set(issue.order_id, issue); });
      const issueIds = (issueRows || []).map(issue => issue.id);
      if (issueIds.length) {
        const { data: eventRows, error: eventError } = await supabase.from("order_issue_events")
          .select("id,issue_id,actor_id,event_type,previous_status,new_status,note,created_at")
          .in("issue_id", issueIds).order("created_at", { ascending: true });
        if (eventError) console.warn("Problem tarixçəsi yüklənmədi:", eventError.message);
        else (eventRows || []).forEach(event => { if (!issueEventsById.has(event.issue_id)) issueEventsById.set(event.issue_id, []); issueEventsById.get(event.issue_id).push(event); });
      }
    }
  }

  const buyerMarkup = (buyerOrders || []).length ? (buyerOrders || []).map(order =>
    '<article class="order-card" data-order-card="' + escapeAttr(order.id) + '"><div class="order-card-main"><div><strong>' + escapeHtml(order.products?.name || "Məhsul") + '</strong><small>' + escapeHtml(order.products?.shops?.name || "BAZAR mağazası") + ' · ' + new Date(order.created_at).toLocaleDateString("az-AZ") + '</small></div><span class="order-status">' + escapeHtml(({pending:"Gözləyir",confirmed:"Təsdiqləndi",shipped:"Göndərildi",delivered:"Çatdırıldı",completed:"Tamamlandı",cancelled:"Ləğv edildi"}[order.status] || order.status)) + '</span></div><div class="order-card-bottom"><span>' + order.quantity + ' ədəd</span><strong>' + Number(order.total).toFixed(2) + ' AZN</strong></div><p class="order-delivery-info">Çatdırılma: ' + escapeHtml(order.recipient_name) + ' · ' + escapeHtml(order.recipient_phone) + '<br>' + escapeHtml(order.delivery_city) + ', ' + escapeHtml(order.delivery_address) + (order.delivery_note ? '<br>Qeyd: ' + escapeHtml(order.delivery_note) : '') + (order.tracking_code ? '<br><strong>İzləmə kodu:</strong> ' + escapeHtml(order.tracking_code) : '') + (order.estimated_delivery_date ? '<br><strong>Təxmini çatdırılma:</strong> ' + new Date(order.estimated_delivery_date + 'T00:00:00').toLocaleDateString("az-AZ") : '') + (order.dispatch_note ? '<br><strong>Satıcının qeydi:</strong> ' + escapeHtml(order.dispatch_note) : '') + '</p>' + (order.products?.shops?.owner_id && order.products.shops.owner_id !== session.user.id ? '<button class="outline-btn order-message-btn" data-contact-seller="' + escapeAttr(order.products.shops.owner_id) + '">Satıcıya yaz</button>' : '') + renderBuyerDeliveryProgress(order) + renderOrderIssuePanel(order, issuesByOrder.get(order.id), "buyer", issueEventsById.get(issuesByOrder.get(order.id)?.id) || []) + renderOrderStatusTimeline(order.id, historyByOrder) + (order.status === "shipped" ? '<button class="primary-btn" data-confirm-received="' + escapeAttr(order.id) + '">Məhsulu təhvil aldım</button>' : '') + '</article>'
  ).join("") : '<div class="empty-card"><h3>Hələ sifarişin yoxdur</h3><p>Mağazalar bölməsindən məhsul seçib sifariş verə bilərsən.</p></div>';

  const bakuTodayParts = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Baku",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const bakuToday = bakuTodayParts.find(part => part.type === "year").value + "-" + bakuTodayParts.find(part => part.type === "month").value + "-" + bakuTodayParts.find(part => part.type === "day").value;
  const deliveryDeadline = order => {
    if (!order.estimated_delivery_date || ["delivered","completed","cancelled"].includes(order.status)) return null;
    const [year,month,day] = order.estimated_delivery_date.split("-").map(Number);
    const [todayYear,todayMonth,todayDay] = bakuToday.split("-").map(Number);
    const days = Math.round((Date.UTC(year,month-1,day)-Date.UTC(todayYear,todayMonth-1,todayDay))/86400000);
    if (days < 0) return {kind:"overdue",days:Math.abs(days),label:"Çatdırılma vaxtı " + Math.abs(days) + " gün keçib"};
    if (days === 0) return {kind:"today",days:0,label:"Bu gün çatdırılmalıdır"};
    if (days <= 2) return {kind:"soon",days,label:"Çatdırılmaya " + days + " gün qalıb"};
    return null;
  };
  const deliveryAlerts = sellerOrders.map(order => deliveryDeadline(order)).filter(Boolean);
  const overdueCount = deliveryAlerts.filter(alert => alert.kind === "overdue").length;
  const upcomingCount = deliveryAlerts.length - overdueCount;
  const sellerDeliverySummary = '<div class="seller-delivery-summary"><div><strong>' + overdueCount + '</strong><span>Gecikən</span></div><div><strong>' + upcomingCount + '</strong><span>Bu gün və ya 2 gün ərzində</span></div><p>' + (deliveryAlerts.length ? 'Sifariş kartlarında çatdırılma xəbərdarlığı göstərilir.' : 'Hazırda gecikən və yaxınlaşan tarixli sifariş yoxdur.') + '</p></div>';
  const sellerMarkup = sellerOrders.length ? sellerDeliverySummary + sellerOrders.map(order => {
    const nextStatuses = {pending:["confirmed","cancelled"],confirmed:["shipped","cancelled"],shipped:[],completed:[],cancelled:[]};
    const options = [order.status, ...(nextStatuses[order.status] || [])].map(status =>
      '<option value="' + status + '"' + (order.status === status ? " selected" : "") + '>' +
      ({pending:"Yeni",confirmed:"Təsdiqləndi",shipped:"Göndərildi",delivered:"Çatdırıldı",completed:"Tamamlandı",cancelled:"Ləğv edildi"}[status]) + '</option>'
    ).join("");
    const statusLocked = !(nextStatuses[order.status] || []).length;
    const deadline = deliveryDeadline(order);
    const deadlineHtml = deadline ? '<div class="seller-delivery-alert ' + deadline.kind + '"><strong>' + (deadline.kind === "overdue" ? "Gecikmə xəbərdarlığı" : deadline.kind === "today" ? "Son çatdırılma günü" : "Çatdırılma yaxınlaşır") + '</strong><span>' + deadline.label + (order.estimated_delivery_date ? ' · ' + new Date(order.estimated_delivery_date + 'T00:00:00').toLocaleDateString("az-AZ") : '') + '</span></div>' : '';
    return '<article class="order-card" data-order-card="' + escapeAttr(order.id) + '"><div class="order-card-main"><div><strong>' + escapeHtml(order.products?.name || "Məhsul") + '</strong><small>Sifariş: ' + escapeHtml(order.recipient_name) + ' · ' + new Date(order.created_at).toLocaleDateString("az-AZ") + '</small></div><strong>' + Number(order.total).toFixed(2) + ' AZN</strong></div><div class="order-card-bottom"><span>' + order.quantity + ' ədəd</span><label class="order-select-label">Status <select data-order-status="' + order.id + '"' + (statusLocked ? " disabled" : "") + '>' + options + '</select></label></div>' + deadlineHtml + '<p class="order-delivery-info">Telefon: ' + escapeHtml(order.recipient_phone) + '<br>Ünvan: ' + escapeHtml(order.delivery_city) + ', ' + escapeHtml(order.delivery_address) + (order.delivery_note ? '<br>Qeyd: ' + escapeHtml(order.delivery_note) : '') + '</p>' +
      (["confirmed","shipped"].includes(order.status) ? '<form class="order-tracking-form" data-order-tracking="' + escapeAttr(order.id) + '"><strong>Çatdırılma məlumatı</strong><label>İzləmə kodu<input name="tracking_code" maxlength="40" value="' + escapeAttr(order.tracking_code || '') + '" placeholder="Məs: BZ-12345"></label><label>Təxmini çatdırılma tarixi<input name="estimated_delivery_date" type="date" value="' + escapeAttr(order.estimated_delivery_date || '') + '"></label><label>Satıcı qeydi<textarea name="dispatch_note" maxlength="300" rows="2" placeholder="Çatdırılma barədə əlavə məlumat">' + escapeHtml(order.dispatch_note || '') + '</textarea></label><button class="outline-btn" type="submit">Çatdırılma məlumatını yadda saxla</button></form>' : '') +
      '<button class="outline-btn order-message-btn" data-contact-buyer="' + escapeAttr(order.buyer_id) + '">Alıcıya yaz</button>' + renderOrderIssuePanel(order, issuesByOrder.get(order.id), "seller", issueEventsById.get(issuesByOrder.get(order.id)?.id) || []) + renderOrderStatusTimeline(order.id, historyByOrder) + '</article>';
  }).join("") : '<div class="empty-card"><h3>Mağazana sifariş gəlməyib</h3><p>Alıcılar məhsullarını sifariş etdikdə burada görünəcək.</p></div>';

  document.getElementById("ordersContent").innerHTML =
    '<section class="orders-section"><h3>Mənim alışlarım</h3>' + buyerMarkup + '</section>' +
    (shopIds.length ? '<section class="orders-section"><h3>Mağazama gələn sifarişlər</h3>' + sellerMarkup + '</section>' : '');
  document.querySelectorAll("[data-contact-seller]").forEach(button => button.addEventListener("click", () => {
    if (button.dataset.contactSeller) openDirectMessage(button.dataset.contactSeller).catch(error => notify(error.message));
  }));
  document.querySelectorAll("[data-contact-buyer]").forEach(button => button.addEventListener("click", () => {
    if (button.dataset.contactBuyer) openDirectMessage(button.dataset.contactBuyer).catch(error => notify(error.message));
  }));
  if (focusOrderId) {
    const targetOrder = [...document.querySelectorAll("[data-order-card]")].find(card => card.dataset.orderCard === focusOrderId);
    if (targetOrder) { targetOrder.scrollIntoView({ behavior: "smooth", block: "center" }); targetOrder.classList.add("focused-order"); }
    else notify("Bu sifariş siyahıda tapılmadı.");
  }
  document.querySelectorAll("[data-order-issue]").forEach(form => form.addEventListener("submit", async event => {
    event.preventDefault();
    const values = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true; button.textContent = "Göndərilir...";
    const { error } = await supabase.from("order_issues").insert({
      order_id: form.dataset.orderIssue, reporter_id: session.user.id,
      issue_type: String(values.get("issue_type") || ""),
      description: String(values.get("description") || "").trim()
    });
    if (error) { button.disabled = false; button.textContent = "Müraciəti göndər"; notify(error.code === "23505" ? "Bu sifariş üzrə artıq açıq müraciət var." : "Müraciət göndərilmədi: " + error.message); return; }
    notify("Problem müraciətin satıcıya və adminə göndərildi.");
    await showOrders(form.dataset.orderIssue);
  }));
  document.querySelectorAll("[data-order-issue-reply]").forEach(form => form.addEventListener("submit", async event => {
    event.preventDefault();
    const values = new FormData(form);
    const response = String(values.get("seller_response") || "").trim();
    if (!response) { notify("Cavab mətnini daxil et."); return; }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true; button.textContent = "Göndərilir...";
    const { error } = await supabase.from("order_issues").update({seller_response:response,status:"responded",updated_at:new Date().toISOString()}).eq("id",form.dataset.orderIssueReply);
    if (error) { button.disabled = false; button.textContent = "Cavabı göndər"; notify("Cavab göndərilmədi: " + error.message); return; }
    notify("Alıcıya cavab göndərildi.");
    await showOrders();
  }));
  document.querySelectorAll("[data-order-status]").forEach(select => select.addEventListener("change", async () => {
    const oldValue = select.dataset.previous || select.querySelector("option[selected]")?.value || "pending";
    select.disabled = true;
    const { error } = await supabase.rpc("update_bazar_order_status", {p_order_id: select.dataset.orderStatus, p_status: select.value});
    select.disabled = false;
    if (error) { notify("Status dəyişdirilmədi: " + error.message); select.value = oldValue; }
    else { notify("Sifariş statusu yeniləndi."); await showOrders(select.dataset.orderStatus); }
  }));
  document.querySelectorAll("[data-order-tracking]").forEach(form => form.addEventListener("submit", async event => {
    event.preventDefault();
    const values = new FormData(form);
    const payload = {
      p_order_id: form.dataset.orderTracking,
      p_tracking_code: String(values.get("tracking_code") || "").trim() || null,
      p_estimated_delivery_date: String(values.get("estimated_delivery_date") || "").trim() || null,
      p_dispatch_note: String(values.get("dispatch_note") || "").trim() || null
    };
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    const { error } = await supabase.rpc("update_bazar_order_tracking", payload);
    button.disabled = false;
    if (error) { notify("Çatdırılma məlumatı yadda saxlanmadı: " + error.message); return; }
    notify("Çatdırılma məlumatı yeniləndi.");
    await showOrders(form.dataset.orderTracking);
  }));
  document.querySelectorAll("[data-confirm-received]").forEach(button => button.addEventListener("click", async () => {
    if (!confirm("Məhsulu təhvil aldığını təsdiqləyirsən? Bu təsdiqdən sonra sifariş tamamlanacaq.")) return;
    button.disabled = true;
    button.textContent = "Təsdiqlənir...";
    const { error } = await supabase.rpc("confirm_bazar_order_received", {p_order_id: button.dataset.confirmReceived});
    if (error) {
      button.disabled = false;
      button.textContent = "Məhsulu təhvil aldım";
      notify("Təhvil təsdiqlənmədi: " + error.message);
      return;
    }
    notify("Sifariş tamamlandı. Təşəkkür edirik!");
    await showOrders(button.dataset.confirmReceived);
  }));
}

function openBazarImageGallery(images, startIndex = 0) {
  const items = (images || []).filter(item => item && /^https?:\/\//i.test(item.src || ""));
  if (!items.length) return;
  let current = Math.max(0, Math.min(Number(startIndex) || 0, items.length - 1));
  document.querySelector(".bazar-image-lightbox")?.remove();
  const overlay = document.createElement("div");
  overlay.className = "bazar-image-lightbox";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Məhsul şəkil qalereyası");
  overlay.innerHTML = '<button type="button" class="bazar-lightbox-close" aria-label="Bağla">×</button><button type="button" class="bazar-lightbox-prev" aria-label="Əvvəlki şəkil">‹</button><figure><img class="bazar-lightbox-image" alt=""><figcaption class="bazar-lightbox-caption"></figcaption></figure><button type="button" class="bazar-lightbox-next" aria-label="Növbəti şəkil">›</button>';
  document.body.appendChild(overlay);
  const image = overlay.querySelector(".bazar-lightbox-image");
  const caption = overlay.querySelector(".bazar-lightbox-caption");
  const prev = overlay.querySelector(".bazar-lightbox-prev");
  const next = overlay.querySelector(".bazar-lightbox-next");
  const render = () => {
    const item = items[current];
    image.src = item.src;
    image.alt = item.alt || "Məhsul şəkli";
    caption.textContent = (item.alt || "Məhsul") + " · " + (current + 1) + " / " + items.length;
    prev.hidden = items.length < 2;
    next.hidden = items.length < 2;
  };
  const close = () => {
    overlay.remove();
    document.removeEventListener("keydown", onKeyDown);
  };
  const move = direction => {
    if (items.length < 2) return;
    current = (current + direction + items.length) % items.length;
    render();
  };
  let touchStartX = 0;
  let touchStartY = 0;
  const figure = overlay.querySelector("figure");
  figure.addEventListener("touchstart", event => {
    const touch = event.changedTouches?.[0];
    if (!touch) return;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
  }, {passive:true});
  figure.addEventListener("touchend", event => {
    const touch = event.changedTouches?.[0];
    if (!touch || items.length < 2) return;
    const deltaX = touch.clientX - touchStartX;
    const deltaY = touch.clientY - touchStartY;
    if (Math.abs(deltaX) > 45 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2) move(deltaX < 0 ? 1 : -1);
  }, {passive:true});
  const onKeyDown = event => {
    if (event.key === "Escape") close();
    if (event.key === "ArrowLeft") move(-1);
    if (event.key === "ArrowRight") move(1);
  };
  prev.addEventListener("click", () => move(-1));
  next.addEventListener("click", () => move(1));
  overlay.querySelector(".bazar-lightbox-close").addEventListener("click", close);
  overlay.addEventListener("click", event => { if (event.target === overlay) close(); });
  document.addEventListener("keydown", onKeyDown);
  render();
}
function enableBazarImageGallery(container) {
  if (!container) return;
  container.querySelectorAll(".market-product-image").forEach(img => {
    let urls = [];
    try { urls = JSON.parse(img.dataset.gallery || "[]"); } catch {}
    if (!Array.isArray(urls) || !urls.length) urls = [img.currentSrc || img.src];
    const images = urls.filter(url => typeof url === "string" && /^https?:\/\//i.test(url)).slice(0, 5).map(src => ({ src, alt: img.alt || "Məhsul" }));
    img.classList.add("bazar-zoomable-image");
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.setAttribute("aria-label", "Şəkli böyüt: " + (img.alt || "Məhsul") + (images.length > 1 ? " · " + images.length + " şəkil" : ""));
    const open = () => openBazarImageGallery(images, 0);
    img.addEventListener("click", open);
    img.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); }
    });
  });
}

async function showMarket() {
  const supabase = await supabasePromise;
  const content = document.querySelector(".content");
  content.innerHTML = `
    <div class="market-page">
      <div class="section-heading"><div><h2>BAZAR bazarı</h2><p class="muted">Təsdiqlənmiş mağazalardan məhsulları kəşf et</p></div><button class="text-btn" id="marketBack">← Ana səhifə</button></div>
      <label class="market-search"><span>⌕</span><input id="marketSearch" type="search" placeholder="Məhsul, kateqoriya və ya mağaza axtar"></label>
      <section class="market-shops-section"><div class="section-heading"><div><h3>Təsdiqlənmiş mağazalar</h3><p class="muted">BAZAR-da satışa hazır mağazalar</p></div></div><div id="marketShops" class="market-shops-grid"><div class="empty-card"><p>Mağazalar yüklənir...</p></div></div></section>
      <div class="section-heading"><div><h3>Məhsullar</h3><p class="muted">Mağazalardan seçilmiş məhsullar</p></div></div>
      <div id="marketCategoryFilters" class="market-category-filters" aria-label="Məhsul kateqoriyaları"></div><div id="marketProducts" class="market-grid"><div class="empty-card"><p>Məhsullar yüklənir...</p></div></div>
    </div>`;
  document.getElementById("marketBack").addEventListener("click", () => showHome());
  const grid = document.getElementById("marketProducts");
  const shopsGrid = document.getElementById("marketShops");
  const { data: shops, error: shopsError } = await supabase.from("shops")
    .select("id,owner_id,name,description,logo_url,cover_url,created_at").eq("status","approved").order("created_at",{ascending:false}).limit(100);
  if (shopsError) {
    shopsGrid.innerHTML = '<div class="empty-card"><p>Mağazaları yükləmək olmadı: ' + escapeHtml(shopsError.message) + '</p></div>';
  } else if (!shops?.length) {
    shopsGrid.innerHTML = '<div class="empty-card"><p>Hələ təsdiqlənmiş mağaza yoxdur.</p></div>';
  } else {
    const { data: { session: marketSession } } = await supabase.auth.getSession();
    let followedShopIds = new Set();
    if (marketSession) {
      const { data: shopFollows } = await supabase.from("shop_follows").select("shop_id").eq("user_id", marketSession.user.id);
      followedShopIds = new Set((shopFollows || []).map(row => row.shop_id));
    }
    const shopOwnerIds=[...new Set(shops.map(shop=>shop.owner_id).filter(Boolean))];
    const [{data:shopOwnerProfiles,error:shopOwnerProfilesError},{data:shopRatingRows,error:shopRatingRowsError},{data:trustRows,error:trustRowsError}]=await Promise.all([
      shopOwnerIds.length?supabase.from("profiles").select("id,phone_verified").in("id",shopOwnerIds):Promise.resolve({data:[],error:null}),
      supabase.from("shop_reviews").select("shop_id,rating").eq("moderation_status","visible").in("shop_id",shops.map(shop=>shop.id)),
      supabase.from("shop_trust_stats").select("shop_id,completed_orders,dated_deliveries,on_time_rate,trust_score").in("shop_id",shops.map(shop=>shop.id))
    ]);
    if(shopOwnerProfilesError)notify("Satıcı təsdiqləri yüklənmədi: "+shopOwnerProfilesError.message);
    if(shopRatingRowsError)notify("Satıcı reytinqləri yüklənmədi: "+shopRatingRowsError.message);
    if(trustRowsError)notify("Satıcı etibar göstəriciləri yüklənmədi: "+trustRowsError.message);
    const verifiedSellerIds=new Set((shopOwnerProfiles||[]).filter(profile=>profile.phone_verified).map(profile=>profile.id));
    const shopRatingStats=new Map();
    (shopRatingRows||[]).forEach(row=>{const item=shopRatingStats.get(row.shop_id)||{total:0,count:0};item.total+=Number(row.rating);item.count++;shopRatingStats.set(row.shop_id,item);});
    const shopTrustStats=new Map((trustRows||[]).map(row=>[row.shop_id,row]));
    shopsGrid.innerHTML = shops.map(shop => '<article class="market-shop-card" data-owner-id="' + escapeAttr(shop.owner_id || "") + '" data-search="' + escapeAttr((shop.name + " " + (shop.description || "")).toLowerCase()) + '">' + (shop.logo_url && /^https?:\/\//i.test(shop.logo_url) ? '<img class="market-shop-avatar" src="' + escapeAttr(shop.logo_url) + '" alt="' + escapeAttr(shop.name) + '">' : '<div class="market-shop-avatar">▦</div>') + '<div><strong>' + escapeHtml(shop.name) + '</strong>' + (verifiedSellerIds.has(shop.owner_id) ? '<span class="seller-verified-badge">✓ Telefonu təsdiqlənib</span>' : '') + (shopRatingStats.has(shop.id) ? '<p class="market-rating">★ ' + (shopRatingStats.get(shop.id).total/shopRatingStats.get(shop.id).count).toFixed(1) + ' · ' + shopRatingStats.get(shop.id).count + ' rəy</p>' : '<p class="market-rating muted">Hələ satıcı rəyi yoxdur</p>') + (shopTrustStats.get(shop.id)?.trust_score !== null && shopTrustStats.get(shop.id)?.trust_score !== undefined ? '<p class="seller-trust-line">Etibar balı: <strong>' + Number(shopTrustStats.get(shop.id).trust_score).toFixed(1) + '/100</strong>' + (shopTrustStats.get(shop.id).on_time_rate !== null ? ' · Vaxtında: ' + Number(shopTrustStats.get(shop.id).on_time_rate).toFixed(0) + '%' : '') + '</p>' : '<p class="seller-trust-line muted">Etibar balı üçün kifayət qədər məlumat toplanır</p>') + '<p>' + escapeHtml(shop.description || "BAZAR mağazası") + '</p><button class="outline-btn" data-open-owner="' + escapeAttr(shop.owner_id || "") + '"' + (shop.owner_id ? "" : " disabled") + '>Profilə bax</button><button class="outline-btn" data-open-shop="' + escapeAttr(shop.id) + '">Mağazaya bax</button><button class="shop-follow-btn ' + (followedShopIds.has(shop.id) ? 'following' : '') + '" data-shop-follow="' + escapeAttr(shop.id) + '">' + (followedShopIds.has(shop.id) ? '✓ İzləyirsən' : '+ Mağazanı izlə') + '</button></div><span class="seller-status approved">Təsdiqlənib</span></article>').join("");
    shopsGrid.querySelectorAll(".market-shop-card").forEach(card => card.addEventListener("click", event => { if (event.target.closest("button")) return; const ownerId = card.dataset.ownerId; if (ownerId) showPublicProfile(ownerId); }));
    shopsGrid.querySelectorAll("[data-open-owner]").forEach(button => button.addEventListener("click", () => showPublicProfile(button.dataset.openOwner)));
    shopsGrid.querySelectorAll("[data-open-shop]").forEach(button => button.addEventListener("click", () => showMarketShop(button.dataset.openShop).catch(error => notify("Mağaza açıla bilmədi: " + error.message))));
    shopsGrid.querySelectorAll(".market-shop-card").forEach(card => card.addEventListener("click", event => { if (event.target.closest("button")) return; const openButton = card.querySelector("[data-open-shop]"); if (openButton) showMarketShop(openButton.dataset.openShop).catch(error => notify("Mağaza açıla bilmədi: " + error.message)); }));
    shopsGrid.querySelectorAll("[data-shop-follow]").forEach(button => button.addEventListener("click", async () => {
      if (!marketSession) { openAuth("login"); return; }
      const shopId = button.dataset.shopFollow;
      const isFollowing = button.classList.contains("following");
      button.disabled = true;
      const result = isFollowing
        ? await supabase.from("shop_follows").delete().eq("user_id", marketSession.user.id).eq("shop_id", shopId)
        : await supabase.from("shop_follows").insert({ user_id: marketSession.user.id, shop_id: shopId });
      button.disabled = false;
      if (result.error) notify("Mağazanı izləmək olmadı: " + result.error.message);
      else await showMarket();
    }));
  }
  const { data: products, error } = await supabase.from("products")
    .select("id,name,description,price,stock,image_url,image_urls,category,shops(id,name,owner_id)")
    .eq("status", "approved").order("created_at", { ascending: false }).limit(100);
  if (error) {
    grid.innerHTML = '<div class="empty-card"><h3>Məhsullar yüklənmədi</h3><p>Bir az sonra yenidən yoxla.</p></div>';
    return;
  }
  if (!products?.length) {
    grid.innerHTML = '<div class="empty-card market-empty"><div class="empty-icon">▦</div><h3>Hələ satışda məhsul yoxdur</h3><p>Mağazalar təsdiqlənib məhsullarını əlavə etdikcə burada görünəcəklər.</p></div>';
    return;
  }
  const { data: { session: productSession } } = await supabase.auth.getSession();
  const productIds = products.map(product => product.id);
  const { data: reviewRows, error: reviewSummaryError } = await supabase.from("product_reviews").select("product_id,rating").eq("moderation_status","visible").in("product_id", productIds);
  if (reviewSummaryError) notify("Reytinqləri yükləmək olmadı: " + reviewSummaryError.message);
  const reviewStats = new Map();
  (reviewRows || []).forEach(review => {
    const current = reviewStats.get(review.product_id) || { total: 0, count: 0 };
    current.total += Number(review.rating);
    current.count += 1;
    reviewStats.set(review.product_id, current);
  });
  let savedProductIds = new Set();
  if (productSession) {
    const { data: savedRows, error: savedError } = await supabase.from("saved_products").select("product_id").eq("user_id", productSession.user.id);
    if (savedError) notify("Seçilmiş məhsullar yüklənmədi: " + savedError.message);
    savedProductIds = new Set((savedRows || []).map(row => row.product_id));
  }
  grid.innerHTML = products.map(product => {
    const shop = product.shops || {};
    const galleryUrls = [...new Set([...(Array.isArray(product.image_urls) ? product.image_urls : []), product.image_url].filter(url => typeof url === "string" && /^https?:\/\//i.test(url)))].slice(0, 5);
    const imageUrl = galleryUrls[0] || "";
    const image = imageUrl
      ? '<img class="market-product-image" src="' + escapeAttr(imageUrl) + '" data-gallery="' + escapeAttr(JSON.stringify(galleryUrls)) + '" alt="' + escapeAttr(product.name) + '" loading="lazy">'
      : '<div class="market-product-placeholder">BAZAR<span>.</span></div>';
    const searchable = (product.name + " " + (product.category || "") + " " + (shop.name || "")).toLowerCase();
    const stockLabel = product.stock === null ? '<p class="stock-label muted">Stok izlənmir</p>' : product.stock === 0 ? '<p class="stock-label stock-empty">Stokda yoxdur</p>' : '<p class="stock-label">Stokda: ' + Number(product.stock) + ' ədəd</p>';
    const outOfStock = product.stock !== null && Number(product.stock) <= 0;
    return '<article class="market-product" data-category="' + escapeAttr((product.category || "").trim()) + '" data-search="' + escapeAttr(searchable) + '">' +
      image +
      '<div class="market-product-info">' +
      (product.category ? '<small class="market-category">' + escapeHtml(product.category) + '</small>' : '') +
      '<h3>' + escapeHtml(product.name) + '</h3>' +
      '<strong class="market-price">' + Number(product.price).toFixed(2) + ' AZN</strong>' +
      '<p class="market-shop">' + escapeHtml(shop.name || "BAZAR mağazası") + '</p>' +
      (reviewStats.has(product.id) ? '<p class="market-rating" aria-label="Orta qiymət ' + (reviewStats.get(product.id).total / reviewStats.get(product.id).count).toFixed(1) + ' bal, ' + reviewStats.get(product.id).count + ' rəy">★ ' + (reviewStats.get(product.id).total / reviewStats.get(product.id).count).toFixed(1) + ' · ' + reviewStats.get(product.id).count + ' rəy</p>' : '<p class="market-rating muted">Hələ rəy yoxdur</p>') +
      (product.description ? '<p class="market-description">' + escapeHtml(product.description) + '</p>' : '') + stockLabel +
      '<button class="outline-btn market-save-product ' + (savedProductIds.has(product.id) ? 'saved' : '') + '" data-save-product="' + escapeAttr(product.id) + '">' + (savedProductIds.has(product.id) ? '★ Saxlanılıb' : '♡ Saxla') + '</button>' + '<button class="outline-btn market-review-product" data-review-product="' + escapeAttr(product.id) + '" data-review-name="' + escapeAttr(product.name) + '">⭐ Rəylər</button>' + '<button class="market-cart-add" data-cart-product="' + escapeAttr(product.id) + '" ' + (outOfStock ? 'disabled' : '') + '>Səbətə əlavə et</button>' + '<button class="market-order" data-order-product="' + escapeAttr(product.id) + '" ' + (outOfStock ? 'disabled' : '') + '>İndi sifariş et</button>' + (shop.owner_id ? '<button class="market-contact" data-shop-owner="' + escapeAttr(shop.owner_id) + '">Satıcıya yaz</button>' : '') +
      '</div></article>';
  }).join("");
  const categoryFilters = document.getElementById("marketCategoryFilters");
  const categories = [...new Set(products.map(product => (product.category || "").trim()).filter(Boolean))].sort((a,b) => a.localeCompare(b, "az"));
  let selectedMarketCategory = "";
  categoryFilters.innerHTML = ['Hamısı', ...categories].map(category => '<button type="button" class="market-category-chip' + (category === "Hamısı" ? " active" : "") + '" data-market-category="' + escapeAttr(category === "Hamısı" ? "" : category) + '">' + escapeHtml(category) + '</button>').join("");
  const applyMarketFilters = () => {
    const term = document.getElementById("marketSearch").value.trim().toLowerCase();
    grid.querySelectorAll(".market-product").forEach(card => {
      card.hidden = !(card.dataset.search.includes(term) && (!selectedMarketCategory || card.dataset.category === selectedMarketCategory));
    });
    shopsGrid.querySelectorAll(".market-shop-card").forEach(card => {
      card.hidden = !card.dataset.search.includes(term);
    });
  };
  categoryFilters.querySelectorAll("[data-market-category]").forEach(button => button.addEventListener("click", () => {
    selectedMarketCategory = button.dataset.marketCategory;
    categoryFilters.querySelectorAll(".market-category-chip").forEach(chip => chip.classList.toggle("active", chip === button));
    applyMarketFilters();
  }));
  document.getElementById("marketSearch").addEventListener("input", applyMarketFilters);
  enableBazarImageGallery(grid);
  grid.querySelectorAll("[data-save-product]").forEach(button => button.addEventListener("click", async () => {
    if (!productSession) { openAuth("login"); return; }
    const productId = button.dataset.saveProduct;
    const wasSaved = savedProductIds.has(productId);
    button.disabled = true;
    const result = wasSaved
      ? await supabase.from("saved_products").delete().eq("user_id", productSession.user.id).eq("product_id", productId)
      : await supabase.from("saved_products").insert({ user_id: productSession.user.id, product_id: productId });
    button.disabled = false;
    if (result.error) { notify("Məhsulu yadda saxlamaq olmadı: " + result.error.message); return; }
    if (wasSaved) savedProductIds.delete(productId); else savedProductIds.add(productId);
    button.classList.toggle("saved", !wasSaved);
    button.textContent = wasSaved ? "♡ Saxla" : "★ Saxlanılıb";
  }));
  grid.querySelectorAll("[data-review-product]").forEach(button => button.addEventListener("click", () => showProductReviews(button.dataset.reviewProduct, button.dataset.reviewName).catch(error => notify("Rəyləri açmaq olmadı: " + error.message))));
  grid.querySelectorAll("[data-cart-product]").forEach(button => button.addEventListener("click", async () => { button.disabled = true; await addToCart(button.dataset.cartProduct); button.disabled = false; }));
  grid.querySelectorAll("[data-order-product]").forEach(button => button.addEventListener("click", () => placeProductOrder(button.dataset.orderProduct)));
  grid.querySelectorAll("[data-shop-owner]").forEach(button => button.addEventListener("click", () => {
    openDirectMessage(button.dataset.shopOwner).catch(error => notify(error.message));
  }));
}

async function showMarketShop(shopId) {
  const supabase = await supabasePromise;
  const content = document.querySelector(".content");
  content.innerHTML = '<div class="market-page"><div class="section-heading"><div><h2>Mağaza</h2><p class="muted">Mağaza məlumatları yüklənir...</p></div><button class="text-btn" id="shopMarketBack">← Bazara qayıt</button></div><div id="shopMarketProducts" class="market-grid"></div></div>';
  document.getElementById("shopMarketBack").addEventListener("click", () => showMarket());
  const [{ data: shop, error: shopError }, { data: products, error: productsError }] = await Promise.all([
    supabase.from("shops").select("id,name,description,logo_url,cover_url,owner_id").eq("id", shopId).eq("status", "approved").maybeSingle(),
    supabase.from("products").select("id,name,description,price,stock,image_url,image_urls,category").eq("shop_id", shopId).eq("status", "approved").order("created_at", { ascending: false }).limit(100)
  ]);
  const target = document.getElementById("shopMarketProducts");
  if (shopError || !shop) { target.innerHTML = '<div class="empty-card"><p>Mağaza tapılmadı və ya artıq aktiv deyil.</p></div>'; return; }
  if (productsError) { target.innerHTML = '<div class="empty-card"><p>Məhsulları yükləmək olmadı: ' + escapeHtml(productsError.message) + '</p></div>'; return; }
  const productIds = (products || []).map(product => product.id);
  let reviewStats = new Map();
  if (productIds.length) {
    const { data: reviews, error: reviewsError } = await supabase.from("product_reviews").select("product_id,rating").eq("moderation_status","visible").in("product_id", productIds);
    if (reviewsError) notify("Reytinqlər yüklənmədi: " + reviewsError.message);
    (reviews || []).forEach(review => {
      const item = reviewStats.get(review.product_id) || { total: 0, count: 0 };
      item.total += Number(review.rating); item.count += 1; reviewStats.set(review.product_id, item);
    });
  }
  const { data: { session } } = await supabase.auth.getSession();
  const shopReviewQuery = supabase.from("shop_reviews").select("id,user_id,rating,comment,created_at,moderation_status").eq("moderation_status","visible").eq("shop_id", shopId).order("created_at", { ascending: false }).limit(100);
  const { data: shopReviews, error: shopReviewsError } = await shopReviewQuery;
  if (shopReviewsError) notify("Satıcı reytinqi yüklənmədi: " + shopReviewsError.message);
  const shopReviewUserIds = [...new Set((shopReviews || []).map(review => review.user_id).filter(Boolean))];
  let shopReviewProfiles = {};
  if (shopReviewUserIds.length) {
    const { data: reviewProfiles, error: reviewProfilesError } = await supabase.from("profiles").select("id,full_name,username").in("id", shopReviewUserIds);
    if (reviewProfilesError) notify("Rəy müəllifləri yüklənmədi: " + reviewProfilesError.message);
    shopReviewProfiles = Object.fromEntries((reviewProfiles || []).map(profile => [profile.id, profile]));
  }
  const sellerAverage = shopReviews?.length ? (shopReviews.reduce((sum, review) => sum + Number(review.rating), 0) / shopReviews.length).toFixed(1) : "—";
  const { data: shopTrustStats, error: shopTrustStatsError } = await supabase.from("shop_trust_stats")
    .select("completed_orders,rated_orders,average_rating,dated_deliveries,on_time_rate,trust_score")
    .eq("shop_id", shopId).maybeSingle();
  if (shopTrustStatsError) notify("Satıcı etibar göstəriciləri yüklənmədi: " + shopTrustStatsError.message);
  const ownShopReview = session ? (shopReviews || []).find(review => review.user_id === session.user.id) : null;
  let reviewForm = "";
  if (session && shop.owner_id !== session.user.id && !ownShopReview) {
    const { data: completedOrders, error: completedError } = await supabase.from("orders")
      .select("id,product_id").eq("buyer_id", session.user.id).eq("status", "completed").limit(100);
    if (completedError) notify("Tamamlanmış sifarişlər yoxlanmadı: " + completedError.message);
    const completedProductIds = [...new Set((completedOrders || []).map(order => order.product_id))];
    let eligibleOrder = null;
    if (completedProductIds.length) {
      const { data: boughtProducts } = await supabase.from("products").select("id").eq("shop_id", shopId).in("id", completedProductIds);
      const eligibleProductIds = new Set((boughtProducts || []).map(product => product.id));
      eligibleOrder = (completedOrders || []).find(order => eligibleProductIds.has(order.product_id));
    }
    if (eligibleOrder) {
      reviewForm = '<form id="shopReviewForm" class="profile-form"><h3>Satıcını qiymətləndir</h3><p class="muted">Yalnız tamamlanmış sifarişə əsasən rəy verə bilərsən.</p><input type="hidden" id="shopReviewOrder" value="' + escapeAttr(eligibleOrder.id) + '"><label>Qiymət<select id="shopReviewRating" required><option value="5">★★★★★ — Əla</option><option value="4">★★★★☆ — Yaxşı</option><option value="3">★★★☆☆ — Orta</option><option value="2">★★☆☆☆ — Zəif</option><option value="1">★☆☆☆☆ — Pis</option></select></label><label>Rəyin<textarea id="shopReviewComment" rows="3" maxlength="1000" placeholder="Satıcı ilə alış-veriş təcrübəni yaz..."></textarea></label><button class="primary-btn" type="submit">Satıcını qiymətləndir</button></form>';
    }
  } else if (ownShopReview) {
    reviewForm = '<form id="shopReviewForm" class="profile-form"><h3>Satıcı rəyini yenilə</h3><label>Qiymət<select id="shopReviewRating" required><option value="5">★★★★★ — Əla</option><option value="4">★★★★☆ — Yaxşı</option><option value="3">★★★☆☆ — Orta</option><option value="2">★★☆☆☆ — Zəif</option><option value="1">★☆☆☆☆ — Pis</option></select></label><label>Rəyin<textarea id="shopReviewComment" rows="3" maxlength="1000">' + escapeHtml(ownShopReview.comment || "") + '</textarea></label><button class="primary-btn" type="submit">Rəyi yenilə</button></form>';
  }
  const sellerReviewList = (shopReviews || []).slice(0, 5).map(review => { const profile = shopReviewProfiles[review.user_id] || {}; const reviewerName = profile.full_name || (profile.username ? "@" + profile.username : "BAZAR istifadəçisi"); return '<article class="verified-review-card"><div class="verified-review-heading"><strong>' + escapeHtml(reviewerName) + '</strong><span class="verified-purchase-badge">✓ Təsdiqlənmiş alış</span></div><div class="verified-review-rating">' + "★".repeat(Number(review.rating)) + "☆".repeat(5 - Number(review.rating)) + '</div><p>' + escapeHtml(review.comment || "Rəy mətni yoxdur") + '</p><small class="muted">' + new Date(review.created_at).toLocaleDateString("az-AZ") + '</small>' + (session && session.user.id !== review.user_id ? '<button type="button" class="text-btn review-report-btn" data-review-report data-review-id="' + escapeAttr(review.id) + '" data-review-type="Satıcı" data-reported-user="' + escapeAttr(review.user_id) + '">Rəyi şikayət et</button>' : '') + '</article>'; }).join("");
  target.insertAdjacentHTML("beforebegin", '<section class="seller-card">' + (shop.cover_url && /^https?:\/\//i.test(shop.cover_url) ? '<img src="' + escapeAttr(shop.cover_url) + '" alt="Mağaza örtüyü" style="width:100%;max-height:190px;object-fit:cover;border-radius:14px;margin-bottom:14px">' : '') + '<div class="section-heading"><div class="seller-top">' + (shop.logo_url && /^https?:\/\//i.test(shop.logo_url) ? '<img src="' + escapeAttr(shop.logo_url) + '" alt="Mağaza loqosu" style="width:76px;height:76px;object-fit:cover;border-radius:18px">' : '<div class="seller-icon">▦</div>') + '<div><h2>' + escapeHtml(shop.name) + '</h2>' + (shopOwnerProfile?.phone_verified ? '<span class="seller-verified-badge">✓ Telefonu təsdiqlənib</span>' : '') + '<p class="muted">' + escapeHtml(shop.description || "BAZAR mağazası") + '</p></div></div><span class="seller-status approved">Təsdiqlənib</span>' + (shop.owner_id ? '<button type="button" class="outline-btn shop-owner-profile-btn" id="shopOwnerProfile">Satıcının profili</button>' : '') + '</div><div class="market-rating">Satıcı reytinqi: ★ ' + sellerAverage + ' · ' + (shopReviews?.length || 0) + ' rəy</div><div class="seller-trust-panel"><strong>Satıcı etibar balı: ' + (shopTrustStats?.trust_score !== null && shopTrustStats?.trust_score !== undefined ? Number(shopTrustStats.trust_score).toFixed(1) + '/100' : 'Hesablanır') + '</strong><p class="muted">' + Number(shopTrustStats?.completed_orders || 0) + ' tamamlanmış sifariş · ' + Number(shopTrustStats?.rated_orders || 0) + ' rəy' + (shopTrustStats?.on_time_rate !== null && shopTrustStats?.on_time_rate !== undefined ? ' · Vaxtında çatdırılma: ' + Number(shopTrustStats.on_time_rate).toFixed(0) + '%' : '') + '</p><small class="muted">Bal ən azı 5 tamamlanmış sifariş, 3 rəy və 3 tarixli çatdırılma olduqda hesablanır. Formula: rəy 70%, vaxtında çatdırılma 30%.</small></div>' + (sellerReviewList || '<p class="muted">Hələ satıcı rəyi yoxdur.</p>') + reviewForm + (shop.owner_id ? '<button class="market-contact" id="shopOwnerMessage">Satıcıya yaz</button>' : '') + '<p class="muted">' + (products || []).length + ' təsdiqlənmiş məhsul</p></section>');
  if (shop.owner_id) document.getElementById("shopOwnerMessage")?.addEventListener("click", () => openDirectMessage(shop.owner_id).catch(error => notify(error.message)));
  if (shop.owner_id) document.getElementById("shopOwnerProfile")?.addEventListener("click", () => showPublicProfile(shop.owner_id));
  bindReviewReportButtons(target.previousElementSibling || target);
  const shopReviewForm = document.getElementById("shopReviewForm");
  if (shopReviewForm) {
    const ratingControl = document.getElementById("shopReviewRating");
    if (ownShopReview) ratingControl.value = String(ownShopReview.rating);
    shopReviewForm.addEventListener("submit", async event => {
      event.preventDefault();
      const button = shopReviewForm.querySelector("button[type=submit]");
      button.disabled = true; button.textContent = "Göndərilir...";
      const reviewValues = { rating: Number(ratingControl.value), comment: document.getElementById("shopReviewComment").value.trim() };
      const result = ownShopReview
        ? await supabase.from("shop_reviews").update(reviewValues).eq("id", ownShopReview.id).eq("user_id", session.user.id)
        : await supabase.from("shop_reviews").insert({ shop_id: shopId, order_id: document.getElementById("shopReviewOrder").value, user_id: session.user.id, ...reviewValues });
      if (result.error) { button.disabled = false; button.textContent = ownShopReview ? "Rəyi yenilə" : "Satıcını qiymətləndir"; notify("Satıcı rəyi yadda saxlanmadı: " + result.error.message); return; }
      notify("Satıcı rəyi yadda saxlanıldı.");
      await showMarketShop(shopId);
    });
  }
  if (!products?.length) { target.innerHTML = '<div class="empty-card"><h3>Bu mağazada hələ məhsul yoxdur</h3><p>Mağaza yeni məhsullar əlavə etdikdə burada görünəcək.</p></div>'; return; }
  const groupedProducts = new Map();
  (products || []).forEach(product => {
    const category = (product.category || "").trim() || "Digər məhsullar";
    if (!groupedProducts.has(category)) groupedProducts.set(category, []);
    groupedProducts.get(category).push(product);
  });
  target.innerHTML = [...groupedProducts.entries()].map(([category, categoryProducts]) =>
    '<section class="shop-product-category"><div class="section-heading"><div><h3>' + escapeHtml(category) + '</h3><p class="muted">' + categoryProducts.length + ' məhsul</p></div></div><div class="market-grid">' +
    categoryProducts.map(product => {
      const galleryUrls = [...new Set([...(Array.isArray(product.image_urls) ? product.image_urls : []), product.image_url].filter(url => typeof url === "string" && /^https?:\/\//i.test(url)))].slice(0, 5);
      const imageUrl = galleryUrls[0] || "";
      const image = imageUrl ? '<img class="market-product-image" src="' + escapeAttr(imageUrl) + '" data-gallery="' + escapeAttr(JSON.stringify(galleryUrls)) + '" alt="' + escapeAttr(product.name) + '" loading="lazy">' : '<div class="market-product-placeholder">BAZAR<span>.</span></div>';
      const stats = reviewStats.get(product.id);
      const rating = stats ? '<p class="market-rating">★ ' + (stats.total / stats.count).toFixed(1) + ' · ' + stats.count + ' rəy</p>' : '<p class="market-rating muted">Hələ rəy yoxdur</p>';
       const stockLabel = product.stock === null ? '<p class="stock-label muted">Stok izlənmir</p>' : product.stock === 0 ? '<p class="stock-label stock-empty">Stokda yoxdur</p>' : '<p class="stock-label">Stokda: ' + Number(product.stock) + ' ədəd</p>';
       const outOfStock = product.stock !== null && Number(product.stock) <= 0;
      return '<article class="market-product">' + image + '<div class="market-product-info">' + (product.category ? '<small class="market-category">' + escapeHtml(product.category) + '</small>' : '') + '<h3>' + escapeHtml(product.name) + '</h3><strong class="market-price">' + Number(product.price).toFixed(2) + ' AZN</strong>' + rating + (product.description ? '<p class="market-description">' + escapeHtml(product.description) + '</p>' : '') + stockLabel + '<button class="outline-btn market-review-product" data-review-product="' + escapeAttr(product.id) + '" data-review-name="' + escapeAttr(product.name) + '">⭐ Rəylər</button><button class="market-cart-add" data-cart-product="' + escapeAttr(product.id) + '" ' + (outOfStock ? 'disabled' : '') + '>Səbətə əlavə et</button><button class="market-order" data-order-product="' + escapeAttr(product.id) + '" ' + (outOfStock ? 'disabled' : '') + '>İndi sifariş et</button></div></article>';
    }).join("") + '</div></section>'
  ).join("");
  enableBazarImageGallery(target);
  target.querySelectorAll("[data-review-product]").forEach(button => button.addEventListener("click", () => showProductReviews(button.dataset.reviewProduct, button.dataset.reviewName).catch(error => notify(error.message))));
  target.querySelectorAll("[data-cart-product]").forEach(button => button.addEventListener("click", async () => { button.disabled = true; await addToCart(button.dataset.cartProduct); button.disabled = false; }));
  target.querySelectorAll("[data-order-product]").forEach(button => button.addEventListener("click", () => placeProductOrder(button.dataset.orderProduct)));
}
async function showFollowList(profileId,kind) {
  const supabase=await supabasePromise;
  const {data:{session}}=await supabase.auth.getSession();
  const isFollowers=kind==="followers";
  const title=isFollowers?"İzləyicilər":"İzlədikləri";
  const {data:links,error}=await supabase.from("follows").select("follower_id,following_id").eq(isFollowers?"following_id":"follower_id",profileId).order("created_at",{ascending:false});
  const content=document.querySelector(".content");
  content.innerHTML='<div class="profile-page"><div class="section-heading"><h2>'+title+'</h2><button class="text-btn" id="followListBack">← Profilə qayıt</button></div><div id="followListItems" class="people-grid"><p class="muted">Yüklənir...</p></div></div>';
  document.getElementById("followListBack").addEventListener("click",()=>session?.user?.id===profileId?showProfile():showPublicProfile(profileId));
  const target=document.getElementById("followListItems");
  if(error){target.textContent="Siyahını yükləmək olmadı: "+error.message;return;}
  const ids=(links||[]).map(x=>isFollowers?x.follower_id:x.following_id);
  if(!ids.length){target.innerHTML='<div class="empty-card"><h3>Hələ heç kim yoxdur</h3><p>Bu siyahı yeniləndikcə burada görünəcək.</p></div>';return;}
  const {data:people,error:peopleError}=await supabase.from("profiles").select("id,full_name,username,bio,avatar_url").in("id",ids);
  if(peopleError){target.textContent="İstifadəçiləri yükləmək olmadı: "+peopleError.message;return;}
  const map=new Map((people||[]).map(p=>[p.id,p]));
  target.innerHTML=ids.map(id=>{const p=map.get(id);if(!p)return "";const name=p.full_name||"BAZAR istifadəçisi";return '<article class="person-card"><div class="person-avatar">'+(p.avatar_url?'<img src="'+escapeAttr(p.avatar_url)+'" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">':escapeHtml(name.trim().charAt(0).toUpperCase()||"B"))+'</div><strong>'+escapeHtml(name)+'</strong><small>@'+escapeHtml(p.username||"istifadəçi")+'</small><button class="outline-btn" data-follow-profile="'+escapeAttr(p.id)+'">Profilə bax</button></article>';}).join("")||'<div class="empty-card">İstifadəçi tapılmadı.</div>';
  target.querySelectorAll("[data-follow-profile]").forEach(btn=>btn.addEventListener("click",()=>showPublicProfile(btn.dataset.followProfile)));
}
async function showPublicProfile(profileId) {
  const supabase=await supabasePromise;
  const {data:{session}}=await supabase.auth.getSession();
  if(!profileId)return;
  if(session?.user?.id===profileId){await showProfile();return;}
  const content=document.querySelector(".content");
  content.innerHTML='<div class="profile-page"><div class="section-heading"><h2>İstifadəçi profili</h2><button class="text-btn" id="publicProfileBack">← Kəşf et</button></div><div class="empty-card">Profil yüklənir...</div></div>';
  document.getElementById("publicProfileBack").addEventListener("click",()=>showDiscover());
  const {data:profile,error}=await supabase.from("profiles").select("id,full_name,username,avatar_url,bio,role").eq("id",profileId).maybeSingle();
  if(error||!profile){content.querySelector(".empty-card").textContent="Profil tapılmadı və ya göstərmək mümkün deyil.";return;}
  const {data:ownBlock}=session?.user?await supabase.from("user_blocks").select("blocked_id").eq("blocker_id",session.user.id).eq("blocked_id",profileId).maybeSingle():{data:null};
  const isBlockedByMe=!!ownBlock;
  const [{count:followerCount,error:followerError},{count:followingCount,error:followingError},{data:posts,error:postsError,count:publicPostCount}]=await Promise.all([
    supabase.from("follows").select("follower_id",{count:"exact",head:true}).eq("following_id",profileId),
    supabase.from("follows").select("following_id",{count:"exact",head:true}).eq("follower_id",profileId),
    supabase.from("posts").select("id,author_id,caption,media_url,created_at",{count:"exact"}).eq("author_id",profileId).order("created_at",{ascending:false}).range(0,23)
  ]);
  if(followerError||followingError||postsError)notify("Profil məlumatlarının bir hissəsini yükləmək olmadı.");
  let isFollowing=false;
  if(session?.user){const {data}=await supabase.from("follows").select("following_id").eq("follower_id",session.user.id).eq("following_id",profileId).maybeSingle();isFollowing=!!data;}
  const name=profile.full_name||"BAZAR istifadəçisi";
  const publicMediaItems=(posts||[]).filter(post=>post.media_url&&(post.media_url.startsWith("https://")||post.media_url.startsWith("http://"))).map(post=>({
    src:post.media_url,mediaType:/\\.(mp4|webm)(\\?|$)/i.test(post.media_url)?"video":"image",
    alt:post.caption||"Paylaşım",postId:post.id,authorId:profileId,
    author:profile.username?"@"+profile.username:name,username:profile.username||"",
    avatar:profile.avatar_url||"",caption:post.caption||"",createdAt:post.created_at
  }));
  const textPosts=(posts||[]).filter(post=>!post.media_url&&post.caption);
  const postCards=await Promise.all(textPosts.map(async post=>{
    const [{count:likeCount},{count:commentCount},likedResult]=await Promise.all([
      supabase.from("likes").select("post_id",{count:"exact",head:true}).eq("post_id",post.id),
      supabase.from("comments").select("id",{count:"exact",head:true}).eq("post_id",post.id),
      session?.user?supabase.from("likes").select("post_id").eq("post_id",post.id).eq("user_id",session.user.id).maybeSingle():Promise.resolve({data:null})
    ]);
    const media=post.media_url?(/\.(mp4|webm)(\?|$)/i.test(post.media_url)?'<video class="post-media" src="'+escapeAttr(post.media_url)+'" controls playsinline></video>':'<img class="post-media" src="'+escapeAttr(post.media_url)+'" alt="Paylaşım şəkli" loading="lazy">'):"";
    return '<article class="post-card live-post" data-post-id="'+post.id+'"><small>'+new Date(post.created_at).toLocaleString("az-AZ")+'</small>'+(post.caption?'<p class="post-copy">'+escapeHtml(post.caption)+'</p>':"")+media+'<div class="post-actions"><button class="like-btn '+(likedResult.data?"liked":"")+'" data-like><span>'+(likedResult.data?"♥":"♡")+'</span> <span>'+(likeCount||0)+' bəyənmə</span></button><button data-comments>♧ <span>'+(commentCount||0)+' şərh</span></button></div><div class="comment-area" hidden><div class="comment-list" id="comments-'+post.id+'"></div><form class="comment-form" data-comment-form><input name="comment" maxlength="1000" placeholder="Şərh yaz..." required><button type="submit">Göndər</button></form></div></article>';
  }));
  content.innerHTML=`<div class="profile-page bazar-public-profile">
    <div class="own-profile-topbar"><button type="button" id="publicProfileBack" aria-label="Geri">‹</button><strong>@${escapeHtml(profile.username||"istifadəçi")}</strong><button type="button" id="publicProfileMore" aria-label="Profil menyusu">•••</button></div>
    <section class="profile-card own-profile-card">
      <div class="own-profile-main">
        <div class="profile-avatar own-profile-avatar">${profile.avatar_url?`<img src="${escapeAttr(profile.avatar_url)}" alt="Profil şəkli" loading="eager" decoding="async" fetchpriority="high">`:escapeHtml(name.trim().charAt(0).toUpperCase()||"B")}</div>
        <div class="profile-summary"><h2>${escapeHtml(name)}</h2><div class="profile-stats own-profile-stats">
          <span><strong>${publicPostCount ?? posts?.length ?? 0}</strong> paylaşım</span>
          <button type="button" class="profile-stat-link" data-public-follow-list="followers"><strong>${followerCount||0}</strong> izləyici</button>
          <button type="button" class="profile-stat-link" data-public-follow-list="following"><strong>${followingCount||0}</strong> izlədikləri</button>
        </div></div>
      </div>
      <div class="own-profile-bio"><strong>@${escapeHtml(profile.username||"istifadəçi")}</strong><p>${escapeHtml(profile.bio||"")}</p><span class="profile-role">${profile.role==="seller"?"Satıcı":"BAZAR üzvü"}</span></div>
      ${session?.user?(isBlockedByMe?`<div class="own-profile-actions"><button type="button" class="outline-btn" id="publicUnblock">Blokdan çıxar</button><button type="button" class="outline-btn" id="publicReport">Şikayət et</button></div>`:`<div class="own-profile-actions"><button type="button" class="follow-btn ${isFollowing?"following":""}" id="publicFollow">${isFollowing?"İzləyirsən":"İzlə"}</button><button type="button" class="message-btn" id="publicMessage">Mesaj yaz</button><button type="button" class="outline-btn" id="publicBlock">•••</button></div><div class="public-report-row"><button type="button" class="text-btn" id="publicReport">Şikayət et</button></div>`):'<p class="muted">İzləmək və mesaj yazmaq üçün daxil ol.</p>'}
    </section>
    <nav class="own-profile-tabs" aria-label="Profil paylaşımları"><button type="button" class="active" data-public-tab="all" aria-label="Bütün paylaşımlar">▦</button><button type="button" data-public-tab="videos" aria-label="Videolar">▷</button><button type="button" data-public-tab="saved" aria-label="Məhsullar">▤</button><button type="button" data-public-tab="tagged" aria-label="Etiketlənmişlər">♙</button></nav>
    <div class="own-profile-grid" id="publicProfileGrid">${publicMediaItems.length?publicMediaItems.map((item,index)=>'<button type="button" class="own-profile-tile" data-public-post-index="'+index+'">'+(item.mediaType==="video"?'<video src="'+escapeAttr(item.src)+'" muted playsinline preload="none"></video><span class="own-video-mark">▷</span>':'<img src="'+escapeAttr(item.src)+'" alt="'+escapeAttr(item.alt)+'" loading="'+(index<3?"eager":"lazy")+'" decoding="async"'+(index<3?' fetchpriority="high"':'')+'>')+'</button>').join(""):'<div class="empty-card"><h3>Hələ paylaşım yoxdur</h3><p>Bu istifadəçinin paylaşımları burada görünəcək.</p></div>'}</div>
    <button type="button" class="profile-load-more" id="publicProfileLoadMore" ${publicPostCount>(posts||[]).length?"":"hidden"}>Daha çox yüklə</button>
    ${(posts||[]).some(post=>!post.media_url&&post.caption)?'<section class="public-text-posts"><h3>Mətn paylaşımları</h3>'+postCards.join('')+'</section>':""}
  </div>`; 
  content.querySelectorAll("[data-public-post-index]").forEach(tile=>{tile.dataset.bound="1";tile.addEventListener("click",()=>{const index=Number(tile.dataset.publicPostIndex);if(document.querySelector('[data-public-tab="videos"].active')){const reels=publicMediaItems.filter(item=>item.mediaType==="video");const reelIndex=reels.findIndex(item=>item.postId===publicMediaItems[index]?.postId);openDiscoverPostViewer(reels,reelIndex<0?0:reelIndex);}else openDiscoverPostViewer(publicMediaItems,index);});});
  let publicProfileOffset=(posts||[]).length;
  const publicLoadButton=document.getElementById("publicProfileLoadMore");
  if(publicLoadButton)publicLoadButton.addEventListener("click",async()=>{
    publicLoadButton.disabled=true;publicLoadButton.textContent="Yüklənir...";
    try{
      const {data:nextPosts,error:nextError}=await supabase.from("posts").select("id,author_id,caption,media_url,created_at").eq("author_id",profileId).order("created_at",{ascending:false}).range(publicProfileOffset,publicProfileOffset+23);
      if(nextError)throw nextError;
      const nextItems=(nextPosts||[]).filter(post=>post.media_url&&(post.media_url.startsWith("https://")||post.media_url.startsWith("http://"))).map(post=>({src:post.media_url,mediaType:/\\.(mp4|webm)(\\?|$)/i.test(post.media_url)?"video":"image",alt:post.caption||"Paylaşım",postId:post.id,authorId:profileId,author:profile.username?"@"+profile.username:name,username:profile.username||"",avatar:profile.avatar_url||"",caption:post.caption||"",createdAt:post.created_at}));
      const grid=document.getElementById("publicProfileGrid");
      if(nextItems.length)grid.querySelector(".empty-card")?.remove();
      const firstIndex=publicMediaItems.length;publicMediaItems.push(...nextItems);
      grid.insertAdjacentHTML("beforeend",nextItems.map((item,index)=>'<button type="button" class="own-profile-tile" data-public-post-index="'+(firstIndex+index)+'">'+(item.mediaType==="video"?'<video src="'+escapeAttr(item.src)+'" muted playsinline preload="none"></video><span class="own-video-mark">▷</span>':'<img src="'+escapeAttr(item.src)+'" alt="'+escapeAttr(item.alt)+'" loading="lazy" decoding="async">')+'</button>').join(""));
      grid.querySelectorAll('[data-public-post-index]').forEach(tile=>{if(!tile.dataset.bound){tile.dataset.bound="1";tile.addEventListener("click",()=>{const index=Number(tile.dataset.publicPostIndex);if(document.querySelector('[data-public-tab="videos"].active')){const reels=publicMediaItems.filter(item=>item.mediaType==="video");const reelIndex=reels.findIndex(item=>item.postId===publicMediaItems[index]?.postId);openDiscoverPostViewer(reels,reelIndex<0?0:reelIndex);}else openDiscoverPostViewer(publicMediaItems,index);});}});
      publicProfileOffset+=(nextPosts||[]).length;
      publicLoadButton.hidden=publicProfileOffset>=(publicPostCount||0)||!(nextPosts||[]).length;
      publicLoadButton.disabled=false;publicLoadButton.textContent="Daha çox yüklə";
    }catch(error){notify("Paylaşımlar yüklənmədi: "+error.message);publicLoadButton.disabled=false;publicLoadButton.textContent="Yenidən yoxla";}
  });
  content.querySelectorAll("[data-public-tab]").forEach(tab=>tab.addEventListener("click",()=>{
    content.querySelectorAll("[data-public-tab]").forEach(item=>item.classList.toggle("active",item===tab));
    const grid=document.getElementById("publicProfileGrid");
    if(tab.dataset.publicTab==="all"){grid.dataset.mode="grid";grid.querySelectorAll(".own-profile-tile").forEach(tile=>tile.hidden=false);}
    else if(tab.dataset.publicTab==="videos"){grid.querySelectorAll(".own-profile-tile").forEach((tile,index)=>tile.hidden=publicMediaItems[index]?.mediaType!=="video");grid.dataset.mode="reels";}
    else {notify(tab.dataset.publicTab==="saved"?"Bu bölmə hazırda mövcud deyil.":"Etiketlənmiş paylaşımlar hələ aktiv deyil.");tab.classList.remove("active");content.querySelector('[data-public-tab="all"]').classList.add("active");}
  }));
  document.getElementById("publicProfileMore")?.addEventListener("click",()=>document.getElementById("publicReport")?.click());
  document.getElementById("publicProfileBack").addEventListener("click",()=>showDiscover());
  content.querySelectorAll("[data-public-follow-list]").forEach(btn=>btn.addEventListener("click",()=>showFollowList(profileId,btn.dataset.publicFollowList)));
  const followButton=document.getElementById("publicFollow");
  if(followButton)followButton.addEventListener("click",async()=>{
    followButton.disabled=true;
    const result=isFollowing?await supabase.from("follows").delete().eq("follower_id",session.user.id).eq("following_id",profileId):await supabase.from("follows").insert({follower_id:session.user.id,following_id:profileId});
    if(result.error)notify("İzləmə əməliyyatı alınmadı: "+result.error.message);else await showPublicProfile(profileId);
  });
  document.getElementById("publicMessage")?.addEventListener("click",()=>openDirectMessage(profileId).catch(error=>notify(error.message)));
  document.getElementById("publicBlock")?.addEventListener("click",async()=>{
    if(!confirm("Bu istifadəçini bloklamaq istəyirsən? O, sənə mesaj yaza bilməyəcək və mövcud söhbət gizlədiləcək."))return;
    const button=document.getElementById("publicBlock");button.disabled=true;
    const {error:blockError}=await supabase.from("user_blocks").insert({blocker_id:session.user.id,blocked_id:profileId});
    if(blockError){notify("İstifadəçi bloklanmadı: "+blockError.message);button.disabled=false;return;}
    await supabase.from("follows").delete().eq("follower_id",session.user.id).eq("following_id",profileId);
    notify("İstifadəçi bloklandı.");await showPublicProfile(profileId);
  });
  document.getElementById("publicUnblock")?.addEventListener("click",async()=>{
    if(!confirm("Bu istifadəçini blokdan çıxarmaq istəyirsən?"))return;
    const button=document.getElementById("publicUnblock");button.disabled=true;
    const {error:unblockError}=await supabase.from("user_blocks").delete().eq("blocker_id",session.user.id).eq("blocked_id",profileId);
    if(unblockError){notify("Blok götürülmədi: "+unblockError.message);button.disabled=false;return;}
    notify("İstifadəçi blokdan çıxarıldı.");await showPublicProfile(profileId);
  });
  document.getElementById("publicReport")?.addEventListener("click",async()=>{
    const categories=["Spam","Təhqir və təqib","Saxta hesab","Dələduzluq","Uyğunsuz məzmun","Digər"];
    const choice=prompt("Şikayət səbəbini seç:\n1. Spam\n2. Təhqir və təqib\n3. Saxta hesab\n4. Dələduzluq\n5. Uyğunsuz məzmun\n6. Digər","1");
    if(choice===null)return;
    const categoryMap={"1":"spam","2":"harassment","3":"fake_account","4":"scam","5":"inappropriate_content","6":"other"};
    const category=categoryMap[choice.trim()];
    if(!category){notify("1-dən 6-ya qədər seçim et.");return;}
    const details=prompt("Əlavə məlumat (istəyə bağlı, maksimum 1000 simvol):")||"";
    if(details.length>1000){notify("Əlavə məlumat 1000 simvoldan çox olmamalıdır.");return;}
    const button=document.getElementById("publicReport");button.disabled=true;
    const {error:reportError}=await supabase.from("user_reports").insert({reporter_id:session.user.id,reported_user_id:profileId,category,details:details.trim()||null});
    button.disabled=false;
    if(reportError)notify("Şikayət göndərilmədi: "+reportError.message);else notify("Şikayətin administratora göndərildi. Təşəkkür edirik.");
  });
  content.querySelectorAll("[data-like]").forEach(button=>button.addEventListener("click",async()=>{
    const {data:{session:activeSession}}=await supabase.auth.getSession();
    if(!activeSession){openAuth("login");return;}
    await togglePostLike(button, supabase, activeSession.user.id);
  }));
  content.querySelectorAll("[data-comments]").forEach(button=>button.addEventListener("click",async()=>{
    const card=button.closest("[data-post-id]");const area=card.querySelector(".comment-area");area.hidden=!area.hidden;if(!area.hidden)await loadPostComments(card.dataset.postId);
  }));
  content.querySelectorAll("[data-comment-form]").forEach(form=>form.addEventListener("submit",async event=>{
    event.preventDefault();const {data:{session:activeSession}}=await supabase.auth.getSession();if(!activeSession){openAuth("login");return;}
    const postId=form.closest("[data-post-id]").dataset.postId;const input=form.elements.comment;const body=input.value.trim();if(!body)return;
    const button=form.querySelector("button");button.disabled=true;const {error}=await supabase.from("comments").insert({post_id:postId,user_id:activeSession.user.id,body});button.disabled=false;
    if(error)notify("Şərh göndərilmədi: "+error.message);else{input.value="";await loadPostComments(postId);}
  }));
}
function openDiscoverPostViewer(items, startIndex = 0) {
  const posts = (items || []).filter(item => item && item.postId && /^https?:\/\//i.test(item.src || ""));
  if (!posts.length) return;
  let current = Math.max(0, Math.min(Number(startIndex) || 0, posts.length - 1));
  document.querySelector(".discover-post-viewer")?.remove();
  const viewer = document.createElement("div");
  viewer.className = "discover-post-viewer";
  viewer.setAttribute("role", "dialog");
  viewer.setAttribute("aria-modal", "true");
  viewer.setAttribute("aria-label", "Paylaşım");
  viewer.innerHTML = '<header class="discover-viewer-header"><button type="button" class="discover-viewer-back" aria-label="Geri">‹</button><strong>Kəşf et</strong><span class="discover-viewer-count"></span></header><main class="discover-viewer-scroll"><article class="discover-viewer-post"><div class="discover-viewer-media-wrap"><div class="discover-image-loading" aria-label="Media yüklənir"></div><img class="discover-viewer-media" alt=""><video class="discover-viewer-video" playsinline loop muted hidden></video><button type="button" class="discover-video-sound" aria-label="Səsi aç" hidden>🔇</button></div><div class="discover-viewer-overlay"><div class="discover-viewer-author"><span class="discover-viewer-avatar"></span><span class="discover-viewer-author-meta"><strong></strong><small></small></span><button type="button" class="discover-viewer-more" aria-label="Daha çox">•••</button></div><div class="discover-viewer-caption"></div><div class="discover-viewer-likes"></div><div class="discover-viewer-actions"><div><button type="button" class="discover-viewer-like" aria-label="Bəyən">♡</button><span class="discover-action-label discover-like-label">Bəyən</span><button type="button" class="discover-viewer-comment" aria-label="Şərh yaz">♧</button><span class="discover-action-label discover-comment-count">Şərh</span><button type="button" class="discover-viewer-share" aria-label="Paylaş">➤</button><span class="discover-action-label">Paylaş</span></div><button type="button" class="discover-viewer-save" aria-label="Yadda saxla">♧</button></div><button type="button" class="discover-viewer-comments-link">Şərhlərə bax</button><div class="discover-comments-backdrop" hidden></div><section class="discover-comments-sheet" aria-label="Şərhlər" hidden><div class="discover-comments-grabber"></div><header class="discover-comments-sheet-head"><strong>Şərhlər</strong><button type="button" class="discover-comments-close" aria-label="Bağla">×</button></header><div class="discover-viewer-comments"></div><form class="discover-viewer-comment-form"><span class="discover-comment-user-avatar">☺</span><input name="comment" maxlength="1000" placeholder="Şərh əlavə et..." required><button type="submit">Paylaş</button></form></section><small class="discover-viewer-date"></small></div></article></main>';
  document.body.appendChild(viewer);
  const scroll=viewer.querySelector(".discover-viewer-scroll");
  const img=viewer.querySelector(".discover-viewer-media");
  const video=viewer.querySelector(".discover-viewer-video");
  const sound=viewer.querySelector(".discover-video-sound");
  const back=viewer.querySelector(".discover-viewer-back");
  const like=viewer.querySelector(".discover-viewer-like");
  const save=viewer.querySelector(".discover-viewer-save");
  const comments=viewer.querySelector(".discover-viewer-comments");
  const commentForm=viewer.querySelector(".discover-viewer-comment-form");
  let activePost=null;
  let renderVersion=0;
  let touchStart=null;
  let commentsOpen=false;
  const close=()=>{viewer.remove();document.removeEventListener("keydown",onKey);};
  const move=direction=>{
    if(commentsOpen||posts.length<2)return;
    const next=(current+direction+posts.length)%posts.length;
    const post=viewer.querySelector(".discover-viewer-post");
    post.classList.remove("swipe-in-up","swipe-in-down");
    post.classList.add(direction>0?"swipe-out-up":"swipe-out-down");
    window.setTimeout(()=>{current=next;render();post.classList.remove("swipe-out-up","swipe-out-down");post.classList.add(direction>0?"swipe-in-up":"swipe-in-down");window.setTimeout(()=>post.classList.remove("swipe-in-up","swipe-in-down"),260);},110);
  };
  const onKey=event=>{if(event.key==="Escape")close();if(event.key==="ArrowUp")move(1);if(event.key==="ArrowDown")move(-1);};
  document.addEventListener("keydown",onKey);
  back.addEventListener("click",close);
  viewer.addEventListener("click",event=>{if(event.target===viewer)close();});
  viewer.addEventListener("touchstart",event=>{
    const t=event.changedTouches?.[0];if(!t)return;
    if(commentsOpen){touchStart=null;return;}
    if(event.target.closest(".discover-comments-sheet,.discover-comments-backdrop,button,input,textarea,select,[contenteditable='true']")){touchStart=null;return;}
    touchStart={x:t.clientX,y:t.clientY};
  },{passive:true});
  viewer.addEventListener("touchend",event=>{
    const t=event.changedTouches?.[0];if(commentsOpen||!t||!touchStart){touchStart=null;return;}
    const dx=t.clientX-touchStart.x,dy=t.clientY-touchStart.y;touchStart=null;
    if(Math.abs(dy)>40&&Math.abs(dy)>Math.abs(dx)*1.05)move(dy<0?1:-1);
  },{passive:true});
  viewer.addEventListener("touchcancel",()=>{touchStart=null;},{passive:true});
  const imageLoader=viewer.querySelector(".discover-image-loading");
  const preloadNearbyImages=()=>{
    [1,-1].forEach(offset=>{
      const item=posts[(current+offset+posts.length)%posts.length];
      if(!item?.src)return;
      if(item.mediaType==="video"){const cached=document.createElement("video");cached.preload="metadata";cached.src=item.src;}
      else{const cached=new Image();cached.decoding="async";cached.src=item.src;}
    });
  };
  img.addEventListener("load",()=>{imageLoader.classList.remove("failed");imageLoader.classList.add("loaded");});
  img.addEventListener("error",()=>{imageLoader.classList.remove("loaded");imageLoader.classList.add("failed");imageLoader.textContent="Şəkil yüklənmədi";});
  video.addEventListener("loadeddata",()=>{imageLoader.classList.remove("failed");imageLoader.classList.add("loaded");});
  video.addEventListener("error",()=>{imageLoader.classList.remove("loaded");imageLoader.classList.add("failed");imageLoader.textContent="Video yüklənmədi";});
  sound.addEventListener("click",()=>{video.muted=!video.muted;sound.textContent=video.muted?"🔇":"🔊";sound.setAttribute("aria-label",video.muted?"Səsi aç":"Səsi bağla");});
  async function refreshEngagement(post,version) {
    const supabase=await supabasePromise;
    const [{count:likeCount},{count:commentCount},{data:{session}}]=await Promise.all([
      supabase.from("likes").select("post_id",{count:"exact",head:true}).eq("post_id",post.postId),
      supabase.from("comments").select("id",{count:"exact",head:true}).eq("post_id",post.postId),
      supabase.auth.getSession()
    ]);
    const [{data:liked},{data:saved}]=session?.user ? await Promise.all([
      supabase.from("likes").select("post_id").eq("post_id",post.postId).eq("user_id",session.user.id).maybeSingle(),
      supabase.from("saved_posts").select("post_id").eq("post_id",post.postId).eq("user_id",session.user.id).maybeSingle()
    ]) : [{data:null},{data:null}];
    if(!viewer.isConnected||version!==renderVersion||activePost?.postId!==post.postId)return;
    like.classList.toggle("liked",!!liked);
    like.textContent=liked?"♥":"♡";
    viewer.querySelector(".discover-viewer-likes").textContent=(likeCount||0)+" bəyənmə";
    viewer.querySelector(".discover-viewer-comments-link").textContent="Bütün "+(commentCount||0)+" şərhə bax";
    viewer.querySelector(".discover-comment-count").textContent=(commentCount||0)+" şərh";
    save.classList.toggle("saved",!!saved);
    save.textContent=saved?"★":"♧";
  }
  async function render() {
    const version=++renderVersion;
    activePost=posts[current];
    const profileAvatar=viewer.querySelector(".discover-viewer-avatar");
    profileAvatar.innerHTML=activePost.avatar?'<img src="'+escapeAttr(activePost.avatar)+'" alt="">':escapeHtml((activePost.author||"B").slice(0,1).toUpperCase());
    viewer.querySelector(".discover-viewer-author-meta strong").textContent=activePost.author;
    viewer.querySelector(".discover-viewer-author-meta small").textContent=activePost.username?"@"+activePost.username:"BAZAR üzvü";
    imageLoader.classList.remove("loaded","failed");imageLoader.textContent="";
    const isVideo=activePost.mediaType==="video";
    img.hidden=isVideo;video.hidden=!isVideo;sound.hidden=!isVideo;
    if(isVideo){img.removeAttribute("src");video.pause();video.muted=true;sound.textContent="🔇";sound.setAttribute("aria-label","Səsi aç");if(video.src!==activePost.src){video.src=activePost.src;video.load();}video.play().catch(()=>{});}
    else{video.pause();video.removeAttribute("src");img.alt=activePost.alt||"Paylaşım";if(img.src!==activePost.src)img.src=activePost.src;if(img.complete&&img.naturalWidth>0)imageLoader.classList.add("loaded");}
    viewer.querySelector(".discover-viewer-count").textContent=(current+1)+" / "+posts.length;
    viewer.querySelector(".discover-viewer-caption").innerHTML="<strong>"+escapeHtml(activePost.author)+"</strong> "+escapeHtml(activePost.caption.replace(/^DEMO • /,""));
    viewer.querySelector(".discover-viewer-date").textContent=new Date(activePost.createdAt).toLocaleDateString("az-AZ");
    closeComments();comments.innerHTML="";
    commentForm.dataset.postId=activePost.postId;
    scroll.scrollTop=0;
    preloadNearbyImages();
    await refreshEngagement(activePost,version);
  }
  like.addEventListener("click",async()=>{
    const supabase=await supabasePromise;
    const {data:{session}}=await supabase.auth.getSession();
    if(!session){openAuth("login");return;}
    like.disabled=true;
    const {data:existing}=await supabase.from("likes").select("post_id").eq("post_id",activePost.postId).eq("user_id",session.user.id).maybeSingle();
    const result=existing?await supabase.from("likes").delete().eq("post_id",activePost.postId).eq("user_id",session.user.id):await supabase.from("likes").insert({post_id:activePost.postId,user_id:session.user.id});
    like.disabled=false;
    if(result.error)notify("Bəyənmə qeydə alınmadı: "+result.error.message);else await refreshEngagement(activePost);
  });
  save.addEventListener("click",async()=>{
    const supabase=await supabasePromise;
    const {data:{session}}=await supabase.auth.getSession();
    if(!session){openAuth("login");return;}
    save.disabled=true;
    const {data:existing}=await supabase.from("saved_posts").select("post_id").eq("post_id",activePost.postId).eq("user_id",session.user.id).maybeSingle();
    const result=existing?await supabase.from("saved_posts").delete().eq("post_id",activePost.postId).eq("user_id",session.user.id):await supabase.from("saved_posts").insert({post_id:activePost.postId,user_id:session.user.id});
    save.disabled=false;
    if(result.error)notify("Yadda saxlamaq olmadı: "+result.error.message);else await refreshEngagement(activePost);
  });
  const commentsSheet=viewer.querySelector(".discover-comments-sheet");
  ["touchstart","touchmove","touchend","touchcancel"].forEach(type=>{
    commentsSheet.addEventListener(type,event=>event.stopPropagation(),{passive:true});
  });
  const commentsBackdrop=viewer.querySelector(".discover-comments-backdrop");
  const closeComments=()=>{commentsOpen=false;touchStart=null;viewer.classList.remove("comments-open");scroll.classList.remove("comments-open");commentsSheet.hidden=true;commentsBackdrop.hidden=true;};
  const openComments=async()=>{commentsOpen=true;touchStart=null;viewer.classList.add("comments-open");scroll.classList.add("comments-open");commentsSheet.hidden=false;commentsBackdrop.hidden=false;comments.id="comments-"+activePost.postId;await loadPostComments(activePost.postId);commentForm.elements.comment.focus();};
  viewer.querySelector(".discover-comments-close").addEventListener("click",closeComments);
  commentsBackdrop.addEventListener("click",closeComments);
  viewer.querySelector(".discover-viewer-comment").addEventListener("click",openComments);
  viewer.querySelector(".discover-viewer-comments-link").addEventListener("click",openComments);
  commentForm.addEventListener("submit",async event=>{
    event.preventDefault();
    const supabase=await supabasePromise;
    const {data:{session}}=await supabase.auth.getSession();
    if(!session){openAuth("login");return;}
    const body=commentForm.elements.comment.value.trim();if(!body)return;
    const button=commentForm.querySelector("button");button.disabled=true;
    const {error}=await supabase.from("comments").insert({post_id:activePost.postId,user_id:session.user.id,body});
    button.disabled=false;
    if(error)notify("Şərh göndərilmədi: "+error.message);else{commentForm.elements.comment.value="";await openComments();await refreshEngagement(activePost);}
  });
  viewer.querySelector(".discover-viewer-share").addEventListener("click",async()=>{
    const url=window.location.origin+window.location.pathname+"?paylasim="+encodeURIComponent(activePost.postId);
    try{await navigator.clipboard.writeText(url);notify("Paylaşım linki kopyalandı.");}catch(_){notify("Paylaşım linki: "+url);}
  });
  render();
}
let discoverPostOffset = 0;
let discoverPostRows = [];
let discoverPhotoItems = [];
let discoverPhotoPostIds = [];
let discoverProfileMap = {};
async function showDiscover(focusPersonId = null, append = false) {
  const supabase = await supabasePromise;
  const content = document.querySelector(".content");
  if (!append) {
    discoverPostOffset = 0;
    discoverPostRows = [];
    discoverProfileMap = {};
    discoverPhotoItems = [];
    discoverPhotoPostIds = [];
  }

  // Load the first post page and featured shops together; fetch only profiles
  // needed for this page instead of re-querying every earlier author on paging.
  const postsPromise = supabase.from("posts")
    .select("id,author_id,caption,media_url,created_at,moderation_status")
    .order("created_at", { ascending: false })
    .range(discoverPostOffset, discoverPostOffset + 59);
  const shopsPromise = append ? Promise.resolve({ data: [], error: null }) : supabase.from("shops")
    .select("id,name,logo_url,description,owner_id")
    .eq("status", "approved").order("created_at", { ascending: false }).limit(12);
  const [postsResult, shopsResult] = await Promise.all([postsPromise, shopsPromise]);
  const { data: pageRows, error } = postsResult;
  const { data: shops, error: shopsError } = shopsResult;
  if (error) { notify("Kəşf paylaşımları yüklənmədi: " + error.message); return; }
  if (shopsError) notify("Mağazalar yüklənmədi: " + shopsError.message);
  discoverPostOffset += (pageRows || []).length;
  discoverPostRows = discoverPostRows.concat(pageRows || []);
  const rows = discoverPostRows;
  const authorIds = [...new Set([...(pageRows || []).map(post => post.author_id), ...(shops || []).map(shop => shop.owner_id)].filter(Boolean))];
  const { data: profiles, error: profileError } = authorIds.length
    ? await supabase.from("profiles").select("id,full_name,username,avatar_url,bio").in("id", authorIds)
    : { data: [], error: null };
  if (profileError) { notify("Profil məlumatları yüklənmədi: " + profileError.message); return; }
  (profiles || []).forEach(profile => { discoverProfileMap[profile.id] = profile; });
  const profileMap = discoverProfileMap;
  const photoPosts = (append ? (pageRows || []) : rows).filter(post => post.media_url && /^https?:\/\//i.test(post.media_url));
  const newPhotoItems = photoPosts.map(post => {
    const profile = profileMap[post.author_id] || {};
    const author = profile.full_name || profile.username || "BAZAR istifadəçisi";
    return {src:post.media_url,mediaType:/\.(mp4|webm)(\?|$)/i.test(post.media_url)?"video":"image",alt:author + " · " + String(post.caption || "").replace(/^DEMO • /,""),postId:post.id,authorId:post.author_id,author,username:profile.username || "",avatar:profile.avatar_url || "",caption:post.caption || "",createdAt:post.created_at};
  });
  if (append) {
    discoverPhotoPostIds = discoverPhotoPostIds.concat(photoPosts.map(post => post.id));
    discoverPhotoItems = discoverPhotoItems.concat(newPhotoItems);
  } else {
    discoverPhotoPostIds = photoPosts.map(post => post.id);
    discoverPhotoItems = newPhotoItems;
  }
  const cards = (append ? (pageRows || []) : rows).map(post => {
    const profile = profileMap[post.author_id] || {};
    const author = profile.username ? "@" + profile.username : (profile.full_name || "BAZAR üzvü");
    const caption = post.caption || "";
    const isDemo = (profile.bio || "").startsWith("DEMO HESAB");
    const tileIndex = (append ? discoverPostRows.length - (pageRows || []).length : 0) + (append ? (pageRows || []).indexOf(post) : rows.indexOf(post));
    const media = post.media_url
      ? (/\.(mp4|webm)(\?|$)/i.test(post.media_url)
        ? '<video src="' + escapeAttr(post.media_url) + '" muted playsinline preload="metadata"></video>'
        : '<img src="' + escapeAttr(post.media_url) + '" alt="' + escapeAttr(caption || "Paylaşım") + '" loading="' + (tileIndex < 6 ? "eager" : "lazy") + '" decoding="async" ' + (tileIndex < 2 ? 'fetchpriority="high"' : '') + '>')
      : '<div class="discover-text-tile"><span>BAZAR</span><strong>' + escapeHtml(caption || "Yeni paylaşım") + '</strong></div>';
    return '<button type="button" class="discover-post-tile" data-discover-post="' + escapeAttr(post.id) + '" data-discover-search="' + escapeAttr((author + " " + caption).toLowerCase()) + '" aria-label="Paylaşımı aç">' +
      media + (isDemo ? '<span class="discover-demo-badge">DEMO</span>' : '') +
      '<span class="discover-post-overlay"><span>♡ ' + escapeHtml(author) + '</span><span>' + escapeHtml(caption.replace(/^DEMO • /, "").slice(0,90)) + '</span></span></button>';
  }).join("");
  if (!append) {
    const storyProfiles = [...new Map(rows.map(post => [post.author_id, profileMap[post.author_id]]).filter(([id, profile]) => profile).slice(0,12)).values()];
    const stories = storyProfiles.map(profile => '<button class="discover-story" type="button" data-discover-profile="' + escapeAttr(profile.id) + '" data-discover-search="' + escapeAttr(((profile.full_name || "") + " " + (profile.username || "")).toLowerCase()) + '"><span class="discover-story-ring"><span class="discover-story-avatar">' +
      (profile.avatar_url ? '<img src="' + escapeAttr(profile.avatar_url) + '" alt="">' : escapeHtml((profile.full_name || "B").slice(0,1))) +
      '</span></span><span>' + escapeHtml(profile.full_name || profile.username || "İstifadəçi") + '</span>' +
      ((profile.bio || "").startsWith("DEMO HESAB") ? '<small>DEMO</small>' : '') + '</button>').join("");
    const storeCards = (shops || []).map(shop => '<button class="discover-store" type="button" data-discover-shop="' + escapeAttr(shop.id) + '" data-discover-search="' + escapeAttr(((shop.name || "") + " " + (shop.description || "")).toLowerCase()) + '">' +
      '<span class="discover-store-logo">' + (shop.logo_url ? '<img src="' + escapeAttr(shop.logo_url) + '" alt="">' : '▦') + '</span>' +
      '<span><strong>' + escapeHtml(shop.name) + '</strong><small>' + escapeHtml((shop.description || "Mağaza").replace(/^DEMO MAĞAZA • /, "").slice(0,54)) + '</small></span>' +
      ((shop.description || "").startsWith("DEMO MAĞAZA") ? '<em>DEMO</em>' : '') + '</button>').join("");
    content.innerHTML = '<div class="discover-page discover-explore"><div class="discover-topbar">' +
      '<label class="discover-search"><span>⌕</span><input id="discoverSearch" type="search" placeholder="Ara" aria-label="Kəşf et axtarışı"></label>' +
      '<button class="discover-bookmark" id="discoverSaved" type="button" aria-label="Yadda saxlanılan paylaşımlar" title="Yadda saxlanılanlar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z"/></svg></button></div>' +
      '<div class="discover-search-results" id="discoverSearchResults" hidden>' +
      '<section class="discover-social-section"><div class="discover-subheading"><strong>İstifadəçilər</strong></div><div class="discover-story-row">' + (stories || '') + '</div></section>' +
      '<section class="discover-social-section"><div class="discover-subheading"><strong>Mağazalar</strong></div><div class="discover-store-row">' + (storeCards || '') + '</div></section></div>' +
      '<div class="discover-post-grid" id="discoverPostGrid">' + (cards || '<div class="empty-card"><h3>Hələ paylaşım yoxdur</h3><p>Yeni paylaşımlar burada görünəcək.</p></div>') + '</div></div>';
    document.getElementById("discoverSaved").addEventListener("click", () => showSavedPosts().catch(error => notify(error.message)));
    let discoverSearchRequest = 0;
    const discoverSearchPostIds = new Set();
    const bindDiscoverResultClicks = () => {
      content.querySelectorAll("[data-discover-profile]:not([data-search-bound])").forEach(button => {
        button.dataset.searchBound = "1";
        button.addEventListener("click", () => showPublicProfile(button.dataset.discoverProfile).catch(error => notify("Profil açıla bilmədi: " + error.message)));
      });
      content.querySelectorAll("[data-discover-shop]:not([data-search-bound])").forEach(button => {
        button.dataset.searchBound = "1";
        button.addEventListener("click", () => {
          const shop = (shops || []).find(item => item.id === button.dataset.discoverShop);
          if (shop?.owner_id) showPublicProfile(shop.owner_id);
          else showMarketShop(button.dataset.discoverShop).catch(error => notify("Mağaza açıla bilmədi: " + error.message));
        });
      });
    };
    bindDiscoverResultClicks();
    let remoteSearchOffset = 0, remoteSearchHasMore = false, remoteSearchLoading = false, remoteSearchTerm = "";
    const renderRemoteSearchPosts = async (posts, requestId) => {
      const knownPostIds = new Set([...discoverPostRows.map(post => post.id), ...discoverSearchPostIds]);
      const remotePosts = (posts || []).filter(post => post.media_url && /^https?:\/\//i.test(post.media_url) && !knownPostIds.has(post.id));
      const authorIds = [...new Set(remotePosts.map(post => post.author_id).filter(Boolean))];
      const profileResult = authorIds.length ? await supabase.from("profiles").select("id,full_name,username,avatar_url").in("id", authorIds) : {data:[],error:null};
      if (requestId !== discoverSearchRequest || !content.querySelector("#discoverSearch")) return;
      if (profileResult.error) console.warn("Discover post author lookup failed:", profileResult.error);
      const profiles = Object.fromEntries((profileResult.data || []).map(profile => [profile.id, profile]));
      const html = remotePosts.map(post => {
        const profile = profiles[post.author_id] || {};
        const author = profile.username ? "@" + profile.username : (profile.full_name || "BAZAR üzvü");
        const caption = post.caption || "";
        const mediaType = /\.(mp4|webm)(\?|$)/i.test(post.media_url) ? "video" : "image";
        discoverPhotoPostIds.push(post.id);
        discoverSearchPostIds.add(post.id);
        discoverPhotoItems.push({src:post.media_url,mediaType,alt:author+" · "+caption,postId:post.id,authorId:post.author_id,author,username:profile.username||"",avatar:profile.avatar_url||"",caption,createdAt:post.created_at});
        return '<button type="button" class="discover-post-tile discover-remote-results" data-bound="1" data-discover-post="'+escapeAttr(post.id)+'" data-discover-search="'+escapeAttr((author+" "+caption).toLowerCase())+'" aria-label="Paylaşımı aç">'+
          (mediaType==="video" ? '<video src="'+escapeAttr(post.media_url)+'" muted playsinline preload="metadata"></video>' : '<img src="'+escapeAttr(post.media_url)+'" alt="'+escapeAttr(caption||"Paylaşım")+'" loading="lazy" decoding="async">')+
          '<span class="discover-post-overlay"><span>♡ '+escapeHtml(author)+'</span><span>'+escapeHtml(caption.slice(0,90))+'</span></span></button>';
      }).join("");
      const grid=content.querySelector(".discover-post-grid");
      if(html) grid?.insertAdjacentHTML("beforeend",html);
      grid?.querySelectorAll(".discover-post-tile[data-discover-post]:not([data-remote-click-bound])").forEach(tile=>{
        tile.dataset.remoteClickBound="1";
        tile.addEventListener("click",()=>{
          const index=discoverPhotoPostIds.indexOf(tile.dataset.discoverPost);
          if(index>=0) openDiscoverPostViewer(discoverPhotoItems,index);
        });
      });
    };
    const loadMoreRemoteSearchPosts = async requestId => {
      if(remoteSearchLoading || !remoteSearchHasMore || requestId!==discoverSearchRequest) return;
      remoteSearchLoading=true;
      const button=content.querySelector("#discoverSearchMore");
      if(button){button.disabled=true;button.textContent="Yüklənir...";}
      try{
        const result=await supabase.from("posts").select("id,author_id,caption,media_url,created_at")
          .ilike("caption","%"+remoteSearchTerm+"%").order("created_at",{ascending:false})
          .range(remoteSearchOffset,remoteSearchOffset+23);
        if(requestId!==discoverSearchRequest || !content.querySelector("#discoverSearch")) return;
        if(result.error) throw result.error;
        const rows=result.data||[];
        remoteSearchOffset+=rows.length;
        remoteSearchHasMore=rows.length===24;
        await renderRemoteSearchPosts(rows,requestId);
        if(button){if(remoteSearchHasMore){button.disabled=false;button.textContent="Daha çox paylaşım";}else button.remove();}
      }catch(error){
        console.warn("Discover more search posts failed:",error);
        if(button){button.disabled=false;button.textContent="Yenidən yoxla";}
        notify("Daha çox paylaşım yüklənmədi. Yenidən yoxla.");
      }finally{remoteSearchLoading=false;}
    };
    document.getElementById("discoverSearch").addEventListener("input", async event => {
      const term = event.target.value.trim().toLowerCase();
      const requestId = ++discoverSearchRequest;
      for (let index = discoverPhotoPostIds.length - 1; index >= 0; index--) {
        if (discoverSearchPostIds.has(discoverPhotoPostIds[index])) {
          discoverPhotoPostIds.splice(index, 1);
          discoverPhotoItems.splice(index, 1);
        }
      }
      discoverSearchPostIds.clear();
      remoteSearchOffset=0; remoteSearchHasMore=false; remoteSearchTerm=""; remoteSearchLoading=false;
      content.querySelector("#discoverSearchMore")?.remove();
      content.querySelectorAll(".discover-post-tile, .discover-story, .discover-store").forEach(tile => {
        tile.hidden = !(tile.dataset.discoverSearch || "").includes(term);
      });
      content.querySelectorAll(".discover-search-empty, .discover-remote-results").forEach(node => node.remove());
      if (term.length >= 2) {
        // Wait briefly so fast typing produces one database search instead of one per keystroke.
        await new Promise(resolve => setTimeout(resolve, 250));
        if (requestId !== discoverSearchRequest || !content.querySelector("#discoverSearch")) return;
        const safeTerm = term.replace(/[^\p{L}\p{N}\s_-]/gu, " ").replace(/\s+/g, " ").trim();
        if (safeTerm.length < 2) return;
        remoteSearchTerm=safeTerm;
        const pattern = "%" + safeTerm + "%";
        const [profileResult, shopResult, postResult] = await Promise.all([
          supabase.from("profiles").select("id,full_name,username,avatar_url,bio")
            .or("full_name.ilike." + pattern + ",username.ilike." + pattern).limit(12),
          supabase.from("shops").select("id,name,logo_url,description,owner_id")
            .eq("status", "approved").or("name.ilike." + pattern + ",description.ilike." + pattern).limit(12),
          supabase.from("posts").select("id,author_id,caption,media_url,created_at")
            .ilike("caption", pattern).order("created_at", { ascending: false }).range(0, 23)
        ]);
        if (requestId !== discoverSearchRequest || !content.querySelector("#discoverSearch")) return;
        if (profileResult.error) console.warn("Discover profile search failed:", profileResult.error);
        if (shopResult.error) console.warn("Discover shop search failed:", shopResult.error);
        if (postResult.error) console.warn("Discover post search failed:", postResult.error);
        const profileResults = (profileResult.data || []).filter(profile =>
          !content.querySelector('[data-discover-profile="' + CSS.escape(profile.id) + '"]'));
        const shopResults = (shopResult.data || []).filter(shop =>
          !content.querySelector('[data-discover-shop="' + CSS.escape(shop.id) + '"]'));
        const profileHtml = profileResults.map(profile =>
          '<button class="discover-story discover-remote-results" type="button" data-discover-profile="' + escapeAttr(profile.id) + '" data-discover-search="' + escapeAttr(((profile.full_name || "") + " " + (profile.username || "")).toLowerCase()) + '"><span class="discover-story-ring"><span class="discover-story-avatar">' +
          (profile.avatar_url ? '<img src="' + escapeAttr(profile.avatar_url) + '" alt="">' : escapeHtml((profile.full_name || profile.username || "B").slice(0,1))) +
          '</span></span><span>' + escapeHtml(profile.full_name || profile.username || "İstifadəçi") + '</span></button>'
        ).join("");
        const shopHtml = shopResults.map(shop =>
          '<button class="discover-store discover-remote-results" type="button" data-discover-shop="' + escapeAttr(shop.id) + '" data-discover-search="' + escapeAttr(((shop.name || "") + " " + (shop.description || "")).toLowerCase()) + '"><span class="discover-store-logo">' +
          (shop.logo_url ? '<img src="' + escapeAttr(shop.logo_url) + '" alt="">' : "▦") +
          '</span><span><strong>' + escapeHtml(shop.name || "Mağaza") + '</strong><small>' + escapeHtml((shop.description || "Mağaza").slice(0,54)) + '</small></span></button>'
        ).join("");
        if (profileHtml || shopHtml) content.querySelector("#discoverSearchResults")?.removeAttribute("hidden");
        if (profileHtml) content.querySelector(".discover-story-row")?.insertAdjacentHTML("beforeend", profileHtml);
        if (shopHtml) content.querySelector(".discover-store-row")?.insertAdjacentHTML("beforeend", shopHtml);
        remoteSearchOffset=(postResult.data||[]).length;
        remoteSearchHasMore=remoteSearchOffset===24;
        await renderRemoteSearchPosts(postResult.data||[],requestId);
        if(remoteSearchHasMore){
          const more=document.createElement("button");
          more.type="button"; more.id="discoverSearchMore"; more.className="text-btn discover-search-more";
          more.textContent="Daha çox paylaşım";
          more.addEventListener("click",()=>loadMoreRemoteSearchPosts(requestId));
          content.querySelector(".discover-post-grid")?.after(more);
        }
        bindDiscoverResultClicks();
      }
      if (term && content.querySelector("#discoverSearchResults")) content.querySelector("#discoverSearchResults").removeAttribute("hidden");
      [[".discover-story-row", ".discover-story"], [".discover-store-row", ".discover-store"], [".discover-post-grid", ".discover-post-tile"]].forEach(([containerSelector, itemSelector]) => {
        const container = content.querySelector(containerSelector);
        if (container && !container.querySelector(itemSelector + ":not([hidden])") && term) {
          const empty = document.createElement("p");
          empty.className = "muted discover-search-empty";
          empty.textContent = "Uyğun nəticə tapılmadı.";
          container.append(empty);
        }
      });
    });
  } else {
    content.querySelector(".discover-load-more")?.remove();
    content.querySelector("#discoverPostGrid")?.insertAdjacentHTML("beforeend", cards);
    const activeSearch = content.querySelector("#discoverSearch")?.value.trim().toLowerCase() || "";
    if (activeSearch) {
      content.querySelectorAll(".discover-post-tile").forEach(tile => {
        tile.hidden = !(tile.dataset.discoverSearch || "").includes(activeSearch);
      });
    }
  }
  content.querySelectorAll(".discover-post-tile:not([data-bound])").forEach(tile => {
    tile.dataset.bound = "1";
    tile.addEventListener("click", () => {
      const postIndex = discoverPhotoPostIds.indexOf(tile.dataset.discoverPost);
      if (postIndex >= 0) openDiscoverPostViewer(discoverPhotoItems, postIndex);
    });
  });
  if (pageRows?.length === 60) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "text-btn discover-load-more";
    more.textContent = "Daha çox paylaşım göstər";
    more.addEventListener("click", async () => {
      more.disabled = true;
      more.textContent = "Yüklənir...";
      await showDiscover(null, true);
    });
    content.querySelector(".discover-page").append(more);
  }
}
function openDiscoverOverlay() {
  const content = document.querySelector(".content");
  if (!content) return;
  const styleId = "bazar-discover-inline-style";
  let style = document.getElementById(styleId);
  if (!style) {
    style = document.createElement("style");
    style.id = styleId;
    style.textContent = ".bazar-discover-root{--bg:#0b0e14;--sf:#1d2027;--tx:#f5f5f5;--mt:#8e939c;--me:#5b5bf0;color-scheme:dark}.bazar-discover-root *{box-sizing:border-box;margin:0}.bazar-discover-root [hidden]{display:none!important}.bazar-discover-root,.bazar-discover-root{min-height:100%;overscroll-behavior:none;-webkit-text-size-adjust:100%}.bazar-discover-root{font-family:-apple-system,\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif;background:var(--bg);color:var(--tx)}.ic svg{stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;display:block}.ic.on svg{fill:currentColor}.bazar-discover-root .app{max-width:1000px;margin:0 auto}.bazar-discover-root .top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:12px;padding:calc(12px + env(safe-area-inset-top)) 14px 12px;background:var(--bg)}.bazar-discover-root .sr{flex:1;display:flex;align-items:center;gap:10px;background:var(--sf);border-radius:30px;padding:0 16px;color:var(--mt)}.bazar-discover-root .sr input{flex:1;min-width:0;border:0;background:none;color:var(--tx);font-size:16px;padding:14px 0;outline:none}.bazar-discover-root .sr input::placeholder{color:var(--mt)}.bazar-discover-root .bm{background:none;border:0;color:var(--tx);cursor:pointer;padding:6px}.bazar-discover-root .bm.act{color:var(--me)}.bazar-discover-root .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:2px;padding-bottom:16px}.bazar-discover-root .tl{position:relative;aspect-ratio:3/4;border:0;padding:0;cursor:pointer;overflow:hidden;background-size:cover;background-position:center;color:#fff}.bazar-discover-root .tl .v{position:absolute;left:10px;bottom:10px;display:flex;align-items:center;gap:6px;font-weight:700;font-size:15px;text-shadow:0 1px 4px rgba(0,0,0,.6)}.bazar-discover-root .tl .sv{position:absolute;right:8px;top:8px;opacity:.95}.empty{grid-column:1/-1;text-align:center;color:var(--mt);padding:60px 20px;font-size:15px}.vw{position:fixed;inset:0;z-index:20;background:#0a0a0a;overflow:hidden;touch-action:none;height:100vh;height:100dvh}.sl{position:absolute;inset:0;display:flex;flex-direction:column;background:#0a0a0a;will-change:transform}.stg{flex:1;position:relative;overflow:hidden;background-size:cover;background-position:center}.stg video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.stg:before{content:\"\";position:absolute;inset:0;background:linear-gradient(rgba(0,0,0,.45),transparent 22%,transparent 55%,rgba(0,0,0,.7));pointer-events:none}.tb{position:absolute;top:calc(10px + env(safe-area-inset-top));left:6px;right:6px;display:flex;justify-content:space-between}.tb button,.act button{background:none;border:0;color:#fff;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px;font:inherit}.act{position:absolute;right:6px;bottom:18px;display:flex;flex-direction:column;align-items:center;gap:10px}.act b{font-size:14px;font-weight:700;text-shadow:0 1px 4px rgba(0,0,0,.6)}.act .lk.on{color:#ff3040}.inf{position:absolute;left:16px;right:86px;bottom:16px;color:#fff;text-shadow:0 1px 4px rgba(0,0,0,.6)}.who{display:flex;align-items:center;gap:12px}.rg{width:56px;height:56px;border-radius:50%;padding:3px;background:linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7);flex:none}.rg i{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:#2c2f38;border:2px solid #000;font-style:normal;font-weight:700;font-size:18px}.who b{display:flex;align-items:center;gap:5px;font-size:17px}.who small{display:block;opacity:.75;font-size:14px}.who .fl{margin-left:6px;border:1.5px solid #fff;background:none;color:#fff;border-radius:12px;padding:8px 16px;font-size:16px;font-weight:600;cursor:pointer}.cap{margin-top:12px;font-size:17px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}.cap.open{white-space:normal}.pg{height:3px;background:rgba(255,255,255,.2)}.pg i{display:block;height:100%;width:0;background:#fff}.cm{margin:10px 14px calc(10px + env(safe-area-inset-bottom));display:flex;background:var(--sf);border-radius:30px}.cm input{flex:1;min-width:0;border:0;background:none;color:var(--tx);font-size:16px;padding:16px 20px;outline:none}.kdiscover-toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#2c2f38;color:#fff;padding:10px 14px;border-radius:12px;font-size:13px;z-index:30}.sl.open .stg{flex:0 0 auto;height:34%;width:min(56%,300px);margin:calc(14px + env(safe-area-inset-top)) auto 14px;border-radius:24px;cursor:pointer}.sl.open .stg:before,.sl.open .tb,.sl.open .act,.sl.open .inf,.sl.open .pg,.sl.open .cm{display:none}.sh{flex:1;min-height:0;display:flex;flex-direction:column;background:#181b1f;border-radius:30px 30px 0 0;animation:up .28s ease}@keyframes up{from{transform:translateY(40%);opacity:.4}}.hd{background:none;border:0;padding:12px 0 8px;cursor:pointer;display:grid;place-items:center}.hd i{width:56px;height:4px;border-radius:2px;background:#6b7078}.lst{flex:1;overflow-y:auto;touch-action:pan-y;padding:4px 14px}.cr{display:flex;gap:12px;padding:12px 0;align-items:flex-start}.ca{width:44px;height:44px;border-radius:50%;flex:none;display:grid;place-items:center;font-weight:700;color:#fff}.ca.rg2{box-shadow:0 0 0 2px #181b1f,0 0 0 4px #e1306c}.cr.sub .ca{width:32px;height:32px;font-size:13px}.cb2{flex:1;min-width:0}.cb2>b{font-size:15px}.cb2>b span{font-weight:400;color:var(--mt);margin-left:6px}.ct{font-size:16px;line-height:1.35;margin-top:2px;word-wrap:break-word}.cb2 img{max-width:160px;border-radius:12px;margin-top:6px;display:block}.cl2 button,.tg{background:none;border:0;color:var(--mt);font-weight:600;font-size:14px;cursor:pointer;padding:6px 0;font-family:inherit}.tg{display:block;margin-top:2px}.hl{background:none;border:0;color:var(--mt);display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;font:inherit;font-weight:600;padding:2px 4px}.hl.lkd{color:#ff3040}.em{display:flex;justify-content:space-around;padding:10px 6px;border-top:1px solid #23262e}.em button{background:none;border:0;font-size:28px;cursor:pointer;padding:2px}.tr{display:flex;align-items:center;gap:10px;padding:4px 14px calc(12px + env(safe-area-inset-bottom))}.tr .ca{background:var(--me)}.tp{flex:1;display:flex;align-items:center;border:1px solid #2f333b;border-radius:30px;padding:0 8px 0 18px}.tp input{flex:1;min-width:0;border:0;background:none;color:var(--tx);font-size:16px;padding:12px 0;outline:none}.tp button{background:none;border:0;color:var(--tx);cursor:pointer;padding:8px;display:grid}.tp .sn{color:var(--me)}.bazar-discover-root button:focus-visible, .vw button:focus-visible,.bazar-discover-root a:focus-visible, .vw a:focus-visible,.bazar-discover-root input:focus-visible, .vw input:focus-visible{outline:2px solid var(--me)}@media(min-width:700px){.bazar-discover-root .grid{grid-template-columns:repeat(4,1fr)}}@media(min-width:1000px){.bazar-discover-root .grid{grid-template-columns:repeat(5,1fr)}}\n\n.bazar-discover-root .nav{display:none!important}.kdiscover-toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#2c2f38;color:#fff;padding:10px 14px;border-radius:12px;font-size:13px;z-index:100002}";
    document.head.appendChild(style);
  }
  content.innerHTML = '<section class="bazar-discover-root app"><div class="top"><label class="sr"><span id="si"></span><input id="q" type="search" placeholder="Axtar" aria-label="Axtar"></label><button class="bm" id="bm" type="button" aria-label="Saxlananlar"></button></div><main class="grid" id="grid"></main></section>';
  const root = content.querySelector(".bazar-discover-root");
  (new Function("root", "\n(function(){\n// Menyu keçidləri: öz səhifə ünvanlarınızı yazın\nvar LINKS={home:\"index.html\",reels:\"#\",msg:\"mesajlar.html\",search:\"kesfet.html\",user:\"#\"};\n// Nümunə məlumat. Real şəkil üçün img:\"şəkil-linki\" yazın, serverdən də gələ bilər.\nvar ITEMS=[];\nvar T=[\"Yeni kolleksiya\",\"Gün batımı\",\"Ev dekoru\",\"Dağ mənzərəsi\",\"Resept\",\"Texnologiya\",\"Moda\",\"Səyahət\",\"Avtomobil\",\"Fitnes\",\"Kafe\",\"Uşaq geyimləri\",\"Ayaqqabı\",\"Aksesuar\",\"Gözəllik\",\"Elektronika\",\"Mebel\",\"Hədiyyə\",\"Bağ və həyət\",\"İdman\",\"Sürpriz endirim\",\"Canlı yayım\",\"Tətil\",\"Xalça\"];\nvar V=[156000,1500000,399000,1900000,936000,9400000,243000,697000,959000,420000,88000,2300000];\nvar U=[\"nece_isleyir\",\"moda.evi\",\"bazarlent\",\"dekor_ideya\",\"yemek.reseptleri\",\"texno_az\"];\nT.forEach(function(t,i){var v=V[i%V.length]+i*1300;ITEMS.push({id:i+1,t:t,v:v,h:(i*47)%360,u:U[i%U.length],likes:Math.round(v/90),cm:107+i*9,rp:174+i*5,sh:3993-i*40,sv:2130+i*11,cap:t+\" haqqında qısa video. Ətraflı məlumat və təkliflər üçün profilə baxın ...\"})});\n// Video üçün: video:\"video-linki.mp4\" yazın. Şəkil üçün: img:\"şəkil-linki\"\nvar P={search:'<circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"M21 21l-4.3-4.3\"/>',bm:'<path d=\"M6 3h12v18l-6-4.5L6 21z\"/>',eye:'<path d=\"M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>',home:'<path d=\"M3 11l9-8 9 8v10h-6v-6H9v6H3z\"/>',reels:'<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"5\"/><path d=\"M10 8.5v7l6-3.5z\"/>',msg:'<path d=\"M22 3L9.2 13.2M22 3l-7 18-5.8-7.8L2 9z\"/>',user:'<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"12\" cy=\"10\" r=\"3.2\"/><path d=\"M5.8 19a8 8 0 0 1 12.4 0\"/>',x:'<path d=\"M6 6l12 12M18 6L6 18\"/>',back:'<path d=\"M15 18l-6-6 6-6\"/>',plus:'<path d=\"M12 4v16M4 12h16\"/>',heart:'<path d=\"M12 21s-8-5.2-8-11a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 5.8-8 11-8 11z\"/>',cmt:'<path d=\"M12 3a9 9 0 1 0 4.5 16.8L21 21l-1.2-4.5A9 9 0 0 0 12 3z\"/>',rep:'<path d=\"M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3\"/>',menu:'<path d=\"M4 9h16M4 15h10\"/>',ok:'<circle cx=\"12\" cy=\"12\" r=\"10\" fill=\"#fff\" stroke=\"none\"/><path d=\"M8 12.5l3 3 5-6\" stroke=\"#0b0e14\" stroke-width=\"2.4\"/>'};\nvar $=function(i){return root.querySelector(\"#\"+i)};\nfunction el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}\nfunction ic(n,sz,on){var s=el(\"span\",\"ic\"+(on?\" on\":\"\"));s.innerHTML='<svg viewBox=\"0 0 24 24\" width=\"'+(sz||22)+'\" height=\"'+(sz||22)+'\">'+P[n]+'</svg>';return s}\nfunction fc(n){if(n>=1e6)return(n/1e6).toFixed(1).replace(\".\",\",\")+\" mln\";if(n>=1e4)return(n/1e3).toFixed(1).replace(\".\",\",\")+\" min\";return String(n).replace(/\\B(?=(\\d{3})+(?!\\d))/g,\".\")}\nfunction fmt(n){if(n>=1e6)return(n/1e6).toFixed(1).replace(\".\",\",\").replace(\",0\",\"\")+\" mln\";if(n>=1e3)return Math.round(n/1e3)+\" min\";return String(n)}\nfunction bg(it){return it.img?\"url(\"+it.img+\")\":\"linear-gradient(160deg,hsl(\"+it.h+\",45%,20%),hsl(\"+(it.h+40)+\",50%,42%) 60%,hsl(\"+(it.h+20)+\",30%,72%))\"}\nvar BASE=[{u:\"nigar.hesenova\",age:\"5 g\",t:\"Çox gözəl çəkilib 😍\",likes:22,ring:1},{u:\"elvin_m\",age:\"5 g\",t:\"Orijinal 😂\",likes:32},{u:\"swapys\",age:\"5 g\",t:\"Çox mükəmməl. Mütəmadi məşq edir yəqin.\",likes:32,replies:[{u:\"bazarlent\",age:\"4 g\",t:\"Təşəkkür edirik!\",likes:3}]},{u:\"zin_05_bri\",age:\"4 g\",t:\"Qiyməti nədir?\",likes:4,replies:[{u:\"bazarlent\",age:\"4 g\",t:\"Profildə yazmışıq.\",likes:1},{u:\"zin_05_bri\",age:\"3 g\",t:\"Sağ olun 🙏\",likes:0}]}];\nvar CL=[\"#8e939c\",\"#833ab4\",\"#f77737\",\"#3797f0\",\"#2ea66b\",\"#c13584\"];\nvar shown=[],saved=[],onlySaved=false;\ntry{saved=JSON.parse(localStorage.getItem(\"kesfet_saved\")||\"[]\")}catch(e){}\nfunction store(){try{localStorage.setItem(\"kesfet_saved\",JSON.stringify(saved))}catch(e){}}\n$(\"si\").appendChild(ic(\"search\",22));\nfunction drawBm(){var b=$(\"bm\");b.textContent=\"\";b.appendChild(ic(\"bm\",26,onlySaved));b.className=\"bm\"+(onlySaved?\" act\":\"\")}\ndrawBm();\n$(\"bm\").onclick=function(){onlySaved=!onlySaved;drawBm();render()};\n$(\"q\").oninput=render;\nfunction render(){\n  var q=$(\"q\").value.trim().toLocaleLowerCase(\"az\"),g=$(\"grid\");g.textContent=\"\";shown=[];var n=0;\n  ITEMS.forEach(function(it){\n    if(q&&it.t.toLocaleLowerCase(\"az\").indexOf(q)<0)return;\n    if(onlySaved&&saved.indexOf(it.id)<0)return;\n    n++;shown.push(it);var b=el(\"button\",\"tl\");b.type=\"button\";b.style.backgroundImage=bg(it);b.setAttribute(\"aria-label\",it.t+\", \"+fmt(it.v)+\" baxış\");\n    var v=el(\"span\",\"v\");v.appendChild(ic(\"eye\",22));v.appendChild(el(\"span\",null,fmt(it.v)));b.appendChild(v);\n    if(saved.indexOf(it.id)>=0){var s=el(\"span\",\"sv\");s.appendChild(ic(\"bm\",20,true));b.appendChild(s)}\n    b.onclick=function(){openV(it)};g.appendChild(b);\n  });\n  if(!n)g.appendChild(el(\"div\",\"empty\",onlySaved?\"Saxlanan yoxdur\":\"Heç nə tapılmadı\"));\n}\nfunction toast(t){var x=el(\"div\",\"kdiscover-toast\",t);document.body.appendChild(x);setTimeout(function(){x.remove()},2500)}\nfunction slide(it,close){\n  var w=el(\"div\",\"sl\");\n  var st=el(\"div\",\"stg\"),vid=null;\n  if(it.video){vid=el(\"video\");vid.src=it.video;vid.muted=true;vid.loop=true;vid.autoplay=true;vid.playsInline=true;st.appendChild(vid);st.onclick=function(e){if(w.classList.contains(\"open\"))return;if(e.target===st||e.target===vid){vid.paused?vid.play():vid.pause()}}}\n  else st.style.backgroundImage=bg(it);\n  function ib(cls,n,label,fn,cnt,sz){var b=el(\"button\",cls);b.type=\"button\";b.setAttribute(\"aria-label\",label);b.appendChild(ic(n,sz||30));var c=null;if(cnt!=null){c=el(\"b\",null,cnt);b.appendChild(c)}b.onclick=fn;b.cnt=c;return b}\n  var tb=el(\"div\",\"tb\");tb.appendChild(ib(\"\",\"back\",\"Geri\",close,null,28));tb.appendChild(ib(\"\",\"plus\",\"Yeni\",function(){toast(\"Paylaşım üçün sayt kodunuzu bağlamaq lazımdır.\")},null,28));\n  var act=el(\"div\",\"act\");\n  var lk=ib(\"lk\",\"heart\",\"Bəyən\",function(){it.liked=!it.liked;it.likes+=it.liked?1:-1;lk.className=it.liked?\"lk on\":\"lk\";lk.firstChild.className=\"ic\"+(it.liked?\" on\":\"\");lk.cnt.textContent=fc(it.likes)},fc(it.likes),34);\n  var cb=ib(\"\",\"cmt\",\"Şərh\",function(){openC()},fc(it.cm),34);\n  var rp=ib(\"\",\"rep\",\"Yenidən paylaş\",function(){toast(\"Yenidən paylaşıldı\")},fc(it.rp),34);\n  var sd=ib(\"\",\"msg\",\"Göndər\",function(){var d={title:it.t,url:location.href};if(navigator.share){navigator.share(d).catch(function(){})}else{try{navigator.clipboard.writeText(d.url);toast(\"Link kopyalandı\")}catch(e){toast(\"Link kopyalanmadı\")}}},fc(it.sh),34);\n  var sv=ib(\"\",\"bm\",\"Saxla\",function(){var i=saved.indexOf(it.id);if(i<0){saved.push(it.id);it.sv++}else{saved.splice(i,1);it.sv--}store();ds();render()},fc(it.sv),34);\n  function ds(){var on=saved.indexOf(it.id)>=0;sv.firstChild.className=\"ic\"+(on?\" on\":\"\");sv.cnt.textContent=fc(it.sv)}ds();\n  if(it.liked){lk.className=\"lk on\";lk.firstChild.className=\"ic on\"}\n  act.appendChild(lk);act.appendChild(cb);act.appendChild(rp);act.appendChild(sd);act.appendChild(sv);act.appendChild(ib(\"\",\"menu\",\"Daha çox\",function(){toast(\"Əlavə seçimlər tezliklə\")},null,30));\n  var inf=el(\"div\",\"inf\"),who=el(\"div\",\"who\"),rg=el(\"div\",\"rg\");rg.appendChild(el(\"i\",null,it.u.charAt(0).toUpperCase()));\n  var nm=el(\"div\"),nb=el(\"b\",null,it.u);nb.appendChild(ic(\"ok\",18));nm.appendChild(nb);nm.appendChild(el(\"small\",null,\"Yeni paylaşım\"));\n  var fl=el(\"button\",\"fl\",it.followed?\"İzlənir\":\"İzlə\");fl.type=\"button\";fl.onclick=function(){it.followed=!it.followed;fl.textContent=it.followed?\"İzlənir\":\"İzlə\"};\n  who.appendChild(rg);who.appendChild(nm);who.appendChild(fl);\n  var cap=el(\"div\",\"cap\",it.cap);cap.onclick=function(){cap.classList.toggle(\"open\")};\n  inf.appendChild(who);inf.appendChild(cap);\n  st.appendChild(tb);st.appendChild(act);st.appendChild(inf);\n  var pg=el(\"div\",\"pg\"),pb=el(\"i\");pg.appendChild(pb);\n  if(vid)vid.ontimeupdate=function(){pb.style.width=(vid.duration?vid.currentTime/vid.duration*100:0)+\"%\"};else pg.hidden=true;\n  var cm=el(\"div\",\"cm\"),ci=el(\"input\");ci.type=\"text\";ci.placeholder=\"Şərh əlavə et...\";ci.setAttribute(\"aria-label\",\"Şərh\");\n  ci.onfocus=function(){ci.blur();openC()};\n  cm.appendChild(ci);\n  w.appendChild(st);w.appendChild(pg);w.appendChild(cm);\n  var sh=null;\n  function closeC(){if(sh){sh.remove();sh=null}w.classList.remove(\"open\")}\n  w.closeC=closeC;st.addEventListener(\"click\",function(e){if(sh&&(e.target===st||e.target.tagName===\"VIDEO\"))closeC()});\n  function openC(){\n    if(sh)return;if(!it.comments)it.comments=JSON.parse(JSON.stringify(BASE));\n    w.classList.add(\"open\");sh=el(\"div\",\"sh\");\n    var hd=el(\"button\",\"hd\");hd.type=\"button\";hd.setAttribute(\"aria-label\",\"Bağla\");hd.appendChild(el(\"i\"));hd.onclick=closeC;\n    var lst=el(\"div\",\"lst\"),ti=el(\"input\"),sn,fi=el(\"input\");\n    ti.type=\"text\";ti.placeholder=\"Söhbətə qoşul...\";ti.setAttribute(\"aria-label\",\"Şərh\");\n    function crow(c,sub){\n      var r=el(\"div\",\"cr\"+(sub?\" sub\":\"\")),av=el(\"div\",\"ca\"+(c.ring?\" rg2\":\"\"),c.u.charAt(0).toUpperCase());av.style.background=CL[c.u.length%CL.length];\n      var bd=el(\"div\",\"cb2\"),nm=el(\"b\",null,c.u);nm.appendChild(el(\"span\",null,c.age));bd.appendChild(nm);\n      if(c.img){var im=el(\"img\");im.src=c.img;im.alt=\"Şəkil\";bd.appendChild(im)}else bd.appendChild(el(\"div\",\"ct\",c.t));\n      var ac=el(\"div\",\"cl2\"),rp=el(\"button\",null,\"Cavab ver\");rp.type=\"button\";rp.onclick=function(){ti.value=\"@\"+c.u+\" \";ti.focus();upd()};ac.appendChild(rp);bd.appendChild(ac);\n      if(c.replies&&c.replies.length){\n        var n=c.replies.length,tg=el(\"button\",\"tg\",\"— \"+n+\" digər cavabı gör\"),box=el(\"div\");tg.type=\"button\";box.hidden=true;\n        c.replies.forEach(function(x){box.appendChild(crow(x,true))});\n        tg.onclick=function(){box.hidden=!box.hidden;tg.textContent=box.hidden?\"— \"+n+\" digər cavabı gör\":\"— Cavabları gizlət\"};\n        bd.appendChild(tg);bd.appendChild(box);\n      }\n      var lk=el(\"button\",\"hl\"+(c.liked?\" lkd\":\"\"));lk.type=\"button\";lk.setAttribute(\"aria-label\",\"Bəyən\");lk.appendChild(ic(\"heart\",24,c.liked));var cn=el(\"b\",null,String(c.likes));lk.appendChild(cn);\n      lk.onclick=function(){c.liked=!c.liked;c.likes+=c.liked?1:-1;cn.textContent=String(c.likes);lk.firstChild.className=\"ic\"+(c.liked?\" on\":\"\");lk.className=\"hl\"+(c.liked?\" lkd\":\"\")};\n      r.appendChild(av);r.appendChild(bd);r.appendChild(lk);return r;\n    }\n    function draw(){lst.textContent=\"\";it.comments.forEach(function(c){lst.appendChild(crow(c))})}\n    function post(c){it.comments.unshift(c);it.cm++;cb.cnt.textContent=fc(it.cm);draw();lst.scrollTop=0}\n    function send(){var t=ti.value.trim();if(!t)return;post({u:\"sən\",age:\"indi\",t:t,likes:0});ti.value=\"\";upd()}\n    function upd(){sn.hidden=!ti.value.trim()}\n    draw();\n    var em=el(\"div\",\"em\");[\"❤️\",\"🙌\",\"🔥\",\"👏\",\"😢\",\"😍\",\"😮\",\"😂\"].forEach(function(e){var b=el(\"button\",null,e);b.type=\"button\";b.onclick=function(){ti.value+=e;upd()};em.appendChild(b)});\n    var tr=el(\"div\",\"tr\"),me=el(\"div\",\"ca\",\"S\"),tp=el(\"div\",\"tp\");\n    fi.type=\"file\";fi.accept=\"image/*\";fi.hidden=true;\n    fi.onchange=function(){var f=fi.files[0];fi.value=\"\";if(!f)return;var fr=new FileReader();fr.onload=function(){post({u:\"sən\",age:\"indi\",img:fr.result,likes:0})};fr.readAsDataURL(f)};\n    var ib2=el(\"button\");ib2.type=\"button\";ib2.setAttribute(\"aria-label\",\"Şəkil əlavə et\");ib2.appendChild(ic(\"image\",26));ib2.onclick=function(){fi.click()};\n    sn=el(\"button\",\"sn\");sn.type=\"button\";sn.hidden=true;sn.setAttribute(\"aria-label\",\"Göndər\");sn.appendChild(ic(\"msg\",26));sn.onclick=send;\n    ti.oninput=upd;ti.onkeydown=function(e){if(e.key===\"Enter\")send()};\n    tp.appendChild(ti);tp.appendChild(ib2);tp.appendChild(sn);tp.appendChild(fi);tr.appendChild(me);tr.appendChild(tp);\n    sh.appendChild(hd);sh.appendChild(lst);sh.appendChild(em);sh.appendChild(tr);w.appendChild(sh);\n  }\n  return w;\n}\nfunction rm(e){var v=e.querySelector(\"video\");if(v)v.pause();e.remove()}\nfunction openV(it){\n  var list=shown.slice(),i=list.indexOf(it);if(i<0){list=[it];i=0}\n  var w=el(\"div\",\"vw\");w.setAttribute(\"role\",\"dialog\");w.setAttribute(\"aria-label\",\"Kəşf et\");\n  function close(){rm(cur);w.remove();document.removeEventListener(\"keydown\",key)}\n  var cur=slide(list[i],close),nb=null,dir=0,busy=false,y0=null,x0=0,dy=0,t0=0,H=0;\n  w.appendChild(cur);document.body.appendChild(w);\n  function settle(go){\n    busy=true;var tr=\"transform .25s ease\";cur.style.transition=tr;if(nb)nb.style.transition=tr;\n    if(go){cur.style.transform=\"translateY(\"+(-dir*H)+\"px)\";nb.style.transform=\"translateY(0)\"}\n    else{cur.style.transform=\"translateY(0)\";if(nb)nb.style.transform=\"translateY(\"+(dir*H)+\"px)\"}\n    setTimeout(function(){\n      if(go){rm(cur);cur=nb;i+=dir}else if(nb)rm(nb);\n      nb=null;dir=0;cur.style.transition=\"\";cur.style.transform=\"\";busy=false;\n    },270);\n  }\n  function step(d){\n    if(busy||!list[i+d])return;H=w.clientHeight;dir=d;nb=slide(list[i+d],close);\n    nb.style.transform=\"translateY(\"+(d*H)+\"px)\";w.appendChild(nb);nb.getBoundingClientRect();settle(true);\n  }\n  function key(e){var op=cur.classList.contains(\"open\");if(e.key===\"Escape\"){op?cur.closeC():close()}else if(op)return;else if(e.key===\"ArrowDown\")step(1);else if(e.key===\"ArrowUp\")step(-1)}\n  document.addEventListener(\"keydown\",key);\n  w.addEventListener(\"touchstart\",function(e){if(busy||cur.classList.contains(\"open\")||e.target.closest(\"input\")){y0=null;return}var t=e.touches[0];y0=t.clientY;x0=t.clientX;dy=0;t0=Date.now();H=w.clientHeight},{passive:true});\n  w.addEventListener(\"touchmove\",function(e){\n    if(y0==null)return;e.preventDefault();var t=e.touches[0];dy=t.clientY-y0;\n    var d=dy<0?1:-1;\n    if(!list[i+d]){dy*=.25}\n    else if(d!==dir){if(nb)rm(nb);dir=d;nb=slide(list[i+d],close);w.appendChild(nb)}\n    cur.style.transform=\"translateY(\"+dy+\"px)\";\n    if(nb&&list[i+dir])nb.style.transform=\"translateY(\"+(dy+dir*H)+\"px)\";\n  },{passive:false});\n  w.addEventListener(\"touchend\",function(){\n    if(y0==null)return;y0=null;\n    if(Math.abs(dy)<6){if(nb){rm(nb);nb=null;dir=0}cur.style.transform=\"\";return}\n    var v=Math.abs(dy)/Math.max(1,Date.now()-t0),go=!!(nb&&list[i+dir]&&(Math.abs(dy)>H*.2||v>.5));\n    settle(go);\n  });\n  w.addEventListener(\"wheel\",function(e){if(cur.classList.contains(\"open\"))return;e.preventDefault();if(busy||Math.abs(e.deltaY)<20)return;step(e.deltaY>0?1:-1)},{passive:false});\n}\nrender();\n})();\n"))(root);
  window.scrollTo({ top: 0, behavior: "auto" });
}
let bazarMessengerFrame = null;
let bazarMessengerOverlay = null;
let bazarMessengerReady = false;
let bazarPendingConversation = null;
function ensureMessengerOverlay() {
  if (bazarMessengerOverlay) return;
  const style = document.createElement("style");
  style.id = "bazar-messenger-overlay-style";
  style.textContent = `
    #bazarMessengerOverlay{position:fixed;inset:0;z-index:99999;background:rgba(7,10,16,.72);display:flex;align-items:stretch;justify-content:center;opacity:0;visibility:hidden;transition:opacity .18s ease,visibility .18s ease}
    #bazarMessengerOverlay.open{opacity:1;visibility:visible}
    #bazarMessengerOverlay .bazar-messenger-frame{width:100%;height:100%;border:0;background:#0b0e14}
    #bazarMessengerOverlay .bazar-messenger-close{position:absolute;z-index:2;top:calc(env(safe-area-inset-top,0px) + 10px);right:calc(env(safe-area-inset-right,0px) + 10px);width:38px;height:38px;border:1px solid #343944;border-radius:50%;background:rgba(22,26,34,.94);color:#fff;font-size:25px;line-height:1;cursor:pointer;box-shadow:0 3px 14px #0008}
    body.bazar-messenger-open{overflow:hidden}
  `;
  document.head.appendChild(style);
  bazarMessengerOverlay = document.createElement("div");
  bazarMessengerOverlay.id = "bazarMessengerOverlay";
  const close = document.createElement("button");
  close.className = "bazar-messenger-close";
  close.type = "button";
  close.setAttribute("aria-label", "BAZAR-a qayıt");
  close.textContent = "×";
  close.addEventListener("click", closeMessengerOverlay);
  bazarMessengerFrame = document.createElement("iframe");
  bazarMessengerFrame.className = "bazar-messenger-frame";
  bazarMessengerFrame.title = "BAZAR mesajlaşma";
  bazarMessengerFrame.allow = "microphone; camera";
  bazarMessengerFrame.src = "messages.html?embed=1";
  bazarMessengerOverlay.append(close, bazarMessengerFrame);
  document.body.appendChild(bazarMessengerOverlay);
}
function openMessengerOverlay(conversationId) {
  ensureMessengerOverlay();
  document.body.classList.add("bazar-messenger-open");
  bazarMessengerOverlay.classList.add("open");
  if (conversationId) bazarPendingConversation = conversationId;
  if (bazarMessengerReady && bazarPendingConversation) {
    bazarMessengerFrame.contentWindow.postMessage({type:"bazar-open-conversation",conversationId:bazarPendingConversation},location.origin);
    bazarPendingConversation = null;
  }
}
function closeMessengerOverlay() {
  if (!bazarMessengerOverlay) return;
  bazarMessengerOverlay.classList.remove("open");
  document.body.classList.remove("bazar-messenger-open");
}
window.addEventListener("message", event => {
  if (event.origin !== location.origin || !event.data) return;
  if (event.data.type === "bazar-messenger-ready") {
    bazarMessengerReady = true;
    if (bazarPendingConversation && bazarMessengerFrame?.contentWindow) {
      bazarMessengerFrame.contentWindow.postMessage({type:"bazar-open-conversation",conversationId:bazarPendingConversation},location.origin);
      bazarPendingConversation = null;
    }
  }
  if (event.data.type === "bazar-messenger-close") closeMessengerOverlay();
});
async function openDirectMessage(otherUserId) {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  if (!otherUserId || otherUserId === session.user.id) return;
  const {data:ownBlock}=await supabase.from("user_blocks").select("blocked_id").eq("blocker_id",session.user.id).eq("blocked_id",otherUserId).maybeSingle();
  if(ownBlock){notify("Bu istifadəçini bloklamısan. Mesaj yazmaq üçün əvvəlcə blokdan çıxar.");return;}
  const [userOne, userTwo] = [session.user.id, otherUserId].sort();
  let { data: conversation, error } = await supabase.from("conversations")
    .select("id").eq("user_one_id", userOne).eq("user_two_id", userTwo).maybeSingle();
  if (error) { notify("Söhbəti açmaq olmadı: " + error.message); return; }
  if (!conversation) {
    const created = await supabase.from("conversations")
      .insert({ user_one_id: userOne, user_two_id: userTwo }).select("id").single();
    if (created.error && created.error.code !== "23505") { notify("Söhbət yaratmaq olmadı: " + created.error.message); return; }
    if (created.data) conversation = created.data;
    else {
      const retry = await supabase.from("conversations").select("id")
        .eq("user_one_id", userOne).eq("user_two_id", userTwo).single();
      if (retry.error) { notify("Söhbəti tapmaq olmadı: " + retry.error.message); return; }
      conversation = retry.data;
    }
  }
  openMessengerOverlay(conversation.id);
}
async function showMessages() {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  openMessengerOverlay();
}
async function showConversation(conversationId) {
  openMessengerOverlay(conversationId);
}


async function showBlockedUsers() {
  const supabase = await supabasePromise;
  const {data:{session}} = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  const content = document.querySelector(".content");
  content.innerHTML = '<div class="profile-page"><div class="section-heading"><div><h2>Bloklanmış istifadəçilər</h2><p class="muted">Blokdan çıxardığın şəxslər yenidən sənə yaza bilər.</p></div><button class="text-btn" id="blockedBack">← Profilim</button></div><div id="blockedUsersList" class="people-grid"><p class="muted">Yüklənir...</p></div></div>';
  document.getElementById("blockedBack").addEventListener("click",showProfile);
  const {data:blocks,error}=await supabase.from("user_blocks").select("blocked_id,created_at").eq("blocker_id",session.user.id).order("created_at",{ascending:false});
  const list=document.getElementById("blockedUsersList");
  if(error){list.textContent="Siyahı yüklənmədi: "+error.message;return;}
  if(!blocks?.length){list.innerHTML='<div class="empty-card"><h3>Bloklanmış istifadəçi yoxdur</h3></div>';return;}
  const {data:people}=await supabase.from("profiles").select("id,full_name,username,avatar_url").in("id",blocks.map(row=>row.blocked_id));
  const map=new Map((people||[]).map(person=>[person.id,person]));
  list.innerHTML=blocks.map(row=>{const person=map.get(row.blocked_id);return '<article class="person-card"><strong>'+escapeHtml(person?.full_name||person?.username||"BAZAR istifadəçisi")+'</strong><small>@'+escapeHtml(person?.username||"istifadəçi")+'</small><button type="button" class="outline-btn" data-unblock-user="'+escapeAttr(row.blocked_id)+'">Blokdan çıxar</button></article>';}).join("");
  list.querySelectorAll("[data-unblock-user]").forEach(button=>button.addEventListener("click",async()=>{if(!confirm("Bu istifadəçini blokdan çıxarmaq istəyirsən?"))return;button.disabled=true;const {error:removeError}=await supabase.from("user_blocks").delete().eq("blocker_id",session.user.id).eq("blocked_id",button.dataset.unblockUser);if(removeError){notify("Blok götürülmədi: "+removeError.message);button.disabled=false;}else{notify("İstifadəçi blokdan çıxarıldı.");await showBlockedUsers();}}));
}

async function showProfile() {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  const user = session.user;
  let { data: profile, error } = await supabase.from("profiles")
    .select("id,full_name,username,avatar_url,bio,role,phone_verified")
    .eq("id", user.id).maybeSingle();
  if (error) { notify("Profil məlumatlarını yükləmək olmadı: " + error.message); return; }
  if (!profile) {
    const { error: insertError } = await supabase.from("profiles").insert({
      id: user.id, full_name: user.user_metadata?.full_name || "", role: "customer"
    });
    if (insertError) { notify("Profil yaratmaq olmadı: " + insertError.message); return; }
    ({ data: profile, error } = await supabase.from("profiles")
      .select("id,full_name,username,avatar_url,bio,role").eq("id", user.id).single());
    if (error) { notify(error.message); return; }
  }
  const [{count:myFollowers},{count:myFollowing},{data:myPosts,error:myPostsError,count:myPostsCount}] = await Promise.all([
    supabase.from("follows").select("follower_id",{count:"exact",head:true}).eq("following_id",user.id),
    supabase.from("follows").select("following_id",{count:"exact",head:true}).eq("follower_id",user.id),
    supabase.from("posts").select("id,author_id,caption,media_url,created_at",{count:"exact"}).eq("author_id",user.id).order("created_at",{ascending:false}).range(0,23)
  ]);
  if(myPostsError) console.warn("Own profile posts failed:",myPostsError);
  const ownPosts=myPosts||[];
  const ownMediaItems=ownPosts.filter(post=>post.media_url&&(post.media_url.startsWith("https://")||post.media_url.startsWith("http://"))).map(post=>{
    const mediaType=/\.(mp4|webm)(\?|$)/i.test(post.media_url)?"video":"image";
    return {src:post.media_url,mediaType,alt:post.caption||"Paylaşım",postId:post.id,authorId:user.id,author:profile.username?"@"+profile.username:(profile.full_name||"BAZAR üzvü"),username:profile.username||"",avatar:profile.avatar_url||"",caption:post.caption||"",createdAt:post.created_at};
  });
  const content = document.querySelector(".content");
  content.innerHTML = `
    <div class="profile-page bazar-own-profile">
      <div class="own-profile-topbar"><button type="button" id="profileCreatePost" aria-label="Yeni paylaşım">＋</button><strong>@${escapeHtml(profile.username || "istifadəçi")}</strong><button type="button" id="profileMenu" aria-label="Profil menyusu">☰</button></div>
      <section class="profile-card own-profile-card">
        <div class="own-profile-main">
          <label class="profile-avatar own-profile-avatar" for="profileAvatarInput">${profile.avatar_url?`<img src="${escapeAttr(profile.avatar_url)}" alt="Profil şəkli" loading="eager" decoding="async" fetchpriority="high">`:(profile.full_name || user.email || "B").trim().charAt(0).toUpperCase()}<input id="profileAvatarInput" type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden></label>
          <div class="profile-summary"><h2>${escapeHtml(profile.full_name || "Adını əlavə et")}</h2><div class="profile-stats own-profile-stats">
            <span><strong>${myPostsCount ?? ownPosts.length}</strong> paylaşım</span>
            <button type="button" class="profile-stat-link" data-own-follow-list="followers"><strong>${myFollowers||0}</strong> izləyici</button>
            <button type="button" class="profile-stat-link" data-own-follow-list="following"><strong>${myFollowing||0}</strong> izlədiklərin</button>
          </div></div>
        </div>
        <div class="own-profile-bio"><strong>@${escapeHtml(profile.username || "istifadəçi")}</strong><p>${escapeHtml(profile.bio || "")}</p>${profile.phone_verified?'<span class="seller-verified-badge">✓ Təsdiqlənmiş hesab</span>':""}</div>
        <div class="own-profile-actions"><button type="button" id="editProfileToggle">Profili redaktə et</button><button type="button" id="shareOwnProfile">Profili paylaş</button><button type="button" id="openBlockedUsers" aria-label="Bloklanmış istifadəçilər">♙</button></div>
        <div class="own-profile-tools"><button type="button" id="openSavedPosts">Yadda saxlanılanlar</button><button type="button" id="openSavedProducts">Seçilmiş məhsullar</button></div>
        <form id="profileForm" class="profile-form own-profile-form" hidden>
          <label>Ad və soyad<input id="profileName" maxlength="80" required value="${escapeAttr(profile.full_name || "")}" placeholder="Ad və soyad"></label>
          <label>İstifadəçi adı<input id="profileUsername" maxlength="30" value="${escapeAttr(profile.username || "")}" placeholder="məs: vuqar123"></label>
          <label>Haqqımda<textarea id="profileBio" maxlength="300" rows="4" placeholder="Özün haqqında qısa məlumat yaz...">${escapeHtml(profile.bio || "")}</textarea></label>
          <label>E-poçt<input value="${escapeAttr(user.email || "")}" disabled></label>
          <section class="phone-verification-card">
            <h3>Telefon təsdiqi</h3>
            <p class="muted">${profile.phone_verified ? "Telefon nömrən təsdiqlənib." : "Satıcı etibar nişanı üçün telefon nömrəni təsdiqlə."}</p>
            <label>Mobil nömrə<input id="profilePhone" type="tel" inputmode="tel" autocomplete="tel" maxlength="16" value="${escapeAttr(user.phone || "")}" placeholder="+994501234567"></label>
            <button class="outline-btn" type="button" id="sendPhoneOtp">${profile.phone_verified ? "Nömrəni dəyiş" : "SMS kodu göndər"}</button>
            <div id="phoneOtpStep" hidden><label>SMS kodu<input id="phoneOtp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6 rəqəmli kod"></label><button class="primary-btn" type="button" id="verifyPhoneOtp">Kodu təsdiqlə</button></div>
            <p id="phoneVerificationMessage" class="profile-message" role="status"></p>
          </section>
          <button class="primary-btn" id="saveProfile" type="submit">Məlumatları yadda saxla</button>
          <p id="profileMessage" class="profile-message" role="status"></p>
        </form>
      </section>
      <nav class="own-profile-tabs" aria-label="Profil paylaşımları"><button type="button" class="active" data-own-tab="all" aria-label="Bütün paylaşımlar">▦</button><button type="button" data-own-tab="videos" aria-label="Videolar">▷</button><button type="button" data-own-tab="saved" aria-label="Yadda saxlanılanlar">♧</button><button type="button" data-own-tab="tagged" aria-label="Qeyd edildiyim paylaşımlar">♙</button></nav>
      <div class="own-profile-grid" id="ownProfileGrid">${ownMediaItems.length?ownMediaItems.map((item,index)=>'<button type="button" class="own-profile-tile" data-own-post-index="'+index+'">'+(item.mediaType==="video"?'<video src="'+escapeAttr(item.src)+'" muted playsinline preload="none"></video>':'<img src="'+escapeAttr(item.src)+'" alt="'+escapeAttr(item.alt)+'" loading="'+(index<3?"eager":"lazy")+'" decoding="async"'+(index<3?' fetchpriority="high"':'')+'>')+(item.mediaType==="video"?'<span class="own-video-mark">▷</span>':"")+'</button>').join(""):'<div class="empty-card"><h3>Hələ paylaşım yoxdur</h3><p>Paylaşdığın şəkil və videolar burada görünəcək.</p></div>'}</div>
      <button type="button" class="profile-load-more" id="ownProfileLoadMore" ${myPostsCount>ownPosts.length?"":"hidden"}>Daha çox yüklə</button>
    </div>`;
  document.getElementById("profileCreatePost").addEventListener("click",()=>showHome());
  document.getElementById("profileMenu").addEventListener("click",()=>document.getElementById("openBlockedUsers")?.click());
  document.getElementById("editProfileToggle").addEventListener("click",()=>{const form=document.getElementById("profileForm");form.hidden=!form.hidden;if(!form.hidden)form.scrollIntoView({behavior:"smooth",block:"start"});});
  document.getElementById("shareOwnProfile").addEventListener("click",async()=>{const url=location.origin+location.pathname+"?profile="+encodeURIComponent(profile.username||user.id);try{if(navigator.share)await navigator.share({title:"BAZAR profili",text:profile.full_name||"BAZAR istifadəçisi",url});else{await navigator.clipboard.writeText(url);notify("Profil linki kopyalandı.");}}catch(error){if(error.name!=="AbortError")notify("Profil linkini paylaşmaq olmadı.");}});
  content.querySelectorAll("[data-own-post-index]").forEach(tile=>{tile.dataset.bound="1";tile.addEventListener("click",()=>{const index=Number(tile.dataset.ownPostIndex);if(document.querySelector('[data-own-tab="videos"].active')){const reels=ownMediaItems.filter(item=>item.mediaType==="video");const reelIndex=reels.findIndex(item=>item.postId===ownMediaItems[index]?.postId);openDiscoverPostViewer(reels,reelIndex<0?0:reelIndex);}else openDiscoverPostViewer(ownMediaItems,index);});});
  let ownProfileOffset=ownPosts.length;
  const ownLoadButton=document.getElementById("ownProfileLoadMore");
  if(ownLoadButton)ownLoadButton.addEventListener("click",async()=>{
    ownLoadButton.disabled=true;ownLoadButton.textContent="Yüklənir...";
    try{
      const {data:nextPosts,error:nextError}=await supabase.from("posts").select("id,author_id,caption,media_url,created_at").eq("author_id",user.id).order("created_at",{ascending:false}).range(ownProfileOffset,ownProfileOffset+23);
      if(nextError)throw nextError;
      const nextItems=(nextPosts||[]).filter(post=>post.media_url&&(post.media_url.startsWith("https://")||post.media_url.startsWith("http://"))).map(post=>({src:post.media_url,mediaType:/\\.(mp4|webm)(\\?|$)/i.test(post.media_url)?"video":"image",alt:post.caption||"Paylaşım",postId:post.id,authorId:user.id,author:profile.username?"@"+profile.username:(profile.full_name||"BAZAR üzvü"),username:profile.username||"",avatar:profile.avatar_url||"",caption:post.caption||"",createdAt:post.created_at}));
      const grid=document.getElementById("ownProfileGrid");
      if(nextItems.length)grid.querySelector(".empty-card")?.remove();
      const firstIndex=ownMediaItems.length;ownMediaItems.push(...nextItems);
      grid.insertAdjacentHTML("beforeend",nextItems.map((item,index)=>'<button type="button" class="own-profile-tile" data-own-post-index="'+(firstIndex+index)+'">'+(item.mediaType==="video"?'<video src="'+escapeAttr(item.src)+'" muted playsinline preload="none"></video><span class="own-video-mark">▷</span>':'<img src="'+escapeAttr(item.src)+'" alt="'+escapeAttr(item.alt)+'" loading="lazy" decoding="async">')+'</button>').join(""));
      grid.querySelectorAll('[data-own-post-index]').forEach(tile=>{if(!tile.dataset.bound){tile.dataset.bound="1";tile.addEventListener("click",()=>{const index=Number(tile.dataset.ownPostIndex);if(document.querySelector('[data-own-tab="videos"].active')){const reels=ownMediaItems.filter(item=>item.mediaType==="video");const reelIndex=reels.findIndex(item=>item.postId===ownMediaItems[index]?.postId);openDiscoverPostViewer(reels,reelIndex<0?0:reelIndex);}else openDiscoverPostViewer(ownMediaItems,index);});}});
      ownProfileOffset+=(nextPosts||[]).length;
      ownLoadButton.hidden=ownProfileOffset>=(myPostsCount||0)||!(nextPosts||[]).length;
      ownLoadButton.disabled=false;ownLoadButton.textContent="Daha çox yüklə";
    }catch(error){notify("Paylaşımlar yüklənmədi: "+error.message);ownLoadButton.disabled=false;ownLoadButton.textContent="Yenidən yoxla";}
  });
  content.querySelectorAll("[data-own-tab]").forEach(tab=>tab.addEventListener("click",()=>{
    content.querySelectorAll("[data-own-tab]").forEach(item=>item.classList.toggle("active",item===tab));
    const grid=document.getElementById("ownProfileGrid");
    if(tab.dataset.ownTab==="all"){grid.dataset.mode="grid";grid.querySelectorAll(".own-profile-tile").forEach(tile=>tile.hidden=false);}
    else if(tab.dataset.ownTab==="videos"){grid.querySelectorAll(".own-profile-tile").forEach((tile,index)=>tile.hidden=ownMediaItems[index]?.mediaType!=="video");grid.dataset.mode="reels";}
    else {notify(tab.dataset.ownTab==="saved"?"Yadda saxlanılanlar düyməsindən aç.":"Etiketlənmiş paylaşımlar bölməsi hələ aktiv deyil.");tab.classList.remove("active");content.querySelector('[data-own-tab="all"]').classList.add("active");}
  }));

  document.getElementById("openSavedPosts").addEventListener("click", () => showSavedPosts().catch(error => notify(error.message)));
  document.getElementById("openSavedProducts").addEventListener("click", () => showSavedProducts().catch(error => notify(error.message)));
  document.getElementById("openBlockedUsers").addEventListener("click", () => showBlockedUsers().catch(error => notify(error.message)));
  content.querySelectorAll("[data-own-follow-list]").forEach(btn=>btn.addEventListener("click",()=>showFollowList(user.id,btn.dataset.ownFollowList)));
  document.getElementById("profileAvatarInput").addEventListener("change", async event => {
    const file=event.target.files?.[0]; if(!file)return;
    const input=event.target; input.disabled=true;
    try {
      const url=await uploadBazarMedia(supabase,user.id,file,"avatars");
      const {error:avatarError}=await supabase.from("profiles").update({avatar_url:url}).eq("id",user.id);
      if(avatarError)throw avatarError;
      notify("Profil şəklin yeniləndi."); await showProfile();
    } catch(error) { notify("Profil şəklini dəyişmək olmadı: "+error.message); input.disabled=false; }
  });
  document.getElementById("sendPhoneOtp").addEventListener("click", async () => {
    const phoneInput=document.getElementById("profilePhone");
    const message=document.getElementById("phoneVerificationMessage");
    const button=document.getElementById("sendPhoneOtp");
    const phone=phoneInput.value.trim().replace(/[\s()-]/g,"");
    if(!/^\+[1-9]\d{7,14}$/.test(phone)){message.textContent="Nömrəni beynəlxalq formatda yaz: +994501234567";return;}
    button.disabled=true;button.textContent="Göndərilir...";message.textContent="";
    const {error:phoneError}=await supabase.auth.updateUser({phone});
    button.disabled=false;button.textContent="SMS kodunu yenidən göndər";
    if(phoneError){message.textContent="SMS göndərilmədi: "+phoneError.message+" (SMS provayderi Supabase-də aktiv olmalıdır).";return;}
    document.getElementById("phoneOtpStep").hidden=false;
    message.textContent="SMS kodu göndərildi. Kodu 6 rəqəmli xanaya daxil et.";
  });
  document.getElementById("verifyPhoneOtp").addEventListener("click", async () => {
    const phone=document.getElementById("profilePhone").value.trim().replace(/[\s()-]/g,"");
    const token=document.getElementById("phoneOtp").value.trim();
    const message=document.getElementById("phoneVerificationMessage");
    const button=document.getElementById("verifyPhoneOtp");
    if(!/^\d{6}$/.test(token)){message.textContent="6 rəqəmli SMS kodunu daxil et.";return;}
    button.disabled=true;button.textContent="Yoxlanılır...";
    const {error:verifyError}=await supabase.auth.verifyOtp({phone,token,type:"phone_change"});
    button.disabled=false;button.textContent="Kodu təsdiqlə";
    if(verifyError){message.textContent="Kod təsdiqlənmədi: "+verifyError.message;return;}
    notify("Telefon nömrən təsdiqləndi.");
    await showProfile();
  });
  document.getElementById("profileForm").addEventListener("submit", async event => {
    event.preventDefault();
    const save = document.getElementById("saveProfile");
    const message = document.getElementById("profileMessage");
    const full_name = document.getElementById("profileName").value.trim();
    const username = document.getElementById("profileUsername").value.trim().toLowerCase().replace(/^@/, "");
    const bio = document.getElementById("profileBio").value.trim();
    if (!full_name) { message.textContent = "Ad və soyad boş qala bilməz."; return; }
    if (username && !/^[a-z0-9_.]{3,30}$/.test(username)) {
      message.textContent = "İstifadəçi adı 3-30 simvol olmalı, yalnız latın hərfləri, rəqəm, nöqtə və _ qəbul edir."; return;
    }
    save.disabled = true; save.textContent = "Yadda saxlanılır..."; message.textContent = "";
    const { error: saveError } = await supabase.from("profiles").update({ full_name, username: username || null, bio: bio || null }).eq("id", user.id);
    save.disabled = false; save.textContent = "Məlumatları yadda saxla";
    if (saveError) message.textContent = saveError.code === "23505" ? "Bu istifadəçi adı artıq götürülüb." : "Yadda saxlamaq olmadı: " + saveError.message;
    else { message.textContent = "Profil məlumatların yadda saxlanıldı."; document.querySelector(".profile-summary h2").textContent = full_name; document.querySelector(".profile-summary p").textContent = "@" + (username || "istifadəçi"); const avatarElement = document.querySelector(".profile-avatar"); if (avatarElement && !avatarElement.querySelector("img")) avatarElement.textContent = full_name.charAt(0).toUpperCase(); }
  });
}
async function submitReviewReport(reviewId, reviewType, reportedUserId, button) {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  if (!reviewId || !reportedUserId || reportedUserId === session.user.id) return;
  const marker = "Rəy şikayəti [" + reviewType + " rəyi ID: " + reviewId + "]";
  const reason = (prompt("Bu rəyə niyə şikayət edirsən? (Maksimum 700 simvol)") || "").trim();
  if (!reason) return;
  if (reason.length > 700) { notify("Şikayət səbəbi 700 simvoldan çox olmamalıdır."); return; }
  button.disabled = true;
  const { data: existing, error: lookupError } = await supabase.from("user_reports").select("id").eq("reporter_id", session.user.id).like("details", marker + "%").limit(1);
  if (lookupError) { button.disabled = false; notify("Əvvəlki şikayət yoxlanmadı: " + lookupError.message); return; }
  if (existing?.length) { button.disabled = false; notify("Bu rəy barədə artıq şikayət göndərmisən."); return; }
  const { error } = await supabase.from("user_reports").insert({
    reporter_id: session.user.id,
    reported_user_id: reportedUserId,
    category: "inappropriate_content",
    details: marker + ". Səbəb: " + reason,
    target_type: reviewType === "Satıcı" ? "shop_review" : "product_review",
    target_id: reviewId
  });
  button.disabled = false;
  if (error) notify("Rəy şikayəti göndərilmədi: " + error.message);
  else { button.textContent = "Şikayət göndərildi"; button.disabled = true; notify("Rəy şikayəti administratora göndərildi."); }
}

function bindReviewReportButtons(root) {
  root.querySelectorAll("[data-review-report]").forEach(button => button.addEventListener("click", () => {
    submitReviewReport(button.dataset.reviewId, button.dataset.reviewType, button.dataset.reportedUser, button).catch(error => notify(error.message));
  }));
}

async function showProductReviews(productId, productName) {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  const content = document.querySelector(".content");
  content.innerHTML = '<div class="profile-page"><div class="section-heading"><div><h2>Məhsul rəyləri</h2><p class="muted">' + escapeHtml(productName || "Məhsul") + '</p></div><button class="text-btn" id="reviewsBack">← Məhsullara qayıt</button></div><div id="productReviewsContent"><p class="muted">Rəylər yüklənir...</p></div></div>';
  document.getElementById("reviewsBack").addEventListener("click", () => showMarket().catch(error => notify(error.message)));
  const target = document.getElementById("productReviewsContent");
  const { data: reviews, error } = await supabase.from("product_reviews").select("id,user_id,rating,comment,created_at,moderation_status").eq("moderation_status","visible").eq("product_id", productId).order("created_at", { ascending: false }).limit(100);
  if (error) { target.textContent = "Rəyləri yükləmək olmadı: " + error.message; return; }
  const userIds = [...new Set((reviews || []).map(review => review.user_id))];
  let profiles = {};
  if (userIds.length) {
    const { data } = await supabase.from("profiles").select("id,full_name,username").in("id", userIds);
    profiles = Object.fromEntries((data || []).map(profile => [profile.id, profile]));
  }
  const average = reviews?.length ? (reviews.reduce((sum, review) => sum + Number(review.rating), 0) / reviews.length).toFixed(1) : "—";
  const ownReview = session ? (reviews || []).find(review => review.user_id === session.user.id) : null;
  let canReview = false;
  if (session) {
    const { data: completedOrder } = await supabase.from("orders").select("id").eq("buyer_id", session.user.id).eq("product_id", productId).eq("status", "completed").limit(1);
    canReview = !!completedOrder?.length;
  }
  const reviewCards = (reviews || []).map(review => {
    const profile = profiles[review.user_id] || {};
    const name = profile.full_name || (profile.username ? "@" + profile.username : "BAZAR istifadəçisi");
    return '<article class="verified-review-card"><div class="verified-review-heading"><strong>' + escapeHtml(name) + '</strong><span class="verified-purchase-badge">✓ Təsdiqlənmiş alış</span></div><div class="verified-review-rating">' + "★".repeat(Number(review.rating)) + "☆".repeat(5 - Number(review.rating)) + '</div>' + (review.comment ? '<p>' + escapeHtml(review.comment) + '</p>' : '') + '<small class="muted">' + new Date(review.created_at).toLocaleDateString("az-AZ") + '</small>' + (session && session.user.id !== review.user_id ? '<button type="button" class="text-btn review-report-btn" data-review-report data-review-id="' + escapeAttr(review.id) + '" data-review-type="Məhsul" data-reported-user="' + escapeAttr(review.user_id) + '">Rəyi şikayət et</button>' : '') + '</article>';
  }).join("");
  const form = canReview
    ? '<form id="productReviewForm" class="profile-form"><h3>' + (ownReview ? 'Rəyini yenilə' : 'Məhsulu qiymətləndir') + '</h3><label>Qiymət<select id="reviewRating" required><option value="5">★★★★★ — Əla</option><option value="4">★★★★☆ — Yaxşı</option><option value="3">★★★☆☆ — Orta</option><option value="2">★★☆☆☆ — Zəif</option><option value="1">★☆☆☆☆ — Pis</option></select></label><label>Rəyin<textarea id="reviewComment" rows="3" maxlength="1000" placeholder="Məhsul haqqında fikrini yaz...">' + escapeHtml(ownReview?.comment || "") + '</textarea></label><button class="primary-btn" type="submit">' + (ownReview ? 'Rəyi yenilə' : 'Rəy göndər') + '</button></form>'
    : '<p class="muted">' + (session ? 'Rəy yazmaq üçün sifarişin tamamlanmış olmalıdır.' : 'Rəy yazmaq üçün hesabına daxil ol.') + '</p>';
  target.innerHTML = '<div class="empty-card"><strong>★ ' + average + ' / 5</strong><p class="muted">' + (reviews?.length || 0) + ' rəy</p></div>' + (reviewCards || '<div class="empty-card"><p>Bu məhsula hələ rəy yazılmayıb.</p></div>') + form;
  bindReviewReportButtons(target);
  if (canReview) {
    const rating = document.getElementById("reviewRating");
    if (ownReview) rating.value = String(ownReview.rating);
    document.getElementById("productReviewForm").addEventListener("submit", async event => {
      event.preventDefault();
      const button = event.currentTarget.querySelector("button[type=submit]");
      const payload = { product_id: productId, user_id: session.user.id, rating: Number(rating.value), comment: document.getElementById("reviewComment").value.trim() };
      button.disabled = true; button.textContent = "Göndərilir...";
      const result = ownReview
        ? await supabase.from("product_reviews").update({ rating: payload.rating, comment: payload.comment }).eq("id", ownReview.id).eq("user_id", session.user.id)
        : await supabase.from("product_reviews").insert(payload);
      if (result.error) { button.disabled = false; button.textContent = ownReview ? "Rəyi yenilə" : "Rəy göndər"; notify("Rəy yadda saxlanmadı: " + result.error.message); return; }
      notify("Rəyin yadda saxlanıldı.");
      await showProductReviews(productId, productName);
    });
  }
}

async function showSavedProducts() {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  const content = document.querySelector(".content");
  content.innerHTML = '<div class="profile-page"><div class="section-heading"><div><h2>Seçilmiş məhsullar</h2><p class="muted">Sonra almaq üçün saxladığın məhsullar</p></div><button class="text-btn" id="savedProductsBack">← Profilim</button></div><div id="savedProductsList"><p class="muted">Yüklənir...</p></div></div>';
  document.getElementById("savedProductsBack").addEventListener("click", () => showProfile().catch(error => notify(error.message)));
  const target = document.getElementById("savedProductsList");
  const { data: saved, error } = await supabase.from("saved_products").select("product_id,created_at").eq("user_id", session.user.id).order("created_at", { ascending: false }).limit(100);
  if (error) { target.textContent = "Seçilmiş məhsullar yüklənmədi: " + error.message; return; }
  if (!saved?.length) { target.innerHTML = '<div class="empty-card"><h3>Hələ məhsul saxlamamısan</h3><p>BAZAR bazarında ♡ Saxla düyməsi ilə məhsulları bu siyahıya əlavə edə bilərsən.</p></div>'; return; }
  const ids = saved.map(row => row.product_id);
  const { data: products, error: productsError } = await supabase.from("products").select("id,name,price,stock,image_url,category,shops(name)").in("id", ids).eq("status", "approved");
  if (productsError) { target.textContent = "Məhsullar yüklənmədi: " + productsError.message; return; }
  const map = new Map((products || []).map(product => [product.id, product]));
  const ordered = ids.map(id => map.get(id)).filter(Boolean);
  if (!ordered.length) { target.innerHTML = '<div class="empty-card"><h3>Siyahı boşdur</h3><p>Saxlanılmış məhsullar artıq satışda olmaya bilər.</p></div>'; return; }
  target.innerHTML = '<div class="market-grid">' + ordered.map(product => {
    const imageUrl = /^https?:\/\//i.test(product.image_url || "") ? product.image_url : "";
    const image = imageUrl ? '<img class="market-product-image" src="' + escapeAttr(imageUrl) + '" alt="' + escapeAttr(product.name) + '" loading="lazy">' : '<div class="market-product-placeholder">BAZAR<span>.</span></div>';
    const outOfStock = product.stock !== null && Number(product.stock) <= 0;
     return '<article class="market-product" data-saved-product="' + escapeAttr(product.id) + '">' + image + '<div class="market-product-info">' + (product.category ? '<small class="market-category">' + escapeHtml(product.category) + '</small>' : '') + '<h3>' + escapeHtml(product.name) + '</h3><strong class="market-price">' + Number(product.price).toFixed(2) + ' AZN</strong><p class="market-shop">' + escapeHtml(product.shops?.name || "BAZAR mağazası") + '</p>' + (product.stock === null ? '<p class="stock-label muted">Stok izlənmir</p>' : product.stock === 0 ? '<p class="stock-label stock-empty">Stokda yoxdur</p>' : '<p class="stock-label">Stokda: ' + Number(product.stock) + ' ədəd</p>') + '<button class="outline-btn" data-remove-saved-product="' + escapeAttr(product.id) + '">★ Saxlanılıb — çıxart</button><button class="market-cart-add" data-saved-cart="' + escapeAttr(product.id) + '" ' + (outOfStock ? 'disabled' : '') + '>Səbətə əlavə et</button></div></article>';
  }).join("") + '</div>';
  target.querySelectorAll("[data-remove-saved-product]").forEach(button => button.addEventListener("click", async () => {
    button.disabled = true;
    const { error: removeError } = await supabase.from("saved_products").delete().eq("user_id", session.user.id).eq("product_id", button.dataset.removeSavedProduct);
    if (removeError) { button.disabled = false; notify("Siyahıdan çıxarmaq olmadı: " + removeError.message); return; }
    button.closest("[data-saved-product]").remove();
    if (!target.querySelector("[data-saved-product]")) target.innerHTML = '<div class="empty-card"><h3>Seçilmiş məhsullar boşdur</h3><p>BAZAR bazarından yenidən məhsul əlavə edə bilərsən.</p></div>';
  }));
  target.querySelectorAll("[data-saved-cart]").forEach(button => button.addEventListener("click", async () => { button.disabled = true; await addToCart(button.dataset.savedCart); button.disabled = false; }));
}
async function showSavedPosts() {
  const supabase = await supabasePromise;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { openAuth("login"); return; }
  const content = document.querySelector(".content");
  content.innerHTML = '<div class="profile-page"><div class="section-heading"><div><h2>Yadda saxlanılanlar</h2><p class="muted">Sonra baxmaq üçün saxladığın paylaşımlar</p></div><button class="text-btn" id="savedBack">← Profilim</button></div><div id="savedPostsList"><p class="muted">Yüklənir...</p></div></div>';
  document.getElementById("savedBack").addEventListener("click", () => showProfile().catch(error => notify(error.message)));
  const target = document.getElementById("savedPostsList");
  const { data: saved, error } = await supabase.from("saved_posts").select("post_id,created_at").eq("user_id", session.user.id).order("created_at", { ascending: false }).limit(100);
  if (error) { target.textContent = "Yadda saxlanılanları yükləmək olmadı: " + error.message; return; }
  if (!saved?.length) { target.innerHTML = '<div class="empty-card"><h3>Hələ heç nə saxlamamısan</h3><p>Lentdəki ☆ Yadda saxla düyməsi ilə paylaşımı bura əlavə edə bilərsən.</p></div>'; return; }
  const postIds = saved.map(row => row.post_id);
  const { data: posts, error: postsError } = await supabase.from("posts").select("id,author_id,caption,media_url,created_at").in("id", postIds);
  if (postsError) { target.textContent = "Paylaşımları yükləmək olmadı: " + postsError.message; return; }
  const postMap = new Map((posts || []).map(post => [post.id, post]));
  const ordered = postIds.map(id => postMap.get(id)).filter(Boolean);
  const authorIds = [...new Set(ordered.map(post => post.author_id))];
  const { data: profiles } = authorIds.length ? await supabase.from("profiles").select("id,full_name,username").in("id", authorIds) : { data: [] };
  const profileMap = Object.fromEntries((profiles || []).map(profile => [profile.id, profile]));
  target.innerHTML = ordered.map(post => {
    const author = profileMap[post.author_id] || {};
    const media = post.media_url ? (/\.(mp4|webm)(\?|$)/i.test(post.media_url) ? '<video class="post-media" src="' + escapeAttr(post.media_url) + '" controls playsinline></video>' : '<img class="post-media" src="' + escapeAttr(post.media_url) + '" alt="Paylaşım şəkli" loading="lazy">') : "";
    return '<article class="post-card live-post" data-saved-post="' + escapeAttr(post.id) + '"><div class="post-head"><div class="avatar">' + escapeHtml((author.full_name || "B").trim().charAt(0).toUpperCase()) + '</div><div><strong>' + escapeHtml(author.full_name || "BAZAR istifadəçisi") + '</strong><small>' + new Date(post.created_at).toLocaleString("az-AZ") + '</small></div></div>' + (post.caption ? '<p class="post-copy live-caption">' + escapeHtml(post.caption) + '</p>' : '') + media + '<div class="post-actions"><button class="save-post-btn saved" data-unsave-post="' + escapeAttr(post.id) + '">★ Saxlanılıb — çıxart</button></div></article>';
  }).join("");
  target.querySelectorAll("[data-unsave-post]").forEach(button => button.addEventListener("click", async () => {
    button.disabled = true;
    const { error: removeError } = await supabase.from("saved_posts").delete().eq("user_id", session.user.id).eq("post_id", button.dataset.unsavePost);
    if (removeError) { button.disabled = false; notify("Silmək olmadı: " + removeError.message); return; }
    button.closest("[data-saved-post]").remove();
    if (!target.querySelector("[data-saved-post]")) target.innerHTML = '<div class="empty-card"><h3>Yadda saxlanılanlar boşdur</h3><p>Lentdən istədiyin paylaşımları yenidən əlavə edə bilərsən.</p></div>';
  }));
}
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch])); }
function escapeAttr(value) { return escapeHtml(value); }

let homeContentTemplate = document.querySelector(".content")?.innerHTML || "";
let activeView = "feed";
function updateNavigationState(view) {
  activeView = view;
  document.querySelectorAll(".bottom-nav-item[data-view], .side-link[data-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.view === view);
  });
}
function showHome() {
  const content = document.querySelector(".content");
  if (!content) return;
  content.innerHTML = homeContentTemplate;
  updateNavigationState("feed");
  bindHomeActions();
  renderSocialFeed().catch(error => notify("Lent yüklənmədi: " + error.message));
  renderHomeHighlights();
  window.scrollTo({ top: 0, behavior: "auto" });
}
document.addEventListener("click", event => {
  const item = event.target.closest("[data-view]");
  if (!item) return;
  event.preventDefault();
  const view = item.dataset.view;
  updateNavigationState(view);
  if (view === "feed") { showHome(); return; }
  if (view === "profile") { showProfile().catch(error => notify(error.message)); return; }
  if (view === "saved") { showSavedPosts().catch(error => notify(error.message)); return; }
  if (view === "discover") { openDiscoverOverlay(); return; }
  if (view === "sell") { showSellerCabinet().catch(error => notify(error.message)); return; }
  if (view === "admin") { showAdminPanel().catch(error => notify(error.message)); return; }
  if (view === "messages") { showMessages().catch(error => notify(error.message)); return; }
  if (view === "notifications") { showNotifications().catch(error => notify(error.message)); return; }
  if (view === "market") { showMarket().catch(error => notify(error.message)); return; }
  if (view === "orders") { showOrders().catch(error => notify(error.message)); return; }
  if (view === "cart") { showCart().catch(error => notify(error.message)); return; }
  notify("Bu bölmə hazırda aktiv deyil.");
});;
document.getElementById("messagesBell").addEventListener("click", () => showMessages().catch(error=>notify(error.message)));
document.getElementById("notificationsBell").addEventListener("click", () => showNotifications().catch(error=>notify(error.message)));
document.getElementById("mobileShareButton").addEventListener("click", () => showCreatePost().catch(error=>notify(error.message)));
document.getElementById("loginButton").addEventListener("click", async () => {
  const supabase = await supabasePromise;
  const { data } = await supabase.auth.getSession();
  if (data.session) {
    const { error } = await supabase.auth.signOut();
    if (error) notify(error.message);
    else {
      // Clear any previously rendered private account content from the page.
      window.location.reload();
    }
  } else openAuth("login");
});
const openSellerEntry = async () => {
  const supabase = await supabasePromise;
  const { data, error } = await supabase.auth.getSession();
  if (error) { notify("Hesab məlumatını yoxlamaq olmadı: " + error.message); return; }
  if (!data.session) openAuth("signup");
  else showSellerCabinet().catch(error => notify(error.message));
};
function bindHomeActions() {
  document.getElementById("shareButton")?.addEventListener("click", () => showCreatePost().catch(error => notify(error.message)));
  document.getElementById("refreshButton")?.addEventListener("click", () => renderSocialFeed().then(()=>notify("Lent yeniləndi.")));
  document.querySelectorAll("#storeButton, #storeButtonSidebar").forEach(button => {
    button.addEventListener("click", openSellerEntry);
  });
}
bindHomeActions();


document.getElementById("searchInput").addEventListener("keydown", async event => {
  if (event.key !== "Enter") return;
  const term = event.target.value.trim();
  if (!term) return;
  try {
    await showMarket();
    const marketSearch = document.getElementById("marketSearch");
    if (marketSearch) {
      marketSearch.value = term;
      marketSearch.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector(".content").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } catch (error) {
    notify("Axtarış alınmadı: " + error.message);
  }
});
supabasePromise.then(supabase => {
  renderSocialFeed().catch(error => {
    console.error("Home feed startup failed:", error);
    const feed = document.getElementById("feed");
    if (feed) {
      feed.innerHTML = '<div class="empty-card"><p>Paylaşımları yükləmək mümkün olmadı. İnternet bağlantısını yoxla.</p><button type="button" class="outline-btn" id="feedStartupRetry">Yenidən yoxla</button></div>';
      feed.querySelector("#feedStartupRetry")?.addEventListener("click", () => {
        renderSocialFeed().catch(retryError => {
          console.error("Home feed retry failed:", retryError);
          notify("Lent yüklənmədi: " + retryError.message);
        });
      });
    }
  });
  renderHomeHighlights();
  // INITIAL_SESSION supplies the restored session. Avoid a second concurrent
  // getSession() during startup, which can contend with the auth refresh lock.
  supabase.auth.onAuthStateChange((event, session) => {
    // Defer Supabase calls until the auth callback has returned to avoid holding
    // the client's internal auth lock while profile/realtime requests run.
    setTimeout(() => {
      Promise.resolve(setupMessageRealtime(session)).catch(error => console.warn("Message realtime setup failed:", error));
      Promise.resolve(setupNotificationRealtime(session)).catch(error => console.warn("Notification realtime setup failed:", error));
      refreshAuthUI(session).catch(error => console.warn("Account UI refresh failed:", error));
      Promise.resolve(updateCartBadge()).catch(error => console.warn("Cart badge refresh failed:", error));
      // Email-confirmation signups may receive their first session only after
      // the user opens the confirmation link; create the profile at that point.
      if (event === "SIGNED_IN" && session?.user) {
        syncProfile(session.user).catch(error => notify("Profil yaradılmadı: " + error.message));
      }
      if (event === "PASSWORD_RECOVERY" || (event === "INITIAL_SESSION" && openedFromRecoveryLink && session)) {
        openAuth("recovery");
      }
    }, 0);
  });
}).catch(error => {
  console.error("BAZAR Supabase client initialization failed:", error);
  notify("Hesab xidməti açıla bilmədi: " + (error?.message || String(error)));
});
