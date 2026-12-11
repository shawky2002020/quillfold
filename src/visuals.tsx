import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Maximize,
  Minus,
  Plus,
  RotateCcw,
  WrapText,
} from 'lucide-react';
import { IconButton, Modal, copyText } from './ui';
import { download } from './persistence';
import http from 'highlight.js/lib/languages/http';

const languages: Record<string, string> = {
  js: 'JavaScript',
  javascript: 'JavaScript',
  ts: 'TypeScript',
  typescript: 'TypeScript',
  py: 'Python',
  python: 'Python',
  json: 'JSON',
  yaml: 'YAML',
  yml: 'YAML',
  sql: 'SQL',
  http: 'HTTP',
  bash: 'Bash',
  sh: 'Shell',
  text: 'Plain text',
};
type Notice = (value: string) => void;
let highlighter: Promise<typeof import('highlight.js/lib/common')> | undefined;

type ViewportWatcher = { observer: IntersectionObserver; listeners: Map<Element, () => void> };
const watchers = new WeakMap<Element, ViewportWatcher>();

function observeNearby(element: HTMLElement, show: () => void) {
  const root = element.closest('.paper-scroll') ?? document.documentElement;
  let watcher = watchers.get(root);
  if (!watcher) {
    const listeners = new Map<Element, () => void>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const listener = listeners.get(entry.target);
          listeners.delete(entry.target);
          observer.unobserve(entry.target);
          listener?.();
        }
      },
      { root, rootMargin: '400px' },
    );
    watcher = { observer, listeners };
    watchers.set(root, watcher);
  }
  const { observer, listeners } = watcher;
  listeners.set(element, show);
  observer.observe(element);
  return () => {
    listeners.delete(element);
    observer.unobserve(element);
  };
}

function useNearViewport() {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!host.current || !('IntersectionObserver' in window)) {
      setReady(true);
      return;
    }
    return observeNearby(host.current, () => setReady(true));
  }, []);
  return { host, ready };
}

