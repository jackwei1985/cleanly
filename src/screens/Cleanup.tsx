import { useEffect, useMemo, useRef, useState } from 'react';
import type { JunkCategory } from '../../shared/types';
import { Icon } from '../components/Icon';
import { CleanButton, Empty, Progress, ScreenHead } from '../components/ui';
import { formatBytes, shortPath, splitBytes, sum } from '../lib/format';
import { useStore } from '../state';
import './files.css';
import { getLocale, t } from '../i18n';

const isPermanent = (c: JunkCategory) => /recycle|trash/i.test(`${c.id} ${c.name}`);

const junkName = (c: JunkCategory) => {
  if (getLocale() !== 'zh-CN') return c.name;
  const names: Record<string, string> = {
    'win-temp': '临时文件',
    'win-system-temp': 'Windows 临时文件',
    'browser-cache': '浏览器缓存',
    'app-cache': '应用缓存',
    'crash-reports': '崩溃转储与错误报告',
    'win-update': 'Windows 更新下载',
    'dev-cache': '开发者缓存',
    'recycle-bin': '回收站',
    'trash': '废纸篓',
    'mac-caches': '用户缓存',
    'mac-logs': '日志',
    'xcode': 'Xcode 清理残留',
    'linux-cache': '用户缓存',
    'old-downloads': '旧下载',
  };
  return names[c.id] ?? c.name;
};

const junkDescription = (c: JunkCategory) => {
  if (getLocale() !== 'zh-CN') return c.description;
  const descriptions: Record<string, string> = {
    'win-temp': '安装程序和应用留下的临时文件。最近一天修改过的内容会保留。',
    'win-system-temp': '系统级临时文件。正在使用的文件会保留。',
    'browser-cache': '浏览器缓存会在使用时重新生成。登录信息和历史记录不会删除。',
    'app-cache': 'Discord、Slack、Teams、Spotify、VS Code 和 Zoom 会自行重建这些缓存。',
    'crash-reports': '应用崩溃后留下的内存转储和错误报告。',
    'win-update': '已应用更新的安装文件。移除可能需要管理员权限。',
    'dev-cache': 'npm、pip、Yarn、pnpm 和 Gradle 缓存。下次安装时会重新下载。',
    'recycle-bin': '已删除的文件。清空后会永久删除。',
    'trash': '已删除的文件。清空后会永久删除。',
    'mac-caches': '应用用来提升加载速度的缓存，应用需要时会重新生成。',
    'mac-logs': '应用随时间写入的诊断日志。',
    'xcode': 'DerivedData、旧设备支持文件和模拟器缓存。Xcode 会按需重建。',
    'linux-cache': '应用用来提升加载速度的缓存，应用需要时会重新生成。',
    'old-downloads': '下载文件夹中超过 90 天未修改的旧文件。移除后会进入回收站，可恢复。',
  };
  return descriptions[c.id] ?? c.description;
};

