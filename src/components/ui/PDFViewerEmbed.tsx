'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Download, ExternalLink, FileText, X } from 'lucide-react';

interface PDFViewerEmbedProps {
  fileUrl: string;
  fileName?: string;
  onClose: () => void;
}

export function PDFViewerEmbed({
  fileUrl,
  fileName = 'Document',
  onClose,
}: PDFViewerEmbedProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function renderPage() {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';
        const pdf = await pdfjs.getDocument(fileUrl).promise;
        if (cancelled) return;
        setPageCount(pdf.numPages);
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1.2 });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const context = canvas.getContext('2d');
        if (!context) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: context, viewport }).promise;
        setError(null);
      } catch (renderError) {
        if (!cancelled) {
          setError(renderError instanceof Error ? renderError.message : 'Could not open PDF');
        }
      }
    }

    renderPage();
    return () => {
      cancelled = true;
    };
  }, [fileUrl, pageNumber]);

  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-border bg-card/95 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-primary" />
          <p className="truncate text-sm font-medium text-foreground">{fileName}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={pageNumber <= 1} onClick={() => setPageNumber((page) => page - 1)}>
            Previous
          </Button>
          <span className="text-xs text-muted-foreground">{pageNumber} / {pageCount}</span>
          <Button variant="outline" size="sm" disabled={pageNumber >= pageCount} onClick={() => setPageNumber((page) => page + 1)}>
            Next
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.open(fileUrl, '_blank')}>
            <ExternalLink className="mr-2 h-4 w-4" />
            Open
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const link = document.createElement('a');
              link.href = fileUrl;
              link.download = fileName;
              link.target = '_blank';
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
            }}
          >
            <Download className="mr-2 h-4 w-4" />
            Download
          </Button>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close PDF viewer">
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {error ? (
        <p className="p-6 text-sm text-destructive">{error}</p>
      ) : (
        <div className="flex max-h-[75vh] justify-center overflow-auto bg-muted p-4">
          <canvas ref={canvasRef} />
        </div>
      )}
    </div>
  );
}
