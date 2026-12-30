import React,{useEffect,useState,useRef}from'react'
import{createRoot}from'react-dom/client'
import{BarChart,Bar,XAxis,YAxis,Tooltip,ResponsiveContainer,CartesianGrid,PieChart,Pie,Cell,Legend}from'recharts'
import{supabase,login,logout,getSession,getPerfil,syncAll,upsertRow,deleteRow,registrar,llamarApi}from'./lib/supabase'
import{subirImagenCloudinary}from'./lib/cloudinary'
import'./style.css'

const uid=()=>crypto.randomUUID()
const now=()=>new Date().toISOString()
const money=n=>Number(n||0).toLocaleString('es-CO')
const getLocal=k=>JSON.parse(localStorage.getItem(k)||'[]')
const setLocal=(k,v)=>localStorage.setItem(k,JSON.stringify(v))
const low=p=>Number(p.stock||0)<=Number(p.stock_min||0)
const zero=p=>Number(p.stock||0)<=0
const estBadge=e=>({Ingresó:'hi','En reparación':'warn','Esperando repuesto':'bad',Lista:'ok',Entregada:'ok',Cancelada:''}[e]||'')
const fmtDate=d=>d?new Date(d).toLocaleDateString('es-CO',{day:'2-digit',month:'short',year:'2-digit'}):'-'

let TALLER='TallerYa'
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))

const ICONOS={
  inicio:'M3 11l9-8 9 8M5 10v10h14V10',
  taller:'M14.5 6.5a4 4 0 0 0-5.3 5L3 17.7 6.3 21l6.2-6.2a4 4 0 0 0 5-5.3L15 12l-3-3z',
  ventas:'M12 3v18M17 6.5H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6',
  inventario:'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  bajo:'M12 4l10 17H2zM12 10v5M12 18v.01',
  clientes:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  gastos:'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM8 8h8M8 12h8',
  reportes:'M4 20V10M10 20V4M16 20v-7M22 20H2',
  backup:'M12 3v12M7 11l5 5 5-5M4 21h16',
  auditoria:'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  cuenta:'M3 6h18v12H3zM3 10h18M7 15h4'
}
function Icono({n}){return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICONOS[n]}/></svg>}
const Placa=({v})=>v?<span className="placa">{v}</span>:null

const aviso=m=>window.dispatchEvent(new CustomEvent('aviso',{detail:String(m)}))
function Avisos(){
  const[m,setM]=useState('')
  useEffect(()=>{let t;const f=e=>{setM(e.detail);clearTimeout(t);t=setTimeout(()=>setM(''),4000)};window.addEventListener('aviso',f);return()=>{window.removeEventListener('aviso',f);clearTimeout(t)}},[])
  return <div className="avisos" role="status">{m&&<div className="aviso">{m}</div>}</div>
}

function Stat({t,v,sub,color}){
  return <div className="stat">
    <small>{t}</small>
    <b style={color?{color}:{}}>{v}</b>
    {sub&&<span className="sub">{sub}</span>}
  </div>
}

function App(){
  const[session,setSession]=useState(null),[perfil,setPerfil]=useState(null),[screen,setScreen]=useState('inicio'),[sync,setSync]=useState('Local'),[last,setLast]=useState('')
  const[email,setEmail]=useState(''),[password,setPassword]=useState('')
  const[productos,setProductos]=useState(getLocal('productos')),[categorias,setCategorias]=useState(getLocal('categorias')),[ventas,setVentas]=useState(getLocal('ventas')),[servicios,setServicios]=useState(getLocal('servicios')),[clientes,setClientes]=useState(getLocal('clientes')),[gastos,setGastos]=useState(getLocal('gastos'))
  const setters={productos:setProductos,categorias:setCategorias,ventas:setVentas,servicios:setServicios,clientes:setClientes,gastos:setGastos}
  const esAdmin=perfil?.rol==='admin'
  TALLER=perfil?.talleres?.nombre||'TallerYa'
  const activo=!perfil?.talleres||new Date(perfil.talleres.pagado_hasta)>new Date()
  const recargarPerfil=async()=>setPerfil(await getPerfil())
  useEffect(()=>{if(!session)return;const t=setInterval(recargarPerfil,10000);return()=>clearInterval(t)},[session])
  const bloqueado=()=>{if(activo)return false;aviso('Tu plan venció. Renuévalo en Cuenta para seguir registrando.');return true}
  const doSync=async()=>{if(!session){setSync('Local');return}try{setSync('Sincronizando');await syncAll(setters);setLast(new Date().toLocaleTimeString());setSync('Online')}catch(e){console.error(e);setSync('Error')}}
  useEffect(()=>{(async()=>{const s=await getSession();setSession(s);if(s){const p=await getPerfil();setPerfil(p);await doSync()}})()},[])
  useEffect(()=>{const t=setInterval(doSync,10000);window.addEventListener('online',doSync);const c=supabase.channel('global').on('postgres_changes',{event:'*',schema:'public'},()=>doSync()).subscribe();return()=>{clearInterval(t);window.removeEventListener('online',doSync);supabase.removeChannel(c)}},[session])
  const save=async(table,row,setter,data)=>{if(bloqueado())return;const list=[row,...data.filter(x=>x.id!==row.id)];setter(list);setLocal(table,list);try{setSync('Sincronizando');await upsertRow(table,row);await doSync()}catch(e){console.error(e);setSync('Parcial');aviso('Guardado local. Falló Supabase.')}}
  const remove=async(table,id,setter,data)=>{if(bloqueado())return;if(!confirm('¿Eliminar este registro?'))return;try{await deleteRow(table,id);const list=data.filter(x=>x.id!==id);setter(list);setLocal(table,list);await doSync();return true}catch(e){console.error(e);aviso('No se pudo eliminar')}}
  const handleLogin=async()=>{try{const d=await login(email,password);setSession(d.session);const p=await getPerfil();setPerfil(p);await doSync()}catch(e){aviso('Correo o contraseña incorrectos')}}
  const handleLogout=async()=>{await logout();localStorage.clear();sessionStorage.clear();location.reload()}
  const handleRegister=async nombre=>{if(!nombre.trim())return aviso('Escribe el nombre del taller');if(password.length<8)return aviso('La contraseña debe tener mínimo 8 caracteres');try{const d=await registrar(nombre.trim(),email,password);if(!d.session)return aviso('Revisa tu correo para confirmar la cuenta y luego ingresa.');location.reload()}catch(e){aviso('No se pudo crear la cuenta')}}
  if(!session)return <Login email={email} setEmail={setEmail} password={password} setPassword={setPassword} onLogin={handleLogin} onRegister={handleRegister}/>
  const nav=[['inicio','Inicio'],['taller','Órdenes'],['ventas','Ventas'],['inventario','Inventario'],['bajo','Bajo stock'],['clientes','Clientes']]
  const navAdm=[['gastos','Gastos'],['reportes','Reportes'],['backup','Copias'],['auditoria','Historial'],['cuenta','Cuenta']]
  return <div className="app">
    <Header perfil={perfil} sync={sync} last={last} onSync={doSync} onLogout={handleLogout}/>
    <main>
      {!activo&&<div className="card" style={{textAlign:'center'}}><p><b style={{color:'var(--danger)'}}>Tu plan venció.</b> Puedes consultar tus datos, pero no modificarlos.</p>{esAdmin&&<button onClick={()=>setScreen('cuenta')} style={{marginTop:'10px'}}>Pagar ahora</button>}</div>}
      <div className="screen-shell" key={screen}>
        {screen==='inicio'&&<Dashboard productos={productos} ventas={ventas} servicios={servicios} gastos={gastos} esAdmin={esAdmin} ir={setScreen}/>}
        {screen==='inventario'&&<Inventario productos={productos} setProductos={setProductos} categorias={categorias} setCategorias={setCategorias} save={save} remove={remove}/>}
        {screen==='bajo'&&<BajoStock productos={productos} categorias={categorias} setScreen={setScreen}/>}
        {screen==='ventas'&&<Ventas clientes={clientes} productos={productos} setProductos={setProductos} ventas={ventas} setVentas={setVentas} save={save}/>}
        {screen==='taller'&&<Taller productos={productos} setProductos={setProductos} servicios={servicios} setServicios={setServicios} clientes={clientes} save={save} remove={remove}/>}
        {screen==='clientes'&&<Clientes clientes={clientes} setClientes={setClientes} save={save} remove={remove}/>}
        {screen==='gastos'&&esAdmin&&<Gastos gastos={gastos} setGastos={setGastos} save={save} remove={remove}/>}
        {screen==='reportes'&&esAdmin&&<Reportes ventas={ventas} servicios={servicios} gastos={gastos}/>}
        {screen==='backup'&&esAdmin&&<Backup data={{productos,categorias,ventas,servicios,clientes,gastos}}/>}
        {screen==='auditoria'&&esAdmin&&<Auditoria/>}
        {screen==='cuenta'&&esAdmin&&<Cuenta perfil={perfil} recargar={recargarPerfil}/>}
        {!esAdmin&&['gastos','reportes','backup','auditoria','cuenta'].includes(screen)&&<div className="card" style={{textAlign:'center',padding:'40px'}}><p style={{fontSize:'40px',marginBottom:'12px'}}>🔒</p><h2>Acceso Restringido</h2><p>Solo los administradores pueden ver esta sección.</p></div>}
      </div>
    </main>
    <nav className="bottom">
      {nav.map(([k,l])=><button key={k} className={screen===k?'active':''} onClick={()=>setScreen(k)}><Icono n={k}/><span>{l}</span></button>)}
      {esAdmin&&navAdm.map(([k,l])=><button key={k} className={screen===k?'active':''} onClick={()=>setScreen(k)}><Icono n={k}/><span>{l}</span></button>)}
    </nav>
  </div>
}

