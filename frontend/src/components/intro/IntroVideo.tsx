import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { IconSound } from "../Icons";

/** Phones get the vertical cut; iPads and computers the 16:9 one. */
const PHONE = "(max-width: 600px)";
const CUT = {
  wide: { src: "/video/intro-16x9.mp4", poster: "/video/intro-16x9.jpg" },
  tall: { src: "/video/intro-9x16.mp4", poster: "/video/intro-9x16.jpg" },
};

/**
 * The 1.5-minute promo clip (Thai voice, Thai captions). Browsers block autoplay with sound, so it starts muted;
 * one tap on "Turn on sound" restarts it from the beginning with sound. Reduced motion: no autoplay, poster only.
 */
export function IntroVideo() {
  const { t } = useI18n();
  const ref = useRef<HTMLVideoElement>(null);
  const [tall, setTall] = useState(() => matchMedia(PHONE).matches);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const m = matchMedia(PHONE);
    const on = () => setTall(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);

  useEffect(() => {
    const v = ref.current;
    if (!v || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    v.muted = true; // React does not reliably write the muted attribute, and autoplay needs it
    v.play().catch(() => {
      /* autoplay refused: the poster and controls stay */
    });
  }, [tall]);

  const withSound = () => {
    const v = ref.current;
    if (!v) return;
    v.muted = false;
    v.currentTime = 0;
    void v.play().catch(() => undefined);
  };

  const cut = tall ? CUT.tall : CUT.wide;
  return (
    <figure className={`intro-video intro-video--${tall ? "tall" : "wide"}`}>
      <div className="intro-video__frame">
        <video
          key={cut.src}
          ref={ref}
          src={cut.src}
          poster={cut.poster}
          muted
          playsInline
          controls
          preload="metadata"
          aria-label={t("intro_video_label")}
          onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
        />
        {muted && (
          <button type="button" className="intro-video__sound" onClick={withSound}>
            <IconSound size={18} /> {t("intro_video_sound")}
          </button>
        )}
      </div>
      <figcaption className="intro-video__cap">{t("intro_video_cap")}</figcaption>
    </figure>
  );
}
