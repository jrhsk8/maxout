/** A player's profile. */

import { useEffect, useState } from 'react';

import type { PuzzleTag } from '@trainer/core';
import { resolveAvatar } from '@trainer/core';
import type { PlayerProfile, PlayerProfileStats, PlayerTag } from '@trainer/data';

import { playstyleForLens, PLAYSTYLES } from '../analysis/index.js';
import { ToggleSwitch } from '../controls/index.js';
import { identityCopy } from '../copy/identity.js';
import { profileCopy } from '../copy/profile.js';
import { formatPuzzleRatingDelta } from '../copy/shared.js';
import { useAdminStatus } from '../curation/index.js';
import { BlockAvatar } from '../identity/BlockAvatar.js';
import { CallingCard } from '../identity/CallingCard.js';
import { CallingCardStudio } from '../identity/CallingCardStudio.js';
import { CountryFlag } from '../identity/CountryFlag.js';
import { IdentityEditor } from '../identity/IdentityEditor.js';
import { CountUp, listItem, m, staggerParent } from '../motion/motion.js';
import { usePrefs } from '../prefs/index.js';
import { AdminTagControls, type AdminTagDb } from '../tags/AdminTagControls.js';
import { PerTypeStats } from '../tags/PerTypeStats.js';
import { PlayerBadge } from '../tags/PlayerBadge.js';
import { TagChips } from '../tags/TagChips.js';
import { ActivityFeedRow } from './ActivityFeedRow.js';
import { buildProfileViewModel, recentRatingDelta } from './profile-stats.js';
import { type ProfileDataDb, type ProfileDuelDataDb, useProfileData } from './useProfileData.js';

export interface ProfileProps {
  /** Own-row reads for the viewer's own profile; omitted for a foreign one. */
  db?: ProfileDataDb;
  duelDb?: ProfileDuelDataDb;
  /** Set for someone else's profile. */
  foreign?: PlayerProfileStats;
  avatarProfile?: PlayerProfile | null;
  isPro?: boolean;
  /** Own profile only: persists an avatar or flag change. */
  onSaveIdentity?: (patch: Partial<Omit<PlayerProfile, 'userId'>>) => Promise<void>;
  /** Guests can't change their avatar or card, so they get a note about signing up. */
  isAnonymous?: boolean;
  userId: string;
  /** The claimed username, or null for an unclaimed (anonymous) player. */
  username: string | null;
  /** The player's conferred identity badges; empty shows the neutral baseline. */
  tags: PlayerTag[];
  adminDb?: AdminTagDb;
  puzzleRating: number;
  duelRating: number | null;
  /** The overall personal best, or null before any finished game. */
  personalBest: number | null;
  joinedAt?: string | null;
  onFocusTags?: (tags: PuzzleTag[]) => void;
  onSeeAllActivity?: () => void;
  /** Changes to re-read after a just-finished game or duel. */
  refreshKey?: unknown;
}

/** For when nobody passes one in. React needs the hook to run every time. */
const NO_ADMIN_DB = { isAdmin: async () => false };

function identityMeta(startLevel: number | null, joinedAt?: string | null): string {
  const parts: string[] = [];
  if (startLevel !== null) parts.push(profileCopy.startLevelLine(startLevel));
  if (joinedAt) {
    parts.push(
      profileCopy.joinedLine(
        new Date(joinedAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }),
      ),
    );
  }
  return parts.join(' · ');
}

function Sparkline({ points, className }: { points: readonly number[]; className: string }) {
  const w = 120;
  const h = 30;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const step = points.length > 1 ? w / (points.length - 1) : w;
  const y = (v: number) => h - ((v - min) / range) * (h - 4) - 2;
  const coords = points.map((p, i) => `${(i * step).toFixed(1)},${y(p).toFixed(1)}`).join(' ');
  const lastX = ((points.length - 1) * step).toFixed(1);
  const lastY = y(points[points.length - 1]).toFixed(1);
  return (
    <svg
      className={`trend-svg ${className}`}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polyline
        points={coords}
        fill="none"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={lastX} cy={lastY} r={2.4} />
    </svg>
  );
}