function Login({email,setEmail,password,setPassword,onLogin,onRegister}){
  const[nuevo,setNuevo]=useState(false),[nombre,setNombre]=useState('')
  const enviar=()=>nuevo?onRegister(nombre):onLogin()
  return <div className="login">
    <div className="login-card">
      <img src="/logo.svg" alt="TallerYa" className="login-logo"/>
      <p className="login-sub">Tu taller en orden</p>
      {nuevo&&<input placeholder="Nombre del taller" value={nombre} onChange={e=>setNombre(e.target.value)}/>}
      <input placeholder="Correo electrónico" value={email} onChange={e=>setEmail(e.target.value)} onKeyDown={e=>e.key==='Enter'&&enviar()}/>
      <input placeholder="Contraseña" type="password" value={password} onChange={e=>setPassword(e.target.value)} onKeyDown={e=>e.key==='Enter'&&enviar()}/>
      <button onClick={enviar}>{nuevo?'Crear cuenta':'Ingresar'}</button>
      <button className="sec" onClick={()=>setNuevo(!nuevo)}>{nuevo?'Ya tengo cuenta':'Crear cuenta de mi taller (1 mes gratis)'}</button>
    </div>
  </div>
}

function Header({perfil,sync,last,onSync,onLogout}){
  const[spinning,setSpinning]=useState(false)
  const dotCls=sync==='Online'?'dot online':sync==='Sincronizando'?'dot syncing':sync==='Error'||sync==='Parcial'?'dot err':'dot'
  const handleSync=()=>{setSpinning(true);onSync();setTimeout(()=>setSpinning(false),500)}
  return <header>
    <div className="header-inner">
      <div className="brand">
        <img src="/icono.svg" alt="Logo" className="brand-logo"/>
        <div className="brand-text">
          <span className="t1">{TALLER}</span>
          <span className="t2">TallerYa</span>
        </div>
      </div>
      <div className="hright">
        {perfil?.rol&&<span className="role-pill">{perfil.rol}</span>}
        <div className="sync-info">
          <div className={dotCls}/>
          <span className="muted">{sync}{last&&` · ${last}`}</span>
        </div>
        <button className={`icon-btn ${spinning?'spin':''}`} onClick={handleSync} title="Sincronizar">⟳</button>
        <button className="sec" onClick={onLogout} style={{fontSize:'12px',padding:'6px 14px'}}>Salir</button>
      </div>
    </div>
  </header>
}

function Dashboard({productos,ventas,servicios,gastos,esAdmin,ir}){
  const enTaller=servicios.filter(s=>!['Entregada','Cancelada'].includes(s.estado))
  const porCobrar=ventas.filter(v=>v.pago==='Pendiente').reduce((a,b)=>a+Number(b.total||0),0)+servicios.filter(s=>s.pago!=='Pagado'&&s.estado!=='Cancelada').reduce((a,b)=>a+Number(b.total||0),0)
  const rep=ventas.reduce((a,b)=>a+Number(b.total||0),0)
  const tall=servicios.reduce((a,b)=>a+Number(b.total||0),0)
  const gas=gastos.reduce((a,b)=>a+Number(b.valor||0),0)
  const gan=rep+tall-gas
  const activas=servicios.filter(s=>!['Entregada','Cancelada'].includes(s.estado)).length
  const barData=[{name:'Repuestos',valor:rep},{name:'Taller',valor:tall},{name:'Gastos',valor:gas}]
  const pieData=[{name:'Repuestos',value:rep,fill:'#ff6a13'},{name:'Taller',value:tall,fill:'#f6c500'},{name:'Gastos',value:gas,fill:'#e63946'}]
  return <section>
    <h1>Resumen del taller</h1>
    <div className="card">
      <div className="card-header"><h2>Motos en el taller</h2><button className="sec" onClick={()=>ir('taller')}>Ver órdenes</button></div>
      {enTaller.length===0?<p>No hay motos en el taller.</p>:enTaller.slice(0,6).map(o=><div className="mini-row" key={o.id}><span className="moto"><Placa v={o.placa}/> <b>{o.moto}</b></span><span className={`badge ${estBadge(o.estado)}`}>{o.estado}</span></div>)}
    </div>
    <Stat t="Por cobrar" v={`$${money(porCobrar)}`} sub="ventas y órdenes pendientes"/>
    {esAdmin&&<div className="grid3">
      <Stat t="Ganancia neta" v={`$${money(gan)}`} sub={gan>=0?'↑ Rentable':'↓ Negativo'} color={gan>=0?'var(--success)':'var(--danger)'}/>
      <Stat t="Bajo stock" v={productos.filter(low).length} sub="productos" color={productos.filter(low).length>0?'var(--warn)':undefined}/>
      <Stat t="Órdenes activas" v={activas} sub="en taller" color="var(--blue)"/>
    </div>}
    {esAdmin&&<>
    <div className="grid2" style={{marginTop:'14px'}}>
      <div className="card chart">
        <h2>Ingresos vs Gastos</h2>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={barData} margin={{top:4,right:10,left:0,bottom:0}}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--b1)"/>
            <XAxis dataKey="name" tick={{fill:'var(--muted)',fontFamily:'Barlow',fontWeight:600,fontSize:13}} axisLine={false} tickLine={false}/>
            <YAxis tick={{fill:'var(--muted)',fontFamily:'Barlow',fontSize:11}} axisLine={false} tickLine={false} tickFormatter={v=>`$${(v/1000).toFixed(0)}k`}/>
            <Tooltip contentStyle={{background:'var(--s2)',border:'1px solid var(--b2)',borderRadius:'8px',color:'var(--text)'}} formatter={v=>[`$${money(v)}`,'Valor']}/>
            <Bar dataKey="valor" fill="var(--blue)" radius={[6,6,0,0]}/>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="card chart">
        <h2>Distribución</h2>
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie data={pieData} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={3} dataKey="value">
              {pieData.map((d,i)=><Cell key={i} fill={d.fill}/>)}
            </Pie>
            <Tooltip contentStyle={{background:'var(--s2)',border:'1px solid var(--b2)',borderRadius:'8px',color:'var(--text)'}} formatter={v=>[`$${money(v)}`]}/>
            <Legend iconType="circle" wrapperStyle={{fontFamily:'Barlow',fontSize:'13px',color:'var(--muted)'}}/>
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
    <div className="grid3" style={{marginTop:'14px'}}>
      <Stat t="Total repuestos" v={`$${money(rep)}`} color="var(--blue)"/>
      <Stat t="Total taller" v={`$${money(tall)}`} color="var(--yellow)"/>
      <Stat t="Total gastos" v={`$${money(gas)}`} color="var(--danger)"/>
    </div></>}
  </section>
}

