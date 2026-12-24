import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  getDashboard,
  getDrawing,
  getDrawings,
  getHealth,
  getProject,
  getProjectMembers,
  getProjects,
  createDrawing,
  login,
  registerProject,
  type Dashboard,
  type Drawing,
  type HealthResponse,
  type Project,
  type ProjectMember,
  type ProjectSummary,
  type SignedInUser,
} from './api'
import './App.css'

const DEMO_PROJECT_ID = '20000000-0000-0000-0000-000000000001'

function getSignedInUser(): SignedInUser {
  const stored = sessionStorage.getItem('drawinghub-user')
  if (stored) {
    try {
      return JSON.parse(stored) as SignedInUser
    } catch {
      sessionStorage.removeItem('drawinghub-user')
    }
  }
  return {
    userId: '10000000-0000-0000-0000-000000000001',
    displayName: 'Demo Project Administrator',
    email: 'demo.user@example.com',
    isActive: true,
  }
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
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const update = () => setPath(window.location.pathname)
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [])
  return path
}

function StatusPill({ status }: { status: string }) {
  const key = status.toLowerCase().replace(/\s/g, '-')
  return <span className={`status-pill ${key}`}><span className="status-dot" />{status}</span>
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
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 760px)').matches)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)')
    const update = () => setIsMobile(media.matches)
    media.addEventListener('change', update)
    update()
    return () => media.removeEventListener('change', update)
  }, [])

  return (
    <nav className="public-nav">
      <button className="brand" onClick={() => navigate('/')} aria-label="DrawingHub home">
        <Brand />
      </button>
      <button className="nav-menu" onClick={() => setOpen(!open)} aria-label="Toggle navigation">
        <Icon name={open ? 'close' : 'menu'} />
      </button>
      <div className={`nav-actions ${open ? 'open' : ''}`}>
        <button className="nav-link" onClick={() => document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' })}>Features</button>
        <button className="nav-link" onClick={() => document.getElementById('workflow')?.scrollIntoView({ behavior: 'smooth' })}>Workflow</button>
        {authenticated ? (
          <button className="button primary small" onClick={() => navigate(`/projects/${DEMO_PROJECT_ID}/dashboard`)}>Open workspace</button>
        ) : (
          <>
            <button className="button ghost small" onClick={() => navigate('/sign-in')}>Sign in</button>
            {!isMobile && (
              <button className="button primary small" onClick={() => navigate('/register-project')}>Register project <Icon name="arrow" size={16} /></button>
            )}
          </>
        )}
      </div>
    </nav>
  )
}

function LandingPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [search, setSearch] = useState('')
  useEffect(() => { getHealth().then(setHealth).catch(() => setHealth({ status: 'offline', database: 'DrawHub' })) }, [])

  const filtered = search.trim()
    ? ['A-101 · Ground Floor Plan', 'S-204 · Typical Floor Framing', 'M-033 · HVAC Riser']
    : []

  return (
    <div className="landing">
      <TopNav />
      <main>
        <section className="hero">
          <div className="hero-grid" />
          <div className="hero-copy">
            <div className="release-chip"><span className="pulse-dot" /> Drawing register live <span>Beta</span></div>
            <h1>Build with confidence.<br /><em>using DrawingHub.</em></h1>
            <p>Find the right construction drawing, verify the latest revision, and keep every project team aligned.</p>
            <div className="hero-actions">
              <button className="button primary large" onClick={() => navigate('/register-project')}>Register a project <Icon name="arrow" /></button>
              <button className="button video large" onClick={() => document.getElementById('workflow')?.scrollIntoView({ behavior: 'smooth' })}>
                <span className="play"><span /></span> View workflow
              </button>
            </div>
            <div className="trust-row">
              <div className="avatar-stack"><span>AS</span><span>RM</span><span>JK</span></div>
              <div><strong>Built for project teams</strong><small>Design · Engineering · Site</small></div>
            </div>
          </div>
          <div className="hero-visual">
            <div className="orb orb-one" /><div className="orb orb-two" />
            <div className="drawing-window">
              <div className="window-bar"><div className="window-dots"><span /><span /><span /></div><span>DH-A101-R2.pdf</span><span className="live-badge">GFC</span></div>
              <div className="blueprint">
                <div className="blueprint-grid" />
                <svg className="floorplan" viewBox="0 0 500 330" fill="none">
                  <path d="M58 54h384v224H58zM58 54l73 61h251l60-61M58 278l73-163M442 278l-60-163M131 115v163M382 115v163" />
                  <path d="M180 115v163M278 115v163M131 170h251M131 226h251" />
                  <circle cx="180" cy="170" r="28" /><circle cx="278" cy="226" r="34" />
                  <path d="M180 142v56M152 170h56M278 192v68M244 226h68" />
                  <g className="blueprint-labels"><text x="82" y="44">A-101</text><text x="327" y="300">TOWER 01</text><text x="24" y="171" transform="rotate(-90 24 171)">LEVEL 01</text></g>
                </svg>
                <div className="drawing-status"><span className="status-check"><Icon name="check" size={16} /></span><div><small>Revision status</small><strong>GOOD FOR CONSTRUCTION</strong></div></div>
              </div>
            </div>
            <div className="revision-card">
              <div className="revision-head"><span>Revision timeline</span><span className="revision-count">3 revisions</span></div>
              <div className="revision-steps">
                <div className="revision-step complete"><span>R0</span><small>Issued</small></div>
                <div className="revision-line" />
                <div className="revision-step complete"><span>R1</span><small>Reviewed</small></div>
                <div className="revision-line active" />
                <div className="revision-step current"><span>R2</span><small>GFC</small></div>
              </div>
            </div>
          </div>
        </section>

        <section className="demo-search">
          <div>
            <span className="section-kicker">TRY A DEMO SEARCH</span>
            <h2>Find the right drawing instantly</h2>
          </div>
          <div className="search-box">
            <Icon name="search" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search drawing number, title or floor…" aria-label="Demo drawing search" />
            {search && <button onClick={() => setSearch('')}>Clear</button>}
          </div>
          {search && (
            <div className="demo-results">
              {filtered.length ? filtered.filter((item) => item.toLowerCase().includes(search.toLowerCase())).map((item) => <button key={item}><Icon name="file" size={18} /><span>{item}</span><Icon name="arrow" size={16} /></button>) : <p>No sample match. Try “A-101” or “floor”.</p>}
            </div>
          )}
        </section>

        <section className="feature-section" id="features">
          <div className="section-heading"><span className="section-kicker">ONE SOURCE OF TRUTH</span><h2>Everything your project needs.<br />Nothing it doesn’t.</h2></div>
          <div className="feature-grid">
            {[
              ['search', 'Instant drawing search', 'Find drawings by number, discipline, level, building or package.'],
              ['layers', 'Revision control', 'Know exactly which revision is current and what is pending.'],
              ['check', 'Clear approvals', 'Move work from draft to review, approval and GFC with confidence.'],
              ['users', 'Project team access', 'Give the right people the right role and project permissions.'],
            ].map(([icon, title, text]) => (
              <article className="feature-card" key={title}>
                <div className="feature-icon"><Icon name={icon as IconName} /></div>
                <h3>{title}</h3><p>{text}</p>
                <button onClick={() => navigate('/sign-in')}>Explore <Icon name="arrow" size={15} /></button>
              </article>
            ))}
          </div>
        </section>

        <section className="workflow-section" id="workflow">
          <div className="workflow-copy"><span className="section-kicker">A CONTROLLED JOURNEY</span><h2>From first sketch to approved site issue.</h2><p>Every revision has a clear owner and status. Teams never have to guess which file is buildable.</p></div>
          <div className="workflow-track">
            {['Draft', 'For Review', 'For Approval', 'GFC'].map((status, index) => <div className="workflow-node" key={status}><span>{index + 1}</span><strong>{status}</strong>{status === 'GFC' && <small>GOOD FOR CONSTRUCTION</small>}</div>)}
          </div>
        </section>
        <div className="api-health"><span className={health?.status === 'healthy' ? 'online' : 'offline'} /> API <strong>{health?.status ?? 'checking'}</strong></div>
      </main>
    </div>
  )
}

