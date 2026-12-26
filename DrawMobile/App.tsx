import { useEffect, useMemo, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  clearSession,
  deleteProjectDrawing,
  downloadProjectDrawing,
  getCurrentProject,
  getProjectDashboard,
  getProjectDrawing,
  getProjectDrawingVersions,
  getProjectDrawings,
  getStoredSession,
  login,
  loginWithGoogle,
  logout,
  registerAccount,
  setupAccountProject,
  setStoredProject,
  updateProjectDrawingVersion,
  uploadProjectDrawing,
  type Dashboard,
  type Drawing,
  type DrawingVersion,
  type ProjectSummary,
  type SignedInUser,
} from './api';
import { GoogleSignInButton } from './GoogleSignInButton';
import * as DocumentPicker from 'expo-document-picker';
import {
  activeFilterCount,
  dateFieldLabels,
  emptyFilters,
  facetLabels,
  facetOptions,
  filterDrawings,
  type DateField,
  type DrawingFilters,
  type FacetKey,
} from './drawingSearch';

type Screen =
  | 'welcome'
  | 'sign-in'
  | 'register'
  | 'setup-project'
  | 'home'
  | 'drawings'
  | 'drawing-detail'
  | 'activity'
  | 'profile';

const colors = {
  navy: '#17285f',
  blue: '#0874ca',
  ink: '#17285f',
  muted: '#718096',
  line: '#e1e7f1',
  surface: '#ffffff',
  canvas: '#f5f7fb',
  green: '#168265',
  amber: '#a56c16',
  red: '#b64e4b',
};

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Image
      source={require('./assets/drawinghub-logo.jpeg')}
      style={[styles.brandLogo, compact && styles.brandLogoCompact]}
      resizeMode="contain"
      accessibilityLabel="DrawingHub — Powered by MAI Technologies"
    />
  );
}

function normalizeDrawingFileType(fileType?: string | null) {
  const normalized = fileType?.trim().replace(/^\./, '').toUpperCase();
  return normalized === 'PDF' || normalized === 'DWG' || normalized === 'DXF' ? normalized : 'FILE';
}

function totalDrawingFileSize(drawings: Drawing[]) {
  return drawings.reduce((total, drawing) => {
    const size = drawing.fileSize;
    return total + (typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : 0);
  }, 0);
}

function formatStorageSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** unitIndex;
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} ${units[unitIndex]}`;
}

function DrawingFileThumbnail({ fileType, compact = false }: { fileType?: string | null; compact?: boolean }) {
  const type = normalizeDrawingFileType(fileType);
  const accent = type === 'PDF' ? '#bd4545' : type === 'DXF' ? '#168265' : type === 'DWG' ? '#28639a' : '#66748b';
  const background = type === 'PDF' ? '#fff1ef' : type === 'DXF' ? '#e9f6f1' : type === 'DWG' ? '#eaf3fb' : '#eff2f6';

  return (
    <View style={[styles.fileThumbnail, compact && styles.fileThumbnailCompact, { backgroundColor: background, borderColor: `${accent}33` }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.fileThumbnailArt, { borderColor: `${accent}66` }]}>
        {type === 'PDF' ? (
          <View style={styles.fileThumbnailPdfLines}>
            <View style={[styles.fileThumbnailPdfLine, { backgroundColor: accent, width: 17 }]} />
            <View style={[styles.fileThumbnailPdfLine, { backgroundColor: accent, width: 13 }]} />
            <View style={[styles.fileThumbnailPdfLine, { backgroundColor: accent, width: 17 }]} />
            <View style={[styles.fileThumbnailPdfLine, { backgroundColor: accent, width: 10 }]} />
          </View>
        ) : (
          <View style={[styles.fileThumbnailPlan, { borderColor: `${accent}99` }]}>
            <View style={[styles.fileThumbnailPlanWall, styles.fileThumbnailPlanWallVertical, { backgroundColor: accent }]} />
            <View style={[styles.fileThumbnailPlanWall, styles.fileThumbnailPlanWallHorizontal, { backgroundColor: accent }]} />
          </View>
        )}
      </View>
      <Text style={[styles.fileThumbnailType, { color: accent }]}>{type}</Text>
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
  const { width: windowWidth } = useWindowDimensions();
  const cardWidth = windowWidth - 42;
  const [screen, setScreen] = useState<Screen>('welcome');
  const [user, setUser] = useState<SignedInUser | null>(null);
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [storageUsedBytes, setStorageUsedBytes] = useState(0);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [selectedDrawing, setSelectedDrawing] = useState<Drawing | null>(null);
  const [drawingVersions, setDrawingVersions] = useState<DrawingVersion[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editLevel, setEditLevel] = useState('');
  const [editTower, setEditTower] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editDrawingDate, setEditDrawingDate] = useState('');
  const [filters, setFilters] = useState<DrawingFilters>(emptyFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [detailOrigin, setDetailOrigin] = useState<Screen>('drawings');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const currentVersion = drawingVersions.find((version) => version.isCurrent) ?? null;
  const selectedVersion = drawingVersions.find((version) => version.drawingVersionId === selectedVersionId) ?? currentVersion;

  useEffect(() => {
    void getStoredSession().then(async (session) => {
      if (!session.user) return;
      const signedInUser = {
        ...session.user,
        projectId: session.user.projectId ?? session.projectId,
      };
      setUser(signedInUser);
      if (!signedInUser.projectId) {
        setScreen('setup-project');
        return;
      }
      setLoading(true);
      try {
        const current = await getCurrentProject();
        setProject(current);
        setProjectId(current.projectId);
        await setStoredProject(current.projectId);
        setScreen('home');
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Unable to reach DrawApi');
        setScreen('sign-in');
      } finally {
        setLoading(false);
      }
    });
  }, []);

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const [result, register] = await Promise.all([getProjectDashboard(), getProjectDrawings()]);
      setDrawings(register.items);
      setStorageUsedBytes(result.totalStorageBytes ?? totalDrawingFileSize(register.items));
      setDashboard({
        projectId: result.projectId,
        totalDrawings: result.totalDrawings,
        totalStorageBytes: result.totalStorageBytes,
        recentUploads: result.recentUploads,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Network unavailable');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId && (screen === 'home' || screen === 'activity')) {
      void loadDashboard();
    }
  }, [projectId, screen]);

  const loadDrawings = async () => {
    setLoading(true);
    setError('');
    try {
      setDrawings((await getProjectDrawings()).items);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Network unavailable');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId && screen === 'drawings') void loadDrawings();
  }, [projectId, screen]);

  const enterWorkspace = async (current: ProjectSummary) => {
    setProject(current);
    setProjectId(current.projectId);
    await setStoredProject(current.projectId);
    setScreen('home');
  };

  const openDrawing = async (drawing: Drawing, from: Screen = 'drawings') => {
    if (!projectId) return;
    setDetailOrigin(from);
    setSelectedDrawing(drawing);
    setScreen('drawing-detail');
    setLoading(true);
    setError('');
    try {
      const [detail, versions] = await Promise.all([
        getProjectDrawing(drawing.drawingId),
        getProjectDrawingVersions(drawing.drawingId),
      ]);
      setSelectedDrawing(detail);
      setDrawingVersions(versions.items);
      setSelectedVersionId(versions.items.find((version) => version.isCurrent)?.drawingVersionId ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Network unavailable');
    } finally {
      setLoading(false);
    }
  };

  const downloadDrawing = async () => {
    if (!selectedDrawing) return;
    try {
      const result = await downloadProjectDrawing(selectedDrawing.drawingId, selectedVersion?.drawingVersionId);
      await Linking.openURL(result.downloadUrl);
    } catch (reason) {
      Alert.alert('Download unavailable', reason instanceof Error ? reason.message : 'Unable to download drawing.');
    }
  };

  const deleteDrawing = () => {
    if (!selectedDrawing) return;
    Alert.alert(
      'Delete drawing',
      `Delete ${selectedDrawing.drawingNumber}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteProjectDrawing(selectedDrawing.drawingId);
              setDrawings((items) => items.filter((item) => item.drawingId !== selectedDrawing.drawingId));
              setSelectedDrawing(null);
              setScreen('drawings');
            } catch (reason) {
              Alert.alert('Delete failed', reason instanceof Error ? reason.message : 'Unable to delete drawing.');
            }
          },
        },
      ],
    );
  };

  const startEditing = () => {
    if (!selectedDrawing || !selectedVersion) return;
    setEditTitle(selectedVersion.title);
    setEditDescription(selectedVersion.description ?? '');
    setEditLevel(selectedVersion.level ?? '');
    setEditTower(selectedVersion.tower ?? '');
    setEditDrawingDate(selectedVersion.drawingDate ?? '');
    setEditing(true);
  };

  const saveDrawing = async (makeCurrent = false) => {
    if (!selectedDrawing || !selectedVersion) return;
    try {
      await updateProjectDrawingVersion(selectedDrawing.drawingId, selectedVersion.drawingVersionId, {
        title: editTitle,
        description: editDescription,
        level: editLevel,
        tower: editTower,
        drawingDate: editDrawingDate,
        isCurrent: makeCurrent,
      });
      await refreshDrawingVersions();
      setEditing(false);
      Alert.alert('Revision updated', 'Revision metadata was saved.');
    } catch (reason) {
      Alert.alert('Update failed', reason instanceof Error ? reason.message : 'Unable to update drawing.');
    }
  };

  const refreshDrawingVersions = async () => {
    if (!selectedDrawing) return [];
    const [detail, versions] = await Promise.all([
      getProjectDrawing(selectedDrawing.drawingId),
      getProjectDrawingVersions(selectedDrawing.drawingId),
    ]);
    setSelectedDrawing(detail);
    setDrawingVersions(versions.items);
    return versions.items;
  };

  const makeVersionCurrent = async (version: DrawingVersion) => {
    if (!selectedDrawing) return;
    try {
      await updateProjectDrawingVersion(selectedDrawing.drawingId, version.drawingVersionId, { isCurrent: true });
      setSelectedVersionId(version.drawingVersionId);
      await refreshDrawingVersions();
    } catch (reason) {
      Alert.alert('Update failed', reason instanceof Error ? reason.message : 'Unable to make this revision current.');
    }
  };

  const uploadDrawing = async (replaceVersionId?: string) => {
    if (!selectedDrawing) return;
    try {
      const picker = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/x-autocad', 'application/dxf', 'application/octet-stream'],
        copyToCacheDirectory: true,
      });
      if (picker.canceled || !picker.assets[0]) return;
      const asset = picker.assets[0];
      const extension = asset.name.split('.').pop()?.toLowerCase();
      if (!extension || !['dwg', 'dxf', 'pdf'].includes(extension)) {
        Alert.alert('Unsupported file', 'Select a DWG, DXF or PDF drawing.');
        return;
      }
      const result = await uploadProjectDrawing(selectedDrawing.drawingId, asset.name, asset.uri, replaceVersionId);
      const versions = await refreshDrawingVersions();
      const uploadedVersion = versions.find((version) => version.revision === result.revision);
      if (uploadedVersion) setSelectedVersionId(uploadedVersion.drawingVersionId);
      Alert.alert('Upload complete', replaceVersionId ? `${asset.name} replaced the selected revision file.` : `${asset.name} was uploaded as a new revision.`);
    } catch (reason) {
      Alert.alert('Upload failed', reason instanceof Error ? reason.message : 'Unable to upload drawing.');
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    if (projectId && (screen === 'home' || screen === 'activity')) await loadDashboard();
    if (projectId && screen === 'drawings') await loadDrawings();
    setRefreshing(false);
  };

  const signOut = async () => {
    try {
      await logout();
    } catch {
      await clearSession();
    }
    setUser(null);
    setProject(null);
    setProjectId(null);
    setFilters(emptyFilters);
    setShowFilters(false);
    setDashboard(null);
    setStorageUsedBytes(0);
    setDrawings([]);
    setSelectedDrawing(null);
    setScreen('welcome');
  };

  const filteredDrawings = useMemo(() => filterDrawings(drawings, filters), [drawings, filters]);
  const recentDrawings = useMemo(() => drawings.slice(0, 4), [drawings]);
  const latestUpdates = useMemo(
    () => [...drawings].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
    [drawings],
  );

  if (screen === 'welcome') {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.welcome}>
          <View style={styles.welcomeTop}>
            <Brand />
            <Pressable
              style={styles.menuButton}
              onPress={() => setMenuOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityLabel="Toggle navigation"
              accessibilityState={{ expanded: menuOpen }}
            >
              <Text style={styles.menuButtonText}>{menuOpen ? '×' : '☰'}</Text>
            </Pressable>
            {menuOpen && (
              <View style={styles.menuPanel}>
                <Pressable style={styles.menuItem} onPress={() => { setMenuOpen(false); setScreen('sign-in'); }}>
                  <Text style={styles.menuItemText}>Sign in</Text>
                </Pressable>
                <Pressable style={[styles.menuItem, styles.menuItemPrimary]} onPress={() => { setMenuOpen(false); setScreen('register'); }}>
                  <Text style={[styles.menuItemText, styles.menuItemPrimaryText]}>Create account →</Text>
                </Pressable>
              </View>
            )}
          </View>
          <View style={[styles.heroCard, { minHeight: 300 }]}>
            <Image source={require('./assets/construction-half.png')} style={styles.siteBackdrop} resizeMode="cover" accessibilityLabel="Construction site with crane and scaffolding" />
            <View style={styles.welcomeCopy}>
              <View style={styles.livePill}>
                <View style={styles.healthDot} />
                <Text style={styles.livePillText}>Drawing register live</Text>
                <Text style={styles.betaTag}>Beta</Text>
              </View>
              <Text style={styles.welcomeTitle}>Find the right drawing.</Text>
              <Text style={styles.welcomeTitleAccent}>Keep work moving.</Text>
              <View style={styles.titleUnderline} />
              <Text style={styles.welcomeDescription}>
                Stop losing site time searching for the latest civil, plumbing or mechanical drawing. Keep project drawings, revisions and locations in one searchable register, so your team can find what it needs and get on with the work.
              </Text>
            </View>
          </View>
          <View style={styles.sampleCard}>
            <View style={styles.sampleHeader}>
              <Text style={styles.sampleHeaderTitle}>Sample drawing</Text>
              <Text style={styles.sampleHeaderFile}>Sample.dwg</Text>
            </View>
            <Image source={require('./assets/sample-drawing.png')} style={[styles.sampleImage, { height: Math.round(cardWidth * 340 / 716) }]} resizeMode="cover" accessibilityLabel="Sample.dwg mall floor plan" />
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (screen === 'sign-in') {
    return <SignInScreen onBack={() => setScreen('welcome')} onRegister={() => setScreen('register')} onSuccess={async (sessionUser) => {
      setUser(sessionUser);
      if (!sessionUser.projectId) {
        setProjectId(null);
        setProject(null);
        setScreen('setup-project');
        return;
      }
      setLoading(true);
      setError('');
      try {
        await enterWorkspace(await getCurrentProject());
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Unable to load project');
      } finally {
        setLoading(false);
      }
    }} />;
  }

  if (screen === 'register') {
    return <RegisterScreen onBack={() => setScreen('welcome')} onSignIn={() => setScreen('sign-in')} onSuccess={async (sessionUser) => {
      setUser(sessionUser);
      if (!sessionUser.projectId) {
        setScreen('setup-project');
        return;
      }
      setLoading(true);
      setError('');
      try {
        await enterWorkspace(await getCurrentProject());
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Unable to load project');
        setScreen('sign-in');
      } finally {
        setLoading(false);
      }
    }} />;
  }

  if (screen === 'setup-project' && user) {
    return <ProjectSetupScreen
      user={user}
      onSignOut={() => { void signOut(); }}
      onSuccess={async (projectUser) => {
        setUser(projectUser);
        setLoading(true);
        setError('');
        try {
          await enterWorkspace(await getCurrentProject());
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : 'Unable to load project');
        } finally {
          setLoading(false);
        }
      }}
    />;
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
          <Pressable style={styles.backButton} onPress={() => setScreen(detailOrigin)}>
            <Text style={styles.backButtonText}>‹</Text>
          </Pressable>
        ) : (
          <Brand compact />
        )}
        {screen !== 'drawing-detail' && (
          <View style={styles.projectPicker}>
            <View style={styles.projectIcon}><Text style={styles.projectIconText}>P</Text></View>
            <View style={styles.projectPickerCopy}>
              <Text style={styles.projectPickerLabel}>PROJECT</Text>
              <Text style={styles.projectPickerName} numberOfLines={1}>{project?.name ?? 'Project'}</Text>
            </View>
          </View>
        )}
      </View>

      {error && screen !== 'profile' ? (
        <View style={styles.networkWrap}>
          <ErrorState message={error} onRetry={() => {
            if (!projectId) return;
            if (screen === 'home' || screen === 'activity') void loadDashboard();
            if (screen === 'drawings') void loadDrawings();
          }} />
        </View>
      ) : (
        <View style={styles.appBody}>
          {screen === 'home' && (
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} />}
            >
              <View style={styles.pageHeading}>
                <Text style={[styles.pageTitle, styles.dashboardPageTitle]}>Welcome, {user?.displayName.split(/\s+/)[0] ?? 'there'}.</Text>
                <Text style={[styles.pageSubtitle, styles.dashboardPageSubtitle]} numberOfLines={1}>
                  Drawing and storage overview for your Project: {project?.name ?? 'your project'}.
                </Text>
              </View>
              {loading || !dashboard ? (
                <LoadingState label="Loading project overview…" />
              ) : (
                <>
                  <View style={styles.metricGrid}>
                    <MetricCard label="Drawings" value={dashboard.totalDrawings} detail="Registered" />
                    <MetricCard
                      label="Drawing storage"
                      value={formatStorageSize(storageUsedBytes)}
                      detail={`Your project has used ${formatStorageSize(storageUsedBytes)} to store drawings`}
                    />
                  </View>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Recent drawings</Text>
                    <Pressable onPress={() => setScreen('drawings')}><Text style={styles.linkText}>View register</Text></Pressable>
                  </View>
                  {recentDrawings.length === 0 ? (
                    <Text style={styles.emptyCopy}>No drawings have been registered yet.</Text>
                  ) : recentDrawings.map((drawing) => (
                    <Pressable
                      key={drawing.drawingId}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${drawing.drawingNumber}, ${drawing.title}, ${normalizeDrawingFileType(drawing.fileType)} file`}
                      style={({ pressed }) => [styles.actionCard, pressed && styles.actionCardPressed]}
                      onPress={() => void openDrawing(drawing, 'home')}
                    >
                      <DrawingFileThumbnail fileType={drawing.fileType} compact />
                      <View style={styles.actionCopy}>
                        <Text style={styles.actionTitle}>{drawing.drawingNumber}</Text>
                        <Text style={styles.actionDetail} numberOfLines={1}>{drawing.title}</Text>
                        <Text style={styles.actionDetail} numberOfLines={1}>{drawing.fileName ?? `${normalizeDrawingFileType(drawing.fileType)} drawing`}</Text>
                      </View>
                      <Text style={styles.actionDetail}>{drawing.revision ? `Rev ${drawing.revision}` : 'Record'}</Text>
                    </Pressable>
                  ))}
                  <Pressable style={styles.searchLauncher} onPress={() => setScreen('drawings')}>
                    <Text style={styles.searchIcon}>⌕</Text>
                    <Text style={styles.searchLauncherText}>Search drawings</Text>
                  </Pressable>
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
                  value={filters.query}
                  onChangeText={(query) => setFilters({ ...filters, query })}
                  placeholder="Search number, title, file or revision"
                  placeholderTextColor="#98a2b3"
                  style={styles.searchInput}
                  autoCapitalize="none"
                  returnKeyType="search"
                />
                {filters.query.length > 0 && (
                  <Pressable style={styles.clearSearch} onPress={() => setFilters({ ...filters, query: '' })}><Text style={styles.clearSearchText}>×</Text></Pressable>
                )}
              </View>
              <View style={styles.filterToggleRow}>
                <Pressable style={styles.filterToggle} onPress={() => setShowFilters((open) => !open)}>
                  <Text style={styles.filterToggleText}>
                    {showFilters ? 'Hide filters' : 'Advanced search'}{activeFilterCount(filters) ? ` · ${activeFilterCount(filters)}` : ''}
                  </Text>
                </Pressable>
                {(activeFilterCount(filters) > 0 || filters.query) && (
                  <Pressable onPress={() => setFilters(emptyFilters)}><Text style={styles.linkText}>Clear all</Text></Pressable>
                )}
                <Text style={styles.resultCount}>{filteredDrawings.length} of {drawings.length}</Text>
              </View>
              {showFilters && (
                <ScrollView style={styles.filterPanel} nestedScrollEnabled>
                  {(Object.keys(facetLabels) as FacetKey[]).map((key) => {
                    const options = facetOptions(drawings, key);
                    if (options.length === 0) return null;
                    return (
                      <View key={key} style={styles.filterGroup}>
                        <Text style={styles.filterGroupLabel}>{facetLabels[key]}</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRowInline}>
                          <FilterChip label="Any" active={!filters[key]} onPress={() => setFilters({ ...filters, [key]: '' })} />
                          {options.map((value) => (
                            <FilterChip key={value} label={value} active={filters[key] === value} onPress={() => setFilters({ ...filters, [key]: value })} />
                          ))}
                        </ScrollView>
                      </View>
                    );
                  })}
                  <View style={styles.filterGroup}>
                    <Text style={styles.filterGroupLabel}>Date range</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRowInline}>
                      {(Object.keys(dateFieldLabels) as DateField[]).map((value) => (
                        <FilterChip key={value} label={dateFieldLabels[value]} active={filters.dateField === value} onPress={() => setFilters({ ...filters, dateField: value })} />
                      ))}
                    </ScrollView>
                    <View style={styles.dateRow}>
                      <TextInput
                        value={filters.from}
                        onChangeText={(from) => setFilters({ ...filters, from })}
                        placeholder="From YYYY-MM-DD"
                        placeholderTextColor="#98a2b3"
                        style={styles.dateInput}
                        autoCapitalize="none"
                        maxLength={10}
                      />
                      <TextInput
                        value={filters.to}
                        onChangeText={(to) => setFilters({ ...filters, to })}
                        placeholder="To YYYY-MM-DD"
                        placeholderTextColor="#98a2b3"
                        style={styles.dateInput}
                        autoCapitalize="none"
                        maxLength={10}
                      />
                    </View>
                  </View>
                </ScrollView>
              )}
              <ScrollView
                contentContainerStyle={styles.drawingList}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} />}
              >
                {loading ? (
                  <LoadingState label="Searching drawings…" />
                ) : filteredDrawings.length === 0 ? (
                  <View style={styles.emptyState}>
                    <Text style={styles.emptyTitle}>No drawings found</Text>
                    <Text style={styles.emptyCopy}>{drawings.length === 0 ? 'No drawings have been registered yet.' : 'Change the search or clear the filters.'}</Text>
                  </View>
                ) : filteredDrawings.map((drawing) => (
                  <Pressable
                    key={drawing.drawingId}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${drawing.drawingNumber}, ${drawing.title}, ${normalizeDrawingFileType(drawing.fileType)} file`}
                    style={({ pressed }) => [styles.drawingCard, pressed && styles.drawingCardPressed]}
                    onPress={() => void openDrawing(drawing)}
                  >
                    <DrawingFileThumbnail fileType={drawing.fileType} />
                    <View style={styles.drawingCopy}>
                      <Text style={styles.drawingNumber}>{drawing.drawingNumber}</Text>
                      <Text style={styles.drawingTitle} numberOfLines={2}>{drawing.title}</Text>
                      <Text style={styles.drawingMeta}>
                        {[drawing.tower, drawing.level ?? drawing.floorLevel].filter(Boolean).join(' · ') || 'Project drawing'}
                      </Text>
                      {drawing.fileName ? <Text style={styles.drawingMeta} numberOfLines={1}>{drawing.fileName}</Text> : null}
                    </View>
                    <View style={styles.revisionBox}>
                      <Text style={styles.revisionLabel}>REV</Text>
                      <Text style={styles.revisionCode}>{drawing.revision ?? '—'}</Text>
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
                <Text style={styles.detailTitle}>{selectedVersion?.title ?? selectedDrawing.title}</Text>
              </View>

              <View style={styles.detailActions}>
                <Pressable style={styles.detailActionButton} onPress={() => void uploadDrawing()}><Text style={styles.detailActionText}>New revision</Text></Pressable>
                {selectedVersion && <Pressable style={styles.detailActionButton} onPress={() => void uploadDrawing(selectedVersion.drawingVersionId)}><Text style={styles.detailActionText}>Replace file</Text></Pressable>}
                <Pressable style={styles.detailActionButton} onPress={() => void downloadDrawing()}><Text style={styles.detailActionText}>Download selected</Text></Pressable>
                {selectedVersion && <Pressable style={styles.detailActionButton} onPress={startEditing}><Text style={styles.detailActionText}>Edit revision</Text></Pressable>}
                <Pressable style={[styles.detailActionButton, styles.detailActionDanger]} onPress={deleteDrawing}><Text style={styles.detailActionDangerText}>Delete</Text></Pressable>
              </View>

              {editing && (
                <View style={styles.editCard}>
                  <Text style={styles.detailCardTitle}>Edit {selectedVersion?.revision ?? 'revision'} metadata</Text>
                  <TextInput value={editTitle} onChangeText={setEditTitle} style={styles.editInput} placeholder="Title" />
                  <TextInput value={editDescription} onChangeText={setEditDescription} style={styles.editInput} placeholder="Description" />
                  <TextInput value={editLevel} onChangeText={setEditLevel} style={styles.editInput} placeholder="Level / floor" />
                  <TextInput value={editTower} onChangeText={setEditTower} style={styles.editInput} placeholder="Tower" />
                  <TextInput value={editDrawingDate} onChangeText={setEditDrawingDate} style={styles.editInput} placeholder="Drawing date (YYYY-MM-DD)" />
                  <View style={styles.editActions}>
                    <Pressable style={styles.secondaryButton} onPress={() => setEditing(false)}><Text style={styles.secondaryButtonText}>Cancel</Text></Pressable>
                    <Pressable style={styles.primaryButtonSmall} onPress={() => void saveDrawing()}><Text style={styles.primaryButtonText}>Save</Text></Pressable>
                    {!selectedVersion?.isCurrent && <Pressable style={styles.primaryButtonSmall} onPress={() => void saveDrawing(true)}><Text style={styles.primaryButtonText}>Save & current</Text></Pressable>}
                  </View>
                </View>
              )}

              {loading ? (
                <LoadingState label="Loading drawing details…" />
              ) : (
                <>
                  <View style={styles.detailCard}>
                    <Text style={styles.detailCardTitle}>Drawing revision</Text>
                    <View style={styles.currentRevisionRow}>
                      <View>
                        <Text style={styles.detailRevisionCode}>{selectedVersion?.revision ?? selectedDrawing.revision ?? 'NO REVISION'}</Text>
                        <Text style={styles.detailRevisionStatus}>{selectedVersion ? selectedVersion.isCurrent ? 'Current revision' : 'Historical revision' : 'Upload pending'} · {selectedVersion?.drawingDate ?? selectedDrawing.drawingDate ?? 'No drawing date'}</Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.detailCard}>
                    <View style={styles.detailCardHeader}><Text style={styles.detailCardTitle}>Revision history</Text><Text style={styles.countText}>{drawingVersions.length}</Text></View>
                    {drawingVersions.map((version) => (
                      <View key={version.drawingVersionId} style={styles.historyRow}>
                        <Pressable onPress={() => { setSelectedVersionId(version.drawingVersionId); setEditing(false); }} style={styles.historySelect}>
                          <Text style={styles.historyAction}>{version.revision} · {version.title}</Text>
                          <Text style={styles.historyStatus}>{version.isCurrent ? 'Current' : 'Select revision'} · {version.fileName ?? 'No file name'}</Text>
                        </Pressable>
                        {!version.isCurrent && <Pressable style={styles.historyCurrentButton} onPress={() => void makeVersionCurrent(version)}><Text style={styles.historyCurrentText}>Make current</Text></Pressable>}
                      </View>
                    ))}
                    {drawingVersions.length === 0 && <Text style={styles.historyStatus}>No uploaded revisions yet.</Text>}
                  </View>

                  <View style={styles.detailCard}>
                    <Text style={styles.detailCardTitle}>Drawing metadata</Text>
                    <MetadataRow label="Level / floor" value={selectedVersion?.level ?? selectedDrawing.level} />
                    <MetadataRow label="Tower" value={selectedVersion?.tower ?? selectedDrawing.tower} />
                    <MetadataRow label="Revision" value={selectedVersion?.revision ?? selectedDrawing.revision} />
                    <MetadataRow label="Drawing date" value={selectedVersion?.drawingDate ?? selectedDrawing.drawingDate} />
                    <MetadataRow label="File name" value={selectedVersion?.fileName ?? selectedDrawing.fileName} />
                    <MetadataRow label="File type" value={selectedVersion?.fileType ?? selectedDrawing.fileType} />
                  </View>

                </>
              )}
            </ScrollView>
          )}

          {screen === 'activity' && (
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} />}
            >
              <View style={styles.pageHeading}>
                <Text style={styles.eyebrow}>{project?.name?.toUpperCase() ?? 'PROJECT'}</Text>
                <Text style={styles.pageTitle}>Project activity</Text>
                <Text style={styles.pageSubtitle}>Latest update for each drawing, newest first. Open a drawing to see its current file and metadata.</Text>
              </View>
              {loading && !dashboard ? (
                <LoadingState label="Loading activity…" />
              ) : latestUpdates.length === 0 ? (
                <View style={styles.emptyState}>
                  <Text style={styles.emptyTitle}>No drawing updates yet</Text>
                  <Text style={styles.emptyCopy}>Drawing updates appear here once drawings are registered.</Text>
                </View>
              ) : latestUpdates.map((drawing) => (
                <Pressable
                  key={drawing.drawingId}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${drawing.drawingNumber}, ${drawing.title}, ${normalizeDrawingFileType(drawing.fileType)} file`}
                  style={({ pressed }) => [styles.activityCard, pressed && styles.activityCardPressed]}
                  onPress={() => void openDrawing(drawing, 'activity')}
                >
                  <DrawingFileThumbnail fileType={drawing.fileType} compact />
                  <View style={styles.activityCopy}>
                    <Text style={styles.activityTitle}>{drawing.drawingNumber} · {drawing.title}</Text>
                    <Text style={styles.activityDetail} numberOfLines={1}>{[drawing.revision && `Rev ${drawing.revision}`, drawing.fileName ?? `${normalizeDrawingFileType(drawing.fileType)} drawing`].filter(Boolean).join(' · ')}</Text>
                    <Text style={styles.activityDetail}>{drawing.updatedAt ? `Updated ${drawing.updatedAt.slice(0, 16).replace('T', ' ')} UTC` : 'Update time not recorded'}</Text>
                  </View>
                  <Text style={styles.rowArrow}>›</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}

          {screen === 'profile' && (
            <ScrollView contentContainerStyle={styles.scrollContent}>
              <View style={styles.pageHeading}>
                <Text style={styles.eyebrow}>{project?.name?.toUpperCase() ?? 'ACCOUNT'}</Text>
                <Text style={styles.pageTitle}>Project settings</Text>
                <Text style={styles.pageSubtitle}>These details are read-only. Contact your project administrator to correct them.</Text>
              </View>
              <View style={styles.detailCard}>
                <Text style={styles.detailCardTitle}>Current project</Text>
                <MetadataRow label="Name" value={project?.name} />
                <MetadataRow label="Code" value={project?.projectCode} />
                <MetadataRow label="City" value={project?.city || 'Not provided'} />
                <MetadataRow label="Description" value={project?.description || 'Not provided'} />
                <MetadataRow label="Status" value={project?.status} />
              </View>
              <View style={styles.detailCard}>
                <Text style={styles.detailCardTitle}>Signed-in account</Text>
                <MetadataRow label="Name" value={user?.displayName} />
                <MetadataRow label="Email" value={user?.email} />
              </View>
              <Pressable style={styles.signOutButton} onPress={() => void signOut()}>
                <Text style={styles.signOutText}>Sign out</Text>
              </Pressable>
            </ScrollView>
          )}
        </View>
      )}

      {screen !== 'drawing-detail' && (
        <View style={styles.bottomTabs}>
          <TabButton label="Home" glyph="⌂" active={screen === 'home'} onPress={() => setScreen('home')} />
          <TabButton label="Drawings" glyph="▦" active={screen === 'drawings'} onPress={() => setScreen('drawings')} />
          <TabButton label="Activity" glyph="◷" active={screen === 'activity'} onPress={() => setScreen('activity')} />
          <TabButton label="Settings" glyph="●" active={screen === 'profile'} onPress={() => setScreen('profile')} />
        </View>
      )}
    </SafeAreaView>
  );
}

function MetricCard({ label, value, detail, accent = false }: { label: string; value: number | string; detail: string; accent?: boolean }) {
  return (
    <View style={[styles.metricCard, accent && styles.metricCardAccent]}>
      <View style={styles.metricCardContent}>
        <View>
          <Text style={styles.metricLabel}>{label}</Text>
          <Text style={styles.metricValue}>{typeof value === 'number' ? String(value).padStart(2, '0') : value}</Text>
          <Text style={styles.metricDetail}>{detail}</Text>
        </View>
        {label === 'Drawing storage' && (
          <View style={styles.metricStorageIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={styles.metricStorageTop} />
            <View style={styles.metricStorageMiddle} />
          </View>
        )}
      </View>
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

function SignInScreen({ onBack, onRegister, onSuccess }: { onBack: () => void; onRegister: () => void; onSuccess: (user: SignedInUser) => void | Promise<void> }) {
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
      await onSuccess(result.user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const continueWithGoogle = async (idToken: string) => {
    setSubmitting(true);
    setError('');
    try {
      const result = await loginWithGoogle(idToken);
      await onSuccess(result.user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Google sign-in failed.');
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
        <Text style={styles.signInPolicy}>or continue with</Text>
        <GoogleSignInButton onCredential={(token) => void continueWithGoogle(token)} onError={setError} />
        <Pressable onPress={onRegister}>
          <Text style={styles.signInPolicy}>New to DrawingHub? <Text style={styles.linkText}>Create an account</Text></Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function RegisterScreen({ onBack, onSignIn, onSuccess }: { onBack: () => void; onSignIn: () => void; onSuccess: (user: SignedInUser) => void | Promise<void> }) {
  const [form, setForm] = useState({
    name: '', email: '', password: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fields: Array<{ key: keyof typeof form; label: string; placeholder: string; required?: boolean; secure?: boolean; keyboard?: 'email-address' }> = [
    { key: 'name', label: 'Your name *', placeholder: 'Full name', required: true },
    { key: 'email', label: 'Email address *', placeholder: 'you@company.com', required: true, keyboard: 'email-address' },
    { key: 'password', label: 'Password *', placeholder: 'Create a password', required: true, secure: true },
  ];

  const submit = async () => {
    if (fields.some((field) => field.required && !form[field.key].trim())) {
      setError('Complete all required fields.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSuccess(await registerAccount({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
      }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to register the project.');
    } finally {
      setSubmitting(false);
    }
  };

  const continueWithGoogle = async (idToken: string) => {
    setSubmitting(true);
    setError('');
    try {
      const result = await loginWithGoogle(idToken);
      await onSuccess(result.user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Google sign-up failed.');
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
          <Text style={styles.eyebrow}>CREATE ACCOUNT</Text>
          <Text style={styles.signInTitle}>Create your account</Text>
          <Text style={styles.signInSubtitle}>Create an account first, then set up your project.</Text>
        </View>
        {error ? <View style={styles.inlineError}><Text style={styles.inlineErrorText}>{error}</Text></View> : null}
        {fields.map((field) => (
          <View key={field.key} style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{field.label}</Text>
            <TextInput
              value={form[field.key]}
              onChangeText={(value) => setForm((current) => ({ ...current, [field.key]: value }))}
              placeholder={field.placeholder}
              placeholderTextColor="#98a2b3"
              style={styles.textField}
              keyboardType={field.keyboard}
              autoCapitalize={field.keyboard === 'email-address' || field.secure ? 'none' : 'words'}
              secureTextEntry={field.secure}
            />
          </View>
        ))}
        <Pressable style={[styles.primaryButton, submitting && styles.buttonDisabled]} onPress={() => void submit()} disabled={submitting}>
          {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Create account</Text>}
        </Pressable>
        <Text style={styles.signInPolicy}>or sign up with</Text>
        <GoogleSignInButton onCredential={(token) => void continueWithGoogle(token)} onError={setError} />
        <Pressable onPress={onSignIn}>
          <Text style={styles.signInPolicy}>Already registered? <Text style={styles.linkText}>Sign in</Text></Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function ProjectSetupScreen({
  user,
  onSignOut,
  onSuccess,
}: {
  user: SignedInUser;
  onSignOut: () => void;
  onSuccess: (user: SignedInUser) => void | Promise<void>;
}) {
  const [form, setForm] = useState({
    name: '',
    projectCode: '',
    city: '',
    contactPersonName: user.displayName,
    contactEmail: user.email,
    contactPhone: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!form.name.trim() || !form.contactPersonName.trim() || !form.contactEmail.trim()) {
      setError('Enter the project name, contact person and contact email.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await setupAccountProject({
        name: form.name.trim(),
        projectCode: form.projectCode.trim() || undefined,
        city: form.city.trim() || undefined,
        contactPersonName: form.contactPersonName.trim(),
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim() || undefined,
      });
      await onSuccess(result.user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to set up your project.');
    } finally {
      setSubmitting(false);
    }
  };

  const fields: Array<{ key: keyof typeof form; label: string; placeholder: string; required?: boolean; keyboard?: 'email-address' | 'phone-pad' }> = [
    { key: 'name', label: 'Project name *', placeholder: 'e.g. DrawingHub Tower', required: true },
    { key: 'projectCode', label: 'Project code', placeholder: 'DH-001' },
    { key: 'city', label: 'City', placeholder: 'Pune' },
    { key: 'contactPersonName', label: 'Contact person *', placeholder: 'Full name', required: true },
    { key: 'contactEmail', label: 'Contact email *', placeholder: 'you@company.com', required: true, keyboard: 'email-address' },
    { key: 'contactPhone', label: 'Mobile number', placeholder: '+91 98765 43210', keyboard: 'phone-pad' },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.signInContainer} keyboardShouldPersistTaps="handled">
        <View style={styles.signInHeader}>
          <Brand compact />
          <Pressable onPress={onSignOut}><Text style={styles.linkText}>Sign out</Text></Pressable>
        </View>
        <View style={styles.signInCopy}>
          <Text style={styles.eyebrow}>PROJECT SETUP</Text>
          <Text style={styles.signInTitle}>Please set up your project</Text>
          <Text style={styles.signInSubtitle}>Signed in as {user.email}. Add your project details to continue.</Text>
        </View>
        {error ? <View style={styles.inlineError}><Text style={styles.inlineErrorText}>{error}</Text></View> : null}
        {fields.map((field) => (
          <View key={field.key} style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{field.label}</Text>
            <TextInput
              value={form[field.key]}
              onChangeText={(value) => setForm((current) => ({ ...current, [field.key]: value }))}
              placeholder={field.placeholder}
              placeholderTextColor="#98a2b3"
              style={styles.textField}
              keyboardType={field.keyboard}
              autoCapitalize={field.keyboard === 'email-address' ? 'none' : 'words'}
            />
          </View>
        ))}
        <Pressable style={[styles.primaryButton, submitting && styles.buttonDisabled]} onPress={() => void submit()} disabled={submitting}>
          {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Create project workspace</Text>}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandLogo: { width: 210, height: 56 },
  brandLogoCompact: { width: 150, height: 40 },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.navy,
    borderWidth: 1,
    borderColor: '#0874ca',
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
  welcome: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 24, backgroundColor: '#f7fbff' },
  welcomeTop: { height: 76, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 10 },
  menuButton: { width: 42, height: 42, borderRadius: 9, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  menuButtonText: { color: colors.navy, fontSize: 22, lineHeight: 26 },
  menuPanel: { position: 'absolute', right: 0, top: 66, width: 220, padding: 8, gap: 6, borderRadius: 12, borderWidth: 1, borderColor: '#dde4ef', backgroundColor: '#fff', shadowColor: '#17285f', shadowOpacity: 0.16, shadowRadius: 20, elevation: 8 },
  menuItem: { height: 44, borderRadius: 8, borderWidth: 1, borderColor: '#dde4ef', alignItems: 'center', justifyContent: 'center' },
  menuItemText: { color: colors.navy, fontSize: 14, fontWeight: '800' },
  menuItemPrimary: { borderColor: colors.blue, backgroundColor: colors.blue },
  menuItemPrimaryText: { color: '#fff' },
  healthDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#20a77a' },
  heroCard: { marginTop: 6, borderRadius: 16, borderWidth: 1, borderColor: '#dde4ef', backgroundColor: '#dde7f8', overflow: 'hidden' },
  welcomeCopy: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 24 },
  livePill: { alignSelf: 'center', height: 30, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, borderRadius: 15, borderWidth: 1, borderColor: '#dde4ef', backgroundColor: '#fff' },
  livePillText: { color: '#566079', fontSize: 11, fontWeight: '800' },
  betaTag: { overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: '#edf2ff', color: '#3559c7', fontSize: 10, fontWeight: '800' },
  welcomeTitleAccent: { color: colors.blue, fontSize: 30, lineHeight: 34, letterSpacing: -1.2, fontWeight: '800', textAlign: 'center' },
  titleUnderline: { alignSelf: 'center', width: 190, height: 4, marginTop: 8, borderRadius: 2, backgroundColor: '#e8a43c' },
  siteBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%' },
  sampleCard: { marginTop: 16, borderRadius: 14, borderWidth: 1, borderColor: '#dde4ef', backgroundColor: '#fff', overflow: 'hidden' },
  sampleHeader: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  sampleHeaderTitle: { color: colors.navy, fontSize: 14, fontWeight: '800' },
  sampleHeaderFile: { color: colors.navy, fontSize: 11, fontWeight: '800' },
  sampleImage: { width: '100%', backgroundColor: '#000' },
  eyebrow: { color: colors.blue, fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  welcomeTitle: { marginTop: 14, color: '#141b34', fontSize: 30, lineHeight: 34, letterSpacing: -1.2, fontWeight: '800', textAlign: 'center' },
  welcomeDescription: { marginTop: 14, color: '#69758a', fontSize: 14, lineHeight: 21, textAlign: 'center' },
  primaryButton: {
    minHeight: 52,
    borderRadius: 10,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  primaryButtonSmall: {
    height: 42,
    borderRadius: 9,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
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
    borderBottomColor: '#0874ca',
    backgroundColor: '#17285f',
  },
  projectPicker: {
    flex: 1,
    marginLeft: 10,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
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
  dashboardPageTitle: { marginTop: 0, fontSize: 30, lineHeight: 36, letterSpacing: -0.8 },
  dashboardPageSubtitle: { marginTop: 4, fontSize: 14, lineHeight: 20, fontWeight: '500' },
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
  metricCardContent: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 },
  metricStorageIcon: { width: 34, height: 30, marginTop: 1, borderWidth: 1.8, borderColor: '#0874ca', borderRadius: 6, overflow: 'hidden', opacity: 0.85, justifyContent: 'space-evenly' },
  metricStorageTop: { height: 8, marginHorizontal: -1, borderWidth: 1.5, borderColor: '#0874ca', borderRadius: 17 },
  metricStorageMiddle: { height: 8, marginHorizontal: -1, borderWidth: 1.5, borderColor: '#0874ca', borderRadius: 17 },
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
  actionCardPressed: { opacity: 0.88, borderColor: '#b8c8ec', backgroundColor: '#f8faff' },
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
  filterToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 10 },
  filterToggle: { height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', justifyContent: 'center', paddingHorizontal: 12 },
  filterToggleText: { color: colors.blue, fontSize: 11, fontWeight: '800' },
  resultCount: { marginLeft: 'auto', color: '#929bab', fontSize: 11, fontWeight: '700' },
  filterPanel: { maxHeight: 280, marginTop: 8, marginHorizontal: 14, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff' },
  filterGroup: { marginBottom: 12 },
  filterGroupLabel: { marginBottom: 6, color: '#4a556b', fontSize: 11, fontWeight: '800' },
  filterRowInline: { gap: 6 },
  dateRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  dateInput: { flex: 1, height: 40, borderRadius: 8, borderWidth: 1, borderColor: '#dde3ec', paddingHorizontal: 10, color: colors.ink, fontSize: 13 },
  searchLauncher: { height: 48, marginTop: 4, borderRadius: 9, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
  searchLauncherText: { color: '#98a2b3', fontSize: 14 },
  filterRow: { gap: 6, paddingHorizontal: 14, paddingTop: 8 },
  filterChip: { height: 32, maxWidth: 150, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 11 },
  filterChipActive: { borderColor: '#3559c7', backgroundColor: '#edf2ff' },
  filterChipText: { color: '#69758a', fontSize: 10, fontWeight: '800' },
  filterChipTextActive: { color: colors.blue },
  drawingList: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 20 },
  drawingCard: {
    minHeight: 108,
    marginBottom: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e4e9f2',
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    shadowColor: '#233252',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 8,
    elevation: 1,
  },
  drawingCardPressed: { opacity: 0.88, borderColor: '#b8c8ec', backgroundColor: '#f8faff', transform: [{ scale: 0.99 }] },
  fileThumbnail: { width: 50, height: 60, flexShrink: 0, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  fileThumbnailCompact: { width: 46, height: 54, marginRight: 0 },
  fileThumbnailArt: { width: 30, height: 36, borderWidth: 1, borderRadius: 3, backgroundColor: '#fff', overflow: 'hidden', justifyContent: 'center' },
  fileThumbnailPdfLines: { gap: 4, paddingHorizontal: 4 },
  fileThumbnailPdfLine: { height: 2, borderRadius: 1, opacity: 0.55 },
  fileThumbnailPlan: { flex: 1, margin: 4, borderWidth: 1, backgroundColor: '#f8fbff', position: 'relative' },
  fileThumbnailPlanWall: { position: 'absolute', opacity: 0.62 },
  fileThumbnailPlanWallVertical: { width: 1, height: '100%', left: '46%' },
  fileThumbnailPlanWallHorizontal: { height: 1, width: '100%', top: '52%' },
  fileThumbnailType: { marginTop: 2, fontSize: 7, fontWeight: '900', letterSpacing: 0.5 },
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
  detailActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 10 },
  detailActionButton: {
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  detailActionText: { color: colors.blue, fontSize: 11, fontWeight: '800' },
  detailActionDanger: { borderColor: '#ecc9c9' },
  detailActionDangerText: { color: '#b64e4b', fontSize: 11, fontWeight: '800' },
  editCard: {
    marginBottom: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    padding: 14,
  },
  editInput: {
    height: 44,
    marginTop: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dde3ec',
    paddingHorizontal: 12,
    color: colors.ink,
    fontSize: 14,
  },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 },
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
  historyRow: { minHeight: 58, borderTopWidth: 1, borderTopColor: '#edf0f5', flexDirection: 'row', alignItems: 'center', gap: 8 },
  historySelect: { flex: 1, justifyContent: 'center', paddingVertical: 8 },
  historyAction: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  historyStatus: { marginTop: 3, color: colors.muted, fontSize: 9 },
  historyCurrentButton: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 7, backgroundColor: '#edf2ff' },
  historyCurrentText: { color: colors.blue, fontSize: 9, fontWeight: '900' },
  activityCard: { minHeight: 82, marginBottom: 9, borderRadius: 13, borderWidth: 1, borderColor: '#e4e9f2', backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', padding: 10, shadowColor: '#233252', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.045, shadowRadius: 8, elevation: 1 },
  activityCardPressed: { opacity: 0.88, borderColor: '#b8c8ec', backgroundColor: '#f8faff' },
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
