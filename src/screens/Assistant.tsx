import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { AiContext, AiProvider } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { ScreenHead, Segmented } from '../components/ui';
import { shortPath } from '../lib/format';
import { useStore } from '../state';
import './system.css';
import './support.css';
import { getLocale, t } from '../i18n';

type LargeCtx = NonNullable<AiContext['largeFiles']>;

const PROVIDERS: Record<AiProvider, { name: string; keyUrl: string; placeholder: string }> = {
  claude: { name: 'Claude', keyUrl: 'https://console.anthropic.com/settings/keys', placeholder: 'sk-ant-...' },
  chatgpt: { name: 'ChatGPT', keyUrl: 'https://platform.openai.com/api-keys', placeholder: 'sk-...' },
  deepseek: { name: 'DeepSeek', keyUrl: 'https://platform.deepseek.com/api_keys', placeholder: 'sk-...' },
};

const SUGGESTIONS = ['What can I safely delete?', 'Why is my disk so full?', "Which large files haven't I used in a year?"];
const PRIVACY = 'Only file names, paths and sizes are shared — never file contents.';
const LARGE_MIN = 500 * 1024 * 1024;

const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

function KeySetup({ provider }: { provider: AiProvider }) {
  const { setApiKey, toast } = useStore();
  const zh = getLocale() === 'zh-CN';
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const info = PROVIDERS[provider];

  const save = async () => {
    const k = key.trim();
    if (!k) return;
    setSaving(true);
    try {
      await setApiKey(provider, k);
      setKey('');
      toast(`${info.name} is ready`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save the key', 'err');
    } finally {
      setSaving(false);
    }
  };

  const openKeys = () => {
    api.openExternal(info.keyUrl).catch(() => toast('Could not open the browser', 'err'));
  };

  return (
    <section className="card-w panel sy-setup rise">
      <span className="sy-orb" style={{ width: 52, height: 52, borderRadius: 18 }}>
        <Icon name="lock" />
      </span>
      <h3>{zh ? `连接 ${info.name}` : `Connect ${info.name}`}</h3>
      <p>
        {zh
          ? `助手使用你自己的 ${info.name} API 密钥。密钥安全保存在此电脑上，只发送到 ${info.name}。`
          : `The assistant uses your own ${info.name} API key. It is stored securely on this computer and only sent to ${info.name}.`}
      </p>
      <div className="sy-keyrow">
        <input
          className="input"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={zh ? `粘贴密钥（${info.placeholder}）` : `Paste your key (${info.placeholder})`}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void save();
          }}
          aria-label={`${info.name} API key`}
        />
        <button type="button" className="btn primary" onClick={() => void save()} disabled={saving || !key.trim()}>
          {saving ? <span className="spinner on-ink" /> : <Icon name="check" />}
          {zh ? '保存密钥' : 'Save key'}
        </button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <button type="button" className="sy-link" onClick={openKeys}>
          {zh ? '获取密钥' : 'Get a key'}
          <Icon name="arrow" />
        </button>
        <span className="sy-privacy">
          <Icon name="shield" />
          {PRIVACY}
        </span>
      </div>
    </section>
  );
}