function PublicFormPage({ mode }: { mode: 'register' | 'sign-in' | 'forgot' | 'reset' | 'verify' | 'accept' }) {
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const isRegister = mode === 'register'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')
    const form = new FormData(event.currentTarget)
    try {
      if (isRegister) {
        const result = await registerProject({
          projectName: String(form.get('projectName') ?? ''),
          projectCode: String(form.get('projectCode') ?? ''),
          contactPersonName: String(form.get('contactPersonName') ?? ''),
          contactEmail: String(form.get('contactEmail') ?? ''),
          contactPhone: String(form.get('contactPhone') ?? ''),
          city: String(form.get('city') ?? ''),
        })
        const displayName = String(form.get('contactPersonName') ?? 'Project Administrator')
        const email = String(form.get('contactEmail') ?? '')
        sessionStorage.setItem('drawinghub-token', 'demo-access-token')
        sessionStorage.setItem('drawinghub-user', JSON.stringify({
          userId: result.userId,
          displayName,
          email,
          isActive: true,
        }))
        navigate(`/projects/${result.projectId}/dashboard`)
        return
      } else if (mode === 'sign-in') {
        const result = await login(String(form.get('email') ?? ''), String(form.get('password') ?? ''))
        sessionStorage.setItem('drawinghub-token', result.accessToken)
        sessionStorage.setItem('drawinghub-user', JSON.stringify(result.user))
        navigate(`/projects/${DEMO_PROJECT_ID}/dashboard`)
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
    register: ['Create your project workspace', 'Set up the project, administrator and team access.'],
    'sign-in': ['Welcome back', 'Sign in to continue to your project workspace.'],
    forgot: ['Recover your account', 'We’ll send secure reset instructions to your email.'],
    reset: ['Set a new password', 'Choose a strong password for your account.'],
    verify: ['Verify your account', 'Confirm your email or phone to activate access.'],
    accept: ['Accept invitation', 'Review and accept your project invitation.'],
  }
  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <button className="brand brand-light" onClick={() => navigate('/')}><Brand light /></button>
        <div className="auth-quote">
          <span className="quote-mark">“</span>
          <blockquote>Every team should know exactly what to build from.</blockquote>
          <div className="quote-author"><span>DH</span><div><strong>DrawingHub</strong><small>Project delivery platform</small></div></div>
        </div>
      </aside>
      <main className="auth-main">
        <button className="auth-close" onClick={() => navigate('/')} aria-label="Close"><Icon name="close" /></button>
        <form className="auth-form" onSubmit={submit}>
          <span className="section-kicker">{mode === 'register' ? 'PROJECT ONBOARDING' : 'SECURE ACCESS'}</span>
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
            </div>
          ) : mode === 'sign-in' ? (
            <div className="form-stack">
              <label className="field"><span>Email address</span><input name="email" type="email" required placeholder="you@company.com" /></label>
              <label className="field"><span>Password</span><input name="password" type="password" required placeholder="Enter your password" /></label>
              <button type="button" className="text-button" onClick={() => navigate('/forgot-password')}>Forgot password?</button>
            </div>
          ) : (
            <label className="field"><span>Email or invitation code</span><input name="email" required placeholder="you@company.com" /></label>
          )}
          <button className="button primary auth-submit" disabled={loading}>{loading ? 'Please wait…' : isRegister ? 'Create project workspace' : mode === 'sign-in' ? 'Sign in' : 'Continue'}<Icon name="arrow" /></button>
          {mode === 'sign-in' && <p className="auth-switch">New to DrawingHub? <button type="button" onClick={() => navigate('/register-project')}>Register a project</button></p>}
        </form>
      </main>
    </div>
  )
}

