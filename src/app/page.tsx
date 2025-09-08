'use client';

import { useMemo, useState } from 'react';

type OkResp = {
  status: 'ok';
  source?: 'existing' | 'generated';
  title: string;
  item_id?: string | null;
  part_number?: string | null;
};

type AskResp = {
  status: 'ask';
  questions: string[];
  needed_fields: string[];
};

type Resp = OkResp | AskResp;

type AskKey = 'part' | 'make' | 'models' | 'years' | 'position' | 'chassis';

type AskAnswers = Partial<Record<AskKey, string>>;

type RequestPayload = {
  part_number: string;
  part_name?: string;
  make?: string;
  models?: string[];
  years?: number[] | [number, number];
  position?: string;
  chassis?: string;
};

export default function Home() {
  const [pn, setPn] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Resp | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Answers for follow-up questions (shown only when status === 'ask')
  const [answers, setAnswers] = useState<AskAnswers>({});

  const webhook = process.env.NEXT_PUBLIC_N8N_WEBHOOK_URL!;
  const apiKey = process.env.NEXT_PUBLIC_N8N_API_KEY || '';

  // --- helpers ---
  function parseModels(v: string | undefined) {
    if (!v) return undefined;
    const arr = v
      .split(/[,\|\/]+|\s{2,}/g) // commas, slashes, pipes, or double-spaces
      .map(s => s.trim())
      .filter(Boolean);
    return arr.length ? arr.slice(0, 4) : undefined;
  }

  function parseYears(v: string | undefined) {
    if (!v) return undefined;
    const s = v.trim();
    // range "2012-2015"
    const range = s.match(/^(\d{4})\s*[-–—]\s*(\d{4})$/);
    if (range) {
      const start = parseInt(range[1], 10);
      const end = parseInt(range[2], 10);
      if (!Number.isNaN(start) && !Number.isNaN(end)) {
        return [start, end]; // years array [start, end] for LLM
      }
    }
    // list "2012,2013,2015"
    const list = s.split(/[,\s]+/).map(x => parseInt(x, 10)).filter(x => !Number.isNaN(x));
    if (list.length) return list;
    return undefined;
  }

  async function sendRequest(payload: RequestPayload) {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'x-api-key': apiKey } : {}),
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} ${res.statusText}${text ? ` — ${text}` : ''}`);
    }

    const raw = (await res.json()) as unknown;

    // Normalize to our UI shape
    if (typeof raw === 'object' && raw !== null) {
      const obj = raw as Record<string, unknown>;
      if (typeof obj.status === 'string' && (obj.status === 'ok' || obj.status === 'ask')) {
        return obj as unknown as Resp;
      }
      if ('title' in obj) {
        const source = obj.source === 'existing' || obj.source === 'generated' ? obj.source : 'existing';
        const normalized: OkResp = {
          status: 'ok',
          source,
          title: String(obj.title),
          item_id: typeof obj.item_id === 'string' ? obj.item_id : null,
          part_number: typeof obj.part_number === 'string' ? obj.part_number : payload.part_number ?? null,
        };
        return normalized;
      }
    }
    throw new Error('Unexpected response from server.');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);

    const part_number = pn.trim();
    if (!part_number) return;

    setLoading(true);
    try {
      const data = await sendRequest({ part_number });
      setResult(data);
      setAnswers({}); // reset any stale answers
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not reach server.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  async function handleProvideDetails() {
    if (!result || result.status !== 'ask') return;

    const base: RequestPayload = { part_number: pn.trim() };

    // Map textual answers -> payload fields expected by your n8n/LLM
    if (answers.part) base.part_name = answers.part.trim();
    if (answers.make) base.make = answers.make.trim();
    const models = parseModels(answers.models);
    if (models) base.models = models;
    const years = parseYears(answers.years);
    if (years) base.years = years;
    if (answers.position) base.position = answers.position.trim();
    if (answers.chassis) base.chassis = answers.chassis.trim();

    setLoading(true);
    setError(null);
    try {
      const data = await sendRequest(base);
      setResult(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not reach server.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  // --- UI styles (same look, small tweaks) ---
  const colors = {
    bg: '#0b0b0b',
    card: '#141414',
    cardBorder: '#262626',
    inputBg: '#111113',
    inputBorder: '#2e2e2e',
    inputText: '#e8e8e8',
    inputPlaceholder: '#8a8a8a',
    text: '#eaeaea',
    sub: '#a6a6a6',
    accent: '#ff3b00',
    accentHover: '#ff531f',
    chipBg: '#1b1b1b',
    chipBorder: '#2a2a2a',
    chipText: '#d7d7d7',
    buttonBg: '#202020',
    buttonBorder: '#333',
    buttonText: '#e6e6e6',
  };

  const wrapStyle: React.CSSProperties = { minHeight: '100vh', background: colors.bg, color: colors.text };
  const containerStyle: React.CSSProperties = {
    maxWidth: 960, margin: '56px auto', padding: '0 20px',
    fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
  };
  const h1Style: React.CSSProperties = { margin: 0, marginBottom: 20, fontSize: 30, fontWeight: 650, letterSpacing: 0.2 };
  const inputStyle: React.CSSProperties = {
    flex: 1, padding: '14px 16px', borderRadius: 12, border: `1px solid ${colors.inputBorder}`,
    background: colors.inputBg, color: colors.inputText, outline: 'none', fontSize: 16,
  };
  const buttonStyle: React.CSSProperties = {
    padding: '14px 18px', borderRadius: 12, border: 0, background: colors.accent,
    color: '#fff', cursor: 'pointer', fontSize: 16, fontWeight: 600,
  };
  const cardStyle: React.CSSProperties = {
    marginTop: 18, padding: 16, borderRadius: 14, background: colors.card, border: `1px solid ${colors.cardBorder}`,
  };
  const titleStyle: React.CSSProperties = { fontSize: 18, lineHeight: 1.5, color: colors.text, marginTop: 10 };
  const copyBtnStyle: React.CSSProperties = {
    padding: '10px 12px', border: `1px solid ${colors.buttonBorder}`, borderRadius: 10,
    background: colors.buttonBg, color: colors.buttonText, cursor: 'pointer',
  };
  const askInputStyle: React.CSSProperties = {
    width: '100%', marginTop: 8, padding: '10px 12px', borderRadius: 10,
    border: `1px solid ${colors.inputBorder}`, background: colors.inputBg, color: colors.inputText, fontSize: 14,
  };

  // Fields UI to render for "ask"
  const askFieldLabels: Record<AskKey, string> = {
    part: 'Part Name (e.g., Alternator, Door Cover Panel)',
    make: 'Vehicle Make (e.g., BMW, Toyota)',
    models: 'Model(s) (comma or slash separated, up to 4)',
    years: 'Year(s) or Range (e.g., 2012-2015 or 2012,2013)',
    position: 'Position/Side (LH/RH/Front/Rear, if relevant)',
    chassis: 'Chassis code (e.g., E46, W204, if known)',
  };

  const needed = useMemo(() => (
    result?.status === 'ask'
      ? (result.needed_fields.filter((k): k is AskKey => (k as string) in askFieldLabels))
      : []
  ), [result]);

  return (
    <div style={wrapStyle}>
      <div style={containerStyle}>
        <h1 style={h1Style}>eBay Title Generator</h1>

        <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 10 }}>
          <input
            value={pn}
            onChange={(e) => setPn(e.target.value)}
            placeholder="Enter part number"
            style={inputStyle}
            onFocus={(e) => (e.currentTarget.style.borderColor = '#3a3a3a')}
            onBlur={(e) => (e.currentTarget.style.borderColor = colors.inputBorder)}
          />
          <button
            type="submit"
            disabled={loading || !pn.trim()}
            style={{ ...buttonStyle, opacity: loading || !pn.trim() ? 0.6 : 1 }}
            onMouseEnter={(e) => (e.currentTarget.style.background = colors.accentHover)}
            onMouseLeave={(e) => (e.currentTarget.style.background = colors.accent)}
          >
            {loading ? 'Working…' : 'Get title'}
          </button>
        </form>

        {error && <p style={{ color: '#ff5c5c', marginTop: 14, fontSize: 14 }}>{error}</p>}

        {result && result.status === 'ok' && (
          <div style={cardStyle}>
            <div style={{ fontSize: 13, color: colors.sub }}>
              Source: {result.source ?? 'existing'}
              {result.item_id ? ` • Item ${result.item_id}` : ''}
            </div>

            <div style={titleStyle}>{result.title}</div>

            <div style={{ marginTop: 12, display: 'flex', gap: 10, alignItems: 'center' }}>
              <button type="button" onClick={() => navigator.clipboard?.writeText(result.title)} style={copyBtnStyle}>
                Copy title
              </button>

              {result.part_number && (
                <span
                  style={{
                    background: colors.chipBg, border: `1px solid ${colors.chipBorder}`,
                    color: colors.chipText, fontSize: 12, padding: '6px 10px', borderRadius: 999,
                  }}
                >
                  PN: {result.part_number}
                </span>
              )}
            </div>
          </div>
        )}

        {result && result.status === 'ask' && (
          <div style={cardStyle}>
            <div style={{ fontWeight: 650, marginBottom: 10, fontSize: 16 }}>More info needed</div>
            <ul style={{ margin: 0, paddingLeft: 20, color: colors.sub, fontSize: 15 }}>
              {result.questions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>

            {/* Dynamic inputs for exactly the requested fields */}
            <div style={{ marginTop: 14 }}>
              {needed.map((key) => (
                <div key={key} style={{ marginBottom: 10 }}>
                  <label style={{ fontSize: 13, color: colors.sub }}>{askFieldLabels[key] ?? key}</label>
                  <input
                    value={answers[key] ?? ''}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [key]: e.target.value }))}
                    placeholder={askFieldLabels[key] ?? key}
                    style={askInputStyle}
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleProvideDetails}
              disabled={loading}
              style={{ ...buttonStyle, marginTop: 10, opacity: loading ? 0.6 : 1 }}
              onMouseEnter={(e) => (e.currentTarget.style.background = colors.accentHover)}
              onMouseLeave={(e) => (e.currentTarget.style.background = colors.accent)}
            >
              {loading ? 'Submitting…' : 'Submit details'}
            </button>

            <div style={{ marginTop: 10, fontSize: 12, color: colors.sub }}>
              Fields to collect: {result.needed_fields.join(', ')}
            </div>
          </div>
        )}
      </div>

      <style jsx global>{`
        ::placeholder {
          color: ${colors.inputPlaceholder};
        }
        input:focus {
          box-shadow: 0 0 0 3px rgba(255, 59, 0, 0.12);
        }
      `}</style>
    </div>
  );
}
