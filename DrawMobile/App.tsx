import { useEffect, useMemo, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  clearSession,
  getDashboard,
  getDrawing,
  getDrawingLevels,
  getDrawings,
  getProjects,
  getRevisionHistory,
  getRevisions,
  getStoredSession,
  login,
  logout,
  setStoredProject,
  type Dashboard,
  type Drawing,
  type ProjectSummary,
  type Revision,
  type SignedInUser,
} from './api';

type Screen =
  | 'welcome'
  | 'sign-in'
  | 'projects'
  | 'home'
  | 'drawings'
  | 'drawing-detail'
  | 'activity'
  | 'profile';

const colors = {
  navy: '#111a31',
  blue: '#3559c7',
  ink: '#18233a',
  muted: '#718096',
  line: '#e1e7f1',
  surface: '#ffffff',
  canvas: '#f5f7fb',
  green: '#168265',
  amber: '#a56c16',
  red: '#b64e4b',
};

function formatStatus(status?: string) {
  if (!status) return 'DRAFT';
  if (status === 'GFC') return 'GOOD FOR CONSTRUCTION';
  if (status === 'ForReview') return 'FOR REVIEW';
  if (status === 'ForApproval') return 'FOR APPROVAL';
  if (status === 'Draft') return 'DRAFT';
  return status.toUpperCase();
}

function statusStyle(status?: string) {
  if (status === 'GFC') return styles.statusGfc;
  if (status === 'ForReview') return styles.statusReview;
  if (status === 'ForApproval') return styles.statusApproval;
  if (status === 'Rejected') return styles.statusRejected;
  return styles.statusDraft;
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <View style={styles.brandRow}>
      <View style={[styles.brandMark, compact && styles.brandMarkCompact]}>
        <View style={[styles.brandBar, styles.brandBarOne]} />
        <View style={[styles.brandBar, styles.brandBarTwo]} />
        <View style={[styles.brandBar, styles.brandBarThree]} />
      </View>
      <View>
        <Text style={[styles.brandText, compact && styles.brandTextCompact]}>
          Drawing<Text style={styles.brandAccent}>Hub</Text>
        </Text>
        <Text style={styles.brandPowered}>Powered by MAI Technologies</Text>
      </View>
    </View>
  );
}