export interface StatCardProps {
  label: string;
  value: number | null;
  delta: number | null;
  hint: string;
  series: number[];
  tone: 'good' | 'accent' | 'blue';
  tag?: string;
  testId: string;
  formatDelta?: (delta: number) => string;
}

export function StatCard({
  label,
  value,
  delta,
  hint,
  series,
  tone,
  tag,
  testId,
  formatDelta = (n) => `${Math.round(Math.abs(n))}`,
}: StatCardProps) {
  return (
    <m.div className="statbox profile-card" data-testid={testId} variants={listItem}>
      <div className="profile-card-head">
        <span className="statbox-label">{label}</span>
        {tag ? (
          <span className="profile-card-tag">{tag}</span>
        ) : delta !== null ? (
          <span
            className={`profile-delta ${delta >= 0 ? 'profile-delta-up' : 'profile-delta-down'}`}
          >
            {delta >= 0 ? `▲ ${formatDelta(delta)}` : `▼ ${formatDelta(delta)}`}
          </span>
        ) : null}
      </div>
      <div className="statbox-value">
        {value !== null ? (
          <CountUp value={value} format={(n) => Math.round(n).toLocaleString()} />
        ) : (
          '-'
        )}
      </div>
      <div className="statbox-sub">{hint}</div>
      {series.length >= 2 ? (
        <Sparkline points={series} className={`profile-trend profile-trend-${tone}`} />
      ) : null}
    </m.div>
  );
}

