
import { useState } from "react";
import "../Styles/VideoBackground.css";

export default function VideoBackground() {
  const [playbackId, setPlaybackId] = useState(0);

  return (
    <div className="video-background">
      <video
        key={playbackId}
        autoPlay
        muted
        playsInline
        preload="auto"
        onEnded={() => setPlaybackId((id) => id + 1)}
        onError={(event) => {
          console.error("Background video playback failed.", event.currentTarget.error);
        }}
      >
        <source
          src="/website-background.webm"
          type="video/webm"
        />
      </video>
      <div className="video-overlay" />
    </div>
  );
}