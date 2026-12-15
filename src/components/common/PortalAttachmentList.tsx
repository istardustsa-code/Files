import React, { useEffect, useState } from 'react';
import { Download, FileText, Image as ImageIcon, ExternalLink, Loader2 } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import type { PortalAttachment } from '../../types/platform';
import { formatBytesArabic } from '../../utils/formatters';

interface PortalAttachmentListProps {
  attachments: PortalAttachment[];
  compact?: boolean;
  tone?: 'light' | 'dark';
}

export const PortalAttachmentList: React.FC<PortalAttachmentListProps> = ({
  attachments,
  compact = false,
  tone = 'light',
}) => {
  const { getParentPortalAttachmentUrl } = usePlatform();
  const [urlMap, setUrlMap] = useState<Record<string, string>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const imageAttachments = attachments.filter((a) => a.mimeType?.startsWith('image/'));
    if (imageAttachments.length === 0) return;

    imageAttachments.forEach((att) => {
      if (att.localPreviewUrl) {
        setUrlMap((prev) => ({ ...prev, [att.id]: att.localPreviewUrl! }));
        return;
      }
      if (!urlMap[att.id]) {
        void getParentPortalAttachmentUrl(att).then((signed) => {
          if (active && signed) {
            setUrlMap((prev) => ({ ...prev, [att.id]: signed }));
          }
        });
      }
    });

    return () => {
      active = false;
    };
  }, [attachments, getParentPortalAttachmentUrl]);

  if (!attachments || attachments.length === 0) return null;

  const handleOpen = async (att: PortalAttachment) => {
    setLoadingId(att.id);
    try {
      const existing = urlMap[att.id] || att.localPreviewUrl;
      const url = existing || (await getParentPortalAttachmentUrl(att));
      if (url) {
        setUrlMap((prev) => ({ ...prev, [att.id]: url }));
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.download = att.name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-2 mt-2">
      {attachments.map((att) => {
        const isImage = att.mimeType?.startsWith('image/');
        const previewSrc = urlMap[att.id] || att.localPreviewUrl;

        if (isImage && previewSrc) {
          return (
            <div
              key={att.id}
              className={`rounded-xl overflow-hidden border ${
                tone === 'dark' ? 'border-white/20 bg-white/10' : 'border-[#D9C9B5]/80 bg-[#F7F5F0]/60'
              }`}
            >
              <button
                type="button"
                onClick={() => void handleOpen(att)}
                className="block w-full text-right"
              >
                <img
                  src={previewSrc}
                  alt={att.name}
                  className={`w-full object-cover ${compact ? 'max-h-48' : 'max-h-64'}`}
                />
              </button>
              <div
                className={`px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] ${
                  tone === 'dark' ? 'text-white/90' : 'text-[#666560]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <ImageIcon size={12} className="shrink-0" />
                  <span className="truncate">{att.name}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleOpen(att)}
                  className="inline-flex items-center gap-1 font-medium hover:underline shrink-0"
                >
                  <Download size={12} />
                  <span>فتح</span>
                </button>
              </div>
            </div>
          );
        }

        return (
          <button
            key={att.id}
            type="button"
            onClick={() => void handleOpen(att)}
            className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-right text-xs transition-colors ${
              tone === 'dark'
                ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                : 'border-[#D9C9B5]/80 bg-[#F7F5F0]/80 text-[#454943] hover:bg-[#EFECE4]'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              {isImage ? (
                <ImageIcon size={15} className="shrink-0 opacity-80" />
              ) : (
                <FileText size={15} className="shrink-0 opacity-80" />
              )}
              <span className="truncate font-medium">{att.name}</span>
              <span className="text-[11px] opacity-75 shrink-0 tabular-nums">
                ({formatBytesArabic(att.sizeBytes)})
              </span>
            </span>
            {loadingId === att.id ? (
              <Loader2 size={14} className="animate-spin shrink-0" />
            ) : (
              <ExternalLink size={14} className="shrink-0 opacity-80" />
            )}
          </button>
        );
      })}
    </div>
  );
};
