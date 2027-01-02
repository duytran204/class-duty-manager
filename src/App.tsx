import { useEffect, useMemo, useState } from 'react'
import {
  LayoutDashboard, Users, CalendarDays, ClipboardCheck, BarChart3, Bell, Settings,
  LogOut, Plus, Search, CheckCircle2, Clock3, AlertTriangle, Menu, X, ChevronDown,
  Trash2, Pencil, Camera, ShieldCheck, UserRound, CalendarPlus, RefreshCw
} from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { configured, supabase } from './supabase'

type Role = 'class_leader' | 'team_leader' | 'member' | 'teacher'
type Student = { id:string; full_name:string; student_code:string|null; team_id:string|null; role:Role; email?:string }
type Team = { id:string; name:string; leader_id?:string|null }
type Duty = { id:string; team_id:string; duty_date:string; week_key:string; task_name:string; assignee_id:string|null; status:'todo'|'doing'|'done'; confirmed:boolean; is_day_off?:boolean; proof_url?:string|null; note?:string|null }
type Notice = { id:string; title:string; body:string; category?:string; created_at:string; read_at?:string|null; event_key?:string|null }
type PendingAccount = { user_id:string; email:string|null; display_name:string; normalized_name:string; created_at:string }
const DUTY_TASK = 'Trực nhật'
const weekdays = (weekStart:string) => Array.from({length:5},(_,i)=>{const d=new Date(weekStart+'T12:00:00');d.setDate(d.getDate()+i);return d.toISOString().slice(0,10)})
const roleNames:Record<Role,string> = {class_leader:'Lớp trưởng',team_leader:'Tổ trưởng',member:'Thành viên',teacher:'Giáo viên'}
const statusNames = {todo:'Chưa thực hiện',doing:'Đang thực hiện',done:'Đã hoàn thành'}
const demoTeams:Team[] = ['Tổ 1','Tổ 2','Tổ 3','Tổ 4'].map((name,i)=>({id:`demo-team-${i+1}`,name}))
const demoStudents:Student[] = Array.from({length:20},(_,i)=>({id:`demo-student-${i+1}`,full_name:['Nguyễn Minh Anh','Trần Gia Bảo','Lê Hoàng Yến','Phạm Quốc Huy','Võ Khánh Linh'][i%5]+` ${Math.floor(i/5)+1}`,student_code:`11A1${String(i+1).padStart(2,'0')}`,team_id:demoTeams[Math.floor(i/5)].id,role:i%5===0?'team_leader':'member'}))
const today = new Date().toISOString().slice(0,10)
const weekKey = (d:string) => { const date=new Date(d+'T12:00:00'); const day=(date.getDay()+6)%7; date.setDate(date.getDate()-day); return date.toISOString().slice(0,10) }