export function Profile({
  db,
  duelDb,
  foreign,
  avatarProfile,
  isPro,
  onSaveIdentity,
  isAnonymous = false,
  userId,
  username,
  tags,
  adminDb,
  puzzleRating,
  duelRating,
  personalBest,
  joinedAt,
  onFocusTags,
  onSeeAllActivity,
  refreshKey,
}: ProfileProps) {
  // For someone else, use only what's public. Reading your own rows here would show your rank on
  // their page.
  const isForeign = Boolean(foreign);
  const resolvedAvatar = resolveAvatar(avatarProfile ?? null, userId, isPro ?? false);
  const country = avatarProfile?.country ?? null;
  const data = useProfileData(db, duelDb, userId, refreshKey, isForeign);
  // Only on your own profile.
  const { analysisLens, changeAnalysisLens } = usePrefs();
  const displayUsername = username ?? profileCopy.anonymousUsername;
  // Changes right away when an admin adds or removes a badge.
  const [displayTags, setDisplayTags] = useState<PlayerTag[]>(tags);
  useEffect(() => setDisplayTags(tags), [tags]);

  // Off every visit, so an admin sees what everyone else sees first.
  const { isAdmin, resolved: adminResolved } = useAdminStatus(adminDb ?? NO_ADMIN_DB);
  const [adminView, setAdminView] = useState(false);
  const showAdminControls = isAdmin && adminView && Boolean(adminDb);

  const {
    accuracy,
    puzzleSeries,
    duelSeries,
    pbSeries,
    startLevel,
    reachedLevel,
    ratedCount,
    effPuzzleRating,
    effPersonalBest,
    wins,
    losses,
    cardStats,
    palSummary,
    focusTags,
    activity,
    rank,
    topPercent,
  } = buildProfileViewModel({ foreign, data, userId, puzzleRating, duelRating, personalBest });
  const metaLine = identityMeta(startLevel, joinedAt);

  // Show everything at once, so nothing jumps around while it loads.
  const ready = data.loaded && adminResolved;
  if (!ready) {
    return (
      <section data-testid="view-profile" aria-label={profileCopy.regionLabel} className="profile">
        <div
          className="profile-grid profile-skeleton"
          data-testid="profile-skeleton"
          aria-hidden="true"
        >
          <div className="profile-main">
            <div className="skeleton-block skeleton-identity" />
            <div className="skeleton-block skeleton-cards" />
            <div className="skeleton-block skeleton-accuracy" />
          </div>
          <div className="profile-rail">
            <div className="skeleton-block skeleton-panel" />
            <div className="skeleton-block skeleton-panel" />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section data-testid="view-profile" aria-label={profileCopy.regionLabel} className="profile">
      <div className="profile-grid">
        <div className="profile-main">
          {/* Off to the side, so the page looks the same with or without it. */}
          {isAdmin ? (
            <div className="profile-admin" data-testid="profile-admin">
              <label className="profile-admin-toggle">
                <span className="admin-tag-label">{profileCopy.adminViewLabel}</span>
                <ToggleSwitch
                  checked={adminView}
                  onCheckedChange={setAdminView}
                  onCopy={profileCopy.toggleOn}
                  offCopy={profileCopy.toggleOff}
                  ariaLabel={profileCopy.adminViewLabel}
                />
              </label>
              {showAdminControls && adminDb ? (
                <AdminTagControls db={adminDb} userId={userId} onChange={setDisplayTags} />
              ) : null}
            </div>
          ) : null}
          <header className="profile-identity">
            {!isForeign && onSaveIdentity ? (
              <IdentityEditor
                userId={userId}
                isPro={isPro ?? false}
                profile={avatarProfile ?? null}
                onSave={onSaveIdentity}
              />
            ) : (
              <BlockAvatar
                avatar={resolvedAvatar}
                size={62}
                framed
                label={identityCopy.avatarHeading}
              />
            )}
            <div className="profile-identity-text">
              <h2 className="profile-name" data-testid="profile-username">
                <CountryFlag code={country} large />
                {displayUsername}
              </h2>
              <PlayerBadge tags={displayTags} mode="all" />
              {metaLine ? <div className="profile-sub">{metaLine}</div> : null}
              <div className="profile-sub profile-sub-faint">
                {profileCopy.ratedAndRankedLine(ratedCount, data.duels.length)}
              </div>
            </div>
            {topPercent !== null && rank ? (
              <div className="profile-rank" data-testid="profile-rank">
                <span className="profile-rank-badge">
                  <span className="profile-rank-label">{profileCopy.rankLabel}</span>{' '}
                  <b>#{rank.rank}</b>
                </span>
                <span className="profile-rank-pct">{profileCopy.topPercentLine(topPercent)}</span>
              </div>
            ) : null}
          </header>

          {!isForeign && isAnonymous ? (
            <p className="notice" data-testid="profile-identity-signup-nudge">
              {profileCopy.identityNudge}
            </p>
          ) : null}

          <m.div
            className="profile-cards"
            variants={staggerParent}
            initial="hidden"
            animate="visible"
          >
            <StatCard
              testId="profile-card-puzzle"
              label={profileCopy.puzzlesRatingLabel}
              value={effPuzzleRating != null ? Math.round(effPuzzleRating) : null}
              delta={recentRatingDelta(puzzleSeries)}
              formatDelta={(delta) => formatPuzzleRatingDelta(Math.abs(delta)).replace('+', '')}
              hint={profileCopy.ratedPuzzlesHint(ratedCount)}
              series={puzzleSeries}
              tone="good"
            />
            <StatCard
              testId="profile-card-duel"
              label={profileCopy.rankedRatingLabel}
              value={duelRating}
              delta={recentRatingDelta(duelSeries)}
              hint={
                duelRating !== null
                  ? profileCopy.winsLossesHint(wins, losses)
                  : profileCopy.noRankedGamesYet
              }
              series={duelSeries}
              tone="accent"
            />
            <StatCard
              testId="profile-card-pb"
              label={profileCopy.personalBestLabel}
              value={effPersonalBest}
              delta={null}
              hint={
                reachedLevel !== null
                  ? profileCopy.reachedLevelHint(reachedLevel)
                  : profileCopy.noFinishedGamesYet
              }
              series={pbSeries}
              tone="blue"
              tag={profileCopy.soloTag}
            />
          </m.div>

          {palSummary.games > 0 ? (
            <div className="profile-pal" data-testid="profile-pal">
              <div className="profile-pal-line">
                <span className="statbox-label">{profileCopy.palBestScoreLabel}</span>
                <span className="profile-pal-value">
                  {palSummary.best !== null ? palSummary.best.toLocaleString() : '-'}
                </span>
              </div>
              <div className="profile-pal-line">
                <span className="statbox-label">{profileCopy.palBestLinesLabel}</span>
                <span className="profile-pal-value">{palSummary.bestLines.toLocaleString()}</span>
              </div>
            </div>
          ) : null}

          <div className="profile-accuracy" data-testid="profile-accuracy">
            <PerTypeStats
              stats={accuracy}
              hint={ratedCount > 0 ? profileCopy.lastNPuzzlesHint(ratedCount) : undefined}
              emptyText={isForeign ? profileCopy.noAttemptsForeign : profileCopy.noAttemptsOwn}
            />
            {focusTags.length > 0 ? (
              <div className="profile-focus">
                <span className="profile-focus-label">{profileCopy.focusNextLabel}</span>
                <TagChips tags={focusTags} />
                {onFocusTags ? (
                  <button
                    type="button"
                    className="profile-focus-btn"
                    onClick={() => onFocusTags(focusTags)}
                  >
                    {profileCopy.drillTheseButton}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <aside className="profile-rail">
          <div className="calling-card-slot">
            <CallingCard
              testId="profile-calling-card"
              username={displayUsername}
              country={country}
              tags={displayTags}
              stats={cardStats}
              slots={avatarProfile?.cardSlots ?? null}
              accent={avatarProfile?.cardAccent ?? null}
              isPro={isPro ?? false}
            />
            {!isForeign && onSaveIdentity ? (
              <CallingCardStudio
                isPro={isPro ?? false}
                username={displayUsername}
                country={country}
                tags={displayTags}
                stats={cardStats}
                slots={avatarProfile?.cardSlots ?? null}
                accent={avatarProfile?.cardAccent ?? null}
                onSave={(patch) => onSaveIdentity(patch)}
              />
            ) : null}
          </div>

          {!isForeign ? (
            <div className="panel" data-testid="profile-grading-speed">
              <div className="field-label">{profileCopy.playstyleLabel}</div>
              <select
                aria-label={profileCopy.playstyleLabel}
                className="duel-select"
                value={playstyleForLens(analysisLens)?.id ?? 'custom'}
                onChange={(e) => {
                  const picked = PLAYSTYLES.find((p) => p.id === e.target.value);
                  if (picked) changeAnalysisLens(picked.timeline);
                }}
              >
                {PLAYSTYLES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                {playstyleForLens(analysisLens) === null ? (
                  <option value="custom">{profileCopy.customPlaystyleOption}</option>
                ) : null}
              </select>
              <p className="profile-card-hint">{profileCopy.playstyleHint}</p>
            </div>
          ) : null}

          <div className="panel">
            <div className="profile-panel-head">
              <h2 className="profile-panel-title">{profileCopy.recentActivityTitle}</h2>
              {onSeeAllActivity ? (
                <button type="button" className="profile-link" onClick={onSeeAllActivity}>
                  {profileCopy.seeAllButton}
                </button>
              ) : null}
            </div>
            {activity.length === 0 ? (
              <p className="profile-empty" data-testid="profile-activity-empty">
                {profileCopy.activityEmpty}
              </p>
            ) : (
              <m.ul
                className="profile-activity"
                data-testid="profile-activity"
                variants={staggerParent}
                initial="hidden"
                animate="visible"
              >
                {activity.map((ev) => (
                  <ActivityFeedRow
                    key={`${ev.kind}-${ev.id}`}
                    animated
                    kind={ev.kind}
                    title={ev.title}
                    meta={ev.meta}
                    right={
                      ev.delta !== null ? (
                        <span
                          className={`profile-delta ${ev.delta >= 0 ? 'profile-delta-up' : 'profile-delta-down'}`}
                        >
                          {ev.kind === 'puzzle'
                            ? formatPuzzleRatingDelta(ev.delta)
                            : ev.delta >= 0
                              ? `+${Math.round(ev.delta)}`
                              : Math.round(ev.delta)}
                        </span>
                      ) : ev.pb ? (
                        <span className="profile-delta profile-delta-pb">
                          {profileCopy.pbBadge}
                        </span>
                      ) : undefined
                    }
                  />
                ))}
              </m.ul>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