function AppShell({ projectId, active, children }: { projectId: string; active: string; children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const user = getSignedInUser()
  const initials = getInitials(user.displayName)
  const nav = [
    ['dashboard', 'grid', 'Overview'],
    ['drawings', 'layers', 'Drawing register'],
    ['team', 'users', 'Team'],
    ['activity', 'activity', 'Activity'],
    ['settings', 'settings', 'Settings'],
  ] as const
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
        <button className="brand sidebar-brand" onClick={() => navigate('/projects')}><Brand /></button>
        <div className="project-switcher" onClick={() => navigate('/projects')} role="button" tabIndex={0}>
          <span className="project-avatar"><Icon name="building" size={18} /></span>
          <span><small>Current project</small><strong>DrawingHub Tower</strong></span>
          <span className="chevron">⌄</span>
        </div>
        <div className="sidebar-nav">
          {nav.map(([route, icon, label]) => (
            <button key={route} className={active === route ? 'active' : ''} onClick={() => { navigate(`/projects/${projectId}/${route}`); setMobileOpen(false) }}>
              <Icon name={icon} /><span>{label}</span>
              {route === 'activity' && <em>4</em>}
            </button>
          ))}
        </div>
        <div className="sidebar-bottom">
          <div className="health-mini"><span className="online" /><div><small>Workspace</small><strong>All systems normal</strong></div></div>
          <button className="user-menu" onClick={() => { sessionStorage.clear(); navigate('/sign-in') }}>
            <span className="user-avatar">{initials}</span><span><strong>{user.displayName}</strong><small>Project Admin</small></span><Icon name="logout" size={18} />
          </button>
        </div>
      </aside>
      <main className="workspace">
        <header className="workspace-header">
          <button className="mobile-menu" onClick={() => setMobileOpen(!mobileOpen)}><Icon name={mobileOpen ? 'close' : 'menu'} /></button>
          <div className="header-search"><Icon name="search" size={18} /><input placeholder="Search drawings, revisions, team…" aria-label="Workspace search" /><kbd>⌘ K</kbd></div>
          <div className="header-actions"><button className="icon-button" aria-label="Notifications"><span className="notification-dot" /><Icon name="activity" /></button><button className="header-avatar" title={user.displayName}>{initials}</button></div>
        </header>
        <div className="workspace-content">{children}</div>
      </main>
    </div>
  )
}

function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    getProjects().then((data) => setProjects(data.items)).catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load projects')).finally(() => setLoading(false))
  }, [])
  return (
    <AppShell projectId={DEMO_PROJECT_ID} active="dashboard">
      <div className="page-heading"><div><span className="section-kicker">WORKSPACES</span><h1>Your projects</h1></div><button className="button primary" onClick={() => navigate('/register-project')}><Icon name="plus" />New project</button></div>
      {loading && <div className="loading-grid"><div /><div /><div /></div>}
      {error && <div className="form-alert error-alert">{error}</div>}
      {!loading && <div className="project-grid">{projects.map((project) => <button className="project-card" key={project.projectId} onClick={() => navigate(`/projects/${project.projectId}/dashboard`)}><div className="project-card-top"><span className="project-large-icon"><Icon name="building" /></span><StatusPill status={project.status} /></div><small>{project.projectCode}</small><h2>{project.name}</h2><p>{project.description ?? 'No project description'}</p><span className="open-project">Open workspace <Icon name="arrow" size={16} /></span></button>)}</div>}
    </AppShell>
  )
}

