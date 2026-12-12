import { useState } from 'react';
import type { AiProvider, Background, Language, Settings as SettingsData, Theme } from '../../shared/types';
import { api } from '../api';
import { BrandMark, Icon } from '../components/Icon';
import { ScreenHead, Segmented, Toggle } from '../components/ui';
import { useStore } from '../state';
import { getLocale, t } from '../i18n';
import './system.css';

type Patch = Partial<Omit<SettingsData, 'hasClaudeKey' | 'hasOpenAiKey' | 'hasDeepSeekKey'>>;

const BACKGROUNDS: { value: Background; label: string }[] = [
  { value: 'mist', label: 'mist' },
  { value: 'grid', label: 'grid' },
  { value: 'dots', label: 'dots' },
  { value: 'grain', label: 'grain' },
];

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
  { value: 'system', label: '跟随系统' },
];

const LANGUAGES: { value: Language; label: string }[] = [
  { value: 'system', label: '跟随系统 / System' },
  { value: 'zh-CN', label: '中文' },
  { value: 'en', label: 'English' },
];

const SIZES = ['100', '250', '500', '1000'] as const;
type SizeOpt = (typeof SIZES)[number];

const PROVIDERS: { id: AiProvider; name: string; keyUrl: string; keyField: 'hasClaudeKey' | 'hasOpenAiKey' | 'hasDeepSeekKey' }[] = [
  { id: 'claude', name: 'Claude', keyUrl: 'https://console.anthropic.com/settings/keys', keyField: 'hasClaudeKey' },
  { id: 'chatgpt', name: 'ChatGPT', keyUrl: 'https://platform.openai.com/api-keys', keyField: 'hasOpenAiKey' },
  { id: 'deepseek', name: 'DeepSeek', keyUrl: 'https://platform.deepseek.com/api_keys', keyField: 'hasDeepSeekKey' },
];

const PLATFORM: Record<string, string> = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };

