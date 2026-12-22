import { Catalog } from './Catalog';
import { motion } from 'motion/react';
import { Button, Stars } from '../design/ui';

interface Props {
  mode: 'sandbox' | 'mission'; onMode: (m: 'sandbox' | 'mission') => void;
  stars: number; maxStars: number;
  muted: boolean; onMute: () => void;
  onHelp: () => void;
}

export function TopBar({ mode, onMode, stars, maxStars, muted, onMute, onHelp }: Props) {
  return (
    <header className="topbar">
      <div className="logo" aria-label="ChipForge">
        {'CHIPFORGE'.split('').map((c, i) => (
          <motion.span key={i} initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
            transition={{ delay: i * 0.04, type: 'spring', stiffness: 600, damping: 15 }}
            whileHover={{ y: -8 }} style={{ color: i < 4 ? 'var(--accent)' : 'var(--logo-2)' }}>
            {c}
          </motion.span>
        ))}
        <small>bit workshop</small>
      </div>


      <div className="tabs" style={{ marginLeft: 'auto' }}>
        <Button active={mode === 'mission'} variant={mode === 'mission' ? 'primary' : 'default'} onClick={() => onMode('mission')}>▶ Missões</Button>
        <Button active={mode === 'sandbox'} variant={mode === 'sandbox' ? 'accent' : 'default'} onClick={() => onMode('sandbox')}>✎ Livre</Button>
        <Catalog />
      </div>

      <div className="hud">
        <span className="hud__stars"><Stars n={1} max={1} /> {String(stars).padStart(2, '0')}/{maxStars}</span>
        <Button size="icon" onClick={onMute} title="Som">{muted ? '🔇' : '🔊'}</Button>
        <Button size="icon" onClick={onHelp} title="Ajuda">?</Button>
      </div>
    </header>
  );
}