function DashboardPage({ projectId }: { projectId: string }) {
  const [project, setProject] = useState<Project | null>(null)
  const [dashboard, setDashboard] = useState<Dashboard | null>(null)
  const user = getSignedInUser()
  const firstName = user.displayName.split(/\s+/)[0] || 'there'
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    Promise.all([getProject(projectId), getDashboard(projectId)])
      .then(([projectData, dashboardData]) => { setProject(projectData); setDashboard(dashboardData) })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load dashboard'))
      .finally(() => setLoading(false))
  }, [projectId])
  const metrics = dashboard ? [
    ['layers', 'Total drawings', dashboard.totalDrawings, 'Registered'],
    ['check', 'Current GFC', dashboard.currentGfcDrawings, 'Good for construction'],
    ['clock', 'Newer pending', dashboard.newerRevisionPendingCount, 'Awaiting replacement'],
    ['activity', 'Awaiting review', dashboard.revisionsAwaitingReview, 'Needs action'],
  ] : []
  return (
    <AppShell projectId={projectId} active="dashboard">
      {loading && <div className="loading-panel">Loading project overview…</div>}
      {error && <div className="form-alert error-alert">{error}</div>}
      {!loading && dashboard && project && (
        <>
          <div className="page-heading dashboard-heading">
            <div><span className="breadcrumb">Projects / {project.projectCode}</span><h1>Good morning, {firstName}.</h1><p>Here’s what’s happening across {project.name}.</p></div>
            <div className="quick-actions">
              <button className="button ghost" onClick={() => navigate(`/projects/${projectId}/team`)}><Icon name="users" /> Invite</button>
              <button className="button primary" onClick={() => navigate(`/projects/${projectId}/drawings/new`)}><Icon name="plus" /> Add drawing</button>
            </div>
          </div>
          <div className="metric-grid">{metrics.map(([icon, label, value, caption]) => <article className="metric-card" key={label as string}><div className="metric-icon"><Icon name={icon as IconName} /></div><div><small>{label}</small><strong>{String(value).padStart(2, '0')}</strong><span>{caption}</span></div></article>)}</div>
          <div className="dashboard-grid">
            <section className="panel-card register-panel">
              <div className="panel-title"><div><span className="section-kicker">DRAWING REGISTER</span><h2>Recent activity</h2></div><button className="text-button" onClick={() => navigate(`/projects/${projectId}/drawings`)}>View register <Icon name="arrow" size={15} /></button></div>
              <div className="activity-table">
                <div className="activity-row"><span className="file-icon"><Icon name="file" /></span><div><strong>DH001-A-01-01-PLAN-001</strong><small>Ground Floor Architectural Plan</small></div><StatusPill status="GOOD FOR CONSTRUCTION" /><small className="activity-time">R0 · Today</small></div>
                <div className="activity-row"><span className="file-icon amber"><Icon name="file" /></span><div><strong>DH001-A-01-01-PLAN-001</strong><small>Revision R1 uploaded for coordination</small></div><StatusPill status="FOR REVIEW" /><small className="activity-time">R1 · Today</small></div>
                <div className="activity-row"><span className="file-icon violet"><Icon name="users" /></span><div><strong>Architect added to project</strong><small>architect@example.com</small></div><StatusPill status="Active" /><small className="activity-time">Just now</small></div>
              </div>
            </section>
            <section className="panel-card action-panel">
              <div className="panel-title"><div><span className="section-kicker">MY ACTIONS</span><h2>Needs attention</h2></div><span className="count-badge">1</span></div>
              <div className="action-item"><span className="action-icon"><Icon name="clock" /></span><div><strong>Review revision R1</strong><small>Ground Floor Architectural Plan</small></div><button onClick={() => navigate(`/projects/${projectId}/drawings/30000000-0000-0000-0000-000000000001/revisions/40000000-0000-0000-0000-000000000002`)}><Icon name="arrow" size={16} /></button></div>
              <button className="quick-action" onClick={() => navigate(`/projects/${projectId}/drawings`)}><Icon name="search" /><span><strong>Search drawings</strong><small>Find every drawing</small></span><Icon name="arrow" size={16} /></button>
            </section>
          </div>
        </>
      )}
    </AppShell>
  )
}