export function CodeBlock({
  source,
  language,
  metadata,
  notify,
}: {
  source: string;
  language: string;
  metadata?: string;
  notify: Notice;
}) {
  const { host, ready } = useNearViewport();
  const [wrapping, setWrapping] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [highlighted, setHighlighted] = useState<{ source: string; language: string; lines: string[] }>();
  const lines = source.trimEnd().split('\n');
  const important =
    metadata
      ?.match(/\{([\d, -]+)\}/)?.[1]
      .split(',')
      .map((part) => part.split('-').map(Number)) ?? [];
  useEffect(() => {
    if (!ready || !language || language === 'text' || source.length > 100_000) return;
    let live = true;
    (highlighter ??= import('highlight.js/lib/common'))
      .then(({ default: hljs }) => {
        if (!hljs.getLanguage('http')) hljs.registerLanguage('http', http);
        if (!live || !hljs.getLanguage(language)) return;
        const result = source
          .trimEnd()
          .split('\n')
          .map((line) => hljs.highlight(line, { language, ignoreIllegals: true }).value);
        setHighlighted({ source, language, lines: result });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [language, source, ready]);
  const markup =
    highlighted?.source === source && highlighted.language === language ? highlighted.lines : undefined;
  const body = () => (
    <pre className={wrapping ? 'wrapped' : ''} dir="ltr" tabIndex={0}>
      <code>
        {lines.map((line, i) => (
          <span
            className={
              'code-line ' +
              (important.some(([start, end = start]) => i + 1 >= start && i + 1 <= end) ? 'code-important' : '')
            }
            key={i}
          >
            <span className="line-number" aria-hidden="true">
              {i + 1}
            </span>
            {markup ? <span dangerouslySetInnerHTML={{ __html: markup[i] || ' ' }} /> : <span>{line || ' '}</span>}
          </span>
        ))}
      </code>
    </pre>
  );
  const name = languages[language] || language || 'Plain text';
  return (
    <div className="code-frame" ref={host} data-study-control>
      <div className="visual-toolbar">
        <span>
          <Code2 size={15} />
          {name}
        </span>
        <div>
          <IconButton
            label={wrapping ? 'Stop wrapping code' : 'Wrap code'}
            aria-pressed={wrapping}
            onClick={() => setWrapping(!wrapping)}
          >
            <WrapText size={15} />
          </IconButton>
          <IconButton label="Copy code" onClick={() => void copyText(source, notify)}>
            <Copy size={15} />
          </IconButton>
          <IconButton
            label={collapsed ? 'Expand code' : 'Collapse code'}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </IconButton>
          <IconButton label="Open code fullscreen" onClick={() => setFullscreen(true)}>
            <Maximize size={14} />
          </IconButton>
        </div>
      </div>
      {!collapsed && body()}
      {fullscreen && (
        <Modal title={name + ' code'} onClose={() => setFullscreen(false)} wide>
          {body()}
        </Modal>
      )}
    </div>
  );
}

let mermaidPromise: Promise<typeof import('mermaid')> | undefined;
let diagramId = 0;

export function Diagram({ source, notify }: { source: string; notify: Notice }) {
  const { host, ready } = useNearViewport();
  const pan = useRef<{ x: number; y: number; left: number; top: number }>(undefined);
  const [image, setImage] = useState('');
  const [result, setResult] = useState('');
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    let url = '';
    const load = async () => {
      const { default: mermaid } = await (mermaidPromise ??= import('mermaid'));
      if (!live) return;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        suppressErrorRendering: true,
        maxTextSize: 40_000,
        maxEdges: 400,
        secure: [
          'secure',
          'securityLevel',
          'startOnLoad',
          'maxTextSize',
          'maxEdges',
          'suppressErrorRendering',
          'htmlLabels',
          'flowchart',
          'themeVariables',
        ],
        themeVariables: {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '14px',
          primaryColor: '#e9edf3',
          primaryBorderColor: '#9cacbf',
          primaryTextColor: '#23384d',
          lineColor: '#7c8ca1',
          tertiaryColor: '#f3eee2',
          background: '#fdfbf5',
        },
        htmlLabels: false,
        flowchart: { curve: 'basis', nodeSpacing: 26, rankSpacing: 35, padding: 13 },
      });
      const { svg } = await mermaid.render('studycanvas-diagram-' + ++diagramId, source);
      if (!live) return;
      const local = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
      local.removeAttribute('style');
      const viewBox = local.getAttribute('viewBox')?.split(/[, ]+/).map(Number);
      if (viewBox?.length === 4) {
        local.setAttribute('width', String(Math.ceil(viewBox[2])));
        local.setAttribute('height', String(Math.ceil(viewBox[3])));
      }
      const output = new XMLSerializer().serializeToString(local);
      url = URL.createObjectURL(new Blob([output], { type: 'image/svg+xml' }));
      setResult(output);
      setImage(url);
      setFailed(false);
    };
    void load().catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [ready, source]);
  const title = /^\s*accTitle\s*:\s*(.+)$/m.exec(source)?.[1] ?? 'Mermaid diagram';
  const description = /^\s*accDescr\s*:\s*(.+)$/m.exec(source)?.[1];
  const display = () => (
    <div
      className="diagram-view"
      tabIndex={0}
      aria-label={title + (zoom > 1 ? ', scroll to pan' : '')}
      onPointerDown={(e) => {
        if (zoom <= 1 || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pan.current = {
          x: e.clientX,
          y: e.clientY,
          left: e.currentTarget.scrollLeft,
          top: e.currentTarget.scrollTop,
        };
      }}
      onPointerMove={(e) => {
        if (!pan.current) return;
        e.currentTarget.scrollLeft = pan.current.left + pan.current.x - e.clientX;
        e.currentTarget.scrollTop = pan.current.top + pan.current.y - e.clientY;
      }}
      onPointerUp={() => {
        pan.current = undefined;
      }}
      onPointerCancel={() => {
        pan.current = undefined;
      }}
    >
      {image ? (
        <img src={image} alt={title} draggable={false} style={{ width: zoom * 100 + '%' }} />
      ) : failed ? (
        <div className="diagram-failure">
          <p>The diagram could not be rendered. Review the Mermaid source below.</p>
          <details>
            <summary>Show diagram source</summary>
            <pre>{source}</pre>
          </details>
        </div>
      ) : (
        <span className="diagram-loading">Preparing diagram…</span>
      )}
    </div>
  );
  const controls = () => (
    <div>
      <IconButton
        label="Zoom out diagram"
        disabled={zoom <= 0.75 || !image}
        onClick={() => setZoom(Math.max(0.75, zoom - 0.25))}
      >
        <Minus size={15} />
      </IconButton>
      <IconButton
        label="Zoom in diagram"
        disabled={zoom >= 3 || !image}
        onClick={() => setZoom(Math.min(3, zoom + 0.25))}
      >
        <Plus size={15} />
      </IconButton>
      {zoom !== 1 && (
        <IconButton label="Reset diagram zoom" onClick={() => setZoom(1)}>
          <RotateCcw size={14} />
        </IconButton>
      )}
      <IconButton label="Copy diagram source" onClick={() => void copyText(source, notify)}>
        <Copy size={14} />
      </IconButton>
      <IconButton
        label="Download diagram as SVG"
        disabled={!result}
        onClick={() =>
          void download('diagram.svg', new Blob([result], { type: 'image/svg+xml' })).catch(() =>
            notify('The diagram could not be exported.'),
          )
        }
      >
        <Download size={15} />
      </IconButton>
      <IconButton label="Open diagram fullscreen" onClick={() => setFullscreen(true)}>
        <Maximize size={14} />
      </IconButton>
    </div>
  );
  return (
    <figure className="diagram" data-study-control>
      <div className="visual-toolbar">
        <span>
          <span className="diagram-key" aria-hidden="true" /> Mermaid diagram
        </span>
        {controls()}
      </div>
      <div ref={host}>{display()}</div>
      {description && (
        <details className="diagram-description">
          <summary>Diagram description</summary>
          <p>{description}</p>
        </details>
      )}
      {fullscreen && (
        <Modal title={title} onClose={() => setFullscreen(false)} wide>
          <div className="visual-toolbar">{controls()}</div>
          {display()}
          {description && <p>{description}</p>}
        </Modal>
      )}
    </figure>
  );
}
