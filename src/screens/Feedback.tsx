import { useRef, useState, type KeyboardEvent } from 'react';
import type { FeedbackPayload, FeedbackResult } from '../../shared/types';
import { api } from '../api';
import { Flow } from '../components/Flow';
import { Icon } from '../components/Icon';
import { CleanButton, ScreenHead, Segmented, Toggle } from '../components/ui';
import { useStore } from '../state';
import './support.css';
import { getLocale, t } from '../i18n';

type Kind = FeedbackPayload['kind'];

const MIN_LEN = 3;
const MAX_LEN = 2000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RATING_LABELS = ['很差', '还可以更好', '一般', '很好', '非常喜欢'];
const PLACEHOLDERS: Record<Kind, string> = {
  idea: 'What would make Cleanly better for you?',
  bug: 'What happened, and what did you expect instead?',
  love: 'What do you like about Cleanly?',
};
const DONE_TITLES: Record<FeedbackResult['via'], string> = {
  endpoint: 'Sent — thank you!',
  email: 'Your email app is open with the message ready',
  saved: 'Saved on this computer — thank you!',
};

function Star() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StarRating({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const zh = getLocale() === 'zh-CN';
  const labels = zh ? RATING_LABELS : ['Not great', 'Could be better', 'It is okay', 'Pretty good', 'Love it'];
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = hover ?? value ?? 0;

  const pick = (n: number) => {
    onChange(n);
    refs.current[n - 1]?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const cur = value ?? 0;
    const next: Record<string, number> = {
      ArrowRight: Math.min(5, cur + 1),
      ArrowUp: Math.min(5, cur + 1),
      ArrowLeft: Math.max(1, cur - 1),
      ArrowDown: Math.max(1, cur - 1),
      Home: 1,
      End: 5,
    };
    if (e.key in next) {
      e.preventDefault();
      pick(next[e.key]);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onChange(null);
    }
  };

  return (
    <div className="fb-rate">
      <div className="fb-stars" role="radiogroup" aria-label={getLocale() === 'zh-CN' ? '评分' : 'Rating'} onMouseLeave={() => setHover(null)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            ref={(el) => {
              refs.current[n - 1] = el;
            }}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} ${zh ? '颗星' : n === 1 ? 'star' : 'stars'}, ${labels[n - 1]}`}
            tabIndex={(value ?? 1) === n ? 0 : -1}
            className={`fb-star${shown >= n ? ' lit' : ''}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => onChange(value === n ? null : n)}
            onKeyDown={onKey}
          >
            <Star />
          </button>
        ))}
      </div>
      <span className="fb-rate-label" aria-hidden="true">
        {shown ? labels[shown - 1] : (zh ? '可选' : 'Optional')}
      </span>
    </div>
  );
}

