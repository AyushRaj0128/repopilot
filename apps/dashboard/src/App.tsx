import React, { useState, useEffect } from 'react';
import {
  Bot,
  GitPullRequest,
  CheckCircle2,
  AlertTriangle,
  Play,
  Pause,
  Send,
  RefreshCw,
  Sliders,
  Activity,
  Calendar,
  Layers,
  ExternalLink,
  ShieldAlert,
  Save,
  Check,
  AlertCircle
} from 'lucide-react';

interface Repo {
  repoId: number;
  fullName: string;
  paused: boolean;
  configSource: string;
  configError?: string;
  updatedAt: string;
  settings: any;
}

interface ActivityItem {
  _id: string;
  repoId: number;
  type: string;
  targetType: string;
  targetNumber?: number;
  detail: any;
  createdAt: string;
}

interface DigestItem {
  _id: string;
  repoId: number;
  frequency: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  content: any;
  createdAt: string;
}

interface QueueStats {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: boolean;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'repos' | 'settings' | 'activity' | 'digests' | 'health'>('repos');
  const [repos, setRepos] = useState<Repo[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<Repo | null>(null);
  const [activityLogs, setActivityLogs] = useState<ActivityItem[]>([]);
  const [digests, setDigests] = useState<DigestItem[]>([]);
  const [queueData, setQueueData] = useState<{ queues: Record<string, QueueStats>; lastWebhookReceivedAt?: string } | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Load Repositories
  const fetchRepos = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/repos');
      if (!res.ok) throw new Error('Failed to load repositories');
      const json = await res.json();
      setRepos(json.data || []);
      if (json.data && json.data.length > 0 && !selectedRepo) {
        setSelectedRepo(json.data[0]);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRepos();
  }, []);

  // Load Tab Data
  useEffect(() => {
    if (!selectedRepo && activeTab !== 'repos' && activeTab !== 'health') return;

    if (activeTab === 'activity' && selectedRepo) {
      fetch(`/api/repos/${selectedRepo.repoId}/activity`)
        .then((r) => r.json())
        .then((d) => setActivityLogs(d.data || []))
        .catch((e) => setError(e.message));
    } else if (activeTab === 'digests' && selectedRepo) {
      fetch(`/api/repos/${selectedRepo.repoId}/digests`)
        .then((r) => r.json())
        .then((d) => setDigests(d.data || []))
        .catch((e) => setError(e.message));
    } else if (activeTab === 'health') {
      fetch('/api/admin/queues')
        .then((r) => r.json())
        .then((d) => setQueueData(d))
        .catch((e) => setError(e.message));
    }
  }, [activeTab, selectedRepo]);

