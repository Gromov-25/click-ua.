// Бэкенд игры. Node 18+, без зависимостей. Рядом положи index.html (игру).
// Переменные: BOT_TOKEN, ADMIN_ID (твой Telegram ID), PUBLIC_URL (https://твой-домен), PORT, DATA_DIR (папка для data.json)
const http=require("http"),fs=require("fs"),path=require("path"),crypto=require("crypto");
const TOKEN=process.env.BOT_TOKEN||"",ADMIN=String(process.env.ADMIN_ID||""),PUB=process.env.PUBLIC_URL,PORT=process.env.PORT||3000;
const FILE=path.join(process.env.DATA_DIR||__dirname,"data.json"),API="https://api.telegram.org/bot"+TOKEN;
const WS=crypto.createHash("sha256").update(TOKEN).digest("hex").slice(0,32);
let DB={},dirty=0;try{DB=JSON.parse(fs.readFileSync(FILE,"utf8"))}catch(e){}
setInterval(()=>{if(dirty){dirty=0;fs.writeFile(FILE,JSON.stringify(DB),()=>{})}},3000);
const DEF={bot:{s:50,u:30,n:"Авто-тап бот"},x2:{s:25,u:15,n:"x2 на 1 час"},skin:{s:100,u:60,n:"Эксклюзивный скин"},refill:{s:15,u:10,n:"Полная энергия"}};
const price=k=>{const p=(DB["cfg/prices"]||{})[k];return +(p&&p.s)||DEF[k].s};
const tg=(m,b)=>fetch(API+"/"+m,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}).then(r=>r.json());
function auth(init){try{const p=new URLSearchParams(init),h=p.get("hash");p.delete("hash");const chk=[...p].map(([k,v])=>k+"="+v).sort().join("\n");
  const key=crypto.createHmac("sha256","WebAppData").update(TOKEN).digest();if(crypto.createHmac("sha256",key).update(chk).digest("hex")!==h)return null;
  if(Date.now()/1e3-(+p.get("auth_date")||0)>86400*7)return null;const u=JSON.parse(p.get("user")),id=String(u.id);
  return{id,un:(u.username||"").toLowerCase(),name:u.first_name||"",admin:id===ADMIN}}catch(e){return null}}
const canRead=(p,u)=>{const[c,i]=p.split("/");if(u.admin||c=="cfg"||c=="lb"||c=="promos")return true;if(c=="gifts")return i==u.id||i=="ALL";return["bans","redeem","pay","players"].includes(c)&&i==u.id};
const canWrite=(p,u)=>{const[c,i]=p.split("/");if(u.admin)return c!="pay";return["lb","players","redeem"].includes(c)&&i==u.id};
function dbop(b,u){
  if(b.op=="get"){if(!canRead(b.path,u))throw 403;return{d:DB[b.path]??null}}
  if(b.op=="set"){if(!canWrite(b.path,u)||JSON.stringify(b.d).length>4000)throw 403;let d=b.d;const c=b.path.split("/")[0];
    if(!u.admin){if(c=="lb")d={n:String(d.n||"").slice(0,32),t:+d.t||0};if(c=="players")d={u:u.un,n:String(d.n||"").slice(0,32)};
      if(c=="redeem")d={codes:[...new Set([...((DB[b.path]||{}).codes||[]),...(d.codes||[]).map(String)])].slice(0,500)}}
    DB[b.path]=d;dirty=1;return{ok:1}}
  if(b.op=="del"){if(!u.admin)throw 403;delete DB[b.path];dirty=1;return{ok:1}}
  if(b.op=="list"){const c=String(b.c);if(c!="lb"&&!u.admin)throw 403;let r=Object.keys(DB).filter(k=>k.startsWith(c+"/")).map(k=>({id:k.slice(c.length+1),d:DB[k]}));
    if(b.w)r=r.filter(x=>x.d&&x.d[b.w[0]]===b.w[1]);if(b.o)r.sort((a,z)=>(z.d[b.o[0]]-a.d[b.o[0]])*(b.o[1]=="desc"?1:-1));return{docs:r.slice(0,Math.min(+b.l||100,200))}}
  throw 400}
http.createServer(async(q,s)=>{
  s.setHeader("Access-Control-Allow-Origin","*");s.setHeader("Access-Control-Allow-Headers","Content-Type");
  if(q.method=="OPTIONS"){s.end();return}
  const url=q.url.split("?")[0];
  if(q.method=="GET"){fs.readFile(path.join(__dirname,"index.html"),(e,d)=>{s.setHeader("Content-Type","text/html; charset=utf-8");s.end(e?"index.html not found":d)});return}
  let d="";for await(const c of q)d+=c;let j={};try{j=JSON.parse(d||"{}")}catch(e){}
  const out=(o,c=200)=>{s.statusCode=c;s.setHeader("Content-Type","application/json");s.end(JSON.stringify(o))};
  try{
    if(url=="/hook"){if(q.headers["x-telegram-bot-api-secret-token"]!==WS)return out({},403);
      if(j.pre_checkout_query)await tg("answerPreCheckoutQuery",{pre_checkout_query_id:j.pre_checkout_query.id,ok:true});
      const sp=j.message&&j.message.successful_payment;
      if(sp){const[k,uid]=String(sp.invoice_payload).split(":"),ck="charges/"+sp.telegram_payment_charge_id;
        if(DEF[k]&&uid&&!DB[ck]){DB[ck]=1;const pk="pay/"+uid,x=DB[pk]||{list:[]};x.list.push({k,seq:Date.now()});DB[pk]=x;dirty=1}}
      return out({ok:1})}
    const u=auth(j.init);if(!u)return out({err:"auth"},401);
    if(url=="/me"){DB["players/"+u.id]={u:u.un,n:u.un?"@"+u.un:u.name};dirty=1;return out({id:u.id,admin:u.admin})}
    if(url=="/db")return out(dbop(j,u));
    if(url=="/invoice"){if(!DEF[j.item])return out({},400);const it=DEF[j.item];
      const r=await tg("createInvoiceLink",{title:it.n,description:it.n,payload:j.item+":"+u.id,currency:"XTR",prices:[{label:it.n,amount:price(j.item)}]});
      return out({link:r.result})}
    out({},404)
  }catch(e){out({err:String(e)},typeof e=="number"?e:500)}
}).listen(PORT,()=>{console.log("up",PORT);if(PUB&&TOKEN)tg("setWebhook",{url:PUB+"/hook",secret_token:WS,allowed_updates:["pre_checkout_query","message"]}).then(r=>console.log("webhook",r.ok))});
  