function DrawingsPage({ projectId, newDrawing = false }: { projectId: string; newDrawing?: boolean }) {
  const [drawings, setDrawings] = useState<Drawing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [discipline, setDiscipline] = useState('All')
  const [status, setStatus] = useState('All')
  useEffect(() => {
    getDrawings(projectId).then((data) => setDrawings(data.items)).catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load drawings')).finally(() => setLoading(false))
  }, [projectId])
  const filtered = drawings.filter((drawing) => {
    const matchesQuery = `${drawing.drawingNumber} ${drawing.title}`.toLowerCase().includes(query.toLowerCase())
    const matchesDiscipline = discipline === 'All' || drawing.discipline === discipline
    const matchesStatus = status === 'All' || drawing.currentRevision?.status === status
    return matchesQuery && matchesDiscipline && matchesStatus
  })

  async function submitNewDrawing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    const form = new FormData(event.currentTarget)
    const location = String(form.get('buildingBlock') ?? '').trim()
    const [building, ...blockParts] = location.split('/').map((part) => part.trim())
    try {
      await createDrawing(projectId, {
        drawingNumber: String(form.get('drawingNumber') ?? '').trim(),
        title: String(form.get('title') ?? '').trim(),
        discipline: String(form.get('discipline') ?? ''),
        projectPhase: String(form.get('projectPhase') ?? ''),
        building,
        block: blockParts.join('/').trim() || undefined,
        scale: String(form.get('scale') ?? '').trim() || undefined,
        sheetSize: String(form.get('sheetSize') ?? '').trim() || undefined,
      })
      navigate(`/projects/${projectId}/drawings`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create drawing.')
    } finally {
      setLoading(false)
    }
  }

  if (newDrawing) {
    return (
      <AppShell projectId={projectId} active="drawings">
        <div className="page-heading"><div><span className="breadcrumb">Drawing register / New</span><h1>Create drawing</h1></div><button className="button ghost" onClick={() => navigate(`/projects/${projectId}/drawings`)}>Cancel</button></div>
        {error && <div className="form-alert error-alert">{error}</div>}
        <form className="drawing-form panel-card" onSubmit={submitNewDrawing}>
          <div className="form-section"><h2>Drawing identity</h2><p>Structured fields remain searchable across the project register.</p>
            <div className="form-grid"><label className="field"><span>Drawing number *</span><input name="drawingNumber" required placeholder="DH001-A-01-01-PLAN-001" /></label><label className="field"><span>Title *</span><input name="title" required placeholder="Ground Floor Architectural Plan" /></label><label className="field"><span>Discipline</span><select name="discipline"><option value="A">Architectural</option><option value="S">Structural</option><option value="C">Civil</option><option value="M">Mechanical</option></select></label><label className="field"><span>Project phase</span><select name="projectPhase"><option value="construction">Construction</option><option value="concept">Concept</option><option value="detailed-design">Detailed design</option></select></label></div>
          </div>
          <div className="form-section"><h2>Location & metadata</h2><div className="form-grid"><label className="field"><span>Building / block</span><input name="buildingBlock" placeholder="Tower A / Block 1" /></label><label className="field"><span>Level / location</span><input name="level" placeholder="Ground Floor" /></label><label className="field"><span>Scale</span><input name="scale" placeholder="1:100" /></label><label className="field"><span>Sheet size</span><input name="sheetSize" placeholder="A1" /></label></div></div>
          <div className="form-actions"><button type="submit" className="button primary" disabled={loading}>{loading ? 'Creating…' : 'Create drawing'}<Icon name="arrow" /></button></div>
        </form>
      </AppShell>
    )
  }
  return (
    <AppShell projectId={projectId} active="drawings">
      <div className="page-heading"><div><span className="breadcrumb">Project / Drawing register</span><h1>Drawings</h1><p>{drawings.length} registered drawings</p></div><button className="button primary" onClick={() => navigate(`/projects/${projectId}/drawings/new`)}><Icon name="plus" /> New drawing</button></div>
      <div className="filter-bar"><div className="table-search"><Icon name="search" size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search number or title…" /></div><select value={discipline} onChange={(event) => setDiscipline(event.target.value)}><option>All</option><option>A</option><option>S</option><option>M</option><option>E</option></select><select value={status} onChange={(event) => setStatus(event.target.value)}><option>All</option><option>GFC</option><option>ForReview</option><option>ForApproval</option><option>Draft</option></select></div>
      {loading && <div className="loading-panel">Loading drawing register…</div>}
      {error && <div className="form-alert error-alert">{error}</div>}
      {!loading && (
        filtered.length ? <div className="drawing-table panel-card"><div className="drawing-table-head"><span>Drawing</span><span>Metadata</span><span>Current revision</span><span>Status</span><span /></div>{filtered.map((drawing) => <button className="drawing-row" key={drawing.drawingId} onClick={() => navigate(`/projects/${projectId}/drawings/${drawing.drawingId}`)}><div className="drawing-name"><span className="drawing-icon"><Icon name="file" /></span><div><strong>{drawing.drawingNumber}</strong><small>{drawing.title}</small></div></div><div><strong>{drawing.discipline ?? '—'} discipline</strong><small>{drawing.building ?? '—'} · {drawing.block ?? '—'}</small></div><div><strong>{drawing.currentRevision?.revisionCode ?? 'No revision'}</strong><small>Current</small></div><div>{drawing.currentRevision ? <StatusPill status={drawing.currentRevision.status === 'GFC' ? 'GOOD FOR CONSTRUCTION' : drawing.currentRevision.status.replace(/([A-Z])/g, ' $1').trim()} /> : <StatusPill status="Draft" />}</div><Icon name="arrow" size={17} /></button>)}</div> : <div className="empty-state"><Icon name="search" size={28} /><h2>No drawings found</h2><p>Adjust the filters or add a new drawing.</p><button className="button primary" onClick={() => setQuery('')}>Clear search</button></div>
      )}
    </AppShell>
  )
}