export default function Assistant() {
  const {
    settings,
    updateSettings,
    junk,
    spaces,
    disk,
    system,
    toast,
    go,
    refreshDisk,
    assistantMessages: messages,
    assistantAsking: asking,
    addAssistantMessage,
    setAssistantAsking,
  } = useStore();
  const zh = getLocale() === 'zh-CN';
  const [text, setText] = useState('');
  const [switching, setSwitching] = useState(false);
  const [largeFiles, setLargeFiles] = useState<LargeCtx | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [trashing, setTrashing] = useState<string | null>(null);
  const [trashed, setTrashed] = useState<Set<string>>(() => new Set());
  const endRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const provider = settings?.aiProvider ?? 'claude';
  const hasKey = settings
    ? provider === 'claude'
      ? settings.hasClaudeKey
      : provider === 'chatgpt'
        ? settings.hasOpenAiKey
        : settings.hasDeepSeekKey
    : false;
  const ready = !!settings && hasKey;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages, asking]);

  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const switchProvider = async (p: AiProvider) => {
    if (p === provider) return;
    setSwitching(true);
    try {
      await updateSettings({ aiProvider: p });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not switch the assistant', 'err');
    } finally {
      setSwitching(false);
    }
  };

  const largeFilesScan = useRef<Promise<void> | null>(null);

  const startLargeFilesScan = () => {
    if (largeFiles !== null || largeFilesScan.current) return;
    const scan = Promise.resolve()
      .then(() => api.scanLargeFiles(LARGE_MIN))
      .then((found) => {
        setLargeFiles(
          [...found]
            .sort((a, b) => b.size - a.size)
            .slice(0, 60)
            .map((f) => ({ path: f.path, size: f.size, modified: f.modified })),
        );
      })
      .catch((e) => {
        toast(e instanceof Error ? e.message : 'Could not scan large files', 'err');
      })
      .finally(() => {
        largeFilesScan.current = null;
      });
    largeFilesScan.current = scan;
  };

  const send = async (raw: string) => {
    const q = raw.trim();
    if (!q || asking) return;
    if (!ready) {
      toast(`Add your ${PROVIDERS[provider].name} key first`, 'err');
      return;
    }
    setText('');
    addAssistantMessage({ role: 'user', text: q });
    setAssistantAsking(true);
    try {
      startLargeFilesScan();
      const context: AiContext = {
        junk: (junk ?? []).filter((j) => j.size > 0).map((j) => ({ name: j.name, size: j.size, locations: j.locations })),
        spaces: (spaces?.children ?? []).slice(0, 40).map((c) => ({ name: c.name, size: c.size })),
        disk: disk ? { total: disk.total, free: disk.free } : undefined,
        largeFiles: largeFiles ?? [],
      };
      const advice = await api.askAi(q, context);
      addAssistantMessage({ role: 'ai', advice });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'The assistant could not answer';
      addAssistantMessage({ role: 'err', text: msg });
      toast(msg, 'err');
    } finally {
      setAssistantAsking(false);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(text);
    }
  };

  const known = new Set((largeFiles ?? []).map((f) => norm(f.path)));
  const home = system?.homeDir ?? '';
  // the assistant sees display paths with ~, so it may answer with them too
  const expand = (p: string) => (/^~([\\/]|$)/.test(p) && home ? home + p.slice(1) : p);
  const junkRoots = (junk ?? []).flatMap((j) => j.locations.map((l) => norm(expand(l))));
  const isJunkPath = (p: string) => {
    const n = norm(p);
    return junkRoots.some((r) => r && (n === r || n.startsWith(r + '/')));
  };

  const reveal = (p: string) => {
    api.revealPath(p).catch(() => toast('Could not show that item', 'err'));
  };

  const moveToTrash = async (key: string, p: string) => {
    setConfirm(null);
    setTrashing(key);
    try {
      const res = await api.trashPaths([p]);
      if (res.removed > 0) {
        setTrashed((s) => new Set(s).add(norm(p)));
        setLargeFiles((fs) => (fs ? fs.filter((f) => norm(f.path) !== norm(p)) : fs));
        toast(zh ? `已将 ${baseName(p)} 移到回收站，可从那里恢复` : `Moved ${baseName(p)} to Trash — you can restore it from there`);
        void refreshDisk();
      } else {
        toast(res.skipped[0] ?? `Could not move ${baseName(p)} to Trash`, 'err');
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : `Could not move ${baseName(p)} to Trash`, 'err');
    } finally {
      setTrashing(null);
    }
  };

  return (
    <div className="screen">
      <ScreenHead title={t('assistant')} sub={getLocale() === 'zh-CN' ? '用自然语言询问磁盘情况；得到建议后不会未经确认就删除任何内容。' : 'Ask about your disk in plain words. You get clear advice, and nothing is removed without your say.'}>
        {settings && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {switching && <span className="spinner" />}
            <Segmented<AiProvider>
              label={t('assistantProvider')}
              value={provider}
              onChange={(p) => void switchProvider(p)}
              options={[
                { value: 'claude', label: 'Claude' },
                { value: 'chatgpt', label: 'ChatGPT' },
                { value: 'deepseek', label: 'DeepSeek' },
              ]}
            />
          </div>
        )}
      </ScreenHead>

      <div className="sy-chat">
        {!settings ? (
          <div className="sy-center">
            <span className="spinner" />
            Getting the assistant ready
          </div>
        ) : !hasKey ? (
          <KeySetup provider={provider} />
        ) : messages.length === 0 && !asking ? (
          <div className="sy-intro rise">
            <span className="sy-orb">
              <Icon name="assist" />
            </span>
            <h2>{getLocale() === 'zh-CN' ? '你想了解什么？' : 'What would you like to know?'}</h2>
            <p>
              {zh
                ? '我可以查看扫描结果、占用最大的文件夹和大文件，然后建议哪些可以安全删除、哪些值得保留。'
                : 'I can look at your scan results, the biggest folders and large files, then suggest what is safe to remove and what is worth keeping.'}
            </p>
            <span className="sy-privacy">
              <Icon name="shield" />
              {PRIVACY}
            </span>
          </div>
        ) : null}

        {messages.map((m) => {
          if (m.role === 'user') {
            return (
              <div key={m.id} className="sy-msg user">
                <div className="sy-bubble">{m.text}</div>
              </div>
            );
          }
          if (m.role === 'err') {
            return (
              <div key={m.id} className="sy-msg err">
                <span className="sy-ai-ico">
                  <Icon name="warning" />
                </span>
                <div className="sy-ai-body">
                  <div className="sy-bubble">{m.text}</div>
                </div>
              </div>
            );
          }
          const { advice } = m;
          return (
            <div key={m.id} className="sy-msg">
              <span className="sy-ai-ico">
                <Icon name="assist" />
              </span>
              <div className="sy-ai-body">
                <span className="sy-by">{PROVIDERS[advice.provider]?.name ?? 'Assistant'}</span>
                <div className="sy-bubble">{advice.answer}</div>
                {advice.suggestions.length > 0 && (
                  <div className="sy-sugs">
                    {advice.suggestions.map((s, i) => {
                      const key = `${m.id}:${i}`;
                      const full = expand(s.path);
                      const n = norm(full);
                      const gone = trashed.has(n);
                      const canTrash = s.verdict === 'safe' && known.has(n) && !gone;
                      const junkish = !known.has(n) && isJunkPath(full);
                      return (
                        <div key={key} className={`sy-sug${gone ? ' sy-gone' : ''}`}>
                          <span className="chip-ico">
                            <Icon name={junkish ? 'folder' : 'file'} />
                          </span>
                          <div className="sy-sug-main">
                            <div className="sy-sug-top">
                              <b>{baseName(s.path)}</b>
                              <span className={`tag ${s.verdict}`}>
                                {zh
                                  ? s.verdict === 'safe' ? '可安全删除' : s.verdict === 'review' ? '请先检查' : '保留'
                                  : s.verdict === 'safe' ? 'Safe to remove' : s.verdict === 'review' ? 'Review first' : 'Keep'}
                              </span>
                            </div>
                            <div className="sy-sug-path" title={s.path}>
                              {shortPath(full, home)}
                            </div>
                            <div className="sy-sug-why">{s.reason}</div>
                            <div className="sy-sug-act">
                              {gone ? (
                                <span className="sy-lock">
                                  <Icon name="check" />
                                  {zh ? '已移到回收站' : 'Moved to Trash'}
                                </span>
                              ) : (
                                <>
                                  <button type="button" className="btn small" onClick={() => reveal(full)}>
                                    <Icon name="reveal" />
                                    {zh ? '在文件夹中显示' : 'Reveal'}
                                  </button>
                                  {canTrash &&
                                    (trashing === key ? (
                                      <span className="sy-lock">
                                        <span className="spinner" />
                                        Moving to Trash
                                      </span>
                                    ) : confirm === key ? (
                                      <div className="sy-confirm">
                                        <span>{zh ? '移到回收站？可以恢复。' : 'Move to Trash? You can restore it.'}</span>
                                        <button type="button" className="btn small ghost" onClick={() => setConfirm(null)}>
                                          {t('cancel')}
                                        </button>
                                        <button type="button" className="btn small danger" onClick={() => void moveToTrash(key, full)}>
                                          {zh ? '移除' : 'Move'}
                                        </button>
                                      </div>
                                    ) : (
                                      <button type="button" className="btn small" disabled={trashing !== null} onClick={() => setConfirm(key)}>
                                        <Icon name="trash" />
                                        {t('moveToTrash')}
                                      </button>
                                    ))}
                                  {junkish && s.verdict !== 'keep' && (
                                    <button type="button" className="btn small ghost" onClick={() => go('cleanup')}>
                                      {zh ? '前往清理' : 'Clean in Cleanup'}
                                      <Icon name="arrow" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {asking && (
          <div className="sy-msg">
            <span className="sy-ai-ico">
              <Icon name="assist" />
            </span>
            <div className="sy-bubble" style={{ padding: 0 }} role="status" aria-label={t('thinking')}>
              <span className="sy-dots">
                <i />
                <i />
                <i />
              </span>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="sy-composer">
        <div className="sy-chips">
          {(getLocale() === 'zh-CN'
            ? ['哪些内容可以安全删除？', '为什么磁盘快满了？', '哪些大文件一年没使用？']
            : SUGGESTIONS).map((s) => (
            <button key={s} type="button" disabled={!ready || asking} onClick={() => void send(s)}>
              <Icon name="spark" />
              {s}
            </button>
          ))}
        </div>
        <div className="sy-box">
          <textarea
            ref={taRef}
            className="sy-ta"
            rows={1}
            placeholder={ready
              ? (getLocale() === 'zh-CN' ? '询问磁盘相关问题' : 'Ask anything about your disk')
              : (getLocale() === 'zh-CN' ? `请先添加 ${PROVIDERS[provider].name} 密钥` : `Add your ${PROVIDERS[provider].name} key to start`)}
            value={text}
            disabled={!ready}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            aria-label={t('message')}
          />
          <button type="button" className="sy-send" disabled={!ready || asking || !text.trim()} onClick={() => void send(text)} aria-label={t('send')}>
            {asking ? <span className="spinner" style={{ borderColor: 'rgba(255,255,255,0.35)', borderTopColor: '#fff' }} /> : <Icon name="arrow" />}
          </button>
        </div>
        <div className="sy-hint">{t('enterToSend')}</div>
      </div>
    </div>
  );
}
