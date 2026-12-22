/**
 * The live console picture on the Duels page. It stays mounted between screens so the video
 * doesn't drop.
 */

import { useRef } from 'react';

import type { VideoSource } from '../capture/index.js';
import { duelCopy } from '../copy/duel.js';

export interface ConsoleFeedPanelProps {
  consoleMode: boolean;
  video: VideoSource;
  captureCalReady: boolean;
}

export function ConsoleFeedPanel({ consoleMode, video, captureCalReady }: ConsoleFeedPanelProps) {
  const deviceSelectRef = useRef<HTMLSelectElement>(null);
  return (
    <div className="panel-hard feed-panel" data-testid="duel-console-strip">
      <div className="feed-kicker">{duelCopy.feedKicker}</div>
      {consoleMode ? (
        <>
          <div className="feed-screen">
            <video
              ref={video.previewRef}
              muted
              playsInline
              style={{ display: video.active ? 'block' : 'none' }}
            />
            {!video.active ? (
              <div className="feed-nosignal">
                {captureCalReady ? duelCopy.noSignal : duelCopy.disconnected}
              </div>
            ) : null}
          </div>
          {!captureCalReady ? (
            <>
              <div className="feed-status is-warn">
                <span className="status-dot" />
                {duelCopy.needsCalibration}
              </div>
              <div className="feed-controls">
                <span className="muted feed-note">
                  {duelCopy.calibrationNotePrefix}
                  <b>{duelCopy.calibrationNoteViewName}</b>
                  {duelCopy.calibrationNoteSuffix}
                </span>
              </div>
            </>
          ) : video.active ? (
            <div className="feed-status is-good" data-testid="duel-console-connected">
              <span className="status-dot" />
              {duelCopy.consoleConnected}
            </div>
          ) : (
            <>
              <div className="feed-status is-bad">
                <span className="status-dot" />
                {duelCopy.noConsoleDetected}
              </div>
              <div className="feed-controls">
                <select
                  aria-label={duelCopy.videoDeviceLabel}
                  ref={deviceSelectRef}
                  defaultValue=""
                >
                  <option value="">{duelCopy.defaultCameraOption}</option>
                  {video.devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || duelCopy.deviceFallback(d.deviceId)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="cta-ghost cta-ghost-sm"
                  onClick={() => {
                    void video.start(deviceSelectRef.current?.value || undefined);
                  }}
                >
                  {duelCopy.connectConsole}
                </button>
              </div>
            </>
          )}
          {video.error ? (
            <div className="feed-status is-bad" role="alert">
              <span className="status-dot" />
              {duelCopy.videoErrorPrefix}
              {video.error}
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="feed-screen feed-screen-clone">
            <div>
              {duelCopy.playingInApp}
              <br />
              {duelCopy.noCaptureNeeded}
            </div>
          </div>
          <div className="feed-status">
            <span className="status-dot" />
            {duelCopy.keyboardReady}
          </div>
        </>
      )}
    </div>
  );
}