function DrawingDetailPage({ projectId, drawingId, revisionId }: { projectId: string; drawingId: string; revisionId?: string }) {
  const [drawing, setDrawing] = useState<Drawing | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    getDrawing(projectId, drawingId).catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load drawing')).then((data) => data && setDrawing(data)).finally(() => setLoading(false))
  }, [projectId, drawingId])
  return (
    <AppShell projectId={projectId} active="drawings">
      {loading && <div className="loading-panel">Loading drawing…</div>}
      {error && <div className="form-alert error-alert">{error}</div>}
      {!loading && drawing && (
        <>
          <div className="page-heading detail-heading"><div><span className="breadcrumb">Drawing register / {drawing.drawingNumber}</span><h1>{drawing.drawingNumber}</h1><p>{drawing.title}</p></div><div className="detail-actions"><button className="button ghost"><Icon name="file" /> Upload revision</button><button className="button primary">Release GFC <Icon name="arrow" /></button></div></div>
          <div className="detail-grid">
            <section className="drawing-preview panel-card"><div className="preview-toolbar"><span>Sheet preview</span><div><button>−</button><strong>82%</strong><button>+</button></div></div><div className="pdf-preview"><div className="paper"><div className="paper-grid" /><svg viewBox="0 0 500 330" fill="none"><path d="M55 50h390v230H55zM55 50l80 70h230l80-70M55 280l80-160M445 280l-80-160M135 120v160M365 120v160M135 200h230M250 120v160" /><circle cx="250" cy="200" r="38" /></svg><div className="paper-title"><strong>{drawing.drawingNumber}</strong><span>REVISION {revisionId ? 'R1' : 'R0'}</span></div></div></div></section>
            <aside className="detail-sidebar">
              <section className="panel-card"><div className="panel-title"><h2>Revision status</h2></div><StatusPill status={revisionId ? 'FOR REVIEW' : 'GOOD FOR CONSTRUCTION'} /><div className="revision-meta"><div><span>Revision</span><strong>{revisionId ? 'R1' : 'R0'}</strong></div><div><span>Suitability</span><strong>{revisionId ? 'Coordination' : 'Construction'}</strong></div><div><span>CDE status</span><strong>{revisionId ? 'WIP' : 'Published'}</strong></div></div></section>
              <section className="panel-card"><div className="panel-title"><h2>Metadata</h2></div><dl className="metadata-list"><div><dt>Discipline</dt><dd>{drawing.discipline ?? '—'}</dd></div><div><dt>Building</dt><dd>{drawing.building ?? '—'}</dd></div><div><dt>Block</dt><dd>{drawing.block ?? '—'}</dd></div><div><dt>Project phase</dt><dd>{drawing.projectPhase ?? '—'}</dd></div><div><dt>Scale</dt><dd>{drawing.scale ?? '—'}</dd></div></dl></section>
            </aside>
          </div>
          <section className="timeline panel-card"><div className="panel-title"><div><span className="section-kicker">REVISION HISTORY</span><h2>Workflow timeline</h2></div></div><div className="timeline-list"><div className="timeline-item"><span className="timeline-dot complete"><Icon name="check" size={14} /></span><div><strong>R0 released as GFC</strong><small>Initial issued-for-construction revision</small></div><time>Today</time></div><div className="timeline-item"><span className="timeline-dot active"><Icon name="clock" size={14} /></span><div><strong>{revisionId ? 'R1 submitted for review' : 'R1 awaiting review'}</strong><small>Updated wall locations and column grids</small></div><time>Today</time></div></div></section>
        </>
      )}
    </AppShell>
  )
}