export default function App() {
  const [session,setSession] = useState<any>(null)
  const [authLoading,setAuthLoading] = useState(true)
  const [profileLoading,setProfileLoading] = useState(false)
  const [profileError,setProfileError] = useState('')
  const [profile,setProfile] = useState<Student|null>(null)
  const [tab,setTab] = useState('dashboard')
  const [teams,setTeams] = useState<Team[]>(demoTeams)
  const [students,setStudents] = useState<Student[]>(demoStudents)
  const [duties,setDuties] = useState<Duty[]>([])
  const [notices,setNotices] = useState<Notice[]>([])
  const [notificationFilter,setNotificationFilter] = useState<'all'|'unread'|'read'>('all')
  const [pendingAccounts,setPendingAccounts] = useState<PendingAccount[]>([])
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [mobileOpen,setMobileOpen] = useState(false)
  const [query,setQuery] = useState('')
  const [showDuty,setShowDuty] = useState(false)
  const [showStudent,setShowStudent] = useState(false)
  const [showLogin,setShowLogin] = useState(!configured)
  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [studentForm,setStudentForm] = useState({full_name:'',student_code:'',team_id:demoTeams[0].id,role:'member' as Role,password:''})
  const [dutyForm,setDutyForm] = useState({team_id:demoTeams[0].id})
  const [weekStart,setWeekStart] = useState(weekKey(today))
  const [dailyAssignees,setDailyAssignees] = useState<Record<string,string[]>>({})
  const [daysOff,setDaysOff] = useState<Record<string,boolean>>({})
  const [period,setPeriod] = useState('week')
  const [filterTeam,setFilterTeam] = useState('all')
  const [toast,setToast] = useState('')

  const role:Role = profile?.role || 'member'
  const canManage = role==='class_leader' || role==='teacher'
  const canAssign = role==='teacher'
  const canConfirm = role==='teacher' || role==='team_leader'
  const visibleStudents = useMemo(()=>students.filter(s=>s.full_name.toLowerCase().includes(query.toLowerCase())||Boolean(s.student_code?.toLowerCase().includes(query.toLowerCase()))),[students,query])
  const activeDuties = duties.filter(d=>!d.is_day_off)
  const completed = activeDuties.filter(d=>d.status==='done').length
  const pending = activeDuties.filter(d=>d.status!=='done').length
  const violationCount = teams.map(t=>({name:t.name,value:activeDuties.filter(d=>d.team_id===t.id&&d.status!=='done'&&d.confirmed).length}))
  const chartData = teams.map(t=>({name:t.name,hoanThanh:activeDuties.filter(d=>d.team_id===t.id&&d.status==='done').length,viPham:activeDuties.filter(d=>d.team_id===t.id&&d.confirmed&&d.status!=='done').length}))
  const unreadCount = notices.filter(n=>!n.read_at).length
  const filteredNotices = notices.filter(n=>notificationFilter==='all' || (notificationFilter==='unread' ? !n.read_at : Boolean(n.read_at)))
  const myTeamId = profile?.team_id || null
  const scopedDuties = duties.filter(d=>filterTeam==='all'||d.team_id===filterTeam).filter(d=>role!=='member'||d.is_day_off||d.assignee_id===profile?.id)
  const canEditDutyStatus = (d:Duty) => role==='member' && d.assignee_id===profile?.id
  useEffect(()=>{ if(role==='team_leader' && myTeamId) setDutyForm(v=>({...v,team_id:myTeamId})) },[role,myTeamId])
  useEffect(()=>{if(tab==='students'&&role==='teacher')loadPendingAccounts()},[tab,role])

  useEffect(()=>{
    if(!supabase) return
    supabase.auth.getSession().then(({data})=>{setSession(data.session);setAuthLoading(false)})
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,s)=>{setSession(s);setAuthLoading(false)})
    return ()=>subscription.unsubscribe()
  },[])
  useEffect(()=>{
    const client=supabase
    if(!client||!session?.user) return
    let alive=true
    setProfileLoading(true)
    setProfileError('')
    setProfile(null)
    ;(async()=>{
      const {data:p,error:profileFetchError}=await client.from('profiles').select('*').eq('id',session.user.id).single()
      if(!alive)return
      if(profileFetchError || !p){
        setProfileError(profileFetchError?.message || 'Tài khoản chưa có hồ sơ trong bảng profiles.')
        setProfileLoading(false)
        return
      }
      setProfile(p)
      const {error:reminderError}=await client.rpc('generate_duty_reminders')
      if(reminderError) console.warn('Could not generate duty reminders:',reminderError.message)
      await Promise.all([loadTeams(),loadStudents(),loadDuties(),loadNotices()])
      if(alive)setProfileLoading(false)
    })()
    return ()=>{alive=false}
  },[session])
  useEffect(()=>{
    const client=supabase
    if(!client || !session?.user?.id) return
    const userId=session.user.id as string
    const channel=client.channel(`notifications-${userId}`)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications',filter:`user_id=eq.${userId}`},payload=>{
        const notice=payload.new as Notice
        setNotices(current=>[notice,...current.filter(item=>item.id!==notice.id)].slice(0,50))
        if('Notification' in window && Notification.permission==='granted'){
          navigator.serviceWorker?.ready.then(registration=>registration.showNotification(notice.title,{body:notice.body,icon:'/icon-192.svg',badge:'/icon-192.svg',data:{url:'/'}})).catch(()=>undefined)
        }
      })
      .subscribe()
    return ()=>{ void client.removeChannel(channel) }
  },[session?.user?.id])
  async function loadTeams(){
    if(!supabase)return
    const {data,error}=await supabase.from('teams').select('*').order('name')
    if(error){setError(error.message);return}
    if(data?.length){
      setTeams(data)
      setDutyForm(v=>({...v,team_id:data.some(t=>t.id===v.team_id)?v.team_id:data[0].id}))
      setStudentForm(v=>({...v,team_id:data.some(t=>t.id===v.team_id)?v.team_id:data[0].id}))
    }
  }
  async function loadStudents(){if(!supabase)return;const {data,error}=await supabase.from('profiles').select('*').order('full_name');if(error)setError(error.message);else if(data)setStudents(data)}
  async function loadDuties(){if(!supabase)return;const [dutyResult,offResult]=await Promise.all([supabase.from('duties').select('*').order('duty_date',{ascending:false}),supabase.from('duty_day_offs').select('*').order('duty_date',{ascending:false})]);if(dutyResult.error){setError(dutyResult.error.message);return}if(offResult.error){setError(offResult.error.message);return}const offRows=(offResult.data||[]).map(d=>({...d,task_name:DUTY_TASK,assignee_id:null,status:'todo' as const,confirmed:false,is_day_off:true} as Duty));const offKeys=new Set(offRows.map(d=>d.team_id+'|'+d.duty_date));setDuties([...(dutyResult.data||[]).filter(d=>!offKeys.has(d.team_id+'|'+d.duty_date)),...offRows])}
  async function loadNotices(){if(!supabase)return;const {data}=await supabase.from('notifications').select('*').order('created_at',{ascending:false}).limit(50);if(data)setNotices(data)}
  async function loadPendingAccounts(){if(!supabase||role!=='teacher')return;const {data,error}=await supabase.from('pending_auth_users').select('*').order('created_at',{ascending: true});if(error)setError(error.message);else if(data)setPendingAccounts(data)}
  async function deletePendingAccount(a:PendingAccount){if(role!=='teacher'||!supabase)return;if(!window.confirm('Xóa tài khoản chưa khớp danh sách của '+a.display_name+'? Thao tác này không thể hoàn tác.'))return;setBusy(true);const {data,error}=await supabase.functions.invoke('delete-pending-account',{body:{user_id:a.user_id}});setBusy(false);if(error||data?.error){setError(error?.message||data.error);return}setPendingAccounts(v=>v.filter(x=>x.user_id!==a.user_id));flash('Đã xóa tài khoản không hợp lệ.');}
  function flash(s:string){setToast(s);window.setTimeout(()=>setToast(''),2800)}
  async function signIn(e:React.FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setError('');const {error}=await supabase.auth.signInWithPassword({email,password});setBusy(false);if(error)setError(error.message);else setShowLogin(false)}
  async function signInWithGoogle(){if(!supabase)return;setBusy(true);setError('');const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.origin,queryParams:{hd:'thptchv.edu.vn',prompt:'select_account'}}});if(error){setBusy(false);setError(error.message)}}
  async function signOut(){await supabase?.auth.signOut();setSession(null);setProfile(null);setProfileError('')}
  async function addStudent(e:React.FormEvent){
    e.preventDefault()
    if(!supabase){setStudents(v=>[...v,{...studentForm,id:`demo-${Date.now()}`} as Student]);setShowStudent(false);return}
    if(!canManage)return
    setBusy(true);setError('')
    const {data,error}=await supabase.functions.invoke('create-account',{body:{
      full_name:studentForm.full_name,student_code:studentForm.student_code,
      team_id:studentForm.team_id,role:studentForm.role,password:studentForm.password
    }})
    setBusy(false)
    if(error){setError(error.message);return}
    setShowStudent(false)
    setStudentForm(v=>({...v,full_name:'',student_code:'',password:''}))
    await loadStudents()
    flash(`Đã tạo tài khoản ${data?.email || studentForm.student_code}`)
  }
  async function removeStudent(s:Student){if(!canManage)return;if(!supabase){setStudents(v=>v.filter(x=>x.id!==s.id));return}setError('Không thể xóa hồ sơ trực tiếp từ trình duyệt. Hãy khóa/xóa tài khoản qua quy trình quản trị Supabase để tránh hồ sơ mồ côi.')}
  function openDutyPlanner(){
    const teamId=role==='team_leader'&&myTeamId?myTeamId:dutyForm.team_id
    const next:Record<string,string[]>={}
    const off:Record<string,boolean>={}
    for(const d of duties){if(d.team_id===teamId&&d.week_key===weekStart&&d.task_name===DUTY_TASK){if(d.is_day_off){off[d.duty_date]=true;continue}if(d.assignee_id){if(!next[d.duty_date])next[d.duty_date]=[];if(next[d.duty_date].length<2)next[d.duty_date].push(d.assignee_id)}}}
    setDutyForm({team_id:teamId});setDailyAssignees(next);setDaysOff(off);setShowDuty(true)
  }
  async function saveDuty(e:React.FormEvent){
    e.preventDefault()
    if(!canAssign)return
    const dates=weekdays(weekStart)
    const invalid=dates.find(date=>{
      const selected=(dailyAssignees[date]||[]).filter(Boolean)
      return !daysOff[date] && (selected.length===0 || selected.length>2 || new Set(selected).size!==selected.length)
    })
    if(invalid){setError('Mỗi ngày đi học cần ít nhất một học sinh; ngày nghỉ có thể chọn “Không trực”.');return}
    const assignments=dates.flatMap(date=>(daysOff[date]?[]:(dailyAssignees[date]||[]).filter(Boolean)).map(assignee_id=>({
      team_id:dutyForm.team_id,duty_date:date,week_key:weekStart,task_name:DUTY_TASK,
      assignee_id,status:'todo' as const,confirmed:false,excused:false,created_by:profile?.id
    })))
    setBusy(true);setError('')
    if(!supabase){
      const next=assignments.map((item,i)=>({...item,id:`demo-duty-${Date.now()}-${i}`} as Duty))
      const offRows=dates.filter(date=>daysOff[date]).map((date,i)=>({id:`demo-off-${Date.now()}-${i}`,team_id:dutyForm.team_id,duty_date:date,week_key:weekStart,task_name:DUTY_TASK,assignee_id:null,status:'todo' as const,confirmed:false,is_day_off:true}))
      setDuties(v=>[...v.filter(d=>!(d.team_id===dutyForm.team_id&&d.week_key===weekStart&&d.task_name===DUTY_TASK)),...next,...offRows])
      setBusy(false);setShowDuty(false);flash('Đã lưu lịch trực nhật và ngày nghỉ');return
    }
    setBusy(false);setShowDuty(false);setDailyAssignees({});setDaysOff({});await Promise.all([loadDuties(),loadNotices()]);
    flash('Đã lưu lịch trực nhật. Thông báo phân công đã được tạo tự động.');
  }
  async function updateStatus(d:Duty,status:Duty['status']){if(!supabase){setDuties(v=>v.map(x=>x.id===d.id?{...x,status}:x));return}const {error}=await supabase.from('duties').update({status}).eq('id',d.id);if(error)setError(error.message);else loadDuties()}
  async function confirmDuty(d:Duty){if(!canConfirm||d.status!=='done'||(role==='team_leader'&&d.team_id!==myTeamId))return;if(!supabase){setDuties(v=>v.map(x=>x.id===d.id?{...x,confirmed:true}:x));return}const {error}=await supabase.from('duties').update({confirmed:true}).eq('id',d.id);if(error)setError(error.message);else loadDuties()}
  async function deleteDuty(d:Duty){if(role!=='teacher')return;if(!supabase){setDuties(v=>v.filter(x=>x.id!==d.id));return}const {error}=await supabase.from('duties').delete().eq('id',d.id);if(error)setError(error.message);else loadDuties()}
  async function requestMakeup(team:Team){if(!canManage)return;const msg=prompt(`Lý do yêu cầu ${team.name} trực nhật bổ sung:`);if(msg===null)return;if(!supabase){flash(`Đã tạo yêu cầu trực bổ sung cho ${team.name}`);return}const {error}=await supabase.from('makeup_duties').insert({team_id:team.id,reason:msg,status:'scheduled'});if(error)setError(error.message);else flash('Đã tạo lịch trực bổ sung')}
  async function markRead(n:Notice){if(!supabase)return;const readAt=new Date().toISOString();const {error}=await supabase.from('notifications').update({read_at:readAt}).eq('id',n.id);if(error){setError(error.message);return}setNotices(current=>current.map(item=>item.id===n.id?{...item,read_at:readAt}:item))}
  async function markAllRead(){
    if(!supabase||!profile||unreadCount===0)return
    const readAt=new Date().toISOString()
    const {error}=await supabase.from('notifications').update({read_at:readAt}).eq('user_id',profile.id).is('read_at',null)
    if(error){setError(error.message);return}
    setNotices(current=>current.map(item=>item.read_at?item:{...item,read_at:readAt}))
    flash('Đã đánh dấu tất cả thông báo là đã đọc.')
  }
  const pushConfigured=Boolean(import.meta.env.VITE_FIREBASE_API_KEY&&import.meta.env.VITE_FIREBASE_AUTH_DOMAIN&&import.meta.env.VITE_FIREBASE_PROJECT_ID&&import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID&&import.meta.env.VITE_FIREBASE_APP_ID&&import.meta.env.VITE_FIREBASE_VAPID_KEY)
  async function loadFirebaseScript(src:string){
    await new Promise<void>((resolve,reject)=>{
      const existing=document.querySelector(`script[data-firebase-src="${src}"]`) as HTMLScriptElement|null
      if(existing){if((existing as any).dataset.loaded==='true'){resolve();return}existing.addEventListener('load',()=>resolve(),{once:true});existing.addEventListener('error',()=>reject(new Error('Không tải được Firebase SDK.')),{once:true});return}
      const script=document.createElement('script');script.src=src;script.async=true;script.dataset.firebaseSrc=src
      script.onload=()=>{script.dataset.loaded='true';resolve()}
      script.onerror=()=>reject(new Error('Không tải được Firebase SDK.'))
      document.head.appendChild(script)
    })
  }
  async function enablePush(){
    if(!supabase||!session?.user){flash('Bạn cần đăng nhập để bật thông báo.');return}
    if(!pushConfigured){flash('Firebase chưa được cấu hình cho website.');return}
    if(!('Notification'in window)||!('serviceWorker'in navigator)){flash('Trình duyệt này chưa hỗ trợ thông báo đẩy.');return}
    try{
      const permission=await Notification.requestPermission()
      if(permission!=='granted'){flash('Bạn chưa cấp quyền thông báo.');return}
      await loadFirebaseScript('https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js')
      await loadFirebaseScript('https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js')
      const firebase=(window as typeof window & {firebase?:any}).firebase
      if(!firebase)throw new Error('Firebase SDK chưa sẵn sàng.')
      const firebaseConfig={
        apiKey:import.meta.env.VITE_FIREBASE_API_KEY!,
        authDomain:import.meta.env.VITE_FIREBASE_AUTH_DOMAIN!,
        projectId:import.meta.env.VITE_FIREBASE_PROJECT_ID!,
        messagingSenderId:import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID!,
        appId:import.meta.env.VITE_FIREBASE_APP_ID!
      }
      if(!firebase.apps.length)firebase.initializeApp(firebaseConfig)
      const swUrl=new URL('/firebase-messaging-sw.js',window.location.origin)
      Object.entries(firebaseConfig).forEach(([key,value])=>swUrl.searchParams.set(key,value))
      const registration=await navigator.serviceWorker.register(swUrl.toString(),{scope:'/'})
      const messaging=firebase.messaging()
      const token=await messaging.getToken({vapidKey:import.meta.env.VITE_FIREBASE_VAPID_KEY,serviceWorkerRegistration:registration})
      if(!token)throw new Error('Firebase chưa cấp được mã thiết bị. Hãy kiểm tra Web Push certificate key (VAPID).')
      const {error:saveError}=await supabase.from('push_tokens').upsert({
        user_id:session.user.id,fcm_token:token,device_label:navigator.userAgent.slice(0,180)
      },{onConflict:'fcm_token'})
      if(saveError)throw saveError
      flash('Đã bật thông báo trên thiết bị này.')
    }catch(err){
      console.error('Enable push failed:',err)
      flash(err instanceof Error?err.message:'Không thể bật thông báo. Hãy thử lại.')
    }
  }
  const nav=[['dashboard','Tổng quan',LayoutDashboard],['schedule','Lịch trực nhật',CalendarDays],['tasks','Nhiệm vụ',ClipboardCheck],['students','Học sinh & tổ',Users],['reports','Thống kê',BarChart3],['notifications','Thông báo',Bell],['settings','Cài đặt',Settings]] as const
  const currentTitle=nav.find(n=>n[0]===tab)?.[1]||'Tổng quan'

  if(configured && authLoading) return <div className="auth-page"><div className="auth-card"><p>Đang kiểm tra phiên đăng nhập...</p></div></div>
  if(configured && session && profileLoading) return <div className="auth-page"><div className="auth-card"><p>Đang tải hồ sơ tài khoản...</p></div></div>
  if(configured && session && !profile) return <div className="auth-page"><div className="auth-card"><h2>Không thể tải hồ sơ</h2><p className="error">{profileError || 'Tài khoản chưa được cấp hồ sơ hợp lệ.'}</p><button className="primary full" onClick={signOut}>Đăng xuất</button></div></div>
  if(!configured || !session) return <div className="auth-page"><div className="auth-card"><div className="brand-mark">CD</div><p className="eyebrow">CLASS DUTY MANAGER</p><h1>Quản lý trực nhật<br/><span>gọn gàng, minh bạch.</span></h1><p className="muted">Theo dõi lịch trực, phân công nhiệm vụ và đánh giá hoạt động của 4 tổ.</p>{!configured?<div className="setup-note"><AlertTriangle size={18}/><div><b>Chưa kết nối cơ sở dữ liệu</b><p>Đây là chế độ xem thử. Hãy cấu hình Supabase theo README để bật đăng nhập và lưu dữ liệu lâu dài.</p></div></div>:<form onSubmit={signIn} className="login-form"><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="email@lop.edu.vn"/></label><label>Mật khẩu<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="Mật khẩu"/></label><button className="primary full" disabled={busy}>{busy?'Đang đăng nhập':'Đăng nhập'}</button><button type="button" className="secondary full" disabled={busy} onClick={signInWithGoogle}>Đăng nhập bằng Google</button>{error&&<p className="error">{error}</p>}</form>}</div><div className="auth-decoration"><div className="decor-card"><CalendarDays size={28}/><b>Lịch trực tuần</b><span>Phân công rõ ràng cho từng thành viên</span><div className="fake-bars"><i/><i/><i/><i/></div></div></div></div>

  return <div className="app-shell">
    <aside className={`sidebar ${mobileOpen?'open':''}`}><div className="side-brand"><div className="brand-mark small">CD</div><div><b>Duty Manager</b><small>CLASSROOM WORKSPACE</small></div><button className="icon-btn close-menu" onClick={()=>setMobileOpen(false)}><X/></button></div><div className="class-pill"><span className="dot"/> LỚP 11A1 <ChevronDown size={14}/></div><nav>{nav.map(([id,label,Icon])=><button key={id} className={tab===id?'nav-item active':'nav-item'} onClick={()=>{setTab(id);setMobileOpen(false)}}><Icon size={19}/><span>{label}</span>{id==='notifications'&&unreadCount>0&&<em>{unreadCount}</em>}</button>)}</nav><div className="sidebar-bottom"><div className="profile-mini"><div className="avatar">{(profile?.full_name||'L').slice(0,1)}</div><div><b>{profile?.full_name||'Lớp trưởng'}</b><small>{roleNames[role]}</small></div></div><button className="nav-item logout" onClick={signOut}><LogOut size={18}/> Đăng xuất</button></div></aside>
    {mobileOpen&&<div className="scrim" onClick={()=>setMobileOpen(false)}/>}
    <main className="main"><header className="topbar"><button className="icon-btn menu-btn" onClick={()=>setMobileOpen(true)}><Menu/></button><div><div className="breadcrumb">Không gian lớp học <span>/</span> <b>{currentTitle}</b></div><h2>{currentTitle}</h2></div><div className="top-actions"><button className="icon-btn notification-btn" onClick={()=>setTab('notifications')}><Bell size={19}/>{unreadCount>0&&<i/>}</button><div className="top-user"><div className="avatar">{(profile?.full_name||'L').slice(0,1)}</div><div><b>{profile?.full_name||'Lớp trưởng'}</b><small>{roleNames[role]}</small></div></div></div></header>
    {error&&<div className="alert-error">{error}<button onClick={()=>setError('')}>Đóng</button></div>}
    {tab==='dashboard'&&<section className="content"><div className="welcome-row"><div><p className="eyebrow">THỨ {new Date().getDay()===0?'CHỦ NHẬT':new Date().getDay()+1} · {new Date().toLocaleDateString('vi-VN',{day:'2-digit',month:'long',year:'numeric'})}</p><h1>Xin chào{profile?.full_name?`, ${profile.full_name.split(' ').slice(-1)[0]}`:''}!</h1><p className="muted">Cùng giữ cho lớp học sạch đẹp và ngăn nắp nhé.</p></div>{canAssign&&<button className="primary" onClick={openDutyPlanner}><Plus size={17}/> Tạo lịch trực</button>}</div><div className="stats-grid"><Stat icon={<ClipboardCheck/>} label="Tổng nhiệm vụ" value={duties.length} hint="Trong dữ liệu hiện tại" tone="blue"/><Stat icon={<CheckCircle2/>} label="Đã hoàn thành" value={completed} hint={`${duties.length?Math.round(completed/duties.length*100):0}% tổng nhiệm vụ`} tone="green"/><Stat icon={<Clock3/>} label="Chưa hoàn thành" value={pending} hint="Cần theo dõi" tone="orange"/><Stat icon={<Users/>} label="Số tổ" value={teams.length} hint="Đang hoạt động" tone="purple"/></div><div className="dashboard-grid"><div className="panel chart-panel"><div className="panel-head"><div><h3>Hiệu quả trực nhật</h3><p className="muted">So sánh nhiệm vụ giữa các tổ</p></div><select value={period} onChange={e=>setPeriod(e.target.value)}><option value="week">Tuần này</option><option value="month">Tháng này</option><option value="term">Học kỳ</option></select></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} barGap={8}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="name" axisLine={false} tickLine={false}/><YAxis axisLine={false} tickLine={false} allowDecimals={false}/><Tooltip/><Bar dataKey="hoanThanh" name="Hoàn thành" fill="#2675e8" radius={[5,5,0,0]}/><Bar dataKey="viPham" name="Vi phạm xác nhận" fill="#f59e0b" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div><div className="legend"><span><i className="blue-dot"/> Hoàn thành</span><span><i className="orange-dot"/> Vi phạm xác nhận</span></div></div><div className="panel ranking-panel"><div className="panel-head"><div><h3>Xếp hạng các tổ</h3><p className="muted">Theo nhiệm vụ hoàn thành</p></div><span className="soft-tag">Tuần này</span></div>{teams.map((t,i)=>{const count=duties.filter(d=>d.team_id===t.id&&d.status==='done').length;return <div className="rank-row" key={t.id}><span className={`rank-num rank-${i+1}`}>{i+1}</span><div className="rank-info"><b>{t.name}</b><small>{count} nhiệm vụ hoàn thành</small></div><span className="rank-score">{count} <small>việc</small></span></div>})}</div></div><div className="panel"><div className="panel-head"><div><h3>Lịch trực gần đây</h3><p className="muted">Các nhiệm vụ mới được phân công</p></div><button className="text-btn" onClick={()=>setTab('schedule')}>Xem tất cả →</button></div><DutyTable duties={duties.slice(0,5)} teams={teams} students={students} onStatus={updateStatus} onConfirm={confirmDuty} canConfirm={canConfirm} canEditStatus={canEditDutyStatus}/></div></section>}
    {tab==='schedule'&&<section className="content"><PageHeading title="Lịch trực nhật" desc="Quản lý lịch trực theo ngày và theo tuần." action={canAssign?<button className="primary" onClick={()=>setShowDuty(true)}><Plus size={17}/> Thêm phân công</button>:null}/><div className="toolbar"><div className="searchbox"><Search size={17}/><input placeholder="Tìm nhiệm vụ..." value={query} onChange={e=>setQuery(e.target.value)}/></div><select value={filterTeam} onChange={e=>setFilterTeam(e.target.value)}><option value="all">Tất cả các tổ</option>{teams.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></div><div className="panel"><DutyTable duties={scopedDuties.filter(d=>d.task_name.toLowerCase().includes(query.toLowerCase()))} teams={teams} students={students} onStatus={updateStatus} onConfirm={confirmDuty} canConfirm={canConfirm} canEditStatus={canEditDutyStatus} onDelete={deleteDuty} canAssign={role==='teacher'}/></div></section>}
    {tab==='tasks'&&<section className="content"><PageHeading title="Nhiệm vụ trực nhật" desc="Cập nhật tiến độ và xác nhận kết quả công việc."/><div className="task-grid">{scopedDuties.map(d=><div className="task-card" key={d.id}><div className="task-card-top"><span className="task-icon"><ClipboardCheck size={19}/></span><span className={`status status-${d.status}`}>{d.is_day_off?'Ngày nghỉ':statusNames[d.status]}</span></div><h3>{d.task_name}</h3><p>{teams.find(t=>t.id===d.team_id)?.name||'—'} · {d.duty_date}</p><div className="assignee">{d.is_day_off?'Không có phân công ngày nghỉ':students.find(s=>s.id===d.assignee_id)?.full_name||'Chưa phân công'}</div>{!d.is_day_off&&<div className="task-actions"><select disabled={!canEditDutyStatus(d)} value={d.status} onChange={e=>updateStatus(d,e.target.value as Duty['status'])}><option value="todo">Chưa thực hiện</option><option value="doing">Đang thực hiện</option><option value="done">Đã hoàn thành</option></select>{canConfirm&&d.status==='done'&&<button disabled={d.confirmed} className={d.confirmed?'confirm-btn confirmed':'confirm-btn'} onClick={()=>confirmDuty(d)}><ShieldCheck size={15}/>{d.confirmed?'Đã xác nhận':'Tổ trưởng xác nhận'}</button>}</div>}</div>)}{!scopedDuties.length&&<Empty text="Chưa có nhiệm vụ nào. Hãy tạo lịch trực mới."/>}</div></section>}
    {tab==='students'&&<section className="content"><PageHeading title="Học sinh & tổ" desc="Quản lý danh sách thành viên, tổ trưởng và cơ cấu tổ." action={canManage?<button className="primary" onClick={()=>setShowStudent(true)}><Plus size={17}/> Thêm học sinh</button>:null}/>{role==='teacher'&&<div className="panel"><div className="panel-head"><div><h3>Tài khoản chờ xác minh</h3><p className="muted">Tài khoản Google có tên không khớp danh sách 35 học sinh. Chưa được cấp quyền truy cập lớp.</p></div><button className="secondary" onClick={loadPendingAccounts}><RefreshCw size={15}/> Làm mới</button></div>{pendingAccounts.length?pendingAccounts.map(a=><div className="notice-row" key={a.user_id}><div className="notice-body"><b>{a.display_name}</b><p>{a.email||'Không có email'}</p><small>{new Date(a.created_at).toLocaleString('vi-VN')}</small></div><button className="icon-btn danger" disabled={busy} onClick={()=>deletePendingAccount(a)} title="Xóa tài khoản"><Trash2 size={16}/></button></div>):<Empty text="Không có tài khoản nào đang chờ xác minh."/>}</div>}<div className="team-grid">{teams.map((t,i)=><div className="team-card" key={t.id}><div className="team-card-head"><div className={`team-symbol t${i+1}`}>{i+1}</div><div><h3>{t.name}</h3><p>{students.filter(s=>s.team_id===t.id).length} thành viên</p></div><span className="soft-tag">Đang hoạt động</span></div><div className="team-leader"><ShieldCheck size={16}/><span>Tổ trưởng: <b>{students.find(s=>s.id===t.leader_id)?.full_name||students.find(s=>s.team_id===t.id&&s.role==='team_leader')?.full_name||'Chưa chỉ định'}</b></span></div><div className="member-list">{students.filter(s=>s.team_id===t.id).slice(0,4).map(s=><div className="member-row" key={s.id}><div className="avatar tiny">{s.full_name[0]}</div><span>{s.full_name}</span>{s.role==='team_leader'&&<span className="leader-tag">Tổ trưởng</span>}</div>)}</div><div className="team-card-foot"><span>{students.filter(s=>s.team_id===t.id).length} học sinh</span><button className="text-btn" onClick={()=>{setFilterTeam(t.id);setTab('schedule')}}>Xem lịch →</button></div></div>)}</div><div className="panel"><div className="panel-head"><div><h3>Danh sách học sinh</h3><p className="muted">Tìm kiếm và quản lý thành viên lớp</p></div><div className="searchbox compact"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tên hoặc mã học sinh"/></div></div><div className="table-scroll"><table><thead><tr><th>Học sinh</th><th>Mã học sinh</th><th>Tổ</th><th>Vai trò</th><th></th></tr></thead><tbody>{visibleStudents.map(s=><tr key={s.id}><td><div className="student-cell"><div className="avatar tiny">{s.full_name[0]}</div><b>{s.full_name}</b></div></td><td>{s.student_code}</td><td>{teams.find(t=>t.id===s.team_id)?.name}</td><td><span className="role-tag">{roleNames[s.role]}</span></td><td>{canManage&&<button className="icon-btn danger" onClick={()=>removeStudent(s)} title="Xóa học sinh"><Trash2 size={16}/></button>}</td></tr>)}</tbody></table></div></div></section>}
    {tab==='reports'&&<section className="content"><PageHeading title="Thống kê & đánh giá" desc="Theo dõi kết quả theo tuần, tháng và học kỳ."/><div className="toolbar"><select value={period} onChange={e=>setPeriod(e.target.value)}><option value="week">Theo tuần</option><option value="month">Theo tháng</option><option value="term">Theo học kỳ</option></select><span className="muted">Chỉ tính vi phạm đã được lớp trưởng xác nhận.</span></div><div className="stats-grid"><Stat icon={<CheckCircle2/>} label="Đã hoàn thành" value={completed} hint="Nhiệm vụ" tone="green"/><Stat icon={<AlertTriangle/>} label="Vi phạm xác nhận" value={duties.filter(d=>d.confirmed&&d.status!=='done').length} hint="Không tính lý do chính đáng" tone="orange"/><Stat icon={<Users/>} label="Tổ tham gia" value={teams.length} hint="Trong lớp" tone="blue"/><Stat icon={<CalendarDays/>} label="Lịch sử ghi nhận" value={duties.length} hint="Tổng nhiệm vụ" tone="purple"/></div><div className="panel"><div className="panel-head"><div><h3>Bảng xếp hạng tổ</h3><p className="muted">Dựa trên số nhiệm vụ đã hoàn thành</p></div></div><div className="table-scroll"><table><thead><tr><th>Thứ hạng</th><th>Tổ</th><th>Hoàn thành</th><th>Vi phạm xác nhận</th><th>Trạng thái</th><th></th></tr></thead><tbody>{teams.map((t,i)=><tr key={t.id}><td><b>#{i+1}</b></td><td><b>{t.name}</b></td><td>{duties.filter(d=>d.team_id===t.id&&d.status==='done').length}</td><td>{duties.filter(d=>d.team_id===t.id&&d.confirmed&&d.status!=='done').length}</td><td><span className="status status-done">Đang theo dõi</span></td><td>{canManage&&<button className="text-btn" onClick={()=>requestMakeup(t)}>Trực bổ sung</button>}</td></tr>)}</tbody></table></div></div><div className="panel"><div className="panel-head"><div><h3>Ngưỡng cảnh báo</h3><p className="muted">Cảnh báo khi tổ có hơn 3 vi phạm đã xác nhận trong một tuần.</p></div></div>{teams.map(t=>{const n=duties.filter(d=>d.team_id===t.id&&d.week_key===weekKey(today)&&d.confirmed&&d.status!=='done').length;return <div className="warning-row" key={t.id}><span>{t.name}</span><div className="progress"><i style={{width:`${Math.min(100,n/4*100)}%`}}/></div><b>{n}/4</b>{n>3&&<span className="warning-label">Cần trực bổ sung</span>}</div>})}</div></section>}
    {tab==='notifications' && <section className="content">
      <PageHeading title="Trung tâm thông báo" desc="Theo dõi lịch trực, báo cáo hoàn thành và nhiệm vụ còn tồn." action={unreadCount>0?<button className="secondary" onClick={markAllRead}>Đánh dấu tất cả đã đọc</button>:null} />
      <div className="notification-summary">
        <div><span>Tổng thông báo</span><b>{notices.length}</b></div>
        <div><span>Chưa đọc</span><b>{unreadCount}</b></div>
        <div><span>Đã đọc</span><b>{notices.length-unreadCount}</b></div>
      </div>
      <div className="notification-toolbar">
        <div className="notification-filters">
          <button className={notificationFilter==='all'?'filter-chip active':'filter-chip'} onClick={()=>setNotificationFilter('all')}>Tất cả</button>
          <button className={notificationFilter==='unread'?'filter-chip active':'filter-chip'} onClick={()=>setNotificationFilter('unread')}>Chưa đọc</button>
          <button className={notificationFilter==='read'?'filter-chip active':'filter-chip'} onClick={()=>setNotificationFilter('read')}>Đã đọc</button>
        </div>
        <button className="text-btn" onClick={loadNotices}><RefreshCw size={14}/> Làm mới</button>
      </div>
      <div className="panel notification-list">
        {filteredNotices.length ? filteredNotices.map(n => (
          <div className={n.read_at?'notice-row read':'notice-row unread'} key={n.id}>
            <div className={`notice-icon notice-${n.category||'general'}`}><Bell size={18}/></div>
            <div className="notice-body"><div className="notice-title-line"><b>{n.title}</b>{!n.read_at&&<span className="unread-dot"/>}</div><p>{n.body}</p><small>{new Date(n.created_at).toLocaleString('vi-VN')}</small></div>
            {!n.read_at && <button className="text-btn" onClick={() => markRead(n)}>Đánh dấu đã đọc</button>}
          </div>
        )) : <Empty text={notificationFilter==='unread'?'Bạn đã đọc tất cả thông báo.':notificationFilter==='read'?'Chưa có thông báo đã đọc.':'Chưa có thông báo nào.'} />}
      </div>
      <div className="panel settings-panel"><h3>Thông báo đẩy trên thiết bị</h3>
        <p className="muted">{pushConfigured?'Đăng ký thiết bị để chuẩn bị nhận thông báo đẩy.':'Thông báo trong website hoạt động tự động. Muốn nhận thông báo khi đóng website, quản trị viên cần hoàn tất cấu hình Firebase Web Push.'}</p>
        <button className="primary" onClick={enablePush} disabled={!pushConfigured}><Bell size={16}/> {pushConfigured?'Đăng ký thiết bị này':'Chưa cấu hình Firebase'}</button>
        <p className="fine-print">Trên iPhone/iPad cần iOS/iPadOS 16.4 trở lên và thêm website vào Màn hình chính trước khi cấp quyền thông báo. Thông báo đẩy nền cần cấu hình máy chủ gửi FCM.</p>
      </div>
    </section>}
    {tab==='settings'&&<section className="content"><PageHeading title="Cài đặt" desc="Cấu hình tài khoản và thông báo trên thiết bị."/><div className="settings-layout"><div className="panel"><h3>Tài khoản hiện tại</h3><div className="account-box"><div className="avatar large">{profile?.full_name?.[0]||'L'}</div><div><b>{profile?.full_name||'Chế độ xem thử'}</b><p className="muted">{session?.user?.email||'Chưa có email'}</p><span className="role-tag">{roleNames[role]}</span></div></div><button className="secondary" onClick={signOut}><LogOut size={16}/> Đăng xuất</button></div><div className="panel"><h3>Thông báo trên điện thoại</h3><p className="muted">Cho phép trình duyệt gửi thông báo khi đến lịch trực, có thay đổi phân công hoặc yêu cầu trực bổ sung.</p><button className="primary" onClick={enablePush} disabled={!pushConfigured}><Bell size={16}/> {pushConfigured?'Bật thông báo trên thiết bị':'Firebase chưa được cấu hình'}</button><p className="fine-print">{pushConfigured?'Thiết bị sẽ đăng ký nhận thông báo qua Firebase Cloud Messaging.':'Cần cấu hình Firebase Web App và VAPID key trong biến môi trường Production của Vercel.'} iPhone/iPad cần iOS/iPadOS 16.4 trở lên và website được thêm vào Màn hình chính.</p></div><div className="panel"><h3>Ứng dụng</h3><p className="muted">Class Duty Manager · PWA</p><button className="secondary" onClick={()=>window.location.reload()}><RefreshCw size={16}/> Tải lại ứng dụng</button></div></div></section>}
    </main>
    {showDuty&&<Modal title="Phân công trực nhật theo tuần" close={()=>setShowDuty(false)}><form className="modal-form" onSubmit={saveDuty}><label>Tổ<select disabled={!canManage} value={dutyForm.team_id} onChange={e=>{setDutyForm({team_id:e.target.value});setDailyAssignees({});setDaysOff({})}}>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label>Tuần bắt đầu (chọn ngày bất kỳ trong tuần)<input type="date" value={weekStart} onChange={e=>{setWeekStart(weekKey(e.target.value));setDailyAssignees({});setDaysOff({})}} required/></label><p className="muted">Mỗi ngày đi học phân công tối đa 2 học sinh. Với ngày nghỉ, chọn “Không trực”.</p>{weekdays(weekStart).map((date,i)=><div key={date}><label>{['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu'][i]} · {new Date(date+'T12:00:00').toLocaleDateString('vi-VN')}<select value={daysOff[date]?'__DAY_OFF__':(dailyAssignees[date]||[])[0]||''} onChange={e=>{if(e.target.value==='__DAY_OFF__'){setDaysOff(v=>({...v,[date]:true}));setDailyAssignees(v=>({...v,[date]:[]}))}else{setDaysOff(v=>({...v,[date]:false}));setDailyAssignees(v=>({...v,[date]:[e.target.value,(v[date]||[])[1]||'']}))}}}><option value="">Chọn học sinh thứ nhất</option><option value="__DAY_OFF__">Ngày nghỉ – không trực</option>{students.filter(s=>s.team_id===dutyForm.team_id&&s.role!=='teacher'&&s.role!=='class_leader').map(s=><option key={s.id} value={s.id}>{s.full_name}</option>)}</select></label><label>Học sinh thứ hai (không bắt buộc)<select disabled={Boolean(daysOff[date])} value={(dailyAssignees[date]||[])[1]||''} onChange={e=>setDailyAssignees(v=>({...v,[date]:[(v[date]||[])[0]||'',e.target.value]}))}><option value="">Không chọn</option>{students.filter(s=>s.team_id===dutyForm.team_id&&s.role!=='teacher'&&s.role!=='class_leader'&&s.id!==(dailyAssignees[date]||[])[0]).map(s=><option key={s.id} value={s.id}>{s.full_name}</option>)}</select></label>{daysOff[date]&&<p className="muted">Ngày này không có phân công trực nhật.</p>}</div>)}<button className="primary full" disabled={busy}>{busy?'Đang lưu...':'Lưu phân công tuần'}</button></form></Modal>}
    {showStudent&&<Modal title="Thêm học sinh" close={()=>setShowStudent(false)}><form className="modal-form" onSubmit={addStudent}><label>Họ và tên<input required value={studentForm.full_name} onChange={e=>setStudentForm({...studentForm,full_name:e.target.value})}/></label><label>Mã học sinh<input required value={studentForm.student_code} onChange={e=>setStudentForm({...studentForm,student_code:e.target.value})}/></label><label>Mật khẩu tạm thời<input type="password" minLength={8} maxLength={72} required value={studentForm.password} onChange={e=>setStudentForm({...studentForm,password:e.target.value})}/></label><label>Tổ<select value={studentForm.team_id} onChange={e=>setStudentForm({...studentForm,team_id:e.target.value})}>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label>Vai trò<select value={studentForm.role} onChange={e=>setStudentForm({...studentForm,role:e.target.value as Role})}><option value="member">Thành viên</option><option value="team_leader">Tổ trưởng</option></select></label><button className="primary full" disabled={busy}>{busy?'Đang tạo tài khoản...':'Thêm học sinh'}</button></form></Modal>}
    {toast&&<div className="toast">{toast}</div>}
  </div>
}

function Stat({icon,label,value,hint,tone}:{icon:React.ReactNode,label:string,value:number,hint:string,tone:string}){return <div className="stat-card"><div className={`stat-icon ${tone}`}>{icon}</div><div><p>{label}</p><strong>{value}</strong><small>{hint}</small></div></div>}
function PageHeading({title,desc,action}:{title:string,desc:string,action?:React.ReactNode}){return <div className="page-heading"><div><h1>{title}</h1><p className="muted">{desc}</p></div>{action}</div>}
function Empty({text}:{text:string}){return <div className="empty"><ClipboardCheck size={28}/><p>{text}</p></div>}
function Modal({title,close,children}:{title:string,close:()=>void,children:React.ReactNode}){return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}><div className="modal"><div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={close}><X size={19}/></button></div>{children}</div></div>}
function DutyTable({duties,teams,students,onStatus,onConfirm,canConfirm,canEditStatus,onDelete,canAssign}:{duties:Duty[],teams:Team[],students:Student[],onStatus:(d:Duty,s:Duty['status'])=>void,onConfirm:(d:Duty)=>void,canConfirm:boolean,canEditStatus:(d:Duty)=>boolean,onDelete?:(d:Duty)=>void,canAssign?:boolean}) {
  return <div className="table-scroll"><table><thead><tr><th>Ngày</th><th>Nhiệm vụ</th><th>Tổ</th><th>Người thực hiện</th><th>Trạng thái</th><th>Xác nhận</th><th></th></tr></thead>
    <tbody>{duties.map(d => (
      <tr key={d.id}>
        <td>{new Date(d.duty_date+'T12:00:00').toLocaleDateString('vi-VN')}</td>
        <td><b>{d.is_day_off?'Ngày nghỉ – không trực':d.task_name}</b></td>
        <td>{teams.find(t=>t.id===d.team_id)?.name||'—'}</td>
        <td>{d.is_day_off?'—':students.find(s=>s.id===d.assignee_id)?.full_name||'Chưa phân công'}</td>
        <td>{d.is_day_off?<span className="muted">Không áp dụng</span>:<select className="status-select" disabled={!canEditStatus(d)} value={d.status} onChange={e=>onStatus(d,e.target.value as Duty['status'])}><option value="todo">Chưa thực hiện</option><option value="doing">Đang thực hiện</option><option value="done">Đã hoàn thành</option></select>}</td>
        <td>{d.is_day_off?<span className="muted">—</span>:d.confirmed ? <span className="confirmed-label"><CheckCircle2 size={14}/> Đã xác nhận</span> : canConfirm && d.status==='done' ? <button className="text-btn" onClick={()=>onConfirm(d)}>Xác nhận</button> : <span className="muted">Chờ học sinh hoàn thành</span>}</td>
        <td>{canAssign && onDelete ? <button className="icon-btn danger" onClick={()=>onDelete(d)}><Trash2 size={15}/></button> : null}</td>
      </tr>
    ))}</tbody></table>
    {!duties.length && <Empty text="Chưa có dữ liệu trực nhật." />}
  </div>
}