  // Toggle Pause/Resume
  const handleTogglePause = async () => {
    if (!selectedRepo) return;
    const action = selectedRepo.paused ? 'resume' : 'pause';
    try {
      const res = await fetch(`/api/repos/${selectedRepo.repoId}/${action}`, { method: 'POST' });
      if (res.ok) {
        const updated = { ...selectedRepo, paused: !selectedRepo.paused };
        setSelectedRepo(updated);
        setRepos(repos.map((r) => (r.repoId === updated.repoId ? updated : r)));
        setActionSuccess(`Repository automation ${updated.paused ? 'paused' : 'resumed'}`);
        setTimeout(() => setActionSuccess(null), 3000);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Send Test Digest
  const handleSendTestDigest = async () => {
    if (!selectedRepo) return;
    try {
      setActionSuccess('Generating test digest...');
      const res = await fetch(`/api/repos/${selectedRepo.repoId}/digests/test`, { method: 'POST' });
      const json = await res.json();
      if (res.ok) {
        setActionSuccess('Test digest generated and sent successfully!');
        // Refresh digest tab
        const dRes = await fetch(`/api/repos/${selectedRepo.repoId}/digests`);
        const dJson = await dRes.json();
        setDigests(dJson.data || []);
      } else {
        setError(json.error?.message || 'Failed to send test digest');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setTimeout(() => setActionSuccess(null), 4000);
    }
  };

  // Save Settings Form
  const handleSaveSettings = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedRepo) return;

    try {
      setLoading(true);
      const res = await fetch(`/api/repos/${selectedRepo.repoId}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(selectedRepo.settings)
      });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error?.message || 'Failed to save settings');
      }
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Top Navbar */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Bot className="w-6 h-6 text-white" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
                RepoPilot
              </span>
              <span className="text-xs px-2 py-0.5 ml-2 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                v1.0
              </span>
            </div>
          </div>

          {/* Repo Selector */}
          <div className="flex items-center space-x-4">
            {repos.length > 0 && (
              <div className="flex items-center space-x-2 bg-slate-800/80 border border-slate-700 rounded-lg px-3 py-1.5 text-sm">
                <span className="text-slate-400 text-xs">Repo:</span>
                <select
                  className="bg-transparent text-slate-100 font-medium focus:outline-none cursor-pointer"
                  value={selectedRepo?.repoId || ''}
                  onChange={(e) => {
                    const found = repos.find((r) => r.repoId === Number(e.target.value));
                    if (found) setSelectedRepo(found);
                  }}
                >
                  {repos.map((r) => (
                    <option key={r.repoId} value={r.repoId} className="bg-slate-900 text-slate-200">
                      {r.fullName}
                    </option>
                  ))}
                </select>
                {selectedRepo && (
                  <span
                    className={`inline-block w-2.5 h-2.5 rounded-full ${
                      selectedRepo.paused ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    title={selectedRepo.paused ? 'Automation Paused' : 'Automation Active'}
                  />
                )}
              </div>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 flex space-x-1 border-t border-slate-800/60 overflow-x-auto">
          {[
            { id: 'repos', label: 'Repositories', icon: Layers },
            { id: 'settings', label: 'Configuration', icon: Sliders },
            { id: 'activity', label: 'Activity Log', icon: Activity },
            { id: 'digests', label: 'Digests', icon: Calendar },
            { id: 'health', label: 'Queue & Health', icon: RefreshCw }
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center space-x-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'border-emerald-500 text-emerald-400 bg-emerald-500/5'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">
        {/* Alerts / Banners */}
        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-950/60 border border-red-800/80 flex items-center justify-between text-red-200">
            <div className="flex items-center space-x-3">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
              <span className="text-sm">{error}</span>
            </div>
            <button onClick={() => setError(null)} className="text-xs text-red-400 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {actionSuccess && (
          <div className="mb-6 p-4 rounded-xl bg-emerald-950/60 border border-emerald-800/80 flex items-center space-x-3 text-emerald-200">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span className="text-sm">{actionSuccess}</span>
          </div>
        )}

        {/* Tab 1: Repositories List */}
        {activeTab === 'repos' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-white">Installed Repositories</h2>
                <p className="text-sm text-slate-400">All repositories connected through the RepoPilot GitHub App.</p>
              </div>
              <button
                onClick={fetchRepos}
                className="flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sm"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {repos.length === 0 ? (
              <div className="p-12 text-center border border-dashed border-slate-800 rounded-2xl bg-slate-900/30">
                <Bot className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                <h3 className="text-lg font-semibold text-slate-300">No Repositories Found</h3>
                <p className="text-sm text-slate-500 max-w-md mx-auto mt-1 mb-4">
                  Install the RepoPilot GitHub App on your organization or user repositories to get started.
                </p>
                <a
                  href="https://github.com/apps/repopilot"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-medium text-sm text-white shadow"
                >
                  <span>Install GitHub App</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {repos.map((repo) => (
                  <div
                    key={repo.repoId}
                    className={`p-5 rounded-xl border transition-all ${
                      selectedRepo?.repoId === repo.repoId
                        ? 'border-emerald-500/80 bg-slate-900/90 shadow-lg shadow-emerald-950/20'
                        : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <h4 className="font-semibold text-white text-base hover:text-emerald-400 cursor-pointer" onClick={() => setSelectedRepo(repo)}>
                          {repo.fullName}
                        </h4>
                        <div className="flex items-center space-x-2 mt-2">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-medium ${
                              repo.paused
                                ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            }`}
                          >
                            {repo.paused ? 'Paused' : 'Active'}
                          </span>
                          <span className="text-xs text-slate-500">
                            Source: {repo.configSource === 'repo_yaml' ? '.github/repopilot.yml' : 'Dashboard'}
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          setSelectedRepo(repo);
                          setActiveTab('settings');
                        }}
                        className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200"
                        title="Configure repo"
                      >
                        <Sliders className="w-4 h-4" />
                      </button>
                    </div>

                    {repo.configError && (
                      <div className="mt-3 p-2 text-xs bg-red-950/40 border border-red-800/60 rounded text-red-300">
                        Config warning: {repo.configError}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Settings & Configuration */}
        {activeTab === 'settings' && selectedRepo && (
          <form onSubmit={handleSaveSettings} className="space-y-6 max-w-4xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-xl font-bold text-white">Repository Settings: {selectedRepo.fullName}</h2>
                <p className="text-sm text-slate-400">
                  Configure triage rules, PR quality checks, summaries, and digest schedules.
                </p>
              </div>

              <div className="flex items-center space-x-3">
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg border text-sm font-medium ${
                    selectedRepo.paused
                      ? 'bg-emerald-950/40 border-emerald-800 text-emerald-400 hover:bg-emerald-900/50'
                      : 'bg-amber-950/40 border-amber-800 text-amber-400 hover:bg-amber-900/50'
                  }`}
                >
                  {selectedRepo.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  <span>{selectedRepo.paused ? 'Resume Bot' : 'Pause Bot'}</span>
                </button>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex items-center space-x-2 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-medium text-sm text-white shadow"
                >
                  {saveSuccess ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                  <span>{saveSuccess ? 'Saved!' : 'Save Changes'}</span>
                </button>
              </div>
            </div>

            {/* Section: Issue Labeling */}
            <div className="p-6 rounded-xl bg-slate-900/60 border border-slate-800 space-y-4">
              <h3 className="text-base font-semibold text-white flex items-center space-x-2">
                <Bot className="w-5 h-5 text-emerald-400" />
                <span>Issue Auto-Triage & Labeling</span>
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Triage Mode</label>
                  <select
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100"
                    value={selectedRepo.settings?.labels?.mode || 'rules'}
                    onChange={(e) =>
                      setSelectedRepo({
                        ...selectedRepo,
                        settings: {
                          ...selectedRepo.settings,
                          labels: { ...selectedRepo.settings?.labels, mode: e.target.value }
                        }
                      })
                    }
                  >
                    <option value="rules">Rules Mode (Keyword & Regex - Free)</option>
                    <option value="ai">AI Mode (Claude classification)</option>
                  </select>
                </div>

                <div className="flex items-center space-x-3 pt-6">
                  <input
                    type="checkbox"
                    id="autoCreateLabels"
                    checked={selectedRepo.settings?.labels?.autoCreate ?? true}
                    onChange={(e) =>
                      setSelectedRepo({
                        ...selectedRepo,
                        settings: {
                          ...selectedRepo.settings,
                          labels: { ...selectedRepo.settings?.labels, autoCreate: e.target.checked }
                        }
                      })
                    }
                    className="rounded bg-slate-800 border-slate-700 text-emerald-500 focus:ring-emerald-500"
                  />
                  <label htmlFor="autoCreateLabels" className="text-sm text-slate-300">
                    Auto-create missing labels on GitHub
                  </label>
                </div>
              </div>
            </div>

            {/* Section: PR Checks */}
            <div className="p-6 rounded-xl bg-slate-900/60 border border-slate-800 space-y-4">
              <h3 className="text-base font-semibold text-white flex items-center space-x-2">
                <CheckCircle2 className="w-5 h-5 text-teal-400" />
                <span>Pull Request Quality Gates (Check Runs)</span>
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-center space-x-3">
                  <input
                    type="checkbox"
                    id="checkTitle"
                    checked={selectedRepo.settings?.checks?.titleFormat?.enabled ?? true}
                    onChange={(e) =>
                      setSelectedRepo({
                        ...selectedRepo,
                        settings: {
                          ...selectedRepo.settings,
                          checks: {
                            ...selectedRepo.settings?.checks,
                            titleFormat: { ...selectedRepo.settings?.checks?.titleFormat, enabled: e.target.checked }
                          }
                        }
                      })
                    }
                    className="rounded bg-slate-800 border-slate-700 text-emerald-500"
                  />
                  <label htmlFor="checkTitle" className="text-sm text-slate-300">
                    Enforce Conventional Commit titles
                  </label>
                </div>

                <div className="flex items-center space-x-3">
                  <input
                    type="checkbox"
                    id="checkSecrets"
                    checked={selectedRepo.settings?.checks?.secretScan?.enabled ?? true}
                    onChange={(e) =>
                      setSelectedRepo({
                        ...selectedRepo,
                        settings: {
                          ...selectedRepo.settings,
                          checks: {
                            ...selectedRepo.settings?.checks,
                            secretScan: { ...selectedRepo.settings?.checks?.secretScan, enabled: e.target.checked }
                          }
                        }
                      })
                    }
                    className="rounded bg-slate-800 border-slate-700 text-emerald-500"
                  />
                  <label htmlFor="checkSecrets" className="text-sm text-slate-300">
                    Scan diffs for leaked secrets & API keys
                  </label>
                </div>
              </div>
            </div>

            {/* Section: Scheduled Digest */}
            <div className="p-6 rounded-xl bg-slate-900/60 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-white flex items-center space-x-2">
                  <Calendar className="w-5 h-5 text-indigo-400" />
                  <span>Scheduled Activity Digests</span>
                </h3>
                <button
                  type="button"
                  onClick={handleSendTestDigest}
                  className="flex items-center space-x-2 px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Test Digest Now</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Frequency</label>
                  <select
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100"
                    value={selectedRepo.settings?.digest?.frequency || 'weekly'}
                    onChange={(e) =>
                      setSelectedRepo({
                        ...selectedRepo,
                        settings: {
                          ...selectedRepo.settings,
                          digest: { ...selectedRepo.settings?.digest, frequency: e.target.value }
                        }
                      })
                    }
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Time</label>
                  <input
                    type="time"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100"
                    value={selectedRepo.settings?.digest?.time || '09:00'}
                    onChange={(e) =>
                      setSelectedRepo({
                        ...selectedRepo,
                        settings: {
                          ...selectedRepo.settings,
                          digest: { ...selectedRepo.settings?.digest, time: e.target.value }
                        }
                      })
                    }
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Timezone</label>
                  <input
                    type="text"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100"
                    value={selectedRepo.settings?.digest?.timezone || 'Asia/Kolkata'}
                    onChange={(e) =>
                      setSelectedRepo({
                        ...selectedRepo,
                        settings: {
                          ...selectedRepo.settings,
                          digest: { ...selectedRepo.settings?.digest, timezone: e.target.value }
                        }
                      })
                    }
                  />
                </div>
              </div>
            </div>
          </form>
        )}

        {/* Tab 3: Activity Log */}
        {activeTab === 'activity' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-white">Activity Log</h2>
            {activityLogs.length === 0 ? (
              <div className="p-12 text-center border border-dashed border-slate-800 rounded-2xl text-slate-500">
                No recent activity recorded for this repository.
              </div>
            ) : (
              <div className="border border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-800/60 bg-slate-900/40">
                {activityLogs.map((log) => (
                  <div key={log._id} className="p-4 flex items-center justify-between hover:bg-slate-900/80">
                    <div className="flex items-center space-x-3">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <div>
                        <p className="text-sm font-medium text-slate-200">
                          {log.type.replace('_', ' ').toUpperCase()} on {log.targetType} {log.targetNumber ? `#${log.targetNumber}` : ''}
                        </p>
                        <p className="text-xs text-slate-500">
                          {JSON.stringify(log.detail)}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-slate-500">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Digests */}
        {activeTab === 'digests' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">Digest History</h2>
              <button
                onClick={handleSendTestDigest}
                className="flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium text-white shadow"
              >
                <Send className="w-4 h-4" />
                <span>Send Test Digest Now</span>
              </button>
            </div>

            {digests.length === 0 ? (
              <div className="p-12 text-center border border-dashed border-slate-800 rounded-2xl text-slate-500">
                No digests have been generated yet.
              </div>
            ) : (
              <div className="space-y-4">
                {digests.map((d) => (
                  <div key={d._id} className="p-5 rounded-xl border border-slate-800 bg-slate-900/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-200">
                        {d.frequency.toUpperCase()} Digest ({d.periodStart.slice(0, 10)} to {d.periodEnd.slice(0, 10)})
                      </span>
                      <span className="px-2 py-0.5 rounded text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        {d.status}
                      </span>
                    </div>

                    {d.content?.highlights && (
                      <p className="text-sm text-slate-300 italic border-l-2 border-emerald-500 pl-3">
                        "{d.content.highlights}"
                      </p>
                    )}

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs text-slate-400">
                      <div>PRs Merged: <strong className="text-slate-200">{d.content?.prsMerged?.length || 0}</strong></div>
                      <div>PRs Opened: <strong className="text-slate-200">{d.content?.prsOpened?.length || 0}</strong></div>
                      <div>Issues Closed: <strong className="text-slate-200">{d.content?.issuesClosed?.length || 0}</strong></div>
                      <div>Avg Merge Time: <strong className="text-slate-200">{d.content?.avgTimeToMergeHours ? `${d.content.avgTimeToMergeHours}h` : 'N/A'}</strong></div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 5: Queue & Health (Admin) */}
        {activeTab === 'health' && (
          <div className="space-y-6">
            <h2 className="text-xl font-bold text-white">Queue & System Health</h2>
            {queueData ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Object.entries(queueData.queues || {}).map(([qName, qStats]) => (
                  <div key={qName} className="p-5 rounded-xl border border-slate-800 bg-slate-900/60 space-y-3">
                    <h4 className="font-semibold text-slate-200 flex items-center justify-between">
                      <span>{qName}</span>
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    </h4>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-slate-800/40 p-2 rounded">
                        <span className="text-slate-500">Active</span>
                        <div className="text-lg font-bold text-slate-200">{qStats.active}</div>
                      </div>
                      <div className="bg-slate-800/40 p-2 rounded">
                        <span className="text-slate-500">Waiting</span>
                        <div className="text-lg font-bold text-slate-200">{qStats.waiting}</div>
                      </div>
                      <div className="bg-slate-800/40 p-2 rounded">
                        <span className="text-slate-500">Completed</span>
                        <div className="text-lg font-bold text-emerald-400">{qStats.completed}</div>
                      </div>
                      <div className="bg-slate-800/40 p-2 rounded">
                        <span className="text-slate-500">Failed</span>
                        <div className="text-lg font-bold text-red-400">{qStats.failed}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center text-slate-500">Loading queue statistics...</div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