function TeamPage({ projectId }: { projectId: string }) {
  const [members, setMembers] = useState<ProjectMember[]>([])
  const [loading, setLoading] = useState(true)
  useEffect(() => { getProjectMembers(projectId).then((data) => setMembers(data.items)).finally(() => setLoading(false)) }, [projectId])
  return (
    <AppShell projectId={projectId} active="team">
      <div className="page-heading"><div><span className="breadcrumb">Project / Team</span><h1>Project team</h1><p>Manage roles and project access.</p></div><button className="button primary"><Icon name="plus" /> Invite member</button></div>
      <div className="team-grid"><section className="panel-card members-panel"><div className="panel-title"><h2>Members</h2><span className="count-badge">{members.length}</span></div>{loading ? <div className="loading-panel">Loading team…</div> : members.map((member) => <div className="member-row" key={member.userId}><span className="member-avatar">{member.displayName.split(' ').map((part) => part[0]).join('').slice(0, 2)}</span><div><strong>{member.displayName}</strong><small>{member.email}</small></div><StatusPill status={member.role} /><button>•••</button></div>)}</section><aside className="role-card panel-card"><span className="section-kicker">ROLE GUIDE</span><h2>Project roles</h2><p>Permissions are checked by the API for every project-scoped action.</p>{['ProjectAdmin','ProjectManager','Architect','StructuralEngineer','Contractor','Viewer'].map((role) => <div className="role-item" key={role}><span /><strong>{role.replace(/([A-Z])/g, ' $1').trim()}</strong></div>)}</aside></div>
    </AppShell>
  )
}

function SimplePage({ projectId, page }: { projectId: string; page: 'settings' | 'activity' }) {
  return <AppShell projectId={projectId} active={page}><div className="page-heading"><div><span className="breadcrumb">Project / {page}</span><h1>{page === 'settings' ? 'Project settings' : 'Project activity'}</h1></div></div><div className="empty-state panel-card"><Icon name={page === 'settings' ? 'settings' : 'activity'} size={28} /><h2>{page === 'settings' ? 'Workspace settings' : 'Recent activity'}</h2><p>{page === 'settings' ? 'Project standards, naming rules and drawing metadata settings will appear here.' : 'Workflow events and audit activity will appear here.'}</p></div></AppShell>
}

export default function App() {
  const path = usePath()
  const segments = path.split('/').filter(Boolean)

  if (path === '/') return <LandingPage />
  if (path === '/register-project') return <PublicFormPage mode="register" />
  if (path === '/sign-in') return <PublicFormPage mode="sign-in" />
  if (path === '/forgot-password') return <PublicFormPage mode="forgot" />
  if (path === '/reset-password') return <PublicFormPage mode="reset" />
  if (path === '/verify') return <PublicFormPage mode="verify" />
  if (path === '/accept-invitation') return <PublicFormPage mode="accept" />
  if (path === '/projects') {
    return sessionStorage.getItem('drawinghub-token')
      ? <ProjectsPage />
      : <PublicFormPage mode="sign-in" />
  }

  if (segments[0] === 'projects' && segments.length >= 3) {
    if (!sessionStorage.getItem('drawinghub-token')) return <PublicFormPage mode="sign-in" />
    const projectId = segments[1]
    if (segments[2] === 'dashboard') return <DashboardPage projectId={projectId} />
    if (segments[2] === 'drawings' && segments[3] === 'new') return <DrawingsPage projectId={projectId} newDrawing />
    if (segments[2] === 'drawings' && segments[3] && segments[4] === 'revisions' && segments[5]) return <DrawingDetailPage projectId={projectId} drawingId={segments[3]} revisionId={segments[5]} />
    if (segments[2] === 'drawings' && segments[3]) return <DrawingDetailPage projectId={projectId} drawingId={segments[3]} />
    if (segments[2] === 'drawings') return <DrawingsPage projectId={projectId} />
    if (segments[2] === 'team') return <TeamPage projectId={projectId} />
    if (segments[2] === 'settings') return <SimplePage projectId={projectId} page="settings" />
    if (segments[2] === 'activity') return <SimplePage projectId={projectId} page="activity" />
  }

  return (
    <div className="not-found">
      <span className="brand-mark"><span /><span /><span /></span>
      <h1>Page not found</h1>
      <p>This route is outside the current DrawingHub workspace.</p>
      <button className="button primary" onClick={() => navigate('/')}>Back to home</button>
    </div>
  )
}
