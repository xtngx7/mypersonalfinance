import { useState, useEffect, useRef } from "react";

// ═══════════════════════════════════════════════════
//  CONSTANTS & PURE HELPERS
// ═══════════════════════════════════════════════════

const KEY      = "antonio-fin-v3";
const KEY_SUBS = "antonio-subs-v2";
const KEY_CFG  = "antonio-cfg-v1";

const CATS = [
  { id:"comida",     label:"Comida",     icon:"🛒" },
  { id:"tabaco",     label:"Tabaco",     icon:"🚬" },
  { id:"transporte", label:"Transporte", icon:"🚇" },
  { id:"ocio",       label:"Ocio",       icon:"🌙" },
  { id:"ropa",       label:"Ropa",       icon:"👕" },
  { id:"salud",      label:"Salud",      icon:"💊" },
  { id:"otros",      label:"Otros",      icon:"📦" },
];

const ICONS = ["🏠","💡","💳","🎵","🎬","🍎","📦","💪","📱","🚗","🏥","📺","🎮","💰","🎓","🧴","🍔","✈️","🌐","🛡️"];

const PAD = ["1","2","3","4","5","6","7","8","9",".","0","⌫"];

const C = { bg:"#07090F", surface:"#0E1219", surfaceHigh:"#141923", border:"#1E2535", text:"#F0F2F8", muted:"#4A5568", hint:"#2A3444" };

const DEFAULT_SUBS = [
  { id:"alquiler", name:"Alquiler",        amount:500,   icon:"🏠", active:true, billingDay:1  },
  { id:"luz",      name:"Luz (REPSOL)",    amount:100,   icon:"💡", active:true, billingDay:15 },
  { id:"tarjeta",  name:"Tarjeta crédito", amount:44,    icon:"💳", active:true, billingDay:1  },
  { id:"spotify",  name:"Spotify",         amount:11.99, icon:"🎵", active:true, billingDay:8  },
  { id:"netflix",  name:"Netflix",         amount:5.99,  icon:"🎬", active:true, billingDay:12 },
  { id:"apple",    name:"Apple subs",      amount:7,     icon:"🍎", active:true, billingDay:20 },
  { id:"amazon",   name:"Amazon Prime",    amount:7,     icon:"📦", active:true, billingDay:22 },
  { id:"gym",      name:"Basic Fit",       amount:17.47, icon:"💪", active:true, billingDay:5  },
  { id:"movil",    name:"Digi móvil",      amount:15,    icon:"📱", active:true, billingDay:18 },
];

const DEFAULT_CFG = { income:1100, weeklyOverride:false, weeklyManual:60 };

// ── Date helpers ──
function weekBounds() {
  const now = new Date(), d = now.getDay(), s = new Date(now);
  s.setDate(now.getDate() - (d===0?6:d-1)); s.setHours(0,0,0,0);
  const e = new Date(s); e.setDate(s.getDate()+6); e.setHours(23,59,59,999);
  return { s, e };
}
function weekBoundsOffset(n) {
  const { s:cs } = weekBounds(), s = new Date(cs);
  s.setDate(cs.getDate()+n*7);
  const e = new Date(s); e.setDate(s.getDate()+6); e.setHours(23,59,59,999);
  return { s, e };
}
function monthBounds() {
  const now = new Date();
  return { s:new Date(now.getFullYear(),now.getMonth(),1), e:new Date(now.getFullYear(),now.getMonth()+1,0,23,59,59,999) };
}
function lastWeekBounds() {
  const { s } = weekBounds(), e = new Date(s.getTime()-1), ls = new Date(e);
  ls.setDate(e.getDate()-6); ls.setHours(0,0,0,0);
  return { s:ls, e };
}
function dayTag(iso) {
  const d = new Date(iso), now = new Date(), y = new Date();
  y.setDate(now.getDate()-1);
  if (d.toDateString()===now.toDateString()) return "Hoy";
  if (d.toDateString()===y.toDateString()) return "Ayer";
  return d.toLocaleDateString("es-ES",{weekday:"short",day:"numeric",month:"short"});
}
function daysUntilBilling(billingDay) {
  const now = new Date(), dom = now.getDate();
  const daysInMonth = new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
  let diff = billingDay - dom;
  if (diff < 0) diff += daysInMonth;
  return diff;
}
function getCat(id) { return CATS.find(c=>c.id===id)||CATS[6]; }

// ── AI prompts ──
const SYS_PUEDO = `Eres el asistente financiero personal de Antonio, persona con TDAH aprendiendo a gestionar su dinero.
PERFIL: Desempleado desde mayo 2026, paro. Vive solo en Madrid. Fresh start mayo 2026.
REGLA: Su presupuesto semanal está en el contexto. Cuando se acaba, se acaba.
RIESGOS TDAH: impulso (ocio nocturno/finde), efectivo cajero, suscripciones acumuladas.
ESTILO: Directo. Sin rodeos. Sin sermones. Máx 4 líneas. Números reales siempre.
FORMATO: 1 línea respuesta directa + emoji (✅/⚠️/🚫) · cálculo real · 1 observación útil máximo.`;

const SYS_FRENO = `Eres el freno de impulsos de Antonio (TDAH). Creas fricción consciente. NO prohíbes ni juzgas.
REGLAS: Exactamente 2 preguntas. P1: necesidad real. P2: impacto semanal o alternativa. Máx 2 líneas cada una. Al final de P2 escribe: DECISION_TIME`;

