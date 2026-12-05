'use client';

import React, { useState } from 'react';
import { ArrowUpRight, Compass, Download, Plus, Save, Trash2 } from 'lucide-react';
import { CaseFile } from '@/types/search';
import { TIER_META } from '@/lib/sourcesMeta';
import { sanitizeExternalUrl } from '@/lib/security';
import { RailSection } from './RailSection';

function slugifyCaseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function downloadFile(content: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface RailCasesPanelProps {
  cases: CaseFile[];
  activeCase: CaseFile | undefined;
  notesDraft: string;
  setNotesDraft: (notes: string) => void;
  onSelectCase: (caseId: string) => void;
  onCreateCase: (name: string) => Promise<void>;
  onSaveNotes: (caseId: string, notes: string) => Promise<void>;
  onRemoveCaseItem: (caseId: string, itemId: string) => Promise<void>;
  onDeleteCase: (caseId: string) => Promise<void>;
  onPivotQuery: (query: string) => void;
}

export function RailCasesPanel({
  cases,
  activeCase,
  notesDraft,
  setNotesDraft,
  onSelectCase,
  onCreateCase,
  onSaveNotes,
  onRemoveCaseItem,
  onDeleteCase,
  onPivotQuery,
}: RailCasesPanelProps) {
  const [newCaseName, setNewCaseName] = useState('');
  const [notesSavedToast, setNotesSavedToast] = useState(false);

  const handleCreateCaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCaseName.trim()) return;
    await onCreateCase(newCaseName.trim());
    setNewCaseName('');
  };

  const handleSaveCaseNotes = async () => {
    if (!activeCase) return;
    await onSaveNotes(activeCase.id, notesDraft);
    setNotesSavedToast(true);
    setTimeout(() => setNotesSavedToast(false), 1800);
  };

  const handleExportMarkdown = () => {
    if (!activeCase) return;
    const lines: string[] = [
      `# Case File: ${activeCase.name}`,
      `Exported: ${new Date().toISOString()}`,
      '',
      '## Detective Notes',
      notesDraft.trim() ? notesDraft.trim() : '_No notes recorded yet._',
      '',
      `## Pinned Leads & Evidence (${activeCase.items.length})`,
      '',
    ];

    for (const item of activeCase.items) {
      lines.push(`### ${item.title}`);
      lines.push(
        `- **Type:** ${item.type}${item.sourceName ? ` | **Source:** ${item.sourceName}` : ''}${
          item.date ? ` | **Date:** ${item.date}` : ''
        }`
      );
      if (item.url) lines.push(`- **URL:** ${item.url}`);
      if (item.snippet) lines.push(`- **Summary:** ${item.snippet}`);
      lines.push('');
    }

    downloadFile(
      lines.join('\n'),
      'text/markdown',
      `${slugifyCaseName(activeCase.name)}-dossier.md`,
    );
  };

  const handleExportJson = () => {
    if (!activeCase) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      caseFile: {
        ...activeCase,
        notes: notesDraft,
      },
    };
    downloadFile(
      JSON.stringify(payload, null, 2),
      'application/json',
      `${slugifyCaseName(activeCase.name)}-dossier.json`,
    );
  };

  const renderLead = (item: CaseFile['items'][number], caseId: string) => {
    const tierMeta = item.tier ? TIER_META[item.tier] : null;
    const href = sanitizeExternalUrl(item.url);
    return (
      <div
        key={item.id}
        title={item.sourceName ? `${item.title} · ${item.sourceName}` : item.title}
        className="group flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-ink-950"
      >
        {tierMeta && (
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tierMeta.dotClass}`} />
        )}
        <span className="min-w-0 flex-1 truncate text-[11px] text-ink-200">{item.title}</span>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="Investigate this lead"
            onClick={() => onPivotQuery(item.title)}
            className="rounded p-0.5 text-ink-500 hover:text-ink-50"
          >
            <Compass className="h-3 w-3" />
          </button>
          {href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              title="Open original source"
              className="rounded p-0.5 text-ink-500 hover:text-ink-100"
            >
              <ArrowUpRight className="h-3 w-3" />
            </a>
          )}
          <button
            type="button"
            title="Remove pin"
            onClick={() => void onRemoveCaseItem(caseId, item.id)}
            className="rounded p-0.5 text-ink-500 hover:text-danger-dark"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>
    );
  };

  const leadGroups = activeCase
    ? (
        [
          { type: 'record', label: 'Records' },
          { type: 'entity', label: 'Entities' },
        ] as const
      )
        .map((g) => ({ ...g, items: activeCase.items.filter((i) => i.type === g.type) }))
        .filter((g) => g.items.length > 0)
    : [];

  return (
    <div className="space-y-3">
      <RailSection
        title="Case file"
        summary={activeCase ? activeCase.name : `${cases.length}`}
        defaultOpen
        actions={
          cases.length > 1 &&
          activeCase && (
            <button
              type="button"
              onClick={() => void onDeleteCase(activeCase.id)}
              title={`Delete case "${activeCase.name}"`}
              className="text-ink-500 hover:text-danger-dark"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )
        }
      >
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1">
            {cases.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCase(c.id)}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                  c.id === activeCase?.id
                    ? 'border-accent/50 bg-accent/10 text-ink-50'
                    : 'border-ink-line bg-ink-950 text-ink-400 hover:text-ink-200'
                }`}
              >
                {c.name}
                <span className="ml-1 font-mono text-[10px] opacity-70">{c.items.length}</span>
              </button>
            ))}
          </div>

          <form onSubmit={handleCreateCaseSubmit} className="flex gap-1.5">
            <input
              type="text"
              value={newCaseName}
              onChange={(e) => setNewCaseName(e.target.value)}
              placeholder="New case file name..."
              className="flex-1 rounded-lg border border-ink-line bg-ink-950 px-2.5 py-1 text-xs text-ink-100 outline-none focus:border-ink-50"
            />
            <button
              type="submit"
              title="Create case file"
              className="inline-flex items-center rounded-lg border border-ink-line bg-ink-850 px-2 py-1 text-xs text-ink-200 hover:border-ink-50"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </RailSection>

      {activeCase && (
        <>
          <RailSection
            title="Notes"
            summary={notesDraft.trim() ? `${notesDraft.trim().split(/\s+/).length} words` : 'Empty'}
            actions={
              <button
                type="button"
                onClick={() => void handleSaveCaseNotes()}
                className="inline-flex items-center gap-1 font-mono text-[10px] text-ink-500 hover:text-ink-200"
              >
                <Save className="h-3 w-3" />
                {notesSavedToast ? 'Saved' : 'Save'}
              </button>
            }
          >
            <textarea
              rows={4}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Hypotheses, corroborations, entity aliases..."
              className="w-full rounded-lg border border-ink-line bg-ink-950 p-2 text-xs text-ink-200 outline-none focus:border-ink-50"
            />
          </RailSection>

          <RailSection
            title="Pinned leads"
            summary={`${activeCase.items.length}`}
            defaultOpen
            actions={
              activeCase.items.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleExportMarkdown}
                    title="Export dossier as Markdown"
                    className="inline-flex items-center gap-0.5 font-mono text-[10px] text-ink-500 hover:text-ink-200"
                  >
                    <Download className="h-3 w-3" />
                    md
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    title="Export dossier as JSON"
                    className="inline-flex items-center gap-0.5 font-mono text-[10px] text-ink-500 hover:text-ink-200"
                  >
                    <Download className="h-3 w-3" />
                    json
                  </button>
                </>
              )
            }
          >
            {activeCase.items.length === 0 ? (
              <p className="px-1 text-[11px] text-ink-500">
                Nothing pinned yet. Use Pin on records or bridge entities.
              </p>
            ) : (
              <div className="space-y-0.5">
                {leadGroups.map((g) => (
                  <RailSection
                    key={g.type}
                    nested
                    title={<span className="text-ink-300">{g.label}</span>}
                    summary={`${g.items.length}`}
                  >
                    <div className="space-y-0.5">
                      {g.items.map((item) => renderLead(item, activeCase.id))}
                    </div>
                  </RailSection>
                ))}
              </div>
            )}
          </RailSection>
        </>
      )}
    </div>
  );
}
