'use client';

import React, { useState } from 'react';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { SourceTier } from '@/types/search';
import { TIER_META } from '@/lib/sourcesMeta';
import { inferModeFromLens, WORKSPACE_MODES } from '@/lib/modes';
import {
  CUSTOM_SOURCE_MODES,
  CUSTOM_SOURCE_TIERS,
  CustomSource,
  isOnionSource,
  MAX_CUSTOM_SOURCES,
  runCustomSource,
  usesTor,
  validateCustomSource,
} from '@/lib/customSources';

const INPUT =
  'w-full rounded-lg border border-hairline bg-slatecard px-2.5 py-1 text-xs text-zinc-200 outline-none focus:border-amberlink';

const blankSource = (): CustomSource => ({
  id: `cs-${Date.now().toString(36)}`,
  name: '',
  urlTemplate: '',
  format: 'json',
  itemsPath: '',
  fields: { title: '', url: '', snippet: '', date: '' },
  modes: [],
  tier: 'archive',
  viaSocks: false,
  enabled: true,
});

type TestResult = { ok: true; count: number; titles: string[] } | { ok: false; error: string };

export interface CustomSourcesPanelProps {
  sources: CustomSource[];
  onChange: (next: CustomSource[]) => void;
  relayUp: boolean;
  relaySocks: boolean;
}