// ═══════════════════════════════════════════════════
//  MAIN COMPONENT
// ═══════════════════════════════════════════════════
export default function App() {

  // ── Core data ──
  const [txns,  setTxns]  = useState([]);
  const [subs,  setSubs]  = useState(DEFAULT_SUBS);
  const [cfg,   setCfg]   = useState(DEFAULT_CFG);

  // ── Navigation ──
  const [view,  setView]  = useState("home");

  // ── Add/Edit transaction ──
  const [editId,   setEditId]   = useState(null);   // null = adding new
  const [amt,      setAmt]      = useState("");
  const [selCat,   setSelCat]   = useState(null);
  const [noteVal,  setNoteVal]  = useState("");

  // ── Transaction list interaction ──
  const [tapId,     setTapId]     = useState(null);
  const [showStats, setShowStats] = useState(false);

  // ── AI: ¿Puedo? ──
  const [pQuery,    setPQuery]    = useState("");
  const [pResp,     setPResp]     = useState(null);
  const [pLoading,  setPLoading]  = useState(false);

  // ── AI: Freno ──
  const [frenoInput,    setFrenoInput]    = useState("");
  const [frenoMsgs,     setFrenoMsgs]     = useState([]);
  const [frenoLoading,  setFrenoLoading]  = useState(false);
  const [frenoDecision, setFrenoDecision] = useState(false);

  // ── Monday check-in ──
  const [mondayModal,   setMondayModal]   = useState(false);
  const [lastWeekStats, setLastWeekStats] = useState(null);

  // ── Historial ──
  const [histOffset, setHistOffset] = useState(-1);

  // ── Config screen ──
  const [editingSubId,  setEditingSubId]  = useState(null);
  const [editForm,      setEditForm]      = useState({});
  const [confirmDelSub, setConfirmDelSub] = useState(null);
  const [addingNew,     setAddingNew]     = useState(false);
  const [newForm,       setNewForm]       = useState({name:"",amount:"",icon:"💳",billingDay:"1"});
  const [editIncome,    setEditIncome]    = useState(false);
  const [incomeInput,   setIncomeInput]   = useState("");
  const [weeklyInput,   setWeeklyInput]   = useState("");

  // ── Toast & refs ──
  const [toast,       setToast]       = useState(null);
  const mondayShown   = useRef(false);
  const frenoEndRef   = useRef(null);

  // ═══════════════════════════════════════════════════
  //  DERIVED VALUES (always up to date, no stale state)
  // ═══════════════════════════════════════════════════
  const fixedTotal  = subs.filter(s=>s.active).reduce((a,s)=>a+s.amount, 0);
  const weeklyAuto  = Math.max(0, (cfg.income - fixedTotal) / 4.33);
  const WEEKLY      = cfg.weeklyOverride ? cfg.weeklyManual : weeklyAuto;

  const { s:ws, e:we } = weekBounds();
  const wtxns    = txns.filter(t=>{ const d=new Date(t.date); return d>=ws&&d<=we; });
  const spent    = wtxns.reduce((a,t)=>a+t.amount, 0);
  const rem      = WEEKLY - spent;
  const pct      = Math.max(0, Math.min(1, rem/WEEKLY));
  const accent   = rem<0 ? "#FF4757" : pct>0.5 ? "#00D9A5" : pct>0.25 ? "#FFBB00" : "#FF4757";
  const wLabel   = `${ws.getDate()}–${we.getDate()} ${we.toLocaleDateString("es-ES",{month:"long"})}`;

  const catTotals = CATS.map(c=>({
    ...c, total: wtxns.filter(t=>t.category===c.id).reduce((s,t)=>s+t.amount,0)
  })).filter(c=>c.total>0).sort((a,b)=>b.total-a.total);

  const grouped = {};
  [...wtxns].sort((a,b)=>new Date(b.date)-new Date(a.date)).forEach(t=>{
    const k=dayTag(t.date); if(!grouped[k]) grouped[k]=[]; grouped[k].push(t);
  });

  // ═══════════════════════════════════════════════════
  //  STORAGE
  // ═══════════════════════════════════════════════════
  useEffect(()=>{
    (async()=>{
      try { const r=localStorage.getItem(KEY); if(r) setTxns(JSON.parse(r)); } catch {}
      try { const r=localStorage.getItem(KEY_SUBS); if(r) setSubs(JSON.parse(r)); } catch {}
      try { const r=localStorage.getItem(KEY_CFG); if(r) setCfg({...DEFAULT_CFG,...JSON.parse(r)}); } catch {}
    })();
  },[]);

  const saveTxns = async d => { try { localStorage.setItem(KEY,      JSON.stringify(d)); } catch {} };
  const saveSubs = async d => { try { localStorage.setItem(KEY_SUBS, JSON.stringify(d)); } catch {} };
  const saveCfgS = async d => { try { localStorage.setItem(KEY_CFG,  JSON.stringify(d)); } catch {} };

  // ── Monday check-in ──
  useEffect(()=>{
    if (mondayShown.current||txns.length===0) return;
    if (new Date().getDay()!==1) return;
    const { s:ls, e:le } = lastWeekBounds();
    const lwt = txns.filter(t=>{ const d=new Date(t.date); return d>=ls&&d<=le; });
    if (!lwt.length) return;
    const totalSpent = lwt.reduce((a,t)=>a+t.amount,0);
    const byCategory = CATS.map(c=>({...c,total:lwt.filter(t=>t.category===c.id).reduce((s,t)=>s+t.amount,0)})).filter(c=>c.total>0).sort((a,b)=>b.total-a.total);
    setLastWeekStats({totalSpent,byCategory}); setMondayModal(true); mondayShown.current=true;
  },[txns]);

  useEffect(()=>{ frenoEndRef.current?.scrollIntoView({behavior:"smooth"}); },[frenoMsgs,frenoLoading]);

  // ═══════════════════════════════════════════════════
  //  ALERTS (billing day cross-month aware)
  // ═══════════════════════════════════════════════════
  const buildAlerts = () => {
    const alerts = [];
    subs.filter(s=>s.active&&s.billingDay).forEach(s=>{
      const diff = daysUntilBilling(s.billingDay);
      if (diff===0) alerts.push({id:`due-${s.id}`,emoji:s.icon,title:`Hoy se cobra ${s.name}`,sub:`€${s.amount.toFixed(2)} — revisa saldo`,color:"#FF4757"});
      else if (diff<=3) alerts.push({id:`soon-${s.id}`,emoji:s.icon,title:`${s.name} en ${diff} día${diff>1?"s":""}`,sub:`€${s.amount.toFixed(2)} el día ${s.billingDay}`,color:"#FFBB00"});
    });
    const day = new Date().getDay();
    if ([5,6,0].includes(day)&&rem>0) {
      const dl = day===5?3:day===6?2:1;
      alerts.push({id:"finde",emoji:"🌙",title:"Modo fin de semana",sub:`€${rem.toFixed(2)} para ${dl} día${dl>1?"s":""}  ·  €${(rem/dl).toFixed(2)}/día`,color:"#7F77DD"});
    }
    const tp = WEEKLY>0 ? spent/WEEKLY : 0;
    if      (tp>=0.8&&rem>0) alerts.push({id:"t80",emoji:"🚨",title:`${Math.round(tp*100)}% gastado esta semana`,sub:`Solo quedan €${rem.toFixed(2)}`,color:"#FF4757"});
    else if (tp>=0.5&&tp<0.8) alerts.push({id:"t50",emoji:"⚠️",title:"Mitad del presupuesto gastada",sub:`Quedan €${rem.toFixed(2)} de €${WEEKLY.toFixed(2)}`,color:"#FFBB00"});
    return alerts;
  };

  // ═══════════════════════════════════════════════════
  //  TRANSACTION HANDLERS
  // ═══════════════════════════════════════════════════
  const openAdd = () => { setEditId(null); setAmt(""); setSelCat(null); setNoteVal(""); setView("add"); };
  const openEdit = t => { setEditId(t.id); setAmt(String(t.amount)); setSelCat(t.category); setNoteVal(t.note||""); setTapId(null); setView("add"); };

  const commitTxn = async () => {
    const a = parseFloat(amt); if (!a||a<=0||!selCat) return;
    let up;
    if (editId) {
      up = txns.map(t => t.id===editId ? {...t,amount:a,category:selCat,note:noteVal.trim()} : t);
    } else {
      up = [{id:Date.now(),amount:a,category:selCat,note:noteVal.trim(),date:new Date().toISOString()},...txns];
    }
    setTxns(up); await saveTxns(up);
    const after = rem - (editId ? 0 : a);
    setView("home");
    if (editId) popToast("✓ Gasto actualizado");
    else if (after>=0) popToast(`✓ Apuntado · Quedan €${after.toFixed(2)}`);
    else popToast(`Apuntado · Pasado €${Math.abs(after).toFixed(2)} ⚠️`);
  };

  const deleteTxn = async id => {
    const up = txns.filter(t=>t.id!==id); setTxns(up); await saveTxns(up); setTapId(null); popToast("Gasto eliminado");
  };

  // ═══════════════════════════════════════════════════
  //  SUBS & CONFIG HANDLERS
  // ═══════════════════════════════════════════════════
  const commitSub = async (id, form) => {
    const up = subs.map(s => s.id===id ? {...s,...form,amount:parseFloat(form.amount)||s.amount,billingDay:parseInt(form.billingDay)||s.billingDay} : s);
    setSubs(up); await saveSubs(up); setEditingSubId(null); popToast("✓ Guardado");
  };

  const removeSub = async id => {
    const up = subs.filter(s=>s.id!==id); setSubs(up); await saveSubs(up); setEditingSubId(null); setConfirmDelSub(null); popToast("Gasto fijo eliminado");
  };

  const addSub = async () => {
    if (!newForm.name.trim()||!newForm.amount) return;
    const ns = {id:`c-${Date.now()}`,name:newForm.name.trim(),amount:parseFloat(newForm.amount)||0,icon:newForm.icon,active:true,billingDay:parseInt(newForm.billingDay)||1};
    const up = [...subs,ns]; setSubs(up); await saveSubs(up);
    setAddingNew(false); setNewForm({name:"",amount:"",icon:"💳",billingDay:"1"}); popToast(`✓ ${ns.name} añadido`);
  };

  const updateCfg = async patch => { const n={...cfg,...patch}; setCfg(n); await saveCfgS(n); };

  // ═══════════════════════════════════════════════════
  //  AI HANDLERS
  // ═══════════════════════════════════════════════════
  const callAI = async (system, messages) => {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:400,system,messages:messages.map(m=>({role:m.role==="ai"?"assistant":"user",content:m.text}))})});
      const d = await res.json();
      return d.error ? `Error: ${d.error.message}` : d.content?.[0]?.text||"Sin respuesta.";
    } catch { return "Error de conexión."; }
  };

  const handlePuedo = async () => {
    if (!pQuery.trim()||pLoading) return;
    setPLoading(true); setPResp(null);
    const days = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
    const ctx = `CONTEXTO (${days[new Date().getDay()]}, semana ${wLabel}):
Saldo: €${rem.toFixed(2)} de €${WEEKLY.toFixed(2)} · Gastado: €${spent.toFixed(2)}
Por categoría: ${catTotals.slice(0,3).map(c=>`${c.icon}${c.label} €${c.total.toFixed(2)}`).join(" · ")||"sin gastos"}
Ingreso mensual: €${cfg.income}

Pregunta: ${pQuery.trim()}`;
    const r = await callAI(SYS_PUEDO,[{role:"user",text:ctx}]);
    if (r) setPResp(r); setPLoading(false);
  };

  const handleFrenoSend = async () => {
    if (!frenoInput.trim()||frenoLoading) return;
    const msg = {role:"user",text:frenoInput.trim()};
    const msgs = [...frenoMsgs,msg]; setFrenoMsgs(msgs); setFrenoInput(""); setFrenoLoading(true);
    const days = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
    const sys = `${SYS_FRENO}\n\nCONTEXTO: ${days[new Date().getDay()]}. Saldo: €${rem.toFixed(2)} de €${WEEKLY.toFixed(2)}. Más gastado: ${catTotals.slice(0,2).map(c=>`${c.label} €${c.total.toFixed(0)}`).join(", ")||"nada"}`;
    const r = await callAI(sys, msgs.map(m=>({role:m.role,text:m.text})));
    if (!r) { setFrenoLoading(false); return; }
    const done = r.includes("DECISION_TIME");
    setFrenoMsgs([...msgs,{role:"ai",text:r.replace("DECISION_TIME","").trim()}]);
    if (done) setFrenoDecision(true);
    setFrenoLoading(false);
  };

  // ═══════════════════════════════════════════════════
  //  UI HELPERS
  // ═══════════════════════════════════════════════════
  const popToast = msg => { setToast(msg); setTimeout(()=>setToast(null),2800); };

  const numTap = (v,getter,setter) => {
    if (v==="⌫") { setter(getter.slice(0,-1)); return; }
    if (v===".") { if (!getter.includes(".")) setter(getter+"."); return; }
    const parts = getter.split(".");
    if (parts.length===2&&parts[1].length>=2) return;
    if (!getter.includes(".")&&parts[0].length>=4) return;
    setter(getter+v);
  };

  const base = { width:"100%", maxWidth:"390px", minHeight:"100vh", background:C.bg, fontFamily:"'Outfit', sans-serif", color:C.text, margin:"0 auto", position:"relative", overflowX:"hidden", boxSizing:"border-box" };

  const renderBackBtn = ({target,onPress}) => (
    <button onClick={()=>{ if(onPress) onPress(); else setView(target); }} style={{background:C.surface,border:`1px solid ${C.border}`,color:C.text,width:"40px",height:"40px",borderRadius:"12px",cursor:"pointer",fontSize:"22px",fontFamily:"'Outfit', sans-serif",display:"flex",alignItems:"center",justifyContent:"center",marginRight:"16px",flexShrink:0}}>‹</button>
  );

  const renderNumpad = (getter,setter) => (
    <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:"10px",padding:"0 20px"}}>
      {PAD.map(k=>(
        <button key={k} onClick={()=>numTap(k,getter,setter)} style={{height:"62px",borderRadius:"16px",background:k==="⌫"?C.surfaceHigh:C.surface,border:`1px solid ${C.border}`,color:k==="⌫"?"#FF7070":C.text,fontSize:"22px",fontWeight:"500",cursor:"pointer",fontFamily:"'Outfit', sans-serif",display:"flex",alignItems:"center",justifyContent:"center",WebkitTapHighlightColor:"transparent"}}>{k}</button>
      ))}
    </div>
  );

  const renderIconPicker = (value,onChange) => (
    <div style={{display:"flex",flexWrap:"wrap",gap:"6px",marginBottom:"14px"}}>
      {ICONS.map(ic=>(
        <button key={ic} onClick={()=>onChange(ic)} style={{width:"36px",height:"36px",borderRadius:"8px",background:value===ic?"rgba(0,217,165,0.18)":C.bg,border:`1px solid ${value===ic?"#00D9A5":C.border}`,fontSize:"18px",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>{ic}</button>
      ))}
    </div>
  );

  const inputSt = {width:"100%",boxSizing:"border-box",padding:"10px 12px",borderRadius:"10px",background:C.bg,border:`1px solid ${C.border}`,color:C.text,fontSize:"14px",fontFamily:"'Outfit', sans-serif",outline:"none",caretColor:"#00D9A5",marginTop:"6px"};
  const labelSt = {fontSize:"11px",color:C.muted,fontWeight:"600",letterSpacing:"0.05em",textTransform:"uppercase"};

  // ═══════════════════════════════════════════════════
  //  RENDER: HOME
  // ═══════════════════════════════════════════════════
  const renderHome = () => {
    const alerts = buildAlerts();
    const isFirstTime = txns.length===0 && !showStats;
    return (
      <div style={{paddingBottom:"80px"}}>
        {/* Header */}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",padding:"52px 24px 20px"}}>
          <div>
            <div style={{fontSize:"20px",fontWeight:"700"}}>Hola Antonio 👋</div>
            <div style={{fontSize:"13px",color:C.muted,marginTop:"2px"}}>Semana {wLabel}</div>
          </div>
          <button onClick={()=>setShowStats(!showStats)} style={{background:showStats?C.surfaceHigh:C.surface,border:`1px solid ${C.border}`,color:C.text,width:"40px",height:"40px",borderRadius:"12px",cursor:"pointer",fontSize:"18px",fontFamily:"'Outfit', sans-serif"}}>{showStats?"×":"📊"}</button>
        </div>

        {/* Hero card */}
        <div style={{margin:"0 20px 16px",padding:"28px 24px",background:C.surface,borderRadius:"24px",border:`1px solid ${C.border}`}}>
          <div style={{fontSize:"12px",color:C.muted,fontWeight:"600",letterSpacing:"0.06em",textTransform:"uppercase",marginBottom:"14px"}}>
            Te quedan esta semana
            {cfg.weeklyOverride&&<span style={{marginLeft:"8px",fontSize:"10px",color:"#FFBB00",fontWeight:"500",textTransform:"none"}}>· ajustado</span>}
          </div>
          <div style={{fontFamily:"'Space Mono', monospace",fontSize:Math.abs(rem)>=100?"48px":"58px",fontWeight:"700",color:accent,lineHeight:"1",marginBottom:"20px",letterSpacing:"-2px",transition:"color 0.4s"}}>
            {rem<0?"–":""}€{Math.abs(rem).toFixed(2)}
          </div>
          <div style={{height:"8px",borderRadius:"4px",background:C.border,overflow:"hidden",marginBottom:"12px"}}>
            <div style={{width:`${pct*100}%`,height:"100%",borderRadius:"4px",background:accent,transition:"width 0.5s ease, background 0.4s"}}/>
          </div>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:"13px",color:C.muted}}>
            <span>Gastado <strong style={{color:C.text}}>€{spent.toFixed(2)}</strong></span>
            <span>Semana <strong style={{color:C.text}}>€{WEEKLY.toFixed(2)}</strong></span>
          </div>
        </div>

        {/* Alerts */}
        {alerts.map(a=>(
          <div key={a.id} style={{margin:"0 20px 10px",padding:"12px 16px",background:C.surface,borderRadius:"14px",border:`1px solid ${a.color}55`}}>
            <div style={{fontSize:"13px",fontWeight:"600",color:C.text}}>{a.emoji} {a.title}</div>
            <div style={{fontSize:"12px",color:C.muted,marginTop:"3px"}}>{a.sub}</div>
          </div>
        ))}

        {/* Stats */}
        {showStats&&catTotals.length>0&&(
          <div style={{margin:"0 20px 16px",padding:"20px",background:C.surface,borderRadius:"20px",border:`1px solid ${C.border}`}}>
            <div style={{fontSize:"12px",color:C.muted,fontWeight:"600",letterSpacing:"0.06em",textTransform:"uppercase",marginBottom:"14px"}}>Esta semana por categoría</div>
            {catTotals.map(c=>(
              <div key={c.id} style={{display:"flex",alignItems:"center",marginBottom:"12px"}}>
                <span style={{fontSize:"18px",marginRight:"10px",width:"24px"}}>{c.icon}</span>
                <div style={{flex:1}}>
                  <div style={{display:"flex",justifyContent:"space-between",marginBottom:"4px"}}>
                    <span style={{fontSize:"13px",color:C.text}}>{c.label}</span>
                    <span style={{fontSize:"13px",fontFamily:"'Space Mono', monospace",color:accent}}>€{c.total.toFixed(2)}</span>
                  </div>
                  <div style={{height:"4px",borderRadius:"2px",background:C.border,overflow:"hidden"}}>
                    <div style={{width:`${Math.min(100,(c.total/WEEKLY)*100)}%`,height:"100%",borderRadius:"2px",background:accent,opacity:0.6}}/>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Action buttons */}
        <div style={{margin:"0 20px 28px"}}>
          <button onClick={openAdd} style={{width:"100%",height:"58px",borderRadius:"18px",background:accent,border:"none",color:"#000",fontSize:"15px",fontWeight:"700",cursor:"pointer",fontFamily:"'Outfit', sans-serif",WebkitTapHighlightColor:"transparent",marginBottom:"12px"}}>+ Añadir gasto</button>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px",marginBottom:"10px"}}>
            {[["✨ ¿Puedo?","puedo"],["⚡ Freno","freno"],["📅 Historial","historial"],["📊 Mensual","mensual"]].map(([label,v])=>(
              <button key={v} onClick={()=>{ if(v==="historial") setHistOffset(-1); setView(v); if(v==="puedo"){setPQuery("");setPResp(null);setPLoading(false);} if(v==="freno"){setFrenoInput("");setFrenoMsgs([]);setFrenoDecision(false);setFrenoLoading(false);} }} style={{height:"52px",borderRadius:"16px",background:C.surface,border:`1px solid ${C.border}`,color:C.text,fontSize:"13px",fontWeight:"600",cursor:"pointer",fontFamily:"'Outfit', sans-serif",WebkitTapHighlightColor:"transparent"}}>{label}</button>
            ))}
          </div>
          <button onClick={()=>{setEditingSubId(null);setAddingNew(false);setConfirmDelSub(null);setView("subs");}} style={{width:"100%",height:"48px",borderRadius:"16px",background:C.surface,border:`1px solid ${C.border}`,color:C.muted,fontSize:"13px",fontWeight:"600",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>⚙️ Presupuesto y fijos · €{fixedTotal.toFixed(2)}/mes</button>
        </div>

        {/* First-time hint */}
        {isFirstTime&&(
          <div style={{margin:"0 20px",padding:"20px",background:C.surface,borderRadius:"18px",border:`1px dashed ${C.border}`,textAlign:"center"}}>
            <div style={{fontSize:"28px",marginBottom:"10px"}}>👆</div>
            <div style={{fontSize:"14px",fontWeight:"600",marginBottom:"6px"}}>Empieza añadiendo tu primer gasto</div>
            <div style={{fontSize:"13px",color:C.muted,lineHeight:"1.6"}}>Toca <strong style={{color:accent}}>+ Añadir gasto</strong> cada vez que gastes algo.<br/>La app lleva la cuenta por ti.</div>
          </div>
        )}

        {/* Transaction list */}
        {Object.entries(grouped).map(([day,items])=>(
          <div key={day} style={{margin:"0 20px 20px"}}>
            <div style={{fontSize:"12px",fontWeight:"600",color:C.muted,letterSpacing:"0.06em",textTransform:"uppercase",marginBottom:"10px"}}>{day}</div>
            <div style={{background:C.surface,borderRadius:"18px",border:`1px solid ${C.border}`,overflow:"hidden"}}>
              {items.map((t,i)=>{
                const c=getCat(t.category); const tapped=tapId===t.id;
                return (
                  <div key={t.id} onClick={()=>setTapId(tapped?null:t.id)} style={{display:"flex",alignItems:"center",padding:"14px 16px",borderBottom:i<items.length-1?`1px solid ${C.border}`:"none",cursor:"pointer",background:tapped?C.surfaceHigh:"transparent",transition:"background 0.15s"}}>
                    <div style={{width:"40px",height:"40px",borderRadius:"12px",background:C.surfaceHigh,display:"flex",alignItems:"center",justifyContent:"center",fontSize:"20px",marginRight:"12px",flexShrink:0}}>{c.icon}</div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:"15px",fontWeight:"500"}}>{c.label}</div>
                      {t.note&&<div style={{fontSize:"13px",color:C.muted,marginTop:"2px",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.note}</div>}
                    </div>
                    {tapped ? (
                      <div style={{display:"flex",gap:"8px",flexShrink:0}}>
                        <button onClick={e=>{e.stopPropagation();openEdit(t);}} style={{padding:"6px 12px",borderRadius:"10px",background:C.surfaceHigh,border:`1px solid ${C.border}`,color:C.text,fontSize:"13px",fontWeight:"600",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>Editar</button>
                        <button onClick={e=>{e.stopPropagation();deleteTxn(t.id);}} style={{padding:"6px 12px",borderRadius:"10px",background:"#FF4757",border:"none",color:"#fff",fontSize:"13px",fontWeight:"600",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>Borrar</button>
                      </div>
                    ) : (
                      <div style={{fontFamily:"'Space Mono', monospace",fontSize:"15px",fontWeight:"700",color:"#FF4757",flexShrink:0}}>–€{t.amount.toFixed(2)}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  };

  // ═══════════════════════════════════════════════════
  //  RENDER: ADD / EDIT TRANSACTION
  // ═══════════════════════════════════════════════════
  const renderAdd = () => {
    const a = parseFloat(amt)||0; const ready = amt&&a>0&&selCat;
    const afterSpend = editId ? rem : rem - a;
    const isEdit = !!editId;
    return (
      <div style={{paddingBottom:"40px"}}>
        <div style={{display:"flex",alignItems:"center",padding:"52px 24px 20px"}}>
          {renderBackBtn({target:"home"})}
          <div>
            <div style={{fontSize:"17px",fontWeight:"600"}}>{isEdit?"Editar gasto":"Añadir gasto"}</div>
            {isEdit&&<div style={{fontSize:"12px",color:"#FFBB00",marginTop:"2px"}}>Modificando registro existente</div>}
          </div>
        </div>
        <div style={{textAlign:"center",padding:"8px 24px 20px"}}>
          <div style={{fontFamily:"'Space Mono', monospace",fontSize:amt?"56px":"48px",fontWeight:"700",color:amt?C.text:C.hint,letterSpacing:"-2px",lineHeight:"1",transition:"font-size 0.2s, color 0.2s"}}>€{amt||"0"}</div>
          {amt&&a>0&&!isEdit&&(
            <div style={{fontSize:"13px",color:C.muted,marginTop:"10px"}}>
              {afterSpend>=0?<span>Te quedarían <strong style={{color:"#00D9A5"}}>€{afterSpend.toFixed(2)}</strong></span>:<span>Te pasarías <strong style={{color:"#FF4757"}}>€{Math.abs(afterSpend).toFixed(2)}</strong></span>}
            </div>
          )}
        </div>
        {renderNumpad(amt, setAmt)}
        <div style={{margin:"20px 20px 16px"}}>
          <div style={{fontSize:"12px",color:C.muted,fontWeight:"600",letterSpacing:"0.06em",textTransform:"uppercase",marginBottom:"12px"}}>Categoría</div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:"8px"}}>
            {CATS.map(c=>{ const sel=selCat===c.id; return(
              <button key={c.id} onClick={()=>setSelCat(sel?null:c.id)} style={{padding:"12px 4px",borderRadius:"14px",background:sel?accent:C.surface,border:`1px solid ${sel?accent:C.border}`,cursor:"pointer",fontFamily:"'Outfit', sans-serif",transition:"all 0.15s",WebkitTapHighlightColor:"transparent"}}>
                <div style={{fontSize:"20px",marginBottom:"4px"}}>{c.icon}</div>
                <div style={{fontSize:"11px",fontWeight:"600",color:sel?"#000":C.muted}}>{c.label}</div>
              </button>
            );})}
          </div>
        </div>
        <div style={{margin:"0 20px 20px"}}>
          <input value={noteVal} onChange={e=>setNoteVal(e.target.value)} placeholder="Nota (opcional)..." style={{width:"100%",boxSizing:"border-box",padding:"14px 16px",borderRadius:"14px",background:C.surface,border:`1px solid ${C.border}`,color:C.text,fontSize:"15px",fontFamily:"'Outfit', sans-serif",outline:"none",caretColor:accent}}/>
        </div>
        <div style={{padding:"0 20px"}}>
          <button onClick={commitTxn} disabled={!ready} style={{width:"100%",height:"58px",borderRadius:"18px",background:ready?accent:C.surface,border:`1px solid ${ready?accent:C.border}`,color:ready?"#000":C.muted,fontSize:"16px",fontWeight:"700",cursor:ready?"pointer":"not-allowed",fontFamily:"'Outfit', sans-serif",transition:"all 0.2s"}}>
            {!amt||!a?"Introduce el importe":!selCat?"Elige una categoría":isEdit?`Guardar cambios ✓`:`Apuntar –€${a.toFixed(2)}`}
          </button>
        </div>
      </div>
    );
  };

  // ═══════════════════════════════════════════════════
  //  RENDER: ¿PUEDO?
  // ═══════════════════════════════════════════════════
  const renderPuedo = () => (
    <div style={{paddingBottom:"40px"}}>
      <div style={{display:"flex",alignItems:"center",padding:"52px 24px 16px"}}>{renderBackBtn({target:"home"})}<div><div style={{fontSize:"17px",fontWeight:"600"}}>✨ ¿Puedo gastarme...?</div><div style={{fontSize:"11px",color:"#00D9A5",marginTop:"2px",fontWeight:"500"}}>Powered by Claude AI</div></div></div>
      <div style={{margin:"0 20px 20px",padding:"12px 16px",background:C.surface,borderRadius:"14px",border:`1px solid ${C.border}`,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <span style={{fontSize:"13px",color:C.muted}}>Disponible esta semana</span>
        <span style={{fontFamily:"'Space Mono', monospace",fontSize:"15px",fontWeight:"700",color:accent}}>€{rem.toFixed(2)}</span>
      </div>
      <div style={{margin:"0 20px 14px"}}>
        <textarea value={pQuery} onChange={e=>setPQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();handlePuedo();}}} placeholder={"Ej: quiero pillarme unas zapatillas de 45€\nEj: ¿puedo salir esta noche?\nEj: ¿merece la pena suscribirme a X?"} rows={4} style={{width:"100%",boxSizing:"border-box",padding:"16px",borderRadius:"16px",background:C.surface,border:`1px solid ${C.border}`,color:C.text,fontSize:"14px",fontFamily:"'Outfit', sans-serif",outline:"none",caretColor:accent,resize:"none",lineHeight:"1.6"}}/>
      </div>
      <div style={{padding:"0 20px 20px"}}>
        <button onClick={handlePuedo} disabled={!pQuery.trim()||pLoading} style={{width:"100%",height:"54px",borderRadius:"16px",background:pQuery.trim()&&!pLoading?accent:C.surface,border:`1px solid ${pQuery.trim()&&!pLoading?accent:C.border}`,color:pQuery.trim()&&!pLoading?"#000":C.muted,fontSize:"15px",fontWeight:"700",cursor:pQuery.trim()&&!pLoading?"pointer":"not-allowed",fontFamily:"'Outfit', sans-serif",transition:"all 0.2s"}}>
          {pLoading?"Consultando...":"Preguntar a Claude ↗"}
        </button>
      </div>
      {pLoading&&<div style={{textAlign:"center",padding:"20px",color:C.muted,fontSize:"13px",animation:"fadePulse 1.5s infinite"}}>Claude está pensando...</div>}
      {pResp&&!pLoading&&(
        <div style={{margin:"0 20px",padding:"20px",background:C.surface,borderRadius:"20px",border:`1px solid ${C.border}`}}>
          <div style={{fontSize:"11px",color:"#00D9A5",fontWeight:"600",letterSpacing:"0.06em",textTransform:"uppercase",marginBottom:"12px"}}>Respuesta</div>
          <div style={{fontSize:"15px",lineHeight:"1.75",color:C.text,whiteSpace:"pre-wrap"}}>{pResp}</div>
          <button onClick={()=>{setPResp(null);setPQuery("");}} style={{marginTop:"16px",padding:"8px 16px",borderRadius:"10px",background:"transparent",border:`1px solid ${C.border}`,color:C.muted,fontSize:"13px",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>Nueva pregunta</button>
        </div>
      )}
    </div>
  );

  // ═══════════════════════════════════════════════════
  //  RENDER: FRENO
  // ═══════════════════════════════════════════════════
  const renderFreno = () => (
    <div style={{paddingBottom:"40px"}}>
      <div style={{display:"flex",alignItems:"center",padding:"52px 24px 16px"}}>{renderBackBtn({target:"home"})}<div><div style={{fontSize:"17px",fontWeight:"600"}}>⚡ Freno de impulsos</div><div style={{fontSize:"11px",color:C.muted,marginTop:"2px"}}>2 preguntas antes de decidir</div></div></div>
      <div style={{margin:"0 20px 16px",display:"flex",flexDirection:"column",gap:"12px"}}>
        {frenoMsgs.length===0&&!frenoLoading&&(
          <div style={{padding:"24px",background:C.surface,borderRadius:"18px",border:`1px solid ${C.border}`,textAlign:"center"}}>
            <div style={{fontSize:"32px",marginBottom:"10px"}}>🛑</div>
            <div style={{fontSize:"14px",color:C.muted,lineHeight:"1.7"}}>¿Qué quieres comprar?<br/><span style={{color:C.hint,fontSize:"13px"}}>Te haré 2 preguntas antes de que decidas.</span></div>
          </div>
        )}
        {frenoMsgs.map((m,i)=>(
          <div key={i} style={{padding:"14px 16px",borderRadius:"16px",background:m.role==="user"?C.surfaceHigh:C.surface,border:`1px solid ${m.role==="user"?C.border:"rgba(0,217,165,0.2)"}`,alignSelf:m.role==="user"?"flex-end":"flex-start",maxWidth:"88%"}}>
            {m.role==="ai"&&<div style={{fontSize:"10px",color:"#00D9A5",fontWeight:"700",marginBottom:"6px",letterSpacing:"0.08em"}}>CLAUDE</div>}
            <div style={{fontSize:"14px",lineHeight:"1.65",color:C.text,whiteSpace:"pre-wrap"}}>{m.text}</div>
          </div>
        ))}
        {frenoLoading&&<div style={{padding:"14px 16px",borderRadius:"16px",background:C.surface,border:"1px solid rgba(0,217,165,0.2)",alignSelf:"flex-start"}}><div style={{fontSize:"10px",color:"#00D9A5",fontWeight:"700",marginBottom:"6px",letterSpacing:"0.08em"}}>CLAUDE</div><div style={{fontSize:"18px",color:C.muted,letterSpacing:"4px",animation:"fadePulse 1.2s infinite"}}>● ● ●</div></div>}
        <div ref={frenoEndRef}/>
      </div>
      {frenoDecision?(
        <div style={{margin:"4px 20px 0",display:"flex",flexDirection:"column",gap:"12px"}}>
          <div style={{fontSize:"13px",color:C.muted,textAlign:"center",padding:"8px 0"}}>La decisión es tuya.</div>
          <button onClick={()=>{setFrenoDecision(false);setFrenoMsgs([]);setView("home");popToast("💪 Impulso frenado. ¡Bien hecho!");}} style={{height:"56px",borderRadius:"16px",background:"#00D9A5",border:"none",color:"#000",fontSize:"15px",fontWeight:"700",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>Ya no lo quiero ✓</button>
          <button onClick={()=>{setView("home");popToast("Anotado. Recuerda apuntarlo.");}} style={{height:"56px",borderRadius:"16px",background:C.surface,border:`1px solid ${C.border}`,color:C.muted,fontSize:"15px",fontWeight:"600",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>Lo compro igualmente</button>
        </div>
      ):(!frenoLoading&&(
        <div style={{padding:"0 20px"}}>
          <div style={{display:"flex",gap:"10px"}}>
            <input value={frenoInput} onChange={e=>setFrenoInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")handleFrenoSend();}} placeholder={frenoMsgs.length===0?"Quiero comprarme...":"Escribe tu respuesta..."} style={{flex:1,padding:"14px 16px",borderRadius:"14px",background:C.surface,border:`1px solid ${C.border}`,color:C.text,fontSize:"15px",fontFamily:"'Outfit', sans-serif",outline:"none",caretColor:accent}}/>
            <button onClick={handleFrenoSend} disabled={!frenoInput.trim()} style={{width:"52px",height:"52px",borderRadius:"14px",background:frenoInput.trim()?accent:C.surface,border:`1px solid ${frenoInput.trim()?accent:C.border}`,cursor:frenoInput.trim()?"pointer":"not-allowed",fontSize:"22px",display:"flex",alignItems:"center",justifyContent:"center",transition:"all 0.15s",flexShrink:0,color:frenoInput.trim()?"#000":C.muted}}>↑</button>
          </div>
        </div>
      ))}
    </div>
  );

  // ═══════════════════════════════════════════════════
  //  RENDER: HISTORIAL
  // ═══════════════════════════════════════════════════
  const renderHistorial = () => {
    const {s:hs,e:he} = weekBoundsOffset(histOffset);
    const htxns  = txns.filter(t=>{const d=new Date(t.date);return d>=hs&&d<=he;});
    const hspent = htxns.reduce((a,t)=>a+t.amount,0);
    const hrem   = WEEKLY-hspent; const hpct=Math.max(0,Math.min(1,hrem/WEEKLY));
    const ha     = hrem<0?"#FF4757":hpct>0.5?"#00D9A5":hpct>0.25?"#FFBB00":"#FF4757";
    const hLabel = `${hs.getDate()}–${he.getDate()} ${he.toLocaleDateString("es-ES",{month:"short"})}`;
    const hCats  = CATS.map(c=>({...c,total:htxns.filter(t=>t.category===c.id).reduce((s,t)=>s+t.amount,0)})).filter(c=>c.total>0).sort((a,b)=>b.total-a.total);
    const hG = {}; [...htxns].sort((a,b)=>new Date(b.date)-new Date(a.date)).forEach(t=>{const k=dayTag(t.date);if(!hG[k])hG[k]=[];hG[k].push(t);});
    return(
      <div style={{paddingBottom:"40px"}}>
        <div style={{display:"flex",alignItems:"center",padding:"52px 24px 20px"}}>{renderBackBtn({target:"home"})}<div style={{fontSize:"17px",fontWeight:"600"}}>📅 Historial</div></div>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",margin:"0 20px 16px",padding:"12px 16px",background:C.surface,borderRadius:"16px",border:`1px solid ${C.border}`}}>
          <button onClick={()=>setHistOffset(histOffset-1)} style={{width:"36px",height:"36px",borderRadius:"10px",background:C.surfaceHigh,border:`1px solid ${C.border}`,color:C.text,fontSize:"18px",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Outfit', sans-serif"}}>←</button>
          <div style={{textAlign:"center"}}>
            <div style={{fontSize:"14px",fontWeight:"600"}}>{hLabel}</div>
            <div style={{fontSize:"12px",color:C.muted,marginTop:"2px"}}>{histOffset===0?"Esta semana":histOffset===-1?"Semana pasada":`Hace ${Math.abs(histOffset)} semanas`}</div>
          </div>
          <button onClick={()=>setHistOffset(histOffset+1)} disabled={histOffset>=0} style={{width:"36px",height:"36px",borderRadius:"10px",background:C.surfaceHigh,border:`1px solid ${C.border}`,color:histOffset>=0?C.hint:C.text,fontSize:"18px",cursor:histOffset>=0?"not-allowed":"pointer",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Outfit', sans-serif"}}>→</button>
        </div>
        <div style={{margin:"0 20px 16px",padding:"20px 24px",background:C.surface,borderRadius:"20px",border:`1px solid ${C.border}`}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",marginBottom:"14px"}}>
            <div style={{fontFamily:"'Space Mono', monospace",fontSize:"36px",fontWeight:"700",color:ha,letterSpacing:"-1px"}}>€{hspent.toFixed(2)}</div>
            <div style={{fontSize:"13px",textAlign:"right"}}>{hrem>=0?<span style={{color:"#00D9A5"}}>Ahorraste €{hrem.toFixed(2)}</span>:<span style={{color:"#FF4757"}}>Pasado €{Math.abs(hrem).toFixed(2)}</span>}</div>
          </div>
          <div style={{height:"6px",borderRadius:"3px",background:C.border,overflow:"hidden"}}>
            <div style={{width:`${Math.min(100,(hspent/WEEKLY)*100)}%`,height:"100%",borderRadius:"3px",background:ha}}/>
          </div>
          <div style={{fontSize:"12px",color:C.muted,marginTop:"8px"}}>de €{WEEKLY.toFixed(2)} presupuesto</div>
        </div>
        {hCats.length>0&&<div style={{margin:"0 20px 16px",padding:"16px 20px",background:C.surface,borderRadius:"18px",border:`1px solid ${C.border}`}}>{hCats.map(c=>(
          <div key={c.id} style={{display:"flex",alignItems:"center",marginBottom:"10px"}}>
            <span style={{fontSize:"16px",marginRight:"10px",width:"22px"}}>{c.icon}</span>
            <div style={{flex:1}}>
              <div style={{display:"flex",justifyContent:"space-between",marginBottom:"3px"}}><span style={{fontSize:"13px",color:C.text}}>{c.label}</span><span style={{fontSize:"13px",fontFamily:"'Space Mono', monospace",color:ha}}>€{c.total.toFixed(2)}</span></div>
              <div style={{height:"3px",borderRadius:"2px",background:C.border,overflow:"hidden"}}><div style={{width:`${Math.min(100,(c.total/WEEKLY)*100)}%`,height:"100%",borderRadius:"2px",background:ha,opacity:0.7}}/></div>
            </div>
          </div>
        ))}</div>}
        {htxns.length===0?<div style={{textAlign:"center",padding:"32px 24px",color:C.muted}}><div style={{fontSize:"32px",marginBottom:"8px"}}>📭</div><div style={{fontSize:"14px"}}>Sin gastos esta semana</div></div>:Object.entries(hG).map(([day,items])=>(
          <div key={day} style={{margin:"0 20px 16px"}}>
            <div style={{fontSize:"12px",fontWeight:"600",color:C.muted,letterSpacing:"0.06em",textTransform:"uppercase",marginBottom:"8px"}}>{day}</div>
            <div style={{background:C.surface,borderRadius:"16px",border:`1px solid ${C.border}`,overflow:"hidden"}}>
              {items.map((t,i)=>{const c=getCat(t.category);return(
                <div key={t.id} style={{display:"flex",alignItems:"center",padding:"12px 16px",borderBottom:i<items.length-1?`1px solid ${C.border}`:"none"}}>
                  <div style={{width:"36px",height:"36px",borderRadius:"10px",background:C.surfaceHigh,display:"flex",alignItems:"center",justifyContent:"center",fontSize:"18px",marginRight:"12px",flexShrink:0}}>{c.icon}</div>
                  <div style={{flex:1}}><div style={{fontSize:"14px",fontWeight:"500"}}>{c.label}</div>{t.note&&<div style={{fontSize:"12px",color:C.muted}}>{t.note}</div>}</div>
                  <div style={{fontFamily:"'Space Mono', monospace",fontSize:"14px",fontWeight:"700",color:"#FF4757"}}>–€{t.amount.toFixed(2)}</div>
                </div>
              );})}
            </div>
          </div>
        ))}
      </div>
    );
  };

  // ═══════════════════════════════════════════════════
  //  RENDER: SUBS + CONFIG
  // ═══════════════════════════════════════════════════
  const renderSubs = () => {
    const freeMonthly = cfg.income - fixedTotal;
    const computedW   = Math.max(0, freeMonthly/4.33);
    const budgetOk    = freeMonthly >= 0;
    return(
      <div style={{paddingBottom:"60px"}}>
        <div style={{display:"flex",alignItems:"center",padding:"52px 24px 20px"}}>{renderBackBtn({target:"home"})}<div><div style={{fontSize:"17px",fontWeight:"600"}}>⚙️ Presupuesto y fijos</div><div style={{fontSize:"12px",color:C.muted,marginTop:"2px"}}>Edita ingresos, fijos y presupuesto</div></div></div>

        {/* Budget config card */}
        <div style={{margin:"0 20px 20px",padding:"20px",background:C.surface,borderRadius:"20px",border:`1px solid ${C.border}`}}>
          <div style={{fontSize:"12px",color:C.muted,fontWeight:"600",letterSpacing:"0.06em",textTransform:"uppercase",marginBottom:"14px"}}>Tu presupuesto</div>

          {/* Income */}
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",paddingBottom:"12px",borderBottom:`1px solid ${C.border}`,marginBottom:"12px"}}>
            <span style={{fontSize:"14px",color:C.muted}}>💰 Ingreso mensual</span>
            {editIncome?(
              <div style={{display:"flex",gap:"8px",alignItems:"center"}}>
                <input type="number" value={incomeInput} onChange={e=>setIncomeInput(e.target.value)} style={{width:"90px",padding:"6px 10px",borderRadius:"8px",background:C.bg,border:"1px solid #00D9A5",color:C.text,fontSize:"14px",fontFamily:"'Space Mono', monospace",outline:"none",textAlign:"right"}} autoFocus/>
                <button onClick={async()=>{const v=parseFloat(incomeInput);if(v>0){await updateCfg({income:v});setEditIncome(false);popToast("✓ Ingreso actualizado");}}} style={{padding:"6px 12px",borderRadius:"8px",background:"#00D9A5",border:"none",color:"#000",fontSize:"13px",fontWeight:"700",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>✓</button>
                <button onClick={()=>setEditIncome(false)} style={{padding:"6px 10px",borderRadius:"8px",background:C.surfaceHigh,border:`1px solid ${C.border}`,color:C.muted,fontSize:"13px",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>✕</button>
              </div>
            ):(
              <button onClick={()=>{setIncomeInput(String(cfg.income));setEditIncome(true);}} style={{background:"transparent",border:"none",cursor:"pointer",display:"flex",alignItems:"center",gap:"6px"}}>
                <span style={{fontFamily:"'Space Mono', monospace",fontSize:"15px",fontWeight:"700",color:"#00D9A5"}}>€{cfg.income.toFixed(2)}</span>
                <span style={{fontSize:"11px",color:C.hint}}>✏️</span>
              </button>
            )}
          </div>

          {/* Fixed */}
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",paddingBottom:"12px",borderBottom:`1px solid ${C.border}`,marginBottom:"12px"}}>
            <span style={{fontSize:"14px",color:C.muted}}>🔁 Gastos fijos activos</span>
            <span style={{fontFamily:"'Space Mono', monospace",fontSize:"15px",fontWeight:"700",color:"#FF4757"}}>–€{fixedTotal.toFixed(2)}</span>
          </div>

          {/* Free monthly */}
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",paddingBottom:"12px",borderBottom:`1px solid ${C.border}`,marginBottom:"12px"}}>
            <span style={{fontSize:"14px",color:C.muted}}>Variable mensual</span>
            <span style={{fontFamily:"'Space Mono', monospace",fontSize:"15px",fontWeight:"700",color:budgetOk?"#00D9A5":"#FF4757"}}>{budgetOk?"":"–"}€{Math.abs(freeMonthly).toFixed(2)}</span>
          </div>

          {/* Income < fixed warning */}
          {!budgetOk&&<div style={{padding:"10px 12px",background:"rgba(255,71,87,0.08)",border:"1px solid rgba(255,71,87,0.3)",borderRadius:"10px",fontSize:"13px",color:"#FF4757",marginBottom:"12px"}}>⚠️ Tus gastos fijos superan tu ingreso. Revisa y desactiva alguno.</div>}

          {/* Weekly */}
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
            <div>
              <div style={{fontSize:"14px",color:C.text,fontWeight:"600"}}>Presupuesto semanal</div>
              <div style={{fontSize:"11px",color:cfg.weeklyOverride?"#FFBB00":C.hint,marginTop:"2px"}}>{cfg.weeklyOverride?"ajustado manualmente":"automático (÷ 4.33 semanas)"}</div>
            </div>
            <div style={{textAlign:"right"}}>
              {cfg.weeklyOverride?(
                <div style={{display:"flex",gap:"6px",alignItems:"center",flexWrap:"wrap",justifyContent:"flex-end"}}>
                  <input type="number" value={weeklyInput} onChange={e=>setWeeklyInput(e.target.value)} style={{width:"80px",padding:"6px 10px",borderRadius:"8px",background:C.bg,border:"1px solid #FFBB00",color:C.text,fontSize:"14px",fontFamily:"'Space Mono', monospace",outline:"none",textAlign:"right"}} autoFocus/>
                  <button onClick={async()=>{const v=parseFloat(weeklyInput);if(v>0){await updateCfg({weeklyManual:v});popToast("✓ Semanal guardado");}}} style={{padding:"6px 10px",borderRadius:"8px",background:"#FFBB00",border:"none",color:"#000",fontSize:"13px",fontWeight:"700",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>✓</button>
                  <button onClick={async()=>{await updateCfg({weeklyOverride:false});popToast("Usando automático");}} style={{padding:"5px 8px",borderRadius:"8px",background:C.surfaceHigh,border:`1px solid ${C.border}`,color:C.muted,fontSize:"11px",cursor:"pointer",fontFamily:"'Outfit', sans-serif",marginTop:"4px"}}>Usar auto</button>
                </div>
              ):(
                <div style={{display:"flex",alignItems:"center",gap:"8px"}}>
                  <span style={{fontFamily:"'Space Mono', monospace",fontSize:"17px",fontWeight:"700",color:"#00D9A5"}}>€{computedW.toFixed(2)}</span>
                  <button onClick={()=>{setWeeklyInput(computedW.toFixed(2));updateCfg({weeklyOverride:true,weeklyManual:computedW});}} style={{padding:"4px 10px",borderRadius:"8px",background:C.surfaceHigh,border:`1px solid ${C.border}`,color:C.muted,fontSize:"11px",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>Ajustar</button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Subs list */}
        <div style={{margin:"0 20px 14px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <div style={{fontSize:"12px",color:C.muted,fontWeight:"600",letterSpacing:"0.06em",textTransform:"uppercase"}}>Gastos fijos · {subs.filter(s=>s.active).length} activos</div>
          <div style={{fontSize:"12px",color:C.hint}}>Toca para editar</div>
        </div>

        <div style={{margin:"0 20px"}}>
          {subs.map((s,i)=>{
            const isEd = editingSubId===s.id;
            const r0 = i===0?"16px 16px 0 0":"0"; const rN = (i===subs.length-1&&!addingNew)?"0 0 16px 16px":"0";
            return(
              <div key={s.id} style={{background:isEd?C.surfaceHigh:C.surface,borderRadius:`${r0} ${rN}`,border:`1px solid ${C.border}`,borderTop:i>0?"none":`1px solid ${C.border}`,overflow:"hidden"}}>
                {!isEd&&(
                  <div onClick={()=>{setEditingSubId(s.id);setEditForm({name:s.name,amount:String(s.amount),icon:s.icon,billingDay:String(s.billingDay||1),active:s.active});setConfirmDelSub(null);}} style={{display:"flex",alignItems:"center",padding:"13px 16px",cursor:"pointer",opacity:s.active?1:0.45}}>
                    <span style={{fontSize:"20px",marginRight:"12px",width:"26px",flexShrink:0}}>{s.icon}</span>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:"14px",fontWeight:"500",color:s.active?C.text:C.muted,textDecoration:s.active?"none":"line-through",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{s.name}</div>
                    </div>
                    <div style={{fontSize:"11px",color:C.hint,marginRight:"10px",flexShrink:0}}>día {s.billingDay||"?"}</div>
                    <div style={{fontFamily:"'Space Mono', monospace",fontSize:"13px",color:s.active?"#FF4757":C.hint,flexShrink:0}}>€{s.amount.toFixed(2)}</div>
                  </div>
                )}
                {isEd&&(
                  <div style={{padding:"16px"}}>
                    <div style={{...labelSt,marginBottom:"8px"}}>Icono</div>
                    {renderIconPicker(editForm.icon, v=>setEditForm({...editForm,icon:v}))}
                    <div style={labelSt}>Nombre</div>
                    <input value={editForm.name||""} onChange={e=>setEditForm({...editForm,name:e.target.value})} style={inputSt}/>
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"12px",marginTop:"12px"}}>
                      <div><div style={labelSt}>Importe (€)</div><input type="number" value={editForm.amount||""} onChange={e=>setEditForm({...editForm,amount:e.target.value})} style={inputSt}/></div>
                      <div><div style={labelSt}>Día de cobro</div><input type="number" min="1" max="31" value={editForm.billingDay||""} onChange={e=>setEditForm({...editForm,billingDay:e.target.value})} style={inputSt}/></div>
                    </div>
                    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",margin:"14px 0"}}>
                      <span style={{fontSize:"13px",color:C.muted}}>Activo</span>
                      <button onClick={()=>setEditForm({...editForm,active:!editForm.active})} style={{width:"44px",height:"24px",borderRadius:"12px",background:editForm.active?"#00D9A5":C.border,border:"none",cursor:"pointer",position:"relative",transition:"background 0.2s"}}>
                        <div style={{width:"18px",height:"18px",borderRadius:"50%",background:"#fff",position:"absolute",top:"3px",left:editForm.active?"23px":"3px",transition:"left 0.2s"}}/>
                      </button>
                    </div>
                    {confirmDelSub===s.id?(
                      <div style={{padding:"12px",background:"rgba(255,71,87,0.08)",border:"1px solid rgba(255,71,87,0.3)",borderRadius:"12px",marginBottom:"10px"}}>
                        <div style={{fontSize:"13px",color:"#FF4757",fontWeight:"600",marginBottom:"10px"}}>¿Eliminar {s.name}?</div>
                        <div style={{display:"flex",gap:"8px"}}>
                          <button onClick={()=>removeSub(s.id)} style={{flex:1,height:"38px",borderRadius:"10px",background:"#FF4757",border:"none",color:"#fff",fontSize:"13px",fontWeight:"700",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>Sí, eliminar</button>
                          <button onClick={()=>setConfirmDelSub(null)} style={{flex:1,height:"38px",borderRadius:"10px",background:C.bg,border:`1px solid ${C.border}`,color:C.muted,fontSize:"13px",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>Cancelar</button>
                        </div>
                      </div>
                    ):(
                      <div style={{display:"flex",gap:"8px"}}>
                        <button onClick={()=>commitSub(s.id,editForm)} style={{flex:1,height:"44px",borderRadius:"12px",background:"#00D9A5",border:"none",color:"#000",fontSize:"14px",fontWeight:"700",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>✓ Guardar</button>
                        <button onClick={()=>setEditingSubId(null)} style={{height:"44px",padding:"0 14px",borderRadius:"12px",background:C.bg,border:`1px solid ${C.border}`,color:C.muted,fontSize:"14px",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>✕</button>
                        <button onClick={()=>setConfirmDelSub(s.id)} style={{height:"44px",padding:"0 14px",borderRadius:"12px",background:"rgba(255,71,87,0.1)",border:"1px solid rgba(255,71,87,0.3)",color:"#FF4757",fontSize:"14px",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>🗑</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Add new sub */}
          {addingNew&&(
            <div style={{background:C.surfaceHigh,borderRadius:subs.length===0?"16px":"0 0 16px 16px",border:`1px solid ${C.border}`,borderTop:subs.length>0?"none":`1px solid ${C.border}`,padding:"16px"}}>
              <div style={{fontSize:"13px",color:"#00D9A5",fontWeight:"600",marginBottom:"12px"}}>+ Nuevo gasto fijo</div>
              <div style={labelSt}>Icono</div>
              {renderIconPicker(newForm.icon, v=>setNewForm({...newForm,icon:v}))}
              <div style={labelSt}>Nombre</div>
              <input value={newForm.name} onChange={e=>setNewForm({...newForm,name:e.target.value})} placeholder="Ej: Seguro médico" style={inputSt}/>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"12px",marginTop:"12px"}}>
                <div><div style={labelSt}>Importe (€)</div><input type="number" value={newForm.amount} onChange={e=>setNewForm({...newForm,amount:e.target.value})} placeholder="0.00" style={inputSt}/></div>
                <div><div style={labelSt}>Día de cobro</div><input type="number" min="1" max="31" value={newForm.billingDay} onChange={e=>setNewForm({...newForm,billingDay:e.target.value})} style={inputSt}/></div>
              </div>
              <div style={{display:"flex",gap:"8px",marginTop:"14px"}}>
                <button onClick={addSub} disabled={!newForm.name.trim()||!newForm.amount} style={{flex:1,height:"44px",borderRadius:"12px",background:newForm.name.trim()&&newForm.amount?"#00D9A5":C.border,border:"none",color:"#000",fontSize:"14px",fontWeight:"700",cursor:newForm.name.trim()&&newForm.amount?"pointer":"not-allowed",fontFamily:"'Outfit', sans-serif"}}>Añadir</button>
                <button onClick={()=>setAddingNew(false)} style={{height:"44px",padding:"0 14px",borderRadius:"12px",background:C.bg,border:`1px solid ${C.border}`,color:C.muted,fontSize:"14px",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>Cancelar</button>
              </div>
            </div>
          )}
        </div>

        {!addingNew&&<button onClick={()=>{setAddingNew(true);setEditingSubId(null);}} style={{display:"block",margin:"12px 20px 0",width:"calc(100% - 40px)",height:"48px",borderRadius:"14px",background:"transparent",border:`1px dashed ${C.border}`,color:C.muted,fontSize:"14px",fontWeight:"600",cursor:"pointer",fontFamily:"'Outfit', sans-serif"}}>+ Añadir gasto fijo</button>}
      </div>
    );
  };

  // ═══════════════════════════════════════════════════
  //  RENDER: MENSUAL
  // ═══════════════════════════════════════════════════
  const renderMensual = () => {
    const {s:ms,e:me} = monthBounds();
    const mTxns  = txns.filter(t=>{const d=new Date(t.date);return d>=ms&&d<=me;});
    const mSpent = mTxns.reduce((a,t)=>a+t.amount,0);
    const libre  = cfg.income - fixedTotal - mSpent;
    const mCats  = CATS.map(c=>({...c,total:mTxns.filter(t=>t.category===c.id).reduce((s,t)=>s+t.amount,0)})).filter(c=>c.total>0).sort((a,b)=>b.total-a.total);
    const now = new Date(), din=new Date(now.getFullYear(),now.getMonth()+1,0).getDate(), dom=now.getDate();
    const rate = mSpent/dom, proj = rate*din, maxVar = cfg.income-fixedTotal;
    const monthName = now.toLocaleDateString("es-ES",{month:"long",year:"numeric"});
    const row = (l,v,c)=><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"12px 0",borderBottom:`1px solid ${C.border}`}}><span style={{fontSize:"14px",color:C.muted}}>{l}</span><span style={{fontFamily:"'Space Mono', monospace",fontSize:"15px",fontWeight:"700",color:c}}>{v}</span></div>;
    return(
      <div style={{paddingBottom:"40px"}}>
        <div style={{display:"flex",alignItems:"center",padding:"52px 24px 20px"}}>{renderBackBtn({target:"home"})}<div><div style={{fontSize:"17px",fontWeight:"600"}}>📊 Vista mensual</div><div style={{fontSize:"12px",color:C.muted,marginTop:"2px",textTransform:"capitalize"}}>{monthName}</div></div></div>
        <div style={{margin:"0 20px 16px",padding:"20px 24px",background:C.surface,borderRadius:"20px",border:`1px solid ${C.border}`}}>
          {row("💰 Ingreso" v={`+€${cfg.income.toFixed(2)}`} c="#00D9A5"/>
          {row("🔁 Gastos fijos" v={`–€${fixedTotal.toFixed(2)}`} c="#FF4757"/>
          {row("🛒 Variable registrado" v={`–€${mSpent.toFixed(2)}`} c="#FF4757"/>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"14px 0 0"}}>
            <span style={{fontSize:"14px",fontWeight:"600",color:C.text}}>Libre estimado</span>
            <span style={{fontFamily:"'Space Mono', monospace",fontSize:"20px",fontWeight:"700",color:libre>=0?"#00D9A5":"#FF4757"}}>{libre>=0?"+":"–"}€{Math.abs(libre).toFixed(2)}</span>
          </div>
        </div>
        <div style={{margin:"0 20px 16px",padding:"16px 20px",background:C.surface,borderRadius:"16px",border:`1px solid ${C.border}`}}>
          <div style={{fontSize:"12px",color:C.muted,fontWeight:"600",letterSpacing:"0.06em",textTransform:"uppercase",marginBottom:"10px"}}>Proyección a fin de mes</div>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div><div style={{fontSize:"12px",color:C.muted}}>Ritmo actual</div><div style={{fontFamily:"'Space Mono', monospace",fontSize:"16px",color:C.text}}>€{rate.toFixed(2)}/día</div></div>
            <div style={{textAlign:"right"}}><div style={{fontSize:"12px",color:C.muted}}>A fin de mes</div><div style={{fontFamily:"'Space Mono', monospace",fontSize:"16px",color:proj>maxVar?"#FF4757":"#00D9A5"}}>€{proj.toFixed(2)}</div></div>
          </div>
          <div style={{fontSize:"11px",color:C.hint,marginTop:"8px"}}>Día {dom} de {din} · límite variable: €{maxVar.toFixed(2)}</div>
        </div>
        {mCats.length>0&&<div style={{margin:"0 20px"}}><div style={{fontSize:"12px",color:C.muted,fontWeight:"600",letterSpacing:"0.06em",textTransform:"uppercase",marginBottom:"10px",paddingLeft:"4px"}}>Este mes por categoría</div><div style={{background:C.surface,borderRadius:"18px",border:`1px solid ${C.border}`}}>{mCats.map((c,i)=><div key={c.id} style={{display:"flex",alignItems:"center",padding:"12px 16px",borderBottom:i<mCats.length-1?`1px solid ${C.border}`:"none"}}><span style={{fontSize:"18px",marginRight:"10px"}}>{c.icon}</span><span style={{flex:1,fontSize:"14px",color:C.text}}>{c.label}</span><span style={{fontFamily:"'Space Mono', monospace",fontSize:"14px",color:"#FF4757"}}>€{c.total.toFixed(2)}</span></div>)}</div></div>}
      </div>
    );
  };

  // ═══════════════════════════════════════════════════
  //  RENDER: MONDAY MODAL
  // ═══════════════════════════════════════════════════
  const renderMondayModal = () => {
    if (!mondayModal||!lastWeekStats) return null;
    const {totalSpent,byCategory} = lastWeekStats; const saved=WEEKLY-totalSpent; const ok=saved>=0;
    return(
      <div style={{position:"absolute",top:0,left:0,right:0,bottom:0,minHeight:"100vh",background:"rgba(0,0,0,0.78)",display:"flex",alignItems:"flex-end",zIndex:100}}>
        <div style={{width:"100%",background:C.surface,borderRadius:"24px 24px 0 0",padding:"28px 24px 44px",border:`1px solid ${C.border}`,borderBottom:"none"}}>
          <div style={{fontSize:"32px",marginBottom:"8px"}}>{ok?"🎉":"📊"}</div>
          <div style={{fontSize:"18px",fontWeight:"700",marginBottom:"4px"}}>{ok?"Semana pasada: cerrada bien":"Resumen semana pasada"}</div>
          <div style={{fontSize:"13px",color:C.muted,marginBottom:"20px"}}>{ok?`Ahorraste €${saved.toFixed(2)} 💚`:`Te pasaste €${Math.abs(saved).toFixed(2)}`}</div>
          <div style={{display:"flex",justifyContent:"space-between",padding:"12px 0",borderBottom:`1px solid ${C.border}`,marginBottom:"4px"}}><span style={{fontSize:"14px",fontWeight:"600"}}>Total gastado</span><span style={{fontFamily:"'Space Mono', monospace",fontSize:"16px",fontWeight:"700",color:ok?"#00D9A5":"#FF4757"}}>€{totalSpent.toFixed(2)} / €{WEEKLY.toFixed(2)}</span></div>
          {byCategory.map(c=><div key={c.id} style={{display:"flex",justifyContent:"space-between",padding:"10px 0",borderBottom:`1px solid ${C.border}`}}><span style={{fontSize:"14px",color:C.text}}>{c.icon} {c.label}</span><span style={{fontFamily:"'Space Mono', monospace",fontSize:"14px",color:C.muted}}>€{c.total.toFixed(2)}</span></div>)}
          <button onClick={()=>setMondayModal(false)} style={{width:"100%",height:"54px",borderRadius:"16px",background:ok?"#00D9A5":C.surfaceHigh,border:"none",color:ok?"#000":C.text,fontSize:"16px",fontWeight:"700",cursor:"pointer",fontFamily:"'Outfit', sans-serif",marginTop:"20px"}}>{ok?"¡A por esta semana! 💪":"Entendido, esta semana mejor"}</button>
        </div>
      </div>
    );
  };

  // ═══════════════════════════════════════════════════
  //  ROOT RENDER
  // ═══════════════════════════════════════════════════
  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800&family=Space+Mono:wght@400;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        button { transition: transform 0.1s, background 0.15s; }
        button:active { transform: scale(0.96); }
        input::placeholder, textarea::placeholder { color: #2D3748; }
        textarea { scrollbar-width: none; }
        ::-webkit-scrollbar { display: none; }
        @keyframes fadePulse { 0%,100%{ opacity:.3; } 50%{ opacity:1; } }
        input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; }
      `}</style>
      <div style={base}>
        {view==="home"      && renderHome()}
        {view==="add"       && renderAdd()}
        {view==="puedo"     && renderPuedo()}
        {view==="freno"     && renderFreno()}
        {view==="historial" && renderHistorial()}
        {view==="subs"      && renderSubs()}
        {view==="mensual"   && renderMensual()}
        {view==="home"      && renderMondayModal()}
        {toast && <div style={{position:"fixed",bottom:"28px",left:"50%",transform:"translateX(-50%)",background:C.surfaceHigh,border:`1px solid ${C.border}`,padding:"12px 22px",borderRadius:"14px",fontSize:"14px",fontWeight:"500",color:C.text,whiteSpace:"nowrap",zIndex:999,boxShadow:"0 8px 32px rgba(0,0,0,0.6)"}}>{toast}</div>}
      </div>
    </>
  );
}