export default function Feedback() {
  const { system, toast } = useStore();
  const zh = getLocale() === 'zh-CN';
  const [kind, setKind] = useState<Kind>('idea');
  const [rating, setRating] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [includeSys, setIncludeSys] = useState(false);
  const [sysTouched, setSysTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<FeedbackResult | null>(null);

  const trimmed = message.trim();
  const tooShort = trimmed.length < MIN_LEN;
  const emailBad = email.trim() !== '' && !EMAIL_RE.test(email.trim());
  const canSend = !tooShort && !emailBad && !sending;

  const changeKind = (k: Kind) => {
    setKind(k);
    // bug reports are far more useful with the OS version, but only if the user has not decided yet
    if (k === 'bug' && !sysTouched) setIncludeSys(true);
  };

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      const res = await api.sendFeedback({
        kind,
        message: trimmed,
        rating,
        email: email.trim() || undefined,
        includeSystemInfo: includeSys,
      });
      if (res.ok) setResult(res);
      else toast(res.message || 'Could not send your feedback', 'err');
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : 'Could not send your feedback', 'err');
    } finally {
      setSending(false);
    }
  };

  const reset = () => {
    setResult(null);
    setKind('idea');
    setRating(null);
    setMessage('');
    setIncludeSys(false);
    setSysTouched(false);
  };

  const sysLines: [string, string][] = system
    ? [
        ['app', `Cleanly ${system.appVersion}`],
        ['os', system.osVersion],
        ['platform', `${system.platform} / ${system.arch}`],
      ]
    : [];

  return (
    <div className="screen">
      <ScreenHead title={t('sendFeedbackTitle')} sub={t('sendFeedbackSub')} />

      <div className="fb-grid">
        {result ? (
          <section className="card-w fb-done rise" aria-label={zh ? '反馈已发送' : 'Feedback sent'}>
            <div className="sp-state" role="status">
              <span className={`sp-badge${result.via === 'email' ? '' : ' mint'}`}>
                <Icon name={result.via === 'email' ? 'mail' : 'check'} />
              </span>
              <h3>{zh
                ? result.via === 'endpoint' ? '已发送，谢谢！'
                  : result.via === 'email' ? '邮件应用已打开，消息已准备好'
                    : '已保存在此电脑，谢谢！'
                : DONE_TITLES[result.via]}</h3>
              {result.message && <p>{result.message}</p>}
              <div className="row-btns">
                <button type="button" className="btn" onClick={reset}>
                  <Icon name="plus" />
                  {zh ? '再发送一条' : 'Send another'}
                </button>
              </div>
            </div>
          </section>
        ) : (
          <section className="card-w fb-form rise" style={{ animationDelay: '0.06s' }} aria-label={zh ? '反馈表单' : 'Feedback form'}>
            <div className="sp-section">
              <div className="sp-section-head">
                <b>{zh ? '反馈类型' : 'What is it about?'}</b>
                <Segmented
                  label={zh ? '反馈类型' : 'Feedback type'}
                  value={kind}
                  onChange={changeKind}
                  options={[
                    { value: 'idea', label: getLocale() === 'zh-CN' ? '建议' : 'Idea' },
                    { value: 'bug', label: getLocale() === 'zh-CN' ? '问题' : 'Bug' },
                    { value: 'love', label: getLocale() === 'zh-CN' ? '喜欢' : 'Love' },
                  ]}
                />
              </div>
            </div>

            <div className="sp-section">
              <b style={{ fontSize: 14, fontWeight: 600 }}>{zh ? 'Cleanly 的使用体验如何？' : 'How is Cleanly working for you?'}</b>
              <StarRating value={rating} onChange={setRating} />
            </div>

            <label className="field">
              <span className="sp-section-head">
                <span>{t('messageLabel')}</span>
                <span className={`sp-count${message.length > MAX_LEN - 100 ? ' near' : ''}`}>{`${message.length}/${MAX_LEN}`}</span>
              </span>
              <textarea
                className="textarea"
                value={message}
                maxLength={MAX_LEN}
                rows={5}
                placeholder={getLocale() === 'zh-CN'
                  ? kind === 'bug' ? '发生了什么？你原本期望什么结果？' : kind === 'love' ? '你喜欢 Cleanly 的哪些方面？' : '什么会让 Cleanly 更适合你？'
                  : PLACEHOLDERS[kind]}
                aria-describedby="fb-msg-hint"
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send();
                }}
              />
              <span id="fb-msg-hint" className="sp-hint">
                {tooShort && message.length > 0
                  ? (zh ? `请再多写几个字符（至少 ${MIN_LEN} 个）` : `A few more characters, please (at least ${MIN_LEN})`)
                  : (zh ? 'Ctrl + Enter 发送' : 'Ctrl + Enter to send')}
              </span>
            </label>

            <label className="field">
              <span>{t('emailOptional')}</span>
              <input
                className="input"
                type="email"
                value={email}
                maxLength={120}
                placeholder={getLocale() === 'zh-CN' ? 'your@example.com' : 'you@example.com'}
                aria-invalid={emailBad}
                aria-describedby={emailBad ? 'fb-email-hint' : undefined}
                onChange={(e) => setEmail(e.target.value)}
              />
              {emailBad && (
                <span id="fb-email-hint" className="sp-hint err">
                  {zh ? '电子邮件地址格式似乎不正确' : 'That email does not look right'}
                </span>
              )}
            </label>

            <div className="sp-section">
              <div className="fb-switch">
                <div className="grow">
                  <b>{t('includeSystemInfo')}</b>
                  <span>Helps us reproduce bugs. Nothing else from your computer is sent.</span>
                </div>
                <Toggle
                  label={zh ? '包含系统信息' : 'Include system info'}
                  checked={includeSys}
                  onChange={(v) => {
                    setIncludeSys(v);
                    setSysTouched(true);
                  }}
                />
              </div>
              {includeSys && (
                <pre className="fb-sys" aria-label={getLocale() === 'zh-CN' ? '将包含的系统信息' : 'System info that will be included'}>
                  {sysLines.length
                    ? sysLines.map(([k, v]) => (
                        <span key={k}>
                          <span className="k">{k.padEnd(10)}</span>
                          {v}
                          {'\n'}
                        </span>
                      ))
                    : (zh ? '系统详情仍在加载。' : 'System details are still loading.')}
                </pre>
              )}
            </div>

            <div className="sp-actions">
              <CleanButton
                icon="chat"
                label={zh ? '发送' : 'Send'}
                sub={kind === 'bug' ? (zh ? '错误报告' : 'Bug report') : kind === 'love' ? (zh ? '鼓励的话' : 'Kind words') : (zh ? '建议' : 'Idea')}
                busy={sending}
                disabled={!canSend}
                onClick={() => void send()}
              />
              {tooShort && <span className="sp-hint">{zh ? `请至少写 ${MIN_LEN} 个字符再发送。` : `Write at least ${MIN_LEN} characters to send.`}</span>}
            </div>
          </section>
        )}

        <aside className="card-w fb-aside rise" style={{ animationDelay: '0.12s' }} aria-label={zh ? '反馈处理方式' : 'How feedback is handled'}>
          <div className="sp-plume">
            <Flow mode="plume" calm={!!result} pulse={result ? 1 : 0} />
          </div>
          <span className="eyebrow">
            <span className="dot" />
            {zh ? '人工阅读' : 'READ BY A HUMAN'}
          </span>
          <h3>{zh ? '你的意见会影响下一次更新' : 'Your words shape the next update'}</h3>
          <p>{zh ? 'Cleanly 是独立开发的。简短反馈也很欢迎，附带复现步骤的错误报告尤其有用。' : 'Cleanly is built independently. Short notes are welcome, and bug reports with steps are gold.'}</p>
          <ul>
            <li>
              <Icon name="lock" />
              {zh ? '只会发送此页面中显示的内容。' : 'Only what you see on this page is sent.'}
            </li>
            <li>
              <Icon name="shield" />
              {zh ? '不会附加文件、文件夹名称或扫描结果。' : 'No files, folder names or scan results are attached.'}
            </li>
            <li>
              <Icon name="mail" />
              {zh ? '如需回复，请留下电子邮件。' : 'Leave an email if you would like a reply.'}
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