export function CustomSourcesPanel({ sources, onChange, relayUp, relaySocks }: CustomSourcesPanelProps) {
  const [draft, setDraft] = useState<CustomSource | null>(null);
  const [error, setError] = useState('');
  const [testQuery, setTestQuery] = useState('climate');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const edit = (next: CustomSource | null) => {
    setDraft(next);
    setError('');
    setTestResult(null);
  };
  const patch = (p: Partial<CustomSource>) => draft && setDraft({ ...draft, ...p });
  const patchField = (key: 'title' | 'url' | 'snippet' | 'date', value: string) =>
    draft &&
    setDraft({
      ...draft,
      fields: { title: '', url: '', ...draft.fields, [key]: value },
    });

  const onion = draft ? isOnionSource(draft) : false;

  const save = () => {
    if (!draft) return;
    const clean: CustomSource = { ...draft, name: draft.name.trim(), viaSocks: draft.viaSocks || onion };
    const problem = validateCustomSource(clean);
    if (problem) {
      setError(problem);
      return;
    }
    const exists = sources.some((s) => s.id === clean.id);
    onChange(exists ? sources.map((s) => (s.id === clean.id ? clean : s)) : [...sources, clean]);
    edit(null);
  };

  const test = async () => {
    if (!draft) return;
    const problem = validateCustomSource(draft);
    if (problem) {
      setError(problem);
      return;
    }
    if (!relayUp) {
      setTestResult({ ok: false, error: 'Start the local relay first: custom sources run only through it.' });
      return;
    }
    if (usesTor(draft) && !relaySocks) {
      setTestResult({ ok: false, error: 'This source uses Tor/SOCKS, but the relay was started without --socks.' });
      return;
    }
    setTesting(true);
    setError('');
    try {
      const records = await runCustomSource(draft, testQuery.trim() || 'climate', 'all', { thorough: true });
      setTestResult({ ok: true, count: records.length, titles: records.slice(0, 3).map((r) => r.title) });
    } catch (err) {
      setTestResult({ ok: false, error: err instanceof Error ? err.message : 'Request failed' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Custom sources ({sources.length}/{MAX_CUSTOM_SOURCES})
        </h3>
        {!draft && sources.length < MAX_CUSTOM_SOURCES && (
          <button
            type="button"
            onClick={() => edit(blankSource())}
            className="flex items-center gap-1 font-mono text-[10px] text-zinc-500 hover:text-zinc-200"
          >
            <Plus className="h-3 w-3" /> Add
          </button>
        )}
      </div>
      <p className="text-[10px] leading-snug text-zinc-500">
        Add an archive&apos;s search API (JSON) or feed (RSS/Atom). They run through your local relay
        {relayUp ? '' : ', which is not running right now'}.
      </p>

      {sources.map((s) => (
        <div
          key={s.id}
          className="flex items-center gap-2 rounded-lg border border-hairline bg-obsidian px-2.5 py-1.5 text-xs"
        >
          <input
            type="checkbox"
            checked={s.enabled}
            onChange={() => onChange(sources.map((x) => (x.id === s.id ? { ...x, enabled: !x.enabled } : x)))}
            className="h-3.5 w-3.5 accent-amber-500"
            aria-label={`Use ${s.name}`}
          />
          <span className="min-w-0 flex-1 truncate text-zinc-200">{s.name}</span>
          <span className="font-mono text-[9px] text-zinc-500">
            {s.format === 'json' ? 'JSON' : 'Feed'}
            {usesTor(s) ? ' · Tor' : ''}
          </span>
          <button type="button" onClick={() => edit({ ...s })} aria-label={`Edit ${s.name}`} className="text-zinc-500 hover:text-zinc-200">
            <Pencil className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onChange(sources.filter((x) => x.id !== s.id))}
            aria-label={`Delete ${s.name}`}
            className="text-zinc-500 hover:text-roselore"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ))}

      {draft && (
        <div className="space-y-2 rounded-xl border border-hairline bg-obsidian p-2.5 text-[11px] text-zinc-400">
          <label className="block">
            Name
            <input className={INPUT} value={draft.name} maxLength={40} onChange={(e) => patch({ name: e.target.value })} />
          </label>
          <label className="block">
            Search URL, with {'{query}'} where the words go
            <input
              className={`${INPUT} font-mono`}
              value={draft.urlTemplate}
              placeholder="https://archive.example/api/search?q={query}"
              onChange={(e) => patch({ urlTemplate: e.target.value })}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              Format
              <select
                className={INPUT}
                value={draft.format}
                onChange={(e) => patch({ format: e.target.value === 'feed' ? 'feed' : 'json' })}
              >
                <option value="json">JSON API</option>
                <option value="feed">RSS / Atom feed</option>
              </select>
            </label>
            <label className="block">
              Tier
              <select className={INPUT} value={draft.tier} onChange={(e) => patch({ tier: e.target.value as SourceTier })}>
                {CUSTOM_SOURCE_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {TIER_META[t].label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {draft.format === 'json' && (
            <div className="space-y-1.5 rounded-lg border border-hairline/60 p-2">
              <p className="text-[10px] leading-snug text-zinc-500">
                Dot paths into the response, e.g. <span className="font-mono">response.docs</span> and{' '}
                <span className="font-mono">title</span>. A link can be a template:{' '}
                <span className="font-mono">https://archive.org/details/{'{identifier}'}</span>
              </p>
              <label className="block">
                Results list (blank if the response is a list)
                <input className={`${INPUT} font-mono`} value={draft.itemsPath ?? ''} onChange={(e) => patch({ itemsPath: e.target.value })} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['title', 'url', 'snippet', 'date'] as const).map((key) => (
                  <label key={key} className="block">
                    {key === 'url' ? 'Link' : key[0].toUpperCase() + key.slice(1)}
                    {key === 'snippet' || key === 'date' ? ' (optional)' : ''}
                    <input
                      className={`${INPUT} font-mono`}
                      value={draft.fields?.[key] ?? ''}
                      onChange={(e) => patchField(key, e.target.value)}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          <fieldset>
            <legend className="mb-1">Also run in (General always runs it)</legend>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {CUSTOM_SOURCE_MODES.map((m) => (
                <label key={m} className="flex items-center gap-1.5 text-zinc-300">
                  <input
                    type="checkbox"
                    checked={draft.modes.includes(m)}
                    onChange={() =>
                      patch({ modes: draft.modes.includes(m) ? draft.modes.filter((x) => x !== m) : [...draft.modes, m] })
                    }
                    className="h-3.5 w-3.5 accent-amber-500"
                  />
                  {WORKSPACE_MODES[inferModeFromLens(m)].label}
                </label>
              ))}
            </div>
          </fieldset>

          <label className="flex items-center gap-1.5 text-zinc-300">
            <input
              type="checkbox"
              checked={draft.viaSocks || onion}
              disabled={onion}
              onChange={(e) => patch({ viaSocks: e.target.checked })}
              className="h-3.5 w-3.5 accent-amber-500"
            />
            Route through Tor/SOCKS{onion ? ' (required for .onion)' : ''}. Slower: use Thorough speed
          </label>

          {error && <p className="text-roselore">{error}</p>}

          <div className="flex items-center gap-1.5">
            <input
              className={`${INPUT} flex-1`}
              value={testQuery}
              onChange={(e) => setTestQuery(e.target.value)}
              aria-label="Test search words"
            />
            <button
              type="button"
              onClick={() => void test()}
              disabled={testing}
              className="flex items-center gap-1 rounded-lg border border-hairline px-2.5 py-1 text-xs text-zinc-200 hover:border-amberlink disabled:opacity-60"
            >
              {testing && <Loader2 className="h-3 w-3 animate-spin" />} Test
            </button>
          </div>
          {testResult &&
            (testResult.ok ? (
              <div className="text-tealrecord">
                {testResult.count} result{testResult.count === 1 ? '' : 's'}
                {testResult.count === 0 && ': check the list path and the title/link fields'}
                {testResult.titles.map((t) => (
                  <span key={t} className="block truncate text-zinc-400">
                    · {t}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-roselore">{testResult.error}</p>
            ))}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => edit(null)} className="px-2 text-xs text-zinc-400 hover:text-zinc-200">
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              className="rounded-lg bg-amberlink px-3 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
            >
              Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
