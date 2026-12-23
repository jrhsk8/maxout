/** The slider for picking a bot, and who you've landed on. */

import { useEffect, useRef, useState } from 'react';

import type { BotBankReads, BotPersonaRecord } from '@trainer/data';

import { botTraitCopy } from '../copy/bot.js';
import { duelCopy } from '../copy/duel.js';
import { BlockAvatar } from '../identity/BlockAvatar.js';
import { botAvatar } from '../identity/bot-avatar.js';
import { CountryFlag } from '../identity/CountryFlag.js';
import { isPlainClick } from '../identity/NameLink.js';
import { BotTag } from '../tags/BotTag.js';
import { typicalScore } from './bot-pick.js';
import { botTraits } from './bot-traits.js';

/** Wait for the slider to stop before looking up the score. */
const SCORE_DELAY_MS = 150;

function useTypicalScore(
  db: Pick<BotBankReads, 'listBotGameMeta'>,
  botKey: string | null,
  startLevel: number,
): number | null {
  const seen = useRef(new Map<string, number | null>());
  const [, setLoaded] = useState(0);
  const id = `${botKey}:${startLevel}`;
  useEffect(() => {
    if (botKey === null || seen.current.has(id)) return;
    let live = true;
    const timer = setTimeout(() => {
      void db.listBotGameMeta(botKey, startLevel).then(
        (games) => {
          seen.current.set(id, typicalScore(games));
          if (live) setLoaded((n) => n + 1);
        },
        () => {},
      );
    }, SCORE_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [db, botKey, startLevel, id]);
  return seen.current.get(id) ?? null;
}

export interface BotPickerProps {
  db: Pick<BotBankReads, 'listBotGameMeta'>;
  /** Weakest first. */
  bots: readonly BotPersonaRecord[];
  bot: BotPersonaRecord | null;
  startLevel: number;
  onPick: (bot: BotPersonaRecord) => void;
  onOpenBot: (bot: BotPersonaRecord) => void;
}

export function BotPicker({ db, bots, bot, startLevel, onPick, onOpenBot }: BotPickerProps) {
  const score = useTypicalScore(db, bot?.key ?? null, startLevel);
  const traits = botTraits(bot?.params);
  const facts = [
    { label: botTraitCopy.styleLabel, value: traits.style },
    {
      label: botTraitCopy.reactionLabel,
      value: traits.reactionMs !== null ? botTraitCopy.reaction(traits.reactionMs) : null,
    },
    { label: botTraitCopy.misdropsLabel, value: traits.misdrops },
    {
      label: botTraitCopy.scoreLabel,
      value: score !== null ? Number(score.toPrecision(2)).toLocaleString() : null,
    },
  ];
  return (
    <div data-testid="duel-bot-picker">
      <div className="field-label">{duelCopy.botLabel}</div>
      <div className="bot-pick">
        {bot ? (
          <>
            <a
              className="bot-pick-link"
              href={`/bot/${bot.key}`}
              onClick={(e) => {
                if (!isPlainClick(e)) return;
                e.preventDefault();
                onOpenBot(bot);
              }}
            >
              <BlockAvatar avatar={botAvatar(bot)} size={44} framed label={bot.name} />
              <span className="bot-pick-who">
                <span className="bot-pick-name">{bot.name}</span>
                <span className="bot-pick-tags">
                  <CountryFlag code={bot.country} />
                  <BotTag />
                </span>
              </span>
            </a>
            <span className="bot-pick-rating">{Math.round(bot.rating)}</span>
          </>
        ) : null}
      </div>
      <dl className="bot-pick-facts">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{fact.value ?? botTraitCopy.none}</dd>
          </div>
        ))}
      </dl>
      <p className="bot-pick-habits" data-testid="duel-bot-habits">
        {traits.habits.join(' · ')}
      </p>
      <input
        className="bot-pick-range"
        type="range"
        aria-label={duelCopy.botSliderLabel}
        aria-valuetext={bot ? `${bot.name}, ${Math.round(bot.rating)}` : undefined}
        min={0}
        max={Math.max(0, bots.length - 1)}
        value={bot ? bots.indexOf(bot) : 0}
        disabled={bots.length < 2}
        onChange={(e) => onPick(bots[Number(e.target.value)])}
      />
      <div className="bot-pick-ends">
        <span>{bots.length > 0 ? Math.round(bots[0].rating) : ' '}</span>
        <span>{bots.length > 0 ? Math.round(bots[bots.length - 1].rating) : ' '}</span>
      </div>
    </div>
  );
}
