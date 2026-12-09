import React from 'react';
import { PLAYER_CLASS_LIST, type PlayerClassDef, type PlayerClassId } from '../game/classes';

interface ClassSelectModalProps {
  currentClass: PlayerClassId;
  required: boolean;
  touchControlsActive?: boolean;
  onSelectClass: (cls: PlayerClassId) => void;
  onClose: () => void;
}

const ClassCrestIcon: React.FC<{ id: PlayerClassId; accent: string }> = ({ id, accent }) => {
  if (id === 'swordsman') {
    return (
      <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-hidden="true">
        <circle cx="32" cy="32" r="29" fill="rgba(232,193,102,0.10)" stroke={accent} strokeWidth="1.5" />
        <path
          d="M45 13l6 6-24 24 5 5-3.5 3.5-5.5-5.5-7 7-5-5 7-7-5.5-5.5L16 32l5 5 24-24z"
          fill={accent}
          stroke="#0c101b"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M23 41l20-20" stroke="#fff4d1" strokeWidth="1.4" strokeLinecap="round" opacity="0.85" />
      </svg>
    );
  }
  if (id === 'archer') {
    return (
      <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-hidden="true">
        <circle cx="32" cy="32" r="29" fill="rgba(104,217,154,0.10)" stroke={accent} strokeWidth="1.5" />
        <path
          d="M21 15c13 5 22 14 27 27"
          fill="none"
          stroke="#d9a066"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <line x1="21" y1="15" x2="48" y2="42" stroke="#dce8f5" strokeWidth="1.2" opacity="0.7" />
        <line x1="16" y1="48" x2="47" y2="17" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
        <polygon points="49,15 40,17 47,24" fill="#d9ffea" />
        <path d="M14 44l6 6M18 40l6 6" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'wizard') {
    return (
      <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-hidden="true">
        <circle cx="32" cy="32" r="29" fill="rgba(120,184,255,0.12)" stroke={accent} strokeWidth="1.5" />
        <line x1="18" y1="49" x2="39" y2="28" stroke="#9e7450" strokeWidth="3.4" strokeLinecap="round" />
        <path
          d="M36 22c1-6 6-10 12-9 2 6-1 11-7 13"
          fill="none"
          stroke="#e8c166"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <polygon points="44,13 50,20 44,27 38,20" fill={accent} stroke="#dff2ff" strokeWidth="1.4" />
        <circle cx="44" cy="20" r="3" fill="#ffffff" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="rgba(224,138,88,0.12)" stroke={accent} strokeWidth="1.5" />
      <path
        d="M19 16h26v16c0 10-6.5 16.5-13 20-6.5-3.5-13-10-13-20V16z"
        fill="#263148"
        stroke={accent}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M32 20v26M23 29h18" stroke="#f2cf88" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
};

const StatMeter: React.FC<{ label: string; value: number; accent: string }> = ({
  label,
  value,
  accent,
}) => (
  <div className="flex items-center justify-between gap-2 text-[11px]">
    <span className="uppercase tracking-[0.12em] text-[#9eb0cf] font-semibold w-16">{label}</span>
    <div className="flex items-center gap-1 flex-1 justify-end">
      {[1, 2, 3, 4, 5].map((pip) => (
        <span
          key={pip}
          className="h-1.5 w-5 rounded-[2px] border"
          style={{
            backgroundColor: pip <= value ? accent : 'rgba(255,255,255,0.08)',
            borderColor: pip <= value ? accent : 'rgba(255,255,255,0.14)',
          }}
        />
      ))}
    </div>
  </div>
);

const ClassCard: React.FC<{
  cls: PlayerClassDef;
  isCurrent: boolean;
  required: boolean;
  onSelect: () => void;
}> = ({ cls, isCurrent, required, onSelect }) => {
  const showCurrent = !required && isCurrent;
  return (
    <div
      className="flex flex-col justify-between rounded-xl border p-4 shadow-[0_14px_34px_rgba(0,0,0,0.62)] transition-transform duration-150 hover:-translate-y-0.5"
      style={{
        background: 'rgba(13, 18, 31, 0.96)',
        borderColor: showCurrent ? cls.accentHex : `${cls.accentHex}55`,
      }}
    >
      <div>
        {/* Header with Emblem & Class Name */}
        <div className="flex items-start gap-3 mb-3">
          <ClassCrestIcon id={cls.id} accent={cls.accentHex} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span
                className="text-[10px] font-bold uppercase tracking-[0.16em] truncate"
                style={{ color: cls.accentHex }}
              >
                {cls.archetype}
              </span>
              {showCurrent && (
                <span className="text-[10px] font-mono-num uppercase tracking-wider text-[#f3e6c4] border border-[#e5c16b]/60 px-1.5 py-0.5 rounded-xs">
                  Active
                </span>
              )}
            </div>
            <h3 className="font-display text-lg font-bold text-[#fff6df] leading-tight mt-0.5">
              {cls.name}
            </h3>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[#c6d3e8] mb-3.5 min-h-[34px]">{cls.tagline}</p>

        {/* Stat Bars */}
        <div className="rounded-lg bg-white/4 border border-white/8 p-2.5 flex flex-col gap-1.5 mb-3.5">
          <StatMeter label="HP" value={cls.ratings.hp} accent={cls.accentHex} />
          <StatMeter label="Attack" value={cls.ratings.attack} accent={cls.accentHex} />
          <StatMeter label="Defense" value={cls.ratings.defense} accent={cls.accentHex} />
          <StatMeter label="Mobility" value={cls.ratings.mobility} accent={cls.accentHex} />
          {cls.usesMana && (
            <div className="pt-1 mt-0.5 border-t border-white/8 flex items-center justify-between text-[10px] text-[#8bc4ff] font-mono-num">
              <span>ARCANE RESOURCE</span>
              <span className="font-bold">{cls.baseMaxMana} MANA</span>
            </div>
          )}
        </div>

        {/* Combat Kit Breakdown */}
        <div className="flex flex-col gap-2 mb-4 text-[11px] leading-snug">
          <div className="rounded-md bg-white/4 border border-white/8 px-2.5 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#fff3d1]">{cls.skills.lightName}</span>
              <span className="font-mono-num text-[10px] text-[#e5c16b] shrink-0">LMB / F</span>
            </div>
            <p className="text-[#aebed8] mt-0.5">{cls.skills.lightDesc}</p>
          </div>
          <div className="rounded-md bg-white/4 border border-white/8 px-2.5 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#fff3d1]">{cls.skills.heavyName}</span>
              <span className="font-mono-num text-[10px] text-[#e5c16b] shrink-0">Hold / R</span>
            </div>
            <p className="text-[#aebed8] mt-0.5">{cls.skills.heavyDesc}</p>
          </div>
          <div className="rounded-md bg-white/4 border border-white/8 px-2.5 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#fff3d1]">{cls.skills.defenseName}</span>
              <span className="font-mono-num text-[10px] text-[#8ad8ff] shrink-0">RMB</span>
            </div>
            <p className="text-[#aebed8] mt-0.5">{cls.skills.defenseDesc}</p>
          </div>
        </div>
      </div>

      {/* Primary Action Button */}
      <button
        type="button"
        data-class-select={cls.id}
        onClick={onSelect}
        className="w-full min-h-[44px] py-2.5 px-3 rounded-lg text-xs font-bold uppercase tracking-[0.14em] transition-opacity hover:opacity-95 active:scale-[0.99] cursor-pointer"
        style={{
          backgroundColor: cls.accentHex,
          color: '#10141f',
        }}
      >
        {showCurrent ? `Continue as ${cls.shortName}` : `Choose ${cls.shortName}`}
      </button>
    </div>
  );
};

export const ClassSelectModal: React.FC<ClassSelectModalProps> = ({
  currentClass,
  required,
  touchControlsActive = false,
  onSelectClass,
  onClose,
}) => {
  return (
    <div
      data-ui-interactive="true"
      data-testid="class-select-modal"
      className="fixed inset-0 z-50 overflow-y-auto custom-scroll safe-area-pad select-none"
      style={{ background: 'rgba(6, 9, 16, 0.90)' }}
    >
      <div className="min-h-full flex flex-col items-center justify-center p-3 sm:p-6">
        <div className="w-full max-w-[1160px] flex flex-col items-center my-auto">
          <div className="text-center mb-4 sm:mb-5 max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#e8c166]">
              {required ? 'Summoning Circle · Awakening' : 'Elderbrook Class Shrine'}
            </p>
            <h2 className="font-display text-xl sm:text-4xl font-bold tracking-[0.06em] text-[#fff6df] mt-1">
              Choose Your Hero&apos;s Blessing
            </h2>
            <p className="text-xs sm:text-sm text-[#c4d2e8] mt-1.5">
              {required
                ? 'Bind your spirit to one of Aethelgaard’s four starter callings. You can switch anytime at the Class Shrine without losing levels or quests.'
                : 'Change your calling freely — your Hero level, XP, inventory, and quest progress are always preserved.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5 w-full">
            {PLAYER_CLASS_LIST.map((cls) => (
              <ClassCard
                key={cls.id}
                cls={cls}
                isCurrent={cls.id === currentClass}
                required={required}
                onSelect={() => onSelectClass(cls.id)}
              />
            ))}
          </div>

          <div className="mt-4 pb-2 flex flex-wrap items-center justify-center gap-3 sm:gap-4 text-xs text-[#9cb0d4] text-center">
            {touchControlsActive ? (
              <span>
                Touch Controls: <strong className="text-[#f0cf82]">Tap Attack</strong> Light ·{' '}
                <strong className="text-[#f0cf82]">Hold Attack</strong> Heavy ·{' '}
                <strong className="text-[#8ad8ff]">Guard/Aim/Ward</strong> Skill ·{' '}
                <strong className="text-[#8ad8ff]">Dodge</strong> Roll ·{' '}
                <strong className="text-[#f0cf82]">Lock</strong> Target
              </span>
            ) : (
              <span>
                Unified Controls: <strong className="text-[#f0cf82] font-mono-num">LMB/F</strong> Light ·{' '}
                <strong className="text-[#f0cf82] font-mono-num">Hold LMB/R</strong> Heavy ·{' '}
                <strong className="text-[#8ad8ff] font-mono-num">RMB</strong> Skill ·{' '}
                <strong className="text-[#8ad8ff] font-mono-num">Alt/C</strong> Dodge ·{' '}
                <strong className="text-[#f0cf82] font-mono-num">V</strong> Lock-On
              </span>
            )}
            {!required && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-white/20 bg-white/8 hover:bg-white/14 text-xs font-semibold text-[#e6ecf7] cursor-pointer"
              >
                Keep Current Class {!touchControlsActive ? '[ESC]' : ''}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
