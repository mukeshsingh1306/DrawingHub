import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  getCurrentProject,
  getProjectDashboard,
  getProjectDrawings,
  getProjectDrawing,
  getProjectDrawingVersions,
  createProject,
  registerProjectUser,
  updateProjectDrawing,
  updateProjectDrawingVersion,
  deleteProjectDrawing,
  downloadProjectDrawing,
  uploadProjectDrawing,
  getHealth,
  createProjectDrawing,
  login,
  loginWithGoogle,
  setupAccountProject,
  type Dashboard,
  type Drawing,
  type DrawingVersion,
  type HealthResponse,
  type CurrentProject,
  type SignedInUser,
} from './api'
import './App.css'
import { DrawingPreview } from './DrawingPreview'
import { GoogleSignInButton } from './GoogleSignInButton'

import { emptyFilters, filterDrawings } from './drawingSearch'

function getSignedInUser(): SignedInUser | null {
  const stored = sessionStorage.getItem('drawinghub-user')
  if (stored) {
    try {
      const user = JSON.parse(stored)
      if (user?.isActive && user.displayName && sessionStorage.getItem('drawinghub-token')) return user
    } catch {
      sessionStorage.removeItem('drawinghub-user')
    }
  }
  return null
}

function signOut() {
  sessionStorage.removeItem('drawinghub-user')
  sessionStorage.removeItem('drawinghub-token')
  navigate('/sign-in')
}

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
}

type IconName =
  | 'grid'
  | 'layers'
  | 'users'
  | 'activity'
  | 'settings'
  | 'search'
  | 'plus'
  | 'arrow'
  | 'building'
  | 'file'
  | 'storage'
  | 'check'
  | 'clock'
  | 'logout'
  | 'menu'
  | 'close'

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
    layers: <><path d="m12 2 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5" /><path d="m3 17 9 5 9-5" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
    activity: <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06-1.42 1.42-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V20h-2v-.08a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06-1.42-1.42.06-.06A1.65 1.65 0 0 0 9.6 15a1.65 1.65 0 0 0-1.51-1H8v-2h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06L10.63 7.7l.06.06A1.65 1.65 0 0 0 12.51 8a1.65 1.65 0 0 0 1-1.51V6h2v.49A1.65 1.65 0 0 0 16.5 8a1.65 1.65 0 0 0 1.82-.33l.06-.06 1.42 1.42-.06.06A1.65 1.65 0 0 0 19.4 11a1.65 1.65 0 0 0 1.51 1H21v2h-.09A1.65 1.65 0 0 0 19.4 15Z" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
    arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
    building: <><rect x="4" y="2" width="16" height="20" rx="2" /><path d="M9 22v-4h6v4M8 6h2M14 6h2M8 10h2M14 10h2M8 14h2M14 14h2" /></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6" /></>,
    storage: <><path d="M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z" /><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    logout: <><path d="M10 17l5-5-5-5" /><path d="M15 12H3" /><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    close: <><path d="M18 6 6 18M6 6l12 12" /></>,
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}

