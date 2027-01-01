import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Eye, RefreshCw, Save, Send } from 'lucide-react';
import {
  adminFetchHomepageContent,
  adminPublishHomepageContent,
  adminSaveHomepageDraft,
} from '../lib/accessClient';
import { buildHomepagePreviewDocument } from '../lib/homepageContentPreview';

export const HomepageContentEditor: React.FC = () => {
  const [html, setHtml] = useState('');
  const [css, setCss] = useState('');
  const [publishedUpdatedAtMs, setPublishedUpdatedAtMs] = useState(0);
  const [draftUpdatedAtMs, setDraftUpdatedAtMs] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const previewDocument = useMemo(
    () => buildHomepagePreviewDocument(html, css),
    [html, css]
  );

  const load = async () => {
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const content = await adminFetchHomepageContent();
      setHtml(content.draft.html);
      setCss(content.draft.css);
      setDraftUpdatedAtMs(content.draft.updatedAtMs);
      setPublishedUpdatedAtMs(content.published.updatedAtMs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดเนื้อหาไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const saveDraft = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const content = await adminSaveHomepageDraft({ html, css });
      setDraftUpdatedAtMs(content.draft.updatedAtMs);
      setPublishedUpdatedAtMs(content.published.updatedAtMs);
      setMessage('บันทึกฉบับร่างแล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกฉบับร่างไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    setPublishing(true);
    setError('');
    setMessage('');
    try {
      await adminSaveHomepageDraft({ html, css });
      const content = await adminPublishHomepageContent();
      setDraftUpdatedAtMs(content.draft.updatedAtMs);
      setPublishedUpdatedAtMs(content.published.updatedAtMs);
      setMessage('เผยแพร่เนื้อหาหน้าแรกแล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เผยแพร่ไม่สำเร็จ');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-xs text-emerald-300">
            <Eye className="h-3.5 w-3.5" />
            Homepage HTML/CSS Editor
          </p>
          <h2 className="mt-1 text-xl font-bold text-white">แก้เนื้อหาหน้าแรก</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-neutral-300 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            โหลดฉบับร่าง
          </button>
          <button
            type="button"
            onClick={() => void saveDraft()}
            disabled={saving || publishing}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs font-bold text-emerald-300 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'กำลังบันทึก...' : 'บันทึกร่าง'}
          </button>
          <button
            type="button"
            onClick={() => void publish()}
            disabled={saving || publishing}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-[#04110A] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {publishing ? 'กำลังเผยแพร่...' : 'เผยแพร่'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2 text-xs text-emerald-200">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-neutral-300">HTML</span>
            <textarea
              value={html}
              onChange={(event) => setHtml(event.target.value)}
              spellCheck={false}
              maxLength={20_000}
              className="h-[260px] w-full resize-y rounded-xl border border-white/10 bg-[#030605] p-3 font-mono text-xs text-neutral-100 outline-none focus:border-emerald-500"
              placeholder="<section>...</section>"
            />
            <span className="mt-1 block text-right text-[10px] text-neutral-500">
              {html.length}/20,000
            </span>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-neutral-300">CSS</span>
            <textarea
              value={css}
              onChange={(event) => setCss(event.target.value)}
              spellCheck={false}
              maxLength={20_000}
              className="h-[200px] w-full resize-y rounded-xl border border-white/10 bg-[#030605] p-3 font-mono text-xs text-neutral-100 outline-none focus:border-emerald-500"
              placeholder=".hero { ... }"
            />
            <span className="mt-1 block text-right text-[10px] text-neutral-500">
              {css.length}/20,000
            </span>
          </label>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#030605] p-2">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-xs font-bold text-neutral-300">พรีวิวทันที</span>
            <span className="text-[10px] text-neutral-500">sandbox · ปิด JavaScript</span>
          </div>
          <iframe
            title="พรีวิวเนื้อหาหน้าแรก"
            sandbox=""
            srcDoc={previewDocument}
            className="h-[500px] w-full rounded-lg border border-white/10 bg-[#050d09]"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-[11px] text-neutral-400">
        {draftUpdatedAtMs > 0 && (
          <span>บันทึกร่างล่าสุด {new Date(draftUpdatedAtMs).toLocaleString('th-TH')}</span>
        )}
        {publishedUpdatedAtMs > 0 && (
          <span className="flex items-center gap-1.5 text-emerald-400">
            <CheckCircle2 className="h-3 w-3" />
            เผยแพร่ล่าสุด {new Date(publishedUpdatedAtMs).toLocaleString('th-TH')}
          </span>
        )}
      </div>
    </div>
  );
};
