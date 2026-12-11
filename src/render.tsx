import { memo, useMemo, useState, type ReactNode } from 'react';
import Markdown, { defaultUrlTransform, type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeKatex from 'rehype-katex';
import type { Element, Root, RootContent } from 'hast';
import { toString } from 'hast-util-to-string';
import { visit } from 'unist-util-visit';
import { Info, ImageOff } from 'lucide-react';
import { analyze, contentSlice, resolveReference, type Heading } from './markdown';
import { assetDataUrl, basename, normalizePath, safeDecode, type Asset, type StudyDocument } from './model';
import { CodeBlock, Diagram } from './visuals';
import { isWindowsApp } from './native';

const schema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'details', 'summary', 'kbd', 'mark', 'figure', 'figcaption'],
  attributes: {
    ...defaultSchema.attributes,
    code: [['className', /^language-./, 'math-inline', 'math-display']],
    details: ['open'],
  },
  strip: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'textarea', 'svg', 'math'],
};

function organize(headings: Heading[]) {
  const byLine = new Map(headings.map((heading) => [heading.line, heading]));
  return (tree: Root) => {
    visit(tree, 'element', (element) => {
      const props = element.properties;
      if (
        (props.dataFootnoteRef !== undefined || props.dataFootnoteBackref !== undefined) &&
        typeof props.href === 'string' &&
        props.href.startsWith('#user-content-fn')
      ) {
        props.href = '#user-content-' + props.href.slice(1);
        if (props.dataFootnoteRef !== undefined) props.ariaDescribedBy = ['user-content-footnote-label'];
      }
    });
    const items: RootContent[] = [];
    let section: Element = {
      type: 'element',
      tagName: 'section',
      properties: { 'data-anchor-section': '' },
      children: [],
    };
    for (const node of tree.children) {
      if (node.type === 'element') {
        const heading = /^h[1-6]$/.test(node.tagName) ? byLine.get(node.position?.start.line ?? 0) : undefined;
        if (heading) {
          if (section.children.length) items.push(section);
          section = {
            type: 'element',
            tagName: 'section',
            properties: { 'data-anchor-section': heading.id },
            children: [],
          };
          node.properties.id = 'section-' + heading.id;
          node.properties.dir = 'auto';
          node.properties.tabIndex = -1;
        }
        if (node.tagName === 'blockquote') {
          const paragraph = node.children.find(
            (child): child is Element => child.type === 'element' && child.tagName === 'p',
          );
          const first = paragraph?.children[0];
          if (first?.type === 'text') {
            const callout = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|EXAMPLE|QUESTION)\]([+-])?([^\n]*)\n?/i.exec(
              first.value,
            );
            if (callout) {
              first.value = first.value.slice(callout[0].length);
              node.properties.className = ['callout', 'callout-' + callout[1].toLowerCase()];
              node.properties['data-callout-title'] =
                callout[3].trim() || callout[1][0].toUpperCase() + callout[1].slice(1).toLowerCase();
            }
          }
        }
      }
      if (node.type !== 'doctype') section.children.push(node);
    }
    if (section.children.length) items.push(section);
    tree.children = items;
  };
}

