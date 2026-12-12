import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import type { IconName, ProtectionStatus } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { Empty, ScreenHead } from '../components/ui';
import { timeAgo } from '../lib/format';
import { useStore } from '../state';
import './system.css';
import { getLocale, t } from '../i18n';

const SIZE = 160;
const STROKE = 12;
const R = (SIZE - STROKE) / 2 - 2;
const C = 2 * Math.PI * R;
const WEEK = 7 * 24 * 3600 * 1000;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function useCountUp(target: number, ms = 1200) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (prefersReducedMotion()) {
      setN(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setN(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return n;
}

type Level = 'good' | 'warn' | 'bad';

function ScoreRing({ score, level }: { score: number; level: Level }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const grad = `sy-ring-grad-${uid}`;
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const [drawn, setDrawn] = useState(0);
  const [still] = useState(prefersReducedMotion);
  const shown = useCountUp(clamped);

  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(clamped));
    return () => cancelAnimationFrame(id);
  }, [clamped]);

  const c = SIZE / 2;
  return (
    <div className={`sy-ring is-${level}`} role="img" aria-label={`Protection score ${clamped} out of 100`}>
      <span className="sy-ring-glow" aria-hidden="true" />
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} aria-hidden="true">
        <defs>
          <linearGradient id={grad} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2b4cff" />
            <stop offset="0.5" stopColor="#8a5cff" />
            <stop offset="1" stopColor="#ff5d8f" />
            {!still && (
              <animateTransform
                attributeName="gradientTransform"
                type="rotate"
                values="0 0.5 0.5;360 0.5 0.5"
                dur="9s"
                repeatCount="indefinite"
              />
            )}
          </linearGradient>
        </defs>
        <circle className="track" cx={c} cy={c} r={R} fill="none" strokeWidth={STROKE} />
        <circle
          className="arc"
          cx={c}
          cy={c}
          r={R}
          fill="none"
          stroke={`url(#${grad})`}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - drawn / 100)}
        />
      </svg>
      <div className="sy-ring-in">
        <strong>{shown}</strong>
        <span>/ 100</span>
      </div>
    </div>
  );
}

type Tri = 'on' | 'off' | 'unknown';

function triTag(v: Tri, labels: [string, string] = [t('on'), t('off')]) {
  if (v === 'on') return <span className="tag sy-on">{labels[0]}</span>;
  if (v === 'off') return <span className="tag sy-offt">{labels[1]}</span>;
  return <span className="tag">{t('unknown')}</span>;
}

const tri = (b: boolean | null): Tri => (b === null ? 'unknown' : b ? 'on' : 'off');

function zhProtectionText(text: string): string {
  const map: Record<string, string> = {
    'Antivirus is on': '防病毒已开启',
    'Antivirus is off': '防病毒已关闭',
    'Real-time protection is on': '实时保护已开启',
    'Real-time protection is off': '实时保护已关闭',
    'Firewall is on': '防火墙已开启',
    'Firewall is off': '防火墙已关闭',
    'Could not read antivirus status': '无法读取防病毒状态',
    'Could not read firewall status': '无法读取防火墙状态',
    'Could not find XProtect': '未找到 XProtect',
    'Gatekeeper is on': 'Gatekeeper 已开启',
    'Gatekeeper is off': 'Gatekeeper 已关闭',
    'Could not read Gatekeeper status': '无法读取 Gatekeeper 状态',
    'System Integrity Protection is on': '系统完整性保护已开启',
    'System Integrity Protection is off': '系统完整性保护已关闭',
  };
  if (map[text]) return map[text];
  if (/^Virus definitions updated /.test(text)) return text.replace('Virus definitions updated ', '病毒库更新于 ');
  if (/^Last scan /.test(text)) return text.replace('Last scan ', '上次扫描于 ');
  if (/^XProtect/.test(text)) return text.replace('updated ', '更新于 ');
  if (/Firewall is off for /.test(text)) return text.replace('Firewall is off for ', '防火墙已关闭：') + ' 网络';
  return text;
}

