// Plays a Remotion composition once, in place, and then leaves plain DOM behind.
//
// `content` is a component that is a pure function of `frame`, built from the
// dashboard's own CSS classes, so its last frame is the finished UI. While the
// Player runs, a hidden copy of that last frame holds the layout and gives the
// composition its size. Reduced motion skips straight to the last frame.
import { Player } from '@remotion/player';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useCurrentFrame } from 'remotion';
import { prefersReducedMotion } from '../utils/motion.js';

const FPS = 30;
// Far past every clip, so springs have settled.
const FINAL_FRAME = 1000;

function Composition({ content: Content, contentProps }) {
  const frame = useCurrentFrame();
  // The Player centres its content at its natural width; stretch it to the clip.
  return (
    <div className="clip-frame">
      <Content {...contentProps} frame={frame} />
    </div>
  );
}

export function Clip({ content: Content, duration, className, ...contentProps }) {
  const box = useRef(null);
  const player = useRef(null);
  const [done, setDone] = useState(prefersReducedMotion);
  const [size, setSize] = useState(null);

  useLayoutEffect(() => {
    if (done) return;
    const { offsetWidth: width, offsetHeight: height } = box.current;
    // Not displayed at this window size: there is nothing to animate.
    if (width && height) setSize({ width, height });
    else setDone(true);
  }, [done]);

  useEffect(() => {
    const node = player.current;
    if (!node) return undefined;
    const finish = () => setDone(true);
    node.addEventListener('ended', finish);
    return () => node.removeEventListener('ended', finish);
  }, [size]);

  return (
    <div ref={box} className={`clip${className ? ` ${className}` : ''}`}>
      <div className="clip-final" style={done ? undefined : { visibility: 'hidden' }}>
        <Content {...contentProps} frame={FINAL_FRAME} />
      </div>
      {!done && size && (
        <div className="clip-player" aria-hidden="true">
          <Player
            ref={player}
            component={Composition}
            inputProps={{ content: Content, contentProps }}
            durationInFrames={duration}
            fps={FPS}
            compositionWidth={size.width}
            compositionHeight={size.height}
            style={size}
            autoPlay
            loop={false}
            moveToBeginningWhenEnded={false}
            controls={false}
            clickToPlay={false}
            numberOfSharedAudioTags={0}
            initiallyMuted
            overflowVisible
            acknowledgeRemotionLicense
          />
        </div>
      )}
    </div>
  );
}