function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <View style={styles.centerState}>
      <ActivityIndicator size="small" color={colors.blue} />
      <Text style={styles.centerCopy}>{label}</Text>
    </View>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.errorState}>
      <Text style={styles.errorTitle}>Unable to load data</Text>
      <Text style={styles.errorCopy}>{message}</Text>
      <Pressable style={styles.secondaryButton} onPress={onRetry}>
        <Text style={styles.secondaryButtonText}>Try again</Text>
      </Pressable>
    </View>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('welcome');
  const [user, setUser] = useState<SignedInUser | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [selectedDrawing, setSelectedDrawing] = useState<Drawing | null>(null);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [levels, setLevels] = useState<Array<{ levelCode: string; levelName: string | null }>>([]);
  const [history, setHistory] = useState<Array<{ action: string; fromStatus: string | null; toStatus: string; occurredAtUtc: string }>>([]);
  const [query, setQuery] = useState('');
  const [discipline, setDiscipline] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void getStoredSession().then(async (session) => {
      if (!session.user) return;
      setUser(session.user);
      setLoading(true);
      try {
        const result = await getProjects();
        setProjects(result.items);
        const saved = session.projectId && result.items.some((item) => item.projectId === session.projectId)
          ? session.projectId
          : result.items[0]?.projectId ?? null;
        if (saved) {
          setProjectId(saved);
          await setStoredProject(saved);
          setScreen('home');
        } else {
          setScreen('projects');
        }
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Unable to reach DrawApi');
        setScreen('sign-in');
      } finally {
        setLoading(false);
      }
    });
  }, []);

  const currentProject = useMemo(
    () => projects.find((project) => project.projectId === projectId) ?? null,
    [projects, projectId],
  );

  const loadDashboard = async (id: string) => {
    setLoading(true);
    setError('');
    try {
      setDashboard(await getDashboard(id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Network unavailable');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId && screen === 'home') {
      void loadDashboard(projectId);
    }
  }, [projectId, screen]);

  const loadProjects = async () => {
    setLoading(true);
    setError('');
    try {
      setProjects((await getProjects()).items);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Network unavailable');
    } finally {
      setLoading(false);
    }
  };

  const loadDrawings = async (id: string, search = query) => {
    setLoading(true);
    setError('');
    try {
      setDrawings((await getDrawings(id, search)).items);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Network unavailable');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!projectId || screen !== 'drawings') return;
    const timer = setTimeout(() => void loadDrawings(projectId, query), 300);
    return () => clearTimeout(timer);
  }, [query, projectId, screen]);

  const selectProject = async (project: ProjectSummary) => {
    setProjectId(project.projectId);
    await setStoredProject(project.projectId);
    setScreen('home');
  };

  const openDrawing = async (drawing: Drawing) => {
    if (!projectId) return;
    setSelectedDrawing(drawing);
    setRevisions([]);
    setLevels([]);
    setHistory([]);
    setScreen('drawing-detail');
    setLoading(true);
    setError('');
    try {
      const [detail, revisionResult, levelResult] = await Promise.all([
        getDrawing(projectId, drawing.drawingId),
        getRevisions(projectId, drawing.drawingId),
        getDrawingLevels(projectId, drawing.drawingId),
      ]);
      setSelectedDrawing({ ...detail, currentRevision: drawing.currentRevision, hasNewerRevisionPending: drawing.hasNewerRevisionPending });
      setRevisions(revisionResult.items);
      setLevels(levelResult.items);
      const current = revisionResult.items.find((revision) => revision.isCurrent);
      if (current) {
        setHistory((await getRevisionHistory(projectId, drawing.drawingId, current.revisionId)).items);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Network unavailable');
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    if (screen === 'home' && projectId) await loadDashboard(projectId);
    if (screen === 'drawings' && projectId) await loadDrawings(projectId);
    if (screen === 'projects') await loadProjects();
    setRefreshing(false);
  };

  const signOut = async () => {
    try {
      await logout();
    } catch {
      await clearSession();
    }
    setUser(null);
    setProjects([]);
    setProjectId(null);
    setDashboard(null);
    setDrawings([]);
    setSelectedDrawing(null);
    setScreen('welcome');
  };

  const filteredDrawings = useMemo(() => drawings.filter((drawing) => {
    const matchesDiscipline = discipline === 'All' || drawing.discipline === discipline;
    const matchesStatus =
      statusFilter === 'All'
      || (statusFilter === 'GFC' && drawing.currentRevision?.status === 'GFC')
      || (statusFilter === 'Pending' && drawing.hasNewerRevisionPending)
      || drawing.currentRevision?.status === statusFilter;
    return matchesDiscipline && matchesStatus;
  }), [drawings, discipline, statusFilter]);

  if (screen === 'welcome') {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="dark" />
        <View style={styles.welcome}>
          <View style={styles.welcomeTop}>
            <Brand />
            <View style={styles.healthDotRow}>
              <View style={styles.healthDot} />
              <Text style={styles.healthText}>Secure workspace</Text>
            </View>
          </View>
          <View style={styles.welcomeIllustration}>
            <View style={styles.sheetFrame}>
              <View style={styles.sheetGrid}>
                <View style={styles.planLineA} />
                <View style={styles.planLineB} />
                <View style={styles.planRoom} />
              </View>
              <View style={styles.sheetTitle}>
                <View>
                  <Text style={styles.sheetTitleTop}>DRAWING REGISTER</Text>
                  <Text style={styles.sheetTitleCode}>DH001-A-01-01</Text>
                </View>
                <Text style={styles.sheetRevision}>GFC · R0</Text>
              </View>
            </View>
          </View>
          <View style={styles.welcomeCopy}>
            <Text style={styles.eyebrow}>CONSTRUCTION DRAWINGS</Text>
            <Text style={styles.welcomeTitle}>Build from the right drawing.</Text>
            <Text style={styles.welcomeDescription}>
              Find current revisions, review drawing status, and keep project teams aligned on site.
            </Text>
          </View>
          <View style={styles.welcomeActions}>
            <Pressable style={styles.primaryButton} onPress={() => setScreen('sign-in')}>
              <Text style={styles.primaryButtonText}>Sign in</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (screen === 'sign-in') {
    return <SignInScreen onBack={() => setScreen('welcome')} onSuccess={async (sessionUser) => {
      setUser(sessionUser);
      setLoading(true);
      setError('');
      try {
        const result = await getProjects();
        setProjects(result.items);
        if (result.items.length === 1) {
          await selectProject(result.items[0]);
        } else {
          setScreen(result.items.length ? 'projects' : 'home');
        }
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Unable to load projects');
      } finally {
        setLoading(false);
      }
    }} />;
  }

  if (loading && screen !== 'home' && screen !== 'drawings' && screen !== 'drawing-detail') {
    return (
      <SafeAreaView style={styles.safe}>
        <LoadingState />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <View style={styles.appHeader}>
        {screen === 'drawing-detail' ? (
          <Pressable style={styles.backButton} onPress={() => setScreen('drawings')}>
            <Text style={styles.backButtonText}>‹</Text>
          </Pressable>
        ) : (
          <Brand compact />
        )}
        {screen !== 'drawing-detail' && (
          <Pressable style={styles.projectPicker} onPress={() => { setScreen('projects'); void loadProjects(); }}>
            <View style={styles.projectIcon}><Text style={styles.projectIconText}>P</Text></View>
            <View style={styles.projectPickerCopy}>
              <Text style={styles.projectPickerLabel}>PROJECT</Text>
              <Text style={styles.projectPickerName} numberOfLines={1}>{currentProject?.name ?? 'Select project'}</Text>
            </View>
            <Text style={styles.projectChevron}>⌄</Text>
          </Pressable>
        )}
      </View>

      {error && screen !== 'profile' ? (
        <View style={styles.networkWrap}>
          <ErrorState message={error} onRetry={() => {
            if (screen === 'home' && projectId) void loadDashboard(projectId);
            if (screen === 'drawings' && projectId) void loadDrawings(projectId);
            if (screen === 'projects') void loadProjects();
          }} />
        </View>
      ) : (
        <View style={styles.appBody}>
          {screen === 'projects' && (
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} />}
            >
              <View style={styles.pageHeading}>
                <Text style={styles.eyebrow}>WORKSPACE</Text>
                <Text style={styles.pageTitle}>Your projects</Text>
                <Text style={styles.pageSubtitle}>{projects.length} accessible {projects.length === 1 ? 'project' : 'projects'}</Text>
              </View>
              {projects.map((project) => (
                <Pressable
                  key={project.projectId}
                  style={[styles.projectCard, project.projectId === projectId && styles.projectCardSelected]}
                  onPress={() => void selectProject(project)}
                >
                  <View style={styles.projectCardIcon}><Text style={styles.projectCardIconText}>{project.projectCode.slice(-2)}</Text></View>
                  <View style={styles.projectCardCopy}>
                    <Text style={styles.projectCardCode}>{project.projectCode}</Text>
                    <Text style={styles.projectCardName}>{project.name}</Text>
                    <Text style={styles.projectCardDescription} numberOfLines={2}>{project.description ?? 'Construction project workspace'}</Text>
                  </View>
                  <Text style={styles.rowArrow}>›</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}

          {screen === 'home' && (
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} />}
            >
              <View style={styles.pageHeading}>
                <Text style={styles.eyebrow}>PROJECT OVERVIEW</Text>
                <Text style={styles.pageTitle}>Good to see you, {user?.displayName.split(/\s+/)[0] ?? 'there'}.</Text>
              </View>
              {loading || !dashboard ? (
                <LoadingState label="Loading project overview…" />
              ) : (
                <>
                  <View style={styles.metricGrid}>
                    <MetricCard label="Drawings" value={dashboard.totalDrawings} detail="Registered" />
                    <MetricCard label="Current GFC" value={dashboard.currentGfcDrawings} detail="Good for construction" accent />
                    <MetricCard label="Pending" value={dashboard.newerRevisionPendingCount} detail="Newer revision" />
                    <MetricCard label="For review" value={dashboard.revisionsAwaitingReview} detail="Needs attention" />
                  </View>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Drawing register</Text>
                    <Pressable onPress={() => setScreen('drawings')}><Text style={styles.linkText}>View all</Text></Pressable>
                  </View>
                  <View style={styles.actionCard}>
                    <View style={styles.actionIcon}><Text style={styles.actionIconText}>D</Text></View>
                    <View style={styles.actionCopy}>
                      <Text style={styles.actionTitle}>Search project drawings</Text>
                      <Text style={styles.actionDetail}>Find by number, title or discipline</Text>
                    </View>
                    <Pressable style={styles.actionButton} onPress={() => setScreen('drawings')}><Text style={styles.actionButtonText}>Open</Text></Pressable>
                  </View>
                  {dashboard.revisionsAwaitingReview > 0 && (
                    <View style={styles.actionCard}>
                      <View style={[styles.actionIcon, styles.actionIconAmber]}><Text style={styles.actionIconText}>R</Text></View>
                      <View style={styles.actionCopy}>
                        <Text style={styles.actionTitle}>Revisions awaiting review</Text>
                        <Text style={styles.actionDetail}>{dashboard.revisionsAwaitingReview} item(s) need attention</Text>
                      </View>
                      <Pressable style={styles.actionButton} onPress={() => setScreen('activity')}><Text style={styles.actionButtonText}>View</Text></Pressable>
                    </View>
                  )}
                </>
              )}
            </ScrollView>
          )}

          {screen === 'drawings' && (
            <View style={styles.fullScreen}>
              <View style={styles.pageHeadingCompact}>
                <Text style={styles.eyebrow}>PROJECT REGISTER</Text>
                <Text style={styles.pageTitle}>Drawings</Text>
              </View>
              <View style={styles.searchBox}>
                <Text style={styles.searchIcon}>⌕</Text>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search number or title"
                  placeholderTextColor="#98a2b3"
                  style={styles.searchInput}
                  autoCapitalize="none"
                  returnKeyType="search"
                />
                {query.length > 0 && (
                  <Pressable style={styles.clearSearch} onPress={() => setQuery('')}><Text style={styles.clearSearchText}>×</Text></Pressable>
                )}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {['All', 'A', 'S', 'M', 'E'].map((value) => (
                  <FilterChip key={value} label={value === 'All' ? 'All disciplines' : value} active={discipline === value} onPress={() => setDiscipline(value)} />
                ))}
              </ScrollView>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {['All', 'GFC', 'ForReview', 'ForApproval', 'Pending'].map((value) => (
                  <FilterChip
                    key={value}
                    label={value === 'All' ? 'All statuses' : value === 'Pending' ? 'Newer pending' : formatStatus(value)}
                    active={statusFilter === value}
                    onPress={() => setStatusFilter(value)}
                  />
                ))}
              </ScrollView>
              <ScrollView
                contentContainerStyle={styles.drawingList}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} />}
              >
                {loading ? (
                  <LoadingState label="Searching drawings…" />
                ) : filteredDrawings.length === 0 ? (
                  <View style={styles.emptyState}>
                    <Text style={styles.emptyTitle}>No drawings found</Text>
                    <Text style={styles.emptyCopy}>Change the search or clear the filters.</Text>
                  </View>
                ) : filteredDrawings.map((drawing) => (
                  <Pressable key={drawing.drawingId} style={styles.drawingCard} onPress={() => void openDrawing(drawing)}>
                    <View style={styles.drawingIcon}><Text style={styles.drawingIconText}>{drawing.discipline ?? 'D'}</Text></View>
                    <View style={styles.drawingCopy}>
                      <Text style={styles.drawingNumber}>{drawing.drawingNumber}</Text>
                      <Text style={styles.drawingTitle} numberOfLines={2}>{drawing.title}</Text>
                      <Text style={styles.drawingMeta}>
                        {[drawing.discipline ? `${drawing.discipline} discipline` : null, drawing.building, drawing.block].filter(Boolean).join(' · ') || 'Project drawing'}
                      </Text>
                      <View style={styles.drawingStatusRow}>
                        {drawing.currentRevision ? (
                          <View style={[styles.statusPill, statusStyle(drawing.currentRevision.status)]}>
                            <Text style={styles.statusPillText}>{formatStatus(drawing.currentRevision.status)}</Text>
                          </View>
                        ) : (
                          <View style={[styles.statusPill, styles.statusDraft]}><Text style={styles.statusPillText}>DRAFT</Text></View>
                        )}
                        {drawing.hasNewerRevisionPending && (
                          <View style={styles.pendingPill}><Text style={styles.pendingPillText}>NEWER REVISION PENDING</Text></View>
                        )}
                      </View>
                    </View>
                    <View style={styles.revisionBox}>
                      <Text style={styles.revisionLabel}>REV</Text>
                      <Text style={styles.revisionCode}>{drawing.currentRevision?.revisionCode ?? '—'}</Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}

          {screen === 'drawing-detail' && selectedDrawing && (
            <ScrollView
              contentContainerStyle={styles.detailContent}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void openDrawing(selectedDrawing)} tintColor={colors.blue} />}
            >
              <View style={styles.detailHeading}>
                <Text style={styles.eyebrow}>{selectedDrawing.drawingNumber}</Text>
                <Text style={styles.detailTitle}>{selectedDrawing.title}</Text>
              </View>

              {selectedDrawing.hasNewerRevisionPending && (
                <View style={styles.pendingBanner}>
                  <Text style={styles.pendingBannerTitle}>NEWER REVISION PENDING</Text>
                  <Text style={styles.pendingBannerCopy}>Use the current released revision until the pending change is approved.</Text>
                </View>
              )}

              {loading ? (
                <LoadingState label="Loading drawing details…" />
              ) : (
                <>
                  <View style={styles.detailCard}>
                    <Text style={styles.detailCardTitle}>Current revision</Text>
                    <View style={styles.currentRevisionRow}>
                      <View>
                        <Text style={styles.detailRevisionCode}>{selectedDrawing.currentRevision?.revisionCode ?? 'NO REVISION'}</Text>
                        <Text style={styles.detailRevisionStatus}>{formatStatus(selectedDrawing.currentRevision?.status)}</Text>
                      </View>
                      {selectedDrawing.currentRevision && (
                        <View style={[styles.statusPill, statusStyle(selectedDrawing.currentRevision.status)]}>
                          <Text style={styles.statusPillText}>{formatStatus(selectedDrawing.currentRevision.status)}</Text>
                        </View>
                      )}
                    </View>
                  </View>

                  <View style={styles.detailCard}>
                    <Text style={styles.detailCardTitle}>Drawing metadata</Text>
                    <MetadataRow label="Discipline" value={selectedDrawing.discipline} />
                    <MetadataRow label="Building" value={selectedDrawing.building} />
                    <MetadataRow label="Block" value={selectedDrawing.block} />
                    <MetadataRow label="Zone" value={selectedDrawing.zone} />
                    <MetadataRow label="Package" value={selectedDrawing.package} />
                    <MetadataRow label="Scale" value={selectedDrawing.scale} />
                    <MetadataRow label="Sheet size" value={selectedDrawing.sheetSize} />
                  </View>

                  {levels.length > 0 && (
                    <View style={styles.detailCard}>
                      <Text style={styles.detailCardTitle}>Levels</Text>
                      {levels.map((level) => (
                        <MetadataRow key={level.levelCode} label={level.levelCode} value={level.levelName} />
                      ))}
                    </View>
                  )}

                  <View style={styles.detailCard}>
                    <View style={styles.detailCardHeader}>
                      <Text style={styles.detailCardTitle}>Revision history</Text>
                      <Text style={styles.countText}>{revisions.length}</Text>
                    </View>
                    {revisions.map((revision) => (
                      <View key={revision.revisionId} style={styles.revisionRow}>
                        <View style={[styles.timelineDot, revision.isCurrent && styles.timelineDotCurrent]} />
                        <View style={styles.revisionRowCopy}>
                          <Text style={styles.revisionRowTitle}>{revision.revisionCode}</Text>
                          <Text style={styles.revisionRowStatus}>{formatStatus(revision.status)}</Text>
                          {revision.changeDescription ? (
                            <Text style={styles.revisionRowNote} numberOfLines={2}>{revision.changeDescription}</Text>
                          ) : null}
                        </View>
                        {revision.isCurrent && <Text style={styles.currentText}>CURRENT</Text>}
                      </View>
                    ))}
                  </View>

                  {history.length > 0 && (
                    <View style={styles.detailCard}>
                      <Text style={styles.detailCardTitle}>Workflow history</Text>
                      {history.map((item, index) => (
                        <View key={`${item.action}-${index}`} style={styles.historyRow}>
                          <Text style={styles.historyAction}>{item.action.replace(/([A-Z])/g, ' $1').trim()}</Text>
                          <Text style={styles.historyStatus}>{formatStatus(item.toStatus)}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              )}
            </ScrollView>
          )}

          {screen === 'activity' && (
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => {
                if (projectId) {
                  setRefreshing(true);
                  await loadDashboard(projectId);
                  setRefreshing(false);
                }
              }} tintColor={colors.blue} />}
            >
              <View style={styles.pageHeading}>
                <Text style={styles.eyebrow}>PROJECT ACTIVITY</Text>
                <Text style={styles.pageTitle}>Activity</Text>
              </View>
              {dashboard ? (
                <>
                  {dashboard.revisionsAwaitingReview > 0 && (
                    <View style={styles.activityCard}>
                      <View style={[styles.activityIcon, styles.actionIconAmber]}><Text style={styles.actionIconText}>R</Text></View>
                      <View style={styles.activityCopy}>
                        <Text style={styles.activityTitle}>Revision review requested</Text>
                        <Text style={styles.activityDetail}>{dashboard.revisionsAwaitingReview} revision(s) are awaiting review</Text>
                      </View>
                    </View>
                  )}
                  {dashboard.revisionsAwaitingApproval > 0 && (
                    <View style={styles.activityCard}>
                      <View style={styles.activityIcon}><Text style={styles.actionIconText}>A</Text></View>
                      <View style={styles.activityCopy}>
                        <Text style={styles.activityTitle}>Approval required</Text>
                        <Text style={styles.activityDetail}>{dashboard.revisionsAwaitingApproval} revision(s) are awaiting approval</Text>
                      </View>
                    </View>
                  )}
                  {dashboard.revisionsAwaitingReview === 0 && dashboard.revisionsAwaitingApproval === 0 && (
                    <View style={styles.emptyState}>
                      <Text style={styles.emptyTitle}>No new activity</Text>
                      <Text style={styles.emptyCopy}>Project workflow updates will appear here.</Text>
                    </View>
                  )}
                </>
              ) : (
                <LoadingState label="Loading activity…" />
              )}
            </ScrollView>
          )}

          {screen === 'profile' && (
            <ScrollView contentContainerStyle={styles.scrollContent}>
              <View style={styles.pageHeading}>
                <Text style={styles.eyebrow}>ACCOUNT</Text>
                <Text style={styles.pageTitle}>Profile</Text>
              </View>
              <View style={styles.profileCard}>
                <View style={styles.profileAvatar}><Text style={styles.profileAvatarText}>{getInitials(user?.displayName)}</Text></View>
                <Text style={styles.profileName}>{user?.displayName ?? 'DrawingHub User'}</Text>
                <Text style={styles.profileEmail}>{user?.email ?? ''}</Text>
              </View>
              <View style={styles.detailCard}>
                <Text style={styles.detailCardTitle}>Current project</Text>
                <MetadataRow label="Name" value={currentProject?.name} />
                <MetadataRow label="Code" value={currentProject?.projectCode} />
              </View>
              <Pressable style={styles.signOutButton} onPress={() => void signOut()}>
                <Text style={styles.signOutText}>Sign out</Text>
              </Pressable>
            </ScrollView>
          )}
        </View>
      )}

      {screen !== 'drawing-detail' && screen !== 'projects' && (
        <View style={styles.bottomTabs}>
          <TabButton label="Home" glyph="⌂" active={screen === 'home'} onPress={() => {
            setScreen('home');
            if (projectId) void loadDashboard(projectId);
          }} />
          <TabButton label="Drawings" glyph="▦" active={screen === 'drawings'} onPress={() => {
            setScreen('drawings');
            if (projectId) void loadDrawings(projectId);
          }} />
          <TabButton label="Activity" glyph="◷" active={screen === 'activity'} onPress={() => {
            setScreen('activity');
            if (projectId) void loadDashboard(projectId);
          }} />
          <TabButton label="Profile" glyph="●" active={screen === 'profile'} onPress={() => setScreen('profile')} />
        </View>
      )}
    </SafeAreaView>
  );
}

function getInitials(name?: string) {
  return (name ?? 'DH').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
}

function MetricCard({ label, value, detail, accent = false }: { label: string; value: number; detail: string; accent?: boolean }) {
  return (
    <View style={[styles.metricCard, accent && styles.metricCardAccent]}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{String(value).padStart(2, '0')}</Text>
      <Text style={styles.metricDetail}>{detail}</Text>
    </View>
  );
}

function FilterChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.filterChip, active && styles.filterChipActive]} onPress={onPress}>
      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function MetadataRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={styles.metadataRow}>
      <Text style={styles.metadataLabel}>{label}</Text>
      <Text style={styles.metadataValue}>{value ?? '—'}</Text>
    </View>
  );
}

function TabButton({ label, glyph, active, onPress }: { label: string; glyph: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.tabButton} onPress={onPress}>
      <Text style={[styles.tabGlyph, active && styles.tabGlyphActive]}>{glyph}</Text>
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
    </Pressable>
  );
}

function SignInScreen({ onBack, onSuccess }: { onBack: () => void; onSuccess: (user: SignedInUser) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await login(email.trim(), password);
      onSuccess(result.user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.signInContainer} keyboardShouldPersistTaps="handled">
        <View style={styles.signInHeader}>
          <Pressable style={styles.signInBack} onPress={onBack}><Text style={styles.signInBackText}>‹</Text></Pressable>
          <Brand compact />
        </View>
        <View style={styles.signInCopy}>
          <Text style={styles.eyebrow}>SECURE ACCESS</Text>
          <Text style={styles.signInTitle}>Welcome back</Text>
          <Text style={styles.signInSubtitle}>Sign in to your project workspace.</Text>
        </View>
        {error ? <View style={styles.inlineError}><Text style={styles.inlineErrorText}>{error}</Text></View> : null}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Email address</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@company.com"
            placeholderTextColor="#98a2b3"
            style={styles.textField}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
        </View>
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Password</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Enter your password"
            placeholderTextColor="#98a2b3"
            style={styles.textField}
            secureTextEntry
            autoComplete="password"
          />
        </View>
        <Pressable style={[styles.primaryButton, submitting && styles.buttonDisabled]} onPress={() => void submit()} disabled={submitting}>
          {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Sign in</Text>}
        </Pressable>
        <Text style={styles.signInPolicy}>Project access is checked securely against the DrawingHub API.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 9,
    paddingBottom: 9,
  },
  brandMarkCompact: { width: 38, height: 38, borderRadius: 9, paddingHorizontal: 8, paddingBottom: 8 },
  brandBar: { width: 4, borderRadius: 3, backgroundColor: '#fff' },
  brandBarOne: { height: 13 },
  brandBarTwo: { height: 22 },
  brandBarThree: { height: 17 },
  brandText: { color: colors.ink, fontSize: 22, lineHeight: 24, fontWeight: '800', letterSpacing: -0.7 },
  brandTextCompact: { fontSize: 18, lineHeight: 20 },
  brandAccent: { color: colors.blue },
  brandPowered: { marginTop: 3, color: '#8993a7', fontSize: 8, fontWeight: '700', letterSpacing: 0.2 },
  welcome: { flex: 1, paddingHorizontal: 20, paddingBottom: 24, backgroundColor: '#f8fafc' },
  welcomeTop: { height: 76, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  healthDotRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  healthDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#20a77a' },
  healthText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  welcomeIllustration: { height: 260, justifyContent: 'center', alignItems: 'center' },
  sheetFrame: {
    width: '92%',
    height: 230,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#dde4ef',
    backgroundColor: '#fff',
    padding: 14,
    shadowColor: '#233252',
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 5,
  },
  sheetGrid: {
    height: 170,
    borderWidth: 1,
    borderColor: '#b8c5df',
    backgroundColor: '#f7f9fd',
    position: 'relative',
  },
  planLineA: { position: 'absolute', left: 18, right: 18, top: 44, height: 4, backgroundColor: '#3559c7' },
  planLineB: { position: 'absolute', left: 18, width: 4, top: 44, bottom: 18, backgroundColor: '#3559c7' },
  planRoom: {
    position: 'absolute',
    right: 28,
    bottom: 24,
    width: 92,
    height: 72,
    borderWidth: 4,
    borderColor: '#3559c7',
  },
  sheetTitle: { height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitleTop: { color: '#7b879e', fontSize: 8, fontWeight: '800', letterSpacing: 1 },
  sheetTitleCode: { marginTop: 3, color: colors.ink, fontSize: 11, fontWeight: '800' },
  sheetRevision: { color: colors.green, fontSize: 10, fontWeight: '900' },
  welcomeCopy: { marginTop: 4 },
  eyebrow: { color: colors.blue, fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  welcomeTitle: { marginTop: 10, color: colors.navy, fontSize: 38, lineHeight: 42, letterSpacing: -1.8, fontWeight: '800' },
  welcomeDescription: { marginTop: 12, color: '#69758a', fontSize: 15, lineHeight: 23 },
  welcomeActions: { marginTop: 'auto', paddingTop: 18 },
  primaryButton: {
    minHeight: 52,
    borderRadius: 10,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  buttonDisabled: { opacity: 0.65 },
  signInContainer: { paddingHorizontal: 20, paddingBottom: 28, minHeight: '100%', backgroundColor: '#fff' },
  signInHeader: { height: 82, flexDirection: 'row', alignItems: 'center' },
  signInBack: { width: 38, height: 38, marginRight: 8, borderRadius: 9, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  signInBackText: { color: colors.ink, fontSize: 30, lineHeight: 32, marginTop: -3 },
  signInCopy: { marginTop: 28, marginBottom: 24 },
  signInTitle: { marginTop: 8, color: colors.navy, fontSize: 36, lineHeight: 40, letterSpacing: -1.5, fontWeight: '800' },
  signInSubtitle: { marginTop: 8, color: colors.muted, fontSize: 15, lineHeight: 22 },
  inlineError: { marginBottom: 16, borderRadius: 9, borderWidth: 1, borderColor: '#f1c8cb', backgroundColor: '#fff1f1', padding: 12 },
  inlineErrorText: { color: '#9f3f46', fontSize: 13, lineHeight: 18 },
  fieldGroup: { marginBottom: 16 },
  fieldLabel: { marginBottom: 7, color: '#4a556b', fontSize: 12, fontWeight: '800' },
  textField: {
    height: 50,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#dde3ec',
    backgroundColor: '#fff',
    paddingHorizontal: 13,
    color: colors.ink,
    fontSize: 16,
  },
  signInPolicy: { marginTop: 18, color: '#929bab', fontSize: 11, lineHeight: 17, textAlign: 'center' },
  appHeader: {
    height: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: '#fff',
  },
  projectPicker: {
    width: 178,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 7,
  },
  projectIcon: { width: 32, height: 32, borderRadius: 7, backgroundColor: '#edf2ff', alignItems: 'center', justifyContent: 'center' },
  projectIconText: { color: colors.blue, fontSize: 11, fontWeight: '900' },
  projectPickerCopy: { flex: 1, marginLeft: 7 },
  projectPickerLabel: { color: '#929bab', fontSize: 7, fontWeight: '900', letterSpacing: 0.8 },
  projectPickerName: { marginTop: 2, color: colors.ink, fontSize: 10, fontWeight: '800' },
  projectChevron: { color: '#929bab', fontSize: 14, marginRight: 2 },
  backButton: { width: 38, height: 38, borderRadius: 9, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  backButtonText: { color: colors.ink, fontSize: 30, lineHeight: 32, marginTop: -3 },
  appBody: { flex: 1 },
  scrollContent: { paddingHorizontal: 14, paddingTop: 18, paddingBottom: 24 },
  fullScreen: { flex: 1 },
  networkWrap: { flex: 1, padding: 14 },
  pageHeading: { marginBottom: 18 },
  pageHeadingCompact: { paddingHorizontal: 14, paddingTop: 16, paddingBottom: 10 },
  pageTitle: { marginTop: 6, color: colors.navy, fontSize: 28, lineHeight: 32, letterSpacing: -1.2, fontWeight: '800' },
  pageSubtitle: { marginTop: 5, color: colors.muted, fontSize: 13 },
  centerState: { minHeight: 180, alignItems: 'center', justifyContent: 'center' },
  centerCopy: { marginTop: 10, color: '#929bab', fontSize: 12 },
  errorState: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    alignItems: 'center',
    padding: 24,
  },
  errorTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  errorCopy: { marginTop: 7, color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  secondaryButton: { marginTop: 16, height: 42, borderRadius: 9, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  secondaryButtonText: { color: colors.blue, fontSize: 12, fontWeight: '800' },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metricCard: {
    width: '48.5%',
    minHeight: 112,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    padding: 14,
  },
  metricCardAccent: { borderLeftWidth: 3, borderLeftColor: colors.green },
  metricLabel: { color: '#7d8799', fontSize: 11, fontWeight: '700' },
  metricValue: { marginTop: 7, color: colors.navy, fontSize: 28, lineHeight: 32, fontWeight: '800' },
  metricDetail: { marginTop: 3, color: '#9aa2b1', fontSize: 9 },
  sectionHeader: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  linkText: { color: colors.blue, fontSize: 12, fontWeight: '800' },
  actionCard: {
    minHeight: 82,
    marginBottom: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e9edf4',
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
  },
  actionIcon: { width: 38, height: 38, borderRadius: 9, backgroundColor: '#edf2ff', alignItems: 'center', justifyContent: 'center' },
  actionIconAmber: { backgroundColor: '#fff4dc' },
  actionIconText: { color: colors.blue, fontSize: 11, fontWeight: '900' },
  actionCopy: { flex: 1, marginHorizontal: 10 },
  actionTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  actionDetail: { marginTop: 4, color: '#929bab', fontSize: 10 },
  actionButton: { height: 34, minWidth: 52, borderRadius: 8, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  actionButtonText: { color: colors.blue, fontSize: 10, fontWeight: '800' },
  projectCard: {
    minHeight: 112,
    marginBottom: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
  },
  projectCardSelected: { borderColor: '#b7c6ed', backgroundColor: '#fbfcff' },
  projectCardIcon: { width: 46, height: 46, borderRadius: 10, backgroundColor: '#edf2ff', alignItems: 'center', justifyContent: 'center' },
  projectCardIconText: { color: colors.blue, fontSize: 12, fontWeight: '900' },
  projectCardCopy: { flex: 1, marginHorizontal: 12 },
  projectCardCode: { color: '#929bab', fontSize: 9, fontWeight: '800' },
  projectCardName: { marginTop: 3, color: colors.ink, fontSize: 14, fontWeight: '800' },
  projectCardDescription: { marginTop: 5, color: colors.muted, fontSize: 11, lineHeight: 16 },
  rowArrow: { color: colors.blue, fontSize: 24, lineHeight: 28 },
  searchBox: {
    height: 48,
    marginHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  searchIcon: { width: 20, color: '#929bab', fontSize: 18 },
  searchInput: { flex: 1, height: 46, color: colors.ink, fontSize: 16 },
  clearSearch: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#eff3fb', alignItems: 'center', justifyContent: 'center' },
  clearSearchText: { color: '#607089', fontSize: 18, lineHeight: 20 },
  filterRow: { gap: 6, paddingHorizontal: 14, paddingTop: 8 },
  filterChip: { height: 32, maxWidth: 150, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 11 },
  filterChipActive: { borderColor: '#3559c7', backgroundColor: '#edf2ff' },
  filterChipText: { color: '#69758a', fontSize: 10, fontWeight: '800' },
  filterChipTextActive: { color: colors.blue },
  drawingList: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 20 },
  drawingCard: {
    minHeight: 118,
    marginBottom: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    flexDirection: 'row',
    padding: 10,
  },
  drawingIcon: { width: 38, height: 38, borderRadius: 9, backgroundColor: '#edf2ff', alignItems: 'center', justifyContent: 'center' },
  drawingIconText: { color: colors.blue, fontSize: 10, fontWeight: '900' },
  drawingCopy: { flex: 1, minWidth: 0, marginLeft: 9 },
  drawingNumber: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  drawingTitle: { marginTop: 3, color: '#4d5870', fontSize: 11, lineHeight: 15 },
  drawingMeta: { marginTop: 5, color: '#929bab', fontSize: 9 },
  drawingStatusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 8 },
  revisionBox: { width: 44, alignItems: 'flex-end', paddingLeft: 6 },
  revisionLabel: { color: '#929bab', fontSize: 7, fontWeight: '900' },
  revisionCode: { marginTop: 4, color: colors.ink, fontSize: 11, fontWeight: '900' },
  statusPill: { height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  statusPillText: { fontSize: 7, fontWeight: '900', letterSpacing: 0.3 },
  statusGfc: { backgroundColor: '#e7f6ef' },
  statusReview: { backgroundColor: '#fff4dc' },
  statusApproval: { backgroundColor: '#f1ecff' },
  statusRejected: { backgroundColor: '#feecec' },
  statusDraft: { backgroundColor: '#edf1f7' },
  pendingPill: { height: 24, borderRadius: 12, backgroundColor: '#fff0e7', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 },
  pendingPillText: { color: '#9a5030', fontSize: 7, fontWeight: '900' },
  emptyState: { minHeight: 220, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  emptyCopy: { marginTop: 7, color: colors.muted, fontSize: 12, textAlign: 'center' },
  detailContent: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 30 },
  detailHeading: { marginBottom: 14 },
  detailTitle: { marginTop: 6, color: colors.navy, fontSize: 24, lineHeight: 29, letterSpacing: -0.8, fontWeight: '800' },
  pendingBanner: { marginBottom: 10, borderRadius: 10, borderWidth: 1, borderColor: '#f0d1bd', backgroundColor: '#fff6ed', padding: 12 },
  pendingBannerTitle: { color: '#9a5030', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  pendingBannerCopy: { marginTop: 5, color: '#7d6a5e', fontSize: 11, lineHeight: 16 },
  detailCard: { marginBottom: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', padding: 14 },
  detailCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  detailCardTitle: { marginBottom: 8, color: colors.ink, fontSize: 14, fontWeight: '800' },
  countText: { minWidth: 24, height: 24, borderRadius: 12, backgroundColor: '#edf2ff', color: colors.blue, textAlign: 'center', textAlignVertical: 'center', fontSize: 10, fontWeight: '900' },
  currentRevisionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  detailRevisionCode: { color: colors.ink, fontSize: 18, fontWeight: '900' },
  detailRevisionStatus: { marginTop: 4, color: colors.muted, fontSize: 10, fontWeight: '800' },
  metadataRow: { minHeight: 42, borderTopWidth: 1, borderTopColor: '#edf0f5', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  metadataLabel: { color: '#929bab', fontSize: 11 },
  metadataValue: { flexShrink: 1, color: colors.ink, fontSize: 11, fontWeight: '800', textAlign: 'right' },
  revisionRow: { minHeight: 70, borderTopWidth: 1, borderTopColor: '#edf0f5', flexDirection: 'row', alignItems: 'center' },
  timelineDot: { width: 10, height: 10, borderRadius: 5, marginRight: 10, backgroundColor: '#dfe5f0' },
  timelineDotCurrent: { backgroundColor: colors.blue },
  revisionRowCopy: { flex: 1 },
  revisionRowTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  revisionRowStatus: { marginTop: 3, color: colors.muted, fontSize: 9, fontWeight: '800' },
  revisionRowNote: { marginTop: 4, color: '#929bab', fontSize: 9, lineHeight: 13 },
  currentText: { color: colors.green, fontSize: 8, fontWeight: '900' },
  historyRow: { minHeight: 48, borderTopWidth: 1, borderTopColor: '#edf0f5', justifyContent: 'center' },
  historyAction: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  historyStatus: { marginTop: 3, color: colors.muted, fontSize: 9 },
  activityCard: { minHeight: 76, marginBottom: 8, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', padding: 10 },
  activityIcon: { width: 38, height: 38, borderRadius: 9, backgroundColor: '#edf2ff', alignItems: 'center', justifyContent: 'center' },
  activityCopy: { flex: 1, marginLeft: 10 },
  activityTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  activityDetail: { marginTop: 4, color: colors.muted, fontSize: 10 },
  profileCard: { height: 170, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  profileAvatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  profileAvatarText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  profileName: { marginTop: 10, color: colors.ink, fontSize: 16, fontWeight: '800' },
  profileEmail: { marginTop: 4, color: colors.muted, fontSize: 11 },
  signOutButton: { height: 48, marginTop: 8, borderRadius: 9, borderWidth: 1, borderColor: '#ecc9c9', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  signOutText: { color: '#b64e4b', fontSize: 13, fontWeight: '800' },
  bottomTabs: {
    height: 68,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: '#fff',
    flexDirection: 'row',
    paddingHorizontal: 6,
  },
  tabButton: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabGlyph: { color: '#929bab', fontSize: 17, lineHeight: 20 },
  tabGlyphActive: { color: colors.blue },
  tabLabel: { marginTop: 3, color: '#929bab', fontSize: 9, fontWeight: '700' },
  tabLabelActive: { color: colors.blue },
});
