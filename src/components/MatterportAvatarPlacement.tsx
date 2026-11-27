import { useEffect, useRef, useState, type RefObject } from "react";
import type { MpSdk } from "@matterport/sdk";
import { finiteCinematicPosition, sweepAliases } from "../lib/cinematic-camera";
import { t } from "../i18n";
import type { createProjectedAvatar } from "../lib/matterport-avatar-overlay";

type Sweep = MpSdk.Sweep.ObservableSweepData;

function floorPoint(sweep: Sweep) {
  if (finiteCinematicPosition(sweep.puckPosition)) return sweep.puckPosition;
  if (finiteCinematicPosition(sweep.position))
    return { ...sweep.position, y: sweep.position.y - 1.55 };
}

export function MatterportAvatarPlacement({
  sdk,
  iframe,
  currentSweep,
  sweeps,
  reducedMotion,
  onError,
}: {
  sdk: MpSdk;
  iframe: RefObject<HTMLIFrameElement | null>;
  currentSweep: RefObject<Sweep | null>;
  sweeps: RefObject<Sweep[]>;
  reducedMotion: boolean;
  onError: (message: string) => void;
}) {
  const [status, setStatus] = useState("Loading walking guide…");
  const [hasGuide, setHasGuide] = useState(false);
  const focusGuide = useRef<(() => void) | undefined>(undefined);
  const followGuide = useRef<(() => void) | undefined>(undefined);
  const avatarButton = useRef<HTMLButtonElement>(null);
  const avatarCanvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    let following = false;
    let frame = 0;
    let previous: Sweep | undefined;
    let source: Sweep | undefined;
    let lead: Sweep | undefined;
    let pose: MpSdk.Camera.Pose | undefined;
    let avatar: Awaited<ReturnType<typeof createProjectedAvatar>> | undefined;
    setHasGuide(false);
    setStatus("Loading walking guide…");
    const view = iframe.current;
    const button = avatarButton.current;
    const canvas = avatarCanvas.current;
    if (!view || !button || !canvas) return;

    function refresh() {
      frame = 0;
      const observed = currentSweep.current;
      const identifiers = observed ? sweepAliases(observed) : [];
      const here =
        sweeps.current.find((point) =>
          sweepAliases(point).some((id) => identifiers.includes(id)),
        ) ??
        observed ??
        sweeps.current.find((point) =>
          sweepAliases(point).includes(pose?.sweep ?? ""),
        );
      const bounds = iframe.current?.getBoundingClientRect();
      if (!avatar || !here?.id || !pose || !bounds?.width || !bounds.height)
        return;
      const origin = floorPoint(here);
      if (!origin) return;
      if (source?.id === here.id && lead) return;
      const oldLead = lead;
      if (source?.id !== here.id) {
        previous = source;
        source = here;
        lead = undefined;
      }
      const currentPose = pose;
      const neighbors = new Set([
        ...(here.neighbors ?? []),
        ...(observed?.neighbors ?? []),
      ]);
      const candidates = sweeps.current.flatMap((point) => {
        const destination = floorPoint(point);
        if (
          !point.id ||
          point.id === here.id ||
          point.enabled === false ||
          !sweepAliases(point).some((id) => neighbors.has(id)) ||
          !destination ||
          (here.floorInfo?.id &&
            point.floorInfo?.id &&
            here.floorInfo.id !== point.floorInfo.id) ||
          Math.abs(destination.y - origin.y) > 0.75
        )
          return [];
        const center = {
          ...destination,
          y: destination.y + 0.85,
        };
        const screen = sdk.Conversion.worldToScreen(center, currentPose, {
          w: bounds.width,
          h: bounds.height,
        });
        const visible =
          screen &&
          screen.z >= 0 &&
          screen.z <= 1 &&
          screen.x > 0 &&
          screen.x < bounds.width &&
          screen.y > 0 &&
          screen.y < bounds.height;
        return [
          {
            point,
            destination,
            center,
            score:
              (visible
                ? Math.abs(screen.x / bounds.width - 0.5)
                : 2 +
                  Math.hypot(
                    destination.x - origin.x,
                    destination.z - origin.z,
                  ) /
                    100) + (point.id === previous?.id ? 1 : 0),
          },
        ];
      });
      candidates.sort((a, b) => a.score - b.score);
      const next = candidates[0];
      lead = next?.point;
      if (next) {
        avatar.leadTo(next.destination, origin, oldLead?.id === here.id);
        focusGuide.current = () => {
          void sdk.Camera.lookAt(next.center, {
            moveToClosestSweep: false,
          }).catch(() => {
            if (active)
              onError("The viewer could not turn toward the walking guide.");
          });
        };
      } else {
        focusGuide.current = undefined;
        avatar.hide();
      }
      setHasGuide(Boolean(next));
      setStatus(next ? "" : "No connected scan point is available here.");
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(refresh);
    }

    function follow() {
      const next = lead;
      if (
        !active ||
        following ||
        !next ||
        source?.id !== currentSweep.current?.id
      )
        return;
      following = true;
      void sdk.Sweep.moveTo(next.id, {})
        .catch(() => {
          if (active)
            onError("The viewer could not move to the guide’s scan point.");
        })
        .finally(() => {
          following = false;
        });
    }

    const poseSubscription = sdk.Camera.pose.subscribe((value) => {
      pose = value;
      schedule();
    });
    const sweepSubscription = sdk.Sweep.current.subscribe(schedule);
    followGuide.current = follow;
    void import("../lib/matterport-avatar-overlay")
      .then(({ createProjectedAvatar }) =>
        active
          ? createProjectedAvatar(sdk, button, canvas, view, reducedMotion)
          : undefined,
      )
      .then((sceneAvatar) => {
        if (!sceneAvatar) return;
        if (!active) {
          sceneAvatar.dispose();
          return;
        }
        avatar = sceneAvatar;
        setStatus("Finding the next scan point…");
        schedule();
      })
      .catch(() => {
        if (active)
          setStatus("The walking guide could not load in this viewer.");
      });

    return () => {
      active = false;
      focusGuide.current = undefined;
      followGuide.current = undefined;
      button.hidden = true;
      cancelAnimationFrame(frame);
      poseSubscription.cancel();
      sweepSubscription.cancel();
      try {
        avatar?.dispose();
      } catch {
        /* The viewer may already have closed. */
      }
    };
  }, [sdk, iframe, currentSweep, sweeps, reducedMotion, onError]);

  return (
    <>
      <button
        ref={avatarButton}
        type="button"
        hidden
        aria-label={t("Follow walking guide")}
        title={t("Follow walking guide")}
        onClick={() => followGuide.current?.()}
        style={{
          position: "absolute",
          zIndex: 19,
          padding: 0,
          border: 0,
          background: "transparent",
          cursor: "pointer",
        }}
      >
        <canvas
          ref={avatarCanvas}
          aria-hidden="true"
          style={{
            display: "block",
            width: "100%",
            height: "100%",
            filter: "drop-shadow(0 1px 2px #0005)",
          }}
        />
      </button>
      <div className="equipment-placement-actions">
        {hasGuide ? (
          <button
            type="button"
            className="button secondary small"
            onClick={() => focusGuide.current?.()}
          >
            {t("Look at walking guide")}
          </button>
        ) : (
          <p role="status">{t(status)}</p>
        )}
      </div>
    </>
  );
}