function Inventario({productos,setProductos,categorias,setCategorias,save,remove}){
  const empty={nombre:'',stock:'',stock_min:'',precio_costo:'',precio_venta:'',categoria_id:'',foto_url:''}
  const[f,setF]=useState(empty),[cat,setCat]=useState(''),[q,setQ]=useState(''),[onlyLow,setOnlyLow]=useState(false),[file,setFile]=useState(null),[fileKey,setFileKey]=useState(0)
  const filtered=productos.filter(p=>(p.nombre||'').toLowerCase().includes(q.toLowerCase())&&(!onlyLow||low(p)))
  const addCat=()=>cat&&save('categorias',{id:uid(),nombre:cat,created_at:now()},setCategorias,categorias).then(()=>setCat(''))
  const submit=async()=>{
    if(!f.nombre)return aviso('Nombre requerido')
    let foto=f.foto_url
    if(file){try{foto=await subirImagenCloudinary(file)}catch(e){aviso('No se subió la foto')}}
    const categoria=categorias.find(c=>c.id===f.categoria_id)
    const row={...f,id:f.id||uid(),stock:Number(f.stock||0),stock_min:Number(f.stock_min||0),precio_costo:Number(f.precio_costo||0),precio_venta:Number(f.precio_venta||0),categoria_nombre:categoria?.nombre||'',foto_url:foto,created_at:f.created_at||now()}
    await save('productos',row,setProductos,productos)
    setF(empty);setFile(null);setFileKey(x=>x+1)
  }
  return <section>
    <h1>Inventario</h1>
    <div className="card form">
      <h2>Nueva Categoría</h2>
      <div style={{display:'flex',gap:'8px'}}>
        <input placeholder="Nombre de categoría" value={cat} onChange={e=>setCat(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addCat()}/>
        <button onClick={addCat} style={{whiteSpace:'nowrap'}}>+ Crear</button>
      </div>
    </div>
    <div className="card form">
      <h2>{f.id?'Editar repuesto':'Nuevo repuesto'}</h2>
      <input placeholder="Nombre del repuesto" value={f.nombre} onChange={e=>setF({...f,nombre:e.target.value})}/>
      <select value={f.categoria_id} onChange={e=>setF({...f,categoria_id:e.target.value})}>
        <option value="">Seleccionar categoría</option>
        {categorias.map(c=><option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select>
      <div className="row2">
        <input type="number" placeholder="Stock actual" value={f.stock} onChange={e=>setF({...f,stock:e.target.value})}/>
        <input type="number" placeholder="Stock mínimo" value={f.stock_min} onChange={e=>setF({...f,stock_min:e.target.value})}/>
        <input type="number" placeholder="Precio costo ($)" value={f.precio_costo} onChange={e=>setF({...f,precio_costo:e.target.value})}/>
        <input type="number" placeholder="Precio venta ($)" value={f.precio_venta} onChange={e=>setF({...f,precio_venta:e.target.value})}/>
      </div>
      <input key={fileKey} type="file" accept="image/*" onChange={e=>setFile(e.target.files?.[0])}/>
      <div style={{display:'flex',gap:'8px'}}>
        <button onClick={submit}>{f.id?'Guardar Cambios':'Agregar Repuesto'}</button>
        {f.id&&<button className="sec" onClick={()=>setF(empty)}>Cancelar</button>}
      </div>
    </div>
    <div className="filters">
      <input placeholder="🔍 Buscar repuesto..." value={q} onChange={e=>setQ(e.target.value)}/>
      <label><input type="checkbox" checked={onlyLow} onChange={e=>setOnlyLow(e.target.checked)}/> Solo bajo stock</label>
    </div>
    <p className="muted" style={{marginBottom:'10px',fontSize:'12px'}}>{filtered.length} producto(s) encontrado(s)</p>
    <div className="cards">
      {filtered.map(p=><div className="card item" key={p.id}>
        {p.foto_url&&<img src={p.foto_url} alt={p.nombre}/>}
        <div className="card-header">
          <h3>{p.nombre}</h3>
          {zero(p)?<span className="badge bad">Sin stock</span>:low(p)?<span className="badge warn">Bajo</span>:<span className="badge ok">OK</span>}
        </div>
        <p><span className="muted">Cat:</span> <b>{p.categoria_nombre||'—'}</b></p>
        <p>Stock: <b className={low(p)?'red':'blue'}>{p.stock}</b> <span className="muted">/ mín {p.stock_min}</span></p>
        <p>Costo <b>${money(p.precio_costo)}</b> · Venta <b style={{color:'var(--yellow)'}}>${money(p.precio_venta)}</b></p>
        <div className="item actions">
          <button className="sec" onClick={()=>setF(p)}>Editar</button>
          <button className="danger" onClick={()=>remove('productos',p.id,setProductos,productos)}>Eliminar</button>
        </div>
      </div>)}
    </div>
  </section>
}

function BajoStock({productos,categorias,setScreen}){
  const[mode,setMode]=useState('low'),[q,setQ]=useState(''),[cat,setCat]=useState('')
  const list=productos.filter(p=>(mode==='zero'?zero(p):low(p))&&(!cat||p.categoria_id===cat)&&(p.nombre||'').toLowerCase().includes(q.toLowerCase()))
  return <section>
    <h1>Bajo Stock</h1>
    <div className="filters">
      <select value={mode} onChange={e=>setMode(e.target.value)}>
        <option value="low">Poco stock</option>
        <option value="zero">Sin stock</option>
      </select>
      <select value={cat} onChange={e=>setCat(e.target.value)}>
        <option value="">Todas las categorías</option>
        {categorias.map(c=><option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select>
      <input placeholder="🔍 Buscar..." value={q} onChange={e=>setQ(e.target.value)}/>
    </div>
    {list.length===0
      ?<div className="card" style={{textAlign:'center',padding:'40px'}}><p style={{fontSize:'40px',marginBottom:'8px'}}>✅</p><p>No hay productos con bajo stock.</p></div>
      :list.map(p=><div className="card" key={p.id}>
        <div className="card-header">
          <div><h3>{p.nombre}</h3><p className="muted" style={{fontSize:'12px'}}>{p.categoria_nombre}</p></div>
          {zero(p)?<span className="badge bad">Sin stock</span>:<span className="badge warn">Bajo</span>}
        </div>
        <p>Stock: <b className="red">{p.stock}</b> · Mínimo: <b>{p.stock_min}</b></p>
        <div style={{marginTop:'10px'}}><button className="sec" onClick={()=>setScreen('inventario')}>Ir a inventario</button></div>
      </div>)
    }
  </section>
}

function VentaCard({v,onToggle,onEdit,onDelete}){
  const debe=v.pago==='Pendiente'
  const[edit,setEdit]=useState(false),[nuevo,setNuevo]=useState('')
  const abrir=()=>{setNuevo(String(v.precio_unitario??''));setEdit(true)}
  const guardar=()=>{if(nuevo===''||Number(nuevo)<0)return aviso('Escribe el precio');onEdit(v,Number(nuevo));setEdit(false)}
  return <div className="card">
    <div className="card-header">
      <h3>{v.producto_nombre}{v.cliente?<span className="muted" style={{fontSize:'12px',fontWeight:400}}> · {v.cliente}</span>:null}</h3>
      <span className="badge hi">{fmtDate(v.fecha)}</span>
    </div>
    <p>{v.cantidad} × <b>${money(v.precio_unitario)}</b> = <b style={{color:'var(--yellow)'}}>${money(v.total)}</b></p>
    {edit&&<div style={{display:'flex',gap:'8px',flexWrap:'wrap',marginTop:'10px'}}>
      <input type="number" min="0" placeholder="Nuevo precio unitario" value={nuevo} onChange={e=>setNuevo(e.target.value)} style={{flex:'1 1 150px'}}/>
      <button onClick={guardar}>Guardar</button>
      <button className="sec" onClick={()=>setEdit(false)}>Cancelar</button>
    </div>}
    <button onClick={()=>onToggle(v)} style={{marginTop:'10px',width:'100%',background:debe?'var(--danger)':'var(--success)',color:'#fff'}}>{debe?'Debe':'Pagó'}</button>
    {!edit&&<div style={{display:'flex',gap:'8px',marginTop:'8px'}}>
      <button className="sec" onClick={abrir} style={{flex:1}}>✏️ Editar precio</button>
      <button className="danger" onClick={()=>onDelete(v)} style={{flex:1}}>🗑️ Eliminar</button>
    </div>}
  </div>
}

function Ventas({clientes,productos,setProductos,ventas,setVentas,save}){
  const[busq,setBusq]=useState(''),[cant,setCant]=useState(1),[precio,setPrecio]=useState(''),[pago,setPago]=useState('Pagado'),[cliente,setCliente]=useState('')
  const q=busq.trim().toLowerCase()
  const prod=productos.find(x=>x.nombre.toLowerCase()===q)
  const sugerencias=q&&!prod?productos.filter(p=>p.nombre.toLowerCase().includes(q)).slice(0,6):[]
  const elegir=p=>{setBusq(p.nombre);setPrecio(String(p.precio_venta??''))}
  const onBusq=e=>{
    const val=e.target.value
    setBusq(val)
    const m=productos.find(x=>x.nombre.toLowerCase()===val.trim().toLowerCase())
    setPrecio(m?String(m.precio_venta??''):precio)
  }
  const total=Number(cant||0)*Number(precio||0)
  const vender=async()=>{
    if(!busq.trim())return aviso('Escribe el producto')
    if(!(Number(cant)>0))return aviso('Cantidad inválida')
    if(precio===''||Number(precio)<0)return aviso('Escribe el precio')
    if(prod&&Number(cant)>Number(prod.stock))return aviso('Stock insuficiente')
    const venta={id:uid(),fecha:now(),producto_id:prod?prod.id:null,cliente:cliente.trim(),producto_nombre:prod?prod.nombre:busq.trim(),cantidad:Number(cant),precio_unitario:Number(precio),total,pago,created_at:now()}
    await save('ventas',venta,setVentas,ventas)
    if(prod)await save('productos',{...prod,stock:Number(prod.stock)-Number(cant)},setProductos,productos)
    setBusq('');setCant(1);setPrecio('');setPago('Pagado');setCliente('')
  }
  const editar=(v,precio)=>save('ventas',{...v,precio_unitario:precio,total:Number(v.cantidad||0)*precio},setVentas,ventas)
  const eliminar=async v=>{
    if(!confirm('¿Eliminar la venta de "'+v.producto_nombre+'"?'))return
    const p=v.producto_id?productos.find(x=>x.id===v.producto_id):null
    const devolver=p&&confirm('¿Devolver '+v.cantidad+' unidad(es) al inventario de "'+p.nombre+'"?')
    try{
      await deleteRow('ventas',v.id)
      const lista=ventas.filter(x=>x.id!==v.id);setVentas(lista);setLocal('ventas',lista)
      if(devolver)await save('productos',{...p,stock:Number(p.stock)+Number(v.cantidad||0)},setProductos,productos)
    }catch(e){console.error(e);aviso('No se pudo eliminar')}
  }
  const toggle=v=>save('ventas',{...v,pago:v.pago==='Pendiente'?'Pagado':'Pendiente'},setVentas,ventas)
  const nombresClientes=[...new Set([...(clientes||[]).map(c=>c.nombre),...ventas.map(v=>v.cliente)].filter(Boolean))]
  const pendientes=ventas.filter(v=>v.pago==='Pendiente')
  const debe=pendientes.reduce((a,v)=>a+Number(v.total||0),0)
  const pagadas=ventas.filter(v=>v.pago!=='Pendiente')
  return <section>
    <h1>Ventas</h1>
    <div className="card form">
      <h2>Registrar Venta</h2>
      <datalist id="lista-clientes-ventas">{nombresClientes.map(n=><option key={n} value={n}/>)}</datalist>
      <input type="text" list="lista-clientes-ventas" placeholder="Cliente (opcional)" value={cliente} onChange={e=>setCliente(e.target.value)} autoComplete="off"/>
      <input type="text" placeholder="Escribe el producto (busca en inventario o anota uno nuevo)..." value={busq} onChange={onBusq} autoComplete="off"/>
      {sugerencias.length>0&&<div style={{display:'flex',flexDirection:'column',gap:'4px'}}>
        {sugerencias.map(p=><button key={p.id} className="sec" style={{textAlign:'left'}} onClick={()=>elegir(p)}>{p.nombre} — stock: {p.stock} — ${money(p.precio_venta)}</button>)}
      </div>}
      {busq.trim()&&<p className="muted" style={{fontSize:'12px'}}>{prod?`En inventario · stock: ${prod.stock}`:'No está en el inventario: se anota como producto libre (no descuenta stock)'}</p>}
      <input type="number" min="0" placeholder="Precio unitario" value={precio} onChange={e=>setPrecio(e.target.value)}/>
      <input type="number" min="1" placeholder="Cantidad" value={cant} onChange={e=>setCant(e.target.value)}/>
      <select value={pago} onChange={e=>setPago(e.target.value)}>
        <option value="Pagado">Pagó</option>
        <option value="Pendiente">Debe</option>
      </select>
      <div style={{background:'var(--s2)',border:'1px solid var(--b1)',borderRadius:'var(--r)',padding:'12px 16px',fontSize:'13px'}}>
        <span className="muted">Total: </span><b style={{color:'var(--yellow)',fontSize:'16px'}}>${money(total)}</b>
      </div>
      <button onClick={vender}>Registrar Venta</button>
    </div>
    {debe>0&&<div className="card"><p><span className="muted">Total que se debe: </span><b style={{color:'var(--danger)',fontSize:'20px'}}>${money(debe)}</b></p></div>}
    {pendientes.map(v=><VentaCard key={v.id} v={v} onToggle={toggle} onEdit={editar} onDelete={eliminar}/>)}
    {pagadas.map(v=><VentaCard key={v.id} v={v} onToggle={toggle} onEdit={editar} onDelete={eliminar}/>)}
  </section>
}

function Taller({productos,setProductos,servicios,setServicios,clientes,save,remove}){
  const empty={cliente:'',telefono:'',placa:'',moto:'',descripcion:'',mano_obra:'',estado:'Ingresó',pago:'Pendiente'}
  const[f,setF]=useState(empty),[reps,setReps]=useState([]),[ext,setExt]=useState({nombre:'',precio:''})
  const[busRep,setBusRep]=useState('')
  const[abierto,setAbierto]=useState(false),[q,setQ]=useState(''),[ver,setVer]=useState('activas')
  const cerrada=o=>['Entregada','Cancelada'].includes(o.estado)
  const FILTROS=[['activas','En taller',o=>!cerrada(o)],['listas','Listas',o=>o.estado==='Lista'],['cobrar','Por cobrar',o=>o.pago!=='Pagado'&&o.estado!=='Cancelada'],['todas','Todas',()=>true]]
  const filtro=FILTROS.find(x=>x[0]===ver)[2]
  const t=q.trim().toLowerCase()
  const lista=servicios.filter(o=>t?`${o.placa} ${o.cliente} ${o.telefono} ${o.moto}`.toLowerCase().includes(t):filtro(o))
  const cerrar=()=>{setF(empty);setReps([]);setAbierto(false)}
  const avisarLista=o=>window.open(`https://wa.me/57${String(o.telefono||'').replace(/\D/g,'')}?text=${encodeURIComponent(`Hola ${o.cliente}, tu moto ${o.moto} (${o.placa||'-'}) ya está lista. Total: $${money(o.total)}. ${TALLER}`)}`,'_blank')
  const borrar=async o=>{
    const n={};for(const x of (o.repuestos_usados||[]).filter(x=>!x.externo))n[x.id]=(n[x.id]||0)+Number(x.cantidad||1)
    if(!await remove('servicios',o.id,setServicios,servicios))return
    for(const[id,c]of Object.entries(n)){const p=productos.find(x=>x.id===id);if(p)await save('productos',{...p,stock:Number(p.stock)+c},setProductos,productos)}
  }
  const totalRep=reps.reduce((a,r)=>a+Number(r.precio_venta||0)*Number(r.cantidad||1),0)
  const total=totalRep+Number(f.mano_obra||0)
  const selCliente=id=>{const c=clientes.find(x=>x.id===id);if(c)setF({...f,cliente:c.nombre,telefono:c.telefono,placa:c.placa,moto:c.moto})}
  const addRep=p=>setReps([...reps,{id:p.id,nombre:p.nombre,cantidad:1,precio_venta:p.precio_venta,externo:false}])
  const addExt=()=>{if(ext.nombre)setReps([...reps,{id:uid(),nombre:ext.nombre,cantidad:1,precio_venta:Number(ext.precio||0),externo:true}]);setExt({nombre:'',precio:''})}
  const removeRep=i=>setReps(reps.filter((_,j)=>j!==i))
  const submit=async()=>{
    const orden={...f,id:f.id||uid(),fecha:f.fecha||now(),mano_obra:Number(f.mano_obra||0),repuestos_usados:reps,total_repuestos:totalRep,total,created_at:f.created_at||now(),historial:[...(f.historial||[]),{fecha:now(),accion:f.id?'editado':'creado'}]}
    const antes=servicios.find(x=>x.id===orden.id)?.repuestos_usados||[]
    const delta={}
    for(const r of reps.filter(x=>!x.externo))delta[r.id]=(delta[r.id]||0)+Number(r.cantidad||1)
    for(const r of antes.filter(x=>!x.externo))delta[r.id]=(delta[r.id]||0)-Number(r.cantidad||1)
    await save('servicios',orden,setServicios,servicios)
    for(const[id,n]of Object.entries(delta)){const p=productos.find(x=>x.id===id);if(p&&n)await save('productos',{...p,stock:Number(p.stock)-n},setProductos,productos)}
    cerrar();aviso('Orden guardada')
  }
  const wa=o=>{
    const reps=o.repuestos_usados||[]
    const rList=reps.length>0
      ? reps.map(r=>{
          const cant=Number(r.cantidad||1)
          const precio=Number(r.precio_venta||0)
          const subtotal=cant*precio
          return `  - ${r.nombre}\n    ${cant} und x $${money(precio)} = *$${money(subtotal)}*`
        }).join('\n')
      : '  Ninguno'
    const totalRep=reps.reduce((a,r)=>a+Number(r.precio_venta||0)*Number(r.cantidad||1),0)
    const manoObra=Number(o.mano_obra||0)
    const sep='------------------------------------------------------------------------'.slice(0,28)
    const lines=[
      `*${TALLER}*`,
      sep,
      '',
      `Hola *${o.cliente}*`,
      'Te enviamos el resumen de tu servicio:',
      '',
      `*Moto:* ${o.moto}`,
      `*Placa:* ${o.placa||'-'}`,
      `*Estado:* ${o.estado}`,
      '',
      '*Trabajo realizado:*',
      `${o.descripcion||'-'}`,
      '',
      sep,
      '*Repuestos utilizados:*',
      rList,
      '',
      sep,
      '*Detalle del cobro:*',
      `  Repuestos:     *$${money(totalRep)}*`,
      `  Mano de obra: *$${money(manoObra)}*`,
      sep,
      `  *TOTAL A PAGAR: $${money(o.total)}*`,
      sep,
      '',
      'Gracias por confiar en nosotros!',
      `_${TALLER}_`,
    ]
    const msg=lines.join('\n')
    window.open(`https://wa.me/57${String(o.telefono||'').replace(/\D/g,'')}?text=${encodeURIComponent(msg)}`,'_blank')
  }
  return <section>
    <h1>Órdenes de servicio</h1>
    {!abierto&&<button className="principal" onClick={()=>setAbierto(true)}>+ Nueva orden</button>}
    {abierto&&<div className="card form">
      <h2>{f.id?'Editar orden':'Nueva orden de servicio'}</h2>
      <select onChange={e=>selCliente(e.target.value)}>
        <option value="">Seleccionar cliente registrado</option>
        {clientes.map(c=><option key={c.id} value={c.id}>{c.nombre} — {c.placa}</option>)}
      </select>
      <div className="row2">
        <input placeholder="Nombre del cliente" value={f.cliente||''} onChange={e=>setF({...f,cliente:e.target.value})}/>
        <input placeholder="Teléfono" value={f.telefono||''} onChange={e=>setF({...f,telefono:e.target.value})}/>
        <input placeholder="Placa" value={f.placa||''} onChange={e=>setF({...f,placa:e.target.value})}/>
        <input placeholder="Moto / modelo" value={f.moto||''} onChange={e=>setF({...f,moto:e.target.value})}/>
      </div>
      <input placeholder="Descripción del trabajo" value={f.descripcion||''} onChange={e=>setF({...f,descripcion:e.target.value})}/>
      <div className="row2">
        <select value={f.estado} onChange={e=>setF({...f,estado:e.target.value})}>
          {['Ingresó','En reparación','Esperando repuesto','Lista','Entregada','Cancelada'].map(x=><option key={x}>{x}</option>)}
        </select>
        <select value={f.pago||'Pendiente'} onChange={e=>setF({...f,pago:e.target.value})}>
          <option value="Pendiente">Pago: Pendiente</option>
          <option value="Pagado">Pago: Pagado</option>
        </select>
      </div>
      <hr/>
      <h2>Repuestos</h2>
      <input placeholder="Buscar repuesto del inventario..." value={busRep} onChange={e=>setBusRep(e.target.value)}/>
      {busRep.trim()&&<div style={{background:'var(--s2)',border:'1px solid var(--b1)',borderRadius:'var(--r)',overflow:'hidden',maxHeight:'200px',overflowY:'auto'}}>
        {productos.filter(p=>(p.nombre||'').toLowerCase().includes(busRep.toLowerCase())).length===0
          ?<div style={{padding:'12px 16px',color:'var(--muted)',fontSize:'13px'}}>Sin resultados</div>
          :productos.filter(p=>(p.nombre||'').toLowerCase().includes(busRep.toLowerCase())).map(p=><div key={p.id}
            onClick={()=>{addRep(p);setBusRep('')}}
            style={{padding:'10px 16px',cursor:'pointer',borderBottom:'1px solid var(--b0)',fontSize:'14px',display:'flex',justifyContent:'space-between',alignItems:'center',transition:'background .15s'}}
            onMouseEnter={e=>e.currentTarget.style.background='var(--s3)'}
            onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
            <span><b style={{color:'var(--text)'}}>{p.nombre}</b> <span style={{color:'var(--muted)',fontSize:'12px'}}>{p.categoria_nombre}</span></span>
            <span style={{color:Number(p.stock)<=0?'var(--danger)':Number(p.stock)<=Number(p.stock_min)?'var(--warn)':'var(--success)',fontFamily:'Barlow',fontWeight:700,fontSize:'13px'}}>stock: {p.stock}</span>
          </div>)
        }
      </div>}
      <div className="row2">
        <input placeholder="Repuesto externo" value={ext.nombre} onChange={e=>setExt({...ext,nombre:e.target.value})}/>
        <input type="number" placeholder="Precio ($)" value={ext.precio} onChange={e=>setExt({...ext,precio:e.target.value})}/>
      </div>
      <button className="sec" onClick={addExt}>+ Agregar Externo</button>
      {reps.length>0&&<div className="reps-list">
        {reps.map((r,i)=><div key={i} className="reps-item">
          <span>{r.nombre}{r.externo&&<span className="badge" style={{marginLeft:'6px',fontSize:'9px'}}>Ext</span>}</span>
          <div style={{display:'flex',gap:'10px',alignItems:'center'}}>
            <b style={{color:'var(--yellow)'}}>${money(r.precio_venta)}</b>
            <button className="danger" onClick={()=>removeRep(i)} style={{padding:'2px 8px',fontSize:'11px'}}>✕</button>
          </div>
        </div>)}
      </div>}
      <input type="number" placeholder="Mano de obra ($)" value={f.mano_obra||''} onChange={e=>setF({...f,mano_obra:e.target.value})}/>
      <div className="total-row"><span>Total Orden</span><span>${money(total)}</span></div>
      <div style={{display:'flex',gap:'8px'}}>
        <button onClick={submit}>{f.id?'Guardar Cambios':'Crear Orden'}</button>
        <button className="sec" onClick={cerrar}>Cerrar</button>
      </div>
    </div>}
    <div className="filters">
      <input placeholder="Buscar por placa, cliente o teléfono" value={q} onChange={e=>setQ(e.target.value)}/>
    </div>
    {!t&&<div className="filters">{FILTROS.map(([k,l,fn])=><button key={k} className={`tab-btn ${ver===k?'active':''}`} onClick={()=>setVer(k)}>{l} ({servicios.filter(fn).length})</button>)}</div>}
    {lista.length===0&&<div className="card vacio">{servicios.length===0?'Todavía no hay órdenes. Toca “Nueva orden” para crear la primera.':'No hay órdenes con ese filtro.'}</div>}
    {lista.map(o=><div className="card orden" key={o.id}>
      <div className="card-header">
        <div>
          <h3 className="moto"><Placa v={o.placa}/> {o.moto}</h3>
          <p style={{marginTop:'3px'}}>{o.cliente} · {o.telefono}</p>
        </div>
        <div style={{display:'flex',gap:'6px',flexDirection:'column',alignItems:'flex-end'}}>
          <span className={`badge ${estBadge(o.estado)}`}>{o.estado}</span>
          <span className={`badge ${o.pago==='Pagado'?'ok':'bad'}`}>{o.pago==='Pagado'?'Pagado':'Pendiente'}</span>
        </div>
      </div>
      <p style={{margin:'8px 0',fontStyle:'italic'}}>"{o.descripcion}"</p>
      <p>Total: <b style={{color:'var(--yellow)',fontSize:'17px'}}>${money(o.total)}</b> <span className="muted">(rep. ${money(o.total_repuestos)} + m.o. ${money(o.mano_obra)})</span></p>
      <div className="item actions" style={{marginTop:'12px'}}>
        <button className="sec" onClick={()=>{setF({...o,mano_obra:o.mano_obra||''});setReps(o.repuestos_usados||[]);setAbierto(true);window.scrollTo({top:0})}}>Editar</button>
        {o.estado==='Lista'&&<button className="wa" onClick={()=>avisarLista(o)}>Avisar que está lista</button>}
        <button className="wa" onClick={()=>wa(o)}>WhatsApp</button>
        <button onClick={()=>save('servicios',{...o,pago:o.pago==='Pagado'?'Pendiente':'Pagado'},setServicios,servicios)} style={{background:o.pago==='Pagado'?'var(--success)':'var(--danger)',color:'#fff',boxShadow:'none',fontSize:'12px',padding:'8px 12px'}}>{o.pago==='Pagado'?'Pagado ✓':'Pendiente'}</button>
        <button className="sec" onClick={()=>save('servicios',{...o,estado:'Cancelada'},setServicios,servicios)}>Cancelar</button>
        <button className="danger" onClick={()=>borrar(o)}>Eliminar</button>
      </div>
    </div>)}
  </section>
}

function Clientes({clientes,setClientes,save,remove}){
  const[f,setF]=useState({nombre:'',telefono:'',placa:'',moto:''})
  const submit=()=>save('clientes',{...f,id:f.id||uid(),created_at:f.created_at||now()},setClientes,clientes).then(()=>setF({nombre:'',telefono:'',placa:'',moto:''}))
  return <section>
    <h1>Clientes</h1>
    <div className="card form">
      <h2>{f.id?'Editar Cliente':'Nuevo Cliente'}</h2>
      <div className="row2">
        <input placeholder="Nombre completo" value={f.nombre||''} onChange={e=>setF({...f,nombre:e.target.value})}/>
        <input placeholder="Teléfono / WhatsApp" value={f.telefono||''} onChange={e=>setF({...f,telefono:e.target.value})}/>
        <input placeholder="Placa" value={f.placa||''} onChange={e=>setF({...f,placa:e.target.value})}/>
        <input placeholder="Moto / modelo" value={f.moto||''} onChange={e=>setF({...f,moto:e.target.value})}/>
      </div>
      <div style={{display:'flex',gap:'8px'}}>
        <button onClick={submit}>{f.id?'Guardar Cambios':'Agregar Cliente'}</button>
        {f.id&&<button className="sec" onClick={()=>setF({nombre:'',telefono:'',placa:'',moto:''})}>Cancelar</button>}
      </div>
    </div>
    <div className="cards">
      {clientes.length===0&&<div className="card vacio">Aún no tienes clientes guardados.</div>}
      {clientes.map(c=><div className="card" key={c.id}>
        <h3 style={{marginBottom:'8px'}}>{c.nombre}</h3>
        <p>{c.telefono}</p>
        <p className="moto"><Placa v={c.placa}/> {c.moto}</p>
        <div className="item actions">
          <button className="sec" onClick={()=>setF(c)}>Editar</button>
          <button className="danger" onClick={()=>remove('clientes',c.id,setClientes,clientes)}>Eliminar</button>
        </div>
      </div>)}
    </div>
  </section>
}

function Gastos({gastos,setGastos,save,remove}){
  const[f,setF]=useState({concepto:'',valor:''})
  return <section>
    <h1>Gastos</h1>
    <div className="card form">
      <h2>Registrar Gasto</h2>
      <input placeholder="Concepto del gasto" value={f.concepto} onChange={e=>setF({...f,concepto:e.target.value})}/>
      <input type="number" placeholder="Valor ($)" value={f.valor} onChange={e=>setF({...f,valor:e.target.value})}/>
      <button onClick={()=>save('gastos',{...f,id:f.id||uid(),valor:Number(f.valor||0),fecha:f.fecha||now(),created_at:f.created_at||now()},setGastos,gastos).then(()=>setF({concepto:'',valor:''}))}>Guardar Gasto</button>
    </div>
    {gastos.map(g=><div className="card" key={g.id}>
      <div className="card-header">
        <h3>{g.concepto}</h3>
        <b style={{color:'var(--danger)',fontSize:'18px'}}>${money(g.valor)}</b>
      </div>
      <p className="muted">{fmtDate(g.fecha||g.created_at)}</p>
      <div className="item actions" style={{marginTop:'8px'}}>
        <button className="sec" onClick={()=>setF(g)}>Editar</button>
        <button className="danger" onClick={()=>remove('gastos',g.id,setGastos,gastos)}>Eliminar</button>
      </div>
    </div>)}
  </section>
}

// ══════════════════════════════════════════════
//  REPORTES PREMIUM
// ══════════════════════════════════════════════
function Reportes({ventas,servicios,gastos}){
  const ymd=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
  const rango=k=>{const h=new Date();if(k==='semana'){const d=new Date(h);d.setDate(h.getDate()-((h.getDay()+6)%7));return[ymd(d),ymd(h)]}if(k==='mes')return[ymd(new Date(h.getFullYear(),h.getMonth(),1)),ymd(h)];return['','']}
  const[from,setFrom]=useState(()=>rango('mes')[0]),[to,setTo]=useState(()=>rango('mes')[1]),[tab,setTab]=useState('resumen')
  const periodo=from===rango('semana')[0]&&to===rango('semana')[1]?'semana':from===rango('mes')[0]&&to===rango('mes')[1]?'mes':!from&&!to?'todo':''
  const elegir=k=>{const[a,b]=rango(k);setFrom(a);setTo(b)}
  const inRange=x=>{const t=x.fecha||x.created_at;if(!t)return!from&&!to;const d=ymd(new Date(t));return(!from||d>=from)&&(!to||d<=to)}
  const v=ventas.filter(inRange),s=servicios.filter(inRange),g=gastos.filter(inRange)
  const totalRep=v.reduce((a,b)=>a+Number(b.total||0),0)
  const totalTall=s.reduce((a,b)=>a+Number(b.total||0),0)
  const totalGas=g.reduce((a,b)=>a+Number(b.valor||0),0)
  const ganancia=totalRep+totalTall-totalGas
  const repCobrado=v.filter(x=>x.pago!=='Pendiente').reduce((a,b)=>a+Number(b.total||0),0)
  const repDebe=totalRep-repCobrado
  const tallCobrado=s.filter(x=>x.pago==='Pagado').reduce((a,b)=>a+Number(b.total||0),0)
  const tallDebe=totalTall-tallCobrado
  const cobrado=repCobrado+tallCobrado,porCobrar=repDebe+tallDebe
  const nDebeRep=v.filter(x=>x.pago==='Pendiente').length,nDebeTall=s.filter(x=>x.pago!=='Pagado').length

  // Top productos (ventas agrupadas)
  const topProductos=Object.values(v.reduce((acc,x)=>{
    const k=x.producto_nombre||'Sin nombre'
    if(!acc[k])acc[k]={producto:k,cantidad:0,total:0,transacciones:0}
    acc[k].cantidad+=Number(x.cantidad||0)
    acc[k].total+=Number(x.total||0)
    acc[k].transacciones+=1
    return acc
  },{})).sort((a,b)=>b.total-a.total)

  // Ganancias por cliente (servicios agrupados)
  const porCliente=Object.values(s.reduce((acc,x)=>{
    const k=x.cliente||'Sin cliente'
    if(!acc[k])acc[k]={cliente:k,total:0,ordenes:0,moto:x.moto||''}
    acc[k].total+=Number(x.total||0)
    acc[k].ordenes+=1
    return acc
  },{})).sort((a,b)=>b.total-a.total)

  const barData=[{name:'Repuestos',valor:totalRep},{name:'Taller',valor:totalTall},{name:'Gastos',valor:totalGas}]
  const pieData=[{name:'Repuestos',value:totalRep,fill:'#ff6a13'},{name:'Taller',value:totalTall,fill:'#f6c500'},{name:'Gastos',value:totalGas,fill:'#e63946'}]

  const TABS=[['resumen','📋 Resumen'],['repuestos','📦 Repuestos'],['taller','🔧 Taller'],['top','🏆 Top vendidos'],['clientes','👤 Por cliente']]

  const pdf=()=>{
    const tbl=(rows,cols)=>`<table><thead><tr>${cols.map(c=>`<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${cols.map(c=>`<td>${esc(r[c[1]])}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    const w=window.open('','_blank')
    w.document.write(`<!DOCTYPE html><html><head><title>Reporte ${esc(TALLER)}</title>
    <style>*{box-sizing:border-box}body{font-family:Arial,sans-serif;padding:32px;color:#111;background:#fff}
    h1{color:#1a1a2e;font-size:28px;margin-bottom:4px}h2{color:#ff6a13;font-size:18px;margin:24px 0 12px;border-bottom:2px solid #ff6a13;padding-bottom:4px}
    .logo{height:60px;margin-bottom:12px}.sub{color:#666;margin-bottom:24px}
    .stat-row{display:flex;gap:20px;margin-bottom:24px}.stat-box{background:#f3f4f6;border-radius:10px;padding:16px 22px;flex:1;text-align:center}
    .stat-box small{display:block;color:#666;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;margin-bottom:6px}
    .stat-box b{font-size:26px;color:#111}
    table{width:100%;border-collapse:collapse;margin-bottom:24px;font-size:13px}
    th{background:#111827;color:#fff;padding:8px 12px;text-align:left}td{padding:8px 12px;border-bottom:1px solid #e5e7eb}
    tr:nth-child(even) td{background:#f9fafb}.total{font-size:22px;font-weight:900;color:#ff6a13}
    @media print{body{padding:16px}}</style></head><body>
    <h1>📊 Reporte — ${esc(TALLER)}</h1>
    <p class="sub">Período: ${from||'Inicio'} → ${to||'Hoy'} · Generado: ${new Date().toLocaleString('es-CO')}</p>
    <div class="stat-row">
      <div class="stat-box"><small>Repuestos</small><b>$${money(totalRep)}</b></div>
      <div class="stat-box"><small>Taller</small><b>$${money(totalTall)}</b></div>
      <div class="stat-box"><small>Gastos</small><b>$${money(totalGas)}</b></div>
      <div class="stat-box"><small>Ganancia Neta</small><b class="total">$${money(ganancia)}</b></div>
    </div>
    <div class="stat-row">
      <div class="stat-box"><small>Ya pagado</small><b>$${money(cobrado)}</b></div>
      <div class="stat-box"><small>Por cobrar (deben)</small><b>$${money(porCobrar)}</b></div>
    </div>
    <h2>📦 Top productos vendidos</h2>
    ${tbl(topProductos,[['Producto','producto'],['Transacciones','transacciones'],['Unidades','cantidad'],['Total','total']])}
    <h2>🔧 Detalle de órdenes de taller</h2>
    ${tbl(s.map(o=>({...o,total:'$'+money(o.total),mano_obra:'$'+money(o.mano_obra),total_repuestos:'$'+money(o.total_repuestos)})),[['Cliente','cliente'],['Moto','moto'],['Descripción','descripcion'],['Estado','estado'],['Repuestos','total_repuestos'],['M. Obra','mano_obra'],['Total','total']])}
    <h2>👤 Ganancias por cliente</h2>
    ${tbl(porCliente,[['Cliente','cliente'],['Órdenes','ordenes'],['Total','total']])}
    </body></html>`)
    w.document.close();w.print()
  }

  return <section>
    <h1>Reportes</h1>

    {/* Filtros y PDF */}
    <div className="filters">
      <input type="date" value={from} onChange={e=>setFrom(e.target.value)}/>
      <span className="muted" style={{whiteSpace:'nowrap',fontFamily:'Barlow',fontWeight:600}}>hasta</span>
      <input type="date" value={to} onChange={e=>setTo(e.target.value)}/>
      <button className="yellow-btn" onClick={pdf}>🖨️ PDF / Imprimir</button>
    </div>
    <div className="filters" style={{marginTop:0}}>
      {[['semana','Esta semana'],['mes','Este mes'],['todo','Todo']].map(([k,l])=><button key={k} className={`tab-btn ${periodo===k?'active':''}`} onClick={()=>elegir(k)}>{l}</button>)}
    </div>

    {/* Cobrado vs por cobrar */}
    <div className="grid2" style={{marginBottom:'14px'}}>
      <Stat t="Ya pagado (cobrado)" v={`$${money(cobrado)}`} sub={`Repuestos $${money(repCobrado)} · Taller $${money(tallCobrado)}`} color="var(--success)"/>
      <Stat t="Por cobrar (lo que deben)" v={`$${money(porCobrar)}`} sub={`Repuestos $${money(repDebe)} (${nDebeRep}) · Taller $${money(tallDebe)} (${nDebeTall})`} color={porCobrar>0?'var(--danger)':undefined}/>
    </div>

    {/* KPIs */}
    <div className="grid3">
      <Stat t="Total repuestos" v={`$${money(totalRep)}`} sub={`${v.length} ventas`} color="var(--blue)"/>
      <Stat t="Total taller" v={`$${money(totalTall)}`} sub={`${s.length} órdenes`} color="var(--yellow)"/>
      <Stat t="Total gastos" v={`$${money(totalGas)}`} sub={`${g.length} registros`} color="var(--danger)"/>
    </div>
    <div className="grid2" style={{marginTop:'14px'}}>
      <div className="card chart">
        <h2>Barras</h2>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={barData} margin={{top:4,right:8,left:0,bottom:0}}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--b1)"/>
            <XAxis dataKey="name" tick={{fill:'var(--muted)',fontFamily:'Barlow',fontWeight:600,fontSize:12}} axisLine={false} tickLine={false}/>
            <YAxis tick={{fill:'var(--muted)',fontFamily:'Barlow',fontSize:11}} axisLine={false} tickLine={false} tickFormatter={v=>`$${(v/1000).toFixed(0)}k`}/>
            <Tooltip contentStyle={{background:'var(--s2)',border:'1px solid var(--b2)',borderRadius:'8px',color:'var(--text)'}} formatter={v=>[`$${money(v)}`]}/>
            <Bar dataKey="valor" fill="var(--blue)" radius={[5,5,0,0]}/>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="card chart">
        <h2>Distribución</h2>
        <ResponsiveContainer width="100%" height={200}>
          <PieChart>
            <Pie data={pieData} cx="50%" cy="50%" innerRadius={50} outerRadius={75} paddingAngle={3} dataKey="value">
              {pieData.map((d,i)=><Cell key={i} fill={d.fill}/>)}
            </Pie>
            <Tooltip contentStyle={{background:'var(--s2)',border:'1px solid var(--b2)',borderRadius:'8px',color:'var(--text)'}} formatter={v=>[`$${money(v)}`]}/>
            <Legend iconType="circle" wrapperStyle={{fontFamily:'Barlow',fontSize:'12px',color:'var(--muted)'}}/>
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>

    {/* Ganancia neta destacada */}
    <div className="card" style={{background:'var(--s2)',borderColor:'rgba(26,140,255,.2)',marginTop:'6px'}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
        <span style={{fontFamily:'Barlow',fontWeight:700,fontSize:'16px',letterSpacing:'1px',textTransform:'uppercase',color:'var(--muted)'}}>Ganancia Neta del período</span>
        <span style={{fontFamily:'Barlow',fontWeight:800,fontSize:'28px',color:ganancia>=0?'var(--success)':'var(--danger)',textShadow:`0 0 20px ${ganancia>=0?'rgba(46,194,126,.35)':'rgba(230,57,70,.35)'}`}}>{ganancia>=0?'↑':'↓'} ${money(Math.abs(ganancia))}</span>
      </div>
    </div>

    {/* TABS */}
    <div style={{display:'flex',gap:'6px',margin:'20px 0 4px',flexWrap:'wrap'}}>
      {TABS.map(([k,l])=><button key={k} className={`tab-btn ${tab===k?'active':''}`} onClick={()=>setTab(k)}>{l}</button>)}
    </div>

    {/* ── RESUMEN ── */}
    {tab==='resumen'&&<div className="card">
      <h2>Resumen del período</h2>
      <div className="mini-row"><b>Total ventas de repuestos</b><span style={{color:'var(--blue)',fontFamily:'Barlow',fontWeight:700,fontSize:'15px'}}>${money(totalRep)}</span></div>
      <div className="mini-row"><b>Total órdenes de taller</b><span style={{color:'var(--yellow)',fontFamily:'Barlow',fontWeight:700,fontSize:'15px'}}>${money(totalTall)}</span></div>
      <div className="mini-row"><b>Total gastos</b><span style={{color:'var(--danger)',fontFamily:'Barlow',fontWeight:700,fontSize:'15px'}}>${money(totalGas)}</span></div>
      <div className="mini-row"><b>Ganancia neta</b><span style={{color:ganancia>=0?'var(--success)':'var(--danger)',fontFamily:'Barlow',fontWeight:800,fontSize:'18px'}}>${money(ganancia)}</span></div>
      <div style={{marginTop:'14px',display:'flex',gap:'8px',flexWrap:'wrap'}}>
        <button className="sec" onClick={()=>downloadCSV([...v,...s,...g],'reporte_completo.csv')}>📥 CSV Completo</button>
      </div>
    </div>}

    {/* ── REPUESTOS ── */}
    {tab==='repuestos'&&<div className="card">
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'16px'}}>
        <h2 style={{marginBottom:0}}>Ventas de repuestos</h2>
        <button className="sec" onClick={()=>downloadCSV(v,'repuestos.csv')} style={{fontSize:'12px',padding:'6px 12px'}}>📥 CSV</button>
      </div>
      {v.length===0?<p>Sin ventas en este período.</p>:<>
        <table className="rep-table">
          <thead><tr>
            <th>Fecha</th><th>Producto</th><th style={{textAlign:'center'}}>Cant.</th>
            <th style={{textAlign:'right'}}>Precio unit.</th><th style={{textAlign:'right'}}>Total</th>
          </tr></thead>
          <tbody>
            {v.sort((a,b)=>new Date(b.fecha||b.created_at)-new Date(a.fecha||a.created_at)).map(x=><tr key={x.id}>
              <td style={{color:'var(--muted)',fontSize:'12px',whiteSpace:'nowrap'}}>{fmtDate(x.fecha)}</td>
              <td><b style={{color:'var(--text)'}}>{x.producto_nombre}</b></td>
              <td style={{textAlign:'center',color:'var(--muted)'}}>{x.cantidad}</td>
              <td className="num muted">${money(x.precio_unitario)}</td>
              <td className="num" style={{color:'var(--blue)'}}>${money(x.total)}</td>
            </tr>)}
          </tbody>
        </table>
        <div style={{display:'flex',justifyContent:'flex-end',paddingTop:'12px',borderTop:'1px solid var(--b1)'}}>
          <span style={{fontFamily:'Barlow',fontWeight:800,fontSize:'18px',color:'var(--blue)'}}>Total: ${money(totalRep)}</span>
        </div>
      </>}
    </div>}

    {/* ── TALLER ── */}
    {tab==='taller'&&<div className="card">
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'16px'}}>
        <h2 style={{marginBottom:0}}>Órdenes de taller</h2>
        <button className="sec" onClick={()=>downloadCSV(s,'taller.csv')} style={{fontSize:'12px',padding:'6px 12px'}}>📥 CSV</button>
      </div>
      {s.length===0?<p>Sin órdenes en este período.</p>:s.sort((a,b)=>new Date(b.fecha||b.created_at)-new Date(a.fecha||a.created_at)).map(o=><div key={o.id} style={{borderBottom:'1px solid var(--b0)',paddingBottom:'16px',marginBottom:'16px'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:'10px',marginBottom:'8px'}}>
          <div>
            <span style={{fontWeight:700,fontSize:'15px',color:'var(--text)',display:'block'}}>{o.moto} <Placa v={o.placa}/></span>
            <span style={{fontSize:'13px',color:'var(--muted)'}}>{o.cliente} · {fmtDate(o.fecha||o.created_at)}</span>
          </div>
          <div style={{display:'flex',gap:'6px',flexDirection:'column',alignItems:'flex-end'}}>
          <span className={`badge ${estBadge(o.estado)}`}>{o.estado}</span>
          <span className={`badge ${o.pago==='Pagado'?'ok':'bad'}`}>{o.pago==='Pagado'?'Pagado':'Pendiente'}</span>
        </div>
        </div>
        <p style={{fontSize:'13px',fontStyle:'italic',marginBottom:'10px'}}>"{o.descripcion}"</p>
        {/* repuestos usados */}
        {(o.repuestos_usados||[]).length>0&&<div style={{background:'var(--s2)',borderRadius:'var(--r)',padding:'8px 12px',marginBottom:'10px'}}>
          <span style={{fontFamily:'Barlow',fontWeight:700,fontSize:'11px',letterSpacing:'1.5px',textTransform:'uppercase',color:'var(--muted)',display:'block',marginBottom:'6px'}}>Repuestos usados</span>
          {(o.repuestos_usados||[]).map((r,i)=><div key={i} style={{display:'flex',justifyContent:'space-between',fontSize:'13px',padding:'3px 0',color:'var(--muted)'}}>
            <span>{r.nombre}{r.externo&&<span className="badge" style={{marginLeft:'6px',fontSize:'9px'}}>Ext</span>} × {r.cantidad||1}</span>
            <b style={{color:'var(--text)'}}>${money(Number(r.precio_venta||0)*Number(r.cantidad||1))}</b>
          </div>)}
        </div>}
        <div style={{display:'flex',gap:'16px',flexWrap:'wrap',fontSize:'13px'}}>
          <span className="muted">Repuestos: <b style={{color:'var(--text)'}}>${money(o.total_repuestos)}</b></span>
          <span className="muted">Mano de obra: <b style={{color:'var(--text)'}}>${money(o.mano_obra)}</b></span>
          <span style={{marginLeft:'auto',fontFamily:'Barlow',fontWeight:800,fontSize:'17px',color:'var(--yellow)'}}>Total: ${money(o.total)}</span>
        </div>
      </div>)}
      {s.length>0&&<div style={{display:'flex',justifyContent:'flex-end',paddingTop:'12px',borderTop:'1px solid var(--b1)'}}>
        <span style={{fontFamily:'Barlow',fontWeight:800,fontSize:'18px',color:'var(--yellow)'}}>Total período: ${money(totalTall)}</span>
      </div>}
    </div>}

    {/* ── TOP VENDIDOS ── */}
    {tab==='top'&&<div className="card">
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'16px'}}>
        <h2 style={{marginBottom:0}}>Top productos vendidos</h2>
        <button className="sec" onClick={()=>downloadCSV(topProductos,'top_productos.csv')} style={{fontSize:'12px',padding:'6px 12px'}}>📥 CSV</button>
      </div>
      {topProductos.length===0?<p>Sin ventas en este período.</p>:<>
        <table className="rep-table">
          <thead><tr>
            <th>#</th><th>Producto</th><th style={{textAlign:'center'}}>Ventas</th>
            <th style={{textAlign:'center'}}>Unidades</th><th style={{textAlign:'right'}}>Total</th>
          </tr></thead>
          <tbody>
            {topProductos.map((x,i)=><tr key={x.producto}>
              <td style={{color:'var(--yellow)',fontFamily:'Barlow',fontWeight:700}}>#{i+1}</td>
              <td><b style={{color:'var(--text)'}}>{x.producto}</b></td>
              <td style={{textAlign:'center',color:'var(--muted)'}}>{x.transacciones}</td>
              <td style={{textAlign:'center',color:'var(--muted)'}}>{x.cantidad}</td>
              <td className="num" style={{color:'var(--blue)'}}>${money(x.total)}</td>
            </tr>)}
          </tbody>
        </table>
      </>}
    </div>}

    {/* ── POR CLIENTE ── */}
    {tab==='clientes'&&<div className="card">
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'16px'}}>
        <h2 style={{marginBottom:0}}>Ganancias por cliente</h2>
        <button className="sec" onClick={()=>downloadCSV(porCliente,'clientes.csv')} style={{fontSize:'12px',padding:'6px 12px'}}>📥 CSV</button>
      </div>
      {porCliente.length===0?<p>Sin órdenes en este período.</p>:<>
        <table className="rep-table">
          <thead><tr>
            <th>#</th><th>Cliente</th><th>Moto</th>
            <th style={{textAlign:'center'}}>Órdenes</th><th style={{textAlign:'right'}}>Total</th>
          </tr></thead>
          <tbody>
            {porCliente.map((x,i)=><tr key={x.cliente}>
              <td style={{color:'var(--yellow)',fontFamily:'Barlow',fontWeight:700}}>#{i+1}</td>
              <td><b style={{color:'var(--text)'}}>{x.cliente}</b></td>
              <td style={{color:'var(--muted)',fontSize:'12px'}}>{x.moto}</td>
              <td style={{textAlign:'center',color:'var(--muted)'}}>{x.ordenes}</td>
              <td className="num" style={{color:'var(--yellow)'}}>${money(x.total)}</td>
            </tr>)}
          </tbody>
        </table>
        <div style={{display:'flex',justifyContent:'flex-end',paddingTop:'12px',borderTop:'1px solid var(--b1)'}}>
          <span style={{fontFamily:'Barlow',fontWeight:800,fontSize:'18px',color:'var(--yellow)'}}>Total: ${money(totalTall)}</span>
        </div>
      </>}
    </div>}
  </section>
}

function downloadCSV(rows,filename){
  if(!rows.length){aviso('Sin datos para exportar');return}
  const headers=Object.keys(rows[0])
  const csv=[headers.join(','),...rows.map(r=>headers.map(h=>`"${String(typeof r[h]==='object'?JSON.stringify(r[h]):r[h]??'').replaceAll('"','""')}"`).join(','))].join('\n')
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=filename;a.click()
}

function Backup({data}){
  const[estado,setEstado]=useState('')
  const descargar=()=>{const b={version:'mi-taller-v1',fecha:now(),data};const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(b,null,2)],{type:'application/json'}));a.download=`backup_mi_taller_${new Date().toISOString().slice(0,10)}.json`;a.click()}
  const restaurar=async(e)=>{const file=e.target.files?.[0];if(!file)return;if(!confirm('¿Restaurar este backup? Sobreescribirá todos los datos.'))return;try{setEstado('Leyendo...');const parsed=JSON.parse(await file.text());const b=parsed.data||parsed;for(const t of['categorias','productos','clientes','ventas','servicios','gastos']){const rows=(b[t]||[]).map(({taller_id,...x})=>x);if(Array.isArray(rows)&&rows.length){setEstado(`Restaurando ${t}...`);const{error}=await supabase.from(t).upsert(rows);if(error)throw error;localStorage.setItem(t,JSON.stringify(rows))}}setEstado('✅ Restaurado. Recargando...');setTimeout(()=>location.reload(),800)}catch(err){console.error(err);aviso('No se pudo restaurar')}}
  return <section>
    <h1>Backup</h1>
    <div className="card"><h2>Descargar Copia Completa</h2><p style={{marginBottom:'14px'}}>Descarga todos los datos del sistema como respaldo JSON.</p><button onClick={descargar}>💾 Descargar JSON</button></div>
    <div className="card"><h2>Restaurar Backup</h2><p style={{marginBottom:'14px'}}>Sube un archivo de backup para restaurar los datos.</p><input type="file" accept=".json,application/json" onChange={restaurar}/>{estado&&<p style={{marginTop:'12px',color:'var(--blue)',fontWeight:600}}>{estado}</p>}</div>
  </section>
}

function Auditoria(){
  const[rows,setRows]=useState([])
  useEffect(()=>{supabase.from('auditoria').select('*').order('created_at',{ascending:false}).limit(100).then(({data})=>setRows(data||[]))},[])
  return <section>
    <h1>Auditoría</h1>
    {rows.map(r=><div className="card" key={r.id}>
      <div className="card-header"><h3 style={{color:'var(--blue)'}}>{r.tabla}</h3><span className="badge">{r.accion}</span></div>
      <p>{new Date(r.created_at).toLocaleString('es-CO')}</p>
    </div>)}
  </section>
}

function Cuenta({perfil,recargar}){
  const t=perfil.talleres||{}
  const[tel,setTel]=useState(''),[token,setToken]=useState(''),[terminos,setTerminos]=useState(null),[acepto,setAcepto]=useState(false),[ocupado,setOcupado]=useState(false)
  const[equipo,setEquipo]=useState([]),[correo,setCorreo]=useState(''),[clave,setClave]=useState('')
  const cargar=()=>supabase.from('perfiles').select('id,email,rol').then(({data})=>setEquipo(data||[]))
  useEffect(()=>{cargar()},[])
  const hacer=async fn=>{setOcupado(true);try{await fn()}catch(e){aviso(e.message)}setOcupado(false)}
  const nequi=paso=>llamarApi('/api/nequi','POST',{paso,telefono:tel,token,acepto})
  return <section>
    <h1>Cuenta</h1>
    <div className="card">
      <h2>Tu plan</h2>
      <p style={{marginBottom:'14px'}}>Activo hasta: <b>{fmtDate(t.pagado_hasta)}</b></p>
      <button disabled={ocupado} onClick={()=>hacer(async()=>{const{url}=await llamarApi('/api/pagar');location.href=url})}>Pagar un mes</button>
    </div>
    <div className="card form">
      <h2>Cobro automático con Nequi</h2>
      {t.payment_source_id
        ?<><p>✅ Activado.</p><button className="sec" onClick={()=>hacer(async()=>{await nequi('cancelar');await recargar()})}>Desactivar</button></>
        :<>
          <input placeholder="Número Nequi" value={tel} onChange={e=>setTel(e.target.value.replace(/\D/g,''))}/>
          {!terminos&&<button disabled={ocupado} onClick={()=>hacer(async()=>setTerminos(await nequi('terminos')))}>Activar</button>}
          {terminos&&<>
            <label><input type="checkbox" checked={acepto} onChange={e=>setAcepto(e.target.checked)}/> Autorizo el cobro mensual y acepto los <a href={terminos.terminos} target="_blank" rel="noreferrer">términos</a> y el <a href={terminos.datos} target="_blank" rel="noreferrer">tratamiento de datos</a></label>
            {!token
              ?<button disabled={!acepto||ocupado} onClick={()=>hacer(async()=>{const d=await nequi('iniciar');setToken(d.token);aviso('Aprueba la solicitud en tu app Nequi y luego toca Confirmar.')})}>Enviar solicitud a Nequi</button>
              :<button disabled={ocupado} onClick={()=>hacer(async()=>{await nequi('confirmar');setToken('');await recargar()})}>Ya aprobé: Confirmar</button>}
          </>}
        </>}
    </div>
    <div className="card form">
      <h2>Empleados</h2>
      <input placeholder="Correo del empleado" value={correo} onChange={e=>setCorreo(e.target.value)}/>
      <input type="password" placeholder="Contraseña (mínimo 8)" value={clave} onChange={e=>setClave(e.target.value)}/>
      <button disabled={ocupado} onClick={()=>hacer(async()=>{await llamarApi('/api/empleados','POST',{email:correo,password:clave});setCorreo('');setClave('');await cargar()})}>Crear empleado</button>
      {equipo.filter(x=>x.rol==='empleado').map(x=><div className="mini-row" key={x.id}><b>{x.email}</b><button className="danger" onClick={()=>confirm('¿Eliminar empleado?')&&hacer(async()=>{await llamarApi('/api/empleados?id='+x.id,'DELETE');await cargar()})}>Eliminar</button></div>)}
    </div>
  </section>
}

createRoot(document.getElementById('root')).render(<><App/><Avisos/></>)