function navigate(path: string) {
  window.history.pushState({}, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function usePath() {
  const [path, setPath] = useState(window.location.href)
  useEffect(() => {
    const update = () => setPath(window.location.href)
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [])
  return new URL(path)
}

function StatusPill({ status }: { status: string }) {
  const key = status.toLowerCase().replace(/\s/g, '-')
  return <span className={`status-pill ${key}`}><span className="status-dot" />{status}</span>
}

function drawingFileType(fileType?: string | null) {
  const normalized = fileType?.trim().replace(/^\./, '').toUpperCase()
  return normalized === 'PDF' || normalized === 'DWG' || normalized === 'DXF' ? normalized : 'FILE'
}

function totalDrawingFileSize(drawings: Drawing[]) {
  return drawings.reduce((total, drawing) => {
    const size = drawing.fileSize
    return total + (typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : 0)
  }, 0)
}

function formatStorageSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** unitIndex
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} ${units[unitIndex]}`
}

function DrawingFileThumbnail({ fileType }: { fileType?: string | null }) {
  const type = drawingFileType(fileType)
  return (
    <span className={`drawing-thumbnail drawing-thumbnail-${type.toLowerCase()}`} aria-hidden="true">
      <span className="drawing-thumbnail-art"><span /></span>
      <span className="drawing-thumbnail-type">{type}</span>
    </span>
  )
}

function Brand({ light = false }: { light?: boolean }) {
  return (
    <img
      className={`brand-logo ${light ? 'brand-logo-light' : ''}`}
      src="/drawinghub-logo.jpeg"
      alt="DrawingHub — Powered by MAI Technologies"
    />
  )
}

function TopNav({ authenticated = false }: { authenticated?: boolean }) {
  const [open, setOpen] = useState(false)

  return (
    <nav className="public-nav">
      <button className="brand" onClick={() => navigate('/')} aria-label="DrawingHub home">
        <Brand />
      </button>
      <button className="nav-menu" onClick={() => setOpen(!open)} aria-label="Toggle navigation" aria-expanded={open} aria-controls="public-nav-actions">
        <Icon name={open ? 'close' : 'menu'} />
      </button>
      <div id="public-nav-actions" className={`nav-actions ${open ? 'open' : ''}`}>
        {authenticated ? (
          <button className="button primary small" onClick={() => navigate(getSignedInUser()?.projectId ? '/projects' : '/project-setup')}>
            {getSignedInUser()?.projectId ? 'Open workspace' : 'Set up project'}
          </button>
        ) : (
          <>
            <button className="button ghost small" onClick={() => navigate('/sign-in')}>Sign in</button>
            <button className="button primary small" onClick={() => navigate('/register-project')}>Register project <Icon name="arrow" size={16} /></button>
          </>
        )}
      </div>
    </nav>
  )
}

function LandingPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  useEffect(() => { getHealth().then(setHealth).catch(() => setHealth({ status: 'offline', database: 'DrawHub' })) }, [])

  return (
    <div className="landing">
      <TopNav authenticated={!!getSignedInUser()} />
      <main>
        <section className="hero">
          <div className="hero-grid" />
          <div className="hero-copy">
            <div className="release-chip"><span className="pulse-dot" /> Drawing register live <span>Beta</span></div>
            <h1>Find the right drawing.<br /><em>Keep work moving.</em></h1>
            <p>Stop losing site time searching for the latest civil, plumbing or mechanical drawing. Keep project drawings, revisions and locations in one searchable register, so your team can find what it needs and get on with the work.</p>
          </div>
          <div className="hero-visual sample-drawing">
            <DrawingPreview sample />
          </div>
        </section>

        <section className="feature-section" id="features">
          <div className="section-heading"><h2>Everything your project needs.<br />Nothing it doesn’t.</h2></div>
          <div className="feature-grid">
            {[
              ['search', 'Instant drawing search', 'Find drawings by number, discipline, level, building or package.'],
              ['layers', 'Single drawing record', 'Keep the drawing number, revision, location and file metadata together.'],
              ['check', 'Project register', 'Keep drawings organized within their assigned project.'],
            ].map(([icon, title, text]) => (
              <article className="feature-card" key={title}>
                <div className="feature-icon"><Icon name={icon as IconName} /></div>
                <h3>{title}</h3><p>{text}</p>
                <button onClick={() => navigate('/sign-in')}>Explore <Icon name="arrow" size={15} /></button>
              </article>
            ))}
          </div>
        </section>

        <section className="workflow-section" id="drawing-record">
          <div className="workflow-copy"><h2>One drawing. A clear revision history.</h2><p>Keep every revision, its file, level, tower and issue date together in the project register.</p></div>
          <div className="workflow-track">
            {['Drawing', 'Revision', 'Location', 'File'].map((field, index) => <div className="workflow-node" key={field}><span>{index + 1}</span><strong>{field}</strong>{field === 'Drawing' && <small>PROJECT REGISTER</small>}</div>)}
          </div>
        </section>
        <div className="api-health"><span className={health?.status === 'healthy' ? 'online' : 'offline'} /> API <strong>{health?.status ?? 'checking'}</strong></div>
      </main>
    </div>
  )
}

function PublicFormPage({ mode }: { mode: 'register' | 'create-account' | 'sign-in' | 'forgot' | 'reset' | 'verify' }) {
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const isRegister = mode === 'register'
  const isAccountRegistration = mode === 'create-account'

  function saveSession(accessToken: string, user: SignedInUser) {
    sessionStorage.setItem('drawinghub-token', accessToken)
    sessionStorage.setItem('drawinghub-user', JSON.stringify(user))
  }

  async function finishGoogleSignIn(idToken: string) {
    setLoading(true)
    setError('')
    try {
      const result = await loginWithGoogle(idToken)
      saveSession(result.accessToken, result.user)
      navigate(result.user.projectId ? `/projects/${result.user.projectId}/dashboard` : '/project-setup')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Google sign-in failed.')
    } finally {
      setLoading(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')
    const form = new FormData(event.currentTarget)
    try {
      if (isRegister) {
        const project = await createProject({
          name: String(form.get('projectName') ?? ''),
          projectCode: String(form.get('projectCode') ?? ''),
          contactPersonName: String(form.get('contactPersonName') ?? ''),
          contactEmail: String(form.get('contactEmail') ?? ''),
          contactPhone: String(form.get('contactPhone') ?? ''),
          city: String(form.get('city') ?? ''),
        })
        const result = await registerProjectUser({
          projectId: project.projectId,
          name: String(form.get('contactPersonName') ?? ''),
          email: String(form.get('contactEmail') ?? ''),
          phoneNumber: String(form.get('contactPhone') ?? ''),
          password: String(form.get('password') ?? ''),
        })
        const displayName = String(form.get('contactPersonName') ?? 'Project Administrator')
        const email = String(form.get('contactEmail') ?? '')
        saveSession(result.accessToken, {
          userId: result.userId,
          projectId: result.projectId,
          displayName,
          email,
          isActive: true,
        })
        navigate(`/projects/${project.projectId}/dashboard`)
        return
      } else if (isAccountRegistration) {
        const result = await registerProjectUser({
          name: String(form.get('name') ?? ''),
          email: String(form.get('email') ?? ''),
          password: String(form.get('password') ?? ''),
        })
        saveSession(result.accessToken, {
          userId: result.userId,
          projectId: result.projectId,
          displayName: result.name,
          email: result.email,
          isActive: true,
        })
        navigate('/project-setup')
        return
      } else if (mode === 'sign-in') {
        const result = await login(String(form.get('email') ?? ''), String(form.get('password') ?? ''))
        saveSession(result.accessToken, result.user)
        navigate(result.user.projectId ? `/projects/${result.user.projectId}/dashboard` : '/project-setup')
        return
      } else {
        setMessage(mode === 'forgot' ? 'If the account exists, reset instructions were sent.' : 'Verification complete.')
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The request could not be completed.')
    } finally {
      setLoading(false)
    }
  }

  const titles = {
    register: ['Create your project workspace', 'Set up the project and its administrator.'],
    'create-account': ['Create your account', 'Sign up first, then set up your project workspace.'],
    'sign-in': ['Welcome back', 'Sign in to continue to your project workspace.'],
    forgot: ['Recover your account', 'We’ll send secure reset instructions to your email.'],
    reset: ['Set a new password', 'Choose a strong password for your account.'],
    verify: ['Verify your account', 'Confirm your email or phone to activate access.'],
  }
  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <button className="brand brand-light" onClick={() => navigate('/')}><Brand light /></button>
        <div className="auth-intro">
          <h2>Build from the right drawing.</h2>
          <p>Find your project drawings, check revisions and preview files in one place.</p>
        </div>
      </aside>
      <main className="auth-main">
        <button className="auth-close" onClick={() => navigate('/')} aria-label="Close"><Icon name="close" /></button>
        <form className="auth-form" onSubmit={submit}>
          <span className="section-kicker">{mode === 'register' ? 'PROJECT ONBOARDING' : isAccountRegistration ? 'CREATE ACCOUNT' : 'SECURE ACCESS'}</span>
          <h1>{titles[mode][0]}</h1>
          <p>{titles[mode][1]}</p>
          {error && <div className="form-alert error-alert">{error}</div>}
          {message && <div className="form-alert success-alert"><Icon name="check" size={18} />{message}</div>}
          {isRegister ? (
            <div className="form-grid">
              <label className="field full"><span>Project name *</span><input name="projectName" required placeholder="e.g. DrawingHub Tower" /></label>
              <label className="field"><span>Project code</span><input name="projectCode" placeholder="DH-001" /></label>
              <label className="field"><span>City</span><input name="city" placeholder="Pune" /></label>
              <label className="field"><span>Contact person *</span><input name="contactPersonName" required placeholder="Full name" /></label>
              <label className="field"><span>Work email *</span><input name="contactEmail" type="email" required placeholder="name@company.com" /></label>
              <label className="field full"><span>Mobile number *</span><input name="contactPhone" required placeholder="+91 98765 43210" /></label>
              <label className="field full"><span>Password *</span><input name="password" type="password" required placeholder="Create a secure password" /></label>
            </div>
          ) : isAccountRegistration ? (
            <div className="form-stack">
              <label className="field"><span>Your name *</span><input name="name" required autoComplete="name" placeholder="Full name" /></label>
              <label className="field"><span>Email address *</span><input name="email" type="email" required autoComplete="email" placeholder="you@company.com" /></label>
              <label className="field"><span>Password *</span><input name="password" type="password" required autoComplete="new-password" placeholder="Create a password" /></label>
            </div>
          ) : mode === 'sign-in' ? (
            <div className="form-stack">
              <label className="field"><span>Email address</span><input name="email" type="email" required placeholder="you@company.com" /></label>
              <label className="field"><span>Password</span><input name="password" type="password" required placeholder="Enter your password" /></label>
              <button type="button" className="text-button" onClick={() => navigate('/forgot-password')}>Forgot password?</button>
            </div>
          ) : (
            <label className="field"><span>Email address</span><input name="email" required placeholder="you@company.com" /></label>
          )}
          <button className="button primary auth-submit" disabled={loading}>
            {loading ? 'Please wait…' : isRegister ? 'Create project workspace' : isAccountRegistration ? 'Create account' : mode === 'sign-in' ? 'Sign in' : 'Continue'}
            <Icon name="arrow" />
          </button>
          {(mode === 'sign-in' || isAccountRegistration) && (
            <>
              <div className="auth-divider"><span>or</span></div>
              <GoogleSignInButton onCredential={(idToken) => void finishGoogleSignIn(idToken)} onError={setError} />
              <p className="auth-switch">
                {mode === 'sign-in' ? 'New to DrawingHub?' : 'Already have an account?'}{' '}
                <button type="button" onClick={() => navigate(mode === 'sign-in' ? '/create-account' : '/sign-in')}>
                  {mode === 'sign-in' ? 'Create account' : 'Sign in'}
                </button>
              </p>
              {mode === 'sign-in' && <p className="auth-switch"><button type="button" onClick={() => navigate('/register-project')}>Register a project workspace instead</button></p>}
            </>
          )}
        </form>
      </main>
    </div>
  )
}

function ProjectSetupPage({ user }: { user: SignedInUser }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      const result = await setupAccountProject({
        name: String(form.get('projectName') ?? '').trim(),
        projectCode: String(form.get('projectCode') ?? '').trim() || undefined,
        city: String(form.get('city') ?? '').trim() || undefined,
        contactPersonName: String(form.get('contactPersonName') ?? '').trim(),
        contactEmail: String(form.get('contactEmail') ?? '').trim(),
        contactPhone: String(form.get('contactPhone') ?? '').trim() || undefined,
      })
      sessionStorage.setItem('drawinghub-token', result.accessToken)
      sessionStorage.setItem('drawinghub-user', JSON.stringify(result.user))
      navigate(`/projects/${result.projectId}/dashboard`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to set up your project.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <button className="brand brand-light" onClick={() => navigate('/')}><Brand light /></button>
        <div className="auth-intro"><h2>Your project workspace starts here.</h2><p>Set up a project to organize drawings and invite your team.</p></div>
      </aside>
      <main className="auth-main">
        <form className="auth-form" onSubmit={submit}>
          <span className="section-kicker">PROJECT SETUP</span>
          <h1>Please set up your project</h1>
          <p>Signed in as {user.email}. Add your project details to continue.</p>
          {error && <div className="form-alert error-alert" role="alert">{error}</div>}
          <div className="form-grid">
            <label className="field full"><span>Project name *</span><input name="projectName" required maxLength={200} placeholder="e.g. DrawingHub Tower" /></label>
            <label className="field"><span>Project code</span><input name="projectCode" maxLength={40} placeholder="DH-001" /></label>
            <label className="field"><span>City</span><input name="city" maxLength={100} placeholder="Pune" /></label>
            <label className="field"><span>Contact person *</span><input name="contactPersonName" required maxLength={150} defaultValue={user.displayName} /></label>
            <label className="field"><span>Contact email *</span><input name="contactEmail" type="email" required maxLength={254} defaultValue={user.email} /></label>
            <label className="field full"><span>Mobile number</span><input name="contactPhone" maxLength={30} placeholder="+91 98765 43210" /></label>
          </div>
          <button className="button primary auth-submit" disabled={loading}>{loading ? 'Setting up…' : 'Create project workspace'}<Icon name="arrow" /></button>
          <p className="auth-switch"><button type="button" onClick={signOut}>Sign out</button></p>
        </form>
      </main>
    </div>
  )
}

function hasProject(user: SignedInUser | null): user is SignedInUser & { projectId: string } {
  return Boolean(user?.projectId)
}

function Workspace({ user, segments, query }: { user: SignedInUser & { projectId: string }; segments: string[]; query: string }) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [project, setProject] = useState<CurrentProject | null>(null)
  const [error, setError] = useState('')
  const projectId = user.projectId
  const [, routeProject, active, drawingId] = segments
  useEffect(() => {
    let current = true
    getCurrentProject().then(data => {
      if (data.projectId !== projectId) throw new Error('Your project has changed. Sign in again.')
      if (current) setProject(data)
    }).catch(reason => {
      if (current) setError(reason instanceof Error ? reason.message : 'Unable to load your project.')
    })
    return () => { current = false }
  }, [projectId])
  useEffect(() => {
    if (routeProject && routeProject !== projectId) {
      window.history.replaceState({}, '', `/projects/${projectId}/dashboard`)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
  }, [routeProject, projectId])
  if (error) return <div className="empty-state"><p role="alert">{error}</p><button className="button primary" onClick={signOut}>Sign in again</button></div>
  if (!project || (routeProject && routeProject !== projectId)) return <div className="loading-panel">Loading your project…</div>

  let content
  if (!active) content = <ProjectsPage project={project} />
  else if (active === 'dashboard') content = <DashboardPage project={project} user={user} />
  else if (active === 'drawings' && drawingId && drawingId !== 'new')
    content = <DrawingDetailPage key={drawingId} projectId={projectId} drawingId={drawingId} />
  else if (active === 'drawings' && drawingId === 'new') content = <NewDrawingPage projectId={projectId} />
  else if (active === 'drawings')
    content = <DrawingsPage key={query} projectId={projectId} initialQuery={query} />
  else if (active === 'activity') content = <ActivityPage project={project} />
  else if (active === 'settings') content = <SettingsPage project={project} user={user} />
  else content = <NotFound />

  const initials = getInitials(user.displayName)
  const nav = [
    ['dashboard', 'grid', 'Overview'],
    ['drawings', 'layers', 'Drawing register'],
    ['activity', 'activity', 'Activity'],
    ['settings', 'settings', 'Settings'],
  ] as const
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
        <button className="brand sidebar-brand" onClick={() => { setMobileOpen(false); navigate('/projects') }}><Brand /></button>
        <button className="project-switcher" onClick={() => { setMobileOpen(false); navigate('/projects') }}>
          <span className="project-avatar"><Icon name="building" size={18} /></span>
          <span><small>Current project</small><strong>{project.name}</strong></span>
          <span className="chevron">⌄</span>
        </button>
        <div className="sidebar-nav">
          {nav.map(([route, icon, label]) => (
            <button key={route} className={active === route ? 'active' : ''} onClick={() => { navigate(`/projects/${projectId}/${route}`); setMobileOpen(false) }}>
              <Icon name={icon} /><span>{label}</span>
            </button>
          ))}
        </div>
        <div className="sidebar-bottom">
          <div className="health-mini"><div><small>{project.projectCode}</small><strong>{project.status}</strong></div></div>
          <button className="user-menu" onClick={signOut} title="Sign out">
            <span className="user-avatar">{initials}</span><span><strong>{user.displayName}</strong><small>Sign out</small></span><Icon name="logout" size={18} />
          </button>
        </div>
      </aside>
      <main className="workspace">
        <header className="workspace-header">
          <button className="mobile-menu" onClick={() => setMobileOpen(!mobileOpen)}><Icon name={mobileOpen ? 'close' : 'menu'} /></button>
          <form className="header-search" role="search" onSubmit={event => {
            event.preventDefault()
            const term = String(new FormData(event.currentTarget).get('q')).trim()
            navigate(`/projects/${projectId}/drawings${term ? `?q=${encodeURIComponent(term)}` : ''}`)
            event.currentTarget.reset()
          }}>
            <input name="q" placeholder="Search drawings and revisions…" aria-label="Workspace search" />
            <button className="text-button" aria-label="Search drawings"><Icon name="search" size={18} /></button>
          </form>
          <div className="header-actions"><button className="icon-button" aria-label="Project activity" onClick={() => navigate(`/projects/${projectId}/activity`)}><Icon name="activity" /></button><button className="header-avatar" title={user.displayName} onClick={() => navigate(`/projects/${projectId}/settings`)}>{initials}</button></div>
        </header>
        <div className="workspace-content">{content}</div>
      </main>
    </div>
  )
}

function ProjectsPage({ project }: { project: CurrentProject }) {
  return (
    <>
      <div className="page-heading"><h1>Your project</h1></div>
      <div className="project-grid"><button className="project-card" onClick={() => navigate(`/projects/${project.projectId}/dashboard`)}><div className="project-card-top"><span className="project-large-icon"><Icon name="building" /></span><StatusPill status={project.status} /></div><small>{project.projectCode}</small><h2>{project.name}</h2><p>{project.description ?? 'No project description'}</p><span className="open-project">Open workspace <Icon name="arrow" size={16} /></span></button></div>
    </>
  )
}

function DashboardPage({ project, user }: { project: CurrentProject; user: SignedInUser }) {
  const { projectId } = project
  const [dashboard, setDashboard] = useState<Dashboard | null>(null)
  const [recentDrawings, setRecentDrawings] = useState<Drawing[]>([])
  const [storageUsedBytes, setStorageUsedBytes] = useState(0)
  const firstName = user.displayName.split(/\s+/)[0] || 'there'
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    Promise.all([getProjectDashboard(), getProjectDrawings()])
      .then(([dashboardData, drawingsData]) => {
        setRecentDrawings(drawingsData.items.slice(0, 4))
        setStorageUsedBytes(dashboardData.totalStorageBytes ?? totalDrawingFileSize(drawingsData.items))
        setDashboard({
          projectId: dashboardData.projectId,
          totalDrawings: dashboardData.totalDrawings,
          totalStorageBytes: dashboardData.totalStorageBytes,
          recentUploads: dashboardData.recentUploads,
        })
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load dashboard'))
      .finally(() => setLoading(false))
  }, [projectId])
  const metrics = dashboard ? [
    ['layers', 'Total drawings', dashboard.totalDrawings, 'Registered in this project'],
    ['storage', 'Drawing storage', formatStorageSize(storageUsedBytes), `Your project has used ${formatStorageSize(storageUsedBytes)} to store drawings`],
  ] : []
  return (
    <>
      {loading && <div className="loading-panel">Loading project overview…</div>}
      {error && <div className="form-alert error-alert">{error}</div>}
      {!loading && dashboard && project && (
        <>
          <div className="page-heading dashboard-heading">
            <div className="dashboard-welcome">
              <h1>Welcome, {firstName}.</h1>
              <p className="dashboard-subtitle" title={`Drawing and storage overview for your Project: ${project.name}.`}>Drawing and storage overview for your Project: {project.name}.</p>
            </div>
            <div className="quick-actions">
              <button className="button primary" onClick={() => navigate(`/projects/${projectId}/drawings/new`)}><Icon name="plus" /> Add drawing</button>
            </div>
          </div>
          <div className="metric-grid">{metrics.map(([icon, label, value, caption]) => <article className={`metric-card${label === 'Drawing storage' ? ' metric-card-storage' : ''}`} key={label as string}><div className="metric-icon"><Icon name={icon as IconName} /></div><div><small>{label}</small><strong>{typeof value === 'number' ? String(value).padStart(2, '0') : value}</strong><span>{caption}</span></div></article>)}</div>
          <div className="dashboard-grid">
            <section className="panel-card register-panel">
              <div className="panel-title"><div><span className="section-kicker">DRAWING REGISTER</span><h2>Recent drawings</h2></div><button className="text-button" onClick={() => navigate(`/projects/${projectId}/drawings`)}>View register <Icon name="arrow" size={15} /></button></div>
              <div className="activity-table">
                {recentDrawings.length ? recentDrawings.map((drawing) => (
                  <button className="activity-row dashboard-drawing-row" key={drawing.drawingId} aria-label={`Open ${drawing.drawingNumber}, ${drawing.title}, ${drawingFileType(drawing.fileType)} file`} onClick={() => navigate(`/projects/${projectId}/drawings/${drawing.drawingId}`)}>
                    <DrawingFileThumbnail fileType={drawing.fileType} />
                    <div><strong>{drawing.drawingNumber}</strong><small>{drawing.title}</small><small className="dashboard-file-name">{drawing.fileName ?? `${drawingFileType(drawing.fileType)} drawing`}</small></div>
                    <StatusPill status={drawingFileType(drawing.fileType)} />
                    <small className="activity-time">{drawing.revision ? `Rev ${drawing.revision}` : 'Drawing record'}</small>
                  </button>
                )) : <p className="empty-copy">No drawings have been registered yet.</p>}
              </div>
            </section>
            <section className="panel-card action-panel">
              <div className="panel-title"><div><span className="section-kicker">PROJECT TOOLS</span><h2>Quick actions</h2></div></div>
              <button className="quick-action" onClick={() => navigate(`/projects/${projectId}/drawings`)}><Icon name="search" /><span><strong>Search drawings</strong><small>Find every drawing</small></span><Icon name="arrow" size={16} /></button>
            </section>
          </div>
        </>
      )}
    </>
  )
}

function useRegister() {
  const [drawings, setDrawings] = useState<Drawing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    getProjectDrawings().then((data) => setDrawings(data.items)).catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load drawings')).finally(() => setLoading(false))
  }, [])
  return { drawings, loading, error }
}

function NewDrawingPage({ projectId }: { projectId: string }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [createdDrawingId, setCreatedDrawingId] = useState<string | null>(null)

  async function submitNewDrawing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    const form = new FormData(event.currentTarget)
    const location = String(form.get('buildingBlock') ?? '').trim()
    const [building] = location.split('/').map((part) => part.trim())
    try {
      const file = form.get('drawingFile') as File | null
      if (!file || file.size === 0)
        throw new Error('Select a DWG, DXF or PDF drawing file.')
      const fileType = file.name.split('.').pop()?.toLowerCase()
      if (!fileType || !['dwg', 'dxf', 'pdf'].includes(fileType))
        throw new Error('Only DWG, DXF and PDF files are supported.')
      const created = createdDrawingId ? { drawingId: createdDrawingId } : await createProjectDrawing({
        drawingNumber: String(form.get('drawingNumber') ?? '').trim(),
        title: String(form.get('title') ?? '').trim(),
        description: String(form.get('description') ?? '').trim() || undefined,
        level: String(form.get('level') ?? '').trim() || undefined,
        floorLevel: String(form.get('level') ?? '').trim() || undefined,
        tower: building || undefined,
        drawingDate: String(form.get('drawingDate') ?? '').trim() || undefined,
        drawingFilePath: `drawings/${projectId}/${String(form.get('drawingNumber') ?? '').trim()}/${file.name}`,
        fileName: file.name,
        fileSize: file.size,
      })
      setCreatedDrawingId(created.drawingId)
      await uploadProjectDrawing(created.drawingId, file)
      navigate(`/projects/${projectId}/drawings`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create drawing or upload its file.')
    } finally {
      setLoading(false)
    }
  }

  return (
      <>
        <div className="page-heading"><div><span className="breadcrumb">Drawing register / New</span><h1>Create drawing</h1></div><button className="button ghost" onClick={() => navigate(`/projects/${projectId}/drawings`)}>Cancel</button></div>
        {error && <div className="form-alert error-alert">{error}</div>}
        {createdDrawingId && <div className="form-alert">The drawing record was saved. Retry the upload or open the record to upload it later. Metadata edits on this form will not be saved.</div>}
        <form className="drawing-form panel-card" onSubmit={submitNewDrawing}>
          <div className="form-section"><h2>Drawing identity</h2><p>Structured fields remain searchable across the project register.</p>
            <div className="form-grid"><label className="field"><span>Drawing number *</span><input name="drawingNumber" required placeholder="DH001-A-01-01-PLAN-001" /></label><label className="field"><span>Title *</span><input name="title" required placeholder="Ground Floor Architectural Plan" /></label><label className="field"><span>Initial revision</span><input value="R0 (assigned automatically)" readOnly /></label><label className="field"><span>Drawing date</span><input name="drawingDate" type="date" /></label></div>
          </div>
          <div className="form-section"><h2>Location & metadata</h2><div className="form-grid"><label className="field"><span>Building / block</span><input name="buildingBlock" placeholder="Tower A / Block 1" /></label><label className="field"><span>Level / floor</span><input name="level" placeholder="Ground Floor" /></label><label className="field full"><span>Description</span><input name="description" placeholder="Drawing description" /></label><label className="field full"><span>Drawing file *</span><input name="drawingFile" type="file" required accept=".dwg,.dxf,.pdf" /></label></div></div>
          <div className="form-actions">{createdDrawingId && <button type="button" className="button ghost" onClick={() => navigate(`/projects/${projectId}/drawings/${createdDrawingId}`)}>Open drawing</button>}<button type="submit" className="button primary" disabled={loading}>{loading ? 'Saving…' : createdDrawingId ? 'Retry upload' : 'Create drawing'}<Icon name="arrow" /></button></div>
        </form>
      </>
  )
}

function DrawingsPage({ projectId, initialQuery }: { projectId: string; initialQuery: string }) {
  const { drawings, loading, error } = useRegister()
  const [filters, setFilters] = useState({ ...emptyFilters, query: initialQuery })
  const [advanced, setAdvanced] = useState(false)
  const invalidRange = !!filters.to && filters.from > filters.to
  const filtered = filterDrawings(drawings, filters)
  const advancedCount = [filters.from, filters.to, filters.tower, filters.revision].filter(Boolean).length
  function clearSearch() {
    setFilters(emptyFilters)
    if (initialQuery) navigate(`/projects/${projectId}/drawings`)
  }
  function selectFilter(key: 'level' | 'fileType' | 'tower' | 'revision', label: string) {
    const choices = [...new Set(drawings.map(d => d[key]).filter((value): value is string => !!value))].sort()
    return <select aria-label={label} value={filters[key]} onChange={event => setFilters({ ...filters, [key]: event.target.value })}>
      <option value="">All {label}</option>
      {choices.map(value => <option key={value}>{value}</option>)}
    </select>
  }
  return (
    <>
      <div className="page-heading"><div><span className="breadcrumb">Project / Drawing register</span><h1>Drawings</h1><p aria-live="polite">{filtered.length} of {drawings.length} drawings</p></div><button className="button primary" onClick={() => navigate(`/projects/${projectId}/drawings/new`)}><Icon name="plus" /> New drawing</button></div>
      <div className="filter-bar register-search">
        <div className="table-search"><Icon name="search" size={18} /><input type="search" aria-label="Search register" value={filters.query} onChange={event => setFilters({ ...filters, query: event.target.value })} placeholder="Number, title, file or location…" /></div>
        {selectFilter('level', 'levels')}
        {selectFilter('fileType', 'file types')}
        <button className="button ghost small" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
          {advanced ? 'Hide advanced search' : 'Advanced search'}{advancedCount > 0 && ` (${advancedCount})`}
        </button>
        <button className="text-button" onClick={clearSearch}>Clear all</button>
        {advanced && <div className="advanced-fields">
          <label className="field"><span>Date field</span><select value={filters.dateField} onChange={e => setFilters({ ...filters, dateField: e.target.value })}>
            <option value="drawingDate">Drawing date</option><option value="uploadedAt">Uploaded (UTC)</option><option value="updatedAt">Last updated (UTC)</option>
          </select></label>
          <label className="field"><span>From</span><input type="date" value={filters.from} onChange={e => setFilters({ ...filters, from: e.target.value })} /></label>
          <label className="field"><span>Through</span><input type="date" value={filters.to} onChange={e => setFilters({ ...filters, to: e.target.value })} /></label>
          <label className="field"><span>Tower</span>{selectFilter('tower', 'towers')}</label>
          <label className="field"><span>Revision</span>{selectFilter('revision', 'revisions')}</label>
        </div>}
      </div>
      {invalidRange && <div role="alert" className="form-alert error-alert">The end date must be on or after the start date.</div>}
      {loading && <div className="loading-panel">Loading drawing register…</div>}
      {error && <div className="form-alert error-alert">{error}</div>}
      {!loading && !error && !invalidRange && (
        filtered.length ? <div className="drawing-table panel-card">
          <div className="drawing-table-head"><span>Drawing</span><span>Location</span><span>Revision</span><span>File</span><span /></div>
          {filtered.map((drawing) => {
            const fileType = drawingFileType(drawing.fileType)
            return (
              <button
                className="drawing-row"
                key={drawing.drawingId}
                aria-label={`Open ${drawing.drawingNumber}, ${drawing.title}, ${fileType} file`}
                onClick={() => navigate(`/projects/${projectId}/drawings/${drawing.drawingId}`)}
              >
                <div className="drawing-name">
                  <DrawingFileThumbnail fileType={drawing.fileType} />
                  <div>
                    <strong>{drawing.drawingNumber}</strong>
                    <small>{drawing.title}</small>
                    <small className="drawing-file-name">{drawing.fileName ?? `${fileType} drawing`}</small>
                  </div>
                </div>
                <div><strong>{drawing.level ?? '—'} level / floor</strong><small>{drawing.tower ?? 'Location not set'}</small></div>
                <div><strong>{drawing.revision ?? 'No revision'}</strong><small>Current revision</small></div>
                <div><StatusPill status={fileType} /></div>
                <span className="drawing-row-arrow" aria-hidden="true"><Icon name="arrow" size={17} /></span>
              </button>
            )
          })}
        </div> : <div className="empty-state"><Icon name="search" size={28} /><h2>No drawings found</h2><p>Adjust the filters or add a drawing to this register.</p><button className="button primary" onClick={clearSearch}>Clear search</button></div>
      )}
    </>
  )
}

function DrawingDetailPage({ projectId, drawingId }: { projectId: string; drawingId: string }) {
  const [drawing, setDrawing] = useState<Drawing | null>(null)
  const [versions, setVersions] = useState<DrawingVersion[]>([])
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [editingVersionId, setEditingVersionId] = useState<string | null>(null)
  const [versionTitle, setVersionTitle] = useState('')
  const [versionDescription, setVersionDescription] = useState('')
  const [versionLevel, setVersionLevel] = useState('')
  const [versionTower, setVersionTower] = useState('')
  const [versionDate, setVersionDate] = useState('')
  const [saving, setSaving] = useState(false)
  const currentVersion = versions.find(version => version.isCurrent) ?? null
  const selectedVersion = versions.find(version => version.drawingVersionId === selectedVersionId) ?? currentVersion
  useEffect(() => {
    Promise.all([getProjectDrawing(drawingId), getProjectDrawingVersions(drawingId)])
      .then(([data, result]) => {
        setDrawing(data)
        setVersions(result.items)
        setSelectedVersionId(result.items.find(version => version.isCurrent)?.drawingVersionId ?? null)
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load drawing'))
      .finally(() => setLoading(false))
  }, [projectId, drawingId])

  async function saveDrawing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!drawing) return
    setSaving(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      await updateProjectDrawing(drawingId, {
        drawingNumber: String(form.get('drawingNumber') ?? drawing.drawingNumber),
        title: String(form.get('title') ?? drawing.title),
        description: String(form.get('description') ?? drawing.description ?? ''),
        level: String(form.get('level') ?? drawing.level ?? ''),
        floorLevel: String(form.get('level') ?? drawing.level ?? ''),
        tower: String(form.get('tower') ?? drawing.tower ?? ''),
        drawingDate: String(form.get('drawingDate') ?? drawing.drawingDate ?? ''),
      })
      await refreshVersionHistory()
      setEditing(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update drawing.')
    } finally {
      setSaving(false)
    }
  }

  async function removeDrawing() {
    if (!drawing || !window.confirm(`Delete ${drawing.drawingNumber}?`)) return
    setSaving(true)
    setError('')
    try {
      await deleteProjectDrawing(drawingId)
      navigate(`/projects/${projectId}/drawings`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete drawing.')
    } finally {
      setSaving(false)
    }
  }

  async function downloadDrawing() {
    if (!drawing) return
    setError('')
    try {
      const result = await downloadProjectDrawing(drawingId, selectedVersion?.drawingVersionId)
      const link = document.createElement('a')
      link.href = result.downloadUrl
      link.click()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to download drawing.')
    }
  }

  async function refreshVersionHistory() {
    const [updatedDrawing, result] = await Promise.all([
      getProjectDrawing(drawingId),
      getProjectDrawingVersions(drawingId),
    ])
    setDrawing(updatedDrawing)
    setVersions(result.items)
  }

  function startEditingVersion(version: DrawingVersion) {
    setSelectedVersionId(version.drawingVersionId)
    setEditingVersionId(version.drawingVersionId)
    setVersionTitle(version.title)
    setVersionDescription(version.description ?? '')
    setVersionLevel(version.level ?? '')
    setVersionTower(version.tower ?? '')
    setVersionDate(version.drawingDate ?? '')
  }

  async function saveVersion(makeCurrent = false) {
    if (!editingVersionId) return
    setSaving(true)
    setError('')
    try {
      await updateProjectDrawingVersion(drawingId, editingVersionId, {
        title: versionTitle,
        description: versionDescription,
        level: versionLevel,
        tower: versionTower,
        drawingDate: versionDate,
        isCurrent: makeCurrent,
      })
      await refreshVersionHistory()
      setEditingVersionId(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update drawing revision.')
    } finally {
      setSaving(false)
    }
  }

  async function makeVersionCurrent(version: DrawingVersion) {
    setSaving(true)
    setError('')
    try {
      await updateProjectDrawingVersion(drawingId, version.drawingVersionId, { isCurrent: true })
      setSelectedVersionId(version.drawingVersionId)
      await refreshVersionHistory()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to make this revision current.')
    } finally {
      setSaving(false)
    }
  }

  async function uploadDrawing(file: File, versionId?: string) {
    setSaving(true)
    setError('')
    try {
      const uploaded = await uploadProjectDrawing(drawingId, file, versionId)
      await refreshVersionHistory()
      if (uploaded.revision) {
        const result = await getProjectDrawingVersions(drawingId)
        const latest = result.items.find(version => version.revision === uploaded.revision)
        if (latest) setSelectedVersionId(latest.drawingVersionId)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to upload drawing.')
    } finally {
      setSaving(false)
    }
  }

  const previewDrawing = drawing && selectedVersion ? {
      ...drawing,
      title: selectedVersion.title,
      description: selectedVersion.description ?? undefined,
      level: selectedVersion.level ?? undefined,
      floorLevel: selectedVersion.level ?? undefined,
      tower: selectedVersion.tower ?? undefined,
      revision: selectedVersion.revision,
      drawingDate: selectedVersion.drawingDate ?? undefined,
      drawingFilePath: selectedVersion.drawingFilePath,
      fileName: selectedVersion.fileName,
      fileType: selectedVersion.fileType,
      fileSize: selectedVersion.fileSize,
  } : drawing
  return (
    <>
      {loading && <div className="loading-panel">Loading drawing…</div>}
      {error && <div className="form-alert error-alert">{error}</div>}
      {!loading && drawing && (
        <>
          <div className="page-heading detail-heading"><div><span className="breadcrumb">Drawing register / {drawing.drawingNumber}</span><h1>{drawing.drawingNumber}</h1><p>{selectedVersion?.title ?? drawing.title}</p></div><div className="detail-actions">
            <button className="button ghost" disabled={!selectedVersion} onClick={() => void downloadDrawing()}><Icon name="file" /> Download revision</button>
            <label className="button ghost">New revision<input type="file" accept=".dwg,.dxf,.pdf" disabled={saving} style={{ display: 'none' }} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void uploadDrawing(file) }} /></label>
            {selectedVersion && <label className="button ghost">Replace file<input type="file" accept=".dwg,.dxf,.pdf" disabled={saving} style={{ display: 'none' }} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void uploadDrawing(file, selectedVersion.drawingVersionId) }} /></label>}
            <button className="button ghost" onClick={() => setEditing(!editing)}>Edit drawing</button><button className="button primary" disabled={saving} onClick={() => void removeDrawing()}>Delete drawing</button>
          </div></div>
          {editing && (
            <form className="drawing-form panel-card" onSubmit={saveDrawing}>
              <div className="form-section"><h2>Edit drawing metadata</h2><div className="form-grid">
                <label className="field"><span>Drawing number *</span><input name="drawingNumber" required defaultValue={drawing.drawingNumber} /></label>
                <label className="field"><span>Title *</span><input name="title" required defaultValue={drawing.title} /></label>
                <label className="field"><span>Level / floor</span><input name="level" defaultValue={drawing.level ?? drawing.floorLevel ?? ''} /></label>
                <label className="field"><span>Tower</span><input name="tower" defaultValue={drawing.tower ?? ''} /></label>
                <label className="field"><span>Drawing date</span><input name="drawingDate" type="date" defaultValue={drawing.drawingDate ?? ''} /></label>
                <label className="field full"><span>Description</span><input name="description" defaultValue={drawing.description ?? ''} /></label>
              </div></div>
              <div className="form-actions"><button type="button" className="button ghost" onClick={() => setEditing(false)}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></div>
            </form>
          )}
          {!editing && <div className="detail-grid">
            {previewDrawing && <DrawingPreview key={`${drawing.drawingId}:${selectedVersion?.drawingVersionId ?? ''}:${selectedVersion?.drawingFilePath ?? ''}`} drawing={previewDrawing} revisionId={selectedVersion?.drawingVersionId} />}
            <aside className="detail-sidebar">
              <section className="panel-card"><div className="panel-title"><h2>Drawing record</h2></div><div className="revision-meta"><div><span>Revision</span><strong>{selectedVersion?.revision ?? drawing.revision ?? '—'}</strong></div><div><span>Status</span><strong>{selectedVersion ? selectedVersion.isCurrent ? 'Current' : 'Historical' : 'Upload pending'}</strong></div><div><span>Drawing date</span><strong>{selectedVersion?.drawingDate ?? drawing.drawingDate ?? '—'}</strong></div><div><span>File type</span><strong>{selectedVersion?.fileType ?? drawing.fileType ?? '—'}</strong></div></div></section>
              <section className="panel-card"><div className="panel-title"><h2>Metadata</h2></div><dl className="metadata-list"><div><dt>Level / floor</dt><dd>{selectedVersion?.level ?? '—'}</dd></div><div><dt>Tower</dt><dd>{selectedVersion?.tower ?? '—'}</dd></div><div><dt>File name</dt><dd>{selectedVersion?.fileName ?? '—'}</dd></div><div><dt>File size</dt><dd>{selectedVersion?.fileSize ? `${Math.round(selectedVersion.fileSize / 1024)} KB` : '—'}</dd></div></dl></section>
              <section className="panel-card version-history">
                <div className="panel-title"><h2>Revision history</h2><span>{versions.length}</span></div>
                {versions.map(version => <div className="version-history-row" key={version.drawingVersionId}>
                  <button className={`version-select${selectedVersion?.drawingVersionId === version.drawingVersionId ? ' selected' : ''}`} onClick={() => { setSelectedVersionId(version.drawingVersionId); setEditingVersionId(null) }}>
                    <strong>{version.revision} · {version.title}</strong><small>{version.isCurrent ? 'Current revision' : version.fileName ?? 'No file'}</small>
                  </button>
                  <button className="text-button" onClick={() => startEditingVersion(version)}>Edit</button>
                  {!version.isCurrent && <button className="text-button" disabled={saving} onClick={() => void makeVersionCurrent(version)}>Make current</button>}
                </div>)}
                {versions.length === 0 && <p className="empty-copy">No revisions have been uploaded.</p>}
                {editingVersionId && (
                  <form className="version-edit-form" onSubmit={event => { event.preventDefault(); void saveVersion(false) }}>
                    <h3>Edit {versions.find(version => version.drawingVersionId === editingVersionId)?.revision}</h3>
                    <label className="field"><span>Title</span><input value={versionTitle} onChange={event => setVersionTitle(event.target.value)} required /></label>
                    <label className="field"><span>Description</span><input value={versionDescription} onChange={event => setVersionDescription(event.target.value)} /></label>
                    <label className="field"><span>Level / floor</span><input value={versionLevel} onChange={event => setVersionLevel(event.target.value)} /></label>
                    <label className="field"><span>Tower</span><input value={versionTower} onChange={event => setVersionTower(event.target.value)} /></label>
                    <label className="field"><span>Drawing date</span><input type="date" value={versionDate} onChange={event => setVersionDate(event.target.value)} /></label>
                    <div className="form-actions"><button type="button" className="button ghost" onClick={() => setEditingVersionId(null)}>Cancel</button><button type="submit" className="button primary" disabled={saving}>Save</button>
                      {!versions.find(version => version.drawingVersionId === editingVersionId)?.isCurrent && <button type="button" className="button primary" disabled={saving} onClick={() => void saveVersion(true)}>Save & make current</button>}
                    </div>
                  </form>
                )}
              </section>
            </aside>
          </div>}
        </>
      )}
    </>
  )
}

function ActivityPage({ project }: { project: CurrentProject }) {
  const { drawings, loading, error } = useRegister()
  return <>
    <div className="page-heading"><div><span className="breadcrumb">{project.name}</span><h1>Project activity</h1>
      <p>Latest update for each drawing, newest first. Open a drawing to see its current file and metadata.</p>
    </div></div>
    {loading && <div className="loading-panel">Loading activity…</div>}
    {error && <div className="form-alert error-alert">{error}</div>}
    {!loading && !error && <section className="panel-card register-panel">
      {drawings.length === 0 && <div className="empty-state"><h2>No drawing updates yet</h2>
        <p>Register your first drawing to start tracking changes.</p>
        <button className="button primary" onClick={() => navigate(`/projects/${project.projectId}/drawings/new`)}>Add drawing</button>
      </div>}
      {drawings.map(drawing => (
        <button key={drawing.drawingId} className="activity-row update-row drawing-update-row" aria-label={`Open ${drawing.drawingNumber}, ${drawing.title}, ${drawingFileType(drawing.fileType)} file`} onClick={() => navigate(`/projects/${project.projectId}/drawings/${drawing.drawingId}`)}>
          <DrawingFileThumbnail fileType={drawing.fileType} />
          <span><strong>{drawing.drawingNumber} · {drawing.title}</strong>
            <small>{drawing.revision && `Rev ${drawing.revision} · `}{drawing.fileName ?? `${drawingFileType(drawing.fileType)} drawing`}</small>
            <small>{drawing.updatedAt ? `Updated ${drawing.updatedAt.slice(0, 16).replace('T', ' ')} UTC` : 'Update time not recorded'}</small>
          </span>
          <span className="drawing-row-arrow" aria-hidden="true"><Icon name="arrow" size={17} /></span>
        </button>
      ))}
    </section>}
  </>
}

function SettingsPage({ project, user }: { project: CurrentProject; user: SignedInUser }) {
  return <>
    <div className="page-heading"><div><span className="breadcrumb">{project.name}</span><h1>Project settings</h1>
      <p>These details are read-only. Contact your project administrator to correct them.</p>
    </div></div>
    <div className="settings-grid">
      <section className="panel-card drawing-form">
        <div className="panel-title"><h2>Current project</h2><StatusPill status={project.status} /></div>
        <dl className="metadata-list">
          <div><dt>Name</dt><dd>{project.name}</dd></div>
          <div><dt>Code</dt><dd>{project.projectCode}</dd></div>
          <div><dt>City</dt><dd>{project.city || 'Not provided'}</dd></div>
          <div><dt>Description</dt><dd>{project.description || 'Not provided'}</dd></div>
        </dl>
      </section>
      <section className="panel-card drawing-form">
        <div className="panel-title"><h2>Signed-in account</h2></div>
        <dl className="metadata-list">
          <div><dt>Name</dt><dd>{user.displayName}</dd></div>
          <div><dt>Email</dt><dd>{user.email}</dd></div>
        </dl>
        <button className="button ghost small" onClick={signOut}><Icon name="logout" size={16} /> Sign out</button>
      </section>
    </div>
  </>
}

export default function App() {
  const { pathname: path, searchParams } = usePath()
  const segments = path.split('/').filter(Boolean)
  const user = getSignedInUser()

  if (path === '/') return <LandingPage />
  if (path === '/register-project') return <PublicFormPage mode="register" />
  if (path === '/create-account') return <PublicFormPage mode="create-account" />
  if (path === '/sign-in') return <PublicFormPage mode="sign-in" />
  if (path === '/project-setup') {
    if (!user) return <PublicFormPage mode="sign-in" />
    return hasProject(user)
      ? <Workspace key={user.projectId} user={user} segments={['projects', user.projectId, 'dashboard']} query="" />
      : <ProjectSetupPage user={user} />
  }
  if (path === '/forgot-password') return <PublicFormPage mode="forgot" />
  if (path === '/reset-password') return <PublicFormPage mode="reset" />
  if (path === '/verify') return <PublicFormPage mode="verify" />
  if (segments[0] === 'projects') {
    return user
      ? hasProject(user)
        ? <Workspace key={user.projectId} user={user} segments={segments} query={searchParams.get('q') ?? ''} />
        : <ProjectSetupPage user={user} />
      : <PublicFormPage mode="sign-in" />
  }
  return <NotFound />
}

function NotFound() {
  return (
    <div className="not-found">
      <span className="brand-mark"><span /><span /><span /></span>
      <h1>Page not found</h1>
      <p>This route is outside the current DrawingHub workspace.</p>
      <button className="button primary" onClick={() => navigate('/')}>Back to home</button>
    </div>
  )
}
