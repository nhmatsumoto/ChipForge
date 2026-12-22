import { motion, AnimatePresence } from 'motion/react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type BtnVariant = 'default' | 'primary' | 'accent' | 'ok' | 'ghost';

export function Button({ variant = 'default', size, icon, active, className = '', children, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'icon'; icon?: ReactNode; active?: boolean }) {
  const cls = ['px-btn', variant !== 'default' && `px-btn--${variant}`, size && `px-btn--${size}`, className].filter(Boolean).join(' ');
  return (
    <button className={cls} aria-pressed={active} {...rest}>
      {icon}
      {children}
    </button>
  );
}

export function Panel({ title, children, className = '', right }: { title?: ReactNode; children: ReactNode; className?: string; right?: ReactNode }) {
  return (
    <motion.section className={`px-panel ${className}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 28 }}>
      {title && (
        <h2 className="px-panel__title">
          <span style={{ flex: 1 }}>{title}</span>
          {right}
        </h2>
      )}
      {children}
    </motion.section>
  );
}

export function Badge({ tone, children }: { tone?: 'ok' | 'danger'; children: ReactNode }) {
  return <span className={`px-badge ${tone ? `px-badge--${tone}` : ''}`}>{children}</span>;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="px-kbd">{children}</kbd>;
}

export function Stars({ n, max = 3, size = 18, animate }: { n: number; max?: number; size?: number; animate?: boolean }) {
  return (
    <span style={{ display: 'inline-flex', gap: 4 }}>
      {Array.from({ length: max }, (_, i) => (
        <motion.span key={i} className={`px-star ${i < n ? '' : 'px-star--off'}`} style={{ fontSize: size, lineHeight: 1 }}
          initial={animate ? { scale: 0, rotate: -180 } : false}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ delay: animate ? 0.25 + i * 0.25 : 0, type: 'spring', stiffness: 500, damping: 14 }}>
          ★
        </motion.span>
      ))}
    </span>
  );
}

/* Bitto — the workshop's chip-bot mascot, drawn from a pixel map. */
const BITTO = [
  '......A.....',
  '......K.....',
  '..KKKKKKKK..',
  '.KBBBBBBBBK.',
  'PKBSSSSSSBKP',
  '.KBSESSESBK.',
  'PKBSSSSSSBKP',
  '.KBSSMMSSBK.',
  'PKBBBBBBBBKP',
  '.KBBBBBBBBK.',
  '..KKKKKKKK..',
  '...P.P..P.P.',
];
const BITTO_COLORS: Record<string, string> = {
  K: 'var(--ink)', B: 'var(--primary)', S: '#0d1f17', E: 'var(--accent)', M: 'var(--ok)', P: '#a9a9b8', A: 'var(--accent)',
};

export function Bitto({ size = 64, mood = 'idle' }: { size?: number; mood?: 'idle' | 'happy' | 'sad' }) {
  const px = size / 12;
  return (
    <motion.svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges"
      animate={mood === 'happy' ? { y: [0, -14, 0], rotate: [0, -6, 6, 0] } : mood === 'sad' ? { x: [0, -4, 4, -4, 0] } : { y: [0, -3, 0] }}
      transition={mood === 'idle' ? { repeat: Infinity, duration: 1.6, ease: 'easeInOut' } : { duration: 0.6 }}>
      {BITTO.flatMap((row, y) => [...row].map((c, x) =>
        c === '.' ? null : <rect key={`${x}-${y}`} x={x * px} y={y * px} width={px} height={px}
          fill={mood === 'sad' && c === 'E' ? 'var(--danger)' : BITTO_COLORS[c]} />))}
    </motion.svg>
  );
}

export function Speech({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <div style={{ flex: 'none' }}><Bitto size={48} /></div>
      <div className="px-panel" style={{ padding: 10, fontSize: 'var(--fs-xs)', lineHeight: 1.7, boxShadow: 'none' }}>{children}</div>
    </div>
  );
}

export function Dialog({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="px-dialog-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="px-panel px-dialog" onClick={(e) => e.stopPropagation()}
            initial={{ scale: 0.6, y: 40 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.8, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
