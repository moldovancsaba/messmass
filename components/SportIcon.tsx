// components/SportIcon.tsx
// WHAT: A sport as a solid coloured disc with its icon: the same look as the ClassScout/Sportolok pins.
// WHY: Owner 2026-12-12 (788-791): sport icons replace the per-partner emoji. Colours come from the shared design-system accent palette.
import React from 'react';
import {
  IconBallBasketball, IconBallFootball, IconBallTennis, IconBallVolleyball, IconHandStop, IconHelmet, IconKarate, IconMotorbike,
  IconMusic, IconPlayBasketball, IconPlayHandball, IconPool, IconRipple, IconSteeringWheel, IconSwimming, IconTarget, IconTrophy,
} from '@tabler/icons-react';
import { resolveSportIdentity, type SportIconName } from '@/lib/sportIdentity';
import { accentFill, accentOn } from '@/lib/gdsAccent';

const ICONS: Record<SportIconName, React.ComponentType<{ size?: number | string; stroke?: number }>> = {
  'ball-football': IconBallFootball, 'ball-basketball': IconBallBasketball, helmet: IconHelmet, 'play-handball': IconPlayHandball,
  target: IconTarget, ripple: IconRipple, 'hand-stop': IconHandStop, motorbike: IconMotorbike, 'steering-wheel': IconSteeringWheel, 'ball-volleyball': IconBallVolleyball,
  pool: IconPool, swimming: IconSwimming, karate: IconKarate, 'ball-tennis': IconBallTennis, music: IconMusic,
  'play-basketball': IconPlayBasketball, trophy: IconTrophy,
};

export default function SportIcon({ sport, size = 22, title }: { sport?: string | null; size?: number; title?: string }) {
  const id = resolveSportIdentity(sport);
  const Icon = ICONS[id.icon];
  return (
    <span
      role="img"
      aria-label={title ?? id.key}
      title={title ?? id.key}
      // WHAT: Size and colours come from the sport's data (design-system accent), so they cannot be a fixed CSS class.
      // WHY: One component draws every sport; a class per sport x size would duplicate the palette.
      // eslint-disable-next-line react/forbid-dom-props
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, width: size, height: size, borderRadius: '50%', verticalAlign: 'middle', background: accentFill(id.accent, id.shade), color: accentOn(id.accent) }}
    >
      <Icon size={Math.round(size * 0.62)} stroke={2} />
    </span>
  );
}