export default function Cleanup() {
  const { junk, scanning, smartScan, progress, cleaning, cleanJunk, system, settings, toast } = useStore();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);

  // scan once on arrival; a failed scan leaves the retry button below instead of looping
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || junk || scanning) return;
    asked.current = true;
    void smartScan();
  }, [junk, scanning, smartScan]);

  // a fresh scan result resets the selection to the safe categories
  useEffect(() => {
    setSelected(new Set((junk ?? []).filter((c) => c.safe && c.size > 0).map((c) => c.id)));
    setConfirming(false);
  }, [junk]);

  const items = useMemo(() => [...(junk ?? [])].sort((a, b) => Number(b.safe) - Number(a.safe) || b.size - a.size), [junk]);
  const chosen = items.filter((c) => selected.has(c.id) && c.size > 0);
  const total = sum(chosen.map((c) => c.size));
  const files = sum(chosen.map((c) => c.count));
  const hasPermanent = chosen.some(isPermanent);
  const cleanable = items.filter((c) => c.size > 0);
  const allOn = cleanable.length > 0 && cleanable.every((c) => selected.has(c.id));
  const home = system?.homeDir;
  const scanProg = progress?.task === 'junk' ? progress : null;
  const cleanProg = progress?.task === 'clean' ? progress : null;

  const toggle = (id: string) => {
    setDone(false);
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const toggleAll = () => setSelected(allOn ? new Set() : new Set(cleanable.map((c) => c.id)));

  const run = async () => {
    setConfirming(false);
    const ids = chosen.map((c) => c.id);
    const result = await cleanJunk(ids);
    if (!result) return;
    setDone(true);
    const extra = result.skipped.length
      ? ` · ${result.skipped.slice(0, 2).join(', ')}`
      : result.failed > 0
        ? ` · ${result.failed} in use, skipped`
        : '';
    toast(`Freed ${formatBytes(result.freed)}${extra}`);
  };

  const start = () => {
    if (!chosen.length) return;
    if (settings?.confirmBeforeClean === false) void run();
    else setConfirming(true);
  };

  const big = splitBytes(total);

  return (
    <div className="screen">
      <ScreenHead title={t('cleanup')} sub={getLocale() === 'zh-CN' ? '缓存、临时文件和日志可以由应用重新生成，安全项目已为你选中。' : 'Caches, temp files and logs your apps rebuild on their own. Safe items are picked for you.'}>
        <div className="fx-head-actions">
          <button type="button" className="btn small" onClick={() => void smartScan()} disabled={scanning || cleaning}>
            {scanning ? <span className="spinner" /> : <Icon name="scan" />}
            {scanning ? t('scanning') : t('rescan')}
          </button>
        </div>
      </ScreenHead>

      {!junk && scanning && (
        <section className="card-w rise">
          <div className="fx-wait">
            <span className="orb">
              <Icon name="broom" />
            </span>
            <h3>{t('lookingForJunk')}</h3>
            <p>{scanProg?.phase ?? 'Checking caches, temp folders and logs'}</p>
            <Progress value={scanProg && scanProg.total > 0 ? scanProg.done / scanProg.total : undefined} />
            {scanProg?.current && <div className="cur">{shortPath(scanProg.current, home)}</div>}
          </div>
        </section>
      )}

      {!junk && !scanning && (
        <section className="card-w rise">
          <Empty icon="scan" title={t('noScanYet')} text={getLocale() === 'zh-CN' ? '运行快速扫描以查看可以清理的内容。' : 'Run a quick scan to see what can be cleaned.'}>
            <button type="button" className="btn primary" onClick={() => void smartScan()}>
              <Icon name="scan" /> {t('scanNow')}
            </button>
          </Empty>
        </section>
      )}

      {junk && (
        <section className="card-w fx-panel rise" style={{ animationDelay: '0.06s' }}>
          {scanning && (
            <div className="fx-strip">
              <span className="spinner" />
              <span>{scanProg?.phase ?? 'Rescanning'}</span>
              <Progress value={scanProg && scanProg.total > 0 ? scanProg.done / scanProg.total : undefined} />
            </div>
          )}
          <div className="fx-panel-head">
            <h2>{t('whatFound')}</h2>
            <span className="fx-count">
              {cleanable.length} / {items.length}
            </span>
            <span className="grow" />
            <button type="button" className="fx-link" onClick={toggleAll} disabled={!cleanable.length || cleaning}>
              {allOn ? t('selectNone') : t('selectAll')}
            </button>
          </div>
          {cleanable.length === 0 && !scanning ? (
            <Empty icon="check" title={t('allClean')} text={t('nothingToRemove')} />
          ) : (
            <div className="list fx-list">
              {items.map((c) => {
                const empty = c.size <= 0;
                const on = selected.has(c.id) && !empty;
                const perm = isPermanent(c);
                return (
                  <label key={c.id} className={`row${on ? ' on' : ''}${empty ? ' off' : ''}`}>
                    <input type="checkbox" className="check" checked={on} disabled={empty || cleaning} onChange={() => toggle(c.id)} aria-label={c.name} />
                    <span className={`chip-ico${perm ? ' warm' : c.safe ? '' : ' mute'}`}>
                      <Icon name={c.icon} />
                    </span>
                    <div className="grow">
                      <div className="title">{junkName(c)}</div>
                      <div className="fx-desc">{junkDescription(c)}</div>
                      <div className="sub mono" title={c.locations.join('\n')}>
                        {c.locations.map((l) => shortPath(l, home)).join('  ·  ')}
                      </div>
                    </div>
                    <div className="tags">
                      {perm && (
                        <span className="tag keep">
                          <Icon name="warning" />
                          {t('permanent')}
                        </span>
                      )}
                      {!empty && <span className={`tag ${c.safe ? 'safe' : 'review'}`}>{c.safe ? t('safe') : t('review')}</span>}
                    </div>
                    <span className="size">{empty ? 'Clean' : formatBytes(c.size)}</span>
                  </label>
                );
              })}
            </div>
          )}
        </section>
      )}

      {junk && cleanable.length > 0 && (
        confirming ? (
          <div className="fx-dock" role="alertdialog" aria-label={getLocale() === 'zh-CN' ? '确认清理' : 'Confirm cleanup'}>
            <span className={`chip-ico${hasPermanent ? ' warm' : ''}`}>
              <Icon name={hasPermanent ? 'warning' : 'broom'} />
            </span>
            <div className="grow">
              <div className="fx-dock-q">{getLocale() === 'zh-CN' ? `删除 ${formatBytes(total)} 的缓存和垃圾文件？` : `Delete ${formatBytes(total)} of caches and junk?`}</div>
              {hasPermanent ? (
                <div className="fx-dock-note warn">{getLocale() === 'zh-CN' ? '包括清空回收站，此操作无法撤销。' : "Includes emptying the Trash. That part can't be undone."}</div>
              ) : (
                <div className="fx-dock-note">{getLocale() === 'zh-CN' ? '应用需要时会重新生成这些文件。' : 'They rebuild themselves when apps need them.'}</div>
              )}
            </div>
            <button type="button" className="btn ghost" onClick={() => setConfirming(false)}>
              {t('cancel')}
            </button>
            <button type="button" className={`btn primary${hasPermanent ? ' danger' : ''}`} onClick={() => void run()} autoFocus>
              {t('delete')}
            </button>
          </div>
        ) : (
          <div className="fx-dock">
            <div className="grow">
              <div className="fx-dock-num">
                {big.value}
                <small>{big.unit} selected</small>
              </div>
              <div className="fx-dock-sub">
                {cleaning
                  ? cleanProg?.phase ?? 'Cleaning'
                  : `${chosen.length} ${chosen.length === 1 ? 'category' : 'categories'} · ${files.toLocaleString()} items`}
              </div>
            </div>
            {cleaning && <Progress value={cleanProg && cleanProg.total > 0 ? cleanProg.done / cleanProg.total : undefined} />}
            <CleanButton
              label={cleaning ? 'Cleaning' : done && !chosen.length ? 'Done' : 'Clean'}
              sub={formatBytes(total)}
              busy={cleaning}
              done={done && !chosen.length}
              disabled={!chosen.length || scanning}
              onClick={start}
            />
          </div>
        )
      )}
    </div>
  );
}