function ReaderImage({
  src = '',
  alt = '',
  doc,
  assets,
  caption,
}: {
  src?: string;
  alt?: string;
  doc: StudyDocument;
  assets: Asset[];
  caption?: string;
}) {
  const remote = /^https?:\/\//i.test(src);
  const [allowed, setAllowed] = useState(false);
  const [broken, setBroken] = useState(false);
  const folder = doc.path.split('/').slice(0, -1).join('/');
  const asset = assets.find((item) => item.path === normalizePath(safeDecode(src.split(/[?#]/)[0]), folder));
  const valid =
    asset && /^image\/(?:png|jpeg|gif|webp|svg\+xml|avif|bmp|x-icon)$/.test(asset.type)
      ? assetDataUrl(asset)
      : undefined;
  const url = remote && allowed ? src : valid;
  if (remote && !allowed)
    return (
      <span className="image-fallback">
        <ImageOff size={16} />{' '}
        <button className="text-button" onClick={() => setAllowed(true)}>
          Load remote image{alt ? ' · ' + alt : ''}
        </button>
      </span>
    );
  if (!url || broken)
    return (
      <span className="image-fallback">
        <ImageOff size={16} /> Missing image{alt ? ' · ' + alt : ''}
      </span>
    );
  return (
    <span className="reader-image">
      <img src={url} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      {caption && <span className="image-caption">{caption}</span>}
    </span>
  );
}

export const RenderMarkdown = memo(function RenderMarkdown({
  doc,
  docs,
  assets,
  onlySection,
  navigate,
  notify,
}: {
  doc: StudyDocument;
  docs: StudyDocument[];
  assets: Asset[];
  onlySection: string;
  navigate: (docId: string, section?: string) => void;
  notify: (message: string) => void;
}) {
  const { body, headings, hasHtml } = analyze(doc);
  const lines = useMemo(() => body.split('\n'), [body]);
  const assetByPath = useMemo(() => new Map(assets.map((asset) => [asset.path, asset])), [assets]);
  const folder = doc.path.split('/').slice(0, -1).join('/');
  const plugins = useMemo(
    () =>
      [
        ...(hasHtml ? [rehypeRaw] : []),
        [rehypeSanitize, schema],
        [rehypeKatex, { trust: false, maxExpand: 500, maxSize: 20 }],
        [organize, headings],
      ] as import('unified').PluggableList,
    [headings, hasHtml],
  );
  const components: Components = {
    p: ({ children }) => <p dir="auto">{children}</p>,
    li: ({ children, id, className }) => (
      <li dir="auto" id={id} className={className}>
        {children}
      </li>
    ),
    td: ({ children, style }) => (
      <td dir="auto" style={style}>
        {children}
      </td>
    ),
    th: ({ children, style }) => (
      <th dir="auto" style={style}>
        {children}
      </th>
    ),
    code: ({ children, className }) => (
      <code className={className} dir="ltr">
        {children}
      </code>
    ),
    table: ({ children }) => (
      <div className="table-scroll" tabIndex={0} aria-label="Scrollable table">
        <table>{children}</table>
      </div>
    ),
    blockquote: ({ children, node, className }) => {
      const title = node?.properties['data-callout-title'];
      return (
        <blockquote className={className} dir="auto">
          {typeof title === 'string' && (
            <strong className="callout-title">
              <Info size={16} aria-hidden="true" />
              {title}
            </strong>
          )}
          {children}
        </blockquote>
      );
    },
    img: ({ src, alt, title }) => (
      <ReaderImage key={src} src={src} alt={alt} caption={title} doc={doc} assets={assets} />
    ),
    a: ({ href = '', children, node }) => {
      if (!href) return <span className="broken-link">{children}</span>;
      if (node?.properties.dataFootnoteRef !== undefined || node?.properties.dataFootnoteBackref !== undefined)
        return (
          <a
            href={href}
            id={String(node?.properties.id ?? '') || undefined}
            aria-label={
              node?.properties.dataFootnoteBackref !== undefined ? 'Back to footnote reference' : undefined
            }
            aria-describedby={
              Array.isArray(node?.properties.ariaDescribedBy)
                ? node.properties.ariaDescribedBy.join(' ')
                : undefined
            }
            onClick={(event) => {
              event.preventDefault();
              document.getElementById(safeDecode(href.slice(1)))?.scrollIntoView({ block: 'nearest' });
            }}
          >
            {children}
          </a>
        );
      if (/^(?:https?:\/\/|mailto:|tel:)/i.test(href))
        return (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={
              isWindowsApp
                ? (event) => {
                    event.preventDefault();
                    void import('@tauri-apps/plugin-opener')
                      .then(({ openUrl }) => openUrl(href))
                      .catch(() => notify('This link could not be opened.'));
                  }
                : undefined
            }
          >
            {children}
          </a>
        );
      const attachment = href.startsWith('#')
        ? undefined
        : assetByPath.get(normalizePath(safeDecode(href.split(/[?#]/)[0]), folder));
      const data = attachment && assetDataUrl(attachment);
      if (attachment && data)
        return (
          <a href={data} download={basename(attachment.path)}>
            {children}
          </a>
        );
      const target = resolveReference(doc, href, docs);
      const broken =
        !target.doc ||
        (!!target.section && !analyze(target.doc).headings.some((entry) => entry.id === target.section));
      return (
        <a
          href={
            broken
              ? undefined
              : '#doc=' + encodeURIComponent(target.doc!.id) + '&section=' + encodeURIComponent(target.section)
          }
          className={broken ? 'broken-link' : undefined}
          title={broken ? 'Missing link · ' + href : undefined}
          aria-disabled={broken || undefined}
          onClick={(event) => {
            event.preventDefault();
            if (broken) notify('This link could not be resolved: ' + href);
            else navigate(target.doc!.id, target.section);
          }}
        >
          {children}
          {broken && <sup aria-label="missing link"> ↗</sup>}
        </a>
      );
    },
    pre: ({ node, children }) => {
      const code = node?.children[0];
      if (code?.type !== 'element' || code.tagName !== 'code') return <pre dir="ltr">{children as ReactNode}</pre>;
      const classes = code.properties.className;
      const language = Array.isArray(classes)
        ? String(classes.find((value) => String(value).startsWith('language-')) ?? '')
            .slice(9)
            .toLowerCase()
        : '';
      const source = toString(code);
      const meta = /^\s*(?:`{3,}|~{3,})\s*\S+\s+(.+)$/.exec(
        lines[Math.max(0, (node?.position?.start.line ?? 1) - 1)] ?? '',
      )?.[1];
      if (language === 'mermaid') return <Diagram key={source} source={source} notify={notify} />;
      return <CodeBlock source={source} language={language} metadata={meta} notify={notify} />;
    },
  };
  return (
    <div className="markdown-body">
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={plugins}
        components={components}
        urlTransform={defaultUrlTransform}
      >
        {onlySection ? contentSlice(body, headings, onlySection) : body}
      </Markdown>
    </div>
  );
});
