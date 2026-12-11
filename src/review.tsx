import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  CalendarDays,
  Check,
  Clock3,
  Layers3,
  RotateCcw,
  Shuffle,
  Target,
} from 'lucide-react';
import { analyze } from './markdown';
import {
  dateLabel,
  dateLabel as formatDate,
  emptyProgress,
  formatTime,
  masteryLevels,
  rateCard,
  ratingOptions,
  startOfDay,
  folderLabel,
  folderPath,
  type Card,
  type Rating,
  type Update,
  type Workspace,
} from './model';
import { Empty } from './ui';

type Queue = 'Due today' | 'Overdue' | 'Upcoming' | 'New cards' | 'Difficult' | 'All cards';
export function Revision({
  workspace,
  update,
  onCreate,
  onNavigate,
  initialMode = 'Review',
}: {
  workspace: Workspace;
  update: Update;
  onCreate: () => void;
  onNavigate: (id: string, section?: string) => void;
  initialMode?: string;
}) {
  const [tab, setTab] = useState<Queue>('Due today');
  const [mode, setMode] = useState(initialMode);
  const [course, setCourse] = useState('');
  const [session, setSession] = useState<Card[] | undefined>();
  const [index, setIndex] = useState(0);
  const [response, setResponse] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState<{ card: Card; rating: Rating }[]>([]);
  const now = Date.now();
  const tomorrow = new Date(now).setHours(24, 0, 0, 0);
  const { docs, cards } = workspace;
  const docMap = useMemo(() => new Map(docs.map((doc) => [doc.id, doc])), [docs]);
  const available = cards.filter((card) => {
    const doc = docMap.get(card.docId);
    if (!doc || (course && folderPath(doc) !== course.slice(1))) return false;
    if (mode === 'Interview')
      return (
        doc.tags.includes('interview') ||
        workspace.annotations.some(
          (note) => note.docId === card.docId && note.anchor.section === card.section && note.color === 'pink',
        )
      );
    if (mode === 'Exam')
      return card.lapses > 0 || workspace.progress[card.docId]?.mastery[card.section] === 'Needs revision';
    return true;
  });
  const queues: Record<Queue, Card[]> = {
    'Due today': available.filter((card) => card.due < tomorrow),
    Overdue: available.filter((card) => card.due < startOfDay(now)),
    Upcoming: available.filter((card) => card.reviews > 0 && card.due >= tomorrow),
    'New cards': available.filter((card) => card.reviews === 0),
    Difficult: available.filter((card) => card.lapses > 0 || card.ease < 2.2),
    'All cards': available,
  };
  const current = session?.[index];
  const hard = results.filter((result) => result.rating === 'Again' || result.rating === 'Hard');
  const incorrect = results.filter((result) => result.rating === 'Again');
  function start(entries: Card[]) {
    setIndex(0);
    setResults([]);
    setResponse('');
    setRevealed(false);
    setSession(entries);
  }
  function rate(rating: Rating) {
    if (!current) return;
    const at = Date.now();
    const card = current;
    if (mode === 'Review') {
      update((previous) => ({
        ...previous,
        cards: previous.cards.map((item) => (item.id === card.id ? rateCard(item, rating, at) : item)),
        reviewLog: [...previous.reviewLog, { cardId: card.id, docId: card.docId, rating, at }],
      }));
    }
    setResults((previous) => [...previous, { card, rating }]);
    setRevealed(false);
    setResponse('');
    setIndex(index + 1);
  }
  if (session)
    return (
      <section className="workspace-screen review-screen">
        <div className="screen-intro">
          <div>
            <div className="screen-kicker">
              <Brain size={16} /> Active recall
            </div>
            <h1>{current ? 'Practice recall' : 'Session complete'}</h1>
          </div>
          <button className="button" onClick={() => setSession(undefined)}>
            Back to revision
          </button>
        </div>
        {current ? (
          <div className="recall-paper">
            <div className="recall-meta">
              <span>
                Card {index + 1} of {session.length}
              </span>
              <span>{current.kind}</span>
            </div>
            <progress max={session.length} value={index} aria-label="Recall session progress" />
            <h2 dir="auto">{current.question}</h2>
            <label className="field">
              Your answer{' '}
              <textarea
                key={current.id}
                dir="auto"
                value={response}
                onChange={(e) => setResponse(e.target.value)}
                placeholder="Write what you remember…"
                readOnly={revealed}
                rows={3}
              />
            </label>
            {revealed ? (
              <>
                <div className="reference-answer">
                  <h3>Reference answer</h3>
                  <p dir="auto">{current.answer}</p>
                </div>
                {current.section && (
                  <div className="recall-actions">
                    <button
                      className="button"
                      aria-pressed={workspace.progress[current.docId]?.mastery[current.section] === 'Understood'}
                      onClick={() => setUnderstanding('Understood')}
                    >
                      Mark understood
                    </button>
                    <button
                      className="button"
                      aria-pressed={
                        workspace.progress[current.docId]?.mastery[current.section] === 'Needs revision'
                      }
                      onClick={() => setUnderstanding('Needs revision')}
                    >
                      Mark unclear
                    </button>
                  </div>
                )}
                <div className="recall-actions">
                  {ratingOptions.map((rating) => (
                    <button
                      className={'button ' + (rating === 'Good' ? 'primary' : '')}
                      key={rating}
                      onClick={() => rate(rating)}
                    >
                      {rating}
                    </button>
                  ))}
                </div>
                <button
                  className="text-button source-link"
                  onClick={() => onNavigate(current.docId, current.section)}
                >
                  Open source <ArrowRight size={14} />
                </button>
              </>
            ) : (
              <button className="button primary" onClick={() => setRevealed(true)}>
                Reveal answer
              </button>
            )}
          </div>
        ) : (
          <div className="recall-paper">
            <div className="summary-grid">
              <div>
                <strong>{results.length - incorrect.length}</strong>
                <span>Recalled</span>
              </div>
              <div>
                <strong>{incorrect.length}</strong>
                <span>Missed</span>
              </div>
              <div>
                <strong>{hard.length}</strong>
                <span>Difficult</span>
              </div>
            </div>
            {hard.length > 0 && (
              <>
                <h2>Revisit these concepts</h2>
                <ul>
                  {hard.map(({ card }, i) => (
                    <li key={card.id + i}>
                      <button
                        className="text-button"
                        onClick={() => onNavigate(card.docId, card.section)}
                        dir="auto"
                      >
                        {card.question}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p>
              {hard.length
                ? 'Next session: practice the difficult cards again.'
                : 'Next session: return when your next cards are due.'}
            </p>
            {hard.length > 0 && (
              <button
                className="button primary"
                onClick={() =>
                  start(
                    hard.map(
                      (result) => workspace.cards.find((card) => card.id === result.card.id) ?? result.card,
                    ),
                  )
                }
              >
                <RotateCcw size={15} /> Retry difficult cards
              </button>
            )}
          </div>
        )}
      </section>
    );

  const visible = [...queues[tab]].sort((a, b) => a.due - b.due);
  return (
    <section className="workspace-screen review-screen">
      <div className="screen-intro">
        <div>
          <div className="screen-kicker">
            <Brain size={17} /> Active recall
          </div>
          <h1>Revision center</h1>
        </div>
        <button className="button primary" onClick={onCreate}>
          + New flashcard
        </button>
      </div>
      <div className="review-toolbar">
        <label>
          Study mode
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option>Review</option>
            <option>Exam</option>
            <option>Interview</option>
            <option>Quick revision</option>
          </select>
        </label>
        <label>
          Subject
          <select value={course} onChange={(e) => setCourse(e.target.value)}>
            <option value="">All subjects</option>
            {[...new Set(docs.map(folderPath))].map((path) => (
              <option key={path} value={'/' + path}>
                {folderLabel(path, workspace.folderNames)}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button"
          disabled={!available.length || mode === 'Quick revision'}
          onClick={() =>
            start(
              [...available]
                .map((card) => ({ card, order: Math.random() }))
                .sort((a, b) => a.order - b.order)
                .map((item) => item.card),
            )
          }
        >
          <Shuffle size={16} /> Shuffle
        </button>
      </div>
      {mode === 'Quick revision' ? (
        <section className="screen-group">
          <h2>
            <BookmarkTitle /> Highlights and notes
          </h2>
          {workspace.annotations
            .filter((note) => {
              const doc = docMap.get(note.docId);
              return doc && note.kind !== 'bookmark' && (!course || folderPath(doc) === course.slice(1));
            })
            .map((note) => (
              <div className={'review-note mark-' + note.color} key={note.id}>
                <button
                  className="text-button"
                  onClick={() => onNavigate(note.docId, note.anchor.section)}
                  dir="auto"
                >
                  {note.anchor.quote}
                </button>
                {note.note && <p dir="auto">{note.note}</p>}
                <small>{docMap.get(note.docId)?.title}</small>
              </div>
            ))}
          {!workspace.annotations.some((note) => {
            const doc = docMap.get(note.docId);
            return doc && note.kind !== 'bookmark' && (!course || folderPath(doc) === course.slice(1));
          }) && <Empty title="Nothing marked yet">Save a highlight or note in the reader.</Empty>}
        </section>
      ) : (
        <>
          {mode !== 'Review' && (
            <p className="screen-description">
              {mode === 'Exam'
                ? 'Practice cards you missed and concepts marked Needs revision.'
                : 'Practice cards from documents tagged interview or passages highlighted pink.'}{' '}
              Practice ratings in this mode leave the review schedule intact.
            </p>
          )}
          <div className="queue-tabs" aria-label="Review queues">
            {(Object.keys(queues) as Queue[]).map((queue) => (
              <button className={tab === queue ? 'active' : ''} key={queue} onClick={() => setTab(queue)}>
                {queue}
                <small>{queues[queue].length}</small>
              </button>
            ))}
          </div>
          <div className="queue-heading">
            <h2>{tab}</h2>
            <button className="button primary" disabled={!visible.length} onClick={() => start(visible)}>
              Start session <ArrowRight size={16} />
            </button>
          </div>
          {visible.length ? (
            <div className="doc-list">
              {visible.map((card) => (
                <div className="doc-row" key={card.id}>
                  <button className="doc-open" onClick={() => start([card])}>
                    <span className="doc-icon">
                      <Layers3 size={17} />
                    </span>
                    <span>
                      <strong dir="auto">{card.question}</strong>
                      <small>
                        {docMap.get(card.docId)?.title} · {card.reviews ? 'Due ' + dateLabel(card.due) : 'New'}
                      </small>
                    </span>
                    <ArrowRight size={16} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="This queue is clear">
              {cards.length
                ? 'Choose another queue or create a flashcard while reading.'
                : 'Create a flashcard from a passage or add one here to start reviewing.'}
            </Empty>
          )}
          <section className="screen-group">
            <h2>
              <CalendarDays size={17} /> Review history
            </h2>
            {workspace.reviewLog
              .filter(
                (record) =>
                  !course ||
                  (!!docMap.get(record.docId) && folderPath(docMap.get(record.docId)!) === course.slice(1)),
              )
              .slice(-12)
              .reverse()
              .map((record, i) => (
                <div className="history-row" key={record.at + '-' + i}>
                  <span>{docMap.get(record.docId)?.title ?? 'Removed document'}</span>
                  <strong>{record.rating}</strong>
                  <time>{formatDate(record.at)}</time>
                </div>
              ))}
            {!workspace.reviewLog.some(
              (record) =>
                !course ||
                (!!docMap.get(record.docId) && folderPath(docMap.get(record.docId)!) === course.slice(1)),
            ) && <p className="screen-description">Completed reviews will appear here.</p>}
          </section>
        </>
      )}
    </section>
  );

  function setUnderstanding(level: 'Understood' | 'Needs revision') {
    if (!current) return;
    const at = Date.now();
    update((previous) => {
      if (!previous.docs.some((doc) => doc.id === current.docId)) return previous;
      const existing = previous.progress[current.docId] ?? emptyProgress;
      return {
        ...previous,
        progress: {
          ...previous.progress,
          [current.docId]: {
            ...existing,
            updatedAt: at,
            mastery: { ...existing.mastery, [current.section]: level },
          },
        },
      };
    });
  }
}
function BookmarkTitle() {
  return <BookOpen size={17} />;
}

export function Progress({
  workspace,
  onNavigate,
  onTools,
}: {
  workspace: Workspace;
  onNavigate: (doc: string, section?: string) => void;
  onTools: () => void;
}) {
  const { docs, progress, sessions, reviewLog, cards } = workspace;
  const visited = docs.reduce(
    (count, doc) =>
      count + analyze(doc).headings.filter((heading) => progress[doc.id]?.visited.includes(heading.id)).length,
    0,
  );
  const mastered = docs
    .flatMap((doc) => Object.values(progress[doc.id]?.mastery ?? {}))
    .filter((item) => item === 'Mastered').length;
  const today = sessions
    .filter((session) => session.at >= startOfDay())
    .reduce((sum, session) => sum + session.seconds, 0);
  const difficulties = docs.flatMap((doc) =>
    Object.entries(progress[doc.id]?.mastery ?? {})
      .filter(([, level]) => level === 'Needs revision')
      .map(([section]) => ({
        doc,
        section,
        title: analyze(doc).headings.find((heading) => heading.id === section)?.title ?? doc.title,
      })),
  );
  const overall = docs.reduce((sum, doc) => sum + analyze(doc).headings.length, 0);
  const groups = Map.groupBy(docs, folderPath);
  const due = [...cards].sort((a, b) => a.due - b.due)[0];
  return (
    <section className="workspace-screen progress-screen">
      <div className="screen-intro">
        <div>
          <div className="screen-kicker">
            <Target size={17} /> Study activity
          </div>
          <h1>Your progress</h1>
        </div>
        <button className="button primary" onClick={onTools}>
          <Clock3 size={16} /> Study timer
        </button>
      </div>
      <div className="summary-grid progress-summary">
        <div>
          <span>Study time today</span>
          <strong>{formatTime(today)}</strong>
        </div>
        <div>
          <span>Sections visited</span>
          <strong>
            {visited} / {overall}
          </strong>
        </div>
        <div>
          <span>Concepts mastered</span>
          <strong>{mastered}</strong>
        </div>
        <div>
          <span>Cards reviewed</span>
          <strong>{reviewLog.length}</strong>
        </div>
      </div>
      <section className="screen-group goal-card">
        <h2>
          <Target size={18} /> Daily study goal
        </h2>
        <p>
          {formatTime(today)} of {workspace.prefs.goal} minutes
        </p>
        <progress
          max={workspace.prefs.goal * 60}
          value={Math.min(today, workspace.prefs.goal * 60)}
          aria-label="Daily study time goal"
        />
      </section>
      <section className="screen-group">
        <h2>
          <BookOpen size={17} /> Course progress
        </h2>
        {!groups.size && <Empty title="No courses yet">Imported folders will appear here.</Empty>}
        {[...groups].map(([name, entries]) => {
          const sections = entries.flatMap((doc) => analyze(doc).headings.map((heading) => ({ doc, heading })));
          const count = sections.filter(({ doc, heading }) =>
            progress[doc.id]?.visited.includes(heading.id),
          ).length;
          const reviews = reviewLog.filter((record) => entries.some((doc) => doc.id === record.docId));
          return (
            <div className="course-progress" key={name}>
              <h3>{folderLabel(name, workspace.folderNames)}</h3>
              <div>
                <span>
                  {count} of {sections.length} sections visited
                </span>
                <span>
                  {reviews.length} reviews ·{' '}
                  {reviews.length
                    ? Math.round(
                        (reviews.filter((item) => item.rating !== 'Again').length / reviews.length) * 100,
                      ) + '% recalled'
                    : 'No recall ratings'}
                </span>
              </div>
              <progress max={Math.max(1, sections.length)} value={count} aria-label={name + ' reading progress'} />
              {entries.map((doc) => (
                <button key={doc.id} className="course-document" onClick={() => onNavigate(doc.id)}>
                  <span>{doc.title}</span>
                  <small>
                    {
                      analyze(doc).headings.filter(
                        (heading) => (progress[doc.id] ?? emptyProgress).mastery[heading.id] === masteryLevels[4],
                      ).length
                    }{' '}
                    mastered
                  </small>
                  <ArrowRight size={14} />
                </button>
              ))}
            </div>
          );
        })}
      </section>
      <section className="screen-group">
        <h2>
          <Check size={17} /> Revision priorities
        </h2>
        <p className="screen-description">
          {due
            ? 'Next review: ' + (due.due <= Date.now() ? 'ready now' : dateLabel(due.due))
            : 'Create a flashcard to schedule a review.'}
        </p>
        {difficulties.length ? (
          difficulties.map(({ doc, section, title }) => (
            <button className="course-document" key={doc.id + section} onClick={() => onNavigate(doc.id, section)}>
              <span>{title}</span>
              <small>{doc.title}</small>
              <ArrowRight size={14} />
            </button>
          ))
        ) : (
          <p className="screen-description">No sections marked Needs revision.</p>
        )}
      </section>
      <section className="screen-group">
        <h2>
          <Clock3 size={17} /> Recent study sessions
        </h2>
        {sessions.length ? (
          sessions
            .slice(-10)
            .reverse()
            .map((entry, i) => (
              <div className="history-row" key={entry.at + '-' + i}>
                <span>{docs.find((doc) => doc.id === entry.docId)?.title}</span>
                <strong>{formatTime(entry.seconds)}</strong>
                <time>{dateLabel(entry.at)}</time>
              </div>
            ))
        ) : (
          <p className="screen-description">Use the study timer to log a session.</p>
        )}
      </section>
    </section>
  );
}
