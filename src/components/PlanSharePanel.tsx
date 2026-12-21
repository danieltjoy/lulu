import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Loader2,
  ShieldCheck,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import {
  DEFAULT_SHARE_EXPIRY_DAYS,
  PlanShareRegistryRecord,
  evaluateShareAccessState,
  resolveTimestampMs,
} from '../utils/planSharing';
import {
  createPlanShareLink,
  listPlanSharesForOwner,
  revokePlanShareLink,
} from '../services/planSharingService';

interface PlanSharePanelProps {
  userId: string;
  plan: {
    id: string;
    content: string;
    toddlerName?: string;
    profileId?: string;
    mode?: 'baseline' | 'adaptive_checkin';
    planVersion?: number;
  };
  motherName?: string;
}

const EXPIRY_OPTIONS = [
  { days: 7, label: '7 days' },
  { days: 14, label: '14 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
];

export default function PlanSharePanel({ userId, plan, motherName }: PlanSharePanelProps) {
  const [expiryDays, setExpiryDays] = useState<number>(DEFAULT_SHARE_EXPIRY_DAYS);
  const [creating, setCreating] = useState(false);
  const [loadingShares, setLoadingShares] = useState(true);
  const [revokingHash, setRevokingHash] = useState<string | null>(null);
  const [shares, setShares] = useState<PlanShareRegistryRecord[]>([]);
  const [newlyCreatedShare, setNewlyCreatedShare] = useState<{ tokenHash: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadShares = useCallback(async () => {
    setLoadingShares(true);
    setErrorMsg(null);
    try {
      const items = await listPlanSharesForOwner(userId, plan.id);
      setShares(items);
    } catch {
      setErrorMsg('Could not load existing share links right now.');
    } finally {
      setLoadingShares(false);
    }
  }, [userId, plan.id]);

  useEffect(() => {
    void loadShares();
  }, [loadShares]);

  const handleCreateShare = async () => {
    setCreating(true);
    setErrorMsg(null);
    setNewlyCreatedShare(null);
    setCopied(false);
    try {
      const created = await createPlanShareLink({
        userId,
        plan,
        motherName,
        expiryDays,
      });
      setNewlyCreatedShare({ tokenHash: created.tokenHash, url: created.shareUrl });
      await loadShares();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to create a secure share link right now.');
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async () => {
    if (!newlyCreatedShare?.url) return;
    try {
      await navigator.clipboard.writeText(newlyCreatedShare.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg('Could not copy automatically. Please copy the link manually.');
    }
  };

  const handleRevoke = async (tokenHash: string) => {
    setRevokingHash(tokenHash);
    setErrorMsg(null);
    try {
      await revokePlanShareLink(tokenHash);
      setShares((prev) =>
        prev.map((s) =>
          s.tokenHash === tokenHash
            ? { ...s, revoked: true, revokedAt: new Date() }
            : s
        )
      );
      setNewlyCreatedShare((prev) => (prev && prev.tokenHash === tokenHash ? null : prev));
    } catch {
      setErrorMsg('Unable to revoke this share link right now. Please try again.');
    } finally {
      setRevokingHash(null);
    }
  };

  const formatExpiry = (val: unknown) => {
    const ms = resolveTimestampMs(val);
    if (ms === null) return 'Unknown expiry';
    return new Date(ms).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <div className="rounded-2xl border border-sage-tint bg-neutral-bg p-5 space-y-4 print:hidden">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h4 className="text-sm font-semibold text-navy-deep flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sage-base shrink-0" />
            Protected Read-Only Share Links
          </h4>
          <p className="text-xs text-neutral-muted">
            Shared links display only a redacted summary — child names, contact details, private plan IDs, and full premium sections are excluded. Only a secure hash is stored.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`share-expiry-${plan.id}`} className="text-xs font-medium text-navy-medium">
          Expires in:
        </label>
        <select
          id={`share-expiry-${plan.id}`}
          value={expiryDays}
          onChange={(e) => setExpiryDays(Number(e.target.value))}
          className="px-2.5 py-1.5 text-xs rounded-lg border border-sage-light bg-neutral-card text-neutral-text"
        >
          {EXPIRY_OPTIONS.map((opt) => (
            <option key={opt.days} value={opt.days}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={creating}
          onClick={handleCreateShare}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-navy-deep hover:bg-navy-medium text-white text-xs font-medium transition-colors disabled:opacity-60"
        >
          {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
          {creating ? 'Creating Link...' : 'Create Share Link'}
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="p-3 rounded-xl bg-cream-base border border-amber-base/40 text-xs text-navy-deep flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-base shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {newlyCreatedShare && (
        <div className="p-3.5 rounded-xl bg-sage-tint/40 border border-sage-base/40 space-y-2">
          <p className="text-xs font-semibold text-navy-deep">
            One-time share link ready — copy it now. For your security, the raw link is not stored and cannot be shown again.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={newlyCreatedShare.url}
              aria-label="Generated shareable link"
              className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-sage-light bg-neutral-card text-neutral-text font-mono"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sage-base hover:bg-sage-base/90 text-white text-xs font-medium shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Link'}
            </button>
          </div>
        </div>
      )}

      <div className="pt-2 border-t border-sage-tint/60 space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-muted">
          Issued Links ({shares.length})
        </p>
        {loadingShares ? (
          <p className="text-xs text-neutral-muted flex items-center gap-1.5">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading share links...
          </p>
        ) : shares.length === 0 ? (
          <p className="text-xs text-neutral-muted">
            Sharing is currently off. Only you can view this saved sleep plan.
          </p>
        ) : (
          <div className="space-y-2">
            {shares.map((share) => {
              const status = evaluateShareAccessState(share);
              const statusLabel = status.allowed
                ? 'Active'
                : 'reason' in status && status.reason === 'revoked'
                  ? 'Revoked'
                  : 'reason' in status && status.reason === 'invalid_expiry'
                    ? 'Invalid'
                    : 'Expired';
              return (
                <div
                  key={share.tokenHash}
                  className="p-2.5 rounded-xl bg-neutral-card border border-sage-tint flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-medium text-navy-deep flex items-center gap-2">
                      <span className="font-mono text-[11px]">
                        ••••{share.tokenHash.slice(-8)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          status.allowed
                            ? 'bg-sage-tint text-navy-deep'
                            : 'bg-cream-base text-neutral-muted'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-muted">
                      Expires {formatExpiry(share.expiresAt)}
                    </p>
                  </div>
                  {status.allowed && (
                    <button
                      type="button"
                      disabled={revokingHash === share.tokenHash}
                      onClick={() => handleRevoke(share.tokenHash)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-base/50 text-navy-deep hover:bg-cream-base text-[11px] font-medium disabled:opacity-60"
                    >
                      {revokingHash === share.tokenHash ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Trash2 className="w-3 h-3" />
                      )}
                      Revoke
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
