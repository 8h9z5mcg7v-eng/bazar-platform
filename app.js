const toast = document.getElementById("toast");
let toastTimer;
function notify(message){toast.textContent=message;toast.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove("show"),2400)}
document.querySelectorAll("[data-view]").forEach(item=>item.addEventListener("click",event=>{event.preventDefault();const view=item.dataset.view;const labels={feed:"Ana səhifə",discover:"Kəşf et",market:"Mağazalar",saved:"Yadda saxlanılanlar",sell:"Satışa başla",profile:"Profilim"};notify((labels[view]||"Bölmə")+" — növbəti mərhələdə aktivləşdiriləcək.")}));
document.getElementById("loginButton").addEventListener("click",()=>notify("Qeydiyyat və giriş sistemi növbəti mərhələdə qoşulacaq."));
document.getElementById("shareButton").addEventListener("click",()=>notify("Paylaşım yaratmaq üçün hesabına daxil olmalısan."));
document.getElementById("storeButton").addEventListener("click",()=>notify("Mağaza yaratmaq funksiyası hazırlanır."));
document.getElementById("refreshButton").addEventListener("click",()=>notify("Lent yeniləndi."));
document.querySelectorAll(".like-btn").forEach(button=>button.addEventListener("click",()=>{button.classList.toggle("liked");button.firstChild.textContent=button.classList.contains("liked")?"♥ ":"♡ ";notify(button.classList.contains("liked")?"Paylaşımı bəyəndin":"Bəyənmə geri götürüldü")}));
document.querySelectorAll(".save-btn").forEach(button=>button.addEventListener("click",()=>notify("Yadda saxlanılanlar hesab sistemi qoşulduqdan sonra işləyəcək.")));
document.getElementById("searchInput").addEventListener("keydown",event=>{if(event.key==="Enter"&&event.target.value.trim())notify("Axtarış sistemi növbəti mərhələdə qoşulacaq.")});