import React, { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, Shield, Trash2, UserPlus } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AlertBanner, Button, Card } from '../components/ui.tsx';

export const SettingsPage: React.FC = () => {
  const { user, studentProfile, portalSettings, refreshSession } = useAuth();
  const isMentor = user?.role === 'mentor';

  // Account profile state
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [contactNumber, setContactNumber] = useState(
    studentProfile?.contactNumber ?? ''
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Mentor attendance policy state
  const [frequentThreshold, setFrequentThreshold] = useState<string>(
    String(portalSettings?.frequentAbsenceThreshold ?? 3)
  );
  const [defaultTitle, setDefaultTitle] = useState<string>(
    portalSettings?.sessionDefaultTitle ?? 'Daily Training Session'
  );
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Mentor invitations
  const [invites, setInvites] = useState<any[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);

  // Student invite redemption
  const [redeemCode, setRedeemCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadInvites = useCallback(async () => {
    if (!isMentor) return;
    try {
      const res = await apiRequest('/api/mentor-invites');
      setInvites(res.invites || []);
    } catch {
      // ignore
    }
  }, [isMentor]);

  useEffect(() => {
    loadInvites();
  }, [loadInvites]);

  useEffect(() => {
    if (user) setFullName(user.fullName ?? '');
    if (studentProfile) setContactNumber(studentProfile.contactNumber ?? '');
    if (portalSettings) {
      setFrequentThreshold(
        String(portalSettings.frequentAbsenceThreshold ?? 3)
      );
      setDefaultTitle(
        portalSettings.sessionDefaultTitle ?? 'Daily Training Session'
      );
    }
  }, [user, studentProfile, portalSettings]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setMsg(null);
    try {
      await apiRequest('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim(),
          contactNumber: studentProfile ? contactNumber.trim() : undefined,
        }),
      });
      await refreshSession();
      setMsg({ type: 'success', text: 'Profile updated.' });
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to update profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    setMsg(null);
    try {
      await apiRequest('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          frequentAbsenceThreshold: Number(frequentThreshold),
          sessionDefaultTitle: defaultTitle.trim(),
        }),
      });
      await refreshSession();
      setMsg({ type: 'success', text: 'Attendance policy settings saved.' });
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to save policy.' });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingInvite(true);
    setMsg(null);
    setGeneratedCode(null);
    try {
      const res = await apiRequest('/api/mentor-invites', {
        method: 'POST',
        body: JSON.stringify({
          email: inviteEmail.trim() || undefined,
          expiresInDays: 7,
        }),
      });
      setGeneratedCode(res.inviteCode);
      setInviteEmail('');
      await loadInvites();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to create invite.' });
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeInvite = async (id: number) => {
    try {
      await apiRequest(`/api/mentor-invites/${id}`, { method: 'DELETE' });
      await loadInvites();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to revoke invite.' });
    }
  };

  const handleRedeemInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemCode.trim()) return;
    setRedeeming(true);
    setMsg(null);
    try {
      await apiRequest('/api/mentor-invites/redeem', {
        method: 'POST',
        body: JSON.stringify({ code: redeemCode.trim() }),
      });
      await refreshSession();
      setRedeemCode('');
      setMsg({ type: 'success', text: 'Mentor access granted.' });
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Invalid invitation code.' });
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      {msg && (
        <AlertBanner
          type={msg.type}
          message={msg.text}
          onDismiss={() => setMsg(null)}
        />
      )}

      {/* Profile Card */}
      <Card className="p-6">
        <h2 className="text-base font-semibold text-slate-900">Account Profile</h2>
        <p className="text-xs text-slate-500 mt-1">
          Role: {isMentor ? 'Mentor / Administrator' : 'Internship Student'} ·{' '}
          {user?.email}
        </p>

        <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            {studentProfile && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Contact Number
                </label>
                <input
                  type="text"
                  value={contactNumber}
                  onChange={(e) => setContactNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            )}
          </div>

          <Button type="submit" disabled={savingProfile}>
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </Button>
        </form>
      </Card>

      {/* Mentor Settings */}
      {isMentor ? (
        <>
          <Card className="p-6">
            <h2 className="text-base font-semibold text-slate-900">
              Attendance &amp; Session Settings
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Configure frequent absence thresholds and default session settings.
            </p>

            <form onSubmit={handleSavePolicy} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Frequent Absence Threshold (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    required
                    value={frequentThreshold ?? '3'}
                    onChange={(e) => setFrequentThreshold(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Default Session Title
                  </label>
                  <input
                    type="text"
                    value={defaultTitle ?? ''}
                    onChange={(e) => setDefaultTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <Button type="submit" disabled={savingPolicy}>
                {savingPolicy ? 'Saving...' : 'Save Policy Settings'}
              </Button>
            </form>
          </Card>

          {/* Mentor Invitations */}
          <Card className="p-6">
            <div className="flex items-start gap-3">
              <Shield className="w-5 h-5 text-indigo-700 mt-0.5 shrink-0" />
              <div className="flex-1">
                <h2 className="text-base font-semibold text-slate-900">
                  Mentor Access Invitations
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  New accounts cannot self-assign mentor access. Create an email-locked or
                  single-use invitation to grant mentor privileges to another trainer.
                </p>

                <form
                  onSubmit={handleCreateInvite}
                  className="mt-4 flex flex-wrap items-center gap-3"
                >
                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="Optional: lock invite to mentor@gmail.com"
                    className="flex-1 min-w-[240px] px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                  <Button type="submit" disabled={creatingInvite}>
                    <UserPlus className="w-4 h-4" />
                    {creatingInvite ? 'Creating...' : 'Generate Mentor Invite'}
                  </Button>
                </form>

                {generatedCode && (
                  <div className="mt-4 p-4 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-indigo-900">
                        Single-use Mentor Invitation Code (copy now):
                      </p>
                      <p className="text-sm font-semibold font-mono-num text-indigo-800 mt-1">
                        {generatedCode}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => navigator.clipboard.writeText(generatedCode)}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </Button>
                  </div>
                )}

                {invites.length > 0 && (
                  <div className="mt-5 border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {invites.map((inv) => (
                      <div
                        key={inv.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs"
                      >
                        <div>
                          <span className="font-medium text-slate-900">
                            {inv.email || 'Any invited Google user (code-based)'}
                          </span>
                          <span className="text-slate-500 ml-2 font-mono-num">
                            · Expires {new Date(inv.expiresAt).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span
                            className={
                              inv.usedAt
                                ? 'text-emerald-700 font-medium'
                                : 'text-slate-500'
                            }
                          >
                            {inv.usedAt ? 'Used' : 'Pending'}
                          </span>
                          {!inv.usedAt && (
                            <button
                              type="button"
                              onClick={() => handleRevokeInvite(inv.id)}
                              className="p-1 text-slate-400 hover:text-red-600"
                              title="Revoke invitation"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Card>
        </>
      ) : (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-indigo-700 mt-0.5 shrink-0" />
            <div className="flex-1">
              <h2 className="text-base font-semibold text-slate-900">
                Redeem Mentor Invitation Code
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                If an administrator provided you with a mentor invitation code, redeem it
                here.
              </p>
              <form onSubmit={handleRedeemInvite} className="mt-4 flex flex-wrap gap-3">
                <input
                  type="text"
                  value={redeemCode}
                  onChange={(e) => setRedeemCode(e.target.value)}
                  placeholder="IT-..."
                  className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
                <Button type="submit" disabled={redeeming || !redeemCode.trim()}>
                  {redeeming ? 'Verifying...' : 'Redeem Code'}
                </Button>
              </form>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
};
