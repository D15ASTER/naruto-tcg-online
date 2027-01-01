import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t as tr, useI18n } from '../i18n';
import { apiFetch } from '../lib/auth';
import '../styles/creator-messages.css';

type Message = { id: string; title: string; body: string; sender: string };

export function CreatorMessages() {
  useI18n();
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const current = messages[0];
  const open = Boolean(current);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ messages: Message[] }>('/api/messages', { cache: 'no-store' })
      .then((data) => { if (!cancelled) setMessages(data.messages ?? []); })
      .catch(() => { /* Unread messages remain available on the next app open. */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    button.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === 'Tab' || e.key === 'Escape') {
        e.preventDefault();
        button.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);

  if (!current) return null;

  const dismiss = async () => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await apiFetch('/api/messages/' + encodeURIComponent(current.id) + '/seen', { method: 'POST' });
      setMessages((list) => list.filter((m) => m.id !== current.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not dismiss this message. Try again.');
    } finally {
      saving.current = false;
      setBusy(false);
      requestAnimationFrame(() => button.current?.focus());
    }
  };

  return createPortal(
    <div className="scrim ref-prev-scrim creator-message-scrim" onClick={(e) => e.stopPropagation()}>
      <div className="inspector ref-prev creator-message" role="dialog" aria-modal="true" aria-labelledby="creator-message-title" aria-describedby="creator-message-body">
        <span className="creator-message-sender">{current.sender}</span>
        <h3 id="creator-message-title">{current.title}</h3>
        <p id="creator-message-body">{current.body}</p>
        {error && <p className="creator-message-error" role="alert">{error}</p>}
        <button ref={button} type="button" className="btn primary" disabled={busy} onClick={() => void dismiss()}>{tr('common.gotIt')}</button>
      </div>
    </div>,
    document.body,
  );
}

export function SendUserMessage() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  return (
    <details className="creator-message-admin">
      <summary>Send message to player</summary>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget;
        const data = new FormData(form);
        setBusy(true);
        setStatus('');
        try {
          const res = await apiFetch<{ username: string }>('/api/admin/messages', {
            method: 'POST',
            body: JSON.stringify({ username: data.get('username'), title: data.get('title'), body: data.get('body') }),
          });
          form.reset();
          setStatus('Message queued for @' + res.username + '.');
        } catch (err) {
          setStatus(err instanceof Error ? err.message : 'Could not send message.');
        } finally {
          setBusy(false);
        }
      }}>
        <input className="pvp-input" name="username" aria-label="Username" placeholder="Username" required maxLength={19} autoCapitalize="none" />
        <input className="pvp-input" name="title" aria-label="Title" placeholder="Title" required maxLength={120} />
        <textarea className="pvp-input" name="body" aria-label="Message" placeholder="Message" required maxLength={2000} rows={4} />
        <button type="submit" className="adm-btn primary" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</button>
        {status && <small role="status">{status}</small>}
      </form>
    </details>
  );
}