function osLabel(platform: string, version: string) {
  const name = getLocale() === 'zh-CN'
    ? ({ win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[platform] ?? platform)
    : (PLATFORM[platform] ?? platform);
  return version.toLowerCase().includes(name.toLowerCase()) ? version : `${name} ${version}`.trim();
}

function KeyRow({ id, name, keyUrl, has }: { id: AiProvider; name: string; keyUrl: string; has: boolean }) {
  const { setApiKey, toast } = useStore();
  const zh = getLocale() === 'zh-CN';
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = async (value: string | null) => {
    setBusy(true);
    try {
      await setApiKey(id, value);
      toast(value ? (zh ? `${name} 密钥已保存` : `${name} key saved`) : (zh ? `${name} 密钥已移除` : `${name} key removed`));
      setEditing(false);
      setKey('');
    } catch (e) {
      toast(e instanceof Error ? e.message : t('couldNotUpdateKey'), 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sy-opt col">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span className="chip-ico">
          <Icon name={has ? 'lock' : 'assist'} />
        </span>
        <div className="grow">
          <b>{name}</b>
          <small>{has ? t('keySaved') : t('noKeyYet')}</small>
        </div>
        <span className={`tag${has ? ' safe' : ''}`}>{has ? t('connected') : t('notSet')}</span>
        {busy && !editing ? (
          <span className="spinner" />
        ) : (
          !editing && (
            <>
              <button type="button" className="btn small" onClick={() => setEditing(true)}>
                {has ? t('replace') : t('addKey')}
              </button>
              {has && (
                <button type="button" className="btn small ghost danger" onClick={() => void apply(null)}>
                  {t('removeKey')}
                </button>
              )}
            </>
          )
        )}
      </div>
      {editing && (
        <div className="sy-keyrow rise">
          <input
            className="input"
            type="password"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder={zh ? `粘贴你的 ${name} 密钥` : `Paste your ${name} key`}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && key.trim()) void apply(key.trim());
              if (e.key === 'Escape') setEditing(false);
            }}
            aria-label={`${name} API key`}
          />
          <button type="button" className="btn small primary" disabled={busy || !key.trim()} onClick={() => void apply(key.trim())}>
            {busy ? <span className="spinner on-ink" style={{ width: 14, height: 14 }} /> : t('save')}
          </button>
          <button type="button" className="btn small ghost" onClick={() => setEditing(false)} disabled={busy}>
            {t('cancel')}
          </button>
          <button
            type="button"
            className="sy-link"
            onClick={() => api.openExternal(keyUrl).catch(() => toast(t('couldNotOpenBrowser'), 'err'))}
          >
            {t('getKey')}
            <Icon name="arrow" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function Settings() {
  const { settings, updateSettings, system, go, toast } = useStore();
  const zh = getLocale() === 'zh-CN';
  const [saving, setSaving] = useState<string | null>(null);

  const save = async (field: string, patch: Patch) => {
    setSaving(field);
    try {
      await updateSettings(patch);
    } catch (e) {
      toast(e instanceof Error ? e.message : t('couldNotSaveSetting'), 'err');
    } finally {
      setSaving(null);
    }
  };

  const spin = (field: string) => (saving === field ? <span className="spinner" style={{ width: 16, height: 16 }} /> : null);

  if (!settings) {
    return (
      <div className="screen">
        <ScreenHead title={t('settings')} />
        <div className="card-w sy-center">
          <span className="spinner" />
          {t('loadingSettings')}
        </div>
      </div>
    );
  }

  const sizeValue = String(settings.largeFileMinMb) as SizeOpt;

  return (
    <div className="screen">
      <ScreenHead title={t('settings')} sub={`${t('changesSaved')}`} />

      <div className="sy-settings sy-stagger">
        <section className="card-w panel">
          <div className="sy-set-head">
            <span className="chip-ico">
              <Icon name="layers" />
            </span>
            <h2>{t('appearance')}</h2>
          </div>
          <div className="sy-opt">
            <div className="grow">
              <b>{t('language')}</b>
              <small>{settings.language === 'system' ? t('system') : settings.language === 'zh-CN' ? '中文' : 'English'}</small>
            </div>
            {spin('language')}
            <Segmented<Language>
              label={t('language')}
              value={settings.language}
              options={LANGUAGES}
              onChange={(v) => void save('language', { language: v })}
            />
          </div>
          <div className="sy-opt">
            <div className="grow">
              <b>{t('themeLabel')}</b>
              <small>{settings.theme === 'system' ? t('themeSystem') : `${t('themeAlways')} ${settings.theme === 'dark' ? t('dark') : t('light')}`}</small>
            </div>
            {spin('theme')}
            <Segmented<Theme>
              label={t('themeLabel')}
              value={settings.theme}
              options={THEMES.map((o) => ({ ...o, label: o.value === 'system' ? t('system') : o.value === 'dark' ? t('dark') : t('light') }))}
              onChange={(v) => void save('theme', { theme: v })}
            />
          </div>
          <div className="sy-opt col">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="grow">
                <b>{t('background')}</b>
                <small>{t('backgroundSub')}</small>
              </div>
              {spin('background')}
              <Segmented<Background>
                label={t('background')}
                value={settings.background}
                options={BACKGROUNDS.map((o) => ({ ...o, label: o.value === 'mist' ? t('mist') : o.value === 'grid' ? t('grid') : o.value === 'dots' ? t('dots') : t('grain') }))}
                onChange={(v) => void save('background', { background: v })}
              />
            </div>
            <div className="sy-swatches" aria-hidden="true">
              {BACKGROUNDS.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  tabIndex={-1}
                  className={`sy-swatch ${b.value}`}
                  aria-pressed={settings.background === b.value}
                  onClick={() => void save('background', { background: b.value })}
                >
                  <span>{b.label}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="card-w panel">
          <div className="sy-set-head">
            <span className="chip-ico">
              <Icon name="broom" />
            </span>
            <h2>{t('cleaningTitle')}</h2>
          </div>
          <div className="sy-opt">
            <div className="grow">
              <b>{t('askBeforeCleaning')}</b>
              <small>{t('askBeforeCleaningSub')}</small>
            </div>
            {spin('confirm')}
            <Toggle
              checked={settings.confirmBeforeClean}
              label={t('askBeforeCleaning')}
              onChange={(v) => void save('confirm', { confirmBeforeClean: v })}
            />
          </div>
          <div className="sy-opt col">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="grow">
                <b>{t('largeFileSize')}</b>
                <small>{t('largeFileSizeSub')}</small>
              </div>
              {spin('large')}
            </div>
            <Segmented<SizeOpt>
              label={t('largeFileSize')}
              value={sizeValue}
              options={SIZES.map((s) => ({ value: s, label: s === '1000' ? '1 GB' : `${s} MB` }))}
              onChange={(v) => void save('large', { largeFileMinMb: Number(v) })}
            />
          </div>
          <p className="sy-note" style={{ margin: '6px 0 0' }}>
            {t('cacheNote')}
          </p>
        </section>

        <section className="card-w panel sy-wide">
          <div className="sy-set-head">
            <span className="chip-ico">
              <Icon name="assist" />
            </span>
            <h2>{t('assistantTitle')}</h2>
            <span style={{ flex: 1 }} />
            {spin('provider')}
            <Segmented<AiProvider>
              label={t('assistantProvider')}
              value={settings.aiProvider}
              options={PROVIDERS.map((p) => ({ value: p.id, label: p.name }))}
              onChange={(v) => void save('provider', { aiProvider: v })}
            />
          </div>
          {PROVIDERS.map((p) => (
            <KeyRow key={p.id} id={p.id} name={p.name} keyUrl={p.keyUrl} has={settings[p.keyField]} />
          ))}
          <p className="sy-privacy" style={{ margin: '8px 0 0' }}>
            <Icon name="shield" />
            {t('onlyMetadataShared')}
          </p>
        </section>

        <section className="card-w panel sy-wide">
          <div className="sy-about">
            <BrandMark size={44} />
            <div className="grow">
              <h3>cleanly</h3>
              <p className="mono">
                {system
                  ? `${zh ? '版本' : 'Version'} ${system.appVersion} · ${osLabel(system.platform, system.osVersion)} · ${system.arch}`
                  : t('readingVersion')}
              </p>
              <span className="sy-love">
                <Icon name="heart" />
                {t('madeWithCare')}
              </span>
            </div>
            <button type="button" className="btn" onClick={() => go('feedback')}>
              <Icon name="chat" />
              {t('sendFeedback')}
            </button>
            <button type="button" className="btn primary" onClick={() => go('support')}>
              <Icon name="heart" style={{ color: '#ff8fc8' }} />
              {t('leaveTip')}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
