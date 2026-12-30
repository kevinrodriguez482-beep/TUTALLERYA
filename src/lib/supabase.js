import { createClient } from '@supabase/supabase-js'
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY
export const supabase = createClient(supabaseUrl, supabaseKey)
export const TABLES = ['productos','categorias','ventas','servicios','clientes','gastos']
export async function login(email,password){const {data,error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;return data}
export async function logout(){await supabase.auth.signOut()}
export async function getSession(){const {data}=await supabase.auth.getSession();return data.session}
export async function getPerfil(){const {data:s}=await supabase.auth.getSession();const user=s?.session?.user;if(!user)return null;const {data,error}=await supabase.from('perfiles').select('id,email,rol,talleres(nombre,pagado_hasta,payment_source_id)').eq('id',user.id).single();if(error){console.error('ERROR PERFIL REAL:',error);return{id:user.id,email:user.email,rol:'empleado'}}return data}
export async function fetchTable(table){const {data,error}=await supabase.from(table).select('*').order('created_at',{ascending:false});if(error)throw error;return data||[]}
export async function upsertRow(table,row){const {error}=await supabase.from(table).upsert(row);if(error)throw error}
export async function deleteRow(table,id){const {error}=await supabase.from(table).delete().eq('id',id);if(error)throw error}
export async function syncAll(setters={}){const out={};for(const table of TABLES){try{const data=await fetchTable(table);out[table]=data;localStorage.setItem(table,JSON.stringify(data));if(setters[table])setters[table](data)}catch(e){console.error('sync error',table,e);out[table]=JSON.parse(localStorage.getItem(table)||'[]');if(setters[table])setters[table](out[table])}}return out}

export async function registrar(nombre,email,password){const {data,error}=await supabase.auth.signUp({email,password,options:{data:{nombre_taller:nombre}}});if(error)throw error;return data}
export async function llamarApi(ruta,metodo='POST',cuerpo){const s=await getSession();const r=await fetch(ruta,{method:metodo,headers:{'Content-Type':'application/json',Authorization:`Bearer ${s?.access_token}`},body:cuerpo&&JSON.stringify(cuerpo)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'No se pudo completar');return d}