export default function Protection() {
  const { toast } = useStore();
  const zh = getLocale() === 'zh-CN';
  const [status, setStatus] = useState<ProtectionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      setStatus(await api.protection());
    } catch (e) {
      setFailed(true);
      toast(e instanceof Error ? e.message : t('couldNotCheckProtection'), 'err');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const head = (
    <ScreenHead title={t('protection')} sub={getLocale() === 'zh-CN' ? '快速检查系统内置的安全保护状态。' : 'A quick look at the security your system already has built in.'} />
  );

  if (!status) {
    return (
      <div className="screen sy-screen">
        {head}
        <div className="card-w">
          {loading || !failed ? (
            <div className="sy-center">
              <span className="spinner" />
              {t('checkingProtection')}
            </div>
          ) : (
            <Empty icon="warning" title={t('couldNotCheckProtection')} text={zh ? '发生阻断，请稍后再试。' : 'Something blocked the check. Try again in a moment.'}>
              <button type="button" className="btn" onClick={() => void load()}>
                {t('tryAgain')}
              </button>
            </Empty>
          )}
        </div>
      </div>
    );
  }

  const now = Date.now();
  const defsFresh: Tri = status.definitionsUpdated === null ? 'unknown' : now - status.definitionsUpdated < WEEK ? 'on' : 'off';
  const scanFresh: Tri = status.lastScan === null ? 'unknown' : now - status.lastScan < 4 * WEEK ? 'on' : 'off';
  const issues = [!status.enabled, status.realtime === false, status.firewall === false, defsFresh === 'off'].filter(Boolean).length;
  const level: Level = issues === 0 && status.score >= 80 ? 'good' : !status.enabled || issues > 1 ? 'bad' : 'warn';

  const facts: { label: string; state: Tri }[] = [
    { label: status.enabled ? t('antivirusOn') : t('antivirusOff'), state: status.enabled ? 'on' : 'off' },
  ];
  if (status.realtime !== null) facts.push({ label: status.realtime ? t('realtimeOn') : t('realtimeOff'), state: tri(status.realtime) });
  if (status.firewall !== null) facts.push({ label: status.firewall ? t('firewallOn') : t('firewallOff'), state: tri(status.firewall) });
  if (status.definitionsUpdated) facts.push({ label: `${t('updatedAgo')} ${timeAgo(status.definitionsUpdated, now)}`, state: defsFresh });

  const rows: { icon: IconName; label: string; detail: string; state: Tri; tag: ReactNode }[] = [
    {
      icon: 'shield',
      label: t('antivirus'),
      detail: status.provider,
      state: status.enabled ? 'on' : 'off',
      tag: triTag(status.enabled ? 'on' : 'off'),
    },
    {
      icon: 'spark',
      label: t('realtimeProtection'),
      detail: zh ? '在文件打开或下载时立即检查' : 'Checks files the moment they are opened or downloaded',
      state: tri(status.realtime),
      tag: triTag(tri(status.realtime)),
    },
    {
      icon: 'globe',
      label: t('firewall'),
      detail: zh ? '阻止不需要的网络连接' : 'Blocks unwanted network connections',
      state: tri(status.firewall),
      tag: triTag(tri(status.firewall)),
    },
    {
      icon: 'clock',
      label: t('definitionsUpdated'),
      detail: status.definitionsUpdated ? timeAgo(status.definitionsUpdated, now) : t('notReported'),
      state: defsFresh,
      tag: triTag(defsFresh, [t('upToDate'), t('outOfDate')]),
    },
    {
      icon: 'scan',
      label: t('lastScan'),
      detail: status.lastScan ? timeAgo(status.lastScan, now) : t('notReported'),
      state: scanFresh,
      tag: triTag(scanFresh, [t('recent'), t('aWhileAgo')]),
    },
  ];

  return (
    <div className="screen sy-screen">
      {head}

      <section className={`card-w sy-hero is-${level} rise`} style={{ animationDelay: '0.06s' }}>
        <div className="sy-hero-in">
          <div className="sy-hero-ring">
            <ScoreRing score={status.score} level={level} />
          </div>
          <div className="sy-hero-text">
            <span className={`eyebrow${level === 'warn' ? ' sy-warn' : level === 'bad' ? ' sy-bad' : ''}`}>
              <span className="dot" />
              {level === 'good' ? t('youAreProtected') : level === 'warn' ? t('mostlyProtected') : t('needsAttention')}
            </span>
            <h2>{zh
              ? status.provider === 'Microsoft Defender' ? 'Microsoft Defender'
                : status.provider === 'XProtect + Gatekeeper' ? 'XProtect + Gatekeeper'
                  : status.provider === 'Unknown' ? '未知' : status.provider
              : status.provider}</h2>
            <ul className="sy-facts" aria-label={t('summary')}>
              {facts.map((f) => (
                <li key={f.label} className={`is-${f.state}`}>
                  <i />
                  {f.label}
                </li>
              ))}
            </ul>
            <p>
              {t('protectionParagraph')}
            </p>
            <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
              {loading ? <span className="spinner" /> : <Icon name="history" />}
              {loading ? t('checking') : t('checkAgain')}
            </button>
          </div>
        </div>
      </section>

      <section className="card-w panel rise" style={{ animationDelay: '0.12s' }}>
        <div className="sy-sec-head">
          <h2>{t('protectionStatus')}</h2>
          <span className="grow" />
          <span className={`sy-count${issues ? ' sy-count-warn' : ''}`}>{issues === 0 ? t('allGood') : `${issues} ${t('lookAtCount')}`}</span>
        </div>
        <div className="list sy-status">
          {rows.map((r) => (
            <div key={r.label} className={`row is-${r.state}`}>
              <span className={`chip-ico sy-st-${r.state}`}>
                <Icon name={r.icon} />
              </span>
              <div className="grow">
                <div className="title">{r.label}</div>
                <div className="sub" title={r.detail}>
                  {r.detail}
                </div>
              </div>
              {r.tag}
            </div>
          ))}
        </div>
      </section>

      {status.notes.length > 0 && (
        <section className="card-w panel rise" style={{ animationDelay: '0.18s' }}>
          <div className="sy-sec-head">
            <h2>{t('notes')}</h2>
          </div>
          <ul className="sy-notes">
            {status.notes.map((n, i) => (
              <li key={i}>
                <Icon name="spark" />
                <span>{zh ? zhProtectionText(n) : n}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
