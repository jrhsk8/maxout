/**
 * Sends the live boards straight between the two players. Falls back to Supabase when they can't
 * connect.
 */

import { isDuelMessage } from './duel-protocol.js';
import type { DuelChannel, DuelMessage, PresencePayload } from './duel-realtime.js';
import { isSpectatorMark } from './duel-realtime.js';

/** Which transport is carrying this match's heavy streams right now. */
export type PeerTransport = 'connecting' | 'peer' | 'relay';

/** One side's view of an attempted direct link to the opponent's browser. */
export interface PeerLink {
  acceptSignal(payload: unknown): void;
  /** False when there's no direct link. */
  send(text: string): boolean;
  onOpen(cb: () => void): void;
  onMessage(cb: (text: string) => void): void;
  /** Runs when the link is gone for good. Everything goes through Supabase after that. */
  onClose(cb: () => void): void;
  close(): void;
}

export type PeerConnector = (opts: {
  initiator: boolean;
  signal: (payload: unknown) => void;
}) => PeerLink;

/** Undefined where the browser can't do this, and in tests. Supabase does everything then. */
export function rtcPeerConnector(): PeerConnector | undefined {
  if (typeof RTCPeerConnection === 'undefined') return undefined;
  return ({ initiator, signal }) => {
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    let dc: RTCDataChannel | null = null;
    let openCbs: (() => void)[] = [];
    let messageCbs: ((text: string) => void)[] = [];
    let closeCbs: (() => void)[] = [];
    let closed = false;
    const fail = (): void => {
      if (closed) return;
      closed = true;
      for (const cb of closeCbs) cb();
    };

    const wire = (ch: RTCDataChannel): void => {
      dc = ch;
      ch.onopen = () => {
        for (const cb of openCbs) cb();
      };
      ch.onmessage = (e) => {
        for (const cb of messageCbs) cb(String(e.data));
      };
      ch.onclose = fail;
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) signal({ t: 'ice', c: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') fail();
    };

    if (initiator) {
      wire(pc.createDataChannel('duel-relay'));
      void pc
        .createOffer()
        .then(async (offer) => {
          await pc.setLocalDescription(offer);
          signal({ t: 'sdp', d: { type: offer.type, sdp: offer.sdp } });
        })
        .catch(fail);
    } else {
      pc.ondatachannel = (e) => wire(e.channel);
    }

    return {
      acceptSignal(payload) {
        const p = payload as {
          t?: string;
          d?: RTCSessionDescriptionInit;
          c?: RTCIceCandidateInit;
        };
        void (async () => {
          if (p.t === 'sdp' && p.d) {
            await pc.setRemoteDescription(p.d);
            if (p.d.type === 'offer') {
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              signal({ t: 'sdp', d: { type: answer.type, sdp: answer.sdp } });
            }
          } else if (p.t === 'ice' && p.c) {
            await pc.addIceCandidate(p.c);
          }
        })().catch(() => {});
      },
      send(text) {
        if (!dc || dc.readyState !== 'open') return false;
        try {
          dc.send(text);
          return true;
        } catch {
          return false;
        }
      },
      onOpen(cb) {
        openCbs.push(cb);
      },
      onMessage(cb) {
        messageCbs.push(cb);
      },
      onClose(cb) {
        closeCbs.push(cb);
      },
      close() {
        // Don't treat it as a dropped link when we close it ourselves.
        openCbs = [];
        messageCbs = [];
        closeCbs = [];
        closed = true;
        try {
          dc?.close();
          pc.close();
        } catch {
          // Already closed underneath; nothing to release.
        }
      },
    };
  };
}

/** What can go over the direct link. Losing any of it only affects what people watching see. */
const HEAVY_KINDS = new Set(['frames', 'capture-events', 'sync']);

export function withWatchedOnlySend(channel: DuelChannel): DuelChannel {
  let watchers = 0;
  let outerSync: ((payloads: PresencePayload[]) => void) | null = null;
  channel.onSync((payloads) => {
    watchers = payloads.filter(isSpectatorMark).length;
    outerSync?.(payloads);
  });
  return {
    track: (payload) => channel.track(payload),
    onSync(cb) {
      outerSync = cb;
    },
    async send(message) {
      if (watchers > 0) await channel.send(message);
    },
    onMessage: (cb) => channel.onMessage(cb),
    leave: () => channel.leave(),
  };
}

export function withPeerRelay(
  channel: DuelChannel,
  opts: {
    selfId: string;
    peerId: string;
    initiator: boolean;
    connector?: PeerConnector;
    onTransport?: (t: PeerTransport) => void;
  },
): DuelChannel {
  const { selfId, peerId, initiator, connector, onTransport } = opts;
  let transport: PeerTransport = connector ? 'connecting' : 'relay';
  let watchers = 0;
  let outerSync: ((payloads: PresencePayload[]) => void) | null = null;
  const messageCbs: ((message: DuelMessage) => void)[] = [];
  const deliver = (message: DuelMessage): void => {
    for (const cb of messageCbs) cb(message);
  };
  const setTransport = (t: PeerTransport): void => {
    if (transport === t) return;
    transport = t;
    onTransport?.(t);
  };
  onTransport?.(transport);

  let link: PeerLink | null = null;
  const startLink = (): void => {
    if (link || !connector) return;
    link = connector({
      initiator,
      signal: (payload) =>
        void channel
          .send({ kind: 'rtc-signal', from: selfId, to: peerId, payload })
          .catch(() => {}),
    });
    link.onOpen(() => setTransport('peer'));
    link.onClose(() => setTransport('relay'));
    link.onMessage((text) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = undefined;
      }
      if (!isDuelMessage(parsed)) {
        // Dropped, not fatal: every inbound peer message is shape-validated the same way the
        // Supabase seam validates a broadcast, so a stale client or a corrupted frame never reaches
        // the session's state handling.
        // eslint-disable-next-line no-console -- best-effort diagnostic riding the drop above.
        console.warn('duel peer link: dropped a malformed message', text);
        return;
      }
      // Only take these kinds from the direct link. Anything that changes the match has to come
      // through Supabase.
      if (HEAVY_KINDS.has(parsed.kind)) deliver(parsed);
    });
  };
  if (!initiator) startLink();

  channel.onSync((payloads) => {
    watchers = payloads.filter(isSpectatorMark).length;
    outerSync?.(payloads);
  });
  channel.onMessage((message) => {
    if (initiator && !link && 'from' in message && message.from === peerId) startLink();
    if (message.kind === 'rtc-signal') {
      if (message.to === selfId && message.from === peerId) link?.acceptSignal(message.payload);
      return;
    }
    deliver(message);
  });

  return {
    track: (payload) => channel.track(payload),
    onSync(cb) {
      outerSync = cb;
    },
    async send(message) {
      const overPeer =
        HEAVY_KINDS.has(message.kind) &&
        transport === 'peer' &&
        link !== null &&
        link.send(JSON.stringify(message));
      // Send through Supabase as well when someone is watching, because that's the only place they
      // can hear it.
      if (!overPeer || watchers > 0) await channel.send(message);
    },
    onMessage(cb) {
      messageCbs.push(cb);
    },
    async leave() {
      link?.close();
      await channel.leave();
    },
  };
}
